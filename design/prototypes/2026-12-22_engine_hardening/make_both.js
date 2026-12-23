// node make_both.js: writes scratch/pxl_both.js, the trial engine of this plan plus the settable t of design/2026-12-20_settable_t_plan.md. Run
// make_engine.js first. It takes the replacements of that plan's make_engine.js; two of them meet lines that this plan changed (below).
// With NO_D6=1, NO_S3=1 or EAGER=1 as in make_engine.js: pxl_both_no_s3.js, …
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../..'), NAME = ['NO_D6', 'NO_S3', 'NO_B13', 'EAGER'].filter((n) => process.env[n]).map((n) => '_' + n.toLowerCase()).join('');
let s = fs.readFileSync(path.join(ROOT, 'scratch', `pxl_trial${NAME}.js`), 'utf8');
const missed = [];
const rep = (a, b, n = 1) => {
  const c = s.split(a).length - 1;
  if (c !== n) missed.push(a); else s = s.replaceAll(a, () => b);
};
const source = fs.readFileSync(path.join(__dirname, '../2026-12-20_settable_t/make_engine.js'), 'utf8');
new Function('rep', source.slice(source.indexOf('// --- Stage: the attribute'), source.indexOf('fs.mkdirSync')))(rep);
if (missed.length !== 2) throw new Error(`${missed.length} replacements don't fit instead of 2: ${missed.map((m) => m.slice(0, 80)).join(' | ')}`);
missed.length = 0;
rep('    let wait = this.nextFrameTime(t) - t;', '    let wait = this._hasNewTime && this._isLoaded() ? 0 : this.nextFrameTime(t) - t;');
rep('    this._hadMotion = false;\n', '    this._hadMotion = false;\n    this._movers = [];\n    this._hiders = [];\n');
if (missed.length > 0) throw new Error(missed.join(' | '));
fs.writeFileSync(path.join(ROOT, 'scratch', `pxl_both${NAME}.js`), s);
console.log(`scratch/pxl_both${NAME}.js`);
