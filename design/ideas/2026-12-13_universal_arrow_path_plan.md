# One Arrow Path for Every Shape

- **Status**: 🟡 **Proposed** (2026-12-14, parked: the per-shape arrow code stays; §12, how often today's heads turn)
- **Size**: architecture (the drawing of every arrow shape; where polyline heads sit and how they point)
- **Related**: `design/done/2026-10-14_unified_arrowhead_geometry_plan.md` (the head geometry, kept; §4.2 limit fixed), `design/done/2026-11-16_negative_sweep_arrowheads_plan.md` (§2.4, D2 revisited), `design/done/2026-10-23_smooth_polyline_spline_plan.md`, `design/2026-09-30_path_element_plan.md`, `design/ideas/2026-10-15_arrowcap_arrowjoin_plan.md`
- **Prototype**: `design/prototypes/2026-12-13_universal_arrow_path/` (probe, demo, benchmark, `violet.html`; runs against the build of commit `fe4e016`); `head_stats.js` and `polyline_failures.html` (how often today's heads turn, §12; today's build)

Each arrow shape places, aims and trims its heads in its own code. The plan: one shared routine in `pxl.Shape`. A shape
answers only two questions about its path (the point at a position, and tracing a piece). The head geometry stays as
it is. This replaces the per-shape aiming, trimming and end-skipping code. It fixes heads on dense and noisy
polylines and on short last segments, and makes a sampled circle point like `<pxl-circle>`. **Parked**
(§12): D1–D3 were agreed, then a hook case and the small size gain kept today's code.

---

## 1. Today

One theory, four implementations. All shapes share the head geometry (`resolveArrow()`, `drawArrows()`) and the
rules: the tip lies `tipAdvance` beyond the end; the head points along the chord over its own length; the shaft ends
`inset` from the end in a straight line. How a shape finds those points differs:

| Shape | Aim | Shaft trim | Dash offset of a start head | Own rules |
|---|---|---|---|---|
| line | along the line | along the line | the inset | — |
| circle | chord, `2·asin(d / 2R)` | same | R × trimmed angle | — |
| ellipse | chord, 12 bisection steps on the angle | same | the inset (a straight distance, about 1 % short) | — |
| straight polyline | the last segment only | inside the last segment, clamped to it | the inset | skip equal end points; skip end segments shorter than sw / 2 in all |
| smooth polyline | chord, inside the last Bézier segment only | `trimParameter()`, inside the last segment only | the inset (straight) | the same, plus `loadSegment()` bounds so a skipped point is no neighbour |

Code involved: `aimArcArrow()`, `parameterOffset()` (arc.js); `traceStraight()`, `traceSmooth()`,
`trimParameter()`, `isSamePoint()`, `pointDistance()`, the skip loops in `draw()` and the `first` / `last` parameters
of `loadSegment()` (polyline.js); the inset logic in `Line.draw()`.

The failures are all on polylines, the only shape whose pieces can be shorter than a head: the aim and the trim stop
at the last vertex.

## 2. Findings

Checked with `probe.html`: each case is rendered three times (whole, shaft only, head only) at 4 to 6 device pixels
per unit. It counts shaft pixels that the head doesn't cover in front of the head's base (filled) or outside the
chevron. It also records the tip position and the head's angle. Set 1: 1,188 cases (4 shapes, filled and chevron, 3
caps, 3 joins, sizes from the stroke width to 6 × it, stroke widths 2 to 30, tight curves). Set 2: 84 cases (dense
arcs as straight and smooth polylines, noisy data, ellipse ends at 20°, 45°, 70°, 135°).

| Case | Today | Proposed (`walkback_patch.js`) |
|---|---|---|
| A circle sampled every 2 units as a straight / smooth polyline, head direction (circle: 115.5°) | 130.5° | 115.3° to 115.5° |
| The same, shaft showing at the tip | up to 0.2 × sw beside the head | none |
| Noisy data (last point ±1 unit off) | head −20° to +18° off; chevrons visibly crooked | within ±8° |
| Short last segment after a corner, filled | 6 of 27 cases show shaft | 3 of 27, all heads as small as the stroke |
| The same, chevron | 10 of 81 | 6 of 81, all heads as small as the stroke |
| Straight polylines with end segments longer than the head | — | pixel-identical |
| Smooth polylines, normal | — | a few pixels differ (31 px, alpha up to 15 of 255) |
| Lines, circles, ellipses | 0 failures for filled auto and larger heads | same geometry, same results |

