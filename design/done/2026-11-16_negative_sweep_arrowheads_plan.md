# Negative Sweep, Translucent and Dashed Arrowheads

- **Status**: ✅ **Implemented** (2026-12-12, steps 1–6 of §9; D2 capped at step 5, §2.4)
- **Date**: 2026-11-16
- **Related**: `design/done/2026-10-14_unified_arrowhead_geometry_plan.md` (the head geometry; its D9, "insets longer than the path: heads only", stays), `design/done/2026-11-01_isolated_shape_compositing_plan.md` §6.1 (`alpha` isn't isolated; §2.2 makes arrows the exception), `design/archive/2026-09-23_circle_geometry_hardening_and_annular_sector_plan.md` §4.4 (assumed a sweep can swing through zero), `design/done/2026-11-15_testing_plan.md` §15 (where the negative sweep was found), TODO "Arrowheads Docs Page" ("Rules & Edge Cases")
- **Target Implementation**: `src/elements/shapes/arc.js` (`pxl.arcEndRadians`, `ArcShape.drawArc()`), `src/elements/shape.js` (`needsIsolation()`, `hasArrowheads()`, `applyLineDash()`), `src/elements/shapes/circle.js`, `src/elements/shapes/ellipse.js`, `src/elements/shapes/line.js`, `src/elements/shapes/polyline.js`, `tests/render.html`, `tests/unit.html`, `reference/KILOPIXEL.md`, `reference/ENGINE.md`, `docs/circle.html`, `docs/ellipse.html`, `docs/arrows.html`
- **Prototype** (`design/prototypes/2026-11-16_negative_sweep_arrowheads/`, all load `/dist/pxl.min.js`, so they show the built plan; `/@7d12daf/…` on the dev server shows one on the engine it was made with): `index.html` (real arcs: today's direction B and the variants; column A1, the sign of `sweep` with full-size heads, is this plan; A2 shrinks the heads, dropped), `spring_overshoot.html` (§1), `translucent_heads.html` (§1, with SVG markers for comparison), `dashes_alpha_ends.html` (§1, §2.2–§2.4: today and each fix imitated by hand, measured), `costs.html` (frame rates of isolation, lines and arcs, §2.2), `translucent_clip.html`, `one_stroke.html` and `shrink_caps.html` (dropped options, §7). The engine the first prototype was made with is commit `7d12daf`

Four fixes for circles, ellipses and arrowheads, each its own commit, all before 0.1: the sign of `sweep` is the arc's direction (with or without heads, §2.1); `alpha` below 1 on a shape with arrowheads draws it isolated, so shaft and heads aren't painted twice (§2.2); a start head no longer moves the dashes (§2.3); polyline heads skip short end segments, up to half the stroke width in all (§2.4). Heads keep their full size on short paths (shrinking dropped, §7). Decided (§8): `end` keeps its meaning (D1), and the head sits on the last point kept (D2). Built 2026-12-12 in six commits (§11), with the docs section "Rules & Edge Cases" on `docs/arrows.html`.

---

## 1. Today

**Negative sweep.** A negative `sweep`, or a positive one with `anticlockwise`, makes `ctx.arc()` / `ctx.ellipse()` go the long way round: the arc runs from `start` to the end angle in the given direction, and an end "behind" the start is reached after almost a full turn. Measured 2026-11-16 (testing plan §15 and `index.html`):

| Markup | Expected by a reader | Drawn |
|---|---|---|
| `pie="true" start="0" sweep="-90"` | a quarter going up | three quarters (all but the upper right) |
| `pie="true" start="0" sweep="90" anticlockwise="true"` | a quarter going up | three quarters (all but the lower right) |
| `sweep="sin(t) * 90"` with a stroke | an arc that shrinks to 0 and grows on the other side | at −1° the arc jumps to 359° |
| `sweep="-20" stroke arrowend="44"` (circle, radius 130) | a short arc going up with a head | the long way round, 340° with the head; with `arrowstart="44"` as well **two floating heads, no arc**: the "too short" check compares the heads with `|sweep|` = 20°, the canvas would draw 340°, so the shaft is skipped |
| `pie="true" sweep="spring(ref.progress.value)"`, the value set from 90 to 0 (`spring_overshoot.html`) | the pie shrinks to nothing | the spring overshoots to −4.1°: **for 0.35 s (21 frames at 60 fps) an almost full pie** (356°), then nothing |

The spring row is how most pages will meet it: every `spring()` sweep that returns to 0 (a progress pie, a gauge) overshoots below 0, and the flash looks like a bug in `spring()`.

**Arrowheads**, measured 2026-12-11 (`dashes_alpha_ends.html`, `translucent_heads.html`):

| Case | Today |
|---|---|
| `alpha="0.5"` or `stroke="rgba(…, 0.5)"` | the shaft's end lies inside the head (so no seam shows between them), and the head is filled after the shaft is stroked: the overlap is painted twice, alpha 191–192 instead of 128 (of 255). Filled heads, chevrons and dashed lines alike |
| A dashed line with a start head | the pattern starts where the shaft is shortened, so every dash lies 15.0 units off the same line without heads (`'auto'` head, stroke width 8, dash `[24, 14]`); an end head moves nothing |
| A polyline whose last point lies 0.025 from the one before | the head points along that tiny segment: straight up (−90°) on a line going right, straight and smooth polylines alike |

## 2. Design

### 2.1 Direction of an Arc

- **`sweep` is a signed span:** positive = clockwise (the canvas direction, y down), negative = anticlockwise. The arc always covers `|sweep|` degrees (up to a full turn), never the complement. For every circle and ellipse: pies, rings, arcs, with or without arrowheads.
- **`anticlockwise` mirrors the sweep:** `sweep="90" anticlockwise="true"` is a quarter going anticlockwise; `sweep="-90" anticlockwise="true"` a quarter going clockwise.
- In code: the end angle is `start + s · sweep` with `s = anticlockwise ? −1 : 1`, and the arc is drawn in the direction of the sign of `s · sweep` (the `anticlockwise` argument of `ctx.arc()` / `ctx.ellipse()` becomes `s · sweep < 0`). `pxl.arcEndRadians()` still returns one number, the end; `drawArc()` derives the direction in one line: with `sweep`, `endRadians < startRadians`; with `end`, `anticlockwise`. Returning both would allocate an object in every frame.
- **`end`** (absolute angle, D1): keeps today's meaning, "from `start` to `end` in the arc's direction" (clockwise unless `anticlockwise`), so `start="0" end="270"` stays three quarters.
- `|sweep| ≥ 360` stays a full turn (`pxl.isFullTurn`, already on the absolute difference).
- Arrowheads: `travel` in `drawArc()` follows the drawn direction instead of `anticlockwise` alone, so the heads point along the arc as it is drawn. The "too short" check then compares the heads with the arc that is drawn: heads longer than it show alone (§2.5), pointing out of the arc instead of at each other.

### 2.2 Translucent Arrows: Isolation for `alpha`

- **Rule:** `needsIsolation()` is also true for a shape with `hasArrowheads()` and `alpha` between 0 and 1 (at 0 or below nothing shows). Such a shape draws opaque into the scratch canvas, within its box, and goes onto the layer once with its `alpha`, as shapes with `mask`, `blend`, `filter` or a shadow already do. The overlap is painted once: alpha 128 everywhere for filled heads, chevrons and dashed lines (`dashes_alpha_ends.html`, isolation switched on there with a neutral filter).
- **Only arrows:** a shape with fill and stroke has the same kind of overlap (the inner half of the stroke lies over the fill); for it the decision of the isolation plan §6.1 stays (not isolated).
- **Translucent colors** (`stroke="rgba(…, 0.5)"`) keep the overlap: the color is translucent in every draw call, isolated or not. Like SVG, where `opacity` composites a path and its markers once and `stroke-opacity` doesn't. The docs name `alpha` for a translucent arrow.
- `hasArrowheads()` reads the attribute sizes, so an arrow doesn't switch isolation on and off between frames; a fade to `alpha="1"` switches it off at 1, where both look the same.
- **`hasArrowheads()` follows the open-paths rule:** false for `pie`, `closed`, rings and closed polylines, which draw no heads. Today it checks only the sizes and the stroke, so such a shape with `arrowstart` / `arrowend` counts as drawing more than once (`examples/test26.html` and `examples/test27.html` §5 have a pie and a ring with both). Today that only costs time (a stroke-only pie with a shadow is isolated for nothing); with the rule above a translucent pie would also be isolated, and its fill and stroke would overlap differently from the same pie without the attributes. The shapes ask the same condition in `draw()`, so the two can't disagree.
- **Cost** (`costs.html`, rotating lines with one `'auto'` head each, alpha 0.5, DPR 1):

  | Translucent arrows | Today (painted twice) | Isolated |
  |---|---|---|
  | 1 | 60 fps, 0.18 ms | 60 fps, 0.46 ms |
  | 20 | 60 fps, 0.41 ms | 60 fps, 1.92 ms |
  | 100 | 60 fps, 1.46 ms | 49 fps, 3.26 ms |
  | 500 | 60 fps, 2.09 ms | 10 fps, 14.1 ms |

  Many translucent arrows go on a layer with `alpha`: CSS on its canvas, composited once, exact and free. The docs say so.

- **Arcs:** an isolated arc composites the box of its whole circle, not only the arc. `costs.html` "Arcs" compares them with the lines above, run in headless Chrome, which draws in software: the times are several times those of the table above, only the comparison counts.

  | Headless, software drawing | Today | Isolated | Isolation per shape |
  |---|---|---|---|
  | 20 lines (as above) | 0.30 ms | 8.66 ms | 0.42 ms |
  | 100 lines | 1.53 ms | 59.9 ms | 0.58 ms |
  | 20 arcs, radius 250 | 0.42 ms | 16.2 ms | 0.79 ms |
  | 20 arcs, radius 60 | 0.44 ms | 13.6 ms | 0.66 ms |
  | 100 arcs, radius 60 | 1.43 ms | 75.2 ms | 0.74 ms |

  An arc costs 1.3–1.9 times a line. The cost is mostly per isolated shape: a box six times larger (radius 250 against 60) adds about 20 %.

### 2.3 Dashes Keep Their Place

- **Rule:** the dash pattern of a shaft starts as on the same path without heads. `applyLineDash()` adds the length the start head cuts off to `dashoffset`; each shape passes that number to `applyStyle()` in `draw()` (0 without a start head).
- **The length cut off:** a line and a straight polyline: the start trim (exact); a circle: radius × the trimmed angle (exact); an ellipse and a smooth polyline: the start head's inset, a straight distance (shorter than the curve by about 1 % when it is half the curve's radius, less below).
- Measured with the fix imitated by `dashoffset` (`dashes_alpha_ends.html`): the dashes lie 0.0 units off the line without heads (today 15.0).
- Chevrons stay solid on dashed strokes. An end head changes nothing: the pattern runs from the start. A path shorter than both heads draws no shaft, so no dashes.

### 2.4 Polyline Ends

- **Rule (D2 a, capped):** after the end segments under 0.01 (`isSamePoint()`, as before), short end segments at a head are skipped while their lengths add up to less than half the stroke width, and never the last segment left: the head sits on the last point kept and is aimed from there as before. Straight and smooth polylines alike, since both start from the first and last point kept.
- Measured with the fix imitated by leaving the near point out (`dashes_alpha_ends.html`): 0° (straight) and −1.6° (smooth, the curve's own bend) instead of −90°.
- The head moves to the point kept: less than half a stroke width from the written end (D2).
- **The cap** (found at step 5): comparing each segment alone with half the stroke width, the rule as first decided, skips every point of densely sampled data (points 3 apart at stroke width 10) and the only segment of a 2-point arrow shorter than half its stroke (one growing from length 0): both lose their heads, which they have without the rule (scratch page, not kept). With the sum and the last segment kept they keep them. The cost: on dense data the head moves back by up to half a stroke width (one point, 3 at stroke width 10) where nothing was wrong.
- **Free ends:** a smooth curve treats the first and last point kept as free ends: `loadSegment()` takes them as bounds instead of the path's ends, so a skipped point is never a neighbour. Otherwise the handle at the head would bend towards the skipped point, 0.025 to the side (the prototype left the point out, which has the same effect). Without arrowheads the bounds are the path's ends, as today.

### 2.5 Short Paths

Heads keep their full size. A path shorter than both heads' insets shows only the heads, as today (unified arrowhead plan D9); with §2.1 that check measures the arc that is drawn. When an animated sweep crosses zero, a head turns round in one frame.

## 3. Edge Cases

| Case | Behavior | |
|---|---|---|
| Overshoot below 0 (`spring()`, curves `'back'` and `'elastic'`) | a sliver of up to a few degrees on the other side of `start` until the motion settles; `sweep="max(0, spring(…))"` clamps it | docs |
| A head longer than the curve's radius (a small circle; an ellipse 130 × 40 ending just past its pointed end, where the curve turns on a radius of `ry² / rx` ≈ 12 under a head 38 long) | the head is aimed along the chord over its own length, so it lies across the turn and the shaft runs beside it. Any rule looks odd there. On the demo pages: `examples/test26.html` §1 and §2 at stroke width 40 (head 124.7 long on radius 80), `examples/test27.html` §2 at stroke width 20 and 40 (62.4 and 124.7 on radius 36) and §4 (86.6 on radius 26: the heads lie flat beside the arc) | accept; docs: keep heads shorter than the radius |
| Two heads that overlap each other while the shaft still draws (`examples/test26.html` §1 and §2, `examples/test27.html` §1, at stroke width 40: heads 124.7 long, arc ends 120–160 apart) | drawn as they are; shrinking on short paths wouldn't have changed it, the arcs are long enough | accept |
| A stroke gradient that fades to transparent (`examples/test27.html` §6) | a translucent color: where the gradient is half transparent the overlap under a head is painted twice, alpha 198–200 instead of 134–137 (measured on a copy, not kept); isolation doesn't change it | accept; docs |
| Zero length (`sweep="0"`, a line from a point to itself) | as today: heads in the fallback direction | accept |
| `NaN` (a `ref` that isn't ready) | nothing drawn and no error, as today | test |
| A translucent arrow that also has a shadow or filter | isolated already; no change | — |
| Bounding box | circle and ellipse use the whole shape, so gradients, hit boxes and isolation boxes don't depend on the direction | — |

## 4. Behavior After the Change

| Markup | Before | After |
|---|---|---|
| `sweep="-90"` (pie) | three quarters | a quarter going up |
| `sweep="90" anticlockwise="true"` (pie) | three quarters | a quarter going up |
| `start="0" end="270"` | three quarters | unchanged |
| `sweep="spring(…)"` (pie) going back to 0 | an almost full pie for 0.35 s | shrinks to 0, a sliver of up to 4° while the spring overshoots, then nothing |
| a short negative sweep with arrowheads | the long way round, or only the heads, pointing at each other | the short arc with its heads; only the heads, pointing out of it, when they are longer than the arc |
| `alpha="0.5"` with arrowheads | darker where the shaft runs under a head | even |
| `linedash` with `arrowstart` | dashes moved by the start trim | dashes where the line without heads has them |
| polyline ending in a segment shorter than half the stroke width | head along that segment | head along the segment before |
| dense polyline points, every segment shorter than half the stroke width | heads on the end points | heads on the points where the segments skipped reach half the stroke width (the cap, §2.4) |
| 2-point polyline shorter than half the stroke width | heads | unchanged: the last segment left is never skipped |

Pages that rely on today's direction (step 1, 2026-12-12: every docs and example page drawn at 8 times with today's rule and with §2.1, pages that differ on every load checked against a control run; scratch script, not kept). No other page changes, and every docs page looks the same in its default state:

| Page | Markup | Before | After |
|---|---|---|---|
| `examples/test37.html` line 186 | `start="glide(8) * 360" sweep="120" anticlockwise="true"` (a faint ring) | 240° | 120° anticlockwise |
| `examples/test37.html` line 192 | `start="-90" sweep="-ref.energy.value * 1.8"` (the red pie of the energy gauge, energy 50–100) | 180°–270° clockwise from the top: all but the wedge left of the top | that wedge: 90°–180° anticlockwise from the top |
| `examples/test26.html` line 100, `examples/test27.html` line 81 | `sweep="180 + wave(2) * 90" anticlockwise="true"` (§6, the middle arc with chevrons) | 360° − sweep: shrinks from 180° to 90° while the sweep grows | grows from 180° to 270° anticlockwise: the pulse reversed |
| `design/prototypes/2026-10-15_arrowcap_arrowjoin/arrow_grid.html` lines 128–129 | `start="200" sweep="-250" anticlockwise="true"` (row B, labelled "anticlockwise") | 250° anticlockwise | 250° clockwise, its mirror |
| `design/prototypes/2026-11-28_engine_restructure/pixel_hashes.html` line 62 | `sweep="-120"` | 240° clockwise | 120° anticlockwise: a new hash |
| `examples/test57.html` §6 and §11 | made for this plan | | |

- The examples keep their markup and take the new look, which is what their markup says (test37: "Anticlockwise energy arc"). Step 2 writes `sweep="250"` in `arrow_grid.html`, so it matches its label again. `pixel_hashes.html` compares builds within one change: nothing to do.
- `docs/circle.html` §5 lets the slider reach −40, which then shows the intended behavior; every other sweep slider in the docs starts at 0 or above.
- No test checks today's direction (`tests/unit.html` and `tests/render.html` use positive sweeps only).
- Dashes (step 4, §2.3; the same comparison, between the builds of steps 3 and 4): the dashed measuring lines with start heads of `docs/stage.html` §2 and `docs/text.html` §4 and §5 move their dashes by part of a period. No other docs or example page has a dashed shape with a start head (`examples/test57.html` §7 and §8 are made for this plan).

## 5. Tests

- `tests/render.html`: negative sweep and `anticlockwise` for circle and ellipse (pie quarters), `end` unchanged; a stroked arc with a negative sweep and heads shorter than it draws the short arc; a pie with `sweep="spring(…)"` going back to 0, frames rendered by hand as in `spring_overshoot.html`: no frame covers more than its `|sweep|`.
- `alpha="0.5"` with a filled head, a chevron and a dashed line: the highest alpha along the arrow is 128; `stroke="rgba(…, 0.5)"` unchanged; an opaque arrow isn't isolated (`needsIsolation()` false); a pie, a ring and a closed polyline with `arrowstart` and `alpha="0.5"` aren't isolated (`hasArrowheads()` false).
- A dashed line, a circle arc and a straight polyline with a start head: the dashes lie where the same shape without heads has them.
- Straight and smooth polylines whose last point lies 0.025 from the one before: the head points along the segment before. Built as: a polyline with a skipped end point draws as its copy without that point (straight, smooth, start); dense points and a 2-point arrow 3 long at stroke width 10 keep their heads.
- `tests/unit.html`: `pxl.arcEndRadians()` with sign and `anticlockwise`; zero length and `NaN` sweep draw nothing wrong and throw nothing.

## 6. Docs

- `docs/circle.html`, `docs/ellipse.html`: `sweep` ("signed: negative goes anticlockwise") and `anticlockwise` ("mirrors the sweep") in the text and the API reference; a short example with a negative sweep; an overshooting `spring()` shows a sliver on the other side, `max(0, …)` clamps it.
- `docs/arrows.html` "Rules & Edge Cases": `alpha` makes a translucent arrow even, a translucent color (also a gradient to transparent) shows the overlap, many translucent arrows go on a layer with `alpha`; dashes lie as on the path without heads, chevrons stay solid; short paths show only the heads; keep heads shorter than a curve's radius; short polyline end segments are skipped, up to half the stroke width in all.
- `reference/KILOPIXEL.md` (Circle and Ellipse "Drawing Logic", §10 Arrowheads) and `reference/ENGINE.md` (§6.2 Isolation, Arrowheads).

## 7. Dropped

Weighed and dropped on 2026-12-11; the prototypes stay as the record.

| Option | Why not |
|---|---|
| Heads shrink while the path is shorter than them (old §3.2, with the ellipse's arc length, §3.3; `index.html` column A2, `shrink_caps.html`) | not needed: short paths keep today's rule (§2.5); it would have added a path length per shape and its own edge cases (caps and chevrons vanishing in one frame) |
| Clip the shaft out of the heads when the arrow is translucent (`translucent_clip.html`) | leaves a visible seam where the shaft's and the head's antialiased edges meet: alpha 103–112 instead of 128 across the head's base, at stroke widths 10 and 28 (`one_stroke.html`); it works for translucent colors too, but the seam is the reason the shaft overlaps today |
| Stroke shaft and heads in one call (a filled head as nested triangles; `one_stroke.html`, `costs.html`) | even for `alpha` and translucent colors, but needs the old drawing for dashed strokes, round or bevel polyline joins with filled heads and heads under √3 × the stroke width, and more GPU work than the clip; isolation is one condition and covers every case |
| Limit a head's length on tight turns (old D5) | the size would follow the curve: on a thin ellipse it changes fast near the tips, and on a radius smaller than the head needs it ends about as wide as the stroke (`examples/test27.html` §2: radius 36, stroke width 40, head 41.6 wide); accepted (§3) |
| One rule for every shape: the head replaces the path's last head length, the shaft bends into it (tried in a scratch page, not kept) | fixes rare polyline cases (noisy data, very short last segments) and chevrons on curves smaller than them, but changes all four shapes; §2.4 fixes the one clearly wrong result |

## 8. Decisions

Decided 2026-12-11, both as recommended.

| | Question | Decided |
|---|---|---|
| D1 | `end` with `anticlockwise`: keep "from start to end in the arc's direction" (today) or make `end` also take the short way? | Keep: `end` is an absolute angle, "go until this angle" is its meaning; only `sweep` is a span |
| D2 | Polyline ends: (a) skip end segments shorter than half the stroke width, so the head sits on the last point kept (§2.4), or (b) keep the head on the written end and take only its direction from the first point at least half a stroke width away? | (a): one threshold in today's skipping, straight and smooth alike, and the head moves by less than half a stroke width only where the last segment is that short. (b) keeps the tip exact but helps only straight polylines without more code: a smooth curve aims and trims within its last segment, the short one. Capped at step 5 (§2.4): the segments skipped add up to less than half the stroke width, and the last segment left is kept, so dense points and short arrows keep their heads |

## 9. Steps

Each step its own commit with its tests and reference changes, all before 0.1:

1. Search docs and examples for negative sweeps and `anticlockwise` (pages whose look changes).
2. §2.1 direction in `pxl.arcEndRadians()` and `ArcShape.drawArc()`; KILOPIXEL.md, the circle and ellipse docs.
3. §2.2 isolation in `needsIsolation()`, `hasArrowheads()` with the open-paths rule; ENGINE.md §6.2, KILOPIXEL.md §10.
4. §2.3 dashes in `applyLineDash()` and the four shapes; KILOPIXEL.md §10, ENGINE.md Arrowheads.
5. §2.4 polyline ends in `polyline.js`; KILOPIXEL.md §10.
6. `docs/arrows.html` "Rules & Edge Cases" (§6).

## 10. Costs

Per frame, only when the layer redraws (an animated layer every frame, a static one when something changes; a frame has 16.7 ms):

| New work | Per frame | Allocations |
|---|---|---|
| Direction (§2.1) | one negation in `pxl.arcEndRadians()`, one comparison in `drawArc()`; hit tests run `draw()` again, so they follow | none |
| Isolation (§2.2) | `needsIsolation()` reads `alpha` first, so an opaque shape pays one comparison and only a translucent one asks `hasArrowheads()`; the isolated drawing: the tables in §2.2 | none: the one scratch canvas, the shape's own box object |
| Dash offset (§2.3) | one addition in `applyLineDash()`; each shape passes one number to `applyStyle()` (an argument, not a field: a field written by four files would break the ownership rule of `src/CLAUDE.md`); a circle one multiplication | none |
| Polyline ends (§2.4) | after the loops for points under 0.01, one more per head adds up the lengths of the short end segments (a square root each) until half the stroke width; it runs only with arrowheads, usually once or twice per end; the bounds in `loadSegment()` replace the old checks | none |

Size, estimated 2026-12-11:

| Step | Engine lines (code and comments) | `pxl.min.js` |
|---|---|---|
| §2.1 direction | about 4 | about +40 bytes |
| §2.2 isolation, `hasArrowheads()` in the arc shapes and the polyline (rings need the inner radii of `circle.js` and `ellipse.js`) | about 15 | about +350 bytes |
| §2.3 dashes | about 10 | about +130 bytes |
| §2.4 polyline ends | about 6 | about +110 bytes |
| Together | about 35, 20 of them code | about +0.6 KB, gzipped about +0.2 KB |

`pxl.min.js` is 86,750 bytes (~85KB in `docs/installation.html` and `reference/KILOPIXEL.md`) and stays ~85KB up to 87,552 bytes; gzipped 25.9 KB, ~26KB stays. Tests about 150 lines, docs about 80, references about 15.

## 11. Built (2026-12-12)

| Step | Commit |
|---|---|
| 1. Pages that change (§4) | `062dd41` |
| 2. Direction (§2.1) | `6cc8ef2` |
| 3. Isolation (§2.2) | `e88c8cc` |
| 4. Dashes (§2.3) | `3e8e28b` |
| 5. Polyline ends (§2.4) | `65adb87` |
| 6. `docs/arrows.html` §5 "Rules & Edge Cases" (§6) | the commit that moved this plan to `design/done/` |

- Deviations: the start trim is an argument of `applyStyle()`, not a field (§10); polyline ends are capped (§2.4, D2).
- Size: `pxl.min.js` 86,750 → 87,611 bytes (+861, estimated +0.6 KB), ~86KB.

## Log

Newest first, one line per change (CLAUDE.md "Plans and TODO").

- 2026-12-12: ✅ Implemented: step 6 built (`docs/arrows.html` §5, four examples); §11 the commits; moved to `design/done/`.
- 2026-12-12: step 5 built (§2.4) with a cap that amends D2: the rule as decided took the heads off dense polylines and short 2-point arrows; `pxl.min.js` 87,611 bytes, ~86KB (§2.4 +291 bytes, estimated 110).
- 2026-12-12: step 4 built (§2.3): the start trim is an argument of `applyStyle()`, not a field (§10); §4 the docs pages whose dashes move.
- 2026-12-12: step 3 built (§2.2): `isOpenArc()` in `arc.js` is the open-paths rule that `drawArc()` and the circle's and ellipse's `hasArrowheads()` share.
- 2026-12-12: step 2 built (§2.1); §1, §2.1, §4 and §5 corrected: heads longer than a short arc still show alone (D9), so `sweep="-20"` with two 44 heads keeps floating heads, now pointing out of the arc.
- 2026-12-12: step 1 done: §4 lists the pages that change, two prototypes added; no docs page changes in its default state.
- 2026-12-11: performance and allocations checked against the code: §2.2 isolated arcs measured (`costs.html` "Arcs"); §2.4 free ends of a smooth curve; §10 per fix and the size estimate (about +0.6 KB).
- 2026-12-11: 🟢 Decided: D1 (keep `end`) and D2 (a), as recommended.
- 2026-12-11: `examples/test26.html` and `examples/test27.html` checked: §2.2 `hasArrowheads()` follows the open-paths rule; §3 their large, overlapping and gradient heads; §4 their §6 arcs; §5, §7, §9 to match.
- 2026-12-11: rewritten with the decisions of 2026-12-11: shrinking dropped (old §3.2, §3.3, D2–D4, D7), old D5 accepted, old D6 decided as isolation for `alpha` (§2.2); dashes (§2.3) and polyline ends (§2.4, new D2) added with `dashes_alpha_ends.html`; the clip, one stroke and one rule for every shape in §7.
- 2026-12-11: §3.4 option (d), shaft and heads in one stroke (`one_stroke.html`), recommended for D6; the seam of (c) is visible at wide strokes (the text said it wasn't); frame rates of (d) in `costs.html`; §3.5, §4, §5, §8 step 5, §9 to match.
- 2026-12-11: trimmed to what 0.1 needs: D7 recommends accepting (its prototype step is gone), D6 and step 5 after 0.1; §3.4 the chevron's cut-out for the clip (`translucent_clip.html`); §5, §6, §9 to match.
- 2026-12-11: costs and edge cases (`costs.html`, `shrink_caps.html`): §3.1 direction without an allocation; §3.2 order and what scales; §3.3 end-point shortcut; §3.4 D6 recommends the clip instead of isolation (measured); §3.5 edge cases with D7; §5, §6, §8 (new step 3), §9 costs and size.
- 2026-12-11: §1 spring overshoot (`spring_overshoot.html`); §3.4 translucent strokes under the heads with D6 (`translucent_heads.html`); §4, §5, §6, §8 step 4 to match; §4 two arcs of `examples/test37.html` that change.
- 2026-12-10: file references (Target Implementation, §3.1, §8) updated to `src/elements/shapes/arc.js`.
- 2026-11-28: circle and ellipse now share `pxl.ArcShape` (`src/elements/shapes/arc.js`): `drawArc()`, `aimArcArrow()` and `parameterOffset()` live there.
- 2026-11-28: `src/graphics.js` is gone (`design/done/2026-11-28_engine_restructure_plan.md` phase 3): transform, compositing and isolation helpers are in `src/compositing.js`, arc angles in `src/elements/shapes/arc.js`, arrow and line dash helpers in `src/elements/shape.js`, the points parser in `src/elements/shapes/polyline.js`; names stay.
- 2026-11-22: `design/done/2026-11-20_custom_shapes_plan.md` phase 2 built: the layer scales by the unit once, and the shapes and their helpers take no `u`; code here with `u` is the old form.
- 2026-11-20: `reference/KILOPIXEL.md` was split into `reference/KILOPIXEL.md` (language) and `reference/ENGINE.md` (engine); section names in this plan refer to the old single file.
- Status line until 2026-11-20: 🟡 **Proposed** (2026-11-16, direction and head behavior chosen with the prototype: the sign of `sweep` is the direction, heads shrink while the path is shorter than them, ellipses measure the arc length; D1–D5 open)
