# Motion Functions: `follow()`, `spring()`, `ease()`, `tween()`

- **Status**: ✅ **Implemented** (2026-12-07, D3 changed: no colors; left: the Animation docs page)
- **Date**: 2026-10-01, rewritten 2026-12-06
- **Related**: `design/2026-11-27_release_0_1_plan.md` (B1, R2), `design/done/2026-11-20_evaluation_model_plan.md` (the update phase), `design/done/2026-12-04_stage_clock_plan.md` (`t`), TODO "Play, Pause and Stepping"
- **Prototype**: `design/prototypes/2026-10-01_tween_animation/` (`index.html`: how they feel; `motion.js`: the math; `check.js` and `gc.js`: the numbers in §4)

**Summary:** four functions for expressions. `follow()`, `spring()` and `ease()` move smoothly to a target whenever it
changes (a click, a hover, the pointer); `tween()` runs 0 → 1 once, when its element appears. They behave the same at
every frame rate, and a stage whose motions are at rest runs no frames. All are
built (§7), with `curve()` for a progress value of your own; colors aren't animated (D3). Left: the docs page (TODO).

## 1. The Problem

`zoom="ref.btn.isHovered ? 1.2 : 1"` jumps in one frame. The workaround, `x="ref.me.x + (100 - ref.me.x) * 0.1 + t * 0"`,
needs the `t * 0` trick, moves per frame instead of per second, and keeps the frame loop running forever. An intro from
`t` (`clamp(t / 2, 0, 1)`) is linear and starts with the stage, not with an element added later.

## 2. The Functions

| Call | Motion | Use |
|---|---|---|
| `follow(target, seconds = 0.3)` | fast first, then slower; 99 % of the way after `seconds` | trailing the pointer, smoothing live data |
| `spring(target, seconds = 0.5, bounce = 0.3)` | overshoots and settles; keeps its speed when the target changes on the way. `bounce` 0 (no overshoot) to 0.9 | buttons, menus, toggles |
| `ease(target, seconds = 0.3, curve = 'out')` | exactly `seconds` long, along a curve; a new target starts a new move from the value shown | transitions as in CSS |
| `tween(seconds, curve = 'out', delay = 0)` | 0 → 1 once, from the element's first frame | entrances, staggered chart bars |

Curves: `'linear'`, `'in'`, `'out'`, `'inOut'` (cubic), `'back'`, `'elastic'`, `'bounce'`.

```html
<pxl-var id="open" value="0"></pxl-var>
<pxl-rect x="spring(ref.open.value ? 300 : 0)" …></pxl-rect>
<pxl-group id="btn" zoom="1 + spring(ref.btn.isHovered) * 0.2" pxl-on-click="ref.open.value = 1 - ref.open.value">…</pxl-group>
<pxl-circle x="follow(ref.main.mouseX)" y="follow(ref.main.mouseY)" …></pxl-circle>
<pxl-text text="${round(ease(ref.score.value, 0.5))}" …></pxl-text>               <!-- counts up -->
<pxl-rect h="tween(0.5, 'out', 0.1) * ease(ref.sales.value)" …></pxl-rect>         <!-- grows in, then follows its data -->
```

### Rules

- **The first value is taken as it is:** nothing moves on load (that is `tween()`).
- **Numbers and booleans** (`true` is 1, `false` 0). Any other target is returned as it is, and the next number is a
  new start: a `ref` not connected yet causes no move from 0. A color jumps (D3).
- **The state belongs to the element, the attribute and the place of the call in the expression.** A new string keeps
  it, so `zoom={`spring(${on ? 1.2 : 1})`}` from a framework moves too. (Each new string compiles, about 90 µs: a value
  that changes in every frame goes through a `<pxl-var>`.) A static value drops the state.
