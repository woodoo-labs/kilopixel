// Shows a page as a test on the user's phone and waits for the result. The phone keeps http://<laptop>:8124/phone open
// or as a bookmark: the test appears there with a Start button.
//
// Usage: node tools/phone/show.js <page> "<title>" ["<question>"] [--stage=2] [--data="<expression>"] [--minutes=30]
//   node tools/phone/show.js docs/circle.html "Circle page"                      pictures of all stages, no answer needed
//   node tools/phone/show.js docs/circle.html "Dashes" "Is the arc dashed?"      … and "Looks right" / "Not right" with a note
//   node tools/phone/show.js tests/all.html "All tests"                          the test pages (about three minutes)
//   node tools/phone/show.js design/prototypes/x/speed.html "Speed" --data="measure()"
//
// <page>         a file of the project, with options if it has some (docs/x.html?y=1), in Git Bash without a slash at the start
// --stage=2      jumps to the page's second stage and frames it in red, so it is clear what the question is about
// --data="…"     no pictures; sends the value of this expression, evaluated in the page: a promise is waited for, and
//                without a value (undefined, false, '') it is tried again every second. For measurements.
// --minutes=30   how long to wait here. A test stays on the phone page until the next one; list: scratch/phone/results/
//
// Prints what arrives: the answer and note, console warnings and errors, the screen, the browser, and the files of the
// pictures. Ends with the answer; without a question, with the pictures or the value.
const fs = require('fs');
const path = require('path');
const { DIR, RESULTS, addresses } = require('./receive.js');

const PORT = 8124;
const AFTER_SCREENSHOT = 60000; // ms: a screenshot without an answer ends the wait, too
// tests/all.html says in its title how it ended
const TESTS_FINISHED = '/passed|problem/.test(document.title) && document.title + "\\n" + document.getElementById("results").innerText';

const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const [page, title, question = ''] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const minutes = Number(option('minutes') ?? 30), stage = Number(option('stage') ?? 0);
const isTests = /^\/?tests\/all\.html/.test(page ?? ''), data = option('data') ?? (isTests ? TESTS_FINISHED : '');

function print(file, result) {
  const { kind, run, verdict, note, problem, data: value, log, width, height, pixelRatio, agent, pictures } = result;
  console.log(`\n${kind} (run ${run}, ${width} x ${height}, pixel ratio ${pixelRatio}): ${path.relative(process.cwd(), file)}`);
  if (verdict) console.log(`  Answer: ${verdict}`);
  if (note) console.log(`  Note: ${note}`);
  if (problem) console.log(`  The page couldn't do it: ${problem}`);
  if (value !== undefined) console.log(`  Value: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  for (const line of log) console.log(`  Console: ${line}`);
  for (const picture of pictures) {
    const missing = picture.filtersLeftOut?.length ? ` (without the CSS filter ${picture.filtersLeftOut.join(', ')})` : '';
    console.log(`  ${picture.kind} "${picture.name}": ${path.relative(process.cwd(), path.join(RESULTS, picture.file))}${missing}`);
  }
  console.log(`  ${agent}`);
}

async function main() {
  const file = path.resolve(__dirname, '../..', (page ?? '').replace(/^\//, '').split('?')[0]);
  if (!title || !fs.existsSync(file)) throw new Error(title ? `There is no ${page}` : 'Usage: node tools/phone/show.js <page> "<title>" ["<question>"]');
  if (question && data) throw new Error('A test asks a question or sends a value, not both');

  const id = Date.now().toString(36), url = `/${page.replace(/^\//, '')}`;
  fs.mkdirSync(RESULTS, { recursive: true });
  const seen = new Set(fs.readdirSync(RESULTS));
  fs.writeFileSync(path.join(DIR, 'current.json'), JSON.stringify({ id, url, title, question, stage, data }));

  let server;
  try {
    server = await (await fetch(`http://localhost:${PORT}/phone/current?peek`)).json();
  } catch {
    throw new Error('The dev server isn\'t running: node tools/serve.js');
  }
  const isOpen = Date.now() - server.lastSeen < 5000;
  console.log(`"${title}" is ready on ${addresses(PORT).join(' or ')}${isOpen ? ' (open on a phone now)' : ''}`);

  let end = Date.now() + minutes * 60000, isDone = false;
  while (!isDone && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    for (const name of fs.readdirSync(RESULTS).filter((f) => f.endsWith('.json') && !seen.has(f)).sort()) {
      seen.add(name);
      const result = JSON.parse(fs.readFileSync(path.join(RESULTS, name), 'utf8'));
      if (result.test !== id) continue;
      print(path.join(RESULTS, name), result);
      if (result.kind === 'screenshot') end = Math.min(end, Date.now() + AFTER_SCREENSHOT);
      if (result.kind === (question ? 'answer' : data ? 'data' : 'pictures')) isDone = true;
    }
  }
  console.log(isDone ? '\nDone.' : '\nNothing more arrived in time.');
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
