// Compares the speed of two engine builds on any page of the dev server: the build of a commit against dist/pxl.min.js.
//
// Usage: node tools/compare_builds.js <page> [--old <commit>] [--rounds <n>] [--stage <id>] [--visible]
//   <page>            e.g. examples/test48.html
//   --old <commit>    the old build is its dist/pxl.min.js (default: HEAD, so uncommitted work against the last commit)
//   --rounds <n>      runs per build, default 3
//   --stage <id>      the stage to measure (default: the first on the page)
//   --visible         a real browser window, drawing with the GPU. Without it: headless, drawn in software, so the
//                     numbers are good for engine work and say nothing about drawing speed on a screen
//
// Every run has its own browser, closed before the next one starts, and the builds take turns (old, new, old, new), so
// a busy or warm laptop affects both alike. The page itself isn't changed: its request for pxl.js or pxl.min.js is
// answered with the build under test. Two measurements per run:
//   by hand    ms per frame, 5 × 300 frames drawn without waiting for the screen: what the engine's JavaScript costs
//   browser    frames per second and ms per frame while the page runs by itself for 4 s (0 for a page at rest)
// A difference smaller than the spread between the rounds is noise. Needs Chrome or Edge, and Node 22 or later.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'http://localhost:8124/';
const args = process.argv.slice(2);
const value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const page = args[0];
const commit = value('--old', 'HEAD');
const rounds = Math.max(1, Number(value('--rounds', 3)) || 3);
const stageId = value('--stage', '');
const isVisible = args.includes('--visible');

const browserPath = process.env.PXL_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
].find((p) => fs.existsSync(p));

// Runs in the page
async function measure(id) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const stage = id ? document.getElementById(id) : document.querySelector('pxl-stage');
  if (!stage) throw new Error('no stage found');
  stage.scrollIntoView({ block: 'center' });
  await wait(1500); // first sizes, fonts, warm-up

  const times = [];
  stage.render = function(...renderArgs) {
    const start = performance.now();
    const result = Object.getPrototypeOf(this).render.apply(this, renderArgs);
    times.push(performance.now() - start);
    return result;
  };
  await wait(4000);
  delete stage.render;

  let t = 1000;
  const draw = (frames) => { for (let i = 0; i < frames; i++) stage.render(t += 1 / 60); };
  draw(100);
  const byHand = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    draw(300);
    byHand.push((performance.now() - start) / 300);
  }
  byHand.sort((a, b) => a - b);
  return {
    byHand: byHand[2],
    fps: times.length / 4,
    browser: times.length === 0 ? 0 : times.reduce((a, b) => a + b, 0) / times.length
  };
}

async function run(build) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-compare-'));
  const flags = isVisible ? ['--new-window'] : ['--headless=new', '--disable-gpu'];
  const child = spawn(browserPath, [...flags, '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--window-size=1280,1000', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const closed = new Promise((resolve) => child.on('exit', resolve));
  let send;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let output = '';
      setTimeout(() => reject(new Error('the browser printed no DevTools address')), 20000).unref();
      child.stderr.on('data', (chunk) => {
        output += chunk;
        const match = output.match(/DevTools listening on ws:\/\/([^/]+)/);
        if (match) resolve(match[1]);
      });
    });
    const targets = await (await fetch(`http://${endpoint}/json`)).json();
    const socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve) => socket.addEventListener('open', resolve));
    let nextId = 0, replaced = 0;
    const pending = new Map();
    let onLoad;
    const loaded = new Promise((resolve) => { onLoad = resolve; });
    send = (method, params = {}) => new Promise((resolve) => {
      pending.set(++nextId, resolve);
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        pending.get(message.id)(message);
      } else if (message.method === 'Page.loadEventFired') {
        onLoad();
      } else if (message.method === 'Fetch.requestPaused') {
        replaced++;
        send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200, body: build.toString('base64'),
          responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }] });
      }
    });
    await send('Page.enable');
    await send('Fetch.enable', { patterns: ['*/pxl.js*', '*/pxl.min.js*'].map((urlPattern) => ({ urlPattern })) });
    await send('Page.navigate', { url: BASE + page });
    await loaded;
    if (replaced === 0) throw new Error(`${page} loads no pxl.js or pxl.min.js`);
    const { result } = await send('Runtime.evaluate',
      { expression: `(${measure})(${JSON.stringify(stageId)})`, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description);
    return result.result.value;
  } finally {
    // Through the browser itself: stopping the process can leave its windows open and running
    if (send) send('Browser.close');
    else child.kill();
    await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 10000))]);
    if (child.exitCode === null) child.kill();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  }
}

(async () => {
  if (!page || page.startsWith('--')) throw new Error('usage: node tools/compare_builds.js <page> [--old <commit>] [--rounds <n>] [--stage <id>] [--visible]');
  if (!browserPath) throw new Error('no Chrome or Edge found (set PXL_BROWSER)');
  const builds = {
    old: execFileSync('git', ['show', `${commit}:dist/pxl.min.js`], { cwd: ROOT, maxBuffer: 1e8 }),
    new: fs.readFileSync(path.join(ROOT, 'dist/pxl.min.js'))
  };
  if (builds.old.equals(builds.new)) console.log('The two builds are the same: the difference below is the noise.');
  try { await fetch(BASE + 'dist/pxl.min.js'); } catch { require('./serve.js'); }

  console.log(`${page}, old = ${commit}, ${isVisible ? 'visible window with GPU' : 'headless, software drawing'}`);
  const results = { old: [], new: [] };
  for (let round = 1; round <= rounds; round++) {
    for (const name of ['old', 'new']) {
      const r = await run(builds[name]);
      results[name].push(r);
      console.log(`  round ${round} ${name}: by hand ${r.byHand.toFixed(3)} ms, browser ${r.fps.toFixed(0)} fps, ${r.browser.toFixed(3)} ms`);
    }
  }
  const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
  console.log('Medians:');
  for (const [key, label] of [['byHand', 'by hand (ms per frame)'], ['browser', 'browser (ms per frame)'], ['fps', 'browser (fps)']]) {
    const before = median(results.old.map((r) => r[key])), after = median(results.new.map((r) => r[key]));
    const change = before === 0 ? '' : `${((after / before - 1) * 100).toFixed(1)} %`;
    console.log(`  ${label.padEnd(24)} old ${before.toFixed(3).padStart(8)}   new ${after.toFixed(3).padStart(8)}   ${change.padStart(8)}`);
  }
  process.exit(0);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
