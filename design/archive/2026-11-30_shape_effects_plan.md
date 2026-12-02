# Shape Shadows With Blend or Mask: the Element Model

- **Status**: ⚪ **Dropped** (2026-12-02, the canvas model stays; no engine change)
- **Date**: 2026-11-30, rewritten 2026-12-02
- **Related**: `design/done/2026-11-01_isolated_shape_compositing_plan.md` (shapes that draw more than once), `design/done/2026-11-26_isolation_box_plan.md`, `design/done/2026-11-12_layer_throttling_plan.md` (its monitor led here)
- **Prototype**: `design/prototypes/2026-11-30_shape_effects/`: `models.html` (every mode in both models; fill and stroke, filter order, soft mask), `many_shapes.html` with `run_many.js` (50–600 shapes, every drawing path), `css_reference.html` (one orb in CSS and Kilopixel), `raw_canvas.html` with `run.js` (five shapes without a GPU); `examples/test55.html` (shape blend against layer blend)

A shape with a shadow and a `blend` or `mask` is drawn in the canvas model: the shadow is composited with the mode, then the shape. CSS and SVG flatten shape and shadow first and composite once (the element model). The plan proposed the element model for shapes; dropped: the canvas model is consistent already, matches Kilopixel's canvas vocabulary and Konva, and the element look is one layer away (`blend` on a layer). Left open: many shapes with a shadow are slow in Chrome even with a GPU (§4), parked in `design/ideas/2026-11-28_small_ideas_note.md` §3.

---

## 1. The Two Models

- **Canvas model** (the HTML spec, per draw call): the shadow is composited with the mode, then the shape with the same mode. Under `screen` the shadow brightens the shape it lies under; under `lighter` shape and glow add up to a hot core.
- **Element model** (CSS, SVG): the element is painted with its shadow or `filter` first, and the result is composited once (filter, clip, mask, opacity, blend).

Kilopixel today: a shape is first made into one image (isolation makes fill, stroke, arrowheads and text lines one unit when it draws more than once), and its shadow, `blend` and `mask` then act on that image as the canvas does. The rule is the same for shapes that draw once and more than once.

Where the two models differ (`models.html`, a dark circle with a bright offset shadow over colored stripes):

| Mode | Canvas and element model |
|---|---|
| every `blend` (`screen`, `lighter`, `multiply`, …) | differ: the shadow shows through the shape |
| `destination-in`, `source-in`, `copy` | differ: only where shape and shadow overlap survives |
| `source-out`, `destination-atop`, `xor` | differ |
| `destination-out`, `source-atop` | the same (both compose like painting one after the other) |
| `destination-over` | the same over an opaque background |

Without a blend or mask both models draw the same picture. A `filter` with a blend already follows the element model, because the canvas filters before it composites.

## 2. Other Systems

There is no common answer; the closest neighbors draw like Kilopixel.

| System | Model |
|---|---|
| Canvas 2D | canvas model |
| Konva (source read 2026-12-02) | canvas model for uncached shapes; for fill and stroke with opacity or a shadow it draws them into a buffer and applies shadow, opacity and blend when copying it: Kilopixel's isolation, also the canvas model. A `cache()`d shape bakes its shadow into the cache and blends once: the element model. The picture depends on a performance switch |
| CSS, SVG | element model, in a fixed order; `box-shadow` is not painted under the box itself |
| PixiJS, Skia | element model where the shadow is a filter (rendered to a texture, or an image filter before the paint's blend) |
| Photoshop (and Figma, not checked) | a third way: the shadow is an effect with its own blend mode, and options decide whether the layer knocks it out |

## 3. Decision

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | The picture of a shape with a shadow and a blend or mask | (a) element model: flattened, then composited once; (b) canvas model, as today | (b), reversed 2026-12-02 from (a) of 2026-11-30 |

Why (b):

- **Consistent already.** "One image per shape, then canvas compositing" holds for every shape; (a) would not have been needed for consistency.
- **Canvas vocabulary.** `blend` and `mask` take `globalCompositeOperation` names and `shadowblur` is the canvas blur (σ is half of it). Authors who use them bring canvas habits, like the `lighter` glow with a hot core, which (a) takes away. Copying CSS would stay partial anyway (`box-shadow` knockout, CSS blur sizes).
- **The element look exists:** the shapes in their own layer with `blend` (CSS on the canvas, every browser; `examples/test55.html`), or `filter="dropShadow(…)"` with `blend` on the shape (not in Safari, TODO "Shape Filters in Safari").
- **(a) costs more than the first version of this plan said** (`models.html`): with the shadow drawn on the scratch canvas, a shape that draws more than once casts its stroke's shadow onto its fill, and avoiding that takes a second pass with a shadow on `drawImage()`, the slow call of §4; and a `filter` at the copy then applies to the shadow too, but only when a blend is set.
- Speed doesn't decide it: both models can be drawn through the scratch canvas (§4).

Masks with a shadow look odd in the canvas model (`destination-in` keeps only the overlap of shape and shadow). It is a rare combination; the docs name it.

## 4. Performance

The cost in Chrome depends on which canvas call carries the shadow, not on the model. `many_shapes.html`: small shapes (r 8, shadow blur 12) on a 1600 × 1600 canvas, headless Chrome on the GPU (Intel Iris Xe, Direct3D 11, `GPU=1 run_many.js`), 2026-12-02:

| 200 shapes | FPS | JS per frame |
|---|---|---|
| shadow, `source-over`, direct | 60 | 0.7 ms |
| shadow, `lighter`, direct (Kilopixel, draws once) | 7 | 2.0 ms |
| shadow, `screen`, direct | 5 | 2.5 ms |
| shadow, `lighter`: shape and shadow on the scratch, copied with `lighter` (element model) | 50–59 | 3–4 ms |
| shadow, `lighter`: the shadow alone on the scratch (`source-over`), copied with `lighter`, then the shape directly (canvas model, same picture as direct) | 54 | 3.5 ms |
| fill and stroke, shadow, `source-over`: plain on the scratch, copied with the shadow (Kilopixel, isolated) | 23 | 3.6 ms |
| the same in two passes (element model) | 21 | 4.6 ms |

- A shadow on a path with `source-over` is fast; with any other mode, and on `drawImage()`, it is slow, also with a GPU. With five shapes (the first version of this plan, in the app's browser pane) none of it shows: 60 FPS on every path.
- 600 shapes: direct with `lighter` 3 FPS, either scratch path about 20.
- Without a GPU (`run_many.js` without `GPU=1`) every path with a shadow and a blend stays below 9 FPS from 50 shapes on, so software drawing decides nothing here. Five shapes: `raw_canvas.html` (9 FPS direct, 60 on the scratch).
- No path allocates per frame (numbers into `setTransform()` and `drawImage()`, the box unrolled). A second pass would need a second scratch bitmap up to the layer's size (about 10 MB at 1600 × 1600).

Not measured yet: a visible Chrome, Firefox, Safari, and the same through Kilopixel (a scene with many shapes). If the visible browsers confirm it, two fast paths would keep today's picture: for a shape that draws once, the shadow alone on the scratch canvas (the fifth row); for isolated shapes with a shadow (common in diagrams: fill, stroke and a drop shadow) a way that avoids the shadow on `drawImage()` is not known yet. That would be its own plan.

## Log

- 2026-12-02: ⚪ Dropped: canvas model kept (D1 reversed, old D2–D4 with it); the performance question parked.
- 2026-11-30: 🟢 Decided: element model, D1–D4 as recommended.
