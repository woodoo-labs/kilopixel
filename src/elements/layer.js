// Nested layers already warned about (Layer.connectedCallback())
pxl._nestedLayerWarnings = new WeakSet();

// maxfps: a window opens up to this early (s), which absorbs the jitter of rAF timestamps (without it, 30 on a 60 Hz
// screen drops to 20). Design: design/done/2026-11-12_layer_throttling_plan.md §3.
pxl.WINDOW_TOLERANCE = 0.002;

// Whether a maxfps value limits the layer: 0, negative, NaN, Infinity and text don't
pxl.isFrameLimit = function(maxfps) {
  return maxfps > 0 && maxfps < Infinity;
};

pxl.Layer = class Layer extends pxl.PxlNode {
  static defaults = { ...pxl.TRANSFORM_DEFAULTS, alpha: 1, blend: 'source-over', filter: 'none', visible: true, hidden: false, maxfps: 0 };

  // :host styles have the lowest priority, so page CSS on pxl-layer wins
  // :host also beats the browser's own rule for [hidden], so that needs one here
  static STYLES = ':host { display: block; position: absolute; inset: 0; } ' +
                  ':host([hidden]) { display: none !important; } ' +
                  'canvas { display: block; position: absolute; left: 0; top: 0; width: 100%; height: 100%; }';

  constructor() {
    super();
    this.childList = []; // groups and shapes
    this._isOrderDirty = false; // children were added or left: childList is collected anew in the next update
    this._leftCount = 0; // children that left and are still in childList

    // Pixels out of date: something in the layer changed since its last draw
    this.isDirty = true;
    this._isCanvasEmpty = false;

    // Something in the layer was animated in its last update (markAnimated()): the stage walks it in the next frame
    // and keeps its frame loop running. Recomputed in every update, never counted (elements come and go).
    this._animatedFrame = -1;
    this.hasAnimatedContent = false;
    this._updatedFrame = -1; // the frame of the last update() (render() catches up on a missed one)
    this.dpr = 1; // set by the stage; isolated shapes read it (isolation.js)

    // The canvas lives in the layer's shadow root: replacing the layer's children (innerHTML, htmx, frameworks)
    // can't remove it, and the light DOM holds only what the page wrote. The slot shows the light-DOM children;
    // shapes draw nothing as elements, but text or buttons placed in a layer for accessibility need it.
    this._canvas = document.createElement('canvas');
    this._ctx = this._canvas.getContext('2d');
    // After a graphics reset the browser gives back an empty canvas without the scale
    this._canvas.addEventListener('contextrestored', () => this.resize(this._canvas.width, this._canvas.height, this.dpr));
    const style = document.createElement('style');
    style.textContent = pxl.Layer.STYLES;
    this._slot = document.createElement('slot');
    this.attachShadow({ mode: 'open' }).append(style, this._canvas, this._slot);

    // Compositing is CSS on the canvas element; only written when it changes
    this._lastAlpha = null;
    this._lastBlend = null;
    this._lastAppliedFilter = 'none';
    this._isCompositingDirty = false; // alpha, blend or filter changed from outside: new CSS, same pixels
    this._isSlotHidden = false;

    // maxfps (isInWindow()): the decision of the frame _windowFrame, the time (s) of the last window, and whether the
    // next frame updates and draws whatever the window (after connect and resize)
    this._windowFrame = -1;
    this._isWindowOpen = true;
    this._lastWindow = -Infinity;
    this._isWindowForced = true;

    // The monitor (publishMetrics()): values, but not attributes (ref.<id>.fps, renderAvg, renderMax, load)
    this.values.fps = 0;
    this.values.renderAvg = 0;
    this.values.renderMax = 0;
    this.values.load = 0;
    // Since the last publish: frames in which the layer drew, and, timed only while its metrics are read, the frames in
    // which it worked (update or draw), their total and longest time (ms). _frameWork: the time in _workFrame so far.
    this._perfDraws = 0;
    this._perfWorkFrames = 0;
    this._perfWork = 0;
    this._perfWorkMax = 0;
    this._workFrame = -1;
    this._frameWork = 0;
    this._uncountedFrame = -1; // a draw in this frame doesn't count (beginFrameAfterPublish())
  }

  connectedCallback() {
    // Layers don't nest: a layer's content shows through its <slot>, above its canvas, so a nested layer's canvas
    // covers the outer one's (an opaque background in it hides everything). Warned once per element.
    const outer = this.parentElement === null ? null : this.parentElement.closest('pxl-layer');
    if (outer !== null && !pxl._nestedLayerWarnings.has(this)) {
      pxl._nestedLayerWarnings.add(this);
      console.warn(`[pxl] ${pxl.describe(this)} is inside another layer, ${pxl.describe(outer)}: layers don't nest, and ` +
        'its canvas covers the outer one. Place it next to the other layer (layers stack in DOM order).');
    }
    super.connectedCallback(); // sets this.stage
    this._isWindowForced = true; // the first draw isn't throttled
    this.stage?.registerLayer(this);
    this.invalidate();
  }

  disconnectedCallback() {
    this.stage?.unregisterLayer(this); // before the base class clears this.stage
    this.isDirty = false;
    super.disconnectedCallback();
  }

  // Called once per connect (PxlNode.connectedCallback); no includes() check, which made inserting n children quadratic
  registerChild(child) {
    this.childList.push(child);
    this._isOrderDirty = true;
    this.invalidate();
  }

  collectChildren() {
    pxl.collectChildren(this);
    this._isOrderDirty = false;
    this._leftCount = 0;
  }

  // Taking each child out of the list at once would move all behind it: a time that grows with the square of their number.
  // Collected already here when half of it has left, because a stage out of view has no update
  unregisterChild() {
    this._isOrderDirty = true;
    if (++this._leftCount * 2 > this.childList.length) this.collectChildren();
    this.invalidate();
  }

  // Called by the layer itself and by everything inside it
  invalidate() {
    this.isDirty = true;
    // A hidden layer renders once more to clear its canvas, then stays idle
    if (this.isHidden() && this._isCanvasEmpty) return;
    this.stage?.requestRender();
  }

  // alpha, blend and filter are CSS on the canvas: render() writes the new CSS and keeps the pixels (the CSS-only
  // path), whether they are animated or set from outside (a property, setAttribute(), a ref). maxfps changes when the
  // layer draws, not what.
  affectsPixels(key) {
    return key !== 'alpha' && key !== 'blend' && key !== 'filter' && key !== 'maxfps';
  }

  compositingChanged() {
    this._isCompositingDirty = true;
    this.stage?.requestRender();
  }

  // Called by every animated element inside while it is evaluated (PxlNode.evaluateAnimations()), the layer included
  markAnimated() {
    this._animatedFrame = pxl._frame;
  }

  // A reactive visible showed the layer or something inside. After the walk (part 3) it was skipped in this frame, so the
  // layer counts as not updated and render() updates it first; what was evaluated already is skipped.
  contentShown() {
    this._updatedFrame = -1;
  }

  // An element inside became animated without a change to draw (a hidden shape, a variable): the stage walks the
  // layer in the next frame, whose update then finds it animated
  wake() {
    this.hasAnimatedContent = true;
    this.stage?.requestRender();
  }

  // The cursor over this layer's canvas (InteractionEngine.updateCursor()). On the canvas in the shadow root, so
  // the page's and frameworks' styles on the layer and stage are never overwritten; '' removes it.
  setCursor(cursor) {
    this._canvas.style.cursor = cursor;
  }

  // Called by the stage on every resize (also when the window moves to a screen with another pixel ratio), with the
  // canvas size in device pixels and the device pixels per CSS pixel. One scale for both axes: the height may then
  // differ from the box by less than a device pixel at the bottom, which only moves drawing, never stretches the canvas.
  // Setting the canvas size resets the context, so the scale is applied again.
  resize(deviceWidth, deviceHeight, dpr) {
    this.dpr = dpr;
    this._canvas.width = deviceWidth;
    this._canvas.height = deviceHeight;
    this._ctx.scale(dpr, dpr);
    this._isWindowForced = true; // the canvas is empty now: drawn at once, also with maxfps
    this.invalidate();
  }

  // --- Position on the Page ---

  // Bounds in stage units as a box on the page, like getBoundingClientRect(). The canvas's own box brings scrolling,
  // borders and CSS transforms of the page (a rotated stage: only roughly, its box is larger than the canvas).
  toPageRect(bounds) {
    const canvas = this._canvas, rect = canvas.getBoundingClientRect(), k = this.stage.unit * this.dpr;
    const kx = k * rect.width / canvas.width, ky = k * rect.height / canvas.height;
    return new DOMRect(rect.left + bounds[0] * kx, rect.top + bounds[1] * ky,
                       (bounds[2] - bounds[0]) * kx, (bounds[3] - bounds[1]) * ky);
  }

  // Shape.prepare() outside a draw (a text lays out, so its box is current); false: nothing to draw. On the layer's
  // own canvas, because direction: inherit measures with the canvas's direction. Most shapes have nothing to prepare
  // and skip save() / restore().
  prepareShape(shape) {
    if (shape.prepare === pxl.EffectNode.prototype.prepare) return true;
    this._ctx.save();
    try {
      return shape.prepare(this._ctx);
    } finally {
      this._ctx.restore();
    }
  }

  // The stage's time was set: the layer updates and draws in this frame, whatever its window, and also on a paused
  // stage, which otherwise visits only layers that changed
  forceDraw() {
    this._isWindowForced = true;
    this.isDirty = true;
  }

  // --- maxfps ---

  // Whether the layer may update and draw in this frame. Decided once per frame: the stage asks in part 2 of the update
  // phase (for the layers it visits) and in the draw phase (needsRender()), and a reader in part 3 that makes a skipped
  // layer dirty must not make it draw outside its window. Asked only for a layer that has work, so the window advances
  // only in frames in which the layer works. Design: design/done/2026-11-12_layer_throttling_plan.md §3.
  isInWindow(t) {
    if (this._windowFrame === pxl._frame) return this._isWindowOpen;
    this._windowFrame = pxl._frame;
    const maxfps = this.values.maxfps;
    this._isWindowOpen = true;
    // A paused stage's clock stands still, so the next window would never come: a change draws at once
    if (!pxl.isFrameLimit(maxfps) || this.stage.values.paused) return true;

    // The next window is one interval of the current maxfps after the last one, so a changed or animated maxfps takes
    // effect at once (from 1 to 60: the next frame). Frames rendered by hand may go back in time.
    const interval = 1 / maxfps;
    if (this._lastWindow > t) this._lastWindow = t;
    const next = this._lastWindow + interval;
    if (!this._isWindowForced && t < next - pxl.WINDOW_TOLERANCE) {
      this._isWindowOpen = false;
      return false;
    }
    this._isWindowForced = false;
    // From the last window, not from t: t comes in screen frames, so 30 on a 60 Hz screen stays 30. After a pause longer
    // than one interval (an idle layer, a stage out of view), from t, so the next window isn't open at once again.
    this._lastWindow = t - next > interval ? t : next;
    return true;
  }

  // When this layer needs the next frame (Stage.nextFrameTime()): Infinity when it has nothing to do, its next window
  // while it is throttled, otherwise t. On a paused stage only a change is something to do, and it draws at once.
  nextFrameTime(t) {
    const hasChange = this.isDirty || this._isCompositingDirty;
    if (this.stage.values.paused) return hasChange ? t : Infinity;
    if (!this.hasAnimatedContent && !hasChange) return Infinity;
    const maxfps = this.values.maxfps;
    if (this._isWindowForced || !pxl.isFrameLimit(maxfps)) return t;
    return this._lastWindow + 1 / maxfps;
  }

  // --- Monitor ---

  // Adds the time since start (a performance.now(); -1: not timed) to this frame's work
  addWork(start) {
    if (start < 0) return;
    const ms = performance.now() - start;
    if (this._workFrame !== pxl._frame) {
      this._workFrame = pxl._frame;
      this._frameWork = 0;
      this._perfWorkFrames++;
    }
    this._frameWork += ms;
    this._perfWork += ms;
    if (this._frameWork > this._perfWorkMax) this._perfWorkMax = this._frameWork;
  }

  // Called by the stage at the start of its first frame after a publish: a layer that is neither animated nor dirty
  // can draw in that frame only because of the published values (a monitor display in it). That draw doesn't count,
  // or an idle display would count its own redraw and show 1, 1, 0 for ever.
  beginFrameAfterPublish() {
    if (!this.hasAnimatedContent && !this.isDirty) this._uncountedFrame = pxl._frame;
  }

  // Called once per second by Stage.publishMetrics(). Published only while someone reads the layer; the counters start
  // anew either way, so a display added later shows 0 for its first second.
  publishMetrics(seconds) {
    if (pxl.isRead(this)) {
      const values = this.values;
      const frames = this._perfWorkFrames;
      values.fps = seconds > 0 ? Math.round(this._perfDraws / seconds) : 0;
      values.renderAvg = frames > 0 ? pxl.roundMs(this._perfWork / frames) : 0;
      values.renderMax = pxl.roundMs(this._perfWorkMax);
      values.load = seconds > 0 ? Math.round(this._perfWork / (seconds * 10)) : 0; // % of the elapsed ms
      pxl.markChanged(this);
    }
    this._perfDraws = 0;
    this._perfWorkFrames = 0;
    this._perfWork = 0;
    this._perfWorkMax = 0;
  }

  // Update phase: evaluates the layer and its children. A value that changes the pixels makes the layer dirty
  // (evaluateAnimations()); every animated element marks it, so the stage keeps it in the next frame.
  update(t) {
    const start = pxl.isRead(this) ? performance.now() : -1; // the monitor times a layer only while it is read
    this._updatedFrame = pxl._frame;
    if (this._isOrderDirty) this.collectChildren();

    // A failing expression skips the layer with its children for this frame; it keeps its previous pixels and
    // stays dirty, so the stage tries again in the next frame
    try {
      if (!this.isResting()) this.evaluateAnimations(t);
    } catch (error) {
      this._failedFrame = pxl._frame;
      this.reportError(error);
    }

    // A hidden layer doesn't evaluate its children: their values that follow t stay as they are until it is shown
    if (this._failedFrame !== pxl._frame && !this.isHidden()) {
      for (let i = 0; i < this.childList.length; i++) {
        this.childList[i].update(t);
      }
    }
    this.hasAnimatedContent = this._animatedFrame === pxl._frame;
    this.addWork(start);
  }

  // Draw in this frame: pixels out of date (also by a reader evaluated after this layer's update, in part 3 of the
  // update phase: its values are already set) or new compositing CSS to write, and the layer's window is open
  needsRender(t) {
    return (this.isDirty || this._isCompositingDirty) && this.isInWindow(t);
  }

  // Adds the isolated shapes and groups of the layer to the list, in drawing order (pxl.Isolation)
  collectIsolated(list) {
    for (let i = 0; i < this.childList.length; i++) this.childList[i].collectIsolated(list);
  }

  // Draw phase. Returns whether the draw counts for the monitor's fps.
  render(u, t) {
    // Dirty without an update in this frame: a reader evaluated after the walk (part 3) changed the layer, which the
    // walk didn't visit because nothing in it was animated, or showed something in it or the layer (contentShown()).
    // The values with t inside were skipped: the update runs now, so they draw current and keep the frames coming.
    // Values others read are current already (part 1), so evaluating late changes nothing another element sees.
    if (this.isDirty && this._updatedFrame !== pxl._frame && this._failedFrame !== pxl._frame) this.update(t);
    if (this._failedFrame === pxl._frame) return false;
    const start = pxl.isRead(this) ? performance.now() : -1;
    this.drawCanvas(u);
    this.addWork(start);
    if (this._uncountedFrame === pxl._frame) return false;
    this._perfDraws++;
    return true;
  }

  // The compositing CSS, then the pixels if they are out of date. Each style is cleared before it is set: the browser
  // ignores an invalid value, which would leave the last valid one instead of the default.
  drawCanvas(u) {
    const { alpha, blend, filter } = this.values;

    if (this._lastAlpha !== alpha) {
      this._canvas.style.opacity = '';
      this._canvas.style.opacity = alpha;
      this._lastAlpha = alpha;
    }

    const cssBlend = blend === 'source-over' ? 'normal' : (blend === 'lighter' ? 'plus-lighter' : blend);
    if (this._lastBlend !== cssBlend) {
      this._canvas.style.mixBlendMode = '';
      this._canvas.style.mixBlendMode = cssBlend;
      this._lastBlend = cssBlend;
    }

    const filterStr = filter === 'none' ? 'none' : this.resolveFilter(filter, u);
    if (this._lastAppliedFilter !== filterStr) {
      this._canvas.style.filter = '';
      this._canvas.style.filter = filterStr;
      this._lastAppliedFilter = filterStr;
    }
    this._isCompositingDirty = false;

    // CSS-only path: only compositing changed (or nothing), so the pixels stay the same
    if (!this.isDirty) return;
    this.isDirty = false;

    const ctx = this._ctx;
    ctx.clearRect(0, 0, this._canvas.width / this.dpr, this._canvas.height / this.dpr);

    // HTML placed in the layer goes with it
    const isHidden = this.isHidden();
    if (isHidden !== this._isSlotHidden) {
      this._isSlotHidden = isHidden;
      this._slot.style.display = isHidden ? 'none' : '';
    }

    if (isHidden || !pxl.isPlaced(this.values)) {
      this._isCanvasEmpty = true;
      return;
    }

    this._isCanvasEmpty = false;

    // Everything inside draws in logical units: the one scale by u for the whole layer
    // (design/done/2026-11-20_custom_shapes_plan.md §5.3, phase 2). u goes on for shadows and filters only.
    pxl.isolation.startLayer(this._canvas);
    ctx.save();
    ctx.scale(u, u);
    if (pxl.hasTransform(this.values)) pxl.applyTransformState(ctx, this.values);
    for (let i = 0; i < this.childList.length; i++) {
      this.childList[i].render(ctx, u);
    }
    ctx.restore();
  }
};
customElements.define('pxl-layer', pxl.Layer);