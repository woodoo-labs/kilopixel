// 225 columns: a diamond on top, two skewed rects below it. One number per column is its height, color and tree.
gallery.add((() => {
  const N = 15, A = 31, B = 15.5, SEA = 30, TOP = 128;
  const at = (i) => [i % N, Math.floor(i / N)];
  const random = seeded(4);

  // Height above the sea floor: two hills, a spur, a bay and some noise
  const base = Array.from({ length: N * N }, (_, i) => {
    const [x, y] = at(i);
    const hill = (cx, cy, size, h) => h * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / size);
    return Math.max(4, hill(5, 5, 7, 128) + hill(9.5, 8.5, 12, 62) + hill(4, 10.5, 5, 38) - hill(8, 4.5, 3, 30) + random() * 9);
  });

  // Up to this height: the colors of the top, the left and the right side
  const ZONES = [[31, '#2f9fd0', '#1d77a8', '#155f8c'], [43, '#f6dd9a', '#dcb668', '#bf9549'], [68, '#8fce4e', '#68a336', '#4d8227'],
    [98, '#4f9d45', '#397a35', '#295e29'], [126, '#a39a94', '#7f7772', '#635c59'], [0, '#ffffff', '#cfd9e6', '#a9b7ca']];
  const zone = (h, side) => ZONES.slice(0, -1).map((z) => `${h} < ${z[0]} ? '${z[side]}' : `).join('') + `'${ZONES.at(-1)[side]}'`;

  const column = (i) => {
    const [x, y] = at(i), h = `ref.h${i}.value`;
    const tree = base[i] > 46 && base[i] < 100 && random() < 0.5;
    return `
    <pxl-var id="h${i}" value="max(${SEA - 3} + sin(t * 1.4 + ${short(x * 0.8 + y * 0.55)}) * 2.6, spring(ref.land.value ? ref.land.value[${i}] : 0, ${short(0.8 + (x + y) * 0.03)}, 0.35))"></pxl-var>
    <pxl-group x="${500 + (x - y) * A}" y="${short(TOP + (x + y + 1) * B)}" data-column="${i}">
      <pxl-rect anchor="top-left" x="${-A}" y="-${h}" w="${A + 0.3}" h="${h}" skewy="26.565" fill="${zone(h, 2)}"></pxl-rect>
      <pxl-rect anchor="top-left" y="${B}-${h}" w="${A}" h="${h}" skewy="-26.565" fill="${zone(h, 3)}"></pxl-rect>
      <pxl-polyline y="-${h}" points="0,${-B - 0.3}; ${A + 0.3},0; 0,${B + 0.3}; ${-A - 0.3},0" closed="true" fill="${zone(h, 1)}"></pxl-polyline>${tree ? `
      <pxl-polyline y="-${h}" points="-8,0; 0,-27; 8,0; 0,4" closed="true" fill="#1f6b3c" visible="${h} >= 44 && ${h} <= 104"></pxl-polyline>
      <pxl-polyline y="-${h}" points="0,-27; 8,0; 0,4" closed="true" fill="#15512d" visible="${h} >= 44 && ${h} <= 104"></pxl-polyline>` : ''}
    </pxl-group>`;
  };

  const shadow = 24;
  return {
    id: 'island', title: 'Pocket Island', ratio: '16 / 10', wall: '#ffb199', ink: '#3a1226',
    text: 'Two hundred and twenty-five columns and one number for each. The height decides everything else: sea, sand, meadow, forest, rock or snow.',
    hint: 'Press on the island to raise the land. The sea takes it back slowly.',
    key: '<pxl-rect w="31" skewy="26.565"\n  h="ref.h112.value" y="-ref.h112.value">',
    html: () => `
  <pxl-var id="land" value="0"></pxl-var>
  <pxl-layer style="pointer-events: none">
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="linear(90, ['#ffe3d0', '#ffc3b0'])"></pxl-rect>
    <pxl-circle x="806" y="128" r="58" fill="#fff4dc"></pxl-circle>
    <pxl-polyline points="500,${TOP + 2 * N * B + shadow}; ${500 + N * A + 22},${TOP + N * B + shadow}; 500,${TOP + shadow}; ${500 - N * A - 22},${TOP + N * B + shadow}" closed="true" fill="rgba(150, 50, 60, 0.16)"></pxl-polyline>
  </pxl-layer>
  <pxl-layer>${times(N * N, column)}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${[[210, 96, 1, 70], [640, 70, 0.8, 95], [420, 150, 0.6, 120]].map(([x, y, zoom, period]) => `
    <pxl-group x="(${x} + t * ${short(1300 / period)}) % 1300 - 150" y="${y}" zoom="${zoom}">
      <pxl-rect w="150" h="34" r="17" fill="#fff"></pxl-rect>
      <pxl-circle x="-18" y="-16" r="28" fill="#fff"></pxl-circle>
      <pxl-circle x="24" y="-11" r="21" fill="#fff"></pxl-circle>
    </pxl-group>`).join('')}
  </pxl-layer>`,

    start(stage) {
      const element = stage.querySelector('#land');
      let land = base.slice(), pressed = -1;
      const columnOf = (event) => Number(event.target.closest?.('[data-column]')?.dataset.column ?? -1);

      // While pressed the land grows under the pointer; otherwise it drifts back to its first shape
      function work() {
        const [px, py] = at(pressed);
        land = land.map((h, i) => {
          const [x, y] = at(i);
          if (pressed < 0) return h + (base[i] - h) * 0.02;
          return Math.min(165, h + 26 * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 2.6));
        });
        element.value = land;
      }
      const release = () => { pressed = -1; };
      stage.addEventListener('pointerdown', (event) => {
        pressed = columnOf(event);
        if (pressed >= 0) work();
      });
      stage.addEventListener('pointermove', (event) => {
        if (pressed >= 0 && columnOf(event) >= 0) pressed = columnOf(event);
      });
      addEventListener('pointerup', release);
      addEventListener('pointercancel', release);

      const rise = setTimeout(() => { element.value = land; }, 250);
      const timer = setInterval(() => {
        if (pressed >= 0 || land.some((h, i) => Math.abs(h - base[i]) > 0.5)) work();
      }, 160);
      return () => {
        clearTimeout(rise);
        clearInterval(timer);
        removeEventListener('pointerup', release);
        removeEventListener('pointercancel', release);
      };
    }
  };
})());
