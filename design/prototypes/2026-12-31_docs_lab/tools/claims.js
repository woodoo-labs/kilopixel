// Checks single claims of the docs in the real engine.
const { launch } = require('./browser.js'); const fs = require('fs'); const path = require('path');
(async () => { const b = await launch(); const p = await b.page(1000, 700);
  const f = path.resolve(__dirname, '../extract/claims.html');  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `<!doctype html><script src="/docs/js/pxl.min.js"></script><body style="margin:0"><pxl-stage id="st" ratio="1/1" style="width:1000px"><pxl-layer>
  <pxl-circle id="ringPie" x="200" y="200" r="100" ir="50" start="0" end="90" pie="true" fill="red"></pxl-circle>
  <pxl-circle id="ring" x="500" y="200" r="100" ir="50" start="0" end="90" fill="red"></pxl-circle>
  <pxl-rect id="turned" x="200" y="600" dx="100" rotate="90" w="50" h="50" fill="blue"></pxl-rect>
  <pxl-rect id="pct" x="500" y="600" w="50" h="50" fill="hsl(120, 100%, 50%)"></pxl-rect><pxl-rect id="plain" x="600" y="600" w="50" h="50" fill="hsl(120, 100, 50)"></pxl-rect>
  <pxl-rect id="pctExpr" x="700" y="600" w="50" h="50" fill="hsl(t * 0 + 120, 100%, 50%)"></pxl-rect>
  <pxl-rect id="nofill" x="850" y="600" w="50" h="50"></pxl-rect>
  </pxl-layer></pxl-stage></body>`);
  await p.goto('/design/prototypes/2026-12-31_docs_lab/extract/claims.html');
  console.log(await p.ev(`(() => { const c = document.querySelector('canvas') || [...document.querySelectorAll('*')].map((e) => e.shadowRoot && e.shadowRoot.querySelector('canvas')).find(Boolean); const g = c.getContext('2d'), s = c.width / 1000; const px = (x, y) => [...g.getImageData(x * s, y * s, 1, 1).data].join();
    const cmp = (ax, bx) => { let d = 0; const A = g.getImageData((ax - 110) * s, 90 * s, 220 * s, 220 * s).data, B = g.getImageData((bx - 110) * s, 90 * s, 220 * s, 220 * s).data; for (let i = 0; i < A.length; i++) if (Math.abs(A[i] - B[i]) > 8) d++; return d; };
    const t = document.getElementById('turned'); return JSON.stringify({ ringPieVsRing_differingBytes: cmp(200, 500), turned: { tx: t.tx, ty: t.ty, xPlusDx: 300, yPlusDy: 600 }, pct: px(500, 600), plain: px(600, 600), pctExpr: px(700, 600), nofillAttr: String(document.getElementById('nofill').fill) }, null, 1); })()`));
  console.log(p.log.join('\n')); await b.close(); })().catch((e) => { console.error(e); process.exit(1); });
