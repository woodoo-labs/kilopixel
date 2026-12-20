# Kilopixel

Kilopixel draws 2D graphics on an HTML canvas from custom HTML elements. Shapes are written as tags such as
`<pxl-circle>`, and any attribute can be a short expression, so a shape can move over time, follow the pointer or
follow another shape. One `<script>`, no dependencies, no build step.

```html
<script src="pxl.min.js"></script>

<pxl-stage id="main" ratio="5 / 3">
  <pxl-layer>
    <!-- Square, rotates over time -->
    <pxl-rect x="200" y="300" w="200" h="200" rotate="t * 45"
      fill="#dbeafe66" stroke="#3b82f6" strokewidth="4"></pxl-rect>

    <!-- Ball, grows and shrinks -->
    <pxl-circle id="ball" x="500" y="300" r="60 + wave(2) * 40"
      fill="#ffedd566" stroke="#f97316" strokewidth="4"></pxl-circle>

    <!-- Line, from the ball to the mouse -->
    <pxl-line x1="ref.ball.x + ref.ball.r" y1="300" x2="ref.main.mouseX" y2="ref.main.mouseY"
      stroke="#22c55e" strokewidth="4"></pxl-line>
  </pxl-layer>
</pxl-stage>
```

**Status:** pre-release. Nothing is published yet, and the API may still change.

## Documentation

- [Documentation site](https://woodoo-labs.github.io/kilopixel/): every element and attribute, with live demos
- [Installation](https://woodoo-labs.github.io/kilopixel/installation.html): download `pxl.min.js` or the starter kit; `pxl.check.js` writes mistakes in the markup to the console

## Development

| Path | What |
|---|---|
| `src/` | Engine source; `node build.js` builds `dist/` and the copies in `docs/` |
| `docs/` | The documentation site (GitHub Pages) |
| `examples/` | Demo and manual test pages |
| `tests/` | Automated tests |
| `design/` | Plans: why something is built the way it is (rules: `design/README.md`), and the roadmap (`design/TODO.md`) |
| `reference/` | The language reference (`KILOPIXEL.md`) and the engine internals (`ENGINE.md`) |

```
node tools/serve.js          # dev server on http://localhost:8124
node tools/run_tests.js      # build checks, all test pages, and every docs and example page (needs Chrome or Edge)
```

## License

[MIT](LICENSE)
