# Kilopixel — Language Reference

> **Version**: 0.1.0 | **Status**: Pre-release (API may change, no backwards compatibility) | **Total Source**: ~107KB minified | **Zero Dependencies** | **Zero Build Step for Users**

How to write Kilopixel: elements, attributes, expressions, interaction. Each fact is stated once; sections link each other. How the engine does it (source files, frame, reactivity, hit testing, drawing): `reference/ENGINE.md`. Docs pages also follow `docs/DOCS_STANDARDS.md`.

Kilopixel is a declarative, reactive animation engine for HTML5 Canvas built on Web Components. A page describes a scene with custom elements; attribute values are expressions that may depend on time (`t`) and on other elements (`ref.*`).

```html
<script src="pxl.min.js"></script>  <!-- in <head>: elements upgrade while the page is parsed -->
<pxl-stage id="main" ratio="16 / 9">
  <pxl-layer>
    <pxl-circle x="500" y="300" r="50" fill="red" rotate="t * 90"></pxl-circle>
  </pxl-layer>
</pxl-stage>
```

---

## 1. Scene Structure

| Element | Role |
|---|---|
| `<pxl-stage>` | the root: a box on the page, the unit system, the frame loop |
| `<pxl-layer>` | its own `<canvas>`; composited with CSS (`alpha`, `blend`, `filter`) |
| `<pxl-group>` | transforms its children together, and with an effect draws them as one picture (§4); nestable; draws into its layer |
| shapes | `<pxl-circle>`, `<pxl-ellipse>`, `<pxl-rect>`, `<pxl-line>`, `<pxl-polyline>`, `<pxl-text>`, `<pxl-grid>` |
| `<pxl-var>` | a value others read (`ref.<id>.value`); draws nothing |

| Element | Can hold |
|---|---|
| `<pxl-stage>` | layers, variables |
| `<pxl-layer>` | groups, shapes, variables (and HTML, below) |
| `<pxl-group>` | groups, shapes, variables |
| shapes, `<pxl-var>` | nothing |

- A shape or group outside every layer isn't drawn. Layers don't nest. Stages don't nest; a page may have several.
- A layer draws its children in DOM order, back to front; layers stack in DOM order.
- Always write closing tags: `<pxl-circle></pxl-circle>`. Custom elements aren't void elements; `<pxl-circle />` nests the following elements inside it.
- Shapes, groups and variables are `display: none` (default styles in a cascade layer, so any page CSS wins): their content, such as `<pxl-text>{label}</pxl-text>` in JSX, would otherwise show as page text. Content placed directly in a layer (accessible text, buttons) is shown through the layer's `<slot>`.
- The script is a classic `<script>`, not a module: it works without a build step and from `file://`. Only `pxl` is global; type `pxl` in the console to browse the engine.
- **Content Security Policy:** expressions and handlers are compiled with `new Function`; a CSP without `'unsafe-eval'` can't run Kilopixel.

## 2. Units and Coordinates

- **Logical width 1000** on every stage. The unit `u` = the stage's CSS width / 1000 (with fractions); lengths (`x`, `y`, `dx`, `dy`, radii, `w`, `h`, `strokewidth`, `dashoffset`, `linedash`, shadow and filter sizes, `size`, …) are multiplied by `u` when drawing. Height: `1000 / ratio` (`ref.<stage>.height`). `x="500"` is always the horizontal center, at any stage size.
- Write fixed positions as numbers (`x="500"`), not `x="ref.main.width / 2"`: a number is parsed once; the expression is evaluated again whenever the stage changes.
- Each layer canvas has `devicePixelRatio` pixels per CSS pixel.
- **Center and offset**, the same for layers, groups and shapes: `x`, `y` is the center, the point that rotation, scaling and skew turn around. `dx`, `dy` is an offset applied after them: it moves the drawing, not the center. So a rotating element with an offset orbits its center:

```html
<!-- Orbit around (500, 300), radius 200, 60° per second: one element, no group, no trigonometry -->
<pxl-circle x="500" y="300" dx="200" rotate="t * 60" r="20" fill="red"></pxl-circle>
```

