// Prototype for design/2026-10-01_tween_animation_plan.md: the math of follow(), spring(), ease() and tween() as the
// plan describes it, outside the engine. Used by index.html (how they feel) and check.js (the numbers in the plan).
// Every call has a slot that keeps its state; t is the stage clock in seconds.

{ // a block: the page declares the same names

// Progress 0–1 → eased progress
const CURVES = {
  linear: (p) => p,
  in: (p) => p ** 3,
  out: (p) => 1 - (1 - p) ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2),
  back: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  elastic: (p) => (p === 0 || p === 1 ? p : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * Math.PI * 2 / 3) + 1),
  bounce: (p) => {
    if (p < 1 / 2.75) return 7.5625 * p * p;
    if (p < 2 / 2.75) return 7.5625 * (p - 1.5 / 2.75) ** 2 + 0.75;
    if (p < 2.5 / 2.75) return 7.5625 * (p - 2.25 / 2.75) ** 2 + 0.9375;
    return 7.5625 * (p - 2.625 / 2.75) ** 2 + 0.984375;
  }
};

// At rest within this part of the distance of the move: no unit, so it fits alpha (0–1) and x (0–1000) alike
const REST = 0.001;
const LN100 = Math.log(100);

const createSlot = function() {
  return { value: undefined, target: undefined, from: 0, velocity: 0, span: 0, elapsed: 0, lastT: 0, isMoving: false };
};

// Seconds since the slot's last evaluation, never negative. A slot at rest returns 0: the first frame after an idle
// stage adds up to 0.25 s to its clock, and a move must not start with that jump.
const advance = function(slot, t) {
  const dt = slot.isMoving ? Math.max(0, t - slot.lastT) : 0;
  slot.lastT = t;
  return dt;
};

// The first value is taken as it is (nothing moves on load), and so is anything that isn't a number (a ref not
// connected yet): the slot then starts with the next number. Returns whether there is something to animate.
const accept = function(slot, target) {
  if (Number.isFinite(target) && slot.value !== undefined) return true;
  slot.value = Number.isFinite(target) ? target : undefined;
  slot.target = slot.value;
  slot.velocity = 0;
  slot.isMoving = false;
  return false;
};

const settle = function(slot, target) {
  slot.value = target;
  slot.target = target;
  slot.velocity = 0;
  slot.isMoving = false;
  return target;
};

// Covers 99 % of the distance in `seconds`, fast first, then slower
const follow = function(slot, t, target, seconds = 0.3) {
  target = typeof target === 'boolean' ? Number(target) : target;
  if (!accept(slot, target)) return target;
  if (!(seconds > 0)) return settle(slot, target);
  const dt = advance(slot, t);
  if (target !== slot.target) {
    slot.target = target;
    slot.span = Math.abs(target - slot.value);
    slot.isMoving = true;
  }
  if (!slot.isMoving) return slot.value;
  slot.value = target + (slot.value - target) * Math.exp(-dt * LN100 / seconds);
  return Math.abs(target - slot.value) <= REST * slot.span ? settle(slot, target) : slot.value;
};

// A damped spring, solved exactly for the time since the last frame: the same at every frame rate, stable for any gap.
// bounce 0: no overshoot; 0.9 (the limit): swings for a long time
const spring = function(slot, t, target, seconds = 0.5, bounce = 0.3) {
  target = typeof target === 'boolean' ? Number(target) : target;
  if (!accept(slot, target)) return target;
  if (!(seconds > 0)) return settle(slot, target);
  const dt = advance(slot, t);
  const omega = Math.PI * 2 / seconds;
  if (target !== slot.target) {
    slot.target = target;
    slot.span = Math.max(Math.abs(target - slot.value), Math.abs(slot.velocity) / omega);
    slot.isMoving = true;
  }
  if (!slot.isMoving) return slot.value;

  const damping = 1 - Math.max(0, Math.min(0.9, bounce));
  const x = slot.value - target;
  const v = slot.velocity;
  const decay = Math.exp(-damping * omega * dt);
  let distance;
  if (damping === 1) {
    const b = v + omega * x;
    distance = decay * (x + b * dt);
    slot.velocity = decay * (b - omega * (x + b * dt));
  } else {
    const wd = omega * Math.sqrt(1 - damping * damping);
    const b = (v + damping * omega * x) / wd;
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    distance = decay * (x * cos + b * sin);
    slot.velocity = decay * ((b * wd - damping * omega * x) * cos - (x * wd + damping * omega * b) * sin);
  }
  slot.value = target + distance;
  const limit = REST * slot.span;
  return Math.abs(distance) <= limit && Math.abs(slot.velocity) / omega <= limit ? settle(slot, target) : slot.value;
};

// A move of a fixed length along a curve. A new target starts a new move from the value shown now
const ease = function(slot, t, target, seconds = 0.3, curve = 'out') {
  target = typeof target === 'boolean' ? Number(target) : target;
  if (!accept(slot, target)) return target;
  if (!(seconds > 0)) return settle(slot, target);
  const dt = advance(slot, t);
  if (slot.isMoving) {
    slot.elapsed += dt;
    slot.value = slot.elapsed >= seconds ? slot.target
      : slot.from + (slot.target - slot.from) * CURVES[curve](slot.elapsed / seconds);
    if (slot.elapsed >= seconds) slot.isMoving = false;
  }
  if (target !== slot.target) {
    slot.target = target;
    slot.from = slot.value;
    slot.elapsed = 0;
    slot.isMoving = true;
  }
  return slot.value;
};

// 0 → 1 once, from the first evaluation of its element
const tween = function(slot, t, seconds, curve = 'out', delay = 0) {
  if (slot.value === undefined) {
    slot.value = 0;
    slot.isMoving = true;
    slot.lastT = t;
  }
  if (!slot.isMoving) return 1;
  slot.elapsed += advance(slot, t);
  const passed = slot.elapsed - delay;
  if (passed >= seconds) slot.isMoving = false;
  slot.value = passed >= seconds ? 1 : passed <= 0 ? 0 : CURVES[curve](passed / seconds);
  return slot.value;
};

globalThis.motion = { CURVES, createSlot, follow, spring, ease, tween };

}
