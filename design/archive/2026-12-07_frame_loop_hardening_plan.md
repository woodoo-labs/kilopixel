# Frame Loop Hardening: Animation, Reactivity, Visibility and DOM Changes

- **Status**: ⚪ **Superseded by** `design/done/2026-12-22_engine_hardening_plan.md` (all open parts are there)
- **Size**: architecture (the frame and reactivity; D1, D3 and D5 change what pages may rely on)
- **Related**: `design/done/2026-11-20_evaluation_model_plan.md` (§10.3, D6, D13), `design/done/2026-12-04_stage_clock_plan.md`, `design/done/2026-11-12_layer_throttling_plan.md` (§3), `design/done/2026-11-17_pointer_frame_order_plan.md`, `design/done/2026-10-01_tween_animation_plan.md`
- **Prototype**: `design/prototypes/2026-12-07_frame_loop_hardening/` (probes, two fuzzers, hot loop; `make_prototype.js` builds the trial engine)

A review of how time, refs, motion, hidden elements, DOM moves and observers work together. The model stays as it is.
18 faults were found and reproduced, most where the engine meets the browser or where two features meet. §4 fixes
nine things without a decision, §5 needs six decisions. A prototype of both passes the fuzzers, allocates nothing more
per frame and costs no measurable frame time. **Next**: decide D1–D6, then build in four steps (§8).

---

## 1. The Model, Kept

"Static", "animated" and "reactive" describe **values**, not layers. A stage runs a frame for one of three reasons:

| Reason | Ends | Kept alive by |
|---|---|---|
| **Time**: `t`, a driver, `time()` | never, while the element is shown | `hasAnimatedContent`, stage-level variables |
| **Change**: a property, an attribute, a `ref`, the pointer, the DOM | after one frame | `requestRender()` |
| **Motion**: `follow()`, `spring()`, `ease()`, `tween()` on its way | on arrival | `scheduler.hasMotion` |

What wakes or pauses a stage from outside: `ResizeObserver`, `IntersectionObserver`, the custom element callbacks (no
`MutationObserver`), font events, the sleep timer, the monitor's one-second timer. The faults sit in four gaps:

1. a stage or an element **moves** while frames or motions are pending;
2. "in view" and "hidden" mean **different things** in different places;
3. something is **needed** (read, hovered), but nobody asks for the frame;
4. "changed" is decided by **identity**, which is wrong for gradients, arrays and `NaN`.

## 2. How It Was Checked

- **Probes** (`probes_1.html` to `probes_3.html`): one scene per suspicion, in headless Chrome with real frames.
- **Fuzzers** (`fuzz_one_stage.html`, `fuzz_two_stages.html`): random changes (values, expressions, `hidden`, moves, removals, in and out of view), frames only when the engine asks for them. Then a forced evaluation and redraw at the same `t` must change no value and no pixel, and a stage with something left to do must not sleep. Deliberate faults (`?break=wake`, `order`, `late`, `shown`) show that they notice.
- **Not covered by the fuzzers:** `maxfps`, the pointer, resizing, custom shapes, frameworks. Probes cover the first two.
- **Not measured:** Firefox, Safari, a screen with a GPU. All numbers are headless Chrome on one laptop: engine work, not drawing speed.

| Fuzzer, quiet scenes | Engine today | Prototype |
|---|---|---|
| One stage | 8 failures in 1,500 rounds, all F5 | 0 in 2,500 rounds |
| Two stages, one goes out of view | 224 failures in 400 rounds (223 F10, one F5) | 0 in 2,500 rounds |

## 3. Findings

