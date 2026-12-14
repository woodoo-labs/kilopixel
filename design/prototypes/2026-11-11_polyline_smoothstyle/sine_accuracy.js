// How accurately does each spline draw a sine wave, with equal and with uneven x steps?
// Error: largest distance between the drawn curve and the true sine, both ways, between the second and the
// second-to-last point (the free ends are the same in every Catmull-Rom variant). Stage units; wavelength 400
// (docs/polyline.html section 8: 393), so an error of 1 is a quarter of that wave's stroke width.
// Run: node design/prototypes/2026-11-11_polyline_smoothstyle/sine_accuracy.js

const TAU = Math.PI * 2;
const LAMBDA = 400;

// --- Splines: each fills g (8 numbers: A, handle A, handle B, B) for segment i of an open curve, k = 1 ---

function alphaSpline(alpha, xKnots) {
  return function(pts, n, i, g) {
    const a = i, b = i + 1, p = a - 1, q = b + 1;
    const ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1];
    const abx = bx - ax, aby = by - ay, dAB = Math.hypot(abx, aby);
    let pax = 0, pay = 0, dPA = 0, bqx = 0, bqy = 0, dBQ = 0;
    if (p >= 0) { pax = ax - pts[p * 2]; pay = ay - pts[p * 2 + 1]; dPA = Math.hypot(pax, pay); }
    if (q < n) { bqx = pts[q * 2] - bx; bqy = pts[q * 2 + 1] - by; dBQ = Math.hypot(bqx, bqy); }
    let lAB = dAB ** alpha, lPA = dPA ** alpha, lBQ = dBQ ** alpha;
    const k3 = 1 / 3;
    if (xKnots) { lAB = Math.abs(abx); lPA = Math.abs(pax); lBQ = Math.abs(bqx); }   // the x step is the parameter step
    const fa = dPA > 1e-9 ? k3 / (lPA * (lPA + lAB)) : 0;
    const fb = dBQ > 1e-9 ? k3 / (lBQ * (lAB + lBQ)) : 0;
    g[0] = ax; g[1] = ay;
    g[2] = ax + (lPA * lPA * abx + lAB * lAB * pax) * fa; g[3] = ay + (lPA * lPA * aby + lAB * lAB * pay) * fa;
    g[4] = bx - (lAB * lAB * bqx + lBQ * lBQ * abx) * fb; g[5] = by - (lAB * lAB * bqy + lBQ * lBQ * aby) * fb;
    g[6] = bx; g[7] = by;
  };
}

// Uniform handles (next − previous) / 6, each at most `cap` × its own segment (D4: cap ½). With `useMin`, both handles
// at a point are capped by the shorter of its two segments.
function cappedUniform(cap, useMin) {
  return function(pts, n, i, g) {
    const a = i, b = i + 1, p = a - 1, q = b + 1;
    const ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1];
    const dAB = Math.hypot(bx - ax, by - ay);
    g[0] = ax; g[1] = ay; g[2] = ax; g[3] = ay; g[4] = bx; g[5] = by; g[6] = bx; g[7] = by;
    if (p >= 0) {
      const px = pts[p * 2], py = pts[p * 2 + 1], dPA = Math.hypot(ax - px, ay - py);
      const max = cap * (useMin ? Math.min(dAB, dPA) : dAB);
      let hx = (bx - px) / 6, hy = (by - py) / 6; const l = Math.hypot(hx, hy);
      if (l > max) { hx *= max / l; hy *= max / l; }
      g[2] = ax + hx; g[3] = ay + hy;
    }
    if (q < n) {
      const qx = pts[q * 2], qy = pts[q * 2 + 1], dBQ = Math.hypot(qx - bx, qy - by);
      const max = cap * (useMin ? Math.min(dAB, dBQ) : dAB);
      let hx = (qx - ax) / 6, hy = (qy - ay) / 6; const l = Math.hypot(hx, hy);
      if (l > max) { hx *= max / l; hy *= max / l; }
      g[4] = bx - hx; g[5] = by - hy;
    }
  };
}

