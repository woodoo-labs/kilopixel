# Mixing Two Colors: `mix()`

- **Status**: 💬 **Discussion** (2026-12-07, parked: no extra work for colors for now)
- **TODO**: none (parked in `design/ideas/`)
- **Related**: `design/done/2026-10-01_tween_animation_plan.md` (D3: colors inside the motion functions, not done)

**Summary:** `mix('blue', 'orange', f)` returns the color between two colors, `f` from 0 to 1: `lerp()` for colors. Every
helper that returns a number can then fade a color, and the motion functions stay functions for numbers. A few lines
around the browser's `color-mix()`. Not decided; today `hsl()` and `rgb()` with moving numbers do the job. Before
building: check Firefox and Safari.

## 1. Today

```html
<!-- Around the color wheel: blue to orange passes green -->
<pxl-rect id="btn" fill="hsl(ease(ref.btn.isHovered ? 30 : 220), 80, 50)" …></pxl-rect>
<!-- Straight from blue to orange, one call per channel -->
<pxl-rect id="btn" fill="rgb(ease(ref.btn.isHovered ? 255 : 0), ease(ref.btn.isHovered ? 165 : 0), ease(ref.btn.isHovered ? 0 : 255))" …></pxl-rect>
```

Both work without any change. A color name or a hex color can't be used, and `rgb()` gets long.

## 2. The Idea

```html
<pxl-rect id="btn" fill="mix('blue', 'orange', ease(ref.btn.isHovered))" …></pxl-rect>
<pxl-circle fill="mix('blue', 'orange', wave(2))" …></pxl-circle>
<pxl-circle fill="mix('transparent', 'orange', tween(1))" …></pxl-circle>
```

`f` outside 0–1 counts as 0 or 1 (a spring overshoots). The function, next to `rgb()` and `hsl()` in `src/compiler.js`:

```js
pxl.scope.mix = (a, b, f) => `color-mix(in srgb, ${b} ${Math.max(0, Math.min(1, f)) * 100}%, ${a})`;
```

| | Colors inside `ease()` (D3 of the motion plan) | `mix()` |
|---|---|---|
| Code (estimates) | 80–100 lines, 1–1.5 KB | a few lines, about 0.1 KB |
| Works with | `follow()`, `spring()`, `ease()` | every number: drivers, `tween()`, variables too |
| The motion functions | numbers and colors | numbers only |
| More than two colors | any new target fades | two per call, more by nesting |

## 3. Tried (2026-12-07, Chrome 156, as a page function)

- Blue to orange at 0.5 is `128, 83, 128`, the same as with `rgb()`; hex colors and Kilopixel's `hsl()` work as arguments.
- `transparent` to orange at 0.5 is orange at half alpha: it doesn't turn dark.
- Setting a new color on the canvas takes about 1.8 µs with `color-mix()`, 0.6 µs with `rgb()`.

## 4. Open

- **Firefox and Safari:** does their canvas take `color-mix()`? The canvas ignores a color it can't read and keeps the
  one set before, so a browser without it draws a wrong color without a warning.
- **Gradient stops:** a first try with `mix()` inside `linear()` drew nothing; not looked into.
- **The name:** `mix()` is short and could also be a page's own word; `mixColor()` is the alternative.
