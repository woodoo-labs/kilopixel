# Small Ideas Without a Plan: Paint Order, Shapes as Page Elements, Shadows on Isolated Shapes

- **Status**: 💬 **Discussion** (2026-12-03, parked until after release 0.1; §3 measured in Firefox, no plan yet)

Ideas without a plan, parked here so that the TODO list shows only the work for release 0.1 (group D of
`design/2026-11-27_release_0_1_plan.md`). Each needs its own plan when it is picked up: §1 `paintorder`, §2 shapes as
page elements (position, focus, accessibility), §3 shadows on isolated shapes (slow in Firefox). Nothing is decided
for any of them.

---

## 1. Paint Order (`paintorder`)

- `paintorder="stroke"` like SVG `paint-order`: the stroke under the fill, so only its outer half shows (readable text
  on busy backgrounds). All path shapes; text draws all strokes, then all fills.
- **Builds on** isolated compositing (built, `design/done/2026-11-01_isolated_shape_compositing_plan.md`): with it,
  the order is a swap of two calls in the scratch canvas. Comparison:
  `design/prototypes/2026-11-01_isolated_shape_compositing/paint_order_text.html`.

## 2. Shapes as Page Elements: Position, Focus, Accessibility

- `getBoundingClientRect()` of a shape is empty (tooltips need a workaround).
- Clickable shapes get no keyboard focus or roles.
- CSS `:hover` never matches a shape (a custom state?).
- Each needs its own plan. Background: `design/done/2026-10-30_framework_compatibility_plan.md` §23.6, §26.2.

## 3. Shadows on Isolated Shapes: the Scratch Canvas Size

- **Firefox:** an isolated shape with a shadow is slow however small it is. `examples/test48.html` (five markers with
  fill, stroke, shadow and `blend`; a Firefox window, DPR 1, variants alternating): about 10 ms of Kilopixel time per
  frame and 36–51 FPS as it is; 0.4–0.6 ms without the shadows; 1.2–2.7 ms and 50–61 FPS when these shapes get a
  96 or 256 px scratch canvas instead of the layer-sized one. Plain canvas: copying a 96 px box with a shadow from a
  1200 px canvas, 33 FPS; from a 96 or 256 px canvas, 52–60. The copy is the box (since
  `design/done/2026-11-26_isolation_box_plan.md`), but Firefox's cost follows the size of the whole source canvas.
  Chrome: no difference (headless, GPU, DPR 2).
- **Candidate fix:** a second, small scratch canvas (about 256 px) for isolated shapes whose box fits; the layer-sized
  one for the rest. One canvas that grows to the largest box would not do: test48's isolated triangle alone makes it
  about 465 px. To solve: `prepare()` (text layout) runs on the scratch canvas before the box is known.
- **Many shapes in Chrome** (headless, GPU): 200 small shapes with a shadow and `lighter` or `screen` at 5–7 FPS
  (60 without the blend), 200 isolated shapes with a shadow at 23; drawn through the scratch canvas, the same picture
  at about 54 (`design/archive/2026-11-30_shape_effects_plan.md` §4). Not measured in a visible browser.
- Prototypes: `design/prototypes/2026-11-28_small_ideas/` (`test48_scratch.html`, `canvas_size.html`, `run.js`).

## Log

Newest first, one line per change (CLAUDE.md "Plans and TODO").

- 2026-12-03: §3 shadows on isolated shapes, measured in Firefox (the scratch canvas size).
- 2026-11-28: written from TODO items §14 and §45, which were removed when the work after 0.1 was parked.
