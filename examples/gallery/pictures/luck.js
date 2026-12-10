// A Galton board. Each ball draws twelve lefts and rights in advance, and its color already tells where it will land.
gallery.add((() => {
  const ROWS = 12, BALLS = 420, BIN = 62, PEG = 33, TOP = 92, FLOOR = 944, R = 5.6, ACROSS = 5;
  const RATE = 5.5, PER_SECOND = 22; // rows a ball falls per second, balls dropped per second
  const COLORS = ['#ffe08a', '#ffc861', '#ffa94a', '#ff8440', '#fb5a45', '#e62f5c', '#c20f78']; // from the middle outwards
  const choose = (k) => { let c = 1; for (let i = 0; i < k; i++) c = c * (ROWS - i) / (i + 1); return c; };
  const expected = Array.from({ length: ROWS + 1 }, (_, k) => BALLS * choose(k) / 2 ** ROWS);
  const binX = (k) => 500 + (k - ROWS / 2) * BIN;
  const wall = (k) => 500 + (k - ROWS / 2 - 0.5) * BIN;
  const heightOf = (count) => count / ACROSS * R * 2;

  // Paths, places in the bins and colors for one run
  function draw() {
    const filled = new Array(ROWS + 1).fill(0);
    const balls = Array.from({ length: BALLS }, () => {
      const path = [500];
      let rights = 0;
      for (let row = 1; row <= ROWS; row++) {
        rights += Math.random() < 0.5;
        path.push(500 + (rights - row / 2) * BIN);
      }
      const place = filled[rights]++;
      path.push(binX(rights) + (place % ACROSS - (ACROSS - 1) / 2) * R * 2);
      return { path, bin: rights, end: FLOOR - R - Math.floor(place / ACROSS) * R * 2 };
    });
    return {
      paths: balls.map((ball) => ball.path), ends: balls.map((ball) => ball.end),
      colors: balls.map((ball) => COLORS[Math.abs(ball.bin - ROWS / 2)]), bins: balls.map((ball) => ball.bin)
    };
  }

  // A ball's place on the board: s counts the rows it has passed
  const ball = (i) => {
    const s = `(t - ref.begin.value - ${short(i / PER_SECOND, 3)}) * ${RATE}`;
    return `
    <pxl-circle r="${R}" fill="ref.colors.value ? ref.colors.value[${i}] : 'none'" ` +
      `x="if (!ref.paths.value) return 500; const s = max(0, ${s}), row = min(floor(s), ${ROWS}); ` +
      `return lerp(ref.paths.value[${i}][row], ref.paths.value[${i}][row + 1], min(1, s - row));" ` +
      `y="const s = ${s}; if (!ref.ends.value || s < 0) return ${TOP - 18} + max(s * 46, -120); const row = floor(s), f = s - row; ` +
      `if (row < ${ROWS}) return ${TOP} + (row + f * f) * ${PEG} - sin(f * PI) * 9; ` +
      `return min(ref.ends.value[${i}], ${TOP + ROWS * PEG} + pow(s - ${ROWS}, 2) * 26 + (s - ${ROWS}) * 60);"></pxl-circle>`;
  };

  return {
    id: 'luck', title: 'The Shape of Luck', ratio: '1 / 1', wall: '#0d4f54', ink: '#ffeebf',
    text: 'Every ball flips twelve coins on its way down. Nobody steers, and yet they pile up into the same curve each time. The color gives away a ball’s fate before it lands.',
    hint: 'Click to drop all 420 again.',
    key: 'x="lerp(ref.paths.value[7][row],\n  ref.paths.value[7][row + 1], s - row)"',
    html: () => `
  <pxl-var id="paths" value="0"></pxl-var>
  <pxl-var id="ends" value="0"></pxl-var>
  <pxl-var id="colors" value="0"></pxl-var>
  <pxl-var id="bins" value="0"></pxl-var>
  <pxl-var id="begin" value="0.6"></pxl-var>
  <pxl-var id="now" value="t"></pxl-var>
  <pxl-var id="landed" value="clamp(floor((t - ref.begin.value - ${short(ROWS / RATE + 0.55)}) * ${PER_SECOND}), 0, ${BALLS})"></pxl-var>
  <pxl-layer>
    <pxl-rect x="500" y="500" w="1000" h="1000" fill="#083437" style="cursor: pointer"></pxl-rect>
    <pxl-polyline points="452,0; 486,62; 486,74" stroke="#ffeebf" strokewidth="5" linecap="round" linejoin="round"></pxl-polyline>
    <pxl-polyline points="548,0; 514,62; 514,74" stroke="#ffeebf" strokewidth="5" linecap="round" linejoin="round"></pxl-polyline>${times(ROWS, (row) => times(row + 1, (i) => `
    <pxl-circle x="${500 + (i - row / 2) * BIN}" y="${TOP + 14 + row * PEG}" r="4.5" fill="#6fb3ae"></pxl-circle>`))}${times(ROWS + 2, (k) => `
    <pxl-line x1="${wall(k)}" x2="${wall(k)}" y1="${TOP + ROWS * PEG + 40}" y2="${FLOOR + 2}" stroke="#2b7672" strokewidth="3" linecap="round"></pxl-line>`)}
    <pxl-line x1="${wall(0)}" x2="${wall(ROWS + 1)}" y1="${FLOOR + 2}" y2="${FLOOR + 2}" stroke="#2b7672" strokewidth="3" linecap="round"></pxl-line>
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${times(BALLS, ball)}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">
    <pxl-polyline points="${expected.map((count, k) => `${binX(k)},${short(FLOOR - heightOf(count), 1)}`).join('; ')}" smooth="true" stroke="#fff" strokewidth="3" linecap="round"></pxl-polyline>${times(ROWS + 1, (k) => `
    <pxl-text x="${binX(k)}" y="${FLOOR + 26}" text="\${ref.bins.value ? ref.bins.value.reduce((n, bin, i) => n + (bin == ${k} && i < ref.landed.value), 0) : 0}" size="20" weight="600" font="Archivo, sans-serif" fill="#ffeebf"></pxl-text>`)}
    <pxl-text x="60" y="76" text="\${ref.landed.value}" align="left" size="78" weight="800" font="Archivo, sans-serif" fill="#ffeebf"></pxl-text>
    <pxl-text x="62" y="132" text="of ${BALLS} balls landed" align="left" size="21" font="Archivo, sans-serif" fill="#9fd0c9"></pxl-text>
    <pxl-line x1="706" x2="742" y1="62" y2="62" stroke="#fff" strokewidth="3" linecap="round"></pxl-line>
    <pxl-text x="754" y="62" text="What the math expects" align="left" size="18" font="Archivo, sans-serif" fill="#9fd0c9"></pxl-text>
  </pxl-layer>`,

    start(stage) {
      const find = (id) => stage.querySelector(`#${id}`);
      const drop = (begin) => {
        for (const [name, value] of Object.entries(draw())) find(name).value = value;
        find('begin').value = begin;
      };
      drop(0.6);
      stage.addEventListener('click', () => drop(find('now').value + 0.3));
    }
  };
})());
