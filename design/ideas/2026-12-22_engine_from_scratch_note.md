# What a Rebuild Would Change

- **Status**: 💬 **Discussion** (2026-12-23, ideas tried out; §1 is easier to decide before 0.1, §2 is decided: ids stay)
- **Related**: `design/done/2026-12-22_engine_hardening_plan.md` (the fixes for today's engine), `design/ideas/2026-11-27_scoped_names_note.md`, `design/done/2026-11-20_evaluation_model_plan.md`, `design/done/2026-12-11_canvas_containers_docs_plan.md` (accessibility on the Layer page)
- **Prototype**: `design/prototypes/2026-12-22_engine_from_scratch/`; its pages run with the hardening plan's `run.js`

The question was: what would be different if Kilopixel were built again, still as a declarative canvas framework? The
foundation stays (§5). Four things would change: an expression language of its own (§1), names that belong to their
stage (§2), shapes that keyboards and screen readers can reach (§3), and values that know their readers (§4). The
fifth, drawing still shapes only once, is described in the hardening plan and postponed (S3). Decided so far: names per stage (§2) are not built.

---

## 1. An Expression Language of Its Own

**Today:** expressions and handlers are compiled with `new Function`.

- A page whose security policy (CSP) has no `'unsafe-eval'` can't run any expression.
- A scene can run any JavaScript. A site can't show scenes from users or from an AI without trusting them.

**Idea:** a small parser that turns the same syntax into functions, with a fixed list of names it may use.

| | `new Function` | Own parser (`expr.js`) |
|---|---|---|
| The 2,567 different expressions of 88 docs and example pages | all | all; no difference found that comes from the parser (38 of 5,134 comparisons differ because the test passes `points` lists whole, 2 because of `random()`) |
| One evaluation | 18–70 ns | 90–250 ns (2,000 values: up to 0.5 ms per frame) |
| Compiling 300 expressions | 30–51 ms | 2–3 ms |
| Size | | +8.4 KB minified, +3.4 KB gzipped, before removing what it replaces |

- **Before 0.1:** afterwards, every piece of JavaScript that the language leaves out breaks pages.
- **Open:** what the language includes (the prototype has no regular expressions, `while` or classes); whether handlers may reach `document` and `window`; better messages with the position of a mistake. The prototype blocks names such as `constructor`, but **its safety isn't tested**: no promise about foreign scenes without a review.
- **A smaller first step:** describe in the reference which JavaScript expressions may use, and let the checker report the rest. That keeps the way open.

## 2. Names That Belong to Their Stage

**Today:** `ref.level` finds one element on the whole page. The same component used twice, with the values 20 and 80,
shows 80 in both (`limits.html`; the engine warns about the duplicate id). In React or Vue, using a component
twice is the normal case, and each copy then needs ids of its own.

**Idea:** `ref.x` looks in the reader's own stage first, then on the page. Attributes stay as they are: this is smaller
than the `name` attribute of the scoped names note, which also covers repeated parts within one stage.

- **Decided (2026-12-23): not built, ids stay unique for the whole page.** It is HTML's own rule, and one slider can drive several stages without JavaScript. "First my stage, then the page" and "the nearest one" need a table to explain, and a `ref` that sees only its own stage loses the shared values. Copies of a scene need ids of their own (`docs/frameworks.html`). A `name` attribute can still be added later without breaking pages.
- **If picked up again:** the same id twice is still invalid HTML (it works, but validators complain); compiled expressions are shared between stages, so they must get their stage when they run; handlers and `toLocal()` need the same rule. Not prototyped.

## 3. Shapes That Everyone Can Reach

**Today:** shapes have `display: none`. A shape with `pxl-on-click` can't get the keyboard focus, not even with
`tabindex`, and Chrome's accessibility tree shows a scene as "Canvas" only.

**Tried** (`reachable.html`): with a box of 1 × 1 pixel instead, plus `role`, `tabindex` and `aria-label` written in
the page, the tree shows "image: Sales 42" and "button: Show details", and the shape takes the focus.

**Idea:** the engine does this by itself: a text is exposed with its content, and a shape with a click handler is a button that
reacts to Enter and Space.

- Can be added at any time; few pages would notice.
- **Open:** a focus ring drawn on the canvas, the box at the shape's real place (screen magnifiers, touch), the cost for many shapes, Firefox and Safari.

## 4. Values That Know Their Readers

**Today:** the engine keeps a list of readers and an order of sources, with extra rules for hidden groups, throttled
layers, stages out of view and `toLocal()`. Several frame loop faults of the hardening plan (L4, L5, L10–L12) come from
places where these rules meet.

**Idea:** as in modern frameworks ("signals"): a value notes what it reads while it is calculated, a change marks its readers,
and a value is calculated when something reads it. A hidden or throttled part costs nothing because nobody asks for it.

| 2,000 values per frame, without drawing (`tracked_values.js`) | Time |
|---|---|
| With `t`, a plain loop | 0.06 ms |
| With `t`, tracked | 0.35 ms |
| Reading one variable that changed, tracked | 0.24 ms |
| Nothing changed, tracked | 0.01 ms |

- **Not as a patch:** calculating on demand inside today's engine removed 113 lines, but 28 of 400 scenes with two stages still showed old values. In the case examined, `toLocal()` depended on containers, which can't wake their readers (prototype not kept).
- **Not now:** the hardening plan fixes the same faults with less risk. Worth picking up if such faults come back after it is built.

## 5. What Would Stay

- **Shapes as HTML elements.** 200 circles take 5 ms to create, 2,000 take 31 ms (a minimal custom element: 10 ms). Frameworks, browser tools and AI assistants know HTML.
- **Canvas 2D, not WebGL.** With gradient, stroke and shadow, WebGL draws 2,000 circles at 58 fps, canvas 2D at 5. But of 40 WebGL canvases on one page, Chrome gave up 24, and every layer is a canvas; text, paths and filters would have to be built again.

**Limits that remain with either:** a change redraws at least everything in front of it in its layer, visitors can't select or search
drawn text, thousands of shapes with effects stay slow, and HTML has no self-closing `<pxl-circle />`.
