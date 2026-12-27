# Kilopixel

Declarative, reactive HTML5 Canvas engine built on Web Components (`<pxl-stage>`, `<pxl-layer>`, `<pxl-circle>`, …). Zero dependencies, one classic `<script>`, no build step for users.

**Pre-release:** nothing is published yet. Backwards compatibility is not required: prefer the cleanest API and implementation, and update affected docs pages and examples in the same change instead of keeping legacy code paths.

## Where Things Are

| Path | What |
|---|---|
| `reference/KILOPIXEL.md` | Language reference: every element and attribute, expressions, interaction, as authors write them. Read it before docs or example work |
| `reference/ENGINE.md` | Engine internals: source files, compiler, reactivity, the frame, drawing, hit testing, build, and the checklist for adding an attribute. Read the relevant sections before engine work |
| `design/TODO.md` | Roadmap: planned work only, one short item each |
| `src/` | Engine source. Build order is the `files` list in `build.js`. Code rules: `src/CLAUDE.md` |
| `docs/` | Public documentation site, published by GitHub Pages from `main` on every push (work in progress on `main` is public). Rules: `docs/DOCS_STANDARDS.md` |
| `design/` | Plans: why something is built the way it is. Open ones in `design/`, parked in `design/ideas/`, closed in `design/done/` and `design/archive/`, prototypes in `design/prototypes/`. Rules: `design/README.md` |
| `tests/` | Automated tests and the test projects: `tests/CLAUDE.md` |
| `tools/` | `run_tests.js` (all checks and tests), `check_plans.js`, `check_build.js`, `serve.js` (dev server), `build_types.js`; helpers: `check_pages.js` (mistakes on docs and example pages), `compare_builds.js` (speed, old build against new), `compare.html` (pixels, old engine against new, in the browser), `examples_overview.js`, `phone/` (tests on the user's phone). When they may change: `tools/CLAUDE.md` |
| `examples/test*.html` | Manual demo and test pages |
| `scratch/` | Temporary files, gitignored, different on each laptop; may be emptied at any time |
| `dist/` (also `dist/types/`), `docs/js/pxl.min.js`, `docs/download/*` (also `docs/download/types/`) | **Build output.** Never edit by hand; they are committed. Exception: `docs/download/index.html` is the starter kit source, from which `node build.js` makes the zip |

## Workflow

- **Approval before edits:** before changing any project file outside `scratch/`, describe what you will change and wait for an explicit OK. A code preview is not required. Reading, searching, running the dev server and writing to `scratch/` need no approval.
- **Build:** run `node build.js` after changing anything in `src/` (not after `.html` / `.md`-only changes). It runs Terser through `npx`; never install packages locally or create `node_modules` (use `npx` or a global install; the test projects are the one exception, `tests/CLAUDE.md`). A build rewrites `dist/`, the `docs/` copies of `pxl.min.js` and the starter-kit zip: commit them together, and after a build that changed `src/` don't restore any of them from git (the zip contains `pxl.min.js`; `tools/check_build.js` checks all of them).
- **File size after a build:** update the `~NNKB` size of `pxl.min.js` (the build's "Minified size", rounded to whole KB) in `docs/installation.html` (section 1 text and download button) and in the header line of `reference/KILOPIXEL.md`, and the `~NNKB gzipped` size (the build's "Gzipped size") in the section 1 text of `docs/installation.html`. `tools/check_build.js` fails until they match.
- **Keep the reference in sync:** when engine behavior or an attribute changes, update `reference/KILOPIXEL.md` (what authors see) and `reference/ENGINE.md` (how the engine does it) in the same change, plus the affected docs pages and examples. Each fact is stated once, in one of the two. They describe the current engine only: no dates, no "before / now" history, no series of measurements; why and how something was decided stays in the plans, linked as "Design: `design/…`" (a cost that guides usage may stay as one number). When a change removes or renames something, `git grep` `reference/`, `design/TODO.md`, `tests/`, `docs/` and `examples/` and fix what describes the old behavior, in the same change. `node tools/check_plans.js` checks that the two have no dates and name only engine functions and fields that exist in `src/`.
- **Plans and TODO:** size a change before starting and name the size when describing it for approval: **small** (a fix, an attribute, a docs page, a refactor inside one file): no plan, a commit with a clear message and a test; **feature**: a short plan, agreed before building; **architecture**: a full plan. Before writing or changing a plan, a prototype in `design/prototypes/` or a TODO item, read `design/README.md`; then run `node tools/check_plans.js`, which must report no problems.
- **Tests:** after every engine change and build, run `node tools/run_tests.js --tests` (under a minute); all tests must pass. Before a commit, run `node tools/run_tests.js` (also the scaling page and the sweep of all docs and example pages: no console messages); after a change to drawing or interaction also `node tools/run_tests.js --browser firefox`. GitHub Actions runs both on every push. Safari: after a change to drawing and before a release, show `tests/all.html` on the user's iPhone with `node tools/phone/show.js` (`tests/CLAUDE.md` "On a Phone"); anything else that needs a look on the iPhone goes the same way. Which tests a change needs: `src/CLAUDE.md`.
- **Verify in the browser:** the dev server is `node tools/serve.js` (launch config `kilopixel`, http://localhost:8124, `/` redirects to `/docs/`). Check docs pages and `examples/` there, including the console. A hidden browser pane pauses animation frames and may not take screenshots: run tests with `node tools/run_tests.js`, check one page's console headless with `node tools/run_tests.js --page docs/x.html`, and use the pane for looking at pages.
- **Processes:** never stop processes by name (`taskkill /IM`, `pkill`): the user's own browser and tools run on the same machine. Stop only processes you started, by their id or through the tool that started them.
- **Line endings:** LF everywhere, set by `.gitattributes`. Don't change it per file.
- **Temporary files** (helper scripts, dumps, screenshots, visual prototypes) go in `scratch/`, not the project root. Don't delete them afterwards; the user cleans up. Nothing in `scratch/` must be needed later: it is git-ignored and differs between the two laptops.
- **Commits:** only when asked. Conventional style `type(scope): summary`, e.g. `feat(polyline): …`, `fix(arrows): …`, `docs(circle, ellipse): …`, `docs(design): …`, `refactor(engine): …`. No `!` or `BREAKING` footer before the first release: every change may break, so the marker says nothing.
- **Branches:** work happens on `main` (the user checks the docs site on other devices, and GitHub Pages publishes only `main`). Before a risky experiment, save the state as a pushed branch `snapshot/YYYY-MM-DD` (exist: `snapshot/2026-11-15`, `snapshot/2026-12-06`, `snapshot/2026-12-23`); a large experiment can also live on its own pushed branch, viewed through the dev server.
- **GitHub:** the `gh` CLI is installed on each laptop; the user logs in once with `gh auth login`. Use it to check the Actions run after a push and to read issues and pull requests.

## Working on Another Machine

The user works on two Windows laptops. When a session starts on a machine that hasn't pulled for a while, or when the user asks to sync:
1. `git fetch --prune` and `git status`; show what's new and pull only after the user's OK. Then `git branch -vv`: local branches marked `gone` were deleted on GitHub (from the other laptop); delete them (`git branch -D`) only after the user's OK.
2. **Line endings, once per machine:** if `git ls-files --eol` shows working files as `w/crlf`, the copy predates `.gitattributes`. With no uncommitted work, rewrite them once: `git rm -r --cached -q . && git reset -q --hard HEAD`.
3. If a `package-lock.json` in `tests/types/` or `tests/smoke/<app>/` changed in the pull (or `node_modules` is missing there), run `npm ci` in that folder.
4. Run `node tools/run_tests.js`; it must end with "All passed." (It starts the dev server itself if needed. The machine needs Chrome or Edge, and Node 22 or later for the fast page sweep; older Node works, the sweep is just slower.)

Only git syncs. `scratch/`, `.claude/worktrees/` and Claude's memory are per machine: rules that must hold on both laptops go in this file (or `src/CLAUDE.md`, `tests/CLAUDE.md`, `tools/CLAUDE.md`), not in memory.

## Working Style

- **Pragmatic over engineered:** measure before optimizing (e.g. a micro-benchmark against the 16.7 ms frame budget) and judge edge cases by whether real users would hit them. Lead with real bugs and cheap, high-impact fixes; label micro-optimizations as such; give a concrete use case when proposing an API change.
- **Show, don't only tell:** for geometry and visual questions, build a small prototype page in `scratch/` and show it in the browser. The user understands faster from pictures.
- **Used through HTML and the DOM:** authors use Kilopixel through HTML and the standard DOM (attributes, properties, events: `setAttribute()`, `el.r = 50`, `addEventListener()`); a feature for using a scene adds no Kilopixel-specific JavaScript calls (handlers assign: `ref.box.r += 10` does what `el.r += 10` does). The only JavaScript API is for extending Kilopixel: custom shapes (`pxl.Shape`, `pxl.defineShape()` and the members listed in `reference/KILOPIXEL.md` §12). The expression language (`wave()`, `toLocal()`, `ref.*`) is the language inside attributes, not a JavaScript API.
- **Public vs. internal:** some behavior in the references is internal on purpose (e.g. `ref.<id>.pN`). Don't document it in `docs/` unless the user decides to.

## Documentation Pages

- Read `docs/DOCS_STANDARDS.md` before creating or changing a docs page, and follow it (layout, colors, IDs, snippet formatting, no inline styles, neutral tone).
- The reference implementations are `polyline.html`, `circle.html`, `ellipse.html`, `line.html`.
- Ask before adding new CSS rules to `docs/css/docs.css`.

## English & Language Coach

Always answer in English, also when a message arrives in another language (e.g. the app's Commit button sends a German prompt). Code, comments, commit messages and project files are in English anyway.

The user is improving their English. Unless paused, start each response with a short **English & Phrasing Notes** section: noticeable typos, grammar fixes and more natural phrasing from the user's last message. Skip it when there is nothing worth noting. If the user asks to pause it, leave it out until they ask to resume.
