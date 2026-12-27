const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const zlib = require('zlib');

const VERSION = '0.1.0';

const files = [
  'src/engine.js',
  'src/reactivity.js',
  'src/matrix.js',
  'src/compiler.js',
  'src/motion.js',
  'src/gradient.js',
  'src/compositing.js',
  'src/isolation.js',
  'src/handlers.js',
  'src/interaction.js',
  'src/monitor.js',
  'src/elements/stage.js',
  'src/elements/node.js',
  'src/elements/layer.js',
  'src/elements/effects.js',
  'src/elements/group.js',
  'src/elements/shape.js',
  'src/elements/shapes/arc.js',
  'src/elements/shapes/circle.js',
  'src/elements/shapes/ellipse.js',
  'src/elements/shapes/rect.js',
  'src/elements/shapes/line.js',
  'src/elements/shapes/polyline.js',
  'src/elements/shapes/text.js',
  'src/elements/shapes/grid.js',
  'src/elements/variable.js'
];

// The scene checker: a script of its own (dist/pxl.check.js), not part of the engine bundle
const CHECKER = 'src/check.js';

// The engine sources as { file: text }, in build order
function readSources() {
  const sources = {};
  for (const file of files) {
    const filePath = path.join(__dirname, file);
    if (!fs.existsSync(filePath)) throw new Error(`Could not find file: ${file}`);
    sources[file] = fs.readFileSync(filePath, 'utf8');
  }
  return sources;
}

// The problems the build refuses, as messages (none = buildable). Separate from build() so that
// tools/check_build.js can test the checks with small examples.
function checkSources(sources, fileList = files) {
  const problems = [];

  // Only `pxl` may be global: a top-level declaration would leak into every script on the page
  // (design/done/2026-10-17_bundle_scope_plan.md). Define it on pxl (public) or pxl._ (internal) instead.
  const code = fileList.map(f => sources[f] + '\n').join('');
  const leak = code.match(/^(?:async\s+)?(?:class|const|let|var|function\*?)\s+([A-Za-z_$][\w$]*)/m);
  if (leak) problems.push(`top-level declaration "${leak[1]}" would become a global name. Define it on pxl instead.`);

  // Style checks (src/CLAUDE.md "Engine Code Style"); .editorconfig trims whitespace in most editors already
  for (const file of fileList) {
    const bad = sources[file].split('\n').findIndex(line => /[ \t]+$/.test(line));
    if (bad !== -1) problems.push(`trailing whitespace in ${file}:${bad + 1}`);
  }

  // Field ownership: a field with a leading _ is used only in the file that sets it (this._x = …);
  // a field without _ is also used in another engine file. Matched by name, so equal names in
  // different classes count together.
  const ownerFiles = {};
  for (const file of fileList) {
    for (const m of sources[file].matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) {
      (ownerFiles[m[1]] ||= new Set()).add(file);
    }
  }
  for (const [name, owners] of Object.entries(ownerFiles)) {
    const use = new RegExp(`\\.${name.replace(/\$/g, '\\$')}(?![\\w$])`);
    const otherFiles = fileList.filter(f => !owners.has(f) && use.test(sources[f]));
    const where = [...owners].map(f => path.basename(f)).join(', ');
    if (name.startsWith('_') && otherFiles.length > 0) {
      problems.push(`field ${name} (${where}) is also used in ${otherFiles.map(f => path.basename(f)).join(', ')}: rename it without _ (src/CLAUDE.md "Engine Code Style")`);
    } else if (!name.startsWith('_') && otherFiles.length === 0) {
      problems.push(`field ${name} (${where}) is used only there: rename it to _${name} (src/CLAUDE.md "Engine Code Style")`);
    }
  }
  return problems;
}

// The unminified bundle (dist/pxl.js): the sources in build order, with the version injected, inside a function that
// stops early in two cases (design/done/2026-10-30_framework_compatibility_plan.md §19.2, W8):
// - no browser (an import during server-side rendering in Next.js, Nuxt, SvelteKit, Astro): nothing to define;
// - <pxl-stage> already defined (the script loaded twice, e.g. a script tag and an import): a second copy would
//   replace window.pxl, and the first copy's elements would lose their registry.
const BUNDLE_START = `(function() {
if (typeof window === 'undefined' || typeof customElements === 'undefined') return;
if (customElements.get('pxl-stage')) {
  console.warn('[pxl] Kilopixel is already loaded (<pxl-stage> is defined); this second copy is ignored.');
  return;
}
`;
const BUNDLE_END = '})();\n';

