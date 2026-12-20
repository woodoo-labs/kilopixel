// Build checks (design/done/2026-11-15_testing_plan.md, step 6), no dependencies:
// - the checks build.js runs before building (top-level declarations, trailing whitespace, the underscore rule)
//   refuse what they should, tested with small examples kept in memory;
// - the committed build output matches the sources (catches a forgotten `node build.js`, e.g. on the other laptop);
// - the sizes written in the docs match the build (CLAUDE.md "File size after a build");
// - the gallery's example pages fit what gallery.html and its download need (design/done/2026-12-16_gallery_plan.md §7).
// Usage: node tools/check_build.js → one line per check; exit code 1 if one fails. Also run by tools/run_tests.js.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const { VERSION, readSources, checkSources, bundleSource, checkerSource, starterPage } = require(path.join(ROOT, 'build.js'));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

// checkSources() on in-memory files: expect problems containing each of `expected` (none: no problems)
function expectProblems(files, expected) {
  const problems = checkSources(files, Object.keys(files));
  if (expected.length === 0) {
    if (problems.length > 0) throw new Error(`unexpected: ${problems.join('; ')}`);
    return;
  }
  for (const text of expected) {
    if (!problems.some((p) => p.includes(text))) throw new Error(`no problem mentioning "${text}" (got: ${problems.join('; ') || 'none'})`);
  }
}

// --- The checks of build.js ---

check('refuses top-level declarations (class, const, let, var, function, async function, function*)', () => {
  for (const line of ['class leak {}', 'const leak = 1;', 'let leak;', 'var leak;', 'function leak() {}',
    'async function leak() {}', 'function* leak() {}']) {
    expectProblems({ 'a.js': `pxl.ok = 1;\n${line}\n` }, ['"leak"']);
  }
});

check('accepts declarations on pxl and indented ones', () =>
  expectProblems({ 'a.js': 'pxl.Thing = class Thing {};\npxl.fn = function() {\n  const inner = 1;\n};\n' }, []));

check('refuses trailing whitespace, with the line number', () =>
  expectProblems({ 'a.js': 'pxl.a = 1;\npxl.b = 2;  \n' }, ['trailing whitespace in a.js:2']));

check('refuses a _field used in another file', () =>
  expectProblems({
    'a.js': 'pxl.A = class A { constructor() { this._count = 0; } };\n',
    'b.js': 'pxl.read = function(a) { return a._count; };\n'
  }, ['_count']));

check('refuses a field without _ used only in its own file', () =>
  expectProblems({ 'a.js': 'pxl.A = class A { constructor() { this.count = 0; } get() { return this.count; } };\n' }, ['rename it to _count']));

check('accepts _fields kept in their file and shared fields used elsewhere', () =>
  expectProblems({
    'a.js': 'pxl.A = class A { constructor() { this._own = 0; this.shared = 1; } };\n',
    'b.js': 'pxl.read = function(a) { return a.shared; };\n'
  }, []));

check('the engine sources pass the checks', () => {
  const problems = checkSources(readSources());
  if (problems.length > 0) throw new Error(problems.join('; '));
});

// --- Build output up to date ---

check('dist/pxl.js matches the sources in src/ (run node build.js after changing src/)', () => {
  const expected = bundleSource(readSources());
  for (const file of ['dist/pxl.js', `dist/kilopixel-v${VERSION}.js`]) {
    if (read(file) !== expected) throw new Error(`${file} is not the current build of src/`);
  }
});

check('the scene checker in dist/ and docs/download/ matches src/check.js', () => {
  const expected = checkerSource();
  for (const file of ['dist/pxl.check.js', 'docs/download/pxl.check.js']) {
    if (read(file) !== expected) throw new Error(`${file} is not the current build of src/check.js (run node build.js)`);
  }
});

// An import during server-side rendering runs the bundle in Node, without window (framework plan §19.2, W8)
check('the bundle and the checker load without a browser (server-side rendering) and define nothing', () => {
  for (const file of ['dist/pxl.js', 'dist/pxl.min.js', 'dist/pxl.check.js']) {
    const sandbox = { console };
    require('vm').runInNewContext(read(file), sandbox, { filename: file });
    if ('pxl' in sandbox) throw new Error(`${file} defined pxl without a window`);
  }
});