The remaining failures in set 1 are the designed pointed cap (`size` = `strokewidth`, narrower than a solid corner
can hide) and very small chevrons; they are the same with every option measured.

## 3. The Design

### 3.1 What a Shape Answers

A path position `u` runs from 0 (start) to `N` (end); every whole number is a vertex or a piece boundary. Three
methods on each arrow shape, no allocation:

| Method | Does |
|---|---|
| `arrowPath()` | prepares the path from the values (fields the other two read) and returns `N`; 0 when there is no path |
| `pathPoint(u, out)` | writes the point at position `u` into `out` (a pre-allocated pair) |
| `tracePath(ctx, u0, u1)` | adds the piece from `u0` to `u1` to the current path as a new subpath, natively |

| Shape | `N` | `pathPoint` | `tracePath` |
|---|---|---|---|
| line | 1 | in between the two points | `moveTo`, `lineTo` |
| straight polyline | points − 1 | in between the points of segment ⌊u⌋ | `moveTo`, `lineTo` through the points |
| smooth polyline | points − 1 | Bézier point of segment ⌊u⌋ (`loadSegment()`) | `bezierCurveTo()`, the two end segments split with de Casteljau (`splitSegment()`) |
| circle / ellipse | pieces of equal angle, at most 90° each | `rx·cos`, `ry·sin` at the piece's angle | `traceArc()` between two angles (keeps the short-arc chord) |

The 90° pieces make the straight distance from an end grow monotonically inside each piece of an arc, which the
search in §3.2 relies on. A polyline's vertices are its pieces.

### 3.2 What `pxl.Shape` Does

One routine, `drawArrowPath(ctx)`, called by each arrow shape's `draw()`. It resolves both heads (`resolveArrow()`,
unchanged); without heads it returns `false` and the shape draws its path natively, as today, at no extra cost.
With heads:

1. **Find** (`pathOffset(fromEnd, distance)`): from one end, walk the boundaries until one is at least `distance`
   away in a straight line, then 16 bisection steps inside that piece. One function for every shape and every
   distance.
2. **Aim**: the head points from the path point one head length away (step 1) to the end (`aimArrow()`, unchanged).
   This is the chord rule arcs use today, now across vertices too: the direction depends on the curve, not on how
   many points describe it. If no point is that far, the farthest boundary is used; if that is closer than 0.01, the
   path has no length and gets no heads, on every shape.
3. **Trim**: `u0` = the position `inset` from the start, `u1` = the position `inset` from the end. A side the path
   never gets that far from gives its far end. The shaft is drawn only if `u0 < u1`, otherwise only the heads (as
   today).
4. **Dashes**: with a dash pattern and a start head, the length of the piece from 0 to `u0` goes to `applyStyle()`:
   16 chords per piece through `pathPoint()`, exact on straight pieces, 0.1 % on a 90° ellipse piece. Without a dash
   it isn't computed.
5. **Draw**: `tracePath(ctx, u0, u1)`, `applyStyle()`, `drawArrows()` (unchanged).

Hit testing runs `draw()` on the test context, so it follows without a change.

### 3.3 What a Shape Keeps

Its own drawing without heads: rings, pies, chords, closed polylines, the fill, the bounding box and the hit box. A
fill on an open path with heads keeps following the trimmed shaft, as today. Heads stay on open, stroked paths only
(`hasArrowheads()`, `isOpenArc()`).

### 3.4 Cost

Per head: the walk (one distance per boundary passed, usually one or two), two searches of 16 `pathPoint()` calls
(aim and trim; the trim's search can start inside the aim's bracket, since `inset` is below the head length for
filled heads), the dash length only with a dash. Today the circle uses a closed formula; the bisection costs more
there.

Benchmark (`bench.html`, 1000 × 1000 canvas, `strokewidth` 6, `auto` heads at both ends, ms per frame, headless
Chrome on one laptop). The prototype allocates closures and resolves and aims each head twice, so it overstates the
engine's cost:

| Shapes | Today | Prototype | Per shape |
|---|---|---|---|
| 20 lines | 0.31 | 0.44 | +6 µs |
| 200 lines | 0.66 | 1.09 | +2 µs |
| 1,000 lines | 5.11 | 7.15 | +2 µs |
| 200 arcs | 0.79 | 1.74 | +5 µs |
| 1,000 arcs | 5.35 | 9.90 | +5 µs |
| 200 smooth polylines | 1.59 | 2.33 | +4 µs |
| 1,000 smooth polylines | 16.56 | 19.86 | +3 µs |

