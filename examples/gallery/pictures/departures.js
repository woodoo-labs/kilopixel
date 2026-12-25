// A split-flap board. A cell is a number that counts forward: its whole part is the character, its fraction the flap.
// Four layers hold the halves, so source-atop cuts every character at its hinge.
gallery.add((() => {
  const COLUMNS = 22, ROWS = 7, W = 42, GAP = 43, H = 66, STEP = 74;
  const CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.,!?-';
  const PAGES = [
    ['09:05 LUNCH          3', '09:12 THE MOON       4', '09:20 YESTERDAY   LATE', '09:31 ATLANTIS       ?', '09:47 BED            1', '10:00 ONE KILOPIXEL  K', '10:15 ANYWHERE ELSE  9'],
    ['', '   EVERY LETTER IS', '  ONE NUMBER COUNTING', '   UP TO ITS PLACE.', '', '  154 FLAPS, NO GIF.', ''],
    ['MON SUNNY         18 C', 'TUE SUNNIER       21 C', 'WED TOO SUNNY     33 C', 'THU FROGS         19 C', 'FRI FEWER FROGS   18 C', 'SAT RAIN, SORRY   12 C', 'SUN CAKE          20 C'],
    ['', '', ' PLEASE STAND CLEAR', ' OF THE ANIMATION.', '', ' IT WILL SETTLE SOON.', '']
  ];
  const x = (i) => 48.5 + (i % COLUMNS) * GAP, y = (i) => 120 + Math.floor(i / COLUMNS) * STEP;
  const n = COLUMNS * ROWS;

  // The two halves of every cell: a plate, and a character cut to it
  const halves = (top, number, extra = () => '', plate = top ? '#26282e' : '#2e3138') => times(n, (i) => `
    <pxl-rect x="${x(i)}" y="${y(i)}" dy="${top ? -1 : 1}" anchor="${top ? 'bottom' : 'top'}" w="${W - 3}" h="${H / 2 - 1}" ${top ? 'r1="4" r2="4"' : 'r3="4" r4="4"'} fill="${plate}"${extra(i)}></pxl-rect>`) +
    times(n, (i) => `
    <pxl-text x="${x(i)}" y="${y(i)}" text="\${ref.chars.value[${number(i)} % ${CHARS.length}]}" size="45" weight="600" font="Archivo, sans-serif" fill="#fff6d6" mask="source-atop"${extra(i)}></pxl-text>`);
  const cell = (i) => `ref.c${i}.value`;

  return {
    id: 'departures', title: 'Departures', ratio: '16 / 10', wall: '#1b3fbf', ink: '#fff3c4',
    text: 'A station board with real manners: every flap passes every letter on its way, because that is how the machine works.',
    hint: 'Click the board for the next announcement.',
    key: '<pxl-var id="c7" value="ease(\n  ref.goal.value[7], 1.4, \'linear\')">',
    html: () => `
  <pxl-var id="chars" value="'${CHARS}'"></pxl-var>
  <pxl-var id="goal" value="0"></pxl-var>
  <pxl-var id="time" value="0"></pxl-var>${times(n, (i) => `
  <pxl-var id="c${i}" value="ease(ref.goal.value[${i}] || 0, ref.time.value[${i}] || 0, 'linear')"></pxl-var>`)}
  <pxl-layer>
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="#101114" style="cursor: pointer"></pxl-rect>
    <pxl-text x="28" y="46" text="Departures" align="left" size="36" weight="700" font="Archivo, sans-serif" fill="#f5c400" style="pointer-events: none"></pxl-text>
    <pxl-text x="972" y="46" text="\${[time('h'), time('m'), time('s')].map((v) => String(floor(v)).padStart(2, '0')).join(':')}" align="right" size="36" weight="700" font="Archivo, sans-serif" fill="#fff6d6" style="pointer-events: none"></pxl-text>
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${halves(true, (i) => `ceil(${cell(i)})`)}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${halves(false, (i) => `floor(${cell(i)})`)}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${halves(true, (i) => `floor(${cell(i)})`, (i) => ` visible="${cell(i)} % 1 > 0 && ${cell(i)} % 1 < 0.5" scaley="cos(${cell(i)} % 1 * PI)"`, '#1d1f24')}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${halves(false, (i) => `ceil(${cell(i)})`, (i) => ` visible="${cell(i)} % 1 >= 0.5" scaley="-cos(${cell(i)} % 1 * PI)"`, '#3a3e47')}
  </pxl-layer>`,

    start(stage) {
      const goal = stage.querySelector('#goal'), time = stage.querySelector('#time');
      let positions = new Array(n).fill(0), page = -1, timer;
      // Forward to the next place where the character stands, 22 flaps a second, columns a little apart
      const turn = () => {
        page = (page + 1) % PAGES.length;
        const text = PAGES[page].map((line) => line.padEnd(COLUMNS).slice(0, COLUMNS)).join('');
        const next = positions.map((at, i) => at + (CHARS.indexOf(text[i]) - at % CHARS.length + CHARS.length) % CHARS.length);
        time.value = next.map((to, i) => Math.max(0.01, (to - positions[i]) / (21 + i % 5 * 0.6)));
        goal.value = positions = next;
        clearTimeout(timer);
        timer = setTimeout(turn, 11000);
      };
      timer = setTimeout(turn, 400);
      stage.addEventListener('click', turn);
      return () => clearTimeout(timer);
    }
  };
})());
