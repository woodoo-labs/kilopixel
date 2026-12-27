window.pxl = {};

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
