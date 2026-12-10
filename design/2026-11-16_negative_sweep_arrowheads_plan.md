# Negative Sweep and Arrowheads That Shrink on Short Paths

- **Status**: 🟡 **Proposed** (2026-12-11, direction and head behavior chosen with the prototype, costs measured; D1–D7 open)
- **Date**: 2026-11-16
- **Related**: `design/done/2026-10-14_unified_arrowhead_geometry_plan.md` (its D9, "insets longer than the path", is replaced by §3.2), `design/archive/2026-09-23_circle_geometry_hardening_and_annular_sector_plan.md` §4.4 (assumed a sweep can swing through zero, `sweep="sin(t) * 90"`), `design/ideas/2026-10-15_arrowcap_arrowjoin_plan.md` (arrowhead look), `design/done/2026-11-15_testing_plan.md` §15 (where this was found), TODO "Arrowheads Docs Page" (`docs/arrows.html`, "Rules & Edge Cases")
- **Target Implementation**: `src/elements/shapes/arc.js` (`pxl.arcEndRadians`, `pxl.ArcShape`: `drawArc()`, `aimArcArrow()`), `src/elements/shape.js` (`resolveArrow`; the clip of §3.4), `src/elements/shapes/line.js`, `src/elements/shapes/polyline.js`, `tests/render.html`, `tests/unit.html`, `reference/KILOPIXEL.md`, `docs/circle.html`, `docs/ellipse.html`, `docs/arrows.html`
- **Prototype**: `design/prototypes/2026-11-16_negative_sweep_arrowheads/index.html` (real `<pxl-circle>` / `<pxl-ellipse>` arcs: today's behavior B and the variants A1 / A2 side by side, animated through zero and at fixed sweeps; `?endOnly` for a single arrowhead; A2 for ellipses by arc length and by `r × |sweep|`). It loads `/dist/pxl.min.js`: column B shows today's behavior only until this plan is built; the engine it was made with is commit `7d12daf` (`git show 7d12daf:dist/pxl.js`). `spring_overshoot.html`: a `spring()` sweep going back to 0, measured (§1). `translucent_heads.html`: translucent strokes under the heads, measured, with SVG markers for comparison (§3.4). `shrink_caps.html`: caps and chevrons while the heads shrink (§3.5, D7). `costs.html`: frame rates for D6, the new per-frame math, zero-length paths and the seam of the clip (§3.4, §9)

---

## 1. Today

A negative `sweep`, or a positive one with `anticlockwise`, makes `ctx.arc()` / `ctx.ellipse()` go the long way round: the arc runs from `start` to the end angle in the given direction, and an end "behind" the start is reached after almost a full turn. Measured 2026-11-16 (testing plan §15 and the prototype):

| Markup | Expected by a reader | Drawn |
|---|---|---|
| `pie="true" start="0" sweep="-90"` | a quarter going up | three quarters (all but the upper right) |
| `pie="true" start="0" sweep="90" anticlockwise="true"` | a quarter going up | three quarters (all but the lower right) |
| `sweep="sin(t) * 90"` with a stroke | an arc that shrinks to 0 and grows on the other side | at −1° the arc jumps to 359° |
| `sweep="-20" stroke arrowend="44"` (circle) | a short arc going up with a head | **two floating heads, no arc**: the "too short" check (unified plan D9) compares the heads with `|sweep|` = 20°, the canvas would draw 340°, so the shaft is skipped |
| `sweep="-60"` with arrowheads | a short arc going up | a 300° arc with heads |
| `docs/circle.html` §5, sweep slider at −40 (commit `bdfaa14`) | — | a 320° arc |
| `pie="true" sweep="spring(ref.progress.value)"`, the value set from 90 to 0 (2026-12-11, `spring_overshoot.html`) | the pie shrinks to nothing | the spring overshoots to −4.1°: **for 0.35 s (21 frames at 60 fps) an almost full pie** (356°), then nothing |

The spring row is how most pages will meet it: every `spring()` sweep that returns to 0 (a progress pie, a gauge) overshoots below 0, and the flash looks like a bug in `spring()`.

Two more problems, also with positive sweeps:

- **Full-size heads on a short arc** overlap each other (a bow tie at both ends, a star with two heads) and flip 180° in one frame when an animated sweep crosses zero; with a single `arrowend` the flip is obvious (prototype, A1).
- **Ellipses, pointed end:** `start` and `sweep` are parameter angles, so near the pointed end of a thin ellipse a sweep covers little curve (130 × 40, 20° from `start="0"`: 16 units). A full-size head (38 long) is longer than the arc and sticks out beside the curve, even for a positive sweep.

## 2. Decided With the Prototype (2026-11-16)

Three ways compared on real engine arcs (prototype):

| | Direction | Heads | Through zero |
|---|---|---|---|
| B (today) | canvas: the long way | full size | jumps to almost a full turn; floating heads |
| A1 | the sign of `sweep` | full size | the short way, but the heads flip 180° in one frame |
| **A2 (chosen)** | the sign of `sweep` | **shrink while the path is shorter than the heads** | the heads shrink to nothing at 0° and grow again pointing the other way: no visible jump |

For ellipses, A2 measures the **arc length along the curve**. `r × |sweep|` with the mean radius was compared and rejected: for a 300 × 20 ellipse at a 20° sweep it is 2.8× too long at the pointed end (heads stick out again) and 0.54× too short on the flat side (heads shrink without need); 130 × 40: 1.82× and 0.67×.

## 3. Design

### 3.1 Direction of an Arc

- **`sweep` is a signed span:** positive = clockwise (the canvas direction, y down), negative = anticlockwise. The arc always covers `|sweep|` degrees (up to a full turn), never the complement.
- **`anticlockwise` mirrors the sweep:** `sweep="90" anticlockwise="true"` is a quarter going anticlockwise; `sweep="-90" anticlockwise="true"` a quarter going clockwise.
- In code: the end angle is `start + s · sweep` with `s = anticlockwise ? −1 : 1`, and the arc is drawn in the direction of the sign of `s · sweep` (the `anticlockwise` argument of `ctx.arc()` / `ctx.ellipse()` becomes `s · sweep < 0`). `pxl.arcEndRadians(startRadians, end, sweep, anticlockwise)` still returns one number, the end; `drawArc()` derives the direction in one line: with `sweep`, `endRadians < startRadians`; with `end`, `anticlockwise`. Returning the end and the direction together would allocate an object in every frame (§9).
- **`end`** (absolute angle, D1): keeps today's meaning, "from `start` to `end` in the arc's direction" (clockwise unless `anticlockwise`), so `start="0" end="270"` stays three quarters.
- `|sweep| ≥ 360` stays a full turn (`pxl.isFullTurn`, already on the absolute difference).
- Arrowheads: `travel` (`ArcShape.drawArc()`, `arc.js`) follows the drawn direction instead of `anticlockwise` alone, so the heads point along the arc as it is drawn.

### 3.2 Heads Shrink While the Path Is Shorter Than Them

- **Rule:** with `need` = the sum of the head lengths (`size × cos 30°`) of the heads present (one or two) and `length` = the length of the path as drawn, both heads are scaled by `k = min(1, length / need)`. At `length ≥ need` nothing changes; below it, the heads get smaller with the path and vanish at 0.
- **Replaces D9** of the unified arrowhead plan ("insets longer than the path: skip the shaft, draw the heads full size"): with the heads scaled down, the insets fit the path, so the floating heads of §1 can't happen. The "too short" branches stay as a safety net (float rounding).
- **Order in each shape's `draw()`:** the sizes of the heads present (`pxl.arrowSize()`, `'auto'` = `strokewidth × 3.6` included), then `length`, then `k`, then `resolveArrow(rec, size)` with the size already scaled (today `resolveArrow(rec, value)` reads the size from the attribute value). The polyline finds its first and last distinct points before the length, as today.
- **What scales:** `k` scales `size`, so the head's `len`. The parts that come from the stroke width don't scale: a filled head's `tipAdvance` (the cap's extension) and the shaft's least depth inside the head, a chevron's `inset` and `tipAdvance` (the join's extension). With butt caps and filled heads everything still shrinks to nothing; with round or square caps and with chevrons a part about one stroke width large vanishes in one frame (§3.5, D7).
- **What doesn't follow `k`, on purpose:** `hasArrowheads()` (isolation, `drawsMoreThanOnce()`) and `hitPadding()` keep the full sizes, an upper bound, so a shrinking arrow never switches isolation on or off between frames.
- **Path length per shape** (measured costs in §9):

  | Shape | `length` | Cost per frame |
  |---|---|---|
  | `<pxl-circle>` | `r × |Δ angle|` | one multiplication |
  | `<pxl-ellipse>` | chord sum along the arc (§3.3) | 0 to 1 µs |
  | `<pxl-line>` | the line's length (computed today for the direction, moved before `resolveArrow()`) | none |
  | `<pxl-polyline>` | D2: the whole path, stopping as soon as it exceeds `need` | 0.1 µs; 2–6 µs for 1,000 points that all lie within `need` |

- **Both arrow styles** (`filled`, `line`) use the same factor.

### 3.3 Ellipse Arc Length

- Sum of chords along the arc, from `start` to the end angle in `n = 8` steps: measured 2026-11-16 against 4,096 steps, the error on arcs shorter than typical heads is at most 0.12 % (130 × 40 and 300 × 20, 20° from either end); 0.16 % at 90°, 1.4 % at 270°, where the heads don't shrink anyway.
- **Early exit:** the sum stops as soon as it exceeds `need`; a long arc costs one or two steps.
- **Shortcut:** the straight distance between the arc's two end points is never longer than the arc; when it already exceeds `need`, `k = 1` without the sum (one `cos` / `sin` pair per end). The sum runs only for arcs whose ends are close: short arcs, and arcs near a full turn (there the early exit stops it).
- No allocations (a loop over local numbers, like `parameterOffset()`). Cost: 0.8–1.1 µs for all 8 steps, 0.4–0.5 µs with the early exit; today's ellipse with two heads already runs four 12-step bisections, 1–1.5 µs each (§9).

### 3.4 Translucent Strokes Under the Heads

Found 2026-12-11 (`translucent_heads.html`); independent of the sign of `sweep`, on every shape with heads. The shaft's visible end lies inside a filled head, at least 0.6 × the head length behind the tip (`pxl.ARROW_K_DEPTH`), so no seam shows between them; the heads are filled after the shaft is stroked. A translucent stroke paints that overlap twice. Alpha of the pixels (0–255), butt cap, along the middle of the arrow:

| Stroke | Shaft | Shaft under the head | Head alone |
|---|---|---|---|
| opaque | 255 | 255 | 255 |
| `stroke="rgba(…, 0.5)"` | 128 | **192** | 128 |
| `alpha="0.5"` | 128 | **192** | 128 |

Round caps show the same band; chevrons (`arrowstyle="line"`, the shaft ends inside the chevron's join) a darker spot at the tip. SVG has both behaviors: with a translucent stroke color the path runs under the marker to its tip (a darker band through the whole head); `opacity` on the element composites the element and its markers as one, and nothing shows.

Options (D6):

- **(a) Accept and document.** Many translucent arrows can go on a layer of their own with `alpha` there: a layer's `alpha` is CSS on its canvas, composited once, exact and free. True for every option below.
- **(b) Isolate `alpha` < 1 on a shape with arrowheads** (`needsIsolation()`), like SVG `opacity`: exact for `alpha`, chevrons included; does nothing for translucent colors. The decision of `design/done/2026-11-01_isolated_shape_compositing_plan.md` §6.1 (`alpha` not isolated) would stay for shapes without heads.
- **(c) Clip the shaft out of the heads** when the arrow is translucent: before the shaft is stroked, `save()`, a clip of a large rectangle minus the heads (`'evenodd'`), the shaft, `restore()`, the stroke state again, then the heads. Works for `alpha` and for translucent colors. Translucent means `alpha` < 1 or a translucent stroke color; the color is checked once per `stroke` value (the canvas normalizes an opaque color to `#rrggbb` and a translucent one to `rgba(…)`; reading `ctx.strokeStyle` creates a string, so only when the value changes); a gradient stroke counts as translucent. It leaves a thin seam where the two antialiased edges meet at the head's base, the reason the shaft overlaps today.

Measured 2026-12-11 (`costs.html`, this laptop, DPR 1, alpha 0.5, rotating lines with one head each; fps and engine CPU per frame):

| Arrows | Today | (b) isolated | (c) clip |
|---|---|---|---|
| 1 | 60 fps, 0.20 ms | 60 fps, 0.55 ms | 60 fps, 0.24 ms |
| 20 | 60 fps, 0.48 ms | 60 fps, 1.81 ms | 59 fps, 0.53 ms |
| 100 | 60 fps, 1.52 ms | **48 fps**, 3.28 ms | 60 fps, 0.97 ms |
| 500 | 60 fps, 1.95 ms | **10 fps**, 14.9 ms | **40 fps**, 2.56 ms |

Seam of (c): along the arrow's axis the alpha dips to 113 (straight) and 108 (at 30°) instead of 128 on a line about one pixel wide; not visible at normal size, unlike today's band of 192 over 40 % of the head. Opaque arrows don't pay for (c): they draw as today.

### 3.5 Edge Cases

| Case | Behavior | |
|---|---|---|
| Caps and chevrons while shrinking (`shrink_caps.html`: a line, stroke width 14, two heads of 44 scaled by hand as A2 would) | Filled heads with butt caps shrink to nothing without a jump (the prototype of §2 tested only these). Round and square caps: when the insets meet, the shaft's last stub with its caps vanishes in one frame (165 and 196 square units at lengths 14 and 24, about one stroke width squared). Chevrons: the join keeps a blob of 58–191 square units until the length is exactly 0 | D7 |
| Heads narrower than the stroke at the end of the shrink (`size × k` < `strokewidth`; for `'auto'` heads `k` < 0.28) | Today's rule for small heads applies: the shaft ends at the head's base and is wider than it, a short stub with small tips, then nothing. Continuous; looks odd only with thick strokes | D7 rows |
| Zero length (`sweep="0"`, a line from a point to itself, a polyline whose points coincide) | `k = 0`, so the shape draws as without heads. The canvas draws nothing for a zero-length path, round caps included (measured, `costs.html`): nothing appears. Today a zero-length line draws two full heads pointing right (the fallback direction) | test |
| `NaN` (a `ref` that isn't ready) | Nothing drawn and no error, as today: the canvas ignores `NaN` coordinates, whatever `k` becomes | test |
| Overshoot below 0 (`spring()`, curves `'back'` and `'elastic'`) | A sliver of up to a few degrees on the other side of `start` until the motion settles; `sweep="max(0, spring(…))"` clamps it | docs |
| Bounding box | Circle and ellipse use the whole shape, so gradients, hit boxes and isolation boxes don't depend on the direction | — |
| Dashes on a shrinking arrow | The dash pattern starts at the trimmed shaft, so it slides while the heads shrink; only on paths shorter than the heads | accept |
| Clip (D6 c) with overlapping heads (a polyline that turns back) | `'evenodd'` lets the shaft through where both heads overlap; two clips (one per head) would fix it at a higher GPU cost | accept |

## 4. Behavior After the Change

| Markup | Before | After |
|---|---|---|
| `sweep="-90"` (pie) | three quarters | a quarter going up |
| `sweep="90" anticlockwise="true"` (pie) | three quarters | a quarter going up |
| `start="0" end="270"` | three quarters | unchanged |
| `sweep="sin(t) * 90"` with `arrowend` | jumps to 359°; the head flips | shrinks, turns around at 0 invisibly, grows |
| `sweep="spring(…)"` (pie) going back to 0 | an almost full pie for 0.35 s | shrinks to 0, a sliver of up to 4° on the other side of `start` while the spring overshoots, then nothing |
| `alpha="0.5"` or `stroke="rgba(…, 0.5)"` with arrowheads (D6, option c) | a darker band where the shaft runs under a head | even, with a faint seam at the head's base |
| `sweep="-20"` with arrowheads | two floating heads | a 20° arc with small heads |
| `<pxl-line>` whose end passes through its start | full-size heads flip | heads shrink to nothing and turn around |
| an arc or line longer than its heads | — | unchanged |

Pages that rely on today's direction (found 2026-12-11; step 1 searches the rest):

| Page | Markup | Before | After |
|---|---|---|---|
| `examples/test37.html` line 186 | `start="glide(8) * 360" sweep="120" anticlockwise="true"` (a faint ring) | 240° | 120° anticlockwise |
| `examples/test37.html` line 192 | `start="-90" sweep="-ref.energy.value * 1.8"` (the red pie of the energy gauge, energy 50–100) | 180°–270° clockwise from the top: all but the wedge left of the top | that wedge: 90°–180° anticlockwise from the top |

`docs/circle.html` §5 lets the slider reach −40, which then shows the intended behavior.

## 5. Tests

- `tests/render.html` (testing plan §15, open question there): negative sweep and `anticlockwise` for circle and ellipse (pie quarters), `end` unchanged; arrowheads on short arcs (tip on the arc end, head smaller than full size, no floating head); a line through zero length.
- `tests/unit.html`: `pxl.arcEndRadians()` with sign and `anticlockwise`; the ellipse arc length against a fine chord sum; the scale factor at `length = 0`, `need / 2`, `need`, `2 × need`.
- Continuity: an arc animated through zero (`stage.render(t)` at t just before and after the crossing): the head size goes to 0 from both sides.
- Spring: a pie with `sweep="spring(…)"` going back to 0, frames rendered by hand as in `spring_overshoot.html`: no frame covers more than its `|sweep|`.
- §3.4 (D6): `alpha="0.5"` and `stroke="rgba(…, 0.5)"`, with a filled head and with a chevron: the pixel where the shaft runs under the head has the alpha of the head alone; an opaque arrow draws the same pixels as today.
- §3.5: zero length (a circle with `sweep="0"`, a line from a point to itself: no pixels); `NaN` sweep (no pixels, no error); caps and chevrons through zero length with the rule D7 decides (no drop larger than the shrink itself, as measured in `shrink_caps.html`).

## 6. Docs

- `docs/circle.html`, `docs/ellipse.html`: `sweep` text and the API reference ("signed: negative goes anticlockwise"), `anticlockwise` ("mirrors the sweep"); a short example with a negative sweep; an overshooting `spring()` shows a sliver on the other side, `max(0, …)` clamps it.
- `docs/arrows.html` "Rules & Edge Cases": heads shrink on paths shorter than them; translucent arrows (D6), and many of them on a layer with `alpha`.
- `reference/KILOPIXEL.md`: Circle and Ellipse "Drawing Logic", Arrowhead System "Rules & Limits" (replace "If a path is shorter than both insets combined, only the heads are drawn").

## 7. Open Decisions

| | Question | Recommended |
|---|---|---|
| D1 | `end` with `anticlockwise`: keep "from start to end in the arc's direction" (today) or make `end` also take the short way? | Keep: `end` is an absolute angle, "go until this angle" is its meaning; only `sweep` is a span |
| D2 | Polyline `length` for §3.2: the whole path, or each end's segment for its head? | The whole path (straight segments between the points; for `smooth` the same chords, a close enough estimate): heads shrink only when the whole polyline is shorter than them; a short last segment keeps today's clamp |
| D3 | Shrink threshold: the heads' lengths (as in the prototype) or the insets (where the shaft disappears)? | The heads' lengths: the prototype looked right with it, and it doesn't depend on `linecap` |
| D4 | Build the direction (§3.1) and the shrinking (§3.2) in one change or two? | Two commits, direction first: it changes pies and fills too, the shrinking only arrows |
| D5 | Heads on tight turns (seen in the prototype 2026-11-16, unrelated to the sign of `sweep`): an ellipse 130 × 40 from `start="90"` with `sweep="120"` ends just past the pointed end, where the curve turns on a radius of `ry² / rx` ≈ 12 while the head is 38 long. The head is aimed along the chord over its own length (unified arrowhead plan), so it lies across the tip and the trimmed shaft seems to run under it. Exists today; A2 doesn't change it (the arc is long, the head keeps its size). Options: accept it, or limit the head length to a multiple of the curve's radius at the end (a formula for ellipses), which makes a head shrink and grow as it moves around the tip | Accept it for now: a corner case of ellipses that are thin compared with the head; a size that changes along the tip could look like the jumps A2 removes. Revisit with a prototype row if a real page shows it |
| D6 | Translucent strokes under the heads (§3.4): (a) accept, (b) isolate `alpha` on shapes with heads, or (c) clip the shaft out of the heads? | (c): fixes `alpha` and translucent colors; 100 translucent arrows stay at 60 fps, 500 drop to 40 fps (today 60), opaque arrows are unchanged. Not (b): 500 arrows drop to 10 fps, 100 to 48. The docs name the layer's `alpha` for many translucent arrows. Independent of D1–D5, its own commit; not needed for 0.1 (it changes no behavior pages rely on) |
| D7 | Caps and chevrons on shrinking arrows (§3.5): with round or square caps the shaft's last stub vanishes in one frame; a chevron keeps a blob about one stroke width large until the length is 0 | Decide with prototype rows before building §3.2 (filled × butt / round / square, chevron × miter / round / bevel, thick strokes). Candidates: shrink the stroke-width parts with `k` too (the caps' and joins' extensions in `resolveArrow()`, and the chevron's line width while `k` < 1); or accept, since a path without heads also has a stroke-width stub that vanishes only at length 0 |

## 8. Steps

1. Search docs and examples for negative sweeps and `anticlockwise` (pages whose look changes).
2. §3.1 direction in `pxl.arcEndRadians()` and `ArcShape.drawArc()` (`arc.js`); render tests; KILOPIXEL.md and the circle / ellipse docs.
3. D7: prototype rows for caps and chevrons (`shrink_caps.html`), and the decision.
4. §3.2 / §3.3 shrinking in `resolveArrow()` and the four shapes, in the order of §3.2; render and unit tests; check the costs of §9 again in `costs.html` ("Math").
5. §3.4 as D6 decides: the clip in `shape.js`, called by the four shapes before the shaft; render test; ENGINE.md §6.4, KILOPIXEL.md Arrowhead System "Rules & Limits"; `costs.html` ("Frames") with the real build.
6. `docs/arrows.html` rules section.

## 9. Costs

Measured 2026-12-11 in `costs.html` (this laptop, DPR 1). D6's frame rates are in §3.4.

**Per frame**, only for shapes with arrowheads (circle, ellipse, line, polyline); a frame has 16.7 ms:

| New work | Cost |
|---|---|
| Direction (§3.1) | one comparison |
| Circle length | one multiplication |
| Line length | none (moved, not added) |
| Polyline length with early exit | 0.1 µs; 2–6 µs for 1,000 points that all lie within `need` |
| Ellipse chord sum (§3.3) | 0 with the shortcut; 0.4–1.1 µs otherwise (today's ellipse with two heads: 4–6 µs for its bisections) |
| Clip (D6 c) | only translucent arrows: `save()`, a clip path, `restore()`, the stroke state again |

1,000 ellipses with heads, the most expensive shape, add about 1 ms; the polyline's worst case needs a polyline whose 1,000 points all lie within its heads' length.

**No allocations** in a frame: the direction comes from the sign (§3.1), `k` and the scaled size are numbers, the arrow records are reused, the lengths loop over local numbers and `_flatCache`. `save()` / `restore()` and `clip()` create no JavaScript objects; reading `ctx.strokeStyle` creates a string, so the translucency check runs only when `stroke` changes.

**Size** (estimate, from 86,750 bytes of `pxl.min.js` for 3,773 lines of source code without comments: about 23 bytes per line):

| Part | Source lines (code) | Minified |
|---|---|---|
| §3.1 direction | ~5 (3) | ~0.1 KB |
| §3.2 / §3.3 shrinking, lengths, order in four shapes | ~60 (40) | ~0.9 KB |
| §3.4 clip and the translucency check | ~30 (20) | ~0.45 KB |
| D7 | depends on the rule | — |
| **Total** | **~95 (65), ~15 changed** | **~1.5 KB**: `pxl.min.js` ~84.7 → ~86.2 KB, gzipped ~25.9 → ~26.4 KB |

Tests about 150 lines (`tests/render.html`, `tests/unit.html`), docs about 80.

## Log

Newest first, one line per change (CLAUDE.md "Plans and TODO").

- 2026-12-11: costs and edge cases (`costs.html`, `shrink_caps.html`): §3.1 direction without an allocation; §3.2 order and what scales; §3.3 end-point shortcut; §3.4 D6 recommends the clip instead of isolation (measured); §3.5 edge cases with D7; §5, §6, §8 (new step 3), §9 costs and size.
- 2026-12-11: §1 spring overshoot (`spring_overshoot.html`); §3.4 translucent strokes under the heads with D6 (`translucent_heads.html`); §4, §5, §6, §8 step 4 to match; §4 two arcs of `examples/test37.html` that change.
- 2026-12-10: file references (Target Implementation, §3.1, §8) updated to `src/elements/shapes/arc.js`.
- 2026-11-28: circle and ellipse now share `pxl.ArcShape` (`src/elements/shapes/arc.js`): `drawArc()`, `aimArcArrow()` and `parameterOffset()` live there.
- 2026-11-28: `src/graphics.js` is gone (`design/done/2026-11-28_engine_restructure_plan.md` phase 3): transform, compositing and isolation helpers are in `src/compositing.js`, arc angles in `src/elements/shapes/arc.js`, arrow and line dash helpers in `src/elements/shape.js`, the points parser in `src/elements/shapes/polyline.js`; names stay.
- 2026-11-22: `design/done/2026-11-20_custom_shapes_plan.md` phase 2 built: the layer scales by the unit once, and the shapes and their helpers (`applyStyle(ctx)`, `applyStrokeState(ctx)`, `createGradient(ctx, value, slot)`, `resolveArrow(rec, value)`, `drawArrows(ctx, a, b)`, `applyTransformState(ctx, values)`) take no `u`; code here with `u` is the old form.
- 2026-11-20: `reference/KILOPIXEL.md` was split into `reference/KILOPIXEL.md` (language) and `reference/ENGINE.md` (engine); section names in this plan refer to the old single file.
- Status line until 2026-11-20: 🟡 **Proposed** (2026-11-16, direction and head behavior chosen with the prototype: the sign of `sweep` is the direction, heads shrink while the path is shorter than them, ellipses measure the arc length; D1–D5 open)
