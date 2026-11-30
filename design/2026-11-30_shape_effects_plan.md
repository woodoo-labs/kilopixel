# Shape Effects on the Scratch Canvas: Shadow and Filter With Blend

- **Status**: 🟡 **Proposed** (2026-11-30, D1–D5 with recommendations; first a measurement with a GPU, step 1)
- **Date**: 2026-11-30
- **Related**: `design/done/2026-11-01_isolated_shape_compositing_plan.md` (the scratch canvas this plan reuses), `design/done/2026-11-12_layer_throttling_plan.md` (its monitor found the problem)
- **Target Implementation**: `js/elements/shape.js` (`needsIsolation()`, `renderIsolated()`), `js/compositing.js` (`pxl.applyCompositingState()`), `tests/render.html`, `tests/index.html`, `.agents/KILOPIXEL.md` §4, `.agents/ENGINE.md` §6.1, §6.2
- **Prototype**: `design/prototypes/2026-11-30_shape_effects/raw_canvas.html` with `run.js` (plain canvas, no Kilopixel: the three ways to draw a shape with an effect); `examples/test55.html` (eight orbs with a shadow and `blend="screen"`: today, and the picture and cost of the fix, switched by a button)

A canvas shadow together with a blend mode (`screen`, `lighter`, …), and a canvas `filter` even alone, make the browser work far beyond the shape: five small shadowed circles with `screen` drop a 1600 × 1600 canvas from 60 to 9 FPS, whatever the blur. Kilopixel's own time hardly changes, so `load` stays low while frames drop. Fix: draw the shadow and the filter on the small scratch canvas of isolated shapes and copy the result with only `alpha` and the blend: 60 FPS. The picture then follows the element model (shape and shadow flattened, then blended once, like CSS and SVG). Next: measure the prototype with a GPU (step 1), then decide D1–D5.

---

## 1. Problem

Found with the monitor on `examples/test48.html`: in Firefox 50 FPS at 42 % `load`; headless Chrome 20 FPS at 13 %. Five rotating handles have `blend="screen"` and a shadow (blur 15–20):

| test48, headless Chrome, one change each | FPS | `load` |
|---|---|---|
| as it is (shadow + `screen`) | 20 | 13 % |
| shadows removed | 60 | 41 % |
| `screen` removed, shadows kept | 60 | 24 % |
| blur 4 instead of 15–20 | 48 | 19 % |
| white outline removed (the handles draw once: no isolation) | 24 | 2 % |

The same on a plain canvas (`raw_canvas.html`, five circles r 36, 1600 × 1600 device pixels; `direct`: drawn on the canvas with the effect; `copy`: drawn plainly on a small scratch canvas, copied with the effect, as isolated shapes do today; `iso`: drawn with the effect on the scratch canvas, copied with only the blend):

| Effect | direct | copy | iso |
|---|---|---|---|
| shadow blur 40, `source-over` | 60 | 60 | 60 |
| shadow blur 40, `screen` | 9 (blur 8: 10) | 8 | 60, 2.2 ms JS |
| shadow blur 40, `lighter` | 10 | – | 60 |
| shadow blur 40, `destination-out` (a mask) | 60 | – | 60 |
| `filter` blur 8, `source-over` | 3.6 | 3.5 | – |
| `filter` blur 8, `screen` | 3.3 | 3.3 | 60, 2.0 ms JS |

- **The cost is in the browser, outside Kilopixel's JavaScript,** and doesn't follow the shadow's size: most likely the browser composites the effect across the whole canvas for each draw. `load` (Kilopixel's time) can't show it; KILOPIXEL.md §13 says so since this plan.
- **Effects applied on the small scratch canvas are cheap:** the browser draws them at once, inside the JavaScript (2 ms for five shapes at blur 40 device pixels, without a GPU), and the copy onto the layer is a plain blended image. A side effect: the cost then shows in `load`.
- **Measured headless, without a GPU.** Firefox with a GPU showed the shadow case on test48 (50 FPS at 42 %). Whether a filter alone is slow with a GPU is open: step 1.

## 2. The Picture: Two Models

