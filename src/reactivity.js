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
