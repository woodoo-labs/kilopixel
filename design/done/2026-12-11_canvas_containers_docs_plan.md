# Docs Pages for Canvas & Containers: Stage, Layer, Group

- **Status**: ✅ **Implemented** (2027-01-01, D1–D3 as proposed; all three pages are written)
- **Size**: feature (three docs pages and a rule for what their examples show)
- **Related**: `design/2026-11-27_release_0_1_plan.md` (C3), `design/done/2026-11-12_layer_throttling_plan.md` (§2, §4, D5)

The three pages under "Canvas & Containers" in the sidebar. Each page teaches only what its element owns. A shape
appears in a snippet only where it reads a value of that element or makes its effect visible. The stage page names the structure (stage,
layers, shapes) once, in its lead, and opens with the coordinate system, then the size on the page.
**Decided**: D1–D3 as proposed (§7). All three pages are built.

---

## 1. Problem

The first draft of `docs/stage.html` split the stage's geometry by axis: "1. Width 1000", "2. Height and Ratio". Both
demos drew an orange circle, so both snippets needed a `<pxl-layer>` that the page never explained, and the circle
taught a shape's radius, not the stage. Nothing said where the origin is or which way y points. The Layer and Group
pages will meet the same questions, so they get one rule.

## 2. The Rule

- **Each page teaches what its element owns** (table in §3). Attributes the element shares with others (the ten
  transform attributes, `visible`) are taught where they are owned and only linked from the others.
- **Shapes in snippets only as readers or as content of the topic.** On the Stage page a shape appears when it reads a
  stage value (`mouseX`, `height`, `t`) or shows what the stage does to its content (the drawing that scales, section 3).
  In sections 2 and 3 the shapes aren't the topic, so each is one line, paint last: an exception to
  `docs/DOCS_STANDARDS.md` §3 for these examples only. On the Layer and Group pages shapes are needed, because a layer's or group's
  effect only shows on its content.
- **The stage's own markers are not content.** Grid, origin, corners, dimension arrows and their labels show the
  coordinate system and stay out of the snippets (`docs/DOCS_STANDARDS.md` §3). A snippet without content writes
  `<!-- Layers with shapes -->` inside the stage, as in walkthrough section 1.
- **The structure is named once,** in the Stage page's lead: a stage holds layers, layers hold shapes, with links to
  the Layer page and the walkthrough. Later sections use layers without explaining them again.

## 3. What Each Element Owns

| Page | Owns | Shapes in snippets |
|---|---|---|
| **Stage** | the coordinate system (width 1000, origin, height from `ratio`), the size on the page, the clock (`t`, out of view, `alwaysrender`), the pointer (`mouseX`, `mouseY`, `isHovered`), the performance monitor, accessibility | as readers of stage values, or to show the scaling |
| **Layer** | its own canvas, stacking order, redrawing only on a change (moving shapes in their own layer), compositing with CSS (`alpha`, `blend`, `filter`), `visible`, `maxfps`, its own metrics | yes |
| **Group** | moving children together, nesting, states and handlers for the whole group (a button with its label), effects on the group as one picture (`design/done/2026-12-26_group_effects_plan.md` §10) | yes |
| **Transforms** (C3, one page) | the ten transform attributes, the same on layers, groups and shapes: center and offset, transform order | yes |

## 4. Stage Page

| # | Section | Demo |
|---|---|---|
| 1 | **What Goes Where:** what a stage, a layer and a group can hold, as a table and a tree | none |
| 2 | **Coordinate System:** width 1000 at any size, origin `(0, 0)` top left, x to the right, y downward, height `1000 / ratio` (`16 / 9` gives 562.5), `ref.<stage>.height`, numbers without units | Ratio dropdown; two circles, `y="300"` and `y="ref.main.height / 2"`: only the second stays centered; origin, width and height arrows |
| 3 | **Size on the Page:** CSS width on the parent or on the stage, inline style and `stage.style.width`; the drawing scales, the numbers stay (a tenth of a number is a percentage of the width). Callout: background and border from CSS; a parent sized by its content: one sentence, linked to Installation §2 | CSS Width slider, toggle "Apply Width On: Parent / Stage"; a circle, a text and a thick line that scale |
| 4 | **Tiny Stages:** icons, logos and sparklines next to text: thick strokes, widths in `em`, centered in a flex heading, `inline-block` in running text. Three tabs, each with its own snippet, controls and stage, because they are separate uses (one combined snippet was 44 lines long) | Font Size (in `em`) first in every tab, the stage follows; then Icon: nine line icons, animated only where the motion has a meaning, Icon Width, Stroke Width; Logo: nine animated logos at once, a click shows the code of one, Logo Width; Sparkline: nine small charts, live values move, finished data appears once, Sparkline Width |
| 5 | **Pausing:** `paused`, a play button as one line of code, `inert` (`design/done/2026-12-17_stage_paused_plan.md`) | Paused toggle; a turning square |
| 6 | **Setting the Time:** `t` on the stage: a still picture, start again, step; from JavaScript `stage.t = 3`. Callouts: clicks aren't undone, a time slider with many moving shapes (`design/done/2026-12-22_engine_hardening_plan.md` §6.1) | Time slider, Paused toggle; a square on a path |
| 7 | **Out of View:** `t` per stage, `alwaysrender`, `time()` for clocks | two clock hands, driven by `t` and by `time('s')`; toggle "Always Render" |
| 8 | **Pointer:** `mouseX`, `mouseY` (the middle of the stage until a pointer comes); one line each on `follow()`, `toLocal()` and `isHovered` | Distance and Radius sliders; a circle beside the pointer |
| 9 | **Performance Monitor:** `fps`, `renderAvg`, `renderMax`, `load` | Motion toggle, Shapes slider (page script) |
| 10 | **Accessibility:** `role="img"`, `aria-label`, `aria-hidden`, data as HTML next to the stage (screen readers may skip what is inside a picture) | snippet, no demo |
| 11 | **Element Reference** | tabs "Attributes" and "Read with ref" |

