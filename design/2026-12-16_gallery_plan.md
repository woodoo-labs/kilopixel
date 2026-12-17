# Gallery: Topics, One Live Example, Download

- **Status**: 🟢 **Decided** (2026-12-16, D1–D7 as recommended; prototype built)
- **Size**: feature (a docs page, a folder of example pages, a thumbnail tool, the page sweep)
- **Related**: TODO "Play, Pause and Stepping", `tools/examples_overview.js` (sorting the examples)
- **Prototype**: `design/prototypes/2026-12-16_gallery/` (run `make_examples.js`, then `make_thumbs.js` with the dev server; open `/design/prototypes/2026-12-16_gallery/`)

`docs/gallery.html` becomes an overview of topics (Art, Motion, …) with still thumbnails. A click opens a full-screen
viewer that runs one example at a time in an iframe and downloads it as a working page. Each example is one complete
page in `docs/gallery/` with a square stage. **Decided**: D1–D7 as recommended (§4): square stages only, the download
loads the engine from GitHub Pages, a Code tab. **Next**: the first topics and examples (§6), then the build (§8).

---

## 1. Problem

- `docs/gallery.html` shows five placeholder stages in carousels; all five run at once, and the page has its own
  `<style>` block, which `docs/DOCS_STANDARDS.md` doesn't allow.
- The good pictures sit where GitHub Pages doesn't publish them: 13 in `examples/gallery/` (markup made by JavaScript,
  one stage at a time), 11 in `examples/gallery2/` (plain HTML, all running at once), and about ten of the 57
  `examples/test*.html` (test benches with HUDs and FPS counters).
- Demanding pictures need to run alone: two filter or blend scenes side by side halve each other's frame rate.

**Wanted**: topics with several examples each; one live stage at a time; the most space on phones and desktops; the
minimal style of the docs; the existing examples reused; every example downloadable as a working page.

## 2. The Shape

| File | What |
|---|---|
| `docs/gallery.html` | lead, one numbered `<h2>` per topic with one sentence, then cards: a link to the example page with its thumbnail and title. Works without JavaScript (a card opens the page) |
| `docs/gallery/<id>.html` | one complete page per example: `<title>`, `<meta name="description">`, `<script src="../js/pxl.min.js">`, a square stage as large as the window allows (`width: min(100vw, 100dvh)`, `overflow: hidden`), nothing else on the page |
| `docs/gallery/thumbs/<id>.webp` | the stage after a few seconds, 480 pixels square, made by a tool |
| `docs/css/docs.css` | rules for the cards, the swipe row and the viewer (about 150 lines in the prototype) |
| `docs/js/gallery.js` | the viewer (about 90 lines in the prototype) |

**The viewer** is a `<dialog>` over the whole screen: the title with the topic and position (`Motion · 2 / 3`), the
description from the page's meta tag, previous and next (also the arrow keys), Download and Close; with D7 also the
tabs Stage and Code and Copy. A CSS grid places them by the screen's shape:

- **Landscape:** one bar on top (title and two lines of text, tabs, actions, navigation), the stage below. Phones held
  sideways (height up to 500 pixels) leave out the text.
- **Portrait:** title and navigation on top, the stage across the full width, the whole text below it, tabs and
  actions at the bottom within reach of the thumb. A square stage on a tall screen leaves room for all of it. The code
  takes the place of the stage and the text.

Opening an example removes the iframe of the one before; closing removes the last one. The URL gets `#<id>`, so a link
opens the gallery at that example.

## 3. What the Prototype Shows

9 examples in three topics (7 docs showcases, test pages 40 and 54), headless Chrome at four sizes: desktop
1440 × 900, a narrow window 600 × 1000, a phone 390 × 844 and the phone held sideways 844 × 390:

