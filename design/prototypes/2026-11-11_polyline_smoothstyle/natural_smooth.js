// What should smooth="1.2" mean with smoothstyle="natural"? Two ways, on the docs/polyline.html section 8 wave
// (9 points, x = 50 + 50k, y = 60·sin(phase + 0.8k)), worst over 96 phases:
//   scaled   the natural spline's handles × smooth (the plan's way): curvature-continuous only at 1
//   tension  a nu-spline (Nielson 1974): the solve's diagonal 4 becomes 4 + nu / 2, so the curvature stays continuous
//            for every value; nu = 12 · (1 / smooth − 1) gives smooth's handle length on evenly spaced points in a line
//            (1 / 3 × smooth of the segment, like the default style). Singular where 6 / smooth − 2 ≤ 2, from smooth 1.5.
// corners: largest step in the bend at a point between the ends, % of the sine's sharpest bend (as sec8_wave.js)
// handle:  the mean handle length against natural at 1 (how much rounder or tighter it gets)
// Run: node design/prototypes/2026-11-11_polyline_smoothstyle/natural_smooth.js

const TAU = Math.PI * 2;

function solve(P, diag) {   // D[j−1] + diag·D[j] + D[j+1] = 3 (P[j+1] − P[j−1]), natural ends
  const n = P.length, D = P.map(() => [0, 0]);
  for (let c = 0; c < 2; c++) {
    const b = [], r = [];
    for (let j = 0; j < n; j++) {
      b[j] = (j === 0 || j === n - 1) ? 2 : diag;
      r[j] = j === 0 ? 3 * (P[1][c] - P[0][c]) : j === n - 1 ? 3 * (P[n - 1][c] - P[n - 2][c]) : 3 * (P[j + 1][c] - P[j - 1][c]);
    }
    for (let j = 1; j < n; j++) { const w = 1 / b[j - 1]; b[j] -= w; r[j] -= w * r[j - 1]; }
    D[n - 1][c] = r[n - 1] / b[n - 1];
    for (let j = n - 2; j >= 0; j--) D[j][c] = (r[j] - D[j + 1][c]) / b[j];
  }
  return D;
}
const scaled = (s) => (P) => solve(P, 4).map(([x, y]) => [x * s / 3, y * s / 3]);
const tension = (s) => (P) => solve(P, 4 + 6 * (1 / s - 1)).map(([x, y]) => [x / 3, y / 3]);

function curvatureAt(g, end) {
  const [d1x, d1y, d2x, d2y] = end === 0
    ? [3 * (g[2] - g[0]), 3 * (g[3] - g[1]), 6 * (g[4] - 2 * g[2] + g[0]), 6 * (g[5] - 2 * g[3] + g[1])]
    : [3 * (g[6] - g[4]), 3 * (g[7] - g[5]), 6 * (g[6] - 2 * g[4] + g[2]), 6 * (g[7] - 2 * g[5] + g[3])];
  return (d1x * d2y - d1y * d2x) / Math.hypot(d1x, d1y) ** 3;
}

function run(label, handles) {
  const kMax = 60 * (0.8 / 50) ** 2;
  let corners = 0, len = 0, len1 = 0;
  for (let s = 0; s < 96; s++) {
    const phase = s / 96 * TAU;
    const P = Array.from({ length: 9 }, (_, k) => [50 + 50 * k, 60 * Math.sin(phase + 0.8 * k)]);
    const H = handles(P), H1 = scaled(1)(P);
    const segs = [];
    for (let i = 0; i < 8; i++) segs.push([P[i][0], P[i][1], P[i][0] + H[i][0], P[i][1] + H[i][1], P[i + 1][0] - H[i + 1][0], P[i + 1][1] - H[i + 1][1], P[i + 1][0], P[i + 1][1]]);
    for (let i = 2; i < 7; i++) corners = Math.max(corners, Math.abs(curvatureAt(segs[i - 1], 1) - curvatureAt(segs[i], 0)) / kMax);
    for (let i = 0; i < 9; i++) { len += Math.hypot(...H[i]); len1 += Math.hypot(...H1[i]); }
  }
  console.log(label.padEnd(30) + `${Math.round(corners * 100)} %`.padStart(8) + `${Math.round(len / len1 * 100)} %`.padStart(10));
}

console.log(''.padEnd(30) + ' corners    handle');
for (const s of [0.5, 0.8, 1, 1.2, 1.4]) run(`scaled,  smooth ${s}`, scaled(s));
for (const s of [0.5, 0.8, 1, 1.2, 1.4]) run(`tension, smooth ${s}`, tension(s));
