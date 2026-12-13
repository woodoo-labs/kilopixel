# Docs Pages for Canvas & Containers: Stage, Layer, Group

- **Status**: 🟢 **Decided** (2026-12-11, D1–D3 as proposed)
- **Size**: feature (three docs pages and a rule for what their examples show)
- **Related**: `design/2026-11-27_release_0_1_plan.md` (C3), `design/done/2026-11-12_layer_throttling_plan.md` (§2, §4, D5), `STAGE_PAGE_NOTE.md` (temporary; §4 replaces its section list)

The three pages under "Canvas & Containers" in the sidebar. Each page teaches only what its element owns. A shape
appears in a snippet only where it reads or shows a value of that element. The stage page names the structure (stage,
layers, shapes) once, in its lead, and opens with the coordinate system, then the size on the page.
**Decided**: D1–D3 as proposed (§7). Stage sections 1 and 2 are built. **Next**: Stage sections 3–8 (§4), then Layer and Group.

---

## 1. Problem

The first draft of `docs/stage.html` split the stage's geometry by axis: "1. Width 1000", "2. Height and Ratio". Both
demos drew an orange circle, so both snippets needed a `<pxl-layer>` that the page never explained, and the circle
taught a shape's radius, not the stage. Nothing said where the origin is or which way y points. The Layer and Group
pages will meet the same questions, so they get one rule.

## 2. The Rule

- **Each page teaches what its element owns** (table in §3). Attributes the element shares with others (the ten
  transform attributes, `hidden`) are taught where they are owned and only linked from the others.
- **Shapes in snippets only as readers or as content of the topic.** On the Stage page a shape appears when it reads a
  stage value (`mouseX`, `height`, `t`). On the Layer and Group pages shapes are needed, because a layer's or group's
  effect only shows on its content.
- **The stage's own markers are not content.** Grid, origin, corners, dimension arrows and their labels show the
  coordinate system and stay out of the snippets (`docs/DOCS_STANDARDS.md` §3). A snippet without content writes
  `<!-- Layers with shapes -->` inside the stage, as in walkthrough section 1.
- **The structure is named once,** in the Stage page's lead: a stage holds layers, layers hold shapes, with links to
  the Layer page and the walkthrough. Later sections use layers without explaining them again.

## 3. What Each Element Owns

| Page | Owns | Shapes in snippets |
|---|---|---|
| **Stage** | the coordinate system (width 1000, origin, height from `ratio`), the size on the page, the clock (`t`, out of view, `alwaysrender`), the pointer (`mouseX`, `mouseY`, `isHovered`), the performance monitor, accessibility | only as readers of stage values |
| **Layer** | its own canvas, stacking order, redrawing only on a change (moving shapes in their own layer), compositing with CSS (`alpha`, `blend`, `filter`), `hidden`, `maxfps`, its own metrics | yes |
| **Group** | moving children together, nesting, states and handlers for the whole group (a button with its label), transforms only (no `alpha`, `blend`, `filter`) | yes |
| **Transforms** (C3, one page) | the ten transform attributes, the same on layers, groups and shapes: center and offset, transform order | yes |

## 4. Stage Page

| # | Section | Demo |
|---|---|---|
| 1 | **Coordinate System:** width 1000 at any size, origin `(0, 0)` top left, x to the right, y downward, height `1000 / ratio` (`16 / 9` gives 562.5), `ref.<stage>.height`, numbers without units (a tenth of a number is a percentage of the width) | Ratio dropdown; origin, corners, width and height arrows; no shape |
| 2 | **Size on the Page:** CSS width on the parent or on the stage, inline style and `stage.style.width`; the drawing scales, the numbers stay. Callouts: background and border from CSS; a parent sized by its content gives the 300 px fallback (Installation §2) | CSS Width slider, toggle "CSS Width On: Parent / Stage"; no shape |
| 3 | **Tiny Stages:** logos and icons, thick strokes, `inline-block` with a width | Logo Width slider, toggle "Strokes: Thin / Thick" |
| 4 | **Pointer:** `mouseX`, `mouseY`, `isHovered` | a shape that follows the pointer; toggle "When the Pointer Leaves: Stay / Go Back" |
| 5 | **Out of View:** `t` per stage, `alwaysrender`, `time()` for clocks | hands driven by `t` and by `time('s')` |
| 6 | **Performance Monitor:** `fps`, `renderAvg`, `renderMax`, `load` | Motion toggle, Shapes slider (page script) |
| 7 | **Accessibility:** `role="img"`, `aria-label`, `aria-hidden`, data as HTML in a layer | snippet, no demo |
| 8 | **Element Reference** | Stage tab, Values tab |

- The planned section "Contents" is dropped: the lead names the structure, and the layer order demo belongs on the
  Layer page.
- Sections 1 and 2 reuse today's demos without the circle: today's section 2 demo (ratio, corners, arrows) becomes
  section 1, today's section 1 demo (CSS width) becomes section 2. The prose is rewritten for the split.

## 5. Layer and Group Pages (Outline)

**Layer:** 1. One canvas per layer, stacking in DOM order (the layer order demo from the first Stage draft,
`design/prototypes/2026-12-11_canvas_containers_docs/layer_order_demo.html`);
2. Redrawing only on a change: moving shapes in their own layer, shown with the layer's metrics; 3. Compositing with
CSS: `alpha`, `blend`, `filter`, not inherited by the shapes; 4. Moving a whole layer (link to Transforms);
5. `hidden`; 6. `maxfps` and when to use it (throttling plan §2); 7. Element Reference.

**Group:** 1. Moving shapes together; 2. Nesting; 3. One button: handler and states on the group, so the label
belongs to it (links to Events); 4. Transforms only: effects go on a layer or on the shapes; 5. `hidden`;
6. Element Reference.

## 6. Options Weighed

| Question | Options | Choice and why |
|---|---|---|
| Split of the stage's geometry | by axis (width, height) / inside and outside (coordinate system, size on the page) | **inside and outside:** `ratio` belongs to both sides, and each section then has one idea |
| Content in Stage demos | a shape as example content / the stage's markers only | **markers only:** they scale with the stage and show everything the sections teach; a shape needs a layer the page hasn't explained |
| Explaining the structure | a section "Contents" / one sentence in the lead | **the lead:** one sentence is enough before the Layer page, and later demos may then use layers |

## 7. Open Decisions

| # | Question | Options | Proposal |
|---|---|---|---|
| D1 | Order of sections 1 and 2 | coordinate system first / size on the page first | **coordinate system first:** "width 1000" is the idea every other page relies on |
| D2 | Tiny Stages | its own section / part of "Size on the Page" | **own section:** its own demo (thick strokes at 24 px) and maybe a CSS class |
| D3 | Walkthrough section 1 | keep it / shorten it to the idea with a link to the Stage page | **keep it for now:** the walkthrough is read in order; revisit when the Stage page is done |

## 8. Done When

- Stage, Layer and Group pages written by §4 and §5; `node tools/run_tests.js` passes (page sweep without console
  messages), `node tools/check_pages.js` finds nothing.
- Links to the Stage page from Installation §2, Animation §2 and the `alwaysrender` line in Frameworks; the sidebar
  entries for Layer and Group link their pages.
- The TODO item "Layer Throttling … Docs" is closed by the Stage and Layer pages; `STAGE_PAGE_NOTE.md` is deleted.