// C2 natural cubic spline at equal parameter steps (one tridiagonal solve per coordinate)
function naturalSpline(pts, n, i, g) {
  if (naturalSpline.cache !== pts) {
    const D = new Float64Array(n * 2);
    for (let c = 0; c < 2; c++) {
      const v = (j) => pts[j * 2 + c];
      const cp = new Float64Array(n), dp = new Float64Array(n);
      // rows: 2 D0 + D1 = 3 (P1 − P0); D[j−1] + 4 D[j] + D[j+1] = 3 (P[j+1] − P[j−1]); D[n−2] + 2 D[n−1] = 3 (P[n−1] − P[n−2])
      const diag = (j) => (j === 0 || j === n - 1) ? 2 : 4;
      const rhs = (j) => j === 0 ? 3 * (v(1) - v(0)) : j === n - 1 ? 3 * (v(n - 1) - v(n - 2)) : 3 * (v(j + 1) - v(j - 1));
      cp[0] = 1 / diag(0); dp[0] = rhs(0) / diag(0);
      for (let j = 1; j < n; j++) {
        const m = diag(j) - cp[j - 1];
        cp[j] = 1 / m;
        dp[j] = (rhs(j) - dp[j - 1]) / m;
      }
      D[(n - 1) * 2 + c] = dp[n - 1];
      for (let j = n - 2; j >= 0; j--) D[j * 2 + c] = dp[j] - cp[j] * D[(j + 1) * 2 + c];
    }
    naturalSpline.cache = pts;
    naturalSpline.D = D;
  }
  const D = naturalSpline.D;
  g[0] = pts[i * 2]; g[1] = pts[i * 2 + 1]; g[6] = pts[i * 2 + 2]; g[7] = pts[i * 2 + 3];
  g[2] = g[0] + D[i * 2] / 3; g[3] = g[1] + D[i * 2 + 1] / 3;
  g[4] = g[6] - D[i * 2 + 2] / 3; g[5] = g[7] - D[i * 2 + 3] / 3;
}

const SPLINES = {
  centripetal: alphaSpline(0.5),   // today
  d4: cappedUniform(0.5, false),   // the plan's proposal
  uniform: alphaSpline(0),         // no cap
  minCap: cappedUniform(0.5, true),
  a25: alphaSpline(0.25),          // between uniform and centripetal
  chordal: alphaSpline(1),         // reference: steps proportional to the distance
  xSteps: alphaSpline(0, true),     // data over x: the x steps are the true steps
  natural: naturalSpline
};

// --- Error against the true curve ---

function drawnSamples(fn, pts, n, from, to) {
  const out = [], g = new Float64Array(8);
  for (let i = from; i < to; i++) {
    fn(pts, n, i, g);
    for (let k = 0; k <= 64; k++) {
      const t = k / 64, u = 1 - t;
      out.push([u * u * u * g[0] + 3 * u * u * t * g[2] + 3 * u * t * t * g[4] + t * t * t * g[6],
                u * u * u * g[1] + 3 * u * u * t * g[3] + 3 * u * t * t * g[5] + t * t * t * g[7]]);
    }
  }
  return out;
}

// Nearest distance from (x, y) to points sorted by x: scan outward from x while |dx| can still beat the best
function nearest(sorted, x, y) {
  let lo = 0, hi = sorted.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m][0] < x) lo = m + 1; else hi = m; }
  let best = Infinity;
  for (let j = lo; j < sorted.length && sorted[j][0] - x < best; j++) best = Math.min(best, Math.hypot(sorted[j][0] - x, sorted[j][1] - y));
  for (let j = lo - 1; j >= 0 && x - sorted[j][0] < best; j--) best = Math.min(best, Math.hypot(sorted[j][0] - x, sorted[j][1] - y));
  return best;
}

function waveError(fnName, xs, amp, phase) {
  const n = xs.length, pts = new Float64Array(n * 2);
  const f = (x) => amp * Math.sin(TAU * x / LAMBDA + phase);
  xs.forEach((x, k) => { pts[k * 2] = x; pts[k * 2 + 1] = f(x); });
  naturalSpline.cache = null;
  const drawn = drawnSamples(SPLINES[fnName], pts, n, 1, n - 2);
  const x0 = xs[1], x1 = xs[n - 2], truth = [];
  for (let k = 0; k <= 6000; k++) { const x = x0 - 40 + (x1 - x0 + 80) * k / 6000; truth.push([x, f(x)]); }
  let err = 0;
  for (const [x, y] of drawn) err = Math.max(err, nearest(truth, x, y));
  const sortedDrawn = drawn.slice().sort((p, q) => p[0] - q[0]);
  for (const [x, y] of truth) if (x >= x0 && x <= x1) err = Math.max(err, nearest(sortedDrawn, x, y));
  return err;
}

// --- Sampling schemes (x positions over 3 wavelengths) ---

