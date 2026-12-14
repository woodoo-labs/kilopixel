// What smoothstyle="natural" costs (natural_polyline.js against src/elements/shapes/polyline.js):
//   1. File size: dist/pxl.js with either polyline.js, minified like build.js (npx terser), gzipped at level 9.
//      Output goes to scratch/natural_cost/ (needs dist/pxl.js built from the same src polyline.js as natural_polyline.js).
//   2. Speed of the curve math per frame (read the points, solve, load every segment), both files loaded on a stub
//      Shape in Node (the same V8 as Chrome; no canvas here, so drawing isn't included).
//   3. Garbage collections during 1 000 000 frames, with a control that allocates one small array per frame.
// Run: node --expose-gc design/prototypes/2026-11-11_polyline_smoothstyle/natural_cost.js   (about a minute)
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execSync } = require('child_process');
const { PerformanceObserver } = require('perf_hooks');

const root = path.join(__dirname, '../../..');
const todayFile = path.join(root, 'src/elements/shapes/polyline.js'), naturalFile = path.join(__dirname, 'natural_polyline.js');

// --- 1. File size ---

function sizes() {
  const out = path.join(root, 'scratch/natural_cost');
  fs.mkdirSync(out, { recursive: true });
  const dist = fs.readFileSync(path.join(root, 'dist/pxl.js'), 'utf8'), today = fs.readFileSync(todayFile, 'utf8');
  if (!dist.includes(today)) throw new Error('dist/pxl.js is not built from src/elements/shapes/polyline.js: run node build.js');
  const bundles = { today: dist, natural: dist.replace(today, () => fs.readFileSync(naturalFile, 'utf8')) };
  const result = {};
  for (const [name, code] of Object.entries(bundles)) {
    const src = path.join(out, `${name}.js`), min = path.join(out, `${name}.min.js`);
    fs.writeFileSync(src, code);
    execSync(`npx terser "${src}" --compress passes=2 --mangle --keep-classnames -o "${min}"`, { stdio: 'ignore' });
    const bytes = fs.readFileSync(min);
    result[name] = { min: bytes.length, gz: zlib.gzipSync(bytes, { level: 9 }).length };
  }
  console.log(`File size: minified ${result.today.min} -> ${result.natural.min} B (+${result.natural.min - result.today.min}), ` +
    `gzipped ${result.today.gz} -> ${result.natural.gz} B (+${result.natural.gz - result.today.gz})\n`);
}

// --- 2. and 3. Speed and garbage collections ---

function load(file) {
  const pxl = {
    Shape: class { constructor() { this.values = { ...this.constructor.defaults }; } static get observedAttributes() { return []; } },
    createArrowRecord: () => ({}), defineShape() {}
  };
  pxl.Shape.defaults = { strokewidth: 1 };
  new Function('pxl', fs.readFileSync(file, 'utf8'))(pxl);
  return pxl.Polyline;
}
const Today = load(todayFile), Natural = load(naturalFile);

function make(Cls, P, style) {
  const el = new Cls();
  el._pointCount = P.length * 2;
  el._flatCache = new Float64Array(P.length * 2);
  el._pointKeys = P.flatMap((_, k) => [`p${2 * k}`, `p${2 * k + 1}`]);
  P.forEach(([x, y], k) => { el.values[`p${2 * k}`] = x; el.values[`p${2 * k + 1}`] = y; });
  el.values.smoothstyle = style;
  return el;
}
const wave = (n) => Array.from({ length: n }, (_, k) => [50 + 900 * k / (n - 1), 250 + 150 * Math.sin(k * 0.7)]);

// One frame of curve math, as draw() does it
function frame(el, n, closed, natural) {
  el.loadPoints();
  if (natural) el.solveNatural(0, n - 1, closed);
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) el.loadSegment(i, 0, n - 1, closed, 1 / 3);
}
const ns = (fn, reps) => { const t0 = process.hrtime.bigint(); for (let r = 0; r < reps; r++) fn(); return Number(process.hrtime.bigint() - t0) / reps; };
const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

let gcCount = 0;
new PerformanceObserver((list) => { gcCount += list.getEntries().length; }).observe({ entryTypes: ['gc'] });
const settle = () => new Promise((r) => setTimeout(r, 50));

(async () => {
  sizes();

  console.log('Curve math per polyline per frame, µs (median of 9 alternating runs)');
  console.log('points  closed      today   natural   difference');
  for (const n of [10, 60, 500, 5000]) for (const closed of [false, true]) {
    const P = wave(n), a = make(Today, P, 'centripetal'), b = make(Natural, P, 'natural');
    const reps = Math.max(50, Math.round(2e6 / n));
    for (let w = 0; w < 3; w++) { ns(() => frame(a, n, closed, false), reps); ns(() => frame(b, n, closed, true), reps); }
    const ta = [], tb = [];
    for (let r = 0; r < 9; r++) { ta.push(ns(() => frame(a, n, closed, false), reps)); tb.push(ns(() => frame(b, n, closed, true), reps)); }
    const A = median(ta) / 1000, B = median(tb) / 1000;
    console.log(`${String(n).padStart(6)}  ${String(closed).padEnd(6)} ${A.toFixed(2).padStart(9)} ${B.toFixed(2).padStart(9)} ${((B / A - 1) * 100).toFixed(0).padStart(10)} %`);
  }

  // A polyline that stays centripetal pays for the style check in every segment
  const n = 60, P = wave(n), oldEl = make(Today, P, 'centripetal'), newEl = make(Natural, P, 'centripetal');
  const to = [], tn = [];
  for (let r = 0; r < 9; r++) { to.push(ns(() => frame(oldEl, n, false, false), 30000)); tn.push(ns(() => frame(newEl, n, false, false), 30000)); }
  console.log(`\nCentripetal, 60 points: today's file ${(median(to) / 1000).toFixed(2)} µs, natural_polyline.js ${(median(tn) / 1000).toFixed(2)} µs`);

  console.log('\nGarbage collections during 1 000 000 frames, 60 points:');
  const count = async (label, fn) => {
    global.gc(); await settle(); gcCount = 0;
    for (let r = 0; r < 1e6; r++) fn();
    await settle();
    console.log(`  ${label.padEnd(40)} ${gcCount}`);
  };
  const b = make(Natural, P, 'natural'), c = make(Natural, wave(n), 'natural'), sink = [];
  await count('today, open', () => frame(oldEl, n, false, false));
  await count('natural, open', () => frame(b, n, false, true));
  await count('natural, closed', () => frame(c, n, true, true));
  await count('control: one Float64Array(2) per frame', () => { sink[0] = new Float64Array(2); frame(b, n, false, true); });
})();