| Check | Result |
|---|---|
| Live stages | at most one iframe; none on the overview; none after closing |
| Frame rate in the viewer | 60 fps (Pursuit, the heaviest at 43 KB) |
| Console | no messages on the overview, in the viewer and on the 9 pages alone |
| Stage in the viewer | desktop 806 of 900 pixels high; narrow window 598 and phone 388 wide (the full width, less two border lines); sideways 345 of 390 high |
| Download | the saved page opened from disk (`file://`) loads the engine from GitHub Pages: 61 fps, no console messages |

Fixes it needed: `overflow: hidden` on the stage (a picture whose layer is larger than its stage for a blur showed it
outside), and focus on the dialog itself when it opens (otherwise the first tab shows a focus ring). Pursuit draws its
spiral in the middle third of the stage: test pages that relied on their page's CSS need adapting, not only copying.

## 4. Decisions

### D1 Where the examples live: 🟢 decided, (a)

| Option | Result |
|---|---|
| **a) `docs/gallery/<id>.html`, one page each (recommended)** | published by GitHub Pages; the same file is shown and downloaded; opened alone, it is the example |
| b) Stay in `examples/` | not published: GitHub Pages serves only `/docs` |
| c) One script with all pictures (as `examples/gallery/`) | short source, but a download needs the generator |

### D2 How the viewer runs one example: 🟢 decided, (a)

| Option | Result |
|---|---|
| **a) An iframe with the example page (recommended)** | the page runs exactly as downloaded, with its own scripts, styles and ids; removing the iframe stops it. Same origin, so the viewer can reach the stage later (pause, metrics) |
| b) Fetch the page and insert its stage | its scripts don't run, its styles mix with the docs' |
| c) Live stages in the grid | out of view they rest, but on a desktop six or more are in view at once |

### D3 The overview: 🟢 decided, (a)

| Option | Result |
|---|---|
| **a) Topic sections with cards: 3 columns down to a 560-pixel window, one swipe row per topic below (recommended)** | a whole topic at a glance on desktops, tablets and narrow windows; a short page on phones, cards at most 260 pixels wide, the next one peeks in |
| b) A carousel per topic (the current page) | one card visible at a time, the rest hidden behind dots |
| c) One grid with filter buttons for topics | more JavaScript, no headings for the sidebar or for links |

Topics with 3, 6 or 9 examples fill the desktop rows.

### D4 Ratio: 🟢 decided, square only

Every gallery stage is `ratio="1 / 1"`; pictures in other ratios are adapted before they join (§6). Measured share of
the viewer's area a stage fills (first prototype, with every control in one bar on top):

| Ratio | Desktop | Phone |
|---|---|---|
| 16 / 10 | 92 % | 34 % |
| 4 / 3 | 76 % | 40 % |
| **1 / 1** | **57 %** | **54 %** |
| 4 / 5 | 46 % | 67 % |

Square is the one ratio that does about equally well on both. Cards and thumbnails show the whole stage, uncropped.

### D5 Download: 🟢 decided, the engine from GitHub Pages

The Download button saves the example page with its script path replaced by
`https://woodoo-labs.github.io/kilopixel/js/pxl.min.js`: one HTML file that works when opened anywhere, also from disk.

| Address | Result |
|---|---|
| **GitHub Pages, the docs site's `js/pxl.min.js`** | `application/javascript`, CORS open, cached 10 minutes; the same file the gallery runs. Follows `main`, so a page downloaded today may break after a breaking change |
| `raw.githubusercontent.com/…/dist/pxl.min.js` | unusable: served as `text/plain` with `nosniff`, browsers refuse to run it |
| jsDelivr from GitHub (`cdn.jsdelivr.net/gh/…@<commit>`) | can pin a commit, so a download keeps working; a third party; possible later |
| npm and a CDN | with the release (TODO "Distribution and More Framework Smoke Pages"): a versioned address replaces this one |

The example pages in `docs/gallery/` keep the relative path, so the gallery, the sweep and the dev server use the
local build.

