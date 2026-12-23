// node run.js "page.html?query" [--gpu] [--dpr=2] [--timeout=ms]: opens a page of this folder in headless Chrome with real frames and prints
// its console and window.result. Needs the dev server (node tools/serve.js) and Node 22. ?e=/scratch/pxl_trial.js: the trial engine.
// fuzz_fresh.html ?seed= &rounds= &e= &ref= (engine of the fresh page) &attr=1 (only values change, more shapes: for S3) | still.html ?s=effects | effects.html ?s=blur &n=30 (with --gpu --dpr=2, nothing else running)
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const args = process.argv.slice(2), page = args.find((a) => !a.startsWith('--'));
const opt = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}`)); return a ? (a.split('=')[1] ?? true) : d; };
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-review-'));
const flags = ['--headless=new', '--no-first-run', '--window-size=1280,900', `--force-device-scale-factor=${opt('dpr', 1)}`, '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--allow-file-access-from-files'];
if (!opt('gpu', false)) flags.push('--disable-gpu'); if (opt('unthrottled', false)) flags.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
const child = spawn(chrome, [...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const done = (code) => { child.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); }, 400); };
let err = '';
child.stderr.on('data', async (d) => {
  err += d; const m = err.match(/DevTools listening on ws:\/\/([^/]+)\//); if (!m || child.started) return; child.started = true;
  const targets = await (await fetch(`http://${m[1]}/json`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = ({ data }) => { const msg = JSON.parse(data);
    if (msg.id) { pending.get(msg.id)?.(msg.result ?? msg.error); return; }
    if (msg.method === 'Runtime.consoleAPICalled') console.log(`  [${msg.params.type}]`, msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 400));
    if (msg.method === 'Runtime.exceptionThrown') console.log('  [UNCAUGHT]', (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 300)); };
  await new Promise((r) => { ws.onopen = r; });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: 'http://localhost:8124/design/prototypes/2026-12-22_engine_hardening/' + page });
  const limit = Date.now() + Number(opt('timeout', 30000));
  while (Date.now() < limit) { await new Promise((r) => setTimeout(r, 200));
    const r = await Promise.race([send('Runtime.evaluate', { expression: 'window.result ? JSON.stringify(window.result, null, 1) : ""', returnByValue: true }), new Promise((r) => setTimeout(() => r('BLOCKED'), 4000))]);
    if (r === 'BLOCKED') { console.log('  page blocked > 4 s'); continue; }
    if (r?.result?.value) { console.log(r.result.value); if (opt('shot', false)) { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(opt('shot'), Buffer.from(s.data, 'base64')); } return done(0); } }
  console.log('TIMEOUT'); done(1);
});
