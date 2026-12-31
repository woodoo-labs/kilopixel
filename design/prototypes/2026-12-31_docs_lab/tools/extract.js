// Condensed reading copy of every docs page: prose, snippets, controls, canvas labels, captions, API rows.
const fs = require('fs'); const path = require('path');
const { parse, text, md, all, cls } = require('./html.js');
const DOCS = path.resolve(__dirname, '../../../../docs'); const OUT = path.resolve(__dirname, '../extract'); fs.mkdirSync(OUT, { recursive: true });
const sq = (s) => s.replace(/\s+/g, ' ').trim();
for (const f of fs.readdirSync(DOCS).filter((f) => f.endsWith('.html'))) {
  const root = parse(fs.readFileSync(path.join(DOCS, f), 'utf8')); const out = [];
  const w = (n, s) => out.push(`${String(n.line).padStart(4)} ${s}`);
  const title = all(root, (n) => n.tag === 'title')[0]; out.push('# ' + f + '  title: ' + text(title));
  const walk = (n) => {
    if (typeof n === 'string') return;
    if (/^h[1-6]$/.test(n.tag)) { if (!cls(n, 'demo-controls-title')) w(n, '#'.repeat(+n.tag[1]) + ' ' + sq(md(n))); return; }
    if (n.tag === 'pre') { w(n, '```'); out.push(text(n)); out.push('```'); return; }
    if (n.tag === 'p' || n.tag === 'li') { const c = n.attrs.class ? `[${n.attrs.class}] ` : ''; w(n, (n.tag === 'li' ? '- ' : '') + c + sq(md(n))); return; }
    if (cls(n, 'control-group')) {
      const lab = all(n, (k) => k.tag === 'label')[0]; const dot = all(n, (k) => cls(k, 'indicator-dot')).length ? ' ●' : '';
      const inp = all(n, (k) => k.tag === 'input'); const sel = all(n, (k) => k.tag === 'select'); const tg = all(n, (k) => cls(k, 'toggle-btn'));
      w(n, '  ctl: ' + (lab ? sq(lab.kids.map((k) => typeof k === 'string' ? k : '<' + text(k) + '>').join(' ')) : '(no label)') + dot +
        inp.map((k) => ` {${k.attrs.type} ${k.attrs.min}..${k.attrs.max}/${k.attrs.step} =${k.attrs.value}}`).join('') +
        sel.map((k) => ' {select ' + all(k, (o) => o.tag === 'option').map((o) => sq(text(o))).join(' | ') + '}').join('') +
        (tg.length ? ' {toggle ' + tg.map((k) => sq(text(k)) + (cls(k, 'active') ? '*' : '')).join(' | ') + '}' : '')); return;
    }
    if (n.tag === 'button' && cls(n, 'tab-btn')) { w(n, ' tab: ' + sq(text(n)) + (cls(n, 'active') ? '*' : '')); return; }
    if (cls(n, 'api-item')) {
      const name = sq(text(all(n, (k) => cls(k, 'api-name'))[0] || '')); const pills = all(n, (k) => cls(k, 'api-pill')).map((p) => sq(text(p))).join(' ; ');
      w(n, `  api ${name} [${pills}] ${sq(md(all(n, (k) => cls(k, 'api-item-desc'))[0] || ''))}`); return;
    }
    if (cls(n, 'api-subheading')) { w(n, '  api-sub ' + sq(text(n))); return; }
    if (n.tag === 'pxl-stage') {
      w(n, `STAGE ratio=${n.attrs.ratio} class=${n.attrs.class || ''} layers=${all(n, (k) => k.tag === 'pxl-layer').length} shapes=${all(n, (k) => /^pxl-(?!stage|layer)/.test(k.tag)).length} labels: ` +
        all(n, (k) => k.tag === 'pxl-text').map((k) => k.attrs.text).filter(Boolean).map((s) => sq(s).slice(0, 70)).join(' ¦ ')); return;
    }
    if (n.tag === 'script' && !n.attrs.src) { w(n, 'SCRIPT ' + n.kids[0].split('\n').length + ' lines'); return; }
    if (/^docs-api/.test(n.tag)) { w(n, '  <' + n.tag + '>'); return; }
    n.kids.forEach(walk);
  };
  walk(root); fs.writeFileSync(path.join(OUT, f.replace('.html', '.txt')), out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n');
}
