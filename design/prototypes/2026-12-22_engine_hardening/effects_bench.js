// node effects_bench.js "blur 30, all 50" [engine,engine] [rounds]: scenes of effects.html in one headless Chrome with the graphics card, pixel ratio 2; the
// engines (paths, default dist/pxl.min.js) take turns; median fps and ms of JavaScript. The dev server must run. NOGPU=1: without the graphics card
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const scenes = process.argv[2].split(',').map((s) => s.trim().split(' ')), engines = (process.argv[3] || 'dist/pxl.min.js').split(','), rounds = +(process.argv[4] || 1), PAGE = process.env.PAGE ? '/' + process.env.PAGE : '/design/prototypes/2026-12-22_engine_hardening/effects.html';
const url = (e) => '/' + e;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-bench-'));
const c = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', ...(process.env.NOGPU ? ['--disable-gpu'] : []), '--no-first-run', '--window-size=1280,900', '--force-device-scale-factor=2', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let err = '', on = false; const t0 = Date.now();
c.stderr.on('data', async (d) => { err += d; const m = err.match(/DevTools listening on ws:\/\/([^/]+)\//); if (!m || on) return; on = true;
  const t = (await (await fetch(`http://${m[1]}/json`)).json()).find((x) => x.type === 'page'); const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const wait = new Map();
  ws.onmessage = ({ data }) => { const r = JSON.parse(data); if (r.id) wait.get(r.id)?.(r.result ?? r.error); }; await new Promise((r) => { ws.onopen = r; });
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }); await send('Page.enable');
  const res = {};
  for (let r = 0; r < rounds; r++) for (const [s, n] of scenes) for (const e of engines) { await send('Page.navigate', { url: 'about:blank' }); await new Promise((r) => setTimeout(r, +(process.env.REST || 1500))); await send('Page.navigate', { url: `http://localhost:8124${PAGE}?s=${s}&n=${n}&e=${url(e)}&r=${r}` }); const end = Date.now() + 15000; let v = null;
    while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 100)); const x = await send('Runtime.evaluate', { expression: 'window.result || ""', returnByValue: true }); v = x?.result?.value; } const k = (v || '').match(/(\d+) fps, JS ([\d.]+)/); ((res[`${s} ${n}`] ||= {})[e] ||= []).push(k ? [+k[1], +k[2]] : [-1, -1]); }
  const med = (a, i) => a.map((x) => x[i]).sort((x, y) => x - y)[a.length >> 1];
  console.log('scene'.padEnd(20) + engines.map((e) => path.basename(e).padEnd(18)).join('')); for (const [k, v] of Object.entries(res)) console.log(k.padEnd(20) + engines.map((e) => `${med(v[e], 0)} fps ${med(v[e], 1)} ms`.padEnd(18)).join('')); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s');
  c.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(); }, 400); });
