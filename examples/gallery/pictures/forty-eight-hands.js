// After ClockClock 24 by Humans since 1982: 24 clocks whose hands stand together as digits.
gallery.add((() => {
  const ANGLE = { r: 0, d: 90, l: 180, u: 270, '.': 135 };
  // Six clocks per digit (left, right; three rows), two hands each
  const DIGITS = ['rd ld ud ud ur ul', '.. dd .. ud .. uu', 'rr ld rd ul ur ll', 'rr ld rr ud rr ul', 'dd dd ur ud .. uu',
    'rd ll ur ld rr ul', 'rd ll ud ld ur ul', 'rr ld .. ud .. uu', 'rd ld ur ul ur ul', 'rd ld ur ud rr ul'];
  const table = DIGITS.map((digit) => [...digit.replaceAll(' ', '')].map((c) => ANGLE[c]));

  return {
    id: 'forty-eight-hands', title: 'Forty-Eight Hands', ratio: '5 / 2', wall: '#e4e6ea', ink: '#15171c',
    text: 'Twenty-four clocks that cannot tell the time alone. Every few seconds they let go, dance, and agree on it again. After ClockClock 24 by Humans since 1982.',
    hint: 'Wait for it. It shows your real time.',
    key: 'rotate="ease(ref.turn.value * 360 +\n  ref.digits.value[ref.d1.value][4], 5)"',
    html: () => `
  <pxl-var id="digits" value="${JSON.stringify(table)}"></pxl-var>
  <pxl-var id="d0" value="floor(time('h') / 10)"></pxl-var>
  <pxl-var id="d1" value="floor(time('h')) % 10"></pxl-var>
  <pxl-var id="d2" value="floor(time('m') / 10)"></pxl-var>
  <pxl-var id="d3" value="floor(time('m')) % 10"></pxl-var>
  <pxl-var id="turn" value="floor((t + 7) / 10)"></pxl-var>
  <pxl-layer>
    <pxl-rect x="500" y="200" w="1000" h="400" fill="#f6f7f9"></pxl-rect>${times(24, (i) => `
    <pxl-circle x="${80 + (i % 8) * 120}" y="${80 + Math.floor(i / 8) * 120}" r="57" fill="linear(60, ['#ffffff', '#e9ebef'])" stroke="#d9dce2" strokewidth="1.5"></pxl-circle>`)}
  </pxl-layer>
  <pxl-layer>${times(24, (i) => {
    const column = i % 8, row = Math.floor(i / 8), place = row * 2 + column % 2;
    return times(2, (hand) => {
      const time = `ref.digits.value[ref.d${column >> 1}.value][${place * 2 + hand}]`;
      // Three dances, one after the other: a slope, a fan, a ripple
      const dances = [45 + hand * 180, column * 22.5 + hand * 180, (column - 3.5) * (row - 1) * 24 + 90 + hand * 90].map((a) => short(a, 1));
      return `
    <pxl-rect anchor="left" x="${80 + column * 120}" y="${80 + row * 120}" w="${hand ? 55 : 59}" h="10" fill="#15171c" ` +
        `rotate="ease(ref.turn.value * ${hand ? -360 : 360} + (ref.turn.value % 2 ? [${dances}][(ref.turn.value >> 1) % 3] : ${time}), ${short(4.2 + column * 0.28 + row * 0.15)}, 'inOut')"></pxl-rect>`;
    }) + `
    <pxl-circle x="${80 + column * 120}" y="${80 + row * 120}" r="5" fill="#15171c"></pxl-circle>`;
  })}
  </pxl-layer>`
  };
})());
