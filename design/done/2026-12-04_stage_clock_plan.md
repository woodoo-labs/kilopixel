# Stage Clock (`t` per Stage)

- **Status**: ✅ **Implemented** (2026-12-04, D1–D4 as recommended; a cap on unplanned gaps)
- **Date**: 2026-12-04
- **Related**: `design/2026-11-27_release_0_1_plan.md` (A6; B1 and B5 build on it), `design/2026-10-01_tween_animation_plan.md` (§4.2 state per element, §10 real time between frames), TODO "Play, Pause and Stepping", `design/done/2026-11-12_layer_throttling_plan.md` (`maxfps` windows and the sleep timer)
- **Prototype**: `design/prototypes/2026-12-04_stage_clock/index.html` (page time and the stage clock side by side: a stage mounted later, one below the fold, a background tab, `display: none`, a throttled layer; a readout of each clock's steps)
- **Target Implementation**: `src/elements/stage.js`, `tests/` (the helpers that render by hand), `reference/KILOPIXEL.md` §3.4, `reference/ENGINE.md`

---

`t` becomes the time of the stage, not of the page: 0 at the stage's first draw, advancing with the real time between its frames. A gap the stage didn't plan (out of view, a hidden tab, `display: none`, a long task) counts at most 0.25 s; the sleep of throttled layers counts in full. It changes what `t` means, so it is decided before 0.1 (release plan A6). D1–D4 are decided as recommended; built (§9).

## 1. Problem

The stage passes the frame's timestamp to every expression: milliseconds since the **page** loaded (`_frameCallback`, `render(t / 1000)`), and `resize()` draws at once with `performance.now() / 1000`. Measured with a probe page during the review of 2026-12-04:

| Case | Today |
|---|---|
| A stage mounted 2 s after load | its first frame has `t = 2.07`: an intro `r="clamp(t * 50, 0, 100)"` is finished before it is seen |
| A route opened after 5 minutes in a single-page app | `t = 300` |
| A stage below the fold, seen after 20 s | everything with an end (intros, `tween()` from load) is over |
| A background tab, 10 s | `t` jumps by 10 when the user comes back |

Loops (`wave()`, `loop()`, `sin(t)`) don't show it, so the docs demos look right: their stages mount at load.

## 2. Proposal

The stage keeps a clock of its own (`_clock`, seconds) and every draw uses it:

- **A frame** adds `dt = min(gap, planned + 0.25)`: `gap` is the real time since the stage's last frame, never negative (a frame's timestamp is when the frame began, which can be earlier than a time read before it); `planned` is the time until the wake-up the stage planned at its last frame (the sleep timer of throttled layers, `render()`), 0 when it planned none.
- **Other draws don't advance it:** the draw that `resize()` makes at once, and `render(t)` called by hand, draw at the current clock (or at the given `t`) and leave the clock as it is.
- **No observers, no events.** Whatever stopped the frames (out of view, a hidden tab, `display: none`, a stage removed and inserted again, a laptop asleep, a debugger breakpoint, a long task) only shows as a gap the stage didn't plan.

**Rejected: tracking the pauses** (stop the clock while the IntersectionObserver reports the stage out of view or `visibilitychange` reports the tab hidden). Built in the prototype first, it needed a timestamp for each pause, because the order of frames and events varies: a frame already requested runs after the stage left the view (a stage below the fold showed `t = 14.7` one second after it came into view), and Firefox runs the first frame after a tab switch before it reports the tab visible (the whole hidden time was added). It still misses gaps that no event reports: `display: none` on a stage with `alwaysrender` (no observer), a stage removed and inserted again, a laptop asleep. The cap covers all of them with less code.

