# Shape Shadows With Blend: the Element Model

- **Status**: 🟢 **Decided** (2026-11-30, D1–D4 as recommended; next: build)
- **Date**: 2026-11-30
- **Related**: `design/done/2026-11-01_isolated_shape_compositing_plan.md` (the scratch canvas this plan reuses), `design/done/2026-11-12_layer_throttling_plan.md` (its monitor led here)
- **Target Implementation**: `js/elements/shape.js` (`needsIsolation()`, `renderIsolated()`), `js/compositing.js` (`pxl.applyCompositingState()`), `tests/render.html`, `tests/index.html`, `.agents/KILOPIXEL.md` §4, `.agents/ENGINE.md` §6.1, §6.2
- **Prototype**: `design/prototypes/2026-11-30_shape_effects/css_reference.html` (the same orb in CSS and in Kilopixel), `raw_canvas.html` with `run.js` (plain canvas: the ways to draw a shape with an effect, and their frame rate); `examples/test55.html` (eight orbs with a shadow and `blend="screen"`: today and the element model, switched by a button)

A shape with a shadow and a blend mode is drawn in the canvas model: the shadow and the shape are blended separately, so under `screen` the shadow shines through its own shape. CSS, SVG and design tools flatten the shape with its shadow and blend the result once (the element model), and that is what authors expect. Fix: draw such a shape with its shadow on the scratch canvas of isolated shapes and copy the result with only `alpha` and the blend. With a GPU it costs about 0.1 ms per shape and changes no frame rate; without one (software drawing, headless runs) it also removes a slow path (9 against 60 FPS). Decided: D1–D4 as recommended. Next: build (§7).

---

## 1. The Picture: Two Models