- **Transform order** (each step skipped at its default): translate `x`, `y` → `rotate` (degrees) → scale `zoom * scalex`, `zoom * scaley` → skew (`skewx`, `skewy`, degrees, as `transform(1, tan(skewy), tan(skewx), 1)`) → translate `dx`, `dy`. Then a shape draws around `(0, 0)`.
- **A transform value that isn't a number** (a `ref` not connected yet, `'500px'`, a division by zero) draws nothing: the shape, or the group or layer with everything inside, is neither drawn nor hit until all ten are numbers, without a warning. What is inside is still updated. A number as text (`'500'`) counts.
- **`zoom` multiplies** `scalex` / `scaley` (the two arguments of the canvas `scale()`; two attributes, because splitting one `scale="x, y"` expression at commas isn't safe): `zoom="2" scalex="1.5"` draws at 3 / 2, so an animated `zoom` (pulse, hover) combines with a stretched shape. `zoom="-1"` turns by 180°.
- **Transform attributes** (layers, groups, shapes), "the ten" below: `x`, `y`, `dx`, `dy` (`0`), `rotate` (`0`), `zoom`, `scalex`, `scaley` (`1`), `skewx`, `skewy` (`0`).
- `ref.<id>.tx` / `ty`: the element's drawn origin in its parent space, `x` / `y` plus the offset turned by its own rotate, scale and skew (equal to `x + dx` only without those). For readers in another space: `toLocal()`, §9.

## 3. Values and Expressions

### 3.1 How an Attribute Value Is Read

**Templates first:** `<pxl-text>` `text` (and attributes a custom shape lists in `static templateAttributes`, §12) is never guessed at: it reads like the inside of a JavaScript template literal. Everything is text (quotes, operators, backticks); only `${…}` is code, an expression as in any attribute. The text has the template literal's escapes `\n` (a line break), `\\` (a backslash, so `\\n` shows `\n`) and `\${` (a literal `${`); any other backslash stays as written (`C:\data`). `text="Score: ${ref.score.value} / 3"` is reactive, `text="${floor(t)} s"` animated, a value without `${` is never compiled. While a part is `undefined`, `null` or `NaN` (a `ref` not connected yet), the text draws nothing and isn't hit. An unclosed `${`, an empty `${}` or a part that doesn't compile warns, and the value is shown as written. `text="ref.score.value"` shows those words: write `text="${ref.score.value}"`.

Every other attribute, in this order; most values never reach the compiler. Spaces and line breaks around the value don't count, so a long expression may start on its own line:

1. `#ff0000`, `#fff`: a hex color, kept as text.
2. `` `…` ``: a template literal, always compiled.
3. Words (letters and spaces only): text (`red`, `none`, `Hello World`), except `t` (time), `true` / `false` (booleans) and Math constant names (`PI`: the number). Static CSS colors are text too, never compiled: `rgb()` / `rgba()` with numbers only, `hsl()` / `hsla()` with `%` on saturation and lightness (also the space syntax), and `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()` without nested parentheses. Kilopixel's own `hsl(200, 50, 40)` (no `%`) is compiled. (Compiling a color costs about 90 µs and a cache slot, which a color changed in every frame would pay each time.)
4. One quoted string (`'Hello World'`): the text between the quotes. Escapes aren't read (`'It\'s'` stays raw: write `It's` without quotes, or backticks); a written `\n` stays two characters. Backticks are read by JavaScript: `` `Line 1\nLine 2` `` holds a line break.
5. A number (`100`, `-50`, `0.25`, `.5`).
6. Anything that looks like code: `t`, `ref.`, `toLocal(`, parentheses, brackets, operators next to numbers, `+` next to a quote. Compiled.
7. Anything else: text.

Text with digits next to operators, parentheses or brackets looks like code (`label="Level 2-3"` on a custom shape without templates): quote it (`label="'Level 2-3'"`). Words inside quoted strings are never code: `'Press return: ' + ref.score.value` keeps its `return`, a lone `t` or `ref.a.b` inside quotes adds no dependency.

### 3.2 Expressions

- **JavaScript expressions** evaluated with the scope below. Without the word `return` an expression is returned as it is (`t > 10 ? 'red' : 'blue'`); with it, it is a code block (`if (t < 10) { return 'red'; } return 'blue';`).
- **CSS percentages** inside code are allowed: `hsl(120, 50%, 40%)` works as an expression.
- **Static** (no `t`, no `ref`): evaluated once per element (`x="random() * 1000"` gives each element its own place). **Animated** (uses `t` or a time driver): every frame. **Reactive** (reads `ref.*`, no `t`): in the next frame after a referenced element changed (§3.6). With a motion function (§3.8): also in every frame until its value arrives. A string that doesn't compile warns and is used as text.
- Text inside an expression is quoted: `fill="t > 5 ? 'red' : 'blue'"`, `text="${ref.btn.isHovered ? 'On' : 'Off'}"`. Colors as function arguments are strings too: `dropShadow(0, 20, 20, '#0ff')` (without quotes: a SyntaxError).
- Function calls need no backticks: `fill="hsl(t * 36, 80, 50)"`, `fill="linear(45, ['red', 'blue'])"`.

### 3.3 Scope

| Kind | Names |
|---|---|
| Time | `t` (seconds); drivers §3.4 |
| Math, without `Math.` | `PI`, `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E`, `SQRT1_2`, `SQRT2`, `abs`, `acos`, `acosh`, `asin`, `asinh`, `atan`, `atan2`, `atanh`, `cbrt`, `ceil`, `clz32`, `cos`, `cosh`, `exp`, `expm1`, `floor`, `fround`, `hypot`, `imul`, `log`, `log10`, `log1p`, `log2`, `max`, `min`, `pow`, `random`, `round`, `sign`, `sin`, `sinh`, `sqrt`, `tan`, `tanh`, `trunc` (radians; `Math.cos` works too, docs use the short form) |
| Colors | `rgb(r, g, b)`, `rgba(r, g, b, a)`, `hsl(h, s, l)`, `hsla(h, s, l, a)`: strings; numbers for `s`, `l` get a `%` |
| Gradients | `linear()`, `radial()`, `conic()`, §5.2 |
| Filters | `blur()`, `dropShadow()`, `brightness()`, `contrast()`, `hueRotate()`, `invert()`, `saturate()`, `grayscale()`, `sepia()`, `opacity()`, §5.3 |
| Utilities | `lerp(a, b, f)`, `clamp(v, low, high)`, `map(v, inMin, inMax, outMin, outMax)`, `curve(p, name)` §3.8 |
| Motion | `follow(target, seconds)`, `spring(target, seconds, bounce)`, `ease(target, seconds, curve)`, `tween(seconds, curve, delay)`, §3.8 |
| References | `ref.<id>.<name>`, `toLocal(ref.<id>, '<property>')` §9 |

### 3.4 Time Drivers

`t` is the **stage's** time in **seconds**: 0 at the stage's first draw, then the real time between its frames. A stage plays while it is on screen and not `paused` (§6.1), like an autoplaying video: scrolled out of view and back, or paused and played again, it goes on where it stopped, and any other gap it didn't plan (a hidden tab, a long task) adds at most 0.25 s. So an intro (`w="clamp(t * 200, 0, 800)"`, `tween()`) plays from its start when the stage is seen, also a stage below the fold or mounted later. Each stage has its own `t`. A steady slow frame rate is no pause: a throttled window at 1 fps or a heavy page keeps the speed of its motion (a gap counts in full up to 1 s when the one before it was slow too). `t` is for motion; clocks and countdowns that must keep real time use `time()` (a countdown `60 - t` stops while the stage is out of view). The time can be set, to show a moment or to start again: §6.1. Design: `design/done/2026-12-04_stage_clock_plan.md`.

Each driver takes a duration `d` in seconds and returns 0–1; multiply to scale, add to offset (`r="30 + wave(2) * 70"`, `fill="hsl(loop(5) * 360, 80, 50)"`).

| Driver | Formula | Shape |
|---|---|---|
| `loop(d)` | `(t % d) / d` | sawtooth 0 → 1 |
| `yoyo(d)` | `1 - abs((t % (d*2)) / d - 1)` | linear 0 → 1 → 0 |
| `wave(d)` | `0.5 - cos((t/d) * PI * 2) * 0.5` | smooth 0 → 1 → 0 |
| `bounce(d)` | `abs(sin((t/d) * PI))` | bouncing ball |
| `strobe(d)` | `t % d < d*0.5 ? 1 : 0` | on / off |
| `glide(d)` | `l*l*(3-2*l)`, `l = (t%d)/d` | ease in-out |
| `pulse(d)` | `pow(sin((t/d) * PI), 6)` | sharp spike |
| `glitch(d)` | `abs(sin(floor(t/d) * 437.58)) % 1` | pseudo-random steps |

`time(unit)` reads the local clock, with decimals so hands sweep smoothly: `'ms'` (0–999), `'s'` (0–59.999), `'m'` (0–59.999), `'h'` (0–23.999), `'day'` (0–6, Sunday 0), `'date'` (1–31), `'month'` (1–12), `'year'`. Second hand: `rotate="time('s') / 60 * 360"`; ticking: `floor(time('s'))`; 12-hour hand: `rotate="(time('h') % 12) / 12 * 360"`.

### 3.5 Empty and Removed Attributes (Rule A)

| Incoming | Boolean attribute | `<pxl-var>` `value` | Any other attribute |
|---|---|---|---|
| bare (`''`: `<pxl-polyline closed>`, `toggleAttribute`) | `true` | `''` | the class default |
| removed (`removeAttribute`, a framework dropping `null`) | the default (`false`; `visible`: `true`) | `0` | the class default |

- Boolean attributes are those with a `false` / `true` default: `visible` (the only one that is on), `closed`, `smooth`, `pie`, `anticlockwise`, `labels`. Off are `false`, `0`, `''` from an expression, `null`, `undefined` and `NaN`; every other value is on, so `closed="ref.on.value"` works with 1 and 0, and `closed="strobe(2)"` switches. Text is on, too, whatever it says (`closed="no"`). Examples write `="true"` for readability, except `smooth`, which also takes a number and is written as one (`smooth="1"`).
- The resolved value is static: removing an animated or reactive attribute also stops its animation or its updates.
- **`visible` and `hidden`** (shapes, groups, layers): `visible` is Kilopixel's attribute and takes values and expressions, `visible="ref.open.value"`. `hidden` is HTML's own: there or not, whatever its text says, so `hidden="false"` and `hidden="!ref.open.value"` always hide. An element shows when it has no `hidden`, its `visible` is on and everything around it shows. `ref.<id>.hidden` is `true` while the attribute is there, `ref.<id>.visible` the value of `visible`; handlers assign both. A stage has only `hidden` (§6.1).
- Defaults that are `null` on purpose mean "not set" (rect `r1`–`r4` fall back to `r`; circle `end` / `sweep`: a full circle).
- Not handled: whitespace-only values (`" "` parses to `0`) and invalid values (`miterlimit="abc"`).

### 3.6 References (`ref.*`)

- Every element with an `id` is readable as `ref.<id>.<name>`: its current attribute values (`ref.box.x`), a variable's `ref.speed.value`, a stage's pointer and size (§6.1), states `isHovered` / `isPressed` (§8).
- `ref.player.x` reads `undefined` (not a TypeError) while `player` isn't connected yet; a reader updates in the frame after it connects. Names of `Object.prototype` are no exception: `ref.constructor` is a missing element too.
- **Ids are global for the page,** across all stages. An id that another element already uses warns once per id, and `ref.<id>` reads the element that got the id last; when that one is removed, its readers read `undefined`, also while the other element is still there.
- **Ids in camelCase:** `id="orbitSpeed"`. A hyphen is a minus sign: `ref.orbit-speed.x` reads as `ref.orbit - speed.x`.
- Readers see this frame's values of their targets, whatever the DOM order, also readers that use `t`. A reader that reaches a source on several paths (diamonds) is evaluated once, with all its inputs new.
- **Derived values update in the next frame,** before it is drawn: what is drawn is always current. A handler or script that sets a value and reads one derived from it in its next statement sees the old one (`ref.price.value = 5`, then `ref.total.value`) until the stage has run a frame (a background tab runs none).
- **What nobody sees rests, but whoever reads it gets the right value.** In a hidden shape, group or layer, values that follow `t` stay as they are until it is shown, and need no frames; those that follow other refs keep updating. In a stage out of view or with `hidden`, everything rests, also its time (§3.4). But a value that another element reads is kept current wherever it is, also from another stage: a hidden shape or stage can hold values for others. A script or handler that reads a resting value gets it calculated at that moment. "Hidden" means not shown, by `visible` or `hidden` (§3.5). Two things go on in what is hidden: `visible` itself when it follows `t` (`visible="t > 3"` shows the shape; not with the attribute `hidden`), and motion functions until they arrive (§3.8).
- A self-reference with `t` reads the previous frame's value, so it changes once per frame, not per second: `x="ref.me.x + 1 + t * 0"` moves 60 units per second on a 60 Hz screen and 120 on a 120 Hz screen. To approach a target, use `follow()` (§3.8).
- **A value that fails** (`text="${ref.list.value.join(', ')}"` before the list is there) keeps its last one, and the other values of the element go on. It is tried again when something it reads changes. A warning names the element and the attribute, but only if the value still fails in the next frame, so data may arrive after the elements. With `t` in the expression, the whole element is skipped for the frame (§7).
- A `ref` cycle whose values keep changing (`a = b + 1`, `b = a + 1`) stops after 100 rounds per frame with a warning; a cycle that settles (`a = b`, `b = a`) keeps its values.
- **Setting from handlers** (§8.2): assign, `ref.counter.value++`, `ref.box.r += 10`, `ref.box.fill = 'red'`. An assignment does what the property does (§3.7): numbers and arrays are stored as they are, `null` gives the default, strings are compiled, except `text`, which is literal. A new expression, also for `text`, goes through `setAttribute()` on the element (`this.setAttribute(…)`, `document.getElementById(…).setAttribute(…)`). `ref.<stage>.t` reads and sets the stage's time (§6.1), in handlers only: expressions have `t`. Only attributes can be assigned, not `id` or `pxl-on-*`: a state (`isHovered`), a readout (`tx`, `pN`, a stage's `mouseX`) or an unknown name warns once per element type and name and changes nothing. Assignment works in handlers only; in an attribute it is a SyntaxError.

### 3.7 Properties (JavaScript and Frameworks)

Users' guide: `docs/frameworks.html`. Every observed attribute (not the hyphenated `pxl-on-*`) is also a property: `el.r = 50`, `el.x = '500 + sin(t) * 100'`.

