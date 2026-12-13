// Prototype: polyline heads aimed and trimmed by walking back across vertices, the rule arcs, ellipses and
// lines already follow: the head points along the chord from the path point one head length away (straight distance),
// the shaft ends where the path is `inset` away from the end. No end point is skipped; the tip stays on the written end.
// Assign to an element: el.draw = pxlWalkbackDraw (allocates; a prototype, not engine code).
(function() {
  const segPt = (g, t, out) => {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    out[0] = a * g[0] + b * g[2] + c * g[4] + e * g[6];
    out[1] = a * g[1] + b * g[3] + c * g[5] + e * g[7];
    return out;
  };
  // Sub-curve [t0, t1] of a cubic g as 8 numbers
  function subCurve(g, t0, t1) {
    const split = (c, t) => {
      const lerp = (a, b) => a + (b - a) * t;
      const q0x = lerp(c[0], c[2]), q0y = lerp(c[1], c[3]), q1x = lerp(c[2], c[4]), q1y = lerp(c[3], c[5]);
      const q2x = lerp(c[4], c[6]), q2y = lerp(c[5], c[7]);
      const r0x = q0x + (q1x - q0x) * t, r0y = q0y + (q1y - q0y) * t, r1x = q1x + (q2x - q1x) * t, r1y = q1y + (q2y - q1y) * t;
      const sx = r0x + (r1x - r0x) * t, sy = r0y + (r1y - r0y) * t;
      return [[c[0], c[1], q0x, q0y, r0x, r0y, sx, sy], [sx, sy, r1x, r1y, q2x, q2y, c[6], c[7]]];
    };
    const left = t1 < 1 ? split(g, t1)[0] : g.slice(0, 8);
    return t0 > 0 ? split(left, t0 / t1)[1] : left;
  }

  // Where the path first comes `dist` close to (px, py), walking from the point `from` by `step` (-1: from the end,
  // +1: from the start). Returns { seg, t, x, y }: segment seg runs from point seg to seg + 1, t is its parameter.
  // A path that never gets that far away returns its far end.
  function crossing(el, smooth, k3, n, from, step, px, py, dist, ax, ay) {
    const pts = el._flatCache, d2 = dist * dist;
    if (ax !== undefined) return crossingPlanar(el, smooth, k3, n, from, step, px, py, dist, ax, ay);
    for (let i = from + step; i >= 0 && i < n; i += step) {
      const dx = pts[i * 2] - px, dy = pts[i * 2 + 1] - py;
      if (dx * dx + dy * dy < d2) continue;
      const seg = step < 0 ? i : i - 1;     // segment between the inside point and point i
      if (!smooth) {
        // |a + s·v - P| = dist on the straight segment, a inside, s from the inside point
        const inside = i - step;
        const ux = pts[inside * 2] - px, uy = pts[inside * 2 + 1] - py;
        const vx = pts[i * 2] - pts[inside * 2], vy = pts[i * 2 + 1] - pts[inside * 2 + 1];
        const vv = vx * vx + vy * vy, uv = ux * vx + uy * vy, uu = ux * ux + uy * uy;
        const s = (-uv + Math.sqrt(Math.max(0, uv * uv - vv * (uu - d2)))) / vv;
        const x = pts[inside * 2] + vx * s, y = pts[inside * 2 + 1] + vy * s;
        return { seg, t: step < 0 ? 1 - s : s, x, y };
      }
      el.loadSegment(seg, 0, n - 1, false, k3);
      const g = el._segment, p = [0, 0];
      // bisection between the inside end (distance < dist) and the outside end
      let lo = 0, hi = 1;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2, t = step < 0 ? 1 - mid : mid;
        segPt(g, t, p);
        const ex = p[0] - px, ey = p[1] - py;
        if (ex * ex + ey * ey < d2) lo = mid; else hi = mid;
      }
      const t = step < 0 ? 1 - (lo + hi) / 2 : (lo + hi) / 2;
      segPt(g, t, p);
      return { seg, t, x: p[0], y: p[1] };
    }
    const far = step < 0 ? 0 : n - 1;
    return { seg: step < 0 ? 0 : n - 2, t: step < 0 ? 0 : 1, x: pts[far * 2], y: pts[far * 2 + 1] };
  }

  // Like crossing(), but the measure is the depth behind the end along the head's axis (ax, ay points out of the
  // path): the shaft is cut by a line across the head, not by a circle around the end.
  function crossingPlanar(el, smooth, k3, n, from, step, px, py, dist, ax, ay) {
    const pts = el._flatCache;
    const depth = (x, y) => (px - x) * ax + (py - y) * ay;
    for (let i = from + step; i >= 0 && i < n; i += step) {
      if (depth(pts[i * 2], pts[i * 2 + 1]) < dist) continue;
      const seg = step < 0 ? i : i - 1, inside = i - step;
      if (!smooth) {
        const d0 = depth(pts[inside * 2], pts[inside * 2 + 1]), d1 = depth(pts[i * 2], pts[i * 2 + 1]);
        const sFrac = (dist - d0) / (d1 - d0);
        const x = pts[inside * 2] + (pts[i * 2] - pts[inside * 2]) * sFrac, y = pts[inside * 2 + 1] + (pts[i * 2 + 1] - pts[inside * 2 + 1]) * sFrac;
        return { seg, t: step < 0 ? 1 - sFrac : sFrac, x, y };
      }
      el.loadSegment(seg, 0, n - 1, false, k3);
      const g = el._segment, p = [0, 0];
      let lo = 0, hi = 1;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2, t = step < 0 ? 1 - mid : mid;
        segPt(g, t, p);
        if (depth(p[0], p[1]) < dist) lo = mid; else hi = mid;
      }
      const t = step < 0 ? 1 - (lo + hi) / 2 : (lo + hi) / 2;
      segPt(g, t, p);
      return { seg, t, x: p[0], y: p[1] };
    }
    const far = step < 0 ? 0 : n - 1;
    return { seg: step < 0 ? 0 : n - 2, t: step < 0 ? 0 : 1, x: pts[far * 2], y: pts[far * 2 + 1] };
  }

  window.pxlWalkbackDraw = function(ctx) {
    const planar = this.__planar !== undefined ? this.__planar : window.__walkbackPlanar === true;
    if (this._pointCount < 4 || !this.loadPoints()) return;
    const { smooth, arrowstart, arrowend } = this.values;
    const closed = this.values.closed === true, n = this._pointCount / 2, pts = this._flatCache;
    const A = this._arrowStart, B = this._arrowEnd;
    const canHave = !closed && this.isStroked();
    const hasStart = canHave && this.resolveArrow(A, arrowstart);
    const hasEnd = canHave && this.resolveArrow(B, arrowend);
    const isSmooth = smooth !== false && smooth !== null && n > 2;
    const k3 = (typeof smooth === 'number' ? smooth : 1) / 3;
    if (!hasStart && !hasEnd) return pxl.Polyline.prototype.draw.call(this, ctx);

    let s = { seg: 0, t: 0, x: pts[0], y: pts[1] };
    let e = { seg: n - 2, t: 1, x: pts[n * 2 - 2], y: pts[n * 2 - 1] };
    let okS = hasStart, okE = hasEnd;
    if (hasStart) {
      const b = crossing(this, isSmooth, k3, n, 0, 1, pts[0], pts[1], A.len);
      if (Math.hypot(b.x - pts[0], b.y - pts[1]) < 1e-9) okS = false;
      else {
        this.aimArrow(A, pts[0], pts[1], pts[0] - b.x, pts[1] - b.y);
        s = planar ? crossing(this, isSmooth, k3, n, 0, 1, pts[0], pts[1], A.inset, A.dirX, A.dirY) : crossing(this, isSmooth, k3, n, 0, 1, pts[0], pts[1], A.inset);
      }
    }
    if (hasEnd) {
      const px = pts[n * 2 - 2], py = pts[n * 2 - 1];
      const b = crossing(this, isSmooth, k3, n, n - 1, -1, px, py, B.len);
      if (Math.hypot(b.x - px, b.y - py) < 1e-9) okE = false;
      else {
        this.aimArrow(B, px, py, px - b.x, py - b.y);
        e = planar ? crossing(this, isSmooth, k3, n, n - 1, -1, px, py, B.inset, B.dirX, B.dirY) : crossing(this, isSmooth, k3, n, n - 1, -1, px, py, B.inset);
      }
    }
    if (!okS) A.size = 0;
    if (!okE) B.size = 0;

    // The shaft runs from s to e; nothing when they crossed
    const drawShaft = s.seg < e.seg || (s.seg === e.seg && s.t < e.t);
    if (drawShaft) {
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      for (let i = s.seg; i <= e.seg; i++) {
        const t0 = i === s.seg ? s.t : 0, t1 = i === e.seg ? e.t : 1;
        if (isSmooth) {
          this.loadSegment(i, 0, n - 1, false, k3);
          const c = subCurve(Array.from(this._segment), t0, t1);
          ctx.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]);
        } else {
          ctx.lineTo(i === e.seg ? e.x : pts[(i + 1) * 2], i === e.seg ? e.y : pts[(i + 1) * 2 + 1]);
        }
      }
      // dashes: the length cut off at the start, along straight segments (smooth: the straight inset, as today)
      let trim = 0;
      if (hasStart && okS) {
        if (isSmooth) trim = A.inset;
        else {
          for (let i = 0; i < s.seg; i++) trim += this.pointDistance(i, i + 1);
          trim += Math.hypot(s.x - pts[s.seg * 2], s.y - pts[s.seg * 2 + 1]);
        }
      }
      this.applyStyle(ctx, trim);
    } else {
      this.applyStrokeState(ctx);
    }
    if ((hasStart && okS) || (hasEnd && okE)) this.drawArrows(ctx, A, B);
  };
})();
