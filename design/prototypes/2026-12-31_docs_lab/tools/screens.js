// How much of an example fits on one screen: height of snippet + controls + stage, per example, laptop and phone.
// Pages load in parallel: 3 tabs per screen size (one browser), so the whole run stays short.
const { launch } = require('./browser.js'); const fs = require('fs'); const path = require('path'); const TABS = 3;
(async () => {
  const t0 = Date.now(), b = await launch(), out = {};
  const files = fs.readdirSync(path.resolve(__dirname, '../../../../docs')).filter((f) => f.endsWith('.html') && f !== 'gallery.html');
  const measure = (f) => `[...document.querySelectorAll('.demo-container')].map((c, i) => { let q = c.previousElementSibling; while (q && q.tagName !== 'PRE') q = q.previousElementSibling; const s = c.querySelector('pxl-stage.demo-stage') || c.querySelector('pxl-stage'); if (!q || !s) return null;
    const H = (e) => e ? Math.round(e.getBoundingClientRect().height) : 0; return { page: '${f}', i: i + 1, code: H(q), controls: H(c.querySelector('.demo-controls')), stage: H(s), total: Math.round(s.getBoundingClientRect().bottom - q.getBoundingClientRect().top), codeTopToStage: Math.round(s.getBoundingClientRect().top - q.getBoundingClientRect().top), overflow: q.scrollWidth > q.clientWidth + 1 }; }).filter(Boolean)`;
  await Promise.all([['laptop 1440x900', 1440, 900, {}], ['phone 390x844', 390, 844, { mobile: true }]].map(async ([name, w, h, o]) => {
    const queue = [...files], rows = [];
    await Promise.all(Array.from({ length: TABS }, async () => { const p = await b.page(w, h, o); for (let f; (f = queue.shift());) { await p.goto('/docs/' + f); rows.push(...await p.ev(measure(f))); } await p.close(); }));
    const view = h - 64, med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    out[name] = { examples: rows.length, medianCode: med(rows.map((r) => r.code)), medianControls: med(rows.map((r) => r.controls)), medianStage: med(rows.map((r) => r.stage)), medianTotal: med(rows.map((r) => r.total)), fits: rows.filter((r) => r.total <= view).length, controlsAndStageFit: rows.filter((r) => r.controls + r.stage + 40 <= view).length, codeScrollsSideways: rows.filter((r) => r.overflow).length };
    fs.mkdirSync(path.resolve(__dirname, '../extract'), { recursive: true });
    fs.writeFileSync(path.resolve(__dirname, `../extract/screens_${name.split(' ')[0]}.json`), JSON.stringify(rows));
  }));
  console.log(JSON.stringify(out, null, 1)); console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
