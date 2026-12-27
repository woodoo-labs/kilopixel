// Left, top, right, bottom in stage units: PxlNode.pageRect() collects into it
pxl._bounds = new Float64Array(4);

pxl.PxlNode = class PxlNode extends HTMLElement {
  // Attribute defaults per class (read-only). Subclasses extend them: { ...Parent.defaults, ... }.
  // Also used to resolve bare / removed attributes (pxl.resolveEmptyAttribute).
  static defaults = {};
  // Attributes read as templates (pxl.parseTemplate): text where only ${…} is code. Text has ['text']; custom shapes
  // may list their own text attributes.
  static templateAttributes = [];

  // Every key of defaults is an attribute. The browser reads this once, at define time, with this = the class being
  // defined, so one getter serves every subclass, custom shapes included.
  static get observedAttributes() {
    return [...Object.keys(this.defaults), 'id'];
  }

  constructor() {
    super();
    // Before any field exists: own properties now were set before the upgrade (pxl.takeOwnProperties)
    const ownKeys = Object.keys(this);
    pxl.defineAccessors(this.constructor);

    this.expressions = {};
    this.values = {};
    Object.defineProperty(this.values, '$node', { value: this, enumerable: false, writable: false });
    // Drawn origin in the parent space: dx / dy are applied after rotate / scale / skew, so it's the local matrix translation
    Object.defineProperty(this.values, 'tx', { get: () => this.getLocalMatrix()[4], enumerable: false });
    Object.defineProperty(this.values, 'ty', { get: () => this.getLocalMatrix()[5], enumerable: false });
    Object.assign(this.expressions, this.constructor.defaults);
    Object.assign(this.values, this.constructor.defaults);

    this.animatedAttributeKeys = [];
    this.reactiveAttributeKeys = [];
    this.isAnimated = false;

    // Versions (pxl._changeCounter): the count at this element's last change that someone reads, and at the last
    // evaluation of its reactive values. A source with a newer version makes them out of date (isOutOfDate()).
    this.changeVersion = 0;
    this._seenVersion = 0;
    // The ids the reactive values (and those with motion and t) read, and whether any expression uses toLocal();
    // collected when the expressions change (collectSources()), so the check per frame touches one array instead of
    // every expression
    this.sourceIds = [];
    this.hasToLocal = false;
    // Motion (src/motion.js): the slots per attribute, created on first use, and whether a reactive value is on its way,
    // which makes the element out of date in every frame until it arrives
    this._motions = null;
    this._isMoving = false;
    this._motionStage = null; // the stage whose clock the slots follow
    // Whether an expression has motion and t, and whether such a value is on its way. The walk evaluates it; what is
    // hidden, which the walk skips, updateHidden() does.
    this.hasTimedMotion = false;
    this._isTimedMoving = false;
    // Frame in which evaluateAnimations() last ran: a source in the stage's order is evaluated before the walk,
    // which then skips it
    this._evaluatedFrame = -1;
    // The element's stage, set on connect and cleared on disconnect (null outside a stage): its update phase evaluates
    // the element, its interaction engine holds hover and press, and custom shapes read this.stage.unit. Written by the
    // stage's scheduler: the stage whose reader list holds the element (it drops removed readers in its next pass), and
    // the stage whose order holds it as a source (UpdateScheduler.buildOrder()). A stage, not a flag: an element
    // moved to another stage is still in the old stage's order until that stage draws again, maybe never (out of view).
    this.stage = null;
    this.listedIn = null;
    this.orderStage = null;

    // The children of a layer or group (set there); null for shapes and variables. A field on every node, so the hit
    // walk and the matrix walk read an own property instead of searching HTMLElement's prototype chain for it.
    this.childList = null;

    // Set in connectedCallback
    this.parentLayer = null;
    this.parentContainer = null;
    this.registeredId = null; // the id under which pxl.nodes holds the values (pxl.registerNode())
    this.assigningRef = null; // what ref.<id> returns in handlers (pxl.handlerRef), created on first use
    // connectedCallback has run: an id that changes from now on is moved in the registry by attributeChangedCallback.
    // During an upgrade the attributes arrive before connectedCallback, which registers the id itself.
    this._isRegistered = false;

    // Frame (pxl._frame) in which the update phase failed for this element: the draw phase of that frame skips it.
    // A frame number needs no reset, unlike a boolean.
    this._failedFrame = -1;

    // Matrices are recomputed lazily: a version counter per matrix tells children when to recompute theirs
    this._localMatrix = pxl.Matrix.create();
    this._globalMatrix = pxl.Matrix.create();
    this._isLocalMatrixDirty = true;
    this._localMatrixVersion = 0;
    this._lastLocalMatrixVersion = -1;
    this._globalMatrixVersion = 0;
    this._lastParentMatrixVersion = -1;
    // Inverse of the global matrix for hit testing, created on first use: most elements are never hit-tested
    this._inverseMatrix = null;
    this._inverseMatrixVersion = -1;

    // The element's computed CSS (pointer-events, cursor), created on first use; the browser keeps it up to date
    this._cssStyle = null;

    // Scaled filter string, cached per (filter, scale) by resolveFilter() (layers and shapes)
    this._lastFilterRaw = null;
    this._lastFilterU = 0;
    this._cachedFilterScaled = 'none';

    // Errors already reported by reportError()
    this._lastError = null;
    this._lastErrorMessage = null;
    this._errorCount = 0;

    // Properties set before the upgrade, applied in connectedCallback: [name, value, …] or null
    this._pendingProperties = ownKeys.length === 0 ? null : pxl.takeOwnProperties(this, ownKeys);
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    // id is observed for the registry (frameworks such as Angular or Alpine set it after insertion), not drawn
    if (name === 'id') {
      if (this._isRegistered) pxl.renameNode(this, oldValue, newValue);
      return;
    }
    // pxl-on-* handlers (shapes and groups observe them) are listeners, not values
    if (pxl.HANDLER_EVENTS[name] !== undefined) {
      this.setHandler(name, newValue);
      return;
    }
    // hidden is HTML's own attribute: there or not, whatever its text says. visible is the one that takes expressions.
    this.setValue(name, name === 'hidden' ? newValue !== null : newValue);
  }

  // --- Values ---

  // One path for attributes and properties (the accessors of pxl.defineAccessors()). A string is compiled like an
  // attribute (null: removed, the default); any other value is stored as it is, without parsing or compiling.
  // The same value again changes nothing: frameworks and hydration set unchanged values again.
  setValue(name, value) {
    if (Object.is(value, this.expressions[name])) return; // also NaN after NaN
    if (typeof value === 'function') {
      pxl.warnFunctionValue(this, name);
      return;
    }
    if (value === null || typeof value === 'string') {
      if (!pxl.compileAttribute(this, name, value)) return;
    } else {
      pxl.storeValue(this, name, value);
    }
    this.valueChanged(name);
  }

  // After a value changed: the animation state, the matrix, readers and the layer
  valueChanged(name) {
    this.isAnimated = this.animatedAttributeKeys.length > 0;
    if (pxl.isSpatialKey(name)) {
      this.setLocalMatrixDirty();
      // What toLocal() returns for the elements inside changed, also when nothing is redrawn (a hidden group)
      if (this.childList !== null) this.stage?.requestRender();
    }
    pxl.markChanged(this);
    if (this.affectsPixels(name)) this.invalidateLayer();
    else this.compositingChanged();
    // An animated value must be evaluated in the next frames, also when nothing is redrawn (a hidden shape, a variable)
    if (this.isAnimated) this.parentLayer?.wake();
  }

  // The element's pixels changed: its layer draws again, unless a container above is hidden (showing it redraws the layer)
  invalidateLayer() {
    if (this.parentLayer !== null && !this.isInHiddenContainer()) this.parentLayer.invalidate();
  }

  // Whether a changed value changes the pixels of the layer. A hidden element draws nothing, so only what shows it
  // counts. A layer (its alpha, blend and filter are CSS on its canvas) and a variable (its readers redraw their own
  // layers) override it.
  affectsPixels(key) {
    return key === 'hidden' || key === 'visible' || !this.isHidden();
  }

  // A changed value that leaves the pixels as they are but needs new CSS: only a layer has such values
  compositingChanged() {}

  connectedCallback() {
    // First: properties set before the upgrade (below) may already ask the stage for a frame
    this.stage = this.closest('pxl-stage');
    if (this._pendingProperties !== null) {
      const pending = this._pendingProperties;
      this._pendingProperties = null;
      pxl.setPendingProperties(this, pending);
    }

    this.parentLayer = this.closest('pxl-layer');
    // No parent element directly in a shadow root (a Lit or web component template): then there is no container
    const parent = this.parentElement;
    this.parentContainer = parent === null ? null : parent.closest('pxl-group, pxl-layer');
    this._lastParentMatrixVersion = -1; // a new parent's version may equal the old one's
    this.parentContainer?.registerChild(this);
    if (this._motionStage !== this.stage) {
      if (this._motions !== null) pxl.changeMotionClock(this._motions);
      this._motionStage = this.stage;
    }

    // Reactive attributes are evaluated now: their refs and toLocal() need the element in the DOM. Not counted as a
    // change: the element isn't registered yet, and registering it below tells its readers.
    this.evaluateReactive();
    this.collectSources();
    if (this.hasToLocal) { // a source in its stage's order, which the next frame builds anew
      pxl._orderVersion++;
      this.stage?.requestRender();
    }
    if (this.id) pxl.registerNode(this, this.id);
    this._isRegistered = true;
  }

  disconnectedCallback() {
    this._isRegistered = false;
    const id = this.registeredId;
    if (id !== null && pxl.nodes[id] === this.values) pxl.unregisterNode(id);
    this.registeredId = null;
    if (this.orderStage !== null) pxl._orderVersion++;
    if (this.listedIn !== null) pxl._changeCounter++; // the next pass over the readers drops it from their list
    this.parentContainer?.unregisterChild();
    // Hover and press inside the element pass to its nearest group still in the page, without events (the DOM sends
    // none to removed elements); nothing for a variable, and a layer's shapes find nothing left to release
    this.stage?.interaction.releaseElement(this);
    this.stage = null;
    this.parentLayer = null; // a later change must not redraw the old layer
  }

  // --- Reactive Values ---
  // Design: design/done/2026-11-20_evaluation_model_plan.md

  // Called on connect and when an expression changes (pxl.expressionsChanged()): collects the ids that the reactive
  // values and those with motion and t read, and puts the element in its stage's reader list when it has any of them or uses
  // toLocal()
  collectSources() {
    const ids = this.sourceIds;
    ids.length = 0;
    const keys = this.reactiveAttributeKeys;
    for (let i = 0; i < keys.length; i++) this.addSourceIds(this.expressions[keys[i]]);
    this.stage?.scheduler.addIds(ids);
    this.hasTimedMotion = false;
    const animatedKeys = this.animatedAttributeKeys;
    for (let i = 0; i < animatedKeys.length; i++) {
      const fn = this.expressions[animatedKeys[i]];
      // A playing stage evaluates values with t in every frame; a paused one, or one out of view, waits for a change
      this.stage?.scheduler.addIds(fn.sourceIds);
      if (!fn.isMotion) continue;
      this.hasTimedMotion = true;
      this.addSourceIds(fn);
    }
    this.hasToLocal = this.anyUsesToLocal(keys) || this.anyUsesToLocal(animatedKeys);
    if (keys.length > 0 || this.hasToLocal || this.hasTimedMotion) this.stage?.scheduler.addReader(this);
    if (this.hasTimedMotion) {
      this._isTimedMoving = true; // the next frame evaluates it, also in a hidden container
      this.stage?.scheduler.keepMoving();
    }
  }

  addSourceIds(fn) {
    const ids = this.sourceIds;
    for (let i = 0; i < fn.sourceIds.length; i++) {
      if (!ids.includes(fn.sourceIds[i])) ids.push(fn.sourceIds[i]);
    }
  }

  anyUsesToLocal(keys) {
    for (let i = 0; i < keys.length; i++) {
      if (this.expressions[keys[i]].usesToLocal) return true;
    }
    return false;
  }

  // Whether a source changed since the reactive values were last evaluated. toLocal() results also depend on the
  // containers above both elements, so they are evaluated in every frame that runs, and so are moving values.
  isOutOfDate() {
    if (this.hasToLocal || this._isMoving) return true;
    const seen = this._seenVersion;
    if (pxl._registryVersion > seen) return true;
    const ids = this.sourceIds;
    for (let i = 0; i < ids.length; i++) {
      const values = pxl.nodes[ids[i]];
      if (values !== undefined && values.$node.changeVersion > seen) return true;
    }
    return false;
  }

  // Evaluates the reactive values; returns whether one changed. One that fails keeps its value, and the others go on.
  evaluateReactive() {
    let changed = false;
    let pixelsChanged = false;
    let matrixDirtied = false;
    this._isMoving = false; // set again by evaluateMotion()
    this._seenVersion = pxl._changeCounter; // first: evaluationFailed() may ask for another try
    const keys = this.reactiveAttributeKeys;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      let newVal;
      try {
        newVal = this.evaluateExpression(key, 0);
      } catch (error) {
        this.evaluationFailed(key, error);
        continue;
      }
      const oldVal = this.values[key];
      if (oldVal === newVal || pxl.isSameValue(oldVal, newVal)) continue;
      this.values[key] = newVal;
      changed = true;
      if (key === 'visible' && newVal && (this.childList !== null || this.isAnimated)) this.parentLayer?.contentShown();
      if (this.affectsPixels(key)) pixelsChanged = true;
      if (pxl.isSpatialKey(key)) matrixDirtied = true;
    }
    if (!changed) return false;

    if (matrixDirtied) this.setLocalMatrixDirty();
    pxl.markChanged(this);
    if (!pixelsChanged) this.compositingChanged();
    else if (!this.parentLayer?.isDirty) this.invalidateLayer(); // a dirty layer is drawn in this frame anyway
    return true;
  }

  // An attribute got an expression without t (pxl.compileAttribute()): its first value. Before connectedCallback has run,
  // that evaluates it.
  evaluateNew(key) {
    if (!this._isRegistered) return;
    try {
      this.values[key] = this.evaluateExpression(key, 0);
    } catch (error) {
      this.evaluationFailed(key, error);
    }
  }

  // A reactive value failed: it keeps its last value and is tried again when something it reads changes. Outside a frame
  // (the element connects, an attribute is set), what it reads may still be missing, such as a variable further down the
  // page: then the next frame tries again, and only a failure there is reported.
  evaluationFailed(key, error) {
    if (this.stage === null || !Number.isNaN(this.stage.frameTime)) {
      this.reportError(error, key);
      return;
    }
    this._seenVersion = -1;
    pxl._changeCounter++; // or the stage's pass over its readers may be skipped
    this.stage.requestRender();
  }

  // Update phase. An element that reads itself sees its own new values in the same frame: one more round when a
  // value changed.
  updateReactive() {
    if (this.evaluateReactive() && this.readsItself()) this.evaluateReactive();
  }

  readsItself() {
    return this.registeredId !== null && this.sourceIds.includes(this.registeredId);
  }

  // Part 1 of the update phase (UpdateScheduler.evaluateOrder()), before the walk, which then skips the element's values with
  // t. A failed evaluation skips the element in both phases, as in the walk.
  updateAsSource(t) {
    try {
      this.evaluateAnimations(t);
    } catch (error) {
      this._failedFrame = pxl._frame;
      this.reportError(error);
      return;
    }
    if (this.isOutOfDate()) this.updateReactive();
  }

  evaluateAnimations(t) {
    // Keeps the stage's frame loop running while anything in the layer is animated (a layer is its own parentLayer),
    // also when the evaluation below fails: an error that depends on t may go away
    if (this.isAnimated) this.parentLayer?.markAnimated();
    // A source in the stage's order was evaluated before the walk (UpdateScheduler.evaluateOrder())
    if (this._evaluatedFrame === pxl._frame) return false;
    this._evaluatedFrame = pxl._frame;

    let animatedValuesChanged = false;
    let pixelsChanged = false;
    let matrixDirtied = false;
    const keys = this.animatedAttributeKeys;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const newVal = this.evaluateExpression(key, t);
      const oldVal = this.values[key];
      if (oldVal === newVal || pxl.isSameValue(oldVal, newVal)) continue;
      this.values[key] = newVal;
      animatedValuesChanged = true;
      if (this.affectsPixels(key)) pixelsChanged = true;
      if (pxl.isSpatialKey(key)) matrixDirtied = true;
    }

    if (matrixDirtied) this.setLocalMatrixDirty();

    if (animatedValuesChanged) pxl.markChanged(this);

    // Only a value that changed redraws the layer: a clock showing floor(t) redraws once per second, a finished
    // clamp() animation not at all (design/done/2026-11-20_evaluation_model_plan.md, step 2)
    if (!animatedValuesChanged) return false;
    if (!pixelsChanged) this.compositingChanged();
    else if (!this.parentLayer?.isDirty) this.invalidateLayer(); // a dirty layer is drawn in this frame anyway
    return true;
  }

  // A script or a handler is about to read a value. Nobody keeps the values with t of a hidden element current, nor
  // anything in a stage out of view: they are calculated now. Outside a frame, so reading doesn't move a motion on.
  refresh() {
    const stage = this.stage;
    if (stage === null || this.animatedAttributeKeys.length + this.reactiveAttributeKeys.length === 0) return;
    const isUnseen = stage.isUnseen() && Number.isNaN(stage.frameTime); // not while it is drawn by hand
    if (isUnseen) stage.scheduler.updateUnseen(stage.t);
    if (this.orderStage !== null) return; // a source is current now
    if (this.isAnimated && (isUnseen || this.isSkipped())) {
      try {
        this.evaluateAnimations(Number.isNaN(stage.frameTime) ? stage.t : stage.frameTime);
      } catch (error) {
        this.reportError(error);
      }
      this._evaluatedFrame = -1; // a frame that is running still evaluates it
    }
    if (isUnseen && this.isOutOfDate()) this.updateReactive();
  }

  // --- Motion ---
  // Design: design/done/2026-10-01_tween_animation_plan.md

  // The value of an attribute's expression; t is 0 for a reactive one, which doesn't read it
  evaluateExpression(key, t) {
    const fn = this.expressions[key];
    return fn.isMotion ? this.evaluateMotion(key, fn, t) : fn.call(this, t);
  }

  // An expression with motion calls finds their state in the slots of its attribute. A reactive one asks for frames
  // until its values arrive. One with t is evaluated in every frame anyway; it only notes that it is on its way, in
  // case its container gets hidden.
  evaluateMotion(key, fn, t) {
    if (this._motions === null) this._motions = {};
    let slots = this._motions[key];
    if (slots === undefined) slots = this._motions[key] = [];
    pxl._motionElement = this;
    pxl._motionSlots = slots;
    pxl._isMotionRunning = false;
    const value = fn.call(this, t);
    if (!pxl._isMotionRunning) return value;
    if (fn.isTimeDependent) {
      this._isTimedMoving = true;
      this.stage.scheduler.needsReaderPass = true;
    } else {
      this._isMoving = true;
      this.stage.scheduler.keepMoving();
    }
    return value;
  }

  // Part 3 of the update phase, for a hidden element with motion and t (isSkipped()): its motion goes on until it
  // arrives, and starts again when a source changes, as without t (spring(ref.open.value ? 200 : 0) + wave(2) * 20)
  updateHidden(t) {
    if (this._evaluatedFrame === pxl._frame || !(this._isTimedMoving || this.isOutOfDate())) return;
    this._isTimedMoving = false; // set again by evaluateMotion()
    try {
      this.evaluateAnimations(t);
    } catch (error) {
      this._isTimedMoving = false; // tried again when a source changes
      this.reportError(error);
    }
    if (this._isTimedMoving) this.stage.scheduler.keepMoving();
  }

  // By the attribute hidden or by visible. What is inside a hidden container: isInHiddenContainer()
  isHidden() {
    return this.values.hidden || !this.values.visible;
  }

  // The walk passes a hidden element by: its values with t stay as they are until it is shown, unless visible itself
  // follows t. A source is evaluated before the walk, hidden or not.
  isResting() {
    return this.isHidden() && (this.values.hidden || !this.animatedAttributeKeys.includes('visible'));
  }

  // Whether the walk doesn't reach the element, so that its motions with t go on in updateHidden()
  isSkipped() {
    return this.isResting() || this.isInHiddenContainer();
  }

  isInHiddenContainer() {
    for (let p = this.parentContainer; p !== null; p = p.parentContainer) {
      if (p.isHidden()) return true;
    }
    return false;
  }

  // The attribute has no motion any more: a later one starts anew
  dropMotion(key) {
    if (this._motions !== null) delete this._motions[key];
  }

  // --- Jumps in Time (UpdateScheduler.replay()) ---

  usesMotion() {
    return this.hasTimedMotion || this.reactiveAttributeKeys.some((key) => this.expressions[key].isMotion);
  }

  // The next evaluation takes the first value of every motion again, and a tween() begins at 0
  restartMotion() {
    for (const key in this._motions) {
      for (const slot of this._motions[key]) slot?.fill(0);
    }
    this._seenVersion = -1; // out of date
  }

  // A value with t that reads the element itself (ref.me.x + 1 + t * 0) adds up from frame to frame
  readsItselfWithTime() {
    return this.registeredId !== null &&
      this.animatedAttributeKeys.some((key) => this.expressions[key].sourceIds.includes(this.registeredId));
  }

  // The values with t start from the defaults again, as before the first frame
  restartValues() {
    for (const key of this.animatedAttributeKeys) this.values[key] = this.constructor.defaults[key];
    this.setLocalMatrixDirty();
    pxl.markChanged(this);
  }

  // Whether visible follows t or a ref
  hasLiveVisible() {
    return this.animatedAttributeKeys.includes('visible') || this.reactiveAttributeKeys.includes('visible');
  }

  // --- Errors ---

  // An element that throws while drawing, or in a value with t, is skipped for this frame instead of breaking the frame.
  // With a key, only this value failed and keeps its last one (evaluationFailed()).
  // Warns once per distinct message and at most 3 times per element: a message that contains a changing value
  // (an animated negative radius in a custom shape's arc()) would otherwise warn in every frame.
  // An animated element keeps the frames coming (evaluateAnimations() marks it before evaluating), so an error that
  // depends on t can recover.
  reportError(error, key = null) {
    // The same error object again (a gradient that failed before): nothing new to report or allocate
    if (error === this._lastError) return;
    this._lastError = error;
    const message = `${key === null ? 'skipped' : `${key} keeps its last value`}: ${error}`;
    if (message === this._lastErrorMessage || this._errorCount === 3) return;
    this._lastErrorMessage = message;
    this._errorCount++;
    const more = this._errorCount === 3 ? ' (further errors of this element are not shown)' : '';
    console.warn(`[pxl] ${pxl.describe(this)} ${message}${more}`);
  }

  // --- Handlers ---

  // A pxl-on-* attribute becomes a listener for its DOM event (pxl.HANDLER_EVENTS), so it runs in the DOM's order
  // with framework listeners and bubbles from shapes to their groups. Removed or empty: no listener.
  // Only shapes and groups observe these attributes; they keep the listeners in this.handlers.
  setHandler(name, source) {
    const type = pxl.HANDLER_EVENTS[name];
    if (this.handlers[type] !== null) this.removeEventListener(type, this.handlers[type]);
    this.handlers[type] = null;
    if (!source) return;
    try {
      this.handlers[type] = pxl.compileHandler(this, name, source);
      this.addEventListener(type, this.handlers[type]);
    } catch (error) {
      // Not caught, the browser's message would name neither the element nor the attribute
      console.error(`[pxl] ${pxl.describe(this)} ${name} doesn't compile: ${source}`, error);
    }
  }

  // Whether the draw phase draws this shape, or what is in this group
  isDrawn() {
    return this._failedFrame !== pxl._frame && !this.isHidden() && pxl.isPlaced(this.values);
  }

  // Filter string with the helpers' px values scaled: by u for a layer's CSS filter (CSS pixels), by u × DPR for a
  // shape's ctx.filter (bitmap pixels). A value that isn't a text (a number, a ref without a value) becomes one that the
  // browser ignores, like any unknown filter.
  resolveFilter(filter, u) {
    const filterStr = Array.isArray(filter) ? filter.join(' ') : String(filter);
    if (this._lastFilterRaw !== filterStr || this._lastFilterU !== u) {
      this._lastFilterRaw = filterStr;
      this._lastFilterU = u;
      this._cachedFilterScaled = pxl.scaleResponsiveFilter(filterStr, u);
    }
    return this._cachedFilterScaled;
  }

  // --- Matrix ---

  // Read lazily: getGlobalMatrix() of the element and of everything inside notices the new version. toLocal()
  // readers need no notice: they are evaluated in every frame that runs (isOutOfDate()).
  setLocalMatrixDirty() {
    this._isLocalMatrixDirty = true;
  }

  // --- Lazy Matrices ---

  getLocalMatrix() {
    if (this._isLocalMatrixDirty) {
      const v = this.values;
      const sX = v.zoom * v.scalex;
      const sY = v.zoom * v.scaley;
      pxl.Matrix.updateLocal(this._localMatrix, v.x, v.y, v.dx, v.dy, v.rotate, sX, sY, v.skewx, v.skewy);
      this._isLocalMatrixDirty = false;
      this._localMatrixVersion++;
    }
    return this._localMatrix;
  }

  getGlobalMatrix() {
    const local = this.getLocalMatrix();
    let isDirty = this._lastLocalMatrixVersion !== this._localMatrixVersion;
    this._lastLocalMatrixVersion = this._localMatrixVersion;

    if (this.parentContainer) {
      const parentGlobal = this.parentContainer.getGlobalMatrix(); // updates the parent's version first
      const parentVersion = this.parentContainer._globalMatrixVersion;
      if (this._lastParentMatrixVersion !== parentVersion) {
        this._lastParentMatrixVersion = parentVersion;
        isDirty = true;
      }
      if (isDirty) pxl.Matrix.multiply(this._globalMatrix, parentGlobal, local);
    } else if (isDirty) {
      this._globalMatrix.set(local);
    }

    if (isDirty) this._globalMatrixVersion++;
    return this._globalMatrix;
  }

  // Maps stage coordinates into the element's own space (hit testing). Inverted again only when the global matrix
  // changed; a singular matrix (zoom 0) gives the identity, and the exact hit test then finds nothing.
  getInverseGlobalMatrix() {
    const global = this.getGlobalMatrix();
    if (this._inverseMatrix === null) this._inverseMatrix = pxl.Matrix.create();
    if (this._inverseMatrixVersion !== this._globalMatrixVersion) {
      pxl.Matrix.invert(this._inverseMatrix, global);
      this._inverseMatrixVersion = this._globalMatrixVersion;
    }
    return this._inverseMatrix;
  }

  // --- Position on the Page ---

  // getBoundingClientRect() of shapes and groups, which have no CSS box (the browser's own method returns an empty
  // one). Only the page calls it, never a frame. The box is collected as numbers; the DOMRect is new in every call, as
  // the browser's is, because the caller may keep it.
  pageRect() {
    if (this.stage === null || this.parentLayer === null || this.isInHiddenContainer()) return new DOMRect();
    const bounds = pxl._bounds;
    bounds[0] = bounds[1] = Infinity;
    bounds[2] = bounds[3] = -Infinity;
    this.extendBounds(bounds);
    return bounds[0] <= bounds[2] ? this.parentLayer.toPageRect(bounds) : new DOMRect();
  }

  // Extends bounds (stage units) by what the element shows: shapes and groups do, a variable shows nothing
  extendBounds(bounds) {}

  // --- CSS ---

  // The live computed style, kept per element: getComputedStyle() returns a new object on every call. Reading a
  // property costs about 1 µs, so the engine reads it only where needed (hit testing: layers and candidate shapes).
  cssStyle() {
    if (this._cssStyle === null) this._cssStyle = getComputedStyle(this);
    return this._cssStyle;
  }
};

