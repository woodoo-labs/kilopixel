# Kilopixel — Engine Internals

How the engine works: source files, classes, compiler, reactivity, the frame, drawing, matrices, hit testing and events, build. What the elements and attributes mean for authors: `reference/KILOPIXEL.md` (section numbers "§N" there are "language §N" here). Code rules (namespace, `_` ownership, zero allocations per frame, no defensive fallbacks): `src/CLAUDE.md`. Why something was decided, and the measurements: the plans, linked as "Design: …".

---

## 1. Source Files

Build order (`files` in `build.js`):

| # | File | Contents |
|---|---|---|
| 1 | `src/engine.js` | `pxl` namespace, `pxl.scope` (empty; filled by compiler.js, gradient.js and compositing.js), the anchor tables, generic helpers (`pxl.describe()` names an element in warnings; `pxl.TRANSFORM_DEFAULTS`, spread into the defaults of layers, groups and shapes, `pxl.EFFECT_DEFAULTS` into those of groups and shapes), attribute compilation bridge, property accessors |
| 2 | `src/reactivity.js` | registry and versions (`pxl.nodes`, `pxl.markChanged`, `pxl.wakeReaders`, …), `pxl.UpdateScheduler`: the update phase of one stage (`stage.scheduler`) |
| 3 | `src/matrix.js` | `pxl.Matrix` (Float64Array affine matrices, written in place), `pxl.toLocal` |
| 4 | `src/compiler.js` | Math, color and utility scope entries, `pxl.scopeKeys()`, time drivers, `parseAttributeValue`, `compileExpression`, templates |
| 5 | `src/motion.js` | `follow()`, `spring()`, `ease()`: `pxl.moveTo()` and the step of each; `tween()`, `curve()`, `pxl.CURVES` (§4.6) |
| 6 | `src/gradient.js` | `pxl.parseStops`, the scope entries `linear()`, `radial()`, `conic()`, `pxl.resolveRadius`, `pxl.GradientSlot` (the CanvasGradient of a shape's fill or stroke) |
| 7 | `src/compositing.js` | canvas state: `pxl.hasTransform`, `pxl.applyTransformState`, `pxl.clipRect`, `pxl.clipPolygon`, `pxl.applyBlendState`, `pxl.applyEffectState`, `pxl.ERASING_MASKS`, `pxl.scaleResponsiveFilter`, `pxl.hasCanvasFilter`, `pxl.checkCanvasFilter`; the filter scope entries |
| 8 | `src/isolation.js` | `pxl.Isolation`: the scratch canvases of isolated shapes and groups, batches; `pxl.filterReach` (§6.2) |
| 9 | `src/handlers.js` | `pxl-on-*` handlers: `pxl.HANDLER_EVENTS`, `pxl.createHandlers`, `pxl.handlerRef` and its assignment rules, `pxl.compileHandler` |
| 10 | `src/interaction.js` | `pxl.InteractionEngine`: hit testing, states, DOM events, cursor |
| 11 | `src/monitor.js` | `pxl.perf`: the 1-second timer that calls `Stage.publishMetrics()`; `pxl.roundMs()` |
| 12 | `src/elements/stage.js` | `pxl._frame`, `pxl.stages` (every connected stage), default styles, `pxl.Stage` |
| 13 | `src/elements/node.js` | `pxl.PxlNode` |
| 14 | `src/elements/layer.js` | `pxl.Layer` |
| 15 | `src/elements/effects.js` | `pxl.EffectNode`: what shapes and groups share: effects and how far they reach, hover state, handlers |
| 16 | `src/elements/group.js` | `pxl.Group`: its children, when it is drawn as one picture (§6.2) |
| 17 | `src/elements/shape.js` | arrowhead constants and helpers, line dash helper; `pxl.Shape`: style, gradients (two `pxl.GradientSlot`s), isolation, hit box, arrowheads; `pxl.defineShape()` |
| 18 | `src/elements/shapes/arc.js` | `pxl.arcEndRadians`, `pxl.arcSpan`; `pxl.ArcShape`: the shared base of circle and ellipse, no tag |
| 19–25 | `src/elements/shapes/*.js` | circle, ellipse, rect, line, polyline (with `pxl.parsePointsIntoArray`), text, grid |
| 26 | `src/elements/variable.js` | `pxl.Variable` |

```
HTMLElement
├── Stage (pxl-stage)        the root, not a PxlNode
└── PxlNode
    ├── Layer, Variable
    └── EffectNode           alpha, blend, mask, filter, shadow; pxl-on-*
        ├── Group
        └── Shape
            ├── ArcShape → Circle, Ellipse
            └── Rect, Line, Polyline, Text, Grid
```

**Namespace:** classes are expressions on `pxl` (`pxl.Line = class Line extends pxl.Shape`): `class pxl.Line` isn't valid JavaScript, and a declaration would be a page global (a user script with the same name fails; a global `Text` would hide the DOM's `Text`). The class keeps its readable name (`pxl.Line.name === 'Line'`). Custom shapes extend `pxl.Shape` like the built-in ones. Design: `design/done/2026-10-17_bundle_scope_plan.md`.

## 2. `PxlNode` (`src/elements/node.js`)

Base of layers, groups, shapes and variables.

**State**

