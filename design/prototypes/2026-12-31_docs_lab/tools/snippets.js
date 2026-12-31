// Compares each published snippet with the live stage below it: every shape of the snippet should exist on the stage with the same values.
const fs = require('fs'); const path = require('path'); const { parse, text, all, cls } = require('./html.js');
const DOCS = path.resolve(__dirname, '../../../../docs'); const norm = (v) => String(v).replace(/\s+/g, ' ').trim().replace(/ref\.[A-Za-z_$][\w$]*/g, 'ref.#').replace(/^(-?\d+)\.0$/, '$1');
const DEFAULT = { fill: 'none', x: '0', y: '0', rotate: '0', stroke: 'none' };
let total = 0, exact = 0; const diff = [], long = [], order = {};
for (const f of fs.readdirSync(DOCS).filter((f) => f.endsWith('.html'))) {
  const root = parse(fs.readFileSync(path.join(DOCS, f), 'utf8')); let last = null;
  const walk = (n) => { if (typeof n === 'string') return;
    if (n.tag === 'pre') { const t = text(n); if (/<pxl-stage/.test(t)) last = { t, line: n.line }; t.split('\n').forEach((l, i) => { if (l.length > 100 && f !== 'stage.html') long.push(`${f}:${n.line + i} ${l.length} chars`); }); return; }
    if (n.tag === 'pxl-stage' && last && cls(n, 'demo-stage')) {
      const snip = parse(last.t); const live = all(n, (k) => /^pxl-/.test(k.tag));
      for (const s of all(snip, (k) => /^pxl-(?!stage)/.test(k.tag))) { total++;
        const cand = live.filter((l) => l.tag === s.tag).map((l) => { const d = []; for (const [a, v] of Object.entries(s.attrs)) { if (a === 'id') continue; const lv = l.attrs[a]; if (lv === undefined ? norm(v) !== DEFAULT[a] : norm(lv) !== norm(v)) d.push(`${a}: snippet "${norm(v).slice(0, 60)}" live ${lv === undefined ? '(not set)' : '"' + norm(lv).slice(0, 60) + '"'}`); }
          const extra = Object.keys(l.attrs).filter((a) => !(a in s.attrs) && !['id', 'class', 'style'].includes(a)); return { d, extra, line: l.line }; }).sort((a, b) => a.d.length - b.d.length || a.extra.length - b.extra.length);
        if (cand[0] && !cand[0].d.length && !cand[0].extra.length) exact++; else if (!cand[0]) diff.push(`${f}:${last.line} <${s.tag}> not on the stage`); else diff.push(`${f}:${last.line} <${s.tag}> (live line ${cand[0].line}) ${cand[0].d.join('; ')}${cand[0].extra.length ? ' | only live: ' + cand[0].extra.join(', ') : ''}`); }
      last = null; }
    n.kids.forEach(walk); };
  walk(root);
}
console.log(`${exact} of ${total} snippet elements are on the stage exactly as written\n`); console.log(diff.join('\n')); console.log('\nlines over 100 characters:\n' + long.join('\n'));