### D6 Pictures whose markup is made by JavaScript: 🟢 decided, (a) up to about 20 KB, (b) above

None of the 13 in `examples/gallery/` is square except The Shape of Luck, which also needs a script for its click.
When one is adapted:

| Option | Result |
|---|---|
| **a) Plain HTML, written out once (recommended up to about 20 KB)** | the page shows what the engine reads; "nothing but HTML" |
| b) The page keeps a `<script>` that writes the stage | Quarter Turns stays 2 KB instead of 125 KB, The Shape of Luck 6 KB instead of 254 KB |

### D7 Showing the code: 🟢 decided, (a)

| Option | Result |
|---|---|
| **a) A Code tab and Copy (recommended)** | built in the prototype: about 20 lines and Prism, which the docs load anyway. Shows the downloadable text |
| b) Download only | a simpler bar; the code is read after downloading |

## 5. Style

The docs' own look: white, `--border-color` hairlines, Inter, `--text-muted` captions, 12 px corners, `.tab-btn` for
Stage and Code. No colored walls, ruler or own fonts from the two example galleries; the colors live inside the stages.
No hover effect but a darker border. Example pages are white around the stage; a stage whose background came from its
page's CSS (the docs showcases' `.showcase-stage`, test pages) gets it as `background` on the stage.

## 6. Content

**Square now**: the showcases of 9 docs pages (Circle, Ellipse, Rect, Polyline, Text, Fill, Dashes, Blend, Animation)
and test pages 04, 34, 35, 36, 39, 40, 48, 49, 50 and 54. Some overlap: test50 and the Polyline showcase are both after
Vasarely's Vega, test49 and the Blend showcase both after Eliasson, test39 and the Rect showcase both moiré squares;
the docs version wins.

**Prototype topics**: Art (Rhythm, Vega, Mobile), Motion (Moiré, Gyroscope, Pursuit), Signs & Time (Truisms,
Clockwork, Clock).

**To adapt to square** (D6 for those made by JavaScript), sorted with `tools/examples_overview.js`: the 13 pictures of
`examples/gallery/` (Window Seat, Slow Wax, Quarter Turns, …), the 11 of `examples/gallery2/` (all 4 / 3), and test
pages such as 37 (aurora), 45 (rotoreliefs), 46 (Hilbert), 47 (chroma vortex).

- **Showcases** are copied, so a showcase exists twice: on its docs page and in the gallery. Open: keep both, or the
  docs page links to the gallery page instead.
- Test pages are copied without HUDs, titles and FPS counters; the test pages stay. `examples/gallery/` and
  `examples/gallery2/` are removed when their pictures have moved or been dropped; the placeholder stages of
  `docs/gallery.html` go.

## 7. Tools and Checks

- **Thumbnails**: a new helper in `tools/`, the prototype's `make_thumbs.js` (taken from `examples/gallery/look.js`).
  The prototype's 9 are 8–116 KB, 270 KB together (fine moiré lines compress worst); 360 pixels at a lower quality
  would about halve that. They load lazily.
- **Page sweep** (`tools/run_tests.js`): today it reads only the top level of `docs/`; it also sweeps
  `docs/gallery/*.html`. A change to a check, so it needs the user's OK.
- **Consistency**: every card links to a page that exists, is square and has its thumbnail; every page has a card. In
  the sweep or in `tools/check_pages.js`.

## 8. Steps

1. Choose the first topics and examples (§6).
2. Example pages and thumbnails; the CSS in `docs/css/docs.css`, the viewer in `docs/js/gallery.js`; `docs/gallery.html`.
3. The sweep and the consistency check.
4. Later, one by one: adapt pictures to square; then remove `examples/gallery/` and `examples/gallery2/`.

**Not in this plan**: play and pause. One live example already keeps demanding pictures alone. When TODO "Play, Pause
and Stepping" is built, the viewer gets a pause button and pauses for `prefers-reduced-motion`.
