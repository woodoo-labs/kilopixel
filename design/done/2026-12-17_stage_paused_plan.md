# Paused Stages (`paused` on `<pxl-stage>`)

- **Status**: ✅ **Implemented** (2026-12-17, D1–D7 as recommended; only `paused`, stepping stays in the TODO item)
- **Date**: 2026-12-17
- **Related**: TODO "Play, Pause and Stepping", `design/done/2026-12-04_stage_clock_plan.md` (§6: `paused` stops adding `dt`), `design/2026-12-16_gallery_plan.md` (one running stage at a time), `design/2026-11-27_release_0_1_plan.md` (B5)
- **Target Implementation**: `src/elements/stage.js`, `src/elements/layer.js`, `tests/`, `tools/build_types.js`, `reference/KILOPIXEL.md`, `reference/ENGINE.md`, `docs/stage.html`

---

`paused` on `<pxl-stage>`, an attribute and a property like `<video>`'s: the stage clock stops, and the stage asks for no frames for animation, so a paused stage costs nothing but stays visible. Changes (hover, handlers, attributes set from outside) are still drawn. Playing again goes on where it stopped. A stage without interaction adds `inert`. D1–D7 are decided as recommended and built (§9); stepping, seeking, a playback rate and `prefers-reduced-motion` stay in the TODO item.

## 1. Problem

A stage runs while any part of it is on screen. The engine can't know which stage a reader looks at; the page can. Measured on the gallery prototypes (headless Chrome, 1440 × 900; scripts in `scratch/`, not kept):

| Case | Stages running | CPU |
|---|---|---|
| One carousel in view | 1 | 123 ms/s |
| Two carousels half in view (scrolling between topics) | 2 | 164 ms/s |
| The same, every slide of the page holding a stage | 2 + both neighbors of each (before the edge fix of 2026-12-17) | 326 ms/s |

The edge fix (a stage that only touches the visible edge counts as out of view) removed the neighbors; two half-visible carousels still run two stages. The gallery wants one: the carousel most in view. Other pages want the same control: a demo with a pause button, several heavy stages on one docs page, an animation stopped to look at one moment. Today a page can only remove the stage or hide it (`display: none`), and both lose the picture.

## 2. Proposal

**What a paused stage does:**

- **The clock stops.** `_frameCallback()` adds no time while the stage is paused. When it plays again, the next frame adds nothing (`_lastFrameTime = -1`, as when a stage comes into view): it goes on where it stopped, no jump.
- **No frames for animation.** `nextFrameTime()` ignores what only time moves: layers with animated content, stage-level animated variables, motion (`scheduler.hasMotion`), `maxfps` windows; the sleep timer is cleared. A paused stage on screen costs what a stage out of view costs: nothing.
- **Changes are drawn.** A pointer move, a handler, `setAttribute()` or a property ask for a frame as always, and the frame draws at the stopped clock. Hover colors change, a play button on the stage reacts, a value set from outside shows. In such a frame, the walk updates only dirty layers: a layer that is only animated would compute the same values again.
- **What needs time waits.** `spring()`, `follow()`, `ease()` and `tween()` advance with the stage clock (`stage.frameTime`): a target set while paused moves once the stage plays.

**For authors:** `paused` bare or `"true"` pauses (like `alwaysrender`); the property writes the attribute (`false`, `null`, `undefined` remove it), so frameworks and handlers use it: `pxl-on-click="ref.main.paused = !ref.main.paused"`. It is published as `ref.<id>.paused`, so a label can read it: `text="ref.main.paused ? 'Play' : 'Pause'"`. No methods (`play()`, `pause()`): a scene is used through attributes and properties.

**Rejected: update everything, draw nothing.** The update phase evaluates every expression with `t` in every frame, often the larger part of an animated stage's frame, and the clock runs on, so playing again jumps ahead. It is no pause, and saves less than it seems.

**Rejected: pausing interaction too** (no frames at all, as out of view). Less code, but clicks are hit-tested when they arrive, without a frame (`InteractionEngine.handleEvent()`): a handler would still run and its result would show only on play (a counter clicked while paused jumps later). Stopping that too means dropping events, which nothing else in Kilopixel does, and the stage could no longer hold its own play button. A frame per pointer move is cheap: the hover state is checked anyway.

**A stage without interaction uses HTML:** `<pxl-stage paused inert>` (the browser ignores the pointer and focus), or for every paused stage `pxl-stage[paused] { pointer-events: none }`. Time and input are two switches, as in the tools below.

### Prior Art

Most tools pause time and leave input alone; blocking input is a separate switch. (As found on 2026-12-17 in their docs and forums; marked where unsure.)

