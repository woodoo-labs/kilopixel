# Groups Drawn as One (the Effects of a Shape on `<pxl-group>`)

- **Status**: ✅ **Implemented** (2026-12-27, D1–D7 as proposed; the Group page is left)
- **Size**: feature
- **Related**: `design/2026-12-11_canvas_containers_docs_plan.md` (the Group page), `design/done/2026-11-01_isolated_shape_compositing_plan.md`, `design/ideas/2026-09-29_pxl-clip_element_plan.md`, TODO "Shape Filters in Safari"
- **Prototype**: `design/prototypes/2026-12-26_group_effects/` (`group_effects.html`: a patch on today's engine; `batches.html`: §5; `others.html`: §3)

A group can move its shapes together, but not fade them together. One rule: **a group has the same effects as a shape, and they
apply to all its shapes together, as if they were one shape.** So a plain group only moves its shapes, and a group with an effect
becomes one picture. Layers stay the different ones: each has a canvas of its own, and the browser applies its effects with CSS.
A `mask` on a group also makes it possible to cut a picture with several shapes.
**Built** with D1–D7 as proposed (§7, and "Built" at the end). **Next**: the Group page.

---

## 1. Problem

- **A button or tooltip can't fade.** `alpha` on each shape shows the shapes through each other. A layer of its own can fade, but it has no `pxl-on-click` or `isHovered`, can't be nested and can't lie between two shapes.
- **One shadow around several shapes** needs a layer, too: on each shape, it also falls onto the neighbors.
- **Several shapes can't cut a picture together:** `destination-in` on each circle leaves only the part where all circles overlap.
- **Layers can't replace groups.** 100 layers instead of 100 groups, all moving: about 22 instead of 60 fps, and 232 instead of 2 MB of canvases (pixel ratio 1). About half of the groups in `docs/` and `examples/` are inside another group.

## 2. Proposal

```html
<pxl-group id="tip" x="500" y="200" alpha="ease(ref.btn.isHovered ? 1 : 0)">
  <pxl-rect …></pxl-rect>
  <pxl-text …></pxl-text>
</pxl-group>
```

| Attribute | Shape | Group | Layer |
|---|---|---|---|
| `alpha`, `blend`, `filter` | ✓ | **new** | ✓ (CSS) |
| `mask` | ✓ | **new** | – |
| `shadowcolor`, `shadowblur`, `shadowx`, `shadowy` | ✓ | **new** | – |
| `fill`, `stroke` and other styles | ✓ | – | – |
| Mixes with | what is below in its layer | what is below in its layer | all layers below and the page |
| When it changes | its layer is redrawn | its layer is redrawn | nothing is redrawn |

- **Defaults and values** are those of a shape. Nothing is inherited: a shape inside applies its own effects first, then the group applies its effects to the finished picture. A shadow follows the outline of all shapes, not a box around them.
- **No styles for the shapes inside** (as in SVG): that would be a second rule, inheritance, with exceptions (`r`, `size`).
- **No `maxfps`:** a group has no canvas that is kept, so it can't be redrawn separately.
- **No filter for what is behind a group** (`backdrop-filter` in CSS): that is a different feature.

## 3. `blend` and `mask` on the Shapes Inside

**For authors, two sentences: "A plain group only moves its shapes. A group with an effect becomes one picture."** A shape inside
can't mix with what is below a finished picture, so the rest follows:

- **`blend` in a plain group mixes with everything below, as today (D2);** in a group with an effect, only with the shapes of the group.
- **`mask` always cuts only its own group (D3).** Otherwise a mask meant for a picture in a group also erases the background of the layer. No page has a mask in a group. The price: a mask alone in a plain group cuts nothing around it; `mask` on that group does.
- **An effect counts as soon as it is set,** whatever its value. With "while `alpha` is below 1", as in CSS and SVG, the colors would jump when a fade ends at 1.

**Not "every group is one picture", although that is even simpler:** a group often only turns or moves a single shape (44 of 287
groups in `docs/` and `examples/` contain exactly one), and `blend` on it would do nothing. It would also change
`examples/test48.html` and `examples/test55.html` (14 shapes).

What others do, compared by their pixels (`others.html`, 2026-12-27):

| | Plain group | Group with `alpha` 0.5 |
|---|---|---|
| SVG, Paper.js, LeaferJS | mixes with the background | one picture |
| CSS | mixes; with `transform` one picture | one picture |
| Konva, PixiJS, EaselJS | mixes with the background | each shape fades alone; Konva has a switch, `isolated` |
| Fabric | one picture | one picture |

D2 is the rule of SVG: opacity, filters, blending and masks isolate a group, 2D transforms must not
([Compositing and Blending](https://www.w3.org/TR/compositing-1/), 3.3). D3 is how the mask features of Paper.js, LeaferJS and PixiJS work: they
leave the background alone. Only the raw canvas mode `destination-out` cuts through a plain group there.

## 4. Groups Against Layers

A layer keeps its picture, so fading it costs almost nothing; it needs memory, and moving its content redraws it. Milliseconds
per frame, pixel ratio 2 (16.7 ms = 60 fps):

| Scene | Groups | Layers |
|---|---|---|
| 1 to 10 cards fade | 1.3–3.4 | 0.5–1.7 |
| 30 cards fade | 17–33 | 17–23 |
| 30 cards fade and turn | 20–36 | 33–45 |
| 1 group as large as the stage fades | 2.5–10.5 | 0.4–0.8 |
| Canvas memory for 30 | 18 MB | 280 MB |

For the docs: moved, clicked, faded or cut together: a group. Faded as a whole stage, or redrawn separately: a layer.

## 5. Cost

**Without an effect: nothing measurable.** A frame with 200 groups takes as long as today (1.5 to 3 ms, depending on how warm the laptop is); asking them all costs 0.02 to 0.03 ms.
With an effect: one canvas per nesting depth, as large as the layer's (9 MB for a stage 1000 px wide at pixel ratio 2), created on first use.

Frames per second, all groups turning, drawn one by one as in the prototype. Laptop: built-in GPU, pixel ratio 2, ranges over several
runs, because it slows down when it is warm. iPhone: Safari 27.2, pixel ratio 3, one run:

| Groups of 3 shapes | no effect | `alpha` | `blend` | `filter` (shadow) | `shadowcolor` |
|---|---|---|---|---|---|
| 10, laptop | 60 | 59–61 | 59–60 | 30–61 | 38–41 |
| 30, laptop | 58–61 | 21–61 | 34–51 | 11–35 | 25–29 |
| 100, laptop | 22–61 | 9–28 | 16–22 | 5–12 | 5–10 |
| 10, iPhone | 60 | 54 | 56 | not drawn | 43 |
| 30, iPhone | 59 | 21 | 19 | not drawn | 16 |
| 100, iPhone | 61 | 4 | 4 | not drawn | 4 |

Every change between drawing onto the second canvas and copying from it costs the GPU a copy of the whole canvas. Isolated shapes
avoid that with batches (`reference/ENGINE.md` §6.2). The same for groups with `alpha` in plain canvas code (`batches.html`), three rounds:

| Groups | one by one, laptop | batch, laptop | one by one, iPhone | batch, iPhone |
|---|---|---|---|---|
| 30 | 21, 23, 57 | 49, 50, 60 | 7, 7, 7 | 60, 61, 61 |
| 100 | 9, 10, 10 | 15, 17, 20 | 2, 2, 2 | 60, 60, 60 |

## 6. How It Is Built

- **A group with effects is an isolated shape with several shapes in it.** `applyBlendState()`, `applyEffectState()`, the reach of shadows and filters, `clipReach()` and `measureCopyBox()` already exist for shapes; they move to where groups can use them, too.
- **`Group`** (`src/elements/group.js`): the eight `defaults`; `needsOwnCanvas()`: an effect acts, or a shape or group directly inside has a `mask`, or an effect is set and something inside has a `blend`, also through plain groups. `setValue()` remembers which effects are set, because an effect that isn't set has its default value, too. Setting or removing one redraws the layer also when the value stays the same.
- **The painted box:** the union of the shapes' device boxes with the reach of their shadows and filters, the whole canvas where a box isn't known (grid, some custom shapes). The filter is clipped to the box plus its reach; without that, 30 shadows run at 9 instead of 35 fps.
- **The copied part has room for the shadow** (`measureCopyBox()`): Safari cuts a shadow off where the copied part ends. Without the room it was cut off on the iPhone, with it the shadow is complete there (Safari 27.2, 2026-12-27).
- **The canvas has an origin:** the box may start outside the stage, because a shadow or blur can reach in. `pxl.isolation.render()` then adds the origin when it draws onto a group canvas. The prototype doesn't do this yet.
- **Batches (D4):** groups without another own canvas inside join the layer's batches; nested ones are drawn one by one. To be measured on the iPhone when built: groups with effects inside each other, and isolated shapes in a group with an effect.
- **Text** without `direction` takes the layer's computed one, as on the scratch canvas.
- **Scene checker:** groups with effects count as costly; a hint for a `mask` that is alone in its group.

Estimate: 120 to 170 lines, 1 to 2 KB minified.

## 7. Decisions

Decided 2026-12-27, all as proposed.

| # | Decision | Options | Decided |
|---|---|---|---|
| D1 | Which attributes | only `alpha` / the three a layer has / **all effects of a shape** | all: one rule without exceptions, and the engine can use what it has for shapes |
| D2 | `blend` inside a group | always only in the group / only while an effect acts, as in CSS / **only in the group as soon as an effect is set** | the last: plain groups change nothing, and no fade ends with a jump (§3) |
| D3 | `mask` inside a group | on the layer, as today / **always only in its own group** | its own group: a mask never erases the background by accident |
| D4 | Batches | later / **in the first version** | in the first version: on the iPhone, 30 groups need them to be smooth (7 against 60 fps, §5) |
| D5 | `filter` in Safari | wait for the decision on shape filters / **the same as shapes** | the same: Safari ignores it (seen on the iPhone), with the warning that shapes give; `shadowcolor` is drawn there |
| D6 | Clicks on a faded or cut group | off at `alpha="0"` / **unchanged** | unchanged, as for shapes: `visible` or `pointer-events` turns them off |
| D7 | When | after 0.1 / **before the Group page** | before: the page is written once |

## 8. Edge Cases

- `alpha` below 0 counts as 0, above 1 as 1; `NaN`, unknown `blend` words and filters do what they do on a shape.
- **Masks that erase around them** (`destination-in`, `copy`, …) also erase when the group paints nothing: at `alpha="0"`, outside the stage, without shapes. With `visible="false"` they don't. Today an isolated shape (fill and stroke) outside the stage doesn't erase, a shape with only a fill does; to be fixed in `pxl.Isolation.render()`.
- A group partly or fully outside the stage whose shadow reaches in; a group larger than the stage; a grid inside.
- Isolated shapes inside a group with an effect; groups with effects three levels deep; a nested group with a shadow.
- A shape that fails while drawing doesn't leave the group canvas in a wrong state.
- `visible="false"` and elements added or removed while the group fades; two stages of different sizes.

## 9. Tests

- **Same pixels** (`tests/render.html`): a group around one shape against the shape with the same effect, for all effects and some pairs. The prototype differs by at most 2 of 255 in ten cases, turned and zoomed; a blurred shadow around a circle by up to 7, which a copied picture does for shapes as well.
- **No jump:** `blend` and `mask` inside a group at `alpha` 1 and 0.999. **Plain groups:** `blend` inside gives the same picture as without the group.
- **Shadows as in Safari:** in Chrome, with a clip around every copy; the first version of the prototype fails this, the current one passes.
- **Random scenes** (`tests/fuzz.html`): nested groups with effects against a slow reference without boxes and batches.
- `tools/compare.html`, old engine against new: no page may change. Then Firefox, and `tests/all.html` on the iPhone.

## 10. Docs

`reference/KILOPIXEL.md` §4 and §6.3, `reference/ENGINE.md` §6; the pages on filter (its callout "Groups Do Not Support Filters" goes), shadow, blend and mask
each get a sentence on groups; the Group page gets the rule, the choice between group and layer (§4), and cutting a picture with several shapes. That was the main
use of the parked `<pxl-clip>`; what stays open there is a cut hit area.

Open, to decide with the Group page: how the pages on effects sort them, today "Layer Level" and "Shape Level". Idea: "On Each Shape" and
"On a Group or Layer", because an effect on a group and on a layer usually looks the same.

## Built (2026-12-27)

- **Batches on every level**, not only for groups without another canvas inside (§6): each level of nesting has one scratch canvas, and its batches serve all groups of that level. 40 groups with isolated shapes inside need as many changes between canvases as one.
- **The shared part** of shapes and groups is a class of its own, `pxl.EffectNode` (`src/elements/effects.js`); `needsOwnCanvas()` became `needsIsolation()`, as on shapes. Almost 5 KB minified instead of 1 to 2: the levels, boxes that reach outside the stage, and what Safari needs.
- **Checked against a slow painter** without boxes and batches (`tests/fuzz.html`): more than 1000 random scenes with up to five levels. It found that an isolated text without content didn't erase with a mask that erases.
- **Also fixed:** the isolated shape outside the stage (§8); a `filter` that isn't a text (`filter="5"`, a `ref` without a value) made a shape disappear for one frame, and on a layer it stopped the first frame of the whole stage. It is ignored now.
- **Known, not fixed** (`test.known()`): a shape drawn directly that has nothing to paint (a circle with `r="0"`, a text that is empty or not yet revealed) erases nothing with such a mask, so the whole picture shows for a moment before a growing circle uncovers it.
- **Found on the iPhone** (Safari 27.2) by the random scenes, 24 of 1395 looked different. Fixed: a translucent picture with a shadow and a filter was opaque (the clip for the filter, which Safari doesn't need); a neighbour on the scratch canvas showed its shadow in a copied part; a mask that erases left out the shadow of what lies outside the stage; `font="monospace"` changed its font in a group with an effect. The first two were older and concerned isolated shapes, too. The tests now copy pictures like Safari in every browser (`copyLikeSafari()`).
- **Still different in Safari:** the third one inside another group with an effect; the smoothed edge of a rectangle with a gradient (one row of pixels); the shadow of a very thin line, which Safari itself draws as a block.
- **Also found:** a ring with an inner radius larger than its outer one was cut off when isolated, in every browser.
- **Speed:** 300 plain nested groups take as long as before. Laptop, pixel ratio 2, everything turning: 100 groups with `alpha` 60 fps, 30 with a shadow 51, 100 with an isolated shape inside 53, 100 with `alpha` in `alpha` 59. iPhone, pixel ratio 3: 60 fps in all eleven cases, also 100 groups with `alpha` in `alpha`, 100 with an isolated shape inside and 30 with three levels.
