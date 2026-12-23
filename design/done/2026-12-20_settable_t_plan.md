# Settable Time (`t` on `<pxl-stage>`)

- **Status**: ✅ **Implemented** (2026-12-23, D1–D8 as decided 2026-12-20; the docs pages are left)
- **Size**: feature
- **Related**: TODO "Play, Pause and Stepping", `design/2026-11-27_release_0_1_plan.md` (B5), `design/done/2026-12-17_stage_paused_plan.md` (§8), `design/done/2026-12-04_stage_clock_plan.md` (§6), `design/done/2026-10-01_tween_animation_plan.md`, `design/2026-12-22_engine_hardening_plan.md`
- **Prototype**: `design/prototypes/2026-12-20_settable_t/` (§9: the trial engine and its tests)

A stage's time can be set: `<pxl-stage paused t="3">`, `stage.t = 3`, `ref.main.t = 0` in a handler. The picture is drawn
at once, also where the browser runs no animation frames. Going back is never calculated backward: what has a memory
(`spring()`, `tween()`, …) starts again at 0 and is replayed quickly, without drawing. That is right for everything
driven by time, not for motions started by a click (D8). Built as decided; what is left: the docs pages (§10).

---

## 1. Problem

`paused` stops a stage, but only where it happens to be. Nobody can ask for a certain moment:

- **A still picture at a good moment:** a paused stage shows `t = 0`, where an intro has drawn nothing yet.
- **Playing an intro again**, a time slider, going through an animation frame by frame.
- **Automated checks and AI assistants:** screenshots of the same moment every time. Their browsers are often hidden and run no frames; such a stage doesn't even get its size (`ResizeObserver` doesn't run either) and stays empty.

The internal `render(t)` isn't the answer: it doesn't move the clock, draws nothing without a size, and leaves motions behind (§3).

## 2. Proposal

```html
<pxl-stage id="main" paused t="3">                                  <!-- a still picture at 3 seconds -->
<pxl-circle … pxl-on-click="ref.main.t = 0"></pxl-circle>           <!-- play again from the start -->
<pxl-circle … pxl-on-click="ref.main.t += 1 / 60"></pxl-circle>     <!-- one frame forward; -= one back -->
```

Setting `t` outside a frame draws at once (`resize()` first, if the stage has no size yet). The jump itself happens at one place, at the
start of that draw, after the pointer and its handlers:

1. **Nothing with a memory in the stage:** the clock is set. Most stages.
2. **Forward:** the motions go on from where they are, in steps of 1/60 s.
3. **Back, or the first draw:** motions and self-references with `t` return to their start and step from 0.
4. **The frame goes on at the new time:** every layer updates and draws, whatever its `maxfps` window. The next frame adds no time.

**A step** evaluates only what the motions need: the elements that others read, in their order, and the elements with motion.
Everything else is evaluated once, in the frame at the end. It draws nothing and runs no handlers. The steps don't count as frames, but the jump's time does (`renderAvg`, `renderMax`).

**Far jumps:** the last 5 s run in steps of 1/60 s, the time before in 100 larger steps. A motion toward a fixed target is
exact in a step of any size; only targets that move need small steps, and their past fades quickly.

`t` is independent of `paused`: a playing stage plays on from the new time.

**Hidden containers:** a motion rests while a group or layer above it is hidden. If that `hidden` changes with `t` or a `ref`, it is
evaluated in every step of the replay, too. (Added 2026-12-22: without this rule, 429 of 3,528 jumps into such scenes gave wrong values.)

**What "going back" means:** the scene as if its current elements and values had started at 0. Clicks and changes by
JavaScript are neither undone nor replayed; `random()` draws new numbers and `time()` is the real time of day.

## 3. Accuracy

Every expression's value against playing frame by frame at 60 fps (headless, fixed `random()` and `time()`).

**Jump to `t = 3`**, all docs and example pages (99 pages, 247 stages, 12,850 values): drawing at `t = 3` only gives wrong
values on 6 pages (first prototype, not kept). The replay gives none, neither forward from 0 nor back from 5.

**Jump to `t = 60`**, the 6 pages with such motions, and three scenes made to be hard:

| Replay | Pages: values off by more than 0.01 | Spring of 8 s, bounce 0.8 | Spring of 2 s, bounce 0.8 | `follow()` of 20 s |
|---|---|---|---|---|
| One large step, then 5 s | 3 (at most 0.07) | 283 | 208 | 302 |
| One large step, then 10 s | 0 | 55 | 6 | 85 |
| **100 larger steps, then 5 s** | **0** | 1.4 | 2.7 | 5.1 |
| 100 larger steps, then 10 s | 0 | 7.0 | 0.02 | 1.5 |
| 60 s in small steps | 0 | 0 | 0 | 0 |

