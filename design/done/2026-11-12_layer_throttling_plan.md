# Layer Throttling (`maxfps`) and Per-Layer Metrics

- **Status**: ✅ **Implemented** (2026-11-29, D1–D9 as recommended; docs on the Stage and Layer pages are left, release 0.1 C3)
- **Date**: 2026-11-12
- **Supersedes**: `design/archive/2026-09-14_stage_variables_and_layer_throttling_plan.md`, `design/archive/2026-09-14_layer_throttling_plan.md`
- **Related**: `design/done/2026-11-20_evaluation_model_plan.md` (the two-phase frame this plan is written for), `design/done/2026-11-28_engine_restructure_plan.md` (`Stage.publishMetrics()`)
- **Target Implementation**: `js/elements/layer.js`, `js/elements/stage.js`, `tests/index.html`, `.agents/KILOPIXEL.md`, `.agents/ENGINE.md`

Two goals: not every layer needs 60 FPS (`maxfps` on `<pxl-layer>`: at most N updates and redraws per second), and a monitor that shows frame rate, time per frame and load, the same values for the stage and per layer. Built with D1–D9 as recommended (§6); deviations and measurements in "Built". Left: the docs on the Stage and Layer pages (D5).

---

## 1. Goals

1. **Not every layer needs 60 FPS.** A layer redraws only when a value in it changed (ENGINE.md §5.1): a `floor(t)` clock redraws once per second, a finished animation never again. `maxfps` is for the other case: a layer whose values really change in every frame (a slowly shifting gradient background, hundreds of drifting particles) that doesn't need 60 redraws per second, while the interactive layer above it does.
2. **A monitor that shows the frame rate and the time per frame**, for the stage (built: `ref.<stage>.fps`, `renderAvg`, `renderMax`) and per layer (C2): how smooth the stage runs, which layer costs the time, and whether `maxfps` works.

**One thread, one frame:** all layers of a stage (and all stages of a page) are updated and drawn one after another in the same `requestAnimationFrame` callback. A layer can't run at its own speed: a layer that takes 25 ms makes the whole frame take 25 ms, and every other layer draws at that rate too. `maxfps` frees the others from most of that cost (§3).

## 2. API

| Attribute | Default | Meaning |
|---|---|---|
| `maxfps` | `0` | at most this many updates and redraws per second; `0` (also bare, removed, negative, `NaN`, `Infinity`): no limit |

```html
<pxl-stage ratio="5 / 3">
  <pxl-layer maxfps="12">  <!-- ambient background: 12 redraws per second -->
    <pxl-circle x="500" y="300" r="400" fill="hsl(loop(10) * 360, 50, 20)"></pxl-circle>
  </pxl-layer>
  <pxl-layer>              <!-- interactive: every frame -->
    <pxl-circle x="ref.main.mouseX" y="ref.main.mouseY" r="12" fill="#38bdf8"></pxl-circle>
  </pxl-layer>
</pxl-stage>
```

A ceiling, not a rate: a machine that manages 20 shows 20. `t` is wall-clock time, so motion keeps its speed at any rate.

**No default limit:** `maxfps` stays `0` unless written. A default of 60 would make motion less smooth on 120 Hz screens, uneven on 144 Hz (2 and 3 frames alternating), and save only updates and draws (the stage's rAF still runs at the screen's rate); speed is the same on every screen already. What differs between screens is state advanced per frame, not per second (a self-reference with `t`): the fix is time-based functions (`follow()`, `spring()`, `design/2026-10-01_tween_animation_plan.md` §10), not a cap.

**When to use it** (the Layer page says so, D5): on layers that change in every frame with `t`. A layer that only reacts (to refs, properties, `setAttribute()`) already redraws only when something changes, so there `maxfps` only adds delay: after an idle period longer than one interval a change draws in the next frame, but a change that follows another within one interval waits for the window, up to just under `1 / maxfps` (almost 1 s at `maxfps="1"`), while hit testing already uses the new values (§3). Nothing is lost: the newest value is always drawn. One reactive use makes sense: a heavy layer redrawn on every slider move (a large chart), where `maxfps="10"` combines the moves into 10 draws per second. Rule of thumb: 10 or more on a layer that reacts to the user (at most 100 ms of delay); no `maxfps` on a layer with clickable shapes that move.

