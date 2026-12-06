// Numbers for design/2026-10-01_tween_animation_plan.md: node design/prototypes/2026-10-01_tween_animation/check.js
require('./motion.js');
const { createSlot, follow, spring, ease, tween } = globalThis.motion;

// Moves a slot from 0 to 100 at a frame rate; returns the value at `at` seconds, the highest value and the rest time
function run(fn, args, fps, at) {
  const slot = createSlot();
  fn(slot, 0, 0, ...args);
  fn(slot, 0, 100, ...args);
  let value = 0, highest = 0, rest = null;
  for (let frame = 1; frame <= fps * 20 && rest === null; frame++) {
    const now = fn(slot, frame / fps, 100, ...args);
    if (frame === Math.round(at * fps)) value = now;
    highest = Math.max(highest, now);
    if (!slot.isMoving) rest = frame / fps;
  }
  return { value, highest, rest };
}

console.log('0 → 100: value after 0.1 s at 30 / 60 / 120 fps (must be equal), highest value, seconds until at rest');
for (const [label, fn, args] of [
  ['follow(x, 0.3)', follow, [0.3]],
  ['spring(x, 0.5, 0)', spring, [0.5, 0]],
  ['spring(x, 0.5, 0.3)', spring, [0.5, 0.3]],
  ['spring(x, 0.5, 0.6)', spring, [0.5, 0.6]],
  ['spring(x, 0.5, 5)', spring, [0.5, 5]],
  ["ease(x, 0.3, 'out')", ease, [0.3, 'out']]
]) {
  const at = [30, 60, 120].map((fps) => run(fn, args, fps, 0.1).value.toFixed(6));
  const { highest, rest } = run(fn, args, 60, 0.1);
  console.log(`${label.padEnd(22)} ${at.join(' / ')}  equal: ${new Set(at).size === 1}  ` +
    `highest ${highest.toFixed(1)}  rest ${rest === null ? 'never' : rest.toFixed(2)}`);
}

// A click on an idle stage: the clock jumps by 0.25 s in the first frame
console.log('\nFirst frame after an idle stage (clock + 0.25 s), then 1/60 s later: the first must still be 0');
for (const [label, fn] of [['follow', follow], ['spring', spring], ['ease', ease]]) {
  const slot = createSlot();
  fn(slot, 1, 0);
  console.log(label.padEnd(8), fn(slot, 1.25, 100).toFixed(2), fn(slot, 1.25 + 1 / 60, 100).toFixed(2));
}

// A moving target (the pointer): 600 units per second; how far behind after 2 s
console.log('\nBehind a target moving at 600 units/s, at 60 and 120 fps (default durations)');
for (const [label, fn] of [['follow', follow], ['spring', spring], ['ease', ease]]) {
  const lag = [60, 120].map((fps) => {
    const slot = createSlot();
    let value = 0;
    for (let frame = 0; frame <= fps * 2; frame++) value = fn(slot, frame / fps, frame / fps * 600);
    return (1200 - value).toFixed(0);
  });
  console.log(label.padEnd(8), lag.join(' / '));
}

// A gap of 10 s, t running backward, a ref not connected yet, a boolean
const slot = createSlot();
spring(slot, 0, 0);
spring(slot, 0, 100);
console.log('\nspring after a gap of 10 s:', spring(slot, 10, 100));
const back = createSlot();
follow(back, 5, 0);
follow(back, 5, 100);
const before = follow(back, 5.1, 100);
console.log('t goes back, the value holds:', before === follow(back, 3, 100));
const late = createSlot();
console.log('undefined, then 50:', follow(late, 0, undefined), follow(late, 0.1, 50), 'boolean:', follow(createSlot(), 0, true));
const tw = createSlot();
console.log('tween(1) mounted at t = 5:', [5, 5.5, 6, 7].map((t) => tween(tw, t, 1, 'linear')).join(' '));

// Cost per call, moving
for (const [label, fn] of [['follow', follow], ['spring', spring], ['ease', ease]]) {
  const s = createSlot();
  const n = 5e6;
  fn(s, 0, 0);
  const start = performance.now();
  for (let i = 1; i <= n; i++) fn(s, i / 60, i % 60 < 30 ? 100 : 0);
  console.log(`${label} ${((performance.now() - start) * 1e6 / n).toFixed(0)} ns per call`);
}

// With time drivers (plan §2 "With Time Drivers", §4)
console.log('\nWith time drivers');
{
  const wave = (t, d) => 0.5 - Math.cos(t / d * Math.PI * 2) * 0.5;
  // swing (highest - lowest) of fn(target(t)) after the first 10 s, and the biggest change between two frames
  function swing(fn, args, target, fps = 60, from = 10, to = 30) {
    const s = createSlot(); let lo = 1e9, hi = -1e9, jump = 0, last = null;
    for (let f = 0; f <= to * fps; f++) {
      const v = fn(s, f / fps, target(f / fps), ...args);
      if (f >= from * fps) { lo = Math.min(lo, v); hi = Math.max(hi, v); if (last !== null) jump = Math.max(jump, Math.abs(v - last)); }
      last = v;
    }
    return `swing ${(hi - lo).toFixed(0)}, biggest step ${jump.toFixed(1)}`;
  }
  for (const d of [4, 2, 1, 0.5]) {
    const target = (t) => wave(t, d) * 100;
    console.log(`wave(${d}) * 100  follow: ${swing(follow, [0.3], target)} (120 fps ${swing(follow, [0.3], target, 120)}) | spring: ${swing(spring, [0.5, 0.3], target)} | spring bounce 0.8: ${swing(spring, [0.5, 0.8], target)} | ease out: ${swing(ease, [0.3, 'out'], target)} | ease inOut 60/120: ${swing(ease, [0.3, 'inOut'], target)} / ${swing(ease, [0.3, 'inOut'], target, 120)}`);
  }
  const strobe = (t) => (t % 2 < 1 ? 100 : 0);
  console.log('strobe(2) * 100:', 'follow', swing(follow, [0.3], strobe), '| spring', swing(spring, [0.5, 0.3], strobe), '| ease', swing(ease, [0.3, 'out'], strobe));
  // wave(ease(d)): the period eases from 2 to 1 at t = 60
  const s = createSlot(); let turns = 0, prev = null;
  for (let f = 0; f <= 18; f++) { const t = 60 + f / 60; const d = ease(s, t, f === 0 ? 2 : 1, 0.3, 'out'); const ph = t / d; if (prev !== null) turns += ph - prev; prev = ph; }
  console.log('wave(ease(2 → 1)) at t = 60: cycles run within 0.3 s:', turns.toFixed(1), '(normal: about 0.2)');
}
