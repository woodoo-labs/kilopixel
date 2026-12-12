# Kilopixel — TODO & Roadmap

Planned work only, one short item each; the plan holds the details. Rules: `design/README.md`; check: `node tools/check_plans.js`. Items have no numbers: other files name the plan, or an item without a plan by its title.

- **Status words** (as in the plans): 💬 **Discussion** (ideas, nothing decided) · 🟡 **Proposed** (complete plan, waiting for a decision) · 🟢 **Decided** (agreed, not built yet).

## Release 0.1: Scope
- **Status**: 🟢 **Decided**
- **Plan**: `design/2026-11-27_release_0_1_plan.md`
- What 0.1 needs: A decisions that would break pages later (text as a template and centered text, stage clock: built; negative sweep, shape filters in Safari, release policy), B features (animation started by events, `<pxl-path>`, `<pxl-image>`, `maxfps`, play / pause), C release work (`llms.txt`, npm package, 9 docs pages, arrows page); D the rest after 0.1, parked in `design/ideas/`.
- **Decided**: R1–R5 (plan §6). **Next**: the decision on shape filters in Safari; negative sweep is decided, to build.

## Frame Loop Hardening (Animation, Reactivity, Visibility)
- **Status**: 🟡 **Proposed**
- **Plan**: `design/2026-12-07_frame_loop_hardening_plan.md`
- A review found faults where time, refs, motion, hidden elements, DOM moves and observers meet: a moved stage runs several frame loops, a visible stage can stay frozen, a reader that fails while connecting stays dead, hidden groups redraw their layer, adding to a large layer is slow. Reproduced, with a prototype and two fuzzers.
- **Open**: D1–D6 (plan §5). **Next**: the decisions, then plan §8; before 0.1, because D1, D3 and D5 change what pages may rely on.

## Negative Sweep, Translucent and Dashed Arrowheads
- **Status**: 🟢 **Decided**
- **Plan**: `design/2026-11-16_negative_sweep_arrowheads_plan.md`
- The sign of `sweep` becomes the direction of circles and ellipses (today `sweep="-90"` draws three quarters, and a `spring()` sweep going back to 0 flashes an almost full pie); `alpha` on an arrow draws it isolated (no darker overlap); a start head no longer moves the dashes; polyline heads skip end segments shorter than half the stroke width.
- **Decided**: D1, D2 (plan §8). **Next**: plan §9 steps 4–6 (steps 1–3 built), all before 0.1.

