// Runs a page of this folder once per variant, each in a fresh browser profile, and prints window.result
// (design/ideas/2026-11-28_small_ideas_note.md §3). Needs the dev server (node tools/serve.js).
//   node design/prototypes/2026-11-28_small_ideas/run.js chrome|chrome-gpu|firefox|firefox-window [dpr] v1 v2 …
//   PAGE=canvas_size.html node design/prototypes/2026-11-28_small_ideas/run.js firefox-window 1 1200 96 1200 96
// chrome: headless without a GPU; chrome-gpu: headless on the GPU; firefox: headless; firefox-window: a visible
// Firefox window, the case that shows the cost. One browser at a time: Firefox is closed through WebDriver BiDi, and
// processes left with the run's profile are stopped by id (on Windows firefox.exe relaunches itself, so the spawned
// process is not the browser). Alternate the variants (a b a b) and pause between runs (PAUSE seconds, default 10):
// a laptop that heats up gets slower.
const { spawn, execFileSync } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const [kind, dprArg, ...variants] = process.argv.slice(2);
const dpr = Number(dprArg) || 1;
const BASE = `http://localhost:8124/design/prototypes/2026-11-28_small_ideas/${process.env.PAGE || 'test48_scratch.html'}?v=`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const FIREFOX = 'C:/Program Files/Mozilla Firefox/firefox.exe';

// Firefox processes whose command line holds the profile path (Windows: firefox.exe relaunches itself, so the spawned
// process is not the browser). Returns their ids.
function powershell(command) {
  return execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
}
function profilePids(profile) {
  const out = powershell(`Get-CimInstance Win32_Process -Filter "Name = 'firefox.exe'" | ` +
    `Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' } | ForEach-Object { $_.ProcessId }`);
  return out.split(/\s+/).filter(Boolean).map(Number);
}
function allFirefoxCount() {
  return Number(powershell('(Get-Process firefox -ErrorAction SilentlyContinue | Measure-Object).Count').trim());
}

function rpc(ws) {
  let id = 0; const pending = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending[m.id]) pending[m.id](m); };
  return (method, params = {}) => new Promise((resolve) => { pending[++id] = resolve; ws.send(JSON.stringify({ id, method, params })); });
}

async function chrome(v, gpu) {
  const port = 9700 + Math.floor(Math.random() * 200);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-m-'));
  const flags = gpu ? ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] : ['--disable-gpu'];
  const child = spawn(CHROME, ['--headless=new', ...flags, `--force-device-scale-factor=${dpr}`, '--window-size=900,1000',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(200);
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch (e) {}
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => { ws.onopen = r; });
    const send = rpc(ws);
    await send('Page.navigate', { url: BASE + v });
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.result || null)', returnByValue: true });
      if (r.result.result.value !== 'null') { ws.close(); return JSON.parse(r.result.result.value); }
    }
  } finally { child.kill(); }
}

async function firefox(v, windowed) {
  const port = 9900 + Math.floor(Math.random() * 90);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-ff-'));
  fs.writeFileSync(path.join(profile, 'user.js'), [
    `user_pref("layout.css.devPixelsPerPx", "${dpr}");`,
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
    'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
    'user_pref("browser.aboutwelcome.enabled", false);',
  ].join('\n'));
  const args = [...(windowed ? [] : ['--headless']), '--no-remote', '--profile', profile, `--remote-debugging-port=${port}`,
    '--width=900', '--height=1000', 'about:blank'];
  const child = spawn(FIREFOX, args, { stdio: 'ignore' });
  try {
    let ws;
    for (let i = 0; i < 60 && !ws; i++) {
      await sleep(300);
      try {
        const s = new WebSocket(`ws://127.0.0.1:${port}/session`);
        await new Promise((res, rej) => { s.onopen = res; s.onerror = rej; });
        ws = s;
      } catch (e) {}
    }
    const send = rpc(ws);
    await send('session.new', { capabilities: {} });
    const tree = await send('browsingContext.getTree', {});
    const context = tree.result.contexts[0].context;
    await send('browsingContext.navigate', { context, url: BASE + v, wait: 'complete' });
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      const r = await send('script.evaluate', { expression: 'JSON.stringify(window.result || null)', target: { context }, awaitPromise: false });
      const val = r.result && r.result.result && r.result.result.value;
      if (val && val !== 'null') {
        const g = await send('script.evaluate', { expression: "(() => { const gl = document.createElement('canvas').getContext('webgl'); return gl ? gl.getParameter(gl.RENDERER) : 'no webgl'; })()", target: { context }, awaitPromise: false });
        const out = JSON.parse(val); out.renderer = g.result.result.value;
        try { await send('browser.close', {}); } catch (e) {}
        ws.close(); return out;
      }
    }
  } finally {
    child.kill();
    for (let i = 0; i < 20 && profilePids(profile).length; i++) await sleep(500);
    const left = profilePids(profile);
    for (const pid of left) { try { process.kill(pid); } catch (e) {} }
    if (left.length) console.log(`  (stopped ${left.length} leftover Firefox processes of this run)`);
  }
}

(async () => {
  const pause = Number(process.env.PAUSE || 10) * 1000;
  let first = true;
  for (const v of variants) {
    if (!first) await sleep(pause);
    first = false;
    if (kind.startsWith('firefox')) console.log(`  (Firefox processes before the run: ${allFirefoxCount()})`);
    const r = kind.startsWith('chrome') ? await chrome(v, kind === 'chrome-gpu') : await firefox(v, kind === 'firefox-window');
    if (!r) { console.log(v, 'no result'); continue; }
    console.log(`${kind.padEnd(14)} ${v.padEnd(12)} ${r.fps.toFixed(1).padStart(5)} FPS  render ${r.renderAvg.toFixed(2).padStart(5)} ms  load ${String(r.load).padStart(3)} %  canvas ${r.canvas}px` + (r.renderer ? `  ${r.renderer}` : ''));
  }
})();
