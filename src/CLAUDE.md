# Engine Source

Rules for the files in `src/`, on top of `.claude/CLAUDE.md`. How the engine works: `reference/ENGINE.md`. After a
change here: `node build.js`, then `node tools/run_tests.js --tests`.

## Engine Code Rules

- **Only `pxl` is global.** Classes are expressions on the namespace (`pxl.Line = class Line extends pxl.Shape`); internals go on `pxl._*`. `build.js` refuses top-level `class` / `const` / `let` / `var` / `function`.
- **Zero allocations in per-frame paths:** pre-allocated records and typed arrays, as in the existing shapes.
- **No defensive fallbacks** for attribute values (`alpha !== undefined`, `shadowblur || 0`): every attribute is initialized from `static defaults`.

## Engine Code Style

Decided 2026-10-27 (`design/done/2026-10-27_engine_cleanup_inventory_note.md` §2). The newest code (`line.js`, `polyline.js`, `matrix.js`) is the reference.

- **`pxl.` inside namespace functions:** `pxl.*` functions refer to other parts as `pxl.x`, never `this.x` (works when a function is passed around). Class and object methods use `this` as usual.
- **Fields in the constructor:** every field an object will ever have is set in its constructor (stable hidden classes, one place to see the state). State that a class caches belongs to that class: code in other files doesn't write it (e.g. `applyLineDash()` and `resolveFilter()` are methods, not `pxl.*` helpers).
- **Leading `_` = ownership** (decided 2026-10-28): a field with `_` is read and written only in the file that declares it; a field without `_` is also used by another engine file. `_` isn't about users (what custom shapes may use is the list in `reference/KILOPIXEL.md` §12, not every field without `_`): it tells the reader of the engine whether changing a field affects other files. `build.js` checks both directions by name (equal names in different classes count together) and names each field that breaks the rule. In the `pxl` namespace, `pxl._x` is mutable internal data (registries, scratch matrices, hit state); functions, classes and constants have no `_`.
- **Invalid user values:** guard only where an invalid value would throw or freeze (e.g. `step <= 0` in the grid), with a short comment. Otherwise no guard (an invalid value may simply draw nothing).
- **Reuse helpers instead of repeating checks:** `pxl.sortByDOMPosition`, `pxl.rewriteExpression`, `pxl.hasLineDash`, `hasFill()` / `isStroked()`, `pxl.arcEndRadians`.
- **Comments explain why**, in plain sentences. No history (git has it), no CAPS labels, no "zero-GC" / "highly optimized" tags; mention allocation only where the choice isn't obvious. Sections: `// ===` banners between top-level parts of a file, `// --- Section ---` inside classes and long methods.
- **Formatting:** 2 spaces, single quotes, `function(` without space, camelCase. `observedAttributes` / `defaults` longer than ~120 characters are split over lines, grouped like the KILOPIXEL.md tables. Deliberate alignment (`if (prop === 'x')      return …`) is fine; there is no auto-formatter. `.editorconfig` sets indentation, LF and trimming; `build.js` refuses trailing whitespace and fields that break the underscore rule.

## Tests for Engine Changes

How the test pages work: `tests/CLAUDE.md`.

- Every engine fix gets a test (committed, unlike `scratch/`).
- A new attribute gets tests for its default, an empty value, a removed value and its main effect.
- A bug found but not fixed gets a `test.known()`: it shows as "known" until the fix makes it pass, then it fails the run until it is changed to `test()`.
- After changes to interaction (events, hit testing, cursor) or to properties, also run `node tools/run_tests.js --smoke` (the framework pages in `tests/smoke/`; needs internet) and try one smoke page with the real mouse in the visible browser pane: frameworks have rules of their own that the scripted checks can miss (React's `onPointerEnter`, found that way).
