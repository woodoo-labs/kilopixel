# Polyline Smoothing: the Default Spline and `smoothstyle`

- **Status**: ✅ **Implemented** (2026-12-15, for 0.1: `smoothstyle="natural"`, D1–D6 as recommended; the default stays centripetal)
- **Date**: 2026-11-11
- **Related**: `design/done/2026-10-23_smooth_polyline_spline_plan.md` (the centripetal spline, implemented 2026-10-24), `design/2026-11-27_release_0_1_plan.md` (B6: built for 0.1), `design/ideas/2026-09-07_plot_element_plan.md` §10 (`<pxl-plot>` samples at equal steps, §8), `design/ideas/2026-12-13_universal_arrow_path_plan.md` (heads on dense or jittery points, §6)
- **Target Implementation**: `src/elements/shapes/polyline.js`, `tests/index.html`, `reference/KILOPIXEL.md` (Smoothing), `reference/ENGINE.md` (Polyline, Smooth), `docs/polyline.html` (new section, section 8 wave), `docs/walkthrough.html` section 9 (D3)
- **Prototypes** (`design/prototypes/2026-11-11_polyline_smoothstyle/`): `spline_lab.html` (12 sets of points × the splines, drawn by the engine; `?v=` picks the columns), `arrow_lab.html` (10 arrows × the splines), `two_styles.html` (examples for both styles; a `smooth` number with `natural`), `overshoot.html` (are the points the highest and lowest of the curve), `curvature_comb.html` and `curvature_check.js` (steps in the bend), `sine_accuracy.js` (equal and uneven steps), `sec9_natural.js` (walkthrough section 9 and a figure eight with `natural`), `natural_smooth.js` (scaled handles or tension), `natural_last_segment.js` (heads on `natural`), `natural_polyline.js` and `natural_cost.js` (`natural` written into the engine: speed, garbage, size); `spline_error.js` and `spline_offset.js` (walkthrough section 9 sampling, cited by the plot plan); `smoothstyle_lab.html` (the built engine in 16 examples with sliders, both styles, checked against its own solver) and `smooth_above_one.html` (`smooth` 0.5–2 in both styles)

`smooth` keeps the centripetal spline as the default: it suits points placed by hand and points whose spacing is uneven or unknown. `smoothstyle="natural"` adds a C2 spline for points computed at equal steps (formulas, waves, values at a fixed rate): it bends without steps and lies several times closer to the true curve there; arrowheads work on it while the last segment is at least half as long as the one before. The capped uniform spline proposed on 2026-12-13 is dropped: `natural` beats it on equal steps, the default on uneven ones. Built on 2026-12-15 for 0.1, not after it as first planned (§ Built).

---

## 1. Problem

Since 2026-10-24 `smooth` uses a centripetal Catmull-Rom spline. It fixed hooks, run-back and straight ends for points placed by hand, but it is worse for points **computed at equal steps** of a parameter (a formula, values over time): where such a curve slows down, the points crowd together and the centripetal spline turns too sharply. The walkthrough's Lissajous curve (section 9) had 100 points; cut to 60, its tips turned pointed, so it has 120 since.

Largest distance from the drawn curve to the true curve (stage units; `sec9_natural.js`):

| Curve | Points | Centripetal (today) | Uniform | Natural |
|---|---|---|---|---|
| Walkthrough section 9, worst of all 25 slider settings (1–5 × 1–5) | 40 | 13.9 | 3.3 | **0.5** |
| Same | 60 | 7.0 | 0.7 | **0.1** |
| Same | 120 | 1.6 | 0.0 | **0.0** |
| Figure eight `sin(2v)`, `cos(v)`, 680 × 420 | 20 | 9.8 | 1.2 | **0.2** |

**Steps in the bend.** A Catmull-Rom spline keeps the direction continuous at each point, but not how sharply the curve bends: the bend changes in a step at each point, which the eye reads as a faint corner. Largest step at a point, in % of the sharpest bend of the true curve (`curvature_check.js`; `curvature_comb.html` shows them):

| Curve | Points | Uniform | Centripetal | Natural (C2) |
|---|---|---|---|---|
| Walkthrough section 9, 2 : 3 | 120 | 3 % | 25 % | 0 % |
| Same | 60 | 7 % | 33 % | 0 % |
| `docs/polyline.html` section 8 wave, between the ends | 9 | 61 % | 71 % | 0 % |
| Same wave | 17 | 32 % | 45 % | 0 % |

