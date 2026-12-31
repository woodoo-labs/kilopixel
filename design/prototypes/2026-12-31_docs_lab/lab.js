// Docs lab: the live markup of an example is its only source. The code view, the values to drag, the ranges, the
// copy button and the notes are made from it, so an example has no ids, no labels and no wiring of its own.
const RANGES = { // min, max, step: once for the whole site
  x: [0, 1000, 10], y: [0, 600, 10], x1: [0, 1000, 10], y1: [0, 600, 10], x2: [0, 1000, 10], y2: [0, 600, 10], points: [0, 1000, 10],
  dx: [-400, 400, 10], dy: [-400, 400, 10], w: [20, 900, 10], h: [20, 560, 10], r: [0, 280, 5], ir: [0, 270, 5], rx: [10, 480, 10], ry: [10, 280, 10],
  start: [-360, 360, 5], end: [-360, 360, 5], sweep: [-360, 360, 5], rotate: [-180, 180, 5], skewx: [-60, 60, 5], skewy: [-60, 60, 5],
  zoom: [0.2, 3, 0.1], scalex: [-2, 2, 0.1], scaley: [-2, 2, 0.1], alpha: [0, 1, 0.05], smooth: [0, 2, 0.1], strokewidth: [0, 60, 1], miterlimit: [1, 20, 1],
  linedash: [0, 100, 2], dashoffset: [-200, 200, 5], arrowstart: [0, 120, 5], arrowend: [0, 120, 5], size: [16, 300, 2], letterspacing: [-10, 60, 1],
  shadowblur: [0, 100, 5], shadowx: [-80, 80, 5], shadowy: [-80, 80, 5], step: [20, 200, 10]
};
const INSIDE = [ // a number inside an expression: the text before it says what it is
  [/(linear|conic)\(\[?$/, [-360, 360, 5]], [/hsla?\($/, [0, 360, 5]], [/hsla?\([^,]+,(\s*\d+,)?\s*$/, [0, 100, 5]], [/radial\((\[)?$/, [0, 600, 10]], [/(linear|radial|conic)\(.*/, [0, 1, 0.05]],
  [/(loop|yoyo|wave|bounce|strobe|glide|pulse|glitch|tween)\($/, [0.2, 10, 0.1]], [/(follow|spring|ease)\([^,]+,\s*$/, [0, 3, 0.1]], [/spring\([^,]+,[^,]+,\s*$/, [0, 0.9, 0.05]], [/tween\([^,]+,[^,]+,\s*$/, [0, 3, 0.1]],
  [/(blur)\($/, [0, 60, 1]], [/(brightness|contrast|saturate)\($/, [0, 300, 10]], [/(grayscale|sepia|invert|opacity)\($/, [0, 100, 5]], [/hueRotate\($/, [0, 360, 5]], [/\bt \* $/, [-360, 360, 5]]
];
const ONOFF = ['true', 'false'];
const WORDS = {
  pie: ONOFF, closed: ONOFF, anticlockwise: ONOFF, visible: ONOFF, linecap: ['butt', 'round', 'square'], linejoin: ['miter', 'round', 'bevel'], arrowstyle: ['filled', 'line'],
  smoothstyle: ['centripetal', 'natural'], align: ['left', 'center', 'right'], baseline: ['top', 'middle', 'alphabetic', 'bottom'],
  anchor: ['center', 'top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'], mask: ['destination-in', 'destination-out', 'source-atop'],
  blend: ['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'lighter']
};
const PAIRS = { y: 'x', y1: 'x1', y2: 'x2', dy: 'dx', h: 'w', ry: 'rx', iry: 'irx', scaley: 'scalex', skewy: 'skewx', shadowy: 'shadowx', stroke: 'fill' }; // on one line, if there is room
const TOKEN = /(?<![\w#.])-?\d+(?:\.\d+)?(?![\w.])|#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/gi; // numbers and hex colors, but not the digits in names
const WIDTH = 54;

const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const clamp = (v, [min, max]) => Math.max(min, Math.min(max, v));
const tidy = (v) => String(+v.toFixed(3));

// --- One value of an attribute: its n-th number or color ---
const getValue = (el, name, n) => (el.getAttribute(name) ?? '').match(TOKEN)?.[n];
const setValue = (el, name, n, value) => { let i = 0; setAttribute(el, name, el.getAttribute(name).replace(TOKEN, (old) => (i++ === n ? value : old))); };
const setAttribute = (el, name, value) => { el.setAttribute(name, value); el.dispatchEvent(new CustomEvent('lab-change')); };

// --- Markup → lines of parts: { text, kind } or { el, name } for an attribute ---
const isPrinted = (node) => (node.nodeType === 8 && !node.nextElementSibling?.classList.contains('helper')) || (node.nodeType === 1 && node.localName.startsWith('pxl-') && !node.classList.contains('helper'));
const printedAttributes = (el, source) => [...el.attributes].map((a) => a.name).filter((name) => !/^(data-|class|style|title|role|aria-)/.test(name) && (name !== 'id' || new RegExp(`ref\\.${el.id}\\b`).test(source)));

function printNode(node, indent, source, isSpread) {
  const pad = '  '.repeat(indent);
  if (node.nodeType === 8) return [[{ text: `${pad}<!-- ${node.data.trim()} -->`, kind: 'comment' }]];
  const names = printedAttributes(node, source), kids = [...node.childNodes].filter(isPrinted), close = `</${node.localName}>`;
  const length = (list) => list.reduce((sum, name) => sum + name.length + (node.getAttribute(name) ?? '').length + 4, 0);
  const lines = [[{ text: `${pad}<${node.localName}`, kind: 'tag' }]];
  const isShort = !isSpread && pad.length + node.localName.length + length(names) + 2 + (kids.length ? 0 : close.length) <= WIDTH;
  let row = []; const rows = [row];
  for (const name of names) {
    const isFirst = isSpread && rows.length === 1 && (row.length === 0 || (PAIRS[name] && row.includes(PAIRS[name])) || row.at(-1) === 'id');
    const isRoom = pad.length + 2 + (rows.length === 1 ? node.localName.length : 0) + length([...row, name]) <= WIDTH, isPair = isRoom && (!isSpread || row.includes(PAIRS[name])) || row.length === 0;
    if (!isShort && !isFirst && !isPair) rows.push(row = []);
    row.push(name);
  }
  rows.forEach((list, i) => {
    if (i > 0) lines.push([{ text: pad + '  ', kind: 'space' }]);
    list.forEach((name, k) => { if (i === 0 || k > 0) lines.at(-1).push({ text: ' ', kind: 'space' }); lines.at(-1).push({ el: node, name }); });
  });
  lines.at(-1).push({ text: kids.length ? '>' : `>${close}`, kind: 'tag' });
  if (kids.length) { for (const kid of kids) lines.push(...printNode(kid, indent + 1, source)); lines.push([{ text: pad + close, kind: 'tag' }]); }
  return lines;
}
const toText = (lines) => lines.map((line) => line.map((part) => part.text ?? `${part.name}="${part.el.getAttribute(part.name)}"`).join('')).join('\n');

// --- An example: a stage and the code made from it ---
class Example {
  constructor(root) {
    this.root = root; this.stage = root.querySelector('pxl-stage');
    this.notes = new Map([...root.querySelectorAll('.notes dt')].flatMap((dt) => dt.textContent.split(/\s*,\s*/).map((name) => [name, dt.nextElementSibling])));
    root.querySelector('.notes')?.remove();
    this.code = make('div', { className: 'code' }); this.copy = make('button', { className: 'copy', type: 'button', textContent: 'Copy' });
    this.copy.onclick = async () => { await navigator.clipboard.writeText(this.text()); this.copy.textContent = 'Copied'; setTimeout(() => { this.copy.textContent = 'Copy'; }, 1200); };
    this.side = make('div', { className: 'side' }, this.code, this.copy); (root.querySelector('.picture') ?? this.stage).after(this.side);
    this.render(); this.addHandles(); root.example = this;
  }

  nodes() { return [...this.stage.querySelectorAll(':scope > pxl-layer:not(.helper)')].flatMap((layer) => [...layer.childNodes].filter(isPrinted)); }

  // The whole scene, so a copy works when it is pasted
  text() { return toText(printNode(this.stage, 0, this.source())); }
  source() { return this.nodes().map((node) => node.outerHTML ?? '').join(''); } // ids are printed only if this reads them

  render() {
    this.controller?.abort(); this.controller = new AbortController(); this.tokens = [];
    const source = this.source();
    this.code.replaceChildren(...this.nodes().flatMap((node) => printNode(node, 0, source, this.notes.size > 0)).map((line) => this.renderLine(line)));
  }

  renderLine(line) {
    const code = make('code'), row = make('div', { className: 'line' }, code);
    for (const part of line) code.append(part.el ? this.renderAttribute(part.el, part.name) : make('span', { className: part.kind, textContent: part.text }));
    const note = line.map((part) => part.name && this.notes.get(part.name)).find(Boolean);
    if (this.notes.size) row.append(make('span', { className: 'note', innerHTML: note?.innerHTML ?? '' }));
    return row;
  }

  renderAttribute(el, name) {
    const value = el.getAttribute(name), box = make('span', { className: 'string' }), span = make('span', { className: 'attribute' }, make('span', { className: 'name', textContent: name }));
    span.dataset.name = name; if (value.length < 20) span.style.whiteSpace = 'nowrap';
    const signal = this.controller.signal; // the listeners of an old code view end with it
    const show = (n) => this.explain(name, n), hide = () => { if (!this.isDragging) this.explain(null); };
    span.addEventListener('pointerenter', () => { if (!this.isDragging) show(); }, { signal }); span.addEventListener('pointerleave', hide, { signal });
    span.addEventListener('focusin', () => show(), { signal }); span.addEventListener('focusout', hide, { signal });
    if (value !== '') {
      span.append('=', make('span', { className: 'string', textContent: '"' }), box, make('span', { className: 'string', textContent: '"' }));
      if (WORDS[name]?.includes(value)) box.append(this.word(el, name, signal));
      else { let end = 0, n = 0; for (const match of value.matchAll(TOKEN)) { box.append(value.slice(end, match.index), this.token(el, name, n++, match, value, signal)); end = match.index + match[0].length; } box.append(value.slice(end)); }
    }
    return span;
  }

  // A number to drag (arrow keys work too), or a color with the browser's color picker
  token(el, name, n, match, value, signal) {
    if (match[0][0] === '#') {
      const input = make('input', { type: 'color', value: match[0].slice(0, 7), ariaLabel: `${name}, color` }), text = document.createTextNode(match[0]);
      input.addEventListener('input', () => { const color = input.value + getValue(el, name, n).slice(7); setValue(el, name, n, color); text.data = color; }, { signal });
      return make('label', { className: 'color' }, input, text);
    }
    const range = this.rangeOf(el, name, n, match, value); if (!range) return match[0];
    const span = make('span', { className: 'value', textContent: match[0], tabIndex: 0, role: 'slider', ariaLabel: name, ariaValueMin: range[0], ariaValueMax: range[1], ariaValueNow: match[0] });
    const key = `${name}#${n}`, step = range[2]; span.dataset.key = key; this.tokens.push(span);
    const set = (v) => setValue(el, name, n, tidy(clamp(Math.round(v / step) * step, range)));
    el.addEventListener('lab-change', () => { const now = getValue(el, name, n); if (now !== undefined && now !== span.textContent) { span.textContent = now; span.ariaValueNow = now; } }, { signal });
    span.addEventListener('pointerenter', () => { if (!this.isDragging) this.explain(name, n); }, { signal });
    span.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); span.focus({ preventScroll: true }); span.setPointerCapture(e.pointerId); this.isDragging = true; span.classList.add('dragging'); this.explain(name, n);
      const from = +getValue(el, name, n), x = e.clientX, pixels = Math.max(2, Math.min(12, 260 / ((range[1] - range[0]) / step)));
      const move = (m) => set(from + Math.round((m.clientX - x) / pixels) * step);
      span.addEventListener('pointermove', move);
      const stop = () => { span.removeEventListener('pointermove', move); this.isDragging = false; span.classList.remove('dragging'); if (!span.matches(':hover')) this.explain(null); };
      span.addEventListener('lostpointercapture', stop, { once: true });
    }, { signal });
    span.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key], to = { Home: range[0], End: range[1] }[e.key];
      if (by === undefined && to === undefined) return;
      e.preventDefault(); set(to ?? +getValue(el, name, n) + by * step);
    }, { signal });
    return span;
  }

  // data-range="r 50 200 10; rotate#0 0 90 1" on an element wins over the table; a number the table doesn't know stays text
  rangeOf(el, name, n, match, value) {
    const own = el.dataset.range?.split(';').map((s) => s.trim().split(/\s+/)).find(([key]) => key === name || key === `${name}#${n}`);
    const isPlain = value === match[0] || name === 'points' || name === 'linedash';
    let range = own ? own.slice(1).map(Number) : isPlain ? RANGES[name] : INSIDE.find(([before]) => before.test(value.slice(0, match.index)))?.[1];
    if (!range || range.some(Number.isNaN)) return null;
    if (!own && (name === 'y' || name === 'y1' || name === 'y2' || (name === 'points' && n % 2))) range = [0, Math.round(1000 / this.ratio()), range[2]];
    return [Math.min(range[0], +match[0]), Math.max(range[1], +match[0]), range[2]];
  }
  ratio() { const [w, h = 1] = (this.stage.getAttribute('ratio') ?? '16/9').split('/').map(Number); return w / h; }

  // Two words switch with a click, more are a list
  word(el, name, signal) {
    const words = WORDS[name], now = el.getAttribute(name);
    if (words.length === 2) {
      const button = make('button', { type: 'button', className: 'value word', textContent: now, ariaLabel: `${name}: ${now}` });
      button.addEventListener('click', () => { const next = words[+(button.textContent === words[0])]; setAttribute(el, name, next); button.textContent = next; button.ariaLabel = `${name}: ${next}`; }, { signal });
      return button;
    }
    const select = make('select', { className: 'value word', ariaLabel: name }, ...words.map((word) => make('option', { textContent: word })));
    const fit = () => { select.style.width = `calc(${select.value.length}ch + 1.1em)`; };
    select.value = now; fit(); select.addEventListener('change', () => { setAttribute(el, name, select.value); fit(); }, { signal });
    return select;
  }

  // Shows what an attribute means: the helpers with data-explains="r", the note, the handles of a coordinate
  explain(name, n) {
    for (const helper of this.stage.querySelectorAll('[data-explains]')) helper.setAttribute('visible', name !== null && helper.dataset.explains.split(' ').includes(name));
    for (const handle of this.stage.querySelectorAll('.handle')) handle.toggleAttribute('data-lit', n !== undefined && handle.dataset.moves.split(' ').includes(`${name}#${n}`));
    for (const dot of this.stage.querySelectorAll('.handle .dot')) dot.setAttribute('r', dot.parentNode.hasAttribute('data-lit') ? 22 : 14);
  }

  // --- Handles: dots on the stage that write into the code ---
  // <pxl-polyline data-handles> gets one per point. Others are written in the page: data-moves="fill#0 fill#1" with
  // data-box="left top width height" for values from 0 to 1.
  addHandles() {
    const target = this.stage.querySelector('[data-handles]'); if (!target) return;
    this.target = target; this.layer = make('pxl-layer', { className: 'helper' }); this.stage.append(this.layer);
    this.stage.addEventListener('touchstart', (e) => { if (this.isDragging) e.preventDefault(); }, { passive: false }); // the page scrolls, except from a handle
    this.placeHandles(); target.addEventListener('lab-change', () => this.placeHandles());
  }

  placeHandles() {
    const { target, layer } = this, box = target.dataset.box?.split(' ').map(Number) ?? [0, 0, 1, 1], name = target.dataset.handles || 'points';
    const count = target.dataset.count ? +target.dataset.count : (target.getAttribute(name).match(TOKEN)?.length ?? 0) >> 1;
    while (layer.children.length > count) layer.lastElementChild.remove();
    while (layer.children.length < count) layer.append(this.createHandle(layer.children.length, name, box));
    [...layer.children].forEach((handle, i) => { handle.setAttribute('x', box[0] + getValue(target, name, i * 2) * box[2]); handle.setAttribute('y', box[1] + getValue(target, name, i * 2 + 1) * box[3]); });
  }

  createHandle(i, name, box) {
    const handle = make('pxl-group', { className: 'handle' }); handle.dataset.moves = `${name}#${i * 2} ${name}#${i * 2 + 1}`; handle.style.cursor = 'grab';
    handle.innerHTML = '<pxl-circle r="48" fill="#fff" alpha="0"></pxl-circle><pxl-circle class="dot" r="14" fill="#fff" stroke="#ec4899" strokewidth="5"></pxl-circle>'; // the large one is for fingers
    const light = (on) => this.tokens.forEach((token) => token.classList.toggle('lit', on && handle.dataset.moves.split(' ').includes(token.dataset.key)));
    handle.addEventListener('pointerenter', () => light(true)); handle.addEventListener('pointerleave', () => { if (!this.isDragging) light(false); });
    handle.addEventListener('pointerdown', (e) => {
      const dot = handle.firstElementChild; dot.setPointerCapture(e.pointerId); this.isDragging = true; light(true);
      const at = (m) => { const r = this.stage.getBoundingClientRect(); return [(m.clientX - r.left) / r.width * 1000, (m.clientY - r.top) / r.width * 1000]; };
      const grab = at(e), offset = [handle.x - grab[0], handle.y - grab[1]], step = box[2] === 1 ? 10 : 0.05;
      const move = (m) => at(m).forEach((v, k) => { const value = (v + offset[k] - box[k]) / box[k + 2], max = box[2] === 1 ? (k ? 1000 / this.ratio() : 1000) : 1; setValue(this.target, name, i * 2 + k, tidy(clamp(Math.round(value / step) * step, [0, max]))); });
      const stop = () => { dot.removeEventListener('pointermove', move); this.isDragging = false; light(false); };
      dot.addEventListener('pointermove', move); dot.addEventListener('lostpointercapture', stop, { once: true });
    });
    return handle;
  }
}

// --- Looks: small pictures of what one element can be. A click puts one into the example ---
function addLooks(template) {
  const example = document.querySelector(template.dataset.for).example, shape = example.nodes().find((node) => node.nodeType === 1), list = make('div', { className: 'looks' });
  const caption = example.root.querySelector('.caption');
  [...template.content.children].forEach((look, i) => {
    const copy = look.cloneNode(); copy.setAttribute('x', 0); copy.setAttribute('y', 0);
    const stage = make('pxl-stage'); stage.setAttribute('ratio', '1'); stage.setAttribute('aria-hidden', 'true');
    const layer = make('pxl-layer', {}, copy); for (const [k, v] of Object.entries({ x: 500, y: 500, zoom: template.dataset.zoom ?? 2 })) layer.setAttribute(k, v);
    stage.append(layer);
    const button = make('button', { type: 'button', ariaPressed: String(i === 0) }, stage, make('span', { textContent: look.title }));
    button.onclick = () => { list.querySelectorAll('button').forEach((b) => { b.ariaPressed = String(b === button); }); caption.innerHTML = look.dataset.says; morph(shape, look, template.dataset.keep); example.render(); };
    if (i === 0) caption.innerHTML = look.dataset.says;
    list.append(button);
  });
  template.replaceWith(list);
}

// The numbers run from the old look to the new one: it is one element, only its attributes change
function morph(shape, look, keep) {
  const skip = (name) => /^(title|data-|x$|y$|id$)/.test(name) || keep === name, names = new Set([...shape.attributes, ...look.attributes].map((a) => a.name).filter((name) => !skip(name))), moves = [];
  const at = (el, name) => { const v = el.getAttribute(name) ?? shape.constructor.defaults[name] ?? (name === 'sweep' ? 360 : ''); return v === '' || typeof v === 'boolean' ? NaN : +v; };
  for (const name of names) { const from = at(shape, name), to = at(look, name); if (from !== to && !Number.isNaN(from + to)) moves.push([name, from, to]); }
  for (const name of names) shape.removeAttribute(name); // all of them first, so the code lists them in the order of the look
  for (const { name, value } of look.attributes) if (names.has(name)) shape.setAttribute(name, value);
  const begin = performance.now(), end = () => moves.forEach(([name, , to]) => { shape[name] = look.hasAttribute(name) ? to : shape.constructor.defaults[name]; }); // the same text again would change nothing
  const id = shape.morph = Symbol(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const frame = (now) => {
    if (shape.morph !== id) return; const p = Math.min(1, (now - begin) / 350), q = 1 - (1 - p) ** 3;
    if (p === 1) return end(); for (const [name, from, to] of moves) shape[name] = from + (to - from) * q; requestAnimationFrame(frame);
  };
  const stop = () => { shape.morph = null; }; shape.addEventListener('lab-change', stop, { once: true }); requestAnimationFrame(frame);
}

// --- Strips: one attribute, several values, side by side. <div class="strip" data-attr="sweep" data-values="90 | 180"> ---
function addStrip(strip) {
  const source = strip.querySelector('template').content;
  for (const value of strip.dataset.values.split('|').map((v) => v.trim())) {
    const { attr, before = '', after = '' } = strip.dataset, attributes = value.includes('="') ? value : `${attr}="${before}${value}${after}"`, stage = make('pxl-stage'), copy = source.cloneNode(true);
    stage.setAttribute('ratio', strip.dataset.ratio ?? '1'); stage.setAttribute('role', 'img'); stage.setAttribute('aria-label', attributes);
    for (const { name, value: v } of make('div', { innerHTML: `<i ${attributes}></i>` }).firstChild.attributes) (copy.querySelector('.main') ?? copy.querySelector('pxl-layer > *')).setAttribute(name, v);
    stage.append(copy); strip.append(make('figure', {}, stage, make('figcaption', {}, make('code', { textContent: before ? value : attributes }))));
  }
}

// --- Tiles: many small scenes. The code under a picture opens it as an example ---
function addTiles(template) {
  const list = make('div', { className: 'tiles' });
  for (const item of template.content.children) {
    const isGroup = item.localName === 'div', holder = make('div', { className: 'picture' }), show = item.dataset.show;
    const build = () => {
      const stage = make('pxl-stage'), layer = make('pxl-layer'), copy = item.cloneNode(true); stage.setAttribute('ratio', '1'); if (item.dataset.stage) stage.id = item.dataset.stage;
      layer.append(...(isGroup ? copy.childNodes : [copy])); stage.append(layer); holder.replaceChildren(stage);
    };
    build();
    const owner = show && [item, ...item.querySelectorAll('*')].find((el) => el.hasAttribute(show));
    const code = item.dataset.code ?? (owner ? `${show}="${owner.getAttribute(show)}"` : `<${item.localName}>`);
    const open = make('button', { type: 'button' }, make('strong', { textContent: item.title }), make('code', { textContent: code }));
    const figure = make('figure', {}, holder, open); figure.dataset.find = `${item.title} ${item.outerHTML}`.toLowerCase();
    open.onclick = () => {
      const root = make('section', { className: 'example' }, holder), close = make('button', { type: 'button', className: 'close', ariaLabel: 'Close', textContent: '×' });
      const dialog = make('dialog', {}, close, make('h2', { textContent: item.title }), root); document.body.append(dialog); new Example(root);
      close.onclick = () => dialog.close(); dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
      dialog.onclose = () => { figure.prepend(holder); build(); dialog.remove(); }; dialog.showModal(); // the picture itself moves, so ids stay unique
    };
    list.append(figure);
  }
  template.replaceWith(list);
}

// --- A value in a sentence: <span data-value="seconds 0.5 6 0.1"> drags <pxl-var id="seconds"> ---
function addValue(span) {
  const [id, ...range] = span.dataset.value.split(' '), el = document.getElementById(id), now = el.getAttribute('value');
  span.replaceWith(Example.prototype.token.call({ tokens: [], explain() {}, rangeOf: () => range.map(Number) }, el, 'value', 0, [now], now, new AbortController().signal));
}

customElements.define('lab-bar', class extends HTMLElement {
  connectedCallback() {
    const pages = [['index.html', 'Docs Lab'], ['circle.html', 'Circle'], ['circle_strips.html', 'Circle, Still'], ['polyline.html', 'Polyline'], ['linear.html', 'Linear Gradient'], ['motion.html', 'Motion'], ['glance.html', 'At a Glance']];
    this.innerHTML = `<nav>${pages.map(([url, name]) => `<a href="${url}"${location.pathname.endsWith(url) ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`;
  }
});

// Scrolling a phone from a value in the code: vertical moves belong to the page (touch-action: pan-y in lab.css)
customElements.whenDefined('pxl-circle').then(() => {
  document.querySelectorAll('.example').forEach((root) => new Example(root));
  document.querySelectorAll('template.looks').forEach(addLooks);
  document.querySelectorAll('.strip').forEach(addStrip);
  document.querySelectorAll('template.tiles').forEach(addTiles);
  document.querySelectorAll('[data-value]').forEach(addValue);
  document.dispatchEvent(new Event('lab-ready'));
});
