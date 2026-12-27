// Minimal static file server for local development (no dependencies).
// Usage: node tools/serve.js  → serves the repo root on http://localhost:8124 (/ redirects to /docs/)
// /@<commit>/<path> serves the same page on the engine built at that commit, e.g. /@HEAD/examples/test57.html
// (tools/compare.html shows both side by side).
// /phone is the test page for a phone in the same network (tools/phone/).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const phone = require('./phone/receive.js');

const PORT = 8124;
const root = path.resolve(__dirname, '..');
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.zip': 'application/zip'
};

http.createServer((req, res) => {
  const [rawPath, query = ''] = req.url.split('?');
  let urlPath = decodeURIComponent(rawPath);
  if (phone.handle(req, res, urlPath, query)) return;
  // Redirect (not rewrite) so relative links in the docs resolve against /docs/
  if (urlPath === '/') { res.writeHead(302, { Location: '/docs/' }); res.end(); return; }
  // /@<commit>/<path>: the file on disk, but the engine bundle (pxl.js, pxl.min.js) as built at that commit. Relative
  // script paths keep the prefix: ../dist/pxl.min.js from /@HEAD/examples/ is /@HEAD/dist/pxl.min.js. Pages that load
  // /dist/pxl.min.js (the prototypes) get today's engine.
  const atCommit = urlPath.match(/^\/@([\w.~^]+)(\/.*)$/);
  if (atCommit) {
    const [, commit, rest] = atCommit;
    if (/\/pxl(\.min)?\.js$/.test(rest)) {
      execFile('git', ['show', `${commit}:${rest.slice(1)}`], { cwd: root, encoding: 'buffer', maxBuffer: 1 << 26 }, (err, data) => {
        if (err) { res.writeHead(404); res.end(`Not in git at ${commit}: ${rest}`); return; }
        res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
        res.end(data);
      });
      return;
    }
    urlPath = rest;
  }
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const filePath = path.join(root, urlPath);
  if (!filePath.startsWith(root)) { res.writeHead(403); res.end(); return; }

  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const extension = path.extname(filePath);
    if (extension === '.html' && phone.isUnderTest(query)) data = phone.withHook(data.toString('utf8'));
    res.writeHead(200, { 'Content-Type': types[extension] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`Serving ${root} on http://localhost:${PORT}`);
  console.log(`Phone test page: ${phone.addresses(PORT).join(' or ') || 'no network'}`);
});
