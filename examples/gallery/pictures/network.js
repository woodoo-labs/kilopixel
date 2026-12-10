// The Kilopixel language as a transit map. A line is a polyline, a train is the same polyline with one moving dash.
gallery.add((() => {
  const LINES = [
    { name: 'Structure', color: '#23262e', path: [[70, 320], [900, 320]] },
    { name: 'Shapes', color: '#e5322d', path: [[70, 110], [320, 110], [400, 190], [400, 450], [340, 510], [130, 510]] },
    { name: 'Paint', color: '#1268d6', path: [[70, 420], [300, 420], [510, 210], [510, 110], [560, 60], [760, 60]] },
    { name: 'Time', color: '#f5a800', path: [[620, 190], [880, 190], [930, 140], [930, 60]] },
    { name: 'Motion', color: '#00945e', path: [[620, 110], [620, 420], [680, 480], [930, 480]] },
    { name: 'Pointer', color: '#c2268f', path: [[500, 545], [500, 440], [685, 255], [900, 255]] }
  ];
  // line, x, y, name, where the label goes, what the station is
  const STATIONS = [
    [0, 70, 320, 'stage', 'b', 'The root: a box on the page, 1000 units wide.'],
    [0, 170, 320, 'layer', 'b', 'Its own canvas. Redraws only when something in it changed.'],
    [0, 270, 320, 'group', 'b', 'Moves, turns and scales its children together.'],
    [0, 738, 320, 'toLocal()', 'b', 'Where another element is, in your own coordinates.'],
    [0, 826, 320, 'var', 'b', 'A value that others read. Draws nothing.'],
    [0, 900, 320, 'grid', 'b', 'An infinite grid that draws only its visible part.'],
    [1, 70, 110, 'circle', 't', 'Discs, rings, arcs, pies and chords.'],
    [1, 160, 110, 'ellipse', 't', 'A circle with two radii.'],
    [1, 250, 110, 'rect', 't', 'Four corners, each with its own radius.'],
    [1, 400, 225, 'line', 'l', 'Two points and, if you like, two arrowheads.'],
    [1, 400, 420, 'polyline', 'r', 'Many points, straight or smooth, each one an expression.'],
    [1, 250, 510, 'text', 't', 'Words with live values inside.'],
    [1, 130, 510, 'custom', 't', 'Your own shape: a class with a draw() method.'],
    [2, 70, 420, 'filter', 'b', 'Blur, contrast, hue and their friends.'],
    [2, 160, 420, 'mask', 'b', 'Cuts a shape with the shapes before it.'],
    [2, 250, 420, 'blend', 'b', 'Multiply, screen and the other ways to mix.'],
    [2, 460, 260, 'fill', 'r', 'A color, a gradient, or an expression that picks one.'],
    [2, 510, 190, 'stroke', 'r', 'The outline, with its width, caps, joins and dashes.'],
    [2, 510, 125, 'linear()', 'r', 'A gradient along a line.'],
    [2, 620, 60, 'radial()', 't', 'A gradient between two circles.'],
    [2, 760, 60, 'conic()', 't', 'A gradient around a point.'],
    [3, 692, 190, 'loop()', 't', '0 to 1, then again from 0.'],
    [3, 765, 190, 'wave()', 't', 'Smoothly up to 1 and back down.'],
    [3, 840, 190, 'bounce()', 't', 'A ball that never gets tired.'],
    [3, 930, 125, 'pulse()', 'l', 'A heartbeat: mostly rest, then a spike.'],
    [3, 930, 60, 'time()', 'l', 'The real clock, for real clocks.'],
    [4, 620, 110, 'tween()', 'r', 'Plays once, when its element appears.'],
    [4, 620, 400, 'follow()', 'r', 'Fast first, then slower, until it arrives.'],
    [4, 730, 480, 'spring()', 't', 'Overshoots, thinks about it, settles.'],
    [4, 830, 480, 'ease()', 't', 'Takes exactly as long as you say.'],
    [4, 930, 480, 'curve()', 't', 'Bends any value from 0 to 1.'],
    [5, 500, 545, 'click', 'l', 'pxl-on-click: a press and a release on the same shape.'],
    [5, 500, 480, 'enter', 'l', 'pxl-on-enter: the pointer comes onto the shape.'],
    [5, 755, 255, 'isHovered', 't', 'True while the pointer is over the shape.'],
    [5, 900, 255, 'mouseX', 't', 'The pointer in stage units, from 0 to 1000.']
  ];
  const HUBS = [
    [400, 320, 'shape', 'What every shape shares: ten transforms, fill, stroke, shadow. Change here for Paint.'],
    [620, 320, 'ref', 'Read any element by its id. Change here for Motion and Pointer.'],
    [620, 190, 't', 'The time of the stage in seconds. Change here for Motion.']
  ];
  const PLACE = { t: 'y="-19"', b: 'y="20"', r: 'x="15" align="left"', l: 'x="-15" align="right"' };
  const FONT = 'font="Archivo, sans-serif"';
  const length = (path) => path.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - path[i][0], y - path[i][1]), 0);
  const points = (path) => path.map((p) => p.join(',')).join('; ');
  const lit = (line) => `ease(ref.focus.value == -1 || ref.focus.value == ${line} ? 1 : 0.14)`;
  const all = [...STATIONS.map((s) => [s[3], s[5]]), ...HUBS.map((h) => [h[2], h[3]]),
    ['Mind the gap', `${STATIONS.length + HUBS.length} words of Kilopixel. Change trains wherever two lines meet.`]];
  const list = (index) => `[${all.map((entry) => `'${entry[index]}'`).join(', ')}]`;

  return {
    id: 'network', title: 'The Network', ratio: '16 / 10', wall: '#00794c', ink: '#f4fff9',
    text: 'The whole language on one transit map. Every line is a polyline, and every train is that same polyline again with a single moving dash.',
    hint: 'Point at a station to learn its word, or at a line in the key to follow it.',
    key: '<pxl-polyline points="70,320; 900,320"\n  linedash="[26, 3000]"\n  dashoffset="-yoyo(18) * 804">',
    html: () => `
  <pxl-var id="focus" value="-1"></pxl-var>
  <pxl-var id="here" value="${all.length - 1}"></pxl-var>
  <pxl-var id="words" value="${list(0)}"></pxl-var>
  <pxl-var id="notes" value="${list(1)}"></pxl-var>
  <pxl-layer style="pointer-events: none">
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="#fbfcfb"></pxl-rect>
    <pxl-polyline points="-40,372; 330,372; 440,482; 560,482; 680,362; 1040,362" stroke="#d3ebf7" strokewidth="30" linejoin="round"></pxl-polyline>${LINES.map((line, i) => `
    <pxl-polyline points="${points(line.path)}" stroke="${line.color}" strokewidth="13" linejoin="round" linecap="round" alpha="${lit(i)}"></pxl-polyline>`).join('')}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${LINES.map((line, i) => [0, 1].map((train) => {
    const way = Math.round(length(line.path)), period = Math.round(way / 46), run = `curve(yoyo(${period}), 'inOut')`;
    return `
    <pxl-polyline points="${points(line.path)}" stroke="#fff" strokewidth="5" linejoin="round" linecap="round" linedash="[26, 3000]" dashoffset="-${way - 26} * ${train ? `(1 - ${run})` : run}" alpha="${lit(i)}"></pxl-polyline>`;
  }).join('')).join('')}
  </pxl-layer>
  <pxl-layer>${STATIONS.map(([line, x, y, name, place], i) => `
    <pxl-group id="s${i}" x="${x}" y="${y}" pxl-on-enter="ref.here.value = ${i}">
      <pxl-circle r="22" fill="rgba(255, 255, 255, 0.01)"></pxl-circle>
      <pxl-circle r="7" zoom="spring(ref.s${i}.isHovered ? 1.6 : 1, 0.4, 0.5)" fill="#fff" stroke="${LINES[line].color}" strokewidth="4" alpha="${lit(line)}"></pxl-circle>
      <pxl-text ${PLACE[place]} text="${name}" size="15.5" weight="600" ${FONT} fill="#23262e" alpha="${lit(line)}"></pxl-text>
    </pxl-group>`).join('')}${HUBS.map(([x, y, name], i) => `
    <pxl-group id="hub${i}" x="${x}" y="${y}" pxl-on-enter="ref.here.value = ${STATIONS.length + i}">
      <pxl-circle r="24" fill="rgba(255, 255, 255, 0.01)"></pxl-circle>
      <pxl-circle r="14" zoom="spring(ref.hub${i}.isHovered ? 1.35 : 1, 0.4, 0.5)" fill="#fff" stroke="#23262e" strokewidth="5"></pxl-circle>
      <pxl-text x="${name === 't' ? -24 : 18}" y="${name === 't' ? 0 : 26}" align="${name === 't' ? 'right' : 'left'}" text="${name}" size="21" weight="800" ${FONT} fill="#23262e"></pxl-text>
    </pxl-group>`).join('')}${LINES.map((line, i) => `
    <pxl-group x="${44 + i * 78}" y="592" pxl-on-enter="ref.focus.value = ${i}" pxl-on-leave="ref.focus.value = -1">
      <pxl-rect anchor="left" x="-6" w="78" h="44" fill="rgba(255, 255, 255, 0.01)"></pxl-rect>
      <pxl-line y1="-9" y2="-9" x2="58" stroke="${line.color}" strokewidth="8" linecap="round"></pxl-line>
      <pxl-text y="9" x="-4" text="${line.name}" align="left" size="14" weight="600" ${FONT} fill="#23262e"></pxl-text>
    </pxl-group>`).join('')}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">
    <pxl-text x="590" y="546" text="\${ref.words.value[ref.here.value]}" align="left" size="30" weight="800" ${FONT} fill="#23262e"></pxl-text>
    <pxl-text x="590" y="570" text="\${ref.notes.value[ref.here.value]}" align="left" baseline="top" width="375" size="15.5" ${FONT} fill="#4b505c"></pxl-text>
  </pxl-layer>`
  };
})());
