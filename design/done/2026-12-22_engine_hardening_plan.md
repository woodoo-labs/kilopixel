# Engine Hardening: Correct, Consistent, Fast

- **Status**: ✅ **Implemented** (2026-12-25, all six steps of §7; S3 is postponed, the docs of new pages are left, §11)
- **Size**: architecture (the frame, reactivity and drawing; D1–D7, D9 and D10 change what pages may rely on)
- **Replaces**: `design/archive/2026-12-07_frame_loop_hardening_plan.md` (all its open parts are in here)
- **Related**: `design/done/2026-12-20_settable_t_plan.md` (step 2 of §7), `design/2026-11-27_release_0_1_plan.md`, `design/done/2026-11-20_evaluation_model_plan.md`, `design/done/2026-11-01_isolated_shape_compositing_plan.md`, `design/archive/2026-11-30_shape_effects_plan.md`, `design/ideas/2026-12-22_engine_from_scratch_note.md` (what a rebuild would change)
- **Prototype**: `design/prototypes/2026-12-22_engine_hardening/` (`make_engine.js` with `NO_S3=1` builds the trial engine, without it also the postponed S3; `make_both.js` adds the settable `t`; `make_mouse.js` (B16, §3.1), `make_on_off.js` (D7) and `make_text_size.js` (TODO "Text: Readable Size") build what was tried later; `compare_pages.js` runs all pages and their controls with two engines; `fuzz_wide.html`, `fuzz_fresh.html`, `fuzz_edges.html`, `fuzz_batch.html` (many shapes with few effects, two engines), `effects_matrix.js`, `ratio_grid.html`, `effects.html` (`effects_bench.js` measures its scenes), `firefox_edge.html`, `canvas_corners.html`, `still.html`, `still_cost.html` (what a second layer gains) and `checker_correct.html` (correct scenes for the checker; step 6), `gpu_reset.js`, `drag_sliders.js`, probes; pages run with `run.js` and `run_firefox.js`), and the folder of the replaced plan, `design/prototypes/2026-12-07_frame_loop_hardening/`

One plan to make the engine solid before 0.1: bugs, the frame loop, consistency and the speed of effects. The model
stays as it is. Nearly everything runs together in one trial engine: 514 of 516 tests pass (the other two test the rule
that D2 changes), and randomly changed scenes match a fresh page in 14,300 comparisons. Drawing still
shapes only once (S3, §10) is postponed. Built in six steps (§7). Left: points for docs pages to be written (§11).

---

## 1. Goals, in This Order

1. **Always right:** a scene that was changed looks exactly like the same HTML loaded fresh.
2. **Consistent:** one rule for all elements; a mistake never draws something in a wrong place.
3. **Fast with effects:** 30 shapes with a filter, or 200 with a stroke and `blend`, at 60 fps. Still shapes belong in their own layer; the docs and the checker say so.
4. **Small:** no limit, but every step names its cost. All of it: +6.5 KB minified, +2.0 KB gzipped (89.7 / 27.4 KB today). With the settable `t`: 99.3 / 30.2 KB in total. B16 and §3.1 came later: +0.3 / +0.1 KB.

The model is kept: values are static, animated or reactive, and a stage runs a frame because of time, a change or a
motion. The faults sit where features meet: moves and pending frames, "in view" and "hidden", "changed" and "equal".

## 2. How It Was Checked

