# Kilopixel — TODO & Roadmap

Planned work only, one short item each; the plan holds the details. Rules: `design/README.md`; check: `node tools/check_plans.js`. Items have no numbers: other files name the plan, or an item without a plan by its title.

- **Status words** (as in the plans): 💬 **Discussion** (ideas, nothing decided) · 🟡 **Proposed** (complete plan, waiting for a decision) · 🟢 **Decided** (agreed, not built yet).
- **Order until 0.1**: 1. docs: Layer, Group · 2. decisions: shape filters in Safari, the grid redesign · 3. `<pxl-path>`, `<pxl-image>` · 4. docs: Transforms, Grid, References (with variables), Events (with dragging), the rest of Arrowheads · 5. `llms.txt`, the npm package, the release.

## Release 0.1: Scope
- **Status**: 🟢 **Decided**
- **Plan**: `design/2026-11-27_release_0_1_plan.md`
- What 0.1 needs: A decisions that would break pages later (text as a template and centered text, stage clock, negative sweep, engine hardening, `visible`: built; shape filters in Safari, release policy), B features (animation started by events, `maxfps`, play / pause, setting the time, scene checker: built; `<pxl-path>`, `<pxl-image>`), C release work (`llms.txt`, npm package, 9 docs pages, arrows page); D the rest after 0.1, parked in `design/ideas/`.
- **Decided**: R1–R5 (plan §6). **Next**: the decision on shape filters in Safari.

