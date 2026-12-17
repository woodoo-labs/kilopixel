// Writes thumbs/<id>.webp for every page in examples/: each page in headless Chrome at 900 × 900, after a few seconds of
// animation, the square stage alone, 480 pixels wide. Needs the dev server (node tools/serve.js).
// Usage: node design/prototypes/2026-12-16_gallery/make_thumbs.js [--wait 3] [id …]
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
const wait = Number(option('--wait', 3));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ids = args.length ? args : fs.readdirSync(path.join(__dirname, 'examples')).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5));
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-thumbs-'));
  const browser = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--mute-audio', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve) => { let log = ''; browser.stderr.on('data', (chunk) => { log += chunk; const m = log.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); }); });
  const socket = new WebSocket(endpoint);
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  let id = 0, session;
  const pending = new Map();
  socket.addEventListener('message', (event) => { const m = JSON.parse(event.data); if (m.id) { pending.get(m.id)(m.result ?? m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); socket.send(JSON.stringify({ id, method, params, sessionId: session })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value;

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });

  fs.mkdirSync(path.join(__dirname, 'thumbs'), { recursive: true });
  for (const name of ids) {
    await send('Page.navigate', { url: `http://localhost:8124/design/prototypes/2026-12-16_gallery/examples/${name}.html` });
    await sleep(wait * 1000);
    const clip = await evaluate('(({ x, y, width, height }) => ({ x, y, width, height, scale: 480 / width }))(document.querySelector("pxl-stage").getBoundingClientRect())');
    const shot = await send('Page.captureScreenshot', { format: 'webp', quality: 82, clip });
    const file = path.join(__dirname, 'thumbs', `${name}.webp`);
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log(`${name}: ${Math.round(fs.statSync(file).size / 1024)} KB`);
  }
  browser.kill();
  process.exit(0);
})();