| Check | Today | Trial engine |
|---|---|---|
| **Wide fuzzer** (`fuzz_wide.html`): random changes with every attribute that changes the picture, and with the stage's `ratio` and size, compared with the same HTML loaded fresh, and that with today's engine; also in Firefox, with the graphics card, and with invalid values | 38 of 219 scenes wrong | 0 of 1,433 |
| Its smaller predecessor (`fuzz_fresh.html`) | 14 of 250 scenes wrong, all B1 | 0 of 150 |
| Fuzzers of the replaced plan (does the engine ask for its frames?) | 8 of 1,500 (one stage), 224 of 400 (two stages) | 0 of 250, 0 of 500 |
| `unit`, `render`, `frameworks`, `index` in Firefox | 516 of 516 | 514 (D2) |
| React, Vue and Tailwind pages | pass | pass (Firefox) |
| **All 100 docs and example pages** (268 stages), both engines side by side: while playing, at fixed times, after pointer moves and clicks, and after scrolling with real frames | – | no fault found in 12,668 pictures, nor in 3,392 with the graphics card; no new console messages |
| **All 1,272 controls** on these pages (695 of them sliders): to both ends, every menu entry, every button, then mixed with the pointer; 66 sliders also dragged with mouse input | – | no fault found in 85,897 pictures; no control without effect |
| Shapes with a shadow or filter at the stage's edge, compared with the same scene with room around it (`fuzz_edges.html`, B13) | 100 of 250 wrong | 21 of 750, all faint (at most 80 of 255 levels): the browser draws an outline that reaches beyond the canvas a little differently, also without any effect, and rotated letters at any position |
| 682 combinations of filter, shadow, mask, `blend`, layer transform and shape (`effects_matrix.js`) | – | none differs, except 8 at the edge that B13 corrects |
| A real graphics reset (`gpu_reset.js`, B6) | still layers stay empty, moving ones have the wrong scale | the picture comes back |
| Speed: `tests/scaling.html`; `examples/test48.html` by hand | pass; 5.1 ms per frame | pass; 1.0 ms |
| Together with the settable `t` (`make_both.js`): all pages, that plan's edge cases, 3,528 jumps into scenes with changing `hidden` | – | all pass |

The older fuzzers compare the engine with itself, so a wrong drawing order looked right to them. Both kinds are needed: the one with two
stages found a fault that the replaced plan missed (D1, waking). And a fuzzer finds only what it uses. The smaller one
knew no shadows and missed that the first version of S1 cut them off (85 of 430 combinations). The wide one never changed the `ratio` and
missed an old grid (B14); the check of the controls found it. So each new test is first run on an engine with the fault.

**Pages that differ, and why:** two show bugs of today's engine: `examples/test16.html` draws in the wrong order after a line is moved to
another group (B1), and in `examples/test18.html` the layer keeps its last `blend` when "XOR" is chosen (B11). In `docs/walkthrough.html`, the shadow of the
orb is cut at the edge once its layer is moved (B13). The others differ by faint edge
pixels or by some frames of a motion, as today's engine does against itself. That is the browser: Chrome draws a path's edge differently at another position (12 of 400 paths,
`canvas_edges.html`), and without the graphics card the same calls shade thin lines up to 29 of 255 levels differently from the third frame on
(`canvas_noise.html`), both in a plain canvas without Kilopixel. An engine broken on purpose (animations stop after 0.3 s) was noticed on 26
of the 38 docs pages. One harmless change: a stage that leaves the view stops at once instead of running the frame it had already requested,
so an unfinished intro pauses 1/60 s earlier. D9 will change the pages that use a text's `width`.

All rows are from the same last version of the trial engine, without S3. Twice, a single run of a page with the graphics card showed a small wrong spot
(`examples/test50.html`, `test56.html`), never again in 12 and 6 repeats. Chrome does that by itself with the graphics card: in step 5, 2 of 33 runs of an engine against itself had such a spot.

**Not checked:** Safari, phones, a visible browser window, and hovering with a real mouse.

**Not in the trial engine:** B15, B16, the mouse in `toLocal()` (§3.1), D7, D9, and the string comparison of L9.

## 3. Bugs

All built (step 1, B5 in step 4, B13 in step 5) except B10. "Tried": in the trial engine, its probe passes. B1, B11 and B13 also show on our own pages (§2).

