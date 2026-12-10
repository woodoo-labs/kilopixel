// Soft circles on white: blurred, then pushed to black or white by contrast(). Where two blurs add up, they merge.
gallery.add((() => {
  const random = seeded(5);
  return {
    id: 'lava', title: 'Slow Wax', ratio: '4 / 5', wall: '#2a0a4a', ink: '#ffd3e6',
    text: 'A few dark circles and one filter. A blur lets them touch, a hard contrast decides where the wax ends.',
    hint: 'Hold a drop of your own: move slowly.',
    key: '<pxl-layer\n  filter="[blur(23), contrast(3200)]">',
    html: () => `
  <pxl-var id="held" value="follow(ref.main.isHovered ? 1 : 0, 0.8)"></pxl-var>
  <pxl-layer filter="[blur(23), contrast(3200)]" style="scale: 1.14" x="500" y="625" dx="-500" dy="-625" zoom="${short(1 / 1.14, 4)}">
    <pxl-rect x="500" y="625" w="1300" h="1600" fill="#fff"></pxl-rect>
    <pxl-ellipse x="500" y="1290" rx="760" ry="130 + wave(11) * 26" fill="#000"></pxl-ellipse>
    <pxl-ellipse x="500" y="-60" rx="700" ry="100 + wave(13) * 30" fill="#000"></pxl-ellipse>${times(15, (i) => {
      const r = short(38 + random() * 78, 0), period = short(17 + r * 0.16 + random() * 9, 1), phase = short(random() * 40, 1);
      return `
    <pxl-ellipse x="${short(150 + random() * 700, 0)} + sin(t / ${short(3 + random() * 3, 1)}) * ${short(30 + random() * 60, 0)}" ` +
        `y="625 + cos((t + ${phase}) / ${period} * PI * 2) * 640" rx="${r}" ` +
        `ry="${r} * (1 + 0.28 * abs(sin((t + ${phase}) / ${period} * PI * 2)))" fill="#000"></pxl-ellipse>`;
    })}
    <pxl-circle x="follow(ref.main.mouseX, 0.9)" y="follow(ref.main.mouseY, 0.9)" r="ref.held.value * 92" fill="#000"></pxl-circle>
  </pxl-layer>
  <pxl-layer blend="screen">
    <pxl-rect x="500" y="625" w="1000" h="1250" fill="linear(90, [0, '#ffd02e', 0.45, '#ff5a36', 1, '#ff1f7a'])"></pxl-rect>
  </pxl-layer>
  <pxl-layer blend="multiply">
    <pxl-rect x="500" y="625" w="1000" h="1250" fill="linear(90, [0, '#ffe9c4', 1, '#ffb3d9'])"></pxl-rect>
  </pxl-layer>`
  };
})());