| # | What happens | Measured | Fixed by |
|---|---|---|---|
| F1 | Every DOM move of an animated stage adds a frame loop: the old request isn't cancelled | after 4 moves 5 renders per screen frame | A1 |
| F2 | A visible stage stays frozen after scrolling out and back on a slow page: the oldest observer entry is read | 12 of 40 tries with 60 ms frames | A2 |
| F3 | A reader that throws while it connects stays dead (`${ref.data.value.join()}` while `data` is `0`); so does a first expression set with `setAttribute()` | never updates | A3 |
| F4 | One failing attribute stops the element's later ones | `x` stays at 1 instead of 50 | A3 |
| F5 | A `toLocal()` reader misses a hidden group or layer moved by JavaScript | 10 instead of 310 | A4 |
| F6 | Changes inside a hidden group redraw the layer; so do `points` of a hidden polyline | 60 redraws in 60 pointer moves | A5 |
| F7 | Keeping children in DOM order is quadratic | one shape added to 5,000: 58 ms; 5,000 shuffled: 761 ms | A6 |
| F8 | So is the order of sources, rebuilt e.g. when a group gets a new expression | 2,000 sources 21 ms, 5,000 sources 123 ms | A6 |
| F9 | `NaN` counts as changed in every frame (`x="ref.missing.x + t"`) | 60 redraws in 60 frames; a `NaN` cycle runs 100 rounds per frame | A7 |
| F10 | A visible stage shows an old value calculated in a stage out of view | "price 50, total 20" instead of 100 | D1 |
| F11 | Invisible stages run, and their intros play unseen: a collapsed accordion, the next slide of a carousel, a stage right after a `100vh` section | 30 frames in 30 | D2 |
| F12 | A hidden shape with `t` keeps the stage running; in a hidden group it rests | 60 frames in 60, 0 draws | D3 |
| F13 | An animated variable in a throttled layer isn't smooth for a full-rate reader, as language §6.2 promises: the stage sleeps | `maxfps="2"`: 3.7 draws per second instead of 60 | D4 |
| F14 | An animated source in a hidden group stays frozen when its reader is added later | no change in 30 frames | D4 |
| F15 | A gradient or array that reads a `ref` counts as changed whenever its source does: `ref.main.height` in a background gradient redraws on every pointer move, and once per second at rest | 60 redraws in 60 moves | D5 |
| F16 | The same in two shapes that read each other (track and knob of a slider) looks like an endless cycle | 199 evaluations instead of 5, a false warning | D5 |
| F17 | Hover stays stuck when a shape leaves a resting pointer on a page at rest | tooltip still there after 1.5 s | D6 |
| F18 | An element moved to another stage during a motion jumps to its end (the clocks differ) | 92 → 1000 in 3 frames | A8 |

**A premise that was wrong:** evaluation plan §10.3 accepted F10 because "nothing stale is on screen". That holds for
one stage; with two, the stage in view shows the old value.

## 4. Fixes Without a Decision

| # | Design | Edge cases |
|---|---|---|
| A1 | Keep the id of the requested frame (`_frameRequest`, set in the constructor); cancel it in `disconnectedCallback()` | Removed for good: the layers still ask for one frame while they leave; it finds nothing and ends. Moved twice in one task: the second move cancels again |
| A2 | Read the newest entry (`entries[entries.length - 1]`), as `resize()` does | Out and in within one delivery: the stage never stopped, its clock adds the gap as usual (at most 0.25 s) |
| A3 | `evaluateReactive()` catches per attribute, reports, and goes on with the next one; `compileAttribute()` does the same for its first evaluation | A failing attribute keeps its value and is tried again when a source changes. Late data now warns once instead of an uncaught `TypeError`; an empty start value (`value="[]"`) avoids it. Expressions with `t` keep their rule: a failure skips the element for the frame |
| A4 | A container whose transform is set from outside always asks for a frame | Hidden without `toLocal()` readers: one empty frame (0.002 ms). Animated or reactive transforms need nothing, they change inside a frame |
| A5 | One method, `invalidateLayer()`: nothing when the layer is dirty already or a container above is hidden. Used by `evaluateReactive()`, `evaluateAnimations()`, `valueChanged()` and `Polyline.setPoints()` | Showing the container redraws the layer anyway. A container shown later in the same frame (part 3) invalidates by itself. An element in a hidden container that becomes animated still calls `wake()` |
| A6 | Children: one walk through the container's DOM writes `childList` in order; it goes into HTML wrappers and shapes, not into nested groups or layers. Sources: Kahn's algorithm needs no DOM order; only what is left in cycles is sorted | Shapes not upgraded yet (a custom shape's late script) have no `parentContainer` and are skipped. A large HTML table in a layer is walked too, only when children changed. Turning the comparison around would fix adding, but not shuffling (1,132 ms) |
| A7 | `NaN` after `NaN` is no change | `NaN` to a number and back still are |
| A8 | On connect in another stage than before, the slots' `TIME` becomes `NaN`: the motion goes on from the value shown | Only then: a move within the stage must lose no frame (an existing test checks it) |
| A9 | Found on the way: removing an element whose id nobody reads no longer makes every reader out of date (3,000 evaluations per removal today). The same expression string set again as a property changes nothing (language §3.7 says so) | The change counter still rises, so removed readers leave the list |

## 5. Decisions

### D1 Values calculated in a stage out of view

| Option | Result |
|---|---|
| a) Document it | a visible wrong number stays possible |
| **b) Update without drawing (recommended)** | asked for a frame while out of view or without a size, a stage evaluates only its sources, and only if another stage reads one of them. Nothing is drawn, the clock stands still |
| c) One shared frame for all stages | also removes the one-frame lag between stages; touches the clock, sleeping, the pointer and the metrics. Can come later, (b) doesn't block it |

