// node make_mouse.js: B16 (the pointer starts in the middle of the stage) and toLocal(ref.<stage>, 'mouseX' | 'mouseY') (plan §3.1) as text
// replacements. Writes scratch/pxl_mouse.js (on the dist/pxl.js of commit 48febb1) and, after NO_S3=1 node make_engine.js, scratch/pxl_mouse_draft.js.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..'), TODAY = execSync('git show 48febb1:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }).toString();
let s;
const rep = (a, b) => { const c = s.split(a).length - 1; if (c !== 1) throw new Error(`${c}x instead of 1x: ${a.slice(0, 100)}`); s = s.replace(a, () => b); };
const save = (name) => fs.writeFileSync(path.join(ROOT, 'scratch', name), s);

const DRAFT = path.join(ROOT, 'scratch/pxl_trial_no_s3.js');
for (const [source, out] of [[TODAY, 'pxl_mouse.js'], [fs.existsSync(DRAFT) ? fs.readFileSync(DRAFT, 'utf8') : null, 'pxl_mouse_draft.js']]) {
if (source === null) continue;
s = source;
rep("  if (!targetNode.getGlobalMatrix) return 0; // pxl-stage: no frame\n\n  const callerParentGlobal = caller.parentContainer ? caller.parentContainer.getGlobalMatrix() : pxl._identityMatrix;\n", `  const callerParentGlobal = caller.parentContainer ? caller.parentContainer.getGlobalMatrix() : pxl._identityMatrix;
  if (!targetNode.getGlobalMatrix) { // pxl-stage: no frame, but its pointer has a place in the caller's space
    if (targetNode !== caller.stage || (prop !== 'mouseX' && prop !== 'mouseY')) return 0;
    const m = pxl.Matrix.invert(pxl._scratchMatrixA, callerParentGlobal), { mouseX, mouseY } = targetObj;
    return prop === 'mouseX' ? m[0] * mouseX + m[2] * mouseY + m[4] : m[1] * mouseX + m[3] * mouseY + m[5];
  }
`);
rep("'scaley', 'skewx', 'zoom'];", "'scaley', 'skewx', 'zoom', 'mouseX', 'mouseY'];");
rep('mouseX: 500, mouseY: 500, isHovered: false,', 'mouseX: 500, mouseY: 500 / this._parsedRatio || 500, isHovered: false,');
rep("      this.values.height = 1000 / this._parsedRatio;\n      pxl.markChanged(this);\n", "      this.values.height = 1000 / this._parsedRatio;\n      if (!this._hasPointer) this.values.mouseY = this.values.height / 2 || 500; // no pointer yet: the middle\n      pxl.markChanged(this);\n");
rep("    values.mouseX = this._x;\n    values.mouseY = this._y;\n    this._isMouseDirty = true;", "    values.mouseX = this._x;\n    values.mouseY = this._y;\n    this.stage._hasPointer = true;\n    this._isMouseDirty = true;");
save(out);
}
