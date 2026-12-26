// Runs the build checks (tools/check_build.js), the test pages in tests/ and the sweep of every docs and example
// page for console messages (docs pages with the scene checker, dist/pxl.check.js), in headless Chrome or Edge, without
// npm packages (design/done/2026-11-15_testing_plan.md §5). With --browser, the test pages in another browser.
//
// Usage: node tools/run_tests.js [--tests] [--slow] [--sweep] [--smoke] [--types] [--page <path>] [--grep <text>] [--repeat <n>] [--verbose]
//        node tools/run_tests.js --browser firefox|iphone [--tests] [--smoke] [--grep <text>] [--verbose]
//   (no option)      everything: build checks, all test pages, the sweep (before a commit, and in CI)
//   --tests          build checks and the quick test pages (after a build; without the slow pages)
//   --slow           with --tests: also the slow test pages (tests/scaling.html, about 20 s)
//   --sweep          only the page sweep
//   --smoke          the framework smoke pages in tests/smoke/ (React, Vue, Tailwind, loaded from CDNs: needs
//                    internet; never part of the other runs or CI). Alone: only them; with --tests: both
//   --types          the TypeScript definitions (dist/types/) against the real framework types (tests/types/;
//                    needs npm ci there once per laptop; never part of the other runs or CI). Combines like --smoke
//   --page <path>    sweep one page, e.g. docs/circle.html (can be repeated)
//   --browser <name> only the test pages, in this browser, in real time. firefox: about two minutes. iphone: Safari in
//                    the iPhone simulator that is already running on this Mac, 10 to 30 minutes
//                    (.github/workflows/iphone.yml). With --tests without the slow pages, with --smoke the smoke pages
//   --grep <text>    only tests whose name or section contains the text (passed to the pages as ?grep=)
//   --repeat <n>     run the test pages n times (finds flaky tests)
//   --verbose        list every test, and the console messages of the test pages
// Exit code: 0 all passed, 1 failures, 2 setup problem (no browser, server didn't start).
//
// Test pages run in their own headless browser process with --virtual-time-budget: timers run as fast as the page
// allows, so the result doesn't depend on a visible window, and waits in tests cost no real time. Animation frames
// don't follow the virtual time: a wait() can pass without any frame, and a frame requested before it can run at
// any point of it. Awaiting a frame doesn't help either: the virtual time jumps to the next timer meanwhile (the
// test's timeout). Tests that count frames therefore render by hand or keep the stage's frames out.
// Other browsers have no virtual time and only need to open a link: tests/all.html runs the test pages in real time and
// sends each result to a small server here.
// The sweep runs in one browser with several tabs over the DevTools protocol, in real time: browser processes
// start one after another (measured on Windows: 6 at once take as long as 6 in a row), tabs load in parallel.
// Without WebSocket (Node < 22) the sweep falls back to one process per page, without the scene checker. Starts the dev server
// (tools/serve.js) if it isn't running.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'http://localhost:8124/';
const TEST_BUDGET = 120000;  // virtual ms for a test page
const SWEEP_BUDGET = 4000;   // virtual ms for a docs or example page (fallback): load, fonts, some animation
const SWEEP_SETTLE = 1500;   // real ms a sweep tab keeps running after its load event
const REAL_TIMEOUT = 120000; // real ms before a browser process counts as hanging
const PAGE_TIMEOUT = 30000;  // real ms before a sweep tab counts as hanging
const TABS = 6;

// =========================================================================
// Options
// =========================================================================

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const values = (name) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const pagesToSweep = values('--page');
const onlyTests = flag('--tests'), onlySweep = flag('--sweep') || pagesToSweep.length > 0;
const onlyExtra = (flag('--smoke') || flag('--types')) && !onlyTests && !onlySweep;
const options = {
  tests: onlyTests || (!onlySweep && !onlyExtra),
  sweep: onlySweep || (!onlyTests && !onlyExtra),
  smoke: flag('--smoke'),
  types: flag('--types'),
  // The slow pages run in the full run; with --tests only on request
  slow: !onlyTests || flag('--slow'),
  browser: value('--browser'),
  grep: value('--grep'),
  repeat: Math.max(1, Number(value('--repeat')) || 1),
  verbose: flag('--verbose')
};

// Test pages that take long (scaling measurements); left out of a quick run (--tests)
const SLOW_PAGES = new Set(['tests/scaling.html']);

// =========================================================================
// Browser and dev server
// =========================================================================

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'
];

