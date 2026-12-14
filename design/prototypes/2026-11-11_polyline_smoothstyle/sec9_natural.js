// Closed curves sampled at equal steps, drawn with today's spline (centripetal), the uniform spline and a periodic
// natural spline: the largest distance from the drawn curve to the true curve (the true curve as 6000 segments).
//   Walkthrough section 9: 500 + sin(v·fx)·450, 300 + cos(v·fy)·250, worst of the 25 slider settings (fx, fy 1–5)
//   Figure eight: 500 + 340·sin(2v), 250 + 210·cos(v), 20 points (as in spline_lab.html)
// Run: node design/prototypes/2026-11-11_polyline_smoothstyle/sec9_natural.js   (about a minute)
const TAU = Math.PI * 2;

// Each spline returns closed segments [ax, ay, h1x, h1y, h2x, h2y, bx, by]
function centripetal(P) {
  const n = P.length, d = (u, v) => Math.hypot(v[0] - u[0], v[1] - u[1]);
  return P.map((a, i) => {
    const p = P[(i - 1 + n) % n], b = P[(i + 1) % n], q = P[(i + 2) % n];
    const lPA = Math.sqrt(d(p, a)), lAB = Math.sqrt(d(a, b)), lBQ = Math.sqrt(d(b, q));
    const fa = 1 / 3 / (lPA * (lPA + lAB)), fb = 1 / 3 / (lBQ * (lAB + lBQ));
    const h = (c) => [a[c] + (lPA * lPA * (b[c] - a[c]) + lAB * lAB * (a[c] - p[c])) * fa, b[c] - (lAB * lAB * (q[c] - b[c]) + lBQ * lBQ * (b[c] - a[c])) * fb];
    const [c1x, c2x] = h(0), [c1y, c2y] = h(1);
    return [a[0], a[1], c1x, c1y, c2x, c2y, b[0], b[1]];
  });
}
function uniform(P) {   // (next − previous) / 6
  const n = P.length;
  return P.map((a, i) => {
    const p = P[(i + n - 1) % n], b = P[(i + 1) % n], q = P[(i + 2) % n];
    return [a[0], a[1], a[0] + (b[0] - p[0]) / 6, a[1] + (b[1] - p[1]) / 6, b[0] - (q[0] - a[0]) / 6, b[1] - (q[1] - a[1]) / 6, b[0], b[1]];
  });
}
function natural(P) {   // periodic: D[j−1] + 4 D[j] + D[j+1] = 3 (P[j+1] − P[j−1]), Gauss-Seidel
  const n = P.length, D = P.map(() => [0, 0]);
  for (let it = 0; it < 300; it++) for (let j = 0; j < n; j++) for (let c = 0; c < 2; c++)
    D[j][c] = (3 * (P[(j + 1) % n][c] - P[(j - 1 + n) % n][c]) - D[(j - 1 + n) % n][c] - D[(j + 1) % n][c]) / 4;
  return P.map((a, i) => {
    const b = P[(i + 1) % n], j = (i + 1) % n;
    return [a[0], a[1], a[0] + D[i][0] / 3, a[1] + D[i][1] / 3, b[0] - D[j][0] / 3, b[1] - D[j][1] / 3, b[0], b[1]];
  });
}

function error(segs, truth) {
  let err = 0;
  for (const g of segs) for (let k = 0; k <= 24; k++) {
    const t = k / 24, u = 1 - t;
    const x = u * u * u * g[0] + 3 * u * u * t * g[2] + 3 * u * t * t * g[4] + t * t * t * g[6];
    const y = u * u * u * g[1] + 3 * u * u * t * g[3] + 3 * u * t * t * g[5] + t * t * t * g[7];
    let best = Infinity;
    for (let m = 0; m < truth.length; m++) {
      const [ax, ay] = truth[m], [bx, by] = truth[(m + 1) % truth.length], vx = bx - ax, vy = by - ay;
      const w = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
      best = Math.min(best, (ax + w * vx - x) ** 2 + (ay + w * vy - y) ** 2);
    }
    err = Math.max(err, Math.sqrt(best));
  }
  return err;
}
const sample = (f, count) => Array.from({ length: count }, (_, k) => f(k / count * TAU));

function walkthroughWorst(spline, count) {
  let out = { err: -1 };
  for (let fx = 1; fx <= 5; fx++) for (let fy = 1; fy <= 5; fy++) {
    const f = (v) => [500 + Math.sin(v * fx) * 450, 300 + Math.cos(v * fy) * 250];
    const err = error(spline(sample(f, count)), sample(f, 6000));
    if (err > out.err) out = { err, fx, fy };
  }
  return `${out.err.toFixed(1)} (${out.fx} : ${out.fy})`;
}

const splines = { centripetal, uniform, natural };
console.log('Walkthrough section 9, worst of 25 settings (x : y frequency)');
for (const count of [40, 60, 120]) {
  console.log(`  ${String(count).padStart(3)} points  ` + Object.entries(splines).map(([name, s]) => `${name} ${walkthroughWorst(s, count).padEnd(11)}`).join('  '));
}
const eight = (v) => [500 + 340 * Math.sin(2 * v), 250 + 210 * Math.cos(v)];
console.log('Figure eight, 20 points');
console.log('  ' + Object.entries(splines).map(([name, s]) => `${name} ${error(s(sample(eight, 20)), sample(eight, 6000)).toFixed(1)}`).join('  '));
