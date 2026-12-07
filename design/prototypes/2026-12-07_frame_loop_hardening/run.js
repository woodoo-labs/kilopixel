// node run.js probes_1.html[?engine=/scratch/pxl_prototype.js] [seconds]: opens the page in headless Chrome in real time and
// prints window.results. Needs the dev server (node tools/serve.js) and Node 22 or later.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const page = process.argv[2], limit = Number(process.argv[3] || 60) * 1000;
(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-review-'));
  const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--window-size=1000,800', ...(process.env.FLAGS ? process.env.FLAGS.split('|') : []), '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve) => { let o = ''; child.stderr.on('data', (c) => { o += c; const m = o.match(/listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); }); });
  const ws = new WebSocket(endpoint); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) { pending.get(m.id)(m.result || m.error); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown' && process.env.V) console.log('uncaught:', (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]); });
  const send = (method, params = {}, sessionId) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId); await send('Page.enable', {}, sessionId);
  await send('Page.navigate', { url: 'http://localhost:8124/design/prototypes/2026-12-07_frame_loop_hardening/' + page }, sessionId);
  const start = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 300));
    const r = await send('Runtime.evaluate', { expression: 'JSON.stringify({ done: !!window.done, results: window.results || [] })', returnByValue: true }, sessionId);
    const s = r.result && r.result.value ? JSON.parse(r.result.value) : { results: [] };
    if (s.done || Date.now() - start > limit) { console.log(s.results.join('\n')); if (!s.done) console.log('(timeout)'); break; }
  }
  await Promise.race([send('Browser.close'), new Promise((r) => setTimeout(r, 1500))]);
  process.exit(0);
})();
