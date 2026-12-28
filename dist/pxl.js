/*! Kilopixel v0.1.0 | MIT License | https://github.com/woodoo-labs/kilopixel */
(function() {
if (typeof window === 'undefined' || typeof customElements === 'undefined') return;
if (customElements.get('pxl-stage')) {
  console.warn('[pxl] Kilopixel is already loaded (<pxl-stage> is defined); this second copy is ignored.');
  return;
}
window.pxl = { version: '0.1.0' };

// =========================================================================
// Generic Utilities
// =========================================================================

// Removes an item by swapping in the last element (order is not kept, no allocation)
pxl.removeFromArray = function(arr, item) {
  const idx = arr.indexOf(item);
  if (idx !== -1) {
    const lastIdx = arr.length - 1;
    if (idx !== lastIdx) arr[idx] = arr[lastIdx];
    arr.length--;
  }
};

// The same for lists in DOM order: what is drawn and hit in this order must keep it
pxl.removeFromSortedArray = function(arr, item) {
  const idx = arr.indexOf(item);
  if (idx !== -1) arr.splice(idx, 1);
};

// For short lists only: a comparison walks through the siblings between a and b
pxl.sortByDOMPosition = function(a, b) {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING) ? 1 : -1;
};

// Writes the children of a layer or group into its childList, in DOM order: one walk, where sorting would take a time
// that grows with the square of their number. It goes through the HTML elements in between (a framework's wrappers), not
// into groups, which have a list of their own.
pxl.collectChildren = function(container) {
  container.childList.length = pxl.collectInto(container, container, 0);
};

// Whether an entry of childList is still a child: one that left stays in the list until it is collected anew
pxl.isChildOf = function(child, container) {
  return child.stage !== null && child.parentContainer === container;
};

pxl.collectInto = function(container, node, count) {
  for (let child = node.firstElementChild; child !== null; child = child.nextElementSibling) {
    if (child.parentContainer === container) container.childList[count++] = child;
    if (!Array.isArray(child.childList)) count = pxl.collectInto(container, child, count);
  }
  return count;
};

// Whether an expression's new value is the one it had: also NaN after NaN, and a new gradient or list with the same
// content, which draws the same picture. A list that holds objects always counts as new: a script may have changed one
// of them, and the old list holds the same object.
pxl.isSameValue = function(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return Object.is(a, b);
  if (a.isGradient && b.isGradient) return pxl.isSameGradient(a, b);
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i] || typeof b[i] === 'object') return false;
  }
  return true;
};

// The ten transform attributes of layers, groups and shapes with their defaults, spread into each class's defaults
pxl.TRANSFORM_DEFAULTS = { x: 0, y: 0, dx: 0, dy: 0, rotate: 0, zoom: 1, scalex: 1, scaley: 1, skewx: 0, skewy: 0 };

// The effects of shapes and groups with their defaults, spread into both classes' defaults. A layer has three of them.
pxl.EFFECT_DEFAULTS = { alpha: 1, blend: 'source-over', mask: 'none', filter: 'none', shadowcolor: null, shadowblur: 0, shadowx: 0, shadowy: 0 };

// The keys of pxl.TRANSFORM_DEFAULTS, as comparisons: called for every changed value in the frame
pxl.isSpatialKey = function(key) {
  return key === 'x' || key === 'y' || key === 'dx' || key === 'dy' ||
         key === 'rotate' || key === 'zoom' || key === 'scalex' ||
         key === 'scaley' || key === 'skewx' || key === 'skewy';
};

// '<pxl-rect id="btn">' or '<pxl-rect>': how warnings and errors name an element
pxl.describe = function(element) {
  return `<${element.localName}${element.id ? ` id="${element.id}"` : ''}>`;
};

// The points of a box by name, as proportions of its width and height: rect's anchor and the radii of radial
// gradients (pxl.resolveRadius)
pxl.anchorX = {
  'left': 0, 'right': 1, 'center': 0.5,
  'top-left': 0, 'top-right': 1, 'bottom-left': 0, 'bottom-right': 1,
  'top': 0.5, 'bottom': 0.5,
  'top-center': 0.5, 'bottom-center': 0.5,
  'left-center': 0, 'right-center': 1,
  'center-top': 0.5, 'center-bottom': 0.5,
  'center-left': 0, 'center-right': 1
};
pxl.anchorY = {
  'top': 0, 'bottom': 1, 'center': 0.5,
  'top-left': 0, 'top-right': 0, 'bottom-left': 1, 'bottom-right': 1,
  'left': 0.5, 'right': 0.5,
  'top-center': 0, 'bottom-center': 1,
  'left-center': 0.5, 'right-center': 0.5,
  'center-top': 0, 'center-bottom': 1,
  'center-left': 0.5, 'center-right': 0.5
};

// Names available in every expression and handler: Math, colors and utilities (compiler.js), gradients
// (gradient.js), filters (compositing.js). A whitelist without a prototype, so polyfills can't leak in.
pxl.scope = Object.create(null);

// =========================================================================
// Attribute Compilation
// =========================================================================

// Resolves a bare ('') or removed (null) attribute (design/done/2026-10-17_attribute_defaults_and_state_isolation_plan.md):
// an attribute with a boolean default follows the HTML presence rule, so bare (<pxl-polyline closed>) is true;
// a bare <pxl-var> value is '' (a cleared text input); otherwise the class default, also for a custom shape's value
pxl.resolveEmptyAttribute = function(element, name, newValue) {
  const value = element.constructor.defaults[name];
  if (newValue === '') {
    if (typeof value === 'boolean') return true;
    if (name === 'value' && element instanceof pxl.Variable) return '';
  }
  return value === undefined ? null : value;
};

// newValue: an attribute string, or null for a removed attribute. Returns whether it changed anything: the same expression
// string is the same function (from the cache).
pxl.compileAttribute = function(element, name, newValue) {
  let parsed;
  if (newValue === null || newValue === '') parsed = pxl.resolveEmptyAttribute(element, name, newValue);
  else if (element.constructor.templateAttributes.includes(name)) parsed = pxl.parseTemplate(newValue);
  else parsed = pxl.parseAttributeValue(newValue);
  if (parsed === element.expressions[name]) return false;
  if (typeof parsed !== 'function') {
    pxl.storeValue(element, name, parsed);
    return true;
  }
  element.expressions[name] = parsed;
  if (!parsed.isMotion) element.dropMotion(name);

  if (parsed.isTimeDependent) {
    // Evaluated every frame (evaluateAnimations)
    if (!element.animatedAttributeKeys.includes(name)) element.animatedAttributeKeys.push(name);
    pxl.removeFromArray(element.reactiveAttributeKeys, name);
  } else {
    // Evaluated in the update phase when a source changed (UpdateScheduler.updateReaders()) or while it moves
    // (src/motion.js). A function without time reads at least one id or has a motion call.
    pxl.removeFromArray(element.animatedAttributeKeys, name);
    if (!element.reactiveAttributeKeys.includes(name)) element.reactiveAttributeKeys.push(name);
    element.evaluateNew(name);
  }
  pxl.expressionsChanged(element);
  return true;
};

// A value that needs no compiling, stored as it is: a parsed attribute string, or a property value (number, boolean,
// array, gradient descriptor, …). Arrays are kept by reference and never changed by the engine.
pxl.storeValue = function(element, name, value) {
  const wasExpression = typeof element.expressions[name] === 'function';
  element.expressions[name] = value;
  pxl.removeFromArray(element.animatedAttributeKeys, name);
  pxl.removeFromArray(element.reactiveAttributeKeys, name);
  element.values[name] = value;
  if (wasExpression) {
    element.dropMotion(name);
    pxl.expressionsChanged(element);
  }
};

// An expression was set or removed: the element's sources, its place in its stage's reader list, and the order of
// sources, which holds elements that others read, toLocal() readers and the containers above them (UpdateScheduler.buildOrder())
pxl.expressionsChanged = function(element) {
  if (element.isConnected) element.collectSources();
  if (element.orderStage !== null || element.hasToLocal || element.childList !== null || pxl.isRead(element)) {
    pxl._orderVersion++;
    element.stage?.requestRender(); // applies the order; a change in a hidden container asks for no frame itself
  }
};

// =========================================================================
// Properties: Every Attribute Is Also a JavaScript Property
// =========================================================================
// design/done/2026-10-30_framework_compatibility_plan.md §6, §24. React 19, Vue, Preact and Svelte set a property when the
// element has one (`name in element`); Angular [x], Lit .x and Solid prop:x always do. A number set as a property is
// stored without parsing or compiling; a string is compiled like the attribute. No reflection to the attribute.

pxl._accessorClasses = new WeakSet();

// Defines a getter / setter for every observed attribute on the class prototype, the first time an instance of the
// class is created, so custom shapes (class Star extends pxl.Shape) get them too. Hyphenated names (pxl-on-*
// handlers) stay attribute-only; names the prototype already has keep theirs: HTMLElement's id and hidden, an
// attribute named like another HTMLElement property, a class's own getter (Polyline's points).
// A string set as a template attribute's property (Text's text) is text, never code: frameworks bind data to it, and
// compiling data would run it ('${alert(1)}'). The attribute stays a template.
pxl.defineAccessors = function(Class) {
  if (pxl._accessorClasses.has(Class)) return;
  pxl._accessorClasses.add(Class);
  const proto = Class.prototype;
  for (const name of Class.observedAttributes) {
    if (name.includes('-') || name in proto) continue;
    const isTemplate = Class.templateAttributes.includes(name);
    Object.defineProperty(proto, name, {
      get() {
        this.refresh();
        return this.values[name];
      },
      set(value) {
        if (isTemplate && typeof value === 'string') pxl.setLiteral(this, name, value);
        else this.setValue(name, value === undefined ? null : value);
      },
      configurable: true
    });
  }
};

// A string stored as it is, never parsed or compiled (a template attribute's property)
pxl.setLiteral = function(element, name, value) {
  if (value === element.expressions[name]) return;
  pxl.storeValue(element, name, value);
  element.valueChanged(name);
};

// Properties a framework set before the element was upgraded (code splitting, a script loaded late) are own
// properties that hide the accessors. They are removed here and returned as [name, value, …] to be set again later
// (connectedCallback, after the attributes, so a framework value wins over server HTML); null if there are none.
// `keys` was read before the constructor added any field: a property set without a setter in the prototype chain.
pxl.takeOwnProperties = function(element, keys) {
  let pending = null;
  const proto = Object.getPrototypeOf(element);
  for (let i = 0; i < keys.length; i++) {
    const name = keys[i];
    if (!(name in proto)) continue;
    pending ??= [];
    pending.push(name, element[name]);
    delete element[name];
  }
  return pending;
};

// A JavaScript function as a value (x={() => …}) is not supported (yet): warned once per element, the value stays.
// Without the check, compileAttribute() would treat it as a compiled expression and throw in the framework's render.
pxl._functionValueWarnings = new WeakSet();
pxl.warnFunctionValue = function(element, name) {
  if (pxl._functionValueWarnings.has(element)) return;
  pxl._functionValueWarnings.add(element);
  console.warn(`[pxl] ${pxl.describe(element)} ${name}: a function can't be set as a value; use a number or an expression string`);
};

pxl.setPendingProperties = function(element, pending) {
  for (let i = 0; i < pending.length; i += 2) element[pending[i]] = pending[i + 1];
};

// =========================================================================
// Registry and Versions
// =========================================================================
// A change doesn't evaluate the element's readers: it raises a version and asks the stages that read the element for
// a frame. Their update phase then evaluates what is out of date, sources before their readers (Stage.runFrame()).
// Design: design/done/2026-11-20_evaluation_model_plan.md.

// Element id → its values, read by expressions as ref.<id>.<name>. No prototype: ref.constructor or ref.toString is
// a missing element (undefined), not a member of Object.prototype.
pxl.nodes = Object.create(null);
// The ids that pxl.registerNode() found in use by another element: each warns once
pxl._duplicateIds = new Set();

// Counts the changes of elements that someone reads. Such an element's changeVersion is the count at its last
// change; a reader keeps the count at its last evaluation and is out of date when a source's version is newer.
pxl._changeCounter = 0;
// The count when an element that someone reads last left the registry: its readers now read undefined
pxl._registryVersion = 0;
// Every id an expression reads (filled by the compiler, never shrinks): only changes of these elements count
pxl._readIds = new Set();
// Raised when a stage's order of sources may have changed (UpdateScheduler.buildOrder())
pxl._orderVersion = 0;

// A cycle without t whose values keep changing stops after this many rounds (UpdateScheduler.evaluateOrder())
pxl.MAX_CYCLE_ROUNDS = 100;
pxl.CYCLE_MESSAGE = `a ref.* cycle never settles: values still changed after ${pxl.MAX_CYCLE_ROUNDS} rounds`;

// A jump in time (UpdateScheduler.replay()) runs its last seconds in steps of 1/60 s and the time before in a fixed
// number of larger ones, which limits its cost. A motion to a fixed target is exact in a step of any size; only a
// moving target needs small ones, and its past fades within these seconds.
pxl.REPLAY_SECONDS = 5;
pxl.REPLAY_COARSE_STEPS = 100;

// Called by the compiler for the ids of a new expression. An element with a new id may now be a source of an order.
pxl.addReadIds = function(ids) {
  for (let i = 0; i < ids.length; i++) {
    if (pxl._readIds.has(ids[i])) continue;
    pxl._readIds.add(ids[i]);
    pxl._orderVersion++;
    pxl.wakeSource(ids[i]);
  }
};

// Someone new reads this element: its stage may have left its values as they were (a hidden shape, a stage out of view)
pxl.wakeSource = function(id) {
  const values = pxl.nodes[id];
  if (values !== undefined) values.$node.stage?.requestRender();
};

pxl.isRead = function(element) {
  return element.registeredId !== null && pxl._readIds.has(element.registeredId);
};

// After a value of element changed. Only an element that someone reads counts, so the counter stays still while
// only unread values change, and a stage can skip its readers (UpdateScheduler.updateReaders()).
pxl.markChanged = function(element) {
  if (!pxl.isRead(element)) return;
  element.changeVersion = ++pxl._changeCounter;
  pxl.wakeReaders(element.registeredId);
};

// Asks every stage that reads id for a frame. The running stage asks for none: its update phase is still to come,
// or the change came from there (rule R1).
pxl.wakeReaders = function(id) {
  const stages = pxl.stages;
  for (let i = 0; i < stages.length; i++) {
    if (stages[i].scheduler.readsId(id)) stages[i].requestRender();
  }
};

// An element (or stage) with an id connected, or got an id. Readers written before it pick it up in the next update
// phase; a source that someone reads may be a node of the order. An entry of another element means a duplicate id
// (two instances of a component): ref.<id> then reads the element registered last, so it warns. Not when that element
// has left the page: innerHTML connects the new elements before the old ones get their disconnectedCallback.
pxl.registerNode = function(element, id) {
  const existing = pxl.nodes[id];
  if (existing !== undefined && existing !== element.values && existing.$node.isConnected && !pxl._duplicateIds.has(id)) {
    pxl._duplicateIds.add(id);
    console.warn(`[pxl] ${pxl.describe(element)}: the id is already used by ${pxl.describe(existing.$node)}. Ids are ` +
      `global for the whole page; ref.${id} reads only the element that got the id last.`);
  }
  pxl.nodes[id] = element.values;
  element.registeredId = id;
  pxl.markChanged(element);
  if (!pxl.isRead(element)) return;
  pxl._orderVersion++;
  element.stage?.requestRender(); // builds the order; in a hidden layer nothing else asks for it
};

// An element left the registry (removed, or its id changed): its readers now read undefined
pxl.unregisterNode = function(id) {
  delete pxl.nodes[id];
  if (!pxl._readIds.has(id)) return;
  pxl._registryVersion = ++pxl._changeCounter;
  pxl.wakeReaders(id);
  pxl._orderVersion++;
};

// An element's id was set, changed or removed after it connected (connectedCallback reads the id once). The old
// entry is removed only if it is this element's.
pxl.renameNode = function(element, oldId, newId) {
  if (oldId && pxl.nodes[oldId] === element.values) pxl.unregisterNode(oldId);
  element.registeredId = null;
  if (newId) pxl.registerNode(element, newId);
};

// =========================================================================
// pxl.UpdateScheduler: the Update Phase of One Stage
// =========================================================================
// Design: design/done/2026-11-20_evaluation_model_plan.md §3.2, §10, §11. The stage owns one (stage.scheduler) and
// calls it twice per frame: evaluateSources() before the walk of its layers, updateReaders() after it. The elements'
// stage and listedIn hold the stage, not the scheduler.
pxl.UpdateScheduler = class UpdateScheduler {
  constructor(stage) {
    this.stage = stage;
    // The ids that its readers read (a change of one asks the stage for a frame), the elements with reactive values or
    // toLocal(), and the order of sources (elements that others read, toLocal() readers and the containers above
    // them), with the cycles at the end
    this._idsRead = new Set();
    this._readers = [];
    this._checkedCounter = -1; // pxl._changeCounter at the last pass over the readers
    this._order = [];
    this._cycleStart = 0;
    this._builtOrderVersion = -1;
    // Motion (src/motion.js): whether a value on its way needs the next frame; whether one in an expression with t is on
    // its way, which needs the next pass over the readers in case its container gets hidden; and whether either was so
    // in the last frame
    this.hasMotion = false;
    this.needsReaderPass = false;
    this._hadMotion = false;
    // Whether a source has values with t: wherever it is (a hidden group, a layer between two windows of its maxfps), it
    // needs every frame, because someone reads it
    this.hasAnimatedSource = false;
    // Filled only during replay(): the elements with motion, and the containers above them whose visible may change
    this._movers = [];
    this._hiders = [];
  }

  // Called for an element of this stage whose value is on its way. The running stage asks for its next frame itself
  // (Stage.nextFrameTime()).
  keepMoving() {
    this.hasMotion = true;
    this.stage.requestRender();
  }

  // Part 1 of the update phase: the sources in their order, sources before readers wherever they are (also hidden).
  // The order is rebuilt first when pxl._orderVersion changed.
  evaluateSources(t) {
    this._hadMotion = this.hasMotion || this.needsReaderPass;
    this.hasMotion = false;
    this.needsReaderPass = false;
    if (this._builtOrderVersion !== pxl._orderVersion) this.buildOrder();
    this.evaluateOrder(t);
  }

  // For a stage that draws nothing now (Stage.updateUnseen()): the sources only. What is on its way goes on in the next
  // frame that draws.
  updateUnseen(t) {
    pxl._frame++;
    this.evaluateSources(t);
    this.hasMotion ||= this._hadMotion;
  }

  // Whether another stage reads one of the sources
  isReadOutside() {
    if (this._builtOrderVersion !== pxl._orderVersion) this.buildOrder();
    for (let i = 0; i < this._order.length; i++) {
      const id = this._order[i].registeredId;
      if (id === null) continue;
      for (let j = 0; j < pxl.stages.length; j++) {
        if (pxl.stages[j] !== this.stage && pxl.stages[j].scheduler.readsId(id)) return true;
      }
    }
    return false;
  }

  // The stage left the page, and its elements with it: a stage inserted again builds its order anew
  reset() {
    this.leaveOrder();
    this._order.length = 0;
    this._cycleStart = 0;
    this._builtOrderVersion = -1;
  }

  // A change of the element with this id asks the stage for a frame (pxl.wakeReaders())
  readsId(id) {
    return this._idsRead.has(id);
  }

  // The ids an expression of this stage reads, when its element connects or gets it (PxlNode.collectSources()). Never
  // removed: a stale one only asks for a frame that finds nothing to do.
  addIds(ids) {
    for (let i = 0; i < ids.length; i++) {
      if (this._idsRead.has(ids[i])) continue;
      this._idsRead.add(ids[i]);
      pxl.wakeSource(ids[i]);
    }
  }

  // Called for an element of this stage with reactive values, toLocal(), or motion and t, when it connects or its
  // expressions change (PxlNode.collectSources())
  addReader(reader) {
    if (reader.listedIn !== this.stage) {
      reader.listedIn = this.stage;
      this._readers.push(reader);
    }
  }

  // Whether something that is read changed since the last pass over the readers
  hasNews() {
    return this._checkedCounter !== pxl._changeCounter;
  }

  // Part 3 of the update phase: the readers that aren't sources in the order, each evaluated when a source changed.
  // They read only sources evaluated before (in part 1, or elements without expressions), so their order doesn't
  // matter. Removed elements, and elements that are no longer readers, are dropped here: removing an element or an
  // expression touches no list.
  updateReaders(t) {
    // Nothing that anyone reads has changed since, and nothing moves
    if (!this.hasNews() && !this._hadMotion) return;
    const readers = this._readers;
    let n = 0;
    for (let i = 0; i < readers.length; i++) {
      const reader = readers[i];
      const isReader = reader.reactiveAttributeKeys.length > 0 || reader.hasToLocal || reader.hasTimedMotion;
      if (reader.stage !== this.stage || !isReader) {
        if (reader.listedIn === this.stage) reader.listedIn = null;
        continue;
      }
      readers[n++] = reader;
      if (reader.orderStage === this.stage) continue;
      if (reader.hasTimedMotion && reader.isSkipped()) reader.updateHidden(t);
      if (reader.isOutOfDate()) reader.updateReactive();
    }
    readers.length = n;
    this._checkedCounter = pxl._changeCounter;
  }

  // --- Jumps in Time ---
  // Design: design/done/2026-12-20_settable_t_plan.md

  // Brings what has a memory from one time to another without drawing (Stage.jump()): motions, and elements with t that
  // read themselves or each other. With isRestart they begin at 0 again. What the steps don't touch depends only on the
  // current time, and the frame after them evaluates it.
  replay(from, to, isRestart) {
    if (this._builtOrderVersion !== pxl._orderVersion) this.buildOrder();
    const movers = this._movers;
    for (const reader of this._readers) {
      if (reader.stage === this.stage && reader.usesMotion()) movers.push(reader);
    }
    let addsUp = false;
    for (let i = 0; i < this._order.length; i++) {
      const node = this._order[i];
      if (!node.isAnimated || (i < this._cycleStart && !node.readsItselfWithTime())) continue;
      addsUp = true;
      if (isRestart) node.restartValues();
    }
    if (movers.length === 0 && !addsUp) return;

    this.collectHiders();
    if (isRestart) {
      for (const mover of movers) mover.restartMotion();
      this.step(0);
      from = 0;
    }
    if (to - from > pxl.REPLAY_SECONDS) {
      const length = to - pxl.REPLAY_SECONDS - from;
      for (let i = 1; i <= pxl.REPLAY_COARSE_STEPS; i++) this.step(from + length * i / pxl.REPLAY_COARSE_STEPS);
      from += length;
    }
    // The frame itself is the last step; the tolerance leaves out one that rounding would add
    const count = Math.ceil((to - from) * 60 - 1e-6);
    for (let i = 1; i < count; i++) this.step(from + i / 60);
    this._checkedCounter = -1; // the frame's pass over the readers must not be skipped
    movers.length = 0;
    this._hiders.length = 0;
  }

  // A motion with t rests in a hidden container, so a visible that follows t or a ref counts in every step. Containers in
  // the order are evaluated with it.
  collectHiders() {
    const hiders = this._hiders;
    for (const mover of this._movers) {
      for (let p = mover.parentContainer; p !== null; p = p.parentContainer) {
        if (p.orderStage !== this.stage && p.hasLiveVisible() && !hiders.includes(p)) hiders.push(p);
      }
    }
  }

  // A frame of the replay: parts 1 to 3 of the update phase, for the sources and the elements with motion only
  step(t) {
    pxl._frame++;
    this.stage.frameTime = t;
    this.evaluateSources(t);
    for (const hider of this._hiders) hider.updateAsSource(t);
    for (const mover of this._movers) {
      if (mover.orderStage === this.stage) continue;
      if (!mover.isSkipped()) {
        mover.updateAsSource(t);
        continue;
      }
      if (mover.hasTimedMotion) mover.updateHidden(t);
      if (mover.isOutOfDate()) mover.updateReactive();
    }
  }

  // --- The Order ---

  // The sources of part 1, sorted so that each comes after the sources it reads. Nodes: the elements of this stage
  // that others read and that have expressions; toLocal() readers; and, for a toLocal() reader, the containers above
  // it and above its target that have expressions. Sorted with Kahn's algorithm; what is left over is in a cycle or
  // reads one, and goes to the end (_cycleStart), in DOM order, on which its values depend. Built only when pxl._orderVersion
  // changed: an element that someone reads connects, leaves, gets an id or new expressions; a toLocal() reader
  // connects; a container's expressions change. Allocates, but only then.
  buildOrder() {
    this._builtOrderVersion = pxl._orderVersion;
    const nodes = this._order;
    this.leaveOrder();
    nodes.length = 0;

    for (const id of pxl._readIds) {
      const values = pxl.nodes[id];
      if (values !== undefined) this.addOrderNode(values.$node);
    }
    for (let i = 0; i < this._readers.length; i++) {
      if (this._readers[i].hasToLocal) this.addOrderNode(this._readers[i]);
    }
    const sources = new Map();
    for (let i = 0; i < nodes.length; i++) { // grows while containers are added
      const list = this.orderSources(nodes[i]);
      sources.set(nodes[i], list);
      for (let j = 0; j < list.length; j++) this.addOrderNode(list[j]);
    }

    const inDegree = new Map();
    const readersOf = new Map();
    for (const node of nodes) {
      inDegree.set(node, 0);
      readersOf.set(node, []);
    }
    for (const node of nodes) {
      for (const source of sources.get(node)) {
        // Left out: self-references (an element sees its own new values through updateReactive()), sources without
        // expressions, and sources in another stage's order, which are read as they are
        if (source === node || source.orderStage !== this.stage) continue;
        inDegree.set(node, inDegree.get(node) + 1);
        readersOf.get(source).push(node);
      }
    }
    const sorted = nodes.filter((node) => inDegree.get(node) === 0);
    for (let i = 0; i < sorted.length; i++) {
      for (const reader of readersOf.get(sorted[i])) {
        const remaining = inDegree.get(reader) - 1;
        inDegree.set(reader, remaining);
        if (remaining === 0) sorted.push(reader);
      }
    }
    this._cycleStart = sorted.length;
    sorted.push(...nodes.filter((node) => inDegree.get(node) > 0).sort(pxl.sortByDOMPosition));
    for (let i = 0; i < sorted.length; i++) nodes[i] = sorted[i];
  }

  // Only elements of this stage with expressions: a source in another stage, or a stage itself (its pointer and
  // size), is read as it is
  addOrderNode(element) {
    if (element.orderStage === this.stage || element.stage !== this.stage) return;
    if (element.animatedAttributeKeys.length + element.reactiveAttributeKeys.length === 0) return;
    element.orderStage = this.stage;
    this._order.push(element);
  }

  // The elements of the old order leave it. One that moved to another stage may be in that stage's order by now: it
  // stays there.
  leaveOrder() {
    const nodes = this._order;
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].orderStage === this.stage) nodes[i].orderStage = null;
    }
  }

  // The elements that a node's expressions read; for toLocal() also the containers above both elements, whose
  // matrices it reads. Duplicates are fine: buildOrder() counts each edge on both sides.
  orderSources(node) {
    const list = [];
    const lists = [node.animatedAttributeKeys, node.reactiveAttributeKeys];
    for (let k = 0; k < lists.length; k++) {
      const keys = lists[k];
      for (let i = 0; i < keys.length; i++) {
        const fn = node.expressions[keys[i]];
        for (let j = 0; j < fn.sourceIds.length; j++) {
          const values = pxl.nodes[fn.sourceIds[j]];
          if (values === undefined) continue;
          list.push(values.$node);
          if (fn.usesToLocal && values.$node.stage === this.stage) this.pushContainers(values.$node, list);
        }
        if (fn.usesToLocal) this.pushContainers(node, list);
      }
    }
    return list;
  }

  pushContainers(element, list) {
    for (let p = element.parentContainer; p !== null; p = p.parentContainer) list.push(p);
  }

  // Part 1 of the update phase. A cycle without t is evaluated again in rounds while its values change, at most
  // pxl.MAX_CYCLE_ROUNDS, so a cycle that settles or converges keeps its values (decision C1 b). The rounds ask for
  // no frame: the stage is rendering.
  evaluateOrder(t) {
    const order = this._order;
    this.hasAnimatedSource = false;
    for (let i = 0; i < order.length; i++) {
      if (order[i].isAnimated) this.hasAnimatedSource = true;
      order[i].updateAsSource(t);
    }
    if (this._cycleStart === order.length) return;
    for (let round = 1; round < pxl.MAX_CYCLE_ROUNDS; round++) {
      let changed = false;
      for (let i = this._cycleStart; i < order.length; i++) {
        if (order[i].evaluateReactive()) changed = true;
      }
      if (!changed) return;
    }
    order[this._cycleStart].reportError(pxl.CYCLE_MESSAGE);
  }
};

// =========================================================================
// pxl.Matrix: 2D affine matrices [a, b, c, d, tx, ty], written into existing arrays
// =========================================================================