- **Cost:** at most one callback per frame and changed stage; it checks the ids of its sources against the other stages. A stage nobody reads stops there.
- **Chains** work: a stage out of view wakes the next one that reads it.
- **`t` and motions stay paused** in such a stage ("plays like a video"): a visible reader of `ease(ref.price.value)` in it sees the value where the motion stopped. The docs say: animate in the stage that shows it.
- **A `<pxl-var>` outside every stage** stays unevaluated (D13 of the evaluation plan). Language §11.8 says reactive values work there: that sentence is corrected in step 1.

### D2 When a stage is in view

**Recommended:** when a part of it with an area is visible: `intersectionRatio > 0`, observed with the thresholds 0 and
0.000001. Today touching the edge counts. The second threshold is needed: with 0 alone, the observer doesn't report the
step from touching to visible.

- A stage of zero size reports a ratio of 1 when it intersects: as today.
- `visibility: hidden` and `opacity: 0` still run: no event reports them. The Stage page recommends `display: none` or `hidden` for tabs and panels.
- A page that relied on a stage running while it only touched the edge uses `alwaysrender`.

### D3 One rule for hidden elements

**Recommended: hidden things rest, unless someone reads them.** Today a hidden shape is evaluated "so that `ref.*` to it
stays current", but since the evaluation model every value that others read is a source and evaluated anyway. The
exception costs a running stage and a second rule to learn.

- `hidden` itself with `t` (`hidden="t % 2 < 1"`) keeps the element evaluated, or it would never come back.
- Shown through a `ref` after the walk: `containerShown()` also for animated shapes, so the first frame is current.
- Motions go on while hidden, as today. With `t` in the same expression, a hidden shape takes the path of a hidden group (`updateHidden()`); the prototype leaves this out.
- JavaScript and handlers that read a resting value get the one from when it was hidden, as in hidden groups today.
- Two tests that fix the old rule change with it.

### D4 Who keeps the frames coming for a source

**Recommended:** the scheduler notes in part 1 whether a source with `t` is in its order; `nextFrameTime()` then asks for
the next frame, whatever layer or group the source is in. F13 and F14 have the same cause: today only the source's layer
asks, and that layer may be asleep or not visited.

- **The price:** a throttled layer whose shapes read an animated variable inside it no longer sleeps between its windows. Its sources and readers are evaluated in every frame, its drawing stays throttled. Stage-level variables already work this way.
- **A closed panel** with its own animated variable, read only inside it, still runs frames, now without redraws. Finding out who is read only by hidden readers would need a pass over all edges in every frame: not worth it.
- **Rejected:** writing into the docs that such a value steps. The smooth reader is what authors expect, and the plan for `maxfps` promised it.

### D5 When a gradient or an array is a change

**Recommended:** compare by content. Gradients field by field with their stops; arrays element by element, and only arrays
of plain values.

- **Arrays with objects always count as changed.** Otherwise `ref.rows.value.filter((r) => r.on)` would hide a row that was changed in place.
- An unchanged gradient keeps its old descriptor, so the shape also keeps its `CanvasGradient`.
- A gradient that really changes stops at the first different field. A long array costs one pass, far less than the redraw it saves.
- **Rejected:** separate versions for a stage's pointer, size and metrics. It helps only stages; the evaluation plan decided on one version per element (its D2).

### D6 Hover under a resting pointer

**Recommended:** after a frame that changed pixels while the pointer is over the stage, one more hit test follows within
about 0.1–0.2 s, through the sleep timer, if no frame comes before.

- No pointer over the stage: nothing happens. A page at rest goes back to rest after one empty frame.
- A shape that moves away when hovered and comes back when not swings about 5–10 times per second instead of standing wrong. Animated pages do this today.
- **Rejected:** hit testing after the update phase; it would bring back the one-frame lag that the pointer plan removed.