**Rejected: a long gap counted as one normal frame** (GSAP's `lagSmoothing()`, below). It avoids the phase jump of at most 0.25 s when a stage comes back, which is hard to see on the first frame after a tab switch, but slows pages below 2 fps much more than the cap.

**The model for authors:** a stage plays while it is on screen, like an autoplaying video. What viewers expect fits it for ambient loops (they don't notice either way), for intros (they play when seen) and for springs and simulations (they continue without a jump). It doesn't fit clocks, countdowns and "seconds since": they use `time()`, the wall clock (§8).

### Prior Art

Two camps: the declarative web runs animations on real time, animation engines cap or pause after a gap so that a large step doesn't break physics or jump. (Defaults as known from the libraries, not checked against their current documentation.)

| Tool | A hidden tab or a gap | Out of view |
|---|---|---|
| CSS animations, Web Animations | real time runs on: the animation jumps ahead | runs on; `display: none` restarts the animation at 0, and an animation starts when its element first renders, not at page load |
| GSAP | `lagSmoothing(500, 33)` by default: a gap over 500 ms counts as 33 ms | runs on |
| PixiJS | the ticker's `minFPS` (10) caps a step at 100 ms | runs on |
| Phaser | the game loop pauses while the tab is hidden | runs on |
| Unity | `Time.maximumDeltaTime` caps a step at 0.33 s | – |
| Three.js `Timer` | can leave out hidden time (Page Visibility API) | – |
| Chrome, `<video>` | – | pauses a muted autoplaying video out of view |

Kilopixel already stops drawing a stage out of view; the stage clock makes `t` match what is drawn. The cap of 0.25 s lies between PixiJS and Unity. Without it, authors would start intros with an IntersectionObserver themselves (the usual "animate on scroll").

## 3. Decisions

| # | Decision | Options | Decided |
|---|---|---|---|
| D1 | When `t` is 0 | when the stage connects / at its first draw | **its first draw** (often the one `resize()` makes). A stage out of view draws a frame or two, then its clock waits like on any other gap: its intro plays when it comes into view, at most 0.25 s in |
| D2 | What a gap adds | its real time / nothing while out of view or hidden (pauses tracked, rejected in §2) / at most a cap | **at most 0.25 s, unless planned.** A cap near one frame would slow a page that renders at 10 fps; 0.25 s slows only pages below 4 fps, and lets at most 0.25 s of a hidden tab through |
| D3 | A stage moved in the DOM (keyed list, drag between containers, `moveBefore()`) | clock restarts / continues | **continues.** A framework that moves an element shouldn't restart its animations. A new route creates a new stage, which starts at 0 anyway |
| D4 | Stages in step with each other | all stages share one clock (today) / each its own / an opt-in to the page clock (`clock="page"`) | **each its own, no opt-in for 0.1.** Two stages with `wave(2)` mounted at different times are out of phase; no use case for a shared phase is known. An opt-in can be added later without breaking a page |

Not part of this plan: `t` readable from outside (`ref.main.t`, a property), `paused`, seeking and playback rate (all B5); `time()` stays the wall clock (`Date.now()`) for clocks and calendars.

## 4. Edge Cases

Checked in the prototype in Chrome; the tab switch also in Firefox, which runs the first frame after a tab switch before it reports the tab visible (the cap doesn't depend on that order):

| Case | Result |
|---|---|
| A stage mounted later, one below the fold | starts at 0 when seen |
| `display: none` for 5 s | the gap of 4.27 s added 0.25 s |
| `maxfps="1"` | gaps of 1.00 s added 1.00 s: the dots move at the same speed as with page time |
| Frames at 1 fps (a throttled browser pane) | each gap of 1 s added 0.25 s: `t` runs at a quarter of its speed |
| Out of view during a planned sleep | at most one sleep gets through (18.7 s out of view added 2.25 s with `maxfps="1"`) |

To know, not to fix:

- **Below 4 fps animations run slower instead of jumping** (a very heavy page, a throttled embedded browser), as in game engines. Above that `t` is real time.
- **A tab opened in the background** starts its clock when it is first shown.
- **Rounded timestamps** (Firefox's fingerprinting protection, up to 100 ms) make `dt` uneven; today's `t` is rounded the same way.
- **Two stages that read each other** read the values the other evaluated last, as today; each with its own `t`.

## 5. Cost and Metrics

- **Per frame and stage:** a subtraction, `Math.max`, `Math.min`, an addition and the planned time read after `render()`: a few nanoseconds against the 16.7 ms frame.
- **GC:** nothing allocated per frame. The fields (`_clock`, the last timestamp, the planned time) are numbers set in the constructor; V8 widens a field once when it first holds a fraction and updates it in place after that (as `_lastWindow` today).
- **Metrics:** `fps` counts frames in which a layer drew; `renderAvg`, `renderMax` and `load` measure the frame's work with `performance.now()`. None of them reads `t`: unchanged. `maxfps` windows (`isInWindow()`) compare times of one stage and work the same in stage time; a frame rendered by hand may go back in time, which the layer already handles.
- **File size (estimate):** about 10 lines in `stage.js`, about +0.2 KB minified and +0.1 KB gzipped (79.12 KB / 23.94 KB today); the docs keep "~79KB" unless the build says otherwise.

## 6. What Builds on It

- **B5 Play, Pause and Stepping:** `paused` stops adding `dt`, seeking sets the clock, a playback rate multiplies `dt`, `prefers-reduced-motion` may start a stage paused. Still open there: stepping backward through state carried between frames.
- **B1 `spring()`, `follow()`, `ease()`:** they advance by the `dt` between their evaluations (tween plan §10). The stage clock already limits a gap to 0.25 s (or one planned sleep), so a spring never gets a background-tab gap as one step; whether a spring needs a smaller step of its own is decided there.
- **`tween()` from load:** with a stage clock "from load" means "from the stage's first draw". An element inserted into a running stage later needs its own start, kept per element and attribute (tween plan §4.2): `t` stays the stage's, so motion that uses `t` stays in phase across a stage's elements.

## 7. Tests

- A stage connected while the page has run for a while: its expressions see `t = 0` at its first draw, also when that draw comes from `resize()`.
- A gap of several seconds without a planned sleep adds 0.25 s; a planned sleep adds its real time; `dt` is never negative.
- A resize and `render(t)` by hand don't advance the clock.
- A stage moved to another parent keeps its clock.
- **The test helpers:** `nextFrame()` and others render with `performance.now() / 1000` (page time), which would mix with the stage clock of resize draws and real frames. They render at the stage's clock instead (`render()` without an argument), and the existing tests keep passing.

## 8. Changes Outside the Engine

- `reference/KILOPIXEL.md` §3.4: what `t` is (seconds since the stage's first draw; a gap the stage didn't plan counts at most 0.25 s); `maxfps` keeps "motion keeps its speed".
- `reference/ENGINE.md`: the clock fields, which draws advance them, the cap.
- **`t` is for motion, `time()` is for clocks:** the Animation page (release plan C3) and §3.4 of the reference say so, with an example: a countdown `60 - t` stops while the stage is out of view; one that must keep real time uses `time()`.
- Docs: the Animation page (release plan C3) explains `t` this way; existing pages change at most by milliseconds (their stages mount at load), demos below the fold start when they come into view.

## 9. Built (2026-12-04)

As planned, in `src/elements/stage.js`: `render()` without an argument draws at the stage clock, so the frame, the resize draw and the test helpers need no time of their own. The constant is `pxl.MAX_CLOCK_GAP`.

**Changed 2026-12-05: a steady slow rate is no pause.** On a first start the user saw animations in slow motion: a browser that delivers frames at 1 fps (a window not shown yet, a throttled pane) made every 1 s gap count 0.25 s, a quarter of the speed (the "below 4 fps" case of §4, which turned out to be common). A gap now also counts up to twice the unplanned part of the gap before it, at most 1 s (`pxl.MAX_SLOW_FRAME`): the first slow frame after normal ones is still a pause, the next ones keep full speed. A pause right after a slow frame adds up to 1 s instead of 0.25 s. Tests: section "Stage clock" in `tests/index.html`. Left: the Animation page (release plan C3) explains `t` and the rule of §8.
