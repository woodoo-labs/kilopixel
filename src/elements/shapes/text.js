// Raised when web fonts arrive. The font string doesn't change then, so each text compares this number instead.
pxl._fontGeneration = 0;

pxl.Text = class Text extends pxl.Shape {
  static defaults = {
    ...pxl.Shape.defaults,
    text: '', size: 16, font: 'sans-serif', align: 'center',
    baseline: 'middle', weight: 'normal', fontstyle: 'normal',
    maxwidth: 0, direction: null, wrap: 0, lineheight: 1.2,
    letterspacing: 0, reveal: null
  };

  // The text attribute is a template: text where only ${…} is code (pxl.parseTemplate). Its property is literal.
  static templateAttributes = ['text'];

  constructor() {
    super();
    this._cachedFontString = '';
    this._lastSize = 0;
    this._lastFont = '';
    this._lastWeight = '';
    this._lastStyle = '';
    this._lastText = '';
    this._lastAlign = '';
    this._lastBaseline = '';
    this._lastWrap = 0;
    this._lastLineheight = 0;
    this._lastLetterspacing = 0;
    this._lastDirection = null;
    this._lastMaxwidth = 0;
    this._lastFontGeneration = 0;
    this._cachedLetterSpacingString = '0px';
    this._lines = [];
    this._totalChars = 0;
    this._startY = 0;
  }

  // Sets the context's text state and brings the three caches up to date, each rebuilt only when its inputs change:
  // font string → line layout → bounding box. Returns false when there is no text to draw. draw() calls it first; an
  // isolated text calls it before drawing too (prepare()), so its box is current when the engine needs it.
  layout(ctx) {
    const {
      text, size, font, align, baseline, weight, fontstyle, maxwidth,
      direction, wrap, lineheight, letterspacing
    } = this.values;

    // null / undefined: a ref that isn't connected yet
    if (text === null || text === undefined || text === '') return false;

    // --- 1. Font string ---
    let tier1Dirty = false;
    if (
      this._lastSize !== size ||
      this._lastFont !== font ||
      this._lastWeight !== weight ||
      this._lastStyle !== fontstyle ||
      this._lastLetterspacing !== letterspacing ||
      this._lastFontGeneration !== pxl._fontGeneration
    ) {
      tier1Dirty = true;
      this._cachedFontString = `${fontstyle} ${weight} ${size}px ${pxl.canvasFontNames(font)}`;
      this._cachedLetterSpacingString = letterspacing + 'px';

      this._lastSize = size;
      this._lastFont = font;
      this._lastWeight = weight;
      this._lastStyle = fontstyle;
      this._lastLetterspacing = letterspacing;
      this._lastFontGeneration = pxl._fontGeneration;
    }

    // Context state is set every time: measuring and drawing both depend on it
    ctx.font = this._cachedFontString;
    ctx.letterSpacing = this._cachedLetterSpacingString;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    // The scratch canvas of isolated shapes isn't on the page and has nothing to inherit: it gets the layer's direction
    const inherits = !direction || direction === 'inherit';
    ctx.direction = !inherits ? direction : ctx.canvas.isConnected ? 'inherit' : this.parentLayer.cssStyle().direction;

    // --- 2. Line layout (word wrap when wrap > 0) ---
    let tier2Dirty = false;
    if (tier1Dirty || this._lastText !== text || this._lastWrap !== wrap) {
      tier2Dirty = true;

      // Only real newline characters break lines: the template turned a written \n into one, and a property is literal
      const textStr = String(text);
      this._lines = [];

      if (wrap > 0) {
        const paragraphs = textStr.split('\n');
        for (let p = 0; p < paragraphs.length; p++) {
          const words = paragraphs[p].split(' ');
          let currentLine = words[0] || '';

          for (let i = 1; i < words.length; i++) {
            const testLine = currentLine + ' ' + words[i];
            if (ctx.measureText(testLine).width > wrap) {
              this._lines.push(currentLine);
              currentLine = words[i];
            } else {
              currentLine = testLine;
            }
          }
          this._lines.push(currentLine);
        }
      } else {
        this._lines = textStr.split('\n');
      }

      // reveal counts characters of the whole text
      this._totalChars = textStr.length;

      this._lastText = text;
      this._lastWrap = wrap;
    }

    // --- 3. Bounding box and first baseline ---
    if (tier2Dirty || this._lastAlign !== align || this._lastBaseline !== baseline ||
        this._lastLineheight !== lineheight || this._lastDirection !== direction ||
        this._lastMaxwidth !== maxwidth) {
      let maxLeft = 0;
      let maxRight = 0;
      let maxAscent = 0;
      let maxDescent = 0;

      for (let i = 0; i < this._lines.length; i++) {
        const metrics = ctx.measureText(this._lines[i]);
        // measureText() ignores maxWidth: a line wider than maxwidth is squeezed around its anchor, so both sides scale
        const squeeze = maxwidth > 0 ? Math.min(1, maxwidth / metrics.width) : 1;
        const left = metrics.actualBoundingBoxLeft * squeeze;
        const right = metrics.actualBoundingBoxRight * squeeze;
        if (left > maxLeft) maxLeft = left;
        if (right > maxRight) maxRight = right;
        if (i === 0) maxAscent = metrics.actualBoundingBoxAscent;
        if (i === this._lines.length - 1) maxDescent = metrics.actualBoundingBoxDescent;
      }

      this.boundingBox.left = -maxLeft;
      this.boundingBox.right = maxRight;

      const totalBlockHeight = Math.max(0, this._lines.length - 1) * size * lineheight;

      let startY = 0;
      if (baseline === 'middle') {
        startY = -totalBlockHeight / 2;
      } else if (baseline === 'bottom' || baseline === 'alphabetic' || baseline === 'ideographic') {
        startY = -totalBlockHeight;
      }

      this.boundingBox.top = startY - maxAscent;
      this.boundingBox.bottom = startY + totalBlockHeight + maxDescent;
      this._startY = startY;

      this._lastAlign = align;
      this._lastBaseline = baseline;
      this._lastLineheight = lineheight;
      this._lastDirection = direction;
      this._lastMaxwidth = maxwidth;
    }
    return true;
  }

  // The box of an isolated text comes from its layout, done before the box is needed (Layer.prepareShape())
  prepare(ctx) {
    return this.layout(ctx);
  }

  draw(ctx) {
    if (!this.layout(ctx) || !this.hasInk()) return;
    const { size, maxwidth, lineheight } = this.values;
    const hasFill = this.hasFill(), hasStroke = this.isStroked();
    let charsRemaining = this.countRevealed();

    if (hasFill) ctx.fillStyle = this.createGradient(ctx, this.values.fill, 0);
    if (hasStroke) this.applyStrokeState(ctx);

    const pxWidth = maxwidth > 0 ? maxwidth : undefined;
    for (let i = 0; i < this._lines.length; i++) {
      if (charsRemaining <= 0) break;

      let lineStr = this._lines[i];
      if (lineStr.length > charsRemaining) {
        lineStr = lineStr.substring(0, charsRemaining);
      }

      const yOffset = this._startY + (i * size * lineheight);

      if (hasFill) {
        if (pxWidth) ctx.fillText(lineStr, 0, yOffset, pxWidth);
        else ctx.fillText(lineStr, 0, yOffset);
      }

      if (hasStroke) {
        if (pxWidth) ctx.strokeText(lineStr, 0, yOffset, pxWidth);
        else ctx.strokeText(lineStr, 0, yOffset);
      }

      charsRemaining -= (this._lines[i].length + 1); // +1 accounts for wrapped space/newline
    }
  }

  // Typewriter reveal: 0 = nothing, 1 = everything
  countRevealed() {
    const { reveal } = this.values;
    return reveal !== null && reveal >= 0 ? Math.floor(reveal * (this._totalChars + 1)) : Infinity;
  }

  // Whether draw() paints something, once the text is laid out
  hasInk() {
    const { text } = this.values;
    return text !== null && text !== undefined && text !== '' && this.countRevealed() > 0 && (this.hasFill() || this.isStroked());
  }

  // Fill and stroke, or more than one line (one call per line). Decided from the attributes: the line count is only
  // known after the layout in draw(). A wrap width counts even if the text fits on one line.
  drawsMoreThanOnce() {
    const { text, wrap } = this.values;
    return (this.hasFill() && this.isStroked()) || wrap > 0 ||
           (typeof text === 'string' && text.includes('\n'));
  }

  mayStrokeArc() {
    return false;
  }

  getBoundingBox() {
    return this.boundingBox;
  }

  // Glyphs can't be turned into a path, so the hit area is the bounding box from the last layout
  hitTest(ctx) {
    if (!this.hasInk()) return; // nothing visible: empty text, reveal hides all, no fill and no stroke

    const b = this.boundingBox;
    const pad = this.isStroked() ? this.values.strokewidth / 2 : 0;
    ctx.rect(b.left - pad, b.top - pad, b.right - b.left + 2 * pad, b.bottom - b.top + 2 * pad);
    ctx.fill(); // intercepted on pxl.dummyCtx (isPointInPath)
  }
};
pxl.defineShape('pxl-text', pxl.Text);