The distances are stage units, at targets of 800 to 6,000. For comparison: the same pages played at 144 fps instead of 60 differ by up to 2.8.

**Self-references with `t`** that add up (`ref.a.x + 2 + t * 0`) are wrong after far jumps: they count frames, not time, and also
run 2.4 times as fast on a 144 Hz screen. None of the pages has one; `t * 120` is the right way to write it.

## 4. Decisions

| # | Decision | Options | Decided (2026-12-20) |
|---|---|---|---|
| D1 | The API | `t` as attribute and property / a method `seek(3)` / `currenttime` as on `<video>` | **`t`**: the word authors know from expressions; a scene is used through attributes and properties |
| D2 | Motions on a jump | leave them / finish them / replay | **replay**: the only one that shows the right picture (§3) |
| D3 | Far jumps | all in small steps / the last 5 or 10 s | **the last 5 s, 100 larger steps before**: no wrong value on real pages, and the cost has a limit |
| D4 | When it is drawn | at once / in the next frame | **at once**, like a resize: without frames there is no next one |
| D5 | The attribute while the stage plays | written back in every frame / only read | **only read**: `t="3"` sets the time when it is set or changed; `stage.t` is the current time |
| D6 | `ref.main.t` in expressions | a value that updates / handlers only | **handlers only**: expressions have `t`. As a value it would wake every reader of the stage (`mouseX`, `height`) in every frame |
| D7 | Before or after the frame loop part of the engine hardening plan (its §4) | before / after | **before**: small, independent of its decisions, and the steps use the frame's own methods, so later fixes apply to them too |
| D8 | Back during a motion started by a click, hover or JavaScript | it stands at its target / the stage records the motions of the last seconds | **at its target**, and the docs say so. The engine doesn't know when the click was. Recording costs 96 bytes per motion in every frame of every stage (2,000 motions, 5 s: 58 MB). Forward is right: the motion goes on |

## 5. Edge Cases

All in `edges.html` except the last two rows; motions in containers whose `hidden` changes are in `jump_hidden.html`. They pass with the trial engine.

| Case | Result |
|---|---|
| Set before the first draw (the attribute in HTML, a property before the upgrade), or without a width (`display: none`) | kept; the first draw applies it with a replay from 0 |
| The engine's script loads after the scene | the same: the stage waits until its children are upgraded |
| A page that arrives in parts (a slow network): the stage draws before its last elements are there | until the document is loaded, every draw starts again from 0, so late elements are included; a playing stage starts after that |
| Set in a handler inside a frame (hover) | applied in that frame. Drawing within a frame would be recursive |
| Several changes in a row (`+= 1` twice) | each counts; outside a frame each draws |
| Negative, text with a number | 0; the number |
| No number, `null`, `Infinity`, bare, the attribute removed, the same time again | nothing happens |
| A spring started by a click: forward, back | goes on; stands at its target (D8) |
| An element added to a paused stage after loading | its `tween()` waits at 0, as in every paused stage; setting another `t` includes it |
| Motions in hidden groups (also when `hidden` changes with `t` or a `ref`), in throttled layers, on a layer's `alpha`, reading each other | the same values as played |
| Another stage reads values of this one | it draws the final values, not the steps |
| An expression fails during the replay | reported at most three times per element, as in frames; the replay goes on |
| A stage out of view | drawn, then it rests again |
| The pointer rests where a shape now is | hover follows with the next pointer move on a paused stage, as after any change (engine hardening plan, L14) |

## 6. Cost

**The 60 fps loop stays as it is.** Time and garbage per frame, frames by hand, 5 rounds in turns (median, fastest–slowest):

| Scene | Today | Trial engine | Garbage, both |
|---|---|---|---|
| 2,000 shapes with `t` | 5.09 ms (4.84–5.98) | 5.18 ms (4.65–5.74) | 47.0 KB |
| 1,000 springs and 1,000 follows | 4.89 ms (4.86–5.16) | 5.30 ms (2.88–5.54) | 70.5 KB |
| 2,000 readers of one variable | 5.19 ms (4.16–5.93) | 5.15 ms (4.25–5.96) | 23.5 KB |
| Nothing to do | below 0.01 ms | below 0.01 ms | 0.06 KB |

The differences are smaller than the spread of the rounds, and no code was added per element. So `compare_builds.js` checks it again after the build.

**A jump** (one time, when `t` is set; at `t = 60`, stage 100 px wide):

