// No data file: sunrise, sunset and the three twilights come from the sun's declination and the latitude.
gallery.add((() => {
  const LEFT = 70, WIDTH = 690, TOP = 120, HEIGHT = 432, NOON = TOP + HEIGHT / 2;
  const CITIES = [['Longyearbyen', 78.2], ['Reykjavík', 64.1], ['Zürich', 47.4], ['Cairo', 30], ['Quito', -0.2], ['Cape Town', -33.9], ['Ushuaia', -54.8], ['McMurdo', -77.8]];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const STARTS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const BANDS = [[-18, '#1d2a63'], [-12, '#4b3f8f'], [-6, '#d9607a'], [-0.833, '#ffd257']];
  const RAD = Math.PI / 180;
  const declination = (day) => -23.44 * RAD * Math.cos(2 * Math.PI * (day + 10) / 365);

  // Half the arc (0 to PI) that the sun spends above an altitude; sl and cl: sine and cosine of the latitude
  const half = (altitude, day) => {
    const d = declination(day);
    return `acos(clamp((${short(Math.sin(altitude * RAD), 4)} - ref.sl.value * ${short(Math.sin(d), 4)}) / (ref.cl.value * ${short(Math.cos(d), 4)}), -1, 1))`;
  };
  const days = Array.from({ length: 74 }, (_, i) => i * 5);
  const x = (day) => short(LEFT + day / 365 * WIDTH, 1);
  const band = (altitude) => [
    ...days.map((day) => `${x(day)},${NOON} - ${short(HEIGHT / 2 / Math.PI, 3)} * ${half(altitude, day)}`),
    ...days.toReversed().map((day) => `${x(day)},${NOON} + ${short(HEIGHT / 2 / Math.PI, 3)} * ${half(altitude, day)}`)
  ].join('; ');
  const clock = (hours) => `floor(round(${hours} * 60) / 60) + ':' + String(round(${hours} * 60) % 60).padStart(2, '0')`;

  return {
    id: 'daylight', title: 'A Year of Daylight', ratio: '16 / 10', wall: '#ffd257', ink: '#141a45',
    text: 'Each column is one day, midnight to midnight. Near the poles the sun forgets to set, at the equator it never changes its mind.',
    hint: 'Pick a place. Point at a day to read it.',
    key: 'points="70,336 - 68.75 * acos(clamp(\n  (-0.01 - ref.sl.value * -0.39) / …"',
    html: () => `
  <pxl-var id="place" value="2"></pxl-var>
  <pxl-var id="names" value="${JSON.stringify(CITIES.map(([name]) => name)).replaceAll('"', "'")}"></pxl-var>
  <pxl-var id="lats" value="[${CITIES.map(([, lat]) => lat)}]"></pxl-var>
  <pxl-var id="lat" value="ease(ref.lats.value[ref.place.value], 1.4, 'inOut')"></pxl-var>
  <pxl-var id="sl" value="sin(ref.lat.value * PI / 180)"></pxl-var>
  <pxl-var id="cl" value="cos(ref.lat.value * PI / 180)"></pxl-var>
  <pxl-var id="starts" value="[${STARTS}]"></pxl-var>
  <pxl-var id="today" value="ref.starts.value[time('month') - 1] + floor(time('date')) - 1"></pxl-var>
  <pxl-var id="pointing" value="ref.plot.isHovered"></pxl-var>
  <pxl-var id="pick" value="ref.pointing.value ? clamp(floor((ref.main.mouseX - ${LEFT}) / ${WIDTH} * 365), 0, 364) : ref.today.value"></pxl-var>
  <pxl-var id="dec" value="-0.40911 * cos(2 * PI * (ref.pick.value + 10) / 365)"></pxl-var>
  <pxl-var id="sun" value="acos(clamp((-0.01454 - ref.sl.value * sin(ref.dec.value)) / (ref.cl.value * cos(ref.dec.value)), -1, 1)) * 12 / PI"></pxl-var>
  <pxl-var id="month" value="ref.starts.value.filter((s) => s <= ref.pick.value).length - 1"></pxl-var>

  <pxl-layer>
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="#0b1136" style="pointer-events: none"></pxl-rect>
    <pxl-rect id="plot" anchor="top-left" x="${LEFT}" y="${TOP}" w="${WIDTH}" h="${HEIGHT}" fill="#101848"></pxl-rect>${BANDS.map(([altitude, color]) => `
    <pxl-polyline points="${band(altitude)}" closed="true" fill="${color}" style="pointer-events: none"></pxl-polyline>`).join('')}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${[0, 6, 12, 18, 24].map((hour) => `
    <pxl-line x1="${LEFT}" x2="${LEFT + WIDTH}" y1="${TOP + hour * 18}" y2="${TOP + hour * 18}" stroke="rgba(255, 255, 255, 0.18)"></pxl-line>
    <pxl-text x="${LEFT - 12}" y="${TOP + hour * 18}" text="${hour}:00" align="right" size="14" font="Archivo, sans-serif" fill="#b9c0ee"></pxl-text>`).join('')}${MONTHS.map((name, i) => `
    <pxl-text x="${short(LEFT + (STARTS[i] + 15) / 365 * WIDTH, 0)}" y="${TOP + HEIGHT + 20}" text="${name}" size="14" font="Archivo, sans-serif" fill="#b9c0ee"></pxl-text>`).join('')}
    <pxl-text x="${LEFT}" y="${TOP + HEIGHT + 48}" text="Solar time: 12:00 is when the sun stands highest." align="left" size="14" font="Archivo, sans-serif" fill="#8b94cf"></pxl-text>
  </pxl-layer>
  <pxl-layer style="pointer-events: none">
    <pxl-text x="${LEFT}" y="52" text="\${floor(round(ref.sun.value * 120) / 60)} h \${round(ref.sun.value * 120) % 60} min of sun in \${ref.names.value[ref.place.value]}" align="left" size="36" weight="700" font="Archivo, sans-serif" fill="#fff"></pxl-text>
    <pxl-text x="${LEFT}" y="90" text="\${ref.pointing.value ? '' : 'Today, '}\${floor(ref.pick.value - ref.starts.value[ref.month.value] + 1)} \${${JSON.stringify(MONTHS).replaceAll('"', "'")}[ref.month.value]}. \${ref.sun.value > 11.99 ? 'The sun does not set.' : ref.sun.value < 0.01 ? 'The sun does not rise.' : 'Sunrise ' + ${clock('(12 - ref.sun.value)')} + ', sunset ' + ${clock('(12 + ref.sun.value)')} + '.'}" align="left" size="18" font="Archivo, sans-serif" fill="#b9c0ee"></pxl-text>
    <pxl-group x="${LEFT} + (ref.pick.value + 0.5) * ${short(WIDTH / 365, 4)}">
      <pxl-line y1="${TOP}" y2="${TOP + HEIGHT}" stroke="#0b1136" strokewidth="2"></pxl-line>
      <pxl-circle y="${NOON} - ref.sun.value * 18" r="6" fill="#fff" stroke="#0b1136" strokewidth="2"></pxl-circle>
      <pxl-circle y="${NOON} + ref.sun.value * 18" r="6" fill="#fff" stroke="#0b1136" strokewidth="2"></pxl-circle>
    </pxl-group>
  </pxl-layer>
  <pxl-layer>${CITIES.map(([name, lat], i) => `
    <pxl-group id="city${i}" x="800" y="${139 + i * 37}" pxl-on-click="ref.place.value = ${i}">
      <pxl-rect anchor="left" x="-10" w="180" h="33" fill="ref.place.value == ${i} ? '#ffd257' : ref.city${i}.isHovered ? '#26307a' : '#151e57'"></pxl-rect>
      <pxl-text text="${name}" align="left" size="16" weight="600" font="Archivo, sans-serif" fill="ref.place.value == ${i} ? '#0b1136' : '#fff'"></pxl-text>
      <pxl-text x="160" text="${Math.round(Math.abs(lat))}°${Math.abs(lat) < 1 ? '' : lat > 0 ? ' N' : ' S'}" align="right" size="14" font="Archivo, sans-serif" fill="ref.place.value == ${i} ? '#0b1136' : '#b9c0ee'"></pxl-text>
    </pxl-group>`).join('')}
  </pxl-layer>
  <pxl-layer style="pointer-events: none">${BANDS.toReversed().map(([, color], i) => `
    <pxl-rect x="798" y="${456 + i * 24}" w="14" h="14" fill="${color}"></pxl-rect>
    <pxl-text x="814" y="${456 + i * 24}" text="${['Sun is up', 'Civil twilight', 'Nautical twilight', 'Astronomical twilight'][i]}" align="left" size="14" font="Archivo, sans-serif" fill="#b9c0ee"></pxl-text>`).join('')}
    <pxl-rect x="798" y="552" w="14" h="14" fill="#101848" stroke="#3a448f"></pxl-rect>
    <pxl-text x="814" y="552" text="Night" align="left" size="14" font="Archivo, sans-serif" fill="#b9c0ee"></pxl-text>
  </pxl-layer>`
  };
})());