- The order goes from the structure (1) to size (2–4) to time (5–7) to the pointer (8).
- No buttons on the stage in sections 5 and 6: they hid the one attribute each section is about. A play button and
  `isHovered` are explained on the Events page (section "Buttons", release plan C3).
- "What Goes Where" (2026-12-31) replaces the dropped section "Contents": the lead names neither groups nor variables. The Layer and
  Group pages link to it; the layer order demo belongs on the
  Layer page.
- The first version of sections 2 and 3 had no shapes: the demo of section 2 repeated walkthrough section 1, and in
  section 3 there was no drawing to see shrink. Both got shapes on 2026-12-18.

## 5. Layer and Group Pages

**Layer** (written 2026-12-31, `docs/layer.html`):

| # | Section | Demo |
|---|---|---|
| 1 | **Stacking Layers:** order in the stage, `stage.append(layer)` | which of two layers is in front (from `design/prototypes/2026-12-11_canvas_containers_docs/layer_order_demo.html`, without its variable) |
| 2 | **Moving and Still Shapes:** a layer is drawn as a whole; when a second one helps | One Layer / Two Layers with the stage's `renderAvg` and `load`; 1000 still circles: about 5 ms and 0.2 ms |
| 3 | **Still Layers Stay Reactive:** redrawn on a change, then at rest; clicks and hover work | a still layer (a click changes the color, a slider the radius) next to a moving one, with their `fps` |
| 4 | **Effects on a Layer:** `alpha`, `blend`, `filter`, `visible`, applied to the finished picture; no mask, no shadow attributes | all four on one layer in front of a bar |
| 5 | **Moving a Layer:** its center is `(0, 0)` inside | x, y, rotate, zoom |
| 6 | **Limiting Redraws:** `maxfps`, when to use it, and that `0` means no limit (throttling plan §2) | the same square in a limited and a free layer, with their `fps` |
| 7 | **Element Reference** | tabs "Attributes" and "Read with ref" |

No showcase: the page is about structure and speed, not about a look.

**Group** (written 2027-01-01, `docs/group.html`):

| # | Section | Demo |
|---|---|---|
| 1 | **Moving Shapes Together:** the center is `(0, 0)` inside; a plain group costs nothing | x, y, rotate, zoom; a third shape outside the group stays |
| 2 | **Groups in Groups:** each group counts from the one around it | an arm: the forearm is a group inside the upper arm |
| 3 | **One Button:** handler and states on the group, so the label belongs to it | the handler on the group or on the rect, with a counter |
| 4 | **Effects on a Group:** a plain group only moves its shapes, one with an effect becomes one picture; group or layer; masks (links) | the same effects on the group or on each shape |
| 5 | **Showing and Hiding:** `visible`; values of a hidden group stay current for others | a hidden square that another one follows |
| 6 | **Element Reference** | tabs "Attributes" and "Events" (shared with the shapes) |

No showcase, as on the Layer page.

## 6. Options Weighed

| Question | Options | Choice and why |
|---|---|---|
| Split of the stage's geometry | by axis (width, height) / inside and outside (coordinate system, size on the page) | **inside and outside:** `ratio` belongs to both sides, and each section then has one idea |
| Content in Stage demos | a shape as example content / the stage's markers only | **shapes** (2026-12-18, first: markers only): a reader of the height and a drawing that scales show what markers can't; the lead names layers and shapes, so a snippet may use them |
| Explaining the structure | a section "Contents" / one sentence in the lead | **the lead:** one sentence is enough before the Layer page, and later demos may then use layers |

## 7. Open Decisions

| # | Question | Options | Proposal |
|---|---|---|---|
| D1 | Order of sections 1 and 2 | coordinate system first / size on the page first | **coordinate system first:** "width 1000" is the idea every other page relies on |
| D2 | Tiny Stages | its own section / part of "Size on the Page" | **own section:** its own demo (thick strokes at 24 px) and maybe a CSS class |
| D3 | Walkthrough section 1 | keep it / shorten it to the idea with a link to the Stage page | **keep it for now:** the walkthrough is read in order; revisit when the Stage page is done |

## 8. Done When

- Stage, Layer and Group pages written by §4 and §5; `node tools/run_tests.js` passes (page sweep without console
  messages), `node tools/check_pages.js` finds nothing.
- Links to the Stage page from Installation §2, Animation §2 and the `alwaysrender` line in Frameworks; the sidebar
  entries for Layer and Group link their pages.
- `maxfps` and the layer's metrics are on the Layer page (throttling plan D5; done).
