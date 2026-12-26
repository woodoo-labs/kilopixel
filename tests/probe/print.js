const o = JSON.parse(require('fs').readFileSync(process.argv[2] || 0, 'utf8'));
const f = (d) => d ? `${d.n} px, max ${d.max}` + (d.n ? `, box ${d.box}, ${JSON.stringify(d.some)}` : '') : 'same';
console.log(o.agent, 'dpr', o.dpr);
for (const s in o.scenes) { console.log('\n' + s); for (const k in o.scenes[s]) console.log('  ' + k.padEnd(36), k === 'calls' ? JSON.stringify(o.scenes[s][k]) : f(o.scenes[s][k])); }
console.log('\nstray pixels of arcs (strokewidth 1, 4, 20)'); for (const k in o.arcs) console.log('  ' + k.padEnd(30), o.arcs[k].join(', '));
