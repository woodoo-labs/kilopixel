// Runs many_shapes.html headless and prints window.result: without a GPU (software drawing), or with GPU=1 on the
// machine's GPU (prints the WebGL renderer to show which). Needs the dev server (node tools/serve.js).
// node design/prototypes/2026-11-30_shape_effects/run_many.js [query]
// GPU=1 node design/prototypes/2026-11-30_shape_effects/run_many.js "op=screen&configs=fill:direct:200,fill:iso1:200"
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const PAGE = 'http://localhost:8124/design/prototypes/2026-11-30_shape_effects/many_shapes.html?' + (process.argv[2] || '');
const browser = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const port = process.env.GPU ? 9612 : 9611;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-bench-'));
  const flags = process.env.GPU ? ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] : ['--disable-gpu'];
  const child = spawn(browser, ['--headless=new', ...flags, '--window-size=900,900', `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(200);
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch (e) {}
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let id = 0; const pending = {};
    const send = (method, params = {}) => new Promise((resolve) => { pending[++id] = resolve; ws.send(JSON.stringify({ id, method, params })); });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending[m.id]) pending[m.id](m.result); };
    await new Promise((r) => { ws.onopen = r; });
    await send('Page.navigate', { url: PAGE });
    for (let i = 0; i < 600; i++) {
      await sleep(500);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.result || null)', returnByValue: true });
      if (r.result.value !== 'null') {
        const g = await send('Runtime.evaluate', { expression: "(() => { const gl = document.createElement('canvas').getContext('webgl'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'no webgl'; })()", returnByValue: true });
        console.log('renderer:', g.result.value);
        for (const x of JSON.parse(r.result.value)) {
          console.log(`${x.config.padEnd(16)} ${x.fps.toFixed(1).padStart(5)} FPS  ${x.js.toFixed(2).padStart(6)} ms JS`);
        }
        ws.close();
        return;
      }
    }
    console.log('no result');
  } finally {
    child.kill();
  }
})();
