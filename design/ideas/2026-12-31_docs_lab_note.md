# Docs Pages Without a Control Panel

- **Status**: 💬 **Discussion** (2026-12-31, five ideas tried out, nothing decided)
- **Prototype**: `design/prototypes/2026-12-31_docs_lab/`; start page `index.html` through the dev server

Today each example on a docs page has three parts: a snippet, a control panel and a stage. The prototype replaces the
panel with five other ways to show an attribute. In all of them the live markup of the example is the only source:
code view, ranges, copy button and explanations are made from it by one script. Next: choose which ideas to take.

---

## The Problem

- **Too far apart:** from the top of the snippet to the bottom of the stage, the median is 1,129 px. On a 1440 × 900
  laptop, 2 of 126 examples fit on one screen, and the slider is between the code and the picture it changes.
- **Wired by hand:** 687 controls with 1,992 `getElementById` calls. Each has its own label, range and step, so they
  drift apart (`strokewidth` has 15 different ranges).

## The Ideas

| Page | Idea | Suggested for |
|---|---|---|
| `circle.html` | The code is the control: drag a number in it; pointing at an attribute explains it in the picture | pages about an element (circle, rect, line, text) |
| `circle_strips.html` | No controls: the same attribute with five values, side by side | attributes with a few fixed values (caps, joins, blend modes) |
| `polyline.html`, `linear.html` | The picture is the control: drag the points, and the code follows | numbers that are a place (points, gradient lines) |
| `motion.html` | All drivers and curves at the same time | animation |
| `glance.html` | 56 small pictures with a search, each opens its code | a page of its own, instead of the header's Search link |

The Circle page in the new form has 120 lines of HTML instead of 775, and is 1.6 laptop screens long instead of 11.4.
Part of that is content: it links to the shared attributes instead of listing them.

## Open Questions

- **The code is made in the browser:** search engines and readers without JavaScript see none. `build.js` could write
  it into the pages.
- **Dragging a number isn't obvious:** the color and the first sentence have to say it.
- **Only tested in Chrome,** with a mouse and simulated touch: not on an iPhone, not in Firefox.
- **All pages or only some?** Two kinds of examples next to each other are a new inconsistency.
