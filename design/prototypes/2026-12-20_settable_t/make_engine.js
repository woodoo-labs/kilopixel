// node make_engine.js: writes scratch/pxl_settable_t.js, the dist/pxl.js of commit 7a810d4 with the plan's design as text
// replacements (src/ is untouched). A throwaway: the build writes it properly. The test pages here load it.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..');
let s = execSync('git show 7a810d4:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }).toString();
const before = s.length;
const rep = (a, b, n = 1) => { const c = s.split(a).length - 1; if (c !== n) throw new Error(`${c}× instead of ${n}×: ${a}`); s = s.replaceAll(a, () => b); };

// --- Stage: the attribute, the property, and the jump at the start of a frame ---
rep("return ['ratio', 'alwaysrender', 'paused', 'id'];", "return ['ratio', 'alwaysrender', 'paused', 't', 'id'];");
rep('    this._lastSlowness = 0; //', '    this._hasNewTime = false; // a time is set and not drawn yet. A flag: reading a decimal field in every frame allocates\n    this._newTime = 0;\n    this._hasDrawn = false;\n    this._hasJumped = false;\n    this._lastSlowness = 0; //');
rep("  reflectAttribute(name, value) {", `  get t() {
    return this._hasNewTime ? this._newTime : this._clock;
  }

  set t(value) {
    if (value === null || value === '' || !Number.isFinite(Number(value))) return;
    const time = Math.max(0, Number(value));
    if (time === this.t) return;
    this._newTime = time;
    this._hasNewTime = true;
    // Not connected, or its children aren't upgraded yet: the first draw applies it. In a frame (a hover handler):
    // this frame does, or the next one.
    if (!this._isRegistered || this._isRendering) return;
    if (this._isSizePending) this.resize();
    else this.render();
  }

  reflectAttribute(name, value) {`);
rep("    } else if (name === 'paused') {", "    } else if (name === 't') {\n      if (newValue !== null && newValue !== '') this.t = pxl.parseAttributeValue(newValue);\n    } else if (name === 'paused') {");
rep('      drew = this.runFrame(t);\n    } finally {', '      drew = this.runFrame(t);\n      if (this._hasJumped) t = this._clock; // not in every frame: reading a field allocates a number\n      this._hasJumped = false;\n    } finally {');
rep('    // Update phase, part 1: the sources in their order, sources before readers wherever they are (also hidden)\n',
  '    if (this._hasNewTime) t = this.jump();\n    this._hasDrawn = true;\n\n    // Update phase, part 1: the sources in their order, sources before readers wherever they are (also hidden)\n');
rep('    const wait = this.nextFrameTime(t) - t;', '    const wait = this._hasNewTime && this._isLoaded() ? 0 : this.nextFrameTime(t) - t;');
rep('  // The keep-alive (design/done/2026-11-20_evaluation_model_plan.md, step 2)', `  // While the page is still being parsed, elements may follow: every draw starts again from 0 until it is loaded
  _isLoaded() {
    return document.readyState !== 'loading';
  }

  jump() {
    const time = this._newTime;
    this.scheduler.replay(this._clock, time, time < this._clock || !this._hasDrawn || !this._isLoaded());
    if (this._isLoaded()) this._hasNewTime = false;
    this._clock = time;
    this._hasJumped = true;
    this._lastFrameTime = -1;
    this._lastSlowness = 0;
    this.frameTime = time;
    pxl._frame++;
    for (let i = 0; i < this.layers.length; i++) this.layers[i].forceDraw();
    return time;
  }

  // The keep-alive (design/done/2026-11-20_evaluation_model_plan.md, step 2)`);
rep('  // --- maxfps ---\n', '  forceDraw() {\n    this._isWindowForced = true;\n    this.isDirty = true;\n  }\n\n  // --- maxfps ---\n');

// --- Scheduler: the replay. Only elements with a memory and what others read are evaluated, nothing else ---
rep("  // The stage left the page, and its elements with it: a stage inserted again builds its order anew", `  replay(from, to, isRestart) {
    if (this._builtOrderVersion !== pxl._orderVersion) this.buildOrder();
    const movers = this._movers;
    movers.length = 0;
    for (const reader of this._readers) if (reader.stage === this.stage && reader.hasMotion()) movers.push(reader);
    let hasSelfReference = false;
    for (let i = 0; i < this._order.length; i++) {
      const node = this._order[i];
      if (!node.isAnimated || (i < this._cycleStart && !node.readsItselfWithTime())) continue;
      hasSelfReference = true;
      if (isRestart) node.restartValues();
    }
    if (movers.length === 0 && !hasSelfReference) return;
    // Whether a motion rests depends on the hidden of the containers above it: evaluated in every step, too
    this._hiders.length = 0;
    for (const mover of movers) {
      for (let p = mover.parentContainer; p !== null; p = p.parentContainer) {
        if (p.orderStage !== this.stage && p.hasLiveHidden() && !this._hiders.includes(p)) this._hiders.push(p);
      }
    }
    if (isRestart) {
      for (const mover of movers) mover.restartMotion();
      this.step(0);
      from = 0;
    }
    if (to - from > pxl.REPLAY_SECONDS) { // the time before: a fixed number of larger steps
      const start = from;
      from = to - pxl.REPLAY_SECONDS;
      for (let i = 1; i <= pxl.REPLAY_COARSE_STEPS; i++) this.step(start + (from - start) * i / pxl.REPLAY_COARSE_STEPS);
    }
    const n = Math.ceil((to - from) * 60 - 1e-6);
    for (let i = 1; i < n; i++) this.step(from + i / 60);
    this._checkedCounter = -1;
  }

  step(t) {
    pxl._frame++;
    this.stage.frameTime = t;
    this.evaluateSources(t);
    for (let i = 0; i < this._hiders.length; i++) this._hiders[i].updateAsSource(t);
    const movers = this._movers;
    for (let i = 0; i < movers.length; i++) {
      const mover = movers[i];
      if (mover.orderStage === this.stage) continue;
      if (!mover.isInHiddenContainer()) mover.updateAsSource(t);
      else {
        if (mover.hasTimedMotion) mover.updateHidden(t);
        if (mover.isOutOfDate()) mover.updateReactive();
      }
    }
  }

  // The stage left the page, and its elements with it: a stage inserted again builds its order anew`);
rep('    this._hadMotion = false;\n  }', '    this._hadMotion = false;\n    this._movers = [];\n    this._hiders = [];\n  }');
rep('pxl.MOTION_REST = 0.001;', 'pxl.MOTION_REST = 0.001;\npxl.REPLAY_SECONDS = 5;\npxl.REPLAY_COARSE_STEPS = 100;');

// --- Elements ---
rep('  // Whether a source changed since the reactive values were last evaluated.', `  // hidden with t or a ref: on a container it decides whether the motions inside rest
  hasLiveHidden() {
    return this.animatedAttributeKeys.includes('hidden') || this.reactiveAttributeKeys.includes('hidden');
  }

  hasMotion() {
    if (this.hasTimedMotion) return true;
    for (const key of this.reactiveAttributeKeys) if (this.expressions[key].isMotion) return true;
    return false;
  }

  restartMotion() {
    for (const key in this._motions) for (const slot of this._motions[key]) if (slot) slot.fill(0);
    this._isMoving = this.reactiveAttributeKeys.length > 0;
    this._isTimedMoving = this.hasTimedMotion;
    this._seenVersion = -1;
  }

  readsItselfWithTime() {
    const id = this.registeredId;
    return id !== null && this.animatedAttributeKeys.some((key) => this.expressions[key].sourceIds.includes(id));
  }

  restartValues() {
    for (const key of this.animatedAttributeKeys) this.values[key] = this.constructor.defaults[key];
  }

  // Whether a source changed since the reactive values were last evaluated.`);

// --- Handlers: ref.main.t reads the property ---
rep('pxl.ASSIGNING_REF = {\n', "pxl.ASSIGNING_REF = {\n  get(values, name) {\n    return name === 't' && values.$node instanceof pxl.Stage ? values.$node.t : values[name];\n  },\n\n");

fs.mkdirSync(path.join(ROOT, 'scratch'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'scratch/pxl_settable_t.js'), s);
console.log(`scratch/pxl_settable_t.js: +${s.length - before} characters`);
const old = path.join(ROOT, 'scratch/pxl_7a810d4.js'); // for cost_run.js
fs.writeFileSync(old, execSync('git show 7a810d4:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }));
if (process.argv.includes('--size')) {
  const zlib = require('zlib'), min = (f) => execSync(`npx --yes terser "${f}" --compress passes=2 --mangle --keep-classnames`, { cwd: ROOT, maxBuffer: 1e8 });
  const a = min(old), b = min(path.join(ROOT, 'scratch/pxl_settable_t.js'));
  console.log(`minified +${b.length - a.length} bytes, gzipped +${zlib.gzipSync(b).length - zlib.gzipSync(a).length} bytes`);
}
