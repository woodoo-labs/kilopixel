# Tests

Rules for the files in `tests/`, on top of `.claude/CLAUDE.md`. Which tests an engine change needs: `src/CLAUDE.md`
"Tests for Engine Changes". Design: `design/done/2026-11-15_testing_plan.md`.

## The Pages

All on the shared `runner.js`. Its `copyLikeSafari(fn)` runs a test with a canvas that copies pictures like Safari does, so faults that only the
iPhone would show appear in every browser:

| Page | What |
|---|---|
| `unit.html` | pure functions, Rule A for every attribute |
| `index.html` | engine, interaction, lifecycle |
| `render.html` | pixel probes |
| `fuzz.html` | random scenes, changed step by step: each looks like the same HTML loaded fresh. Scenes with motion: setting the time looks like playing. At rest: evaluating and drawing everything again changes nothing. Fixed seeds; `?seed=7&scenes=500` for others, `&jumps` for the time, `&rest` (`=two`, `=out of view`) for scenes at rest. A new element or attribute needs values there |
| `check.html` | the scene checker (`dist/pxl.check.js`): each scene in its own iframe |
| `frameworks.html` | the DOM contract frameworks use (framework plan §11) |
| `scaling.html` | cost ratios n vs. 2n, or n vs. 4n for work that must not depend on the scene's size; slow |
| `smoke/` | framework smoke pages (React, Vue, Tailwind from CDNs, `tests/smoke/README.md`); only with `--smoke` |
| `all.html` | runs the pages above in any browser, one after the other: for `--browser`, and on a phone (see "On a Phone"; about three minutes, without `scaling.html`, which needs more memory than a phone gives) |
| `types/` | the TypeScript definitions against the real framework types (npm, `tests/types/README.md`); only with `--types` |

In the browser via the dev server (`http://localhost:8124/tests/`, `?grep=text` for a subset); the result is in the tab
title and in `window.kilopixelTests`.

## Running Them

`node tools/run_tests.js` runs the build checks (`tools/check_build.js`: the checks of `build.js`, build output and
starter-kit zip up to date, sizes in the docs), all test pages headless, and the sweep of every docs and example page
for console messages, docs pages with the scene checker (needs Chrome or Edge; Node 22+ for the fast sweep). `--browser firefox`: the test pages in Firefox instead, in real time
(about two minutes; it finds differences in drawing and behavior, not in speed). GitHub runs both on every push. `--browser iphone`: in Safari in the iPhone simulator, on a Mac; on GitHub
only by hand, with `gh workflow run iphone.yml` (about half an hour; without a result, the Mac was lost: start it again).
A real iPhone is the better check: it draws with another graphics card, and finds differences that the simulator doesn't. `--tests`: only the build checks and the quick
test pages. `--page docs/x.html`: one page's console. `--smoke`: the framework smoke pages instead (needs internet;
never in the normal run or CI). `--types`: the TypeScript checks (`npm ci` in `tests/types/` first).

**Limits of one browser:** a test that fails only in one browser, because of a limit there that the engine can't change, is
registered with `test.knownIn('firefox', name, fn)` (or `'safari'`), with a comment that says what the browser does. Anything
else that fails only there is a bug.

## On a Phone

The user keeps one page open on the iPhone, or as a bookmark: `http://<laptop's address>:8124/phone` (the dev server and
`show.js` print the address; it differs per laptop). Each test appears there by itself, and pictures, answers and numbers
come back without a screenshot by email. Phone and laptop must be in the same Wi-Fi.

```
node tools/phone/show.js tests/all.html "All tests"
node tools/phone/show.js docs/circle.html "Dashed arc" "Is the arc in the red frame dashed?" --stage=4
node tools/phone/show.js design/prototypes/<plan>/speed.html "Speed" --data="measure()"
```

- **`show.js` waits for the result** (30 minutes, `--minutes=` for longer) and prints it: run it in the background, and tell
  the user that a test is ready and how long it takes. All options are in its top comment.
- **On the phone:** nothing runs before **Start test**. A picture of every stage is sent without a tap; a question has the
  buttons **Looks right** and **Not right**, a note and **Send screenshot**. After that the page says **Done**, also when it is
  opened again; **Run again** repeats the test under a new run number.
- **Ask one question about one thing,** in plain words, and point at it with `--stage=`: the page jumps to that stage and
  frames it in red. For numbers use `--data=`: it takes no pictures, which would disturb a measurement.
- **Pages must fit the screen:** stages with `width="100%"`, no fixed width in pixels.
- **What the pictures don't show:** they are the pixels of the canvases, put together with each layer's opacity and blend mode.
  A layer's CSS filter is missing (`show.js` says so), and so is all HTML around the stage: for these, ask for a screenshot.
- **Results stay in `scratch/`** (`show.js` prints the paths). Never commit them: the repository is public, and a screenshot can show private
  things.
- **First time on a laptop:** when Windows asks whether Node.js may be reached from the network, the user allows it. While the
  dev server runs, everybody in the same Wi-Fi can open the project's files and send results: use it at home, not in a
  public network.

## The Test Projects

`tests/types/` and `tests/smoke/<app>/` are the only folders with their own `package.json` and committed
`package-lock.json`. Their `node_modules` (ignored by git) is installed there with `npm ci`, never elsewhere. Add or
update a package there only with the user's OK, and commit the lock file.
