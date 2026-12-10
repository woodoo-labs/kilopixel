// Opens the gallery in headless Chrome, one picture after another, and reports console messages and the engine's load.
// Usage: node examples/gallery/look.js [--thumbs] [--size 1440x860] [--wait 4] [--out folder] [--move "x,y;x,y"] [--press 0.1] [--settle 0.9] [id …]
//   --thumbs  writes thumbs/<id>.webp (what "All pictures" shows) instead of screenshots of the page (default folder: scratch/gallery-shots)
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
const thumbs = args.includes('--thumbs') && args.splice(args.indexOf('--thumbs'), 1);
const [width, height] = option('--size', '1440x860').split('x').map(Number);
const wait = Number(option('--wait', 4)), out = option('--out', path.join(__dirname, '../../scratch/gallery-shots')), move = option('--move', null);
const settle = Number(option('--settle', 0.9)), press = Number(option('--press', 0)); // seconds after the last move; seconds to hold the button there
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-gallery-'));
  const browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', '--mute-audio', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve) => { let log = ''; browser.stderr.on('data', (chunk) => { log += chunk; const m = log.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); }); });
  const socket = new WebSocket(endpoint);
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  let id = 0, session, messages = [];
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const m = JSON.parse(event.data);
    if (m.id) { pending.get(m.id)(m.result ?? m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled') messages.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
    if (m.method === 'Runtime.exceptionThrown') messages.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded') messages.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  });
  const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); socket.send(JSON.stringify({ id, method, params, sessionId: session })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  for (const domain of ['Page', 'Runtime', 'Log']) await send(`${domain}.enable`);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });

  const base = 'http://localhost:8124/examples/gallery/index.html';
  await send('Page.navigate', { url: base });
  await sleep(2500);
  const ids = args.length ? args : await evaluate('gallery.pictures.map((p) => p.id)');
  fs.mkdirSync(out, { recursive: true });
  for (const name of ids ?? []) {
    messages = [];
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: `${base}#${name}` });
    await sleep(wait * 1000);
    if (move) {
      const box = await evaluate('(({ x, y, width }) => ({ x, y, width }))(document.getElementById("canvas").getBoundingClientRect())');
      for (const spot of move.split(';')) {
        const [x, y] = spot.split(',').map((v) => Number(v) * box.width / 1000);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + x, y: box.y + y });
        await sleep(60);
      }
      if (press) {
        const [x, y] = move.split(';').at(-1).split(',').map((v) => Number(v) * box.width / 1000);
        const button = { x: box.x + x, y: box.y + y, button: 'left', clickCount: 1 };
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...button });
        await sleep(press * 1000);
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...button });
      }
      await sleep(settle * 1000);
    }
    const facts = await evaluate('document.getElementById("facts").textContent');
    const slowest = await evaluate('pxl.nodes.main?.renderMax');
    const clip = thumbs && await evaluate('(({ x, y, width, height }) => ({ x, y, width, height, scale: 560 / width }))(document.getElementById("canvas").getBoundingClientRect())');
    const shot = await send('Page.captureScreenshot', thumbs ? { format: 'webp', quality: 82, clip } : { format: 'png' });
    fs.writeFileSync(thumbs ? path.join(__dirname, 'thumbs', `${name}.webp`) : path.join(out, `${name}.png`), Buffer.from(shot.data, 'base64'));
    console.log(`${name}: ${facts} Longest frame ${slowest} ms`);
    for (const message of new Set(messages)) console.log(`    ${message}`);
  }
  browser.kill();
  process.exit(0);
})();
