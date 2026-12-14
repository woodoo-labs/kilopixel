// When does an arrowhead on a natural curve go wrong? Four points: two long segments (300 each) to the right, then a
// last segment of length L that turns by angle θ. Kink as in arrow_lab.html: the angle between the head's axis (the
// chord from the curve point one head length before the end to the end) and the shaft's direction there; "hook": the
// last segment runs against its own chord somewhere. Head 40 long. Run:
// node design/prototypes/2026-11-11_polyline_smoothstyle/natural_last_segment.js
const HEAD = 40;
function naturalHandles(P) {
  const n = P.length, D = P.map(() => [0, 0]);
  for (let c = 0; c < 2; c++) {
    const b = [], r = [];
    for (let j = 0; j < n; j++) {
      b[j] = (j === 0 || j === n - 1) ? 2 : 4;
      r[j] = j === 0 ? 3 * (P[1][c] - P[0][c]) : j === n - 1 ? 3 * (P[n - 1][c] - P[n - 2][c]) : 3 * (P[j + 1][c] - P[j - 1][c]);
    }
    for (let j = 1; j < n; j++) { const w = 1 / b[j - 1]; b[j] -= w; r[j] -= w * r[j - 1]; }
    D[n - 1][c] = r[n - 1] / b[n - 1];
    for (let j = n - 2; j >= 0; j--) D[j][c] = (r[j] - D[j + 1][c]) / b[j];
  }
  const i = n - 2, A = P[i], B = P[n - 1];
  return [A, [A[0] + D[i][0] / 3, A[1] + D[i][1] / 3], [B[0] - D[n - 1][0] / 3, B[1] - D[n - 1][1] / 3], B];
}
function centripetalHandles(P) {   // last segment, free end
  const n = P.length, Pp = P[n - 3], A = P[n - 2], B = P[n - 1];
  const d = (u, v) => Math.hypot(v[0] - u[0], v[1] - u[1]), dPA = d(Pp, A), dAB = d(A, B);
  const rPA = Math.sqrt(dPA), rAB = Math.sqrt(dAB), fa = 1 / 3 / (rPA * (rPA + rAB));
  return [A, [A[0] + (dPA * (B[0] - A[0]) + dAB * (A[0] - Pp[0])) * fa, A[1] + (dPA * (B[1] - A[1]) + dAB * (A[1] - Pp[1])) * fa], B, B];
}
const at = (g, t) => { const u = 1 - t; return [0, 1].map((c) => u * u * u * g[0][c] + 3 * u * u * t * g[1][c] + 3 * u * t * t * g[2][c] + t * t * t * g[3][c]); };
const tan = (g, t) => { const u = 1 - t; return [0, 1].map((c) => 3 * u * u * (g[1][c] - g[0][c]) + 6 * u * t * (g[2][c] - g[1][c]) + 3 * t * t * (g[3][c] - g[2][c])); };
function measure(g) {
  const B = g[3], ch = [B[0] - g[0][0], B[1] - g[0][1]];
  let hook = false;
  for (let k = 0; k <= 200; k++) { const v = tan(g, k / 200); if (v[0] * ch[0] + v[1] * ch[1] < 0) hook = true; }
  let t = 0;   // curve point one head length before the end (straight distance)
  for (let k = 200; k >= 0; k--) { const p = at(g, k / 200); if (Math.hypot(B[0] - p[0], B[1] - p[1]) >= HEAD) { t = k / 200; break; } }
  const p = at(g, t), axis = Math.atan2(B[1] - p[1], B[0] - p[0]), v = tan(g, t), shaft = Math.atan2(v[1], v[0]);
  let kink = Math.abs(axis - shaft) * 180 / Math.PI; if (kink > 180) kink = 360 - kink;
  return (hook ? 'hook ' : '') + kink.toFixed(0) + '°';
}
console.log('last segment / segment before it, turning by θ: kink (centripetal | natural)\n');
const ratios = [1, 0.5, 0.33, 0.25, 0.15];
console.log('θ     ' + ratios.map((r) => `L = ${r} ×`.padStart(19)).join(''));
for (const deg of [0, 30, 60, 90]) {
  let row = `${String(deg).padStart(3)}°  `;
  for (const r of ratios) {
    const L = 300 * r, th = -deg * Math.PI / 180;
    const P = [[0, 0], [300, 0], [600, 0], [600 + L * Math.cos(th), L * Math.sin(th)]];
    if (L < HEAD) { row += 'shorter than head'.padStart(19); continue; }
    row += `${measure(centripetalHandles(P))} | ${measure(naturalHandles(P))}`.padStart(19);
  }
  console.log(row);
}
