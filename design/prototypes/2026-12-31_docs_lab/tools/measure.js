// Measures consistency over all docs pages: control labels and ranges per attribute, start values, headings, layout of examples.
const fs = require('fs'); const path = require('path');
const { parse, text, md, all, cls } = require('./html.js');
const DOCS = path.resolve(__dirname, '../../../../docs');
const sq = (s) => s.replace(/\s+/g, ' ').trim();
const pages = fs.readdirSync(DOCS).filter((f) => f.endsWith('.html'));
const labels = {}, ranges = {}, bad = [], stats = [];
for (const f of pages) {
  const src = fs.readFileSync(path.join(DOCS, f), 'utf8'); const root = parse(src);
  const byId = {}; all(root, (n) => n.attrs.id).forEach((n) => { byId[n.attrs.id] = n; });
  const P = f.replace('.html', '');
  let ctl = 0, tabs = 0, wired = 0;
  for (const g of all(root, (n) => cls(n, 'control-group'))) {
    const lab = all(g, (k) => k.tag === 'label')[0]; const spans = lab ? lab.kids.filter((k) => typeof k !== 'string' && k.tag === 'span') : [];
    const name = lab ? sq(spans.length ? text(spans[0]) : text(lab)) : ''; const val = spans[1] ? sq(text(spans[1])) : null;
    for (const c of all(g, (k) => k.tag === 'input' || k.tag === 'select' || cls(k, 'toggle-group'))) {
      ctl++;
      const js = c.attrs.oninput || c.attrs.onchange || all(c, (k) => cls(k, 'toggle-btn')).map((k) => k.attrs.onclick || '').join(';');
      wired += (js.match(/getElementById/g) || []).length;
      const sets = [...js.matchAll(/getElementById\(['"](\w+)['"]\)\.setAttribute\(['"]([\w-]+)['"]/g)];
      const attr = sets[0] ? sets[0][2] : '?'; const el = sets[0] && byId[sets[0][1]]; const key = attr === 'value' ? '(var)' : attr;
      ((labels[key] ||= {})[name] ||= new Set()).add(P);
      if (c.tag === 'input' && key !== '(var)') { const r = `${c.attrs.min}..${c.attrs.max}/${c.attrs.step}`; ((ranges[key] ||= {})[r] ||= new Set()).add(P); }
      if (c.tag === 'input' && el) {
        const live = el.attrs[attr]; if (live !== undefined && live !== c.attrs.value && +live !== +c.attrs.value) bad.push(`${f}:${c.line} slider "${name}" starts at ${c.attrs.value}, live ${attr}="${live}"`);
        const code = /getElementById\(['"](\w+Code)['"]\)/.exec(js); if (code && byId[code[1]] && sq(text(byId[code[1]])) !== c.attrs.value && +text(byId[code[1]]) !== +c.attrs.value) bad.push(`${f}:${c.line} "${name}" slider ${c.attrs.value}, code mark ${sq(text(byId[code[1]]))}`);
        const n = val && parseFloat(val); if (val && !Number.isNaN(n) && n !== +c.attrs.value) bad.push(`${f}:${c.line} "${name}" slider ${c.attrs.value}, readout ${val}`);
        const [mn, mx, st] = [c.attrs.min, c.attrs.max, c.attrs.step].map(Number); const k = (+c.attrs.value - mn) / st; if (Math.abs(k - Math.round(k)) > 1e-6) bad.push(`${f}:${c.line} "${name}" start value ${c.attrs.value} is off its step grid`);
      }
    }
  }
  tabs = all(root, (n) => cls(n, 'demo-tabs')).reduce((a, n) => a + all(n, (k) => k.tag === 'button').length, 0);
  const stages = all(root, (n) => n.tag === 'pxl-stage');
  stats.push({ page: P, lines: src.split('\n').length, kb: Math.round(src.length / 1024), h2: all(root, (n) => n.tag === 'h2').length, h3: all(root, (n) => n.tag === 'h3' && !cls(n, 'demo-controls-title')).length,
    callouts: all(root, (n) => cls(n, 'callout-info')).length, untitled: all(root, (n) => cls(n, 'callout-info') && !all(n, (k) => cls(k, 'callout-title')).length).length,
    snippets: all(root, (n) => n.tag === 'pre').length, controls: ctl, tabs, dots: all(root, (n) => cls(n, 'indicator-dot')).length, stages: stages.length, wired,
    showcase: all(root, (n) => cls(n, 'showcase-stage')).length, api: all(root, (n) => /^docs-api/.test(n.tag)).length });
}
console.log('=== start values that disagree'); console.log(bad.join('\n') || 'none');
console.log('\n=== labels per attribute (more than one)');
for (const [a, o] of Object.entries(labels).sort()) { const k = Object.keys(o); if (k.length > 1 || a === '(var)') console.log(a.padEnd(14), k.map((n) => `"${n}" ${[...o[n]].join(',')}`).join('  |  ')); }
console.log('\n=== ranges per attribute (more than two)');
for (const [a, o] of Object.entries(ranges).sort()) { const k = Object.keys(o); if (k.length > 2) console.log(a.padEnd(12), k.length, k.map((n) => `${n} [${[...o[n]].join(',')}]`).join('  ')); }
console.log('\n=== pages'); console.table(stats);
const T = stats.reduce((a, s) => { for (const k in s) if (typeof s[k] === 'number') a[k] = (a[k] || 0) + s[k]; return a; }, {}); console.log(T);