More points only shrink the steps slowly; only a C2 spline draws the 9-point wave as a clean sine.

**But steps aren't always equal.** A sine wave (8 points per wave, amplitude 60, docs section 8), largest distance to the true curve (`sine_accuracy.js`):

| Spacing of the points | Centripetal | Uniform | Natural |
|---|---|---|---|
| Equal steps | 1.1 | 0.7 | **0.6** |
| Equal steps, steep wave (6 per wave, amplitude 120) | 8.0 | 3.1 | **1.3** |
| Each x moved by up to ±15 % of a step | **2.9** | 3.5 | 3.6 |
| Each x moved by up to ±30 % of a step | **5.5** | 7.1 | 7.4 |
| Steps alternating 1 : 3 | **6.1** | 8.0 | 10.1 |

The uniform and natural splines assume equal steps between the points; the centripetal spline assumes steps that grow with the distance between points. With equal steps the first two win; as soon as the steps vary, the centripetal spline is closest. It is the safe default when the spacing isn't known, and an author who computes points at equal steps knows it and can say so.

## 2. Use Cases

- **Points placed by hand** (the author picks each coordinate, often unevenly spaced): paths, connector arrows, shapes with corners. Default.
- **Measured data** (sensor values, a recorded mouse path): uneven or unknown steps. Default.
- **Curves from formulas** written as points (math curves, Lissajous figures, spirals: walkthrough section 9) and **waves from few points** (`docs/polyline.html` section 8). `natural`.
- **Values at a fixed rate**, e.g. a React or Vue component that builds `points` from an array of samples (`design/done/2026-10-30_framework_compatibility_plan.md`). `natural`.
- **`<pxl-plot>`** samples at equal steps by definition (§8).

## 3. Options

Lab (`spline_lab.html`, `smooth="1"`): error is the largest distance to the true curve, measured both ways (a different measure from §1); a hook is a segment that runs against its own chord.

| Case | Uniform, clamped ends (before 2026-10-24) | Centripetal (today) | Uniform, handles ≤ ½ segment | C2, natural ends |
|---|---|---|---|---|
| Short first segment | clean | clean | clean | hook |
| Three points in a line, unevenly spaced, then a bend | run-back | clean | clean | run-back |
| Arrow, a short segment before a long one | wiggle | clean | small wiggle | wiggle |
| Zig-zag and bow tie of `docs/polyline.html` section 3 | peaks tilt, straight ends | tight peaks, straight middle | round, as uniform | overshoots past the points |
| Data at equal x steps | dips at a flat run | V-shaped valleys | dips at a flat run | dips, overshoot |
| Figure eight, 20 points | 2.8 | 9.0 | 2.8 | 2.7 |
| Lissajous 3 : 2, 36 points | 2.9 | 3.5 | 2.9 | 3.0 |
| Damped oscillation, 24 samples | 7.3 | 20.2 | 10.7 | 5.4 |

Every case has a clear winner, and it is always the centripetal or the natural spline:

| Points | Best | Why |
|---|---|---|
| Placed by hand | centripetal | `natural` swings out past the points next to a short segment (the speech bubble in `two_styles.html` gets dents and a loop at its tail); the capped uniform spline adds small wiggles |
| A chart of measured values | centripetal | the others dip below flat stretches and swing past peaks |
| Uneven or unknown steps | centripetal | §1 |
| Computed at equal steps | `natural` | closest to the true curve, no steps in the bend (§1) |

