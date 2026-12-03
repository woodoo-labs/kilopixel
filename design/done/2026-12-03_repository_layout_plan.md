# Repository Layout: README, LICENSE, `src/`, `reference/`

- **Status**: ✅ **Implemented** (2026-12-03, §6)
- **Related**: `design/2026-11-27_release_0_1_plan.md` (group C: what the release needs), `design/README.md` (moving plans and fixing links), `.claude/CLAUDE.md` ("Where Things Are")

The repository has no `README.md` and no `LICENSE`, the engine source sits in `js/` next to the docs site's own
`docs/js/`, and the language and engine references live in the hidden folder `.agents/`. Proposed: add the two root
files, rename `js/` to `src/`, move the references to `reference/` and the TODO list to `design/`. No engine behavior
changes. Decided: D1–D4 as recommended (§3), copyright holder `woodoo-labs`. Built 2026-12-03 (§6).

---

## 1. The Problems

| # | Today | Why it matters |
|---|---|---|
| P1 | No `README.md` | GitHub shows the README on the repository page; without one a visitor sees only a file list. npm shows the same file on the package page (release plan C2) |
| P2 | No `LICENSE` | Without a license nobody may legally use, copy or change the code, even though it is public. A release (release plan §1) needs one |
| P3 | Engine source in `js/` | `src/` is the usual name for a library's source. `js/` names the language, which every file has, and is ambiguous: `docs/js/` holds the docs site's scripts (`layout.js`, `pxl.min.js`, `shapes/gauge.js`) |
| P4 | `.agents/KILOPIXEL.md`, `.agents/ENGINE.md`, `.agents/TODO.md` | They are project documents that a human contributor needs as much as an AI, not tool settings. A dot folder is hidden in Windows Explorer and many tools, and reads as configuration. `.agents/` is no convention either: the one that exists is a single root file `AGENTS.md`; Claude Code reads `.claude/CLAUDE.md` |

## 2. The Changes

### 2.1 `README.md` and `LICENSE` (P1, P2)

- `LICENSE`: the full license text (D1) with the year and the copyright holder.
- A license notice at the top of every build output (D2): `/*! Kilopixel v0.1.0 | MIT License | <repository URL> */`.
  Terser keeps `/*!` comments by default, so it survives in `pxl.min.js`. Today's `/** Kilopixel Framework v0.1.0 */`
  in `dist/pxl.js` is dropped by the minifier.
- `README.md`, short: what Kilopixel is (one sentence), a small example from `docs/index.html`, "pre-release, the API
  may change", links to the docs site (`https://woodoo-labs.github.io/kilopixel/`) and its installation page, a
  "Development" section (`node tools/serve.js`, `node tools/run_tests.js`, where the references and plans are), the
  license. The npm package (release plan C2) uses the same file, extended on release day.

### 2.2 `js/` → `src/` (P3, D3)

`git mv js src` keeps the history (`git log --follow`). The build output doesn't contain source paths, so `dist/`
stays byte for byte the same: a rebuild proves the rename.

| Where | Mentions of `js/` |
|---|---|
| `build.js` (the `files` list) | 24 |
| `tools/check_build.js`, `tools/check_plans.js` (messages, `walk('js')`) | 7 |
| `.agents/ENGINE.md` | 25 |
| `.claude/CLAUDE.md`, `design/README.md` | 4 |
| open plans in `design/` and parked plans in `design/ideas/` | about 65 |
| prototypes in `design/prototypes/` (two comments) | 2 |

The `js/` links in docs pages (`src="js/pxl.min.js"`) are the docs site's own folder and stay. Closed plans in
`design/done/` and `design/archive/` stay as they are (history, `design/README.md`).

### 2.3 `.agents/` → `reference/` and `design/` (P4, D4)

| File | New place |
|---|---|
| `.agents/KILOPIXEL.md` | `reference/KILOPIXEL.md` |
| `.agents/ENGINE.md` | `reference/ENGINE.md` |
| `.agents/TODO.md` | `TODO.md` in `design/`: the TODO list and the plans belong together (`design/README.md` holds the rules for both) |

The file names stay, so the 95 mentions by name alone (`KILOPIXEL.md §8` in test comments, `ENGINE.md §4.3`) stay
correct. Only the 55 mentions of the path `.agents/` in 20 files change: `.claude/CLAUDE.md`, `design/README.md`,
`tools/check_plans.js` (the `TODO` and `REFERENCES` paths and the live-path pattern), `tools/check_build.js` (the size
in the KILOPIXEL.md header), `docs/DOCS_STANDARDS.md`, the references themselves, and open and parked plans.