## 6. The 60 fps Loop

Garbage per frame and the time of the whole frame, stage 100 px wide, frames by hand, median of 5 alternating runs
(`hot_loop_run.js`):

| Scene | Today | Prototype | Garbage today → prototype |
|---|---|---|---|
| 2,000 shapes with `t` (x, y) | 2.24 ms | 2.36 ms | 46.9 → 46.9 KB |
| 2,000 readers of one variable with `t` | 2.29 ms | 2.39 ms | 23.5 → 23.5 KB |
| 1,000 sources with `t`, each read once | 4.69 ms | 4.31 ms | 23.5 → 23.5 KB |
| 1,000 springs on their way | 1.21 ms | 1.43 ms | 11.8 → 11.8 KB |
| 500 gradients that change | 1.27 ms | 1.11 ms | 115 → 115 KB |
| 500 gradients that stay equal | 1.16 ms | **0.04 ms** | 115 → 84 KB |
| A hidden group with 1,000 readers beside 1,000 static shapes | 1.02 ms | **0.12 ms** | 11.9 → 11.8 KB |
| 1,000 hidden shapes with `t` | 0.10 ms | **0.002 ms** | 11.8 → 0 KB |

Differences of 0.2 ms are noise here (the runs of one build differ by up to 4×). So the update phase was measured alone,
9 rotating rounds, medians: shapes 0.394 → 0.414 ms, readers 0.232 → 0.257 ms, springs 0.140 → 0.140 ms. **At most about
0.02 ms per 2,000 shapes, 0.15 % of a 60 Hz frame.**

Rules for the build:

- **No allocation per frame.** What remains is what expressions return (12 bytes per decimal number, about 170–230 bytes per gradient), as today.
- **Numbers first, inline:** `typeof newVal === 'number'` is checked in the loop; only other types call `pxl.isSameValue()`.
- **The hidden check once per layer and frame, not per shape:** `invalidateLayer()` returns at once when the layer is dirty.
- **`try` / `catch` per attribute** allocates nothing unless it catches.
- **Only when the DOM changes:** the child walk (5,000 shapes: 0.1–0.2 ms, shuffled 1.1 ms) and the order of sources (5,000: 4 ms). A frame that adds and removes one of 5,000 shapes: 80 → 9 ms.
- **Size:** about +2.8 KB minified, +0.8 KB gzipped (86.8 / 26.4 KB today).

## 7. Known Limits, Not Fixed

- A finished `clamp(t * 100, 0, 300)` and a `floor(time('s'))` clock run 60 frames per second to draw rarely (0.002 ms each for one shape). `tween()` comes to rest; the Animation page recommends it for intros.
- A layer hidden with CSS (`display: none`) is still drawn: use `hidden`.
- Two visible stages that read each other can be one frame apart (D1 c).
- `pxl._readIds` never shrinks: a variable that was read once stays a source. Pages that generate ids without end grow it slowly.
- `prefers-reduced-motion` isn't read: TODO "Play, Pause and Stepping".

## 8. Steps

Each step is one commit: build, `node tools/run_tests.js`, references and docs in the same change.

1. **Tests first, with A1–A3:** both fuzzers become test pages with fixed seeds (300 rounds take about 4 s), still with F5 and F10 as known failures. Then the moved stage, the observer and the failing reader; language §11.8 corrected.
2. **A4–A9:** hidden containers, child order, `NaN`, motion across stages. New tests in `tests/scaling.html`: adding one shape, shuffling, the order of sources.
3. **D2, D4, D5, D6:** in view, sources, equality, hover. Checked by hand in Firefox and on the iPhone (D2: accordion, carousel, scrolling), and one smoke page with the real mouse (D6).
4. **D1, D3:** updates out of view, the rule for hidden elements. Language §3.6, §6.3 and the Animation page, which is being written now, describe the new rules.

After steps 2 and 4: `node tools/compare_builds.js` with `--visible` on `examples/benchmark.html` and `examples/test48.html`.
A difference beyond the spread of the rounds stops the step.

**Tests that change:** the two for hidden shapes (D3), and the stage clock test whose fake observer reports no
`intersectionRatio` (D2). With the prototype as the engine, all other tests pass (485 of 488, `tests/scaling.html`
included), and the sweep of all 86 docs and example pages shows no console messages.

**Before 0.1:** D1, D3 and D5 change what pages may rely on, and F1–F3 hit framework users first.
