// Writes the example pages of the gallery prototype into examples/: one complete page per example, a square stage as
// large as the window allows. Sources, all with square stages already: the showcases of seven docs pages and two test
// pages without their telemetry (FPS counters, HUD layers). fromGallery() takes a picture of examples/gallery/, its
// markup made by JavaScript written out as plain HTML; none of them is square yet.
// The gallery puts several stages on one page, where ids are global (ref.<id>): the stage's id is the file name, and an
// id used in two examples stops the run (the check the plan asks for, §7).
// Usage: node design/prototypes/2026-12-16_gallery/make_examples.js
const fs = require('fs'), path = require('path'), vm = require('vm');

const repo = path.join(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(repo, file), 'utf8');
const out = path.join(__dirname, 'examples');

// ---- Sources ----

// A stage of a page, without its indentation: the first one, or the one whose tag contains `marker`
function stageOf(file, marker) {
  const source = read(file);
  const start = marker ? source.lastIndexOf('<pxl-stage', source.indexOf(marker)) : source.indexOf('<pxl-stage');
  const end = source.indexOf('</pxl-stage>', start) + '</pxl-stage>'.length;
  const lines = source.slice(source.lastIndexOf('\n', start) + 1, end).split('\n');
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
  return lines.map((l) => l.slice(indent).trimEnd()).join('\n');
}

// Without telemetry: HUD layers (named so in the comment lines right above them) and texts that show the frame rate
const withoutTelemetry = (stage) => stage
  .replace(/(\n[ \t]*<!--[^\n]*-->)*\n[ \t]*<!--[^\n]*(HUD|UI Layer)[^\n]*-->(\n[ \t]*<!--[^\n]*-->)*\n[ \t]*<pxl-layer\b[\s\S]*?<\/pxl-layer>/g, '')
  .replace(/\n[ \t]*<pxl-text\b(?:(?!<\/pxl-text>)[\s\S])*?(\.fps|renderAvg)[\s\S]*?<\/pxl-text>/g, '')
  .replace(/\n{3,}/g, '\n\n');

// The showcase of a docs page: its stage and the paragraph below its heading, with the showcase's dark background
function fromShowcase(page, title) {
  const source = read(`docs/${page}.html`);
  const paragraph = source.slice(source.indexOf('Showcase</h2>')).match(/<p>([\s\S]*?)<\/p>/)[1];
  const text = paragraph.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
  const stage = stageOf(`docs/${page}.html`, 'class="showcase-stage"').replace(' class="showcase-stage"', '');
  return { title, text, stage, background: '#030305' };
}

// A picture of examples/gallery/: its file run with the gallery's helpers; html() gives the stage content
function fromGallery(id) {
  const helpers = read('examples/gallery/gallery.js').split('// ---- Helpers for the pictures ----')[1];
  const context = { pictures: [] };
  vm.createContext(context);
  vm.runInContext(`${helpers}\nconst gallery = { add: (p) => pictures.push(p) };\n${read(`examples/gallery/pictures/${id}.js`)}`, context);
  const picture = context.pictures[0];
  return { title: picture.title, text: `${picture.text} ${picture.hint}`, stage: `<pxl-stage id="main" ratio="1 / 1">${picture.html()}\n</pxl-stage>` };
}

const fromTest = (number, title, text, background) => ({ title, text, background,
  stage: withoutTelemetry(stageOf(`examples/test${number}.html`)).replace(/ratio="1000 \/ 1000"/, 'ratio="1 / 1"') });

// ---- The examples, by topic ----

const TOPICS = {
  art: [
    { id: 'rhythm', ...fromShowcase('circle', 'Rhythm') },
    { id: 'vega', ...fromShowcase('polyline', 'Vega') },
    { id: 'mobile', ...fromShowcase('fill', 'Mobile') }
  ],
  motion: [
    { id: 'moire', ...fromShowcase('rect', 'Moiré') },
    { id: 'gyroscope', ...fromShowcase('ellipse', 'Gyroscope') },
    { id: 'pursuit', ...fromTest(40, 'Pursuit',
      'Triangles turned and shrunk a little more each time, so their corners chase each other into a spiral. The still spiral is drawn once; only the second one turns.', '#000') }
  ],
  signs: [
    { id: 'truisms', ...fromShowcase('text', 'Truisms') },
    { id: 'clockwork', ...fromShowcase('animation', 'Clockwork') },
    { id: 'clock', ...fromTest(54, 'Clock',
      'A clock from a few circles and lines: dashed circles make the ticks, the hands turn with the time of day. Hover over the face to light the rim.', '#0f172a') }
  ]
};

// ---- The page ----
// background: for stages whose page painted it. It goes on the stage itself (style attribute), so a page that imports
// the stage takes it along; the page's own CSS only sizes the stage.

const escape = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const page = ({ id, title, text, background, stage: plain }) => {
  const named = plain.replace(/<pxl-stage\b([^>]*?)\s+id="[^"]*"/, '<pxl-stage$1').replace(/<pxl-stage\b/, `<pxl-stage id="${id}"`);
  const stage = background ? named.replace(/<pxl-stage id="[^"]*"/, (tag) => `${tag} style="background: ${background}"`) : named;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | Kilopixel</title>
  <meta name="description" content="${escape(text)}">
  <style>
    html, body { height: 100%; margin: 0; }
    body { display: grid; place-items: center; background: #fff; }
    pxl-stage { display: block; overflow: hidden; width: min(100vw, 100dvh); }
  </style>
  <script src="/docs/js/pxl.min.js"></script>
</head>
<body>
${stage.split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')}
</body>
</html>
`;
};

// Ids across all examples (in the body: the stage's id is the file name, set by page())
const owners = new Map();
for (const examples of Object.values(TOPICS)) {
  for (const example of examples) {
    const body = page(example).split('<body>')[1];
    for (const [, id] of body.matchAll(/<[a-z-]+\b[^>]*?\sid="([^"]+)"/g)) {
      if (owners.has(id) && owners.get(id) !== example.id) throw new Error(`id "${id}" in both ${owners.get(id)} and ${example.id}`);
      owners.set(id, example.id);
    }
  }
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const [topic, examples] of Object.entries(TOPICS)) {
  for (const example of examples) {
    if (!/ratio="1 \/ 1"/.test(example.stage)) throw new Error(`${example.id}: not a square stage`);
    fs.writeFileSync(path.join(out, `${example.id}.html`), page(example));
    console.log(`${topic.padEnd(7)} ${example.id.padEnd(18)} ${String(Math.round(page(example).length / 1024)).padStart(4)} KB  ${example.title}`);
  }
}