- `static defaults`: per class, read-only, extended by spreading (`{ ...pxl.Shape.defaults, r: 0 }`). The constructor copies them into `expressions` and `values`; `pxl.resolveEmptyAttribute` reads them for bare and removed attributes (language §3.5).
- `expressions`: per name the compiled function or the static value. `values`: the current values, read by drawing and by `ref.<id>` (`pxl.nodes[id]` is this object). Hidden (non-enumerable) properties on it: `$node` (the element), getters `tx` / `ty` (the local matrix translation). The element field `assigningRef` (also on the stage): what `ref.<id>` returns in handlers (§8.7), `null` until first used.
- Key lists: `animatedAttributeKeys` (use `t`, evaluated every frame), `reactiveAttributeKeys` (read `ref.*`, evaluated when a source changed). `isAnimated` = animated keys exist.
- Reactivity (§4): `registeredId` (the id in `pxl.nodes`, or `null`), `changeVersion`, `_seenVersion`, `sourceIds`, `hasToLocal`, `_evaluatedFrame`; written by the stage's scheduler: `listedIn`, `orderStage` (the stage whose order holds the element, or `null`; a stage, not a flag, §4.3).
- `stage`: the element's stage, on every node: set first in `connectedCallback()` (properties set before the upgrade may already ask it for a frame), cleared last in `disconnectedCallback()`, `null` outside a stage. The scheduler compares it (§4.3), layers and stage-level variables register with it, custom shapes read `this.stage.unit`. `Variable` keeps "stage-level" in a field of its own, `_isStageLevel`, decided on connect and reset on disconnect.
- `parentLayer` (`closest('pxl-layer')`; a layer is its own), `parentContainer` (closest group or layer above), `childList` (layers and groups; `null` for shapes and variables, an own field so walks don't search the prototype chain).
- Matrices (§7.2), `_failedFrame` (§5.5), `_cssStyle` (computed style, created on first use), filter cache, error dedup fields.

**Methods**

- `attributeChangedCallback()`: `id` → registry (§4.1); `pxl-on-*` → `setHandler()` (§8.7); everything else → `setValue(name, value)`.
- `setValue(name, value)`, the one path for attributes and properties: unchanged value → nothing (`Object.is()`, so also `NaN` after `NaN`); a function → warn once (`pxl.warnFunctionValue`); a string or `null` → `pxl.compileAttribute()`, which returns `false` when the result is the current one (the same expression string is the same cached function) → nothing; anything else → `pxl.storeValue()`. Then `valueChanged(name)`: `isAnimated`, local matrix dirty for transform keys (`pxl.isSpatialKey`; a container then always asks for a frame, because `toLocal()` depends on it also when nothing is redrawn), `pxl.markChanged()`, `invalidateLayer()` for a key where `affectsPixels()` is true, otherwise `compositingChanged()` (only a layer does something there, §5.3), and `parentLayer.wake()` for an animated element (§5.2).
- `invalidateLayer()`: `parentLayer.invalidate()`, unless a container above is hidden: showing it redraws the layer (§5.4).
- `affectsPixels(key)`: whether a changed value changes the layer's pixels. Default: `true`, except while the element is hidden (`isHidden()`; only `hidden` and `visible` themselves count then). A layer: not for `alpha`, `blend`, `filter` (CSS on its canvas) and `maxfps` (when it draws, not what). A variable: never (its readers redraw their own layers).
- `connectedCallback()`: `stage`, properties set before the upgrade (`_pendingProperties`, §4.5), `parentLayer` / `parentContainer`, `registerChild()` on the container (once per connect, no `includes()` check: that made inserting n children quadratic), `_lastParentMatrixVersion = -1` (a new parent may have the old one's version), `pxl.changeMotionClock()` in another stage than before (§4.6), reactive attributes evaluated (`evaluateReactive()`: their refs and `toLocal()` need the element in the DOM), `collectSources()`, a new order for a `toLocal()` reader, `pxl.registerNode()` for an `id`, `_isRegistered = true`.
- `disconnectedCallback()`: registry entry removed (only if it points to this element), `registeredId` cleared, a new order if it was a node, `pxl._changeCounter` raised if a reader list holds it (or the scheduler may skip the pass that drops it), `unregisterChild()`, `stage.interaction.releaseElement()` (§8.5), and `stage` and `parentLayer` cleared last (the scheduler drops the element in its next pass; a later change redraws no layer). A layer unregisters from the stage, a stage-level variable from the stage's list, before calling it; a layer registers after the base class's connect.
- `evaluateAnimations(t)`: while animated, first `parentLayer.markAnimated()` (the keep-alive, §5.2; before evaluating, so an element whose evaluation fails keeps the frames coming and an error that depends on `t` recovers). Returns at once if it already ran in this frame (`_evaluatedFrame`: a source evaluated in part 1, §4.3). Then evaluates the animated keys, stores changed values, marks the local matrix dirty for transform keys, `pxl.markChanged()` if a value changed, and calls `invalidateLayer()` only if a changed value `affectsPixels()` (and the layer isn't dirty already), otherwise `compositingChanged()` if any value changed.
- `collectSources()`, `isOutOfDate()`, `evaluateReactive()` (returns whether a value changed), `evaluateNew(key)` (a value just set), `updateReactive()`, `updateAsSource(t)`: §4.2, §4.3. `evaluationFailed(key, error)`: §5.5.
- `reportError(error, key)`: with a key, only this value failed and the message names it. Warns once per distinct message, at most 3 times per element (the third says more are hidden; browser messages may contain changing values). The same error object again returns at once (a cached gradient error allocates nothing).

## 3. Compiler (`src/compiler.js`)

`pxl.compileAttribute()` sends a name in the class's `static templateAttributes` (`[]` on `pxl.PxlNode`, `['text']` on `pxl.Text`) to `pxl.parseTemplate()` (below), every other value to `pxl.parseAttributeValue()`, which implements the rest of language §3.1 (`pxl.CSS_HSL_REGEX`, `pxl.CSS_COLOR_FUNCTION_REGEX` for the CSS colors kept as text). Code goes to `pxl.compileExpression(str)`:

1. **Cache:** `pxl.staticCache` (functions of static expressions, `null` for a string that failed) and `pxl.animationCache` (functions), Maps keyed by the source string, at most `pxl.COMPILE_CACHE_LIMIT` (2,000) entries each; `pxl.cacheExpression()` drops the oldest (insertion order). A framework that rebuilds strings every render would grow them without end; elements keep their functions.
2. **`pxl.splitStringLiterals()`** splits once into code and string literals (`'…'`, `"…"`, the text of `` `…` ``; code inside `${…}` is code). Steps 3–7 read and rewrite code only. Regex literals and comments aren't recognized.
3. **CSS percentages:** `50%` before `,` or `)` → `'50%'` (a quoted CSS color in a gradient stays as written).
4. **Time:** `pxl.timeDriverRegex` finds `t` (not after a `.`) or a driver call; `toLocal(` sets `usesToLocal` (and `pxl.checkToLocalProperties` warns once about unknown literal property names).
5. **`pxl.rewriteExpression(str, isHandler)`** (shared with handlers): `ref.a.b` → `ref.a?.b`, not in handlers (§8.7); `toLocal(` → `pxl.toLocal(this, `.
6. **Motion:** `pxl.numberMotionCalls()` gives each call its number, `spring(` → `pxl.spring(0, ` (§4.6).
7. **Sources:** every `ref.<id>` → `sourceIds` (the ids, each once); new ids go to `pxl._readIds` (`pxl.addReadIds()`, §4.3).
8. **Return:** without the word `return` in the code, wrapped in `return …;`.

Animated or reactive (time, refs or motion), one outer function per distinct string, shared by every element using it:

```javascript
const fn = new Function('scope', 'ref', `
  const { PI, sin, cos, ... } = scope;   // pxl.scopeKeys()
  let t;
  const _d = new Date();
  const loop = (d) => (t % d) / d;       // pxl.timeDrivers, from pxl.drivers
  return function(_t) { t = _t; <code> };
`)(pxl.scope, pxl.nodes);
```

`pxl.scope` is created in `engine.js` and filled by `compiler.js` (Math, colors, utilities), `gradient.js` (gradients) and `compositing.js` (filters). `pxl.scopeKeys()` lists its names once, at the first compile: every file that adds names loads before the first `customElements.define()`, which may already compile (a stage upgraded while the bundle runs compiles its `ratio`). `tests/unit.html` checks that every name is visible in static and animated expressions and in handlers.

Fields of the function: `isTimeDependent`, `sourceIds` (empty without refs), `usesToLocal`, `isMotion`. It is called by `evaluateExpression(key, t)` of the element (`this` = the element, for `toLocal`). Static expressions: compiled once, the function cached and run by `pxl.evaluateStatic()` each time the string is parsed, so every element gets its own result (`random()`); an `undefined` result keeps the source string. A string that doesn't compile or throws when evaluated warns once (`pxl.rejectExpression()`), is cached as `null` and used as text. `pxl.scope` is a whitelist (`Object.create(null)`), so polyfills can't leak in.

**Templates** (`pxl.parseTemplate(str)`): the value is scanned by the engine, not wrapped in backticks, so the text gets only three of JavaScript's escapes: `\n` becomes a newline character, `\\` a backslash and `\${` a literal `${`; any other backslash and backticks stay as written; a code part runs from `${` to its matching `}` (`pxl.findTemplateEnd()` skips quoted strings with their escapes and nested template literals). Without a code part the result is the text itself. Otherwise one source is generated and compiled with `pxl.compileExpression()`, so caching, rewrites, flags and warnings are those of any expression: `const _p0 = (code); if (_p0 === undefined || _p0 === null || _p0 !== _p0) return null;` per part, then `return "text" + _p0 + "text" …;` with the text as JSON string literals, which `pxl.splitStringLiterals()` skips as quoted text. A static template is evaluated once; `null` makes `Text.layout()` draw nothing. An unclosed or empty `${` warns and keeps the value as written; a part that doesn't compile does the same (`compileExpression()` warns and returns the source, which `parseTemplate()` recognizes). Design: `design/done/2026-11-27_text_template_plan.md`.

## 4. Reactivity (`src/reactivity.js`)

### 4.1 Registry

- `pxl.nodes`: `{ id: values }` without a prototype (`Object.create(null)`: `UpdateScheduler.buildOrder()` looks up every read id, and an inherited `constructor` would be taken for an element), the `ref` object of every compiled expression (handlers: `pxl.handlerRef`, §8.7). `pxl.registerNode(element, id)` (on connect, or a new id) stores the entry, sets `registeredId` and marks the element changed, so readers written before it pick it up in the next update phase. An entry of another element is overwritten after a warning, once per id (`pxl._duplicateIds`). `pxl.unregisterNode(id)` (removal, or a changed id) deletes it and raises `pxl._registryVersion`: every reader is out of date once, and readers of that id read `undefined`.
- `id` is observed: once registered (`_isRegistered`, set at the end of `connectedCallback()`), a changed id moves the entry (`pxl.renameNode()`: the old entry is removed only if it points to this element). Frameworks such as Angular and Alpine set `id` after insertion; during an upgrade the attributes arrive before `connectedCallback()`, which registers the id itself.

### 4.2 Classification

`pxl.compileAttribute(element, name, value)` (bare / removed values resolved first by `pxl.resolveEmptyAttribute`):

| Result | Storage | Evaluated |
|---|---|---|
| static value | `pxl.storeValue()`: `values[name]`, removed from both key lists | never again |
| function with `isTimeDependent` | `animatedAttributeKeys` | every frame (`evaluateAnimations`) |
| function without `t` (it reads ids or has a motion call) | `reactiveAttributeKeys`, evaluated at once if connected | in the update phase, when a source changed (§4.3) or while it moves (§4.6) |

- A function set or removed calls `pxl.expressionsChanged()`: `collectSources()` (connected elements) and, for an element that is in an order, uses `toLocal()`, is a container or is read by others, a new order (`pxl._orderVersion`).
- `collectSources()` collects `sourceIds` (the ids the reactive values read) and `hasToLocal` (any expression uses `toLocal()`), and puts an element with reactive values or `toLocal()` into its stage's reader list (`stage.scheduler.addReader()`). The ids of all its expressions, also those with `t`, go to the scheduler's `_idsRead` (`addIds()`): a playing stage evaluates values with `t` in every frame anyway, but a paused one, or one out of view, wakes only for a change.
- **Equal values:** a new value counts as a change unless `pxl.isSameValue()` finds it equal: also `NaN` after `NaN`, and gradients (`pxl.isSameGradient()`) and lists by content. A list with objects always counts as changed: a script may have changed one of them, and the old list holds the same object. Numbers are compared in the loops of `evaluateReactive()` and `evaluateAnimations()` before the call.
- Granularity is the element: any change of `ref.<id>` makes every reader of any of its values out of date (unchanged results stop there).

### 4.3 Versions and the Update Phase

Design: `design/done/2026-11-20_evaluation_model_plan.md` (option B, §10, §11).

- **A change evaluates no reader.** `pxl.markChanged(element)` (from `valueChanged()`, `evaluateAnimations()`, `evaluateReactive()`, interaction states, the stage's pointer, size and monitor values, `Polyline.setPoints()`) acts only for an element that someone reads (`pxl.isRead()`: its `registeredId` is in `pxl._readIds`, the ids every compiled expression names, filled by `pxl.addReadIds()`, never shrinking). It raises `pxl._changeCounter` into the element's `changeVersion` and calls `pxl.wakeReaders(id)`: `requestRender()` on every stage whose scheduler reads the id (`readsId()`, its `_idsRead`). The other way round, a new reader wakes the stage of what it reads (`pxl.wakeSource()`, from `addReadIds()` and `addIds()`), and so does an element that connects with an id that is read (`pxl.registerNode()`): its values may have rested. The running stage requests nothing: its update phase is still to come; an idle page with readers stays idle while the monitor publishes values nobody reads.
- **Out of date** (`isOutOfDate()`): `hasToLocal`, or a value on its way (`_isMoving`, §4.6), or `pxl._registryVersion` (raised when an element that someone reads leaves the registry), or a source's `changeVersion` newer than the reader's `_seenVersion` (the counter at its last evaluation; one flat loop over `sourceIds`, about 20 ns per reader that is up to date).
- **The update phase** (`Stage.runFrame()`, §5.2), run by the stage's `pxl.UpdateScheduler` (`stage.scheduler`, created in the stage's constructor like `stage.interaction`). The elements' `stage`, `listedIn` and `orderStage` hold the stage, not the scheduler. On disconnect `scheduler.reset()` clears the order, so a stage inserted again builds it anew. A stage clears `orderStage` only where it holds its own stage (`leaveOrder()`): an element moved to another stage is still in the old stage's order until that stage rebuilds, which an out-of-view stage never does, and the new stage takes it into its order meanwhile:
  1. **Sources in order** (`evaluateSources(t)`: `buildOrder()` if needed, then `evaluateOrder()`): `updateAsSource(t)` on every node of the stage's order: `evaluateAnimations(t)`, then `updateReactive()` if out of date. Nodes: elements of this stage that others read and that have expressions, every `toLocal()` reader, and the containers with expressions above a `toLocal()` reader and above its target. They are evaluated also when hidden. `_evaluatedFrame` makes the walk skip their values with `t`; a failure sets `_failedFrame`, so both phases skip the element (a group with its children).
  2. **The walk:** stage-level variables, then `layer.update(t)` for layers with `isDirty || hasAnimatedContent` (on a paused stage `isDirty` only, because `t` stands still, unless something that is read changed: `scheduler.hasNews()`): every other expression with `t`. It passes by what is hidden (§5.4).
  3. **Readers nobody reads** (`updateReaders()`): `updateReactive()` for each reader that isn't a node and is out of date. Skipped entirely when `pxl._changeCounter` hasn't moved since the last pass (`_checkedCounter`, `hasNews()`) and nothing moves (`_hadMotion`). A reader with motion and `t` that the walk doesn't reach (`isSkipped()`: hidden itself or inside a hidden container): `updateHidden(t)` first (§4.6). The pass drops elements that left the stage or are no longer readers (`stage`, `listedIn`): removing an element touches no list. The readers read only sources that are already current, so their order doesn't matter.
- **The order** (`buildOrder()`): rebuilt only when `pxl._orderVersion` changed (a read element connects, leaves, gets an id or new expressions; a new read id; a `toLocal()` reader connects; a container's expressions change). An element with a new expression, or a `toLocal()` reader that connects, asks for the frame that builds it: in a hidden container nothing else does. Edges come from `sourceIds` of both key lists (`orderSources()`), for `toLocal()` also the containers above both elements; self-edges, sources without expressions and sources in another stage's order are left out (read as they are). Kahn's algorithm; what is left over is in a cycle or reads one and goes to the end (`_cycleStart`), sorted by DOM position, because the values of a cycle depend on its order. Allocates, but only when rebuilt.
- **Cycles without `t`:** after the first pass, the nodes from `_cycleStart` on are evaluated again (`evaluateReactive()`) in rounds while a value changes, at most `pxl.MAX_CYCLE_ROUNDS` (100), then `pxl.CYCLE_MESSAGE` through `reportError()` of the first. A cycle that settles or converges keeps its values; no recursion, and the rounds request no frame. Cycles with `t` are evaluated once per frame in their order: a member reading a later one gets its previous value.
- **An element that reads itself** sees its own new values in the same frame: `updateReactive()` evaluates once more when a value changed and `readsItself()`.
- **Timing:** a reactive value is updated in the next update phase, not inside `setAttribute()`; the frame on screen is the same. JavaScript that reads a derived value right after a change sees the old one.
- **Out of view** (or without a size yet, `Stage.isUnseen()`) a stage draws nothing and its clock stands still, but it takes frames for changes: `_frameCallback()` calls `updateUnseen()` when another stage reads one of its sources (`scheduler.isReadOutside()`), which runs part 1 only, at the clock where it stands. Motions stay where they are and go on in the first frame in view.
- **Reading from JavaScript** (`PxlNode.refresh()`, called by the properties, by `ref` in handlers and by `Polyline.points`): values with `t` of an element that `isSkipped()`, and everything in a stage out of view, are evaluated at that moment, outside a frame (`frameTime` is `NaN`, so motions don't move on). `_evaluatedFrame` is reset, so that a frame that is running, or a second read, evaluates them again. Where nothing rests, it costs a few comparisons. Design: `design/done/2026-12-22_engine_hardening_plan.md`, D1, D2.
- **Errors:** `updateReactive()` catches the reader's own error (`reportError()`), sets `_seenVersion` (tried again when a source changes); the element that changed isn't blamed, other readers update.

### 4.4 `toLocal` Reactivity

A `toLocal()` result depends on the matrices of the containers above both elements, which no version tracks. So every `toLocal()` reader (reactive or with `t`) is a node of its stage's order, with edges to the target and to the containers with expressions above both, and is evaluated in every frame that runs (`isOutOfDate()` returns true for `hasToLocal`). `setLocalMatrixDirty()` only sets the flag; matrices are read lazily (§7.2). A target in another stage is read as it is: its frame doesn't move with this one. Design: `design/done/2026-10-26_tolocal_fix_plan.md` (the matrix math), evaluation plan §10.4.

### 4.5 Properties

Language §3.7 is the contract. Mechanics (design: `design/done/2026-10-30_framework_compatibility_plan.md` §24):

- `pxl.defineAccessors(Class)`: a getter / setter per observed attribute on the class prototype, the first time an instance is created (`pxl._accessorClasses`), so custom shapes get them. Skipped: hyphenated names, and names the prototype already has (`id`, `hidden` native; `Polyline`'s `points` has its own). Setter → `setValue(name, value === undefined ? null : value)`; for a template attribute a string goes to `pxl.setLiteral()` instead (below).
- Values set before the upgrade are own properties hiding the accessors: the constructor reads `Object.keys(this)` before adding any field, and `pxl.takeOwnProperties()` takes them out as `[name, value, …]`; `connectedCallback()` sets them again (`pxl.setPendingProperties()`), after the attributes. An element upgraded without being connected gets them on insertion.
- A template attribute's accessor (`Text.text`) stores a string with `pxl.setLiteral()` (`pxl.storeValue()` and `valueChanged()`, never parsed); other values take `setValue()`. `Polyline.points` → `setPoints()` (§6.5). Stage `ratio`, `alwaysrender`, `paused`: setters `reflectAttribute()`, getters return the parsed ratio, `isAlwaysRender()` and `values.paused`. Stage `t`: §5.7.
- Costs measured with `design/prototypes/2026-10-30_framework_compatibility/w3_property_costs.html`.

### 4.6 Motion (`src/motion.js`)

Design: `design/done/2026-10-01_tween_animation_plan.md`. `motion.js` computes values; it asks for no frames. The element, the scheduler and the stage only know that something is still moving.

- **State:** compiled functions are shared, so the state of each call is a slot of the element: `_motions[key][number]`, created on first use. `evaluateMotion()` sets `pxl._motionElement` and `pxl._motionSlots` for the call (expressions never evaluate other expressions). A slot is a `Float64Array`, and the steps read the time step and the target from it: numbers in object fields or passed between functions would allocate. `dropMotion(key)` removes the slots when the attribute gets a value without motion.
- **`pxl.moveTo()`** holds what the functions share: the first value, the time step, a new target. `followStep()`, `springStep()` and `easeStep()` add the formulas. The spring is solved exactly for the time step, so it doesn't depend on the frame rate and is stable after any gap. At rest: within `pxl.MOTION_REST` (1/1000) of the distance of the move, so that it fits `alpha` and `x`.
- **`pxl.tween()`** has no target, so it doesn't go through `moveTo()`; it shares the slot, `waitForFrame()` and `passTime()`. `curve()` has no state: an ordinary function in `pxl.scope`, not numbered by the compiler.
- **Time:** `Stage.frameTime` is the `t` of the frame being drawn, `NaN` outside a frame. Time passes only between two frames of a move, so a move starts at 0 also after an idle stage, whose clock jumps by up to 0.25 s (§5.1), and for a string set between frames. A second evaluation in a frame (cycles, an element reading itself) and a `t` that goes back change nothing. An element that connects in another stage than before (`_motionStage`) follows another clock: `pxl.changeMotionClock()` clears the last time of its slots, so its moves go on from the values shown.
- **The first value:** until an element's first frame, every value is a first value, and a `tween()` is 0 (while a page is parsed, a reader connects before a variable further down). The slot counts as running until that frame has evaluated it.
- **Frames:** a slot that is still running sets `pxl._isMotionRunning`. For a reactive expression the element is then `_isMoving` (out of date in the next frame, in its usual place in the update phase), and `scheduler.keepMoving()` sets `hasMotion`: `Stage.nextFrameTime()` returns `t`, and `updateReaders()` doesn't skip its pass. An expression that throws ends `_isMoving`: it is tried again when a source changes.
- **With `t`** (`hasTimedMotion`), the walk evaluates the expression in every frame. What is hidden, which the walk passes by (§5.4), `updateReaders()` gives to `updateHidden()` instead: while it is on its way (`_isTimedMoving`) or when a source changed, and then it rests. So such an element is in the reader list and its `sourceIds` include these expressions. `scheduler.needsReaderPass` is set while one moves, also a visible one, which may be hidden in the next frame. A new expression counts as on its way, so its first value is taken also while hidden.
- **Cost:** about 0.3 µs per moving value and frame, with the same 12 bytes as any animated number; nothing at rest.

## 5. The Frame

### 5.1 Requests

`Stage.requestRender()` schedules one `requestAnimationFrame` (not while one is pending or `render()` runs; out of view, or before the first size, the frame only updates what other stages read, §4.3: a change during a frame, such as a pointer reader or a handler at its start, is drawn in that frame, and `render()` decides about the next one, §5.2). `disconnectedCallback()` cancels it (`_frameRequest`): a stage moved in the page connects again at once and asks for a frame of its own. Callers: `pxl.wakeReaders()` (§4.3), `Layer.invalidate()` (sets `isDirty`; a hidden layer whose canvas is already empty returns early), `Layer.wake()`, a container whose transform was set, an element that changes the order of the sources (§4.3), a value that failed outside a frame (§5.5), the keep-alive at the end of `render()` and its sleep timer (§5.6), `Variable.valueChanged()`, pointer events, `compositingChanged()`, resize, font arrival (`invalidateLayers()`).

`isDirty` means only "pixels out of date": a layer redraws in a frame only when something in it changed. A `floor(t)` clock redraws once per second, a finished `clamp(t * 100, 0, 300)` stops redrawing; gradients and lists are compared by content (§4.2). Frames still run while anything is animated, so the clock notices the next second. Design: `design/done/2026-11-20_evaluation_model_plan.md` (step 2).

**The stage clock** (`stage.js`; design: `design/done/2026-12-04_stage_clock_plan.md`): `_clock` (seconds) is the `t` of every draw, and each stage has its own; a moved stage keeps it. `render(t = this._clock)`: a draw without an argument (a frame, the draw `resize()` makes) uses the clock; tests and hand drawing may pass any `t`, and no draw changes the clock. Only `_frameCallback(now)` advances it, and only setting `t` moves it elsewhere (§5.7).

- **A frame adds** `min(gap, _plannedWait + max(pxl.MAX_CLOCK_GAP, min(2 * _lastSlowness, pxl.MAX_SLOW_FRAME)))`, with `pxl.MAX_CLOCK_GAP` 0.25 s and `pxl.MAX_SLOW_FRAME` 1 s.
- `gap`: the time since `_lastFrameTime`, the latest rAF timestamp, never negative. It is -1 before the first frame, when the stage comes into view and after a pause or a jump, so that the next frame adds 0.
- `_plannedWait`: the wait of the sleep timer the last `render()` set (§5.6), 0 when it set none (also after disconnect).
- `_lastSlowness`: how much the previous gap exceeded its planned wait. After a slow gap the next may count up to twice as much, so a steady slow rate (browsers throttle windows to 1 fps) keeps full speed, while a pause after normal frames counts 0.25 s, and one after a slow frame at most 1 s.
- **Pauses:** coming into view is the only one it is told about (`observeVisibility()`): a stage below the fold draws a frame on load, and without that a short `tween()` would start half finished when it is scrolled to. A hidden tab, removal and a laptop asleep show only as a gap.
- **`paused`** (`values.paused`, from the attribute): `_frameCallback` adds nothing, so frames for changes draw at the stopped clock, and motion (which advances by `frameTime`) waits. Design: `design/done/2026-12-17_stage_paused_plan.md`.

### 5.2 `Stage.render(t)` (`t` in seconds)

```
pxl._frame++                                  per-frame state is stored as the frame it belongs to (no resets)
first frame after a publish: layer.beginFrameAfterPublish() on every layer (§10)
_isRendering = true
in try / finally (_isRendering = false whatever happens):
interaction.process()                         pointer first: mark the stage's pointer values changed, hit test against
                                              the last update (the picture on screen), hover states and events;
                                              their readers update in this update phase and are drawn (§8.4)
a new time was set → t = jump()               also by one of these handlers (§5.7)
runFrame(t):
  sort layers by DOM position (if _isOrderDirty)
  UPDATE PHASE (§4.3)
  1 scheduler.evaluateSources(t): buildOrder() if pxl._orderVersion changed; the sources in their order, then cycle rounds
  2 stage-level <pxl-var>: update(t); layers with isDirty || hasAnimatedContent (paused: isDirty,
    or something that is read changed), if isInWindow(t) (maxfps, §5.6):
    layer.update(t)                           timed while the layer is read (§10)
      collect children in DOM order (if _isOrderDirty)
      evaluateAnimations(t)                   unless it rests (§5.4); marks the layer if animated; error → _failedFrame,
                                              reportError
      unless failed or hidden: child.update(t)   group: collect, evaluate (error: skip subtree), unless hidden its
                                              children; shape and variable: evaluate. Groups and shapes that rest: nothing.
                                              Animated ones call markAnimated(); a changed value that
                                              affectsPixels() calls invalidateLayer(): isDirty. Sources evaluated
                                              in part 1 are skipped (_evaluatedFrame)
      hasAnimatedContent = marked in this frame
  3 scheduler.updateReaders(): readers nobody reads, if out of date (skipped when no read element changed)
  DRAW PHASE, layers where needsRender(t):    (isDirty || _isCompositingDirty) && isInWindow(t) (isDirty also
    layer.render(u, t)                        catches a reader of part 3 evaluated after this layer's update);
                                              returns whether the draw counts for fps, timed while read (§10)
      dirty, not updated in this frame → update(t) first: a part-3 reader changed a layer the walk didn't visit
                                              (_updatedFrame), or showed something in it or the layer (contentShown())
      failed this frame → return (keeps its pixels and stays dirty)
      drawCanvas(u): write CSS opacity / mix-blend-mode / filter if changed (cleared first: an invalid value gives the default); _isCompositingDirty = false
      not dirty → return: the CSS-only path (§5.3)
      isDirty = false; clearRect
      hidden, or not pxl.isPlaced() (§6.1) → canvas empty, return
      save; scale(u, u); applyTransformState if hasTransform(); children render(ctx, u); restore
nextFrameTime(t)                              the keep-alive: t for a motion, an animated source (hasAnimatedSource, whatever
                                              layer it is in), an animated stage-level variable or a layer with
  → requestRender(), or the sleep timer       hasAnimatedContent or still dirty (a failed update keeps its request);
                                              a throttled layer's next window (§5.6); Infinity: no frame. Or earlier:
                                              interaction.timeToHitTest() (§8.4)
perf counters (hit testing included); _perfDrawnFrames if a layer's draw counted
```

- **`hasAnimatedContent`** is recomputed in every update of the layer, never counted: elements come and go and switch between static and animated, and each such change already invalidates the layer (or calls `wake()`), so the next walk finds it. `wake()` is for an animated value that changes no pixels: a variable made animated with `setAttribute()`, or `hidden` with `t`.
- Static layers cost nothing per frame, and a layer with animated content costs only its update when nothing changed. Design: `design/done/2026-11-12_two_phase_frame_plan.md` (evaluation before drawing: readers drawn before their targets see this frame's values).

### 5.3 CSS-Only Fast Path

A layer's `alpha`, `blend` and `filter` don't `affectsPixels()`: when only they change, animated or from outside (`valueChanged()`, `evaluateReactive()`), the layer gets `compositingChanged()` (sets `_isCompositingDirty`, asks for a frame) instead of `invalidate()`, writes only its canvas CSS and keeps its pixels. Any other change in the same frame still redraws. Design: two-phase plan §7.1, framework plan §29.

### 5.4 Hidden Subtrees

An element is hidden (`isHidden()`) with the attribute `hidden` or when `visible` is off. `hidden` is never compiled: `attributeChangedCallback()` stores whether the attribute is there.

What is hidden rests (language §3.6): the walk passes by a hidden shape, group or layer (`isResting()`) and what is inside, unless `visible` follows `t` and `hidden` isn't set. So values that follow `t` stay as they are (also in a `<pxl-var>` inside) and ask for no frames, unless others read them: sources in the order are evaluated wherever they are (§4.3, part 1), and an animated one asks for every frame itself (`hasAnimatedSource`). Values that follow refs keep updating (part 3), and so does motion with `t` until it arrives (§4.6). Shown again, they are evaluated in the same frame: by the walk, or, when a reader in part 3 shows them after the walk, by the update `Layer.render()` runs first for a dirty layer not updated in this frame (the walk skipped it, or `contentShown()` says so; what was evaluated already is skipped); values others read are current already, so evaluating late changes nothing another element sees. What changes in something hidden doesn't redraw the layer (`affectsPixels()`, `invalidateLayer()`). Stage-level variables aren't affected. Design: `design/done/2026-11-07_safe_shape_render_plan.md` §5.1.

### 5.5 Errors

Nothing that throws breaks the frame (design: `design/done/2026-11-07_safe_shape_render_plan.md`):

- **A reactive value** is caught alone (`evaluateReactive()`, `evaluateNew()`): it keeps its last value, and the other values of the element go on. `evaluationFailed()` decides what follows. In a frame, it is reported and tried again when something it reads changes. Outside a frame (the element connects, an attribute or property is set), what it reads may still be missing, such as a variable further down the page or data that a framework sets next: nothing is reported, and `_seenVersion = -1` makes the next frame try again. So nothing throws into the page's own code.
- **A value with `t`** that fails skips its element for the frame. Shape: `update()` catches it (`_failedFrame`: the draw phase skips it). Group, layer, variable: skipped with the children in both phases; a layer keeps its pixels and its request, a variable its value. A source that fails in part 1 is skipped in both phases.
- **Drawing:** a shape's `render()` catches the error; the canvas state is always restored.
- Handler errors: §8.7.

### 5.6 Throttled Layers (`maxfps`)

Design: `design/done/2026-11-12_layer_throttling_plan.md` §3.

- **The gate**, `Layer.isInWindow(t)`: decided once per layer and frame (`_windowFrame`, `_isWindowOpen`). The stage asks it in part 2 for the layers the walk visits and through `needsRender(t)`: a layer that a part-3 reader makes dirty after part 2 skipped it gets the same answer. It is asked only for a layer with work, so the window advances only in frames in which the layer works. `pxl.isFrameLimit()` tells whether a value limits (`0`, negative, `NaN`, `Infinity` and text don't); without a limit the gate returns `true` at once, and so it does on a paused stage, whose clock stands still: a window would never come, so a change draws at once.
- **Timing:** the next window is `_lastWindow + 1 / maxfps`, open from `pxl.WINDOW_TOLERANCE` (2 ms) before it (rAF jitter: without it, 30 on a 60 Hz screen drops to 20). An open window moves `_lastWindow` on by one interval, not to `t` (30 on 60 Hz stays 30), or to `t` when `t` is more than one interval past the window (after a pause, so the next frame isn't open at once again). The interval comes from the current value, so a changed or animated `maxfps` acts in the next frame and still throttles. `_lastWindow` is clamped to `t` when frames go back in time (rendered by hand). `_isWindowForced` opens the next window whatever the time; set on connect and in `resize()` (the canvas is empty).
- **Outside its window** the layer skips its update and its draw and keeps `isDirty`, `_isCompositingDirty` and `hasAnimatedContent`. Sources in the order (part 1) and readers in part 3 are evaluated anyway, as in a hidden layer (§5.4). `maxfps` doesn't `affectsPixels()`: setting it takes the CSS-only path (§5.3).
- **Sleeping:** `Layer.nextFrameTime(t)` returns `Infinity` without work, `t` unless throttled (or forced), otherwise its next window; `Stage.nextFrameTime(t)` the earliest of its layers (`t` for an animated stage-level variable, and for a value with `t` that someone reads: a throttled layer that holds one doesn't sleep, only its drawing is throttled). `render()` asks for the rAF when the wait is at most two frames (`pxl.SLEEP_MARGIN`, 1/60 s), otherwise sets `_sleepTimer` to one margin before the window; `_wakeCallback` calls `requestRender()`. Every `render()` clears the timer before deciding, `disconnectedCallback()` clears it; pointer events and changes still ask for frames meanwhile, and a late timer costs one frame. On a paused stage `Layer.nextFrameTime(t)` is `t` for a change (`isDirty`, `_isCompositingDirty`), otherwise `Infinity`, and `Stage.nextFrameTime(t)` ignores motion and animated stage-level variables: nothing animated asks for frames; pausing clears `_sleepTimer`.

### 5.7 Setting the Time

Design: `design/done/2026-12-20_settable_t_plan.md`. The setter of `Stage.t` keeps the time (`_newTime`, `_hasNewTime`) and draws: `resize()` while the stage has no size, otherwise `render()`. In a running frame, or before the stage is registered, it only keeps it: that frame, or the first draw, applies it.

- **`Stage.jump()`:** `scheduler.replay()`, then the clock and `frameTime` at the new time, and `forceDraw()` on every layer, which updates and draws it also outside its `maxfps` window and on a paused stage.
- **`UpdateScheduler.replay(from, to, isRestart)`** brings along what has a memory: elements with motion (`usesMotion()`), and nodes with `t` that read themselves or are in a cycle. Without any it returns at once. Everything else depends only on the current time, and the frame evaluates it.
- **From the start** (`isRestart`: the time goes back, or the stage hasn't drawn since the page was loaded): `restartMotion()` clears the slots, `restartValues()` gives the values that add up their defaults, and the steps begin at 0.
- **A step** (`step(t)`) is a frame without drawing and without handlers: its own `pxl._frame` and `frameTime`, the sources in their order, then the elements with motion. A motion with `t` that is hidden goes on only until it arrives (§5.4), so the containers above one whose `visible` isn't static are evaluated in each step, too (`_hiders`; those in the order already are).
- **Length of the steps:** the last `pxl.REPLAY_SECONDS` (5) at 60 per second, the time before in `pxl.REPLAY_COARSE_STEPS` (100). A motion to a fixed target is exact in a step of any size (§4.6); one to a moving target needs small steps, and its past fades within these seconds.
- **While the page is parsed** (`document.readyState` is `loading`) `_hasNewTime` stays set, so every draw jumps again from 0 and includes the elements that arrived meanwhile.
- **Cost:** a frame without a jump checks flags; reading a decimal field in every frame would allocate. A jump counts as one frame in the stage's metrics, with its full time.

## 6. Drawing

### 6.1 `Shape.render(ctx, u)`

Skips what `isDrawn()` (`node.js`) rules out: a failed or hidden shape, and one with a transform value that isn't a number (`pxl.isPlaced()`, `compositing.js`: the canvas would ignore the transform and draw at the top left; groups and layers do the same for everything inside); `needsIsolation()` → `pxl.isolation.render()` (§6.2); otherwise `ctx.save()`, `pxl.applyTransformState()` (steps in language §2, each skipped at its default; with a `filter` `clipFilter()` instead: a clip in device pixels, §6.2, then the global matrix), `pxl.applyBlendState()` (alpha multiplied, mask or blend), `pxl.applyEffectState()` (`resolveFilter()` (before it, `pxl.checkCanvasFilter()` asks the context's prototype once per page whether it has `filter`, and warns if not), shadow only with `shadowcolor`, `none` / `transparent` reset it; canvas shadows and filters ignore the canvas transform, so their lengths are scaled by `u` × the layer's `dpr`), `draw(ctx)`, `ctx.restore()` in `finally`. Every shape draws in its own canvas state, so a custom shape can't leak state. Custom shapes override `draw()`, not `update()` or `render()`. A plain group applies only `applyTransformState()`, and only around its children when a transform isn't at its default (`pxl.hasTransform()`, the same tests); one that is drawn as one picture goes through `pxl.isolation.render()` (§6.2). A layer always scales by `u` first (below).

**Logical units:** everything inside a layer draws in the units of the HTML. `Layer.render()` scales its context by `u` once, so transforms, paths, line widths, dashes, gradients and font sizes are written as the attributes say, and nothing that `draw()` measures depends on the stage size; `drawItem()` (§6.2) and the hit test set the global matrix × `u` instead. `u` reaches `Shape.render()` only for what ignores the canvas transform, which the engine scales before `draw()`: shadows and `ctx.filter` (`u` × `dpr`, above). Pixel access ignores it too (`getImageData()`): a shape that reads or writes pixels uses `this.stage.unit`. `draw()` gets no time: time-dependent values are evaluated in `update()`, so a hit test sees what is drawn. Design: `design/done/2026-11-20_custom_shapes_plan.md` §5.3, §5.4.

**Defining a shape:** `pxl.defineShape(tag, Class)` (`shape.js`), for the built-in shapes and custom shapes alike. It warns once per class at define time: a `defaults` key with capitals (HTML lowercases attribute names), a key of `pxl.Shape.defaults` missing (without the spread the matrix is `NaN`), no `draw()`, no own `getBoundingBox()` (the base method returns an empty box silently; `needsExactHitTest()` then skips the box check). A key named like an engine field of every shape (`values`, `expressions`, `stage`, `handlers`, listed in `defineShape()`) or an own lowercase method of `pxl.Shape`, `pxl.EffectNode` or `pxl.PxlNode` is refused with `console.error`, and the tag isn't defined: its accessor on the class prototype would take the name over (`values` and `expressions` make the constructor throw). `tests/index.html` finds the lowercase fields of a new shape, so a new one fails there until it is listed. A tag that is already defined (a script loaded twice) gets a warning instead of the browser's `NotSupportedError`. Then `pxl.hideShapeTag()` and `customElements.define()`. `setBoundingBox(left, top, right, bottom)` writes `boundingBox` and returns it (the built-ins use it too); `paint(ctx, 'fill' | 'stroke')` returns the attribute as a canvas style through `createGradient()` (§6.3). The Star and the Gauge of the docs (`docs/js/shapes/`) are loaded as a second script by the test pages too. Design: `design/done/2026-11-20_custom_shapes_plan.md` §4, §5.5, §5.7.

- `applyStyle(ctx, startTrim = 0)`: `hasFill()` → `fillStyle` (gradient slot 0), `fill()`; `isStroked()` (stroke not none / transparent and `strokewidth > 0`) → `applyStrokeState()`, `stroke()`. `startTrim`: the arrow shapes pass the length their start head cuts off (§6.4).
- `applyStrokeState(ctx, startTrim = 0)`: `strokeStyle` (slot 1), `lineWidth`, caps, joins, miter limit, `applyLineDash()`. Every stroke goes through it (also text's `strokeText`): stroke state is set before stroking and never reset.
- `applyLineDash(ctx, startTrim = 0)`: the pattern as written (`setLineDash()` copies it); one number through the reused `_singleDash`; solid, or any other value, → `pxl._emptyDash`. `lineDashOffset` = `dashoffset` + `startTrim`. `pxl.hasLineDash()`: not null, `'none'` or `'0'`.
- `resolveFilter(filter, scale)` (layers, groups and shapes): an array joined with spaces, any other value as text (a number becomes a filter that the browser ignores), then `pxl.scaleResponsiveFilter()` multiplies every number before `px` by the scale (exponent notation included: JavaScript prints values near 0 as `1.2e-15`); cached per (string, scale). The scale is `u` for a layer's CSS `filter` (CSS pixels) and `u` × `dpr` for a shape's `ctx.filter` (bitmap pixels).

### 6.2 Isolation

An item, a shape or a group, that must combine with what is below it as one picture is drawn onto a scratch canvas first. Design: `design/done/2026-11-01_isolated_shape_compositing_plan.md`, groups: `design/done/2026-12-26_group_effects_plan.md`.

- **Shapes:** `needsIsolation()` = `alpha` between 0 and 1 (exclusive) and `hasArrowheads()` (read first: an opaque shape pays one comparison; design: `design/done/2026-11-16_negative_sweep_arrowheads_plan.md` §2.2), or a mask in `pxl.ERASING_MASKS` (the canvas erases only where something is drawn, and a circle with `r="0"` or an empty text draws nothing; an empty scratch canvas erases), or `hasCompositingState()` (`mask`, `blend`, `filter`, or a visible `shadowcolor`; not `alpha`) and `drawsMoreThanOnce()`. `hasArrowheads()`: `arrowstart` exists, the shape is stroked and a size (`pxl.arrowSize()` of the values) is above 0; circle and ellipse add `isOpenArc()` (no pie, chord or ring; `drawArc()` asks the same), the polyline `closed` false. Path shapes: `fillsAndStrokesOrHasArrows()` (fill and stroke, or `hasArrowheads()`); text: fill and stroke, a wrap `width`, or a line break in `text`; grid: `major > 0` or fill and stroke; the base class (custom shapes): `true`.
- **Groups:** `needsIsolation()` = `alpha` below 1, `hasCompositingState()`, a `mask` on a direct child (it cuts only its own group), or an effect that is set, whatever its value, and `hasBlendInside()` (a `blend` on a child, also through plain groups). The names of the effects that are set are in `_setEffects`: `setValue()` sees every attribute and property, also one that equals the default and changes no value, and tells the layer when the set changes. `isTransparent()` (`alpha` 0 and no erasing mask): `render()` draws nothing and only measures, which lays out the texts for the hit test.
- **`pxl.isolation`** (`pxl.Isolation`, `src/isolation.js`): the level whose items go onto the layer, with one scratch canvas. A canvas only grows, to the largest layer canvas it served or the largest box. `Layer.drawCanvas()` calls `startLayer()` before its shapes, the `render()` of a shape or group calls `pxl.isolation.render(item, ctx, u)` instead of drawing. Hit testing doesn't isolate.
- **Levels:** while the content of a group is drawn (`drawInside()`), `pxl.isolation` is the next level, with a canvas of its own, for the isolated items inside. One canvas for each level of nesting, created on first use. `originX`, `originY`: where the layer's top left corner lies on the group's picture, for copies (`render()`) and for the clip and matrix of a shape with a filter that is drawn directly (`clipFilter()`). Boxes are clamped to `layerCanvas`, not to the canvas drawn on, which can be larger.
- **Batches** (`startBatch()`): every change between drawing onto the scratch canvas and copying from it costs the GPU a copy of the whole canvas. So the first item of a layer collects all of them in drawing order (`collectIsolated()` of layer, group and shape; `isDrawn()` leaves out what isn't drawn; what is inside an isolated group isn't in the list, but in that of the next level, which holds the items of all groups of its level: one batch there serves many groups), and as many of the next ones as fit are drawn side by side in rows (`findPlace()`), each out of the reach of the others' shadows (`pxl._shadowReach`): Safari copies a part of a canvas as the whole canvas behind a clip, so what lies too close beside the part would show its shadow in it. Items with the same shadow need no gap. Each is copied when its turn comes; `item.scratchPlace` holds its place, its device box (width 0: nothing of it can be seen, -1: it failed) and the number of its batch, which is unique across the levels (`pxl._batchCount`). A new batch clears all that the last one used. A shape that isn't in the list (a custom shape's `draw()` changed others meanwhile) is drawn alone.
- **One item** (`drawItem()`): `Layer.prepareShape()` (false: nothing to draw; text lays out there, so its box is current), then `measureDeviceBox()`: `getHitBox()` padded by `hitPadding()`, the four corners through the global matrix × `u` × `layer.dpr` (unrolled, no allocation), rounded outwards with one more device pixel; empty or `NaN` → nothing. `clampDeviceBox()` limits it to the canvas plus what its shadow and filter and those of the groups around it reach (`reachOfGroups()`), because a part outside the canvas can still paint into it (`fuzz_edges.html` in `design/prototypes/2026-12-22_engine_hardening/`). `hasBoxBeforeDraw()` false (a shape without its own box, `needsExactHitTest()`; the grid, whose box is the visible area computed in `draw()`) → the whole canvas and that reach. A group collects the boxes of the shapes inside, each with its own effects, in `pxl._groupBox` (`extendGroupBox()`); one box that isn't known makes the group's unknown. `measureCopyBox()` adds the room that is copied with it: what the shape's shadow paints inside the canvas, because Safari cuts a shadow off where the copied part ends. With a shadow and one of `pxl.ERASING_MASKS` that is larger than the whole canvas: otherwise Safari leaves out the shadow of what lies outside it (still so inside a group with an effect, whose picture has another size). Drawn within a clip of the first box, with the global matrix × `u` × `layer.dpr` shifted to its place (the same pixels as the transform chain to 1 / 255). The clip is a polygon with a fifth point (`pxl.clipPolygon()`), because Safari draws the stroke of an open arc outside a rectangular one; where `mayStrokeArc()` is false (text, grid) it is a plain rectangle (`pxl.clipRect()`), because Safari smooths letters differently in a polygon.
- **Onto the layer** (`render()`): `drawImage()` of that part with an identity transform, after `applyBlendState()` and `applyEffectState()`. Shadows and filters ignore the transform, so sizes match the direct path; a bitmap's shadow blurs its soft edge slightly differently (up to 16 / 255). Masks that erase outside the drawn image (`destination-in`, `copy`, …) still erase the whole layer: the canvas treats the area outside the image as transparent. When nothing of the item can be seen there is no image, so `render()` erases by itself (`clearRect()`, within the clip of a group around it).
- **Reach:** `pxl.filterReach()` is three times every `px` length of the filter, -1 where it can't know (`url()`, `calc()`, other units); cached per filter string (`reachOfFilter()`). `reachOfShadow()`: the larger offset plus one and a half times the blur. Without a clip the browser filters the whole layer for each shape, so both ways clip to the box plus the reach (`clipReach()`): `pxl.isolation.render()`, and `Shape.clipFilter()` for a shape that is drawn directly. No clip where the reach isn't known, for `pxl.ERASING_MASKS`, directly without a box, and on a canvas that ignores filters (`pxl.hasCanvasFilter()`): Safari draws a translucent picture with a shadow opaque behind it.
- **The page's settings:** a scratch canvas isn't in the document, so it inherits nothing. A text without `direction` takes its layer's computed one there. Safari chooses the font for `monospace` by the page's language, so the canvas gets it by name (`pxl.MONOSPACE`).

Design: `design/done/2026-11-26_isolation_box_plan.md`; batches, the reach, and why shapes don't share a filter: `design/done/2026-12-22_engine_hardening_plan.md` §5.

### 6.3 Gradients

`Shape.createGradient(ctx, value, slot)` returns values that aren't descriptors (`isGradient: true`) unchanged, `null` included; that test comes first, since almost every fill and stroke is a color. A descriptor goes to the shape's `pxl.GradientSlot` (`src/gradient.js`; `_gradients[0]` fill, `[1]` stroke, created in the constructor): `resolve(ctx, descriptor, box, strokewidth)` reuses the `CanvasGradient` while the descriptor object, the four box values and `strokewidth` match its last build. A build that throws (a typo in a stop color, a `NaN` box) is kept as the error and thrown again (about 1 µs instead of a new exception, about 6 µs). `build()` sizes the stroke slot's area to at least `strokewidth` per side (design: `design/done/2026-10-11_stroke_gradient_zero_dimension_hardening_plan.md`), places linear / radial / conic in the box, `pxl.resolveRadius()` for keyword radii, and clamps stop offsets (`addColorStop` throws outside 0–1). An animated descriptor is a new object every frame, so it builds every frame. A custom shape without its own `getBoundingBox()` gets the base method's zero box, so its gradients collapse to a point (`pxl.defineShape()` warns once, §6.1).

### 6.4 Arrowheads

Design (derivations): `design/done/2026-10-14_unified_arrowhead_geometry_plan.md`. All distances in logical units (§6.1).

- `pxl.arrowSize(value, strokewidth)`: `'auto'` = 3.6 × width; ≤ 0 → 0.
- `resolveArrow(rec, value)` writes `size`, `len` (= size × `pxl.ARROW_COS30`), `tipAdvance` and `inset` into a pre-allocated record (`pxl.createArrowRecord()`, all fields doubles: one hidden class). Cap extension `capExt` = 0 (butt) or sw / 2.
  - `'line'`: the stroked chevron corner reaches beyond its vertex by `joinExt` = sw (miter), sw / 2 (round), sw / 4 (bevel): `tipAdvance = capExt − joinExt`, `inset = joinExt + min(sw / 2, max(0, (size − sw / 4) / cos 30°))`: the shaft's visible end lies half a stroke behind the vertex, inside the chevron's solid corner, where a butt end may sit 0.37·sw off to the side and stay covered (0.08·sw at the vertex), as on a curve that bends away from the head's direction; short wings cover less, so the end goes only as deep as they still cover its corners.
  - `'filled'`: shaft depth behind the tip `D = min(max(Dmin, 0.6 × len), len + capExt)` with `Dmin` = 0.866·sw (butt), 1.366·sw (square), sw (round) — continuous, so animated sizes never jump; `tipAdvance = capExt`, `inset = D − capExt`.
- `aimArrow(rec, px, py, vx, vy)`: unit direction out of the path, tip = end + `tipAdvance` · dir; returns the vector length.
- **One trim definition:** the shaft end and the head base lie `inset` / the head length from the tip in a straight line, on every shape. Lines: along the line. Circles (and ellipses with equal radii): `2·asin(d / 2R)`. Ellipses: 12 bisection steps on the angle (a local estimate fails at thin tips). Smooth polylines: 12 bisection steps on the end Bézier segment (`trimParameter`), split with de Casteljau; `_flatCache` is never changed. The head points along the chord over its own length, so its base sits on the curve.
- **Dashes:** `draw()` passes the length the start head cuts off to `applyStyle()`, so a shaft keeps the dashes of the path without heads (design: `design/done/2026-11-16_negative_sweep_arrowheads_plan.md` §2.3). Lines and straight polylines: the start inset (`traceStraight()` returns it, or −1 when it draws no shaft); circles: radius × the trimmed angle; ellipses and smooth polylines (`traceSmooth()` returns it): the inset, a straight distance, shorter than the curve by about 1 % when the head is half the curve's radius. An end head changes nothing: the pattern runs from the start.
- `drawArrows(ctx, a, b)`: both heads in one path, one `fill()` (filled: `fillStyle = strokeStyle`) or one `stroke()` (chevrons: dash off, miter limit raised to at least 4, since a 60° miter needs 2). Always the last call of `draw()`: it leaves `fillStyle`, dash and miter limit changed, and `render()` restores them. `traceArrow()` adds one head; wings are the direction rotated by ±30° with `pxl.ARROW_COS30` / `pxl.ARROW_SIN30` (no trig per head). Shapes without heads skip all of it.

### 6.5 Per Shape

- **Circle / ellipse:** one `pxl.ArcShape.drawArc(ctx, rx, ry, irx, iry)`; a circle passes `r, r, ir, ir`. The radii are parameters, never read from the values (each class has its own radius attributes). Equal radii draw with `arc()` (`traceArc()`), others with `ellipse()`; an arc whose chord stays within 0.05 units of the curve (the larger radius × angle² / 8, the angle drawn) draws as that chord: Chrome's GPU canvas strokes an `arc()` under about 0.9 device pixels long with stray pixels across the circle and drops such an `ellipse()` (a sweep near 0, two heads that nearly meet). `parameterOffset()` gives the arrow trims. `pxl.arcEndRadians(start, end, sweep, anticlockwise)` (sweep wins, negated by `anticlockwise`; neither: full turn); the arc is drawn the way of the mirrored sweep's sign, with `end` the way `anticlockwise` says. `pxl.arcSpan(from, to, anticlockwise)` is the angle drawn, as `arc()` and `ellipse()` take it (a `to` behind `from` covers the rest of the turn: `end` -400 is 320°); the full turn (a span within 1e-4 rad of 360° or more), the "too short" check for heads and the chord go by it; ring: the inner arc in reverse, then close; pie: `lineTo(0, 0)`, close. Arrows: §6.4.
- **Rect:** origin `(-w·ax, -h·ay)` from `pxl.anchorX` / `pxl.anchorY`; `roundRect()` with radii clamped to ≥ 0 (it throws on negatives) when any is > 0, else `rect()`; radii in the pre-allocated `_radii`.
- **Line:** without arrows `moveTo` / `lineTo`; with arrows one `sqrt`, the shaft trimmed by each inset, only heads if the insets exceed the length.
- **Polyline:**
  - `setPoints(value)` (attribute and property): a string through `pxl.parsePointsIntoArray()` (parenthesis-aware split into coordinate strings), an array read in place. Only when the count changes, `resizePoints()` removes keys beyond it (from all key lists) and adds `p0, p1, …` and a new `Float64Array` buffer; kept keys keep their value until set again. Each coordinate: a string → `pxl.compileAttribute(this, 'pN', s)`, a number stored (written directly when the key holds no expression). Then `valueChanged('points')`. Removing keys that held expressions calls `pxl.expressionsChanged()`.
  - `loadPoints()` fills `_flatCache` (Float64 like the matrices, so relative sums carry no Float32 error) with the values, accumulates relative mode, and returns false if any value isn't finite (`probe += v * 0`, no extra loop).
  - Smooth: `loadSegment()` serves drawing, arrow trimming and the hit box, so they always agree (no allocation). `draw()` and `getHitBox()` read `smoothstyle` once into `_natural`, not per segment. Centripetal (6 `sqrt` per segment): handles at P with incoming Δin (length dIn), outgoing Δout (dOut), `aIn = √dIn`, `aOut = √dOut`: tangent `T = dIn·Δout + dOut·Δin`, outgoing handle `k·T / (3·aIn·(aIn + aOut))`, incoming `−k·T / (3·aOut·(aIn + aOut))` (`k` = `smooth`); evenly spaced points give `(pNext − pPrev)·k/6`. Design: `design/done/2026-10-23_smooth_polyline_spline_plan.md`.
  - Natural: `solveNatural(first, last, closed)` runs before tracing (in `draw()` over the points drawn, in `getHitBox()` over all) and leaves the tangents D in `_tangents`; `loadSegment()` sets the handles to `D·k/3`, none on a zero-length segment. Per coordinate `D[j−1] + 4·D[j] + D[j+1] = 3·(P[j+1] − P[j−1])`, at a free end `2·D[0] + D[1] = 3·(P[1] − P[0])`, solved by the Thomas algorithm: `solveRun()` writes the right-hand sides into `_tangents` and the factors `w[k] = 1 / (b[k] − w[k−1])`, shared by both coordinates, into `_factors`; `solveFactored()` substitutes forward and back with a stride, wrapping at the end of the buffer. A repeated point (`isSamePoint()`) ends a run, each run with free ends; a closed path starts after its first repeated point and wraps round. A closed path without one goes to `solveClosed()`: the wrap-around folded into the first and last diagonal entries (γ = −4: 8 and 4.25), corrected once with the solution in `_correction` (Sherman–Morrison). The three typed arrays are made on the first natural draw and again when the number of points changes (32 bytes per point); a polyline never drawn natural keeps three empty ones. About 10–20 ns per point and frame above centripetal. Design: `design/done/2026-11-11_polyline_smoothstyle_plan.md`.
  - Arrows: `draw()` skips end points closer than 0.01 px to their neighbour (`isSamePoint()`), then, at a head, short end segments while their lengths (`pointDistance()`) add up to less than half the stroke width, never the last segment left (design: `design/done/2026-11-16_negative_sweep_arrowheads_plan.md` §2.4). Both tracers draw points `first` to `last`; `loadSegment(i, first, last, closed, k3)` takes them as the curve's free ends, so a skipped point is never a neighbour (the hit box passes all points).
- **Text:** `layout(ctx)` sets the context's text state and keeps three caches, each rebuilt only when its inputs change, and returns false for an empty text; `draw()` calls it first, an isolated text also in `prepare()`, so its box is current before the engine reads it: (1) the font string (`pxl.canvasFontNames()`: a name with a word that starts with a digit is invalid CSS without quotes) and letter spacing (size, font, weight, style, letter spacing, `pxl._fontGeneration`; a resize measures nothing again); (2) the lines (`_lines`, `_totalChars`; word wrap with `measureText()` when `width > 0`; a newline character starts a line: the template turned a written `\n` into one (§3), a property stays literal); (3) the box and first baseline (`_startY`; align, baseline, line height, direction, `maxwidth`): `measureText()` ignores `maxWidth`, so a line wider than `maxwidth` has both box sides scaled by `maxwidth / width`. An animated `maxwidth` measures every line every frame (accepted). Context state (font, letter spacing, align, baseline, direction) is set on every draw. `hasInk()`: whether the text shows anything (some text, revealed, with a fill or stroke); `hitTest(ctx)` asks it, adds the box (padded by half the stroke) and calls the intercepted `fill()`. **Late web fonts:** `pxl.fontsArrived()` raises `pxl._fontGeneration` and calls `invalidateLayers()` on every stage in `pxl.stages`. It runs when `ready` resolves: once at start (fonts that began loading before the engine), and after every `loading` event of `document.fonts`, whose handler reads the new batch's `ready`. The listener sits on a kept reference, `pxl._fonts` (Safari drops the listeners of an unreferenced `document.fonts`, and sends no `loadingdone`). Usually twice per batch, and once after parsing on every page. Design: `design/done/2026-11-06_text_box_accuracy_plan.md`, `design/done/2026-11-22_late_web_fonts_plan.md`.
- **Grid:** the four stage corners mapped through the inverse of its global matrix give the visible area, which becomes its bounding box; snapped to `step` with one extra step per side; minor lines in one path and `applyStyle()`, major lines in a second path at 2 × width (only when stroked), labels with `fillText`. `step <= 0` returns at once (the loops would never end).

## 7. Matrices and `toLocal` (`src/matrix.js`)

### 7.1 `pxl.Matrix`

Static functions writing into `Float64Array(6)` `[a, b, c, d, tx, ty]` (Float64 keeps attribute values exact in `tx` and `toLocal()`: Float32 turned `333.3` into `333.29998779296875`): `create()`, `updateLocal(out, x, y, dx, dy, rotate, scalex, scaley, skewx, skewy)` (the order of language §2; callers pass `zoom × scalex`, `zoom × scaley`), `multiply(out, a, b)`, `invert(out, a)` (identity when singular, e.g. `zoom="0"`). Scratch matrices: `pxl._scratchMatrixA`, `pxl._scratchMatrixB`, `pxl._identityMatrix`.

### 7.2 Lazy Versions

Each `PxlNode` has `_localMatrix`, `_globalMatrix`, `_isLocalMatrixDirty` (set by transform changes), `_localMatrixVersion` / `_globalMatrixVersion` (raised on recompute), `_lastLocalMatrixVersion` / `_lastParentMatrixVersion` (what the global was built from). `getLocalMatrix()` rebuilds when dirty; `getGlobalMatrix()` walks up the parents and multiplies only when a version changed; `getInverseGlobalMatrix()` (hit testing) inverts only when the global version changed, created on first use.

### 7.3 `pxl.toLocal(caller, target, property)`

The compiler rewrites `toLocal(` to `pxl.toLocal(this, `. Delta = inverse(caller's parent global) × target global; the target's offset in that space `tdx = d[0]·dx + d[2]·dy`, `tdy = d[1]·dx + d[3]·dy`; `det = d[0]·d[3] − d[1]·d[2]`:

| Property | Value |
|---|---|
| `'x'`, `'y'` | `d[4] − tdx`, `d[5] − tdy` |
| `'dx'`, `'dy'` | `tdx`, `tdy` |
| `'tx'`, `'ty'` | `d[4]`, `d[5]` |
| `'rotate'` | `atan2(d[1], d[0])` in degrees |
| `'scalex'` | `√(d[0]² + d[1]²)` |
| `'scaley'` | `det / scalex` |
| `'skewx'` | `atan((d[0]·d[2] + d[1]·d[3]) / scalex²)` in degrees |
| `'zoom'` | `√|det|` |

Without a target (an id that isn't connected yet) the result is `undefined`, like that of any `ref`, so the caller has no position and isn't drawn (§6.1). The caller's stage has no frame: `'mouseX'` and `'mouseY'` give its pointer times the inverse of the caller's parent global matrix, every other name `0`, and so does another stage.

Rotate, scalex, scaley and skewx decompose any 2×2 matrix in Kilopixel's order with `skewy = 0` (mirrors included). Names not in `pxl.toLocalProperties` return `0`. Design: `design/done/2026-10-29_tolocal_decomposition_plan.md`.

### 7.4 Position on the Page

`getBoundingClientRect()` of shapes and groups (language §8.3) is `PxlNode.pageRect()`. The engine never calls it, so frames pay nothing.

- `extendBounds(bounds)` collects the box as numbers in stage units (`pxl._bounds`, left, top, right, bottom) without allocating; a reader inside a frame would use it, not the `DOMRect`. A shape: `getHitBox()` and half the stroke, as center and half sizes through the global matrix. Nothing is added by a hidden shape, `hasBoxBeforeDraw()` false (no own `getBoundingBox()`, the grid), `prepareShape()` false, a value that isn't finite. A group: its `childList`. The base method adds nothing (variables).
- `Layer.prepareShape(shape)` runs `prepare()` (text layout) outside a draw, on the layer's own context, for hit tests and isolated shapes: `direction: inherit` measures with the canvas's direction, and the result is cached for drawing.
- `Layer.toPageRect(bounds)`: `unit × dpr` × the canvas's page box ÷ its device pixels, so scrolling, borders and CSS scales of the page are included (a stage rotated by CSS only roughly). The `DOMRect` is new in every call, like the browser's.
- Cost: about 2 µs per call for a circle, 4 µs for a text (an HTML element: 1 µs).

## 8. Interaction (`src/interaction.js`)

Design: `design/done/2026-10-30_framework_compatibility_plan.md` §22–§23.

### 8.1 Browser Events

The stage passes them to its `InteractionEngine` (`handleEvent`): `Stage.POINTER_EVENTS` (`pointermove`, `pointerenter`, `pointerleave`, `gotpointercapture`, `lostpointercapture`) in the bubble phase, `Stage.ARRIVING_EVENTS` (`pointerdown`, `pointerup`, `pointercancel`, `pointerout`, `mousedown`, `mouseup`, `click`, `dblclick`, `contextmenu`) in the capture phase.

- Events over a canvas arrive retargeted to their layer (the canvas is in its shadow root). Any other target inside the stage (a shape holding capture, `shape.click()`, HTML in a layer) passes unchanged. The engine ignores its own dispatched event (`_dispatching`).
- Position in stage units: `offsetX / unit` over a canvas; otherwise (pointer capture) `clientX` minus the stage's box, divided by the scale that page CSS gives the stage (its box against `offsetWidth` / `offsetHeight`; a rotated stage isn't covered) (`readPosition()`). `setPointer()` also sets `stage.hasPointer`: until then `mouseX` / `mouseY` are the middle of the stage and follow its `ratio`.
- `pointermove`: stores the event, sums `movementX` / `movementY`, marks the pointer dirty, asks for a frame. Hit testing waits for the frame.
- Press, release, click, `dblclick`, `contextmenu`: hit-tested at their own position when they arrive (`hitAt()`, cached for that position until the pointer moves or a frame runs: one click brings up to five events). A press or release first moves the pointer and updates the hover (enter events before the press). Over a shape: `redispatch()` stops the browser's event at the stage and dispatches the same type on the shape; `preventDefault()` is passed back.
- **Click target:** `pointerup` decides it, `commonNode(pressed, released)` (`_isClickDecided`, `_clickTarget`); a click without a press on this stage is hit-tested.
- `pointerout` of a layer with `relatedTarget` outside the stage: hover cleared and leave events dispatched at once, before the page sees it. `pointerleave` / `pointerenter`: the stage's `isHovered`.
- **Press outside:** while a press is held, capture listeners on `window` for `pointerup` / `pointercancel` end it if `composedPath()` doesn't contain the stage (works in shadow roots); `pointercancel` on the stage too, without a click.
- **Capture:** `gotpointercapture` from a shape sets `_captured`; the browser then sends moves, release and click to the shape itself, the engine sends no `pointermove` of its own, and the release ends the press.
- **Secondary touches** (`isPrimary === false` with a `pointerType`): own hit test and redispatch for press, release, click; no hover, no `mouseX`.

### 8.2 Hit Testing

- `pxl.dummyCtx`: a 1×1 canvas context whose `fill()` / `stroke()` set `pxl._hitResult` from `isPointInPath` / `isPointInStroke` at (`pxl._hitX`, `pxl._hitY`): a shape's own `draw()` is its hit test.
- `findShapeAt(x, y)`: layers in reverse, skipping hidden ones (`isHidden()`) and ones CSS hides (`display: none`, `visibility: hidden` from `cssStyle()`); `findShapeIn()` walks `childList` backwards, recursing into groups, skipping hidden ones. A layer's `pointer-events` isn't read (its shapes inherit it).
- `hitsShape()`: (1) `mayContainPoint()`: the point mapped through `getInverseGlobalMatrix()`, compared with `getHitBox()` (`getBoundingBox()`, or for a smooth polyline its points plus all Bézier handles via `loadSegment()`) padded by `hitPadding()` (half the stroke, a miter up to `miterlimit` × half, a square cap's corner, arrowheads); min / max for mirrored rects; `needsExactHitTest()` (no own `getBoundingBox()`) skips the check. (2) `cssStyle().pointerEvents !== 'none'`. (3) the exact test: the global matrix × `u` on `pxl.dummyCtx` (logical units, as in §6.1), `hitTest(ctx)` if the shape has one, else `draw(ctx)`, in `try` / `finally` with `save` / `restore` (a throwing shape counts as not hit, and so does one without a valid position, whose matrix isn't finite). The box is read from current values every time, so a shape changed by `setAttribute()` is hit at its new place.
- Cost: about 0.4–0.8 µs per shape with warm caches, about 10× in a real frame; 1–4 exact tests per hit test.

### 8.3 States

`_hovered`, `_pressed`: the innermost node; its groups up to the layer share the state (`setChain()`, `setState()` calls `pxl.markChanged()` only on change). A group without an id changes nothing for readers; state changes never invalidate a layer, only readers redraw.

### 8.4 `process()`, at the Start of Every Frame

1. If the pointer changed: `pxl.markChanged()` on the stage.
2. Stage not hovered or pointer over HTML content: `hover(null)`. Otherwise hit test when the pointer changed or `pxl.RESTING_HIT_INTERVAL` (100 ms) has passed (a moving shape under a resting pointer), then `hover()` and `updateCursor()`. A layer that draws later sets `isPictureNewer`: `timeToHitTest()` then keeps the stage awake for one more test, so the last change of a picture is seen, too (a button that jumped away from the pointer).
3. The pointer moved and no capture: queue one `pointermove` and one `mousemove` on the hovered shape with the summed movement.
4. `flush()` the queue.

Design: `design/done/2026-11-17_pointer_frame_order_plan.md`. A static page asks for one frame per browser move and none while the pointer rests, except the one after a change; with the pointer resting, `process()` costs 0.03–0.16 ms for 1,000–5,000 animated shapes.

### 8.5 Boundary Events, Dispatch, Release

- `hover(next)` queues in the browser's order, pointer then mouse types: `…out` on the shape left (or the layer, when coming from empty space), `…leave` up its chain until a node that contains the new shape (states cleared on the way), `…over` on the new shape (or the layer, going to empty space), `…enter` from the outermost new node down (filled backwards into the queue). `relatedTarget`: the node left / entered, the layer for empty space.
- `flush()` dispatches the queue after the hit test (listeners may change or remove shapes); events a listener causes are appended and dispatched by the running loop; references are cleared afterwards. Arrays grow once and are reused.
- `dispatch()`: a new `PointerEvent` / `MouseEvent` per event (fields are read-only, frameworks may keep it), built from one reused init object: the browser event's `pxl.EVENT_INIT_KEYS`, `composed: true`, `bubbles` / `cancelable` false only for enter / leave, `movementX` / `Y` summed for moves. About 6 µs each; a hover change dispatches about 8, plus 4 per group.
- `releaseElement(el)` (disconnect of any node, `PxlNode.disconnectedCallback()`): hover and press inside it pass to its nearest group still connected, without events; capture and click target are dropped. `reset()` (stage disconnected): everything cleared without events, cursor removed.
- `updateCursor()`: the hovered shape's computed `cursor` (`auto` → none), written with `Layer.setCursor()` on every layer canvas inside its shadow root (no framework style binding overwrites it), only when it changes.

### 8.6 Allocations

None in the walk, box check, boundary walk and queue; one event object per dispatched event.

### 8.7 Handlers (`src/handlers.js`)

`pxl.HANDLER_EVENTS` maps `pxl-on-*` to event types; `pxl.createHandlers()` makes the per-element record (`handlers.click`, …). `setHandler(name, source)` removes the old listener (a removed or empty handler leaves `handlers.<type>` `null`) and adds `pxl.compileHandler()`'s: the source through `pxl.rewriteExpression(source, true)` (no `?.`, so `ref.a.b` can be assigned), compiled with the scope and `pxl.handlerRef` as `ref`, wrapped in a listener that calls it with `this` = the element and logs a throw with `console.error`. A source that doesn't compile is logged there too, with element and attribute; `handlers.<type>` stays `null`. Design: `design/archive/2026-11-15_handler_errors_plan.md`.

`pxl.handlerRef` is a `Proxy` over `pxl.nodes`: `ref.<id>` returns the element's `assigningRef`, a `Proxy` over its `values` with the shared handler `pxl.ASSIGNING_REF` (created on first use; an unknown id gives `undefined`, so reading through it throws in the handler). Expressions never see the wrappers. Design: `design/done/2026-11-27_handler_assignment_plan.md`.

- **Reads** go to `values`, after `refresh()` (§4.3), except `t` of a stage, which is its property: in `values`, it would wake every reader of the stage in every frame.
- **`set`** assigns the element's property (`element[name] = value`, so it takes the path of language §3.7) when the name is in the class's assignable names: its `observedAttributes` without `id` and hyphenated names, a `Set` per class in `pxl._assignableNames` built on first use.
- **Any other name** (states, `tx`, `pN`, a stage's readouts, `id`, unknown names) warns once per element type and name (`pxl._unassignableNames`) and returns `false`: handlers are sloppy-mode code, so the assignment fails silently, while `true` would break the `Proxy` invariant for the fixed getters `tx`, `ty`, `$node`.

## 9. Stage and Layer Internals

- **Default styles** (`pxl.defaultStyles()`, `stage.js`): `@layer pxl { … }` with the stage's display / position / width, `pxl-stage:state(fallback)` (`contain: inline-size; contain-intrinsic-inline-size: 300px; min-width: 0`), `pxl-stage[hidden] { display: none !important }` (the stage's own `display`, or the page's, would override the browser's `[hidden]` rule), `display: none` for `pxl-var`, `pxl-group` and every tag `pxl.defineShape()` defined (`pxl._shapeTags`), `pxl-grid { pointer-events: none }`, the handler cursor rule. `pxl.addDefaultStyles(root)` prepends one `<style data-pxl>` to `<head>` at load and to a shadow root when a stage connects inside one, and keeps it in `pxl._styleElements`; `pxl.hideShapeTag(tag)` adds a tag and rewrites them all, so a shape defined later (a custom shape's script) is hidden in existing roots too. Content inside a shape tag shows until its script has defined the tag. The first declared cascade layer ranks lowest, so any page rule wins, also in the page's own layers (Tailwind v4); `adoptedStyleSheets` and `:where()` would beat layered rules.
- **Layer canvas:** in an open shadow root with `pxl.Layer.STYLES` (`:host` absolute, `inset: 0`; the canvas fills it; `:host([hidden])` is `display: none !important`, as on the stage) and a `<slot>` for light-DOM children, which `drawCanvas()` takes away while the layer is hidden; `innerHTML` and frameworks can't remove it. Engine and tests reach it as `layer._canvas`. Because a layer's content shows through that slot, a nested layer's canvas lies above the outer canvas: `connectedCallback()` warns once per element (`pxl._nestedLayerWarnings`) when the layer's parent is inside another layer. `resize(deviceWidth, deviceHeight, dpr)` sets the canvas size in device pixels (which resets the context) and scales by `dpr` again, one scale for both axes (the height may differ from the box by less than a device pixel at the bottom: drawing moves, the canvas isn't stretched), and draws in the next frame whatever its `maxfps` (§5.6). After a graphics reset (`contextrestored`) the layer calls it with its own size.
- **Sizing:** a `ResizeObserver` with `device-pixel-content-box` (fallback `content-box`, Safari) → `resize(entry)`: `unit` from the entry's fractional CSS width, the canvases exactly the device pixels the entry reports (`_deviceWidth`, `_deviceHeight`; `_dpr` = device ÷ CSS width), so the browser never stretches a canvas (`floor(clientWidth × devicePixelRatio)` was a pixel off for about two thirds of the stages at fractional widths or positions). Without an entry (tests in a hidden tab), without device pixels (Safari) or with padding (the layers fill the padding box, the entry reports the content box): `clientWidth` and the CSS size × `devicePixelRatio`, rounded. Then height (`pxl.markChanged()`), every layer resized, an immediate render. Width 0 → `markFallbackWidth()` (the custom state through `attachInternals()`, field `_internals`; skipped without a box; older browsers without custom states stay 0). Also checked once in the frame after connect (an observer needn't report a box that stays 0); `disconnectedCallback()` removes the state. Design: `design/done/2026-11-04_stage_sizing_plan.md`.
- **Visibility:** an `IntersectionObserver` pauses rendering out of view unless `isAlwaysRender()`; what other stages read stays current (§4.3). Visible means `intersectionRatio > 0` in the last entry of a report (on a slow page several changes arrive together): the observer reports a stage that only touches the edge of the visible area as intersecting, 0 px wide (a carousel slide beside the current one), and its second threshold (`0.001`) reports the step from touching to showing.
- **Lists:** `layers`, sorted by DOM position when `_isOrderDirty` (`pxl.sortByDOMPosition`, for short lists: a comparison walks through the siblings in between). Layers and groups fill `childList` anew in their update, with one walk through their DOM (`pxl.collectChildren()`): through HTML wrappers, not into nested groups. A child that leaves stays in `childList` until then, because taking each one out moves all behind it (removing n children would take a time that grows with n²); hit testing and `extendBounds()`, which read the list between frames, skip it (`pxl.isChildOf()`). When half of the list has left, `unregisterChild()` collects it at once: a stage out of view has no update. `layers` is short and always current (`pxl.removeFromSortedArray()`). `_variables` (stage-level `<pxl-var>`, registered when a variable has no `parentLayer`) has no order: a variable that others read is a source (§4.3). `pxl.removeFromArray()`, for lists without an order, swaps in the last item.
- `values` is created in the constructor and kept on reconnect (pointer and stats survive a move). `id` is observed like on nodes.

## 10. Performance Monitor (`src/monitor.js`)

`pxl.stages` (`stage.js`) lists every connected stage: a stage joins on connect (never twice) and leaves on disconnect. `pxl.wakeReaders()`, `pxl.fontsArrived()` and the monitor read it. `pxl.perf` is only the timer: `start()` on every stage connect (a 1-second `setInterval`, `_timer`, started once), `stop()` after the last stage left, and `publish()` on each tick, which measures the seconds since the last tick (timers fire late in background tabs) and calls `publishMetrics(seconds)` on every stage. Not from `render()`: an idle page would freeze at its last values. Design: `design/done/2026-11-12_layer_throttling_plan.md` §4.

- **The stage's counters:** each `Stage.render()` adds its time to `_perfFrames`, `_perfAccumulated`, `_perfMax`, and counts `_perfDrawnFrames` when a layer's `render()` returned `true` (a draw that counts, below). `publishMetrics(seconds)` writes `fps = round(drawn frames / seconds)`, `renderAvg` (ms per frame that ran) and `renderMax`, both rounded to 0.01 ms (`pxl.roundMs()`, `monitor.js`), `load = round(ms / (seconds × 10))` (% of the elapsed time) as numbers into `values`, calls `pxl.markChanged()` on the stage (a frame only for stages that read it), resets the counters, calls `publishMetrics(seconds)` on every layer and sets `_isFirstAfterPublish`.
- **A layer's counters** (`layer.js`, values `fps`, `renderAvg`, `renderMax`, `load` set in its constructor): `render()` counts `_perfDraws` (also a CSS-only draw). `update()` and `render()` are timed only while `pxl.isRead(layer)`: `addWork(start)` adds the time to `_perfWork`, counts a frame once in `_perfWorkFrames` (`_workFrame`) and keeps the longest per-frame sum (`_frameWork`) in `_perfWorkMax`. Sources (part 1) and readers (part 3) aren't in it. `Layer.publishMetrics()` writes the values (rounded the same way) and marks the layer changed only while it is read; the counters start anew either way.
- **The monitor's own redraws:** in the first frame after a publish, the stage calls `beginFrameAfterPublish()` on every layer before anything runs: a layer that is neither animated nor dirty can draw in that frame only because of the published values, so its draw doesn't count (`_uncountedFrame`), for the layer's `fps` and the stage's. A hover change in exactly that frame is miscounted, at most once per second.

## 11. Build (`build.js`)

1. `readSources()` / `bundleSource()` concatenate the 24 files; `require('./build.js')` builds nothing and exports them with `checkSources()` for `tools/check_build.js`.
2. `checkSources()` refuses: a top-level `class` / `const` / `let` / `var` / `function`; trailing whitespace; a `_` field used in another engine file or a plain field used only in its own (found by name, equal names in different classes count together).
3. The bundle sets `window.pxl = { version: '0.1.0' }` inside a function that returns without a browser (server-side rendering) or when `<pxl-stage>` is already defined (warns `[pxl] Kilopixel is already loaded …`, the first copy keeps working).
4. Typings: `tools/build_types.js` runs the bundle in a Node `vm` with a stubbed DOM, reads `observedAttributes` and `static defaults` of every element, and writes `kilopixel.d.ts` plus one file per framework (React, Preact, Solid, Vue, Svelte) to `dist/types/` and `docs/download/types/`. Types come from the default's type plus a table in the script (keywords, colors, arrays, `points`, `text`, nullable numbers); an attribute with a `null` default the table doesn't cover stops the build. Every value also accepts `PxlExpression` (`string & {}`, keeps keyword suggestions). `node tools/run_tests.js --types` checks them against the real framework types (`tests/types/`).
5. Terser through `npx` (`--compress passes=2 --mangle --keep-classnames`, so classes keep their names); outputs `dist/kilopixel-v0.1.0(.min).js`, `dist/pxl(.min).js`, copies in `docs/js/` and `docs/download/`, the starter-kit zip from `docs/download/index.html`; reports the sizes. No `node_modules` in the project (CLAUDE.md "Build").

6. `checkerSource()` writes `src/check.js` with the version to `dist/pxl.check.js`, `docs/download/` and the starter kit, not minified. It isn't in `files`, so the bundle doesn't contain it.

**Scene checker (`src/check.js`, language §14).** A `MutationObserver` on the document, and on every shadow root that holds a stage (looked up in `pxl.stages` once per second), puts added and changed elements into a queue; a pass checks them in slices of 8 ms. An expression may read an element that comes later in the page, so its value counts only after the stage's update phase has run since the change: the queue keeps `pxl._changeCounter` per element and compares it with the scheduler's `_checkedCounter`, and waits while the element `isOutOfDate()` (a stage out of view isn't updated when what it reads arrives). A layer is checked again when elements are added to it, for the hint on speed (`STILL`, `COSTLY`). `pxl.KEYWORDS` holds the words of the keyword attributes, also for `tools/check_pages.js`. Rules report only what is almost certainly wrong; the page sweep of `tools/run_tests.js` runs the checker on every docs page, where a message fails the run. Design: `design/done/2026-12-20_scene_checker_plan.md`.

## 12. Adding an Attribute

1. `static defaults` of the class, grouped like the tables in `reference/KILOPIXEL.md`. Every attribute starts there (no defensive fallbacks), and every key is observed: `PxlNode`'s `observedAttributes` getter returns the keys plus `id`, `Shape` and `Group` add the `pxl-on-*` handlers, Polyline adds `points` (stored as `p0`, `p1`, …, so it has no default). Keys are lowercase (HTML lowercases attribute names). Runtime state that isn't an attribute (`isHovered`, `isPressed`) is set in the constructor instead.
2. Use it from `values` in `draw()` (and `getBoundingBox()` / `hitPadding()` / `drawsMoreThanOnce()` if it changes them). A `false` / `true` default makes a presence attribute (`pxl.resolveEmptyAttribute()`: bare = `true`); a transform key goes into `pxl.TRANSFORM_DEFAULTS` and `pxl.isSpatialKey` (a unit test checks that both list the same keys).
3. `tools/build_types.js`: a table entry if the default doesn't tell the type (keywords, colors, arrays, `null`). A keyword attribute: its words in `pxl.KEYWORDS` (`src/check.js`).
4. Tests: default, empty value, removed value, main effect (Rule A, `tests/unit.html` and `tests/index.html`). Random values for it in `tests/fuzz.html`, whose first test names a missing one.
5. `reference/KILOPIXEL.md` table, the docs page and its API table, `node build.js`, sizes (CLAUDE.md "File size after a build").
