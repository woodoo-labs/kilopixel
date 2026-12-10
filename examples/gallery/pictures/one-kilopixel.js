// 40 × 25 squares are exactly 1000 pixels, and a 16 / 10 stage is exactly 40 × 25 squares of 25 units.
gallery.add((() => {
  const GLYPHS = {
    K: ['##...##', '##..##.', '##.##..', '####...', '###....', '####...', '##.##..', '##..##.', '##...##'],
    I: ['##', '##', '##', '##', '##', '##', '##', '##', '##'],
    L: ['##....', '##....', '##....', '##....', '##....', '##....', '##....', '######', '######'],
    O: ['.#####.', '#######', '##...##', '##...##', '##...##', '##...##', '##...##', '#######', '.#####.'],
    P: ['######.', '#######', '##...##', '##...##', '#######', '######.', '##.....', '##.....', '##.....'],
    X: ['##...##', '##...##', '.##.##.', '..###..', '..###..', '..###..', '.##.##.', '##...##', '##...##'],
    E: ['######', '######', '##....', '#####.', '#####.', '##....', '##....', '######', '######']
  };
  const ARROW = ['X', 'XX', 'XoX', 'XooX', 'XoooX', 'XooooX', 'XoooooX', 'XooooooX', 'XoooooooX', 'XooooooooX', 'XoooooXXXXX',
    'XooXooX', 'XoX.XooX', 'XX..XooX', 'X....XooX', '.....XooX', '......XX'];

  const word = (letters, left, top, x, y) => {
    for (const letter of letters) {
      const glyph = GLYPHS[letter];
      if (glyph[y - top]?.[x - left] === '#') return true;
      left += glyph[0].length + 2;
    }
    return false;
  };
  const inside = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

  // Five images: a color for each of the 1000 pixels
  const IMAGES = [
    (x, y) => word('KILO', 2, 2, x, y) ? '#1c2bd9' : word('PIXEL', 2, 14, x, y) ? '#ff4b33' : '#f4f1fb',
    (x, y) => ({ X: '#14123a', o: '#ffffff' })[ARROW[y - 4]?.[x - 14]] ?? ((x >> 2) + (y >> 2) & 1 ? '#19b8a6' : '#22c5b2'),
    (x, y) => {
      if (y >= 16) return Math.abs(x - 19.5) < 9 - Math.abs(y - 18) * 0.9 && y % 2 === 0 ? '#ffd23e' : y % 3 === 0 ? '#3b2a8c' : '#2c1f74';
      if (inside(x, y, 19.5, 14, 8.6, 8.6)) return y > 12 ? '#ff8a3c' : y > 9 ? '#ffac3d' : '#ffd23e';
      return ['#4a2c9b', '#6a2fa3', '#8f35a6', '#b53c9d', '#d9478b', '#f05a78'][Math.min(5, Math.floor(y / 2.7))];
    },
    (x, y) => {
      if (inside(x, y, 13.5, 6.5, 1.1, 1.1)) return '#14123a';
      if (inside(x, y, 8.5, 9, 3.4, 1.6) && x < 11) return '#ff6a2b';
      if (y > 19) return (x + y * 2) % 7 < 3 ? '#bfe6ff' : '#4aa8f0';
      if (inside(x, y, 24, 14.5, 5.5, 2.6) && y > 13) return '#f2ac00';
      if (inside(x, y, 14.5, 8, 5.2, 5.2) || inside(x, y, 22.5, 16, 11, 5.6) || (x > 30 && x < 35 && y > 8 + (35 - x) && y < 16)) return '#ffce1f';
      return '#d8f0ff';
    },
    (x, y) => {
      const one = (x >= 4 && x <= 6 && y >= 6 && y <= 18) || (x >= 2 && x <= 3 && y >= 7 && y <= 9);
      const zero = [9, 19, 29].some((left) => {
        const edge = (a, b, c, d) => x >= left + a && x <= left + c && y >= b && y <= d;
        const corner = (x === left || x === left + 8) && (y === 6 || y === 18);
        return edge(0, 6, 8, 18) && !edge(3, 9, 5, 15) && !corner;
      });
      return one || zero ? '#ffffff' : y === 21 && x >= 2 && x <= 37 ? '#ff9db0' : '#e8274b';
    }
  ];

  const random = seeded(7);
  return {
    id: 'one-kilopixel', title: 'One Kilopixel', ratio: '16 / 10', wall: '#b9c0ff', ink: '#14123a',
    text: 'Forty by twenty-five squares: exactly a thousand. Each one knows its color in five images and when to turn.',
    hint: 'Click for the next image. Move across it to push the pixels back.',
    key: '<pxl-rect w="23.6" h="23.6" zoom="abs(cos(\n  ease(ref.shot.value, 1.2, \'inOut\') * PI))">',
    html: () => `
  <pxl-var id="clicks" value="0"></pxl-var>
  <pxl-var id="shot" value="floor(t / 7) + ref.clicks.value"></pxl-var>
  <pxl-var id="push" value="follow(ref.main.isHovered ? 0.75 : 0, 0.6)"></pxl-var>
  <pxl-layer>
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="#b9c0ff" pxl-on-click="ref.clicks.value++"></pxl-rect>
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${times(1000, (i) => {
    const x = i % 40, y = Math.floor(i / 40), cx = x * 25 + 12.5, cy = y * 25 + 12.5;
    const turn = `ease(ref.shot.value, ${short(0.6 + Math.round((x / 39 * 1.1 + y / 24 * 0.4 + random() * 0.35) * 20) / 20)}, 'inOut')`;
    return `
    <pxl-rect x="${cx}" y="${cy}" w="23.6" h="23.6" fill="[${IMAGES.map((at) => `'${at(x, y)}'`)}][round(${turn}) % 5]" ` +
      `zoom="abs(cos(${turn} * PI)) * (1 - ref.push.value * exp((pow(ref.main.mouseX - ${cx}, 2) + pow(ref.main.mouseY - ${cy}, 2)) / -12000))"></pxl-rect>`;
  })}
  </pxl-layer>`
  };
})());
