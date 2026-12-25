// =========================================================================
// Isolated Shapes: the Scratch Canvas
// =========================================================================
// The canvas composites every draw call on its own, so a shape that draws more than once (fill and stroke, arrowheads,
// text lines) would mask, blend, filter or shadow its own earlier parts. Such a shape draws onto the scratch canvas
// instead, which then goes onto the layer once, with the shape's compositing state (Shape.needsIsolation();
// design/done/2026-11-01_isolated_shape_compositing_plan.md). Isolation never nests: groups have no compositing state.

// left, top, right, bottom
pxl._deviceBox = new Float64Array(4); // of what a shape draws (Shape.measureDeviceBox())
pxl._copyBox = new Float64Array(4);   // of what is copied onto the layer (Shape.measureCopyBox())

// How far a filter paints beyond the shape, in the pixels of its lengths: a blur reaches three times its value, so three
// times every length. -1: not known (url(), calc() and the like, lengths in other units than px).
pxl.filterReach = function(filterStr) {
  let sum = 0;
  const rest = filterStr.replace(/#[\da-f]+/gi, '').replace(/(-?\d*\.?\d+(?:e[-+]?\d+)?)px/gi, (match, val) => {
    sum += Math.abs(val);
    return '';
  });
  const isUnknown = /url\(|calc|min\(|max\(|clamp|[\d.](?!e[-+]?\d|deg|g?rad|turn)[a-z]/i.test(rest);
  return isUnknown ? -1 : sum * 3;
};

// From this many shapes on, one pass for all of them is worth the second canvas
pxl.MIN_SHARED_EFFECTS = 3;

// One for the page. Its canvases are created on first use and only grow, so they never resize back and forth between
// layers of different sizes.
//
// Batches: every change between drawing onto the scratch canvas and copying from it costs the GPU a copy of the whole
// canvas. So as many of a layer's next isolated shapes as fit are drawn side by side, in rows, and then each is copied
// to the layer when its turn comes.
//
// Shared effects: a filter or shadow costs the GPU several passes, however small the shape. Shapes that follow each
// other with the same effect share them: the whole batch is drawn once with the effect onto a second canvas, and the
// shapes are copied from there.
pxl.Isolation = class Isolation {
  constructor() {
    this._ctx = null;
    this._effectCtx = null;

    // The isolated shapes of the layer that is drawn, in drawing order, and the first one not yet on the canvas
    this._shapes = [];
    this._next = 0;
    this._isCollected = false;

    // The current batch. A shape knows by its number whether it is in it (shape.scratchPlace.batch)
    this._batch = 0;
    this._margin = 0;         // room around each shape for a shared effect
    this._hasEffect = false;  // drawn with its effect: the shapes are copied from the second canvas
    this._x = 0;
    this._y = 0;
    this._rowHeight = 0;
    this._width = 0;
  }

  // A layer starts to draw. Its isolated shapes are collected when the first one is drawn: most layers have none.
  startLayer() {
    this._batch++; // what is on the canvas is from another layer or frame
    this._shapes.length = 0;
    this._next = 0;
    this._isCollected = false;
  }

  // Draws one shape onto its layer, with an identity transform: canvas shadows and filters ignore the transform, so
  // offsets and blur sizes stay as on the direct path, and they may reach beyond the box. Masks that erase outside the
  // drawn image (destination-in, copy, …) still do: the canvas treats the area outside it as transparent. The GPU work
  // then depends on the shape's size, not the layer's (design/done/2026-11-26_isolation_box_plan.md).
  render(shape, ctx, u) {
    if (shape.scratchPlace === null || shape.scratchPlace.batch !== this._batch) this.startBatch(shape, ctx.canvas, u);
    const { x, y, left, top, width, height } = shape.scratchPlace;
    if (width === 0) return;
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      pxl.applyBlendState(ctx, shape.values);
      if (!this._hasEffect) {
        // The browser filters the whole layer for each shape, unless a clip limits it
        const reach = shape.clipReach(u * shape.parentLayer.dpr);
        if (reach >= 0) {
          ctx.beginPath();
          ctx.rect(left - reach, top - reach, width + 2 * reach, height + 2 * reach);
          ctx.clip();
        }
        pxl.applyEffectState(ctx, u, shape.values, shape);
      }
      const source = this._hasEffect ? this._effectCtx : this._ctx;
      ctx.drawImage(source.canvas, x, y, width, height, left, top, width, height);
    } catch (error) {
      shape.reportError(error);
    } finally {
      ctx.restore();
    }
  }

  // Draws the shape onto the scratch canvas, and after it the next ones while there is room
  startBatch(shape, canvas, u) {
    const layer = shape.parentLayer, k = u * layer.dpr, shapes = this._shapes;
    if (!this._isCollected) {
      layer.collectIsolated(shapes);
      this._isCollected = true;
    }
    this._ctx = this.fit(this._ctx, canvas.width, canvas.height);
    // All that the last batch used, also between its shapes: a shared effect would blur it into the shapes next to it
    this._ctx.clearRect(0, 0, this._width, this._y + this._rowHeight);
    this._batch++;
    this._x = this._y = this._rowHeight = this._width = this._margin = 0;
    this._hasEffect = false;

    // The shape is the next one of the list. If not (a custom shape's draw() changed others meanwhile), it is drawn
    // alone.
    const first = shapes.indexOf(shape, this._next);
    if (first === -1) {
      this.drawShape(shape, canvas, k);
      return;
    }
    const isShared = this.startsSharedRun(first, canvas.width, k);
    if (isShared) this._margin = shape.sharedReach(k);

    // With a shared effect up to the first shape that has another one, otherwise up to where a shared effect starts
    let next = first;
    do {
      if (!this.drawShape(shapes[next], canvas, k)) break;
      next++;
    } while (next < shapes.length &&
             (isShared ? shape.sharesEffect(shapes[next], k) : !this.startsSharedRun(next, canvas.width, k)));
    this._next = next;
    if (isShared && next - first >= pxl.MIN_SHARED_EFFECTS) this.applyEffect(shape, u);
  }

  // Whether enough shapes from this one on have the same effect, with a reach that leaves room for several of them
  startsSharedRun(index, canvasWidth, k) {
    const shapes = this._shapes, shape = shapes[index], end = index + pxl.MIN_SHARED_EFFECTS;
    const reach = shape.sharedReach(k);
    if (end > shapes.length || reach < 0 || reach * 4 >= canvasWidth) return false;
    for (let i = index + 1; i < end; i++) {
      if (!shape.sharesEffect(shapes[i], k)) return false;
    }
    return true;
  }

  // Draws with the shape's global matrix (the same pixels as the layer's transform chain, isolation plan §3.4), only
  // within its device box. False: no room left in this batch.
  drawShape(shape, layerCanvas, k) {
    if (shape.scratchPlace === null) shape.scratchPlace = { batch: 0, x: 0, y: 0, left: 0, top: 0, width: 0, height: 0 };
    const place = shape.scratchPlace, layer = shape.parentLayer;
    place.width = 0; // nothing to copy, until the shape is drawn
    try {
      if (layer.prepareShape(shape) && shape.measureDeviceBox(k, layerCanvas)) {
        const box = pxl._deviceBox, copy = pxl._copyBox;
        shape.measureCopyBox(k, layerCanvas, this._margin);
        const left = copy[0], top = copy[1], width = copy[2] - left, height = copy[3] - top;
        if (!this.findPlace(width, height)) return false;
        const ctx = this._ctx, x = this._x, y = this._y;
        const m = shape.getGlobalMatrix(); // in logical units: scaled by k like the layer
        this._x += width;
        this._width = Math.max(this._width, this._x);
        this._rowHeight = Math.max(this._rowHeight, height);
        ctx.save();
        try {
          ctx.beginPath();
          ctx.rect(x + box[0] - left, y + box[1] - top, box[2] - box[0], box[3] - box[1]);
          ctx.clip();
          ctx.setTransform(m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k - left + x, m[5] * k - top + y);
          shape.draw(ctx);
        } finally {
          ctx.restore();
        }
        place.x = x;
        place.y = y;
        place.left = left;
        place.top = top;
        place.width = width;
        place.height = height;
      }
    } catch (error) {
      shape.reportError(error);
    }
    place.batch = this._batch;
    return true;
  }

  // Moves on to a place with room for a box; false: this batch is full. The first shape always gets one.
  findPlace(width, height) {
    const canvas = this._ctx.canvas;
    if (this._width === 0) {
      this.fit(this._ctx, width, height);
      return true;
    }
    if (this._x + width > canvas.width) {
      this._x = 0;
      this._y += this._rowHeight;
      this._rowHeight = 0;
    }
    return this._x + width <= canvas.width && this._y + height <= canvas.height;
  }

  // Draws the batch with the effect of its shapes onto the second canvas
  applyEffect(shape, u) {
    const canvas = this._ctx.canvas, width = this._width, height = this._y + this._rowHeight;
    const ctx = this._effectCtx = this.fit(this._effectCtx, canvas.width, canvas.height);
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    pxl.applyEffectState(ctx, u, shape.values, shape);
    ctx.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
    ctx.restore();
    this._hasEffect = true;
  }

  // The context, created if it is null, with at least this size
  fit(ctx, width, height) {
    if (ctx === null) ctx = document.createElement('canvas').getContext('2d');
    if (ctx.canvas.width < width) ctx.canvas.width = width;
    if (ctx.canvas.height < height) ctx.canvas.height = height;
    return ctx;
  }
};
pxl.isolation = new pxl.Isolation();