## Shape Filters in Safari
- **Status**: 💬 **Discussion** (no plan yet)
- Safari has `ctx.filter` only behind its "Canvas Filters" feature flag, off by default, so `filter` on a shape draws nothing extra for its visitors; filters on layers are CSS and work. `docs/filter.html` says so and points to layer filters; the engine warns once per page when a shape's filter meets a canvas without filters.
- **Next**: decide whether `blur()` and `dropShadow()` on shapes get a fallback in Safari (the canvas shadow, or the layer's filter). When Safari turns canvas filters on, the clip around filtered shapes comes back there (`pxl.hasCanvasFilter()`): check that a translucent group with a shadow and a filter isn't opaque. Background: `design/done/2026-11-20_custom_shapes_plan.md` §5.3.

## Dashed Arcs in Safari
- **Status**: 🟢 **Decided** (wait for Apple, no workaround)
- Safari on iOS 27 and macOS 27 ignores `linedash` on an open circle arc, e.g. `docs/circle.html` section 4: [WebKit bug 333223](https://bugs.webkit.org/show_bug.cgi?id=333223), fixed in WebKit's source on 2026-12-11, not in Safari 27.2.
- **Next**: at the end of January 2027 and before the release, open `design/prototypes/2026-11-27_release_0_1/safari_dashed_arc.html` on the iPhone. No row says SOLID: remove this item. Still solid at the release: draw dashed circles with `ellipse()` in `traceArc()` (same pixels in Chrome).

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
- Each page teaches what its element owns; shapes in snippets only where they read the element's values or show its effect. Stage page: coordinate system, then size on the page; the lead names stage, layers, shapes once.
- **Decided**: D1–D3 (plan §7). The Stage page is built. **Next**: Layer, then Group, which also gets the effects of a group (`design/done/2026-12-26_group_effects_plan.md` §10): the rule, group or layer, cutting a picture with several shapes, and how the pages on effects sort "Layer Level" and "Shape Level".

## Masks That Show Nothing Yet
- **Status**: 🟡 **Proposed**
- A circle with `r="0"`, or a text that is empty or not yet revealed, erases nothing as a mask that erases (`destination-in`, `source-in`, …) when it is drawn directly: the whole picture shows until the circle grows. With a stroke, in a group with the mask, or at `alpha="0"` it is right (`test.known()` in `tests/index.html`, "erasing masks").
- **Next**: decide, then fix: such shapes go through the scratch canvas (one line in `Shape.needsIsolation()`, some GPU time for each).

## Layer Throttling (`maxfps`) and Per-Layer Metrics: Docs
- **Status**: 🟢 **Decided** (engine built; the docs are left, D5)
- **Plan**: `design/done/2026-11-12_layer_throttling_plan.md`
- **Next**: on the Layer page (release plan C3): `maxfps` with "when to use it" (plan §2) and the layer's metrics. The stage's metrics are on the Stage page.

## Docs: What the Engine Hardening Changed
- **Status**: 🟢 **Decided** (the engine is built, the pages can be written)
- **Plan**: `design/done/2026-12-22_engine_hardening_plan.md` (§11: the list, page by page)
- The existing pages are up to date. Left: points for the Layer, Group and Events pages and for the section on variables (References page).
- **Next**: each point together with its page, before 0.1.

## Playback Rate and Reduced Motion
- **Status**: 💬 **Discussion** (no plan yet)
- Left over from play, pause and stepping: a stage that plays slower or faster, and one that pauses for visitors who set `prefers-reduced-motion`. A page can combine `paused` and `t` today to show them a good still picture.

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
- Done: sections 1–5 (sizing, styles, caps, joins, rules & edge cases: translucent and dashed arrows, short paths, polyline ends), the cross-links from the shape pages.
- **Open**: small heads (narrower than the stroke) and animated arrows.
- **Parked**: rounded corners for filled heads (`arrowjoin`), `design/ideas/2026-10-15_arrowcap_arrowjoin_plan.md`; heads on dense or jittery polylines (pen strokes, noisy data), `design/ideas/2026-12-13_universal_arrow_path_plan.md`.

## Docs: Dragging Shapes
- **Status**: 💬 **Discussion** (no plan yet; a section of the Events page, release plan C3)
- Shapes and groups can be dragged without engine support: `isPressed`, `ref.<stage>.mouseX` / `mouseY`, a `<pxl-var>` per coordinate, `pxl-on-down` / `pxl-on-up` (keeps the grab offset). In transformed groups: `toLocal(ref.main, 'mouseX')`. Open: the cursor (`pointer` by default, `grab` is the convention).

## Docs: Gallery
- **Status**: 🟢 **Decided** (built with 9 examples: `design/done/2026-12-16_gallery_plan.md`; what is left follows its rules)
- More examples, sorted with `tools/examples_overview.js`: the square docs showcases and test pages, then pictures of `examples/gallery/`, `examples/gallery2/` and test pages adapted to square in plain HTML (plan §6); then remove `examples/gallery/` and `examples/gallery2/`.
- **Open**: a showcase exists on its docs page and in the gallery: keep both, or the docs page links to the gallery.

## Text: Readable Size (`ref.<text>.w` / `h`)
- **Status**: 🟢 **Decided** (small, no plan; may follow after 0.1)
- A text's real size in its own units, for a box, a line or an icon next to it: `w="ref.title.w + 60"`. **Read-only**, like `tx`: assigning it in a handler warns.
- `w`: the widest line, as canvas `measureText().width`; `h`: lines × `size` × `lineheight`. Not the bounding box: it is tight around the letters (at size 40, "ace" 21 high, "Ågy" 43).
- Tried (+0.15 KB gzipped): two getters that lay out through `Layer.prepareShape()`; `pxl.fontsArrived()` marks such texts as changed.
- **Next**: build it (the rename to `wrap` is done), with its docs: a section with an example in `docs/text.html`, and the reference (§3.6, §11.6); both say "read-only".

## Grid Density and Labels
- **Status**: 💬 **Discussion** (redesign of the grid: a short plan before 0.1, because attributes may change)
- Only `step <= 0` is guarded. Lines are one path (20,000 in 3 ms), labels one `fillText()` each (6 µs), growing with the square of the density: 347 ms per frame at `zoom="0.03"`; an animated `zoom` near 0 can draw millions of lines.
- **Options**: A leave out what can't be seen (lines under 1 device pixel apart; labels under 3 px or closer than their size: 0.2 ms, tried); B fixed limits (5,000 lines per direction, 1,000 labels).
- **Labels** add up `x += step`: `step="0.1" major="3"` shows `0.30000000000000004`; compute each from its index and round.

## Degree and Radian Helpers
- **Status**: 💬 **Discussion** (small, no plan)
- `deg()` / `rad()` in expressions: attributes use degrees, `sin()`, `cos()` and `atan2()` radians.
