// Frame number, counted by every Stage.render(): per-frame state (_failedFrame, a layer's update frame) is stored as
// the frame it belongs to, so it never needs a reset
pxl._frame = 0;

// About one frame (s): a stage whose throttled layers wait longer than two of them for their window sleeps in a timer
// and wakes this much before the window (Stage.render())
pxl.SLEEP_MARGIN = 1 / 60;

// The most a gap between two frames that the stage didn't plan (out of view, a hidden tab, display: none, a long
// task) adds to its clock, in seconds (Stage._frameCallback)
pxl.MAX_CLOCK_GAP = 0.25;
// A steady slow frame rate is no pause (a throttled or not yet shown window, a busy start: browsers often deliver
// 1 fps): a gap also counts up to twice the unplanned part of the gap before it, at most this many seconds
pxl.MAX_SLOW_FRAME = 1;

// Every connected stage, in no particular order: a stage joins on connect and leaves on disconnect. Read by
// pxl.wakeReaders(), pxl.fontsArrived() and pxl.perf's timer.
pxl.stages = [];

// Default styles of stages, variables and shapes, in a cascade layer so that any page CSS wins over them, also CSS in
// the page's own cascade layers: the <style> goes first, and the layer declared first ranks lowest.
// :state(fallback): see Stage.markFallbackWidth().
// Shapes and groups draw on the canvas, not as elements: content written inside them (<pxl-text>{label}</pxl-text>
// in JSX) would otherwise appear as page text through the layer's <slot>. Content placed directly in a layer
// (accessible text, buttons) stays visible. The shape tags come from pxl.defineShape(), built-in and custom alike.
// The grid is out of hit testing: it covers the whole stage and would catch the pointer between its lines
// (design/done/2026-10-30_framework_compatibility_plan.md §23, E4). A page can set pointer-events: auto on it.
// Click and press handlers show the hand, like the browser's own rule for links (E1); the shapes inside a group
// inherit it. The cursor is otherwise only CSS: a framework listener gets the hand from cursor: pointer.
pxl.defaultStyles = function() {
  return `@layer pxl {
  pxl-stage { display: block; position: relative; width: 100%; }
  pxl-stage[hidden] { display: none !important; }
  pxl-stage:state(fallback) { contain: inline-size; contain-intrinsic-inline-size: 300px; min-width: 0; }
  ${['pxl-var', 'pxl-group', ...pxl._shapeTags].join(', ')} { display: none; }
  pxl-grid { pointer-events: none; }
  [pxl-on-click], [pxl-on-down], [pxl-on-up] { cursor: pointer; }
}`;
};

// The tags defined by pxl.defineShape(), and every <style data-pxl> written so far
pxl._shapeTags = [];
pxl._styleElements = [];

