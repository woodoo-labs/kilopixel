// Truchet tiles: one square tile, drawn 96 times, each turned by 0° or 90°. Every stripe still meets its neighbor.
gallery.add((() => {
  const S = 1000 / 12, GROUND = '#3a0f2e';
  const STRIPES = [[0.2, 0.13, '#ff8a1f'], [0.5, 0.25, '#ffd9b0'], [0.8, 0.13, '#ff8a1f']];
  const over = (r) => 0.7 / (S * r) * 180 / Math.PI; // 0.7 units beyond the tile, as an angle
  const random = seeded(21);

  const corner = (x, y, start) => `
      <pxl-circle x="${x}" y="${y}" r="${short(S * 0.93)}" start="${start}" sweep="90" pie="true" fill="${GROUND}"></pxl-circle>` +
    STRIPES.map(([r, width, color]) => `
      <pxl-circle x="${x}" y="${y}" r="${short(S * r)}" start="${short(start - over(r))}" sweep="${short(90 + 2 * over(r))}" stroke="${color}" strokewidth="${short(S * width)}"></pxl-circle>`).join('');

  return {
    id: 'quarter-turns', title: 'Quarter Turns', ratio: '12 / 8', wall: '#ff8a1f', ink: '#2c0a22',
    text: 'One tile, ninety-six times. A quarter turn is the only move there is, and every stripe still finds its neighbor.',
    hint: 'Brush over the tiles to turn them.',
    key: '<pxl-group rotate="spring(ref.q12.value, 0.7)"\n  pxl-on-enter="ref.q12.value += 90">',
    html: () => `
  <pxl-layer>
    <pxl-rect x="500" y="333.33" w="1000" h="666.67" fill="${GROUND}" style="pointer-events: none"></pxl-rect>${times(96, (i) => {
      const x = i % 12, y = Math.floor(i / 12), h = short(S / 2);
      const wait = short(9 - (x + y) * 0.14 - random() * 0.2);
      return `
    <pxl-var id="q${i}" value="${random() < 0.5 ? 0 : 90}"></pxl-var>
    <pxl-group x="${short((x + 0.5) * S)}" y="${short((y + 0.5) * S)}" rotate="spring(ref.q${i}.value + 90 * floor((t + ${wait}) / 10), 0.7, 0.35)" pxl-on-enter="ref.q${i}.value += 90" style="cursor: default">
      <pxl-rect w="${short(S)}" h="${short(S)}" fill="${GROUND}"></pxl-rect>${corner(-h, -h, 0)}${corner(h, h, 180)}
    </pxl-group>`;
    })}
  </pxl-layer>`
  };
})());
