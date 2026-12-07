// Builds scratch/examples_overview/index.html, a page for sorting the examples: every page in examples/ as a live tile with its title, date, size,
// the elements it uses and where it is referenced, plus keep / gallery / delete buttons (saved in localStorage).
// The choices stay in the browser; "Copy decisions" gives them as text. It changes and deletes no example.
// Usage: node tools/examples_overview.js, then open http://localhost:8124/scratch/examples_overview/ (dev server)
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

process.chdir(path.resolve(__dirname, '..'));

const sh = (cmd) => { try { return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const pages = fs.readdirSync('examples').filter((f) => f.endsWith('.html')).sort();

const data = pages.map((file) => {
  const source = fs.readFileSync(path.join('examples', file), 'utf8');
  const name = file.replace('.html', '');
  const title = (source.match(/<title>([^<]*)<\/title>/) || [, name])[1].trim();
  const date = sh(`git log -1 --format=%ad --date=short -- examples/${file}`);
  const created = sh(`git log --diff-filter=A --format=%ad --date=short -- examples/${file}`).split('\n').pop();
  const lines = source.split('\n').length;
  const tags = [...new Set([...source.matchAll(/<pxl-([a-z-]+)/g)].map((m) => m[1]))]
    .filter((t) => !['stage', 'layer'].includes(t)).sort();
  const features = [];
  if (/pxl-on-/.test(source)) features.push('handlers');
  if (/addEventListener|<script(?![^>]*src)/.test(source)) features.push('own script');
  if (/toLocal\(/.test(source)) features.push('toLocal');
  if (/filter="/.test(source)) features.push('filter');
  if (/(linear|radial|conic)\(/.test(source)) features.push('gradients');
  if (/arrow(start|end)=/.test(source)) features.push('arrows');
  const needle = file === "index.html" ? "examples/index.html" : file;
  const refs = sh(`git grep -l "${needle}" -- . ":!examples/${file}" ":!design/archive" ":!design/done" ":!design/prototypes" ":!scratch"`)
    .split('\n').filter(Boolean);
  const historyRefs = sh(`git grep -l "${file}" -- design/done design/archive`).split('\n').filter(Boolean).length;
  return { file, name, title, date, created, lines, tags, features, refs, historyRefs };
});

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Examples overview (${data.length} pages)</title>
<style>
  :root { color-scheme: light dark; --bg: #f8fafc; --card: #fff; --line: #e2e8f0; --muted: #64748b; --text: #0f172a; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0b1120; --card: #111827; --line: #1f2937; --muted: #94a3b8; --text: #e2e8f0; } }
  body { margin: 0; font: 14px/1.4 system-ui, sans-serif; background: var(--bg); color: var(--text); }
  header { position: sticky; top: 0; z-index: 2; background: var(--bg); border-bottom: 1px solid var(--line); padding: 12px 20px; display: flex; gap: 16px; align-items: center; flex-wrap: wrap; }
  header h1 { font-size: 18px; margin: 0 12px 0 0; }
  header .counts span { margin-right: 10px; }
  header button, header select { font: inherit; padding: 4px 10px; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; padding: 20px; }
  .tile { background: var(--card); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; }
  .tile[data-choice="keep"] { outline: 3px solid #22c55e; }
  .tile[data-choice="gallery"] { outline: 3px solid #a855f7; }
  .tile[data-choice="delete"] { outline: 3px solid #ef4444; opacity: 0.6; }
  .frame { position: relative; height: 200px; overflow: hidden; background: #000; }
  .frame iframe { position: absolute; top: 0; left: 0; width: 1000px; height: 625px; border: 0; transform: scale(0.32); transform-origin: 0 0; pointer-events: none; }
  .frame .load { position: absolute; inset: 0; display: grid; place-items: center; color: #94a3b8; cursor: pointer; }
  .info { padding: 10px 12px; display: grid; gap: 4px; flex: 1; }
  .info .name { font-weight: 600; }
  .info .name a { color: inherit; }
  .meta, .refs { color: var(--muted); font-size: 12px; }
  .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  .tags span { font-size: 11px; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--line); }
  .refs b { color: #f59e0b; font-weight: 600; }
  .choices { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); }
  .choices button { font: inherit; padding: 8px 0; border: 0; background: transparent; color: var(--text); cursor: pointer; }
  .choices button + button { border-left: 1px solid var(--line); }
  .choices button.on[data-v="keep"] { background: #22c55e33; }
  .choices button.on[data-v="gallery"] { background: #a855f733; }
  .choices button.on[data-v="delete"] { background: #ef444433; }
  textarea { width: 100%; height: 120px; font: 12px monospace; }
  #out { display: none; padding: 0 20px 20px; }
</style>
</head>
<body>
<header>
  <h1>Examples overview</h1>
  <span class="counts" id="counts"></span>
  <label>Show <select id="filter">
    <option value="all">all</option><option value="open">undecided</option><option value="keep">keep</option>
    <option value="gallery">gallery</option><option value="delete">delete</option><option value="referenced">referenced</option>
  </select></label>
  <label><input type="checkbox" id="live"> live previews</label>
  <button id="export">Copy decisions</button>
  <button id="reset">Clear decisions</button>
</header>
<div id="out"><p>Copied to the clipboard; paste it into the chat:</p><textarea id="outText" readonly></textarea></div>
<main id="grid"></main>
<script>
const PAGES = ${JSON.stringify(data)};
const KEY = 'kilopixel-examples-overview';
const choices = JSON.parse(localStorage.getItem(KEY) || '{}');
const save = () => localStorage.setItem(KEY, JSON.stringify(choices));
const grid = document.getElementById('grid');
const live = document.getElementById('live');

function preview(tile, page) {
  const frame = tile.querySelector('.frame');
  frame.innerHTML = '<iframe loading="lazy" src="/examples/' + page.file + '" title="' + page.name + '"></iframe>';
}

for (const page of PAGES) {
  const tile = document.createElement('article');
  tile.className = 'tile';
  tile.dataset.file = page.file;
  tile.innerHTML =
    '<div class="frame"><div class="load">click for a preview</div></div>' +
    '<div class="info">' +
      '<div class="name"><a href="/examples/' + page.file + '" target="_blank">' + page.name + '</a> · ' + page.title.replace(/</g, '&lt;') + '</div>' +
      '<div class="meta">created ' + page.created + ' · changed ' + page.date + ' · ' + page.lines + ' lines</div>' +
      '<div class="tags">' + page.tags.map((t) => '<span>' + t + '</span>').join('') + page.features.map((t) => '<span>' + t + '</span>').join('') + '</div>' +
      '<div class="refs">' + (page.refs.length ? '<b>referenced:</b> ' + page.refs.join(', ') : 'not referenced') +
        (page.historyRefs ? ' · in ' + page.historyRefs + ' old plan(s)' : '') + '</div>' +
    '</div>' +
    '<div class="choices"><button data-v="keep">keep</button><button data-v="gallery">gallery</button><button data-v="delete">delete</button></div>';
  tile.querySelector('.load').addEventListener('click', () => preview(tile, page));
  for (const button of tile.querySelectorAll('.choices button')) {
    button.addEventListener('click', () => {
      const v = button.dataset.v;
      if (choices[page.file] === v) delete choices[page.file]; else choices[page.file] = v;
      save();
      update();
    });
  }
  grid.append(tile);
}

live.addEventListener('change', () => {
  if (!live.checked) return;
  for (const tile of grid.children) {
    if (!tile.querySelector('iframe')) preview(tile, PAGES.find((p) => p.file === tile.dataset.file));
  }
});

document.getElementById('filter').addEventListener('change', update);
document.getElementById('reset').addEventListener('click', () => {
  if (!confirm('Clear all decisions?')) return;
  for (const k of Object.keys(choices)) delete choices[k];
  save();
  update();
});
document.getElementById('export').addEventListener('click', async () => {
  const groups = { keep: [], gallery: [], delete: [], undecided: [] };
  for (const page of PAGES) groups[choices[page.file] || 'undecided'].push(page.name);
  const text = Object.entries(groups).map(([k, v]) => k + ' (' + v.length + '): ' + v.join(', ')).join('\\n');
  document.getElementById('out').style.display = 'block';
  document.getElementById('outText').value = text;
  try { await navigator.clipboard.writeText(text); } catch {}
});

function update() {
  const filter = document.getElementById('filter').value;
  const counts = { keep: 0, gallery: 0, delete: 0 };
  for (const tile of grid.children) {
    const page = PAGES.find((p) => p.file === tile.dataset.file);
    const choice = choices[page.file] || '';
    if (choice) counts[choice]++;
    tile.dataset.choice = choice;
    for (const b of tile.querySelectorAll('.choices button')) b.classList.toggle('on', b.dataset.v === choice);
    tile.hidden = !(filter === 'all' || (filter === 'open' && !choice) || filter === choice || (filter === 'referenced' && page.refs.length));
  }
  const open = PAGES.length - counts.keep - counts.gallery - counts.delete;
  document.getElementById('counts').innerHTML =
    '<span>' + PAGES.length + ' pages</span><span>keep ' + counts.keep + '</span><span>gallery ' + counts.gallery +
    '</span><span>delete ' + counts.delete + '</span><span>undecided ' + open + '</span>';
}
update();
</script>
</body>
</html>
`;
fs.mkdirSync('scratch/examples_overview', { recursive: true });
fs.writeFileSync('scratch/examples_overview/index.html', html);
console.log(`${data.length} pages written to scratch/examples_overview/index.html`);
console.log(data.filter((d) => d.refs.length).map((d) => `${d.name}: ${d.refs.join(', ')}`).join('\n'));