| Value set | Result |
|---|---|
| number, boolean, array, object (a gradient descriptor) | stored as it is: no parsing, no compiling. Arrays are kept by reference and never changed by the engine: assign a new array to change one |
| string | compiled like the attribute string (CSS colors stay text, §3.1). Except template attributes (`text`), below |
| `undefined` / `null` | the default, as a removed attribute; `''` like a bare one |
| a function | not supported: warned once per element, the value stays |
| the same value or string again | nothing happens (no redraw); only an expression with `random()` and without `t` or `ref` gives a new number |

- The getter returns the evaluated value (same as `ref.<id>.<name>`).
- No reflection: a property doesn't write the attribute. The last change wins; setting an attribute to the text it already has is no change.
- **`text` is literal** as a property (so is every template attribute, §3.1): shown as it is, also with `${` and backslashes (`C:\notes` stays one line; a line break is a newline character, `el.text = 'a\nb'` in JavaScript), never compiled, because frameworks bind data to it (compiling would run `alert(1)` or fail on `Q1 - 2024`). Every other string property is code like an attribute value: never pass untrusted strings to them (colors from data: `#hex`, `rgb()` and the CSS color functions stay text).
- Values set before the element upgraded (a script loaded late) are applied on connect, after the attributes, so a framework value wins over server HTML.
- Special: `<pxl-polyline>` `points` (§11.5); `<pxl-var>` `value` also asks for a frame; `<pxl-stage>` `ratio`, `alwaysrender` and `paused` write the attribute (`false`, `null`, `undefined` remove it), its `t` is the current time and writes no attribute (§6.1); `id` and `hidden` are the native ones (they write the attribute; `el.hidden` is on with any text, so an expression, also in a framework, belongs in `visible`).
- Cost: a number property about 0.5 µs per set, `setAttribute()` about 4–5 µs, a new CSS color string about 1 µs. Nothing per frame.

### 3.8 Motion Functions

`follow()`, `spring()` and `ease()` move a value smoothly to its target whenever the target changes: after a click, on hover, behind the pointer. `tween()` runs once, when its element appears. Design: `design/done/2026-10-01_tween_animation_plan.md`.

| Call | Motion |
|---|---|
| `follow(target, seconds = 0.3)` | fast first, then slower; 99 % of the way after `seconds` |
| `spring(target, seconds = 0.5, bounce = 0.3)` | overshoots and settles, a little later than `seconds`; keeps its speed when the target changes on the way. `bounce`: 0 (no overshoot) to 0.9 |
| `ease(target, seconds = 0.3, curve = 'out')` | exactly `seconds` long; a new target starts a new move from the value shown |
| `tween(seconds, curve = 'out', delay = 0)` | 0 → 1 once, from the element's first frame on, `delay` seconds later; scale it with `*` or `lerp()` |

**Curves:** `'linear'`, `'in'`, `'out'`, `'inOut'`, `'back'` and `'elastic'` (both go past 1 on the way), `'bounce'`; an unknown name warns once and is `'out'`. `curve(p, name = 'out')` bends a value from 0 to 1 of your own (a driver, `clamp(t - 1, 0, 1)`, a variable). It has no time and no state, and a value outside 0–1 counts as 0 or 1.

```html
<pxl-circle id="ball" r="100" fill="red" zoom="spring(ref.ball.isHovered ? 1.3 : 1)"></pxl-circle>
<pxl-circle r="20" fill="blue" x="follow(ref.main.mouseX)" y="follow(ref.main.mouseY)"></pxl-circle>
<pxl-text fill="black" text="${round(ease(ref.score.value, 0.5))}"></pxl-text>
<pxl-rect w="40" fill="teal" h="tween(0.5, 'back', 0.1) * ease(ref.sales.value)"></pxl-rect>           <!-- grows in, then follows its data -->
<pxl-circle r="20" fill="red" y="lerp(50, 250, curve(loop(2), 'bounce'))"></pxl-circle>               <!-- drops every 2 seconds -->
```

- **The first value is taken as it is:** nothing moves on load, except with `tween()`. At rest, a motion needs no frames.
- **Targets:** numbers and booleans (`true` is 1). Anything else (a color, `undefined` from a `ref` not connected yet) is passed on as it is, and the next number is a first value again.
- **The state belongs to the element, the attribute and the place of the call in the expression.** A new string on the same attribute goes on from the value shown (`zoom={`spring(${on ? 1.2 : 1})`}` in a framework); a static value ends it. An element moved in the DOM keeps its state, also in another stage. One call inside a loop or `map()` has one state for all rounds.
- **`tween()` runs once per element:** a finished one stays at 1, also with a new string. It plays again in a new element, after a static value, or when the stage's time is set back (§6.1). For something that opens and closes, use `ease()` or `spring()`: `ref.open.value ? tween(0.5) : 0` moves only the first time.
- **Hidden elements move too,** also in a hidden group and with `t` in the same expression: a motion goes on until it arrives. So `<pxl-group visible="ref.open.value">` with `zoom="ease(ref.open.value ? 1 : 0)"` on a shape inside plays at every opening; a `tween()` there is over before the group is shown.
- `seconds` of 0, below 0 or `NaN`: no motion, the target at once (`tween()`: 1, after its delay). A negative delay starts partway. `rotate` from 350 to 10 turns back the long way.
- In attributes only, not in handlers: a handler changes the target.
- **With time drivers:** added (`spring(ref.y.value) + wave(2) * 20`), as the size of a wave (`wave(2) * ease(ref.on.value ? 50 : 0, 1)`), or around a driver that steps (`rotate="spring(floor(t) * 6)"`). Not as the duration: `wave(ease(ref.speed.value))` runs through many waves at once, because drivers divide the whole time `t` by it. A target that changes in every frame restarts `ease()` each time: use `follow()` or `spring()`. `follow(loop(4) * 360)` turns all the way back when `loop()` starts again: use `t * 90`.

## 4. Compositing

- **Layers use CSS** on their canvas: `alpha` → `opacity`, `blend` → `mix-blend-mode` (`source-over` → `normal`, `lighter` → `plus-lighter`), `filter` → `filter`. The finished canvas is composited with the layers below and the page; shapes inside don't inherit these values. A value CSS doesn't know (`blend="xor"`) counts as the default. Changing them (animated, a property, a `ref`) doesn't redraw the layer's shapes.
- **Shapes use the canvas context**, in this order after the transform: `alpha` multiplies `globalAlpha` (below 0 counts as 0); `mask` or `blend` set `globalCompositeOperation` (`mask` wins); `filter`; shadow (`shadowcolor`, `shadowblur`, `shadowx`, `shadowy`, only when `shadowcolor` is set). They affect how the shape combines with the shapes drawn before it in the same layer.
- **A plain group only moves its shapes. A group with an effect becomes one picture:** its shapes are drawn together, and the effects of the group, the same eight as a shape's, apply to the finished picture. So overlapping shapes fade as one (`<pxl-group alpha="0.5">`), and the shadow is that of the whole silhouette.
  - **Inside a plain group** a shape's `blend` mixes with everything drawn before it in the layer, as without the group. In a group with an effect it mixes only with the shapes of that group. An effect counts as soon as it is set, also with its default value (`alpha="1"`), so no color jumps at the end of a fade.
  - **A `mask` always cuts only its own group:** `<pxl-group>` around a picture and the shape that cuts it leaves the rest of the layer alone. Several shapes that cut together: a group with `mask`.

  ```html
  <!-- The gradient shows only inside the two circles; the rest of the layer stays as it is -->
  <pxl-group>
    <pxl-rect x="500" y="300" w="600" h="400" fill="linear(45, ['orange', 'purple'])"></pxl-rect>
    <pxl-group mask="destination-in">
      <pxl-circle x="400" y="300" r="150" fill="black"></pxl-circle>
      <pxl-circle x="600" y="300" r="150" fill="black"></pxl-circle>
    </pxl-group>
  </pxl-group>
  ```

