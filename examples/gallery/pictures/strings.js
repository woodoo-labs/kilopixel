// A harp. A pluck flips a switch; the string is the distance between the switch and a spring chasing it.
// The sound is a Karplus-Strong string: a burst of noise in a loop that keeps averaging itself.
gallery.add((() => {
  const N = 19;
  const NOTES = [0, 2, 4, 7, 9]; // pentatonic: no wrong notes
  const frequency = (i) => 110 * 2 ** ((NOTES[i % 5] + 12 * Math.floor(i / 5)) / 12);
  const x = (i) => short(90 + i * (820 / (N - 1)), 1);
  const top = (i) => short(84 + 40 * Math.sin(i / (N - 1) * Math.PI * 1.5 + 2.4) + i * 7, 1);
  const bottom = (i) => short(574 - i * 13.5, 1);
  const color = (i) => `hsl(${Math.round(350 - i * 8.5)}, 92%, ${short(66 + i * 0.5, 0)}%)`;

  // 13 points: farthest out where the string was plucked, still at both ends
  const string = (i) => {
    const points = Array.from({ length: 13 }, (_, k) => {
      const p = k / 12, y = short(top(i) + (bottom(i) - top(i)) * p, 1);
      if (k === 0 || k === 12) return `${x(i)},${y}`;
      return `${x(i)} + ref.pull${i}.value * ${short(34 - i * 0.9, 1)} * min(${short(p, 3)} / ref.at${i}.value, ${short(1 - p, 3)} / (1 - ref.at${i}.value)),${y}`;
    });
    return `
    <pxl-polyline points="${points.join('; ')}" smooth="true" stroke="${color(i)}" strokewidth="${short(5.4 - i * 0.19)}" linecap="round"></pxl-polyline>`;
  };

  return {
    id: 'strings', title: 'Nineteen Strings', ratio: '16 / 10', wall: '#e9d8ff', ink: '#2b0b4f',
    text: 'A harp without a wrong note. No string knows what time it is: each one is a switch and a spring that is always a little late.',
    hint: 'Click once for sound, then sweep across.',
    key: '<pxl-var id="pull4" value="ref.hit4.value\n  - spring(ref.hit4.value, 0.29, 0.9)">',
    html: () => `
  <pxl-var id="sound" value="0"></pxl-var>${times(N, (i) => `
  <pxl-var id="hit${i}" value="0"></pxl-var>
  <pxl-var id="at${i}" value="0.5"></pxl-var>
  <pxl-var id="pull${i}" value="ref.hit${i}.value - spring(ref.hit${i}.value, ${short(0.34 - i * 0.012, 3)}, 0.9)"></pxl-var>
  <pxl-var id="glow${i}" value="abs(ref.hit${i}.value - follow(ref.hit${i}.value, 2.4))"></pxl-var>`)}
  <pxl-layer>
    <pxl-rect x="500" y="312.5" w="1000" h="625" fill="linear(20, ['#2b0b4f', '#4a0f5c'])"></pxl-rect>
  </pxl-layer>
  <pxl-layer>${times(N, (i) => `
    <pxl-rect x="${x(i)}" y="${short((top(i) + bottom(i)) / 2)}" w="64" h="${short(bottom(i) - top(i))}" alpha="ref.glow${i}.value * 0.4" fill="linear(0, ['hsla(${Math.round(350 - i * 8.5)}, 92%, 66%, 0)', '${color(i)}', 'hsla(${Math.round(350 - i * 8.5)}, 92%, 66%, 0)'])"></pxl-rect>`)}${times(N, string)}
  </pxl-layer>
  <pxl-layer>
    <pxl-polyline points="${Array.from({ length: N }, (_, i) => `${x(i)},${top(i)}`).join('; ')}" smooth="true" stroke="#ffcf5c" strokewidth="20" linecap="round"></pxl-polyline>
    <pxl-polyline points="${x(0)},${bottom(0)}; ${x(N - 1)},${bottom(N - 1)}" stroke="#ffcf5c" strokewidth="30" linecap="round"></pxl-polyline>${times(N, (i) => `
    <pxl-circle x="${x(i)}" y="${top(i)}" r="4.5" fill="#2b0b4f"></pxl-circle>
    <pxl-circle x="${x(i)}" y="${bottom(i)}" r="4.5" fill="#2b0b4f"></pxl-circle>`)}
    <pxl-text x="925" y="586" align="right" text="\${ref.sound.value ? 'Sound is on' : 'Click for sound'}" size="17" weight="600" font="Archivo, sans-serif" fill="#e9d8ff"></pxl-text>
  </pxl-layer>`,

    start(stage) {
      const find = (id) => stage.querySelector(`#${id}`);
      const buffers = [], hits = new Array(N).fill(0);
      let audio = null, last = null;

      function tone(i) {
        const rate = audio.sampleRate, length = Math.round(rate * 2.6), period = Math.round(rate / frequency(i));
        const buffer = audio.createBuffer(1, length, rate), data = buffer.getChannelData(0);
        for (let k = 0; k < period; k++) data[k] = Math.random() * 2 - 1;
        for (let k = period; k < length; k++) data[k] = (data[k - period] + data[Math.max(0, k - period - 1)]) * 0.4985;
        for (let k = 0; k < length; k++) data[k] *= Math.min(1, (length - k) / (rate * 0.3));
        return buffer;
      }
      function pluck(i, at, strength) {
        find(`at${i}`).value = Math.min(0.88, Math.max(0.12, at));
        find(`hit${i}`).value = hits[i] = 1 - hits[i];
        if (!audio) return;
        const source = audio.createBufferSource(), gain = audio.createGain(), pan = audio.createStereoPanner();
        source.buffer = buffers[i] ??= tone(i);
        gain.gain.value = 0.1 + 0.16 * strength;
        pan.pan.value = (i / (N - 1) - 0.5) * 0.9;
        source.connect(gain).connect(pan).connect(audio.destination);
        source.start();
      }

      // Every string between the last pointer position and this one, however fast the pointer is
      const sweep = (event) => {
        const box = stage.getBoundingClientRect(), unit = 1000 / box.width;
        const px = (event.clientX - box.left) * unit, py = (event.clientY - box.top) * unit;
        for (let i = 0; last !== null && last !== px && i < N; i++) {
          if ((x(i) - last) * (x(i) - px) > 0) continue;
          const at = (py - top(i)) / (bottom(i) - top(i));
          if (at > 0 && at < 1) pluck(i, at, Math.min(1, Math.abs(px - last) / 60));
        }
        last = px;
      };
      const chord = (strings, wait) => strings.map((i, k) => setTimeout(() => stage.isConnected && pluck(i, 0.42, 0.5), wait + k * 110));
      const hello = chord([2, 5, 8, 11, 14], 500);

      stage.addEventListener('pointermove', sweep);
      stage.addEventListener('pointerleave', () => { last = null; });
      stage.addEventListener('click', () => {
        if (audio) return;
        audio = new AudioContext();
        find('sound').value = 1;
        chord([0, 4, 7, 9, 12], 0);
      });
      return () => {
        hello.forEach(clearTimeout);
        audio?.close();
        audio = null;
      };
    }
  };
})());