- **Canvas model** (the HTML spec's drawing model, per draw call): the shadow is composited with the blend mode, then the shape on its own with the same mode. Under `screen` the shadow brightens the shape it lies under. Kilopixel does this today, on both paths: the direct draw, and the isolated copy (one `drawImage()` with shadow and blend).
- **Element model** (CSS and SVG): the element is rendered with its `filter` / shadow first, and the result is blended with the background once (filter, then clip, mask, opacity, then blend).

Kilopixel's shapes are elements, and KILOPIXEL.md §4 already describes an isolated shape as "one unit, like an SVG group" whose shadow is that of the finished shape. The fix gives the element model to the blend too. `examples/test55.html` shows the difference: before, the orbs are bright (their shadow shows through them); after, the dark orbs cover their own shadow and glow only around their edge. With `mask` only the element model means something: `mask="destination-out"` with a shadow cuts once, shape and shadow together.

## 3. The Fix

```
today, isolated:  scratch: draw (plain)            → layer: drawImage with alpha, blend / mask, filter, shadow
fix:              scratch: filter, shadow, draw    → layer: drawImage with alpha, blend / mask
```

- `pxl.applyCompositingState()` is split into the effect part (filter, shadow; on the scratch canvas) and the composite part (alpha, mask / blend; at the copy).
- **Which shapes** go through the scratch canvas (D2): today's isolated shapes (draw more than once and have compositing state), plus shapes with a visible shadow and a `blend` or `mask` other than `source-over`, plus shapes with a `filter` (D3). A plain shadow stays on the direct path.
- **The box** (D4): today's device box (hit box, padding, global matrix, rounded out, clamped to the canvas) grows by the effect's reach: the shadow's `|shadowx|`, `|shadowy|` plus 1.5 × `shadowblur` (the canvas blur's σ is half the blur; 3σ), the filter's 3 × the sum of its lengths (a conservative bound for `blur()` and `dropShadow()`), both × `u` × `dpr`. A shape without its own box keeps the whole canvas (today's rule), which stays slow with these effects: rare (the grid, custom shapes without `getBoundingBox()`).
- `alpha` stays at the copy: shape and shadow are multiplied once, as today.
- Safari has no canvas `filter` (TODO "Shape Filters in Safari"): unchanged by this plan.

## 4. Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Model for a shape with a shadow or filter and a blend or mask | (a) element model: flattened, then blended once; (b) canvas model, as today | (a): Kilopixel's documented model for shapes, and the only one that is fast |
| D2 | Which shapes go through the scratch canvas | (a) shadow with `blend` / `mask`, and any `filter`, besides today's isolated shapes; (b) also plain shadows; (c) only today's isolated shapes, with the effects moved | (a): a plain shadow is fast on the direct path (60 FPS) and would cost about 0.4 ms per shape through the scratch canvas; (c) leaves single-draw shapes slow and in the other model |
| D3 | A `filter` without blend | (a) through the scratch canvas too; (b) direct, as today | (a) if step 1 shows the gap with a GPU (headless: 3.5 against 60 FPS); otherwise (b) |
| D4 | The box | (a) grown by the effect's reach (§3); (b) the whole canvas when an effect is set | (a): (b) is the slow case again |
| D5 | Isolated shapes with a shadow and no blend (fill and stroke; today the shadow is applied at the copy, which is fast) | (a) the shadow on the scratch canvas too: one path for every isolated shape; (b) as today | (a): one rule, the same picture, the cost shows in `load` |

## 5. Tests

- `tests/render.html`: a fill-only circle with a shadow and `screen` over a colored background: inside the circle the pixel is the circle screened onto the background, not brightened by its shadow; at the shadow's reach outside it, the shadow's color.
- The box: a shadow with offset 60 and blur 30, and a `filter="blur(10)"`, probed at their far edges: the same as the direct path (nothing cut off by the box).
- `mask="destination-out"` with a shadow: the hole includes the shadow.
- `alpha="0.5"` with a shadow: shape and shadow at half alpha, as today.
- `tests/index.html`: `needsIsolation()` for a plain shadow (false), shadow with `screen` (true), shadow with a mask (true), a filter (D3), fill and stroke with a shadow (true).
- Measured after the build: `examples/test55.html` "before" as fast as "after"; `examples/test48.html` at 60 FPS headless.

## 6. Cost

| Where | Cost |
|---|---|
| Per shape with an effect and a blend, per draw | the scratch canvas: clear, draw with the effect, copy: about 0.4 ms without a GPU at blur 40 device pixels, in proportion to the box; instead of the browser's whole-canvas work after the frame |
| Shapes without these effects | none: `needsIsolation()` reads three more values |
| Size | about 25 lines in `shape.js` and `compositing.js` |

## 7. Steps

1. **Measure with a GPU:** `raw_canvas.html` in Chrome and Firefox on the desktop (the query strings of §1), Safari on the iPhone (shadow only), and `examples/test55.html` before / after in each. Decides D3, and checks that the fix helps there too.
2. Decide D1–D5.
3. Build: the split of `applyCompositingState()`, `needsIsolation()`, the box; the tests of §5; KILOPIXEL.md §4 (isolated shapes and the element model for effects), ENGINE.md §6.1, §6.2; check `docs/shadow.html`, `docs/blend.html` and the filter page for pictures that change; `examples/test55.html` then shows the fix on both sides, its text changes with it.
