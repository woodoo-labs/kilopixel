// A landscape on rollers: every strip is drawn once, twice as wide as its loop, and slides. Nearer strips slide faster.
// One variable is the time of day; every color is a mix of four (night, dawn, day, dusk).
gallery.add((() => {
  const random = seeded(11);
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  // A color for night, dawn, day and dusk, mixed by the four weights
  const tone = (...colors) => {
    const parts = colors.map(rgb);
    return `rgb(${[0, 1, 2].map((c) => ['n', 'a', 'd', 'u'].map((w, i) => `ref.${w}.value*${parts[i][c]}`).join('+'))})`;
  };

  // A skyline that repeats after `width`, so its end fits its start
  const skyline = (width, step, height, bottom) => {
    const points = [];
    for (let x = 0; x <= width + 1000; x += step) points.push(`${x},${short(height((x % width) / width * Math.PI * 2, x / step % (width / step)), 1)}`);
    return `0,${bottom}; ${points.join('; ')}; ${width + 1000},${bottom}`;
  };
  const roll = (width, seconds) => `-loop(${seconds}) * ${width}`;

  // A ridge that meets its own start: halve every slope again and again, with smaller and smaller errors
  const ridge = (peaks, rough) => {
    let line = peaks;
    for (let error = rough; line.length < 128; error *= 0.52) line = line.flatMap((h, i) => [h, (h + line[(i + 1) % line.length]) / 2 + (random() - 0.5) * error]);
    return line;
  };
  const far = ridge([38, 150, 74, 112, 30, 88, 46, 182, 60, 124, 34, 96, 52, 160, 80, 118], 34), near = ridge([10, 62, 24, 90, 6, 48, 20, 74, 34, 58, 8, 84, 30, 66, 12, 44], 26);
  const firs = Array.from({ length: 160 }, () => 10 + random() * 15);
  const twice = (width, make) => make(0) + make(width);

  const house = (x, y, size, walls) => `
      <pxl-group x="${x}" y="${y}" zoom="${size}">
        <pxl-rect anchor="bottom" w="64" h="36" fill="${walls}"></pxl-rect>
        <pxl-polyline points="-42,-34; 0,-64; 42,-34" closed="true" fill="${tone('#1a1426', '#6a3a44', '#a5432f', '#5e2436')}"></pxl-polyline>
        <pxl-rect x="-16" y="-19" w="11" h="13" fill="${tone('#ffd36b', '#ffe3a3', '#3f5563', '#ffc14d')}"></pxl-rect>
        <pxl-rect x="4" y="-19" w="11" h="13" fill="${tone('#ffd36b', '#8c6a70', '#3f5563', '#ffc14d')}"></pxl-rect>
        <pxl-rect x="22" y="-11" w="11" h="22" fill="${tone('#120e1c', '#553038', '#6b4630', '#3a1a2a')}"></pxl-rect>
      </pxl-group>`;
  const cow = (x, y, flip) => `
      <pxl-group x="${x}" y="${y}" scalex="${flip}">
        <pxl-rect y="-15" w="30" h="15" r="5" fill="${tone('#4a4660', '#d8b6b0', '#f7f2ea', '#c99a98')}"></pxl-rect>
        <pxl-rect x="-4" y="-17" w="11" h="9" r="4" fill="${tone('#15121f', '#4a3038', '#4b352b', '#3a1f2c')}"></pxl-rect>
        <pxl-rect x="19" y="-19" w="11" h="10" r="4" fill="${tone('#15121f', '#4a3038', '#4b352b', '#3a1f2c')}" rotate="30 + wave(3) * 12"></pxl-rect>
        <pxl-line x1="-11" x2="-11" y1="-10" stroke="${tone('#4a4660', '#d8b6b0', '#f7f2ea', '#c99a98')}" strokewidth="4"></pxl-line>
        <pxl-line x1="11" x2="11" y1="-10" stroke="${tone('#4a4660', '#d8b6b0', '#f7f2ea', '#c99a98')}" strokewidth="4"></pxl-line>
      </pxl-group>`;

  return {
    id: 'window-seat', title: 'Window Seat', ratio: '16 / 10', wall: '#7d2b34', ink: '#ffe9dc',
    text: 'The train never moves. Five painted strips slide past the glass at five speeds, and one variable carries the whole day from night to night.',
    hint: 'Move left or right to choose the hour. Leave, and the day runs on.',
    key: '<pxl-group x="-loop(2.2) * 1100">  poles\n<pxl-group x="-loop(190) * 2048"> peaks',
    html: () => `
  <pxl-var id="day" value="follow(ref.main.isHovered ? clamp((ref.main.mouseX - 60) / 880, 0, 1) : (yoyo(38) * 0.86 + 0.07), 1.4)"></pxl-var>
  <pxl-var id="a" value="max(0, 1 - abs(ref.day.value - 0.25) / 0.17)"></pxl-var>
  <pxl-var id="u" value="max(0, 1 - abs(ref.day.value - 0.79) / 0.15)"></pxl-var>
  <pxl-var id="d" value="ref.day.value > 0.25 && ref.day.value < 0.79 ? 1 - ref.a.value - ref.u.value : 0"></pxl-var>
  <pxl-var id="n" value="1 - ref.a.value - ref.u.value - ref.d.value"></pxl-var>

  <pxl-layer>
    <pxl-rect x="500" y="260" w="900" h="460" fill="linear(90, [0, ${tone('#070b26', '#5c6fb5', '#3f9be8', '#3b2a78')}, 0.45, ${tone('#141a47', '#f0a3a8', '#8fcdf5', '#d9527a')}, 0.8, ${tone('#27306b', '#ffd9a0', '#d8f0fb', '#ffa04d')}])"></pxl-rect>
  </pxl-layer>
  <pxl-layer alpha="ref.n.value">${times(70, () => `
    <pxl-circle x="${short(60 + random() * 880, 0)}" y="${short(50 + random() * 230, 0)}" r="${short(0.6 + random() * 1.3, 1)}" fill="#fff" alpha="${short(0.4 + random() * 0.6, 1)}"></pxl-circle>`)}
  </pxl-layer>
  <pxl-layer>
    <pxl-circle x="lerp(60, 940, (ref.day.value - 0.15) / 0.74)" y="330 - 250 * sin(clamp((ref.day.value - 0.15) / 0.74, -0.2, 1.2) * PI)" r="27" fill="${tone('#ffb45c', '#ffdf9c', '#fffbe0', '#ff6a3c')}" shadowcolor="#ffd27a" shadowblur="60"></pxl-circle>
    <pxl-circle x="ref.day.value < 0.5 ? 720 + ref.day.value * 700 : 190 + (1 - ref.day.value) * -500" y="120 + min(ref.day.value, 1 - ref.day.value) * 900" r="20" fill="#f3f0ff"></pxl-circle>
  </pxl-layer>

  <pxl-layer y="sin(t * 9) * 0.5 + sin(t * 23) * 0.3">
    <pxl-group x="${roll(2048, 190)}">
      <pxl-polyline points="${skyline(2048, 16, (_, i) => 312 - far[i % 128], 420)}" closed="true" fill="linear(90, [0, ${tone('#8f9bd6', '#ffe1da', '#ffffff', '#ffc2b5')}, 0.3, ${tone('#6f7bb8', '#f2bdc0', '#f1f8fd', '#e8909c')}, 0.36, ${tone('#2f3a78', '#9d86b8', '#7fa3c7', '#7d4a8c')}, 1, ${tone('#27306b', '#f2c3b0', '#c7e3f2', '#f0906a')}])"></pxl-polyline>
    </pxl-group>
    <pxl-group x="${roll(2048, 105)}">
      <pxl-polyline points="${skyline(2048, 16, (_, i) => 350 - near[i % 128], 450)}" closed="true" fill="linear(90, [${tone('#1c2558', '#7c6f9c', '#5b8fa8', '#5c3577')}, ${tone('#27306b', '#d9aaa8', '#b5dbe0', '#c96a72')}])"></pxl-polyline>
    </pxl-group>
    <pxl-group x="${roll(2000, 60)}">
      <pxl-polyline points="${skyline(2000, 12.5, (a, i) => 356 + Math.sin(a * 2) * 16 + Math.sin(a * 5 + 1) * 10 - (i % 2 ? firs[i % 160] : 0), 460)}" closed="true" fill="linear(90, [${tone('#10183d', '#5b5a82', '#2f7a63', '#43275e')}, ${tone('#1c2650', '#b98f9a', '#79b598', '#8c4668')}])"></pxl-polyline>
    </pxl-group>
    <pxl-group x="${roll(2000, 22)}">
      <pxl-polyline points="${skyline(2000, 40, (a) => 392 + Math.sin(a * 2 + 2) * 15 + Math.sin(a * 3) * 8, 500)}" closed="true" fill="linear(90, [${tone('#141b36', '#8b8a68', '#8ccb4f', '#6b3a4c')}, ${tone('#0d1228', '#5f6a50', '#56a33a', '#42243c')}])"></pxl-polyline>${twice(2000, (x) =>
        house(x + 240, 408, 1, tone('#2a2640', '#d9b3a3', '#f6ead2', '#b8746e')) + house(x + 330, 402, 0.8, tone('#2a2640', '#c99b96', '#e9d3b0', '#a3606a')) +
        house(x + 900, 410, 1.15, tone('#2a2640', '#d9b3a3', '#f2dcc0', '#b8746e')) + house(x + 1560, 404, 0.9, tone('#2a2640', '#d2a9a0', '#fff3dc', '#b8746e')) +
        cow(x + 560, 418, 1) + cow(x + 622, 426, -1) + cow(x + 700, 414, 1) + cow(x + 1240, 420, -1) + cow(x + 1330, 426, 1))}
    </pxl-group>
    <pxl-group x="${roll(1100, 2.2)}">
      <pxl-polyline points="${skyline(1100, 20, (a, i) => 462 - Math.abs(Math.sin(a * 4) * 12 + Math.sin(a * 9 + 1) * 9) - (i % 3) * 3, 520)}" closed="true" smooth="true" fill="${tone('#080b1a', '#3d4a3a', '#2f7a30', '#2a1628')}"></pxl-polyline>${times(4, (i) => `
      <pxl-group x="${i * 550 + 120}">
        <pxl-line y1="90" y2="500" stroke="${tone('#05070f', '#4a3538', '#6b4d3a', '#2a1422')}" strokewidth="9"></pxl-line>
        <pxl-line x1="-34" x2="34" y1="112" y2="112" stroke="${tone('#05070f', '#4a3538', '#6b4d3a', '#2a1422')}" strokewidth="7"></pxl-line>
        <pxl-polyline points="-30,106; 110,142; 245,154; 380,142; 520,106" smooth="true" stroke="${tone('#05070f', '#4a3538', '#4a4a50', '#2a1422')}" strokewidth="1.6"></pxl-polyline>
        <pxl-polyline points="30,106; 170,148; 305,162; 440,148; 580,106" smooth="true" stroke="${tone('#05070f', '#4a3538', '#4a4a50', '#2a1422')}" strokewidth="1.6"></pxl-polyline>
      </pxl-group>`)}
    </pxl-group>
  </pxl-layer>

  <pxl-layer>
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="#b8424a"></pxl-rect>
    <pxl-rect x="500" y="262" w="884" h="428" r="46" fill="#000" mask="destination-out"></pxl-rect>
    <pxl-rect x="500" y="262" w="884" h="428" r="46" stroke="#f1e4d6" strokewidth="14"></pxl-rect>
    <pxl-rect x="500" y="262" w="862" h="406" r="36" stroke="#2c1418" strokewidth="5"></pxl-rect>
    <pxl-polyline points="250,62; 360,62; 170,462; 100,462; 78,440; 78,424" closed="true" fill="rgba(255, 255, 255, 0.07)"></pxl-polyline>
    <pxl-polyline points="400,62; 440,62; 250,462; 210,462" closed="true" fill="rgba(255, 255, 255, 0.07)"></pxl-polyline>
    <pxl-rect x="500" y="566" w="1000" h="118" fill="#8c2c36"></pxl-rect>
    <pxl-rect x="500" y="514" w="1000" h="14" fill="#f1e4d6"></pxl-rect>
  </pxl-layer>
  <pxl-layer y="sin(t * 23) * 0.5">
    <pxl-ellipse x="800" y="574" rx="84" ry="12" fill="rgba(44, 10, 16, 0.35)"></pxl-ellipse>
    <pxl-ellipse x="796" y="568" rx="70" ry="11" fill="#f1e4d6"></pxl-ellipse>
    <pxl-circle x="846" y="524" r="17" stroke="#fffaf3" strokewidth="8"></pxl-circle>
    <pxl-rect x="796" y="527" w="88" h="76" r3="30" r4="30" fill="linear(0, ['#fffaf3', '#e3d0c0'])"></pxl-rect>
    <pxl-ellipse x="796" y="489" rx="44" ry="8" fill="#fffaf3"></pxl-ellipse>
    <pxl-ellipse x="796" y="490" rx="38" ry="5.5" fill="#4a2417"></pxl-ellipse>${times(3, (i) => `
    <pxl-polyline points="${[0, 1, 2, 3, 4].map((k) => `${780 + i * 16} + sin(t * 1.6 + ${short(k * 1.1 + i)}) * ${k * 3},${478 - k * 20}`).join('; ')}" smooth="true" stroke="linear(90, ['rgba(255, 255, 255, 0)', 'rgba(255, 255, 255, 0.5)'])" strokewidth="6" linecap="round"></pxl-polyline>`)}
  </pxl-layer>`
  };
})());
