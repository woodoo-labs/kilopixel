// =========================================================================
// Canvas State: Transform, Compositing, Filters, Isolation
// =========================================================================
// What a node sets on the canvas before it draws, and the scratch canvas of isolated shapes.

// Whether a transform attribute is away from its default (pxl.TRANSFORM_DEFAULTS): a layer or group without one skips
// the transform, a group also save() / restore(). The same tests as applyTransformState() makes, step by step.
pxl.hasTransform = function(values) {
  const { x, y, dx, dy, rotate, zoom, scalex, scaley, skewx, skewy } = values;
  return !!(x || y || dx || dy || rotate || zoom !== 1 || scalex !== 1 || scaley !== 1 || skewx || skewy);
};

// Whether every transform value is a number, or text that reads as one: the canvas ignores a transform with any other
// value, which would draw the element at the top left. Subtracting converts text; adding would join it.
pxl.isPlaced = function(values) {
  return Number.isFinite(0 - values.x - values.y - values.dx - values.dy - values.rotate - values.zoom -
    values.scalex - values.scaley - values.skewx - values.skewy);
};

// Same order as pxl.Matrix.updateLocal: translate(x, y) → rotate → scale → skew → translate(dx, dy). In logical
// units: the layer has scaled the context by u.
pxl.applyTransformState = function(ctx, values) {
  const { x, y, dx, dy, rotate, zoom, scalex, scaley, skewx, skewy } = values;

  if (x || y) ctx.translate(x, y);
  if (rotate) ctx.rotate(rotate * Math.PI / 180);

  const finalScaleX = zoom * scalex;
  const finalScaleY = zoom * scaley;
  if (finalScaleX !== 1 || finalScaleY !== 1) ctx.scale(finalScaleX, finalScaleY);

  if (skewx || skewy) {
    const sx = Math.tan(skewx * Math.PI / 180);
    const sy = Math.tan(skewy * Math.PI / 180);
    ctx.transform(1, sy, sx, 1, 0, 0);
  }
  if (dx || dy) ctx.translate(dx, dy);
};

// Scales every px value in the final filter string by the unit u: the helpers' (blur(5) → 'blur(5px)')
// and those written in backticks. JavaScript prints values near 0 in exponent notation (1.2e-15),
// so the number includes an optional exponent; otherwise only '-15px' would be scaled.
pxl.scaleResponsiveFilter = function(filterStr, u) {
  return filterStr.replace(/(-?\d*\.?\d+(?:e[-+]?\d+)?)px/g, (match, val) => (parseFloat(val) * u) + 'px');
};

pxl.clipRect = function(ctx, x, y, width, height) {
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
};

// The same rectangle as a polygon with a fifth point on its left side: Safari draws the stroke of an open arc outside a
// clip that it recognizes as a rectangle. Not for text: Safari smooths the edges of letters differently in such a clip.
pxl.clipPolygon = function(ctx, x, y, width, height) {
  const right = x + width, bottom = y + height;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(right, y);
  ctx.lineTo(right, bottom);
  ctx.lineTo(x, bottom);
  ctx.lineTo(x, y + height / 2);
  ctx.closePath();
  ctx.clip();
};

// Safari's canvas has ctx.filter only behind its "Canvas Filters" feature flag, off by default: the filter of a shape
// or group is then ignored (TODO "Shape Filters in Safari"). The prototype is asked, because assigning ctx.filter where
// it doesn't exist creates a plain property on that context.
pxl.hasCanvasFilter = function(ctx) {
  return 'filter' in Object.getPrototypeOf(ctx);
};

// Checked once per page, at the first shape or group with a filter
pxl._canvasFilterChecked = false;

pxl.checkCanvasFilter = function(ctx, node) {
  if (pxl._canvasFilterChecked) return;
  pxl._canvasFilterChecked = true;
  if (pxl.hasCanvasFilter(ctx)) return;
  console.warn(`[pxl] ${pxl.describe(node)} has a filter, but this browser's canvas ` +
    'ignores filters on shapes and groups (Safari: only with its "Canvas Filters" feature flag). A filter on a layer works everywhere.');
};

// How the pixels of a shape or group combine with the layer: alpha, mask / blend, filter, shadow. An isolated one
// (isolation.js) applies it once, when its finished bitmap is drawn onto the layer.
pxl.applyBlendState = function(ctx, values) {
  const { alpha, blend, mask } = values;

  // The canvas ignores a globalAlpha below 0: a value that overshoots 0 (a spring, sin(t)) would show the shape opaque
  if (alpha !== 1) ctx.globalAlpha *= Math.max(0, alpha);

  if (mask !== 'none') {
    ctx.globalCompositeOperation = mask;
  } else if (blend !== 'source-over') {
    ctx.globalCompositeOperation = blend;
  }
};

// Masks that change pixels outside the shape
pxl.ERASING_MASKS = new Set(['source-in', 'source-out', 'destination-in', 'destination-atop', 'copy']);

// Canvas shadows and filters ignore the canvas transform, which holds the layer's device pixel ratio: their lengths
// are bitmap pixels, so they are scaled by u and the DPR.
pxl.applyEffectState = function(ctx, u, values, node) {
  const { filter, shadowcolor, shadowblur, shadowx, shadowy } = values;
  const k = u * node.parentLayer.dpr;

  if (filter !== 'none') {
    pxl.checkCanvasFilter(ctx, node);
    ctx.filter = node.resolveFilter(filter, k);
  }

  if (shadowcolor) {
    if (shadowcolor === 'none' || shadowcolor === 'transparent') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else {
      ctx.shadowColor = shadowcolor;
      ctx.shadowBlur = shadowblur * k;
      ctx.shadowOffsetX = shadowx * k;
      ctx.shadowOffsetY = shadowy * k;
    }
  }
};

// =========================================================================
// Filter Helpers in Expressions
// =========================================================================
// They write the units, so filter="blur(4)" is enough; px values are scaled by pxl.scaleResponsiveFilter().
pxl.scope.blur       = (radius) => `blur(${radius}px)`;
pxl.scope.dropShadow = (x, y, blur, color) => `drop-shadow(${x}px ${y}px ${blur}px ${color || '#000'})`;
pxl.scope.brightness = (val) => `brightness(${val}%)`;
pxl.scope.contrast   = (val) => `contrast(${val}%)`;
pxl.scope.hueRotate  = (deg) => `hue-rotate(${deg}deg)`;
pxl.scope.invert     = (val) => `invert(${val}%)`;
pxl.scope.saturate   = (val) => `saturate(${val}%)`;
pxl.scope.grayscale  = (val) => `grayscale(${val}%)`;
pxl.scope.sepia      = (val) => `sepia(${val}%)`;
pxl.scope.opacity    = (val) => `opacity(${val}%)`;