| # | What happens | Fix | Tried |
|---|---|---|---|
| B1 | Removing an element changes the drawing order of the others; for layers, the order of clicks | Remove from `childList` and `layers` with `splice()`; `removeFromArray()` only where order doesn't matter | yes |
| B2 | A layer with `hidden="false"` or an expression stays invisible when the page's CSS has `[hidden] { display: none }` | `:host([hidden]) { display: block !important; }` in the layer's styles; since D10 the other way round: such a layer is hidden, and `visible` takes the expression | yes, also against `!important` |
| B3 | Font names with a word that starts with a digit (`Press Start 2P`, `Source Sans 3`) give 10 px text in the default font | Quote such names when the font string is built | yes |
| B4 | A line break before an expression gives `undefined`; `"true "` is text | Trim the value before parsing; templates keep their spaces | yes |
| B5 | A shape or group with an invalid position is drawn at the top left | D6 | yes |
| B6 | After a graphics reset, still layers stay empty and moving ones have the wrong scale | Listen to `contextrestored`, then `resize()` the layer | yes, with a real reset |
| B7 | A mistake in `pxl-on-…` gives a `SyntaxError` without the element | Catch it, name element and attribute; the old handler is gone | yes |
| B8 | Dragging with pointer capture on a stage scaled by CSS: `mouseX` 1000 instead of 500 | `readPosition()` divides by the box's scale. Rotated stages stay wrong | yes |
| B9 | A change to a removed element redraws its old layer | `disconnectedCallback()` clears `parentLayer` | yes |
| B10 | A grid far zoomed out blocks the page (labels at `zoom="0.03"`: 377 ms) | Moved (2026-12-23) to the redesign of the grid, TODO "Grid Density and Labels" | – |
| B11 | A layer whose `alpha`, `blend` or `filter` becomes invalid keeps the last valid one: the browser ignores the assignment. Loaded fresh, the same HTML shows the default | Clear the canvas's style before setting it | yes |
| B12 | A `<pxl-var>` outside every stage is calculated once and never updated, but `reference/KILOPIXEL.md` §11.8 says that reactive values work there | Correct the sentence (decided in the evaluation model plan, D13); the checker reports such a variable | a text |
| B13 | A shape with a fill **and** a stroke (or arrowheads) that is partly outside the stage: its shadow or filter is wrong near the edge, by up to 255 of 255 levels. With only a fill it is right. The part outside the layer is cut off before the effect is applied | Draw as much beyond the layer's edges as the effect reaches. Easy with S2, so it is built there | yes |
| B14 | A new `ratio` on a stage whose size is set by the page's CSS: a grid in a still layer keeps its old lines (it is drawn up to the stage's height) | A new `ratio` redraws all layers | yes |
| B15 | `<pxl-stage hidden>` stays visible and keeps running: the engine's own `display: block` for stages overrides the browser's `[hidden]` | `pxl-stage[hidden] { display: none !important; }` in the default styles; without `!important`, a page's own `display` for stages wins (the gallery pages set one). Its time then stops, and goes on when it is shown again, as out of view (D1) | on a test page |
| B16 | Before the first pointer event, `ref.<stage>.mouseX` / `mouseY` are 500 / 500: the bottom edge with `ratio="2"`, outside the stage with `ratio="3"` | They start in the middle of the stage (`width / 2`, `height / 2`) and follow a new `ratio` until the first pointer event. With `ratio="none"` the height is unknown (`NaN`): `mouseY` starts at 500, as today. When the pointer leaves, the last position stays, as today | in a copy of today's engine and of the trial engine |

### 3.1 Addition: the Mouse in `toLocal()`

Agreed 2026-12-23. `ref.<stage>.mouseX` is in stage units, a shape's `x` in the units of its group: in a rotated, zoomed
or mirrored group or layer, a shape that follows the mouse is in the wrong place (up to 613 px off), and nothing converts it.

```html
<pxl-circle x="toLocal(ref.main, 'mouseX')" y="toLocal(ref.main, 'mouseY')" r="10"></pxl-circle>
```

- **How:** `toLocal()` accepts the reader's own stage with these two names: the point (`mouseX`, `mouseY`) times the inverse global matrix of the reader's container. Every other name on a stage, and another stage, still give 0. `pxl.toLocalProperties` gets both names.
- **Tried** with simulated mouse input in a layer with a transform and in rotated, nested, skewed, mirrored and turning groups, in a copy of today's engine and of the trial engine: 0.0 px off. All tests pass (with the trial engine: except the two of D2).
- **With `follow()`**, the shape comes to rest exactly at the mouse, except in a group that keeps turning: there the target moves all the time in the group's units, and the shape stays a little behind (8.6 px at 60° per second).
- **Rejected:** converting `ref.<stage>.mouseX` by itself. Scenes also use it as a number (a color, an angle, a distance); it would change when the shape moves into a group.
- **For the docs:** it belongs on the shape itself; in a `<pxl-var>` outside the group it converts to the wrong units. It is also what dragging inside such groups needs (not tried).

## 4. Frame Loop

From the replaced plan, checked again on today's code. Its rule "in view means a visible area" is built since
`a62565e`; only L2 is left of it. Edge cases and rejected alternatives: §4 and §5 of the replaced plan (A1–A9, D1, D3–D6 there); they still hold.