// For --browser. args: how the browser opens a link with a profile of its own; atOnce: how many run side by side (more
// would slow each other down, and tests in real time can feel that); limit: ms before a page counts as hanging
const OTHER_BROWSERS = {
  firefox: {
    paths: ['C:/Program Files/Mozilla Firefox/firefox.exe', 'C:/Program Files (x86)/Mozilla Firefox/firefox.exe',
      '/Applications/Firefox.app/Contents/MacOS/firefox', '/usr/bin/firefox', '/snap/bin/firefox'],
    args: (profile, url) => ['--headless', '--no-remote', '--profile', profile, url],
    atOnce: 3,
    limit: 240000
  },
  iphone: {
    paths: ['/usr/bin/xcrun'],
    args: (profile, url) => ['simctl', 'openurl', 'booted', url],
    atOnce: 1,
    limit: 900000
  }
};

function findBrowser(paths) {
  if (process.env.PXL_BROWSER) return process.env.PXL_BROWSER;
  return paths.find((p) => fs.existsSync(p)) || null;
}

function isServerUp() {
  return new Promise((resolve) => {
    require('http').get(BASE + 'tests/runner.js', (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    }).on('error', () => resolve(false));
  });
}

// Returns the server process if this run started it (stopped at the end), or null if one was already running
async function ensureServer() {
  if (await isServerUp()) return null;
  const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.js')], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (await isServerUp()) return server;
  }
  server.kill();
  throw new Error(`the dev server didn't start on ${BASE} (is port 8124 used by another program?)`);
}

// GitHub's Ubuntu machines don't allow Chrome's sandbox (no unprivileged user namespaces); CI sets CI=true.
// Only there: locally the pages come from our own dev server, but the sandbox stays on anyway.
const BROWSER_FLAGS = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--hide-scrollbars', '--mute-audio', '--window-size=1280,2000', ...(process.env.CI ? ['--no-sandbox'] : [])];

// =========================================================================
// One page in its own browser process
// =========================================================================

let browserPath = null;
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-tests-')); // profiles live here, never the user's
let profileCount = 0;

// Loads url and resolves to { dom, messages }: the page's DOM after the virtual time budget, and its console
// messages (console calls and uncaught errors, as the browser logs them to stderr)
function load(url, budget) {
  const profile = path.join(tempRoot, `p${profileCount++}`);
  return new Promise((resolve) => {
    const child = spawn(browserPath, [
      ...BROWSER_FLAGS, `--user-data-dir=${profile}`, '--enable-logging=stderr', '--v=0',
      `--virtual-time-budget=${budget}`, '--dump-dom', url
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let dom = '', log = '';
    child.stdout.on('data', (chunk) => { dom += chunk; });
    child.stderr.on('data', (chunk) => { log += chunk; });
    const timer = setTimeout(() => child.kill(), REAL_TIMEOUT);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const messages = log.split('\n').filter((line) => line.includes(':CONSOLE'))
        .map((line) => line.replace(/^.*?:CONSOLE:\d+\]\s*/, '').trim());
      if (signal) messages.push(`the page didn't finish within ${REAL_TIMEOUT / 1000} s`);
      resolve({ dom, messages });
    });
  });
}

// Opens page in another browser (--browser) and resolves to what tests/all.html sends back: the report (null: none
// came) and the browser's name for itself (agent)
async function loadInOtherBrowser(page) {
  const { args, limit } = OTHER_BROWSERS[options.browser];
  const profile = path.join(tempRoot, `p${profileCount++}`);
  fs.mkdirSync(profile);
  let received;
  const result = new Promise((resolve) => { received = resolve; });
  const receiver = require('http').createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; }).on('end', () => {
      response.end();
      if (request.method === 'POST') received(JSON.parse(body));
    });
  });
  await new Promise((resolve) => receiver.listen(0, 'localhost', resolve));
  const url = `${BASE}tests/all.html?pages=${page}&grep=${encodeURIComponent(options.grep || '')}` +
    `&limit=${limit}&report=http://localhost:${receiver.address().port}/`;
  const child = spawn(browserPath, args(profile, url), { stdio: 'ignore' });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const timer = setTimeout(() => received({ report: null }), limit + 20000);
  const answer = await result;
  clearTimeout(timer);
  receiver.close();
  // On Windows the started process is only a launcher: end it with the browser it has started
  if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill();
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
  return answer;
}

// Runs fn(item, worker) over items with the given workers, one item per worker at a time; results in item order
async function parallel(items, workers, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(workers.map(async (worker) => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], worker);
    }
  }));
  return results;
}