check('the minified copies in dist/ and docs/ are identical', () => {
  const minified = read(`dist/kilopixel-v${VERSION}.min.js`);
  for (const file of ['dist/pxl.min.js', 'docs/js/pxl.min.js', 'docs/download/pxl.min.js']) {
    if (read(file) !== minified) throw new Error(`${file} differs from dist/kilopixel-v${VERSION}.min.js`);
  }
});

// The files in a zip archive as { name: Buffer }, without packages: the central directory at the end lists every
// entry with its real sizes (zip tools may write them only after the data) and where its local header starts.
function readZip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); // end of central directory
  if (end === -1) throw new Error('not a zip archive');
  const count = buffer.readUInt16LE(end + 10);
  let p = buffer.readUInt32LE(end + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(p + 10);
    const size = buffer.readUInt32LE(p + 20);
    const nameLength = buffer.readUInt16LE(p + 28), extraLength = buffer.readUInt16LE(p + 30);
    const commentLength = buffer.readUInt16LE(p + 32), local = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    if (method === 8) files[name] = zlib.inflateRawSync(data);
    else if (method === 0) files[name] = data;
    else throw new Error(`${name}: compression method ${method}`);
    p += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

// build.js writes the starter kit from docs/download/index.html, the minified bundle and the checker; a build without engine
// changes only changes the zip's file times, so restoring it from git is tempting, and wrong after an engine change
check('the starter kit zip contains the current pxl.min.js, pxl.check.js and index.html', () => {
  const files = readZip(fs.readFileSync(path.join(ROOT, 'docs/download/kilopixel-boilerplate.zip')));
  const expectedHtml = starterPage(read('docs/download/index.html'));
  const wrong = [];
  if (!files['js/pxl.min.js']) wrong.push('js/pxl.min.js missing');
  else if (!files['js/pxl.min.js'].equals(fs.readFileSync(path.join(ROOT, 'dist/pxl.min.js')))) wrong.push('js/pxl.min.js is not dist/pxl.min.js');
  if (files['js/pxl.check.js']?.toString('utf8') !== read('dist/pxl.check.js')) wrong.push('js/pxl.check.js is missing or not dist/pxl.check.js');
  if (!files['index.html']) wrong.push('index.html missing');
  else if (files['index.html'].toString('utf8') !== expectedHtml) wrong.push('index.html is not docs/download/index.html');
  if (wrong.length > 0) throw new Error(`${wrong.join('; ')} (run node build.js and commit the zip)`);
});

// --- TypeScript definitions (design/done/2026-10-30_framework_compatibility_plan.md §27) ---

// build.js generates them from the bundle; they must match the current engine in dist/types/ and in the download
check('the TypeScript definitions in dist/types/ and docs/download/types/ match the engine', () => {
  const bundle = read('dist/pxl.js');
  const version = (bundle.match(/Kilopixel v([\d.]+)/) || [])[1];
  const expected = require('./build_types.js').buildTypes(bundle, version);
  const wrong = [];
  for (const dir of ['dist/types', 'docs/download/types']) {
    for (const [name, text] of Object.entries(expected)) {
      const file = path.join(ROOT, dir, name);
      if (!fs.existsSync(file)) wrong.push(`${dir}/${name} missing`);
      else if (fs.readFileSync(file, 'utf8') !== text) wrong.push(`${dir}/${name} is out of date`);
    }
  }
  if (wrong.length > 0) throw new Error(`${wrong.join('; ')} (run node build.js)`);
});

// --- Sizes in the docs (CLAUDE.md "File size after a build") ---

check('the sizes of pxl.min.js in installation.html and KILOPIXEL.md match the build', () => {
  const minified = fs.readFileSync(path.join(ROOT, 'dist/pxl.min.js'));
  const kb = Math.round(minified.length / 1024);
  const gzipKb = Math.round(zlib.gzipSync(minified, { level: 9 }).length / 1024);
  const wrong = [];
  const installation = read('docs/installation.html');
  if (!installation.includes(`(<code>pxl.min.js</code>, ~${kb}KB, ~${gzipKb}KB gzipped)`)) wrong.push(`installation.html section 1 text: ~${kb}KB, ~${gzipKb}KB gzipped`);
  if (!installation.includes(`Download pxl.min.js (~${kb}KB)`)) wrong.push(`installation.html download button: ~${kb}KB`);
  if (!read('reference/KILOPIXEL.md').includes(`**Total Source**: ~${kb}KB minified`)) wrong.push(`KILOPIXEL.md header: ~${kb}KB minified`);
  if (wrong.length > 0) throw new Error(`expected ${wrong.join('; ')}`);
});

// --- The gallery (design/done/2026-12-16_gallery_plan.md §7) ---

// gallery.html imports each example's stage into the page, where ids are global (ref.<id>), and the download is the
// file itself: every slide needs its page and every page a slide; each page has a title, a description, one square
// stage whose id is the file name, and no script but the engine; no id is used twice across them and gallery.html.
check('every gallery example has a slide, one square stage named after its file, no other script, unique ids', () => {
  const problems = [];
  const files = fs.readdirSync(path.join(ROOT, 'docs/gallery')).filter((f) => f.endsWith('.html')).sort();
  const gallery = read('docs/gallery.html');
  const slides = [...gallery.matchAll(/<a class="gallery-slide" href="gallery\/([^"]+)"/g)].map((m) => m[1]);
  for (const slide of slides) if (!files.includes(slide)) problems.push(`slide ${slide}: no such page`);
  for (const file of files) if (!slides.includes(file)) problems.push(`${file}: no slide in gallery.html`);
  const owners = new Map();
  const claim = (text, owner) => {
    for (const [, id] of text.matchAll(/<[a-z][\w-]*\b[^>]*?\sid="([^"]+)"/g)) {
      if (owners.has(id) && owners.get(id) !== owner) problems.push(`id "${id}" in ${owners.get(id)} and ${owner}`);
      owners.set(id, owner);
    }
  };
  claim(gallery, 'gallery.html');
  for (const file of files) {
    const page = read(`docs/gallery/${file}`);
    const stages = [...page.matchAll(/<pxl-stage\b[^>]*>/g)].map((m) => m[0]);
    const scripts = [...page.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    if (!/<title>[^<]+ \| Kilopixel<\/title>/.test(page)) problems.push(`${file}: no <title>… | Kilopixel</title>`);
    if (!/<meta name="description" content="[^"]+">/.test(page)) problems.push(`${file}: no <meta name="description">`);
    if (stages.length !== 1) problems.push(`${file}: ${stages.length} stages, expected 1`);
    else {
      if (!stages[0].includes(`id="${file.slice(0, -5)}"`)) problems.push(`${file}: the stage's id is not "${file.slice(0, -5)}"`);
      if (!stages[0].includes('ratio="1 / 1"')) problems.push(`${file}: the stage is not ratio="1 / 1"`);
    }
    if (scripts.length !== 1 || scripts[0] !== '<script src="../js/pxl.min.js">') problems.push(`${file}: expected only <script src="../js/pxl.min.js">`);
    claim(page, file);
  }
  if (problems.length > 0) throw new Error(problems.join('; '));
});

// Runs every check; returns { passed, total, failures: [{ name, error }] }
function runChecks() {
  const failures = [];
  for (const { name, fn } of checks) {
    try {
      fn();
    } catch (error) {
      failures.push({ name, error: error.message });
    }
  }
  return { passed: checks.length - failures.length, total: checks.length, failures };
}

module.exports = { runChecks };

if (require.main === module) {
  const { passed, total, failures } = runChecks();
  for (const { name } of checks) {
    const failure = failures.find((f) => f.name === name);
    console.log(`${failure ? '✗' : '✓'} ${name}${failure ? ` — ${failure.error}` : ''}`);
  }
  console.log(`Build checks: ${passed}/${total} passed`);
  process.exitCode = failures.length === 0 ? 0 : 1;
}
