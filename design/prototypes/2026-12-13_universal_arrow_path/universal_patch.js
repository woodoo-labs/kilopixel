// Prototype: one arrowhead pipeline for every shape.
//
// A shape answers one question, pathPoint(u): the point at path parameter u, with u = 0 the start and u = N the end,
// and every integer a vertex or segment boundary (an arc is split into pieces of at most 90°). It draws its own full
// path as it does without heads. Everything else is shared:
//   1. Aim: walk from the end to the first path point one head length away (straight distance), bisect inside that
//      segment; the head points along that chord. The same for lines, polylines, smooth curves, circles and ellipses.
//   2. Hide: the shaft is drawn uncut, under a clip that removes it in front of a cut line across the head
//      (perpendicular to the head's axis, inside the head). No trimming, no inset along the path, no dash correction.
//   3. Draw the heads as today (drawArrows()).
// Assign with el.draw = pxlUniversalDraw (allocates; a prototype, not engine code).
(function() {
  const COS30 = Math.cos(Math.PI / 6), TAN30 = Math.tan(Math.PI / 6);

  // --- pathPoint per shape: returns N (segments) and writes the point at u into out ---
  function setupPath(el) {
    const tag = el.localName, v = el.values;
    if (tag === 'pxl-line') {
      return { N: 1, at: (u, o) => { o[0] = v.x1 + (v.x2 - v.x1) * u; o[1] = v.y1 + (v.y2 - v.y1) * u; } };
    }
    if (tag === 'pxl-polyline') {
      if (el._pointCount < 4 || !el.loadPoints()) return null;
      const pts = el._flatCache, n = el._pointCount / 2, N = n - 1;
      const smooth = v.smooth !== false && v.smooth !== null && n > 2;
      const k3 = (typeof v.smooth === 'number' ? v.smooth : 1) / 3;
      let loaded = -1;
      return { N, at: (u, o) => {
        const i = Math.min(Math.floor(u), N - 1), t = u - i;
        if (!smooth) {
          o[0] = pts[i * 2] + (pts[i * 2 + 2] - pts[i * 2]) * t;
          o[1] = pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * t;
          return;
        }
        if (loaded !== i) { el.loadSegment(i, 0, n - 1, false, k3); loaded = i; }
        const g = el._segment, s = 1 - t, a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, e = t * t * t;
        o[0] = a * g[0] + b * g[2] + c * g[4] + e * g[6];
        o[1] = a * g[1] + b * g[3] + c * g[5] + e * g[7];
      } };
    }
    // circle / ellipse: the arc as drawArc() draws it
    const rx = Math.max(0, tag === 'pxl-circle' ? v.r : v.rx), ry = Math.max(0, tag === 'pxl-circle' ? v.r : v.ry);
    const startRad = v.start * Math.PI / 180;
    const endRad = pxl.arcEndRadians(startRad, v.end, v.sweep, v.anticlockwise === true);
    const isAnti = v.sweep !== null ? (v.anticlockwise === true) !== (v.sweep < 0) : v.anticlockwise === true;
    const span = Math.min(pxl.arcSpan(startRad, endRad, isAnti), Math.PI * 2);
    const travel = isAnti ? -1 : 1, N = Math.max(1, Math.ceil(span / (Math.PI / 2)));
    return { N, at: (u, o) => { const a = startRad + travel * span * u / N; o[0] = rx * Math.cos(a); o[1] = ry * Math.sin(a); } };
  }

  // --- 1. Aim: the first point, walking from one end, that lies r away from that end (straight distance) ---
  const P = [0, 0], Q = [0, 0];
  function chordPoint(path, fromEnd, r, out) {
    const N = path.N, end = fromEnd ? N : 0, step = fromEnd ? -1 : 1;
    path.at(end, P);
    const r2 = r * r;
    let inside = end;
    for (let k = 1; k <= N; k++) {
      const u = end + step * k;
      path.at(u, out);
      const dx = out[0] - P[0], dy = out[1] - P[1];
      if (dx * dx + dy * dy >= r2) {
        let lo = inside, hi = u; // lo: closer than r, hi: farther
        for (let i = 0; i < 16; i++) {
          const mid = (lo + hi) / 2;
          path.at(mid, out);
          const ex = out[0] - P[0], ey = out[1] - P[1];
          if (ex * ex + ey * ey < r2) lo = mid; else hi = mid;
        }
        path.at((lo + hi) / 2, out);
        return true;
      }
      inside = u;
    }
    path.at(fromEnd ? 0 : N, out); // the whole path is shorter than r: aim along it
    return true;
  }

  function poseHead(el, path, rec, fromEnd) {
    if (!(rec.size > 0)) return false;
    path.at(fromEnd ? path.N : 0, P);
    const px = P[0], py = P[1];
    chordPoint(path, fromEnd, rec.len, Q);
    const vx = px - Q[0], vy = py - Q[1];
    if (vx * vx + vy * vy < 1e-12) { rec.size = 0; return false; } // a path of zero length has no direction
    el.aimArrow(rec, px, py, vx, vy);
    return true;
  }

  // --- 2. Hide: clip the shaft out in front of a cut line across each head ---
  // Depth of the cut behind the visible tip. Filled: the stroke's edges at the cut lie inside the 30° wedge
  // (w / (2 tan 30°) = 0.866 w), with 0.6 × head length for curves, never behind the base. The cap is cut off, so it
  // plays no part. Line: half a stroke behind the chevron's vertex, inside its solid corner (as today).
  function cutQuad(el, rec, ctx) {
    if (window.__noClip) return;
    const w = el.values.strokewidth, isLine = el.values.arrowstyle === 'line';
    const join = el.values.linejoin;
    const joinExt = !isLine ? 0 : join === 'round' ? w / 2 : join === 'bevel' ? w / 4 : w;
    const dx = rec.dirX, dy = rec.dirY;
    const tipX = rec.tipX + dx * joinExt, tipY = rec.tipY + dy * joinExt; // the visible tip
    let depth, half;
    if (isLine) {
      depth = joinExt + Math.min(w / 2, Math.max(0, (rec.size - w / 4) / COS30));
      half = w;
    } else {
      depth = Math.min(Math.max(w / (2 * TAN30), 0.6 * rec.len), rec.len);
      half = Math.max(rec.size / 2, w / 2) + w / 2;
    }
    // past the tip: the uncut shaft ends square to the curve, not to the head axis, so a butt corner (or a square
    // cap) can reach up to half a stroke beyond the tip; plus antialiasing
    const fwd = w / 2 + 1;
    const nx = -dy, ny = dx;
    const bx = tipX - dx * depth, by = tipY - dy * depth, fx = tipX + dx * fwd, fy = tipY + dy * fwd;
    // outer rect clockwise, quad anticlockwise: nonzero keeps everything but the quad
    const B = 1e6;
    ctx.beginPath();
    ctx.rect(tipX - B, tipY - B, 2 * B, 2 * B);
    ctx.moveTo(bx + nx * half, by + ny * half);
    ctx.lineTo(bx - nx * half, by - ny * half);
    ctx.lineTo(fx - nx * half, fy - ny * half);
    ctx.lineTo(fx + nx * half, fy + ny * half);
    ctx.closePath();
    ctx.clip('evenodd');
  }

  window.pxlUniversalDraw = function(ctx) {
    this._ownDraw = this._ownDraw || pxl[this.constructor.name].prototype.draw;
    const v = this.values;
    const A = this._arrowStart, B = this._arrowEnd;
    const can = this.isStroked() && (this.localName !== 'pxl-polyline' || v.closed !== true) &&
      (this.localName === 'pxl-line' || this.localName === 'pxl-polyline' || this.isOpenArc(
        Math.max(0, this.localName === 'pxl-circle' ? v.r : v.rx), Math.max(0, this.localName === 'pxl-circle' ? v.r : v.ry),
        this.localName === 'pxl-circle' ? v.ir : v.irx, this.localName === 'pxl-circle' ? v.ir : v.iry));
    let hasA = can && this.resolveArrow(A, v.arrowstart);
    let hasB = can && this.resolveArrow(B, v.arrowend);
    const path = (hasA || hasB) ? setupPath(this) : null;
    if (path) {
      hasA = poseHead(this, path, A, false);
      hasB = poseHead(this, path, B, true);
    } else {
      hasA = hasB = false;
    }

    // The shape's own drawing, without heads, under the clips (the prototype clips the fill too; the engine would
    // clip only the stroke)
    const saveStart = v.arrowstart, saveEnd = v.arrowend;
    v.arrowstart = 0; v.arrowend = 0;
    const sizeA = A.size, sizeB = B.size; // the own draw resolves its heads to size 0
    ctx.save();
    try {
      if (hasA) cutQuad(this, A, ctx);
      if (hasB) cutQuad(this, B, ctx);
      this._ownDraw(ctx);
    } finally {
      ctx.restore();
      v.arrowstart = saveStart; v.arrowend = saveEnd;
      A.size = sizeA; B.size = sizeB;
    }
    if (hasA || hasB) {
      this.applyStrokeState(ctx);
      this.drawArrows(ctx, A, B);
    }
  };
})();
