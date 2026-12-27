# Tools

Rules for the files in `tools/`, on top of `.claude/CLAUDE.md`. Node scripts without packages, run from the repo root.
Options and details are in the comment at the top of each file; this page says what exists and when it may change.

## What Is Here

| File | Kind | What |
|---|---|---|
| `run_tests.js` | check | all checks and tests, also in Firefox and the iPhone simulator (`--browser`) and on GitHub Actions (`tests/CLAUDE.md`) |
| `check_build.js` | check | the build output matches `src/`, sizes in the docs, the gallery's example pages; part of `run_tests.js` |
| `check_plans.js` | check | plans, TODO and references follow `design/README.md` |
| `build_types.js` | build | the TypeScript definitions; run by `build.js` |
| `serve.js` | build | the dev server; `/@<commit>/<page>` runs a page on the engine built at that commit, `/phone` is the phone page |
| `check_pages.js` | helper | lists mistakes the engine accepts silently on docs and example pages (unknown attributes, a `ref` to a missing id), also in code snippets, which the scene checker (`dist/pxl.check.js`, part of the page sweep) doesn't read. Run it after writing or changing a docs page |
| `compare_builds.js` | helper | the speed of an old build against the new one, on any page. Use it instead of writing a new benchmark runner |
| `compare.html` | helper | a page in the browser, served by `serve.js`: one page with an old engine and the new one, side by side, and the stages whose pixels differ. For checking what an engine change changes on screen (`examples/test57.html` for arrowheads) |
| `phone/` | helper | tests on the user's phone, always at the same address (`tests/CLAUDE.md` "On a Phone"): `show.js` sets a test and waits for its result, `page.html` is the page on the phone, `receive.js` its part of the dev server, `hook.js` collects the console of the page under test |
| `examples_overview.js` | helper | a page for sorting the examples (keep / gallery / delete). For the parked examples cleanup; delete it when that is done |

## When They May Change

- **Checks and build: only with the user's OK,** like the engine. They decide whether work counts as finished, so a check
  is never loosened, skipped or given an exception to make a run pass: fix the cause, or show the user why the check is
  wrong.
- **Helpers:** a small repair may be made without asking, when a helper no longer runs or reports something wrong because
  the project changed (a moved file, a renamed field, a new keyword). Say so in the answer. New options, other output,
  a rewrite or deleting one: ask first.
- **A special case for one task** isn't built into a helper: copy it to `scratch/` and change the copy.
- **After a change,** run the tool once and update its top comment and the table above.

## Scratch or Tools?

A script starts in `scratch/`, which may be emptied at any time. When the same kind of script is needed a second time,
suggest moving one good version here. A script that a plan relies on for its numbers goes to `design/prototypes/<plan>/`
(`design/README.md`). What a tool writes goes to `scratch/` (except the build).
