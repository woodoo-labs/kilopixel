// node hot_loop_run.js: dist/pxl.js against the prototype, 5 rounds in turns, a new browser each. Headless: engine work only
const { execFileSync } = require('child_process');
const env = { ...process.env, FLAGS: '--js-flags=--expose-gc --min-semi-space-size=64|--enable-precise-memory-info' };
const data = {}; const builds = { now: '/dist/pxl.js', plan: '/scratch/pxl_prototype.js' };
for (let r = 0; r < 5; r++) for (const [b, file] of Object.entries(builds))
  for (const line of execFileSync('node', ['run.js', 'hot_loop.html?engine=' + file, '120'], { env }).toString().trim().split('\n')) {
    const [name, ms, bytes] = line.split('|'); if (!bytes) { console.log(line); continue; } ((data[name] ??= {})[b] ??= []).push([+ms, +bytes]); }
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
for (const [name, d] of Object.entries(data)) { const c = (b) => { const ms = d[b].map((x) => x[0]), by = d[b].map((x) => x[1]); return `${med(ms).toFixed(3)} ms (${Math.min(...ms).toFixed(3)}–${Math.max(...ms).toFixed(3)}), ${(med(by) / 1024).toFixed(1)} KB`; }; console.log(`${name}: now ${c('now')} | plan ${c('plan')}`); }
