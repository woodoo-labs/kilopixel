// node make_prototype.js: writes scratch/pxl_prototype.js, the dist/pxl.js of commit 2683952 with the designs of the plan as text
// replacements (src/ is untouched). SKIP=same,hover leaves parts out. A throwaway: the build writes them properly.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..');
let s = execSync('git show 2683952:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }).toString();
const skip = (process.env.SKIP || '').split(',');
const part = (name, fn) => { if (!skip.includes(name)) fn(); };
const rep = (a, b, n = 1) => { const c = s.split(a).length - 1; if (c !== n) throw new Error(`${c}× instead of ${n}×: ${a}`); s = s.replaceAll(a, () => b); };

part('loop', () => { // a moved stage keeps one frame loop
  rep('    this._isUpdatePending = false;\n    this._isRendering = false;', '    this._isUpdatePending = false;\n    this._frameRequest = 0;\n    this._isRendering = false;');
  rep('    requestAnimationFrame(this._frameCallback);', '    this._frameRequest = requestAnimationFrame(this._frameCallback);');
  rep('    this._resizeObserver = null;\n    this._isUpdatePending = false;', '    this._resizeObserver = null;\n    cancelAnimationFrame(this._frameRequest);\n    this._isUpdatePending = false;');
});
part('view', () => { // newest entry; in view only with visible area
  rep('this._isVisible = entries[0].isIntersecting;', 'this._isVisible = entries[entries.length - 1].intersectionRatio > 0;');
  rep('      this.requestRender();\n    });\n    this._intersectionObserver.observe(this);', '      this.requestRender();\n    }, { threshold: [0, 0.000001] });\n    this._intersectionObserver.observe(this);');
});
part('same', () => { // NaN, equal gradients and equal arrays are no change
  rep('pxl.isSpatialKey = function(key) {', `pxl.isSameValue = function(a, b) {
  if (typeof b === 'number') return a !== a && b !== b;
  if (typeof b !== 'object' || a === null || b === null || typeof a !== 'object') return false;
  if (b.isGradient === true) {
    return a.isGradient === true && a.type === b.type && a.angle === b.angle && a.x0 === b.x0 && a.y0 === b.y0 && a.r0 === b.r0 &&
      a.x1 === b.x1 && a.y1 === b.y1 && a.r1 === b.r1 && a.x2 === b.x2 && a.y2 === b.y2 &&
      a.startAngle === b.startAngle && a.cx === b.cx && a.cy === b.cy && pxl.hasSameStops(a.stops, b.stops);
  }
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i] || typeof b[i] === 'object') return false; // objects may have changed inside
  return true;
};
pxl.hasSameStops = function(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i].offset !== b[i].offset || a[i].color !== b[i].color) return false;
  return true;
};

pxl.isSpatialKey = function(key) {`);
  rep('      if (this.values[key] !== newVal) {', '      const oldVal = this.values[key];\n      if (oldVal !== newVal && (typeof newVal === "number" ? newVal === newVal || oldVal === oldVal : !pxl.isSameValue(oldVal, newVal))) {', 2);
});
part('errors', () => { // one failing attribute: reported, the others go on; also while connecting and in setAttribute()
  rep('      const newVal = this.evaluateExpression(key, 0);', '      let newVal;\n      try {\n        newVal = this.evaluateExpression(key, 0);\n      } catch (error) {\n        this.reportError(error);\n        continue;\n      }');
  rep('    if (element.isConnected) element.values[name] = element.evaluateExpression(name, 0);', '    if (element.isConnected) {\n      try { element.values[name] = element.evaluateExpression(name, 0); } catch (error) { element.reportError(error); }\n    }');
});
part('hiddenDraw', () => { // a change inside a hidden container redraws nothing: one walk up per changed element
  rep('    if (pixelsChanged) this.parentLayer?.invalidate();\n    else this.compositingChanged();', '    if (pixelsChanged) this.invalidateLayer();\n    else this.compositingChanged();');
  rep('    if (pixelsChanged) this.parentLayer?.invalidate();\n    else if (animatedValuesChanged) this.compositingChanged();', '    if (pixelsChanged) this.invalidateLayer();\n    else if (animatedValuesChanged) this.compositingChanged();');
  rep('    if (this.affectsPixels(name)) {\n      this.parentLayer?.invalidate();\n    } else {', '    if (this.affectsPixels(name) && !this.isInHiddenContainer()) {\n      this.parentLayer?.invalidate();\n    } else {');
  rep('  // A changed value that leaves the pixels as they are but needs new CSS', '  invalidateLayer() {\n    const layer = this.parentLayer;\n    if (layer !== null && !layer.isDirty && !this.isInHiddenContainer()) layer.invalidate();\n  }\n\n  // A changed value that leaves the pixels as they are but needs new CSS');
  rep('    pxl.markChanged(this);\n    this.parentLayer?.invalidate();\n  }', '    pxl.markChanged(this);\n    if (!this.values.hidden) this.invalidateLayer();\n    if (this.isAnimated) this.parentLayer?.wake();\n  }');
});
part('registry', () => rep('  pxl._registryVersion = ++pxl._changeCounter;\n  if (pxl._readIds.has(id)) {', '  pxl._changeCounter++;\n  if (pxl._readIds.has(id)) {\n    pxl._registryVersion = pxl._changeCounter;'));
part('motionStage', () => { // an element moved to another stage: its motion times belong to the old clock
  rep('    this._motions = null;\n', '    this._motions = null;\n    this._motionStage = null;\n');
  rep('    // Reactive attributes are evaluated now:', '    if (this._motions !== null && this._motionStage !== this.stage) for (const key in this._motions) for (const slot of this._motions[key]) if (slot) slot[4] = NaN;\n    this._motionStage = this.stage;\n    // Reactive attributes are evaluated now:');
});
part('toLocal', () => rep('    if (pxl.isSpatialKey(name)) this.setLocalMatrixDirty();\n    pxl.markChanged(this);', '    if (pxl.isSpatialKey(name)) {\n      this.setLocalMatrixDirty();\n      if (this.childList !== null) this.stage?.requestRender();\n    }\n    pxl.markChanged(this);'));
part('sources', () => { // an animated source keeps the frames coming, wherever it is (hidden group, throttled layer)
  rep('    this._hadMotion = false;\n  }', '    this._hadMotion = false;\n    this.hasAnimatedSource = false;\n  }');
  rep('    for (let i = 0; i < order.length; i++) order[i].updateAsSource(t);', '    this.hasAnimatedSource = false;\n    for (let i = 0; i < order.length; i++) {\n      if (order[i].isAnimated) this.hasAnimatedSource = true;\n      order[i].updateAsSource(t);\n    }');
  rep('    if (this.scheduler.hasMotion) return t;', '    if (this.scheduler.hasMotion || this.scheduler.hasAnimatedSource) return t;');
});
part('rest', () => { // a hidden element rests unless others read it or its hidden uses t
  rep("    if (this.isAnimated) this.parentLayer?.markAnimated();\n", "    if (this.values.hidden === true && this.orderStage === null && !this.animatedAttributeKeys.includes('hidden') && !this.hasTimedMotion) return false;\n    if (this.isAnimated) this.parentLayer?.markAnimated();\n");
  rep("if (key === 'hidden' && !newVal && this.childList !== null) this.parentLayer?.containerShown();", "if (key === 'hidden' && !newVal && (this.childList !== null || this.isAnimated)) this.parentLayer?.containerShown();");
});
part('sort', () => { // children in DOM order: one walk instead of a sort; the order of sources: only cycles need DOM order
  rep('pxl.isSpatialKey = function(key) {', `pxl.collectChildren = function(container) {
  const list = container.childList;
  let n = 0;
  let node = container.firstElementChild;
  while (node !== null) {
    if (node.parentContainer === container) list[n++] = node;
    let next = node.childList instanceof Array ? null : node.firstElementChild;
    while (next === null && node !== container) { next = node.nextElementSibling; if (next === null) node = node.parentElement; }
    node = next;
  }
  if (n !== list.length) throw new Error('collectChildren ' + n + ' of ' + list.length);
};

pxl.isSpatialKey = function(key) {`);
  rep('      this.childList.sort(pxl.sortByDOMPosition);', '      pxl.collectChildren(this);', 2);
  rep('    nodes.sort(pxl.sortByDOMPosition);\n', '');
  rep('    for (const node of nodes) {\n      if (inDegree.get(node) > 0) sorted.push(node);\n    }', '    const cycle = nodes.filter((node) => inDegree.get(node) > 0).sort(pxl.sortByDOMPosition);\n    for (const node of cycle) sorted.push(node);');
});
part('paused', () => { // a stage that can't draw still updates its sources when another stage reads them
  rep('    if (!this._isVisible || this._isSizePending || this._isUpdatePending || this._isRendering) return;', '    if (this._isUpdatePending || this._isRendering) return;');
  rep('    this._frameCallback = (now) => {\n      this._isUpdatePending = false;\n', '    this._frameCallback = (now) => {\n      this._isUpdatePending = false;\n      if (!this._isVisible || this._isSizePending) {\n        this.updateUnseen();\n        return;\n      }\n');
  rep('  runFrame(t) {', `  updateUnseen() {
    if (!this.scheduler.isReadOutside()) return;
    pxl._frame++;
    this._isRendering = true;
    try {
      this.scheduler.evaluateSources(this._clock);
    } finally {
      this._isRendering = false;
    }
  }

  runFrame(t) {`);
  rep('  // A change of the element with this id asks the stage for a frame (pxl.wakeReaders())\n', `  isReadOutside() {
    if (this._builtOrderVersion !== pxl._orderVersion) this.buildOrder();
    for (const stage of pxl.stages) {
      if (stage === this.stage) continue;
      for (let i = 0; i < this._order.length; i++) if (this._order[i].registeredId !== null && stage.scheduler.readsId(this._order[i].registeredId)) return true;
    }
    return false;
  }

  // A change of the element with this id asks the stage for a frame (pxl.wakeReaders())
`);
});
part('hover', () => { // one more hit test after the last change under a resting pointer
  rep('    this._lastHitTime = -1e9;', '    this.isPictureNewer = false;\n    this._lastHitTime = -1e9;');
  rep('        this._lastHitTime = now;\n', '        this._lastHitTime = now;\n        this.isPictureNewer = false;\n');
  rep('  process() {\n', '  pictureChanged() {\n    if (this.stage.values.isHovered && this._isOverCanvas) this.isPictureNewer = true;\n  }\n\n  process() {\n');
  rep('      if (layer.needsRender(t) && layer.render(this.unit, t)) drew = true;', '      if (!layer.needsRender(t)) continue;\n      if (layer.isDirty) this.interaction.pictureChanged();\n      if (layer.render(this.unit, t)) drew = true;');
  rep('    const wait = this.nextFrameTime(t) - t;', '    let wait = this.nextFrameTime(t) - t;\n    if (this.interaction.isPictureNewer && wait > pxl.RESTING_HIT_INTERVAL / 1000) wait = pxl.RESTING_HIT_INTERVAL / 1000;');
});
fs.writeFileSync(path.join(ROOT, 'scratch/pxl_prototype.js'), s);