**Without a decision:**

| # | What happens | Fix |
|---|---|---|
| L1 | Every move of an animated stage adds a frame loop (4 moves: 5 renders per frame) | Keep the id of the requested frame, cancel it in `disconnectedCallback()` |
| L2 | A visible stage can stay frozen after scrolling (12 of 40 tries on a slow page) | Read the newest observer entry, not the oldest |
| L3 | A reader that throws while it connects never updates again; one failing attribute stops the later ones | Catch per attribute, report, go on. A failing value is tried again when a source changes. With `t`, a failure still skips the element for the frame |
| L4 | A `toLocal()` reader misses a hidden container moved by JavaScript | A container whose transform is set from outside always asks for a frame |
| L5 | Changes inside a hidden group redraw the layer (60 redraws in 60 pointer moves) | One method `invalidateLayer()`: nothing when the layer is dirty or a container above is hidden. An animated element there still calls `wake()` |
| L6 | Keeping the DOM order is quadratic (one shape added to 5,000: 58 ms; 5,000 sources: 123 ms) | Children: one walk through the container's DOM, through HTML wrappers, not into nested groups. Shapes not upgraded yet are skipped. Sources: only cycles are sorted |
| L7 | `NaN` counts as a change in every frame | `NaN` after `NaN` is no change |
| L8 | An element moved to another stage during a motion jumps to its end | On connect in another stage, the motion's last time becomes `NaN`: it goes on from the value shown. A move within a stage loses no frame |
| L9 | Removing an element nobody reads makes every reader out of date; the same expression string set again counts as a change | Raise the registry version only for ids that are read; compare the string first |

**With a decision** (§6):

| # | What happens | Decision |
|---|---|---|
| L10 | A visible stage shows an old value calculated in a stage out of view ("price 50, total 20" instead of 100) | D1 |
| L11 | A hidden shape with `t` keeps the stage running; in a hidden group it rests | D2 |
| L12 | An animated variable in a throttled layer reaches its readers late; one in a hidden group never reaches a reader that a script adds later in another layer | D3 |
| L13 | A gradient or array that reads a `ref` counts as changed whenever its source does: a background with `ref.main.height` redraws on every pointer move; two shapes that read each other look like an endless cycle; a finished `clamp()` in a gradient redraws forever | D4 |
| L14 | Hover stays stuck when a shape leaves a resting pointer on a page at rest | D5 |

## 5. Speed of Effects

Chrome, headless with the laptop's GPU, stage 1000 px, pixel ratio 2, moving circles, the middle one of three runs (56 to 60 fps is full speed here; runs on another day differ by up to a third):

| Every shape has | Shapes | Before | With shared effects (removed) | Built (S1, S2) |
|---|---|---|---|---|
| no effect | 200 | 56 fps | 56 fps | 56 fps |
| `blur(6)` | 30 / 200 | 15 / 3 | 56 / 56 | 60 / 11 |
| fill, stroke, `blend` | 200 | 22 | 56 | 60 |
| fill, stroke, shadow | 30 / 200 | 46 / 8 | 56 / 28 | 50 / 7 |
| gradient, stroke, `dropShadow()` | 50 | 8 | 55 | 27 |
| `blur(6)`, after one with fill, stroke, `blend` | 150 | 6 | 55 | 13 |
| three with `blur(6)`, one with fill, stroke, `blend`, and so on | 100 | 4 | 33 | 18 |
| gradient, stroke, `dropShadow()`, but 49 of the 50 stand still, in one layer | 50 | 8 | 56 | 24 (with S3: 36) |
| the same, with the 49 in their own layer | 50 | 57 | 57 | 60 |

Gradients, simple shadows and any filter on the **layer** ran at full speed before.

