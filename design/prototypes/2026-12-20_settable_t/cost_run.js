// node cost_run.js: cost.html with dist/pxl.js of 7a810d4 and the trial engine, 5 rounds in turns (the first one alternates), a new browser each.
// node cost_run.js jumps: only the jumps of the trial engine
const { execFileSync } = require('child_process');
const env = { ...process.env, FLAGS: '--js-flags=--expose-gc --min-semi-space-size=64|--enable-precise-memory-info' };
const data = {}, builds = { now: '/scratch/pxl_7a810d4.js', trial: '/scratch/pxl_settable_t.js' }; let jumps = [];
const isJumps = process.argv[2] === 'jumps', order = Object.entries(builds);
for (let r = 0; r < (isJumps ? 1 : 5); r++) for (const [b, file] of isJumps ? [order[1]] : r % 2 ? [order[1], order[0]] : order) {
  const lines = execFileSync('node', ['run.js', 'cost.html?engine=' + file + (isJumps ? '' : '&loop'), '60'], { env, cwd: __dirname }).toString().trim().split('\n');
  if (b === 'trial') jumps = lines.filter((l) => l.startsWith('jump')); // the last round
  for (const l of lines.filter((x) => x.startsWith('loop'))) { const [name, ms, by] = l.split('|'); ((data[name] ??= {})[b] ??= []).push([+ms, +by]); }
}
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
if (!isJumps) for (const [name, d] of Object.entries(data)) console.log(name + ': ' + Object.keys(builds).map((b) => { const ms = d[b].map((x) => x[0]); return `${b} ${med(ms).toFixed(3)} ms (${Math.min(...ms).toFixed(3)}–${Math.max(...ms).toFixed(3)}), ${(med(d[b].map((x) => x[1])) / 1024).toFixed(2)} KB`; }).join(' | '));
if (isJumps) console.log(jumps.join('\n'));