**Budget** for the engine version: at most 1 µs per arrow shape above today (`tools/compare_builds.js`), no
allocation per frame. If arcs miss it, a shape may answer the search itself (an optional fast path, as
`parameterOffset()` does for circles today); measured first, not built in advance.

## 4. Behavior After the Change

- **Polyline heads sit on the written end points**, with no skipped segments. The head is turned by the path over its
  length, not by the last segment: dense and noisy data point like the curve they sample.
- **A short last segment after a corner** turns the head toward the corner, its base on the path (D1). To point along
  the last segment, make it at least as long as the head.
- **A head longer than the whole path** points at the farthest point; the shaft shows only where the insets don't
  meet, as today.
- **No length, no heads**: the same rule for all four shapes (a path whose farthest point is under 0.01 away).
- **Dashes** behind a start head on ellipses and smooth polylines keep their place exactly (today about 1 % short).
- **Unchanged**: lines and circles (pixel-identical or sub-pixel, checked with `tools/compare.html`), ellipses, the
  heads' shape and size, caps, joins, chevrons, translucent arrows, hit testing.

## 5. Decisions

### D1 Head direction across vertices

- **a (recommended)**: the chord over the head length, on every shape. One rule; a polyline through the points of a
  circle points like the circle; no shaft shows beside the head. A short last segment after a corner tilts the head.
- **b**: the last segment's direction on straight polylines, the chord elsewhere. Keeps today's look after a corner;
  keeps the dense-data error (15° on the sampled circle) and the shaft showing beside the head.

### D2 The polyline end-skipping rule (2026-11-16 plan, D2)

- **a (recommended)**: drop it. With D1 a, a tiny last step no longer turns the head (±8° measured with the rule gone,
  ±20° today with it), and heads stay on the written point instead of moving up to half a stroke width back.
- **b**: keep it. It changes nothing for D1 a, and keeps the code this plan removes.

### D3 Public or internal

- **a (recommended)**: internal. `arrowPath()`, `pathPoint()` and `tracePath()` aren't listed in KILOPIXEL.md §12.
  A custom shape or `<pxl-path>` (which keeps its parsed segments) can get heads later by implementing them, decided
  when one needs it.
- **b**: public now, with `arrowstart` / `arrowend` / `arrowstyle` for custom shapes. Adds API before 0.1 without a
  user asking for it.

## 6. Dropped Options

| Option | Why not |
|---|---|
| Hide the shaft by clipping it under the head (`universal_patch.js`) | Simplest per shape and independent of caps and dashes; hid the shaft in all 1,272 cases. A clip costs about 22 µs per shape: 1,000 lines 29.4 ms instead of 5.1, 1,000 smooth polylines 48.8 instead of 16.6 |
| Fix polylines only (`walkback_patch.js` in polyline.js) | Fixes the bug, keeps four implementations of one rule |
| Flatten the path into a cached polyline once per draw | Needs a buffer of unknown size or a cap; the shaft would lose native arcs and curves; `pathPoint()` gives the same answers without a copy |
| Position by arc length | Needs integrals on ellipses and Bézier curves; heads need straight distances; only the dash offset needs a length |
| `Path2D` | Can't be queried for points (the reason `<pxl-path>` has no heads today) |

## 7. Not Part of This Plan

Decided separately; this plan changes none of them:

- **The `auto` size law**: today `3.6 × strokewidth`. An affine `10 + 2.6 × strokewidth` (equal at 10) would match
  the sizes picked by eye in the docs (15–17 at stroke width 2, 50–60 at 10) and TikZ's convention.
- **What `size` means for a chevron**: today the vertex triangle; the visible outline is wider by the stroke (at
  stroke width 10, auto: 4.3 to 4.9 × the stroke instead of 3.6).
- **Other head shapes** (open, stealth, round) and rounded corners (`design/ideas/2026-10-15_arrowcap_arrowjoin_plan.md`):
  only `traceArrow()` and the trim depth change, never the shapes.

## 8. Known Limits

- A piece whose distance from the end rises past the target and falls again (a smooth segment looping back near its
  end) may give a later crossing; today's `trimParameter()` has the same limit.
- Heads as small as the stroke can show the shaft at a corner: the pointed cap is narrower than the stroke's corner.
- Measured in headless Chrome only; the geometry is plain arithmetic, the drawing calls are the ones used today.

## 9. Tests