// The license notice: the MIT license asks that it goes with every copy, and Terser keeps /*! comments in pxl.min.js
const NOTICE = `/*! Kilopixel v${VERSION} | MIT License | https://github.com/woodoo-labs/kilopixel */\n`;

function bundleSource(sources) {
  const code = files.map(f => sources[f] + '\n').join('');
  return NOTICE + BUNDLE_START +
    code.replace('window.pxl = {};', `window.pxl = { version: '${VERSION}' };`) + BUNDLE_END;
}

// docs/download/index.html as it is in the starter kit, where the scripts are in js/
function starterPage(html) {
  return html.replace('src="pxl.min.js"', 'src="js/pxl.min.js"').replace('src="pxl.check.js"', 'src="js/pxl.check.js"');
}

// dist/pxl.check.js: src/check.js with the version. Not minified: it is loaded only while a page is developed.
function checkerSource() {
  const code = fs.readFileSync(path.join(__dirname, CHECKER), 'utf8');
  const problems = checkSources({ [CHECKER]: code }, [CHECKER]);
  if (!code.includes("const VERSION = '0.0.0';")) problems.push(`no VERSION to write in ${CHECKER}`);
  if (problems.length > 0) throw new Error(problems.join('; '));
  return NOTICE + code.replace("const VERSION = '0.0.0'; // written by build.js", `const VERSION = '${VERSION}';`);
}