- **Capped uniform** (uniform handles, each at most half its segment; proposed as the new default on 2026-12-13): **dropped.** It is never the best: `natural` is better on equal steps, the centripetal spline on uneven ones (§1), and heads on uneven ends placed by hand bend 1.5–2 times as much as today (`arrow_lab.html`). As a default it would also change how existing pages look just before the release.
- **C2 spline** (natural cubic spline at equal parameter steps): the bend is continuous, so waves and data from few points look clean. It isn't local: moving one point moves the whole curve, about a quarter as much one point further away. A style, not the default.
- **alpha 0.25**, **chordal** (alpha 1) and **Paper.js "geometric"** (chord direction, handles split by segment length): between the others on every case; none fixes both sides.
- **Knots at the x steps** (the spline of D3's `curveMonotoneX` before its limiter): best on charts with uneven x steps (1.0–1.5 where the others reach 5.5–10, `sine_accuracy.js`), but only for points whose x never turns back. A topic for `<pxl-plot>`, not for a polyline.

**Are the points the highest and lowest of the curve?** For points placed by hand or measured, an author expects it; for computed points it is wrong (the true peak of a sine lies between two samples). Largest distance past the points' heights (`overshoot.html`):

| Points | Centripetal | Capped uniform | Natural | Centripetal, level at peaks |
|---|---|---|---|---|
| Zig-zag (both sides of each peak at 45°) | 0.0 | 3.3 | 17.7 | 0.0 |
| A peak with a steep and a gentle side | 5.6 | 1.1 | 2.1 | 0.0 |
| A chart of measured values | 8.2 | 21.0 | 43.5 | 1.9 |
| Sine samples, 6 per wave (the true curve: 11.7) | 5.2 | 8.4 | **11.2** | 0.3 |

The centripetal spline leaves a point halfway between the directions to its neighbours, which is level only where both sides are equally steep. **Level at peaks** (the handles of a point higher or lower than both neighbours turned level) would keep placed peaks on top, but it only knows up and down (a rotated shape or the leftmost point of a blob isn't covered), sharpens narrow troughs and flattens two near-equal peaks: not proposed. Charts that must not pass their values need a monotone spline (D3 `curveMonotoneX`), again a topic for `<pxl-plot>`.

## 4. Proposal

**The default stays centripetal (D4).** Nothing changes before 0.1.

**After 0.1:** `smoothstyle` chooses the spline:

```html
<pxl-polyline smooth="true" smoothstyle="natural" points="…"></pxl-polyline>
```

| Attribute | Values | Default |
|---|---|---|
| `smoothstyle` | `'centripetal'` \| `'natural'` | `'centripetal'` |

- `smooth` says **how much** the curve bends, `smoothstyle` **how**. Like `arrowstyle` next to `arrowstart` / `arrowend`, it has no effect until its main attribute is on. With one alternative `smooth="natural"` would do, but `smooth`'s number is independent of the style: `smooth="1.2" smoothstyle="natural"`, and `smooth` animated from 0 to 1 works in both.
- An unknown value draws `centripetal`.
- **D6, a `smooth` number with `natural`:** it scales the handles, as in the default; the curve has no steps in the bend at 1 only. The alternative, tension (the number goes into the solve, D in `D[i−1] + c·D[i] + D[i+1]` with `c = 4 + 6·(1/smooth − 1)`), keeps the bend continuous at every value but wobbles between the points above 1 and breaks down from 1.5, and negative values mean nothing. Section 8 wave, worst over 96 phases (`natural_smooth.js`; `two_styles.html` shows 0.5 and 1.4):

| `smooth` | 0.5 | 0.8 | 1 | 1.2 | 1.4 |
|---|---|---|---|---|---|
| Scaled handles: largest step in the bend | 141 % | 22 % | 0 % | 10 % | 14 % |
| Tension: largest step in the bend | 0 % | 0 % | 0 % | 0 % | 0 %, wobbles |
| Today's default at 1, for comparison | | | 71 % | | |

**D1 (name)**, recommended `smoothstyle`:

| Name | Note |
|---|---|
| **`smoothstyle`** | Pairs with `smooth`, same pattern as `arrowstyle` |
| `spline` | Short, but nothing ties it to `smooth` |
| `smoothmode` | Confusable with `mode` (absolute / relative coordinates) |
| `curve` | Too vague: every smooth shape draws curves |
| `alpha` (D3's name) | Taken: opacity |

The values are the standard names (D3 `curveCatmullRom.alpha(0.5)` / `curveNatural`, Wikipedia), so users can look them up.

## 5. Engine

`loadSegment()` serves the drawing loop and the arrow trimming, and hit testing traces the same path on `pxl.dummyCtx`, so all three follow. The centripetal spline doesn't change.

- **`natural`**: before tracing, `draw()` (and `getHitBox()`) solve for the tangents of all points once, `D[i−1] + 4·D[i] + D[i+1] = 3·(P[i+1] − P[i−1])`, with natural ends (`2·D[0] + D[1] = 3·(P[1] − P[0])`) or wrapping around when `closed` (the corners folded in by Sherman–Morrison). The Thomas algorithm solves it in O(n); both coordinates share the matrix, so its factors are computed once. `loadSegment()` then sets the handles to `D · smooth / 3`. Written into the engine in `natural_polyline.js`; its handles match an independent solver within 1e-12 on 7,980 random segments, open and closed.
- **No allocations per frame**: the tangents, the factors and the closed-path correction are typed arrays, made on the first `natural` draw and again only when the number of points changes (32 bytes per point); a polyline that is never `natural` keeps three empty ones.
- **The style is checked once per draw**, not per segment: the prototype checks per segment, and a centripetal polyline measured 1.54 → 1.83 µs at 60 points.
- **D2 (repeated points)**, recommended **corner in both styles**: a zero-length side gets no handle, as today, so "a point written twice is a corner" (`docs/polyline.html` section 4) stays one rule. In `natural` a repeated point splits the solve into runs (not in the prototype yet).
- **Attributes**: `smoothstyle` only goes into `static defaults` (`smoothstyle: 'centripetal'`).

**Cost** (`natural_cost.js`, Node 24, 2026-12-14): the curve math per polyline per frame, in µs (reading the points, the solve, every segment):

| Points | Today, open / closed | `natural`, open | `natural`, closed |
|---|---|---|---|
| 10 | 0.27 / 0.33 | 0.35 | 0.49 |
| 60 | 1.5 / 1.7 | 2.3 | 2.9 |
| 500 | 14 / 15 | 20 | 26 |
| 5000 | 195 / 212 | 262 | 318 |

- About 10–20 ns more per point, 1.3–1.7 times today's math. Drawing costs more: a 60-point polyline took about 12 µs with its stroke (headless Chrome, `scratch/natural_engine/bench.html` (not kept)), so `natural` adds 5–10 % to its frame time.
- Garbage: no collection in 1,000,000 frames, open or closed (the control, one small array per frame: 224).
- Size: `pxl.min.js` +1,375 B (87,809 → 89,184 B), gzipped +485 B; `polyline.js` +58 lines of code and 12 of comment.

## 6. Arrowheads

A head points along the chord from the curve point one head length before the end to the end point (`traceSmooth()`), so only the last stretch of the curve matters. The default stays, so today's heads stay.

**On `natural`**, the ends run out straight (no bend at the end point), which suits a head. Kink: the angle between the head's axis and the shaft where the shaft goes under the head, one head length from the end (`arrow_lab.html`; its head directions match the engine's within 0.03°):

| Case | Centripetal (today) | Natural |
|---|---|---|
| Heads in `docs/`: arrows section 1, polyline section 6 (both), arrows "Polyline Ends" | 1.3–1.8° | 0.7–1.0° |
| A long last segment after a short one | 0.1° | 0.0° |
| Sampled: sine wave, spiral | 0.1–0.7° | 0.0–0.2° |
| A straight last segment as long as the head, after a longer bend (the advice in `docs/arrows.html`) | 4° | 28° |
| A short last segment after a long one, in a new direction | 6° | 71°, hook |
| A noisy last step, 19 long, turning about 60° | 18° | the head turns around |

It goes wrong only when the last segment is much shorter than the one before. Four points, the last segment L times the one before, turning by θ; kink today / natural (`natural_last_segment.js`):

| θ | L = 1 | ½ | ⅓ | ¼ |
|---|---|---|---|---|
| 30° | 1° / 0° | 2° / 4° | 3° / 19° | 5° / 33° |
| 60° | 1° / 0° | 2° / 3° | 4° / 11° | 7° / 28° |
| 90° | 1° / 0° | 2° / 1° | 4° / 4° | 6° / 7° |

- **The rule for `natural`**: keep the last segment at least half as long as the one before; points computed at equal steps meet it by themselves. The advice in `docs/arrows.html` for the default (a short straight last segment) is what `natural` doesn't like; its docs say so (§7).
- **Rejected**: the centripetal spline only for the segment that carries a head. Turning `arrowend` on or off would change the curve.
- **Heads on dense or jittery points** (pen and touch strokes, noisy data) go wrong with either spline and on straight polylines: the last segment is a tiny jitter. That is `design/ideas/2026-12-13_universal_arrow_path_plan.md`, independent of this plan.

## 7. Docs (after 0.1)

**`docs/polyline.html` section "Smooth Style"**, after "4. Sharp Corners": one stage, each shape with a `smoothstyle` dropdown in its tab (`two_styles.html` has all three):

| Shape | Starts with | Switching shows |
|---|---|---|
| **Arrow**, points placed by hand, a short segment before a long one, `arrowend` | `centripetal` | `natural`: an S-curve before the long segment |
| **Speech bubble**, closed, placed by hand | `centripetal` | `natural`: dents in the sides, a loop at the tail |
| **Sine wave** from 9 points, moving | `natural` | `centripetal`: lumps and faint corners at the points |

**Text** (draft):

> `smoothstyle` chooses how the curve bends between the points. The default, `centripetal`, suits points you place yourself or measure: the curve stays close to the straight path, also where the spacing changes. `natural` is for points calculated at equal steps, such as a formula or values at a fixed rate: it bends without steps, so a wave from a few points looks clean. Each point moves the whole `natural` curve a little, and next to a short segment it swings out past the points: keep its segments about equally long, also the last one under an arrowhead.

- Section 8's wave switches to `natural`; the element reference gets a `smoothstyle` row.
- **D3**: walkthrough section 9 goes back to 60 points with `natural` (0.1 at the worst setting, §1, against 1.6 for today's 120 centripetal points; 60 is divisible by every slider frequency 1–5, so curves traced several times hit the same points on every pass).
- `reference/KILOPIXEL.md` Smoothing and `reference/ENGINE.md` Polyline / Smooth describe both styles.

## 8. Reuse in `<pxl-plot>`

`<pxl-plot>` samples `fx` / `fy` at equal steps of `v` (plot plan §10): `natural` fits, and the plot plan decides whether it is the plot's default.

- `loadSegment()`, `solveNatural()`, `traceSmooth()`, and the arrow helpers `trimParameter()` / `splitSegment()` work on a flat `Float64Array` of points, which is also how the plot plan stores its samples.
- How the plot gets the code is decided in the plot plan: extend `pxl.Polyline`, or move the spline into a shared helper. A shared helper must follow the underscore rule (`_flatCache`, `_segment` and `_split` are owned by `polyline.js` today), so the points and output arrays would be passed in instead of read from `this`.

## 9. Tests (`tests/index.html`)

- `smoothstyle`: default `'centripetal'` draws as today; an empty, removed or unknown value draws `centripetal`; `smoothstyle` without `smooth` draws straight segments.
- `natural`: control points match the solve, open and closed; evenly spaced sine samples have no step in the bend at any point; a closed path joins without a step; a `smooth` number scales the handles (D6).
- Repeated point: corner in both styles (D2).
- Arrowheads on `natural`: the trimmed shaft ends on the same curve (shared `loadSegment()`); the head on a sampled sine points along the curve.
- The hit box of a `natural` curve includes its handles; changing the number of points resizes the buffers.

## 10. Decisions

| # | Question | Recommendation | When |
|---|---|---|---|
| D4 | Default spline | Centripetal stays; the capped uniform spline is dropped (§3) | Before 0.1: nothing to do |
| D5 | Further styles | Only `natural` (§3) | After 0.1 |
| D1 | Attribute name | `smoothstyle` (§4) | After 0.1 |
| D6 | A `smooth` number with `natural` | Scales the handles, as in the default (§4) | After 0.1 |
| D2 | Repeated point | Corner in both styles (§5) | After 0.1 |
| D3 | Walkthrough section 9 | 60 points with `natural` (§7) | After 0.1 |

## 11. Steps

1. Before 0.1: nothing; the plan stays parked.
2. After 0.1: move this plan to `design/` with a TODO item; decide D1, D2, D3, D5, D6.
3. Engine: `natural` in `polyline.js` from `natural_polyline.js`, with the style checked once per draw and D2; `node build.js`, the `~NNKB` sizes, tests.
4. KILOPIXEL.md, ENGINE.md, the docs section, section 8 on `natural`, walkthrough section 9 at 60 points; check the pages with `tools/compare.html`, the console, the tests.
5. Plan to ✅, TODO item removed; plot plan §10 points to the shared code.

## Built (2026-12-15)

- **For 0.1, not after it:** picked up on 2026-12-14; an added attribute changes nothing that exists, so it doesn't wait for the release (release plan B6). D1–D6 as recommended.
- **Engine** as §5, with D2: a repeated point ends a run with free ends (`solveRun()`); a closed path with one starts after its first repeat and wraps round, one without goes to `solveClosed()`; both use `solveFactored()`. `pxl.min.js` +2,054 B (87,809 → 89,863 B), gzipped +709 B (the prototype without D2: +1,375 / +485).
- **Tests** as §9: `tests/index.html` "Polyline smoothstyle" (six tests), the default, empty and removed values from `tests/unit.html`.
- **Docs:** `docs/polyline.html` section 5 "Smooth Style" with toggle buttons instead of a dropdown (two values, like `arrowstyle` on the same page). Its wave has a step of 1.2 per point and amplitude 95 (about 5 points per wave), so the difference shows at a glance; the animated wave (now section 9) is `natural`. Walkthrough section 9: 60 points on `natural` (D3).
- **Checked** in a lab page of 16 examples with sliders, `smoothstyle_lab.html`: the engine's handles match an independent dense solver within 1e-13 at 540 slider settings, open and closed, with repeated points, `smooth` numbers and arrowheads.
- **Uneven steps (§1) depend on the density:** with 8 points per wave the default is closer from about ±15 % (34 of 40 random cases at ±30 %), with 6 points per wave `natural` stays closer up to about ±30 %. The default stays the safe choice when the spacing isn't known.
- **D6 checked again:** above 1 `natural` swings out much sooner than the default: its handles are longer at 1 already (about twice on points placed by hand) and get one at free ends. Off the true curve, a 5-point circle: default 10.2 / 3.7 / 17.7 at `smooth` 1 / 1.5 / 2, natural 1.9 / 16.3 / 34.4; a 9-point wave: default 10.4 / 7.1 / 12.0, natural 4.9 / 9.8 / 20.5 (`smooth_above_one.html`). Capping `natural` at 1 was considered and not chosen: one rule for both styles; the reference and docs advise `smooth="1"` with `natural`.
- **Left:** nothing; `<pxl-plot>` can reuse the code (§8).

## Log

Newest first, one line per change (CLAUDE.md "Plans and TODO").

- 2026-12-15: implemented for 0.1 (§ Built), moved to `design/done/`.
- Status line until 2026-12-15: 🟡 **Proposed** (2026-12-14, the default stays centripetal; `smoothstyle="natural"` the one alternative, after 0.1)
- 2026-12-14: the default stays centripetal, the capped uniform spline (D4 of 2026-12-13) is dropped, `natural` is the only further style (D5); uneven steps (§1), overshoot (§3), a `smooth` number with `natural` (D6, new), heads on `natural` (§6) and its cost (§5) measured.
- Status line until 2026-12-14: 🟡 **Proposed** (2026-12-13, new default proposed: uniform with capped handles, D4, to decide before 0.1; `smoothstyle` parked until after 0.1)
- 2026-12-13: steps in the bend measured (§1), capped uniform proposed as the default (D4), `natural` added (D5), D3 follows from D4, arrowheads measured (§6); the title was "Polyline `smoothstyle`: Uniform or Centripetal Spline".
- Status line until 2026-12-13: 🟡 **Proposed** (2026-11-28, parked until after release 0.1; D1–D3 open)
- 2026-11-28: parked in `design/ideas/` until after release 0.1 (group D of `design/2026-11-27_release_0_1_plan.md`); TODO item §38 removed.
- 2026-11-21: `attributeValues` is now `values` and `attributeExpressions` `expressions` (`design/done/2026-11-20_custom_shapes_plan.md` step 4); the old names here are the old form.
- 2026-11-21: `observedAttributes` is derived from `static defaults` and presence attributes come from boolean defaults (`design/done/2026-11-20_custom_shapes_plan.md` step 2): `smoothstyle` only goes into `defaults`.
- 2026-11-20: `reference/KILOPIXEL.md` was split into `reference/KILOPIXEL.md` (language) and `reference/ENGINE.md` (engine); section names in this plan refer to the old single file.
- Status line until 2026-11-20: 🟡 **Proposed** (2026-11-11, decisions D1–D3 open)