// =========================================================================
// Late Web Fonts
// =========================================================================
// Without quotes, a font name with a word that starts with a digit (Press Start 2P, Source Sans 3) isn't valid CSS, and
// the browser ignores the whole font string
pxl.canvasFontNames = function(font) {
  return String(font).split(',').map((name) => {
    if (name.trim() === 'monospace') return pxl.MONOSPACE;
    return /^[^'"]*(^|\s)\d/.test(name.trim()) ? JSON.stringify(name.trim()) : name;
  }).join(',');
};

// Safari chooses the font for monospace by the page's language, which a scratch canvas doesn't have: a text would change its
// font as soon as its group gets an effect. By name it is the same everywhere; without Menlo the browser takes its own.
pxl.MONOSPACE = 'Menlo, monospace';

// Text measured before its web font arrived keeps the fallback font's widths until it is measured again. Safari sends
// no loadingdone, and drops the listeners of document.fonts unless a reference keeps the object alive; "loading" on a
// kept reference, then ready, works in Safari, Chrome and Firefox (design/done/2026-11-22_late_web_fonts_plan.md).
pxl._fonts = document.fonts;

// All layers, because a custom shape can draw text too. Hidden or off-screen stages catch up when they next render.
pxl.fontsArrived = function() {
  pxl._fontGeneration++;
  for (let i = 0; i < pxl.stages.length; i++) pxl.stages[i].invalidateLayers();
};

// ready is a new promise for each batch, so read inside the handler it waits for the fonts that start loading now
pxl._fonts.addEventListener('loading', () => pxl._fonts.ready.then(pxl.fontsArrived));
// Fonts that started loading before the engine ran (page text in <head>): their loading event came before the listener
pxl._fonts.ready.then(pxl.fontsArrived);