| Tool | Pausing | Input while paused |
|---|---|---|
| `<video>` | the timeline stops, the last frame stays | the controls work |
| CSS `animation-play-state: paused` | animations stop | hover and transitions work |
| SVG `pauseAnimations()` | the fragment's animation clock stops | events arrive; animations begun by events while paused are underspecified |
| GSAP `timeline.pause()` | time stops | not GSAP's concern |
| Rive `pause()` | the state machine stops advancing, the last frame stays, play resumes where it stopped | not documented |
| PixiJS `ticker.stop()` | no update, no render | events reportedly still fire (an old forum report); blocking them is a separate setting |
| Phaser `scene.pause()` | no update, still renders | depends on the version (`canInput`); a separate input switch is the reliable way |

## 3. Decisions

| # | Decision | Options | Decided (2026-12-17) |
|---|---|---|---|
| D1 | What `paused` stops | the clock and frames for animation / also interaction / update without drawing (§2, rejected) | **the clock and frames for animation**; changes still draw. No interaction: `inert` (§2) |
| D2 | Motion started while paused (`spring()` target set by a click) | waits for play / runs anyway | **waits**: it needs time, and the clock is stopped |
| D3 | Playing again | goes on where it stopped / catches up with the time paused | **goes on where it stopped**, like a stage coming into view |
| D4 | The attribute | bare / `true` like `alwaysrender` / an expression (`paused="ref.x.value"`) | **like `alwaysrender`**: stage attributes aren't expressions; a handler sets the property |
| D5 | Published | `ref.<id>.paused` / not readable | **published**: a play button's label reads it |
| D6 | A stage paused before its first draw | draws its first picture (`t = 0`) / draws nothing | **its first picture**: the gallery loads stages paused and they show something |
| D7 | `prefers-reduced-motion` | start every stage paused / leave it to the page / an attribute later | **not in this plan**; noted in the TODO item. Starting paused by default would change every existing page |

## 4. Edge Cases

| Case | Result |
|---|---|
| `paused` and out of view, or `alwaysrender` | `paused` wins: no frames for animation, whether visible or not |
| A resize while paused | `resize()` draws at the stopped clock: the same picture at the new size |
| `time()` (wall clock) while paused | not redrawn for the time; a change that redraws its layer shows the current time (a paused clock face moves when hovered) |
| `maxfps` layers | no windows while paused; the next window after play is one interval after the last |
| A stage moved in the DOM while paused | stays paused (an attribute) and keeps its clock |
| Metrics | `fps` 0 while paused (no frames drew); a frame for a change counts as usual |
| `render(t)` by hand (tests) | unchanged: draws at the given `t` |

## 5. Cost

- **Per frame:** one boolean read in `_frameCallback()`, `nextFrameTime()` and the walk; nothing allocated.
- **File size (estimate):** about 20 lines in `stage.js` and `layer.js`, +0.3 KB minified, +0.1 KB gzipped (87.78 KB / 26.99 KB today).

## 6. Tests

- Paused: the clock doesn't advance over frames; no frame is requested for an animated layer, a stage-level animated variable, motion or a `maxfps` window; the sleep timer is cleared.
- A change while paused (an attribute, a hover state) draws one frame at the stopped clock; an only-animated layer isn't updated in it.
- Playing again: the first frame adds no time; animation continues from the stopped `t`.
- A `spring()` target set while paused doesn't move until play.
- The attribute: bare and `"true"` pause; removed, `"false"` and an empty property value play; the property writes the attribute; `ref.<id>.paused` is published; a handler can assign it (`ref.main.paused = true`).
- A stage connected paused draws its first picture at `t = 0`, then no frames.
- `tests/frameworks.html`: the property on `<pxl-stage>`; `tests/types/`: the typed property and attribute.

## 7. Changes Outside the Engine

- `reference/KILOPIXEL.md`: `paused` in the stage's attribute table, the property next to `ratio` and `alwaysrender`, `ref.<id>.paused` with the stage's values, a sentence in the stage clock paragraph (§3.4).
- `reference/ENGINE.md`: the clock, `nextFrameTime()` and the walk while paused.
- `tools/build_types.js` and its fixtures: the attribute and the property.
- `docs/stage.html`: a section with a play/pause button on the stage, and `inert` for a paused stage without interaction.
- The gallery (`design/2026-12-16_gallery_plan.md`, once updated) pauses every stage but the one in the carousel most in view.

## 8. Not in This Plan

Stepping (forward and backward), seeking (a settable `t`), a playback rate, `prefers-reduced-motion`: they stay in the TODO item "Play, Pause and Stepping". Stepping backward through state carried between frames (`spring()`, `follow()`, self-references) is the open question there.

## 9. Built (2026-12-17)

As planned, in `stage.js` and `layer.js`; +0.5 KB minified, +0.14 KB gzipped (88.29 KB / 27.13 KB), the docs keep "~88KB" and "~27KB".

- **The `docs/stage.html` demo:** its play button is a `<pxl-group>` of a rect and a label with the handler on the group. With the handler on the rect, a click on the label went to the label (it lies on top) and never reached the rect.
- **`tools/check_pages.js`:** `inert` added to the global HTML attributes it accepts.
- **Left:** the gallery uses it (`design/2026-12-16_gallery_plan.md`); seeking, stepping, a playback rate and `prefers-reduced-motion` in the TODO item.