// =========================================================================
// Sweep: one browser, several tabs, over the DevTools protocol
// =========================================================================

class Browser {
  static async start() {
    const profile = path.join(tempRoot, 'sweep');
    const child = spawn(browserPath, [...BROWSER_FLAGS, '--remote-debugging-port=0', `--user-data-dir=${profile}`,
      'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const endpoint = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('the browser printed no DevTools address')), 20000);
      child.stderr.on('data', (chunk) => {
        output += chunk;
        const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
      child.on('exit', () => reject(new Error('the browser exited at start')));
    });
    const browser = new Browser(child, new WebSocket(endpoint));
    await new Promise((resolve, reject) => {
      browser.socket.addEventListener('open', resolve, { once: true });
      browser.socket.addEventListener('error', () => reject(new Error('no DevTools connection')), { once: true });
    });
    return browser;
  }

  constructor(child, socket) {
    this.child = child;
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject, method } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      } else if (message.method) {
        for (const listener of this.listeners) listener(message);
      }
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }

  // A tab of its own (a new window, so it is never a throttled background tab)
  async openTab() {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    await this.send('Runtime.enable', {}, sessionId);
    await this.send('Log.enable', {}, sessionId);
    await this.send('Page.enable', {}, sessionId);
    return sessionId;
  }

  // Loads url in the tab and resolves to { messages, external }: console calls, uncaught errors and browser log
  // errors / warnings (failed requests) until SWEEP_SETTLE ms after the load event. Network errors for files on
  // other servers (CDNs, web fonts) go to `external`: without internet every docs page has them, and they say
  // nothing about the page. HTTP errors (404) from any server stay messages. script runs in the page after its load
  // event (the scene checker, whose findings are console messages).
  async load(sessionId, url, script = null) {
    const messages = [];
    const external = [];
    let loaded;
    const loadEvent = new Promise((resolve) => { loaded = resolve; });
    const listener = (message) => {
      if (message.sessionId !== sessionId) return;
      const p = message.params;
      if (message.method === 'Runtime.consoleAPICalled' && p.type !== 'debug') {
        const text = p.args.map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type)).join(' ');
        messages.push(`console.${p.type}: ${text}`);
      } else if (message.method === 'Runtime.exceptionThrown') {
        // First line of the message, plus where it was thrown (the stack would take several lines)
        const d = p.exceptionDetails;
        const text = ((d.exception && d.exception.description) || d.text).split('\n')[0];
        messages.push(`uncaught: ${text}${d.url ? ` (${d.url}:${d.lineNumber + 1})` : ''}`);
      } else if (message.method === 'Log.entryAdded' && (p.entry.level === 'error' || p.entry.level === 'warning')) {
        // The browser asks for /favicon.ico on its own; the pages don't declare one
        if (p.entry.url && p.entry.url.endsWith('/favicon.ico')) return;
        if (p.entry.url && !p.entry.url.startsWith(BASE) && p.entry.text.includes('net::ERR_')) {
          external.push(p.entry.url);
          return;
        }
        messages.push(`${p.entry.level}: ${p.entry.text}${p.entry.url ? ` (${p.entry.url})` : ''}`);
      } else if (message.method === 'Page.loadEventFired') {
        loaded();
      }
    };
    this.listeners.add(listener);
    try {
      await this.send('Page.navigate', { url }, sessionId);
      const hung = new Promise((resolve) => setTimeout(() => resolve('hung'), PAGE_TIMEOUT));
      if (await Promise.race([loadEvent, hung]) === 'hung') {
        messages.push(`no load event within ${PAGE_TIMEOUT / 1000} s`);
      } else {
        if (script !== null) await this.send('Runtime.evaluate', { expression: script }, sessionId);
        await new Promise((resolve) => setTimeout(resolve, SWEEP_SETTLE));
      }
      return { messages, external };
    } finally {
      this.listeners.delete(listener);
    }
  }

  async close() {
    try {
      await Promise.race([this.send('Browser.close'), new Promise((resolve) => setTimeout(resolve, 2000))]);
    } catch (e) {
      // already closed
    }
    this.socket.close();
    // Wait for the exit: the browser holds its profile folder until then
    const exited = new Promise((resolve) => this.child.once('exit', resolve));
    if (this.child.exitCode === null) this.child.kill();
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
    // Helper processes of the browser may keep its stderr open: don't let them keep Node running
    this.child.stderr.destroy();
    this.child.unref();
  }
}

