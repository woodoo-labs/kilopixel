// Prototype: a scene as text, with the mistakes the engine accepts silently. Uses engine internals.
// window.STRICT_GEOMETRY = true: "size 0" and "outside the stage" also for shapes that move (the first version of the rules).
window.describeScene = function(root) {
  const lines = [], GLOBAL = /^(id|class|style|hidden|slot|title|lang|dir|tabindex|role|inert|data-.*|aria-.*|on.*)$/;
  const KEYWORDS = { align: ['start', 'center', 'end', 'left', 'right'], anchor: Object.keys(pxl.anchorX), linecap: ['butt', 'round', 'square'],
    baseline: ['alphabetic', 'top', 'middle', 'bottom', 'hanging', 'ideographic'] };
  for (const el of root.querySelectorAll('*')) {
    const tag = el.localName, notes = [];
    if (!tag.startsWith('pxl-')) continue;
    const Class = customElements.get(tag);
    if (!Class) { lines.push(`${tag}  ! unknown element`); continue; }
    const v = el.values, d = Class.defaults || {};
    for (const { name, value } of el.attributes) {
      if (!Class.observedAttributes.includes(name) && !GLOBAL.test(name)) notes.push(`unknown attribute ${name}`);
      for (const [, id, key] of value.matchAll(/\bref\.([\w$]+)(?:\.([\w$]+))?/g)) {
        if (!pxl.nodes[id]) notes.push(`${name}: no element with id "${id}"`);
        else if (key && !(key in pxl.nodes[id])) notes.push(`${name}: ${id} has no value "${key}"`);
      }
      if (name === 'text' && !value.includes('${') && /\bref\.\w+\.\w+/.test(value)) notes.push('text: ref without ${…} is shown as words');
    }
    let where = '', still = true;
    for (let n = el; n instanceof pxl.PxlNode; n = n.parentElement) if (n.animatedAttributeKeys.length || n.reactiveAttributeKeys.length) still = false;
    const judged = still || window.STRICT_GEOMETRY;
    if (el instanceof pxl.Shape) {
      if (!el.parentLayer) notes.push('outside a layer: never drawn');
      if (!v.fill && !v.stroke) notes.push('no fill and no stroke: invisible');
      for (const k in d) {
        if (typeof d[k] === 'number' && k !== 'arrowstart' && k !== 'arrowend' && !Number.isFinite(v[k])) notes.push(`${k} is ${JSON.stringify(v[k])}, not a number`);
        if (KEYWORDS[k] && !KEYWORDS[k].includes(v[k])) notes.push(`${k}="${v[k]}" is not one of ${KEYWORDS[k].slice(0, 6).join(', ')}`);
      }
      for (const k of ['fill', 'stroke']) if (typeof v[k] === 'string' && v[k] !== 'none' && !CSS.supports('color', v[k])) notes.push(`${k}="${v[k]}" is not a color`);
      if (typeof v.linedash === 'string' && !/^(none|\d+)$/.test(v.linedash)) notes.push(`linedash "${v.linedash}" is no pattern, write [${v.linedash}]`);
      if (tag === 'pxl-text' && !v.text) notes.push('no text' + (el.textContent.trim() ? ' (content inside the tag is ignored: use the text attribute)' : ''));
      if (tag === 'pxl-polyline' && el.getAttribute('points') && el.points.length < 4) notes.push('fewer than 2 points: separate points with ;');
      if (el.parentLayer && el.hasOwnProperty('boundingBox')) {
        const b = el.getHitBox(), m = el.getGlobalMatrix(), X = [], Y = [];
        for (const [x, y] of [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]]) { X.push(m[0] * x + m[2] * y + m[4]); Y.push(m[1] * x + m[3] * y + m[5]); }
        const [l, r, t, o] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)].map(Math.round);
        where = `  box ${l},${t} to ${r},${o}`;
        if (l === r && t === o) { if (judged) notes.push('size 0'); }
        else if (judged && (r < 0 || o < 0 || l > 1000 || t > el.stage.values.height)) notes.push('outside the stage');
      }
    }
    lines.push(`${tag}${el.id ? '#' + el.id : ''}${where}${notes.length ? '  ! ' + [...new Set(notes)].join('; ') : ''}`);
  }
  return lines.join('\n');
};
