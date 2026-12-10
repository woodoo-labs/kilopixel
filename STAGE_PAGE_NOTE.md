# Stage Page: What's Left

Temporary note for `docs/stage.html`. Delete it when the page is done.

Section 1 (Width 1000) is done. Each section is reviewed in the browser before it is committed.

## Sections

2. **Height and Ratio:** height is `1000 / ratio` (default `16 / 9`), read as `ref.<stage>.height`. Demo: Ratio dropdown, corners, width and height arrows (sky colors). Callouts: background and border come from CSS; a parent sized by its content gives the stage the 300 fallback width (link to Installation §2).
3. **Tiny Stages:** logos and icons, thick strokes, `display: inline-block` with a width (check that `1.5em` works). Demo: Logo Width slider (24–120 px), toggle "Strokes: Thin / Thick". May need a CSS class: ask first.
4. **Pointer:** `mouseX`, `mouseY`, `isHovered`. Toggle "When the Pointer Leaves: Stay / Go Back".
5. **Out of View:** `t` per stage, `alwaysrender`; hands driven by `t` and by `time('s')`.
6. **Performance Monitor:** `fps`, `renderAvg`, `renderMax`, `load`. Motion toggle, Shapes slider driven by a page script.
7. **Accessibility:** prose and a snippet, no demo.
8. **Contents:** short, prose and a snippet. The layer-order demo belongs on the Layer page.
9. **Element Reference:** a Stage tab and a Values tab.

## When the Page Is Done

- Link to the Stage page from Installation §2, Animation §2 and the `alwaysrender` line in Frameworks.
- Trim the TODO item "Layer Throttling … Docs" to the Layer part.
- Add a log line to the release plan, then run `node tools/check_plans.js`.

## Elsewhere

- The old section 1 ("Contents", two layers and a Layer Order toggle) is in `scratch/stage_page/layer_order_demo.html` on the first laptop only. Reuse it for the Layer page.
- Section 1 is the last section for now, so shrinking its stage shortens the page and the slider can jump. It should go away once section 2 exists; check it then.