// =========================================================================
// Runs
// =========================================================================

const htmlFiles = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.html')).sort()
  .map((f) => `${dir}/${f}`).filter((page) => page !== 'tests/all.html'); // opens the others, has no tests itself
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const pad = (text, width) => text + ' '.repeat(Math.max(1, width - text.length));
const MARKS = { passed: '✓', failed: '✗', known: '○', fixed: '!' };

// tests/runner.js writes the report as JSON into <script id="test-results"> at the end of the page
function readReport(dom) {
  const match = dom.match(/<script type="application\/json" id="test-results">([\s\S]*?)<\/script>/);
  return match ? JSON.parse(match[1]) : null;
}

// tools/check_build.js: checks of build.js, build output up to date, sizes in the docs (no browser needed)
function runBuildChecks() {
  const start = Date.now();
  const { passed, total, failures } = require('./check_build.js').runChecks();
  console.log(`  ${pad('build checks', 30)}${pad(`${passed}/${total} passed`, 30)}${seconds(Date.now() - start)}`);
  for (const f of failures) console.log(`      ✗ ${f.name} — ${f.error}`);
  return failures.length;
}

// Prints a test page's result and returns the number of failures; messages: its console messages
function printReport(page, report, messages, ms) {
  if (!report) {
    console.log(`  ${pad(page, 30)}no result (the page didn't call runTests() or didn't finish)`);
    for (const m of messages) console.log(`      ${m.slice(0, 300)}`);
    return 1;
  }
  let failures = 0, lastSection = null;
  const summary = `${report.passed}/${report.total} passed` + (report.known ? `, ${report.known} known` : '');
  console.log(`  ${pad(page, 30)}${pad(summary, 30)}${seconds(ms)}`);
  for (const r of report.results) {
    if (r.status === 'failed' || r.status === 'fixed') failures++;
    if (!options.verbose && (r.status === 'passed' || r.status === 'known')) continue;
    if (r.section !== lastSection) console.log(`    ${(lastSection = r.section) || 'Tests'}`);
    console.log(`      ${MARKS[r.status]} ${r.name}${r.error ? ` — ${r.error}` : ''}`);
  }
  if (options.verbose) for (const m of messages) console.log(`      console: ${m.slice(0, 300)}`);
  return failures;
}

// The test pages in another browser, a few at once; the slow ones measure times, so they run alone afterwards
async function runInOtherBrowser(pages) {
  let failures = 0, version = null;
  const run = async (page) => {
    const start = Date.now(), { report, agent } = await loadInOtherBrowser(page);
    if (agent && !version) console.log(`  ${version = agent.match(/(Firefox|Version)\/[\d.]+/)?.[0] ?? agent}`);
    failures += printReport(page, report, [], Date.now() - start);
  };
  await parallel(pages.filter((page) => !SLOW_PAGES.has(page)), new Array(OTHER_BROWSERS[options.browser].atOnce).fill(null), run);
  for (const page of pages) if (SLOW_PAGES.has(page)) await run(page);
  return failures;
}

// pages: the test pages in tests/ (without the slow ones unless asked), or the smoke pages in tests/smoke/
async function runTestPages(pages) {
  let failures = 0;
  const query = options.grep ? `?grep=${encodeURIComponent(options.grep)}` : '';
  for (let round = 1; round <= options.repeat; round++) {
    if (options.repeat > 1) console.log(`Round ${round} of ${options.repeat}`);
    for (const page of pages) {
      const start = Date.now();
      const { dom, messages } = await load(BASE + page + query, TEST_BUDGET);
      failures += printReport(page, readReport(dom), messages, Date.now() - start);
    }
  }
  return failures;
}

// tests/types/check.js: the TypeScript definitions against the real framework types (no browser needed)
function runTypeChecks() {
  const start = Date.now();
  let results;
  try {
    results = require('../tests/types/check.js').runTypeChecks();
  } catch (error) {
    console.log(`  ${pad('TypeScript definitions', 30)}not run: ${error.message}`);
    return 1;
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`  ${pad('TypeScript definitions', 30)}${pad(`${passed}/${results.length} passed`, 30)}${seconds(Date.now() - start)}`);
  for (const r of results) {
    if (r.ok && !options.verbose) continue;
    console.log(`      ${r.ok ? MARKS.passed : MARKS.failed} ${r.name}`);
    if (!r.ok) for (const line of r.output.split('\n').slice(0, 10)) console.log(`          ${line.slice(0, 200)}`);
  }
  return results.length - passed;
}