| Scene | One frame back | Garbage | One frame forward |
|---|---|---|---|
| 2,000 shapes with `t`, no motion | 5 ms (the frame itself) | 47 KB | 5 ms |
| The same and 10 motions | 6 ms | 129 KB | 5 ms |
| 20 motions | 3 ms | 142 KB | below 0.1 ms |
| 200 motions | 27–34 ms | 1.3 MB | 0.3 ms |
| 2,000 motions | 420–920 ms | 12.8 MB | 3–5 ms |

- **Real pages:** 2 to 66 ms to `t = 60`, measured on the first jump after loading.
- **A time slider** stays smooth forward. Dragging back is smooth up to about 50 motions (about 8 ms per jump); above that it stutters more and more, and the garbage of each jump adds to it. The docs don't promise more.
- **Not while playing:** setting `t` back in every frame of a running animation is the one way to make this expensive.
- **Size:** +2.7 KB minified, +0.7 KB gzipped in the trial engine.

**Rules for the build:** a frame without a jump only checks flags (reading a decimal field instead
cost up to 30 bytes per frame in the first trial); the list of elements with motion is a reused array, built per jump; no
check per element in the frame; steps use `evaluateSources()`, `updateAsSource()` and `updateHidden()` as they are.

## 7. Tests

- `edges.html` becomes a section of `tests/index.html`, the cases without frames in iframes as in `tests/check.html`. So do some cases of `jump_hidden.html`: a layer, a group and nested groups, with `t` and with a `ref`.
- The sweep (`accuracy.html`) stays a prototype; a scene with all motions, forward, back, far, paused and stepped, covers it in the test page.
- `tests/frameworks.html`: the property; `tests/types/`: the typed attribute and property; `tests/render.html`: a paused picture at `t = 3`.

## 8. Changes Outside the Engine

- `reference/KILOPIXEL.md`: `t` in the stage's attribute table, §3.4 and §3.8 (motions on a jump, D8), §14 (a still picture for checks). `reference/ENGINE.md`: the jump and the replay.
- `tools/build_types.js` and its fixtures.
- `docs/stage.html`, next to `paused`: a still picture, and buttons to restart and to step. `docs/animation.html`: one sentence on playing an intro again.
- **Not in this plan:** a playback rate and `prefers-reduced-motion` (TODO item). A page can already combine `paused` and `t` to show such visitors a good still picture.

## 9. Building It

The design exists as a trial engine, so the build is mostly moving it into `src/` in the engine's style.

| File in the prototype folder | What |
|---|---|
| `make_engine.js` | writes the trial engine into the ignored `scratch/` folder: the engine of commit `7a810d4` with the design as text replacements. **Run it first**; `--size` also measures |
| `edges.html` | 23 edge cases: `node run.js edges.html` |
| `jump_hidden.html` | 3,528 jumps into scenes with a changing `hidden`, against playing: `node run.js "jump_hidden.html?part=a"` and `?part=b` |
| `accuracy.html` | §3: `node run.js "accuracy.html?part=sweep"` and `?part=long` |
| `cost.html`, `cost_run.js` | §6: `node cost_run.js` (the loop), `node cost_run.js jumps`; nothing else may run meanwhile |

All need the dev server (`node tools/serve.js`) and Node 22 or later. The design also runs together with the engine hardening plan's trial engine
(`make_both.js` in that plan's prototype folder): only two places meet, and all cases pass. Steps:

1. `src/reactivity.js` (the replay), `src/elements/node.js` and `layer.js` (its helpers), `stage.js` (the attribute, the property, the jump), `handlers.js` (`ref.<stage>.t`).
2. The tests of §7, then `node build.js`, `node tools/run_tests.js` and the sizes in the docs.
3. `node tools/compare_builds.js` against the build before, references, docs and types in the same commit.

## Built (2026-12-23)

The commit "feat(stage): a settable time". As planned, with two findings:

- **A page that arrives in parts:** when its last part came just before a frame, a late `tween()` stayed at 0. A stage counts as drawn only once the document is loaded, so the first draw after that starts from 0 again.
- **The scene checker** reported `ref.main.t = 0` as a mistake. It accepts it in handlers, and says "write t" in expressions.

Setting the time that the HTML already says draws, too, when the stage has no size yet: otherwise a hidden browser couldn't draw `<pxl-stage paused t="3">`.

**Checked:** the 23 edge cases, 3,528 jumps into hidden containers, all pages (12,850 values, none wrong), 910 random scenes with motion (forward, back, playing on). Ten faults put in on purpose are each noticed by a test. Speed of the loop: no difference beyond the spread. Size: +2.9 KB minified, +0.7 KB gzipped.

**Left:** the docs pages (`design/2026-12-22_engine_hardening_plan.md` §11). A mistyped time (`t="3s"`) is ignored without a message, as `ratio="16:9"` is: step 6 there.
