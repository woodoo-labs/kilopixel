// Letters built from strokes, not a font: the boxes stretch, the stroke stays 48 units thick.
gallery.add((() => {
  const T = 48, H = T / 2;

  // Each letter draws itself in a box of W × H (variables of its cell); the last cells drawn cover what pokes out
  const LETTERS = {
    K: (w, h, c) => `
      <pxl-line x1="${H}" y2="${h}" x2="${H}" stroke="${c}" strokewidth="${T}"></pxl-line>
      <pxl-polyline points="${w}+10,-10; ${H + 12},${h}*0.53; ${w}+10,${h}+10" stroke="${c}" strokewidth="${T}" linejoin="bevel" linecap="square"></pxl-polyline>`,
    I: (w, h, c) => `
      <pxl-line x1="${w}/2" x2="${w}/2" y2="${h}" stroke="${c}" strokewidth="${T}"></pxl-line>
      <pxl-line x2="${w}" y1="${H}" y2="${H}" stroke="${c}" strokewidth="${T}"></pxl-line>
      <pxl-line x2="${w}" y1="${h}-${H}" y2="${h}-${H}" stroke="${c}" strokewidth="${T}"></pxl-line>`,
    L: (w, h, c) => `
      <pxl-polyline points="${H},0; ${H},${h}-${H}; ${w},${h}-${H}" stroke="${c}" strokewidth="${T}"></pxl-polyline>`,
    O: (w, h, c) => `
      <pxl-ellipse x="${w}/2" y="${h}/2" rx="${w}/2-${H}" ry="${h}/2-${H}" stroke="${c}" strokewidth="${T}"></pxl-ellipse>`,
    P: (w, h, c) => `
      <pxl-line x1="${H}" x2="${H}" y2="${h}" stroke="${c}" strokewidth="${T}"></pxl-line>
      <pxl-rect anchor="top-left" x="${H}" y="${H}" w="${w}-${T}" h="${h}*0.6-${T}" r2="200" r3="200" stroke="${c}" strokewidth="${T}"></pxl-rect>`,
    X: (w, h, c) => `
      <pxl-line x2="${w}" y2="${h}" stroke="${c}" strokewidth="${T}" linecap="square"></pxl-line>
      <pxl-line x1="${w}" y2="${h}" stroke="${c}" strokewidth="${T}" linecap="square"></pxl-line>`,
    E: (w, h, c) => `
      <pxl-polyline points="${w},${H}; ${H},${H}; ${H},${h}-${H}; ${w},${h}-${H}" stroke="${c}" strokewidth="${T}"></pxl-polyline>
      <pxl-line x2="${w}*0.86" y1="${h}/2" y2="${h}/2" stroke="${c}" strokewidth="${T}"></pxl-line>`
  };

  // row, column, letter, box color, letter color
  const CELLS = [
    [1, 2, 'X', '#ff5a36', '#1a1423'], [0, 0, 'K', '#1a1423', '#ffb8d4'],
    [0, 1, 'I', '#ffb8d4', '#e0218a'], [0, 2, 'L', '#1f5eff', '#c9f0ff'], [0, 3, 'O', '#ffd02e', '#ff5a36'],
    [1, 0, 'P', '#00a878', '#ffd02e'], [1, 1, 'I', '#c9f0ff', '#1f5eff'], [1, 3, 'E', '#fff0e0', '#e0218a'],
    [1, 4, 'L', '#6a1fd0', '#ffd02e']
  ];
  const ROWS = [4, 5];
  const id = (kind, row, column) => `${kind}${row}${column}`;
  const sum = (kind, row, n) => n ? Array.from({ length: n }, (_, i) => `ref.${id(kind, row, i)}.value`).join(' + ') : '0';

  return {
    id: 'elastic', title: 'Elastic Wordmark', ratio: '16 / 10', wall: '#f2336b', ink: '#1d0410',
    text: 'A logo that is never the same width twice. The boxes share a thousand units, so when one letter breathes in, its neighbors hold their breath.',
    hint: 'Move across the letters.',
    key: '<pxl-ellipse rx="ref.w03.value/2-24"\n  ry="ref.h0.value/2-24" strokewidth="48">',
    html: () => `
  <pxl-var id="px" value="follow(ref.main.isHovered ? ref.main.mouseX : 500 + sin(t * 0.7) * 480, 0.5)"></pxl-var>
  <pxl-var id="py" value="follow(ref.main.isHovered ? ref.main.mouseY : 312 + cos(t * 0.45) * 260, 0.5)"></pxl-var>
  <pxl-var id="h0" value="round(625 * lerp(0.7, 0.3, curve(ref.py.value / 625, 'inOut')))"></pxl-var>
  <pxl-var id="h1" value="625 - ref.h0.value"></pxl-var>${ROWS.map((n, row) => times(n, (i) => `
  <pxl-var id="${id('a', row, i)}" value="1 + 2.7 * exp(-pow((ref.px.value - ${short((i + 0.5) / n * 1000)}) / ${short(720 / n)}, 2))"></pxl-var>`) + `
  <pxl-var id="sum${row}" value="${sum('a', row, n)}"></pxl-var>` + times(n, (i) => `
  <pxl-var id="${id('w', row, i)}" value="1000 * ref.${id('a', row, i)}.value / ref.sum${row}.value"></pxl-var>`)).join('')}
  <pxl-layer>${CELLS.map(([row, column, letter, box, ink]) => {
    const w = `ref.${id('w', row, column)}.value`, h = `ref.h${row}.value`;
    return `
    <pxl-group x="${sum('w', row, column)}" y="${row ? 'ref.h0.value' : 0}">
      <pxl-rect anchor="top-left" w="${w} + 0.4" h="${h} + 0.4" fill="${box}"></pxl-rect>${LETTERS[letter](w, h, ink)}
    </pxl-group>`;
  }).join('')}
  </pxl-layer>`
  };
})());