## 3. In the Frame

- **The gate decides once per layer and frame,** cached with `pxl._frame`. The stage asks it in part 2 of the update phase, only for the layers it visits anyway (dirty or animated: static layers stay untouched), and `needsRender()` asks it too: a reader in part 3 can make a layer dirty that part 2 skipped or didn't visit, and without the shared decision it would draw outside its window. Outside its window the layer is left out of part 2 and of the draw phase (D1 (b)). The window advances only in a frame in which the layer works. Its fields stay in `layer.js`.
- **Timing:** the next window advances by `1 / maxfps` from the last one, not from `t`, so `maxfps="30"` on a 60 Hz screen stays 30 (`t` comes in steps of 16.7 ms); after a pause longer than the interval (an idle layer, a stage out of view, a background tab) it starts again from `t`, so a change draws in the next frame. A tolerance of about 2 ms absorbs rAF jitter (without it, 30 drops to 20). On 144 Hz, 60 alternates 2 and 3 frames. Latency: at most one interval (125 ms at 8).
- **A changed or animated `maxfps`** clamps the wait to the current interval (the next window is never more than one interval away) instead of resetting it: going from 1 to 60 takes effect in the next frame, and an animated `maxfps` (D4) still throttles, which a reset in every frame would prevent. `maxfps` doesn't `affectsPixels()`: setting it redraws nothing.
- **Sleeping until the window:** a skipped layer keeps `isDirty` and `hasAnimatedContent`, so `needsNextFrame()` keeps asking for frames, and a page whose only animation is a `maxfps="1"` layer would run 59 nearly empty rAF callbacks per second. When throttled layers waiting for their window are the only reason for the next frame (no other animated or dirty layer, no animated stage variable), the stage sleeps in a `setTimeout` until about one frame before the earliest window, then asks for the rAF. That is the use case of `maxfps` (a slow background on a phone), and only here does the engine know when the next change comes; a `floor(t)` clock without `maxfps` keeps its empty frames. The timer goes through `requestRender()`, so a stage out of view stays paused; pointer events still ask for frames; disconnecting clears it; a late timer costs at most one frame.
- **Still evaluated every frame:** sources in the order (part 1: values others read, `toLocal()` readers) and readers nobody reads (part 3), as for a hidden layer. So a variable in a throttled layer that others read stays smooth, and a reactive change waits only for the drawing. Values that follow `t` and nobody reads step at the layer's rate.
- **Not throttled:** the first draw after connect and the draw after a resize (setting the canvas size clears it; also a change of the pixel ratio), both with their update; interaction (`process()` runs every frame; handlers fire at once, their visual feedback waits for the window); other layers.
- **Changes from JavaScript** (`el.x = 200`, `setAttribute()`, a handler's `ref.box.fill = 'red'`) are throttled like everything else (D7):

| What | When |
|---|---|
| the value (`el.x`, `ref.box.x`) | at once: `setValue()` stores it, as on any layer |
| the throttled layer's pixels | at its next window: in the next frame after an idle period longer than one interval, otherwise up to `1 / maxfps` later (83 ms at 12) |
| readers in full-rate layers (`x="ref.box.x"`) | in the next frame, possibly before the throttled layer shows it |

- **Hit testing** reads the current values (ENGINE.md §8.2), not the picture: a value set from outside, a source (part 1) or a part-3 reader may be hit up to one interval before it is drawn. Values that follow `t` and nobody reads match the picture (D1 (b)).
- **The average, not the peak:** `maxfps` lowers the average cost of a layer, not the cost of one of its draws. Example on 60 Hz, layer A 25 ms, layer B 2 ms:

| | Stage | A | B | Frames |
|---|---|---|---|---|
| no `maxfps` | ~30 FPS | 30 | 30 | every frame 27 ms: two vsyncs each |
| A `maxfps="12"` | ~48 FPS | 12 | ~48 | 12 frames of 27 ms (two vsyncs), the others 2 ms |

  So B runs faster, but a layer whose single update and draw is longer than a frame still makes the others stutter, once per draw (`renderMax` shows it). One canvas draw can't be split across frames; only a worker with `OffscreenCanvas` could, which is out of scope.

Later: `maxfps` on `<pxl-stage>` as a default or cap.

## 4. Monitor

The same four values on a stage and on every layer with an `id`, so one HUD template works for both: `${ref.bg.fps} FPS · ${ref.bg.load} % · max ${ref.bg.renderMax.toFixed(1)} ms`. All are averages over the last second, published once per second (C1) by `publishMetrics()` from counters the stage and the layers own.

| Value | Stage | Layer | Answers |
|---|---|---|---|
| `fps` | frames in which a layer drew (D3) | how often this layer drew | Is it smooth? Does `maxfps` work? |
| `renderAvg` | ms per frame that ran | ms per frame in which the layer worked: its update and draw (D6) | How costly is one frame or draw? |
| `renderMax` | the longest frame | the layer's longest | Does it stutter? Above one screen frame (16.7 ms at 60 Hz) a frame was dropped |
| `load` | % of the second spent in the stage's frames | % of the second this layer takes | Which layer costs the most, and how close is the stage to its limit? |

- **Frame counting (D3):** `Stage.render()` counts every frame in `_perfFrames`, also pointer-move frames in which no layer drew and, with `maxfps`, frames in which every layer skipped. Proposal: `fps` counts only frames in which a layer drew, so `ref.<stage>.fps` means how often the picture changed. An idle stage then shows 0 while the browser still runs at 60: the docs say so. Every frame that ran still counts for `renderAvg`, `renderMax` and `load`: it cost time.
- **The monitor's own redraws (D9):** a HUD that reads `ref.bg.fps` inside `bg`, or a stage's `fps` anywhere, redraws when the published value changes, and that redraw is counted: an idle layer cycles 1, 1, 0 for ever instead of showing 0. Rule: in the first frame after a publish, a layer without animated content that wasn't dirty when the frame began isn't counted (only the published values can have made it dirty in that frame; a change from outside makes it dirty before the frame). The HUD then shows 1, then 0, and stays there. The one miscount: a hover change in exactly that frame, at most once per second.
- **A layer's `fps`** is the lowest of its `maxfps`, the stage's `fps` and how often something in it changes (a static layer 0, a `floor(t)` clock 1): never more than the stage's, because of the shared frame (§1). Examples with A at `maxfps="12"`: both cheap, stage 60, A 12, B 60; one draw of A takes 120 ms, stage about 10, A about 8, B about 10; B makes some frames too long, stage about 50, A 12, B about 50. Frames wait for vsync: a stage in which every frame is too long shows 30 on 60 Hz, not 50.
- **A layer's time** covers its update and its draw (D6): with D1 (b) a throttled layer saves both, and with many animated shapes the update can be the larger part. Not counted: sources evaluated in part 1 and readers in part 3 (they belong to the stage's time only). Measured only while the layer's metrics are read (`pxl.isRead(layer)`): a page without a HUD pays nothing for C2, and a HUD added later shows 0 for its first second.
- **`load` is measured directly:** time accumulated ÷ elapsed time, a whole number. Not `renderAvg × fps`, which is wrong whenever work and draws differ (a `floor(t)` clock layer updates 60 times per second and draws once; stage frames without a draw cost time but aren't counted in `fps`). Independent of the screen's rate (a percentage of 16.7 ms would be wrong on 120 Hz), it compares layers fairly when their `fps` differ: A 25 ms × 12 = 30 %, B 2 ms × 60 = 12 %. The stage's `load` is its layers' plus its own work (pointer, sources, part 3); near 100 % frames drop. Stages share the thread too: two stages at 60 % each drop frames; the page's total is the sum (the docs say so). `load` shows the average, `renderMax` the peaks.
- **Numbers, not strings (D8):** `renderAvg` and `renderMax` are strings with 2 decimals today, made for display and awkward in expressions. As numbers in ms, unrounded, expressions compare them (`ref.bg.renderMax > 16.7`) and the author picks the display: `toFixed(1)` in the docs. One decimal is enough for a stage (1–16 ms), but a cheap layer (0.04 ms) would show `0.0`. Browsers round each `performance.now()` to about 0.1 ms or coarser: the average of a cheap layer still means something, its `renderMax` is just 0 or one timer step. `fps` and `load` are whole numbers.
- **Only Kilopixel's JavaScript is measured,** not the GPU or the browser's compositing (large canvases at a high pixel ratio, a layer's CSS `filter`, many `blend` layers). If `fps` drops while `load` stays low, the cost is there, and the browser's performance panel is the tool: the docs say so.
- **Publishing:** readers of a published layer (`ref.bg.x`) are evaluated once per second as a side effect: negligible.
- **Pages to update with D8:** the example pages with an FPS display (`examples/test*.html`, about 35) and `examples/benchmark.html`, which computes its score from the stage's values: check its numbers after D3, and consider showing per-layer values.
- **Later:** `dropped`, the frames per second that came more than one screen interval late while the stage wanted the next frame: the most direct "did it stutter?" value, but it needs the screen's interval measured from the rAF timestamps.

## 5. Cost

| Where | Cost | Allocation |
|---|---|---|
| Per frame, per visited layer: the gate (one read, one comparison; the window math only when `maxfps > 0`) | a few ns | none |
| Per frame, per layer whose metrics are read: 4 × `performance.now()` (update and draw) | about 0.2 µs | none: doubles in fields set in the constructor, like the stage's `_perfAccumulated` |
| Per second: `publishMetrics()` for the stage and its read layers | a few µs | less than today: D8 drops the two `toFixed()` strings per stage |
| Sleeping (§3) | one `setTimeout` per window of a page that is otherwise idle | one timer |

Size, from the engine's average (77.6 KB for 3,346 code lines: about 23 bytes minified and 7 gzipped per line):

| Part | Lines |
|---|---|
| `maxfps` default, `affectsPixels()`, gate with its frame cache and clamp, forced draw after resize and connect | ~30 |
| Sleeping until the window | ~12 |
| Per-layer timing and counters, publishing layers, `load`, D3, D8, D9 | ~35 |
| **Total** | **~77: +1.8 KB minified, +0.55 KB gzipped (about 2 %)** |

Outside the bundle: about 150 lines of tests, the example pages of D8, a typings table entry, KILOPIXEL.md and ENGINE.md.

## 6. Decisions

All decided 2026-11-29 as recommended.

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | What does a throttled layer skip outside its window? | (a) only drawing, update every frame; (b) update and drawing | (b): saves the evaluation too, and hit testing matches the picture; sources stay current anyway (§3) |
| D2 | Is the CSS-only path (`alpha="wave(2)"`, a `filter` set from outside) throttled? | (a) yes; (b) no, it's cheap | (a): one rule, "the layer changes at most N times per second" |
| D3 | What does `ref.<stage>.fps` count? | (a) frames in which a layer drew; (b) every frame | (a) |
| D4 | May `maxfps` be an expression (`ref.speed.value`)? | (a) any expression, the gate reads the last value; (b) static only | (a): the clamp (§3) makes it work without extra code; the docs show numbers |
| D5 | Docs | (a) a section in `docs/walkthrough.html`; (b) the Stage and Layer pages (release plan C3) | (b): `maxfps` with "When to use it" (§2) and the layer's metrics on the Layer page, the stage's metrics and frame counting on the Stage page |
| D6 | What does a layer's time cover? | (a) update and draw in one `renderAvg` / `renderMax`; (b) separate `updateAvg` and `renderAvg`; (c) only the draw | (a): the same meaning as the stage's `renderAvg` (the whole cost); a split can be added later without breaking pages |
| D7 | Does a change from JavaScript (property, `setAttribute()`, handler) draw at once? | (a) no, it waits for the next window like everything else; (b) yes, it bypasses the gate | (a): one rule, "the layer changes at most N times per second", whatever the source; the delay is at most one interval, and `maxfps` is meant for backgrounds, not interactive layers. (b) would let a script that sets values in every frame (its own rAF loop, a framework animation) defeat the throttle |
| D8 | Metric values as strings or numbers? | (a) numbers: `renderAvg`, `renderMax` in ms unrounded, `fps` and `load` whole; (b) strings with 1 or 2 decimals, as today | (a): usable in expressions, the author picks the display (`toFixed(1)` in the docs); pre-release, so the example pages change with it (§4) |
| D9 | Does the monitor count the redraws its own values cause? | (a) yes, as today (an idle HUD cycles 1, 1, 0); (b) no, by the rule of §4 | (b): an idle stage or layer shows 0; about 6 lines |

## 7. Tests (`tests/index.html`)

- `maxfps="4"` with an animated shape draws about 4 times per second while a sibling layer draws every frame; the loop doesn't stop after a skip.
- The gate is one decision per frame: a part-3 reader that makes a skipped layer dirty doesn't make it draw outside its window.
- A reactive change after an idle period draws in the next frame; a resize draws a throttled layer at once.
- `maxfps` from 1 to 60 takes effect in the next frame; an animated `maxfps` still throttles; setting `maxfps` doesn't redraw.
- A page whose only animation is a `maxfps="1"` layer runs about one or two frames per second (sleeping); a disconnected layer leaves no timer.
- A property set on a shape in an animated throttled layer: the value reads new at once, the layer draws it at its next window, a full-rate reader of it draws it in the next frame (D7).
- A variable in a throttled layer read by a full-rate layer changes every frame (a source); one nobody reads steps.
- Default, empty and removed `maxfps` (Rule A); an expression `maxfps`.
- Monitor: pointer moves over a static stage give `fps` 0 (D3); a layer's `fps` follows its `maxfps` (C2); a layer's time includes its update; a `floor(t)` clock layer has `fps` 1 and a `load` from 60 updates (measured directly); a layer nobody reads isn't timed; `renderAvg` and `renderMax` are numbers (D8); a HUD in its own idle layer settles on 0 (D9).

A manual page with layers at full rate, 30, 8 and 1 and the monitor goes into the plan's prototypes folder when A is built.

## Built (2026-11-29)

- **As planned:** A (`maxfps`, the gate, sleeping), C2 (per-layer metrics), D3, D8, D9; the tests of §7 in `tests/index.html` (section "Layer throttling (maxfps)"), Rule A in `tests/unit.html`; the example pages show `toFixed(1)`, `examples/benchmark.html` reads numbers (its workloads animate in every frame, so D3 leaves its `fps` and score as they were). Manual page: `design/prototypes/2026-11-12_layer_throttling/maxfps_monitor.html` (layers at full rate, 30, 8 and 1 measured 59, 29, 8 and 1 FPS).
- **The window is kept as the last one, not the next one:** the next window is computed from the current `maxfps` each time, which is the clamp of §3 without code of its own, and from 1 to 60 acts in the next frame (the clamp would have taken two).
- **Sleeping only when the wait is longer than two frames:** shorter waits (`maxfps` above about 30) keep their rAF frames, where a timer that fires late would drop 30 to 20. Headless, in real time, a stage whose only animation is a layer at 1 runs 3 frames per second instead of 60: the window, the frame the monitor's publish asks for, and the timer's frame one frame before the window. `Stage.needsNextFrame()` became `nextFrameTime(t)`, which says when.
- **D9 applies to `fps` only:** the display's own redraw still counts for time and `load`, like every frame that ran.
- **Size:** +2.7 KB minified, +0.65 KB gzipped (estimated 1.8 and 0.55 in §5; comments and the four values on the layer).

## Already Built (2026-11-13)

- **Part B, stage-level `<pxl-var>`:** a variable in a stage and outside every layer is evaluated by the stage before the layers (ENGINE.md §5.2, §9). Tests: "stage variables: …".
- **C1, monitor timer:** `pxl.perf` publishes once per second from its own timer, `fps` per real second, `0` on an idle page (ENGINE.md §10). Tests: "monitor: …". An FPS display on an idle page alternates between 0 and 1 until D9 is built.

## Log

- 2026-11-29: ✅ Implemented, moved to `design/done/`.
- 2026-11-29: 🟢 Decided: D1–D9 as recommended; D5 the Stage and Layer pages.
- 2026-11-29: rewritten for the two-phase frame, picked up for release 0.1 (B4 of `design/2026-11-27_release_0_1_plan.md`) and moved to `design/`. Then in discussion: the two goals and the shared frame, changes from JavaScript (D7), when to use `maxfps`, no default limit, the four metrics on stages and layers (D6, D8); reviewed for the hot loop: the gate decided once per frame, the clamp, sleeping until the window, `load` measured directly, timing only when read, D9, §5 Cost.
- 2026-11-28: parked in `design/ideas/` until after release 0.1 (group D of `design/2026-11-27_release_0_1_plan.md`).
