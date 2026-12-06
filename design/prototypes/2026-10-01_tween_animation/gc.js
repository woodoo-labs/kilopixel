// Numbers for design/2026-10-01_tween_animation_plan.md §4: bytes allocated per spring step, by how the state is stored.
// node --expose-gc --max-semi-space-size=64 design/prototypes/2026-10-01_tween_animation/gc.js
const OM = Math.PI * 4, D = 0.7, WD = OM * Math.sqrt(1 - D * D);
const mk = {
  'object, value: undefined': () => ({ value: undefined, velocity: undefined, lastT: undefined }),
  'object, value: 0 (integers)': () => ({ value: 0, velocity: 0, lastT: 0 }),
  'object, value: NaN': () => ({ value: NaN, velocity: NaN, lastT: NaN }),
};
const src = `(function step(s, t, target) {
  const dt = t - s.lastT; s.lastT = t;
  const x = s.value - target, v = s.velocity, e = Math.exp(-D * OM * dt), b = (v + D * OM * x) / WD;
  const c = Math.cos(WD * dt), n = Math.sin(WD * dt);
  s.velocity = e * ((b * WD - D * OM * x) * c - (x * WD + D * OM * b) * n);
  s.value = target + e * (x * c + b * n);
})`;
const arr = `(function step(s, t, target) {
  const dt = t - s[2]; s[2] = t;
  const x = s[0] - target, v = s[1], e = Math.exp(-D * OM * dt), b = (v + D * OM * x) / WD;
  const c = Math.cos(WD * dt), n = Math.sin(WD * dt);
  s[1] = e * ((b * WD - D * OM * x) * c - (x * WD + D * OM * b) * n);
  s[0] = target + e * (x * c + b * n);
})`;
function measure(label, slots, step) {
  const run = (from, frames) => { for (let f = from; f < from + frames; f++) { const t = f / 60; for (let i = 0; i < slots.length; i++) step(slots[i], t, f % 60 < 30 ? 100 : 0); } };
  for (const s of slots) { if (s.length) s.fill(0); else { s.value = 0.5; s.velocity = 0.5; s.lastT = 0.01; } }
  run(1, 3000);
  gc(); const a = process.memoryUsage().heapUsed; run(3001, 20); const b = process.memoryUsage().heapUsed;
  console.log(label.padEnd(30), ((b - a) / 20 / slots.length).toFixed(1), 'bytes per step');
}
for (const k in mk) measure(k, Array.from({ length: 1000 }, mk[k]), eval(src));
measure('Float64Array', Array.from({ length: 1000 }, () => new Float64Array(8)), eval(arr));