// Once per document, and once per shadow root that holds a stage (document styles don't reach into it)
pxl.addDefaultStyles = function(root) {
  if (root.querySelector('style[data-pxl]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-pxl', '');
  style.textContent = pxl.defaultStyles();
  (root === document ? document.head : root).prepend(style);
  pxl._styleElements.push(style);
};

// A shape tag defined later (a custom shape's script) is hidden in every style written so far, too
pxl.hideShapeTag = function(tag) {
  pxl._shapeTags.push(tag);
  const text = pxl.defaultStyles();
  for (let i = 0; i < pxl._styleElements.length; i++) pxl._styleElements[i].textContent = text;
};

pxl.addDefaultStyles(document);

pxl.Stage = class Stage extends HTMLElement {
  static get observedAttributes() { return ['ratio', 'alwaysrender', 'paused', 't', 'id']; }

  // Browser events handled by the stage's InteractionEngine (its handleEvent). The second list is handled in the
  // capture phase, when the event arrives: over a shape, the browser's event is stopped there and dispatched on the
  // shape instead (design/done/2026-10-30_framework_compatibility_plan.md §4.1, D4).
  static POINTER_EVENTS = ['pointermove', 'pointerenter', 'pointerleave', 'gotpointercapture', 'lostpointercapture'];
  static ARRIVING_EVENTS = [
    'pointerdown', 'pointerup', 'pointercancel', 'pointerout', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'
  ];

  constructor() {
    super();
    // Before any field exists: own properties now were set before the upgrade (pxl.takeOwnProperties)
    const ownKeys = Object.keys(this);
    this.layers = [];
    // Stage-level <pxl-var>: inside the stage, outside every layer. In no order: what others read is a source, evaluated
    // before
    this._variables = [];
    this._isOrderDirty = false; // layers need sorting by DOM position
    this._isUpdatePending = false;
    this._frameRequest = 0; // the frame asked for while _isUpdatePending
    this._isRendering = false; // render() is running: it asks for the next frame itself when it ends
    this._isSizePending = true;
    this._isVisible = true;
    this.unit = 0;
    // The layer canvases' size in device pixels, and device pixels per CSS pixel (set by resize())
    this._deviceWidth = 0;
    this._deviceHeight = 0;
    this._dpr = 1;
    this._resizeObserver = null;
    this._intersectionObserver = null;
    this._parsedRatio = 16 / 9;
    this._internals = null; // ElementInternals, attached when the stage first needs the fallback width
    this.registeredId = null; // the id under which pxl.nodes holds the values (pxl.registerNode())
    this._isRegistered = false; // connectedCallback has run: id changes from now on move the registry entry
    this.changeVersion = 0; // a source like any element: its pointer, size and monitor values (pxl.markChanged())

    // The update phase: the order of sources and the readers (pxl.UpdateScheduler, reactivity.js)
    this.scheduler = new pxl.UpdateScheduler(this);

    this.hasPointer = false; // a pointer has been over the stage; until then mouseX / mouseY are its middle

    // Published as ref.<id>.*; the monitor's fps, renderAvg, renderMax and load once per second (publishMetrics())
    this.values = {
      mouseX: 500, mouseY: 500 / this._parsedRatio, isHovered: false, width: 1000, height: 1000 / this._parsedRatio,
      fps: 0, renderAvg: 0, renderMax: 0, load: 0, paused: false
    };
    Object.defineProperty(this.values, '$node', { value: this, enumerable: false, writable: false });
    this.assigningRef = null; // what ref.<id> returns in handlers (pxl.handlerRef), created on first use

    // Properties set before the upgrade, applied in connectedCallback: [name, value, …] or null
    this._pendingProperties = ownKeys.length === 0 ? null : pxl.takeOwnProperties(this, ownKeys);

    // Since the last publishMetrics(): frames, their total and longest time (ms), and the frames in which a layer drew
    this._perfFrames = 0;
    this._perfAccumulated = 0;
    this._perfMax = 0;
    this._perfDrawnFrames = 0;
    this._isFirstAfterPublish = false;

    // The stage clock, t of every expression: seconds since the stage's first draw, advanced by each frame by the real
    // time since the previous one. A gap the stage didn't plan counts at most pxl.MAX_CLOCK_GAP, or as much as a
    // steady slow rate needs (pxl.MAX_SLOW_FRAME); the sleep it planned (render()) counts in full. Whatever stopped the
    // frames only shows as a gap, except that a stage coming into view goes on where it stopped (observeVisibility()).
    // Design: design/done/2026-12-04_stage_clock_plan.md
    this._clock = 0;
    this._lastFrameTime = -1; // the timestamp (ms) of the last frame; -1: the next frame adds no time
    this._plannedWait = 0; // seconds until the wake-up the last render() planned, 0 when it planned none
    this._lastSlowness = 0; // seconds by which the last gap exceeded the planned wait
    // A time that was set (the t property) and that no draw has reached yet, see jump(). The flag is for the frame:
    // reading a decimal number from a field allocates.
    this._hasNewTime = false;
    this._newTime = 0;
    this._hasDrawn = false; // since the page is loaded; until then elements may follow, and a jump starts from 0
    this._frameCallback = (now) => {
      this._isUpdatePending = false;
      if (this.isUnseen()) {
        if (this.scheduler.isReadOutside()) this.updateUnseen();
        return;
      }
      // Never negative: a frame's timestamp is when the frame began, which can be earlier than a time read before it
      const gap = this._lastFrameTime < 0 ? 0 : Math.max(0, now - this._lastFrameTime) / 1000;
      if (now > this._lastFrameTime) this._lastFrameTime = now;
      const allowed = Math.max(pxl.MAX_CLOCK_GAP, Math.min(2 * this._lastSlowness, pxl.MAX_SLOW_FRAME));
      // Paused, the clock stands still: frames come only for changes, drawn at the stopped t
      if (!this.values.paused) {
        this._clock += Math.min(gap, this._plannedWait + allowed);
        this._lastSlowness = Math.max(0, gap - this._plannedWait);
      }
      this.render();
    };
    // The t of the frame being drawn, NaN outside a frame (src/motion.js)
    this.frameTime = NaN;
    // Sleeping until a throttled layer's window (render()): the timer, 0 when none
    this._sleepTimer = 0;
    this._wakeCallback = () => {
      this._sleepTimer = 0;
      this.requestRender();
    };

    this.interaction = new pxl.InteractionEngine(this);
  }

  // Properties for frameworks (design/done/2026-10-30_framework_compatibility_plan.md §24). Unlike the other elements', they
  // write the attribute: a stage has two, set rarely, and the attribute path parses them. false, null and undefined
  // remove the attribute.
  get ratio() {
    return this._parsedRatio;
  }

  set ratio(value) {
    this.reflectAttribute('ratio', value);
  }

  get alwaysrender() {
    return this.isAlwaysRender();
  }

  set alwaysrender(value) {
    this.reflectAttribute('alwaysrender', value);
  }

  get paused() {
    return this.values.paused;
  }

  set paused(value) {
    this.reflectAttribute('paused', value);
  }

  // The stage's time in seconds. Setting it draws at once, whether the stage plays or is paused, and also where the
  // browser runs no frames and has given the stage no size yet (a background tab, a hidden browser of a test tool).
  // Anything but a number is ignored: false or null from a framework is no time. The attribute sets the time when it
  // is set or changed, and isn't written back. Design: design/done/2026-12-20_settable_t_plan.md
  get t() {
    return this._hasNewTime ? this._newTime : this._clock;
  }

  set t(value) {
    if (typeof value === 'string' && value !== '') value = pxl.parseAttributeValue(value);
    if (!Number.isFinite(value)) return;
    const time = Math.max(0, value);
    if (time === this.t && !this._isSizePending) return;
    this._newTime = time;
    this._hasNewTime = true;
    // Not connected, or its children aren't upgraded yet: the first draw applies it. In a frame (a hover handler):
    // that frame does.
    if (!this._isRegistered || this._isRendering) return;
    if (this._isSizePending) this.resize();
    else this.render();
  }

  reflectAttribute(name, value) {
    if (value === false || value === null || value === undefined) this.removeAttribute(name);
    else this.setAttribute(name, value === true ? '' : String(value));
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if (name === 'id') {
      if (this._isRegistered) pxl.renameNode(this, oldValue, newValue);
    } else if (name === 'ratio') {
      // Bare or removed ratio falls back to the default 16 / 9
      this._parsedRatio = (newValue === null || newValue === '') ? 16 / 9 : pxl.parseAttributeValue(newValue);
      this.style.aspectRatio = this._parsedRatio;
      this.values.height = 1000 / this._parsedRatio;
      if (!this.hasPointer) this.values.mouseY = this.values.height / 2 || 500; // ratio="none" has no height
      pxl.markChanged(this);
      // A grid is drawn up to the height, also when the page's CSS sets the stage's size and nothing is resized
      this.invalidateLayers();
    } else if (name === 'alwaysrender') {
      if (this.isAlwaysRender()) {
        this._intersectionObserver?.disconnect();
        this._intersectionObserver = null;
        this._isVisible = true;
        this.requestRender();
      } else if (this.isConnected) {
        this.observeVisibility();
      }
    } else if (name === 'paused') {
      // Like a <video>: the clock stops and nothing animated asks for frames, but changes still draw (hover, handlers,
      // attributes), so a play button on the stage works. Playing again goes on where it stopped: the next frame adds
      // no time. Design: design/done/2026-12-17_stage_paused_plan.md
      const paused = newValue === '' || newValue === 'true';
      if (paused === this.values.paused) return;
      this.values.paused = paused;
      if (paused) {
        clearTimeout(this._sleepTimer);
        this._sleepTimer = 0;
        this._plannedWait = 0;
      } else {
        this._lastFrameTime = -1;
      }
      pxl.markChanged(this);
      this.requestRender();
    } else if (name === 't') {
      this.t = newValue;
    }
  }

  connectedCallback() {
    if (this._pendingProperties !== null) {
      const pending = this._pendingProperties;
      this._pendingProperties = null;
      pxl.setPendingProperties(this, pending);
    }
    this._isVisible = true;
    if (this.id) pxl.registerNode(this, this.id);
    this._isRegistered = true;

    // display, position and width come from pxl.defaultStyles(); the aspect ratio stays inline, because the
    // coordinate system depends on it
    const root = this.getRootNode();
    if (root instanceof ShadowRoot) pxl.addDefaultStyles(root);
    this.style.aspectRatio = this._parsedRatio;

    this._resizeObserver = new ResizeObserver((entries) => this.resize(entries[entries.length - 1]));
    try {
      this._resizeObserver.observe(this, { box: 'device-pixel-content-box' });
    } catch (e) {
      this._resizeObserver.observe(this, { box: 'content-box' }); // Safari: no device-pixel-content-box
    }

    for (const type of pxl.Stage.POINTER_EVENTS) this.addEventListener(type, this.interaction);
    for (const type of pxl.Stage.ARRIVING_EVENTS) this.addEventListener(type, this.interaction, true);
    if (!pxl.stages.includes(this)) pxl.stages.push(this);
    pxl.perf.start();

    if (!this.isAlwaysRender()) this.observeVisibility();

    // A ResizeObserver needn't report an element that stays 0 × 0, so the width is also checked once here
    requestAnimationFrame(() => {
      if (this.isConnected && this.clientWidth === 0) this.markFallbackWidth();
    });
  }

  disconnectedCallback() {
    this._isRegistered = false;
    const id = this.registeredId;
    if (id !== null && pxl.nodes[id] === this.values) pxl.unregisterNode(id);
    this.registeredId = null;
    this._intersectionObserver?.disconnect();
    this._intersectionObserver = null;
    this._resizeObserver.disconnect();
    this._resizeObserver = null;
    // A stage that is moved connects again at once and asks for a frame of its own: the old one would add a second loop
    cancelAnimationFrame(this._frameRequest);
    this._isUpdatePending = false;
    clearTimeout(this._sleepTimer);
    this._sleepTimer = 0;
    this._plannedWait = 0;
    this.interaction.reset(); // before the layers are dropped: it removes the cursor from their canvases
    this.layers = [];
    this._variables = [];
    this.scheduler.reset(); // its elements left with it: a stage inserted again builds its order anew

    for (const type of pxl.Stage.POINTER_EVENTS) this.removeEventListener(type, this.interaction);
    for (const type of pxl.Stage.ARRIVING_EVENTS) this.removeEventListener(type, this.interaction, true);
    pxl.removeFromArray(pxl.stages, this);
    if (pxl.stages.length === 0) pxl.perf.stop();

    // Checked again in the new place
    this._internals?.states.delete('fallback');
  }

  // A stage that is laid out but 0 px wide sits in a parent that sizes itself to its content (a centered flex or grid
  // item, inline-block, an absolute card): its layers are absolutely positioned and give it no width. The fallback
  // state makes it report 300 px like <canvas>. Only such stages get it: on every stage, that width would also keep
  // the flex and grid containers around a stage from shrinking below it.
  markFallbackWidth() {
    if (this.getClientRects().length === 0) return; // hidden (display: none): checked when it is shown
    try {
      this._internals ??= this.attachInternals();
      this._internals.states.add('fallback');
    } catch (e) {
      // Older browsers have no custom states (or only --dashed names): the stage stays 0 wide, as before
    }
  }

  // Bare attribute or "true": render even when scrolled out of view
  isAlwaysRender() {
    const value = this.getAttribute('alwaysrender');
    return value === 'true' || value === '';
  }

  // Pauses rendering while the stage is out of view. A stage that only touches the edge of the visible area counts as
  // out of view: the observer calls that intersecting (0 px wide), and in a carousel the slides beside the current one
  // touch its edge. The second threshold reports the step from touching to showing.
  observeVisibility() {
    if (this._intersectionObserver) return;
    this._intersectionObserver = new IntersectionObserver((entries) => {
      const wasVisible = this._isVisible;
      // On a slow page several changes arrive together: the last one is how it is now
      this._isVisible = entries[entries.length - 1].intersectionRatio > 0;
      if (!this._isVisible) return;
      // The time out of view doesn't count, not even pxl.MAX_CLOCK_GAP: a stage below the fold has drawn a frame on
      // load, and a short tween() would start half finished
      if (!wasVisible) this._lastFrameTime = -1;
      this.requestRender();
    }, { threshold: [0, 0.001] });
    this._intersectionObserver.observe(this);
  }

  registerLayer(layer) {
    if (this.layers.includes(layer)) return;
    this.layers.push(layer);
    this._isOrderDirty = true;
    if (this._isSizePending) return;
    layer.resize(this._deviceWidth, this._deviceHeight, this._dpr);
    this.requestRender();
  }

  unregisterLayer(layer) {
    pxl.removeFromSortedArray(this.layers, layer);
    this.requestRender();
  }

  registerVariable(variable) {
    if (this._variables.includes(variable)) return;
    this._variables.push(variable);
    this.requestRender();
  }

  unregisterVariable(variable) {
    pxl.removeFromArray(this._variables, variable);
  }

  // The layer canvases get exactly the device pixels the stage covers, as its ResizeObserver reports them
  // (device-pixel-content-box): clientWidth is rounded, and a canvas a pixel off its box is stretched by the browser,
  // which blurs thin lines. Called with the observer's entry, or without one (tests in a hidden tab, where the
  // observer doesn't run): then, like Safari (no device pixel box) and a stage with padding (the layers fill its
  // padding box, the observer reports the content box), from the CSS size × devicePixelRatio, rounded.
  resize(entry = null) {
    let w = this.clientWidth;
    let h = this.clientHeight;
    let device = null;
    if (entry !== null && Math.abs(entry.contentRect.width - w) < 1) {
      w = entry.contentRect.width;
      h = entry.contentRect.height;
      device = entry.devicePixelContentBoxSize?.[0] ?? null;
    }
    if (w === 0) {
      this.markFallbackWidth();
      return;
    }

    this.unit = w / 1000;
    this.values.height = 1000 / this._parsedRatio;
    pxl.markChanged(this);

    this._deviceWidth = device !== null ? device.inlineSize : Math.round(w * window.devicePixelRatio);
    this._deviceHeight = device !== null ? device.blockSize : Math.round(h * window.devicePixelRatio);
    this._dpr = this._deviceWidth / w;
    this._isSizePending = false;

    for (let i = 0; i < this.layers.length; i++) {
      this.layers[i].resize(this._deviceWidth, this._deviceHeight, this._dpr);
    }
    this.render(); // at the stage clock, which a resize doesn't advance
  }

  invalidateLayers() {
    for (let i = 0; i < this.layers.length; i++) this.layers[i].invalidate();
  }

  // A change during a frame (the pointer and handlers at its start, the update phase) is drawn in that
  // frame: render() asks for the next one only when something is still animated or dirty at its end
  requestRender() {
    if (this._isUpdatePending || this._isRendering) return;
    this._isUpdatePending = true;
    this._frameRequest = requestAnimationFrame(this._frameCallback);
  }

  // Out of view, or without a size yet, a stage draws nothing and its clock stands still, but what other stages read from it
  // stays current: a change brings a frame for the sources. A script that reads calculates them itself (PxlNode.refresh()).
  // Design: design/done/2026-12-22_engine_hardening_plan.md, D1
  updateUnseen() {
    this._isRendering = true;
    this.frameTime = this._clock;
    try {
      this.scheduler.updateUnseen(this._clock);
    } finally {
      this.frameTime = NaN;
      this._isRendering = false;
    }
  }

  isUnseen() {
    return !this._isVisible || this._isSizePending;
  }

  // Two phases: everything is evaluated first (update), then the layers draw. A reader drawn before its target then
  // sees the target's value of this frame, whatever the DOM order. Draws at the stage clock, or at the given t (tests,
  // drawing by hand), and leaves the clock as it is: only a frame advances it.
  render(t = this._clock) {
    const start = performance.now();
    pxl._frame++;
    if (this._isFirstAfterPublish) {
      this._isFirstAfterPublish = false;
      for (let i = 0; i < this.layers.length; i++) this.layers[i].beginFrameAfterPublish();
    }
    this._isRendering = true;
    this.frameTime = t;
    let drew = false;
    try {
      // Pointer first: mark the stage's pointer values changed, hit-test against the picture on screen, update the
      // hover / press states and run the handlers. Their readers are then drawn in this frame, not the next one
      // (design/done/2026-11-17_pointer_frame_order_plan.md).
      this.interaction.process();
      if (this._hasNewTime) t = this.jump();
      drew = this.runFrame(t);
      if ((this._hasNewTime || !this._hasDrawn) && document.readyState !== 'loading') {
        this._hasNewTime = false;
        this._hasDrawn = true;
      }
    } finally {
      this.frameTime = NaN;
      this._isRendering = false; // whatever happened, the stage must be able to ask for frames again
    }

    // The keep-alive. When only throttled layers wait for a window more than two frames away, a timer instead of empty
    // frames (maxfps="1" would run 59 of them per second), waking about one frame before the window.
    clearTimeout(this._sleepTimer);
    this._sleepTimer = 0;
    const wait = Math.min(this.nextFrameTime(t) - t, this.interaction.timeToHitTest());
    if (wait <= 2 * pxl.SLEEP_MARGIN) this.requestRender();
    else if (wait < Infinity) this._sleepTimer = setTimeout(this._wakeCallback, (wait - pxl.SLEEP_MARGIN) * 1000);
    this._plannedWait = this._sleepTimer !== 0 ? wait : 0;

    const ms = performance.now() - start;
    this._perfAccumulated += ms;
    if (ms > this._perfMax) this._perfMax = ms;
    this._perfFrames++;
    if (drew) this._perfDrawnFrames++;
  }

  // Called once per second by pxl.perf's timer: publishes fps, renderAvg, renderMax and load (ref.<id>.*) of the stage
  // and its layers, and starts counting anew. seconds is the real time since the last publish: timers in background
  // tabs or after a long frame fire late. fps counts the frames in which a layer drew (how often the picture changed);
  // time and load count every frame that ran.
  publishMetrics(seconds) {
    const values = this.values;
    const frames = this._perfFrames;
    values.fps = seconds > 0 ? Math.round(this._perfDrawnFrames / seconds) : 0;
    values.renderAvg = frames > 0 ? pxl.roundMs(this._perfAccumulated / frames) : 0;
    values.renderMax = pxl.roundMs(this._perfMax);
    values.load = seconds > 0 ? Math.round(this._perfAccumulated / (seconds * 10)) : 0; // % of the elapsed ms
    pxl.markChanged(this);
    this._perfFrames = 0;
    this._perfAccumulated = 0;
    this._perfMax = 0;
    this._perfDrawnFrames = 0;
    for (let i = 0; i < this.layers.length; i++) this.layers[i].publishMetrics(seconds);
    this._isFirstAfterPublish = true;
  }

  // At the start of a frame: brings the clock to the time that was set, and returns it. Motions and what adds up with t
  // get there in steps (UpdateScheduler.replay()): on from where they are, or from 0 when the time goes back. The
  // frame then evaluates everything at the new time and draws every layer, and the next one adds no time.
  jump() {
    const time = this._newTime;
    this.scheduler.replay(this._clock, time, time < this._clock || !this._hasDrawn);
    this._clock = time;
    this._lastFrameTime = -1;
    this._lastSlowness = 0;
    this.frameTime = time;
    pxl._frame++; // the last step was a frame of its own
    for (let i = 0; i < this.layers.length; i++) this.layers[i].forceDraw();
    return time;
  }

  runFrame(t) {
    if (this._isOrderDirty) {
      this.layers.sort(pxl.sortByDOMPosition);
      this._isOrderDirty = false;
    }

    // Update phase, part 1: the sources in their order, sources before readers wherever they are (also hidden)
    this.scheduler.evaluateSources(t);

    // Part 2, the walk: every other expression with t. Stage-level variables, then the layers that changed or have
    // animated content (the clock must notice the next second) and whose maxfps window is open. Paused, t stands
    // still: a layer that is only animated would compute the same values again, unless something that is read changed.
    const isAnimating = !this.values.paused || this.scheduler.hasNews();
    for (let i = 0; i < this._variables.length; i++) {
      this._variables[i].update(t);
    }
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if ((layer.isDirty || (isAnimating && layer.hasAnimatedContent)) && layer.isInWindow(t)) layer.update(t);
    }

    // Part 3: the reactive values that nobody reads, when a source changed
    this.scheduler.updateReaders(t);

    // Draw phase: only layers whose pixels are out of date, or whose CSS changed, in their window. Returns whether a
    // layer drew (the monitor's fps).
    let drew = false;
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (!layer.needsRender(t)) continue;
      if (layer.isDirty) this.interaction.isPictureNewer = true;
      if (layer.render(this.unit, t)) drew = true;
    }
    return drew;
  }

  // The keep-alive (design/done/2026-11-20_evaluation_model_plan.md, step 2): when the next frame is needed. t while
  // anything is moving or animated, or a layer is still dirty (one whose update failed keeps its request); a later time
  // when only throttled layers wait for their window; Infinity when nothing does. Paused, only a change needs a frame.
  nextFrameTime(t) {
    if (!this.values.paused) {
      if (this.scheduler.hasMotion || this.scheduler.hasAnimatedSource) return t;
      for (let i = 0; i < this._variables.length; i++) {
        if (this._variables[i].isAnimated) return t;
      }
    }
    let next = Infinity;
    for (let i = 0; i < this.layers.length; i++) {
      const time = this.layers[i].nextFrameTime(t);
      if (time < next) next = time;
    }
    return next;
  }
};

customElements.define('pxl-stage', pxl.Stage);
