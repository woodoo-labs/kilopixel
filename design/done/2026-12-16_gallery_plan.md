# Gallery: Topic Carousels With Imported Stages

- **Status**: ✅ **Implemented** (2026-12-17, 9 examples in 3 topics; more examples and adapting pictures left, TODO)
- **Size**: feature (a docs page, a folder of example pages, a script, CSS, a check)
- **Related**: `design/done/2026-12-17_stage_paused_plan.md` (D10), `tools/examples_overview.js` (sorting the examples)
- **Prototype**: `design/prototypes/2026-12-16_gallery/` (run `make_examples.js`, then open `/design/prototypes/2026-12-16_gallery/`; `?many` for 108 slides)

`docs/gallery.html` keeps its carousels, one per topic. Each slide is a link to an example page in `docs/gallery/`;
near the screen the gallery fetches the page and imports its square `<pxl-stage>` into the slide (a spinner until it
has drawn), far away it removes it again. One stage plays, the current slide of the carousel most in view; the others
are `paused`. Under each carousel: the example's title and text, View source and Download. Built 2026-12-17 with the
prototype's 9 examples (§9). **Left**: more examples, adapting pictures to square (§6, TODO "Docs: Gallery").

---

## 1. Problem

- `docs/gallery.html` shows five placeholder stages in carousels and has its own `<style>` block, which
  `docs/DOCS_STANDARDS.md` doesn't allow. Every carousel's current slide runs, also when several carousels are in view.
- The good pictures sit where GitHub Pages doesn't publish them: 13 in `examples/gallery/` (markup made by JavaScript),
  11 in `examples/gallery2/`, and about ten of the 57 `examples/test*.html` (with HUDs and FPS counters).
- Demanding pictures need to run alone: two filter or blend scenes side by side halve each other's frame rate.
- The gallery may grow to 20 or 100 examples: the page can't hold them all as live stages.

**Wanted**: topics with several examples each; one playing stage at a time; the most space on phones and desktops; the
minimal style of the docs; the existing examples reused; every example's source shown and downloadable as a working page.

## 2. The Shape