## 3. Decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | License | MIT / Apache-2.0 / another | **Decided 2026-12-03: MIT.** The most common license for JavaScript libraries on npm and CDNs, short, allows everything with the notice kept. Apache-2.0 adds an explicit patent grant and a longer notice duty. Copyright holder: `woodoo-labs` |
| D2 | Notice in the build | a `/*! … */` line in every build output / `LICENSE` only | **Decided 2026-12-03: in the build.** MIT asks that the notice goes with every copy, and `pxl.min.js` from a CDN is the copy people use. About 70 bytes; the KB sizes in the docs most likely stay |
| D3 | Engine folder | `src/` / keep `js/` | **Decided 2026-12-03: `src/`** (P3). Before the release is the cheapest time; afterwards outside links to source files would break |
| D4 | References | A: `reference/` with the names kept, TODO to `design/` / B: root files renamed `ARCHITECTURE.md` and `REFERENCE.md` / C: keep `.agents/` | **Decided 2026-12-03: A.** Visible, the root stays small (`README.md`, `LICENSE`, later `CHANGELOG.md` from release plan R5), and no mention by name changes (B would change 95 more). `ARCHITECTURE.md` is a known convention, but not one worth the extra churn |

## 4. Order and Checks

Three commits, each with `node tools/run_tests.js` and `node tools/check_plans.js` clean:

1. `docs(repo): README and MIT license` (with D2: `build.js` writes the notice; a rebuild, the starter-kit zip
   included).
2. `refactor(engine): js/ renamed to src/`: `git mv`, paths in the files of §2.2, a rebuild that leaves `dist/`
   unchanged.
3. `docs(repo): references in reference/, TODO in design/`: `git mv`, paths in the files of §2.3.

Then the plan moves to `design/done/` with a short "Built" section, its TODO item is removed, and the TODO item "AI
Discoverability" (README with the npm package) and release plan C1 (`llms-full.txt` generated from
`.agents/KILOPIXEL.md`) name the new paths. The other laptop needs nothing beyond a pull: git moves the files.

## 5. Not Changed

- **`design/`**: a known name for design documents (Go keeps its proposals in `design/`); `docs/` is taken by the site.
- **`dist/` committed**: users load one `<script>` without a build step, and the docs and starter kit use the build.
- **`.claude/`**: where Claude Code looks for `CLAUDE.md` and `launch.json`. `.claude/worktrees/` is the desktop
  app's, ignored through `.git/info/exclude` on each laptop.
- **`examples/testNN.html`**: "test" next to `tests/` is confusing, but renaming 50 pages is worth it only together with
  sorting the examples (release plan group D).

## 6. Built (2026-12-03)

Three commits, as in §4:

1. `8b46ffb docs(repo): README and MIT license`: `LICENSE` (MIT, `woodoo-labs`), `README.md`, and the notice
   `/*! Kilopixel v0.1.0 | MIT License | https://github.com/woodoo-labs/kilopixel */` from `build.js`, which replaces
   the old `/** Kilopixel Framework */` header. Terser keeps it as the first line of `pxl.min.js`; the sizes stayed
   ~79KB and ~24KB gzipped. `tools/check_build.js` reads the version from the new notice.
2. `580f23c refactor(engine): js/ renamed to src/`: 23 files moved, 125 lines in 20 files. A rebuild left `dist/` and the `docs/`
   copies byte for byte the same; the starter-kit zip differed only in file times and was restored from git.
3. The references moved (`reference/KILOPIXEL.md`, `reference/ENGINE.md`, `TODO.md` in `design/`), and `.agents/` is
   gone; the paths changed in 21 files.

Deviations and decisions during the build:

- **Prototypes not changed** (§2.2 planned two comments): prototypes belong to their plans and are history, and one
  of the two names `js/graphics.js`, a file that no longer exists.
- **`tools/check_plans.js`** skips `TODO.md` when it lists the plans in `design/`, checks the paths in the root
  `README.md` as well, and treats `reference/` paths as live paths (instead of `.agents/`).
- The search and replace for `js/` also caught the starter kit's own `js/` folder in `build.js`
  (`src="js/pxl.min.js"` in the zip); fixed before the commit. The docs site's `docs/js/` was never touched.

Left: nothing for this plan. The npm README is the root `README.md`, extended with the package (TODO "Distribution
and More Framework Smoke Pages").

## Log

- 2026-12-03: ✅ Implemented (§6), moved to `design/done/`.
- 2026-12-03: 🟢 Decided: D1 MIT (copyright holder `woodoo-labs`), D2 notice in the build, D3 `src/`, D4 A (`reference/`).
- 2026-12-03: written.
