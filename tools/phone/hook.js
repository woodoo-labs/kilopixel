// The first script of a page under test (receive.js puts it there): collects what the page writes to the console, for
// the phone page (page.html) to send. A phone has no console to look at.
window.phoneLog = [];
(() => {
  const add = (text) => { if (window.phoneLog.length < 100) window.phoneLog.push(text.slice(0, 500)); };
  for (const level of ['warn', 'error']) {
    const original = console[level];
    console[level] = function(...args) {
      add(`${level}: ${args.map(String).join(' ')}`);
      original.apply(console, args);
    };
  }
  addEventListener('error', (event) => add(`exception: ${event.message} (${event.filename}:${event.lineno})`));
  addEventListener('unhandledrejection', (event) => add(`rejected: ${event.reason}`));
})();
