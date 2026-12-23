// node make_text_size.js: ref.<text>.w and h (TODO "Text: Readable Size") as text replacements: w is the width of the widest line, as canvas
// measureText().width, h its lines × size × lineheight. Writes scratch/pxl_textsize.js, on the dist/pxl.js of commit 48febb1.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..'), TODAY = execSync('git show 48febb1:dist/pxl.js', { cwd: ROOT, maxBuffer: 1e8 }).toString();
let s;
const rep = (a, b) => { const c = s.split(a).length - 1; if (c !== 1) throw new Error(`${c}x instead of 1x: ${a.slice(0, 100)}`); s = s.replace(a, () => b); };
const save = (name) => fs.writeFileSync(path.join(ROOT, 'scratch', name), s);

s = TODAY;
rep("    this._hasInk = false; // true only if", "    this._advance = 0; // width of the widest line\n    Object.defineProperty(this.values, 'w', { get: () => this.isMeasured() ? this._advance : 0, enumerable: false });\n    Object.defineProperty(this.values, 'h', { get: () => this.isMeasured() ? this._lines.length * this.values.size * this.values.lineheight : 0, enumerable: false });\n    this._hasInk = false; // true only if");
rep("      let maxDescent = 0;\n", "      let maxDescent = 0;\n      this._advance = 0;\n");
rep("        const left = metrics.actualBoundingBoxLeft * squeeze;", "        this._advance = Math.max(this._advance, metrics.width * squeeze);\n        const left = metrics.actualBoundingBoxLeft * squeeze;");
rep("  // The box of an isolated text comes from its layout,", "  isMeasured() {\n    return !!this.parentLayer && this.parentLayer.prepareShape(this);\n  }\n\n  // The box of an isolated text comes from its layout,");
rep("  pxl._fontGeneration++;\n", "  pxl._fontGeneration++;\n  for (const stage of pxl.stages) for (const text of stage.querySelectorAll('pxl-text[id]')) if (text.values) pxl.markChanged(text);\n");
save('pxl_textsize.js');
