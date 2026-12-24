// =========================================================================
// Motion: follow(), spring(), ease(), tween(), curve()
// =========================================================================
// follow(), spring() and ease() move a value to its target whenever the target changes; tween() runs from 0 to 1 once,
// when its element appears. The compiler turns spring(target) into pxl.spring(0, target): 0 is the number of the call in
// its expression. The state of each call is a slot of the element (PxlNode.evaluateMotion()), because a compiled
// function is shared by every element that uses the same string. curve() has no state: an ordinary function.
// Design: design/done/2026-10-01_tween_animation_plan.md

// The call being evaluated: its element, the slots of its attribute, and whether one of them needs another frame
pxl._motionElement = null;
pxl._motionSlots = null;
pxl._isMotionRunning = false;

// Calls that the compiler numbers
pxl.MOTION_CALL_REGEX = /\b(follow|spring|ease|tween)\s*\(/g;

// Progress 0–1 → eased progress
pxl.CURVES = {
  __proto__: null, // ease(x, 1, 'constructor') is an unknown curve
  linear: (p) => p,
  in: (p) => p * p * p,
  out: (p) => 1 - (1 - p) ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (2 - 2 * p) ** 3 / 2),
  back: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  elastic: (p) => (p === 0 || p === 1 ? p : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * Math.PI * 2 / 3) + 1),
  bounce: (p) => {
    if (p < 1 / 2.75) return 7.5625 * p * p;
    if (p < 2 / 2.75) return 7.5625 * (p - 1.5 / 2.75) ** 2 + 0.75;
    if (p < 2.5 / 2.75) return 7.5625 * (p - 2.25 / 2.75) ** 2 + 0.9375;
    return 7.5625 * (p - 2.625 / 2.75) ** 2 + 0.984375;
  }
};

// An unknown name warns once and eases out. It doesn't throw: an expression is also evaluated while its element
// connects, where an error would leave the element unregistered.
pxl._unknownCurves = new Set();
pxl.findCurve = function(name) {
  const curve = pxl.CURVES[name];
  if (curve !== undefined) return curve;
  if (!pxl._unknownCurves.has(name)) {
    pxl._unknownCurves.add(name);
    console.warn(`[pxl] unknown curve '${name}', 'out' is used instead. Curves: ${Object.keys(pxl.CURVES).join(', ')}`);
  }
  return pxl.CURVES.out;
};

// curve(loop(2), 'bounce'). Progress outside 0–1 stays at the ends, where the formulas would run far away
pxl.scope.curve = (progress, name = 'out') => pxl.findCurve(name)(Math.max(0, Math.min(1, progress)));

// A value this close to its target, as a part of the distance of the move, is at rest. Not a fixed distance: alpha
// moves by 1, x by 1000.
pxl.MOTION_REST = 0.001;

pxl.follow = (index, target, seconds = 0.3) => pxl.moveTo(index, 0, target, seconds, 0);
pxl.spring = (index, target, seconds = 0.5, bounce = 0.3) => pxl.moveTo(index, 1, target, seconds, bounce);
pxl.ease = (index, target, seconds = 0.3, curve = 'out') => pxl.moveTo(index, 2, target, seconds, curve);

