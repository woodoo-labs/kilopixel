// A plain group only moves its shapes. A group with an effect becomes one picture: its shapes are drawn together onto the
// scratch canvas, and the effects apply to the finished picture (isolation.js; design/done/2026-12-26_group_effects_plan.md).
pxl.Group = class Group extends pxl.EffectNode {
  static defaults = { ...pxl.TRANSFORM_DEFAULTS, ...pxl.EFFECT_DEFAULTS, visible: true, hidden: false };

  constructor() {
    super();
    this.childList = []; // groups and shapes
    this._isOrderDirty = false; // children were added or left: childList is collected anew in the next update
    this._leftCount = 0; // children that left and are still in childList
    this._setEffects = null; // the names of the effects that are set, also with their default value (a Set, on first use)
  }

  // An effect counts as soon as it is set (needsIsolation()). Set to its default it changes no value, so the layer is told
  // here.
  setValue(name, value) {
    super.setValue(name, value);
    if (!(name in pxl.EFFECT_DEFAULTS)) return;
    const effects = this._setEffects ??= new Set(), count = effects.size;
    if (value === null) effects.delete(name);
    else effects.add(name);
    if (effects.size !== count) this.invalidateLayer();
  }

  // Called once per connect (PxlNode.connectedCallback); no includes() check, which made inserting n children quadratic
  registerChild(child) {
    this.childList.push(child);
    this._isOrderDirty = true;
    this.parentLayer?.invalidate();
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
    this.parentLayer?.invalidate();
  }

  extendBounds(bounds) {
    if (this.isHidden()) return;
    for (let i = 0; i < this.childList.length; i++) {
      if (pxl.isChildOf(this.childList[i], this)) this.childList[i].extendBounds(bounds);
    }
  }

  // Update phase. A failing expression skips the group with its children for this frame (also in the draw phase).
  // A hidden group doesn't evaluate its children: their values that follow t stay as they are until it is shown.
  update(t) {
    if (this.isResting()) return;
    if (this._isOrderDirty) this.collectChildren();

    try {
      this.evaluateAnimations(t);
    } catch (error) {
      this._failedFrame = pxl._frame;
      this.reportError(error);
      return;
    }

    // Also when it failed as a source in part 1 of the update phase (PxlNode.updateAsSource())
    if (this._failedFrame === pxl._frame || this.isHidden()) return;
    for (let i = 0; i < this.childList.length; i++) {
      this.childList[i].update(t);
    }
  }

  // --- One Picture ---

  // Whether the group is drawn as one picture: for an effect that shows, and for a mask directly inside, which cuts only its
  // own group. And for a blend inside as soon as an effect is set: if it counted only while alpha is below 1, the colors
  // would jump at the end of a fade.
  needsIsolation() {
    if (this.values.alpha < 1 || this.hasCompositingState()) return true;
    for (let i = 0; i < this.childList.length; i++) {
      const mask = this.childList[i].values.mask;
      if (mask !== undefined && mask !== 'none') return true; // undefined: a variable
    }
    return this._setEffects !== null && this._setEffects.size > 0 && this.hasBlendInside();
  }

  // Whether something inside mixes with what is below the group, also from within plain groups
  hasBlendInside() {
    for (let i = 0; i < this.childList.length; i++) {
      const child = this.childList[i], blend = child.values.blend;
      if (blend !== undefined && blend !== 'source-over') return true;
      if (child.childList !== null && !child.needsIsolation() && child.hasBlendInside()) return true;
    }
    return false;
  }

  // Nothing to see, and nothing erased around it
  isTransparent() {
    return this.values.alpha <= 0 && !pxl.ERASING_MASKS.has(this.values.mask);
  }

  // Adds itself, or as a plain group the isolated shapes and groups in it, to the list, in drawing order (pxl.Isolation)
  collectIsolated(list) {
    if (!this.isDrawn() || this.isTransparent()) return;
    if (this.needsIsolation()) list.push(this);
    else this.collectInside(list);
  }

  collectInside(list) {
    for (let i = 0; i < this.childList.length; i++) this.childList[i].collectIsolated(list);
  }

  // Writes the box of all that is drawn inside into pxl._deviceBox, as a shape does with its own. False: nothing to draw.
  measureDeviceBox(k, canvas) {
    const b = pxl._groupBox;
    b[0] = b[1] = Infinity;
    b[2] = b[3] = -Infinity;
    const isKnown = this.extendInside(k, 0);
    pxl._deviceBox.set(b);
    return this.clampDeviceBox(k, canvas, isKnown);
  }

  // Extends pxl._groupBox by the shapes inside, with reach device pixels around them. False: a box isn't known. All are
  // asked all the same, because it lays out the texts.
  extendInside(k, reach) {
    let isKnown = true;
    for (let i = 0; i < this.childList.length; i++) {
      if (!this.childList[i].extendGroupBox(k, reach)) isKnown = false;
    }
    return isKnown;
  }

  extendGroupBox(k, reach) {
    if (!this.isDrawn()) return true;
    const filterReach = this.reachOfFilter(k);
    const isKnown = this.extendInside(k, reach + Math.max(0, filterReach) + this.reachOfShadow(k));
    return isKnown && filterReach >= 0;
  }

  // Which clip the scratch canvas gets (pxl.clipPolygon())
  mayStrokeArc() {
    for (let i = 0; i < this.childList.length; i++) {
      if (this.childList[i].mayStrokeArc()) return true;
    }
    return false;
  }

  // Draw phase, onto the parent layer's canvas or the picture of a group around it. Without a valid position nothing inside
  // is drawn, but it is updated: others may read it.
  render(ctx, u) {
    if (!this.isDrawn()) return;
    if (this.isTransparent()) {
      // Faded out it costs no drawing. Its texts are laid out, because they can still be clicked.
      this.extendInside(u * this.parentLayer.dpr, 0);
      return;
    }
    if (this.needsIsolation()) {
      pxl.isolation.render(this, ctx, u);
      return;
    }
    const hasTransform = pxl.hasTransform(this.values);
    if (hasTransform) {
      ctx.save();
      pxl.applyTransformState(ctx, this.values);
    }
    this.renderInside(ctx, u);
    if (hasTransform) ctx.restore();
  }

  renderInside(ctx, u) {
    for (let i = 0; i < this.childList.length; i++) {
      this.childList[i].render(ctx, u);
    }
  }
};
customElements.define('pxl-group', pxl.Group);
