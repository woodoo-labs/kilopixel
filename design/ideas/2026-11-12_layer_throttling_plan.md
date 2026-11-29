# Layer Throttling (`maxfps`) and Per-Layer Metrics

- **Status**: 🟡 **Proposed** (2026-11-29, rewritten for the two-phase frame; parked until after release 0.1)
- **Date**: 2026-11-12
- **Supersedes**: `design/archive/2026-09-14_stage_variables_and_layer_throttling_plan.md`, `design/archive/2026-09-14_layer_throttling_plan.md`
- **Related**: `design/done/2026-11-20_evaluation_model_plan.md` (the two-phase frame this plan is written for), `design/done/2026-11-28_engine_restructure_plan.md` (`Stage.publishMetrics()`)
- **Target Implementation**: `js/elements/layer.js`, `js/elements/stage.js`, `tests/index.html`, `.agents/KILOPIXEL.md`, `.agents/ENGINE.md`

`maxfps` on `<pxl-layer>`: at most N updates and redraws of that layer per second, for layers that change in every frame and cost a lot (backgrounds). With it, the monitor counts only frames that drew and reports per layer, so the effect can be seen. Stage-level `<pxl-var>` (Part B) and the monitor's timer (C1) are built. Open: D1–D5. Next: decide D1, then build A with C2 and frame counting.

---

## 1. Problem

A layer redraws only when a value in it changed (ENGINE.md §5.1): a `floor(t)` clock redraws once per second, a finished animation never again. `maxfps` is for the other case: a layer whose values really change in every frame (a slowly shifting gradient background, hundreds of drifting particles) that doesn't need 60 redraws per second, while the interactive layer above it does.

## 2. API

| Attribute | Default | Meaning |
|---|---|---|
| `maxfps` | `0` | at most this many updates and redraws per second; `0` (also bare, removed, negative, `NaN`): no limit |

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

## 3. In the Frame

- **The gate** is a layer method the stage calls with `t` in `runFrame()`, before part 2 of the update phase. Outside its window the layer is left out of part 2 and of the draw phase (D1 (b)); its fields (the time of the next window) stay in `layer.js`. Cost without `maxfps`: one read and one comparison per layer per frame.
- **The loop keeps running by itself:** a skipped layer keeps `isDirty` and `hasAnimatedContent`, so `needsNextFrame()` asks for the next frame. No timer, no extra keep-alive.
- **Still evaluated every frame:** sources in the order (part 1: values others read, `toLocal()` readers) and readers nobody reads (part 3), as for a hidden layer. So a variable in a throttled layer that others read stays smooth, and a reactive change waits only for the drawing. Values that follow `t` and nobody reads step at the layer's rate.
- **Not throttled:** the first draw after connect and the draw after a resize (setting the canvas size clears it), both with their update; interaction (`process()` runs every frame; handlers fire at once, their visual feedback waits for the window); other layers.
- **Timing:** the next window advances by `1 / maxfps` from the last one, not from `t`, so `maxfps="30"` on a 60 Hz screen stays 30 (`t` comes in steps of 16.7 ms); after a pause longer than the interval it starts again from `t`, so a change after an idle period draws in the next frame. A tolerance of about 2 ms absorbs rAF jitter (without it, 30 drops to 20). On 144 Hz, 60 alternates 2 and 3 frames. Latency: at most one interval (125 ms at 8).
- **Hit testing** reads the values of the last update: with D1 (b) that is the picture on screen, except for sources and part-3 readers, which may be up to one interval ahead.

Out of scope: letting the loop sleep between the redraws of a slow layer (a timer instead of rAF). Without `maxfps`, a `floor(t)` clock has the same empty frames; that is its own topic. Also later: `maxfps` on `<pxl-stage>` as a default or cap.

## 4. Monitor

- **Frame counting (D3):** `Stage.render()` counts every frame in `_perfFrames`, also pointer-move frames in which no layer drew and, with `maxfps`, frames in which every layer skipped. Proposal: count only frames in which a layer drew, and time only those, so `ref.<stage>.fps` means how often the picture changed.
- **C2, per-layer metrics:** `ref.<layerId>.fps`, `renderAvg`, `renderMax`: how often this layer drew and how long its `render()` took (two `performance.now()` per drawn frame). `publishMetrics()` publishes the stage's layers with an `id` too, from counters the layer owns. Readers of such a layer (`ref.bg.x`) are evaluated once per second as a side effect: negligible.
- `examples/benchmark.html` computes its score from the stage's values: check its numbers after D3, and consider showing per-layer values.

## 5. Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | What does a throttled layer skip outside its window? | (a) only drawing, update every frame; (b) update and drawing | (b): saves the evaluation too, and hit testing matches the picture; sources stay current anyway (§3) |
| D2 | Is the CSS-only path (`alpha="wave(2)"`, a `filter` set from outside) throttled? | (a) yes; (b) no, it's cheap | (a): one rule, "the layer changes at most N times per second" |
| D3 | What does `ref.<stage>.fps` count? | (a) frames in which a layer drew; (b) every frame | (a) |
| D4 | May `maxfps` be an expression (`ref.speed.value`)? | (a) any expression, the gate reads the last value; (b) static only | (a): no extra code; the docs show numbers |
| D5 | Docs | (a) a section in `docs/walkthrough.html`; (b) wait for a Layer page | Decide when built |

## 6. Tests (`tests/index.html`)

- `maxfps="4"` with an animated shape draws about 4 times per second while a sibling layer draws every frame; the loop doesn't stop after a skip.
- A reactive change after an idle period draws in the next frame; a resize draws a throttled layer at once.
- A variable in a throttled layer read by a full-rate layer changes every frame (a source); one nobody reads steps.
- Default, empty and removed `maxfps` (Rule A); an expression `maxfps`.
- Pointer moves over a static stage give `fps` 0 (D3); a layer's `fps` follows its `maxfps` (C2).

A manual page with layers at full rate, 30, 8 and 1 and the monitor goes into the plan's prototypes folder when A is built.

## Already Built (2026-11-13)

- **Part B, stage-level `<pxl-var>`:** a variable in a stage and outside every layer is evaluated by the stage before the layers (ENGINE.md §5.2, §9). Tests: "stage variables: …".
- **C1, monitor timer:** `pxl.perf` publishes once per second from its own timer, `fps` per real second, `0` on an idle page (ENGINE.md §10). Tests: "monitor: …". An FPS display on an idle page alternates between 0 and 1 (accepted).

## Log

- 2026-11-29: rewritten for the two-phase frame: the gate skips update and draw, the loop's own keep-alive replaces rAF / timer, decisions renumbered.
- 2026-11-28: parked in `design/ideas/` until after release 0.1 (group D of `design/2026-11-27_release_0_1_plan.md`).