function build() {
  console.log('Concatenating and minifying framework files...');

  try {
    // 1. Read the sources, check them, and concatenate them
    const sources = readSources();
    const problems = checkSources(sources);
    if (problems.length > 0) {
      console.error('Error: ' + problems.join('\nError: '));
      process.exit(1);
    }
    const code = bundleSource(sources);

    // 2. Ensure dist/ directory exists
    const distDir = path.join(__dirname, 'dist');
    if (!fs.existsSync(distDir)) {
      fs.mkdirSync(distDir);
    }

    // 3. Save unminified bundle
    const unminifiedOutputPath = path.join(distDir, `kilopixel-v${VERSION}.js`);
    fs.writeFileSync(unminifiedOutputPath, code, 'utf8');
    const unminifiedAliasPath = path.join(distDir, 'pxl.js');
    fs.copyFileSync(unminifiedOutputPath, unminifiedAliasPath);

    // 3a. The scene checker, also for download
    const checker = checkerSource();
    fs.writeFileSync(path.join(distDir, 'pxl.check.js'), checker, 'utf8');
    fs.writeFileSync(path.join(__dirname, 'docs', 'download', 'pxl.check.js'), checker, 'utf8');

    // 3b. TypeScript definitions, generated from the bundle (tools/build_types.js), also for download
    const types = require('./tools/build_types.js').buildTypes(code, VERSION);
    for (const dir of [path.join(distDir, 'types'), path.join(__dirname, 'docs', 'download', 'types')]) {
      fs.mkdirSync(dir, { recursive: true });
      for (const [name, text] of Object.entries(types)) fs.writeFileSync(path.join(dir, name), text, 'utf8');
    }

    // 4. Write a temporary file for Terser to process
    const tempPath = path.join(distDir, 'temp_concat.js');
    fs.writeFileSync(tempPath, code, 'utf8');

    // 5. Minify using npx terser
    const outputPath = path.join(distDir, `kilopixel-v${VERSION}.min.js`);
    console.log(`Running global Terser for v${VERSION} (this may take a second)...`);
    
    // This executes terser on the command line
    // --keep-classnames: class expressions (pxl.Circle = class Circle …) keep readable names for DevTools and warnings
    execSync(`npx terser "${tempPath}" --compress passes=2 --mangle --keep-classnames -o "${outputPath}"`, { stdio: 'inherit' });

    // 6. Clean up temp file
    fs.unlinkSync(tempPath);

    // 7. Create generic pxl.min.js alias for tests
    const aliasPath = path.join(distDir, 'pxl.min.js');
    fs.copyFileSync(outputPath, aliasPath);

    // 7. Copy alias to docs folder so GitHub Pages has it locally
    const docsJsDir = path.join(__dirname, 'docs', 'js');
    if (fs.existsSync(docsJsDir)) {
      const docsAliasPath = path.join(docsJsDir, 'pxl.min.js');
      fs.copyFileSync(outputPath, docsAliasPath);
    }
    const docsDownloadDir = path.join(__dirname, 'docs', 'download');
    if (!fs.existsSync(docsDownloadDir)) {
      fs.mkdirSync(docsDownloadDir, { recursive: true });
    }
    fs.copyFileSync(outputPath, path.join(docsDownloadDir, 'pxl.min.js'));

    // 8. Generate docs/download/kilopixel-boilerplate.zip from docs/download/index.html
    console.log('Generating boilerplate ZIP archive...');
    const boilerplateTmpDir = path.join(distDir, 'boilerplate_tmp');
    if (fs.existsSync(boilerplateTmpDir)) {
      fs.rmSync(boilerplateTmpDir, { recursive: true, force: true });
    }
    fs.mkdirSync(boilerplateTmpDir);
    const boilerplateJsDir = path.join(boilerplateTmpDir, 'js');
    fs.mkdirSync(boilerplateJsDir);

    // Copy pxl.min.js and the scene checker into boilerplate_tmp/js/
    fs.copyFileSync(outputPath, path.join(boilerplateJsDir, 'pxl.min.js'));
    fs.writeFileSync(path.join(boilerplateJsDir, 'pxl.check.js'), checker, 'utf8');

    // Read index.html from docs/download/index.html and adjust the script paths for the zip package
    const boilerplateSourcePath = path.join(docsDownloadDir, 'index.html');
    let boilerplateHtml = fs.readFileSync(boilerplateSourcePath, 'utf8');
    boilerplateHtml = starterPage(boilerplateHtml);
    fs.writeFileSync(path.join(boilerplateTmpDir, 'index.html'), boilerplateHtml, 'utf8');

    const zipOutputPath = path.join(docsDownloadDir, 'kilopixel-boilerplate.zip');
    if (fs.existsSync(zipOutputPath)) {
      fs.unlinkSync(zipOutputPath);
    }

    // Clean up old unused zip locations if present
    const oldDistZip = path.join(distDir, 'kilopixel-boilerplate.zip');
    if (fs.existsSync(oldDistZip)) fs.unlinkSync(oldDistZip);
    const oldDocsZip = path.join(__dirname, 'docs', 'kilopixel-boilerplate.zip');
    if (fs.existsSync(oldDocsZip)) fs.unlinkSync(oldDocsZip);

    execSync(`npx -y bestzip "${zipOutputPath}" *`, { cwd: boilerplateTmpDir, stdio: 'inherit' });
    fs.rmSync(boilerplateTmpDir, { recursive: true, force: true });

    console.log(`Saved boilerplate ZIP to: ${zipOutputPath}`);

    // Calculate sizes
    const minifiedCode = fs.readFileSync(outputPath, 'utf8');
    const originalSize = (Buffer.byteLength(code, 'utf8') / 1024).toFixed(2);
    const minifiedSize = (Buffer.byteLength(minifiedCode, 'utf8') / 1024).toFixed(2);
    // What a server that compresses JavaScript (GitHub Pages, most hosts) sends over the network
    const gzippedSize = (zlib.gzipSync(minifiedCode, { level: 9 }).length / 1024).toFixed(2);
    
    console.log('\n✅ Build successful!');
    console.log(`Original size: ${originalSize} KB`);
    console.log(`Minified size: ${minifiedSize} KB`);
    console.log(`Gzipped size:  ${gzippedSize} KB`);
    console.log(`Saved unminified: ${unminifiedOutputPath}`);
    console.log(`Saved minified:   ${outputPath}`);

  } catch (err) {
    console.error('\nBuild failed:', err.message);
    process.exit(1);
  }
}

// `node build.js` builds; tools/check_build.js loads this file for its checks without building
if (require.main === module) build();
module.exports = { VERSION, files, readSources, checkSources, bundleSource, checkerSource, starterPage };
