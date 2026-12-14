// How far do straight polyline heads turn on freehand strokes and noisy data? The engine's rule (draw() in polyline.js):
// skip equal end points, then end segments up to strokewidth / 2 in all (never the last one left), aim along the last
// segment kept. 500 random variants each; angle between the head and the direction the data really has at its end.
// Run: node design/prototypes/2026-12-13_universal_arrow_path/head_stats.js
const deg = (a) => a * 180 / Math.PI;
const wrap = (a) => Math.abs(deg(Math.atan2(Math.sin(a), Math.cos(a))));
function headAngle(P, sw) {
  let last = P.length - 1;
  const same = (i, j) => Math.abs(P[i][0] - P[j][0]) < 0.01 && Math.abs(P[i][1] - P[j][1]) < 0.01;
  while (last > 0 && same(last, last - 1)) last--;
  for (let sum = 0; last > 1; last--) { sum += Math.hypot(P[last][0] - P[last - 1][0], P[last][1] - P[last - 1][1]); if (sum >= sw / 2) break; }
  return Math.atan2(P[last][1] - P[last - 1][1], P[last][0] - P[last - 1][0]);
}
function stats(name, angles) {
  angles.sort((a, b) => a - b);
  const q = (p) => angles[Math.floor(p * (angles.length - 1))].toFixed(0);
  const over = (lim) => Math.round(100 * angles.filter((a) => a > lim).length / angles.length);
  console.log(`${name.padEnd(58)} median ${q(0.5).padStart(3)}°, 90 % ${q(0.9).padStart(3)}°, worst ${q(1).padStart(3)}°; over 15°: ${String(over(15)).padStart(2)} %, over 30°: ${String(over(30)).padStart(2)} %`);
}
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Freehand: as on the failure page (48 events, smoothstep speed, ±0.6 shake, whole units), then `hover` wiggle events
// the stroke of polyline_failures.html: 0.6 × this curve, placed at (60, 60)
const C0 = (t) => { const u = 1 - t; return [3*u*u*t*200 + 3*u*t*t*500 + t*t*t*680, u*u*u*230 + 3*u*u*t*250 + 3*u*t*t*-50]; };
const C = (t) => { const [x, y] = C0(t); return [60 + 0.6 * x, 60 + 0.6 * y]; };
const intended = Math.atan2(0 - -50, 680 - 500);
for (const [hover, wiggle, sw] of [[0, 0, 4], [4, 1.6, 4], [4, 1.6, 8], [8, 2.5, 4]]) {
  const angles = [];
  for (let s = 0; s < 500; s++) {
    seed = 1000 + s * 7919;
    const P = [];
    for (let k = 0; k <= 47; k++) { const t = k / 47, v = t * t * (3 - 2 * t), [x, y] = C(v); P.push([Math.round(x + (random() * 2 - 1) * 0.6), Math.round(y + (random() * 2 - 1) * 0.6)]); }
    const e = P[P.length - 1];
    for (let k = 0; k < hover; k++) P.push([Math.round(e[0] + (random() * 2 - 1) * wiggle), Math.round(e[1] + (random() * 2 - 1) * wiggle)]);
    angles.push(wrap(headAngle(P, sw) - intended));
  }
  stats(`freehand, ${hover} wiggle events of ±${wiggle}, stroke ${sw}`, angles);
}
// Noisy data: 61 points 6 apart, each up to ±j off its row (test57 section 13 uses ±2.5, stroke 8)
for (const [j, sw, step] of [[2.5, 8, 6], [1, 4, 6], [2.5, 4, 3]]) {
  const angles = [];
  for (let s = 0; s < 500; s++) {
    seed = 77 + s * 7919;
    const P = Array.from({ length: 61 }, (_, i) => [i * step, (random() * 2 - 1) * j]);
    angles.push(wrap(headAngle(P, sw)));
  }
  stats(`noisy data, ${step} apart, ±${j}, stroke ${sw}`, angles);
}

// A filled head is an equilateral triangle: turned by 120° it has the same outline. Apparent error: the turn left over
// after the nearest multiple of 120° (the shaft's end under it isn't considered).
console.log('\nFilled heads, apparent turn (nearest multiple of 120° removed):');
for (const [hover, wiggle, sw] of [[4, 1.6, 4], [0, 0, 4]]) {
  const angles = [];
  for (let s = 0; s < 500; s++) {
    seed = 1000 + s * 7919;
    const P = [];
    for (let k = 0; k <= 47; k++) { const t = k / 47, v = t * t * (3 - 2 * t), [x, y] = C(v); P.push([Math.round(x + (random() * 2 - 1) * 0.6), Math.round(y + (random() * 2 - 1) * 0.6)]); }
    const e = P[P.length - 1];
    for (let k = 0; k < hover; k++) P.push([Math.round(e[0] + (random() * 2 - 1) * wiggle), Math.round(e[1] + (random() * 2 - 1) * wiggle)]);
    const a = deg(headAngle(P, sw) - intended);
    angles.push(Math.min(...[-360, -240, -120, 0, 120, 240, 360].map((m) => Math.abs(a - m))));
  }
  stats(`freehand, ${hover} wiggle events of ±${wiggle}, stroke ${sw}`, angles);
}