pxl.Matrix = {
  // Float64, like JavaScript numbers: Float32 would turn x="333.3" into 333.29998779296875 in ref.<id>.tx and toLocal()
  create: function() {
    return new Float64Array([1, 0, 0, 1, 0, 0]);
  },

  // Order: Translate(x,y) -> Rotate -> Scale -> Skew -> Translate(dx,dy)
  updateLocal: function(out, x, y, dx, dy, rotate, scalex, scaley, skewx, skewy) {
    if (rotate) {
      const rad = rotate * Math.PI / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      out[0] = c;  out[1] = s;
      out[2] = -s; out[3] = c;
    } else {
      out[0] = 1; out[1] = 0;
      out[2] = 0; out[3] = 1;
    }
    out[4] = x;
    out[5] = y;

    if (scalex !== 1 || scaley !== 1) {
      out[0] *= scalex; out[1] *= scalex;
      out[2] *= scaley; out[3] *= scaley;
    }
    if (skewx || skewy) {
      const sx = Math.tan(skewx * Math.PI / 180);
      const sy = Math.tan(skewy * Math.PI / 180);
      const a0 = out[0], a1 = out[1], a2 = out[2], a3 = out[3];
      out[0] = a0 + a2 * sy;
      out[1] = a1 + a3 * sy;
      out[2] = a0 * sx + a2;
      out[3] = a1 * sx + a3;
    }
    if (dx || dy) {
      out[4] += out[0] * dx + out[2] * dy;
      out[5] += out[1] * dx + out[3] * dy;
    }
    return out;
  },

  multiply: function(out, a, b) {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5];
    const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5];

    out[0] = a0 * b0 + a2 * b1;
    out[1] = a1 * b0 + a3 * b1;
    out[2] = a0 * b2 + a2 * b3;
    out[3] = a1 * b2 + a3 * b3;
    out[4] = a0 * b4 + a2 * b5 + a4;
    out[5] = a1 * b4 + a3 * b5 + a5;
    return out;
  },

  invert: function(out, a) {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5];
    let det = a0 * a3 - a1 * a2;

    if (det === 0) {
      out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 1; out[4] = 0; out[5] = 0;
      return out;
    }
    det = 1.0 / det;

    out[0] = a3 * det;
    out[1] = -a1 * det;
    out[2] = -a2 * det;
    out[3] = a0 * det;
    out[4] = (a2 * a5 - a3 * a4) * det;
    out[5] = (a1 * a4 - a0 * a5) * det;
    return out;
  }
};

pxl._scratchMatrixA = pxl.Matrix.create();
pxl._scratchMatrixB = pxl.Matrix.create();
pxl._identityMatrix = pxl.Matrix.create();

// toLocal(ref.target, prop) in expressions (the compiler adds the caller): the target's frame
// in the caller's parent space, the space of the caller's own x / y. Of the caller's stage: only the pointer.
pxl.toLocal = function(caller, targetObj, prop) {
  if (!targetObj) return undefined; // like ref.<id>.x of an element that isn't connected yet: the caller has no position

  const targetNode = targetObj.$node;
  const callerParentGlobal = caller.parentContainer ? caller.parentContainer.getGlobalMatrix() : pxl._identityMatrix;

  if (!targetNode.getGlobalMatrix) { // pxl-stage: no frame, but its pointer has a place in the caller's space
    if (targetNode !== caller.stage || (prop !== 'mouseX' && prop !== 'mouseY')) return 0;
    const m = pxl.Matrix.invert(pxl._scratchMatrixA, callerParentGlobal), { mouseX, mouseY } = targetObj;
    return prop === 'mouseX' ? m[0] * mouseX + m[2] * mouseY + m[4] : m[1] * mouseX + m[3] * mouseY + m[5];
  }

  // d = inverse(caller parent global) × target global
  pxl.Matrix.invert(pxl._scratchMatrixA, callerParentGlobal);
  const d = pxl.Matrix.multiply(pxl._scratchMatrixB, pxl._scratchMatrixA, targetNode.getGlobalMatrix());

  // The target's offset (dx, dy) in the caller's space; the translation d[4], d[5] already includes it
  const { dx, dy } = targetNode.values;
  const tdx = d[0] * dx + d[2] * dy;
  const tdy = d[1] * dx + d[3] * dy;

  if (prop === 'x')      return d[4] - tdx;
  if (prop === 'y')      return d[5] - tdy;
  if (prop === 'dx')     return tdx;
  if (prop === 'dy')     return tdy;
  if (prop === 'tx')     return d[4];
  if (prop === 'ty')     return d[5];
  // Kilopixel's order rotate → scale → skew: rotate, scalex, scaley (negative = mirrored) and skewx
  // rebuild any target frame. zoom is the uniform factor with the same area change.
  if (prop === 'rotate') return Math.atan2(d[1], d[0]) * 180 / Math.PI;
  const det = d[0] * d[3] - d[1] * d[2];
  const lenX = Math.sqrt(d[0] * d[0] + d[1] * d[1]);
  if (prop === 'scalex') return lenX;
  if (prop === 'scaley') return det / lenX;
  if (prop === 'skewx')  return Math.atan((d[0] * d[2] + d[1] * d[3]) / (lenX * lenX)) * 180 / Math.PI;
  if (prop === 'zoom')   return Math.sqrt(Math.abs(det));

  // Unknown names are reported once by the compiler (pxl.checkToLocalProperties), not here in the frame loop
  return 0;
};

pxl.toLocalProperties = [
  'x', 'y', 'dx', 'dy', 'tx', 'ty', 'rotate', 'scalex', 'scaley', 'skewx', 'zoom', 'mouseX', 'mouseY'
];

// =========================================================================
// Expression Scope & Time Drivers
// =========================================================================

// Math constants and methods, usable in expressions without the Math. prefix.
// Hardcoded whitelist of standard names to prevent polyfill contamination.
for (const prop of [
  'PI', 'E', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT1_2', 'SQRT2',
  'abs', 'acos', 'acosh', 'asin', 'asinh', 'atan', 'atan2', 'atanh',
  'cbrt', 'ceil', 'clz32', 'cos', 'cosh', 'exp', 'expm1', 'floor',
  'fround', 'hypot', 'imul', 'log', 'log10', 'log1p', 'log2', 'max',
  'min', 'pow', 'random', 'round', 'sign', 'sin', 'sinh', 'sqrt',
  'tan', 'tanh', 'trunc'
]) {
  pxl.scope[prop] = Math[prop];
}

pxl.scope.rgb  = (r, g, b) => `rgb(${r},${g},${b})`;
pxl.scope.rgba = (r, g, b, a) => `rgba(${r},${g},${b},${a})`;
pxl.scope.hsl  = (h, s, l) => {
  const sf = typeof s === 'number' ? s + '%' : s;
  const lf = typeof l === 'number' ? l + '%' : l;
  return `hsl(${h},${sf},${lf})`;
};
pxl.scope.hsla = (h, s, l, a) => {
  const sf = typeof s === 'number' ? s + '%' : s;
  const lf = typeof l === 'number' ? l + '%' : l;
  return `hsla(${h},${sf},${lf},${a})`;
};

pxl.scope.clamp = (v, low, high) => Math.max(low, Math.min(high, v));
pxl.scope.lerp  = (a, b, alpha) => a + (b - a) * alpha;
pxl.scope.map   = (v, inMin, inMax, outMin, outMax) => (v - inMin) * (outMax - outMin) / (inMax - inMin) + outMin;

// The scope's names, destructured at the top of every compiled function. Built at the first compile: every engine
// file that adds names (this one, gradient.js, compositing.js) has loaded by then, since they all load before the first
// customElements.define(), which may compile (a stage upgraded while the bundle runs compiles its ratio).
pxl._scopeKeys = null;
pxl.scopeKeys = function() {
  if (pxl._scopeKeys === null) pxl._scopeKeys = Object.keys(pxl.scope).join(', ');
  return pxl._scopeKeys;
};

// Time drivers: source code, injected into every compiled expression (they read its `t`)
pxl.drivers = {
  loop:   '(d) => (t % d) / d',
  yoyo:   '(d) => 1 - abs((t % (d * 2)) / d - 1)',
  wave:   '(d) => 0.5 - cos((t / d) * PI * 2) * 0.5',
  bounce: '(d) => abs(sin((t / d) * PI))',
  strobe: '(d) => (t % d < d * 0.5 ? 1 : 0)',
  glide:  '(d) => ((l) => l * l * (3 - 2 * l))((t % d) / d)',
  pulse:  '(d) => pow(sin((t / d) * PI), 6)',
  glitch: '(d) => abs(sin(floor(t / d) * 437.58)) % 1',
  time: `(u) => {
    _d.setTime(Date.now());
    if (u === 'ms') return _d.getMilliseconds();
    if (u === 's') return _d.getSeconds() + _d.getMilliseconds() / 1000;
    if (u === 'm') return _d.getMinutes() + _d.getSeconds() / 60;
    if (u === 'h') return _d.getHours() + _d.getMinutes() / 60;
    if (u === 'day') return _d.getDay();
    if (u === 'date') return _d.getDate();
    if (u === 'month') return _d.getMonth() + 1;
    if (u === 'year') return _d.getFullYear();
    return _d.getTime();
  }`
};

pxl.timeDrivers = Object.entries(pxl.drivers)
  .map(([name, body]) => `const ${name} = ${body};`)
  .join('\n');

pxl.timeDriverRegex = new RegExp(`(^|[^.])\\bt\\b|\\b(${Object.keys(pxl.drivers).join('|')})\\s*\\(`);

// =========================================================================
// Expression Compiler
// =========================================================================

// Compiled functions (time-dependent, reactive or with motion), shared by every element using the same string
pxl.animationCache = new Map();

// Static expressions: the compiled function, or null for a string that failed. The function runs again each time the
// string is parsed (pxl.evaluateStatic()), so every element gets its own result: a cached result would put every
// element with x="random() * 1000" at the same place. Compiling is the cost the cache saves.
pxl.staticCache = new Map();

// Entries kept per cache. A framework that rebuilds an expression string on every render (`x="${base} + sin(t)"`)
// would otherwise grow the caches without end. Dropping the oldest entry is safe: elements keep their compiled
// function, and the same string only compiles again.
pxl.COMPILE_CACHE_LIMIT = 2000;

pxl.cacheExpression = function(cache, source, value) {
  if (cache.size >= pxl.COMPILE_CACHE_LIMIT) cache.delete(cache.keys().next().value); // Maps keep insertion order
  cache.set(source, value);
};

// Splits an expression into code and string literals, so rewrites and checks can skip quoted text
// (design/done/2026-11-02_string_literals_in_expressions_plan.md). Even indices are code, odd indices are literals with
// their quotes. In a template literal, the code inside ${…} is code again: 'a' + `b${x}c` → ['', "'a'", ' + ', '`b${',
// 'x', '}c`', '']. Regex literals and comments aren't recognized; attribute expressions don't use them.
// Compile time only: it runs once per distinct string, so its allocations don't matter.
pxl.splitStringLiterals = function(str) {
  const parts = [];
  // One entry per open ${…}: the depth of { } inside it, so its own } can be told apart from an object literal's
  const templateDepths = [];
  let start = 0;
  let i = 0;
  while (i < str.length) {
    const char = str[i];
    const depth = templateDepths.length;
    const endsTemplateCode = char === '}' && depth > 0 && templateDepths[depth - 1] === 0;
    if (char === '\'' || char === '"' || char === '`' || endsTemplateCode) {
      parts.push(str.slice(start, i));
      if (endsTemplateCode) templateDepths.pop();
      const quote = endsTemplateCode ? '`' : char;
      let end = i + 1;
      while (end < str.length && str[end] !== quote) {
        if (str[end] === '\\') end++;
        else if (quote === '`' && str[end] === '$' && str[end + 1] === '{') break;
        end++;
      }
      if (str[end] === '$') {
        end += 2;
        templateDepths.push(0);
      } else {
        end++; // an unterminated string runs to the end
      }
      parts.push(str.slice(i, end));
      start = i = end;
    } else {
      if (depth > 0 && char === '{') templateDepths[depth - 1]++;
      if (depth > 0 && char === '}') templateDepths[depth - 1]--;
      i++;
    }
  }
  parts.push(str.slice(start));
  return parts;
};

// Rewrites shared by attribute expressions and pxl-on-* handlers, applied to code only (quoted text stays as written):
// ref.a.b → ref.a?.b (the referenced element may not be connected yet), only in expressions: handlers assign through
// ref (pxl.handlerRef), and JavaScript can't assign to an optional chain;
// toLocal( → pxl.toLocal(this, (the caller is the element the code belongs to)
pxl.rewriteExpression = function(str, isHandler = false) {
  const parts = pxl.splitStringLiterals(str);
  for (let i = 0; i < parts.length; i += 2) {
    if (!isHandler) parts[i] = parts[i].replace(/\bref\.([a-zA-Z_$][a-zA-Z0-9_$]*)\./g, 'ref.$1?.');
    parts[i] = parts[i].replace(/\btoLocal\(/g, 'pxl.toLocal(this, ');
  }
  return parts.join('');
};

// Gives each motion call (src/motion.js) its number: spring( → pxl.spring(0, . The number finds the state of the call
// on the element, also when a condition skips other calls. parts come from pxl.splitStringLiterals(); returns whether
// there are any. A method of that name (ref.a.follow()) is left alone.
pxl.numberMotionCalls = function(parts) {
  let count = 0;
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(pxl.MOTION_CALL_REGEX, (call, name, offset, code) =>
      (code[offset - 1] === '.' ? call : `pxl.${name}(${count++}, `));
  }
  return count > 0;
};