- **S1 Clip a filter to its reach.** Without a clip, the browser filters the whole layer for each shape. The clip is the shape's box plus three times every length in the filter, plus the offset and twice the blur of the shape's shadow. No clip for `url()`, `calc()` and lengths in other units than `px` (`em`, `pt`: their size isn't known here), for masks that erase outside the shape (`source-in`, `source-out`, `destination-in`, `destination-atop`, `copy`), and for shapes without a box.
- **S2 Draw isolated shapes in batches.** Before, each one was drawn onto the scratch canvas and copied at once, and every switch cost the GPU a copy. Instead, as many of the next ones as fit are drawn side by side, each clipped to its place, then copied in drawing order. A layer without isolated shapes does no extra work.
- **Shared effects: built and removed.** The GPU needs several passes for each filter or shadow, however small the shape. So three or more shapes in a row with the same effect were filtered together, as one batch on a second canvas. In Chrome with a graphics card that is much faster with many shapes (100 blurred ones: 60 fps instead of 25). But in Firefox it halves the speed of 20 shapes with a gradient, a stroke and `dropShadow()` (20 instead of 36 fps, with graphics acceleration 17 instead of 28), and Chrome without a graphics card is slower too (30 blurred ones: 38 instead of 53). The iPhone needs it only from more than 100 shapes on (200: 52 instead of 32). Authors would have had to know a rule (same effect: next to each other in the HTML), and it cost 1.2 KB. Many shapes with the same filter belong in a layer with that filter.
- **Same picture:** apart from the browser's own differences at edges (§2), nothing differs, in the 682 combinations and in the wide fuzzer. With the graphics card and a limit of 3 of 255 levels, large blurs differ by at most 5 (`docs/filter.html`).
- **Docs:** "filter the layer, not each shape" and "still shapes in a layer of their own" (`docs/filter.html`, language §4). `blend` and masks only reach shapes of the same layer, so such scenes can't always be split.

## 6. Decisions

| # | Question | Options | Recommended |
|---|---|---|---|
| D1 | Values calculated in a stage out of view | a) document it · b) update without drawing · c) one shared frame for all stages | **Decided (2026-12-23): b.** Ids stay unique for the whole page and every element can read every other one, so the value must always be right. Only sources that another stage reads are updated; the clock and motions stay paused. Such a stage must also wake for the ids that its expressions with `t` read: without it, `ref.a.value + t` kept an old value in 2 of 500 scenes. (c) stays possible |
| D2 | Hidden shapes | a) evaluated, as today · b) they rest unless someone reads them, as in hidden groups | **Decided (2026-12-23): b.** With D1 it is one rule for shapes, groups and stages: what is hidden rests, unless something reads it. The time differs: it belongs to the stage, so it goes on for a hidden shape and stops for a stage out of view. `hidden` itself with `t` stays evaluated; motions go on. Two tests change |
| D3 | Who asks for frames for an animated source | a) its layer, as today · b) the stage's order of sources | **Decided (2026-12-23): b.** `maxfps` limits how often a layer draws, not how correct its values are: a bar that reads an angle from a layer with `maxfps="2"` shows 73 positions in 1.2 s instead of 3. The price: a throttled layer with such a source no longer sleeps between its windows (50 shapes: 8.3 instead of 0.9 ms of work per second); its drawing stays throttled |
| D4 | When a gradient or array is a change | a) always, as today · b) compare the content | **Decided (2026-12-23): b.** The picture stays the same, with less work: a gradient background that reads `ref.main.height` is drawn 0 times instead of 60 in 60 pointer moves, a finished intro in a gradient 0 instead of 60 times in 60 frames; 500 equal gradients 1.16 → 0.04 ms. Arrays with objects always count as changed: a new list with the same objects, one of them changed by a script, would look equal |
| D5 | Hover under a resting pointer | a) as today · b) one more hit test within 0.1–0.2 s after the picture changed | **Decided (2026-12-23): b.** Today it depends on the speed of the click: with simulated clicks, a button that jumps away stayed hovered in 8 of 16 cases and a closing menu in 3 of 10, in the trial engine in none. Nothing happens without a pointer on the stage; after the test the page rests again |
| D6 | A transform value that isn't a number | a) drawn at the top left, as today · b) draws nothing | **Decided (2026-12-23): b.** Polylines already do it with invalid points; all other shapes, also texts, are drawn in the corner today, which looks like `x="0"`. In a framework, a shape whose variable arrives later no longer flashes there. The checker names the cause (a typo in a `ref`, `500px`), so the docs recommend it at the start. What is inside such a group is still updated, so others can read it and it is current once the position is valid |
| D7 | On / off attributes with other values than `true` | a) `hidden` and `labels` take 1, `closed`, `pie` and `anticlockwise` don't, as today · b) every truthy value counts, for all | **Decided (2026-12-23): b.** `false`, `0` and empty values are off, everything else is on, so `closed="ref.on.value"` works with 1 and `closed="strobe(2)"` blinks as `hidden` does. Text counts as on (`"no"` too), as in HTML (`disabled="no"`) and in `hidden` today; no list of words, the checker reports them (step 6). Tried in a copy of today's engine: all tests pass |
| D8 | Still shapes (S3) | a) drawn every time, as today: authors split layers · b) one picture per layer, of the still shapes at its start · c) a picture for every shape | **Decided (2026-12-23): a for 0.1.** Two layers run at full speed today, and the checker points to them (step 6); a kept picture is the riskiest part. (b) stays possible later (§10). (c) also helps moving shapes (200 blurred ones: 61 fps in a raw canvas test), but costs more memory and needs rules for every value |
| D9 | The wrap width of a text is `width`, a rect's is `w` | a) keep · b) rename to `wrap` | **Decided (2026-12-23): b**, before 0.1. `ref.<text>.width` looks like the real width of the text, which is what canvas calls `width` (`measureText()`), but it is only where lines break; it is 0 without wrapping. Against it: CSS and other canvas libraries break lines at `width`, so people will try that first, and `w` as on a rect; the checker answers both with `wrap` (step 6). Leaves room for the real size, `ref.<text>.w` and `h` (TODO "Text: Readable Size") |
| D10 | `hidden` with a value or an expression | a) Kilopixel's own meaning, as today · b) `hidden` is plain HTML, a new attribute `visible` takes values and expressions | **Decided (2026-12-25): b.** In React 19 and Vue 3, `hidden="!ref.open.value"` and `hidden="false"` always hid: both set the browser's property, which knows only on and off. One rule is left: HTML's attributes are HTML, Kilopixel's take expressions. Konva, Fabric, PixiJS and Three.js say `visible`, too. A stage keeps only `hidden`, because none of its attributes is live |

