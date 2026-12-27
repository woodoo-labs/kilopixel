// Left, top, right, bottom in device pixels: pxl.Group.measureDeviceBox() collects what is drawn inside the group
pxl._groupBox = new Float64Array(4);

// What shapes and groups have in common: the effects (pxl.EFFECT_DEFAULTS) and where on the canvas they paint, hover and
// press, and the pxl-on-* handlers. A layer's effects are CSS on its canvas instead.
pxl.EffectNode = class EffectNode extends pxl.PxlNode {
  // The pxl-on-* handlers are attributes without a value, so they aren't in defaults
  static get observedAttributes() {
    return [...super.observedAttributes, ...Object.keys(pxl.HANDLER_EVENTS)];
  }

  constructor() {
    super();
    // Runtime state written by the interaction engine, read as ref.<id>.isHovered: values, but not attributes. On a
    // group, true while a shape inside is hovered or pressed, like :hover on a parent.
    this.values.isHovered = false;
    this.values.isPressed = false;

    // pxl-on-* listeners by DOM event type (PxlNode.setHandler()); on a group, events from the shapes inside bubble up
    // to them
    this.handlers = pxl.createHandlers();

    // Where an isolated shape or group is on the scratch canvas and on its layer (isolation.js, created on first use)
    this.scratchPlace = null;

    // The reach of the filter in device pixels, cached per scaled filter string (reachOfFilter())
    this._reachFilter = 'none';
    this._reach = 0;
  }

  // A shape's own box, the box around the visible shapes inside a group (PxlNode.pageRect())
  getBoundingClientRect() {
    return this.pageRect();
  }

  // --- Isolated Compositing ---
  // "Plan" in these comments: design/done/2026-11-01_isolated_shape_compositing_plan.md

  // State that acts on the whole shape or group. alpha is left out: on a shape, fades are common and isolating them
  // costs a frame time the per-call result hardly shows (plan §6.1).
  hasCompositingState() {
    const { mask, blend, filter } = this.values;
    return mask !== 'none' || blend !== 'source-over' || filter !== 'none' || this.hasShadow();
  }

  hasShadow() {
    const shadowcolor = this.values.shadowcolor;
    return !!shadowcolor && shadowcolor !== 'none' && shadowcolor !== 'transparent';
  }

  // Runs before an isolated shape's box is computed (Layer.prepareShape()); false means there is nothing to draw. Text
  // lays out here, so its box (measured in draw() otherwise) is current.
  prepare(ctx) {
    return true;
  }

  // Clamps pxl._deviceBox to the canvas and as much around it as the effects reach: what is outside the canvas can
  // still paint into it. All of that when the box isn't known before drawing. False: empty, NaN or too far off the canvas.
  clampDeviceBox(k, canvas, isKnown) {
    const d = pxl._deviceBox, w = canvas.width, h = canvas.height;
    if (!isKnown) {
      d[0] = d[1] = -Infinity;
      d[2] = d[3] = Infinity;
    }

    // Half a canvas when the filter's reach isn't known. A box larger than two canvases gets at most half a canvas on
    // each side, or the scratch canvas would grow with the reach.
    const filterReach = this.reachOfFilter(k);
    const reach = (filterReach < 0 ? Math.max(w, h) >> 1 : filterReach) + this.reachOfShadow(k) + this.reachOfGroups(k, canvas);
    const rx = d[2] - d[0] > 2 * w ? Math.min(reach, w >> 1) : reach;
    const ry = d[3] - d[1] > 2 * h ? Math.min(reach, h >> 1) : reach;
    d[0] = Math.max(-rx, d[0]);
    d[1] = Math.max(-ry, d[1]);
    d[2] = Math.min(w + rx, d[2]);
    d[3] = Math.min(h + ry, d[3]);
    return d[2] > d[0] && d[3] > d[1];
  }

  // Writes the part that is copied onto the layer into pxl._copyBox: pxl._deviceBox with room for what the shadow paints
  // inside the canvas. Safari cuts a shadow off where the copied part ends. With a mask that erases, Safari also leaves
  // out the shadow of what lies outside the canvas, unless the part is larger than the canvas. A shape far outside that shows only
  // its shadow gets no room if the part would be larger than two canvases, or the scratch canvas would grow with the
  // distance. Also writes pxl._shadowReach.
  measureCopyBox(k, canvas) {
    const d = pxl._deviceBox, c = pxl._copyBox, reach = pxl._shadowReach;
    c.set(d);
    reach.fill(0);
    if (!this.hasShadow()) return;
    const { mask, shadowblur, shadowx, shadowy } = this.values, blur = Math.max(shadowblur, 0) * 1.5 * k + 2;
    const outer = this.reachOfGroups(k, canvas), w = canvas.width, h = canvas.height;
    // What is on the left reaches into the part with a shadow that falls to the right. NaN and infinite values, which the
    // canvas ignores, become 0 and a limit that doesn't matter.
    reach[0] = Math.min(Math.max(blur + shadowx * k, 0), 1e5) || 0;
    reach[1] = Math.min(Math.max(blur + shadowy * k, 0), 1e5) || 0;
    reach[2] = Math.min(Math.max(blur - shadowx * k, 0), 1e5) || 0;
    reach[3] = Math.min(Math.max(blur - shadowy * k, 0), 1e5) || 0;
    if (pxl.ERASING_MASKS.has(mask)) {
      c[0] = Math.min(d[0], -1);
      c[1] = Math.min(d[1], -1);
      c[2] = Math.max(d[2], w + 1);
      c[3] = Math.max(d[3], h + 1);
      return;
    }
    const left = Math.min(d[0], Math.max(-outer, Math.floor(d[0] + shadowx * k - blur)));
    const top = Math.min(d[1], Math.max(-outer, Math.floor(d[1] + shadowy * k - blur)));
    const right = Math.max(d[2], Math.min(w + outer, Math.ceil(d[2] + shadowx * k + blur)));
    const bottom = Math.max(d[3], Math.min(h + outer, Math.ceil(d[3] + shadowy * k + blur)));
    const maxWidth = Math.max(2 * w, d[2] - d[0]), maxHeight = Math.max(2 * h, d[3] - d[1]);
    if (!(right - left <= maxWidth && bottom - top <= maxHeight)) return; // also with a value that is NaN
    c[0] = left;
    c[1] = top;
    c[2] = right;
    c[3] = bottom;
  }

  // Device pixels the filter paints beyond the shape or group; -1: not known
  reachOfFilter(k) {
    const filter = this.resolveFilter(this.values.filter, k);
    if (this._reachFilter !== filter) {
      this._reachFilter = filter;
      const reach = pxl.filterReach(filter);
      this._reach = reach < 0 ? -1 : Math.ceil(reach) + 2;
    }
    return this._reach;
  }

  // The same for the shadow, whose blur reaches one and a half times its value. With a value the canvas ignores (NaN,
  // infinite) no limit that matters.
  reachOfShadow(k) {
    if (!this.hasShadow()) return 0;
    const { shadowblur, shadowx, shadowy } = this.values;
    const reach = (Math.max(Math.abs(shadowx), Math.abs(shadowy)) + Math.max(shadowblur, 0) * 1.5) * k;
    return reach < 1e5 ? Math.ceil(reach) + 2 : 1e5;
  }

  // The same for the effects of all groups around it: they can bring in what lies outside the canvas
  reachOfGroups(k, canvas) {
    let reach = 0;
    for (let p = this.parentContainer; p !== this.parentLayer; p = p.parentContainer) {
      const filterReach = p.reachOfFilter(k);
      reach += (filterReach < 0 ? Math.max(canvas.width, canvas.height) >> 1 : filterReach) + p.reachOfShadow(k);
    }
    return reach;
  }

  // The browser filters the whole layer for each shape, unless a clip limits it: how far around the box the clip leaves
  // the filter room. -1: no clip, because the reach isn't known or a mask changes pixels outside the shape. A shadow
  // alone needs none: the browser limits it to the shape by itself. Neither does a canvas that ignores filters, and Safari
  // would draw a translucent picture with a shadow opaque behind this clip.
  clipReach(ctx, k) {
    const { filter, mask } = this.values;
    if (filter === 'none' || pxl.ERASING_MASKS.has(mask) || !pxl.hasCanvasFilter(ctx)) return -1;
    const reach = this.reachOfFilter(k);
    return reach < 0 ? -1 : reach + this.reachOfShadow(k);
  }
};
