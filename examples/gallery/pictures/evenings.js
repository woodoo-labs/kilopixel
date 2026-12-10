// The git history of Kilopixel: one dot per commit, by date and time of day (data: make-evenings-data.js).
gallery.add((() => {
  const { first, commits } = EVENINGS;
  const LEFT = 78, RIGHT = 776, TOP = 112, HOUR = 18, BOTTOM = TOP + 24 * HOUR, BARS = 800;
  const days = commits.at(-1)[0];
  const KINDS = [['Docs', '#257de0'], ['Features', '#f47230'], ['Fixes', '#00b894'], ['Everything else', '#a7acb8']];
  const FONT = 'font="Archivo, sans-serif"';

  const x = (day) => short(LEFT + 8 + day / days * (RIGHT - LEFT - 16), 1);
  const y = (minute) => short(TOP + minute / 60 * HOUR, 1);
  const dateOf = (day) => new Date(Date.parse(first) + day * 864e5);
  const name = (date, options) => date.toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

  const perHour = new Array(24).fill(0);
  for (const [, minute] of commits) perHour[Math.floor(minute / 60)]++;
  const most = Math.max(...perHour), busiest = perHour.indexOf(most);
  const evening = Math.round((perHour[18] + perHour[19] + perHour[20] + perHour[21]) / commits.length * 100);
  const months = [];
  for (let day = 0; day <= days; day++) if (dateOf(day).getUTCDate() === 1) months.push(day);
  const lit = (kind) => `ease(ref.kind.value == -1 || ref.kind.value == ${kind} ? 1 : 0.08)`;

  return {
    id: 'evenings', title: 'After Work', ratio: '16 / 10', wall: '#cfe0f7', ink: '#14233d',
    text: `How Kilopixel was made: ${commits.length} commits from the real git history, one dot each, by date and time of day. ${evening} % of them fall between six and ten in the evening.`,
    hint: 'Point at a dot to read the commit, or at a kind to see only that.',
    key: '<pxl-circle zoom="tween(0.5, \'back\', 1.9)"\n  alpha="ease(ref.kind.value ? 0.08 : 1)">',
    html: () => `
  <pxl-var id="kind" value="-1"></pxl-var>
  <pxl-var id="pickX" value="-50"></pxl-var>
  <pxl-var id="pickY" value="-50"></pxl-var>
  <pxl-layer>
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="#fff"></pxl-rect>
    <pxl-rect anchor="top-left" x="${LEFT}" y="${y(18 * 60)}" w="${RIGHT - LEFT}" h="${4 * HOUR}" fill="#eaf2fd"></pxl-rect>${[0, 6, 12, 18, 24].map((hour) => `
    <pxl-line x1="${LEFT}" x2="${RIGHT}" y1="${y(hour * 60)}" y2="${y(hour * 60)}" stroke="#e1e5ec"></pxl-line>
    <pxl-text x="${LEFT - 12}" y="${y(hour * 60)}" text="${hour}:00" align="right" size="14" ${FONT} fill="#5d6678"></pxl-text>`).join('')}${months.map((day) => `
    <pxl-line x1="${x(day)}" x2="${x(day)}" y1="${BOTTOM}" y2="${BOTTOM + 7}" stroke="#a7acb8"></pxl-line>
    <pxl-text x="${x(day) + 5}" y="${BOTTOM + 14}" text="${name(dateOf(day), { month: 'short' })}" align="left" size="14" ${FONT} fill="#5d6678"></pxl-text>`).join('')}
  </pxl-layer>
  <pxl-layer>${commits.map(([day, minute, kind]) => `
    <pxl-circle x="${x(day)}" y="${y(minute)}" r="4.6" fill="${KINDS[kind][1]}" stroke="#fff" zoom="tween(0.5, 'back', ${short(0.3 + day * 0.018)})" alpha="${lit(kind)}"></pxl-circle>`).join('')}
  </pxl-layer>
  <pxl-layer>${perHour.map((count, hour) => `
    <pxl-rect anchor="left" x="${BARS}" y="${y(hour * 60 + 30)}" w="${short(count / most * 136, 1)} * tween(0.9, 'out', ${short(0.4 + hour * 0.05)})" h="${HOUR - 3}" r2="4" r3="4" fill="${hour >= 18 && hour < 22 ? '#14233d' : '#c3cad6'}"></pxl-rect>`).join('')}
    <pxl-text x="${BARS + 142}" y="${y(busiest * 60 + 30)}" text="${most}" align="left" size="14" weight="600" ${FONT} fill="#14233d"></pxl-text>
    <pxl-text x="${BARS}" y="${BOTTOM + 14}" text="Commits per hour" align="left" size="14" ${FONT} fill="#5d6678"></pxl-text>${KINDS.map(([label, color], i) => `
    <pxl-group x="${[84, 190, 316, 420][i]}" y="84" pxl-on-enter="ref.kind.value = ${i}" pxl-on-leave="ref.kind.value = -1">
      <pxl-rect anchor="left" x="-12" w="${[96, 122, 100, 170][i]}" h="30" fill="rgba(255, 255, 255, 0.01)"></pxl-rect>
      <pxl-circle r="6" fill="${color}"></pxl-circle>
      <pxl-text x="13" text="${label} ${commits.filter((commit) => commit[2] === i).length}" align="left" size="15" ${FONT} fill="#14233d"></pxl-text>
    </pxl-group>`).join('')}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">
    <pxl-text id="when" x="${LEFT}" y="46" text="${evening} % between six and ten in the evening" align="left" size="30" weight="750" ${FONT} fill="#14233d"></pxl-text>
    <pxl-circle x="follow(ref.pickX.value, 0.12)" y="follow(ref.pickY.value, 0.12)" r="10" stroke="#14233d" strokewidth="2.5"></pxl-circle>
    <pxl-text id="what" x="${LEFT}" y="${BOTTOM + 48}" text="" align="left" size="17" weight="600" maxwidth="870" ${FONT} fill="#14233d"></pxl-text>
  </pxl-layer>`,

    start(stage) {
      const find = (id) => stage.querySelector(`#${id}`);
      const places = commits.map(([day, minute]) => [x(day), y(minute)]);
      const choose = (i) => {
        find('pickX').value = i < 0 ? -50 : places[i][0];
        find('pickY').value = i < 0 ? -50 : places[i][1];
        if (i < 0) { find('what').text = ''; return; }
        const [day, minute, , subject] = commits[i];
        const clock = `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;
        find('what').text = `${name(dateOf(day), { weekday: 'short', day: 'numeric', month: 'short' })}, ${clock}   ${subject}`;
      };
      // The nearest dot of the kinds shown, so no dot has to be hit exactly
      stage.addEventListener('pointermove', (event) => {
        const box = stage.getBoundingClientRect(), unit = 1000 / box.width;
        const px = (event.clientX - box.left) * unit, py = (event.clientY - box.top) * unit;
        let best = -1, distance = 24 ** 2;
        places.forEach(([dx, dy], i) => {
          const d = (dx - px) ** 2 + (dy - py) ** 2;
          if (d < distance) { distance = d; best = i; }
        });
        if (best >= 0) choose(best);
      });
      stage.addEventListener('pointerleave', () => choose(-1));
      choose(commits.length - 1);
    }
  };
})());
