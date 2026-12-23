// node make_engine.js: writes scratch/pxl_trial.js, the dist/pxl.js of commit 48febb1 with the designs of the plan as text replacements
// (src/ is untouched): the frame loop part from the replaced plan's make_prototype.js, then the bugs, then the speed of effects.
// NO_D6=1 leaves D6 out (invalid positions), to compare pictures with today's engine; NO_S3=1 leaves S3 out, NO_B13=1 leaves B13 out; EAGER=1: see S3. Each writes
// a file of its own (pxl_trial_no_s3.js, …). A throwaway: the build writes it properly.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..');
let s = execSync('git show 48febb1:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }).toString();
const rep = (a, b, n = 1) => { const c = s.split(a).length - 1; if (c !== n) throw new Error(`${c}x instead of ${n}x: ${a.slice(0, 100)}`); s = s.replaceAll(a, () => b); };

// Frame loop (L1-L9, D1-D5). Two replacements are left out: "in view" is built since a62565e, except for the newest entry (L2)
{
  const source = fs.readFileSync(path.join(__dirname, '../2026-12-07_frame_loop_hardening/make_prototype.js'), 'utf8');
  const parts = source.slice(source.indexOf("part('loop'"), source.lastIndexOf('fs.writeFileSync'));
  const built = (a) => a.includes('entries[0].isIntersecting') || a.includes('    });\n    this._intersectionObserver.observe(this);');
  new Function('part', 'rep', parts)((name, fn) => fn(), (a, b, n) => { if (!built(a)) rep(a, b, n); });
  rep('this._isVisible = entries[0].intersectionRatio > 0;', 'this._isVisible = entries[entries.length - 1].intersectionRatio > 0;');
}

// Bugs (B1-B4, B6)
rep('pxl.removeFromArray(this.childList, child);', 'const at = this.childList.indexOf(child); if (at !== -1) this.childList.splice(at, 1);', 2);
rep('pxl.removeFromArray(this.layers, layer);', 'const at = this.layers.indexOf(layer); if (at !== -1) this.layers.splice(at, 1);');
rep('pxl.parseAttributeValue = function(value) {', 'pxl.parseAttributeValue = function(value) {\n  value = value.trim() || value;');
rep("static STYLES = ':host { display: block; position: absolute; inset: 0; } ' +", "static STYLES = ':host { display: block; position: absolute; inset: 0; } :host([hidden]) { display: block !important; } ' +");
rep('${size}px ${font}`;', "${size}px ${String(font).split(',').map((f) => (/^[^'\"]*(^|\\s)\\d/.test(f.trim()) ? JSON.stringify(f.trim()) : f)).join(',')}`;");
rep("this._ctx = this._canvas.getContext('2d');", "this._ctx = this._canvas.getContext('2d');\n    this._canvas.addEventListener('contextrestored', () => this.resize(this._canvas.width, this._canvas.height, this.dpr));");

// S1: a filter only works on the shape's box plus its reach
rep('  // State that acts on the whole shape. alpha is left out', `  // Device pixels a filter and a shadow paint beyond the shape: 3 x every length in the filter, plus the shadow; -1: unknown
  // (url(), calc(), lengths in other units than px, masks that erase outside)
  filterReach(k) {
    const { filter, mask } = this.values;
    if (filter === 'none' || mask === 'source-in' || mask === 'source-out' || mask === 'destination-in' || mask === 'destination-atop' || mask === 'copy') return -1;
    return this.effectReach(k);
  }
  // The same without the masks: how far outside the layer a shape can lie and still paint into it
  effectReach(k) {
    const { filter, shadowcolor, shadowblur, shadowx, shadowy } = this.values;
    const text = this.resolveFilter(filter, k);
    if (text !== this._reachText) {
      this._reachText = text; let sum = 0;
      for (const m of text.matchAll(/(-?[\\d.]+(?:e[-+]?\\d+)?)px/gi)) sum += Math.abs(m[1]);
      this._reach = /url\\(|calc|min\\(|max\\(|clamp|var\\(/i.test(text) || /[\\d.](?!px|deg|rad|turn|grad|e[-+]?\\d)[a-z]/i.test(text.replace(/#[\\da-f]+/gi, '')) ? -1 : Math.ceil(sum * 3) + 2;
    }
    if (this._reach < 0 || !shadowcolor || shadowcolor === 'none' || shadowcolor === 'transparent') return this._reach;
    return this._reach + Math.ceil((Math.max(Math.abs(shadowx), Math.abs(shadowy)) + shadowblur * 2) * k);
  }
  clipFilter(ctx, u) {
    const k = u * this.parentLayer.dpr, reach = this.filterReach(k);
    if (!(reach >= 0) || !this.hasBoxBeforeDraw() || !this.prepare(ctx) || !this.measureDevice(k, ctx.canvas.width, ctx.canvas.height, reach)) return;
    const m = this.getGlobalMatrix(), d = pxl._deviceBox;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.rect(d[0], d[1], d[2] - d[0], d[3] - d[1]); ctx.clip();
    const p = this.parentContainer.getGlobalMatrix(); ctx.setTransform(p[0] * k, p[1] * k, p[2] * k, p[3] * k, p[4] * k, p[5] * k);
  }
  // The shape's box in device pixels, larger by grow, within the canvas and reach pixels around it
  measureDevice(k, w, h, reach, grow = reach) {
    const m = this.getGlobalMatrix(), box = this.getHitBox(), pad = this.hitPadding(), d = pxl._deviceBox;
    const l = box.left - pad, r = box.right + pad, t = box.top - pad, b = box.bottom + pad;
    const xl = m[0] * l, xr = m[0] * r, xt = m[2] * t + m[4], xb = m[2] * b + m[4], yl = m[1] * l, yr = m[1] * r, yt = m[3] * t + m[5], yb = m[3] * b + m[5];
    d[0] = Math.max(-reach, Math.floor(Math.min(xl + xt, xr + xt, xl + xb, xr + xb) * k) - 1 - grow); d[2] = Math.min(w + reach, Math.ceil(Math.max(xl + xt, xr + xt, xl + xb, xr + xb) * k) + 1 + grow);
    d[1] = Math.max(-reach, Math.floor(Math.min(yl + yt, yr + yt, yl + yb, yr + yb) * k) - 1 - grow); d[3] = Math.min(h + reach, Math.ceil(Math.max(yl + yt, yr + yt, yl + yb, yr + yb) * k) + 1 + grow);
    return d[2] > d[0] && d[3] > d[1];
  }

  // State that acts on the whole shape. alpha is left out`);
rep('pxl.Shape = class Shape', 'pxl._deviceBox = new Float64Array(4);\npxl._iso = { list: [], next: 0, layer: null, frame: -1, x: 0, y: 0, row: 0 };\npxl.Shape = class Shape');
rep('      pxl.applyContextState(ctx, u, this.values, this);\n      this.draw(ctx);', "      if (this.values.filter !== 'none') this.clipFilter(ctx, u);\n      pxl.applyContextState(ctx, u, this.values, this);\n      this.draw(ctx);");
// S2: as many of the coming isolated shapes as fit are drawn onto the scratch canvas together, before the first is composited
const a = s.indexOf('  renderIsolated(ctx, u) {'), b = s.indexOf('  // Runs on the scratch canvas before an isolated shape', a);
s = s.slice(0, a) + `  renderIsolated(ctx, u) {
    const iso = pxl._iso, layer = this.parentLayer, canvas = ctx.canvas;
    if (iso.layer !== layer || iso.frame !== pxl._frame) { iso.layer = layer; iso.frame = pxl._frame; iso.next = 0; iso.list.length = 0; this.collectIsolated(layer, iso.list); }
    if (this._batchFrame !== pxl._frame) {
      const scratch = pxl.getIsolationContext(canvas.width, canvas.height); scratch.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height); iso.x = iso.y = iso.row = 0;
      while (iso.next < iso.list.length && iso.list[iso.next].drawOnScratch(scratch, u, canvas.width, canvas.height)) iso.next++;
    }
    if (this._batchFrame !== pxl._frame || !(this._bw > 0)) return;
    const k = u * layer.dpr;
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const reach = this.filterReach(k);
      if (reach >= 0) { ctx.beginPath(); ctx.rect(this._bx - reach, this._by - reach, this._bw + 2 * reach, this._bh + 2 * reach); ctx.clip(); }
      pxl.applyCompositingState(ctx, u, this.values, this);
      ctx.drawImage(pxl._isolationContext.canvas, this._sx, this._sy, this._bw, this._bh, this._bx, this._by, this._bw, this._bh);
    } catch (error) { this.reportError(error); } finally { ctx.restore(); }
  }
  collectIsolated(container, list) {
    for (const child of container.childList) {
      if (child.values.hidden || child._failedFrame === pxl._frame) continue;
      if (child.childList !== null) this.collectIsolated(child, list); else if (child.draw && child.needsIsolation()) list.push(child);
    }
  }
  // false: no room left in this batch
  drawOnScratch(scratch, u, w, h) {
    const iso = pxl._iso, k = u * this.parentLayer.dpr, m = this.getGlobalMatrix(), d = pxl._deviceBox; this._bw = 0;
    scratch.save();
    try {
      if (!this.prepare(scratch)) { this._batchFrame = pxl._frame; return true; }
      if (this.hasBoxBeforeDraw()) {
        if (!this.measureDevice(k, w, h, ${process.env.NO_B13 ? '0' : 'Math.max(0, this.effectReach(k)), 0'}) || !(d[2] - d[0] > 0)) { this._batchFrame = pxl._frame; return true; }
      } else { d[0] = d[1] = 0; d[2] = w; d[3] = h; }
      const bw = d[2] - d[0], bh = d[3] - d[1];
      if (iso.x > 0 && iso.x + bw > scratch.canvas.width) { iso.x = 0; iso.y += iso.row; iso.row = 0; }
      // Doesn't fit: a new batch. With its effect's reach beyond the layer's edges, a box can be larger than the layer: then the canvas grows
      if (iso.y + bh > scratch.canvas.height || iso.x + bw > scratch.canvas.width) {
        if (iso.x > 0 || iso.y > 0) return false;
        pxl.getIsolationContext(bw, bh); scratch.save(); this.prepare(scratch); // a new size resets the saved state
      }
      this._bx = d[0]; this._by = d[1]; this._bh = bh; this._sx = iso.x; this._sy = iso.y; iso.x += bw; iso.row = Math.max(iso.row, bh); this._batchFrame = pxl._frame;
      scratch.setTransform(1, 0, 0, 1, 0, 0); scratch.beginPath(); scratch.rect(this._sx, this._sy, bw, bh); scratch.clip();
      scratch.setTransform(m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k - d[0] + this._sx, m[5] * k - d[1] + this._sy);
      this.draw(scratch); this._bw = bw;
    } catch (error) { this._batchFrame = pxl._frame; this.reportError(error); } finally { scratch.restore(); }
    return true;
  }

` + s.slice(b);
// B5, D6: a transform value that isn't a finite number draws nothing
rep('pxl.hasTransform = function(values) {', 'pxl.isPlaced = function(v) { return Number.isFinite(v.x + v.y + v.dx + v.dy + v.rotate + v.zoom + v.scalex + v.scaley + v.skewx + v.skewy); };\npxl.hasTransform = function(values) {');
s = s.split('if (this._failedFrame === pxl._frame || this.values.hidden) return;\n').join('if (this._failedFrame === pxl._frame || this.values.hidden || !pxl.isPlaced(this.values)) return;\n');

if (process.env.NO_D6) rep('pxl.isPlaced = function(v) {', 'pxl.isPlaced = function(v) { return true;');

// Bugs (B7-B10)
rep('      this._x = (e.clientX - rect.left - this.stage.clientLeft) / unit;\n      this._y = (e.clientY - rect.top - this.stage.clientTop) / unit;', '      const scale = this.stage.offsetWidth > 0 && rect.width > 0 ? rect.width / this.stage.offsetWidth : 1;\n      this._x = ((e.clientX - rect.left) / scale - this.stage.clientLeft) / unit;\n      this._y = ((e.clientY - rect.top) / scale - this.stage.clientTop) / unit;');
rep("this.handlers[type] = source ? pxl.compileHandler(this, name, source) : null;", "this.handlers[type] = null;\n    try {\n      if (source) this.handlers[type] = pxl.compileHandler(this, name, source);\n    } catch (error) {\n      console.error(`[pxl] ${pxl.describe(this)} ${name} doesn't compile: ${source}`, error);\n    }");
rep('    if (step <= 0) return; // the line loops would never end', '    const g = this.getGlobalMatrix(), scale = Math.sqrt(Math.abs(g[0] * g[3] - g[1] * g[2])) * this.stage.unit * this.parentLayer.dpr;\n    if (!(step > 0) || step * scale < 1) return;');
rep('    this.stage?.interaction.releaseElement(this);\n    this.stage = null;', '    this.stage?.interaction.releaseElement(this);\n    this.stage = null;\n    this.parentLayer = null;');

// L10, D1: a stage out of view runs no frames of its own, so a change of an id that an expression with t reads must wake it, too
rep('      if (!fn.isMotion) continue;\n', '      if (this.stage) for (const id of fn.sourceIds) this.stage.scheduler._idsRead.add(id);\n      if (!fn.isMotion) continue;\n');

// D6: a group with an invalid position isn't drawn, but what is inside it is still updated
{
  const update = 'if (this._failedFrame === pxl._frame || this.values.hidden || !pxl.isPlaced(this.values)) return;\n    for (let i = 0; i < this.childList.length; i++) {\n      this.childList[i].update(t);';
  rep(update, update.replace(' || !pxl.isPlaced(this.values)', ''));
}

// S3: the leading children of a layer that didn't change for some draws are kept as one picture and copied instead of drawn. EAGER=1
// keeps them at once, whatever they cost, to compare pictures. pxl._snapUsed counts the copies for the test pages
if (!process.env.NO_S3) {
const still = process.env.EAGER ? 0 : 3, cost = process.env.EAGER ? 0 : 15;
rep('    this.dpr = 1; // set by the stage;', '    this._isReset = true; this._drawCount = 0; this._least = Infinity; this._still = 0; this._snap = null; this._snapCount = 0; this._drawFrom = 0;\n    this.dpr = 1; // set by the stage;');
// whoever changed: only the direct child of the layer above it counts as changed
rep('  invalidateLayer() {\n    const layer = this.parentLayer;\n    if (layer !== null && !layer.isDirty && !this.isInHiddenContainer()) layer.invalidate();\n  }',
    '  invalidateLayer() {\n    const layer = this.parentLayer;\n    if (layer === null || this.isInHiddenContainer()) return;\n    layer.touch(this);\n    if (!layer.isDirty) layer.invalidate(false);\n  }');
rep('    if (this.affectsPixels(name) && !this.isInHiddenContainer()) {\n      this.parentLayer?.invalidate();', '    if (this.affectsPixels(name) && !this.isInHiddenContainer()) {\n      this.parentLayer?.touch(this);\n      this.parentLayer?.invalidate(false);');
rep('  // Called by the layer itself and by everything inside it\n  invalidate() {\n    this.isDirty = true;', `  touch(element) {
    let top = element;
    while (top !== null && top !== this && top.parentContainer !== this) top = top.parentContainer;
    if (top === null || top === this) this._isReset = true;
    else top._touchedDraw = this._drawCount;
  }

  // Called by the layer itself and by everything inside it
  invalidate(isReset = true) {
    this.isDirty = true;
    if (isReset) this._isReset = true;`);
rep("    ctx.save();\n    ctx.scale(u, u);\n    if (pxl.hasTransform(this.values)) pxl.applyTransformState(ctx, this.values);\n    for (let i = 0; i < this.childList.length; i++) {\n      this.childList[i].render(ctx, u);\n    }\n    ctx.restore();", `    const list = this.childList, canvas = this._canvas;
    let same = 0; // the leading children that didn't change since the last draw
    if (this._isReset) { this._least = Infinity; this._still = 0; this._snapCount = 0; }
    else while (same < list.length && list[same]._touchedDraw !== this._drawCount) same++;
    if (same < this._snapCount) this._snapCount = 0;
    if (same < this._least) { this._least = same; this._still = 0; } else if (!this._isReset) this._still++;
    this._isReset = false;
    this._drawCount++;
    let from = 0, take = -1;
    if (this._snapCount > 0) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this._snap, 0, 0); ctx.restore(); from = this._snapCount; pxl._snapUsed = (pxl._snapUsed || 0) + 1; }
    else if (this._still >= ${still} && this._least < Infinity) {
      if (this._least > 0 && this.stillCost(this._least) >= ${cost}) take = this._least;
      else { this._least = same; this._still = ${still === 0 ? 0 : -20}; } // looked at again later
    }
    this._drawFrom = from;
    ctx.save();
    ctx.scale(u, u);
    if (pxl.hasTransform(this.values)) pxl.applyTransformState(ctx, this.values);
    for (let i = from; i < list.length; i++) {
      if (i === take) this.takeSnap(i);
      list[i].render(ctx, u);
    }
    if (take === list.length) this.takeSnap(take);
    ctx.restore();
  }
  takeSnap(count) {
    const canvas = this._canvas;
    if (this._snap === null) this._snap = document.createElement('canvas');
    const snap = this._snap, sctx = snap.getContext('2d');
    if (snap.width !== canvas.width || snap.height !== canvas.height) { snap.width = canvas.width; snap.height = canvas.height; } else sctx.clearRect(0, 0, snap.width, snap.height);
    sctx.drawImage(canvas, 0, 0);
    this._snapCount = count;
  }
  // Roughly what drawing the first n children costs, in plain shapes
  stillCost(n, list = this.childList) {
    let cost = 0;
    for (let i = 0; i < n; i++) {
      const c = list[i], v = c.values;
      if (v.hidden) continue;
      if (c.childList) { cost += this.stillCost(c.childList.length, c.childList); continue; }
      cost += 1;
      if (v.filter !== 'none' && v.filter !== undefined) cost += 20;
      if (c.needsIsolation && c.needsIsolation()) cost += 10;
      if (v.shadowblur > 0) cost += 5;
      if (c.localName === 'pxl-grid') cost += 20;
    }
    return cost;`);
rep('for (const child of container.childList) {\n      if (child.values.hidden || child._failedFrame', 'for (const child of container === this.parentLayer ? container.childList.slice(container._drawFrom) : container.childList) {\n      if (child.values.hidden || child._failedFrame');
}

// B11: an invalid alpha, blend or filter of a layer keeps the last valid one: the browser ignores the assignment
rep('this._canvas.style.opacity = alpha;', "this._canvas.style.opacity = '';\n      this._canvas.style.opacity = alpha;"); rep('this._canvas.style.mixBlendMode = cssBlend;', "this._canvas.style.mixBlendMode = '';\n      this._canvas.style.mixBlendMode = cssBlend;"); rep('this._canvas.style.filter = filterStr;', "this._canvas.style.filter = '';\n      this._canvas.style.filter = filterStr;");
// B14: a new ratio changes the stage's height, and a grid is drawn up to it, also when the page's CSS keeps the stage's size
rep("      this.values.height = 1000 / this._parsedRatio;\n      pxl.markChanged(this);\n", "      this.values.height = 1000 / this._parsedRatio;\n      pxl.markChanged(this);\n      this.invalidateLayers();\n");
const NAME = ['NO_D6', 'NO_S3', 'NO_B13', 'EAGER'].filter((n) => process.env[n]).map((n) => '_' + n.toLowerCase()).join('');
fs.writeFileSync(path.join(ROOT, 'scratch', `pxl_trial${NAME}.js`), s);