// A block: the names of the fields stay local
{
  // A slot is a Float64Array, and the steps read their numbers from it: numbers in object fields or passed between
  // functions would allocate in every frame.
  const VALUE = 0;
  const TARGET = 1;
  const PREVIOUS = 2; // the target of the last evaluation
  const KIND = 3;     // 0 follow, 1 spring, 2 ease, 3 tween
  const TIME = 4;     // the stage clock of the last evaluation in a frame; NaN: the move hasn't seen a frame
  const DT = 5;       // seconds since then
  const MOVING = 6;   // 1 while the value is on its way
  const SEEN = 7;     // 1 after the first evaluation in a frame
  const SPAN = 8;     // follow, spring: the distance of the move
  const VELOCITY = 9; // spring: units per second
  const FROM = 10;    // ease: the value at the start of the move
  const ELAPSED = 11; // ease: seconds since then; tween: since its first frame
  const SIZE = 12;

  const settle = function(slot) {
    slot[VALUE] = slot[TARGET];
    slot[VELOCITY] = 0;
    slot[MOVING] = 0;
  };

  // The slot counts as seen from its first frame on; until then it asks for that frame
  const waitForFrame = function(slot, stage) {
    if (stage === null) return;
    if (Number.isNaN(stage.frameTime)) pxl._isMotionRunning = true;
    else slot[SEEN] = 1;
  };

  // Time passes only between two frames of a move. A move that starts begins at 0: the first frame after an idle stage
  // adds up to 0.25 s to its clock, which would skip the first half of most moves.
  const passTime = function(slot, stage) {
    const now = stage.frameTime; // NaN outside a frame
    slot[DT] = slot[MOVING] === 1 && now > slot[TIME] ? now - slot[TIME] : 0;
    if (now === now) slot[TIME] = now;
    else if (slot[MOVING] === 0) slot[TIME] = NaN;
  };

  // The element moved to another stage, which has a clock of its own: its moves go on from the values shown
  pxl.changeMotionClock = function(motions) {
    for (const key in motions) {
      for (const slot of motions[key]) {
        if (slot !== undefined) slot[TIME] = NaN;
      }
    }
  };

  // What the three functions with a target share: the first value, the time step, a new target, the end of a move.
  // setting: the spring's bounce, the curve of ease
  pxl.moveTo = function(index, kind, target, seconds, setting) {
    if (typeof target === 'boolean') target = target ? 1 : 0;
    let slot = pxl._motionSlots[index];
    if (slot === undefined) slot = pxl._motionSlots[index] = new Float64Array(SIZE);

    // Not a number (a ref not connected yet, text): passed on, and the next number is a new first value
    if (!Number.isFinite(target)) {
      slot.fill(0);
      return target;
    }

    const stage = pxl._motionElement.stage;
    slot[PREVIOUS] = slot[TARGET];
    slot[TARGET] = target;

    // The first value is taken as it is. Until the first frame every value is a first value: while a page is parsed,
    // an element is evaluated before the variable it reads may be there. That frame must evaluate it, hence "running".
    if (slot[SEEN] === 0 || stage === null) {
      settle(slot);
      slot[KIND] = kind;
      waitForFrame(slot, stage);
      return target;
    }

    // Another function in a new string: a new move from the value shown
    if (slot[KIND] !== kind) {
      slot[KIND] = kind;
      slot[PREVIOUS] = NaN;
      slot[VELOCITY] = 0;
      slot[MOVING] = 0;
    }

    passTime(slot, stage);
    if (!(seconds > 0)) settle(slot); // also NaN
    else if (slot[MOVING] === 1 || slot[PREVIOUS] !== target) {
      if (kind === 0) followStep(slot, seconds);
      else if (kind === 1) springStep(slot, seconds, setting);
      else easeStep(slot, seconds, setting);
      if (slot[MOVING] === 1) pxl._isMotionRunning = true;
    }
    return slot[VALUE];
  };

  // 0 → 1 once, from the element's first frame on. A finished tween stays at 1, whatever its settings become.
  pxl.tween = function(index, seconds, curve = 'out', delay = 0) {
    let slot = pxl._motionSlots[index];
    if (slot === undefined) slot = pxl._motionSlots[index] = new Float64Array(SIZE);
    if (slot[KIND] !== 3) { // new, or another function in a new string
      slot.fill(0);
      slot[KIND] = 3;
    }

    const stage = pxl._motionElement.stage;
    if (slot[SEEN] === 0) {
      waitForFrame(slot, stage);
      if (slot[SEEN] === 0) return 0;
      slot[MOVING] = 1;
      slot[TIME] = stage.frameTime;
    }
    if (slot[MOVING] === 0 || stage === null) return slot[VALUE];

    passTime(slot, stage);
    slot[ELAPSED] += slot[DT];
    const progress = slot[ELAPSED] < delay ? 0 : seconds > 0 ? (slot[ELAPSED] - delay) / seconds : 1;
    if (progress < 1) {
      slot[VALUE] = progress > 0 ? pxl.findCurve(curve)(progress) : 0;
      pxl._isMotionRunning = true;
    } else { // also a NaN delay
      slot[VALUE] = 1;
      slot[MOVING] = 0;
    }
    return slot[VALUE];
  };

  // The distance left shrinks to 1 % in `seconds`
  const followStep = function(slot, seconds) {
    const target = slot[TARGET];
    if (slot[PREVIOUS] !== target) {
      slot[SPAN] = Math.abs(target - slot[VALUE]);
      slot[MOVING] = 1;
    }
    if (slot[DT] === 0) return; // a second evaluation in a frame must not change the value, not even by rounding
    const distance = (slot[VALUE] - target) * Math.pow(0.01, slot[DT] / seconds);
    slot[VALUE] = target + distance;
    if (Math.abs(distance) <= pxl.MOTION_REST * slot[SPAN]) settle(slot);
  };

  // A damped spring, solved exactly for the time step instead of in small steps: the same at every frame rate, and
  // stable after any gap. `seconds` is the time of one swing, if nothing damped it.
  const springStep = function(slot, seconds, bounce) {
    const target = slot[TARGET];
    const omega = Math.PI * 2 / seconds;
    if (slot[PREVIOUS] !== target) {
      slot[SPAN] = Math.max(Math.abs(target - slot[VALUE]), Math.abs(slot[VELOCITY]) / omega);
      slot[MOVING] = 1;
    }
    const dt = slot[DT];
    if (dt === 0) return;

    const damping = 1 - Math.max(0, Math.min(0.9, bounce)); // a bounce of 1 would never come to rest
    const x = slot[VALUE] - target;
    const v = slot[VELOCITY];
    const decay = Math.exp(-damping * omega * dt);
    let distance, velocity;
    if (damping === 1) {
      const b = v + omega * x;
      distance = decay * (x + b * dt);
      velocity = decay * (b - omega * (x + b * dt));
    } else {
      const swing = omega * Math.sqrt(1 - damping * damping);
      const b = (v + damping * omega * x) / swing;
      const cos = Math.cos(swing * dt);
      const sin = Math.sin(swing * dt);
      distance = decay * (x * cos + b * sin);
      velocity = decay * ((b * swing - damping * omega * x) * cos - (x * swing + damping * omega * b) * sin);
    }
    slot[VALUE] = target + distance;
    slot[VELOCITY] = velocity;
    // Written so that a NaN bounce ends the move instead of asking for frames forever
    const limit = pxl.MOTION_REST * slot[SPAN];
    if (!(Math.abs(distance) > limit || Math.abs(velocity) / omega > limit)) settle(slot);
  };

  // Goes on toward the previous target, then a new target starts a new move from there
  const easeStep = function(slot, seconds, curve) {
    const previous = slot[PREVIOUS];
    if (slot[DT] > 0) {
      slot[ELAPSED] += slot[DT];
      const progress = Math.min(1, slot[ELAPSED] / seconds);
      slot[VALUE] = progress === 1 ? previous : slot[FROM] + (previous - slot[FROM]) * pxl.findCurve(curve)(progress);
      if (progress === 1) slot[MOVING] = 0;
    }
    if (previous !== slot[TARGET]) {
      slot[FROM] = slot[VALUE];
      slot[ELAPSED] = 0;
      slot[MOVING] = 1;
    }
  };
}
