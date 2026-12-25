// =========================================================================
// Arrowhead Geometry (design/done/2026-10-14_unified_arrowhead_geometry_plan.md)
// =========================================================================
pxl.ARROW_COS30 = Math.cos(Math.PI / 6); // arrowhead half-angle is 30°
pxl.ARROW_SIN30 = 0.5;
pxl.ARROW_K_DEPTH = 0.6;                 // min shaft depth inside a filled head, as fraction of head length

// Side length of an arrowhead in logical units for an arrowstart / arrowend value: 'auto' is 3.6 × strokewidth;
// 0 (also for a negative or invalid value) means no arrowhead
pxl.arrowSize = function(value, strokewidth) {
  const size = value === 'auto' ? strokewidth * 3.6 : value;
  return size > 0 ? size : 0;
};

// Per-arrow-end record, allocated once per shape and reused every frame. All fields start as doubles
// so V8 keeps one stable hidden class for every arrow shape.
pxl.createArrowRecord = function() {
  return { size: NaN, len: NaN, tipAdvance: NaN, inset: NaN, tipX: NaN, tipY: NaN, dirX: NaN, dirY: NaN };
};

// =========================================================================
// Line Dash
// =========================================================================
pxl._emptyDash = [];

// Solid line: null (default), 'none' or 0
pxl.hasLineDash = function(linedash) {
  return !!linedash && linedash !== 'none' && linedash !== '0';
};