function equalSteps(perWave) {
  const h = LAMBDA / perWave, xs = [];
  for (let x = 0; x <= 3 * LAMBDA + 1e-9; x += h) xs.push(x);
  return xs;
}
function seeded(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function jittered(perWave, amount, seed) {
  const rnd = seeded(seed);
  return equalSteps(perWave).map((x, k, all) => (k === 0 || k === all.length - 1) ? x : x + (rnd() * 2 - 1) * amount * LAMBDA / perWave);
}
function rateChange(perWaveA, perWaveB) {   // first half sparse, second half dense (a sample rate that changes)
  const xs = [];
  for (let x = 0; x < 1.5 * LAMBDA - 1e-9; x += LAMBDA / perWaveA) xs.push(x);
  for (let x = 1.5 * LAMBDA; x <= 3 * LAMBDA + 1e-9; x += LAMBDA / perWaveB) xs.push(x);
  return xs;
}
function alternating(perWave, ratio) {      // steps short, long, short, long … (mean step as perWave)
  const h = LAMBDA / perWave, s = 2 * h / (1 + ratio), l = s * ratio, xs = [0];
  for (let k = 0; xs[xs.length - 1] < 3 * LAMBDA; k++) xs.push(xs[xs.length - 1] + (k % 2 ? l : s));
  return xs;
}
function growing(firstPerWave, factor) {    // each step longer by `factor` (a chirp, a log axis)
  const xs = [0];
  for (let h = LAMBDA / firstPerWave; xs[xs.length - 1] < 3 * LAMBDA; h *= factor) xs.push(xs[xs.length - 1] + h);
  return xs;
}
function equalDistance(perWave, amp) {       // points evenly spaced along the curve (a mouse traced at constant speed)
  const f = (x) => amp * Math.sin(TAU * x / LAMBDA), arc = [0], dx = 0.05;
  for (let x = dx; x <= 3 * LAMBDA; x += dx) arc.push(arc[arc.length - 1] + Math.hypot(dx, f(x) - f(x - dx)));
  const stepArc = arc[Math.round(LAMBDA / dx)] / perWave, xs = [];
  for (let k = 0, target = 0; k < arc.length; k++) if (arc[k] >= target) { xs.push(k * dx); target += stepArc; }
  return xs;
}

// --- Tables ---

const names = Object.keys(SPLINES);
const fmt = (v) => v.toFixed(1).padStart(7);
console.log('Error between the second and second-to-last point, stage units, wavelength 400\n');
console.log('case'.padEnd(52) + names.map((n) => n.padStart(7)).join(' '));

function row(label, cases) {   // cases: [{xs, amp, phase}]: the worst of them
  const worst = names.map((n) => Math.max(...cases.map((c) => waveError(n, c.xs, c.amp, c.phase))));
  console.log(label.padEnd(52) + worst.map(fmt).join(' '));
}
const phases = (xs, amp) => Array.from({ length: 8 }, (_, k) => ({ xs, amp, phase: k / 8 * TAU / 7.3 }));

for (const [steep, label] of [[0.08, 'flat'], [0.15, 'docs §8'], [0.3, 'steep']]) {
  console.log(`\nEqual x steps, ${label} wave (amplitude ${steep * LAMBDA}), worst of 8 phases`);
  for (const perWave of [4, 6, 8, 12, 16]) row(`  ${perWave} points per wave`, phases(equalSteps(perWave), steep * LAMBDA));
}

const amp = 0.15 * LAMBDA;
console.log('\nUneven x steps, docs §8 wave (amplitude 60)');
for (const perWave of [8, 12]) {
  for (const j of [0.15, 0.3]) {
    const cases = [];
    for (let s = 1; s <= 20; s++) cases.push({ xs: jittered(perWave, j, s * 7919), amp, phase: s * 0.37 });
    row(`  ${perWave}/wave, each x moved up to ±${j * 100}% of a step (worst of 20)`, cases);
  }
}
row('  8/wave, steps alternating 1 : 2', phases(alternating(8, 2), amp));
row('  8/wave, steps alternating 1 : 3', phases(alternating(8, 3), amp));
row('  sample rate changes: 8/wave, then 16/wave', phases(rateChange(8, 16), amp));
row('  equal distances along the curve, 8/wave', [{ xs: equalDistance(8, amp), amp, phase: 0 }]);
console.log('\nSteep wave (amplitude 120), uneven');
for (const perWave of [8, 12]) {
  const cases = [];
  for (let s = 1; s <= 20; s++) cases.push({ xs: jittered(perWave, 0.3, s * 7919), amp: 120, phase: s * 0.37 });
  row(`  ${perWave}/wave, each x moved up to ±30% of a step (worst of 20)`, cases);
}
row('  equal distances along the curve, 8/wave', [{ xs: equalDistance(8, 120), amp: 120, phase: 0 }]);
