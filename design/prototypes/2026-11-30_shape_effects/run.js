// Runs raw_canvas.html with each query string in its own headless Chrome (or Edge), in real time, and prints the frame
// rate: node design/prototypes/2026-11-30_shape_effects/run.js "op=screen&blur=40" "op=screen&blur=40&mode=iso" …
// Needs the dev server (node tools/serve.js). Headless Chrome draws without a GPU: the numbers are higher with one,
// the ratios are what the plan uses.
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const PAGE = 'http://localhost:8124/design/prototypes/2026-11-30_shape_effects/raw_canvas.html?';
const browser = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = 9500;

async function measure(query) {
  const myPort = port++;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-effects-'));
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--window-size=900,900', `--remote-debugging-port=${myPort}`,
    `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(200);
      try { target = (await (await fetch(`http://127.0.0.1:${myPort}/json`)).json()).find((t) => t.type === 'page'); } catch (e) {}
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let id = 0; const pending = {};
    const send = (method, params = {}) => new Promise((resolve) => {
      pending[++id] = resolve; ws.send(JSON.stringify({ id, method, params }));
    });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending[m.id]) pending[m.id](m.result); };
    await new Promise((r) => { ws.onopen = r; });
    await send('Page.navigate', { url: PAGE + query });
    for (let i = 0; i < 100; i++) {
      await sleep(200);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.result || null)', returnByValue: true });
      if (r.result.value !== 'null') { ws.close(); return JSON.parse(r.result.value); }
    }
    throw new Error(`${query}: no result`);
  } finally {
    child.kill();
  }
}

(async () => {
  for (const query of process.argv.slice(2)) {
    const x = await measure(query);
    console.log(`${query.padEnd(36)} ${x.fps.toFixed(1).padStart(5)} FPS  ${x.jsPerFrame.toFixed(2)} ms JS per frame`);
  }
})();