| File | What |
|---|---|
| `docs/gallery.html` | lead, one numbered `<h2>` per topic with one sentence, then a carousel whose slides are links: `<a class="gallery-slide" href="gallery/clock.html">Clock</a>`. Without JavaScript a slide opens the page |
| `docs/gallery/<id>.html` | one complete page per example: `<title>`, `<meta name="description">`, `<script src="../js/pxl.min.js">` and no other script, a square stage with `id="<id>"` (its background, if any, in its `style` attribute), as large as the window allows |
| `docs/js/gallery.js` | loading and removing stages, pausing, the caption, View source, Download (about 200 lines in the prototype) |
| `docs/css/docs.css` | the carousel, the spinner and the caption (about 120 lines in the prototype; new rules need the user's OK) |

**A slide's stage:** the gallery fetches the page once, takes its `<pxl-stage>` and appends a copy to the slide. The
page's own CSS stays behind, so a stage's background lives on the stage. While the page loads, the slide shows a
spinner; the stage fades in two frames after the import, once it has drawn.

**Which slides have a stage:** the current slide of every carousel within one screen of the view, and in the carousel
most in view also the slides beside the current one, so a swipe shows a stage at once. A carousel further away loses
its stages, so memory stays the same however many examples the page has.

**Which stage plays:** the current slide of the carousel most in view. Every other stage is `paused`: it shows its
picture and costs nothing. A stage is imported paused when it won't play; it draws its first picture.

**Under each carousel:** prev and next with dots, the title (`<title>`) and text (`<meta name="description">`) of the
current example, then View source (opens the file's text as a code block) and Download (`Download clock.html`).

## 3. What the Prototype Shows

9 examples in three topics (7 docs showcases, test pages 40 and 54), and `?many`: 12 topics of 9 slides, every slide a
file of its own for the browser's cache. Headless Chrome, desktop 1440 × 900 and a slow phone (390 × 844, CPU 4× slower,
150 ms latency, 1.6 MB/s); scripts in `scratch/` (not kept):

| Check | Desktop | Slow phone |
|---|---|---|
| One carousel in view | 1 stage draws (60 fps), its neighbor and the next carousel's slide paused | the same |
| Two carousels half in view | 1 stage draws; 111 ms CPU per s (two playing: 164) | 1 stage draws |
| 108 slides, scrolled through | 32 pages loaded; at most 5 stages at once | 34 pages; at most 6 |
| Fetch a page | median 17 ms (local server) | median 273 ms, max 456 |
| Import to visible | median 22 ms, max 63 | median 92 ms, max 238 |
| A swipe right after it ends | no spinner (4 of 4) | no spinner (4 of 4) |
| Console (3 topics) | none | none |
| Download | the saved page opened from disk loads the engine from GitHub Pages: 61 fps, no console messages (first prototype) | |

What the prototypes found on the way:

- **Stages beside the current slide kept drawing**: the IntersectionObserver reports an element that only touches the
  visible edge as intersecting. Fixed in the engine (a stage is visible when `intersectionRatio > 0`).
- **Two carousels half in view ran two stages**: the reason for `paused` (D10).
- **Ids are global for the page**: three examples had `sec6Stage`, and repeated examples warned about every shared id
  (`R`, `face`, `bgLayer`). The reason for D9.
- `overflow: hidden` on the stage (a layer larger than its stage for a blur showed outside); Pursuit draws its spiral
  in the middle third: test pages that relied on their page's CSS need adapting, not only copying.

## 4. Decisions

| # | Decision | Decided | Instead of |
|---|---|---|---|
| D1 | Where the examples live | **`docs/gallery/<id>.html`**, one page each: published, shown and downloaded as the same file | `examples/` (not published); one script with all pictures (a download needs the generator) |
| D2 | How a slide shows its example | **imports the page's stage** into the docs page (revised 2026-12-17) | an iframe per open example (first draft: a viewer over the page); live stages written into `gallery.html` (a second copy of every example) |
| D3 | The page | **a carousel per topic** (revised 2026-12-17: the current page, kept) | topic cards with thumbnails and a full-screen viewer (first draft); a 3D grid of tilted neighbors (tried in `scratch/`, not kept) |
| D4 | Ratio | **square only** (`ratio="1 / 1"`); other pictures are adapted before they join | measured in the first draft: 16 / 10 filled 92 % of a desktop and 34 % of a phone, 1 / 1 57 % and 54 % |
| D5 | Download | **the engine from GitHub Pages**: the script path becomes `https://woodoo-labs.github.io/kilopixel/js/pxl.min.js`, so the file works when opened anywhere | `raw.githubusercontent.com` (served as `text/plain`, refused); jsDelivr with a pinned commit (later); npm and a CDN with the release |
| D6 | Markup made by JavaScript | **plain HTML, written out once** (revised 2026-12-17): the import takes the stage's markup, so an example page has no script but the engine | a script that writes the stage (Quarter Turns 2 KB instead of 125 KB): it can't be imported. A picture whose markup is too large is simplified or stays out |
| D7 | The source | **View source under the carousel** (revised 2026-12-17): the file's text as a code block, Prism as on every docs page | a Code tab in the viewer (first draft); download only |
| D8 | Loading | **near the view, with a spinner, removed when far** (2026-12-17) | thumbnails (a generated image per example, stale after every change, and a jump when the live stage replaces it); all stages at once (8 stages of the prototype held 27 MB of canvases on a desktop) |
| D9 | Ids | **unique across all gallery examples, the stage's id is the file name, a check enforces it** (2026-12-17) | `ref.x` looking inside its own stage first (an engine change for every page with several stages; not needed for the gallery) |
| D10 | One playing stage | **`paused` on every stage but the current slide of the carousel most in view** (2026-12-17, `paused` built the same day) | the engine's own pausing out of view alone (two carousels half in view both run) |

The example pages keep the relative engine path (D5), so the gallery, the sweep and the dev server use the local build.

## 5. Style

The docs' own look, as the current carousels: white, `--border-color` hairlines, 16 px corners around the track, round
prev and next buttons, dots with the current one wide and `--accent`, the caption in `--text-muted`, View source and
Download as plain links. No colored walls, ruler or own fonts from the two example galleries; the colors live inside the
stages. The carousel is as wide as the column and never taller than the screen less its controls, so a stage and its
buttons fit on one screen. The spinner is a thin grey ring on the slide's dark background.

## 6. Content

**Square now**: the showcases of 9 docs pages (Circle, Ellipse, Rect, Polyline, Text, Fill, Dashes, Blend, Animation)
and test pages 04, 34, 35, 36, 39, 40, 48, 49, 50 and 54. Some overlap: test50 and the Polyline showcase are both after
Vasarely's Vega, test49 and the Blend showcase both after Eliasson, test39 and the Rect showcase both moiré squares;
the docs version wins.

**Prototype topics**: Art (Rhythm, Vega, Mobile), Motion (Moiré, Gyroscope, Pursuit), Signs & Time (Truisms,
Clockwork, Clock).

**To adapt to square** (plain HTML, D6), sorted with `tools/examples_overview.js`: the 13 pictures of
`examples/gallery/` (Window Seat, Slow Wax, Quarter Turns, …), the 11 of `examples/gallery2/` (all 4 / 3), and test
pages such as 37 (aurora), 45 (rotoreliefs), 46 (Hilbert), 47 (chroma vortex).

- **Showcases** are copied, so a showcase exists twice: on its docs page and in the gallery. Open: keep both, or the
  docs page links to the gallery page instead.
- Test pages are copied without HUDs, titles and FPS counters; the test pages stay. `examples/gallery/` and
  `examples/gallery2/` are removed when their pictures have moved or been dropped; the placeholder stages of
  `docs/gallery.html` go.

## 7. Tools and Checks

Both change checks, so they need the user's OK when they are built:

- **The gallery check** (in `tools/run_tests.js` or `tools/check_build.js`): every slide links to a page that exists,
  and every page in `docs/gallery/` has a slide; each page has a `<title>`, a `<meta name="description">`, one square
  stage whose id is the file name, and no script but the engine; no id is used in two pages. The prototype's
  `make_examples.js` already stops on a shared id.
- **Page sweep**: today it reads only the top level of `docs/`; it also sweeps `docs/gallery/*.html`.

## 8. Steps

1. Choose the first topics and examples (§6).
2. The example pages in `docs/gallery/`; the CSS in `docs/css/docs.css`; `docs/js/gallery.js`; `docs/gallery.html`.
3. The gallery check and the sweep.
4. Later, one by one: adapt pictures to square; then remove `examples/gallery/` and `examples/gallery2/`.

**Not in this plan**: a pause button per example and pausing for `prefers-reduced-motion` (TODO "Play, Pause and
Stepping").

## 9. Built (2026-12-17)

- **Examples**: the prototype's 9 in its 3 topics (§6), written once into `docs/gallery/` by `make_examples.js` and
  kept by hand from now on. Showcases exist twice for now (§6, open): the docs page keeps its own.
- **Files**: `docs/gallery.html` (the placeholder stages, its `<style>` block and inline scripts gone),
  `docs/js/gallery.js` (the prototype's script), the rules in `docs/css/docs.css`, `docs/DOCS_STANDARDS.md` §8.
- **Checks**: the gallery check is a build check in `tools/check_build.js` (§7); the page sweep covers
  `docs/gallery/*.html` (97 pages). `tools/check_pages.js` already walked subfolders.
- **Measured** (headless Chrome, as §3): one stage draws with one carousel in view and with two half in view, on a
  desktop and on the slow phone; 159 ms CPU per second on a desktop with two carousels half in view (the prototype page:
  111; the difference isn't looked into, one stage draws on both); no console messages.
- **Opened from disk** (`file://`), browsers refuse `fetch()`, so no stage can be imported: there every slide is an
  "Open …" link to its example page (which runs from disk), and the caption says to use a web server; View source and
  Download are hidden. A failed fetch over http (offline, a missing page) turns that slide into the same link.
