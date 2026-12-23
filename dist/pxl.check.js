/*! Kilopixel v0.1.0 | MIT License | https://github.com/woodoo-labs/kilopixel */
// =========================================================================
// Scene Checker (dist/pxl.check.js)
// =========================================================================
// A script of its own, loaded after pxl.min.js while a page is developed: it writes the mistakes that the engine
// accepts silently to the console (width instead of w, a ref to a missing id, fill="bluee"). It reads the running
// scene and changes nothing in it. Loading the file is the only switch. It reports only what is almost certainly
// wrong: a checker with false alarms gets ignored. It may use engine internals, because both files come from one build.
// Design: design/done/2026-12-20_scene_checker_plan.md
(function() {
  const VERSION = '0.1.0';
  if (typeof window === 'undefined' || typeof customElements === 'undefined') return; // server-side rendering
  const pxl = window.pxl;
  if (!pxl) {
    console.warn('[pxl check] Kilopixel isn\'t loaded. Put the script tag of pxl.check.js after the one of pxl.min.js.');
    return;
  }
  if (pxl.version !== VERSION) {
    console.warn(`[pxl check] This is the checker of version ${VERSION}, but Kilopixel is ${pxl.version}. Nothing is checked.`);
    return;
  }
  if (pxl.KEYWORDS) return; // loaded twice

  const SETTLE = 250;        // ms after a change, so that a framework or script has finished adding elements
  const INTERVAL = 1000;     // ms between two passes at least
  const SLICE = 8;           // ms of work at once, so that a large scene doesn't drop frames
  const MAX_MESSAGES = 50;   // then one last line; more would only bury the first ones

  // =========================================================================
  // What Is Valid
  // =========================================================================

  // Attributes with a fixed list of words (tools/check_pages.js reads them too)
  pxl.KEYWORDS = {
    linecap: ['butt', 'round', 'square'], linejoin: ['miter', 'round', 'bevel'], arrowstyle: ['filled', 'line'],
    align: ['start', 'end', 'left', 'right', 'center'],
    baseline: ['alphabetic', 'top', 'middle', 'bottom', 'hanging', 'ideographic'],
    weight: ['normal', 'bold', 'bolder', 'lighter', '100', '200', '300', '400', '500', '600', '700', '800', '900'],
    fontstyle: ['normal', 'italic', 'oblique'], direction: ['ltr', 'rtl', 'inherit'], mode: ['absolute', 'relative'],
    smoothstyle: ['centripetal', 'natural'],
    anchor: Object.keys(pxl.anchorX),
    blend: ['source-over', 'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
      'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'lighter', 'plus-lighter'],
    mask: ['none', 'source-over', 'source-in', 'source-out', 'source-atop', 'destination-over', 'destination-in',
      'destination-out', 'destination-atop', 'lighter', 'copy', 'xor']
  };

  // Names from SVG, CSS and the canvas, and what Kilopixel calls them. Used only where the element has the attribute.
  const OTHER_NAMES = {
    'cx': 'x', 'cy': 'y', 'left': 'x', 'top': 'y', 'width': 'w', 'height': 'h', 'radius': 'r', 'border-radius': 'r', 'rx': 'r',
    'color': 'fill', 'background': 'fill', 'opacity': 'alpha', 'scale': 'zoom', 'rotation': 'rotate', 'angle': 'rotate',
    'line-width': 'strokewidth', 'linewidth': 'strokewidth', 'stroke-linecap': 'linecap', 'stroke-linejoin': 'linejoin',
    'stroke-miterlimit': 'miterlimit', 'stroke-dasharray': 'linedash', 'stroke-dashoffset': 'dashoffset',
    'font-size': 'size', 'fontsize': 'size', 'font-family': 'font', 'fontfamily': 'font', 'font-weight': 'weight',
    'fontweight': 'weight', 'text-anchor': 'align', 'text-align': 'align', 'textalign': 'align',
    'dominant-baseline': 'baseline', 'textbaseline': 'baseline', 'mix-blend-mode': 'blend', 'viewbox': 'ratio'
  };

  // Attributes that aren't Kilopixel's but belong there: HTML's global ones, and what frameworks leave in the page
  // (Vue :r and @click, Alpine x-data, Angular _ngcontent-… and ng-…, htmx hx-…)
  const FOREIGN = new RegExp('^(id|class|style|hidden|slot|part|title|lang|dir|tabindex|role|inert|is|nonce|popover|draggable|' +
    'autofocus|accesskey|contenteditable|spellcheck|item(id|prop|ref|scope|type)|(data|aria|x|v|ng|hx)-.*|on[a-z]+|[^a-z].*|.*[:@.].*)$');

  // The built-in shapes: a custom shape may give an attribute of the same name another meaning, and may paint without
  // a fill
  const BUILT_IN = new Set([pxl.Circle, pxl.Ellipse, pxl.Rect, pxl.Line, pxl.Polyline, pxl.Text, pxl.Grid]);

  const isColor = (value) => value === 'none' || CSS.supports('color', value);
  const list = (words) => words.length > 8 ? `${words.slice(0, 8).join(', ')}, …` : words.join(', ');
  const short = (text, max) => {
    const line = text.replace(/\s+/g, ' ');
    return line.length > max ? line.slice(0, max - 1) + '…' : line;
  };

  // The word of the list that is one or two typing mistakes away (Levenshtein distance), or null. Short names are all
  // close to each other, so they get no guess.
  function closest(name, words) {
    if (name.length < 3) return null;
    let best = null, bestDistance = name.length < 5 ? 2 : 3;
    for (const word of words) {
      if (Math.abs(word.length - name.length) >= bestDistance) continue;
      let row = Array.from({ length: word.length + 1 }, (_, i) => i);
      for (let i = 1; i <= name.length; i++) {
        const next = [i];
        for (let k = 1; k <= word.length; k++) {
          next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (name[i - 1] === word[k - 1] ? 0 : 1));
        }
        row = next;
      }
      if (row[word.length] < bestDistance) {
        bestDistance = row[word.length];
        best = word;
      }
    }
    return best;
  }
  const didYouMean = (name, words) => {
    const word = closest(name, words);
    return word === null ? '' : ` Did you mean "${word}"?`;
  };

  // =========================================================================
  // The Rules
  // =========================================================================
  // Each gets the element and add(key, message): one key is reported once per element.

  // isEvaluated: whether the values of expressions are known (hasDrawn())
  function checkElement(el, isEvaluated, add) {
    const Class = customElements.get(el.localName);
    if (!Class) {
      const tags = ['pxl-stage', 'pxl-layer', 'pxl-group', 'pxl-var', ...pxl._shapeTags];
      add('element', `unknown element.${didYouMean(el.localName, tags) || ' Is the script that defines it loaded?'}`);
      return;
    }
    const misnamed = checkNames(el, Class, add);
    const unresolved = checkRefs(el, Class, add);
    if (!(el instanceof pxl.PxlNode)) return; // the stage
    if (el instanceof pxl.Layer && el.stage === null) add('stage', 'outside a stage, so nothing in it is drawn. Put it inside <pxl-stage>.');
    checkValues(el, Class, unresolved, isEvaluated, add);
    if (el instanceof pxl.Shape) checkVisible(el, misnamed, add);
  }

  // Unknown attributes; returns whether there are any
  function checkNames(el, Class, add) {
    const known = Class.observedAttributes;
    let found = false;
    for (const { name } of el.attributes) {
      if (known.includes(name) || FOREIGN.test(name)) continue;
      found = true;
      let hint;
      const other = OTHER_NAMES[name], joined = name.replace(/-/g, '');
      if (name.startsWith('pxl-on-')) {
        hint = pxl.HANDLER_EVENTS[name] ? ' Handlers work on shapes and groups.' : ` Handlers: ${Object.keys(pxl.HANDLER_EVENTS).join(', ')}.`;
      } else if (name === 'transform') {
        hint = ' Use x, y, rotate, zoom, scalex, scaley, skewx, skewy.';
      } else if (known.includes(other)) {
        hint = ` Use "${other}".`;
      } else if (known.includes(joined)) {
        hint = ` Use "${joined}".`;
      } else {
        hint = didYouMean(name, known.filter((word) => !word.startsWith('pxl-on-')));
      }
      add(name, `unknown attribute "${name}".${hint}`);
    }
    return found;
  }

  // The code of an attribute without its quoted strings: ref.a.b inside a string or a label is only text
  function codeOf(Class, name, value) {
    if (!value.includes('ref.')) return '';
    let code = value;
    if (Class.templateAttributes?.includes(name)) {
      code = '';
      for (let i = value.indexOf('${'); i >= 0; i = value.indexOf('${', i + 2)) {
        const end = pxl.findTemplateEnd(value, i + 2);
        if (end < 0) break;
        if (value[i - 1] !== '\\') code += value.slice(i + 2, end) + ' ';
        i = end;
      }
    }
    return pxl.splitStringLiterals(code).filter((part, i) => i % 2 === 0).join(' ');
  }

  // ref.<id>.<value> to an id or a value that doesn't exist; returns the attributes with such a ref. ref.<id> alone
  // and ref.<id>?.<value> are how an author asks whether an element exists.
  function checkRefs(el, Class, add) {
    const unresolved = new Set();
    for (const { name, value } of el.attributes) {
      for (const [, id, key] of codeOf(Class, name, value).matchAll(/\bref\.([\w$]+(?:-[\w$]+)*)\.([\w$]+)/g)) {
        const values = pxl.nodes[id];
        if (values !== undefined && !id.includes('-')) {
          if (key in values) continue;
          if (key === 't' && values.$node instanceof pxl.Stage) {
            if (name.startsWith('pxl-on-')) continue;
            add(`${name} ${id}.t`, `${name}: ref.${id}.t is for handlers. In an expression write t, the stage's time.`);
          } else add(`${name} ${id}.${key}`, `${name}: "${id}" has no value "${key}".${didYouMean(key, Object.keys(values))}`);
        } else if (id.includes('-')) {
          // ref.orbit-speed.value is a subtraction: orbit minus speed.value
          if (values === undefined) continue;
          add(`${name} ${id}`, `${name}: an id with a hyphen can't be used in ref. Rename "${id}", for example to "${id.replace(/-(\w)/g, (m, c) => c.toUpperCase())}".`);
        } else {
          add(`${name} ${id}`, `${name}: no element with id "${id}".${didYouMean(id, Object.keys(pxl.nodes))}`);
        }
        unresolved.add(name);
      }
      // A label that is or ends with a ref: text is a template, only ${…} is code
      if (Class.templateAttributes?.includes(name) && !value.includes('${') && /^\s*ref\.\w+\.\w+|\bref\.\w+\.\w+\s*$/.test(value)) {
        add(`${name} template`, `${name}: "${short(value, 40)}" is shown as written. Put the code in \${…}.`);
      }
    }
    return unresolved;
  }

  function checkValues(el, Class, unresolved, isEvaluated, add) {
    const { values } = el, { defaults } = Class;
    const isBuiltIn = BUILT_IN.has(Class);
    // Not known yet, or the missing ref is the cause
    const isOpen = (name) => unresolved.has(name) || (!isEvaluated && typeof el.expressions[name] === 'function');

    for (const name in defaults) {
      const value = values[name], source = el.getAttribute(name);
      if (isOpen(name)) continue;
      // arrowstart and arrowend also take 'auto'
      if (typeof defaults[name] === 'number' && !Number.isFinite(value) && !((name === 'arrowstart' || name === 'arrowend') && value === 'auto')) {
        if (el instanceof pxl.Variable) continue; // holds any value
        const unit = typeof value === 'string' && value.trim().match(/^(-?[\d.]+)\s*(px|deg|%|em|rem|pt)$/);
        let hint = '';
        if (unit) {
          hint = unit[2] === 'deg' ? ` Write ${unit[1]}: angles are in degrees.`
            : unit[2] === 'px' ? ` Write ${unit[1]}: lengths are in stage units.`
            : ' Lengths are in stage units: a stage is 1000 wide.';
        }
        add(name, source !== null && source !== String(value)
          ? `${name}: "${short(source, 60)}" gives ${show(value)}, not a number.${hint}`
          : `${name}: ${show(value)} is not a number.${hint}`);
      }
      // weight also takes any number, and a shape's blend the words of mask: both set the canvas's composite mode
      const words = pxl.KEYWORDS[name];
      if (words && (isBuiltIn || name === 'blend') && typeof value === 'string' && !words.includes(value) &&
          !(name === 'weight' && Number(value) > 0) &&
          !(name === 'blend' && el instanceof pxl.Shape && value !== 'none' && pxl.KEYWORDS.mask.includes(value))) {
        add(name, `${name}: "${short(value, 40)}" is not one of ${list(words)}.${didYouMean(value, words)}`);
      }
    }

    if (!(el instanceof pxl.Shape)) return;
    for (const name of ['fill', 'stroke', 'shadowcolor']) {
      const value = values[name];
      if (typeof value === 'string' && value !== '' && !isOpen(name)) {
        if (value.includes('var(')) add(name, `${name}: "${short(value, 40)}": the canvas can't read CSS variables.`);
        else if (!isColor(value)) add(name, `${name}: "${short(value, 40)}" is not a color.`);
      } else if (value?.isGradient && typeof el.expressions[name] !== 'function') {
        checkGradient(name, value, add);
      }
    }
    if (typeof values.linedash === 'string' && pxl.hasLineDash(values.linedash)) {
      add('linedash', `linedash: "${short(values.linedash, 40)}" is no pattern. Write a number or a list, for example [20, 10].`);
    }
    if (Class === pxl.Polyline && el.getAttribute('points') && el.points.length < 4) {
      add('points', 'points: fewer than 2 points. Write x,y pairs separated by semicolons: "0,0; 100,50".');
    }
    if (Class === pxl.Text && !el.hasAttribute('text') && values.text === '' && el.textContent.trim() !== '') {
      add('text', 'content inside the tag isn\'t drawn. Use the text attribute.');
    }
  }

  // Points are shares of the shape's box, radii are stage units: the two are easily mixed up
  function checkGradient(name, { type, x1, y1, x2, y2, angle, r0, r1, cx, cy }, add) {
    if (type === 'linear' && angle === undefined) {
      const points = [x1, y1, x2, y2];
      if (!points.every(Number.isFinite)) add(name, `${name}: linear() needs an angle or [x1, y1, x2, y2].`);
      else if (points.some((p) => p < -2 || p > 3)) add(name, `${name}: the points of linear() are shares of the shape's box, from 0 to 1.`);
    } else if (type === 'radial') {
      if (r1 > 0 && r1 < 2 && !(r0 > r1)) add(name, `${name}: the radius of radial() is in stage units, so ${r1} is tiny. Use for example 'right' to reach the edge.`);
    } else if (type === 'conic' && [cx, cy].some((p) => p < -1 || p > 2)) {
      add(name, `${name}: the center of conic() is a share of the shape's box, from 0 to 1.`);
    }
  }

  // Shapes that can never be seen. Only clear cases: a shape that stands still, with no id (others read it, or a
  // script changes it), and nothing hidden around it.
  function checkVisible(el, misnamed, add) {
    if (!el.parentLayer) {
      add('layer', 'outside a layer, so it is never drawn. Put it inside <pxl-layer>.');
      return;
    }
    if (el.stage === null || el.id || misnamed || !BUILT_IN.has(el.constructor) || el instanceof pxl.Grid) return;
    for (let node = el; node instanceof pxl.PxlNode; node = node.parentElement) {
      if (node.values.hidden || node.animatedAttributeKeys.length > 0 || node.reactiveAttributeKeys.length > 0) return;
    }
    const { fill, stroke, shadowcolor, filter } = el.values;
    if (!fill && !stroke) {
      add('paint', 'no fill and no stroke, so it is invisible.');
      return;
    }
    if (el instanceof pxl.Text || !el.hasBoxBeforeDraw()) return;
    const box = el.getHitBox();
    if (box.left === box.right && box.top === box.bottom) {
      if (!(el instanceof pxl.Polyline)) add('size', 'its size is 0, so it is invisible.');
      return;
    }
    // A layer with a transform may be moved by a script, like a map. A shadow or filter may reach into the stage.
    const layer = el.parentLayer.values;
    if (shadowcolor || filter !== 'none' || Object.keys(pxl.TRANSFORM_DEFAULTS).some((name) => layer[name] !== pxl.TRANSFORM_DEFAULTS[name])) return;
    const shape = el.getBoundingClientRect(), stage = el.stage.getBoundingClientRect();
    if (stage.width === 0 || stage.height === 0 || shape.width + shape.height === 0) return; // not laid out
    if (shape.right < stage.left || shape.left > stage.right || shape.bottom < stage.top || shape.top > stage.bottom) {
      const height = Math.round(1000 * stage.height / stage.width);
      add('outside', `outside the stage, which is 1000 × ${height} units.`);
    }
  }

  const show = (value) => typeof value === 'string' ? `"${short(value, 40)}"` : Array.isArray(value) ? 'a list' : String(value);

  // =========================================================================
  // When It Runs
  // =========================================================================
  // Elements that were added or changed wait in a queue, which is worked off in slices. Each is kept with the engine's
  // count of changes at that time, which tells when its expressions have their values.

  const queue = new Map();
  const undrawn = new Map();      // checked except for the values of their expressions: their stage hasn't drawn since
  const reported = new WeakMap(); // element → keys
  const printed = new Set();      // messages: a list of 500 equal elements needs one
  const observed = new WeakSet(); // documents and shadow roots
  let timer = 0;
  let lastPass = -Infinity;

  // Whether the stage has evaluated its expressions since the element was added or changed. An expression may read
  // elements that come later in the page, so until the first frame it can give undefined. A stage out of view or in a
  // hidden tab draws no frames.
  function hasDrawn(el, change) {
    return el.stage === null || el.stage.scheduler._checkedCounter >= change;
  }

  // The start of the tag for an element without an id, so that it can be found in the page's source
  function describe(el) {
    return el.id ? pxl.describe(el) : short(`<${[el.localName, ...Array.from(el.attributes, (a) => `${a.name}="${a.value}"`)].join(' ')}>`, 120);
  }

  function report(el, key, message) {
    let keys = reported.get(el);
    if (!keys) reported.set(el, keys = new Set());
    if (keys.has(key)) return;
    keys.add(key);
    const line = `[pxl check] ${describe(el)} ${message}`;
    if (printed.size >= MAX_MESSAGES || printed.has(line)) return;
    printed.add(line);
    console.warn(line);
    if (printed.size === MAX_MESSAGES) console.warn(`[pxl check] ${MAX_MESSAGES} messages so far; later ones aren't shown.`);
  }

  function pass() {
    timer = 0;
    if (document.readyState !== 'complete') return; // the load event starts the next one
    const start = performance.now();
    for (const [el, change] of queue) {
      queue.delete(el);
      if (el.isConnected) {
        const isEvaluated = !(el instanceof pxl.PxlNode) || hasDrawn(el, change);
        checkElement(el, isEvaluated, (key, message) => report(el, key, message));
        if (!isEvaluated && el.animatedAttributeKeys.length + el.reactiveAttributeKeys.length > 0) undrawn.set(el, change);
      }
      if (performance.now() - start > SLICE) break;
    }
    if (queue.size > 0) timer = setTimeout(pass, SLICE * 4);
    else lastPass = performance.now();
  }

  function schedule() {
    if (timer === 0 && queue.size > 0) timer = setTimeout(pass, Math.max(SETTLE, lastPass + INTERVAL - performance.now()));
  }

  function enqueue(node) {
    if (node.localName?.startsWith('pxl-')) queue.set(node, pxl._changeCounter);
    if (node.querySelectorAll) for (const el of node.querySelectorAll('*')) if (el.localName.startsWith('pxl-')) queue.set(el, pxl._changeCounter);
  }

  const observer = new MutationObserver((records) => {
    for (const { type, target, addedNodes } of records) {
      if (type === 'childList') addedNodes.forEach(enqueue);
      else if (target.localName.startsWith('pxl-')) queue.set(target, pxl._changeCounter);
    }
    schedule();
  });

  function observe(root) {
    if (observed.has(root)) return;
    observed.add(root);
    observer.observe(root, { childList: true, subtree: true, attributes: true });
    enqueue(root);
    schedule();
  }

  observe(document);
  window.addEventListener('load', schedule);
  setInterval(() => {
    // Stages inside shadow roots: the document's observer doesn't see them
    for (const stage of pxl.stages) observe(stage.getRootNode());
    for (const [el, change] of undrawn) {
      if (el.isConnected && !hasDrawn(el, change)) continue;
      undrawn.delete(el);
      if (!queue.has(el)) queue.set(el, change);
    }
    schedule();
  }, INTERVAL);
})();