## 7. Steps

Each step is one or more commits with build, tests and references in the same change; what the docs pages need is collected in §11. After steps 1 to 5:
`compare_pages.js`, also with `--controls`, the build before against the new one, where every difference needs a reason. After steps 3 to 5 also
`compare_builds.js --visible`; a difference beyond the spread of the rounds stops the step.

1. **Built (2026-12-23): the fuzzer, B1–B4, B6–B9, B11, B12, B14–B16 and the mouse in `toLocal()` (§3.1).** The wide fuzzer becomes a test page with fixed seeds, first with B1, B11 and B14 as known failures. It takes the attribute names from the engine and must fail for one it has no values for (today it skips it). `examples/test18.html` loses its menu entry "XOR": CSS has no such blend for a layer; `examples/test11.html` takes 500 as the middle and changes to `ref.main.height / 2` (B16). A smoke check in React and Vue removes one item from a list.
2. **Built (2026-12-23): the settable `t`** (`design/done/2026-12-20_settable_t_plan.md`). When the frame loop follows, two places meet (`make_both.js` shows them).
3. **Built (2026-12-24): L1–L9.** The two older fuzzers are a part of `tests/fuzz.html` ("At Rest"; a stage out of view is a known failure until D1), and `tests/scaling.html` times adding one shape and shuffling. For the order of sources, a test counts the comparisons of positions: the ratio of its times varies too much. Beyond §4:
   - **L3:** outside a frame, a failing value is silent and tried again in the next one; only a failure there is reported, or a correct page would warn because a variable comes further down. The message names the attribute. Setting a property or attribute never throws into the page.
   - **L6:** stage-level variables aren't sorted any more; nothing depends on their order.
   - **L9:** the parsed value is compared, not the string: the same expression is the same cached function.
   - **L5:** an element with a new expression, or a new `toLocal()` reader, asks for one frame also in a hidden container: it changes the order of evaluation, and nothing else would apply it.
   - **Found on the way:** shapes that read something and are added and removed again stayed in the stage's list of readers while nothing they read changed.
   - **Measured:** loading 3,000 still shapes 149 → 73 ms, adding and removing one of them 42 → 5 ms per frame, the order of 5,000 sources 208 → 7 ms. A frame costs at most about 0.03 ms more for 2,000 changing shapes, which is near the noise. +1.0 KB minified, +0.4 KB gzipped.