- **Moving an element in the DOM keeps its state** (a reordered list doesn't play its entrance again); a new element
  starts anew.
- **Hidden elements move too,** also in a hidden group, like all values that follow refs. Also with `t` or a time driver
  in the same expression (§7).
- `seconds` of 0 or less, or `NaN`, jumps; a `NaN` bounce or delay ends the move at once (it would never come to rest).
  An unknown curve name warns once and uses `'out'`: an error would be thrown while the element connects.
- `rotate` from 350 to 10 turns back the long way, as in CSS.
- Attributes only: a handler changes the target, it doesn't animate. One call inside a loop or `map()` has one state.

### With Time Drivers

```html
y="spring(ref.open.value ? 200 : 400) + wave(2) * 20"    <!-- moves to its place and floats there -->
y="300 + wave(2) * ease(ref.on.value ? 50 : 0, 1)"       <!-- a wave that fades in and out -->
rotate="spring(floor(t) * 6, 0.3, 0.5)"                  <!-- a hand that ticks and swings -->
```

An expression with a driver runs in every frame, as today; while its value stays the same, its layer isn't redrawn.
Three traps, for the reference and the Animation page:

| Expression | What happens | Instead |
|---|---|---|
| `wave(ease(ref.speed.value))` | drivers compute `t / d`, so a new `d` shifts all the time that has passed: from 2 to 1 at `t` = 60, 30 waves run in 0.3 s (without `ease()`: one jump) | smooth the size, not the duration |
| `ease(wave(2) * 100, 0.3, 'inOut')` | a target that changes in every frame restarts `ease()` each time: it hardly moves | `follow()` or `spring()` |
| `follow(loop(4) * 360)` | turns all the way back when `loop()` starts again | `t * 90` |

## 3. In the Engine

| File | Change |
|---|---|
| `src/motion.js` (new, after `compiler.js`) | how things move: curves, the four functions, their state. It asks for no frames and draws nothing on the page |
| `src/compiler.js` | numbers each call and marks the expression |
| `src/elements/node.js` | holds the element's motion state; out of date while moving |
| `src/engine.js` | drops the state when a value becomes static |
| `src/reactivity.js` | the update phase goes on while something moves |
| `src/elements/stage.js` | the frame's time; the next frame while something moves |

Layers, groups, shapes and variables stay as they are, so custom shapes get motion too. Written once: first value, time
step, new target and rest for all three target functions (each adds its formula); the curve table; one method
that evaluates an expression, instead of three places that call it (kept only if the hot loop isn't slower).

- **Compiler:** a call outside quoted text gets its index (`spring(` → `pxl.spring(0, `). The function is marked
  `isMotion`; without `t` it is classified as reactive, also when it reads no ref (`tween(1)`, `spring(1.2)`).
  Compiled functions stay shared: the state is in slots per attribute on the element, created on first use, so
  elements without motion pay nothing. A slot is a `Float64Array`: no garbage per step (§4). Before each call of an
  `isMotion` function the engine sets the current slots and the stage clock.
- **Update phase:** a moving element counts as out of date (`isOutOfDate()`), so it is evaluated once per frame in
  its usual place, sources before readers. `updateReaders()` may not skip its pass, and `nextFrameTime()` returns `t`,
  while something moves. At rest the element is an ordinary reader, woken by its sources.
- **Time:** each slot advances by the stage clock since its last evaluation, never by a step per frame. A second
  evaluation in the same frame (cycles, an element reading itself) advances by 0.
- **A move starts with the first frame that evaluates it.** The first frame after an idle stage adds up to 0.25 s to the
  clock; without this rule a click on a resting page would skip the first half of its move. It also holds for values
  evaluated outside a frame: a new element with `tween()`, a new `spring(…)` string.
- **An error during a move** ends it, and the expression is tried again when a source changes: no error in every frame.
- **At rest** means within 1/1000 of the distance of the move. A fixed limit would fit either `alpha` (0–1) or `x`
  (0–1000), not both.
- **`t` going back** holds the value. Whether stepping backward can do more is decided with "Play, Pause and
  Stepping"; `prefers-reduced-motion` too (one place in the engine could let all motions jump).

## 4. Measured

`check.js`, from 0 to 100. The value after 0.1 s is the same at 30, 60 and 120 fps for every function, because the
spring is solved exactly instead of in steps; a gap of 10 s ends at the target.

| Call | After 0.1 s | Highest | At rest after | Cost per call |
|---|---|---|---|---|
| `follow(x, 0.3)` | 78 | 100 | 0.45 s | about 20 ns |
| `spring(x, 0.5, 0)` | 36 | 100 | 0.75 s | about 30 ns |
| `spring(x, 0.5, 0.3)` | 42 | 105 | 0.83 s | about 30 ns |
| `spring(x, 0.5, 0.6)` | 51 | 125 | 1.32 s | about 30 ns |
| `ease(x, 0.3, 'out')` | 70 | 100 | 0.30 s | about 25 ns |

The costs are for the math alone in Node; the engine's part is measured when it is built.

- **A moving target** depends slightly on the frame rate: `follow()` is 34 units behind at 60 fps and 37 at 120 fps, for
  a target at 600 units per second.
- **A bouncy spring builds up** on a driver near its own rhythm: `spring(wave(0.5) * 100, 0.5, 0.8)` swings 250 instead
  of 100; with the default bounce 71.
- **Garbage per spring step** (`gc.js`): plain objects 32 bytes, `Float64Array` 0.2.
- **Size**, from a minified draft (not kept): about +4 KB, +1.5 KB gzipped.

## 5. Decisions (2026-12-06, as Recommended)

| | Question | Decided |
|---|---|---|
| D1 | `ease` had two meanings: moving to a target, and bending a progress value (`ease('back', p)` in the old TODO item) | `ease(target, …)` moves; bending is `curve(p, 'back')`, e.g. `curve(loop(2), 'bounce')`, built with `tween()`. Alternative: `transition(target, …)` and `ease(p, 'back')` |
| D2 | `tween()` also with values, `tween(from, to, seconds)`? | No: 0 → 1 like every time driver, `lerp(-200, 500, tween(1.5))`. Two forms told apart by their argument types are easy to get wrong |
| D3 | Colors: `fill="ease(ref.btn.isHovered ? 'orange' : 'blue')"` | **Changed 2026-12-07: no.** The motion functions return numbers only; `hsl()` and `rgb()` with moving numbers fade a color, and a `mix()` for two colors is parked in `design/ideas/2026-12-07_color_mix_plan.md`. Decided before: yes, for 0.1, as the last step: a hover color is the most common transition on the web. Four numbers per color, read once per color from a 1 × 1 canvas, mixed in sRGB with premultiplied alpha like CSS (a fade to `transparent` doesn't turn dark). Gradients and arrays jump |
| D4 | Defaults: `follow` 0.3 s, `spring` 0.5 s with bounce 0.3, `ease` 0.3 s, curve `'out'` | As listed; try them in the prototype |
| D5 | Spring settings: `seconds` and `bounce`, or the physical `stiffness` and `damping` | `seconds` and `bounce`: readable without trying values, and `seconds` means about the same in all functions |

## 6. Steps

1. A fix of its own: a shape's `alpha` below 0 counts as 0. Today the canvas ignores it and draws the shape fully
   visible (`alpha="-0.05"`), so a spring to 0 would flash.
2. `follow()`, `spring()`, `ease()` for numbers: compiler, slots, update phase; the references; the self-reference
   pattern in `reference/KILOPIXEL.md` §3.6 points to `follow()`. Shown to the user before the next step.
3. `tween()` and `curve()`.
4. Colors (D3): dropped 2026-12-07.
5. The Animation docs page (release plan C3).

**Tests:** no move on load; the same value at 30 and 120 fps; a click, a new string and a new element after an idle
pause start at the old value; `NaN` settings and an unknown curve; a driver beside and inside a motion; no frames at rest, and a changed source wakes the stage; a new target on the way; the same string on two attributes and on
two elements; a replaced string keeps its state; a late `ref`; a motion read by another element (same frame); a
`maxfps` layer; a hidden group; `tween()` on an element added later and on one moved in the DOM.

**Not in this plan:** `deg()` / `rad()` helpers (a small change of their own), animating an element out before it is
removed, timelines.

## 7. Built (2026-12-07)

Steps 1 and 2 (2026-12-06), with `examples/test56.html` to try them. Found while building:

- **The first value lasts until the element's first frame:** while a page is parsed, `spring(ref.open.value ? 300 : 0)`
  is evaluated before a variable further down exists, and would move on load.
- **Evaluation in one method** (`evaluateExpression()`): no difference to direct calls beyond the noise (10,000 values,
  about 1 ms per frame, old and new build alternating, headless).
- **In the engine:** 1,000 moving springs take about 0.3 ms per frame (headless, without drawing) and 12 bytes per value,
  like `x="sin(t) * 100"`; nothing at rest.
- **Size:** +3.5 KB (+1 KB gzipped) for these steps, more than the draft suggested.

Step 3 (2026-12-07), `tween()` and `curve()`, demos 6 and 7 in `examples/test56.html`: +0.5 KB. Found with demo 6:
a stage below the fold draws a frame on load, so its clock jumped by 0.25 s when it was scrolled to, and a 0.5 s
`tween()` started half finished. A stage that comes into view now goes on where it stopped; this changes D1 and D2 of
`design/done/2026-12-04_stage_clock_plan.md` ("at most 0.25 s in") and holds for `t` too.

**With `t` in a hidden group (2026-12-07):** first built as "the rules for `t` apply: frozen". Then
`spring(ref.open.value ? 200 : 0) + wave(2) * 20` in a panel jumped to its place at every opening, while the same spring
without `wave()` played. Now one rule: a motion goes on until it arrives, hidden or not, whatever it is combined with
(+0.9 KB).

**Considered and not done (2026-12-07):** a `tween()` that starts again each time its element is shown, like a CSS
animation after `display: none`. A blinking shape would never finish its entrance, a shape hidden while its own
`tween()` is 0 would never appear, and readers would see the value jump back. `ease(ref.open.value ? 1 : 0)` with the
variable that shows the group plays at every opening.

**Considered and not done (2026-12-07):** an `ease()` that adds each new target as a move of its own to the running ones,
instead of starting again. Simulated (0.5 s, `'inOut'`): 155 instead of 1189 units behind a pointer at 600 per second,
and no stop when a hover ends halfway. It needs a list of running moves per value and turns around a little later. The
simple rule stays, as in CSS; `follow()` and `spring()` are for moving targets.

## Log

- 2026-12-07: ✅ Implemented: all functions built; the docs page stays in the TODO list.
- 2026-12-07: D3 changed: no colors inside the motion functions; `mix()` parked in `design/ideas/2026-12-07_color_mix_plan.md`.
- 2026-12-07: step 3 built (`tween()`, `curve()`).
- 2026-12-06: 🟢 Decided: D1–D5 as recommended. Steps 1 and 2 built.
- 2026-12-06: added edge cases, files, time drivers and the alpha fix, after a check against the engine code.
- 2026-12-06: rewritten around R2 with `follow()`, `spring()`, `ease()` and a prototype; `tween()` stays in 0.1 as the second step. The old design (`tween()` only, for an engine that has changed since): `git show 3a452c4:design/2026-10-01_tween_animation_plan.md`.
- 2026-11-27: release plan R2 decided: reactive values first, `tween()` from load second.
- 2026-10-01: first draft.