- **Canvas model** (the HTML spec's drawing model, per draw call): the shadow is composited with the blend mode, then the shape on its own with the same mode. Under `screen` the shadow brightens the shape it lies under. Kilopixel does this today on both paths: the direct draw, and the copy of an isolated shape (one `drawImage()` with shadow and blend).
- **Element model** (CSS and SVG): the element is rendered with its shadow or `filter` first, and the result is blended with the background once (filter, then clip, mask, opacity, then blend). Figma's layer blend modes work the same way.

`css_reference.html` shows one orb (dark fill, bright shadow, `screen`) four times: CSS `box-shadow` and CSS `filter: drop-shadow()`, both with `mix-blend-mode: screen`, look like the element model; Kilopixel today is a bright, almost white orb. A shadow lies behind its shape: an opaque shape covers it and doesn't let it shine through. Kilopixel's shapes are elements, and KILOPIXEL.md §4 already describes an isolated shape as "one unit, like an SVG group" whose shadow is that of the finished shape; the fix gives the element model to the blend too. With `mask` only the element model means something: `mask="destination-out"` with a shadow cuts once, shape and shadow together.

Without a blend or mask, both models draw the same picture. A `filter` with a blend already follows the element model on the canvas (the filter applies to the shape before it is composited), so filters stay as they are.

## 2. Performance

With a GPU there is no difference (Chrome 156 with an Intel Iris Xe, in the app's browser pane; Firefox seen by eye on `examples/test55.html`):

| With a GPU | FPS |
|---|---|
| `raw_canvas.html`, 1600 × 1600, every mode (shadow with `screen`, `filter`, `filter` with `screen`; direct, copied, on the scratch canvas) | 60 |
| `examples/test55.html`, before and after, alternated three times | 60 / 60 |
| `examples/test48.html` with and without its five shadows | 60 / 60 |

Without a GPU (headless Chrome with `--disable-gpu`, where canvases are drawn in software), a shadow with a blend mode and any canvas `filter` cost far more than the shape, whatever the blur, and almost none of it is Kilopixel's JavaScript, so `load` stays low (KILOPIXEL.md §13):

| `raw_canvas.html` without a GPU, five circles r 36 | direct | copy (isolated today) | on the scratch canvas (the fix) |
|---|---|---|---|
| shadow blur 40, `source-over` | 60 | 60 | 60 |
| shadow blur 40, `screen` | 9 (blur 8: 10) | 8 | 60, 2.2 ms JS |
| shadow blur 40, `lighter` | 10 | – | 60 |
| shadow blur 40, `destination-out` (a mask) | 60 | – | 60 |
| `filter` blur 8, `source-over` | 3.6 | 3.5 | – |
| `filter` blur 8, `screen` | 3.3 | 3.3 | 60, 2.0 ms JS |

On `examples/test48.html` without a GPU: 20 FPS at 13 % `load` as it is, 60 without the shadows or without `screen`. Software drawing is rare (no GPU acceleration, blocked graphics drivers, virtual machines, remote desktops, headless test runs): the fix removes that slow path for shadows, a side benefit, not the reason. Filters without a blend stay slow there; that is the browser's, and the docs can name it.

## 3. The Fix

```
today:  layer (direct) or scratch (isolated): draw   → shadow and blend applied together, per draw call
fix:    scratch: shadow, draw                       → layer: drawImage with alpha and blend / mask, no shadow
```

- **Which shapes** take the fixed path (D2): a shape with a visible shadow and a `blend` or `mask` other than `source-over`, whether it draws once or more (`needsIsolation()` gets this case besides today's rule).
- `pxl.applyCompositingState()` gets the shadow as a separate step, applied on the scratch canvas for these shapes; `filter` stays at the copy, as today.
- **The box** (D3): today's device box (hit box, padding, global matrix, rounded out, clamped to the canvas) grows by the shadow's reach: `|shadowx|`, `|shadowy|` plus 1.5 × `shadowblur` (the canvas blur's σ is half the blur; 3σ), × `u` × `dpr`. A shape without its own box keeps the whole canvas (today's rule): the grid and custom shapes without `getBoundingBox()`, rare with a shadow and a blend.
- `alpha` stays at the copy: shape and shadow are multiplied once, as today.

## 4. Decisions

All decided 2026-11-30 as recommended.

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | The picture of a shape with a shadow and a blend or mask | (a) element model: flattened, then blended once; (b) canvas model, as today | (a): what CSS, SVG and design tools draw, and Kilopixel's documented model for shapes |
| D2 | Which shapes take the fixed path | (a) every shape with a shadow and a blend or mask; (b) only shapes that draw more than once (today's isolated shapes) | (a): the same picture whether a shape draws once or more; (b) would leave a fill-only circle in the canvas model |
| D3 | The box | (a) grown by the shadow's reach (§3); (b) the whole canvas | (a): (b) costs a whole-canvas copy per shape |
| D4 | Isolated shapes with a shadow and no blend (fill and stroke; the shadow is applied at the copy today) | (a) the shadow on the scratch canvas too: one path; (b) as today | (b): both models draw the same picture without a blend, and the copy with a shadow is cheap with a GPU |

## 5. Tests

- `tests/render.html`: a fill-only circle with a shadow and `screen` over a colored background: inside the circle the pixel is the circle screened onto the background, not brightened by its shadow; at the shadow's reach outside it, the shadow's color.
- The box: a shadow with offset 60 and blur 30, probed at its far edge: the same as the direct path draws it (nothing cut off).
- `mask="destination-out"` with a shadow: the hole includes the shadow.
- `alpha="0.5"` with a shadow and a blend: shape and shadow at half alpha, as today.
- `tests/index.html`: `needsIsolation()` for a plain shadow (false), a shadow with `screen` (true), a shadow with a mask (true), a blend without a shadow on a fill-only shape (false), fill and stroke with a shadow and no blend (as today).
- `examples/test55.html`: "before" and "after" look the same after the build; its text changes with it.

## 6. Cost

| Where | Cost |
|---|---|
| Per shape with a shadow and a blend or mask, per draw | the scratch canvas (clear, draw with the shadow, copy): with a GPU about 0.08 ms of JavaScript more than today (`raw_canvas.html`: 0.6 against 0.2 ms for five shapes); without one about 0.4 ms, instead of the browser's slow path |
| Every other shape | none: `needsIsolation()` reads the values it reads today |
| Size | about 20 lines in `shape.js` and `compositing.js` |

## 7. Steps

1. Build: `needsIsolation()`, the shadow step in `applyCompositingState()`, the box; the tests of §5; KILOPIXEL.md §4 (the element model for a shadow with a blend), ENGINE.md §6.1, §6.2; `examples/test55.html` then shows the same picture on both sides, its text changes with it. No docs page changes: none has a shape with a shadow and a blend or mask (checked 2026-11-30); `examples/test48.html` changes slightly (its five handles).
2. Safari (iPhone), the browser not measured: `examples/test55.html` there, before and after the build (expected: the spec's canvas model before, like the others).

## Log

- 2026-11-30: 🟢 Decided: D1–D4 as recommended.
- 2026-11-30: re-scoped after measuring with a GPU: no frame rate difference there; the picture (D1) is the reason, the software slow path a side benefit; filters left out.
