// A Thousand Wide: the gallery around the pictures.
// One <pxl-stage> exists at a time. Opening a picture removes the old stage and mounts the new one; the overview shows
// still images (thumbs/, made by make-thumbs.js).
//
// A picture: gallery.add({ id, title, ratio, wall, ink, text, hint, key, html, start })
//   html()        the stage's content as markup
//   start(stage)  optional: JavaScript for data, sound, dragging. May return a function that cleans up

const gallery = (() => {
  const $ = (id) => document.getElementById(id);
  const pictures = [];
  let current = null, cleanUp = null, stage = null;

  const ratioOf = (picture) => { const [w, h = 1] = picture.ratio.split('/').map(Number); return w / h; };

  // ---- Mounting ----

  function mount(picture) {
    if (cleanUp) cleanUp();
    cleanUp = null;
    $('canvas').replaceChildren();

    const root = document.documentElement.style;
    root.setProperty('--wall', picture.wall);
    root.setProperty('--ink', picture.ink);
    $('picture').style.setProperty('--ratio', ratioOf(picture));

    const html = picture.html();
    stage = document.createElement('pxl-stage');
    stage.id = 'main';
    stage.setAttribute('ratio', picture.ratio);
    stage.setAttribute('role', 'img');
    stage.setAttribute('aria-label', `${picture.title}. ${picture.text}`);
    stage.innerHTML = html;
    $('canvas').append(stage);

    $('title').textContent = picture.title;
    $('text').textContent = picture.text;
    $('hint').textContent = picture.hint;
    $('key').textContent = picture.key;
    $('count').textContent = `${pictures.indexOf(picture) + 1} / ${pictures.length}`;
    document.title = `${picture.title} | A Thousand Wide`;

    picture.shapes = stage.querySelectorAll('pxl-layer *:not(pxl-group, pxl-var)').length;
    picture.layers = stage.querySelectorAll('pxl-layer').length;
    current = picture;
    $('marker').classList.remove('on');
    showFacts();
    cleanUp = picture.start?.(stage) ?? null;
  }

  function show(picture, step = 1) {
    if (picture === current) return;
    document.documentElement.style.setProperty('--step', step);
    if (!current || !document.startViewTransition || document.hidden) return mount(picture);
    document.startViewTransition(() => mount(picture));
  }

  // ---- Facts: the real size and the engine's own numbers ----

  function showFacts() {
    if (!stage?.isConnected) return;
    const pixels = Math.round(stage.getBoundingClientRect().width);
    const { fps = 0, load = 0 } = pxl.nodes.main ?? {};
    $('facts').textContent = `1000 units on ${pixels} pixels. ${current.shapes} shapes in ${current.layers} ` +
      `${current.layers === 1 ? 'layer' : 'layers'}, ${fps} fps, ${load} % load.`;
  }

  // ---- The ruler ----

  function drawRuler() {
    let d = '';
    for (let x = 0; x <= 1000; x += 10) d += `M${x} 10V${x % 100 === 0 ? 0 : x % 50 === 0 ? 4 : 7}`;
    $('ticks').setAttribute('d', d);
    for (const x of [0, 250, 500, 750, 1000]) {
      const number = document.createElement('i');
      number.textContent = x;
      number.style.left = `${x / 10}%`;
      $('ruler').insertBefore(number, $('marker'));
    }
    $('canvas').addEventListener('pointermove', (event) => {
      const box = $('canvas').getBoundingClientRect();
      const x = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
      $('marker').style.left = `${x * 100}%`;
      $('marker').firstElementChild.textContent = Math.round(x * 1000);
      $('marker').classList.add('on');
    });
    $('canvas').addEventListener('pointerleave', () => $('marker').classList.remove('on'));
  }

  // ---- All pictures ----

  function fillIndex() {
    $('salon').replaceChildren(...pictures.map((picture) => {
      const link = document.createElement('a');
      const image = new Image();
      link.href = `#${picture.id}`;
      link.style.setProperty('--ratio', ratioOf(picture));
      if (picture === current) link.setAttribute('aria-current', 'true');
      image.src = `thumbs/${picture.id}.webp`;
      image.alt = '';
      link.append(image, picture.title);
      link.addEventListener('click', () => toggleIndex(false));
      return link;
    }));
  }

  // A hidden room pauses its stage: the picture goes on where it stopped
  function toggleIndex(open) {
    if (open) fillIndex();
    $('index').hidden = !open;
    $('room').hidden = open;
    (open ? $('closeIndex') : $('openIndex')).focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  // ---- Walking ----

  function walk(step) {
    const next = pictures[(pictures.indexOf(current) + step + pictures.length) % pictures.length];
    history.replaceState(null, '', `#${next.id}`);
    show(next, step);
  }

  const fromHash = () => pictures.find((picture) => `#${picture.id}` === location.hash) ?? pictures[0];

  function open() {
    drawRuler();
    mount(fromHash());
    setInterval(showFacts, 1000);
    new ResizeObserver(showFacts).observe($('canvas'));

    $('prev').addEventListener('click', () => walk(-1));
    $('next').addEventListener('click', () => walk(1));
    $('openIndex').addEventListener('click', () => toggleIndex(true));
    $('closeIndex').addEventListener('click', () => toggleIndex(false));
    $('openMarkup').addEventListener('click', () => {
      const markup = stage.outerHTML.replace(/ role="img" aria-label="[^"]*"/, '').replace(/ style="[^"]*"/, '');
      $('markupCode').textContent = markup;
      $('markupSize').textContent = `${current.title}, ${Math.max(1, Math.round(markup.length / 1000))} KB of HTML`;
      $('copyMarkup').textContent = 'Copy';
      $('markup').showModal();
    });
    $('closeMarkup').addEventListener('click', () => $('markup').close());
    $('markup').addEventListener('click', (event) => { if (event.target === $('markup')) $('markup').close(); });
    $('copyMarkup').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('markupCode').textContent);
        $('copyMarkup').textContent = 'Copied';
      } catch {
        $('copyMarkup').textContent = 'Copying is blocked here';
      }
    });
    addEventListener('hashchange', () => show(fromHash()));
    addEventListener('keydown', (event) => {
      if ($('markup').open || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape' && !$('index').hidden) toggleIndex(false);
      if (!$('index').hidden) return;
      if (event.key === 'ArrowRight') walk(1);
      if (event.key === 'ArrowLeft') walk(-1);
    });
  }

  return { add: (picture) => pictures.push(picture), open, pictures };
})();

// ---- Helpers for the pictures ----

// Markup for i = 0 … n - 1
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');

// Short numbers in the markup
const short = (number, digits = 2) => +number.toFixed(digits);

// Repeatable random numbers (the same picture on every visit)
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
