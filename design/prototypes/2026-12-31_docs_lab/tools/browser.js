// A headless Chrome for the scripts here: own static server, own profile, closed at the end. No packages.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'); const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '../../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const EXE = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function launch() {
  const server = http.createServer((q, s) => {
    let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(ROOT, u);
    if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); }
    fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); s.end(d); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-lab-'));
  const child = spawn(EXE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  process.on('exit', () => { if (child.exitCode === null) child.kill(); });
  const ws = await new Promise((r, j) => { let b = ''; child.stderr.on('data', (d) => { b += d; const m = /ws:\/\/\S+/.exec(b); if (m) r(m[0]); }); setTimeout(() => j(new Error('no browser')), 20000); });
  const sock = new WebSocket(ws); await new Promise((r) => { sock.onopen = r; });
  let id = 0; const wait = new Map(), subs = [];
  sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } else subs.forEach((f) => f(m)); };
  const send = (method, params = {}, sessionId) => new Promise((r, j) => { const n = ++id, limit = setTimeout(() => { wait.delete(n); j(new Error('no answer in 10 s: ' + method + ' ' + JSON.stringify(params).slice(0, 120))); }, 10000); wait.set(n, [(v) => { clearTimeout(limit); r(v); }, (e) => { clearTimeout(limit); j(e); }]); sock.send(JSON.stringify({ id, method, params, sessionId })); });
  async function page(width = 1440, height = 900, opt = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId); const log = []; let loaded;
    subs.push((m) => { if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type !== 'debug') log.push(`${m.params.type}: ` + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Page.loadEventFired' && loaded) loaded(); });
    await S('Emulation.setFocusEmulationEnabled', { enabled: true }); await S('Page.enable'); await S('Runtime.enable'); await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: opt.dpr || 1, mobile: !!opt.mobile }); if (opt.mobile) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
    const ev = async (js) => { const r = await S('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    return { log, ev, S, sleep, goto: async (u) => { const p = new Promise((r) => { loaded = r; }); await S('Page.navigate', { url: u.startsWith('http') || u.startsWith('file') ? u : base + u }); await Promise.race([p, sleep(20000)]); await sleep(opt.settle || 600); },
      shot: async (file, clip) => { const r = await S('Page.captureScreenshot', { format: 'png', ...(clip === 'full' ? { captureBeyondViewport: true, clip: await ev('({x:0,y:0,width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,scale:1})') } : clip ? { clip: { scale: 1, ...clip }, captureBeyondViewport: true } : {}) }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
      mouse: (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || (type === 'mouseMoved' && !o.down ? 'none' : 'left'), buttons: o.down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, ...o.extra }),
      close: () => send('Target.closeTarget', { targetId }) };
  }
  return { base, page, close: async () => { try { await send('Browser.close'); } catch (e) {} server.close(); await sleep(400); if (child.exitCode === null) child.kill(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} } };
}
module.exports = { launch, sleep, ROOT };