4. **Built (2026-12-25): D1–D7, D9.** One rule came out of D1 and D2: what nobody sees rests, but whoever reads it gets the right value (language §3.6). `tests/fuzz.html` ("At Rest") now also changes `hidden` with `t`, checks that a stage at rest stays at rest when it is drawn by force, and passes with a stage out of view, which was a known failure. Beyond §6:
   - **Reading from a script or handler:** the values that rest are calculated when they are read (`PxlNode.refresh()`). Without it, D2 would give a click handler old values of a hidden shape; in a hidden group, that was already so.
   - **Paused stage:** `ref.slider.value + t` ignored the slider while the stage was paused.
   - **`toLocal()` without a target** gives `undefined` instead of 0, so by D6 the shape isn't drawn until the target is there.
   - **D9** also changed a gallery picture, `examples/gallery/pictures/network.js`.
   - **Measured:** +0.002 to +0.01 ms per frame on heavy pages (test48: 0.120 and 0.130 ms, without drawing); +2.9 KB minified, +0.7 KB gzipped. `compare_builds.js --visible` measures a stage that doesn't draw when another window covers its window (it then prints 0 fps).
   - **On the iPhone** the accordion, the carousel and scrolling work (tried by hand).
5. **Built (2026-12-25): S1, S2 with B13** (`src/isolation.js`). Shared effects were built with it and removed on the same day (§5). Beyond §5:
   - **A shape that draws once and has a filter** is drawn directly, within the clip. Over the scratch canvas it is as fast in Chrome and slower in Firefox (30 with `dropShadow()`: 37 instead of 47 fps).
   - **Found on the way:** an isolated text without `direction` was drawn from left to right on a right-to-left page; it now takes its layer's direction.
   - **Checked:** `effects_matrix.js`: only the edge differs (B13); `fuzz_edges.html`: 54 to 69 of 150 scenes wrong before, now only faint differences between two scales; all pages, those with effects with every control and with the graphics card (Chrome draws the rounded corners of a turned square up to 55 levels differently at another place of a canvas, `canvas_corners.html`). Five faults put back on purpose are each caught by a new test.
   - **Firefox** (20 shapes with gradient, stroke and `dropShadow()`): 9 → 34 fps with graphics acceleration forced on, 49 → 46 without it.
   - **Without a graphics card** Chrome gains most: 30 blurred shapes 1 → 37 fps.
   - **Measured:** `examples/test48.html` by hand 5.1 → 0.9 ms per frame; a page without effects unchanged. +4.2 KB minified, +1.4 KB gzipped, with the room for shadows below.
   - **On the iPhone** (Safari 27.2; it has no shape filters): moving shapes with a stroke and a shadow: 10: 49 → 60 fps, 30: 14 → 60, 100: 5 → 60, 200: 2 → 32. A shadow was cut off at the edge of the shape's box, also before step 5: Safari cuts off a copied part of a canvas together with its shadow. The copied part now has room for it.