// =========================================================================
// pxl.Shape
// =========================================================================
pxl.Shape = class Shape extends pxl.PxlNode {
  // The pxl-on-* handlers are attributes without a value, so they aren't in defaults
  static get observedAttributes() {
    return [...super.observedAttributes, ...Object.keys(pxl.HANDLER_EVENTS)];
  }

  static defaults = {
    ...pxl.TRANSFORM_DEFAULTS,
    fill: null, stroke: null, strokewidth: 1, linecap: 'butt', linejoin: 'miter', miterlimit: 10, linedash: null, dashoffset: 0,
    alpha: 1, blend: 'source-over', mask: 'none', filter: 'none', shadowcolor: null, shadowblur: 0, shadowx: 0, shadowy: 0, hidden: false
  };

  constructor() {
    super();
    // Runtime state written by the interaction engine, read as ref.<id>.isHovered: values, but not attributes
    this.values.isHovered = false;
    this.values.isPressed = false;

    // Where an isolated shape is on the scratch canvas and on its layer (isolation.js, created on first use)
    this.scratchPlace = null;

    // The reach of the filter in device pixels, cached per scaled filter string (reachOfFilter())
    this._reachFilter = 'none';
    this._reach = 0;

    // Reused by getBoundingBox() every frame
    this.boundingBox = { left: 0, right: 0, top: 0, bottom: 0 };

    // The CanvasGradients of the fill ([0]) and the stroke ([1]), each reused while nothing changed (createGradient())
    this._gradients = [new pxl.GradientSlot(false), new pxl.GradientSlot(true)];

    // A dash written as one number, as the array setLineDash() needs (applyLineDash())
    this._singleDash = [0];

    // pxl-on-* listeners by DOM event type (PxlNode.setHandler())
    this.handlers = pxl.createHandlers();
  }

  // Update phase
  update(t) {
    if (this.isResting()) return;
    try {
      this.evaluateAnimations(t);
    } catch (error) {
      this._failedFrame = pxl._frame;
      this.reportError(error);
    }
  }

  // Draw phase. Every shape draws in its own canvas state: whatever it changes or throws, the next shape starts clean.
  // draw() works in logical units (design/done/2026-11-20_custom_shapes_plan.md §5.3): the layer has scaled the
  // context by u, so every length is written as the attribute gives it. u is only passed on for what ignores the
  // transform: shadows and canvas filters (applyEffectState()). draw() gets no time: time-dependent values are
  // evaluated in update(), so the hit test sees what is drawn.
  render(ctx, u) {
    if (!this.isDrawn()) return;
    if (this.needsIsolation()) {
      pxl.isolation.render(this, ctx, u);
      return;
    }
    ctx.save();
    try {
      pxl.applyContextState(ctx, u, this.values, this);
      this.draw(ctx);
    } catch (error) {
      this.reportError(error);
    } finally {
      ctx.restore();
    }
  }

  // --- Isolated Compositing ---
  // Which shapes are drawn on the scratch canvas first, and what isolation.js needs to know about them.
  // "Plan" in these comments: design/done/2026-11-01_isolated_shape_compositing_plan.md

  // State that acts on the whole shape. alpha is left out: fades are common and isolating them costs a frame time
  // the per-call result hardly shows (plan §6.1).
  hasCompositingState() {
    const { mask, blend, filter } = this.values;
    return mask !== 'none' || blend !== 'source-over' || filter !== 'none' || this.hasShadow();
  }

  hasShadow() {
    const shadowcolor = this.values.shadowcolor;
    return !!shadowcolor && shadowcolor !== 'none' && shadowcolor !== 'transparent';
  }

  // alpha is the exception for arrows: a head is filled over the end of its shaft (so no seam shows between them),
  // and a translucent arrow would show that overlap darker (design/done/2026-11-16_negative_sweep_arrowheads_plan.md
  // §2.2). alpha is read first, so an opaque shape pays one comparison.
  // A filter is the other one: also a shape that draws once goes over the scratch canvas, where it can share the filter
  // with others. Not with a mask that erases around the shape, which leaves nothing to clip or share.
  needsIsolation() {
    const alpha = this.values.alpha;
    if (alpha < 1 && alpha > 0 && this.hasArrowheads()) return true;
    if (!this.hasCompositingState()) return false;
    const { filter, mask } = this.values;
    return this.drawsMoreThanOnce() || (filter !== 'none' && this.hasBoxBeforeDraw() && !pxl.ERASING_MASKS.has(mask));
  }

  // The built-in shapes answer from the values they draw with. A custom shape's draw() is unknown, so it counts as
  // drawing more than once; one that draws once can override this or needsIsolation() (plan §3.5).
  drawsMoreThanOnce() {
    return true;
  }

  // The rule of the path shapes: a fill and a stroke, or arrowheads (one more call in drawArrows())
  fillsAndStrokesOrHasArrows() {
    return (this.hasFill() && this.isStroked()) || this.hasArrowheads();
  }

  // Only lines, polylines, circles and ellipses have arrowstart. From the sizes as written, not from what a frame
  // resolves, so isolation doesn't switch between frames. Shapes that can close (a pie, chord, ring, closed polyline)
  // add the rule their draw() uses: they draw no heads then.
  hasArrowheads() {
    const { arrowstart, arrowend, strokewidth } = this.values;
    return arrowstart !== undefined && this.isStroked() &&
           (pxl.arrowSize(arrowstart, strokewidth) > 0 || pxl.arrowSize(arrowend, strokewidth) > 0);
  }

  // Adds itself to the layer's isolated shapes, in drawing order (pxl.Isolation)
  collectIsolated(list) {
    if (this.isDrawn() && this.needsIsolation()) list.push(this);
  }

  // Writes the shape's box in device pixels into pxl._deviceBox: the hit box, padded like for hit testing, through the
  // global matrix: the four corners unrolled (no allocation), rounded outwards with one more device pixel for
  // antialiasing. Clamped to the canvas and as much around it as the shadow and the filter reach: what is outside
  // the canvas can still paint into it. False: empty, NaN or too far off the canvas.
  measureDeviceBox(k, canvas) {
    const d = pxl._deviceBox, w = canvas.width, h = canvas.height;
    if (!this.hasBoxBeforeDraw()) {
      d[0] = d[1] = 0;
      d[2] = w;
      d[3] = h;
      return true;
    }
    const m = this.getGlobalMatrix(), box = this.getHitBox(), pad = this.hitPadding();
    const l = box.left - pad, r = box.right + pad, t = box.top - pad, b = box.bottom + pad;
    const xl = m[0] * l, xr = m[0] * r, xt = m[2] * t + m[4], xb = m[2] * b + m[4];
    const yl = m[1] * l, yr = m[1] * r, yt = m[3] * t + m[5], yb = m[3] * b + m[5];
    const left = Math.floor(Math.min(xl + xt, xr + xt, xl + xb, xr + xb) * k) - 1;
    const right = Math.ceil(Math.max(xl + xt, xr + xt, xl + xb, xr + xb) * k) + 1;
    const top = Math.floor(Math.min(yl + yt, yr + yt, yl + yb, yr + yb) * k) - 1;
    const bottom = Math.ceil(Math.max(yl + yt, yr + yt, yl + yb, yr + yb) * k) + 1;

    // Half a canvas when the filter's reach isn't known. A box larger than two canvases gets at most half a canvas on
    // each side, or the scratch canvas would grow with the reach.
    const filterReach = this.reachOfFilter(k);
    const reach = (filterReach < 0 ? Math.max(w, h) >> 1 : filterReach) + this.reachOfShadow(k);
    const rx = right - left > 2 * w ? Math.min(reach, w >> 1) : reach;
    const ry = bottom - top > 2 * h ? Math.min(reach, h >> 1) : reach;
    d[0] = Math.max(-rx, left);
    d[1] = Math.max(-ry, top);
    d[2] = Math.min(w + rx, right);
    d[3] = Math.min(h + ry, bottom);
    return d[2] > d[0] && d[3] > d[1];
  }

  // Writes the part that is copied onto the layer into pxl._copyBox: pxl._deviceBox with room around it, for a shared
  // effect on all sides (margin), otherwise for what the shape's shadow paints inside the canvas. Safari cuts a shadow
  // off where the copied part ends. A shape far outside that shows only its shadow gets no room if the part would be
  // larger than two canvases, or the scratch canvas would grow with the distance.
  measureCopyBox(k, canvas, margin) {
    const d = pxl._deviceBox, c = pxl._copyBox;
    c[0] = d[0] - margin;
    c[1] = d[1] - margin;
    c[2] = d[2] + margin;
    c[3] = d[3] + margin;
    if (margin > 0 || !this.hasShadow()) return;
    const { shadowblur, shadowx, shadowy } = this.values, blur = Math.max(shadowblur, 0) * 1.5 * k + 2;
    const left = Math.min(d[0], Math.max(0, Math.floor(d[0] + shadowx * k - blur)));
    const top = Math.min(d[1], Math.max(0, Math.floor(d[1] + shadowy * k - blur)));
    const right = Math.max(d[2], Math.min(canvas.width, Math.ceil(d[2] + shadowx * k + blur)));
    const bottom = Math.max(d[3], Math.min(canvas.height, Math.ceil(d[3] + shadowy * k + blur)));
    const maxWidth = Math.max(2 * canvas.width, d[2] - d[0]), maxHeight = Math.max(2 * canvas.height, d[3] - d[1]);
    if (!(right - left <= maxWidth && bottom - top <= maxHeight)) return; // also with a value that is NaN
    c[0] = left;
    c[1] = top;
    c[2] = right;
    c[3] = bottom;
  }

  // Device pixels the filter paints beyond the shape; -1: not known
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

  // How far around the box a clip leaves the filter room; -1: no clip, because its reach isn't known or a mask changes
  // pixels outside the shape. A shadow alone needs none: the browser limits it to the shape by itself.
  clipReach(k) {
    const { filter, mask } = this.values;
    if (filter === 'none' || pxl.ERASING_MASKS.has(mask)) return -1;
    const reach = this.reachOfFilter(k);
    return reach < 0 ? -1 : reach + this.reachOfShadow(k);
  }

  // The room a shared effect needs around this shape; -1: it can't be shared. alpha comes before the filter, and a
  // shadow is laid down before its shape: with blend or a mask, that isn't the same as laying down both as one picture.
  sharedReach(k) {
    const { filter, alpha, blend, mask } = this.values, hasShadow = this.hasShadow();
    if ((filter === 'none' && !hasShadow) || !this.hasBoxBeforeDraw()) return -1;
    if (alpha !== 1 || (hasShadow && (blend !== 'source-over' || mask !== 'none'))) return -1;
    const reach = this.reachOfFilter(k);
    return reach < 0 ? -1 : reach + this.reachOfShadow(k);
  }

  sharesEffect(other, k) {
    const a = this.values, b = other.values;
    return a.shadowcolor === b.shadowcolor && a.shadowblur === b.shadowblur &&
           a.shadowx === b.shadowx && a.shadowy === b.shadowy &&
           this.resolveFilter(a.filter, k) === other.resolveFilter(b.filter, k) &&
           this.sharedReach(k) >= 0 && other.sharedReach(k) >= 0;
  }

  // Runs before an isolated shape's box is computed (Layer.prepareShape()); false means there is nothing to draw. Text
  // lays out here, so its box (measured in draw() otherwise) is current.
  prepare(ctx) {
    return true;
  }

  // Whether the box is known before drawing. Not for a shape without its own getBoundingBox() (it gets the whole
  // area, as its hit test does) and not for the grid, whose box is the visible area, computed in draw().
  hasBoxBeforeDraw() {
    return !this.needsExactHitTest();
  }

  // Custom shapes override this (gradients are sized to it); without it, gradients collapse to a point and hit
  // testing skips its box check. pxl.defineShape() warns once for such a class.
  getBoundingBox() {
    return this.setBoundingBox(0, 0, 0, 0);
  }

  // Writes the box (in the shape's own units, without the stroke) and returns it: no allocation per frame
  setBoundingBox(left, top, right, bottom) {
    const box = this.boundingBox;
    box.left = left;
    box.top = top;
    box.right = right;
    box.bottom = bottom;
    return box;
  }

  // --- Position on the Page ---

  getBoundingClientRect() {
    return this.pageRect();
  }

  // The box of the path with half the stroke around it, through the global matrix: from its center and half sizes, so
  // no corners are needed. abs also covers a rect with a negative w or h. No box: a hidden shape, one without its own
  // getBoundingBox(), the grid (it has no edge), a text without content, a value that isn't a finite number.
  extendBounds(bounds) {
    if (this.values.hidden || !this.hasBoxBeforeDraw() || !this.parentLayer.prepareShape(this)) return;
    const box = this.getHitBox(), m = this.getGlobalMatrix();
    const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
    let hx = Math.abs(box.right - box.left) / 2, hy = Math.abs(box.bottom - box.top) / 2;
    // A path without any size (r="0", a polyline without points) paints no stroke: a point at its place
    if (hx + hy > 0 && this.isStroked()) {
      hx += this.values.strokewidth / 2;
      hy += this.values.strokewidth / 2;
    }
    const x = m[0] * cx + m[2] * cy + m[4], ex = Math.abs(m[0]) * hx + Math.abs(m[2]) * hy;
    const y = m[1] * cx + m[3] * cy + m[5], ey = Math.abs(m[1]) * hx + Math.abs(m[3]) * hy;
    if (!Number.isFinite(x + y + ex + ey)) return;
    bounds[0] = Math.min(bounds[0], x - ex);
    bounds[1] = Math.min(bounds[1], y - ey);
    bounds[2] = Math.max(bounds[2], x + ex);
    bounds[3] = Math.max(bounds[3], y + ey);
  }

  // --- Hit Testing ---
  // (design/done/2026-10-30_framework_compatibility_plan.md §23, E5)

  // Quick test before the exact one: is the point (x, y) in stage units inside the box of what this shape paints?
  // The box is read in every test: a cached box would miss setAttribute('r', …) on a static shape, which doesn't
  // change the matrix. min / max because a rect with a negative w or h is drawn mirrored.
  mayContainPoint(x, y) {
    if (this.needsExactHitTest()) return true;
    const m = this.getInverseGlobalMatrix();
    const lx = m[0] * x + m[2] * y + m[4];
    const ly = m[1] * x + m[3] * y + m[5];
    const box = this.getHitBox();
    const pad = this.hitPadding();
    return lx >= Math.min(box.left, box.right) - pad && lx <= Math.max(box.left, box.right) + pad &&
           ly >= Math.min(box.top, box.bottom) - pad && ly <= Math.max(box.top, box.bottom) + pad;
  }

  // The box that contains the shape's path, in its own units. Usually the bounding box; a shape whose path can leave
  // its bounding box (a smooth polyline's curve) returns a larger one. A NaN box rules the shape out.
  getHitBox() {
    return this.getBoundingBox();
  }

  // A custom shape without its own getBoundingBox() always gets the exact test (the base method returns an empty box
  // silently; pxl.defineShape() warns once for such a class)
  needsExactHitTest() {
    return this.getBoundingBox === pxl.Shape.prototype.getBoundingBox;
  }

  // How far the paint can reach beyond the path's box: half the stroke, a miter join up to miterlimit × half the
  // stroke, the corner of a square cap, arrowheads (only lines, polylines, circles and ellipses have arrowstart)
  hitPadding() {
    if (!this.isStroked()) return 0;
    const { strokewidth, linejoin, miterlimit, linecap, arrowstart, arrowend } = this.values;
    let pad = strokewidth / 2 * (linejoin === 'miter' ? Math.max(1, miterlimit) : 1);
    if (linecap === 'square') pad = Math.max(pad, strokewidth * Math.SQRT1_2);
    if (arrowstart !== undefined) pad += Math.max(pxl.arrowSize(arrowstart, strokewidth), pxl.arrowSize(arrowend, strokewidth));
    return pad;
  }

  // The fill or stroke as a canvas style, for a shape that paints with it in its own way (fillText(), a second
  // path): a color string as it is, a gradient built in the shape's box, null when it isn't set
  paint(ctx, which) {
    return which === 'stroke' ? this.createGradient(ctx, this.values.stroke, 1) : this.createGradient(ctx, this.values.fill, 0);
  }

  // A gradient descriptor becomes a CanvasGradient in the shape's box, through the fill's or the stroke's
  // pxl.GradientSlot; anything else is returned as it is: a color, or null for a fill or stroke that isn't set
  // (paint() is called by custom shapes without hasFill() first; typeof null is 'object'). The test for a descriptor
  // comes first: almost every fill and stroke is a color.
  createGradient(ctx, styleValue, slot) {
    if (styleValue === null || typeof styleValue !== 'object' || !styleValue.isGradient) {
      return styleValue;
    }
    return this._gradients[slot].resolve(ctx, styleValue, this.getBoundingBox(), this.values.strokewidth);
  }

  // Sets all stroke-related context state (style, width, caps, joins, dash).
  // Shared by path-based shapes (via applyStyle) and non-path shapes like Text (strokeText). startTrim: applyLineDash().
  applyStrokeState(ctx, startTrim = 0) {
    const { stroke, strokewidth, linecap, linejoin, miterlimit } = this.values;

    ctx.strokeStyle = this.createGradient(ctx, stroke, 1);

    ctx.lineWidth = strokewidth;
    ctx.lineCap = linecap;
    ctx.lineJoin = linejoin;
    ctx.miterLimit = miterlimit;

    this.applyLineDash(ctx, startTrim);
  }

  // The dash pattern as written (setLineDash() copies it): an array, or one number for equal dashes and gaps. Any
  // other value (a string that isn't a pattern) draws solid. startTrim is the length a start arrowhead cut off the
  // path: added to dashoffset, the dashes lie where they lie on the path without the head.
  applyLineDash(ctx, startTrim = 0) {
    const { linedash, dashoffset } = this.values;
    if (!pxl.hasLineDash(linedash)) {
      ctx.setLineDash(pxl._emptyDash);
      ctx.lineDashOffset = 0;
      return;
    }
    if (typeof linedash === 'number') {
      this._singleDash[0] = linedash;
      ctx.setLineDash(this._singleDash);
    } else {
      ctx.setLineDash(Array.isArray(linedash) ? linedash : pxl._emptyDash);
    }
    ctx.lineDashOffset = dashoffset + startTrim;
  }

  hasFill() {
    const { fill } = this.values;
    return !!fill && fill !== 'none' && fill !== 'transparent';
  }

  isStroked() {
    const { stroke, strokewidth } = this.values;
    return !!stroke && stroke !== 'none' && stroke !== 'transparent' && strokewidth > 0;
  }

  // Fills and strokes the current path. startTrim: applyLineDash() (the arrow shapes pass it; 0 for every other path).
  applyStyle(ctx, startTrim = 0) {
    if (this.hasFill()) {
      ctx.fillStyle = this.createGradient(ctx, this.values.fill, 0);
      ctx.fill();
    }

    if (this.isStroked()) {
      this.applyStrokeState(ctx, startTrim);
      ctx.stroke();
    }
  }

  // --- Arrowheads ---
  // Geometry: design/done/2026-10-14_unified_arrowhead_geometry_plan.md
  // All distances are logical units, like the path they end.

  // Resolves one arrow end into distances along the path and writes them into the pre-allocated rec.
  // Returns true if this end has an arrowhead.
  resolveArrow(rec, attrValue) {
    const { strokewidth, linecap, linejoin, arrowstyle } = this.values;
    const size = pxl.arrowSize(attrValue, strokewidth);

    if (!(size > 0)) {
      rec.size = 0;
      return false;
    }

    const sw = strokewidth;
    const len = size * pxl.ARROW_COS30;
    const capExt = (linecap === 'butt') ? 0 : sw * 0.5;

    rec.size = size;
    rec.len = len;

    if (arrowstyle === 'line') {
      // How far the stroked chevron corner reaches beyond its path vertex.
      // Miter tips are always sharp: drawArrows lifts a low miterlimit for the chevron.
      const joinExt = (linejoin === 'round') ? sw * 0.5
                    : (linejoin === 'bevel') ? sw * 0.25
                    : sw;
      rec.tipAdvance = capExt - joinExt;
      // The shaft's visible end lies half a stroke behind the vertex, inside the chevron's solid corner: there a butt
      // end may sit 0.37 × sw off to the side and stay covered (0.08 × sw at the vertex), as on a curve that bends away
      // from the head's direction. Short wings cover less: then only as deep as they still cover the end's corners.
      rec.inset = joinExt + Math.min(sw * 0.5, Math.max(0, (size - sw * 0.25) / pxl.ARROW_COS30));
    } else {
      // Shallowest depth (behind the tip) at which the shaft's visible end fits inside the 30° wedge.
      const minDepth = (linecap === 'butt') ? sw * pxl.ARROW_COS30
                     : (linecap === 'square') ? sw * (pxl.ARROW_COS30 + 0.5)
                     : sw;
      // Heads narrower than the stroke clamp to the base line: continuous in size and strokewidth.
      const depth = Math.min(Math.max(minDepth, pxl.ARROW_K_DEPTH * len), len + capExt);
      rec.tipAdvance = capExt;
      rec.inset = depth - capExt;
    }
    return true;
  }

  // Points rec away from the path end (px, py) along the vector (vx, vy) and places the tip.
  // Returns the length of (vx, vy).
  aimArrow(rec, px, py, vx, vy) {
    const length = Math.sqrt(vx * vx + vy * vy);
    rec.dirX = (length > 0) ? vx / length : 1;
    rec.dirY = (length > 0) ? vy / length : 0;
    rec.tipX = px + rec.dirX * rec.tipAdvance;
    rec.tipY = py + rec.dirY * rec.tipAdvance;
    return length;
  }

  // Draws both arrowheads in one path. Expects stroke state to be applied already.
  // Always the last call of a shape's draw(): it changes the miter limit, the dash and fillStyle without
  // resetting them, and render() restores the state afterwards.
  drawArrows(ctx, recA, recB) {
    const isLine = this.values.arrowstyle === 'line';

    ctx.beginPath();
    if (recA.size > 0) this.traceArrow(ctx, recA, isLine);
    if (recB.size > 0) this.traceArrow(ctx, recB, isLine);

    if (isLine) {
      // A 60° miter needs a limit of 2 (1 / sin 30°); a lower path miterlimit must not blunt the tip.
      // 4 leaves headroom for float rounding.
      if (ctx.miterLimit < 4) ctx.miterLimit = 4;

      // Chevrons are always solid
      if (pxl.hasLineDash(this.values.linedash)) ctx.setLineDash(pxl._emptyDash);
      ctx.stroke();
    } else {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
    }
  }

  traceArrow(ctx, rec, isLine) {
    const { size, tipX, tipY, dirX, dirY } = rec;
    // Wings: direction rotated by ±30°, pointing back from the tip
    const cx = size * dirX * pxl.ARROW_COS30, cy = size * dirY * pxl.ARROW_COS30;
    const sx = size * dirX * pxl.ARROW_SIN30, sy = size * dirY * pxl.ARROW_SIN30;
    const wing1X = tipX - cx - sy, wing1Y = tipY - cy + sx;
    const wing2X = tipX - cx + sy, wing2Y = tipY - cy - sx;

    if (isLine) {
      ctx.moveTo(wing1X, wing1Y);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(wing2X, wing2Y);
    } else {
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(wing1X, wing1Y);
      ctx.lineTo(wing2X, wing2Y);
      ctx.closePath();
    }
  }
};

