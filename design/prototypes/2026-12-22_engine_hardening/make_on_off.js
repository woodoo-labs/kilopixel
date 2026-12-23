// node make_on_off.js: D7 b) as text replacements: every truthy value counts for closed, pie and anticlockwise. Writes scratch/pxl_d7.js, on the
// dist/pxl.js of commit 48febb1.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..'), TODAY = execSync('git show 48febb1:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }).toString();
let s;
const rep = (a, b) => { const c = s.split(a).length - 1; if (c !== 1) throw new Error(`${c}x instead of 1x: ${a.slice(0, 100)}`); s = s.replace(a, () => b); };
const save = (name) => fs.writeFileSync(path.join(ROOT, 'scratch', name), s);

s = TODAY;
rep('const isPie = pie === true;', 'const isPie = !!pie;');
rep('const isClosed = closed === true;', 'const isClosed = !!closed;');
rep('const isMirrored = anticlockwise === true;', 'const isMirrored = !!anticlockwise;');
rep('pie !== true && closed !== true &&', '!pie && !closed &&');
rep('const closed = this.values.closed === true;', 'const closed = !!this.values.closed;');
save('pxl_d7.js');
