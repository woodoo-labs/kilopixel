// The phone page's part of the dev server (tools/serve.js); what it is for: show.js.
//   GET  /phone          the page (page.html)
//   GET  /phone/current  the test to show, written by show.js, as JSON
//   POST /phone/result   a message of the page: saved in scratch/phone/results/, its pictures as files next to it
// A page under test is opened with ?phone=…: withHook() puts hook.js before its own scripts.
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = path.resolve(__dirname, '../../scratch/phone');
const RESULTS = path.join(DIR, 'results');
const PAGE = path.join(__dirname, 'page.html');
const MAX_BYTES = 60e6; // of one message
let lastSeen = 0; // when a phone last asked for the test
let number = 0; // of messages, for file names

function readJson(name) {
  try { return JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')); } catch { return {}; }
}

function respond(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

// A test is done with its answer, or with its value, or with its pictures if neither is asked for: the page then
// doesn't offer it as new when it is opened again
function isDone(message) {
  if (message.question) return message.kind === 'answer';
  return message.kind === (message.asksForData ? 'data' : 'pictures');
}

// Pictures arrive as data URLs. All file names are made here: nothing from the page becomes a path.
function save(message) {
  fs.mkdirSync(RESULTS, { recursive: true });
  const name = `${new Date().toISOString().replace(/[:.]/g, '-')}_${++number}`, pictures = [];
  for (const { url, ...rest } of Array.isArray(message.pictures) ? message.pictures : []) {
    const match = String(url).match(/^data:image\/(png|jpeg|webp|heic|heif);base64,([A-Za-z0-9+/=]+)$/);
    if (match === null) continue;
    const file = `${name}_${pictures.length + 1}.${match[1]}`;
    fs.writeFileSync(path.join(RESULTS, file), Buffer.from(match[2], 'base64'));
    pictures.push({ ...rest, file });
  }
  if (isDone(message)) fs.writeFileSync(path.join(DIR, 'done.json'), JSON.stringify({ id: message.test, at: Date.now() }));
  // Last, and under its final name only when complete: show.js waits for it
  const target = path.join(RESULTS, `${name}.json`);
  fs.writeFileSync(`${target}.part`, JSON.stringify({ ...message, received: new Date().toISOString(), pictures }, null, 1));
  fs.renameSync(`${target}.part`, target);
}

function receive(req, res) {
  // Only from the page itself: another website that is open in a browser here could otherwise send files, too
  let origin = '';
  try { origin = new URL(req.headers.origin).host; } catch {}
  if (origin !== req.headers.host) { respond(res, 403, 'text/plain', 'Only from the phone page'); return; }
  const parts = [];
  let size = 0;
  req.on('data', (part) => {
    size += part.length;
    if (size <= MAX_BYTES) { parts.push(part); return; }
    respond(res, 413, 'text/plain', 'Too large');
    req.destroy();
  });
  req.on('end', () => {
    try {
      save(JSON.parse(Buffer.concat(parts).toString('utf8')));
      respond(res, 200, 'text/plain', 'ok');
    } catch (error) {
      respond(res, 400, 'text/plain', String(error));
    }
  });
}

// True: the request was for the phone page and is answered
exports.handle = function(req, res, urlPath, query) {
  if (urlPath === '/phone' || urlPath === '/phone/') {
    respond(res, 200, 'text/html; charset=utf-8', fs.readFileSync(PAGE));
  } else if (urlPath === '/phone/current') {
    if (query !== 'peek') lastSeen = Date.now(); // show.js only looks whether a phone is there
    const test = readJson('current.json'), done = readJson('done.json');
    const doneAt = done.id !== undefined && done.id === test.id ? done.at : null;
    respond(res, 200, 'application/json', JSON.stringify({ ...test, doneAt, lastSeen, version: fs.statSync(PAGE).mtimeMs }));
  } else if (urlPath === '/phone/result') {
    if (req.method === 'POST') receive(req, res);
    else respond(res, 405, 'text/plain', 'POST only');
  } else {
    return false;
  }
  return true;
};

exports.isUnderTest = (query) => /(^|&)phone=/.test(query);

// After <head>, or after the doctype of a page without one: a script before the doctype means quirks mode
exports.withHook = function(html) {
  const place = html.match(/<head[^>]*>/i) ?? html.match(/<!doctype[^>]*>/i);
  const end = place === null ? 0 : place.index + place[0].length;
  return `${html.slice(0, end)}<script src="/tools/phone/hook.js"></script>${html.slice(end)}`;
};

// The page's addresses in the local network
exports.addresses = (port) => Object.values(os.networkInterfaces()).flat()
  .filter((net) => net.family === 'IPv4' && !net.internal).map((net) => `http://${net.address}:${port}/phone`);

exports.DIR = DIR;
exports.RESULTS = RESULTS;