- **`blend`** (layers, groups, shapes) mixes colors (`screen`, `multiply`, `overlay`, `lighter`, …). **`mask`** (groups and shapes) is alpha compositing and clipping (`destination-in`, `destination-out`, `source-atop`, …): CSS `mix-blend-mode` has no such modes.
- **Shadows** on shapes and groups. One shadow of a layer's whole silhouette: `filter="dropShadow(…)"` on the layer.
- **Isolated shapes:** a shape that draws more than once (fill and stroke, arrowheads, several text lines, a grid's major lines and labels) and has `mask`, `blend`, `filter` or a visible shadow is drawn as one unit, like an SVG group: its own fill isn't masked away by its stroke, its stroke casts no shadow onto its fill. `alpha` stays per draw call, except on an arrow (§10). Its shadow and filter are right at the stage's edge too, also when part of the shape is outside (except in Firefox, which cuts off a `dropShadow()`, or a shadow together with a `filter`, of what is outside a canvas). An isolated grid, or a custom shape without `getBoundingBox()`, covers the whole layer. All of this also holds for a group with an effect. A mask that erases what it doesn't cover (`destination-in`, `source-in`, `source-out`, `destination-atop`, `copy`) erases everything when nothing of the shape or the group can be seen: a circle with `r="0"`, an empty text, outside the stage, `alpha="0"`, an empty group. So a mask can grow from nothing. `visible="false"` erases nothing.
- **Cost of effects:** on a **layer**, `filter`, `blend` and `alpha` cost little. On a **shape**, a `filter`, or a shadow when the shape is isolated, costs the GPU several passes, however small the shape is. A **group** with an effect costs as much as one isolated shape with it, however many shapes are inside; a plain group costs nothing, and one at `alpha="0"` isn't drawn at all. So:
  - The same filter for a whole layer goes on the layer, not on each shape; for some shapes of a layer, on a group around them.
  - Shapes that stand still get their own layer: a layer redraws all its shapes when one changes.

  On a laptop's built-in GPU at pixel ratio 2, about 30 small moving shapes with a blur, or with a stroke and a shadow, stay near 60 fps; 100 blurred ones drop to about 25. Without a GPU, effects cost far more (§13).

## 5. Colors, Gradients, Filters

### 5.1 Colors

Any CSS color string, or the scope functions `rgb()`, `rgba()`, `hsl()`, `hsla()` (§3.3). `none` / `transparent` for `fill` or `stroke` draw nothing.

### 5.2 Gradients

`linear()`, `radial()` and `conic()` return descriptors; the gradient is built at draw time in the shape's bounding box (path geometry without the stroke). A static gradient is built once, an animated one in every frame (≈ 0.8 µs).

**Color stops** (second argument of all three): `['red', 'yellow', 'blue']` (evenly spaced) or `[0, 'red', 0.8, 'blue', 1, 'yellow']`. Offsets are clamped to 0–1 (an overshooting animated stop parks at the end; `NaN`, e.g. a `ref` not connected yet, becomes 0).

- **`linear(angle, colors)`**: degrees in canvas orientation, `0` left → right, `90` top → bottom (CSS `0deg` points up). The line goes through the box center with half-length `|w/2·cos| + |h/2·sin|`, reaching the farthest corners like CSS. **`linear([x1, y1, x2, y2], colors)`**: relative to the box, `[0, 0]` top-left, `[1, 1]` bottom-right.
- **`radial(config, colors)`**, config with 1, 3 or 6 values (the arguments of `createRadialGradient`), centers relative to the box:

| Values | Meaning |
|---|---|
| `radial([r1], …)` or `radial(r1, …)` | centered `(0.5, 0.5)`, radius `0` → `r1` |
| `radial([x0, y0, r1], …)` | centered on `(x0, y0)`, `0` → `r1` |
| `radial([x0, y0, r0, x1, y1, r1], …)` | start circle and end circle: off-center highlights, cones, hollow cores |

  A radius is a logical number (`200`, drawn as `|r × u|`); a side (`'top'`, `'bottom'`, `'left'`, `'right'`: the perpendicular distance from the center to that edge, e.g. `'top'` = `y · h · u`); a point on the box (corners `'top-left'` …, edge midpoints `'top-center'` … also written `'center-top'`: the straight distance to it); or a CSS keyword `'closest-side'`, `'farthest-side'`, `'closest-corner'`, `'farthest-corner'` (the `closest-` ones are at least `0.001`, so a center on an edge still draws).
- **`conic(angle, colors)`**: start angle in degrees around the box center; **`conic([angle, cx, cy], colors)`** with a center relative to the box.
- **Stroke gradients:** each side of the gradient area is at least `strokewidth`, centered on the box: a line or flat polyline (a box side of `0`) still gets a visible gradient. Fill gradients use the box.

### 5.3 Filters

`filter` takes CSS filter strings written with the helpers, which add the units: `blur(radius)` and `dropShadow(x, y, blur, color = '#000')` in logical lengths (scaled by `u`); `brightness`, `contrast`, `invert`, `saturate`, `grayscale`, `sepia`, `opacity` in percent; `hueRotate(deg)`. Several filters: an array, `filter="[blur(2), dropShadow(0, 0, wave(2) * 15, 'red')]"`. Animated: any expression, `filter="blur(wave(2) * 10)"`. On a shape or group, `filter` uses the canvas's `ctx.filter`, which Safari has only behind its "Canvas Filters" feature flag, off by default: without it the shape or group is drawn unfiltered, and the console shows one warning per page, naming the first one (TODO "Shape Filters in Safari"). A layer's `filter` is CSS and works everywhere.

Every `px` value in the final string is multiplied by `u`, also in backticks (`` `blur(${t * 10}px)` ``): `px` means logical units. `%` and `deg` aren't scaled. Backticks are only needed for filters without a helper (`url(#svgFilter)`); there a missing unit makes the whole string invalid, and the browser ignores it silently.

## 6. Stage, Layer, Group

### 6.1 `<pxl-stage>`

| Attribute | Default | Meaning |
|---|---|---|
| `ratio` | `16 / 9` | CSS `aspect-ratio`; an expression (`10 / 3`); bare or removed: `16 / 9` |
| `alwaysrender` | `false` | `true` or bare: keep rendering when scrolled out of view (normally an `IntersectionObserver` pauses it, also inside scroll containers) |
| `paused` | `false` | `true` or bare: the stage clock `t` stops and nothing animated asks for frames (motion, `time()`, `maxfps` windows), like a paused `<video>`; changes are still drawn at once (hover, handlers, attributes), so a play button on the stage works. Removed, the stage goes on where it stopped. A stage paused from the start draws its first picture (`t = 0`, or the time in its attribute `t`). Motion started while paused (`spring()` to a new target) moves after play. Toggle in a handler: `ref.main.paused = !ref.main.paused`. A paused stage without interaction adds the HTML `inert` attribute. Design: `design/done/2026-12-17_stage_paused_plan.md` |
| `t` | not set | a number of seconds: the stage goes to this time when the attribute is set or changed. `<pxl-stage paused t="3">` is a still picture at 3 seconds |

**Setting the time:** with the attribute `t`, the property (`stage.t = 3`; read, it is the current time) or in a handler: `ref.main.t = 0` plays again from the start, `ref.main.t += 1 / 60` goes one frame forward. Design: `design/done/2026-12-20_settable_t_plan.md`.

- **The picture is the one that playing to this time shows,** also for motion functions (§3.8): they are replayed without being drawn. A playing stage goes on from there.
- **Back means: the scene as it is now, started at 0.** Clicks and changes by JavaScript are neither undone nor repeated, so a motion started by a click stands at its target after going back. Going forward, it moves on.
- **It is drawn at once.** A time in the HTML waits for the stage's first draw, as does one set without a width (`display: none`). Where the browser runs no frames (a background tab, the hidden browser of a test tool or an AI assistant), `stage.t = 3` from a script draws, also when `t="3"` is already in the HTML.
- **Values:** a number, also as text or as an expression that isn't live (`10 / 4`, no `t`, time driver or `ref`); a negative one is 0. Anything else (`null`, `false`, text, an empty or removed attribute) changes nothing, nor does the text the attribute already has: to start again, use the property or a handler.
- **Far jumps:** of the time in between, the last 5 s are replayed exactly, the time before in larger steps. Then motions whose target keeps moving can be slightly off, and self-references with `t` that add up (§3.6) are wrong, because they count frames.
- **Cost:** going back replays every motion in the stage, 0.2 to 0.3 ms each: a time slider is smooth with a few dozen of them. Without motion functions, a jump costs a frame.

Readable as `ref.<stage>.*`: `mouseX`, `mouseY` (pointer in stage units; the middle of the stage until a pointer comes, and the last position after it leaves; in a transformed group: `toLocal()`, §9), `isHovered`, `paused`, `width` (always 1000), `height` (`1000 / ratio`), and the monitor's `fps`, `renderAvg`, `renderMax`, `load` (§13). `toLocal(ref.<stage>, …)` gives only the pointer (§9).

- Default styles: `display: block`, `position: relative`, `width: 100%`; any page CSS wins. Only `aspect-ratio` is written inline.
- `hidden` is the HTML attribute, not an expression, and there is no `visible` (a stage's attributes aren't live): the stage disappears from the page (also when the page's CSS sets its `display`) and pauses, as when scrolled out of view.
- A parent that sizes itself to its content (centered flex item, `inline-block`, absolute card) would give the stage 0 width: it then reports 300 px like `<canvas>` (custom state `:state(fallback)`, shrinkable as a flex or grid item).
- **Accessibility:** a canvas is invisible to screen readers. A stage is an element: `role="img"` and `aria-label="…"` describe a picture, and `aria-hidden="true"` hides a decorative one. A chart's data goes into HTML next to the stage, for example a table; not into a layer of a stage with `role="img"`, because screen readers may skip everything inside a picture. `aria-label` is plain HTML: `${…}` isn't evaluated in it. Shapes can't get the keyboard focus, so an important `pxl-on-click` also needs an HTML `<button>`.

### 6.2 `<pxl-layer>`

The ten transform attributes (§2), `alpha` (`1`), `blend` (`'source-over'`), `filter` (`'none'`), `visible` (`true`; it takes HTML placed in the layer along), `hidden`, `maxfps` (`0`, below). Its canvas fills the stage (`position: absolute; inset: 0`). Compositing values are CSS (§4). A layer redraws only in frames where something in it changed (a `floor(t)` clock: once per second; a finished `clamp(t * 100, 0, 300)`: never again; a gradient or list with the same content as before is no change, except a list that holds objects), and a static layer costs nothing per frame. One change redraws the whole layer, so put shapes that change into their own layer. Layers don't nest: a layer inside another warns once, because its canvas covers the outer one; place layers side by side (they stack in DOM order). Readable as `ref.<layer>.*`: its attributes and the monitor's `fps`, `renderAvg`, `renderMax`, `load` (§13).

**`maxfps`:** at most this many updates and redraws per second (`maxfps="12"`); `0`, bare, removed, negative, `NaN`, `Infinity`: no limit. A ceiling, not a rate: a machine that manages 20 shows 20. The sleep between windows counts in full in `t` (§3.4), so motion keeps its speed at any rate.

- **For layers that change in every frame with `t`** (a slowly shifting background, drifting particles) next to a layer that needs every frame. A layer that only reacts (refs, properties, `setAttribute()`) already redraws only on a change, so there `maxfps` only adds delay: a change after an idle period longer than one interval draws in the next frame, one that follows another within one interval waits for the window, up to `1 / maxfps`. One reactive use: a heavy layer redrawn on every slider move, where `maxfps="10"` combines the moves. Rule of thumb: 10 or more on a layer that reacts to the user; no `maxfps` on a layer with clickable shapes that move.
- **Outside its window** the layer is neither evaluated nor drawn, also its CSS (`alpha`, `blend`, `filter`) and changes from JavaScript (`el.x = 200` stores the value at once; the layer draws it at its next window, a full-rate reader of it in the next frame). `maxfps` limits how often the layer draws, not how correct its values are: those that others read (`ref.*`, `toLocal()`) and those that follow other refs stay current in every frame; values that follow `t` and nobody reads step at the layer's rate. Hit testing uses the current values, so a shape may be hit up to one interval before it is drawn there.
- Not throttled: the first draw and the draw after a resize; interaction (handlers fire at once); other layers. Setting `maxfps` redraws nothing and takes effect at once (the next window is one new interval after the last); it may be an expression. A stage whose only work is throttled layers waiting for their window sleeps until shortly before it (no empty frames), unless someone reads a value with `t` in one of them.
- **The average, not the peak:** all layers of a page draw in the same frame, so one draw longer than a frame still makes the others stutter, once per draw (`renderMax`, §13).

### 6.3 `<pxl-group>`

The ten transform attributes, the effects with a shape's defaults (`alpha`, `blend`, `mask`, `filter`, `shadowcolor`, `shadowblur`, `shadowx`, `shadowy`, §4, §7), `visible` (`true`), `hidden`, the handlers (§8.2); states `isHovered`, `isPressed` (§8.1). Without an effect the group only transforms (§4). `visible="false"` hides everything inside; what that means for the values: §3.6.

## 7. Shapes: Common Attributes

Every shape: the ten transform attributes and

| Attribute | Default | Meaning |
|---|---|---|
| `fill` | `null` | color or gradient (§5); `none` / `transparent`: no fill |
| `stroke` | `null` | color or gradient |
| `strokewidth` | `1` | scaled by `u`; `0`: no stroke |
| `linecap` | `'butt'` | `butt`, `round`, `square` |
| `linejoin` | `'miter'` | `miter`, `round`, `bevel` |
| `miterlimit` | `10` | |
| `linedash` | `null` | dash pattern, scaled by `u`: an array `"[20, 10]"` (brackets required; `"20, 10"` stays text; expressions inside: `"[wave(2) * 20, 10]"`), one number `"20"`, or solid: `"none"`, `"0"`, removed. As a property: `el.linedash = [20, 10]`; `null` resets. `setAttribute('linedash', [20, 10])` gives the string `"20,10"` (no pattern), `setAttribute('linedash', null)` the string `"null"` |
| `dashoffset` | `0` | scaled by `u` |
| `alpha`, `blend`, `mask`, `filter` | `1`, `'source-over'`, `'none'`, `'none'` | §4 |
| `shadowcolor`, `shadowblur`, `shadowx`, `shadowy` | `null`, `0`, `0`, `0` | lengths in logical units |
| `visible` | `true` | off: not drawn, not hit, its values with `t` rest (§3.5, §3.6) |
| `hidden` | not set | the HTML attribute: there, it hides, whatever its value (§3.5) |
| `pxl-on-click`, `-enter`, `-leave`, `-down`, `-up`, `-move` | | handlers, §8.2 |

States `isHovered`, `isPressed` (§8.1). Fill first, then stroke on top (half the stroke width covers the fill). A shape with neither `fill` nor `stroke` is invisible. A shape that throws while drawing, or in a value with `t`, is skipped for that frame with a warning (at most 3 per element); the rest of the frame goes on. A value without `t` that fails: §3.6.

## 8. Interaction

### 8.1 States (for Expressions)

`isHovered`: the pointer is over the shape; on a group, over any shape inside it (like `:hover` on a parent). `isPressed`: a press started on it (or inside the group) and isn't released yet, wherever the pointer is now. Every shape and group has them; layers don't (`ref.<stage>.isHovered` covers the stage). Readers are drawn in the same frame as the pointer change.

```html
<!-- A button: handler and states on the group, so the label belongs to it. The hand comes with pxl-on-click -->
<pxl-var id="counter" value="0"></pxl-var>
<pxl-group id="btn" x="500" y="300" zoom="ref.btn.isPressed ? 0.95 : (ref.btn.isHovered ? 1.05 : 1)"
  pxl-on-click="ref.counter.value++">
  <pxl-rect w="120" h="50" r="10" fill="ref.btn.isPressed ? '#222' : (ref.btn.isHovered ? '#555' : '#888')"></pxl-rect>
  <pxl-text text="Add" size="20" fill="#fff"></pxl-text>
</pxl-group>
```

### 8.2 Handlers (`pxl-on-*`)

JavaScript statements in an attribute of a shape or group, with the expression scope, `ref` and `this` = the element. Their `ref` assigns (`ref.counter.value++`, §3.6). `ref.<id>` of a missing element is `undefined` there, so reading through it throws (logged, below): by the time a handler runs its targets are connected, and a missing one is a typo or a removed element. For one that may be missing: `ref.tip?.x`, `if (ref.tip) …`. Each handler is a listener for a DOM event:

| Attribute | Event | Runs when |
|---|---|---|
| `pxl-on-click` | `click` | a click on the shape; on a group, on any shape inside it |
| `pxl-on-enter` / `pxl-on-leave` | `pointerenter` / `pointerleave` | the pointer enters / leaves the shape, or the group as a whole |
| `pxl-on-down` / `pxl-on-up` | `pointerdown` / `pointerup` | a press starts / ends over the shape |
| `pxl-on-move` | `pointermove` | the pointer moves over the shape (at most once per frame) |

- They run in the DOM's order with framework listeners: the shape's, then its groups' outwards; a framework listener's `stopPropagation()` stops the outer ones. No event object.
- Not `onclick`: that is the browser's own handler attribute (page JavaScript, no `ref`), and frameworks treat `on…` names as their listeners. A plain `onclick` on a shape runs on Kilopixel's `click`, as browser code.
- A handler that throws is logged (`[pxl] <pxl-rect id="btn"> pxl-on-click failed:` with the stack); the other listeners still run. One that isn't valid JavaScript is logged when it is set (`… pxl-on-click doesn't compile:` with its source) and does nothing. Removed or empty: no listener. Any `click` runs it, also `shape.click()`.

### 8.3 DOM Events (for JavaScript and Frameworks)

Shapes and groups get real DOM events, so `addEventListener()`, React `onClick` / `onPointerEnter`, Vue `@click`, Angular `(click)`, Svelte, Solid, Lit, Alpine and htmx work on them as on HTML elements:

| Events | When |
|---|---|
| `pointerdown`, `mousedown`, `pointerup`, `mouseup`, `click`, `dblclick`, `contextmenu` | when the browser's event arrives, hit-tested at its own position. Over a shape, listeners see one event with the shape as `target`; over empty space the browser's event passes unchanged (target: the layer) |
| `pointerover`, `pointerout`, `pointerenter`, `pointerleave` and the `mouse…` versions | when the hovered shape changes; enter / leave also on every group entered or left, outermost first. `relatedTarget`: the shape left or entered, or the layer for empty space. The layer gets `pointerout` when the pointer moves onto a shape and `pointerover` when it moves off (React builds `onPointerEnter` / `onPointerLeave` from those) |
| `pointermove`, `mousemove` | once per frame while the pointer moves over a shape; `movementX` / `movementY` summed since the last one |

- `preventDefault()` reaches the browser's event (no mouse events after `pointerdown`, no context menu).
- **Click target:** the nearest shape or group that holds both the press and the release; pressed on one shape and released on another (outside a common group), Kilopixel sends no click. A click without a press (synthetic) goes to the shape under it.
- `offsetX` / `offsetY` equal `clientX` / `clientY`: use `clientX`, or `ref.<stage>.mouseX` / `mouseY` for stage units.
- `setPointerCapture()` on a shape works (drags). Multi-touch: hover, `isPressed` and `mouseX` follow the primary pointer; other touches get their own presses, releases and clicks. A release outside the stage ends the press; `pointercancel` (touch scrolling) too, without a click.
- **Position on the page:** `getBoundingClientRect()` of a shape or group returns its box in page pixels, like an HTML element's (an HTML tooltip at a shape, a check whether a label fits). A shape: its path with half the stroke width around it; arrowheads, miter corners, shadows and filters aren't counted, an arc gives the box of its full circle, a rotated shape the box around its rotated box. A group: the box around its visible shapes. Empty (all 0): hidden, not on a layer, a text without content, a grid (it has no edge), a custom shape without `getBoundingBox()`. Values set from JavaScript count at once; values that follow `t` or `ref.*` are those of the last frame. It runs only when called; reading it after a style change forces the browser's layout, as for any element, so read all boxes first, then write styles.
- **Known limits:** capture listeners above the stage (React `onClickCapture`) see the browser's click before Kilopixel's; CSS `:hover` never matches a shape; shapes take no keyboard focus; test tools that click an element (`page.click('pxl-circle')`) need coordinates.

### 8.4 What Is Hit

- Every visible shape, like elements in the DOM: no registration needed. The hit area is the shape's own path with its stroke width (text: its bounding box, padded by half the stroke; nothing when it shows nothing). Alpha, blend, mask, filter and shadows don't change it: a shape with `alpha="0"` is still hit. The topmost shape wins; a group's shapes are part of it.
- Out of hit testing: CSS `pointer-events: none` on a shape, group or layer (inherited; `auto` on a shape inside brings it back, as in the DOM); hidden shapes, groups, layers (§3.5); layers hidden by CSS. `<pxl-grid>` has `pointer-events: none` by default (it covers the stage).
- A decoration on top of a clickable shape catches the pointer too: give it `pointer-events: none`, or put both into a group with the handler on the group (`examples/test37.html`).
- A shape that moves under a resting pointer is hovered within 0.2 s, and one that leaves it no longer is, also when nothing else on the stage moves.

### 8.5 Cursor

Only CSS: the hovered shape's computed `cursor` (inherited from its groups, layer, stage). `[pxl-on-click], [pxl-on-down], [pxl-on-up]` get `cursor: pointer` from the default styles (overridable; inherited by a group's shapes). A framework listener gets no hand by itself: `style="cursor: pointer"` or Tailwind `cursor-pointer`. Reading `isPressed` gives no hand.

## 9. Coordinate Mapping (`toLocal`)

`toLocal(target, property)` gives a target's frame in the caller's parent space: the space where the caller's own `x`, `y` are read, so the result is directly an attribute value. Readers update in every frame the stage runs, so they follow either side. The target must be in the reader's stage: another stage's frame doesn't move with this one.

| Property | Meaning |
|---|---|
| `'x'`, `'y'` | the target's pivot (without its offset) |
| `'dx'`, `'dy'` | its offset vector, turned into the caller's space |
| `'tx'`, `'ty'` | its drawn position: `'x' + 'dx'` |
| `'rotate'` | direction of its x axis, degrees |
| `'scalex'` | length of its x axis (all zooms included) |
| `'scaley'` | height perpendicular to it, signed (negative: mirrored) |
| `'skewx'` | lean of its y axis, degrees |
| `'mouseX'`, `'mouseY'` | only of the reader's stage: the pointer in the caller's space (below) |
| `'zoom'` | total uniform zoom (area factor as a length; `zoom="2"` inside a layer with `zoom="1.5"`: 3): exact while nothing between is stretched, otherwise read `'scalex'` / `'scaley'` |

- **Totals, not attributes:** a target with `zoom="2"` reports `'scalex'` 2, one with `scalex="2"` reports `'zoom'` 1.41. `'skewy'` isn't offered (not unique; always 0). Unknown literal names warn once at compile time; at run time they return `0`.
- **Clone rule** (exact copy of a frame from another space): `x="toLocal(ref.el, 'x')" y="toLocal(ref.el, 'y')" rotate="toLocal(ref.el, 'rotate')" skewx="toLocal(ref.el, 'skewx')" scalex="toLocal(ref.el, 'scalex')" scaley="toLocal(ref.el, 'scaley')" dx="ref.el.dx" dy="ref.el.dy"`, `skewy` and `zoom` left at their defaults (`zoom="1.1"`: an outline 10 % larger).
- **Variant:** `'tx'` / `'ty'` with the same four frame values and no `dx` / `dy` draws the same shape around the drawn position: the copy's own `zoom` or `rotate` then acts around the shape (outlines), with `'x'` / `'y'` + `dx` / `dy` around the target's pivot (orbits).
- Use `'tx'` / `'ty'` to connect drawn positions (lines between shapes), `'x'` / `'y'` for the pivot (orbit rings). `ref.el.tx` is the same as `toLocal(ref.el, 'tx')` only for a reader in the same space.
- **The pointer in a transformed group or layer:** `ref.<stage>.mouseX` counts in stage units, a shape's `x` in its group's. `x="toLocal(ref.main, 'mouseX')" y="toLocal(ref.main, 'mouseY')"` puts the shape under the pointer, also inside `follow()`. Write it on the shape itself: a `<pxl-var>` outside the group converts into its own space.
- Targets: shapes, groups, layers, and the reader's stage for the pointer (its other names, and another stage, give `0`). A target not connected yet gives `undefined`, a `<pxl-var>` `NaN`: a shape placed by it isn't drawn (§2).

```html
<pxl-line x1="toLocal(ref.planet, 'tx')" y1="toLocal(ref.planet, 'ty')" x2="0" y2="0" stroke="white"></pxl-line>
<pxl-circle x="toLocal(ref.planet, 'tx')" y="toLocal(ref.planet, 'ty')"
  r="ref.planet.r * toLocal(ref.planet, 'zoom') + 10" stroke="white" fill="none"></pxl-circle>
```

## 10. Arrowheads

On `<pxl-line>`, `<pxl-polyline>`, `<pxl-circle>`, `<pxl-ellipse>`: `arrowstart`, `arrowend` (size, or `'auto'` = `strokewidth × 3.6`; `≤ 0`: none; default `0`), `arrowstyle` (`'filled'` default, or `'line'` chevrons).

- An equilateral triangle (60° tip); the size is its side, the base width. Length tip to base `size × cos 30° ≈ 0.866 × size`. No minimum size.
- The tip ends where the line cap ends: at the end point for `butt`, `strokewidth / 2` beyond it for `square` and `round`.
- The stroke under a head is shortened so it never shows beside or in front of it; a dashed stroke keeps the dashes of the same path without heads (a start head doesn't move them). Chevrons follow the shape's `linejoin` and stay sharp with a low `miterlimit`; they are always solid, also on dashed strokes. Heads use the stroke's color or gradient.
- **Translucent arrows:** the shaft ends inside its head (so no seam shows), and `alpha` between 0 and 1 draws the arrow as one unit (isolated, §4), so it comes out even. A translucent color (`rgba(…)`, a gradient to transparent) is translucent in each draw call: the overlap under a head shows darker. Each translucent arrow costs an isolated draw; for many, `alpha` on their layer is cheaper (one CSS opacity, §1).
- **Open, stroked paths only:** ignored with `pie`, `closed`, rings (`ir`, `irx` / `iry`), closed polylines, and without `stroke` (or `strokewidth="0"`). A full 360° sweep with arrows stays an open arc.
- A path shorter than both shortenings shows only the heads. A 2-point polyline is straight even with `smooth`.
- Polyline heads skip short end segments, so a tiny last step (noisy data) doesn't turn them: up to half the stroke width in all, never the last segment left. The head sits on the last point kept, where a smooth curve ends freely. No heads if all points are equal.
- On `smoothstyle="natural"`, keep the last segment at least half as long as the one before: a shorter one turns the head away from the shaft. Points computed at equal steps meet this by themselves.
- Geometry and formulas: `reference/ENGINE.md` "Arrowheads".

## 11. Shapes

Each shape draws around `(0, 0)` after its transform; the bounding box is in its own units (gradients use it, hit testing pre-checks it).

### 11.1 `<pxl-circle>`

Bounding box `±r`.

| Attribute | Default | Meaning |
|---|---|---|
| `r` | `0` | outer radius |
| `ir` | `0` | inner radius; > 0 draws a ring |
| `start` | `0` | start angle, degrees |
| `end` | `null` | end angle, degrees, absolute: the arc goes from `start` to `end` clockwise (anticlockwise with `anticlockwise`); an `end` behind `start` that way covers the rest of the turn (`start="0" end="-10"`: 350°), 360 or more ahead a full circle |
| `sweep` | `null` | angle relative to `start`, wins over `end`; neither set: full circle. Signed: positive goes clockwise, negative anticlockwise; the arc covers `abs(sweep)` degrees (360 or more: full circle) |
| `pie` | `false` | lines from the arc ends to the center (not on a full circle) |
| `closed` | `false` | a chord between the arc ends |
| `anticlockwise` | `false` | mirrors the direction: of the sweep's sign, or from `start` to `end` |
| `arrowstart`, `arrowend`, `arrowstyle` | `0`, `0`, `'filled'` | §10 |

A sweep that overshoots below 0 (`spring()`, the curves `'back'` and `'elastic'`) shows a sliver on the other side of `start` until it settles; `max(0, spring(…))` clamps it.

### 11.2 `<pxl-ellipse>`

The circle's attributes and defaults, with `rx`, `ry` instead of `r` and `irx`, `iry` instead of `ir` (all `0`). Bounding box `±rx`, `±ry`.

### 11.3 `<pxl-rect>`

Bounding box `{ left: -w·ax, right: w·(1 − ax), top: -h·ay, bottom: h·(1 − ay) }` (`ax`, `ay` from the anchor).

| Attribute | Default | Meaning |
|---|---|---|
| `w`, `h` | `0` | width, height (negative: mirrored) |
| `r` | `null` | radius of all corners |
| `r1`–`r4` | `null` | per corner (top-left, top-right, bottom-right, bottom-left), falling back to `r`; negative counts as `0` |
| `anchor` | `'center'` | the point of the rect at `x` / `y`: `center`, `top-left`, `top`, `top-right`, `left`, `right`, `bottom-left`, `bottom`, `bottom-right` (proportions 0 / 0.5 / 1 of `pxl.anchorX` / `pxl.anchorY`). An unknown name draws nothing |

### 11.4 `<pxl-line>`

`x1`, `y1`, `x2`, `y2` (`0`), arrowheads (§10). Bounding box: min / max of the end points.

### 11.5 `<pxl-polyline>`

| Attribute | Default | Meaning |
|---|---|---|
| `points` | none | `"x,y; x,y; …"`, see below |
| `closed` | `false` | closes the path (strict: bare or `"true"`, not `"1"`) |
| `smooth` | `false` | a curve through the points; a number scales every handle (`true` = `1`, `0` straight, negative: loops) |
| `smoothstyle` | `'centripetal'` | how the curve bends: `'centripetal'` or `'natural'`, see Smoothing; any other value draws `'centripetal'`; no effect without `smooth` |
| `mode` | `'absolute'` | `'relative'`: each point is relative to the previous one |
| `arrowstart`, `arrowend`, `arrowstyle` | `0`, `0`, `'filled'` | §10, open polylines only |

- **Points:** semicolons between points, commas between x and y; each coordinate is its own expression and animates on its own: `points="100,wave(2)*200; 200,wave(3)*200; 300,0"`. Commas inside parentheses belong to the expression (`min(a, b)`). An x without its y is dropped. At least 2 points.
- **`points` property:** a string like the attribute, or an array, flat `[x0, y0, x1, y1, …]` or pairs `[[x0, y0], …]`, each coordinate a number or an expression string; an incomplete pair ends the list. With the same number of coordinates nothing is allocated (200 numbers: about 20 µs; `setAttribute()` with the same points about 110 µs). Reading `el.points` returns the evaluated coordinates, flat, in a new array.
- **Invalid coordinate** (a `ref` not connected yet, `NaN`, a division by zero): the polyline draws nothing and isn't hit until all are valid, without a warning.
- **Smoothing:** `smooth` says how much the curve bends, `smoothstyle` how. `'centripetal'` (a centripetal Catmull-Rom spline, alpha 0.5, like D3 `curveCatmullRom`) suits points placed by hand or measured: the curve stays close to the straight path, also where the spacing changes, and a point moves only the segments next to it; free ends of an open path get no handle, and handles shrink continuously as points move together. `'natural'` (a natural cubic spline, like D3 `curveNatural`) suits points computed at equal steps (a formula, values at a fixed rate): the bend changes smoothly through every point, so a wave from a few points looks clean, and free ends run out without a bend; each point moves the whole curve a little, and next to a much shorter segment the curve swings out past the points, so keep the segments about equally long. Its curve is the one at `smooth="1"`: another number scales its handles as in the default, so the bend gets steps, and above 1 its handles, longer than the default's, swing out much sooner (the default comes closest to a round shape at about 1.5). In both, a point written twice makes a corner (`natural` splits the curve there, each part with free ends), and ending on the start point makes a corner there: for a smooth loop use `closed` and write each point once (`closed` only adds the closing segment). A 2-point polyline is straight. Design: `design/done/2026-11-11_polyline_smoothstyle_plan.md`.
- **Reading points (internal, not in the public docs):** `ref.<id>.pN` is coordinate N (point k: `p(2k)`, `p(2k+1)`), as written: before the polyline's own transform (same-space readers only), offsets in relative mode, `undefined` for a removed coordinate. The docs recommend a `<pxl-var>` read by both shapes instead.

### 11.6 `<pxl-text>`

| Attribute | Default | Meaning |
|---|---|---|
| `text` | `''` | a template (§3.1), like the inside of a template literal: `${…}` inserts a value, `\n` breaks lines, `\\` and `\${` escape. As a property: literal (§3.7), only newline characters break lines |
| `size` | `16` | font size, logical units |
| `font` | `'sans-serif'` | font family, or several with commas as in CSS (`Press Start 2P, monospace`); `monospace` is Menlo where it is installed (Apple devices) |
| `weight` | `'normal'` | `normal`, `bold`, `100`–`900` |
| `fontstyle` | `'normal'` | `normal`, `italic`, `oblique` |
| `align` | `'center'` | `center`, `start`, `end`, `left`, `right` |
| `baseline` | `'middle'` | `middle` (the middle of the em box, so a label doesn't move when its characters change), `alphabetic`, `top`, `bottom`, `hanging`, `ideographic`. A block of several lines is centered as a whole |
| `direction` | `null` | `ltr`, `rtl`; unset: inherited |
| `maxwidth` | `0` | squeeze lines wider than this (canvas `maxWidth`) |
| `wrap` | `0` | wrap words at this width; `0`: no wrapping |
| `lineheight` | `1.2` | line height factor |
| `letterspacing` | `0` | logical units |
| `reveal` | `null` | typewriter, 0 (nothing) → 1 (all): shows `floor(reveal × (characters + 1))` characters |

- The bounding box is measured from the glyphs (ascent, descent, all lines, alignment, baseline, `maxwidth`). The hit area is that box, not the glyph shapes; partially revealed text keeps the full box; nothing visible, no hit.
- Web fonts that arrive late correct the text on their own (glyphs, wrap, box); until the whole font batch has loaded, text stays in its fallback font.
- Stroke attributes (`strokewidth`, `linecap`, `linejoin`, `miterlimit`, `linedash`, `dashoffset`) work as on the other shapes.

### 11.7 `<pxl-grid>`

| Attribute | Default | Meaning |
|---|---|---|
| `step` | `50` | spacing, logical units (`≤ 0`: nothing) |
| `major` | `0` | every Nth line is major (twice the stroke width); `0`: none |
| `labels` | `false` | coordinates at the major intersections (needs `major`) |
| `labelsize` | `12` | label font size |

An infinite grid: it draws exactly the visible part, at any zoom, rotation or nesting. Major lines only with a stroke; labels in monospace, in the fill color (or the stroke color without a fill; neither: none). Its bounding box is the visible area, so gradients span the screen. `pointer-events: none` by default.

### 11.8 `<pxl-var>`

`value` (default `0`; bare `''`, so a cleared text input gives `''`; removed `0`). Static, animated or reactive.

```html
<pxl-var id="speed" value="100"></pxl-var>
<pxl-circle r="ref.speed.value" pxl-on-click="ref.speed.value += 10"></pxl-circle>
```

- From JavaScript or a framework: `document.getElementById('speed').value = 20`, React `<pxl-var value={speed}>` (numbers aren't compiled).
- **Inside a layer** it is evaluated by that layer, like a shape: it rests while the layer or a group around it is hidden (§3.6). **Stage-level** (in a stage, outside every layer): evaluated before the layers, every reader sees this frame's value; a static one keeps the page at 0 FPS. **Outside every stage:** static values work and can be set; an expression is calculated when it is set or the variable is inserted, and doesn't follow its refs; one with `t` stays `0`.
- **Several inputs, one attribute:** give each input its own variable and read them all, `fill="linear([ref.x0.value, ref.y0.value, ref.x1.value, ref.y1.value], ['red', 'blue'])"`; a slider then sets one value (the docs pages call this Tier 2, `docs/DOCS_STANDARDS.md` §4).

## 12. Custom Shapes

A class that extends `pxl.Shape`, in a script after `pxl.min.js`, written like the built-in shape files. Docs page: `docs/custom-shapes.html`; the Star and the Gauge there (`docs/js/shapes/`) are also the test shapes. Design: `design/done/2026-11-20_custom_shapes_plan.md`.

```javascript
pxl.Star = class Star extends pxl.Shape {
  static defaults = { ...pxl.Shape.defaults, points: 5, r: 50, ir: 20 };
  draw(ctx) { /* path around (0, 0), lengths as in the HTML */ this.applyStyle(ctx); }
  getBoundingBox() { const { r } = this.values; return this.setBoundingBox(-r, -r, r, r); }
};
pxl.defineShape('pxl-star', pxl.Star);
```

| | Name | Meaning |
|---|---|---|
| **write** | `class … extends pxl.Shape` | on `pxl` like the built-ins, or a plain class |
| | `static defaults` | every attribute with its default, after `...pxl.Shape.defaults`. Each key is an observed attribute (Rule A, §3.5) and a property (§3.7). Keys lowercase (HTML lowercases attribute names). A `false` / `true` default makes a presence attribute (bare = `true`); test it as on or off (`if (this.values.open)`), not against `true` (§3.5). A built-in name (`x`, `fill`, `filter`, …) keeps its meaning: only its default changes. Reserved (the engine's own names on every shape): `values`, `expressions`, `stage`, `handlers`, `constructor`, `update`, `render`, `prepare`, `paint` |
| | `static templateAttributes` | optional: attributes read as templates like `text` (§3.1), e.g. `['label']`; their properties are literal |
| | `draw(ctx)` | the drawing around the shape's origin. The canvas is scaled by `u`, so lengths are written as in the HTML. Reads only `this.values`: no time (animate through attributes, `rotate="t * 30"` or an own `spin="t * 90"`), no DOM, as little allocation as possible |
| | `getBoundingBox()` | the box around the outline, without the stroke, through `setBoundingBox()`. Gradients span it; hit testing checks it (padded by `hitPadding()`) before the exact test; `getBoundingClientRect()` (§8.3) is computed from it; an isolated shape (§4) is drawn only within it (padded the same way), so paint beyond is cut then; with a `filter`, paint beyond it and the filter's reach. Without it, gradients collapse to a point, `getBoundingClientRect()` is empty, every hit test is exact, and an isolated shape covers the whole layer |
| | `pxl.defineShape(tag, Class)` | defines the tag (`pxl-` by convention) and hides content inside it (`display: none`; before the script runs, the content shows). Warns once per class: a key with capitals, a key of `pxl.Shape.defaults` missing (no spread: the shape has no position and draws nothing), no `draw()`, no `getBoundingBox()`; a tag already defined (a script loaded twice) warns and keeps the first class. A reserved key is an error, and the tag isn't defined |
| **may override** | `hitTest(ctx)` | the hit area: a path and `ctx.fill()` / `ctx.stroke()` (they test the pointer instead of painting). Default: what `draw()` fills and strokes |
| | `drawsMoreThanOnce()` | whether `draw()` makes more than one paint call (`fill()`, `stroke()`, `fillText()`, `drawImage()`), which decides isolation with `mask`, `blend`, `filter` or a shadow (§4). Default `true`; one path through `applyStyle()`: `this.hasFill() && this.isStroked()` |
| | `hitPadding()` | how far the paint reaches beyond the box (default: from the stroke) |
| | `prepare(ctx)` | runs before an isolated shape's box is read, on the layer's canvas and only for measuring, for a shape that measures in `draw()` (as text does); returns `false` when there is nothing to draw. Default: `true` |
| **may read** | `this.values` | the current values (the object `ref.<id>` reads), also `isHovered`, `isPressed` |
| | `this.stage.unit` | CSS pixels per unit, for pixel access (`getImageData()` ignores the canvas transform); `this.stage` is `null` while the shape isn't connected, `draw()` never runs then |
| **may call** | `applyStyle(ctx)` | fill (if set), then stroke (if set) the current path, gradients and dashes included |
| | `applyStrokeState(ctx)` | stroke style, width, caps, joins, miter limit, dash, without stroking |
| | `paint(ctx, 'fill' | 'stroke')` | the fill or stroke as a canvas style: a color as written, a gradient in the shape's box; `null` when not set (check `hasFill()` / `isStroked()` first) |
| | `hasFill()`, `isStroked()` | whether a fill, or a stroke with a width above 0, is set |
| | `setBoundingBox(left, top, right, bottom)` | writes the box and returns it, no allocation |

Everything else on `pxl.Shape` (names with `_`, `update()`, `render()`, matrices, arrowheads) is internal, and so is `pxl.ArcShape`, the base of circle and ellipse: extend `pxl.Shape`. **Guarantees:** the transform (with `u`), `alpha`, `blend` / `mask`, `filter` and the shadow are set before `draw()`; the canvas state is restored afterwards; an error in `draw()` is reported once and skips the shape for that frame; the shape redraws when one of its values changes.

**TypeScript:** `PxlShapeAttributes` and `PxlShapeElement` (generated) hold what every shape has; a custom shape's declaration extends them with its own attributes and adds its tag to `HTMLElementTagNameMap`, and for JSX to the framework's tag list (the docs page shows both).

## 13. Performance Monitor

The same four values on a stage and on every layer with an `id` (`ref.<stage>.*`, `ref.<layer>.*`), averages over the last second, published once per second:

| Value | Stage | Layer |
|---|---|---|
| `fps` | frames in which a layer drew: how often the picture changed (an idle stage shows `0` while the browser keeps running) | how often the layer drew |
| `renderAvg` | ms per frame that ran | ms per frame in which the layer worked: its update and draw |
| `renderMax` | the longest frame; above one screen frame (16.7 ms at 60 Hz) a frame was dropped | the layer's longest |
| `load` | % of the second spent in the stage's frames (Kilopixel's JavaScript only) | % of the second the layer takes |

- **Numbers:** `renderAvg` and `renderMax` in ms with at most 2 decimals (`${ref.bg.renderAvg} ms` shows `4.21 ms`; compare them in expressions: `ref.bg.renderMax > 16.7`), `fps` and `load` whole numbers. Trailing zeros fall away (`4.2`, `0`): a display with a fixed width, such as a right-aligned table, uses `toFixed(2)`. Browsers round time to about 0.1 ms: a cheap layer's `renderMax` is `0` or one step.
- Every frame that ran counts for time and `load`, also frames in which nothing drew (pointer moves, a `floor(t)` clock between seconds); `fps` counts only frames that drew. A display of these values is a reader too: its redraw caused by a publish isn't counted, so an idle display settles on `0`.
- A layer's `fps` is never more than its stage's (all layers draw in one frame). Its time covers only its own update and draw; values others read and readers nobody reads count for the stage. A layer is measured only while an expression reads it: a display added later shows `0` for its first second.
- **Frames drop before 100 %:** a frame holds Kilopixel's time and the browser's own work, which `load` doesn't count: turning the canvas drawing into pixels after `render()` (where a browser draws canvases without a GPU, as in headless test runs, a shape's shadow together with a `blend` mode and a shape's `filter` cost far more than the shape: in `examples/test48.html` five small shapes with a shadow and `blend="screen"` then cost almost no `load` but most of the frame; with a GPU a few cost nothing noticeable, many do: §4; design: `design/archive/2026-11-30_shape_effects_plan.md`), large canvases at a high pixel ratio, a layer's CSS `filter`, many `blend` layers, compositing the layers. Frames drop when both together exceed one screen frame, so a stage can drop frames at 40 %; when `fps` drops while `load` stays low, the browser's performance panel shows where the time goes. Stages share the page's thread: two stages at 60 % each drop frames.

```html
<pxl-text x="20" y="30" text="${ref.main.fps} FPS | ${ref.main.load} % | max ${ref.main.renderMax} ms" font="monospace" size="14" fill="#0f0"></pxl-text>
```

## 14. Scene Checker (`pxl.check.js`)

A second script for development, after `pxl.min.js` and from the same version: it writes the mistakes that the engine accepts silently to the console, as `[pxl check] <element> message`. No calls, no settings; remove the tag before publishing. The starter kit includes it.

- **Names:** unknown `pxl-*` elements, attributes (with the right name for common SVG and CSS ones, `wrap` for `width` on a text) and keywords. Global HTML attributes and those of frameworks (`:r`, `@click`, `x-*`, `_ng*`, …) are left out.
- **References:** `ref.<id>.<value>` to a missing id or value, also in handlers; `ref.<id>?.<value>` is taken as a question and not reported. `ref.<stage>.t` in an expression (§6.1). An id with a hyphen. A label that is or ends with a `ref` without `${…}`.
- **Values:** a number attribute that isn't a finite number, `alpha` above 1, angles that look like radians (`rotate="PI / 2"`), colors, `linedash`, `points`, gradient points and radii in the wrong unit, filters with units or an unknown name, text inside `<pxl-text>`. Text in an on/off attribute (`closed="no"`); `hidden="false"` and `hidden` with an expression (§3.5). On a stage: `ratio="16:9"`, `t="3s"`, `paused` or `alwaysrender` with other text than `true` and `false`.
- **Expressions and handlers:** a time driver with `t` or milliseconds as its duration (`wave(t)`, `wave(2000)`), motion functions longer than 60 seconds, `tween()` and `ease()` with a number as the curve (`tween(0, 100, 2)`), `random()` with arguments or together with `t`; a handler that is a function or only its name (`pxl-on-click="start"`).
- **Structure:** a shape or a group outside a layer (one message for the outermost group), a layer outside a stage, a stage inside another one, a `<pxl-var>` with `t` or `ref` outside a stage, an element inside a shape (`<pxl-circle />`: in HTML, `/>` closes nothing, so the next elements end up inside the circle).
- **A mask with nothing to cut:** `source-in`, `source-atop`, `destination-in` or `destination-out` on the first shape of a group or layer (§4: it doesn't see what is outside its group).
- **Never visible:** without an `id`, and only when the shape and everything around it stands still: no fill and no stroke, size 0, outside the stage.
- **Speed:** a layer in which moving shapes redraw 200 still ones or more, or 20 with a filter or shadow, or isolated ones, or groups with an effect (§4): the still ones belong in a layer of their own. Not when a `blend` or `mask` needs them in the same layer, and shapes that only follow others don't count.
- **When:** after the load event, then for added and changed elements, at most once per second; the values of expressions after the stage has drawn, and in a stage out of view only while they are up to date. A property set from JavaScript (`el.r = …`) isn't noticed. Each mistake once, at most 50 messages.
- It doesn't judge what a scene looks like; `getBoundingClientRect()` (§8.3) tells where a shape is, and `<pxl-stage paused t="3">` (§6.1) shows the same moment in every screenshot.

## 15. Pitfalls

- Closing tags always (§1); shapes inside a layer.
- `pxl-on-click` …, not `onclick` / `onhover` (§8.2).
- Raw numbers for fixed coordinates (§2); `t` in seconds (`t * 90` = 90° per second).
- `fill` or `stroke`, or the shape is invisible.
- Labels need no quotes, values go in with `${…}` (§3.1); quote text inside expressions and colors as arguments (§3.2); ids in camelCase (§3.6).
- Filters with helpers, also animated; filter and shadow sizes are logical units (§5.3).
- Arrowheads need an open, stroked path (§10).
- In JavaScript or a framework: DOM events on shapes and groups; no hand cursor without CSS (§8.5); stage units from `ref.<stage>.mouseX`, not `event.offsetX`.
