# Stage Page: What's Left

Temporary note for `docs/stage.html`. Delete it when the page is done.

The outline and the rule for its examples are in `design/2026-12-11_canvas_containers_docs_plan.md` (§2, §4). Sections 1 (Coordinate System), 2 (Size on the Page) and 3 (Pausing) are done. Each section is reviewed in the browser before it is committed.

## Sections Left

4. **Tiny Stages:** logos and icons, thick strokes, `display: inline-block` with a width (check that `1.5em` works). Demo: Logo Width slider (24–120 px), toggle "Strokes: Thin / Thick". May need a CSS class: ask first.
5. **Pointer:** `mouseX`, `mouseY`, `isHovered`. Toggle "When the Pointer Leaves: Stay / Go Back".
6. **Out of View:** `t` per stage, `alwaysrender`; hands driven by `t` and by `time('s')`.
7. **Performance Monitor:** `fps`, `renderAvg`, `renderMax`, `load`. Motion toggle, Shapes slider driven by a page script.
8. **Accessibility:** prose and a snippet, no demo.
9. **Element Reference:** a Stage tab and a Values tab.

## When the Page Is Done

- Link to the Stage page from Installation §2, Animation §2 and the `alwaysrender` line in Frameworks (the Walkthrough links it already).
- Trim the TODO item "Layer Throttling … Docs" to the Layer part.
- Add a log line to the release plan, then run `node tools/check_plans.js`.

## Elsewhere

- The layer order demo from the first draft (two layers and a Layer Order toggle) is in `design/prototypes/2026-12-11_canvas_containers_docs/layer_order_demo.html` (plan §5 links it). Reuse it for the Layer page.
