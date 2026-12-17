// Looks for mistakes the engine accepts silently on the docs and example pages (live markup and escaped snippets):
// unknown attributes, unknown keyword values, ref.<id> to ids the page doesn't have, gradient arguments of the wrong
// shape or in the wrong unit. A list to look through, not a test: some pages do these things on purpose, and markup
// built in scripts isn't read. It changes nothing.
// Usage: node tools/check_pages.js [text]    only files whose path contains the text, e.g. docs/circle
const fs = require('fs');
const path = require('path');
const vm = require('vm');

process.chdir(path.resolve(__dirname, '..'));
const only = process.argv[2] || '';

// --- The engine's attribute lists, read from the built bundle (as tools/build_types.js does) ---
const anything = new Proxy(function() {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything, construct: () => anything });
const registry = new Map();
const context = {
  console: { warn() {}, error() {}, log() {} }, HTMLElement: class {}, ShadowRoot: class {}, PointerEvent: class {},
  MouseEvent: class {}, customElements: { define: (tag, cls) => registry.set(tag, cls), get: (tag) => registry.get(tag) },
  document: anything, getComputedStyle: () => anything, requestAnimationFrame: () => 0, performance: { now: () => 0 },
  setInterval: () => 0, setTimeout: () => 0, clearInterval: () => {}, ResizeObserver: anything, IntersectionObserver: anything,
  MutationObserver: anything, MessageChannel: anything, CSS: anything, navigator: anything, location: anything
};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync('dist/pxl.js', 'utf8'), context);
// Custom shapes of the docs (Star, Gauge)
for (const f of fs.readdirSync('docs/js/shapes')) vm.runInContext(fs.readFileSync(path.join('docs/js/shapes', f), 'utf8'), context);
const pxl = context.pxl;
const attributesOf = (tag) => registry.get(tag)?.observedAttributes;
const defaultsOf = (tag) => registry.get(tag)?.defaults || {};

const GLOBAL_ATTRS = new Set(['id', 'class', 'style', 'hidden', 'slot', 'title', 'lang', 'dir', 'tabindex', 'role', 'inert']);
const KEYWORDS = {
  linecap: ['butt', 'round', 'square'], linejoin: ['miter', 'round', 'bevel'], arrowstyle: ['filled', 'line'],
  align: ['start', 'end', 'left', 'right', 'center'], baseline: ['alphabetic', 'top', 'middle', 'bottom', 'hanging', 'ideographic'],
  weight: ['normal', 'bold', 'bolder', 'lighter', '100', '200', '300', '400', '500', '600', '700', '800', '900'],
  fontstyle: ['normal', 'italic', 'oblique'], direction: ['ltr', 'rtl', 'inherit'], mode: ['absolute', 'relative'],
  smoothstyle: ['centripetal', 'natural'],
  anchor: Object.keys(pxl.anchorX || {}),
  blend: ['source-over', 'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light',
    'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'lighter', 'plus-lighter'],
  mask: ['none', 'source-over', 'source-in', 'source-out', 'source-atop', 'destination-over', 'destination-in', 'destination-out',
    'destination-atop', 'lighter', 'copy', 'xor']
};

// --- Files and tags ---
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['download', 'js', 'css'].includes(e.name)) walk(p, out); }
    else if (e.name.endsWith('.html')) out.push(p.split(path.sep).join('/'));
  }
  return out;
}
function readTag(src, start) {
  const attrs = [];
  let i = start;
  while (i < src.length) {
    while (/\s/.test(src[i])) i++;
    if (src[i] === '>' || src.startsWith('/>', i) || src.startsWith('&gt;', i)) return { attrs, end: i };
    const name = /^[:@a-zA-Z_][\w:.@-]*/.exec(src.slice(i, i + 60));
    if (!name) return null;
    i += name[0].length;
    if (src[i] !== '=') { attrs.push([name[0], '']); continue; }
    i++;
    const q = src[i];
    if (q !== '"' && q !== '\'') return null;
    let close = i + 1;
    while (close < src.length && src[close] !== q) close = src.startsWith('<mark', close) ? src.indexOf('</mark>', close) + 7 : close + 1;
    attrs.push([name[0], src.slice(i + 1, close).replace(/<\/?mark[^>]*>/g, '')]);
    i = close + 1;
  }
  return null;
}
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const findings = [];
const add = (file, line, kind, text) => findings.push({ file, line, kind, text });

