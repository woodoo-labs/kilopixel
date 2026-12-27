// =========================================================================
// Isolated Shapes and Groups: the Scratch Canvases
// =========================================================================
// The canvas composites every draw call on its own, so a shape that draws more than once (fill and stroke, arrowheads,
// text lines) would mask, blend, filter or shadow its own earlier parts. Such a shape draws onto a scratch canvas
// instead, which then goes onto the layer once, with the shape's compositing state (Shape.needsIsolation();
// design/done/2026-11-01_isolated_shape_compositing_plan.md). A group with an effect is the same with several shapes
// (Group.needsIsolation(); design/done/2026-12-26_group_effects_plan.md). "Item" below is either of them.

// left, top, right, bottom
pxl._deviceBox = new Float64Array(4); // of what an item draws (measureDeviceBox())
pxl._copyBox = new Float64Array(4);   // of what is copied onto the layer (EffectNode.measureCopyBox())
// How far around the copied part nothing else may be drawn, because its shadow would reach into the part
pxl._shadowReach = new Float64Array(4);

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

// Every batch has a number of its own, also across the levels: an item moves to another one when a group around it changes
pxl._batchCount = 0;

// One scratch canvas. pxl.isolation is the one whose items go onto the layer. While a group is drawn on it, pxl.isolation is
// the next one, for the isolated items inside, which go onto the group's picture: one canvas for each level of nesting,
// created on first use. A canvas only grows, so it never resizes back and forth between layers of different sizes.
//
// Batches: every change between drawing onto a scratch canvas and copying from it costs the GPU a copy of the whole
// canvas. So as many of the next items as fit are drawn side by side, in rows, and then each is copied when its turn comes.
// The canvas inside does the same for the items of all groups of a batch.
pxl.Isolation = class Isolation {
  constructor(outer) {
    this._outer = outer; // null: the items go onto the layer
    this._inner = null;
    this._ctx = null;

    // The canvas of the layer that is drawn: boxes are clamped to its size. A scratch canvas can be larger.
    this.layerCanvas = null;
    // Where the layer's top left corner lies on the canvas that the items are copied onto: not at 0, 0 on a group's picture
    this.originX = 0;
    this.originY = 0;

    // The items of this level, in drawing order, and the first one not yet on the canvas
    this._items = [];
    this._next = 0;
    this._isCollected = false;

    // The current batch. An item knows by its number whether it is in it (item.scratchPlace.batch).
    this._batch = -1;
    this._width = 0; // of what it uses of the canvas
    this._height = 0;
    // What the next item keeps clear of (startAfter()): the items before it in its row, those in the rows above, and all
    // so far. Each is where the copied parts end, where what is drawn in them ends, and how far their shadows reach.
    this._before = new Float64Array(3);
    this._above = new Float64Array(3);
    this._all = new Float64Array(3);
  }

  // A layer starts to draw. Its items are collected when the first one is drawn: most layers have none.
  startLayer(canvas) {
    this.layerCanvas = canvas;
    this._batch = -1; // no item's number: what is on the canvas is from another layer or frame
    this._items.length = 0;
    this._next = 0;
    this._isCollected = false;
    this._inner?.startLayer(canvas);
  }

  // Draws one item onto its layer or group, with an identity transform: canvas shadows and filters ignore the transform,
  // so offsets and blur sizes stay as on the direct path, and they may reach beyond the box. Masks that erase outside the
  // drawn image (destination-in, copy, …) still do: the canvas treats the area outside it as transparent. The GPU work
  // then depends on the item's size, not the layer's (design/done/2026-11-26_isolation_box_plan.md).
  render(item, ctx, u) {
    if (item.scratchPlace === null || item.scratchPlace.batch !== this._batch) this.startBatch(item, u);
    const { x, y, left, top, width, height } = item.scratchPlace;
    const isErased = width === 0 && pxl.ERASING_MASKS.has(item.values.mask);
    if (width <= 0 && !isErased) return;
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, this.originX, this.originY);
      if (isErased) {
        // Nothing of the item can be seen, so nothing of what is below it stays
        ctx.clearRect(-this.originX, -this.originY, ctx.canvas.width, ctx.canvas.height);
        return;
      }
      pxl.applyBlendState(ctx, item.values);
      const reach = item.clipReach(ctx, u * item.parentLayer.dpr);
      if (reach >= 0) pxl.clipRect(ctx, left - reach, top - reach, width + 2 * reach, height + 2 * reach);
      pxl.applyEffectState(ctx, u, item.values, item);
      ctx.drawImage(this._ctx.canvas, x, y, width, height, left, top, width, height);
    } catch (error) {
      item.reportError(error);
    } finally {
      ctx.restore();
    }
  }

  // Draws the item onto the scratch canvas, and after it the next ones while there is room
  startBatch(item, u) {
    const items = this._items;
    if (!this._isCollected) this.collect(item.parentLayer);
    this._ctx = this.fit(this._ctx, this.layerCanvas.width, this.layerCanvas.height);
    // All that the last batch used
    this._ctx.clearRect(0, 0, this._width, this._height);
    this._batch = ++pxl._batchCount;
    this._width = this._height = 0;
    this._before.fill(-Infinity);
    this._above.fill(-Infinity);
    this._all.fill(-Infinity);

    // The item is the next one of the list. If not (a custom shape's draw() changed others meanwhile), it is drawn alone.
    const first = items.indexOf(item, this._next);
    if (first === -1) {
      this.drawItem(item, u);
      return;
    }
    let next = first;
    while (next < items.length && this.drawItem(items[next], u)) next++;
    this._next = next;
  }

  // The items on the layer, or those inside the groups of the level around
  collect(layer) {
    this._isCollected = true;
    if (this._outer === null) {
      layer.collectIsolated(this._items);
      return;
    }
    const groups = this._outer._items;
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].childList !== null) groups[i].collectInside(this._items);
    }
  }

  // Draws with the item's global matrix (the same pixels as the layer's transform chain, isolation plan §3.4), only
  // within its device box. False: no room left in this batch.
  drawItem(item, u) {
    if (item.scratchPlace === null) item.scratchPlace = { batch: 0, x: 0, y: 0, left: 0, top: 0, width: 0, height: 0 };
    const place = item.scratchPlace, layer = item.parentLayer, k = u * layer.dpr;
    place.batch = this._batch;
    place.width = 0; // nothing of it can be seen: outside the canvas, a text without content
    try {
      if (!layer.prepareShape(item) || !item.measureDeviceBox(k, this.layerCanvas)) return true;
      item.measureCopyBox(k, this.layerCanvas);
      const box = pxl._deviceBox, copy = pxl._copyBox;
      const left = copy[0], top = copy[1], width = copy[2] - left, height = copy[3] - top;
      if (!this.findPlace(place, width, height)) {
        place.batch = 0;
        return false;
      }
      const ctx = this._ctx, { x, y } = place;
      const m = item.getGlobalMatrix(); // in logical units: scaled by k like the layer
      place.left = left;
      place.top = top;
      place.height = height;
      ctx.save();
      try {
        const clip = item.mayStrokeArc() ? pxl.clipPolygon : pxl.clipRect;
        clip(ctx, x + box[0] - left, y + box[1] - top, box[2] - box[0], box[3] - box[1]);
        ctx.setTransform(m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k - left + x, m[5] * k - top + y);
        if (item.childList === null) item.draw(ctx);
        else this.drawInside(item, ctx, u, x - left, y - top);
      } finally {
        ctx.restore();
      }
      place.width = width;
    } catch (error) {
      place.width = -1; // neither drawn nor erased
      item.reportError(error);
    }
    return true;
  }

  // Draws what is in a group. Isolated items inside go through the next scratch canvas.
  drawInside(group, ctx, u, originX, originY) {
    if (this._inner === null) {
      this._inner = new pxl.Isolation(this);
      this._inner.startLayer(this.layerCanvas);
    }
    this._inner.originX = originX;
    this._inner.originY = originY;
    pxl.isolation = this._inner;
    try {
      group.renderInside(ctx, u);
    } finally {
      pxl.isolation = this;
    }
  }

  // Finds a place for a part with the size of pxl._copyBox; false: this batch is full. The first item always gets one.
  // Safari copies a part of a canvas as the whole canvas behind a clip, so an item too close to it would cast its shadow into
  // the part. Items with the same shadow need no gap: the room that each has for its own shadow is enough.
  findPlace(place, width, height) {
    const canvas = this._ctx.canvas, d = pxl._deviceBox, c = pxl._copyBox, reach = pxl._shadowReach;
    if (this._width === 0) this.fit(this._ctx, width, height);
    let x = this.startAfter(this._before, d[0] - c[0], reach[0]);
    if (x + width > canvas.width) {
      this._before.fill(-Infinity);
      this._above.set(this._all);
      x = 0;
    }
    const y = this.startAfter(this._above, d[1] - c[1], reach[1]);
    if (x + width > canvas.width || y + height > canvas.height) return false;
    this.extend(this._before, x + width, c[2] - d[2], reach[2]);
    this.extend(this._all, y + height, c[3] - d[3], reach[3]);
    this._width = Math.max(this._width, x + width);
    this._height = Math.max(this._height, y + height);
    place.x = x;
    place.y = y;
    return true;
  }

  // The first position after others for a part with this room before what is drawn in it, and this reach
  startAfter(others, room, reach) {
    return Math.ceil(Math.max(0, others[0], others[1] + reach, others[2] - room));
  }

  // Adds a part that ends here, with this room after what is drawn in it, and this reach
  extend(others, end, room, reach) {
    others[0] = Math.max(others[0], end);
    others[1] = Math.max(others[1], end - room);
    others[2] = Math.max(others[2], end + reach);
  }

  // The context, created if it is null, with at least this size
  fit(ctx, width, height) {
    if (ctx === null) ctx = document.createElement('canvas').getContext('2d');
    if (ctx.canvas.width < width) ctx.canvas.width = width;
    if (ctx.canvas.height < height) ctx.canvas.height = height;
    return ctx;
  }
};
pxl.isolation = new pxl.Isolation(null);
