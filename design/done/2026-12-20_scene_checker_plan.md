# Scene Checker (`pxl.check.js`)

- **Status**: ✅ **Implemented** (2026-12-20, D1–D5 as recommended, D6: before 0.1)
- **Date**: 2026-12-20
- **Related**: TODO "AI Discoverability (`llms.txt`)", `tools/check_pages.js`, `design/2026-11-27_release_0_1_plan.md` (§1: what only adds waits), `src/CLAUDE.md` ("Invalid user values")
- **Prototype**: `design/prototypes/2026-12-20_scene_checker/`: `describe.js` (the rules), `mistakes.html` (33 cases, `run()`), `sweep.html` (every docs and example page, `?strict` for the first version of the rules)
- **Target Implementation**: `src/check.js` (new, its own file in `dist/`), `build.js`, `tests/check.html` (new), `tools/`, `docs/installation.html`, `reference/`

---

A second script that authors load while they develop. It looks at the running scene and writes mistakes to the console
that the engine accepts silently: `width` instead of `w`, a `ref` to a missing id, `fill="bluee"`. `pxl.min.js` doesn't
change, and visitors never load the checker. D1–D5 are decided as recommended, D6: before 0.1
(§5). Built, with a few changes to the rules (§6).

## 1. Problem

The engine doesn't report invalid values, on purpose: guards cost size and time for every visitor. For authors, a
mistake then looks like nothing: the shape is missing or wrong, and the console is empty. Typical causes are names from
SVG and CSS, and typos. People and AI assistants both write them, and an AI often can't see the picture at all.

`mistakes.html` tries 32 such mistakes:

| | Cases |
|---|---|
| The engine reports it | 8 |
| Silent | 24 |
| Silent, found by the prototype | 22 |
| Silent, not found | 2: a radial gradient with radius 0.5 (no rule yet); self-closing tags, which draw correctly in this case |

The same author wrote the cases and the rules, so 22 of 24 is optimistic. The number to trust is the false alarms (§3).

`tools/check_pages.js` finds some of this, but it reads the files of this repository. It doesn't see computed values or
markup built by scripts and frameworks, and authors don't have it.

## 2. Proposal

```html
<script src="pxl.min.js"></script>
<script src="pxl.check.js"></script> <!-- only while developing -->
```

```
[pxl check] <pxl-rect id="button">: unknown attribute "width". Use "w".
[pxl check] <pxl-circle id="dot"> x: no element with id "buton".
```

- **No calls and no settings:** loading the file is the switch, removing the tag turns it off.
- **When:** after the first drawn frame, then for elements that are added or whose attributes change (a
  `MutationObserver` on the document and on shadow roots that hold a stage), at most once per second, so that a
  framework has finished mounting.
- **Once per mistake:** the same finding on the same element isn't repeated.
- **It only reads:** no attribute, value or frame changes because of it.
- **It uses engine internals** and is built with the engine: with another `pxl.version` it says so and stops.
- **Custom shapes** are checked too: names and number attributes come from each class's `defaults`.

## 3. The Rules

