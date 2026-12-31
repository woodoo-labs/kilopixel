// Screenshots and console of lab pages, all in parallel: node look.js circle.html polyline.html …
const { launch } = require('./browser.js'); const path = require('path');
(async () => { const b = await launch(); const pages = process.argv.slice(2);
  await Promise.all(pages.flatMap((f) => [['laptop', 1440, 900, {}], ['phone', 390, 844, { mobile: true, dpr: 2 }]].map(async ([n, w, h, o]) => {
    const p = await b.page(w, h, { ...o, settle: 1200 }); await p.goto('/design/prototypes/2026-12-31_docs_lab/' + f); const wide = await p.ev('document.documentElement.scrollWidth');
    await p.shot(path.resolve(__dirname, `../shots/${f.replace('.html', '')}_${n}.png`), 'full'); console.log(f, n, wide > w ? `TOO WIDE ${wide}` : 'width ok', p.log.length ? '\n  ' + p.log.join('\n  ') : 'console clean'); await p.close(); })));
  await b.close(); })().catch((e) => { console.error(e); process.exit(1); });