// =========================================================================
// Defining a Shape's Tag
// =========================================================================
// For built-in and custom shapes alike (design/done/2026-11-20_custom_shapes_plan.md §5.5), in a script after pxl.min.js.
// The checks run once per class, here, instead of in every frame; the tag joins the default styles' display: none,
// so content written inside a shape never shows as page text.
// A key named like one of the engine's own lowercase fields or methods is refused: its accessor on the class prototype
// would take the name over (values and expressions make the constructor throw, stage breaks on disconnect). The fields
// are listed here, the methods are found on the prototypes.
pxl.defineShape = function(tag, Class) {
  if (customElements.get(tag)) {
    console.warn(`[pxl] <${tag}> is already defined; this definition is ignored (is the script loaded twice?).`);
    return;
  }
  const name = Class.name || tag;
  const keys = Object.keys(Class.defaults);
  const reserved = keys.filter((key) => ['values', 'expressions', 'stage', 'handlers'].includes(key) ||
    Object.hasOwn(pxl.Shape.prototype, key) || Object.hasOwn(pxl.PxlNode.prototype, key));
  if (reserved.length > 0) {
    console.error(`[pxl] ${name}: ${reserved.map((key) => `"${key}"`).join(', ')} can't be an attribute: the engine uses ` +
      `the name on every shape. <${tag}> is not defined; rename the attribute.`);
    return;
  }
  for (const key of keys) {
    if (key !== key.toLowerCase()) {
      console.warn(`[pxl] ${name}: the attribute "${key}" must be lowercase. HTML lowercases attribute names, so it never arrives.`);
    }
  }
  // Without ...pxl.Shape.defaults the shape has no x, zoom, fill, …: its matrix is NaN, and it draws nothing
  const missing = Object.keys(pxl.Shape.defaults).filter((key) => !(key in Class.defaults));
  if (missing.length > 0) {
    console.warn(`[pxl] ${name}: static defaults has no ${missing.join(', ')}. Start it with ...pxl.Shape.defaults, ` +
      `or <${tag}> has no position, transform or style.`);
  }
  if (typeof Class.prototype.draw !== 'function') console.warn(`[pxl] ${name} has no draw(ctx): <${tag}> draws nothing.`);
  if (Class.prototype.getBoundingBox === pxl.Shape.prototype.getBoundingBox) {
    console.warn(`[pxl] ${name} has no getBoundingBox(): its gradients collapse to a point, and hit testing can't skip it early.`);
  }
  pxl.hideShapeTag(tag);
  customElements.define(tag, Class);
};