## Shape Filters in Safari
- **Status**: 💬 **Discussion** (no plan yet)
- Safari has `ctx.filter` only behind its "Canvas Filters" feature flag, off by default, so `filter` on a shape draws nothing extra for its visitors; filters on layers are CSS and work. With the flag on, `tests/render.html` passes 56/56 on an iPhone (2026-11-22). `docs/filter.html` says so and points to layer filters; the engine warns once per page when a shape's filter meets a canvas without filters.
- **Next**: decide whether `blur()` and `dropShadow()` on shapes get a fallback in Safari (the canvas shadow, or the layer's filter). Background: `design/done/2026-11-20_custom_shapes_plan.md` §5.3.

## SVG Paths and Icons (`<pxl-path>`)
- **Status**: 🟡 **Proposed**
- **Plan**: `design/2026-09-30_path_element_plan.md`
- SVG path data through the browser's `Path2D`: icons copied from Figma, Lucide or Heroicons, `viewbox` (animated for sprite sheets), non-scaling stroke, 9-point anchor.
- **Next**: bring the code sketches up to date with today's engine.

## Images (`<pxl-image>`)
- **Status**: 💬 **Discussion** (no plan yet)
- PNG, JPEG, WebP and complex SVGs through `ctx.drawImage()`, with `contain` / `cover` fitting and anchors.
- **Notes**: images that arrive late (what to draw before loading, the box before the size is known, one image per `src`, failed loads): `design/done/2026-11-06_text_box_accuracy_plan.md` §7.

## Docs: Stage, Layer, Group
- **Status**: 🟢 **Decided**
- **Plan**: `design/2026-12-11_canvas_containers_docs_plan.md`
- Each page teaches what its element owns; shapes in snippets only where they read the element's values. Stage page: coordinate system, then size on the page, without a shape; the lead names stage, layers, shapes once.
- **Decided**: D1–D3 (plan §7). Stage sections 1 and 2 built. **Next**: Stage sections 3–8 (plan §4), then Layer and Group.

## Layer Throttling (`maxfps`) and Per-Layer Metrics: Docs
- **Status**: 🟢 **Decided** (engine built; the docs are left, D5)
- **Plan**: `design/done/2026-11-12_layer_throttling_plan.md`
- **Next**: with the Stage and Layer pages (release plan C3): `maxfps` with "when to use it" (plan §2) and the layer's metrics on the Layer page; the stage's metrics, frame counting and what isn't measured on the Stage page (plan §4, D5).

## Play, Pause and Stepping
- **Status**: 💬 **Discussion** (no plan yet)
- Control the stage's clock `t` (`design/done/2026-12-04_stage_clock_plan.md`) like a `<video>`: `paused` on `<pxl-stage>` (attribute and property, so `pxl-on-click="ref.main.paused = !ref.main.paused"` works), a settable time for seeking and stepping forward and backward, maybe a playback rate; pausing for `prefers-reduced-motion`.
- **Open**: stepping backward only works for values that are functions of `t`, not for state carried between frames (self-references with `t`, `follow()`, `spring()`, `random()`, `time()`): decide in the plan for this item. Hover and handlers keep working while paused.
- **Next**: a plan.

## AI Discoverability (`llms.txt`)
- **Status**: 🟢 **Decided** (one source, no plan yet; build it with the first release)
- `docs/llms-full.txt` generated by `build.js` from `reference/KILOPIXEL.md`: lines marked internal (e.g. `ref.<id>.pN`) left out, repo links turned into docs links; `tools/check_build.js` checks it is up to date. `docs/llms.txt` is a short hand-written index (what Kilopixel is, links to `llms-full.txt`, installation and element pages). No second hand-written guide.
- **Later**: a "Using Kilopixel with AI" page; the root `README.md` extended for npm, and typings, with the npm package (next item).

## Distribution and More Framework Smoke Pages
- **Status**: 🟢 **Decided**
- **Plan**: `design/done/2026-10-30_framework_compatibility_plan.md` (plan §26.3, plan §28)
- Smoke pages for Svelte 5 and Lit (Lit also with a stage in a shadow root; `tests/smoke/README.md` "Adding a Framework"); the Angular app in `tests/smoke/angular/` when an Angular user appears or to measure zone.js; the npm package (`exports`, `sideEffects`, typings) together with publishing.

## Arrowheads Docs Page (`docs/arrows.html`)
- **Status**: 🟢 **Decided** (page in progress)
- **Plan**: `design/done/2026-10-14_unified_arrowhead_geometry_plan.md` (the geometry)
- Done: sections 1–4 (sizing, styles, caps, joins), the cross-links from the shape pages.
- **Open**: a "Rules & Edge Cases" section (small heads, open paths only, no `stroke` means no heads, short paths: the negative sweep plan), dashed and animated arrows.
- **Parked**: rounded corners for filled heads (`arrowjoin`), `design/ideas/2026-10-15_arrowcap_arrowjoin_plan.md`.

## Grid Density and Labels
- **Status**: 💬 **Discussion** (no plan yet; decide with the Grid docs page, release plan C3)
- Only `step <= 0` is guarded. Measured (800 px stage): lines are one path (20,000 in 3 ms), labels one `fillText()` each (about 6 µs), growing with the square of the density: `step="1" major="5" labels` 67 ms per frame, zoomed out to 0.01 530 ms; an animated `zoom` near 0 can draw millions of lines.
- **Options**: A leave out what can't be seen (lines under 1 device pixel apart; labels that overlap or are under about 6 px); B fixed limits (5,000 lines per direction, 1,000 labels).
- **Labels** add up `x += step`: `step="0.1" major="3"` shows `0.30000000000000004`; compute each from its index and round.

## Degree and Radian Helpers
- **Status**: 💬 **Discussion** (small, no plan)
- `deg()` / `rad()` in expressions: attributes use degrees, `sin()`, `cos()` and `atan2()` radians.
