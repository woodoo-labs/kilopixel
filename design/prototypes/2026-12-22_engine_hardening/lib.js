// Shared by the probe pages: a scene of 500 px, pixels, frames
window.frames_ = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
window.scene = async (inner, n = 6) => { const box = document.createElement('div'); box.style.cssText = 'width:500px;'; document.body.prepend(box); box.innerHTML = `<pxl-stage alwaysrender ratio="2">${inner}</pxl-stage>`; await frames_(n); const s = box.querySelector('pxl-stage');
  return { box, s, q: (x) => box.querySelector(x), px: (x, y, l = 0) => { const L = box.querySelectorAll('pxl-layer')[l], k = s.unit * L.dpr; const d = L._ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data; return [...d].join(','); }, end: () => box.remove() }; };
window.probes = {}; window.runProbes = async () => { const out = {}; for (const k in probes) { console.log('--- ' + k); try { out[k] = await probes[k](); } catch (e) { out[k] = 'THREW ' + e; } } window.result = out; };