// Warns about toLocal() property names that don't exist (e.g. 'skewy', which isn't unique, or a typo).
// Runs once per expression at compile time; pxl.toLocal itself returns 0 for them without logging,
// because it runs every frame. Names given as variables can't be checked here.
pxl.checkToLocalProperties = function(str) {
  const propRegex = /\btoLocal\([^,]*,\s*(['"])([^'"]*)\1\s*\)/g;
  let match;
  while ((match = propRegex.exec(str)) !== null) {
    if (!pxl.toLocalProperties.includes(match[2])) {
      console.warn(`[pxl] toLocal(): '${match[2]}' is not available. Use one of ${pxl.toLocalProperties.join(', ')}. ` +
        `To copy a frame, map rotate, scalex, scaley and skewx: ${str}`);
    }
  }
};

// Turns a non-empty attribute string into a static value (number, boolean, string)
// or a compiled function. Cheap checks run first; most attributes never reach the compiler.
// CSS hsl() / hsla() with % on saturation and lightness, comma or space syntax: "hsl(200, 50%, 40%)", "hsl(200deg 50% 40% / 0.5)"
pxl.CSS_HSL_REGEX = /^hsla?\(\s*-?[\d.]+(?:deg)?(?:\s*,\s*|\s+)[\d.]+%(?:\s*,\s*|\s+)[\d.]+%(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i;
pxl.CSS_COLOR_FUNCTION_REGEX = /^(?:hwb|lab|lch|oklab|oklch|color)\([^()]*\)$/i;

pxl.parseAttributeValue = function(value) {
  // Line breaks and spaces around the value come from how the HTML is written
  value = value.trim() || value;
  const firstChar = value[0];

  // Hex colors: "#ff0000", "#fff"
  if (firstChar === '#') return value;

  // Template literals always compile
  if (firstChar === '`') return pxl.compileExpression(value);

  // Words: "red", "none", "true", "t", "Hello World"
  if ((firstChar >= 'a' && firstChar <= 'z') || (firstChar >= 'A' && firstChar <= 'Z')) {
    if (/^[a-zA-Z\s]+$/.test(value)) {
      if (value === 't') return pxl.compileExpression(value);
      if (value === 'true') return true;
      if (value === 'false') return false;

      // Math constants: "PI", "E"
      if (Object.prototype.hasOwnProperty.call(pxl.scope, value) && typeof pxl.scope[value] === 'number') {
        return pxl.scope[value];
      }
      return value;
    }

    // Static CSS colors, kept as text: compiling one costs about 90 µs, which a color that changes in every frame
    // (fill={`hsl(${h}, 50%, 50%)`} from framework state) would pay each time, filling the expression cache.
    // "rgba(124, 211, 15, 0.8)"; "hsl(200, 50%, 40%)" with % (Kilopixel's own hsl(200, 50, 40) is an expression);
    // the CSS color functions Kilopixel doesn't define (oklch(), lab(), color(), …), without nested parentheses.
    if (/^(rgb|rgba)\([\d\s.,%]+\)$/i.test(value) || pxl.CSS_HSL_REGEX.test(value) || pxl.CSS_COLOR_FUNCTION_REGEX.test(value)) {
      return value;
    }
  }

  // A single quoted string: "'Hello loop(2) World'"
  if ((firstChar === '\'' || firstChar === '"') && value[value.length - 1] === firstChar) {
    if (value.indexOf(firstChar, 1) === value.length - 1) {
      return value.slice(1, -1);
    }
  }

  // Numbers: "100", "-50", "0.25", ".5"
  const num = Number(value);
  if (!Number.isNaN(num)) return num;

  // Anything that looks like math, time, refs or code: "100 * 2", "loop(2)", "ref.a.x"
  if (/(^|[^.])\bt\b|\bref\.|\btoLocal\(|\(|\[|(?:\d\s*[-+*/%<>=!&|]|[-+*/%<>=!&|]\s*\d)|['"`]\s*\+|\+\s*['"`]/.test(value)) {
    return pxl.compileExpression(value);
  }

  return value;
};

pxl.compileExpression = function(str) {
  const staticFn = pxl.staticCache.get(str);
  if (staticFn !== undefined) return staticFn === null ? str : pxl.evaluateStatic(staticFn, str);
  if (pxl.animationCache.has(str)) return pxl.animationCache.get(str);

  try {
    // The checks below read only the code outside string literals, so words in quoted text don't count
    // ('Press return: ' + …, a lone t, ref.a.b or 80% inside a string)
    const parts = pxl.splitStringLiterals(str);
    let unquoted = '';
    for (let i = 0; i < parts.length; i += 2) {
      // CSS percentages aren't valid JavaScript: hsl(120, 50%, 40%) → hsl(120, '50%', '40%')
      parts[i] = parts[i].replace(/(\d+(?:\.\d+)?)%(\s*[,)])/g, '\'$1%\'$2');
      unquoted += parts[i] + ' ';
    }

    const isAnimated = pxl.timeDriverRegex.test(unquoted);
    // toLocal() results also depend on the containers above both elements (UpdateScheduler.buildOrder())
    const usesToLocal = /\btoLocal\(/.test(unquoted);
    if (usesToLocal) pxl.checkToLocalProperties(str); // reads the full string: the property name is a string
    const isMotion = pxl.numberMotionCalls(parts);
    const source = pxl.rewriteExpression(parts.join(''));

    // The ids it reads: the stage evaluates it after them, and when one of them changed
    const sourceIds = [];
    const refRegex = /\bref\.([a-zA-Z_$][a-zA-Z0-9_$]*)/g;
    let match;
    while ((match = refRegex.exec(unquoted)) !== null) {
      if (!sourceIds.includes(match[1])) sourceIds.push(match[1]);
    }
    const hasVars = sourceIds.length > 0;

    // A plain expression gets a return; code with its own return statements is used as written
    const code = /\breturn\b/.test(unquoted) ? source : `return ${source};`;

    if (isAnimated || hasVars || isMotion) {
      // The outer function runs once (destructures the scope); the returned closure runs per evaluation
      const fn = new Function('scope', 'ref', `
        const { ${pxl.scopeKeys()} } = scope;
        let t;
        const _d = new Date();
        ${pxl.timeDrivers}
        return function(_t) {
          t = _t;
          ${code}
        };
      `)(pxl.scope, pxl.nodes);

      fn.isTimeDependent = isAnimated;
      fn.sourceIds = sourceIds;
      fn.usesToLocal = usesToLocal;
      fn.isMotion = isMotion;
      pxl.addReadIds(sourceIds);

      pxl.cacheExpression(pxl.animationCache, str, fn);
      return fn;
    }

    // Static: compiled once, evaluated for every element that uses the string
    const fn = new Function('scope', `
      const { ${pxl.scopeKeys()} } = scope;
      return function() {
        ${code}
      };
    `)(pxl.scope);
    pxl.cacheExpression(pxl.staticCache, str, fn);
    return pxl.evaluateStatic(fn, str);
  } catch (e) {
    pxl.rejectExpression(str, e);
    return str;
  }
};

// A static expression's value for one element; an undefined result keeps the source string
pxl.evaluateStatic = function(fn, str) {
  try {
    const result = fn();
    return result !== undefined ? result : str;
  } catch (e) {
    pxl.rejectExpression(str, e);
    return str;
  }
};

// A string that doesn't compile or throws when evaluated (foo + 1) warns once and is text from then on
pxl.rejectExpression = function(str, error) {
  pxl.cacheExpression(pxl.staticCache, str, null);
  console.warn(`[pxl] failed to compile expression, used as text instead: ${str}`, error);
};

// =========================================================================
// Template Attributes: Text Where Only ${…} Is Code
// =========================================================================
// A template attribute (static templateAttributes: Text's text) is never guessed at like other values: it reads like
// the inside of a JavaScript template literal. Everything is text and ${…} is code; the text has the template literal's
// familiar escapes \n (a line break), \\ (a backslash) and \${ (a literal ${). The engine splits the value itself
// instead of wrapping it in backticks: any other backslash (C:\data) and backticks stay as written.
// Design: design/done/2026-11-27_text_template_plan.md

// Index of the } that closes the code part starting at `from`, or -1. Quoted strings (with their escapes) and nested
// template literals are skipped, so a } or ${ inside them doesn't end the part.
pxl.findTemplateEnd = function(str, from) {
  let depth = 0;
  for (let i = from; i < str.length; i++) {
    const char = str[i];
    if (char === '\'' || char === '"' || char === '`') {
      for (i++; i < str.length && str[i] !== char; i++) {
        if (str[i] === '\\') {
          i++;
        } else if (char === '`' && str[i] === '$' && str[i + 1] === '{') {
          const end = pxl.findTemplateEnd(str, i + 2);
          if (end < 0) return -1;
          i = end;
        }
      }
    } else if (char === '{') {
      depth++;
    } else if (char === '}') {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
};

// The text itself when it has no code part. Otherwise one compiled function (cached like any expression, animated or
// reactive by its parts): each part in turn, and an undefined, null or NaN part makes the result null, so the text
// draws nothing until every part is defined; else the text with the parts joined in. The text between the parts goes
// into the generated code as JSON string literals, which the expression checks and rewrites skip as quoted text.
pxl.parseTemplate = function(str) {
  const texts = [];
  const codes = [];
  let text = '';
  let i = 0;
  while (i < str.length) {
    if (str[i] === '\\' && (str[i + 1] === 'n' || str[i + 1] === '\\')) {
      text += str[i + 1] === 'n' ? '\n' : '\\';
      i += 2;
    } else if (str[i] === '\\' && str[i + 1] === '$' && str[i + 2] === '{') {
      text += '${';
      i += 3;
    } else if (str[i] === '$' && str[i + 1] === '{') {
      const end = pxl.findTemplateEnd(str, i + 2);
      const code = end < 0 ? '' : str.slice(i + 2, end).trim();
      if (code === '') {
        console.warn(`[pxl] template with ${end < 0 ? 'an unclosed ${' : 'an empty ${}'}, shown as text: ${str}`);
        return str;
      }
      texts.push(text);
      codes.push(code);
      text = '';
      i = end + 1;
    } else {
      text += str[i];
      i++;
    }
  }
  if (codes.length === 0) return text;
  texts.push(text);

  let source = '';
  let joined = JSON.stringify(texts[0]);
  for (let p = 0; p < codes.length; p++) {
    source += `const _p${p} = (${codes[p]});\n` +
      `if (_p${p} === undefined || _p${p} === null || _p${p} !== _p${p}) return null;\n`;
    joined += ` + _p${p} + ${JSON.stringify(texts[p + 1])}`;
  }
  source += `return ${joined};`;
  const compiled = pxl.compileExpression(source);
  // A part that doesn't compile: compileExpression warned and returned its source; the value is shown as written
  return compiled === source ? str : compiled;
};

// =========================================================================
// Motion: follow(), spring(), ease(), tween(), curve()
// =========================================================================
// follow(), spring() and ease() move a value to its target whenever the target changes; tween() runs from 0 to 1 once,
// when its element appears. The compiler turns spring(target) into pxl.spring(0, target): 0 is the number of the call in
// its expression. The state of each call is a slot of the element (PxlNode.evaluateMotion()), because a compiled
// function is shared by every element that uses the same string. curve() has no state: an ordinary function.
// Design: design/done/2026-10-01_tween_animation_plan.md

// The call being evaluated: its element, the slots of its attribute, and whether one of them needs another frame
pxl._motionElement = null;
pxl._motionSlots = null;
pxl._isMotionRunning = false;

// Calls that the compiler numbers
pxl.MOTION_CALL_REGEX = /\b(follow|spring|ease|tween)\s*\(/g;

// Progress 0–1 → eased progress
pxl.CURVES = {
  __proto__: null, // ease(x, 1, 'constructor') is an unknown curve
  linear: (p) => p,
  in: (p) => p * p * p,
  out: (p) => 1 - (1 - p) ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (2 - 2 * p) ** 3 / 2),
  back: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  elastic: (p) => (p === 0 || p === 1 ? p : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * Math.PI * 2 / 3) + 1),
  bounce: (p) => {
    if (p < 1 / 2.75) return 7.5625 * p * p;
    if (p < 2 / 2.75) return 7.5625 * (p - 1.5 / 2.75) ** 2 + 0.75;
    if (p < 2.5 / 2.75) return 7.5625 * (p - 2.25 / 2.75) ** 2 + 0.9375;
    return 7.5625 * (p - 2.625 / 2.75) ** 2 + 0.984375;
  }
};

// An unknown name warns once and eases out. It doesn't throw: an expression is also evaluated while its element
// connects, where an error would leave the element unregistered.
pxl._unknownCurves = new Set();
pxl.findCurve = function(name) {
  const curve = pxl.CURVES[name];
  if (curve !== undefined) return curve;
  if (!pxl._unknownCurves.has(name)) {
    pxl._unknownCurves.add(name);
    console.warn(`[pxl] unknown curve '${name}', 'out' is used instead. Curves: ${Object.keys(pxl.CURVES).join(', ')}`);
  }
  return pxl.CURVES.out;
};

// curve(loop(2), 'bounce'). Progress outside 0–1 stays at the ends, where the formulas would run far away
pxl.scope.curve = (progress, name = 'out') => pxl.findCurve(name)(Math.max(0, Math.min(1, progress)));

// A value this close to its target, as a part of the distance of the move, is at rest. Not a fixed distance: alpha
// moves by 1, x by 1000.
pxl.MOTION_REST = 0.001;

pxl.follow = (index, target, seconds = 0.3) => pxl.moveTo(index, 0, target, seconds, 0);
pxl.spring = (index, target, seconds = 0.5, bounce = 0.3) => pxl.moveTo(index, 1, target, seconds, bounce);
pxl.ease = (index, target, seconds = 0.3, curve = 'out') => pxl.moveTo(index, 2, target, seconds, curve);

// A block: the names of the fields stay local
{
  // A slot is a Float64Array, and the steps read their numbers from it: numbers in object fields or passed between
  // functions would allocate in every frame.
  const VALUE = 0;
  const TARGET = 1;
  const PREVIOUS = 2; // the target of the last evaluation
  const KIND = 3;     // 0 follow, 1 spring, 2 ease, 3 tween
  const TIME = 4;     // the stage clock of the last evaluation in a frame; NaN: the move hasn't seen a frame
  const DT = 5;       // seconds since then
  const MOVING = 6;   // 1 while the value is on its way
  const SEEN = 7;     // 1 after the first evaluation in a frame
  const SPAN = 8;     // follow, spring: the distance of the move
  const VELOCITY = 9; // spring: units per second
  const FROM = 10;    // ease: the value at the start of the move
  const ELAPSED = 11; // ease: seconds since then; tween: since its first frame
  const SIZE = 12;

  const settle = function(slot) {
    slot[VALUE] = slot[TARGET];
    slot[VELOCITY] = 0;
    slot[MOVING] = 0;
  };

  // The slot counts as seen from its first frame on; until then it asks for that frame
  const waitForFrame = function(slot, stage) {
    if (stage === null) return;
    if (Number.isNaN(stage.frameTime)) pxl._isMotionRunning = true;
    else slot[SEEN] = 1;
  };

  // Time passes only between two frames of a move. A move that starts begins at 0: the first frame after an idle stage
  // adds up to 0.25 s to its clock, which would skip the first half of most moves.
  const passTime = function(slot, stage) {
    const now = stage.frameTime; // NaN outside a frame
    slot[DT] = slot[MOVING] === 1 && now > slot[TIME] ? now - slot[TIME] : 0;
    if (now === now) slot[TIME] = now;
    else if (slot[MOVING] === 0) slot[TIME] = NaN;
  };

  // The element moved to another stage, which has a clock of its own: its moves go on from the values shown
  pxl.changeMotionClock = function(motions) {
    for (const key in motions) {
      for (const slot of motions[key]) {
        if (slot !== undefined) slot[TIME] = NaN;
      }
    }
  };

  // What the three functions with a target share: the first value, the time step, a new target, the end of a move.
  // setting: the spring's bounce, the curve of ease
  pxl.moveTo = function(index, kind, target, seconds, setting) {
    if (typeof target === 'boolean') target = target ? 1 : 0;
    let slot = pxl._motionSlots[index];
    if (slot === undefined) slot = pxl._motionSlots[index] = new Float64Array(SIZE);

    // Not a number (a ref not connected yet, text): passed on, and the next number is a new first value
    if (!Number.isFinite(target)) {
      slot.fill(0);
      return target;
    }

    const stage = pxl._motionElement.stage;
    slot[PREVIOUS] = slot[TARGET];
    slot[TARGET] = target;

    // The first value is taken as it is. Until the first frame every value is a first value: while a page is parsed,
    // an element is evaluated before the variable it reads may be there. That frame must evaluate it, hence "running".
    if (slot[SEEN] === 0 || stage === null) {
      settle(slot);
      slot[KIND] = kind;
      waitForFrame(slot, stage);
      return target;
    }

    // Another function in a new string: a new move from the value shown
    if (slot[KIND] !== kind) {
      slot[KIND] = kind;
      slot[PREVIOUS] = NaN;
      slot[VELOCITY] = 0;
      slot[MOVING] = 0;
    }

    passTime(slot, stage);
    if (!(seconds > 0)) settle(slot); // also NaN
    else if (slot[MOVING] === 1 || slot[PREVIOUS] !== target) {
      if (kind === 0) followStep(slot, seconds);
      else if (kind === 1) springStep(slot, seconds, setting);
      else easeStep(slot, seconds, setting);
      if (slot[MOVING] === 1) pxl._isMotionRunning = true;
    }
    return slot[VALUE];
  };

  // 0 → 1 once, from the element's first frame on. A finished tween stays at 1, whatever its settings become.
  pxl.tween = function(index, seconds, curve = 'out', delay = 0) {
    let slot = pxl._motionSlots[index];
    if (slot === undefined) slot = pxl._motionSlots[index] = new Float64Array(SIZE);
    if (slot[KIND] !== 3) { // new, or another function in a new string
      slot.fill(0);
      slot[KIND] = 3;
    }

    const stage = pxl._motionElement.stage;
    if (slot[SEEN] === 0) {
      waitForFrame(slot, stage);
      if (slot[SEEN] === 0) return 0;
      slot[MOVING] = 1;
      slot[TIME] = stage.frameTime;
    }
    if (slot[MOVING] === 0 || stage === null) return slot[VALUE];

    passTime(slot, stage);
    slot[ELAPSED] += slot[DT];
    const progress = slot[ELAPSED] < delay ? 0 : seconds > 0 ? (slot[ELAPSED] - delay) / seconds : 1;
    if (progress < 1) {
      slot[VALUE] = progress > 0 ? pxl.findCurve(curve)(progress) : 0;
      pxl._isMotionRunning = true;
    } else { // also a NaN delay
      slot[VALUE] = 1;
      slot[MOVING] = 0;
    }
    return slot[VALUE];
  };

  // The distance left shrinks to 1 % in `seconds`
  const followStep = function(slot, seconds) {
    const target = slot[TARGET];
    if (slot[PREVIOUS] !== target) {
      slot[SPAN] = Math.abs(target - slot[VALUE]);
      slot[MOVING] = 1;
    }
    if (slot[DT] === 0) return; // a second evaluation in a frame must not change the value, not even by rounding
    const distance = (slot[VALUE] - target) * Math.pow(0.01, slot[DT] / seconds);
    slot[VALUE] = target + distance;
    if (Math.abs(distance) <= pxl.MOTION_REST * slot[SPAN]) settle(slot);
  };

  // A damped spring, solved exactly for the time step instead of in small steps: the same at every frame rate, and
  // stable after any gap. `seconds` is the time of one swing, if nothing damped it.
  const springStep = function(slot, seconds, bounce) {
    const target = slot[TARGET];
    const omega = Math.PI * 2 / seconds;
    if (slot[PREVIOUS] !== target) {
      slot[SPAN] = Math.max(Math.abs(target - slot[VALUE]), Math.abs(slot[VELOCITY]) / omega);
      slot[MOVING] = 1;
    }
    const dt = slot[DT];
    if (dt === 0) return;

    const damping = 1 - Math.max(0, Math.min(0.9, bounce)); // a bounce of 1 would never come to rest
    const x = slot[VALUE] - target;
    const v = slot[VELOCITY];
    const decay = Math.exp(-damping * omega * dt);
    let distance, velocity;
    if (damping === 1) {
      const b = v + omega * x;
      distance = decay * (x + b * dt);
      velocity = decay * (b - omega * (x + b * dt));
    } else {
      const swing = omega * Math.sqrt(1 - damping * damping);
      const b = (v + damping * omega * x) / swing;
      const cos = Math.cos(swing * dt);
      const sin = Math.sin(swing * dt);
      distance = decay * (x * cos + b * sin);
      velocity = decay * ((b * swing - damping * omega * x) * cos - (x * swing + damping * omega * b) * sin);
    }
    slot[VALUE] = target + distance;
    slot[VELOCITY] = velocity;
    // Written so that a NaN bounce ends the move instead of asking for frames forever
    const limit = pxl.MOTION_REST * slot[SPAN];
    if (!(Math.abs(distance) > limit || Math.abs(velocity) / omega > limit)) settle(slot);
  };

  // Goes on toward the previous target, then a new target starts a new move from there
  const easeStep = function(slot, seconds, curve) {
    const previous = slot[PREVIOUS];
    if (slot[DT] > 0) {
      slot[ELAPSED] += slot[DT];
      const progress = Math.min(1, slot[ELAPSED] / seconds);
      slot[VALUE] = progress === 1 ? previous : slot[FROM] + (previous - slot[FROM]) * pxl.findCurve(curve)(progress);
      if (progress === 1) slot[MOVING] = 0;
    }
    if (previous !== slot[TARGET]) {
      slot[FROM] = slot[VALUE];
      slot[ELAPSED] = 0;
      slot[MOVING] = 1;
    }
  };
}

// =========================================================================
// Gradients
// =========================================================================
// linear(), radial() and conic() in expressions return descriptors (plain objects with isGradient). A shape turns a
// descriptor into a CanvasGradient in its bounding box when it draws: Shape.createGradient(), through one
// pxl.GradientSlot for the fill and one for the stroke.

// Color stops for all gradient types: ['red', 'blue'] (evenly spaced) or [0, 'red', 1, 'blue']
pxl.parseStops = function(colorsArray) {
  const stops = [];
  if (!Array.isArray(colorsArray) || colorsArray.length === 0) return stops;
  if (typeof colorsArray[0] === 'string') {
    const step = 1 / (colorsArray.length - 1 || 1);
    for (let i = 0; i < colorsArray.length; i++) {
      stops.push({ offset: i * step, color: colorsArray[i] });
    }
  } else {
    for (let i = 0; i < colorsArray.length; i += 2) {
      stops.push({ offset: colorsArray[i], color: colorsArray[i + 1] });
    }
  }
  return stops;
};

pxl.scope.linear = (direction, colorsArray) => {
  const stops = pxl.parseStops(colorsArray);
  if (typeof direction === 'number') {
    return { isGradient: true, type: 'linear', angle: direction, stops };
  }
  if (direction) {
    return { isGradient: true, type: 'linear', x1: direction[0], y1: direction[1], x2: direction[2], y2: direction[3], stops };
  }
  return { isGradient: true, type: 'linear', angle: 0, stops };
};

pxl.scope.radial = (config, colorsArray) => {
  const stops = pxl.parseStops(colorsArray);
  let x0 = 0.5, y0 = 0.5, r0 = 0;
  let x1 = 0.5, y1 = 0.5, r1 = 0.5;

  if (typeof config === 'number') {
    r1 = config;
  } else if (config) {
    const len = config.length;
    if (len === 1) {
      r1 = config[0];
    } else if (len === 3) {
      x0 = config[0]; y0 = config[1]; r1 = config[2];
      x1 = x0; y1 = y0;
    } else if (len >= 6) {
      x0 = config[0]; y0 = config[1]; r0 = config[2];
      x1 = config[3]; y1 = config[4]; r1 = config[5];
    }
  }

  return { isGradient: true, type: 'radial', x0, y0, r0, x1, y1, r1, stops };
};

pxl.scope.conic = (angleOrConfig, colorsArray) => {
  const stops = pxl.parseStops(colorsArray);
  let startAngle = 0, cx = 0.5, cy = 0.5;
  if (typeof angleOrConfig === 'number') {
    startAngle = angleOrConfig;
  } else if (angleOrConfig) {
    startAngle = angleOrConfig[0] || 0;
    cx = angleOrConfig[1] ?? 0.5;
    cy = angleOrConfig[2] ?? 0.5;
  }
  return { isGradient: true, type: 'conic', startAngle, cx, cy, stops };
};

// Two descriptors of linear(), radial() or conic() that paint the same (pxl.isSameValue())
pxl.isSameGradient = function(a, b) {
  for (const key in a) {
    if (key !== 'stops' && a[key] !== b[key]) return false; // a linear gradient has an angle or two points
  }
  if (a.stops.length !== b.stops.length) return false;
  for (let i = 0; i < a.stops.length; i++) {
    if (a.stops[i].offset !== b.stops[i].offset || a.stops[i].color !== b.stops[i].color) return false;
  }
  return true;
};

// Radial gradient radius: a number is a logical length; a string is the distance from the center (x, y)
// to a side, a perimeter point or a CSS keyword of the bounding box (w × h)
pxl.resolveRadius = function(r, x, y, w, h) {
  if (typeof r === 'number') return Math.abs(r);

  // Sides: perpendicular distance
  if (r === 'top')    return Math.abs(y * h);
  if (r === 'bottom') return Math.abs((1 - y) * h);
  if (r === 'left')   return Math.abs(x * w);
  if (r === 'right')  return Math.abs((1 - x) * w);

  // Perimeter points (corners, edge midpoints): straight distance
  const ax = pxl.anchorX[r];
  if (ax !== undefined) {
    const dx = (x - ax) * w, dy = (y - pxl.anchorY[r]) * h;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // CSS keywords
  const lx = x * w, rx = (1 - x) * w;
  const ty = y * h, by = (1 - y) * h;
  switch (r) {
    case 'closest-side':   return Math.max(0.001, Math.min(lx, rx, ty, by));
    case 'farthest-side':  return Math.max(lx, rx, ty, by);
    case 'closest-corner':
      return Math.max(0.001, Math.min(Math.hypot(lx, ty), Math.hypot(rx, ty), Math.hypot(lx, by), Math.hypot(rx, by)));
    case 'farthest-corner':
      return Math.max(Math.hypot(lx, ty), Math.hypot(rx, ty), Math.hypot(lx, by), Math.hypot(rx, by));
    default: return 0;
  }
};

// =========================================================================
// pxl.GradientSlot: the CanvasGradient of a Shape's Fill or Stroke
// =========================================================================
pxl.GradientSlot = class GradientSlot {
  // isStroke: the stroke's slot, whose gradient spans at least the stroke width (build())
  constructor(isStroke) {
    this._isStroke = isStroke;
    // The descriptor, box and stroke width of the last build, its gradient, or its error
    this._config = null;
    this._left = 0;
    this._top = 0;
    this._right = 0;
    this._bottom = 0;
    this._sw = 0;
    this._grad = null;
    this._error = null;
  }

  // The CanvasGradient for a descriptor in box, reused while the descriptor, the box and the stroke width are
  // unchanged. A gradient that fails with these values (a typo in a stop color) fails again: the error is kept, so later
  // frames throw the same object instead of building a new one (Shape.render() catches it, reportError() stays quiet).
  resolve(ctx, descriptor, box, sw) {
    if (this._config === descriptor &&
        this._left === box.left && this._top === box.top &&
        this._right === box.right && this._bottom === box.bottom && this._sw === sw) {
      if (this._error) throw this._error;
      return this._grad;
    }

    this._config = descriptor;
    this._left = box.left;
    this._top = box.top;
    this._right = box.right;
    this._bottom = box.bottom;
    this._sw = sw;
    this._grad = null;
    this._error = null;
    try {
      this._grad = this.build(ctx, descriptor, box, sw);
    } catch (error) {
      this._error = error;
      throw error;
    }
    return this._grad;
  }

  // The CanvasGradient for a descriptor in box; resolve() keeps it
  build(ctx, styleValue, box, sw) {
    // A stroke is at least strokewidth thick: a line's box has a zero side, and a gradient across it would
    // have zero length and paint nothing. For the stroke, each side spans at least strokewidth around the center.
    // (design/done/2026-10-11_stroke_gradient_zero_dimension_hardening_plan.md)
    const width = this._isStroke ? Math.max(box.right - box.left, sw) : box.right - box.left;
    const height = this._isStroke ? Math.max(box.bottom - box.top, sw) : box.bottom - box.top;
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    const left = cx - width / 2;
    const top = cy - height / 2;

    let grad;

    if (styleValue.type === 'linear') {
      let gx1, gy1, gx2, gy2;

      if (styleValue.angle !== undefined) {
        const rad = styleValue.angle * Math.PI / 180;
        const cosRad = Math.cos(rad);
        const sinRad = Math.sin(rad);
        const distance = Math.abs((width / 2) * cosRad) + Math.abs((height / 2) * sinRad);
        gx1 = cx - distance * cosRad;
        gy1 = cy - distance * sinRad;
        gx2 = cx + distance * cosRad;
        gy2 = cy + distance * sinRad;
      } else {
        gx1 = left + width * styleValue.x1;
        gy1 = top + height * styleValue.y1;
        gx2 = left + width * styleValue.x2;
        gy2 = top + height * styleValue.y2;
      }

      grad = ctx.createLinearGradient(gx1, gy1, gx2, gy2);

    } else if (styleValue.type === 'radial') {
      const px0 = left + width * styleValue.x0;
      const py0 = top + height * styleValue.y0;
      const px1 = left + width * styleValue.x1;
      const py1 = top + height * styleValue.y1;

      const pr0 = pxl.resolveRadius(styleValue.r0, styleValue.x0, styleValue.y0, width, height);
      const pr1 = pxl.resolveRadius(styleValue.r1, styleValue.x1, styleValue.y1, width, height);

      grad = ctx.createRadialGradient(px0, py0, pr0, px1, py1, pr1);

    } else {
      // conic (descriptors only come from linear(), radial() and conic())
      const gcx = left + width * styleValue.cx;
      const gcy = top + height * styleValue.cy;
      grad = ctx.createConicGradient(styleValue.startAngle * Math.PI / 180, gcx, gcy);
    }

    // Offsets outside 0–1 throw in addColorStop; an animated stop may overshoot, so it parks at the end.
    // NaN (a ref that isn't connected yet) fails both comparisons and becomes 0.
    const stops = styleValue.stops;
    for (let i = 0; i < stops.length; i++) {
      const offset = stops[i].offset;
      grad.addColorStop(offset > 0 ? (offset < 1 ? offset : 1) : 0, stops[i].color);
    }
    return grad;
  }
};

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

// =========================================================================
// Handlers: pxl-on-* Attributes Are Listeners
// =========================================================================
// Handler attribute → the DOM event it listens to. Not on…: onclick is the browser's own handler attribute, and
// frameworks treat on… names as their own listeners (design/done/2026-10-30_framework_compatibility_plan.md §4.3).
// A handler is an ordinary listener on its shape or group: the engine only dispatches DOM events.
pxl.HANDLER_EVENTS = {
  'pxl-on-click': 'click', 'pxl-on-enter': 'pointerenter', 'pxl-on-leave': 'pointerleave',
  'pxl-on-down': 'pointerdown', 'pxl-on-up': 'pointerup', 'pxl-on-move': 'pointermove'
};

// The handlers record of a shape or group: one listener (or null) per event type
pxl.createHandlers = function() {
  return { click: null, pointerenter: null, pointerleave: null, pointerdown: null, pointerup: null, pointermove: null };
};

// The ref of handlers: ref.<id> reads the element's values like an expression does, and an assignment
// (ref.counter.value++, ref.box.r += 10) goes through the element's property, so it is tracked and redrawn like
// el.r = 10. Expressions keep pxl.nodes, the plain values: this wrapper never runs in a frame.
// Design: design/done/2026-11-27_handler_assignment_plan.md
pxl.handlerRef = new Proxy(pxl.nodes, {
  get(nodes, id) {
    const values = nodes[id];
    if (values === undefined) return undefined;
    const element = values.$node;
    element.assigningRef ??= new Proxy(values, pxl.ASSIGNING_REF);
    return element.assigningRef;
  }
});

// The element's attributes can be assigned (a Set per class, built on first use); states, readouts (tx, pN, a
// stage's mouseX), id, handler attributes and unknown names warn once per element type and name
pxl._assignableNames = new Map();
pxl._unassignableNames = new Set();
pxl.ASSIGNING_REF = {
  // A stage's time, for ref.main.t += 1. It isn't in the values, because expressions have t itself: a ref to it would
  // wake the stage's readers in every frame.
  get(values, name) {
    const element = values.$node;
    if (element instanceof pxl.Stage) return name === 't' ? element.t : values[name];
    element.refresh();
    return values[name];
  },

  set(values, name, value) {
    const element = values.$node;
    const Class = element.constructor;
    let names = pxl._assignableNames.get(Class);
    if (names === undefined) {
      names = new Set(Class.observedAttributes.filter((key) => key !== 'id' && !key.includes('-')));
      pxl._assignableNames.set(Class, names);
    }
    if (names.has(name)) {
      element[name] = value;
      return true;
    }
    const key = `${element.localName} ${String(name)}`;
    if (!pxl._unassignableNames.has(key)) {
      pxl._unassignableNames.add(key);
      console.warn(`[pxl] ${pxl.describe(element)}: ref.<id>.${String(name)} can't be assigned (not an attribute)`);
    }
    // Not assigned. Handlers are sloppy-mode code, so false fails silently after the warning; true would throw for
    // tx, ty and $node (fixed getters on values: a Proxy may not report them as assigned)
    return false;
  }
};

// Compiles a handler with the expression scope (Math names, colors, …), its own ref (pxl.handlerRef) and `this`
// bound to the element. A handler that throws is logged with its element and attribute; the event's other listeners
// still run.
pxl.compileHandler = function(element, name, source) {
  const handler = new Function('scope', 'ref', `
    const { ${pxl.scopeKeys()} } = scope;
    return function() {
      ${pxl.rewriteExpression(source, true)}
    };
  `)(pxl.scope, pxl.handlerRef);
  return function() {
    try {
      handler.call(element);
    } catch (error) {
      console.error(`[pxl] ${pxl.describe(element)} ${name} failed:`, error);
    }
  };
};

// =========================================================================
// Hit Test Context
// =========================================================================
// 1×1 canvas, used only for its context (hit testing never paints)
pxl.dummyCtx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
pxl._hitX = 0;
pxl._hitY = 0;
pxl._hitResult = false;

// fill() / stroke() test the hit point instead of painting: a shape's own draw() becomes its hit test
pxl.dummyCtx.fill = function() { if (this.isPointInPath(pxl._hitX, pxl._hitY)) pxl._hitResult = true; };
pxl.dummyCtx.stroke = function() { if (this.isPointInStroke(pxl._hitX, pxl._hitY)) pxl._hitResult = true; };

// =========================================================================
// DOM Events on Shapes
// =========================================================================
// Fields copied from the browser's event into Kilopixel's events (MouseEvent ignores the pointer fields)
pxl.EVENT_INIT_KEYS = [
  'screenX', 'screenY', 'clientX', 'clientY', 'ctrlKey', 'shiftKey', 'altKey', 'metaKey', 'button', 'buttons',
  'detail', 'movementX', 'movementY', 'pointerId', 'pointerType', 'isPrimary', 'width', 'height', 'pressure',
  'tangentialPressure', 'tiltX', 'tiltY', 'twist'
];

// Boundary events in the browser's order: out, leave, over, enter; the pointer events first, then their mouse
// versions (React onMouseEnter, Vue @mouseenter, Angular (mouseenter) listen to those)
pxl.BOUNDARY_EVENTS = [
  ['pointerout', 'pointerleave', 'pointerover', 'pointerenter'],
  ['mouseout', 'mouseleave', 'mouseover', 'mouseenter']
];

// A shape or group: the nodes that get events and hover / press states. Layers fill the stage and get none.
pxl.isShapeOrGroup = function(node) {
  return node !== null && !(node instanceof pxl.Layer);
};

// =========================================================================
// InteractionEngine: hit testing, hover / press states, DOM events
// =========================================================================
// Every shape is hit-tested, like elements in the DOM (design/done/2026-10-30_framework_compatibility_plan.md §22, §23).
// CSS pointer-events: none takes a shape, or a group or layer with everything inside it, out of hit testing.
// While the pointer rests, the hit test runs at most this often (ms); any pointer event tests at once
pxl.RESTING_HIT_INTERVAL = 100;

pxl.InteractionEngine = class InteractionEngine {
  constructor(stage) {
    this.stage = stage;

    // The innermost hovered and pressed node: a shape, or the group left over when that shape was removed.
    // Its groups up to the layer share the state.
    this._hovered = null;
    this._pressed = null;

    // Click target (plan §23, E7): the nearest shape or group that holds both the press and the release
    this._isPressStarted = false; // a press arrived since the last release
    this._isClickDecided = false; // the release decided the target of the next click
    this._clickTarget = null;
    this._isReleaseListening = false; // window listens for a release outside the stage while a press is held
    this._onWindowRelease = (e) => {
      if (!pxl.InteractionEngine.isSecondary(e) && !e.composedPath().includes(this.stage)) this.cancelPress();
    };

    this._cursor = ''; // written on the layer canvases
    this._isMouseDirty = false;
    this._isMoved = false; // a browser pointermove arrived since the last frame
    this._isOverCanvas = true; // false while the pointer is over HTML content inside a layer
    this._captured = null; // a shape or group that holds pointer capture: the browser sends it its events itself
    this._lastHitTime = -1e9; // performance.now() of the last hit test in process()
    this.isPictureNewer = false; // a layer drew since then (Stage.runFrame())
    this._moveX = 0; // movementX / Y of the browser's moves since the last Kilopixel move
    this._moveY = 0;
    this._queuedMoveX = 0;
    this._queuedMoveY = 0;

    // Hit test of a press, release or click when it arrives, kept for its position until the pointer moves or a
    // frame runs: one click brings up to five browser events at the same place
    this._cacheX = NaN;
    this._cacheY = NaN;
    this._cacheFrame = -1;
    this._cacheHit = null;

    // Kilopixel's events: collected during a hit test and dispatched after it (listeners may change or remove
    // shapes); the arrays grow once and are reused
    this._queueTypes = [];
    this._queueTargets = [];
    this._queueRelated = [];
    this._queueLength = 0;
    this._isFlushing = false;
    this._native = null; // the browser's last event: copied into Kilopixel's events
    this._dispatching = null; // the event Kilopixel dispatches right now: the stage ignores it when it bubbles past
    this._init = pxl.InteractionEngine.createInit();
    this._x = 0; // position of the last event read by readPosition(), in stage units
    this._y = 0;
  }

  static createInit() {
    const init = { bubbles: true, cancelable: true, composed: true, view: window, relatedTarget: null };
    for (const key of pxl.EVENT_INIT_KEYS) init[key] = undefined;
    return init;
  }

  // Touch points after the first: they get their own press, release and click, but mouseX, hover and isPressed
  // follow the primary pointer. A synthetic event without pointerType counts as primary.
  static isSecondary(e) {
    return e.isPrimary === false && e.pointerType !== '';
  }

  // --- Browser Events ---

  handleEvent(e) {
    if (e === this._dispatching) return; // Kilopixel's own event, bubbling through the stage
    const type = e.type;
    const isSecondary = pxl.InteractionEngine.isSecondary(e);
    // The browser's events over the canvases arrive retargeted to their layer (the canvas is in its shadow root).
    // Any other target is an element inside the stage: a shape that holds pointer capture, shape.click(), HTML
    // content placed in a layer. Those events already have their target and pass unchanged.
    const isFromCanvas = e.target === this.stage || e.target instanceof pxl.Layer;

    switch (type) {
      case 'pointermove':
        if (isSecondary) return;
        this._native = e;
        this._moveX += e.movementX;
        this._moveY += e.movementY;
        this._cacheFrame = -1;
        this._isOverCanvas = isFromCanvas || this._captured !== null;
        this.setPointer(e, isFromCanvas);
        this._isMouseDirty = true; // any move tests again in the next frame, also without a new position
        this._isMoved = true;
        this.stage.requestRender();
        return;
      case 'pointerenter':
        this.stage.values.isHovered = true;
        this._isMouseDirty = true;
        this.stage.requestRender();
        return;
      case 'pointerleave':
        this.stage.values.isHovered = false;
        this._isMouseDirty = true;
        this.stage.requestRender();
        return;
      case 'pointerout': {
        // The pointer leaves the stage: its shapes and groups get their leave events now, before the browser's
        // pointerout reaches the page (React's order: shape, group, layer), not in the next frame
        const to = e.relatedTarget;
        if (isSecondary || !isFromCanvas || (to !== null && this.stage.contains(to))) return;
        this._native = e;
        this.stage.values.isHovered = false;
        this._isMouseDirty = true;
        this.hover(null);
        this.updateCursor();
        this.flush();
        this.stage.requestRender();
        return;
      }
      case 'gotpointercapture':
        if (!isSecondary && !isFromCanvas) this._captured = e.target;
        return;
      case 'lostpointercapture':
        if (this._captured === e.target) this._captured = null;
        return;
      case 'pointercancel':
        // Touch scrolling cancels the pointer: a release without pxl-on-up and click (E8)
        if (!isSecondary) this.cancelPress();
        return;
    }

    // pointerdown, pointerup, mousedown, mouseup, click, dblclick, contextmenu: hit-tested when they arrive (D4)
    if (!isFromCanvas) {
      if (type === 'pointerup' && !isSecondary) this.cancelPress(); // the release of a captured pointer
      return;
    }
    if (this.stage.unit === 0) return;
    if (isSecondary) {
      const hit = this.hitAt(e);
      if (hit !== null) this.redispatch(e, hit);
      return;
    }
    this._native = e;
    let target;
    if (type === 'pointerdown' || type === 'pointerup') {
      // A tap may come without a move before it: the pointer moves here, and the hover change (enter events)
      // comes before the press, as in the DOM
      if (this.setPointer(e, true)) this.stage.requestRender();
      target = this.hitAt(e);
      this.hover(target);
      this.updateCursor();
      if (type === 'pointerdown') {
        this.press(target);
      } else {
        // E7: a click goes to the nearest shape or group that holds both the press and the release; pressed on one
        // shape and released on another, the browser's click passes to the stage
        this._isClickDecided = this._isPressStarted;
        this._clickTarget = this._isPressStarted ? this.commonNode(this._pressed, target) : null;
        this._isPressStarted = false;
        this.endPress();
      }
      this.flush();
    } else if (type === 'click') {
      // A click without a press on this stage (a synthetic click) goes to the shape under it
      target = this._isClickDecided ? this._clickTarget : this.hitAt(e);
      this._isClickDecided = false;
      this._clickTarget = null;
      this._cacheFrame = -1;
    } else {
      target = this.hitAt(e);
    }
    if (target !== null && target.isConnected) this.redispatch(e, target);
  }

  // Reads the event's position in stage units into this._x / this._y; false while the stage has no size.
  // Over the canvas, offsetX is relative to the stage. Any other target (a captured shape is display: none, its
  // offsetX equals clientX) is measured against the stage's box.
  readPosition(e, isFromCanvas) {
    const unit = this.stage.unit;
    if (unit === 0) return false;
    if (isFromCanvas) {
      this._x = e.offsetX / unit;
      this._y = e.offsetY / unit;
    } else {
      // The page's CSS may scale the stage (transform, zoom): then the box is larger than the stage's own width.
      // offsetX above already has that in it. A hidden stage has no box: scale 1. A rotated stage isn't covered.
      const stage = this.stage, rect = stage.getBoundingClientRect();
      const scaleX = rect.width / stage.offsetWidth || 1, scaleY = rect.height / stage.offsetHeight || 1;
      this._x = ((e.clientX - rect.left) / scaleX - stage.clientLeft) / unit;
      this._y = ((e.clientY - rect.top) / scaleY - stage.clientTop) / unit;
    }
    return true;
  }

  // Moves the stage's pointer (mouseX / mouseY) to the event; true if it changed
  setPointer(e, isFromCanvas) {
    if (!this.readPosition(e, isFromCanvas)) return false;
    this.stage.hasPointer = true;
    const values = this.stage.values;
    if (values.mouseX === this._x && values.mouseY === this._y) return false;
    values.mouseX = this._x;
    values.mouseY = this._y;
    this._isMouseDirty = true;
    return true;
  }

  // The topmost shape under a press, release or click, at the event's own position
  hitAt(e) {
    this.readPosition(e, true);
    const hit = this._cacheHit;
    if (this._x === this._cacheX && this._y === this._cacheY && this._cacheFrame === pxl._frame &&
        (hit === null || hit.isConnected)) {
      return hit;
    }
    this._cacheX = this._x;
    this._cacheY = this._y;
    this._cacheFrame = pxl._frame;
    this._cacheHit = this.findShapeAt(this._x, this._y);
    return this._cacheHit;
  }

  // --- States ---

  setState(node, key, value) {
    if (node.values[key] === value) return;
    node.values[key] = value;
    pxl.markChanged(node);
  }

  // Sets a state on node and its groups, up to (not including) stop or the layer
  setChain(node, stop, key, value) {
    for (let n = node; pxl.isShapeOrGroup(n) && n !== stop; n = n.parentContainer) this.setState(n, key, value);
  }

  // The nearest shape or group that contains both a and b, or null
  commonNode(a, b) {
    if (a === null || b === null) return null;
    for (let n = a; pxl.isShapeOrGroup(n); n = n.parentContainer) {
      if (n.contains(b)) return n;
    }
    return null;
  }

  // The pointer is now over next (a shape, or null): isHovered on the nodes left and entered, and their boundary
  // events (E6). Moving between shapes of one group leaves and enters nothing on the group. relatedTarget is the
  // node left or entered, or the shape's layer for empty space.
  // Over empty space the layer is the element under the pointer, as in the DOM: moving onto a shape, the layer gets
  // pointerout / mouseout first (relatedTarget: the shape), and moving off it, pointerover / mouseover after the leave
  // events. The browser sends neither (the pointer stays on the same canvas). React needs them: it builds
  // onPointerEnter / onPointerLeave only from the out events and ignores an over event whose relatedTarget is an
  // element it rendered, such as the layer (found with a React 19 page, plan §23.8).
  hover(next) {
    const prev = this._hovered;
    if (prev === next) return;
    this._hovered = next;
    const from = prev !== null ? prev : next.parentLayer;
    const to = next !== null ? next : prev.parentLayer;
    for (let k = 0; k < 2; k++) {
      const types = pxl.BOUNDARY_EVENTS[k], isPointer = k === 0;
      if (prev !== null) {
        this.queue(types[0], prev, to);
        for (let n = prev; pxl.isShapeOrGroup(n) && !(next !== null && n.contains(next)); n = n.parentContainer) {
          if (isPointer) this.setState(n, 'isHovered', false);
          this.queue(types[1], n, to);
        }
      } else {
        this.queue(types[0], from, next); // the layer, left for the shape
      }
      if (next === null) this.queue(types[2], to, prev); // the layer, entered from the shape
      if (next !== null) {
        this.queue(types[2], next, from);
        // Enter events go from the outermost node entered down to the shape: counted first, then filled backwards
        let count = 0;
        for (let n = next; pxl.isShapeOrGroup(n) && !(prev !== null && n.contains(prev)); n = n.parentContainer) count++;
        let i = this._queueLength + count;
        this._queueLength = i;
        for (let n = next; count > 0; count--, n = n.parentContainer) {
          if (isPointer) this.setState(n, 'isHovered', true);
          i--;
          this._queueTypes[i] = types[3];
          this._queueTargets[i] = n;
          this._queueRelated[i] = from;
        }
      }
    }
  }

  // A press starts on target (a shape, or null over empty space): isPressed on it and its groups
  press(target) {
    this.endPress();
    this._isPressStarted = true;
    this._isClickDecided = false;
    if (target === null) return;
    this._pressed = target;
    this.setChain(target, null, 'isPressed', true);
    // A release outside the stage doesn't reach it: window tells. Listening only while a press is held.
    window.addEventListener('pointerup', this._onWindowRelease, true);
    window.addEventListener('pointercancel', this._onWindowRelease, true);
    this._isReleaseListening = true;
  }

  endPress() {
    if (this._pressed !== null) {
      this.setChain(this._pressed, null, 'isPressed', false);
      this._pressed = null;
    }
    if (this._isReleaseListening) {
      window.removeEventListener('pointerup', this._onWindowRelease, true);
      window.removeEventListener('pointercancel', this._onWindowRelease, true);
      this._isReleaseListening = false;
    }
  }

  // Released outside the stage, cancelled or released under pointer capture: no click from Kilopixel
  cancelPress() {
    this.endPress();
    this._isPressStarted = false;
    this._isClickDecided = false;
    this._clickTarget = null;
  }

  // A shape or group that leaves the DOM gives up hover and press. The state passes to its nearest group that is
  // still in the page, which stays hovered or pressed without new enter events.
  releaseElement(el) {
    if (this._hovered !== null && el.contains(this._hovered)) this._hovered = this.release(this._hovered, el, 'isHovered');
    if (this._pressed !== null && el.contains(this._pressed)) this._pressed = this.release(this._pressed, el, 'isPressed');
    if (this._captured !== null && el.contains(this._captured)) this._captured = null;
    if (this._clickTarget !== null && el.contains(this._clickTarget)) this._clickTarget = null;
  }

  release(node, removed, key) {
    const parent = removed.parentContainer;
    this.setChain(node, parent, key, false);
    return pxl.isShapeOrGroup(parent) && parent.isConnected ? parent : null;
  }

  // The stage left the page: every state is cleared, without events (the DOM sends none to removed elements)
  reset() {
    if (this._hovered !== null) this.setChain(this._hovered, null, 'isHovered', false);
    this._hovered = null;
    this.cancelPress();
    this._captured = null;
    this._native = null;
    this._cacheHit = null;
    this._cacheFrame = -1;
    this.updateCursor(); // nothing hovered: removes the cursor from the canvases
    for (let i = 0; i < this._queueLength; i++) {
      this._queueTargets[i] = null;
      this._queueRelated[i] = null;
    }
    this._queueLength = 0;
  }

  // The hovered shape's CSS cursor (inherited from its groups and layer; [pxl-on-click] gives the hand, see
  // pxl.defaultStyles()), read in every hit test, so a class change shows while the pointer rests on the shape.
  // Written on the layer canvases, in their shadow roots, where no framework style binding overwrites it; '' (empty
  // space, or auto) removes it, so page CSS applies.
  updateCursor() {
    let cursor = '';
    if (this._hovered !== null) {
      cursor = this._hovered.cssStyle().cursor;
      if (cursor === 'auto') cursor = '';
    }
    if (cursor === this._cursor) return;
    this._cursor = cursor;
    const layers = this.stage.layers;
    for (let i = 0; i < layers.length; i++) layers[i].setCursor(cursor);
  }

  // --- Dispatch ---

  queue(type, target, related) {
    const i = this._queueLength++;
    this._queueTypes[i] = type;
    this._queueTargets[i] = target;
    this._queueRelated[i] = related;
  }

  // Dispatches the queued events. A listener that causes more events (a hover change, a dispatch on the canvas)
  // adds them to the queue, and this loop dispatches them too.
  flush() {
    if (this._isFlushing) return;
    this._isFlushing = true;
    for (let i = 0; i < this._queueLength; i++) {
      this.dispatch(this._queueTypes[i], this._queueTargets[i], this._queueRelated[i], this._native, null);
      this._queueTargets[i] = null; // no references kept to elements that may be removed
      this._queueRelated[i] = null;
    }
    this._queueLength = 0;
    this._isFlushing = false;
  }

  // Stops the browser's event at the stage and dispatches the same event on target instead: every listener sees one
  // event, with the shape as target (D4). preventDefault() on Kilopixel's event is passed on to the browser's.
  redispatch(e, target) {
    e.stopPropagation();
    if (!this.dispatch(e.type, target, null, e, e.constructor)) e.preventDefault();
  }

  // One new event object per dispatch, as the browser does: event fields are read-only, and frameworks and user
  // code may keep the object. The init object is reused. Returns false if a listener called preventDefault().
  dispatch(type, target, related, source, EventClass) {
    const init = this._init;
    if (source !== null) {
      const keys = pxl.EVENT_INIT_KEYS;
      for (let i = 0; i < keys.length; i++) init[keys[i]] = source[keys[i]];
    }
    if (type === 'pointermove' || type === 'mousemove') {
      // The browser's moves since the last frame, summed: drag code that adds up movementX loses nothing
      init.movementX = this._queuedMoveX;
      init.movementY = this._queuedMoveY;
    }
    // Enter and leave don't bubble and can't be cancelled; every other type does both
    const bubbles = type !== 'pointerenter' && type !== 'pointerleave' && type !== 'mouseenter' && type !== 'mouseleave';
    init.bubbles = bubbles;
    init.cancelable = bubbles;
    init.relatedTarget = related;
    if (EventClass === null) EventClass = type.charCodeAt(0) === 112 ? PointerEvent : MouseEvent; // 'p'ointer…
    const event = new EventClass(type, init);
    init.relatedTarget = null;
    const previous = this._dispatching;
    this._dispatching = event;
    const result = target.dispatchEvent(event); // a listener that throws is reported by the browser
    this._dispatching = previous;
    return result;
  }

  // --- Hit Testing ---

  // The topmost shape under the point (x, y) in stage units, or null. Walks the layers and their children in reverse
  // drawing order, so no list of shapes has to be kept or sorted; hidden layers and groups are skipped with
  // everything inside them. Uses the values of the last update: the picture on screen.
  findShapeAt(x, y) {
    pxl._hitX = x * this.stage.unit;
    pxl._hitY = y * this.stage.unit;
    const layers = this.stage.layers;
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (layer.isHidden()) continue;
      // A layer is a real box on the page: CSS can hide it (display, visibility). Few layers, so reading them costs
      // little. Its pointer-events is not checked here: the shapes inherit it, and a shape with pointer-events: auto
      // inside a layer with none is hit, as in the DOM. Shapes are only read when they could be hit.
      const css = layer.cssStyle();
      if (css.display === 'none' || css.visibility === 'hidden') continue;
      const hit = this.findShapeIn(layer, x, y);
      if (hit) return hit;
    }
    return null;
  }

  findShapeIn(container, x, y) {
    const children = container.childList;
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i];
      if (child.isHidden() || !pxl.isChildOf(child, container)) continue;
      if (child.childList !== null) {
        // A group (also a layer nested in a layer, which the engine doesn't really support)
        const hit = this.findShapeIn(child, x, y);
        if (hit) return hit;
      } else if (child.draw && this.hitsShape(child, x, y)) {
        return child;
      }
    }
    return null;
  }

  // The box check first (cheap, rules out almost every shape), then the shape's CSS pointer-events (inherited from
  // its groups and layer), then the exact test: the shape's own drawing on pxl.dummyCtx, with its global matrix.
  // A shape that throws here is not hit; the dummy context is restored either way.
  // save() / restore() only around the exact test: about 1 µs per pair, which every shape would pay otherwise.
  hitsShape(shape, x, y) {
    try {
      if (!shape.mayContainPoint(x, y) || shape.cssStyle().pointerEvents === 'none') return false;
    } catch (error) {
      shape.reportError(error); // a custom getBoundingBox() that throws
      return false;
    }
    const ctx = pxl.dummyCtx;
    pxl._hitResult = false;
    ctx.save();
    try {
      // In logical units, like the layer: the global matrix scaled by u
      const m = shape.getGlobalMatrix(), u = this.stage.unit;
      if (!Number.isFinite(m[0] + m[1] + m[2] + m[3] + m[4] + m[5])) return false; // not drawn (pxl.isPlaced())
      ctx.setTransform(m[0] * u, m[1] * u, m[2] * u, m[3] * u, m[4] * u, m[5] * u);
      ctx.beginPath();
      // Shapes that can't express their hit area as a path (e.g. text) provide hitTest()
      if (shape.hitTest) shape.hitTest(ctx);
      else shape.draw(ctx);
    } catch (error) {
      shape.reportError(error);
      return false;
    } finally {
      ctx.restore();
    }
    return pxl._hitResult;
  }

  // --- Frame ---

  // Seconds until the next hit test under a resting pointer, Infinity when none is needed. The last change of a picture
  // needs one more, also when no other frame follows: a button that moved away from the pointer is no longer hovered.
  // With the sleep margin, so that the frame isn't too early for the test.
  timeToHitTest() {
    if (!this.isPictureNewer || !this.stage.values.isHovered || !this._isOverCanvas) return Infinity;
    return Math.max(0, this._lastHitTime + pxl.RESTING_HIT_INTERVAL - performance.now()) / 1000 + pxl.SLEEP_MARGIN;
  }

  // Start of every frame (Stage.render()): the stage's pointer values, the hit test, hover states with their
  // boundary events, and one move event on the shape under a moving pointer. Presses, releases and clicks are
  // handled when they arrive (handleEvent()). Touches no layer: only readers of a changed state redraw.
  process() {
    const values = this.stage.values;
    const isPointerChanged = this._isMouseDirty;
    if (isPointerChanged) {
      pxl.markChanged(this.stage);
      this._isMouseDirty = false;
    }

    if (!values.isHovered || !this._isOverCanvas) {
      this.hover(null);
      this.updateCursor();
    } else {
      // A resting pointer is tested again at most every RESTING_HIT_INTERVAL ms: shapes may move under it, but a page
      // with many animated shapes shouldn't pay the walk in every frame (0.4–1 ms per 1,000 shapes, measured with
      // design/prototypes/2026-10-30_framework_compatibility/hit_walk_bench.html)
      const now = performance.now();
      if (isPointerChanged || now - this._lastHitTime >= pxl.RESTING_HIT_INTERVAL) {
        this._lastHitTime = now;
        this.isPictureNewer = false;
        this.hover(this.findShapeAt(values.mouseX, values.mouseY));
        this.updateCursor();
      }
    }

    // One move per frame on the shape under the pointer, like the browser's own frame-aligned moves. While a shape
    // holds pointer capture, the browser sends the moves to it itself.
    if (this._isMoved) {
      if (this._hovered !== null && this._captured === null) {
        this._queuedMoveX = this._moveX;
        this._queuedMoveY = this._moveY;
        this.queue('pointermove', this._hovered, null);
        this.queue('mousemove', this._hovered, null);
      }
      this._moveX = 0;
      this._moveY = 0;
      this._isMoved = false;
    }
    this.flush();
  }
};

// =========================================================================
// Performance Monitor
// =========================================================================

// The timer that publishes fps, renderAvg, renderMax and load of every stage and its layers once per second
// (Stage.publishMetrics()).
// Its own timer, not the frame loop: an idle page publishes 0 instead of keeping the last values. Runs while any stage
// is connected (pxl.stages, stage.js).
// renderAvg and renderMax are published in ms with at most 2 decimals: still numbers for expressions, short enough for
// ${…} without toFixed(), and browsers measure time in steps of about 0.1 ms anyway
pxl.roundMs = function(ms) {
  return Math.round(ms * 100) / 100;
};

pxl.perf = {
  _timer: 0,
  _lastPublish: 0,

  // On every stage connect; starts the timer for the first one
  start: function() {
    if (pxl.perf._timer) return;
    pxl.perf._lastPublish = performance.now();
    pxl.perf._timer = setInterval(pxl.perf.publish, 1000);
  },

  // After the last stage left
  stop: function() {
    if (!pxl.perf._timer) return;
    clearInterval(pxl.perf._timer);
    pxl.perf._timer = 0;
  },

  publish: function() {
    // Divided by the real interval: timers in background tabs or after a long frame fire late
    const now = performance.now();
    const seconds = (now - pxl.perf._lastPublish) / 1000;
    pxl.perf._lastPublish = now;
    for (let i = 0; i < pxl.stages.length; i++) pxl.stages[i].publishMetrics(seconds);
  }
};

// Frame number, counted by every Stage.render(): per-frame state (_failedFrame, a layer's update frame) is stored as
// the frame it belongs to, so it never needs a reset
pxl._frame = 0;

// About one frame (s): a stage whose throttled layers wait longer than two of them for their window sleeps in a timer
// and wakes this much before the window (Stage.render())
pxl.SLEEP_MARGIN = 1 / 60;

// The most a gap between two frames that the stage didn't plan (out of view, a hidden tab, display: none, a long
// task) adds to its clock, in seconds (Stage._frameCallback)
pxl.MAX_CLOCK_GAP = 0.25;
// A steady slow frame rate is no pause (a throttled or not yet shown window, a busy start: browsers often deliver
// 1 fps): a gap also counts up to twice the unplanned part of the gap before it, at most this many seconds
pxl.MAX_SLOW_FRAME = 1;

// Every connected stage, in no particular order: a stage joins on connect and leaves on disconnect. Read by
// pxl.wakeReaders(), pxl.fontsArrived() and pxl.perf's timer.
pxl.stages = [];

// Default styles of stages, variables and shapes, in a cascade layer so that any page CSS wins over them, also CSS in
// the page's own cascade layers: the <style> goes first, and the layer declared first ranks lowest.
// :state(fallback): see Stage.markFallbackWidth().
// Shapes and groups draw on the canvas, not as elements: content written inside them (<pxl-text>{label}</pxl-text>
// in JSX) would otherwise appear as page text through the layer's <slot>. Content placed directly in a layer
// (accessible text, buttons) stays visible. The shape tags come from pxl.defineShape(), built-in and custom alike.
// The grid is out of hit testing: it covers the whole stage and would catch the pointer between its lines
// (design/done/2026-10-30_framework_compatibility_plan.md §23, E4). A page can set pointer-events: auto on it.
// Click and press handlers show the hand, like the browser's own rule for links (E1); the shapes inside a group
// inherit it. The cursor is otherwise only CSS: a framework listener gets the hand from cursor: pointer.
pxl.defaultStyles = function() {
  return `@layer pxl {
  pxl-stage { display: block; position: relative; width: 100%; }
  pxl-stage[hidden] { display: none !important; }
  pxl-stage:state(fallback) { contain: inline-size; contain-intrinsic-inline-size: 300px; min-width: 0; }
  ${['pxl-var', 'pxl-group', ...pxl._shapeTags].join(', ')} { display: none; }
  pxl-grid { pointer-events: none; }
  [pxl-on-click], [pxl-on-down], [pxl-on-up] { cursor: pointer; }
}`;
};

// The tags defined by pxl.defineShape(), and every <style data-pxl> written so far
pxl._shapeTags = [];
pxl._styleElements = [];

// Once per document, and once per shadow root that holds a stage (document styles don't reach into it)
pxl.addDefaultStyles = function(root) {
  if (root.querySelector('style[data-pxl]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-pxl', '');
  style.textContent = pxl.defaultStyles();
  (root === document ? document.head : root).prepend(style);
  pxl._styleElements.push(style);
};

// A shape tag defined later (a custom shape's script) is hidden in every style written so far, too
pxl.hideShapeTag = function(tag) {
  pxl._shapeTags.push(tag);
  const text = pxl.defaultStyles();
  for (let i = 0; i < pxl._styleElements.length; i++) pxl._styleElements[i].textContent = text;
};

pxl.addDefaultStyles(document);

pxl.Stage = class Stage extends HTMLElement {
  static get observedAttributes() { return ['ratio', 'alwaysrender', 'paused', 't', 'id']; }

  // Browser events handled by the stage's InteractionEngine (its handleEvent). The second list is handled in the
  // capture phase, when the event arrives: over a shape, the browser's event is stopped there and dispatched on the
  // shape instead (design/done/2026-10-30_framework_compatibility_plan.md §4.1, D4).
  static POINTER_EVENTS = ['pointermove', 'pointerenter', 'pointerleave', 'gotpointercapture', 'lostpointercapture'];
  static ARRIVING_EVENTS = [
    'pointerdown', 'pointerup', 'pointercancel', 'pointerout', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'
  ];

  constructor() {
    super();
    // Before any field exists: own properties now were set before the upgrade (pxl.takeOwnProperties)
    const ownKeys = Object.keys(this);
    this.layers = [];
    // Stage-level <pxl-var>: inside the stage, outside every layer. In no order: what others read is a source, evaluated
    // before
    this._variables = [];
    this._isOrderDirty = false; // layers need sorting by DOM position
    this._isUpdatePending = false;
    this._frameRequest = 0; // the frame asked for while _isUpdatePending
    this._isRendering = false; // render() is running: it asks for the next frame itself when it ends
    this._isSizePending = true;
    this._isVisible = true;
    this.unit = 0;
    // The layer canvases' size in device pixels, and device pixels per CSS pixel (set by resize())
    this._deviceWidth = 0;
    this._deviceHeight = 0;
    this._dpr = 1;
    this._resizeObserver = null;
    this._intersectionObserver = null;
    this._parsedRatio = 16 / 9;
    this._internals = null; // ElementInternals, attached when the stage first needs the fallback width
    this.registeredId = null; // the id under which pxl.nodes holds the values (pxl.registerNode())
    this._isRegistered = false; // connectedCallback has run: id changes from now on move the registry entry
    this.changeVersion = 0; // a source like any element: its pointer, size and monitor values (pxl.markChanged())

    // The update phase: the order of sources and the readers (pxl.UpdateScheduler, reactivity.js)
    this.scheduler = new pxl.UpdateScheduler(this);

    this.hasPointer = false; // a pointer has been over the stage; until then mouseX / mouseY are its middle

    // Published as ref.<id>.*; the monitor's fps, renderAvg, renderMax and load once per second (publishMetrics())
    this.values = {
      mouseX: 500, mouseY: 500 / this._parsedRatio, isHovered: false, width: 1000, height: 1000 / this._parsedRatio,
      fps: 0, renderAvg: 0, renderMax: 0, load: 0, paused: false
    };
    Object.defineProperty(this.values, '$node', { value: this, enumerable: false, writable: false });
    this.assigningRef = null; // what ref.<id> returns in handlers (pxl.handlerRef), created on first use

    // Properties set before the upgrade, applied in connectedCallback: [name, value, …] or null
    this._pendingProperties = ownKeys.length === 0 ? null : pxl.takeOwnProperties(this, ownKeys);

    // Since the last publishMetrics(): frames, their total and longest time (ms), and the frames in which a layer drew
    this._perfFrames = 0;
    this._perfAccumulated = 0;
    this._perfMax = 0;
    this._perfDrawnFrames = 0;
    this._isFirstAfterPublish = false;

    // The stage clock, t of every expression: seconds since the stage's first draw, advanced by each frame by the real
    // time since the previous one. A gap the stage didn't plan counts at most pxl.MAX_CLOCK_GAP, or as much as a
    // steady slow rate needs (pxl.MAX_SLOW_FRAME); the sleep it planned (render()) counts in full. Whatever stopped the
    // frames only shows as a gap, except that a stage coming into view goes on where it stopped (observeVisibility()).
    // Design: design/done/2026-12-04_stage_clock_plan.md
    this._clock = 0;
    this._lastFrameTime = -1; // the timestamp (ms) of the last frame; -1: the next frame adds no time
    this._plannedWait = 0; // seconds until the wake-up the last render() planned, 0 when it planned none
    this._lastSlowness = 0; // seconds by which the last gap exceeded the planned wait
    // A time that was set (the t property) and that no draw has reached yet, see jump(). The flag is for the frame:
    // reading a decimal number from a field allocates.
    this._hasNewTime = false;
    this._newTime = 0;
    this._hasDrawn = false; // since the page is loaded; until then elements may follow, and a jump starts from 0
    this._frameCallback = (now) => {
      this._isUpdatePending = false;
      if (this.isUnseen()) {
        if (this.scheduler.isReadOutside()) this.updateUnseen();
        return;
      }
      // Never negative: a frame's timestamp is when the frame began, which can be earlier than a time read before it
      const gap = this._lastFrameTime < 0 ? 0 : Math.max(0, now - this._lastFrameTime) / 1000;
      if (now > this._lastFrameTime) this._lastFrameTime = now;
      const allowed = Math.max(pxl.MAX_CLOCK_GAP, Math.min(2 * this._lastSlowness, pxl.MAX_SLOW_FRAME));
      // Paused, the clock stands still: frames come only for changes, drawn at the stopped t
      if (!this.values.paused) {
        this._clock += Math.min(gap, this._plannedWait + allowed);
        this._lastSlowness = Math.max(0, gap - this._plannedWait);
      }
      this.render();
    };
    // The t of the frame being drawn, NaN outside a frame (src/motion.js)
    this.frameTime = NaN;
    // Sleeping until a throttled layer's window (render()): the timer, 0 when none
    this._sleepTimer = 0;
    this._wakeCallback = () => {
      this._sleepTimer = 0;
      this.requestRender();
    };

    this.interaction = new pxl.InteractionEngine(this);
  }

  // Properties for frameworks (design/done/2026-10-30_framework_compatibility_plan.md §24). Unlike the other elements', they
  // write the attribute: a stage has two, set rarely, and the attribute path parses them. false, null and undefined
  // remove the attribute.
  get ratio() {
    return this._parsedRatio;
  }

  set ratio(value) {
    this.reflectAttribute('ratio', value);
  }

  get alwaysrender() {
    return this.isAlwaysRender();
  }

  set alwaysrender(value) {
    this.reflectAttribute('alwaysrender', value);
  }

  get paused() {
    return this.values.paused;
  }

  set paused(value) {
    this.reflectAttribute('paused', value);
  }

  // The stage's time in seconds. Setting it draws at once, whether the stage plays or is paused, and also where the
  // browser runs no frames and has given the stage no size yet (a background tab, a hidden browser of a test tool).
  // Anything but a number is ignored: false or null from a framework is no time. The attribute sets the time when it
  // is set or changed, and isn't written back. Design: design/done/2026-12-20_settable_t_plan.md
  get t() {
    return this._hasNewTime ? this._newTime : this._clock;
  }

  set t(value) {
    if (typeof value === 'string' && value !== '') value = pxl.parseAttributeValue(value);
    if (!Number.isFinite(value)) return;
    const time = Math.max(0, value);
    if (time === this.t && !this._isSizePending) return;
    this._newTime = time;
    this._hasNewTime = true;
    // Not connected, or its children aren't upgraded yet: the first draw applies it. In a frame (a hover handler):
    // that frame does.
    if (!this._isRegistered || this._isRendering) return;
    if (this._isSizePending) this.resize();
    else this.render();
  }

  reflectAttribute(name, value) {
    if (value === false || value === null || value === undefined) this.removeAttribute(name);
    else this.setAttribute(name, value === true ? '' : String(value));
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if (name === 'id') {
      if (this._isRegistered) pxl.renameNode(this, oldValue, newValue);
    } else if (name === 'ratio') {
      // Bare or removed ratio falls back to the default 16 / 9
      this._parsedRatio = (newValue === null || newValue === '') ? 16 / 9 : pxl.parseAttributeValue(newValue);
      this.style.aspectRatio = this._parsedRatio;
      this.values.height = 1000 / this._parsedRatio;
      if (!this.hasPointer) this.values.mouseY = this.values.height / 2 || 500; // ratio="none" has no height
      pxl.markChanged(this);
      // A grid is drawn up to the height, also when the page's CSS sets the stage's size and nothing is resized
      this.invalidateLayers();
    } else if (name === 'alwaysrender') {
      if (this.isAlwaysRender()) {
        this._intersectionObserver?.disconnect();
        this._intersectionObserver = null;
        this._isVisible = true;
        this.requestRender();
      } else if (this.isConnected) {
        this.observeVisibility();
      }
    } else if (name === 'paused') {
      // Like a <video>: the clock stops and nothing animated asks for frames, but changes still draw (hover, handlers,
      // attributes), so a play button on the stage works. Playing again goes on where it stopped: the next frame adds
      // no time. Design: design/done/2026-12-17_stage_paused_plan.md
      const paused = newValue === '' || newValue === 'true';
      if (paused === this.values.paused) return;
      this.values.paused = paused;
      if (paused) {
        clearTimeout(this._sleepTimer);
        this._sleepTimer = 0;
        this._plannedWait = 0;
      } else {
        this._lastFrameTime = -1;
      }
      pxl.markChanged(this);
      this.requestRender();
    } else if (name === 't') {
      this.t = newValue;
    }
  }

  connectedCallback() {
    if (this._pendingProperties !== null) {
      const pending = this._pendingProperties;
      this._pendingProperties = null;
      pxl.setPendingProperties(this, pending);
    }
    this._isVisible = true;
    if (this.id) pxl.registerNode(this, this.id);
    this._isRegistered = true;

    // display, position and width come from pxl.defaultStyles(); the aspect ratio stays inline, because the
    // coordinate system depends on it
    const root = this.getRootNode();
    if (root instanceof ShadowRoot) pxl.addDefaultStyles(root);
    this.style.aspectRatio = this._parsedRatio;

    this._resizeObserver = new ResizeObserver((entries) => this.resize(entries[entries.length - 1]));
    try {
      this._resizeObserver.observe(this, { box: 'device-pixel-content-box' });
    } catch (e) {
      this._resizeObserver.observe(this, { box: 'content-box' }); // Safari: no device-pixel-content-box
    }

    for (const type of pxl.Stage.POINTER_EVENTS) this.addEventListener(type, this.interaction);
    for (const type of pxl.Stage.ARRIVING_EVENTS) this.addEventListener(type, this.interaction, true);
    if (!pxl.stages.includes(this)) pxl.stages.push(this);
    pxl.perf.start();

    if (!this.isAlwaysRender()) this.observeVisibility();

    // A ResizeObserver needn't report an element that stays 0 × 0, so the width is also checked once here
    requestAnimationFrame(() => {
      if (this.isConnected && this.clientWidth === 0) this.markFallbackWidth();
    });
  }

  disconnectedCallback() {
    this._isRegistered = false;
    const id = this.registeredId;
    if (id !== null && pxl.nodes[id] === this.values) pxl.unregisterNode(id);
    this.registeredId = null;
    this._intersectionObserver?.disconnect();
    this._intersectionObserver = null;
    this._resizeObserver.disconnect();
    this._resizeObserver = null;
    // A stage that is moved connects again at once and asks for a frame of its own: the old one would add a second loop
    cancelAnimationFrame(this._frameRequest);
    this._isUpdatePending = false;
    clearTimeout(this._sleepTimer);
    this._sleepTimer = 0;
    this._plannedWait = 0;
    this.interaction.reset(); // before the layers are dropped: it removes the cursor from their canvases
    this.layers = [];
    this._variables = [];
    this.scheduler.reset(); // its elements left with it: a stage inserted again builds its order anew

    for (const type of pxl.Stage.POINTER_EVENTS) this.removeEventListener(type, this.interaction);
    for (const type of pxl.Stage.ARRIVING_EVENTS) this.removeEventListener(type, this.interaction, true);
    pxl.removeFromArray(pxl.stages, this);
    if (pxl.stages.length === 0) pxl.perf.stop();

    // Checked again in the new place
    this._internals?.states.delete('fallback');
  }

  // A stage that is laid out but 0 px wide sits in a parent that sizes itself to its content (a centered flex or grid
  // item, inline-block, an absolute card): its layers are absolutely positioned and give it no width. The fallback
  // state makes it report 300 px like <canvas>. Only such stages get it: on every stage, that width would also keep
  // the flex and grid containers around a stage from shrinking below it.
  markFallbackWidth() {
    if (this.getClientRects().length === 0) return; // hidden (display: none): checked when it is shown
    try {
      this._internals ??= this.attachInternals();
      this._internals.states.add('fallback');
    } catch (e) {
      // Older browsers have no custom states (or only --dashed names): the stage stays 0 wide, as before
    }
  }

  // Bare attribute or "true": render even when scrolled out of view
  isAlwaysRender() {
    const value = this.getAttribute('alwaysrender');
    return value === 'true' || value === '';
  }

  // Pauses rendering while the stage is out of view. A stage that only touches the edge of the visible area counts as
  // out of view: the observer calls that intersecting (0 px wide), and in a carousel the slides beside the current one
  // touch its edge. The second threshold reports the step from touching to showing.
  observeVisibility() {
    if (this._intersectionObserver) return;
    this._intersectionObserver = new IntersectionObserver((entries) => {
      const wasVisible = this._isVisible;
      // On a slow page several changes arrive together: the last one is how it is now
      this._isVisible = entries[entries.length - 1].intersectionRatio > 0;
      if (!this._isVisible) return;
      // The time out of view doesn't count, not even pxl.MAX_CLOCK_GAP: a stage below the fold has drawn a frame on
      // load, and a short tween() would start half finished
      if (!wasVisible) this._lastFrameTime = -1;
      this.requestRender();
    }, { threshold: [0, 0.001] });
    this._intersectionObserver.observe(this);
  }

  registerLayer(layer) {
    if (this.layers.includes(layer)) return;
    this.layers.push(layer);
    this._isOrderDirty = true;
    if (this._isSizePending) return;
    layer.resize(this._deviceWidth, this._deviceHeight, this._dpr);
    this.requestRender();
  }

  unregisterLayer(layer) {
    pxl.removeFromSortedArray(this.layers, layer);
    this.requestRender();
  }

  registerVariable(variable) {
    if (this._variables.includes(variable)) return;
    this._variables.push(variable);
    this.requestRender();
  }

  unregisterVariable(variable) {
    pxl.removeFromArray(this._variables, variable);
  }

  // The layer canvases get exactly the device pixels the stage covers, as its ResizeObserver reports them
  // (device-pixel-content-box): clientWidth is rounded, and a canvas a pixel off its box is stretched by the browser,
  // which blurs thin lines. Called with the observer's entry, or without one (tests in a hidden tab, where the
  // observer doesn't run): then, like Safari (no device pixel box) and a stage with padding (the layers fill its
  // padding box, the observer reports the content box), from the CSS size × devicePixelRatio, rounded.
  resize(entry = null) {
    let w = this.clientWidth;
    let h = this.clientHeight;
    let device = null;
    if (entry !== null && Math.abs(entry.contentRect.width - w) < 1) {
      w = entry.contentRect.width;
      h = entry.contentRect.height;
      device = entry.devicePixelContentBoxSize?.[0] ?? null;
    }
    if (w === 0) {
      this.markFallbackWidth();
      return;
    }

    this.unit = w / 1000;
    this.values.height = 1000 / this._parsedRatio;
    pxl.markChanged(this);

    this._deviceWidth = device !== null ? device.inlineSize : Math.round(w * window.devicePixelRatio);
    this._deviceHeight = device !== null ? device.blockSize : Math.round(h * window.devicePixelRatio);
    this._dpr = this._deviceWidth / w;
    this._isSizePending = false;

    for (let i = 0; i < this.layers.length; i++) {
      this.layers[i].resize(this._deviceWidth, this._deviceHeight, this._dpr);
    }
    this.render(); // at the stage clock, which a resize doesn't advance
  }

  invalidateLayers() {
    for (let i = 0; i < this.layers.length; i++) this.layers[i].invalidate();
  }

  // A change during a frame (the pointer and handlers at its start, the update phase) is drawn in that
  // frame: render() asks for the next one only when something is still animated or dirty at its end
  requestRender() {
    if (this._isUpdatePending || this._isRendering) return;
    this._isUpdatePending = true;
    this._frameRequest = requestAnimationFrame(this._frameCallback);
  }

  // Out of view, or without a size yet, a stage draws nothing and its clock stands still, but what other stages read from it
  // stays current: a change brings a frame for the sources. A script that reads calculates them itself (PxlNode.refresh()).
  // Design: design/done/2026-12-22_engine_hardening_plan.md, D1
  updateUnseen() {
    this._isRendering = true;
    this.frameTime = this._clock;
    try {
      this.scheduler.updateUnseen(this._clock);
    } finally {
      this.frameTime = NaN;
      this._isRendering = false;
    }
  }

  isUnseen() {
    return !this._isVisible || this._isSizePending;
  }

  // Two phases: everything is evaluated first (update), then the layers draw. A reader drawn before its target then
  // sees the target's value of this frame, whatever the DOM order. Draws at the stage clock, or at the given t (tests,
  // drawing by hand), and leaves the clock as it is: only a frame advances it.
  render(t = this._clock) {
    const start = performance.now();
    pxl._frame++;
    if (this._isFirstAfterPublish) {
      this._isFirstAfterPublish = false;
      for (let i = 0; i < this.layers.length; i++) this.layers[i].beginFrameAfterPublish();
    }
    this._isRendering = true;
    this.frameTime = t;
    let drew = false;
    try {
      // Pointer first: mark the stage's pointer values changed, hit-test against the picture on screen, update the
      // hover / press states and run the handlers. Their readers are then drawn in this frame, not the next one
      // (design/done/2026-11-17_pointer_frame_order_plan.md).
      this.interaction.process();
      if (this._hasNewTime) t = this.jump();
      drew = this.runFrame(t);
      if ((this._hasNewTime || !this._hasDrawn) && document.readyState !== 'loading') {
        this._hasNewTime = false;
        this._hasDrawn = true;
      }
    } finally {
      this.frameTime = NaN;
      this._isRendering = false; // whatever happened, the stage must be able to ask for frames again
    }

    // The keep-alive. When only throttled layers wait for a window more than two frames away, a timer instead of empty
    // frames (maxfps="1" would run 59 of them per second), waking about one frame before the window.
    clearTimeout(this._sleepTimer);
    this._sleepTimer = 0;
    const wait = Math.min(this.nextFrameTime(t) - t, this.interaction.timeToHitTest());
    if (wait <= 2 * pxl.SLEEP_MARGIN) this.requestRender();
    else if (wait < Infinity) this._sleepTimer = setTimeout(this._wakeCallback, (wait - pxl.SLEEP_MARGIN) * 1000);
    this._plannedWait = this._sleepTimer !== 0 ? wait : 0;

    const ms = performance.now() - start;
    this._perfAccumulated += ms;
    if (ms > this._perfMax) this._perfMax = ms;
    this._perfFrames++;
    if (drew) this._perfDrawnFrames++;
  }

  // Called once per second by pxl.perf's timer: publishes fps, renderAvg, renderMax and load (ref.<id>.*) of the stage
  // and its layers, and starts counting anew. seconds is the real time since the last publish: timers in background
  // tabs or after a long frame fire late. fps counts the frames in which a layer drew (how often the picture changed);
  // time and load count every frame that ran.
  publishMetrics(seconds) {
    const values = this.values;
    const frames = this._perfFrames;
    values.fps = seconds > 0 ? Math.round(this._perfDrawnFrames / seconds) : 0;
    values.renderAvg = frames > 0 ? pxl.roundMs(this._perfAccumulated / frames) : 0;
    values.renderMax = pxl.roundMs(this._perfMax);
    values.load = seconds > 0 ? Math.round(this._perfAccumulated / (seconds * 10)) : 0; // % of the elapsed ms
    pxl.markChanged(this);
    this._perfFrames = 0;
    this._perfAccumulated = 0;
    this._perfMax = 0;
    this._perfDrawnFrames = 0;
    for (let i = 0; i < this.layers.length; i++) this.layers[i].publishMetrics(seconds);
    this._isFirstAfterPublish = true;
  }

  // At the start of a frame: brings the clock to the time that was set, and returns it. Motions and what adds up with t
  // get there in steps (UpdateScheduler.replay()): on from where they are, or from 0 when the time goes back. The
  // frame then evaluates everything at the new time and draws every layer, and the next one adds no time.
  jump() {
    const time = this._newTime;
    this.scheduler.replay(this._clock, time, time < this._clock || !this._hasDrawn);
    this._clock = time;
    this._lastFrameTime = -1;
    this._lastSlowness = 0;
    this.frameTime = time;
    pxl._frame++; // the last step was a frame of its own
    for (let i = 0; i < this.layers.length; i++) this.layers[i].forceDraw();
    return time;
  }

  runFrame(t) {
    if (this._isOrderDirty) {
      this.layers.sort(pxl.sortByDOMPosition);
      this._isOrderDirty = false;
    }

    // Update phase, part 1: the sources in their order, sources before readers wherever they are (also hidden)
    this.scheduler.evaluateSources(t);

    // Part 2, the walk: every other expression with t. Stage-level variables, then the layers that changed or have
    // animated content (the clock must notice the next second) and whose maxfps window is open. Paused, t stands
    // still: a layer that is only animated would compute the same values again, unless something that is read changed.
    const isAnimating = !this.values.paused || this.scheduler.hasNews();
    for (let i = 0; i < this._variables.length; i++) {
      this._variables[i].update(t);
    }
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if ((layer.isDirty || (isAnimating && layer.hasAnimatedContent)) && layer.isInWindow(t)) layer.update(t);
    }

    // Part 3: the reactive values that nobody reads, when a source changed
    this.scheduler.updateReaders(t);

    // Draw phase: only layers whose pixels are out of date, or whose CSS changed, in their window. Returns whether a
    // layer drew (the monitor's fps).
    let drew = false;
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (!layer.needsRender(t)) continue;
      if (layer.isDirty) this.interaction.isPictureNewer = true;
      if (layer.render(this.unit, t)) drew = true;
    }
    return drew;
  }

  // The keep-alive (design/done/2026-11-20_evaluation_model_plan.md, step 2): when the next frame is needed. t while
  // anything is moving or animated, or a layer is still dirty (one whose update failed keeps its request); a later time
  // when only throttled layers wait for their window; Infinity when nothing does. Paused, only a change needs a frame.
  nextFrameTime(t) {
    if (!this.values.paused) {
      if (this.scheduler.hasMotion || this.scheduler.hasAnimatedSource) return t;
      for (let i = 0; i < this._variables.length; i++) {
        if (this._variables[i].isAnimated) return t;
      }
    }
    let next = Infinity;
    for (let i = 0; i < this.layers.length; i++) {
      const time = this.layers[i].nextFrameTime(t);
      if (time < next) next = time;
    }
    return next;
  }
};

customElements.define('pxl-stage', pxl.Stage);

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


// Nested layers already warned about (Layer.connectedCallback())
pxl._nestedLayerWarnings = new WeakSet();

// maxfps: a window opens up to this early (s), which absorbs the jitter of rAF timestamps (without it, 30 on a 60 Hz
// screen drops to 20). Design: design/done/2026-11-12_layer_throttling_plan.md §3.
pxl.WINDOW_TOLERANCE = 0.002;

// Whether a maxfps value limits the layer: 0, negative, NaN, Infinity and text don't
pxl.isFrameLimit = function(maxfps) {
  return maxfps > 0 && maxfps < Infinity;
};

pxl.Layer = class Layer extends pxl.PxlNode {
  static defaults = { ...pxl.TRANSFORM_DEFAULTS, alpha: 1, blend: 'source-over', filter: 'none', visible: true, hidden: false, maxfps: 0 };

  // :host styles have the lowest priority, so page CSS on pxl-layer wins
  // :host also beats the browser's own rule for [hidden], so that needs one here
  static STYLES = ':host { display: block; position: absolute; inset: 0; } ' +
                  ':host([hidden]) { display: none !important; } ' +
                  'canvas { display: block; position: absolute; left: 0; top: 0; width: 100%; height: 100%; }';

  constructor() {
    super();
    this.childList = []; // groups and shapes
    this._isOrderDirty = false; // children were added or left: childList is collected anew in the next update
    this._leftCount = 0; // children that left and are still in childList

    // Pixels out of date: something in the layer changed since its last draw
    this.isDirty = true;
    this._isCanvasEmpty = false;

    // Something in the layer was animated in its last update (markAnimated()): the stage walks it in the next frame
    // and keeps its frame loop running. Recomputed in every update, never counted (elements come and go).
    this._animatedFrame = -1;
    this.hasAnimatedContent = false;
    this._updatedFrame = -1; // the frame of the last update() (render() catches up on a missed one)
    this.dpr = 1; // set by the stage; isolated shapes read it (isolation.js)

    // The canvas lives in the layer's shadow root: replacing the layer's children (innerHTML, htmx, frameworks)
    // can't remove it, and the light DOM holds only what the page wrote. The slot shows the light-DOM children;
    // shapes draw nothing as elements, but text or buttons placed in a layer for accessibility need it.
    this._canvas = document.createElement('canvas');
    this._ctx = this._canvas.getContext('2d');
    // After a graphics reset the browser gives back an empty canvas without the scale
    this._canvas.addEventListener('contextrestored', () => this.resize(this._canvas.width, this._canvas.height, this.dpr));
    const style = document.createElement('style');
    style.textContent = pxl.Layer.STYLES;
    this._slot = document.createElement('slot');
    this.attachShadow({ mode: 'open' }).append(style, this._canvas, this._slot);

    // Compositing is CSS on the canvas element; only written when it changes
    this._lastAlpha = null;
    this._lastBlend = null;
    this._lastAppliedFilter = 'none';
    this._isCompositingDirty = false; // alpha, blend or filter changed from outside: new CSS, same pixels
    this._isSlotHidden = false;

    // maxfps (isInWindow()): the decision of the frame _windowFrame, the time (s) of the last window, and whether the
    // next frame updates and draws whatever the window (after connect and resize)
    this._windowFrame = -1;
    this._isWindowOpen = true;
    this._lastWindow = -Infinity;
    this._isWindowForced = true;

    // The monitor (publishMetrics()): values, but not attributes (ref.<id>.fps, renderAvg, renderMax, load)
    this.values.fps = 0;
    this.values.renderAvg = 0;
    this.values.renderMax = 0;
    this.values.load = 0;
    // Since the last publish: frames in which the layer drew, and, timed only while its metrics are read, the frames in
    // which it worked (update or draw), their total and longest time (ms). _frameWork: the time in _workFrame so far.
    this._perfDraws = 0;
    this._perfWorkFrames = 0;
    this._perfWork = 0;
    this._perfWorkMax = 0;
    this._workFrame = -1;
    this._frameWork = 0;
    this._uncountedFrame = -1; // a draw in this frame doesn't count (beginFrameAfterPublish())
  }

  connectedCallback() {
    // Layers don't nest: a layer's content shows through its <slot>, above its canvas, so a nested layer's canvas
    // covers the outer one's (an opaque background in it hides everything). Warned once per element.
    const outer = this.parentElement === null ? null : this.parentElement.closest('pxl-layer');
    if (outer !== null && !pxl._nestedLayerWarnings.has(this)) {
      pxl._nestedLayerWarnings.add(this);
      console.warn(`[pxl] ${pxl.describe(this)} is inside another layer, ${pxl.describe(outer)}: layers don't nest, and ` +
        'its canvas covers the outer one. Place it next to the other layer (layers stack in DOM order).');
    }
    super.connectedCallback(); // sets this.stage
    this._isWindowForced = true; // the first draw isn't throttled
    this.stage?.registerLayer(this);
    this.invalidate();
  }

  disconnectedCallback() {
    this.stage?.unregisterLayer(this); // before the base class clears this.stage
    this.isDirty = false;
    super.disconnectedCallback();
  }

  // Called once per connect (PxlNode.connectedCallback); no includes() check, which made inserting n children quadratic
  registerChild(child) {
    this.childList.push(child);
    this._isOrderDirty = true;
    this.invalidate();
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
    this.invalidate();
  }

  // Called by the layer itself and by everything inside it
  invalidate() {
    this.isDirty = true;
    // A hidden layer renders once more to clear its canvas, then stays idle
    if (this.isHidden() && this._isCanvasEmpty) return;
    this.stage?.requestRender();
  }

  // alpha, blend and filter are CSS on the canvas: render() writes the new CSS and keeps the pixels (the CSS-only
  // path), whether they are animated or set from outside (a property, setAttribute(), a ref). maxfps changes when the
  // layer draws, not what.
  affectsPixels(key) {
    return key !== 'alpha' && key !== 'blend' && key !== 'filter' && key !== 'maxfps';
  }

  compositingChanged() {
    this._isCompositingDirty = true;
    this.stage?.requestRender();
  }

  // Called by every animated element inside while it is evaluated (PxlNode.evaluateAnimations()), the layer included
  markAnimated() {
    this._animatedFrame = pxl._frame;
  }

  // A reactive visible showed the layer or something inside. After the walk (part 3) it was skipped in this frame, so the
  // layer counts as not updated and render() updates it first; what was evaluated already is skipped.
  contentShown() {
    this._updatedFrame = -1;
  }

  // An element inside became animated without a change to draw (a hidden shape, a variable): the stage walks the
  // layer in the next frame, whose update then finds it animated
  wake() {
    this.hasAnimatedContent = true;
    this.stage?.requestRender();
  }

  // The cursor over this layer's canvas (InteractionEngine.updateCursor()). On the canvas in the shadow root, so
  // the page's and frameworks' styles on the layer and stage are never overwritten; '' removes it.
  setCursor(cursor) {
    this._canvas.style.cursor = cursor;
  }

  // Called by the stage on every resize (also when the window moves to a screen with another pixel ratio), with the
  // canvas size in device pixels and the device pixels per CSS pixel. One scale for both axes: the height may then
  // differ from the box by less than a device pixel at the bottom, which only moves drawing, never stretches the canvas.
  // Setting the canvas size resets the context, so the scale is applied again.
  resize(deviceWidth, deviceHeight, dpr) {
    this.dpr = dpr;
    this._canvas.width = deviceWidth;
    this._canvas.height = deviceHeight;
    this._ctx.scale(dpr, dpr);
    this._isWindowForced = true; // the canvas is empty now: drawn at once, also with maxfps
    this.invalidate();
  }

  // --- Position on the Page ---

  // Bounds in stage units as a box on the page, like getBoundingClientRect(). The canvas's own box brings scrolling,
  // borders and CSS transforms of the page (a rotated stage: only roughly, its box is larger than the canvas).
  toPageRect(bounds) {
    const canvas = this._canvas, rect = canvas.getBoundingClientRect(), k = this.stage.unit * this.dpr;
    const kx = k * rect.width / canvas.width, ky = k * rect.height / canvas.height;
    return new DOMRect(rect.left + bounds[0] * kx, rect.top + bounds[1] * ky,
                       (bounds[2] - bounds[0]) * kx, (bounds[3] - bounds[1]) * ky);
  }

  // Shape.prepare() outside a draw (a text lays out, so its box is current); false: nothing to draw. On the layer's
  // own canvas, because direction: inherit measures with the canvas's direction. Most shapes have nothing to prepare
  // and skip save() / restore().
  prepareShape(shape) {
    if (shape.prepare === pxl.EffectNode.prototype.prepare) return true;
    this._ctx.save();
    try {
      return shape.prepare(this._ctx);
    } finally {
      this._ctx.restore();
    }
  }

  // The stage's time was set: the layer updates and draws in this frame, whatever its window, and also on a paused
  // stage, which otherwise visits only layers that changed
  forceDraw() {
    this._isWindowForced = true;
    this.isDirty = true;
  }

  // --- maxfps ---

  // Whether the layer may update and draw in this frame. Decided once per frame: the stage asks in part 2 of the update
  // phase (for the layers it visits) and in the draw phase (needsRender()), and a reader in part 3 that makes a skipped
  // layer dirty must not make it draw outside its window. Asked only for a layer that has work, so the window advances
  // only in frames in which the layer works. Design: design/done/2026-11-12_layer_throttling_plan.md §3.
  isInWindow(t) {
    if (this._windowFrame === pxl._frame) return this._isWindowOpen;
    this._windowFrame = pxl._frame;
    const maxfps = this.values.maxfps;
    this._isWindowOpen = true;
    // A paused stage's clock stands still, so the next window would never come: a change draws at once
    if (!pxl.isFrameLimit(maxfps) || this.stage.values.paused) return true;

    // The next window is one interval of the current maxfps after the last one, so a changed or animated maxfps takes
    // effect at once (from 1 to 60: the next frame). Frames rendered by hand may go back in time.
    const interval = 1 / maxfps;
    if (this._lastWindow > t) this._lastWindow = t;
    const next = this._lastWindow + interval;
    if (!this._isWindowForced && t < next - pxl.WINDOW_TOLERANCE) {
      this._isWindowOpen = false;
      return false;
    }
    this._isWindowForced = false;
    // From the last window, not from t: t comes in screen frames, so 30 on a 60 Hz screen stays 30. After a pause longer
    // than one interval (an idle layer, a stage out of view), from t, so the next window isn't open at once again.
    this._lastWindow = t - next > interval ? t : next;
    return true;
  }

  // When this layer needs the next frame (Stage.nextFrameTime()): Infinity when it has nothing to do, its next window
  // while it is throttled, otherwise t. On a paused stage only a change is something to do, and it draws at once.
  nextFrameTime(t) {
    const hasChange = this.isDirty || this._isCompositingDirty;
    if (this.stage.values.paused) return hasChange ? t : Infinity;
    if (!this.hasAnimatedContent && !hasChange) return Infinity;
    const maxfps = this.values.maxfps;
    if (this._isWindowForced || !pxl.isFrameLimit(maxfps)) return t;
    return this._lastWindow + 1 / maxfps;
  }

  // --- Monitor ---

  // Adds the time since start (a performance.now(); -1: not timed) to this frame's work
  addWork(start) {
    if (start < 0) return;
    const ms = performance.now() - start;
    if (this._workFrame !== pxl._frame) {
      this._workFrame = pxl._frame;
      this._frameWork = 0;
      this._perfWorkFrames++;
    }
    this._frameWork += ms;
    this._perfWork += ms;
    if (this._frameWork > this._perfWorkMax) this._perfWorkMax = this._frameWork;
  }

  // Called by the stage at the start of its first frame after a publish: a layer that is neither animated nor dirty
  // can draw in that frame only because of the published values (a monitor display in it). That draw doesn't count,
  // or an idle display would count its own redraw and show 1, 1, 0 for ever.
  beginFrameAfterPublish() {
    if (!this.hasAnimatedContent && !this.isDirty) this._uncountedFrame = pxl._frame;
  }

  // Called once per second by Stage.publishMetrics(). Published only while someone reads the layer; the counters start
  // anew either way, so a display added later shows 0 for its first second.
  publishMetrics(seconds) {
    if (pxl.isRead(this)) {
      const values = this.values;
      const frames = this._perfWorkFrames;
      values.fps = seconds > 0 ? Math.round(this._perfDraws / seconds) : 0;
      values.renderAvg = frames > 0 ? pxl.roundMs(this._perfWork / frames) : 0;
      values.renderMax = pxl.roundMs(this._perfWorkMax);
      values.load = seconds > 0 ? Math.round(this._perfWork / (seconds * 10)) : 0; // % of the elapsed ms
      pxl.markChanged(this);
    }
    this._perfDraws = 0;
    this._perfWorkFrames = 0;
    this._perfWork = 0;
    this._perfWorkMax = 0;
  }

  // Update phase: evaluates the layer and its children. A value that changes the pixels makes the layer dirty
  // (evaluateAnimations()); every animated element marks it, so the stage keeps it in the next frame.
  update(t) {
    const start = pxl.isRead(this) ? performance.now() : -1; // the monitor times a layer only while it is read
    this._updatedFrame = pxl._frame;
    if (this._isOrderDirty) this.collectChildren();

    // A failing expression skips the layer with its children for this frame; it keeps its previous pixels and
    // stays dirty, so the stage tries again in the next frame
    try {
      if (!this.isResting()) this.evaluateAnimations(t);
    } catch (error) {
      this._failedFrame = pxl._frame;
      this.reportError(error);
    }

    // A hidden layer doesn't evaluate its children: their values that follow t stay as they are until it is shown
    if (this._failedFrame !== pxl._frame && !this.isHidden()) {
      for (let i = 0; i < this.childList.length; i++) {
        this.childList[i].update(t);
      }
    }
    this.hasAnimatedContent = this._animatedFrame === pxl._frame;
    this.addWork(start);
  }

  // Draw in this frame: pixels out of date (also by a reader evaluated after this layer's update, in part 3 of the
  // update phase: its values are already set) or new compositing CSS to write, and the layer's window is open
  needsRender(t) {
    return (this.isDirty || this._isCompositingDirty) && this.isInWindow(t);
  }

  // Adds the isolated shapes and groups of the layer to the list, in drawing order (pxl.Isolation)
  collectIsolated(list) {
    for (let i = 0; i < this.childList.length; i++) this.childList[i].collectIsolated(list);
  }

  // Draw phase. Returns whether the draw counts for the monitor's fps.
  render(u, t) {
    // Dirty without an update in this frame: a reader evaluated after the walk (part 3) changed the layer, which the
    // walk didn't visit because nothing in it was animated, or showed something in it or the layer (contentShown()).
    // The values with t inside were skipped: the update runs now, so they draw current and keep the frames coming.
    // Values others read are current already (part 1), so evaluating late changes nothing another element sees.
    if (this.isDirty && this._updatedFrame !== pxl._frame && this._failedFrame !== pxl._frame) this.update(t);
    if (this._failedFrame === pxl._frame) return false;
    const start = pxl.isRead(this) ? performance.now() : -1;
    this.drawCanvas(u);
    this.addWork(start);
    if (this._uncountedFrame === pxl._frame) return false;
    this._perfDraws++;
    return true;
  }

  // The compositing CSS, then the pixels if they are out of date. Each style is cleared before it is set: the browser
  // ignores an invalid value, which would leave the last valid one instead of the default.
  drawCanvas(u) {
    const { alpha, blend, filter } = this.values;

    if (this._lastAlpha !== alpha) {
      this._canvas.style.opacity = '';
      this._canvas.style.opacity = alpha;
      this._lastAlpha = alpha;
    }

    const cssBlend = blend === 'source-over' ? 'normal' : (blend === 'lighter' ? 'plus-lighter' : blend);
    if (this._lastBlend !== cssBlend) {
      this._canvas.style.mixBlendMode = '';
      this._canvas.style.mixBlendMode = cssBlend;
      this._lastBlend = cssBlend;
    }

    const filterStr = filter === 'none' ? 'none' : this.resolveFilter(filter, u);
    if (this._lastAppliedFilter !== filterStr) {
      this._canvas.style.filter = '';
      this._canvas.style.filter = filterStr;
      this._lastAppliedFilter = filterStr;
    }
    this._isCompositingDirty = false;

    // CSS-only path: only compositing changed (or nothing), so the pixels stay the same
    if (!this.isDirty) return;
    this.isDirty = false;

    const ctx = this._ctx;
    ctx.clearRect(0, 0, this._canvas.width / this.dpr, this._canvas.height / this.dpr);

    // HTML placed in the layer goes with it
    const isHidden = this.isHidden();
    if (isHidden !== this._isSlotHidden) {
      this._isSlotHidden = isHidden;
      this._slot.style.display = isHidden ? 'none' : '';
    }

    if (isHidden || !pxl.isPlaced(this.values)) {
      this._isCanvasEmpty = true;
      return;
    }

    this._isCanvasEmpty = false;

    // Everything inside draws in logical units: the one scale by u for the whole layer
    // (design/done/2026-11-20_custom_shapes_plan.md §5.3, phase 2). u goes on for shadows and filters only.
    pxl.isolation.startLayer(this._canvas);
    ctx.save();
    ctx.scale(u, u);
    if (pxl.hasTransform(this.values)) pxl.applyTransformState(ctx, this.values);
    for (let i = 0; i < this.childList.length; i++) {
      this.childList[i].render(ctx, u);
    }
    ctx.restore();
  }
};
customElements.define('pxl-layer', pxl.Layer);
// Left, top, right, bottom in device pixels: pxl.Group.measureDeviceBox() collects what is drawn inside the group
pxl._groupBox = new Float64Array(4);

// What shapes and groups have in common: the effects (pxl.EFFECT_DEFAULTS) and where on the canvas they paint, hover and
// press, and the pxl-on-* handlers. A layer's effects are CSS on its canvas instead.
pxl.EffectNode = class EffectNode extends pxl.PxlNode {
  // The pxl-on-* handlers are attributes without a value, so they aren't in defaults
  static get observedAttributes() {
    return [...super.observedAttributes, ...Object.keys(pxl.HANDLER_EVENTS)];
  }

  constructor() {
    super();
    // Runtime state written by the interaction engine, read as ref.<id>.isHovered: values, but not attributes. On a
    // group, true while a shape inside is hovered or pressed, like :hover on a parent.
    this.values.isHovered = false;
    this.values.isPressed = false;

    // pxl-on-* listeners by DOM event type (PxlNode.setHandler()); on a group, events from the shapes inside bubble up
    // to them
    this.handlers = pxl.createHandlers();

    // Where an isolated shape or group is on the scratch canvas and on its layer (isolation.js, created on first use)
    this.scratchPlace = null;

    // The reach of the filter in device pixels, cached per scaled filter string (reachOfFilter())
    this._reachFilter = 'none';
    this._reach = 0;
  }

  // A shape's own box, the box around the visible shapes inside a group (PxlNode.pageRect())
  getBoundingClientRect() {
    return this.pageRect();
  }

  // --- Isolated Compositing ---
  // "Plan" in these comments: design/done/2026-11-01_isolated_shape_compositing_plan.md

  // State that acts on the whole shape or group. alpha is left out: on a shape, fades are common and isolating them
  // costs a frame time the per-call result hardly shows (plan §6.1).
  hasCompositingState() {
    const { mask, blend, filter } = this.values;
    return mask !== 'none' || blend !== 'source-over' || filter !== 'none' || this.hasShadow();
  }

  hasShadow() {
    const shadowcolor = this.values.shadowcolor;
    return !!shadowcolor && shadowcolor !== 'none' && shadowcolor !== 'transparent';
  }

  // Runs before an isolated shape's box is computed (Layer.prepareShape()); false means there is nothing to draw. Text
  // lays out here, so its box (measured in draw() otherwise) is current.
  prepare(ctx) {
    return true;
  }

  // Clamps pxl._deviceBox to the canvas and as much around it as the effects reach: what is outside the canvas can
  // still paint into it. All of that when the box isn't known before drawing. False: empty, NaN or too far off the canvas.
  clampDeviceBox(k, canvas, isKnown) {
    const d = pxl._deviceBox, w = canvas.width, h = canvas.height;
    if (!isKnown) {
      d[0] = d[1] = -Infinity;
      d[2] = d[3] = Infinity;
    }

    // Half a canvas when the filter's reach isn't known. A box larger than two canvases gets at most half a canvas on
    // each side, or the scratch canvas would grow with the reach.
    const filterReach = this.reachOfFilter(k);
    const reach = (filterReach < 0 ? Math.max(w, h) >> 1 : filterReach) + this.reachOfShadow(k) + this.reachOfGroups(k, canvas);
    const rx = d[2] - d[0] > 2 * w ? Math.min(reach, w >> 1) : reach;
    const ry = d[3] - d[1] > 2 * h ? Math.min(reach, h >> 1) : reach;
    d[0] = Math.max(-rx, d[0]);
    d[1] = Math.max(-ry, d[1]);
    d[2] = Math.min(w + rx, d[2]);
    d[3] = Math.min(h + ry, d[3]);
    return d[2] > d[0] && d[3] > d[1];
  }

  // Writes the part that is copied onto the layer into pxl._copyBox: pxl._deviceBox with room for what the shadow paints
  // inside the canvas. Safari cuts a shadow off where the copied part ends. With a mask that erases, Safari also leaves
  // out the shadow of what lies outside the canvas, unless the part is larger than the canvas. A shape far outside that shows only
  // its shadow gets no room if the part would be larger than two canvases, or the scratch canvas would grow with the
  // distance. Also writes pxl._shadowReach.
  measureCopyBox(k, canvas) {
    const d = pxl._deviceBox, c = pxl._copyBox, reach = pxl._shadowReach;
    c.set(d);
    reach.fill(0);
    if (!this.hasShadow()) return;
    const { mask, shadowblur, shadowx, shadowy } = this.values, blur = Math.max(shadowblur, 0) * 1.5 * k + 2;
    const outer = this.reachOfGroups(k, canvas), w = canvas.width, h = canvas.height;
    // What is on the left reaches into the part with a shadow that falls to the right. NaN and infinite values, which the
    // canvas ignores, become 0 and a limit that doesn't matter.
    reach[0] = Math.min(Math.max(blur + shadowx * k, 0), 1e5) || 0;
    reach[1] = Math.min(Math.max(blur + shadowy * k, 0), 1e5) || 0;
    reach[2] = Math.min(Math.max(blur - shadowx * k, 0), 1e5) || 0;
    reach[3] = Math.min(Math.max(blur - shadowy * k, 0), 1e5) || 0;
    if (pxl.ERASING_MASKS.has(mask)) {
      c[0] = Math.min(d[0], -1);
      c[1] = Math.min(d[1], -1);
      c[2] = Math.max(d[2], w + 1);
      c[3] = Math.max(d[3], h + 1);
      return;
    }
    const left = Math.min(d[0], Math.max(-outer, Math.floor(d[0] + shadowx * k - blur)));
    const top = Math.min(d[1], Math.max(-outer, Math.floor(d[1] + shadowy * k - blur)));
    const right = Math.max(d[2], Math.min(w + outer, Math.ceil(d[2] + shadowx * k + blur)));
    const bottom = Math.max(d[3], Math.min(h + outer, Math.ceil(d[3] + shadowy * k + blur)));
    const maxWidth = Math.max(2 * w, d[2] - d[0]), maxHeight = Math.max(2 * h, d[3] - d[1]);
    if (!(right - left <= maxWidth && bottom - top <= maxHeight)) return; // also with a value that is NaN
    c[0] = left;
    c[1] = top;
    c[2] = right;
    c[3] = bottom;
  }

  // Device pixels the filter paints beyond the shape or group; -1: not known
  reachOfFilter(k) {
    const filter = this.resolveFilter(this.values.filter, k);
    if (this._reachFilter !== filter) {
      this._reachFilter = filter;
      const reach = pxl.filterReach(filter);
      this._reach = reach < 0 ? -1 : Math.ceil(reach) + 2;
    }
    return this._reach;
  }

  // The same for the shadow, whose blur reaches one and a half times its value. With a value the canvas ignores (NaN,
  // infinite) no limit that matters.
  reachOfShadow(k) {
    if (!this.hasShadow()) return 0;
    const { shadowblur, shadowx, shadowy } = this.values;
    const reach = (Math.max(Math.abs(shadowx), Math.abs(shadowy)) + Math.max(shadowblur, 0) * 1.5) * k;
    return reach < 1e5 ? Math.ceil(reach) + 2 : 1e5;
  }

  // The same for the effects of all groups around it: they can bring in what lies outside the canvas
  reachOfGroups(k, canvas) {
    let reach = 0;
    for (let p = this.parentContainer; p !== this.parentLayer; p = p.parentContainer) {
      const filterReach = p.reachOfFilter(k);
      reach += (filterReach < 0 ? Math.max(canvas.width, canvas.height) >> 1 : filterReach) + p.reachOfShadow(k);
    }
    return reach;
  }

  // The browser filters the whole layer for each shape, unless a clip limits it: how far around the box the clip leaves
  // the filter room. -1: no clip, because the reach isn't known or a mask changes pixels outside the shape. A shadow
  // alone needs none: the browser limits it to the shape by itself. Neither does a canvas that ignores filters, and Safari
  // would draw a translucent picture with a shadow opaque behind this clip.
  clipReach(ctx, k) {
    const { filter, mask } = this.values;
    if (filter === 'none' || pxl.ERASING_MASKS.has(mask) || !pxl.hasCanvasFilter(ctx)) return -1;
    const reach = this.reachOfFilter(k);
    return reach < 0 ? -1 : reach + this.reachOfShadow(k);
  }
};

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

// =========================================================================
// Arrowhead Geometry (design/done/2026-10-14_unified_arrowhead_geometry_plan.md)
// =========================================================================
pxl.ARROW_COS30 = Math.cos(Math.PI / 6); // arrowhead half-angle is 30°
pxl.ARROW_SIN30 = 0.5;
pxl.ARROW_K_DEPTH = 0.6;                 // min shaft depth inside a filled head, as fraction of head length

// Side length of an arrowhead in logical units for an arrowstart / arrowend value: 'auto' is 3.6 × strokewidth;
// 0 (also for a negative or invalid value) means no arrowhead
pxl.arrowSize = function(value, strokewidth) {
  const size = value === 'auto' ? strokewidth * 3.6 : value;
  return size > 0 ? size : 0;
};

// Per-arrow-end record, allocated once per shape and reused every frame. All fields start as doubles
// so V8 keeps one stable hidden class for every arrow shape.
pxl.createArrowRecord = function() {
  return { size: NaN, len: NaN, tipAdvance: NaN, inset: NaN, tipX: NaN, tipY: NaN, dirX: NaN, dirY: NaN };
};

// =========================================================================
// Line Dash
// =========================================================================
pxl._emptyDash = [];

// Solid line: null (default), 'none' or 0
pxl.hasLineDash = function(linedash) {
  return !!linedash && linedash !== 'none' && linedash !== '0';
};

// =========================================================================
// pxl.Shape
// =========================================================================
pxl.Shape = class Shape extends pxl.EffectNode {
  static defaults = {
    ...pxl.TRANSFORM_DEFAULTS,
    fill: null, stroke: null, strokewidth: 1, linecap: 'butt', linejoin: 'miter', miterlimit: 10, linedash: null, dashoffset: 0,
    ...pxl.EFFECT_DEFAULTS, visible: true, hidden: false
  };

  constructor() {
    super();
    // Reused by getBoundingBox() every frame
    this.boundingBox = { left: 0, right: 0, top: 0, bottom: 0 };

    // The CanvasGradients of the fill ([0]) and the stroke ([1]), each reused while nothing changed (createGradient())
    this._gradients = [new pxl.GradientSlot(false), new pxl.GradientSlot(true)];

    // A dash written as one number, as the array setLineDash() needs (applyLineDash())
    this._singleDash = [0];
  }

  // Update phase
  update(t) {
    if (this.isResting()) return;
    try {
      this.evaluateAnimations(t);
    } catch (error) {
      this._failedFrame = pxl._frame;
      this.reportError(error);
    }
  }

  // Draw phase. Every shape draws in its own canvas state: whatever it changes or throws, the next shape starts clean.
  // draw() works in logical units (design/done/2026-11-20_custom_shapes_plan.md §5.3): the layer has scaled the
  // context by u, so every length is written as the attribute gives it. u is only passed on for what ignores the
  // transform: shadows and canvas filters (applyEffectState()). draw() gets no time: time-dependent values are
  // evaluated in update(), so the hit test sees what is drawn.
  render(ctx, u) {
    if (!this.isDrawn()) return;
    if (this.needsIsolation()) {
      pxl.isolation.render(this, ctx, u);
      return;
    }
    ctx.save();
    try {
      if (this.values.filter === 'none') pxl.applyTransformState(ctx, this.values);
      else if (!this.clipFilter(ctx, u)) return;
      pxl.applyBlendState(ctx, this.values);
      pxl.applyEffectState(ctx, u, this.values, this);
      this.draw(ctx);
    } catch (error) {
      this.reportError(error);
    } finally {
      ctx.restore();
    }
  }

  // Clips to what a filter reaches, in device pixels, then sets the shape's global matrix. False: nothing to draw.
  clipFilter(ctx, u) {
    const k = u * this.parentLayer.dpr, reach = this.clipReach(ctx, k), m = this.getGlobalMatrix(), d = pxl._deviceBox;
    const target = pxl.isolation; // the layer, or the picture of a group
    if (reach >= 0 && this.hasBoxBeforeDraw()) {
      if (!this.parentLayer.prepareShape(this) || !this.measureDeviceBox(k, target.layerCanvas)) return false;
      ctx.setTransform(1, 0, 0, 1, target.originX, target.originY);
      pxl.clipRect(ctx, d[0] - reach, d[1] - reach, d[2] - d[0] + 2 * reach, d[3] - d[1] + 2 * reach);
    }
    ctx.setTransform(m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k + target.originX, m[5] * k + target.originY);
    return true;
  }

  // --- Isolated Compositing ---
  // Which shapes are drawn on the scratch canvas first, and what isolation.js needs to know about them.
  // "Plan" in these comments: design/done/2026-11-01_isolated_shape_compositing_plan.md

  // alpha is the exception for arrows: a head is filled over the end of its shaft (so no seam shows between them),
  // and a translucent arrow would show that overlap darker (design/done/2026-11-16_negative_sweep_arrowheads_plan.md
  // §2.2). alpha is read first, so an opaque shape pays one comparison.
  // A mask that erases does it only where something is drawn: a circle that hasn't grown yet, or an empty text, would leave
  // the whole picture. An empty scratch canvas erases it.
  needsIsolation() {
    const { alpha, mask } = this.values;
    if (alpha < 1 && alpha > 0 && this.hasArrowheads()) return true;
    if (pxl.ERASING_MASKS.has(mask)) return true;
    return this.hasCompositingState() && this.drawsMoreThanOnce();
  }

  // The built-in shapes answer from the values they draw with. A custom shape's draw() is unknown, so it counts as
  // drawing more than once; one that draws once can override this or needsIsolation() (plan §3.5).
  drawsMoreThanOnce() {
    return true;
  }

  // Whether draw() may stroke an open arc, which decides the clip on the scratch canvas (pxl.clipPolygon()). The shapes
  // that draw text say no; a custom shape's draw() is unknown.
  mayStrokeArc() {
    return true;
  }

  // The rule of the path shapes: a fill and a stroke, or arrowheads (one more call in drawArrows())
  fillsAndStrokesOrHasArrows() {
    return (this.hasFill() && this.isStroked()) || this.hasArrowheads();
  }

  // Only lines, polylines, circles and ellipses have arrowstart. From the sizes as written, not from what a frame
  // resolves, so isolation doesn't switch between frames. Shapes that can close (a pie, chord, ring, closed polyline)
  // add the rule their draw() uses: they draw no heads then.
  hasArrowheads() {
    const { arrowstart, arrowend, strokewidth } = this.values;
    return arrowstart !== undefined && this.isStroked() &&
           (pxl.arrowSize(arrowstart, strokewidth) > 0 || pxl.arrowSize(arrowend, strokewidth) > 0);
  }

  // Adds itself to the isolated shapes and groups, in drawing order (pxl.Isolation)
  collectIsolated(list) {
    if (this.isDrawn() && this.needsIsolation()) list.push(this);
  }

  // Writes the shape's box in device pixels into pxl._deviceBox, clamped to what can paint into the canvas. False: nothing
  // to draw there.
  measureDeviceBox(k, canvas) {
    const isKnown = this.hasBoxBeforeDraw();
    if (isKnown) this.measureHitBox(k);
    return this.clampDeviceBox(k, canvas, isKnown);
  }

  // The hit box in device pixels, padded like for hit testing, through the global matrix: the four corners unrolled (no
  // allocation), rounded outwards with one more device pixel for antialiasing
  measureHitBox(k) {
    const d = pxl._deviceBox, m = this.getGlobalMatrix(), box = this.getHitBox(), pad = this.hitPadding();
    const l = box.left - pad, r = box.right + pad, t = box.top - pad, b = box.bottom + pad;
    const xl = m[0] * l, xr = m[0] * r, xt = m[2] * t + m[4], xb = m[2] * b + m[4];
    const yl = m[1] * l, yr = m[1] * r, yt = m[3] * t + m[5], yb = m[3] * b + m[5];
    d[0] = Math.floor(Math.min(xl + xt, xr + xt, xl + xb, xr + xb) * k) - 1;
    d[1] = Math.floor(Math.min(yl + yt, yr + yt, yl + yb, yr + yb) * k) - 1;
    d[2] = Math.ceil(Math.max(xl + xt, xr + xt, xl + xb, xr + xb) * k) + 1;
    d[3] = Math.ceil(Math.max(yl + yt, yr + yt, yl + yb, yr + yb) * k) + 1;
  }

  // Extends pxl._groupBox by all that the shape paints, with reach device pixels around it (pxl.Group). False: not known
  extendGroupBox(k, reach) {
    if (!this.isDrawn()) return true;
    const filterReach = this.reachOfFilter(k), d = pxl._deviceBox, b = pxl._groupBox;
    try {
      if (!this.parentLayer.prepareShape(this)) return true;
      if (filterReach < 0 || !this.hasBoxBeforeDraw()) return false;
      this.measureHitBox(k);
    } catch (error) {
      this.reportError(error);
      return true;
    }
    if (!(d[2] > d[0] && d[3] > d[1])) return true; // NaN
    const all = reach + filterReach + this.reachOfShadow(k);
    b[0] = Math.min(b[0], d[0] - all);
    b[1] = Math.min(b[1], d[1] - all);
    b[2] = Math.max(b[2], d[2] + all);
    b[3] = Math.max(b[3], d[3] + all);
    return true;
  }

  // Whether the box is known before drawing. Not for a shape without its own getBoundingBox() (it gets the whole
  // area, as its hit test does) and not for the grid, whose box is the visible area, computed in draw().
  hasBoxBeforeDraw() {
    return !this.needsExactHitTest();
  }

  // Custom shapes override this (gradients are sized to it); without it, gradients collapse to a point and hit
  // testing skips its box check. pxl.defineShape() warns once for such a class.
  getBoundingBox() {
    return this.setBoundingBox(0, 0, 0, 0);
  }

  // Writes the box (in the shape's own units, without the stroke) and returns it: no allocation per frame
  setBoundingBox(left, top, right, bottom) {
    const box = this.boundingBox;
    box.left = left;
    box.top = top;
    box.right = right;
    box.bottom = bottom;
    return box;
  }

  // --- Position on the Page ---

  // The box of the path with half the stroke around it, through the global matrix: from its center and half sizes, so
  // no corners are needed. abs also covers a rect with a negative w or h. No box: a hidden shape, one without its own
  // getBoundingBox(), the grid (it has no edge), a text without content, a value that isn't a finite number.
  extendBounds(bounds) {
    if (this.isHidden() || !this.hasBoxBeforeDraw() || !this.parentLayer.prepareShape(this)) return;
    const box = this.getHitBox(), m = this.getGlobalMatrix();
    const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
    let hx = Math.abs(box.right - box.left) / 2, hy = Math.abs(box.bottom - box.top) / 2;
    // A path without any size (r="0", a polyline without points) paints no stroke: a point at its place
    if (hx + hy > 0 && this.isStroked()) {
      hx += this.values.strokewidth / 2;
      hy += this.values.strokewidth / 2;
    }
    const x = m[0] * cx + m[2] * cy + m[4], ex = Math.abs(m[0]) * hx + Math.abs(m[2]) * hy;
    const y = m[1] * cx + m[3] * cy + m[5], ey = Math.abs(m[1]) * hx + Math.abs(m[3]) * hy;
    if (!Number.isFinite(x + y + ex + ey)) return;
    bounds[0] = Math.min(bounds[0], x - ex);
    bounds[1] = Math.min(bounds[1], y - ey);
    bounds[2] = Math.max(bounds[2], x + ex);
    bounds[3] = Math.max(bounds[3], y + ey);
  }

  // --- Hit Testing ---
  // (design/done/2026-10-30_framework_compatibility_plan.md §23, E5)

  // Quick test before the exact one: is the point (x, y) in stage units inside the box of what this shape paints?
  // The box is read in every test: a cached box would miss setAttribute('r', …) on a static shape, which doesn't
  // change the matrix. min / max because a rect with a negative w or h is drawn mirrored.
  mayContainPoint(x, y) {
    if (this.needsExactHitTest()) return true;
    const m = this.getInverseGlobalMatrix();
    const lx = m[0] * x + m[2] * y + m[4];
    const ly = m[1] * x + m[3] * y + m[5];
    const box = this.getHitBox();
    const pad = this.hitPadding();
    return lx >= Math.min(box.left, box.right) - pad && lx <= Math.max(box.left, box.right) + pad &&
           ly >= Math.min(box.top, box.bottom) - pad && ly <= Math.max(box.top, box.bottom) + pad;
  }

  // The box that contains the shape's path, in its own units. Usually the bounding box; a shape whose path can leave
  // its bounding box (a smooth polyline's curve) returns a larger one. A NaN box rules the shape out.
  getHitBox() {
    return this.getBoundingBox();
  }

  // A custom shape without its own getBoundingBox() always gets the exact test (the base method returns an empty box
  // silently; pxl.defineShape() warns once for such a class)
  needsExactHitTest() {
    return this.getBoundingBox === pxl.Shape.prototype.getBoundingBox;
  }

  // How far the paint can reach beyond the path's box: half the stroke, a miter join up to miterlimit × half the
  // stroke, the corner of a square cap, arrowheads (only lines, polylines, circles and ellipses have arrowstart)
  hitPadding() {
    if (!this.isStroked()) return 0;
    const { strokewidth, linejoin, miterlimit, linecap, arrowstart, arrowend } = this.values;
    let pad = strokewidth / 2 * (linejoin === 'miter' ? Math.max(1, miterlimit) : 1);
    if (linecap === 'square') pad = Math.max(pad, strokewidth * Math.SQRT1_2);
    if (arrowstart !== undefined) pad += Math.max(pxl.arrowSize(arrowstart, strokewidth), pxl.arrowSize(arrowend, strokewidth));
    return pad;
  }

  // The fill or stroke as a canvas style, for a shape that paints with it in its own way (fillText(), a second
  // path): a color string as it is, a gradient built in the shape's box, null when it isn't set
  paint(ctx, which) {
    return which === 'stroke' ? this.createGradient(ctx, this.values.stroke, 1) : this.createGradient(ctx, this.values.fill, 0);
  }

  // A gradient descriptor becomes a CanvasGradient in the shape's box, through the fill's or the stroke's
  // pxl.GradientSlot; anything else is returned as it is: a color, or null for a fill or stroke that isn't set
  // (paint() is called by custom shapes without hasFill() first; typeof null is 'object'). The test for a descriptor
  // comes first: almost every fill and stroke is a color.
  createGradient(ctx, styleValue, slot) {
    if (styleValue === null || typeof styleValue !== 'object' || !styleValue.isGradient) {
      return styleValue;
    }
    return this._gradients[slot].resolve(ctx, styleValue, this.getBoundingBox(), this.values.strokewidth);
  }

  // Sets all stroke-related context state (style, width, caps, joins, dash).
  // Shared by path-based shapes (via applyStyle) and non-path shapes like Text (strokeText). startTrim: applyLineDash().
  applyStrokeState(ctx, startTrim = 0) {
    const { stroke, strokewidth, linecap, linejoin, miterlimit } = this.values;

    ctx.strokeStyle = this.createGradient(ctx, stroke, 1);

    ctx.lineWidth = strokewidth;
    ctx.lineCap = linecap;
    ctx.lineJoin = linejoin;
    ctx.miterLimit = miterlimit;

    this.applyLineDash(ctx, startTrim);
  }

  // The dash pattern as written (setLineDash() copies it): an array, or one number for equal dashes and gaps. Any
  // other value (a string that isn't a pattern) draws solid. startTrim is the length a start arrowhead cut off the
  // path: added to dashoffset, the dashes lie where they lie on the path without the head.
  applyLineDash(ctx, startTrim = 0) {
    const { linedash, dashoffset } = this.values;
    if (!pxl.hasLineDash(linedash)) {
      ctx.setLineDash(pxl._emptyDash);
      ctx.lineDashOffset = 0;
      return;
    }
    if (typeof linedash === 'number') {
      this._singleDash[0] = linedash;
      ctx.setLineDash(this._singleDash);
    } else {
      ctx.setLineDash(Array.isArray(linedash) ? linedash : pxl._emptyDash);
    }
    ctx.lineDashOffset = dashoffset + startTrim;
  }

  hasFill() {
    const { fill } = this.values;
    return !!fill && fill !== 'none' && fill !== 'transparent';
  }

  isStroked() {
    const { stroke, strokewidth } = this.values;
    return !!stroke && stroke !== 'none' && stroke !== 'transparent' && strokewidth > 0;
  }

  // Fills and strokes the current path. startTrim: applyLineDash() (the arrow shapes pass it; 0 for every other path).
  applyStyle(ctx, startTrim = 0) {
    if (this.hasFill()) {
      ctx.fillStyle = this.createGradient(ctx, this.values.fill, 0);
      ctx.fill();
    }

    if (this.isStroked()) {
      this.applyStrokeState(ctx, startTrim);
      ctx.stroke();
    }
  }

  // --- Arrowheads ---
  // Geometry: design/done/2026-10-14_unified_arrowhead_geometry_plan.md
  // All distances are logical units, like the path they end.

  // Resolves one arrow end into distances along the path and writes them into the pre-allocated rec.
  // Returns true if this end has an arrowhead.
  resolveArrow(rec, attrValue) {
    const { strokewidth, linecap, linejoin, arrowstyle } = this.values;
    const size = pxl.arrowSize(attrValue, strokewidth);

    if (!(size > 0)) {
      rec.size = 0;
      return false;
    }

    const sw = strokewidth;
    const len = size * pxl.ARROW_COS30;
    const capExt = (linecap === 'butt') ? 0 : sw * 0.5;

    rec.size = size;
    rec.len = len;

    if (arrowstyle === 'line') {
      // How far the stroked chevron corner reaches beyond its path vertex.
      // Miter tips are always sharp: drawArrows lifts a low miterlimit for the chevron.
      const joinExt = (linejoin === 'round') ? sw * 0.5
                    : (linejoin === 'bevel') ? sw * 0.25
                    : sw;
      rec.tipAdvance = capExt - joinExt;
      // The shaft's visible end lies half a stroke behind the vertex, inside the chevron's solid corner: there a butt
      // end may sit 0.37 × sw off to the side and stay covered (0.08 × sw at the vertex), as on a curve that bends away
      // from the head's direction. Short wings cover less: then only as deep as they still cover the end's corners.
      rec.inset = joinExt + Math.min(sw * 0.5, Math.max(0, (size - sw * 0.25) / pxl.ARROW_COS30));
    } else {
      // Shallowest depth (behind the tip) at which the shaft's visible end fits inside the 30° wedge.
      const minDepth = (linecap === 'butt') ? sw * pxl.ARROW_COS30
                     : (linecap === 'square') ? sw * (pxl.ARROW_COS30 + 0.5)
                     : sw;
      // Heads narrower than the stroke clamp to the base line: continuous in size and strokewidth.
      const depth = Math.min(Math.max(minDepth, pxl.ARROW_K_DEPTH * len), len + capExt);
      rec.tipAdvance = capExt;
      rec.inset = depth - capExt;
    }
    return true;
  }

  // Points rec away from the path end (px, py) along the vector (vx, vy) and places the tip.
  // Returns the length of (vx, vy).
  aimArrow(rec, px, py, vx, vy) {
    const length = Math.sqrt(vx * vx + vy * vy);
    rec.dirX = (length > 0) ? vx / length : 1;
    rec.dirY = (length > 0) ? vy / length : 0;
    rec.tipX = px + rec.dirX * rec.tipAdvance;
    rec.tipY = py + rec.dirY * rec.tipAdvance;
    return length;
  }

  // Draws both arrowheads in one path. Expects stroke state to be applied already.
  // Always the last call of a shape's draw(): it changes the miter limit, the dash and fillStyle without
  // resetting them, and render() restores the state afterwards.
  drawArrows(ctx, recA, recB) {
    const isLine = this.values.arrowstyle === 'line';

    ctx.beginPath();
    if (recA.size > 0) this.traceArrow(ctx, recA, isLine);
    if (recB.size > 0) this.traceArrow(ctx, recB, isLine);

    if (isLine) {
      // A 60° miter needs a limit of 2 (1 / sin 30°); a lower path miterlimit must not blunt the tip.
      // 4 leaves headroom for float rounding.
      if (ctx.miterLimit < 4) ctx.miterLimit = 4;

      // Chevrons are always solid
      if (pxl.hasLineDash(this.values.linedash)) ctx.setLineDash(pxl._emptyDash);
      ctx.stroke();
    } else {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
    }
  }

  traceArrow(ctx, rec, isLine) {
    const { size, tipX, tipY, dirX, dirY } = rec;
    // Wings: direction rotated by ±30°, pointing back from the tip
    const cx = size * dirX * pxl.ARROW_COS30, cy = size * dirY * pxl.ARROW_COS30;
    const sx = size * dirX * pxl.ARROW_SIN30, sy = size * dirY * pxl.ARROW_SIN30;
    const wing1X = tipX - cx - sy, wing1Y = tipY - cy + sx;
    const wing2X = tipX - cx + sy, wing2Y = tipY - cy - sx;

    if (isLine) {
      ctx.moveTo(wing1X, wing1Y);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(wing2X, wing2Y);
    } else {
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(wing1X, wing1Y);
      ctx.lineTo(wing2X, wing2Y);
      ctx.closePath();
    }
  }
};

// =========================================================================
// Defining a Shape's Tag
// =========================================================================
// For built-in and custom shapes alike (design/done/2026-11-20_custom_shapes_plan.md §5.5), in a script after pxl.min.js.
// The checks run once per class, here, instead of in every frame; the tag joins the default styles' display: none,
// so content written inside a shape never shows as page text.
// A key named like one of the engine's own lowercase fields or methods is refused: its accessor on the class prototype
// would take the name over (values and expressions make the constructor throw, stage breaks on disconnect). The fields
// are listed here, the methods are found on the prototypes.
pxl.defineShape = function(tag, Class) {
  if (customElements.get(tag)) {
    console.warn(`[pxl] <${tag}> is already defined; this definition is ignored (is the script loaded twice?).`);
    return;
  }
  const name = Class.name || tag;
  const keys = Object.keys(Class.defaults);
  const reserved = keys.filter((key) => ['values', 'expressions', 'stage', 'handlers'].includes(key) ||
    [pxl.Shape, pxl.EffectNode, pxl.PxlNode].some((Base) => Object.hasOwn(Base.prototype, key)));
  if (reserved.length > 0) {
    console.error(`[pxl] ${name}: ${reserved.map((key) => `"${key}"`).join(', ')} can't be an attribute: the engine uses ` +
      `the name on every shape. <${tag}> is not defined; rename the attribute.`);
    return;
  }
  for (const key of keys) {
    if (key !== key.toLowerCase()) {
      console.warn(`[pxl] ${name}: the attribute "${key}" must be lowercase. HTML lowercases attribute names, so it never arrives.`);
    }
  }
  // Without ...pxl.Shape.defaults the shape has no x, zoom, fill, …: its matrix is NaN, and it draws nothing
  const missing = Object.keys(pxl.Shape.defaults).filter((key) => !(key in Class.defaults));
  if (missing.length > 0) {
    console.warn(`[pxl] ${name}: static defaults has no ${missing.join(', ')}. Start it with ...pxl.Shape.defaults, ` +
      `or <${tag}> has no position, transform or style.`);
  }
  if (typeof Class.prototype.draw !== 'function') console.warn(`[pxl] ${name} has no draw(ctx): <${tag}> draws nothing.`);
  if (Class.prototype.getBoundingBox === pxl.Shape.prototype.getBoundingBox) {
    console.warn(`[pxl] ${name} has no getBoundingBox(): its gradients collapse to a point, and hit testing can't skip it early.`);
  }
  pxl.hideShapeTag(tag);
  customElements.define(tag, Class);
};

// =========================================================================
// pxl.ArcShape: the shared base of circle and ellipse (no tag of its own)
// =========================================================================
// Both draw an elliptical arc and close it in one of their ways: a full turn, a ring (inner radii), a pie (lines to
// the center) or a chord (closed), with arrowheads on an open arc. A circle is the case rx = ry. The radii are
// parameters, never read here from the values: each subclass has its own radius attributes (r, ir or rx, ry, irx, iry).
// End angle in radians: sweep (relative to start) wins over end; neither means a full turn. sweep is a signed span,
// positive clockwise, and anticlockwise mirrors it; end is absolute
pxl.arcEndRadians = function(startRadians, end, sweep, anticlockwise) {
  if (sweep !== null) return startRadians + (anticlockwise ? -sweep : sweep) * Math.PI / 180;
  if (end !== null) return end * Math.PI / 180;
  return startRadians + Math.PI * 2;
};

// The angle an arc from `from` to `to` covers, as arc() and ellipse() draw it: the difference in the drawn direction,
// and for a `to` behind `from` (that way) the rest of the turn: 0 to -10° clockwise covers 350°, 0 to -400° 320°
pxl.arcSpan = function(from, to, anticlockwise) {
  const turn = Math.PI * 2;
  const delta = anticlockwise ? from - to : to - from;
  return delta >= 0 ? delta : delta % turn + turn;
};

pxl.ArcShape = class ArcShape extends pxl.Shape {
  static defaults = {
    ...pxl.Shape.defaults,
    start: 0, end: null, sweep: null, pie: false, closed: false, anticlockwise: false,
    arrowstart: 0, arrowend: 0, arrowstyle: 'filled'
  };

  constructor() {
    super();
    this._arrowStart = pxl.createArrowRecord();
    this._arrowEnd = pxl.createArrowRecord();
  }

  // The arc with radii rx, ry and the inner radii irx, iry (a ring when either is above 0). Negative radii count as 0.
  drawArc(ctx, rx, ry, irx, iry) {
    const { start, end, sweep, pie, closed, anticlockwise, arrowstart, arrowend } = this.values;

    const safeRX = Math.max(0, rx);
    const safeRY = Math.max(0, ry);
    const safeIRX = Math.max(0, irx);
    const safeIRY = Math.max(0, iry);

    if (safeRX === 0 && safeRY === 0 && safeIRX === 0 && safeIRY === 0) return;

    const isPie = !!pie;
    const isClosed = !!closed;
    const isMirrored = !!anticlockwise;
    const hasInner = safeIRX > 0 || safeIRY > 0;

    const startRadians = start * Math.PI / 180;
    const endRadians = pxl.arcEndRadians(startRadians, end, sweep, isMirrored);
    // The drawn direction: a sweep goes the way of its sign, so the arc covers |sweep| and never the rest of the circle;
    // end goes from start in the arc's direction
    const isAnti = sweep !== null ? isMirrored !== (sweep < 0) : isMirrored;
    // The angle drawn (abs(sweep) for a sweep): end -400 draws 320°, not a full circle
    const span = pxl.arcSpan(startRadians, endRadians, isAnti);
    const isFull = span >= Math.PI * 2 - 1e-4;

    let drawStartRadians = startRadians;
    let drawEndRadians = endRadians;

    // Arrowheads (open arcs only)
    const arrowStart = this._arrowStart, arrowEnd = this._arrowEnd;
    const canHaveArrows = this.isOpenArc(safeRX, safeRY, safeIRX, safeIRY);
    const hasStart = canHaveArrows && this.resolveArrow(arrowStart, arrowstart);
    const hasEnd = canHaveArrows && this.resolveArrow(arrowEnd, arrowend);
    const hasArrows = hasStart || hasEnd;
    let drawShaft = true, startTrim = 0;

    if (hasArrows) {
      const travel = isAnti ? -1 : 1; // direction of increasing arc position
      let startInsetRadians = 0, endInsetRadians = 0;

      if (hasStart) {
        startInsetRadians = this.aimArcArrow(arrowStart, safeRX, safeRY, startRadians, travel);
        // The arc length cut off, for the dashes: exact on a circle; on an ellipse the straight distance (its arc
        // length needs an integral), shorter than the curve by about 1 % when the head is half the curve's radius
        startTrim = safeRX === safeRY ? safeRX * startInsetRadians : arrowStart.inset;
      }
      if (hasEnd) {
        endInsetRadians = this.aimArcArrow(arrowEnd, safeRX, safeRY, endRadians, -travel);
      }

      // Skip the arc if both insets would cross each other
      drawShaft = startInsetRadians + endInsetRadians < span;
      drawStartRadians += travel * startInsetRadians;
      drawEndRadians -= travel * endInsetRadians;
    }

    if (drawShaft) {
      ctx.beginPath();
      this.traceArc(ctx, safeRX, safeRY, drawStartRadians, drawEndRadians, isAnti);

      if (hasInner) {
        if (isFull) {
          ctx.moveTo(safeIRX * Math.cos(drawEndRadians), safeIRY * Math.sin(drawEndRadians));
        }
        this.traceArc(ctx, safeIRX, safeIRY, drawEndRadians, drawStartRadians, !isAnti);
        ctx.closePath();
      } else if (isPie && !isFull) {
        ctx.lineTo(0, 0);
        ctx.closePath();
      } else if ((isFull && !hasArrows) || isClosed) {
        ctx.closePath();
      }

      this.applyStyle(ctx, startTrim);
    } else {
      this.applyStrokeState(ctx);
    }

    if (hasArrows) this.drawArrows(ctx, arrowStart, arrowEnd);
  }

  // Arrowheads go only on an open, stroked arc: not on a pie, a chord or a ring. drawArc() and the subclasses'
  // hasArrowheads() both ask this, so isolation and drawing agree.
  isOpenArc(rx, ry, irx, iry) {
    const { pie, closed } = this.values;
    return rx > 0 && ry > 0 && !(irx > 0 || iry > 0) && !pie && !closed && this.isStroked();
  }

  // Equal radii draw with arc(): a circle keeps the exact path it always had. A very short arc draws as its chord,
  // which stays within 0.05 units of the curve (at most the larger radius × angle² / 8): Chrome's GPU canvas strokes an
  // arc() under about 0.9 device pixels long with stray pixels across the circle and drops such an ellipse(), as when a
  // sweep starts from 0, two heads nearly meet or an end is almost a turn behind start. The angle is the one drawn: a
  // short angle against the direction draws the rest of the turn.
  traceArc(ctx, rx, ry, from, to, anticlockwise) {
    const angle = pxl.arcSpan(from, to, anticlockwise);
    if (Math.max(rx, ry) * angle * angle < 0.4) {
      ctx.lineTo(rx * Math.cos(from), ry * Math.sin(from)); // like arc(): a line from the current point, if any
      ctx.lineTo(rx * Math.cos(to), ry * Math.sin(to));
    } else if (rx === ry) {
      ctx.arc(0, 0, rx, from, to, anticlockwise);
    } else {
      ctx.ellipse(0, 0, rx, ry, 0, from, to, anticlockwise);
    }
  }

  // Aims an arrow at the arc end at parameter `radians`; `inward` (±1) is the parameter direction into the arc.
  // Direction is the chord from the curve point one head length in, back to the end, so the head's base sits on the
  // arc. Returns the inset as a parameter offset (straight distance from the end, like all arrowheads).
  aimArcArrow(rec, radiusX, radiusY, radians, inward) {
    const px = radiusX * Math.cos(radians), py = radiusY * Math.sin(radians);
    const baseRadians = radians + inward * this.parameterOffset(radiusX, radiusY, radians, inward, rec.len);
    this.aimArrow(rec, px, py, px - radiusX * Math.cos(baseRadians), py - radiusY * Math.sin(baseRadians));
    return this.parameterOffset(radiusX, radiusY, radians, inward, rec.inset);
  }

  // Parameter offset (towards `inward`) where the arc is `distance` away from `radians` in a straight line. On a
  // circle the chord gives it exactly; on an ellipse by bisection, since a local estimate fails at the tip of thin
  // ellipses, where the curve turns fast.
  parameterOffset(radiusX, radiusY, radians, inward, distance) {
    if (radiusX === radiusY) return 2 * Math.asin(Math.min(distance, 2 * radiusX) / (2 * radiusX));
    const cos = Math.cos(radians), sin = Math.sin(radians);
    let lo = 0, hi = Math.PI;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2, target = radians + inward * mid;
      const x = radiusX * (Math.cos(target) - cos), y = radiusY * (Math.sin(target) - sin);
      if (x * x + y * y > distance * distance) hi = mid; else lo = mid;
    }
    return (lo + hi) / 2;
  }

  // Fill and stroke, or arrowheads: more than one draw call, isolated when it has compositing state (Shape.render())
  drawsMoreThanOnce() {
    return this.fillsAndStrokesOrHasArrows();
  }
};

// The arc, ring, pie, chord and arrowheads come from pxl.ArcShape (arc.js); a circle is its case rx = ry
pxl.Circle = class Circle extends pxl.ArcShape {
  // r and ir first, like the attribute tables; spreading ArcShape's defaults again keeps the keys' first place
  static defaults = { ...pxl.Shape.defaults, r: 0, ir: 0, ...pxl.ArcShape.defaults };

  draw(ctx) {
    const { r, ir } = this.values;
    this.drawArc(ctx, r, r, ir, ir);
  }

  getBoundingBox() {
    const { r } = this.values;
    return this.setBoundingBox(-r, -r, r, r);
  }

  // A ring whose inner radius is the larger one leaves the bounding box
  getHitBox() {
    const { r, ir } = this.values, outer = ir > r ? ir : r;
    return this.setBoundingBox(-outer, -outer, outer, outer);
  }

  hasArrowheads() {
    const { r, ir } = this.values;
    return this.isOpenArc(r, r, ir, ir) && super.hasArrowheads();
  }
};
pxl.defineShape('pxl-circle', pxl.Circle);

// The arc, ring, pie, chord and arrowheads come from pxl.ArcShape (arc.js)
pxl.Ellipse = class Ellipse extends pxl.ArcShape {
  // rx, ry, irx and iry first, like the attribute tables; spreading ArcShape's defaults again keeps the keys' first place
  static defaults = { ...pxl.Shape.defaults, rx: 0, ry: 0, irx: 0, iry: 0, ...pxl.ArcShape.defaults };

  draw(ctx) {
    const { rx, ry, irx, iry } = this.values;
    this.drawArc(ctx, rx, ry, irx, iry);
  }

  getBoundingBox() {
    const { rx, ry } = this.values;
    return this.setBoundingBox(-rx, -ry, rx, ry);
  }

  // A ring whose inner radii are the larger ones leaves the bounding box
  getHitBox() {
    const { rx, ry, irx, iry } = this.values, x = irx > rx ? irx : rx, y = iry > ry ? iry : ry;
    return this.setBoundingBox(-x, -y, x, y);
  }

  hasArrowheads() {
    const { rx, ry, irx, iry } = this.values;
    return this.isOpenArc(rx, ry, irx, iry) && super.hasArrowheads();
  }
};
pxl.defineShape('pxl-ellipse', pxl.Ellipse);

pxl.Rect = class Rect extends pxl.Shape {
  static defaults = { ...pxl.Shape.defaults, w: 0, h: 0, r: null, r1: null, r2: null, r3: null, r4: null, anchor: 'center' };

  constructor() {
    super();
    this._radii = [0, 0, 0, 0]; // reused by roundRect() every frame
  }

  draw(ctx) {
    const { w, h, r, r1, r2, r3, r4, anchor } = this.values;

    const startX = -w * pxl.anchorX[anchor];
    const startY = -h * pxl.anchorY[anchor];

    // r is the radius of every corner that has no r1 … r4 of its own
    const baseR = r ?? 0;
    const rad1 = r1 ?? baseR;
    const rad2 = r2 ?? baseR;
    const rad3 = r3 ?? baseR;
    const rad4 = r4 ?? baseR;

    ctx.beginPath();
    if (rad1 > 0 || rad2 > 0 || rad3 > 0 || rad4 > 0) {
      // roundRect throws on a negative radius (an animated radius can dip below 0); like circle and ellipse, it becomes 0
      this._radii[0] = Math.max(0, rad1);
      this._radii[1] = Math.max(0, rad2);
      this._radii[2] = Math.max(0, rad3);
      this._radii[3] = Math.max(0, rad4);
      ctx.roundRect(startX, startY, w, h, this._radii);
    } else {
      ctx.rect(startX, startY, w, h);
    }
    this.applyStyle(ctx);
  }

  // Fill and stroke, or arrowheads: more than one draw call, isolated when it has compositing state (Shape.render())
  drawsMoreThanOnce() {
    return this.fillsAndStrokesOrHasArrows();
  }

  getBoundingBox() {
    const { w, h, anchor } = this.values;
    const ax = pxl.anchorX[anchor];
    const ay = pxl.anchorY[anchor];
    return this.setBoundingBox(-w * ax, -h * ay, w * (1 - ax), h * (1 - ay));
  }
};
pxl.defineShape('pxl-rect', pxl.Rect);

pxl.Line = class Line extends pxl.Shape {
  static defaults = { ...pxl.Shape.defaults, x1: 0, y1: 0, x2: 0, y2: 0, arrowstart: 0, arrowend: 0, arrowstyle: 'filled' };

  constructor() {
    super();
    this._arrowStart = pxl.createArrowRecord();
    this._arrowEnd = pxl.createArrowRecord();
  }

  draw(ctx) {
    const { x1: startX, y1: startY, x2: endX, y2: endY, arrowstart, arrowend } = this.values;

    const arrowStart = this._arrowStart, arrowEnd = this._arrowEnd;
    const isStroked = this.isStroked();
    const hasStart = isStroked && this.resolveArrow(arrowStart, arrowstart);
    const hasEnd = isStroked && this.resolveArrow(arrowEnd, arrowend);

    if (!hasStart && !hasEnd) {
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      this.applyStyle(ctx);
      return;
    }

    let length = 0;
    if (hasStart) length = this.aimArrow(arrowStart, startX, startY, startX - endX, startY - endY);
    if (hasEnd)   length = this.aimArrow(arrowEnd, endX, endY, endX - startX, endY - startY);

    const startInset = hasStart ? arrowStart.inset : 0;
    const endInset = hasEnd ? arrowEnd.inset : 0;

    // Shaft is trimmed along the line; skipped if both insets would cross each other
    if (startInset + endInset < length) {
      const dirX = (endX - startX) / length, dirY = (endY - startY) / length;
      ctx.beginPath();
      ctx.moveTo(startX + dirX * startInset, startY + dirY * startInset);
      ctx.lineTo(endX - dirX * endInset, endY - dirY * endInset);
      this.applyStyle(ctx, startInset);
    } else {
      this.applyStrokeState(ctx);
    }

    this.drawArrows(ctx, arrowStart, arrowEnd);
  }

  // Fill and stroke, or arrowheads: more than one draw call, isolated when it has compositing state (Shape.render())
  drawsMoreThanOnce() {
    return this.fillsAndStrokesOrHasArrows();
  }

  getBoundingBox() {
    const { x1, y1, x2, y2 } = this.values;
    return this.setBoundingBox(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2));
  }
};
pxl.defineShape('pxl-line', pxl.Line);

// Splits "x,y; x,y; …" into coordinate strings [x0, y0, x1, y1, …]. Commas and semicolons
// inside parentheses belong to the expression: min(a, b) stays one coordinate.
pxl.parsePointsIntoArray = function(str, targetArray) {
  targetArray.length = 0;
  let start = 0;
  let depth = 0;
  let currentX = null;
  const input = str + ';'; // the last point ends like all others

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (char === '(') depth++;
    else if (char === ')') depth--;

    if (depth === 0) {
      if (char === ',') {
        currentX = input.substring(start, i).trim();
        start = i + 1;
      } else if (char === ';') {
        const currentY = input.substring(start, i).trim();
        if (currentX !== null && currentX !== '' && currentY !== '') {
          targetArray.push(currentX, currentY);
        }
        currentX = null;
        start = i + 1;
      }
    }
  }
};

pxl.Polyline = class Polyline extends pxl.Shape {
  // points has no default: it is stored as one value per coordinate (p0, p1, …, see setPoints())
  static get observedAttributes() {
    return [...super.observedAttributes, 'points'];
  }

  static defaults = {
    ...pxl.Shape.defaults,
    closed: false, smooth: false, smoothstyle: 'centripetal', mode: 'absolute',
    arrowstart: 0, arrowend: 0, arrowstyle: 'filled'
  };

  constructor() {
    super();
    this._pointCount = 0;
    this._rawParts = []; // parser output, reused

    // Each coordinate is its own attribute p0, p1, … (keys built once per points change);
    // loadPoints() copies their values into flatCache, for draw() and for getHitBox(). Float64 like the
    // matrices: relative mode adds the points up, and Float32 rounding would add up with them.
    this._flatCache = new Float64Array(0);
    this._pointKeys = [];
    this._hitBox = { left: 0, right: 0, top: 0, bottom: 0 }; // a smooth curve's box with its handles

    this._arrowStart = pxl.createArrowRecord();
    this._arrowEnd = pxl.createArrowRecord();

    // Reused buffers for trimming the first / last spline segment
    this._segment = new Float64Array(8);  // p1, cp1, cp2, p2
    this._split = new Float64Array(10);   // q0, r0, s, r1, q2

    // smoothstyle="natural": whether this draw uses it (set once per draw for loadSegment()), the tangents (x, y per
    // point) and the solver's factors and correction (one per point). Made on the first natural draw, again only when
    // the number of points changes; a polyline that is never natural keeps the empty ones.
    this._natural = false;
    this._tangents = new Float64Array(0);
    this._factors = new Float64Array(0);
    this._correction = new Float64Array(0);
  }

  // --- Points ---

  // The property (frameworks): a points string like the attribute, or an array, flat [x0, y0, x1, y1, …] or pairs
  // [[x0, y0], …], each coordinate a number or an expression string. Reading returns the evaluated coordinates,
  // flat, in a new array.
  get points() {
    this.refresh();
    const out = new Array(this._pointCount);
    for (let i = 0; i < this._pointCount; i++) out[i] = this.values[this._pointKeys[i]];
    return out;
  }

  set points(value) {
    this.setValue('points', value === undefined ? null : value);
  }

  setValue(name, value) {
    if (name === 'points') this.setPoints(value);
    else super.setValue(name, value);
  }

  // Each coordinate is its own value p0, p1, …: a number is stored, a string compiled like an attribute. An array is
  // read in place (copying it would allocate in every update), and with the same number of coordinates the keys and
  // the buffer stay: a chart whose points change in every frame allocates nothing for number coordinates.
  setPoints(value) {
    let count;
    const isArray = Array.isArray(value);
    const isPairs = isArray && Array.isArray(value[0]);
    if (isPairs) {
      count = 0; // up to the first incomplete pair, like an incomplete point in the string
      while (count / 2 < value.length && Array.isArray(value[count / 2]) && value[count / 2].length >= 2) count += 2;
    } else if (isArray) {
      count = value.length - value.length % 2; // an x without its y is dropped
    } else {
      pxl.parsePointsIntoArray(typeof value === 'string' ? value : '', this._rawParts); // null or '': no points
      count = this._rawParts.length;
    }
    if (count !== this._pointCount) this.resizePoints(count);

    const expressions = this.expressions;
    for (let i = 0; i < count; i++) {
      const key = this._pointKeys[i];
      const part = isPairs ? value[i >> 1][i & 1] : isArray ? value[i] : this._rawParts[i];
      if (typeof part === 'string') {
        pxl.compileAttribute(this, key, part);
      } else if (typeof expressions[key] !== 'function') {
        // A number over a value that is no expression: it is in none of the key lists, so it is just written
        expressions[key] = part;
        this.values[key] = part;
      } else {
        pxl.storeValue(this, key, part);
      }
    }

    this.valueChanged('points');
  }

  // Keys beyond the new count go, new ones are added; keys below it keep their value until set again (animated
  // coordinates are only evaluated in the next frame, so ref.<id>.pN readers would see undefined in between)
  resizePoints(count) {
    let removedExpression = false;
    for (let i = count; i < this._pointCount; i++) {
      const key = this._pointKeys[i];
      if (typeof this.expressions[key] === 'function') removedExpression = true;
      this.dropMotion(key);
      pxl.removeFromArray(this.animatedAttributeKeys, key);
      pxl.removeFromArray(this.reactiveAttributeKeys, key);
      delete this.expressions[key];
      delete this.values[key];
    }
    if (removedExpression) pxl.expressionsChanged(this);
    for (let i = this._pointCount; i < count; i++) this._pointKeys[i] = `p${i}`;
    this._pointKeys.length = count;
    this._flatCache = new Float64Array(count);
    this._pointCount = count;
  }

  draw(ctx) {
    if (this._pointCount < 4) return;

    if (!this.loadPoints()) return;

    const { smooth, arrowstart, arrowend } = this.values;
    const closed = !!this.values.closed;
    const len = this._pointCount / 2;

    // Arrowheads only apply to open strokes
    const arrowStart = this._arrowStart, arrowEnd = this._arrowEnd;
    const canHaveArrows = !closed && this.isStroked();
    let hasStart = canHaveArrows && this.resolveArrow(arrowStart, arrowstart);
    let hasEnd = canHaveArrows && this.resolveArrow(arrowEnd, arrowend);

    // Arrows sit on the first / last point with a distinct neighbour: zero-length end segments are skipped. At a head,
    // short end segments are skipped too, up to half the stroke width in all, so a tiny last step (noisy data) doesn't
    // turn it sideways; never the last segment left, so dense points and short arrows keep their heads.
    let first = 0, last = len - 1;
    if (hasStart || hasEnd) {
      while (first < last && this.isSamePoint(first, first + 1)) first++;
      while (last > first && this.isSamePoint(last, last - 1)) last--;
      if (first === last) {
        hasStart = hasEnd = false;
        first = 0;
        last = len - 1;
      }
      const limit = this.values.strokewidth / 2;
      for (let sum = 0; hasStart && first < last - 1; first++) {
        sum += this.pointDistance(first, first + 1);
        if (sum >= limit) break;
      }
      for (let sum = 0; hasEnd && last > first + 1; last--) {
        sum += this.pointDistance(last, last - 1);
        if (sum >= limit) break;
      }
    }

    // A smooth curve through only 2 points (with free ends) is a straight line
    const isSmooth = smooth !== false && smooth !== null && last - first > 1;

    if (isSmooth) {
      const k3 = (typeof smooth === 'number' ? smooth : 1) / 3;
      this._natural = this.values.smoothstyle === 'natural';
      if (this._natural) this.solveNatural(first, last, closed);
      const startTrim = this.traceSmooth(ctx, len, closed, k3, hasStart, hasEnd, first, last);
      this.applyStyle(ctx, startTrim);
    } else {
      const startTrim = this.traceStraight(ctx, closed, hasStart, hasEnd, first, last);
      if (startTrim >= 0) this.applyStyle(ctx, startTrim);
      else this.applyStrokeState(ctx);
    }

    if (hasStart || hasEnd) this.drawArrows(ctx, arrowStart, arrowEnd);
  }

  // Fills flatCache with the absolute coordinates. Returns false if a coordinate isn't a finite number
  // (a ref that isn't connected yet, a division by zero): the canvas would drop that vertex or bend a smooth curve,
  // so the polyline draws nothing until all coordinates are valid.
  loadPoints() {
    const pts = this._flatCache;
    let probe = 0;
    for (let i = 0; i < this._pointCount; i++) {
      pts[i] = this.values[this._pointKeys[i]];
      probe += pts[i] * 0;   // 0 for a finite value, NaN for NaN or ±Infinity
    }
    if (probe !== 0) return false;

    if (this.values.mode === 'relative') {
      for (let i = 2; i < this._pointCount; i++) {
        pts[i] += pts[i - 2];
      }
    }
    return true;
  }

  // Draws points first..last. Returns the length the start head cuts off (for the dashes), or -1 if the shaft is
  // skipped (a single segment shorter than both arrow insets).
  traceStraight(ctx, closed, hasStart, hasEnd, first, last) {
    const pts = this._flatCache;
    const f = first * 2, l = last * 2;
    let startX = pts[f], startY = pts[f + 1];
    let endX = pts[l], endY = pts[l + 1];

    // flatCache is never mutated: only the drawn end points are trimmed, each within its own segment
    let startInset = 0, endInset = 0, firstLength = 0;
    if (hasStart) {
      const a = this._arrowStart;
      firstLength = this.aimArrow(a, startX, startY, startX - pts[f + 2], startY - pts[f + 3]);
      startInset = Math.min(a.inset, firstLength);
      startX -= a.dirX * startInset;
      startY -= a.dirY * startInset;
    }
    if (hasEnd) {
      const b = this._arrowEnd;
      const lastLength = this.aimArrow(b, endX, endY, endX - pts[l - 2], endY - pts[l - 1]);
      endInset = Math.min(b.inset, lastLength);
      endX -= b.dirX * endInset;
      endY -= b.dirY * endInset;
    }
    if (last - first === 1 && hasStart && hasEnd && startInset + endInset >= firstLength) return -1;

    ctx.beginPath();
    ctx.moveTo(startX, startY);
    for (let i = f + 2; i < l; i += 2) {
      ctx.lineTo(pts[i], pts[i + 1]);
    }
    ctx.lineTo(endX, endY);
    if (closed) ctx.closePath();
    return startInset;
  }

  // The smooth curve through points first..last, segment by segment from loadSegment(). `k3` is smooth / 3. Arrows imply an open path with >= 2 segments between first and last. Returns the length the
  // start head cuts off, for the dashes: the straight distance, like the trim (shorter than the curve by about 1 %
  // when the head is half the curve's radius).
  traceSmooth(ctx, len, closed, k3, hasStart, hasEnd, first, last) {
    const pts = this._flatCache;
    const segment = this._segment, split = this._split;

    let from = first;
    const to = closed ? len : last;     // segments from..to-1

    ctx.beginPath();

    // First segment, trimmed from the front
    if (hasStart) {
      const a = this._arrowStart;
      this.loadSegment(from, first, last, closed, k3);
      // Direction: chord from the curve point one head length in, back to the start
      this.splitSegment(this.trimParameter(a.len, false));
      this.aimArrow(a, segment[0], segment[1], segment[0] - split[4], segment[1] - split[5]);
      this.splitSegment(this.trimParameter(a.inset, false));
      ctx.moveTo(split[4], split[5]);
      ctx.bezierCurveTo(split[6], split[7], split[8], split[9], segment[6], segment[7]);
      from++;
    } else {
      ctx.moveTo(pts[first * 2], pts[first * 2 + 1]);
    }

    // Hot loop: the same segment loader as the arrow trimming, so both always agree
    const end = hasEnd ? to - 1 : to;
    for (let i = from; i < end; i++) {
      this.loadSegment(i, first, last, closed, k3);
      ctx.bezierCurveTo(segment[2], segment[3], segment[4], segment[5], segment[6], segment[7]);
    }

    // Last segment, trimmed from the back
    if (hasEnd) {
      const b = this._arrowEnd;
      this.loadSegment(to - 1, first, last, closed, k3);
      this.splitSegment(this.trimParameter(b.len, true));
      this.aimArrow(b, segment[6], segment[7], segment[6] - split[4], segment[7] - split[5]);
      this.splitSegment(this.trimParameter(b.inset, true));
      ctx.bezierCurveTo(split[0], split[1], split[2], split[3], split[4], split[5]);
    }

    if (closed) ctx.closePath();
    return hasStart ? this._arrowStart.inset : 0;
  }

  // Loads segment i (point A = i to point B = i + 1) of the curve through points first..last as a cubic Bézier into
  // this._segment, its handles scaled by k3 = smooth / 3: from the tangents solveNatural() found for this draw
  // (smoothstyle="natural"), otherwise centripetal (D3 curveCatmullRom,
  // design/done/2026-10-23_smooth_polyline_spline_plan.md). On a closed path (always all points) neighbours wrap
  // around; on an open path a missing neighbour (free end) counts as a zero-length side: no handle. End points skipped
  // for arrows (draw()) are outside first..last, so they are never neighbours.
  loadSegment(i, first, last, closed, k3) {
    const pts = this._flatCache, segment = this._segment;
    const len = last + 1;
    const a = i, b = closed ? (i + 1) % len : i + 1;

    const ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1];
    segment[0] = ax;
    segment[1] = ay;
    segment[6] = bx;
    segment[7] = by;

    if (this._natural) {
      // A point written twice gets no handles: a corner, as in the centripetal curve
      const k = this.isSamePoint(a, b) ? 0 : k3;
      const tangents = this._tangents, ta = (a - first) * 2, tb = (b - first) * 2;
      segment[2] = ax + tangents[ta] * k;
      segment[3] = ay + tangents[ta + 1] * k;
      segment[4] = bx - tangents[tb] * k;
      segment[5] = by - tangents[tb + 1] * k;
      return;
    }

    const p = closed ? (a - 1 + len) % len : a - 1;   // neighbour before A
    const q = closed ? (b + 1) % len : b + 1;         // neighbour after B
    const abx = bx - ax, aby = by - ay;
    const dAB = Math.sqrt(abx * abx + aby * aby), rAB = Math.sqrt(dAB);

    let pax = 0, pay = 0, dPA = 0, bqx = 0, bqy = 0, dBQ = 0;
    if (p >= first) {
      pax = ax - pts[p * 2]; pay = ay - pts[p * 2 + 1];
      dPA = Math.sqrt(pax * pax + pay * pay);
    }
    if (q <= last) {
      bqx = pts[q * 2] - bx; bqy = pts[q * 2 + 1] - by;
      dBQ = Math.sqrt(bqx * bqx + bqy * bqy);
    }
    const rPA = Math.sqrt(dPA), rBQ = Math.sqrt(dBQ);

    // Tangent at A: dPA·AB + dAB·PA; at B: dAB·BQ + dBQ·AB. A zero-length side gets no handle (corner, free end).
    const fa = rPA > 1e-6 ? k3 / (rPA * (rPA + rAB)) : 0;
    const fb = rBQ > 1e-6 ? k3 / (rBQ * (rAB + rBQ)) : 0;

    segment[2] = ax + (dPA * abx + dAB * pax) * fa;
    segment[3] = ay + (dPA * aby + dAB * pay) * fa;
    segment[4] = bx - (dAB * bqx + dBQ * abx) * fb;
    segment[5] = by - (dAB * bqy + dBQ * aby) * fb;
  }

  // --- Natural spline (smoothstyle="natural") ---

  // Tangents D of the natural cubic spline through points first..last, into this._tangents (x, y per point, counted
  // from first): its bend changes smoothly through every point and is zero at free ends. Per coordinate one
  // tridiagonal system, D[j - 1] + 4 D[j] + D[j + 1] = 3 (P[j + 1] - P[j - 1]), at a free end
  // 2 D[0] + D[1] = 3 (P[1] - P[0]), solved in O(n) (Thomas algorithm); both coordinates share the matrix, so its
  // factors are computed once. A point written twice is a corner: the curve splits there into runs with free ends.
  // Needs at least 3 points. Solved in every draw, since the points may change in every frame.
  solveNatural(first, last, closed) {
    const n = last - first + 1;
    if (this._tangents.length !== this._pointCount) {
      this._tangents = new Float64Array(this._pointCount);
      this._factors = new Float64Array(this._pointCount / 2);
      this._correction = new Float64Array(this._pointCount / 2);
    }

    // A closed path (first is 0) starts after a repeated point and goes round once; without one it is one loop
    let origin = 0;
    if (closed) {
      origin = -1;
      for (let j = 0; j < n && origin < 0; j++) {
        if (this.isSamePoint(j, (j + 1) % n)) origin = (j + 1) % n;
      }
      if (origin < 0) {
        this.solveClosed(n);
        return;
      }
    }

    // Runs from one repeated point to the next; an open path without one is a single run
    let start = origin, count = 0;
    for (let s = 0, j = origin; s < n; s++) {
      const next = j + 1 === n ? 0 : j + 1;
      count++;
      if (s === n - 1 || this.isSamePoint(first + j, first + next)) {
        this.solveRun(first, n, start, count);
        start = next;
        count = 0;
      }
      j = next;
    }
  }

  // One run of `count` points with free ends, from point `start` (counted from first; on a closed path it may wrap
  // round past the last of the n points). An end of the run uses its own segment; a single point between two repeats
  // gets no tangent.
  solveRun(first, n, start, count) {
    const pts = this._flatCache, tangents = this._tangents, factors = this._factors, o = first * 2;
    let w = 0;
    for (let k = 0, j = start, prev = start; k < count; k++) {
      const next = k === count - 1 ? j : j + 1 === n ? 0 : j + 1;
      const before = k === 0 ? j : prev;
      tangents[j * 2] = 3 * (pts[o + next * 2] - pts[o + before * 2]);
      tangents[j * 2 + 1] = 3 * (pts[o + next * 2 + 1] - pts[o + before * 2 + 1]);
      // Factors of the matrix (ones beside the diagonal): w[k] = 1 / (b[k] - w[k - 1])
      w = factors[k] = 1 / ((count === 1 ? 1 : k === 0 || k === count - 1 ? 2 : 4) - w);
      prev = j;
      j = j + 1 === n ? 0 : j + 1;
    }
    this.solveFactored(tangents, start * 2, 2, count, n * 2);
    this.solveFactored(tangents, start * 2 + 1, 2, count, n * 2);
  }

  // A closed path without repeated points (first is 0): the system wraps around. Its corners are folded into the first
  // and last diagonal entries (gamma = -4), and the solution is corrected once (Sherman-Morrison).
  solveClosed(n) {
    const pts = this._flatCache, tangents = this._tangents, factors = this._factors, z = this._correction;
    let w = 0;
    for (let j = 0; j < n; j++) {
      const p = j === 0 ? n - 1 : j - 1, q = j === n - 1 ? 0 : j + 1;
      tangents[j * 2] = 3 * (pts[q * 2] - pts[p * 2]);
      tangents[j * 2 + 1] = 3 * (pts[q * 2 + 1] - pts[p * 2 + 1]);
      w = factors[j] = 1 / ((j === 0 ? 8 : j === n - 1 ? 4.25 : 4) - w);
    }
    this.solveFactored(tangents, 0, 2, n, n * 2);
    this.solveFactored(tangents, 1, 2, n, n * 2);

    z.fill(0, 0, n);
    z[0] = -4;
    z[n - 1] = 1;
    this.solveFactored(z, 0, 1, n, n);
    const zSum = 1 + z[0] - z[n - 1] / 4;
    for (let c = 0; c < 2; c++) {
      const k = (tangents[c] - tangents[(n - 1) * 2 + c] / 4) / zSum;
      for (let j = 0; j < n; j++) tangents[j * 2 + c] -= k * z[j];
    }
  }

  // Solves the factored system in place for the count values v[start], v[start + stride], …, wrapping round at size
  solveFactored(v, start, stride, count, size) {
    const factors = this._factors;
    let i = start, prev = 0;
    for (let k = 0; k < count; k++) {
      prev = v[i] = (v[i] - prev) * factors[k];
      i += stride;
      if (i >= size) i -= size;
    }
    i -= stride;
    if (i < 0) i += size;
    for (let k = count - 2; k >= 0; k--) {
      const next = i;
      i -= stride;
      if (i < 0) i += size;
      v[i] -= factors[k] * v[next];
    }
  }

  // Curve parameter on this._segment where the curve is `dist` away from its start (or end) in a straight line,
  // like all arrowhead trims. Bisection: free ends leave the end point slowly, so a chord estimate trims too little.
  trimParameter(dist, fromEnd) {
    const g = this._segment;
    const ex = fromEnd ? g[6] : g[0], ey = fromEnd ? g[7] : g[1];
    let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) {
      const t = (lo + hi) / 2, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
      const x = a * g[0] + b * g[2] + c * g[4] + e * g[6] - ex;
      const y = a * g[1] + b * g[3] + c * g[5] + e * g[7] - ey;
      if ((x * x + y * y > dist * dist) === fromEnd) lo = t; else hi = t;
    }
    return (lo + hi) / 2;
  }

  // A smooth curve can leave the box of its points, but each Bézier segment stays inside the box of its four control
  // points: the hit box adds the handles (also for smooth > 1 or < 0, and closed paths). Arrow trims only shorten
  // the curve, end points skipped for arrows (draw()) only take a handle away (a free end) or, on a natural curve,
  // move it by about their length (at most half the stroke width), and arrowheads are in hitPadding(). From the current
  // values, like getBoundingBox(), so a shape changed with setAttribute() is hit at its new place.
  getHitBox() {
    const smooth = this.values.smooth;
    if (smooth === false || smooth === null || this._pointCount < 6) return this.getBoundingBox();

    const box = this._hitBox;
    if (!this.loadPoints()) {
      box.left = box.right = box.top = box.bottom = NaN; // draws nothing, so nothing to hit
      return box;
    }
    const pts = this._flatCache, segment = this._segment;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < this._pointCount; i += 2) {
      if (pts[i] < minX) minX = pts[i];
      if (pts[i] > maxX) maxX = pts[i];
      if (pts[i + 1] < minY) minY = pts[i + 1];
      if (pts[i + 1] > maxY) maxY = pts[i + 1];
    }
    const len = this._pointCount / 2, closed = !!this.values.closed;
    const k3 = (typeof smooth === 'number' ? smooth : 1) / 3;
    const count = closed ? len : len - 1;
    this._natural = this.values.smoothstyle === 'natural';
    if (this._natural) this.solveNatural(0, len - 1, closed);
    for (let i = 0; i < count; i++) {
      this.loadSegment(i, 0, len - 1, closed, k3);
      for (let j = 2; j < 6; j += 2) {
        if (segment[j] < minX) minX = segment[j];
        if (segment[j] > maxX) maxX = segment[j];
        if (segment[j + 1] < minY) minY = segment[j + 1];
        if (segment[j + 1] > maxY) maxY = segment[j + 1];
      }
    }
    box.left = minX;
    box.right = maxX;
    box.top = minY;
    box.bottom = maxY;
    return box;
  }

  // Points closer than 0.01 px count as the same (zero-length end segments for arrows)
  isSamePoint(i, j) {
    const pts = this._flatCache;
    return Math.abs(pts[i * 2] - pts[j * 2]) < 0.01 && Math.abs(pts[i * 2 + 1] - pts[j * 2 + 1]) < 0.01;
  }

  pointDistance(i, j) {
    const pts = this._flatCache;
    const dx = pts[i * 2] - pts[j * 2], dy = pts[i * 2 + 1] - pts[j * 2 + 1];
    return Math.sqrt(dx * dx + dy * dy);
  }

  // de Casteljau split of this._segment at t. Left part: p1, q0, r0, s. Right part: s, r1, q2, p2.
  splitSegment(t) {
    const g = this._segment, out = this._split;
    const q0x = g[0] + (g[2] - g[0]) * t, q0y = g[1] + (g[3] - g[1]) * t;
    const q1x = g[2] + (g[4] - g[2]) * t, q1y = g[3] + (g[5] - g[3]) * t;
    const q2x = g[4] + (g[6] - g[4]) * t, q2y = g[5] + (g[7] - g[5]) * t;
    const r0x = q0x + (q1x - q0x) * t,    r0y = q0y + (q1y - q0y) * t;
    const r1x = q1x + (q2x - q1x) * t,    r1y = q1y + (q2y - q1y) * t;

    out[0] = q0x; out[1] = q0y;
    out[2] = r0x; out[3] = r0y;
    out[4] = r0x + (r1x - r0x) * t;
    out[5] = r0y + (r1y - r0y) * t;
    out[6] = r1x; out[7] = r1y;
    out[8] = q2x; out[9] = q2y;
  }

  // Fill and stroke, or arrowheads: more than one draw call, isolated when it has compositing state (Shape.render())
  drawsMoreThanOnce() {
    return this.fillsAndStrokesOrHasArrows();
  }

  // A closed polyline draws no heads (the rule of draw(): open and stroked)
  hasArrowheads() {
    return !this.values.closed && super.hasArrowheads();
  }

  getBoundingBox() {
    if (this._pointCount < 4) return this.setBoundingBox(0, 0, 0, 0);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let currentX = 0, currentY = 0;
    const isRelative = this.values.mode === 'relative';

    for (let i = 0; i < this._pointCount; i += 2) {
      const px = this.values[this._pointKeys[i]];
      const py = this.values[this._pointKeys[i + 1]];

      if (isRelative && i > 0) {
        currentX += px;
        currentY += py;
      } else {
        currentX = px;
        currentY = py;
      }

      if (currentX < minX) minX = currentX;
      if (currentX > maxX) maxX = currentX;
      if (currentY < minY) minY = currentY;
      if (currentY > maxY) maxY = currentY;
    }
    return this.setBoundingBox(minX, minY, maxX, maxY);
  }
};
pxl.defineShape('pxl-polyline', pxl.Polyline);

// Raised when web fonts arrive. The font string doesn't change then, so each text compares this number instead.
pxl._fontGeneration = 0;

pxl.Text = class Text extends pxl.Shape {
  static defaults = {
    ...pxl.Shape.defaults,
    text: '', size: 16, font: 'sans-serif', align: 'center',
    baseline: 'middle', weight: 'normal', fontstyle: 'normal',
    maxwidth: 0, direction: null, wrap: 0, lineheight: 1.2,
    letterspacing: 0, reveal: null
  };

  // The text attribute is a template: text where only ${…} is code (pxl.parseTemplate). Its property is literal.
  static templateAttributes = ['text'];

  constructor() {
    super();
    this._cachedFontString = '';
    this._lastSize = 0;
    this._lastFont = '';
    this._lastWeight = '';
    this._lastStyle = '';
    this._lastText = '';
    this._lastAlign = '';
    this._lastBaseline = '';
    this._lastWrap = 0;
    this._lastLineheight = 0;
    this._lastLetterspacing = 0;
    this._lastDirection = null;
    this._lastMaxwidth = 0;
    this._lastFontGeneration = 0;
    this._cachedLetterSpacingString = '0px';
    this._lines = [];
    this._totalChars = 0;
    this._startY = 0;
  }

  // Sets the context's text state and brings the three caches up to date, each rebuilt only when its inputs change:
  // font string → line layout → bounding box. Returns false when there is no text to draw. draw() calls it first; an
  // isolated text calls it before drawing too (prepare()), so its box is current when the engine needs it.
  layout(ctx) {
    const {
      text, size, font, align, baseline, weight, fontstyle, maxwidth,
      direction, wrap, lineheight, letterspacing
    } = this.values;

    // null / undefined: a ref that isn't connected yet
    if (text === null || text === undefined || text === '') return false;

    // --- 1. Font string ---
    let tier1Dirty = false;
    if (
      this._lastSize !== size ||
      this._lastFont !== font ||
      this._lastWeight !== weight ||
      this._lastStyle !== fontstyle ||
      this._lastLetterspacing !== letterspacing ||
      this._lastFontGeneration !== pxl._fontGeneration
    ) {
      tier1Dirty = true;
      this._cachedFontString = `${fontstyle} ${weight} ${size}px ${pxl.canvasFontNames(font)}`;
      this._cachedLetterSpacingString = letterspacing + 'px';

      this._lastSize = size;
      this._lastFont = font;
      this._lastWeight = weight;
      this._lastStyle = fontstyle;
      this._lastLetterspacing = letterspacing;
      this._lastFontGeneration = pxl._fontGeneration;
    }

    // Context state is set every time: measuring and drawing both depend on it
    ctx.font = this._cachedFontString;
    ctx.letterSpacing = this._cachedLetterSpacingString;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    // The scratch canvas of isolated shapes isn't on the page and has nothing to inherit: it gets the layer's direction
    const inherits = !direction || direction === 'inherit';
    ctx.direction = !inherits ? direction : ctx.canvas.isConnected ? 'inherit' : this.parentLayer.cssStyle().direction;

    // --- 2. Line layout (word wrap when wrap > 0) ---
    let tier2Dirty = false;
    if (tier1Dirty || this._lastText !== text || this._lastWrap !== wrap) {
      tier2Dirty = true;

      // Only real newline characters break lines: the template turned a written \n into one, and a property is literal
      const textStr = String(text);
      this._lines = [];

      if (wrap > 0) {
        const paragraphs = textStr.split('\n');
        for (let p = 0; p < paragraphs.length; p++) {
          const words = paragraphs[p].split(' ');
          let currentLine = words[0] || '';

          for (let i = 1; i < words.length; i++) {
            const testLine = currentLine + ' ' + words[i];
            if (ctx.measureText(testLine).width > wrap) {
              this._lines.push(currentLine);
              currentLine = words[i];
            } else {
              currentLine = testLine;
            }
          }
          this._lines.push(currentLine);
        }
      } else {
        this._lines = textStr.split('\n');
      }

      // reveal counts characters of the whole text
      this._totalChars = textStr.length;

      this._lastText = text;
      this._lastWrap = wrap;
    }

    // --- 3. Bounding box and first baseline ---
    if (tier2Dirty || this._lastAlign !== align || this._lastBaseline !== baseline ||
        this._lastLineheight !== lineheight || this._lastDirection !== direction ||
        this._lastMaxwidth !== maxwidth) {
      let maxLeft = 0;
      let maxRight = 0;
      let maxAscent = 0;
      let maxDescent = 0;

      for (let i = 0; i < this._lines.length; i++) {
        const metrics = ctx.measureText(this._lines[i]);
        // measureText() ignores maxWidth: a line wider than maxwidth is squeezed around its anchor, so both sides scale
        const squeeze = maxwidth > 0 ? Math.min(1, maxwidth / metrics.width) : 1;
        const left = metrics.actualBoundingBoxLeft * squeeze;
        const right = metrics.actualBoundingBoxRight * squeeze;
        if (left > maxLeft) maxLeft = left;
        if (right > maxRight) maxRight = right;
        if (i === 0) maxAscent = metrics.actualBoundingBoxAscent;
        if (i === this._lines.length - 1) maxDescent = metrics.actualBoundingBoxDescent;
      }

      this.boundingBox.left = -maxLeft;
      this.boundingBox.right = maxRight;

      const totalBlockHeight = Math.max(0, this._lines.length - 1) * size * lineheight;

      let startY = 0;
      if (baseline === 'middle') {
        startY = -totalBlockHeight / 2;
      } else if (baseline === 'bottom' || baseline === 'alphabetic' || baseline === 'ideographic') {
        startY = -totalBlockHeight;
      }

      this.boundingBox.top = startY - maxAscent;
      this.boundingBox.bottom = startY + totalBlockHeight + maxDescent;
      this._startY = startY;

      this._lastAlign = align;
      this._lastBaseline = baseline;
      this._lastLineheight = lineheight;
      this._lastDirection = direction;
      this._lastMaxwidth = maxwidth;
    }
    return true;
  }

  // The box of an isolated text comes from its layout, done before the box is needed (Layer.prepareShape())
  prepare(ctx) {
    return this.layout(ctx);
  }

  draw(ctx) {
    if (!this.layout(ctx) || !this.hasInk()) return;
    const { size, maxwidth, lineheight } = this.values;
    const hasFill = this.hasFill(), hasStroke = this.isStroked();
    let charsRemaining = this.countRevealed();

    if (hasFill) ctx.fillStyle = this.createGradient(ctx, this.values.fill, 0);
    if (hasStroke) this.applyStrokeState(ctx);

    const pxWidth = maxwidth > 0 ? maxwidth : undefined;
    for (let i = 0; i < this._lines.length; i++) {
      if (charsRemaining <= 0) break;

      let lineStr = this._lines[i];
      if (lineStr.length > charsRemaining) {
        lineStr = lineStr.substring(0, charsRemaining);
      }

      const yOffset = this._startY + (i * size * lineheight);

      if (hasFill) {
        if (pxWidth) ctx.fillText(lineStr, 0, yOffset, pxWidth);
        else ctx.fillText(lineStr, 0, yOffset);
      }

      if (hasStroke) {
        if (pxWidth) ctx.strokeText(lineStr, 0, yOffset, pxWidth);
        else ctx.strokeText(lineStr, 0, yOffset);
      }

      charsRemaining -= (this._lines[i].length + 1); // +1 accounts for wrapped space/newline
    }
  }

  // Typewriter reveal: 0 = nothing, 1 = everything
  countRevealed() {
    const { reveal } = this.values;
    return reveal !== null && reveal >= 0 ? Math.floor(reveal * (this._totalChars + 1)) : Infinity;
  }

  // Whether draw() paints something, once the text is laid out
  hasInk() {
    const { text } = this.values;
    return text !== null && text !== undefined && text !== '' && this.countRevealed() > 0 && (this.hasFill() || this.isStroked());
  }

  // Fill and stroke, or more than one line (one call per line). Decided from the attributes: the line count is only
  // known after the layout in draw(). A wrap width counts even if the text fits on one line.
  drawsMoreThanOnce() {
    const { text, wrap } = this.values;
    return (this.hasFill() && this.isStroked()) || wrap > 0 ||
           (typeof text === 'string' && text.includes('\n'));
  }

  mayStrokeArc() {
    return false;
  }

  getBoundingBox() {
    return this.boundingBox;
  }

  // Glyphs can't be turned into a path, so the hit area is the bounding box from the last layout
  hitTest(ctx) {
    if (!this.hasInk()) return; // nothing visible: empty text, reveal hides all, no fill and no stroke

    const b = this.boundingBox;
    const pad = this.isStroked() ? this.values.strokewidth / 2 : 0;
    ctx.rect(b.left - pad, b.top - pad, b.right - b.left + 2 * pad, b.bottom - b.top + 2 * pad);
    ctx.fill(); // intercepted on pxl.dummyCtx (isPointInPath)
  }
};
pxl.defineShape('pxl-text', pxl.Text);

// =========================================================================
// Late Web Fonts
// =========================================================================
// Without quotes, a font name with a word that starts with a digit (Press Start 2P, Source Sans 3) isn't valid CSS, and
// the browser ignores the whole font string
pxl.canvasFontNames = function(font) {
  return String(font).split(',').map((name) => {
    if (name.trim() === 'monospace') return pxl.MONOSPACE;
    return /^[^'"]*(^|\s)\d/.test(name.trim()) ? JSON.stringify(name.trim()) : name;
  }).join(',');
};

// Safari chooses the font for monospace by the page's language, which a scratch canvas doesn't have: a text would change its
// font as soon as its group gets an effect. By name it is the same everywhere; without Menlo the browser takes its own.
pxl.MONOSPACE = 'Menlo, monospace';

// Text measured before its web font arrived keeps the fallback font's widths until it is measured again. Safari sends
// no loadingdone, and drops the listeners of document.fonts unless a reference keeps the object alive; "loading" on a
// kept reference, then ready, works in Safari, Chrome and Firefox (design/done/2026-11-22_late_web_fonts_plan.md).
pxl._fonts = document.fonts;

// All layers, because a custom shape can draw text too. Hidden or off-screen stages catch up when they next render.
pxl.fontsArrived = function() {
  pxl._fontGeneration++;
  for (let i = 0; i < pxl.stages.length; i++) pxl.stages[i].invalidateLayers();
};

// ready is a new promise for each batch, so read inside the handler it waits for the fonts that start loading now
pxl._fonts.addEventListener('loading', () => pxl._fonts.ready.then(pxl.fontsArrived));
// Fonts that started loading before the engine ran (page text in <head>): their loading event came before the listener
pxl._fonts.ready.then(pxl.fontsArrived);

pxl.Grid = class Grid extends pxl.Shape {
  static defaults = { ...pxl.Shape.defaults, step: 50, major: 0, labels: false, labelsize: 12 };

  draw(ctx) {
    const { step, major, labels, labelsize, strokewidth } = this.values;
    if (step <= 0) return; // the line loops would never end

    // Visible area: the four stage corners mapped into the grid's own space
    const m = pxl.Matrix.invert(pxl._scratchMatrixA, this.getGlobalMatrix());
    const w = this.stage.values.width, h = this.stage.values.height;
    const x0 = m[4], y0 = m[5];                                       // (0, 0)
    const x1 = m[0] * w + m[4], y1 = m[1] * w + m[5];                 // (w, 0)
    const x2 = m[2] * h + m[4], y2 = m[3] * h + m[5];                 // (0, h)
    const x3 = m[0] * w + m[2] * h + m[4], y3 = m[1] * w + m[3] * h + m[5]; // (w, h)
    let minX = Math.min(x0, x1, x2, x3), maxX = Math.max(x0, x1, x2, x3);
    let minY = Math.min(y0, y1, y2, y3), maxY = Math.max(y0, y1, y2, y3);

    // The visible area is the bounding box (gradients span what is visible)
    this.setBoundingBox(minX, minY, maxX, maxY);

    // One extra step on every side, then snapped to the grid
    minX -= step; maxX += step;
    minY -= step; maxY += step;
    const startX = Math.floor(minX / step) * step;
    const endX = Math.ceil(maxX / step) * step;
    const startY = Math.floor(minY / step) * step;
    const endY = Math.ceil(maxY / step) * step;

    // Minor lines
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      if (major > 0 && Math.round(x / step) % major === 0) continue;
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += step) {
      if (major > 0 && Math.round(y / step) % major === 0) continue;
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    this.applyStyle(ctx);

    // Major lines: every major-th line, twice as thick. Only with a stroke: applyStyle() set the stroke state, without
    // it the canvas would draw them in its default black.
    const isStroked = this.isStroked();
    if (major > 0 && isStroked) {
      ctx.beginPath();
      for (let x = startX; x <= endX; x += step) {
        if (Math.round(x / step) % major !== 0) continue;
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
      for (let y = startY; y <= endY; y += step) {
        if (Math.round(y / step) % major !== 0) continue;
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }

      // Not reset: the labels below only fill, and render() restores the state
      ctx.lineWidth = strokewidth * 2;
      ctx.stroke();
    }

    // Coordinates at the major intersections, in the fill color (or the stroke color without fill; neither: no labels)
    const hasFill = this.hasFill();
    if (labels && major > 0 && (hasFill || isStroked)) {
      ctx.fillStyle = hasFill ? this.createGradient(ctx, this.values.fill, 0) : ctx.strokeStyle;
      ctx.font = `${labelsize}px ${pxl.MONOSPACE}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.letterSpacing = '0px';

      const majorStep = step * major;
      const startMajorX = Math.floor(minX / majorStep) * majorStep;
      const endMajorX = Math.ceil(maxX / majorStep) * majorStep;
      const startMajorY = Math.floor(minY / majorStep) * majorStep;
      const endMajorY = Math.ceil(maxY / majorStep) * majorStep;

      for (let x = startMajorX; x <= endMajorX; x += majorStep) {
        for (let y = startMajorY; y <= endMajorY; y += majorStep) {
          ctx.fillText(`${x},${y}`, x, y);
        }
      }
    }
  }

  // Major lines are a second stroke (and bring the labels); a fill and a stroke are two calls too
  drawsMoreThanOnce() {
    return this.values.major > 0 || (this.hasFill() && this.isStroked());
  }

  mayStrokeArc() {
    return false;
  }

  // Set in draw(): the visible area
  getBoundingBox() {
    return this.boundingBox;
  }

  // Its box is known only in draw(), and it is the visible area anyway: an isolated grid uses the whole layer
  hasBoxBeforeDraw() {
    return false;
  }
};
pxl.defineShape('pxl-grid', pxl.Grid);

pxl.Variable = class Variable extends pxl.PxlNode {
  static defaults = { value: 0 };

  constructor() {
    super();
    // Inside a stage but outside every layer: the stage evaluates it and runs its frame loop for it. Decided on
    // connect, reset on disconnect, so a value set before the next connect asks no stage for a frame.
    this._isStageLevel = false;
  }

  // display: none comes from pxl.defaultStyles()
  connectedCallback() {
    super.connectedCallback();
    if (!this.parentLayer) {
      this._isStageLevel = true;
      this.stage?.registerVariable(this);
    }
  }

  disconnectedCallback() {
    if (this._isStageLevel) this.stage?.unregisterVariable(this);
    this._isStageLevel = false;
    super.disconnectedCallback();
  }

  // A variable draws nothing: its readers redraw their own layers when their values change
  affectsPixels() {
    return false;
  }

  // From the attribute and the property (el.value = 5)
  valueChanged(name) {
    super.valueChanged(name);
    // A stage-level variable has no layer to invalidate: its stage starts the loop when the value becomes animated
    if (this._isStageLevel) this.stage?.requestRender();
  }

  // Update phase. A failing expression keeps the previous value for this frame.
  update(t) {
    try {
      this.evaluateAnimations(t);
    } catch (error) {
      this.reportError(error);
    }
  }

  // Draw phase: a variable draws nothing (it is in its layer's or group's childList like a shape)
  render() {}

  collectIsolated() {}

  extendGroupBox() {
    return true;
  }

  mayStrokeArc() {
    return false;
  }
};
customElements.define('pxl-var', pxl.Variable);

})();