6. **Built (2026-12-25): the checker** reports what stayed silent (`src/check.js`; the rules: `reference/KILOPIXEL.md` §14), together with `visible` (D10). Beyond the list that stood here (shapes inside a shape, a stage's `ratio` and `t`, `random()` with `t`, milliseconds, curves, filters, text in on/off attributes, `width` on a text, variables outside a stage):
   - **More rules:** handlers that are a function or only its name, `alpha` above 1, angles in radians, `random(a, b)`, a time driver with `t` as its duration, `paused="yes"`, `hidden` with `false` or an expression.
   - **The hint on speed** speaks from 200 still shapes, or 20 with a filter or shadow. Without a graphics card, a second layer lifts 300 gradients from 19 to 60 fps, 20 shapes with a stroke and shadow from 22 to 60 and 1,000 plain ones from 27 to 60. The busiest layer on the pages has 42 still shapes, 3 of them with an effect.
   - **Fixed:** a false alarm in a stage out of view whose expression reads an element that arrives later.
   - **Checked:** all docs and example pages (one real mistake, `examples/test48.html`), about 80 correct scenes, a test for each rule.
   - **Cost:** nothing in the engine. The checker takes 132 instead of 95 ms for 3,000 shapes, in slices of 8 ms.

**Done when** all fuzzers run 2,500 scenes without a failure, every B and L has a test, the goals of §1 are measured
in a visible browser, and all docs and example pages work with every control and show no console messages (except where a page shows a mistake on
purpose: `docs/expressions.html`, "without quotes").

## 8. Rules for the Build

- **No allocation per frame.** The trial's batches and clips still allocate (`for … of`, `matchAll()`); the build uses reused arrays and the cached filter string.
- **Numbers first:** `typeof newVal === 'number'` is checked in the loop; only other types compare content.
- **The hidden check once per layer and frame.** `try` / `catch` per attribute costs nothing unless it catches.
- **Work on the order only when the DOM changes.**
- Measured for the frame loop part: at most about 0.02 ms per 2,000 shapes and frame.

## 9. Known Limits, Not Fixed

- A finished `clamp(t * 100, 0, 300)` and a `floor(time('s'))` clock keep running 60 almost empty frames per second. `tween()` comes to rest; the docs recommend it for intros.
- Many moving shapes with a filter, or with a stroke and a shadow, stay below 60 fps (in Chrome 100 blurred ones 25). The layer's filter is the answer.
- Still shapes in a layer with a moving one are drawn in every frame (D8): use two layers.
- A layer hidden with CSS is still drawn: use `hidden`.
- A closed panel with its own animated variable, read only inside it, still runs frames, but without redraws.
- Two visible stages that read each other can be one frame apart (D1 c).
- `pxl._readIds` never shrinks: pages that generate ids without end grow it slowly.
- Firefox cuts off a `drop-shadow()`, or a shadow together with a filter, of what lies outside a canvas, also on a plain canvas (`firefox_edge.html`): two tests of the stage's edge fail there.
- Shapes with filters in Safari: TODO "Shape Filters in Safari".

## 10. Later: Draw Still Shapes Once (S3)

Postponed until after 0.1 (D8). To pick up when scenes stay slow although their still shapes have their own layer, or can't have one.

- **Idea:** the shapes of a layer before the first one that changed, in drawing order, are kept as one picture and copied instead of drawn. Authors need not know about layers.
- **Gain:** 49 still shapes with effects and a moving one in one layer: 36 fps instead of 24 with S1 and S2 alone; two layers reach 57 without it (§5). JavaScript for 300 plain still shapes: 1.7 → 0.3 ms per frame. Shapes in front of a moving one gain nothing.
- **Cost:** +1.7 KB minified, +0.5 KB gzipped, and one more canvas for each layer that uses it (2000 × 1125 pixels: about 9 MB).
- **When:** taken after a few draws without a change there, and only when drawing those shapes costs more than a copy (in the trial: from about 15 plain shapes, or one with a filter).
- **Risk:** a forgotten reason to drop the picture leaves an old one on screen, and every new feature has to think of it. Every change must name its element; one that doesn't (a new shape, another order, a resize, a font, a new `ratio`) drops the picture. What a built-in `draw()` reads besides its own values needs care: the stage's height (grid; the trial first forgot it), the pixel ratio, fonts. A custom shape whose `draw()` reads more than `this.values`, against the rule in §12 of the language reference, keeps its old picture, as in a still layer today.
- **State:** it runs in the trial engine (`make_engine.js` without `NO_S3`; `EAGER=1` takes the picture at once). No fault was left in 2,101 random scenes with 26,490 reused pictures, nor on any page or control. It needs one test per reason that drops the picture.

## 11. Docs to Write

What the public pages (`docs/`) don't say yet. Each step adds its lines; written page by page after step 4, before 0.1. The facts are in `reference/KILOPIXEL.md` (the sections named here).

| Page | What | From |
|---|---|---|
| Layer (to be written) | which shapes get a layer of their own: still ones beside moving ones, because a layer redraws all its shapes; one filter on the layer instead of one on each shape (short on the Filter page) | step 5 |
| Layer (to be written) | an invalid `alpha`, `blend` or `filter` gives the default | step 1 |
| Layer (to be written) | `maxfps` limits the drawing, not the values that others read, and what that costs; a gradient or list with the same content redraws nothing | step 4 |
| Group (to be written) | `visible`: what rests and what goes on (short on the Visibility page) | step 4 |
| Events (to be written) | hover is corrected within 0.2 s when a shape leaves a resting pointer | step 4 |
| Events (to be written) | a handler that doesn't compile is logged with element, attribute and source; dragging inside transformed groups with `toLocal(ref.main, 'mouseX')` (done on the Mapping page); `ref.main.t` in handlers | steps 1, 2 |
| Variables (to be written) | what a `<pxl-var>` outside every stage does | step 1 |