| Group | Reported |
|---|---|
| Names | unknown `pxl-*` elements; unknown attributes, with the right name for common SVG and CSS ones (`cx`, `width`, `stroke-width`, `font-size`, `opacity`); unknown keywords (`align="middle"`) |
| References | `ref.<id>` to a missing id; a value that the element doesn't have; `text="ref.v.value"` without `${…}` |
| Values | a number attribute that isn't a finite number; `fill` / `stroke` that isn't a color; `linedash` and `points` in the wrong format; gradient arguments (from `check_pages.js`) |
| Never visible | a shape outside a layer; a text without `text`; no fill and no stroke, unless the shape has an `id` (then it may be a source for `ref`; the prototype doesn't make this exception yet); size 0 or outside the stage, **only when the shape and everything around it stands still** |

Left to frameworks and HTML: global attributes, `data-*`, `aria-*`, and names such as `:r`, `@click`, `x-*`, `_ngcontent-*`.

**The geometry rules need the limit.** Measured on 101 pages with Kilopixel (docs, examples and the React, Vue and
Tailwind smoke pages; 7,656 elements):

| Rules | Elements flagged | On docs pages |
|---|---|---|
| Size 0 and outside the stage for every shape | 58 | 35 |
| Only for shapes that stand still | 4 | 0 |

A shape that grows from 0 or flies in is the normal start of an animation. Of the 4 left, 3 are
real mistakes: the triangle in `examples/test48.html` separates its points with spaces and isn't drawn, and two circles
in `examples/test12.html` have `y="800"` on a stage 562 units high. The fourth is a false alarm: a label in
`examples/test38.html` contains the words `ref.masterCore.shadowblur` on purpose.

**Cost:** about 0.16 ms per element, 70–140 ms for the largest page (1,007 elements), only where the checker is loaded.

**Not covered:** whether a label fits its box or shapes overlap (that needs the author's intent; `getBoundingClientRect()`
answers it), whether it looks right, and values that become wrong later in an animation.

## 4. Build and Tests

1. `src/check.js` becomes `dist/pxl.check.js`, with copies for the docs and the download; `tools/check_build.js` checks them.
2. `tests/check.html`, part of `run_tests.js`: one test per rule; a correct scene reports nothing; a finding appears
   once; an element added later is checked; a custom shape; another version stops it.
3. The keyword lists move to `src/check.js`, and `tools/check_pages.js` reads them from there, so there is one list.
   `check_pages.js` stays: it is the only one that reads code snippets.
4. Docs: a short section on `docs/installation.html`; `reference/KILOPIXEL.md` and `reference/ENGINE.md`.
5. Fix `examples/test48.html` and `examples/test12.html`.

## 5. Decisions

| # | Decision | Options | Decided (2026-12-20) |
|---|---|---|---|
| D1 | Where the checks live | **A** a separate file / **B** only in the unminified `pxl.js` / **C** in the engine | **A.** B surprises: the same page behaves differently with the other file, and authors who use `pxl.min.js` see nothing. C costs every visitor size, and the engine avoids such guards |
| D2 | How authors find it | **A** the starter kit includes it, with a comment to remove it before publishing / **B** only the installation page mentions it | **A.** Whoever needs it most doesn't know that it exists. Cost: a second script tag in the first example people see |
| D3 | Output | **A** findings in the console / **B** also a function that returns the whole scene as text, as in the prototype | **A.** B would be a JavaScript call for using a scene, which Kilopixel avoids; `getBoundingClientRect()` already gives positions |
| D4 | Doubtful cases | **A** report only what is almost certainly wrong / **B** report more, with a way to silence it | **A.** A checker with false alarms gets ignored, and it needs no settings |
| D5 | The page sweep in `run_tests.js` | **A** loads the checker on docs pages, where a finding fails the run / **B** stays as it is | **A.** 0 findings today, and every later rule is tested against real pages |
| D6 | When | **A** after 0.1 / **B** for 0.1, together with `llms.txt` | **B.** Recommended was A, by the release rule (it only adds); B is worth it if AI assistants should work well from the first day |

## 6. Built (2026-12-20)

`src/check.js` finds 23 of the 24 silent mistakes (self-closing tags draw correctly). On the 102 pages of the sweep it
reports 3 elements, all real mistakes and fixed now: `examples/test48.html` and `examples/test12.html`.

Changes to §2 and §3, all against false alarms:

- **Expressions wait for the stage.** Before its first frame, a stage out of view or in a hidden tab has `undefined` for
  values that read a later element. Headless runs draw at once and didn't show it.
- **An `id` exempts a shape** from all three "never visible" rules, not only from the paint rule: scripts often park such
  shapes. So do a layer with a transform (a map) and a shape with a shadow or filter for "outside the stage".
- **`ref.<id>?.<value>`** is not reported: the author asks whether the element exists.
- **`blend` on shapes** accepts the words of `mask`; both set the canvas's composite mode.
- **Messages:** equal messages once per page, at most 50. An element without an `id` is named by its tag with its attributes.
