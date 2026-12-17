// The gallery page (gallery.html): carousels whose slides are links to example pages in docs/gallery/.
// Design: design/done/2026-12-16_gallery_plan.md
//
// A slide gets the page's <pxl-stage> when its carousel is within one screen of the view and the slide is the
// carousel's current one; the carousel most in view also gets the slides beside its current one, so a swipe shows a
// stage at once. Every other slide is empty (a spinner) and loses its stage again. Only one stage plays: the current
// slide of the carousel most in view. The others are paused (they show their picture and cost nothing). Under each
// carousel: the example's title and text from its page, View source and Download. Without JavaScript a slide opens the
// example page, and so does a slide whose page can't be fetched: browsers refuse fetch() on a page opened from disk
// (file://), so there every slide becomes an "Open …" link at once and the caption says why.
(() => {
  // Downloads load the engine from GitHub Pages, so a saved page works when opened anywhere
  const ENGINE = 'https://woodoo-labs.github.io/kilopixel/js/pxl.min.js';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pages = new Map(); // url → promise of { stage, title, text, source, download }

  // Fetches an example page once: its stage, title, description, source (with the engine from GitHub Pages) and a
  // download link for that source
  function load(url) {
    if (!pages.has(url)) {
      if (location.protocol === 'file:') return Promise.reject(new Error('file://: no fetch'));
      pages.set(url, fetch(url).then((response) => {
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.text();
      }).then((text) => {
        const page = new DOMParser().parseFromString(text, 'text/html');
        const source = text.replace(/(<script src=")[^"]*pxl\.min\.js(")/, `$1${ENGINE}$2`);
        return {
          stage: page.querySelector('pxl-stage'),
          title: page.title.replace(/ \| Kilopixel$/, ''),
          text: page.querySelector('meta[name="description"]')?.content ?? '',
          source,
          download: URL.createObjectURL(new Blob([source], { type: 'text/html' }))
        };
      }));
    }
    return pages.get(url);
  }

  // ---- Stages in and out ----

  let playing = null; // the slide whose stage plays
  const NO_FETCH = 'The pictures can\'t be loaded into this page: browsers don\'t fetch files for a page opened from disk. '
    + 'Open each picture on its own, or open this page through a web server (the docs site, or node tools/serve.js in '
    + 'the repository).';

  // The slide's page couldn't be fetched: the slide becomes a link that opens the page
  function fail(slide) {
    slide.classList.add('failed');
    slide.textContent = `Open ${slide.getAttribute('aria-label')}`;
  }

  async function attach(slide) {
    if (slide.loading || slide.querySelector('pxl-stage') || slide.classList.contains('failed')) return;
    slide.loading = true;
    let page;
    try {
      page = await load(slide.href);
    } catch {
      fail(slide);
      return;
    } finally {
      slide.loading = false;
    }
    if (!slide.wanted || slide.querySelector('pxl-stage')) return;
    const stage = page.stage.cloneNode(true);
    stage.toggleAttribute('paused', slide !== playing); // a stage connected paused still draws its first picture
    stage.classList.add('loading');
    slide.append(stage);
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('loading')));
  }

  const detach = (slide) => slide.querySelector('pxl-stage')?.remove();

  // ---- Carousels ----

  const ARROW = (path) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;

  const carousels = [...document.querySelectorAll('.gallery-carousel')].map((element) => {
    const track = element.querySelector('.gallery-track');
    const slides = [...track.querySelectorAll('.gallery-slide')];
    for (const slide of slides) {
      slide.setAttribute('aria-label', slide.textContent);
      slide.textContent = '';
      slide.addEventListener('click', (event) => { if (!slide.classList.contains('failed')) event.preventDefault(); });
    }

    element.insertAdjacentHTML('beforeend', `
      <div class="gallery-controls">
        <button type="button" class="gallery-btn" aria-label="Previous">${ARROW('M15 18l-6-6 6-6')}</button>
        <div class="gallery-dots">${slides.map(() => '<span class="gallery-dot"></span>').join('')}</div>
        <button type="button" class="gallery-btn" aria-label="Next">${ARROW('M9 18l6-6-6-6')}</button>
      </div>
      <div class="gallery-caption">
        <strong></strong>
        <p></p>
        <div class="gallery-links"><button type="button" aria-expanded="false">View source</button><a href="#" download>Download</a></div>
        <pre class="gallery-source language-html" hidden><code class="language-html"></code></pre>
      </div>`);

    const carousel = { element, track, slides, index: 0, ratio: 0, near: false, shown: false };
    const [prev, next] = element.querySelectorAll('.gallery-btn');
    const dots = [...element.querySelectorAll('.gallery-dot')];
    const toggle = element.querySelector('.gallery-links button');
    const link = element.querySelector('.gallery-links a');
    const pre = element.querySelector('.gallery-source');
    const code = pre.firstElementChild;
    const highlight = () => { if (!pre.hidden && window.Prism) Prism.highlightElement(code); };
    const go = (i) => track.scrollTo({ left: clamp(i, 0, slides.length - 1) * track.clientWidth });

    prev.addEventListener('click', () => go(carousel.index - 1));
    next.addEventListener('click', () => go(carousel.index + 1));
    dots.forEach((dot, i) => dot.addEventListener('click', () => go(i)));
    toggle.addEventListener('click', () => {
      pre.hidden = !pre.hidden;
      toggle.setAttribute('aria-expanded', String(!pre.hidden));
      toggle.textContent = pre.hidden ? 'View source' : 'Hide source';
      highlight();
    });

    // The caption, source and download follow the current slide; loaded once the carousel is near
    carousel.show = async () => {
      dots.forEach((dot, i) => dot.classList.toggle('active', i === carousel.index));
      const slide = slides[carousel.index];
      let page;
      try {
        page = await load(slide.href);
      } catch {
        page = null;
      }
      if (slides[carousel.index] !== slide) return;
      element.querySelector('.gallery-links').hidden = !page;
      if (!page) {
        pre.hidden = true;
        element.querySelector('.gallery-caption strong').textContent = slide.getAttribute('aria-label');
        element.querySelector('.gallery-caption p').textContent = NO_FETCH;
        return;
      }
      element.querySelector('.gallery-caption strong').textContent = page.title;
      element.querySelector('.gallery-caption p').textContent = page.text;
      link.href = page.download;
      link.download = new URL(slide.href).pathname.split('/').pop();
      link.textContent = `Download ${link.download}`;
      code.textContent = page.source;
      highlight();
    };

    // The current slide is the one covering more than half the carousel, also while a swipe or a smooth scroll is still
    // moving: it plays as it slides in, not only once the scroll has ended
    track.addEventListener('scroll', () => {
      if (track.clientWidth === 0) return;
      const index = clamp(Math.round(track.scrollLeft / track.clientWidth), 0, slides.length - 1);
      if (index === carousel.index) return;
      carousel.index = index;
      carousel.show();
      update();
    }, { passive: true });

    return carousel;
  });

  // Which slides have a stage, and which one plays
  function update() {
    const best = carousels.reduce((a, b) => (b.ratio > a.ratio ? b : a));
    playing = best.ratio > 0 ? best.slides[best.index] : null;
    for (const carousel of carousels) {
      const reach = carousel === best && best.ratio > 0 ? 1 : 0;
      carousel.slides.forEach((slide, i) => {
        slide.wanted = carousel.near && Math.abs(i - carousel.index) <= reach;
        if (!slide.wanted) detach(slide);
        const stage = slide.querySelector('pxl-stage');
        if (stage) stage.paused = slide !== playing;
      });
    }
    // The current slides first, the one most in view before all
    const order = carousels.filter((c) => c.near).sort((a, b) => b.ratio - a.ratio);
    for (const c of order) attach(c.slides[c.index]);
    for (const c of order) c.slides.filter((s) => s.wanted).forEach(attach);
  }

  if (carousels.length === 0) return;
  if (location.protocol === 'file:') {
    for (const c of carousels) {
      c.slides.forEach(fail);
      c.show();
    }
    return;
  }
  const near = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const carousel = carousels.find((c) => c.element === entry.target);
      if (entry.isIntersecting && !carousel.shown) { carousel.shown = true; carousel.show(); }
      carousel.near = entry.isIntersecting;
    }
    update();
  }, { rootMargin: '100% 0px' });
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) carousels.find((c) => c.track === entry.target).ratio = entry.intersectionRatio;
    update();
  }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
  for (const c of carousels) {
    near.observe(c.element);
    seen.observe(c.track);
  }
})();