for (const file of [...walk('docs'), ...walk('examples')].filter((f) => f.includes(only))) {
  const raw = fs.readFileSync(file, 'utf8');
  // Script regions are left out: markup built in JavaScript has interpolations
  const src = raw.replace(/<script\b[\s\S]*?<\/script>/g, (m) => m.replace(/[^\n]/g, ' '));
  const ids = new Set([...raw.matchAll(/\sid=["']([\w$-]+)["']/g)].map((m) => m[1]));
  const re = /(<|&lt;)pxl-([a-z-]+)(?=[\s>&/])/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const snippet = m[1] === '&lt;';
    const tag = 'pxl-' + m[2];
    const line = src.slice(0, m.index).split('\n').length;
    const where = snippet ? 'snippet' : 'live';
    const known = attributesOf(tag);
    if (!known) { if (!snippet) add(file, line, 'unknown element', tag); continue; }
    const parsed = readTag(src, m.index + m[0].length);
    if (!parsed) continue;
    const defaults = defaultsOf(tag);
    for (let [name, value] of parsed.attrs) {
      if (snippet) value = decode(value);
      if (name.startsWith('pxl-on-') || name.startsWith('data-') || name.startsWith('aria-') || name.startsWith(':') ||
          name.startsWith('@') || GLOBAL_ATTRS.has(name)) continue;
      if (!known.includes(name)) { add(file, line, `unknown attribute (${where})`, `<${tag} ${name}="${value.slice(0, 40)}">`); continue; }
      const kw = KEYWORDS[name];
      if (kw && value && /^[a-z-]+$/.test(value) && !kw.includes(value) && !(name === 'weight' && /^\d+$/.test(value))) {
        add(file, line, `unknown keyword (${where})`, `${tag} ${name}="${value}"`);
      }
      // ref.<id> to an id the page doesn't have (live markup only; snippets use short names)
      if (!snippet) {
        for (const r of value.matchAll(/\bref\.([a-zA-Z_$][\w$]*)/g)) {
          if (!ids.has(r[1])) add(file, line, 'ref to a missing id', `<${tag} ${name}="…ref.${r[1]}…">`);
        }
      }
      // Gradients: argument shapes and units
      for (const g of value.matchAll(/\b(linear|radial|conic)\(\s*\[([^\]]*)\]/g)) {
        const parts = g[2].split(',').map((s) => s.trim());
        const nums = parts.map(Number);
        if (g[1] === 'radial') {
          if (![1, 3, 6].includes(parts.length)) add(file, line, `radial with ${parts.length} values (${where})`, g[0]);
          const radii = parts.length === 1 ? [nums[0]] : parts.length === 3 ? [nums[2]] : parts.length === 6 ? [nums[2], nums[5]] : [];
          if (radii.some((r) => r > 0 && r < 3)) add(file, line, `radial radius under 3 units (${where})`, g[0]);
        }
        if (g[1] === 'linear') {
          if (parts.length !== 4) add(file, line, `linear with ${parts.length} values (${where})`, g[0]);
          else if (nums.some((n) => !Number.isNaN(n) && (n < -2 || n > 3))) add(file, line, `linear point far outside the box (${where})`, g[0]);
        }
        if (g[1] === 'conic') {
          if (parts.length !== 3) add(file, line, `conic with ${parts.length} values (${where})`, g[0]);
          else if ([nums[1], nums[2]].some((n) => !Number.isNaN(n) && (n < -1 || n > 2))) add(file, line, `conic center far outside the box (${where})`, g[0]);
        }
      }
      // A filter in backticks without px on a length helper's raw form
      if (name === 'filter' && /`/.test(value) && /\b(blur|drop-shadow)\(\s*\$?\{?[^)p]*\)/.test(value) && !/px/.test(value)) {
        add(file, line, `filter in backticks without px (${where})`, value.slice(0, 60));
      }
      // Numbers where the default is a number but the value is a word (a typo like r="2O")
      if (typeof defaults[name] === 'number' && /^[0-9][0-9.]*[a-zA-Z]+$/.test(value)) add(file, line, `number with letters (${where})`, `${name}="${value}"`);
    }
  }
}

if (findings.length === 0) console.log('Nothing found.');
const byKind = {};
for (const f of findings) (byKind[f.kind] ||= []).push(f);
for (const [kind, list] of Object.entries(byKind).sort()) {
  console.log(`\n== ${kind}: ${list.length}`);
  for (const f of list.slice(0, 80)) console.log(`  ${f.file}:${f.line}  ${f.text}`);
  if (list.length > 80) console.log(`  … ${list.length - 80} more`);
}
