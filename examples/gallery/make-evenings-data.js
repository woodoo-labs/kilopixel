// Writes pictures/evenings-data.js from the git history: [day, minute of the day, kind, subject] per commit.
// Usage: node examples/gallery/make-evenings-data.js
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const log = execFileSync('git', ['log', '--reverse', '--format=%ad|%s', '--date=format:%Y-%m-%d %H:%M'], { cwd: path.join(__dirname, '../..'), encoding: 'utf8' });
const rows = log.trim().split('\n').map((line) => {
  const [stamp, ...rest] = line.split('|'), subject = rest.join('|');
  const [date, time] = stamp.split(' '), [h, m] = time.split(':').map(Number);
  const kind = /^docs\b/.test(subject) ? 0 : /^feat\b/.test(subject) ? 1 : /^fix\b/.test(subject) ? 2 : 3;
  return [Date.parse(date) / 864e5, h * 60 + m, kind, subject.length > 92 ? `${subject.slice(0, 90)}…` : subject];
});
const first = Math.min(...rows.map((row) => row[0]));
for (const row of rows) row[0] -= first;

fs.writeFileSync(path.join(__dirname, 'pictures/evenings-data.js'), '// Made by make-evenings-data.js from git log\n' +
  `const EVENINGS = { first: '${new Date(first * 864e5).toISOString().slice(0, 10)}', commits: ${JSON.stringify(rows).replaceAll('],[', '],\n[')} };\n`);

const late = rows.filter((row) => row[1] >= 18 * 60 && row[1] < 22 * 60).length;
console.log(`${rows.length} commits, ${late} from 18:00 to 22:00 (${Math.round(late / rows.length * 100)} %), ` +
  `docs/feat/fix/other ${[0, 1, 2, 3].map((k) => rows.filter((row) => row[2] === k).length)}, ${rows.at(-1)[0]} days`);
