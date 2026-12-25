pxl.Group = class Group extends pxl.PxlNode {
  // The pxl-on-* handlers are attributes without a value, so they aren't in defaults
  static get observedAttributes() {
    return [...super.observedAttributes, ...Object.keys(pxl.HANDLER_EVENTS)];
  }

  static defaults = { ...pxl.TRANSFORM_DEFAULTS, visible: true, hidden: false };

  constructor() {
    super();
    // Runtime state written by the interaction engine: true while a shape inside the group is hovered or pressed,
    // like :hover on a parent. Values (ref.<id>.isHovered), but not attributes
    this.values.isHovered = false;
    this.values.isPressed = false;

    this.childList = []; // groups and shapes
    this._isOrderDirty = false; // children were added or left: childList is collected anew in the next update
    this._leftCount = 0; // children that left and are still in childList
    // pxl-on-* listeners by DOM event type (PxlNode.setHandler()): events from the shapes inside bubble up to them
    this.handlers = pxl.createHandlers();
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

  // The box around the visible shapes inside (PxlNode.pageRect())
  getBoundingClientRect() {
    return this.pageRect();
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

  // Adds the isolated shapes in here to the list, in drawing order (pxl.Isolation)
  collectIsolated(list) {
    if (!this.isDrawn()) return;
    for (let i = 0; i < this.childList.length; i++) this.childList[i].collectIsolated(list);
  }

  // Draw phase, into the parent layer's canvas. Without a valid position nothing inside is drawn, but it is updated: others
  // may read it.
  render(ctx, u) {
    if (!this.isDrawn()) return;

    const hasTransform = pxl.hasTransform(this.values);
    if (hasTransform) {
      ctx.save();
      pxl.applyTransformState(ctx, this.values);
    }
    for (let i = 0; i < this.childList.length; i++) {
      this.childList[i].render(ctx, u);
    }
    if (hasTransform) ctx.restore();
  }
};
customElements.define('pxl-group', pxl.Group);