- Change: the two polyline skipping tests in `tests/render.html` become "a head on the written end point".
- New, `tests/render.html`:
  - a circle's points as a straight and a smooth polyline: the head's direction within 0.5° of `<pxl-circle>`'s, no
    shaft pixel outside the head;
  - noisy last point: the head within 8° of the data's direction;
  - a short last segment after a corner: no shaft outside the head (filled and chevron);
  - a head longer than the whole path on each shape: heads only, no stray stroke;
  - no length (all points equal, a line of length 0, a sweep of 0): no heads on any shape;
  - dashes behind a start head on an ellipse and a smooth polyline match the path without heads.
- Kept as they are: all other arrow tests (geometry, translucency, dashes, chevrons on tight curves).

## 10. References and Docs

- `reference/KILOPIXEL.md` §10: the polyline-ends bullet becomes "heads sit on the end points and point along the path
  over their length".
- `reference/ENGINE.md` §6.4: the trim, aim and dash bullets become the routine of §3.2 and the three methods; §6.5:
  the polyline arrows bullet and `parameterOffset()` go.
- `docs/arrows.html`, Rules & Edge Cases: "polyline ends" rewritten, with a short last segment after a corner shown.
- `git grep` for the removed names in `reference/`, `design/TODO.md`, `tests/`, `docs/`, `examples/`.

## 11. Steps

Each step builds and passes `node tools/run_tests.js --tests`.

1. `drawArrowPath()` and `pathOffset()` in `pxl.Shape`; `<pxl-line>` uses them: pixel-identical (`tools/compare.html`).
2. Circle and ellipse; `aimArcArrow()` and `parameterOffset()` go. Speed against the budget (§3.4).
3. Polylines; the skipping, `trimParameter()`, the trimming in both tracers and `loadSegment()`'s bounds go.
4. The tests of §9; `tools/compare_builds.js` for all four shapes.
5. References, the docs page, the TODO item; the full `node tools/run_tests.js`.

## 12. Parked (2026-12-13)

Today's per-shape code stays. Found after D1–D3 were agreed:

- **A hook**: demo section 3's violet curve rises steeply, then turns back for its last 18 units under a head 37 long.
  Today's head points along that last piece, backwards; the filled triangle, turned by that angle, happens to look
  like it points up, while the chevron shows the real direction. The walk-back points the head between the rise and
  the hook, and its cut at a straight distance from the end (a circle) left the shaft beside the head: 0.1 to 5 square
  units with filled heads, 24 to 99 with chevrons (a stub above the head). `violet.html` shows the three versions.
- **A better cut**: across the head, at the same depth behind the tip (`walkback_patch.js` with
  `el.__planar = true`, `probe.html?set=2&impl=w&planar`). Identical on straight ends; on the hooks 0 square units
  with filled heads, 1 to 10 with chevrons; set 1 and the dense and noisy cases unchanged. If the plan is picked up,
  step 3 of §3.2 uses this cut instead of `inset` as a straight distance.
- **Size**: today's aiming, trimming and skipping code is about 200 lines (line 29, circle and ellipse 47, polyline
  122); the plan's estimate is 165 to 195 with the shared code. The gain is one rule instead of four, not less code.
- **What is left today**: polyline heads point along the last segment, so dense or noisy data and a last segment
  shorter than the head after a corner turn them and can show the shaft (`examples/test57.html` section 13).
- **How often** (2026-12-14): the head's angle against the direction the points really have at their end, over 500
  random variants each (`head_stats.js`; `polyline_failures.html` shows them at normal size and 3 ×). Measured with
  the straight polyline's rule; a smooth polyline also aims inside its last segment only, so the spline doesn't change
  it (`design/ideas/2026-11-11_polyline_smoothstyle_plan.md` §6).

  | Points | Stroke | Median | Over 30° |
  |---|---|---|---|
  | Pen or finger stroke: the end wiggles 1–2 units while the pen lifts | 4 / 8 | 79° | 83 % / 75 % |
  | Mouse stroke: the slow end steps on whole units | 4 | 16° | 16 % |
  | Noisy data, a point every 3 units, each up to 2.5 off | 4 | 26° | 43 % |
  | Noisy data, a point every 6 units, each up to 2.5 off (test57) | 8 | 14° | 10 % |
  | Noisy data, a point every 6 units, each up to 1 off | 4 | 6° | 0 % |

  A filled head is an equilateral triangle, so a head turned by about 120° looks unturned; chevrons show the real
  direction. Filled heads on the pen strokes still look turned by more than 30° in 54 % (median 31°). The heads that
  matter for annotation and drawing tools (pen, touch, live data) are the ones today's rule gets wrong most often.