async function runSweep() {
  const pages = pagesToSweep.length > 0 ? pagesToSweep : [...htmlFiles('docs'), ...htmlFiles('docs/gallery'), ...htmlFiles('examples')];
  const start = Date.now();
  let loaded, how;
  if (typeof WebSocket === 'undefined') {
    how = 'one process per page, Node < 22: failed requests not seen';
    loaded = await parallel(pages, [null], (page) => load(BASE + page, SWEEP_BUDGET));
  } else {
    how = `${TABS} tabs`;
    const browser = await Browser.start();
    try {
      const tabs = [];
      for (let i = 0; i < Math.min(TABS, pages.length); i++) tabs.push(await browser.openTab());
      // Only docs pages: examples are also test pages, and may do such things on purpose
      const checker = fs.readFileSync(path.join(ROOT, 'dist/pxl.check.js'), 'utf8');
      loaded = await parallel(pages, tabs, (page, tab) => browser.load(tab, BASE + page, page.startsWith('docs/') ? checker : null));
    } finally {
      await browser.close();
    }
  }
  const noisy = pages.filter((page, i) => loaded[i].messages.length > 0);
  const label = pages.length === 1 ? `Page ${pages[0]}` : `Page sweep: ${pages.length} pages`;
  console.log(`  ${pad(label, 30)}${pad(`${noisy.length} with console messages`, 30)}` +
    `${seconds(Date.now() - start)} (${how})`);
  pages.forEach((page, i) => {
    if (loaded[i].messages.length === 0) return;
    console.log(`    ${page}`);
    for (const m of [...new Set(loaded[i].messages)]) console.log(`      ${m.slice(0, 300)}`);
  });

  // A note, not a failure: usually no internet (the fallback without WebSocket doesn't see requests at all)
  const offline = pages.filter((page, i) => loaded[i].external && loaded[i].external.length > 0);
  if (offline.length > 0) {
    const hosts = new Set(offline.flatMap((page) => loaded[pages.indexOf(page)].external.map((u) => new URL(u).host)));
    console.log(`  Note: ${offline.length} page(s) couldn't load files from ${[...hosts].join(', ')} ` +
      '(no internet?). Not counted as failures; run again online to check those files.');
  }
  return noisy.length;
}

async function main() {
  if (options.browser && !OTHER_BROWSERS[options.browser]) {
    console.error(`--browser knows ${Object.keys(OTHER_BROWSERS).join(', ')}, not "${options.browser}".`);
    process.exitCode = 2;
    return;
  }
  browserPath = findBrowser(options.browser ? OTHER_BROWSERS[options.browser].paths : BROWSERS);
  if (!browserPath) {
    console.error(`No ${options.browser || 'Chrome or Edge'} found. Install one, or set PXL_BROWSER to the browser executable.`);
    process.exitCode = 2;
    return;
  }

  let server = null;
  let failures = 0;
  try {
    server = await ensureServer();
    console.log(`Kilopixel tests: ${path.basename(browserPath)}` + (server ? ', dev server started for this run' : ''));
    const runPages = options.browser ? runInOtherBrowser : runTestPages;
    if (options.tests && !options.browser) failures += runBuildChecks();
    if (options.tests) {
      if (!options.slow) console.log(`  (left out: ${[...SLOW_PAGES].join(', ')}; add --slow, or run without --tests)`);
      failures += await runPages(htmlFiles('tests').filter((page) => options.slow || !SLOW_PAGES.has(page)));
    }
    if (options.smoke) {
      console.log('  Smoke pages (frameworks from CDNs, needs internet):');
      failures += await runPages(htmlFiles('tests/smoke'));
    }
    if (options.types) failures += runTypeChecks();
    if (options.sweep && !options.browser) failures += await runSweep();
    console.log(failures === 0 ? 'All passed.' : `FAILED: ${failures} problem(s).`);
    process.exitCode = failures === 0 ? 0 : 1;
  } catch (error) {
    console.error(`Setup problem: ${error.message}`);
    process.exitCode = 2;
  } finally {
    if (server) server.kill();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch (e) {
      // A profile that a browser helper still holds: one try only (retries cost seconds); it is in the
      // system's temp folder, which is cleaned up later
    }
  }
}

// Exit as soon as the run and its cleanup are done: a closing WebSocket or a browser helper process would otherwise
// keep Node waiting for up to half a minute
main().then(() => process.exit(process.exitCode));
