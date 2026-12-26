// Web Component: Docs API Styling Tab
class DocsApiStyling extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
            <div class="api-list">
              <div class="api-subheading">Color & Visibility</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">fill</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">color | gradient | expr</span>
                    <span class="api-pill default-pill">default: null</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Fill color as a standard CSS color string (e.g. <code>fill="blue"</code>, <code>fill="#3b82f6"</code>, or <code>fill="rgba(59, 130, 246, 0.5)"</code>). Expressions with math and gradients are also fully supported.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">stroke</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">color | gradient | expr</span>
                    <span class="api-pill default-pill">default: null</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Stroke color as a CSS string (e.g. <code>stroke="#3b82f6"</code>) or a dynamic expression (e.g. <code>stroke="ref.id.isHovered ? 'blue' : 'red'"</code>).
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">visible</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">true | false | expr</span>
                    <span class="api-pill default-pill">default: true</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Shows or hides the shape (e.g. <code>visible="false"</code> or <code>visible="ref.id.isHovered"</code>). See <a href="visible.html">Visibility</a>, also for the HTML attribute <code>hidden</code>.
                </div>
              </div>

              <div class="api-subheading">Stroke Details</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">strokewidth</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number &gt;= 0 | expr</span>
                    <span class="api-pill default-pill">default: 1</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Border thickness.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">linecap</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">'butt' | 'round' | 'square'</span>
                    <span class="api-pill default-pill">default: 'butt'</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Shape of the line endpoints for stroked open arcs and curves.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">linejoin</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">'miter' | 'round' | 'bevel'</span>
                    <span class="api-pill default-pill">default: 'miter'</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Corner join appearance when lines meet at sharp angles.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">miterlimit</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number >= 1</span>
                    <span class="api-pill default-pill">default: 10</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Maximum ratio of miter length to stroke width before beveling sharp corners.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">linedash</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | array | expr</span>
                    <span class="api-pill default-pill">default: null</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Stroke dash pattern. Accepts a JavaScript array of alternating dash and gap lengths (e.g. <code>linedash="[20, 10]"</code>), a single number for equal repeating dash and gap (e.g. <code>linedash="15"</code>), or <code>'none'</code> / <code>0</code> to reset to solid.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">dashoffset</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Phase shift offset of the dash pattern along the path perimeter. Animate with time <code>t</code> to create marching ants effects (e.g. <code>dashoffset="-t * 40"</code>).
                </div>
              </div>

              <div class="api-subheading">Compositing & Effects</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">alpha</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">0–1 | expr</span>
                    <span class="api-pill default-pill">default: 1</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Overall alpha transparency (<code>0</code> = invisible, <code>1</code> = fully opaque).
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">mask</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">'destination-in' | 'destination-out'...</span>
                    <span class="api-pill default-pill">default: 'none'</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Mathematical clipping operation. Acts as a priority override for the blend attribute to enable native Canvas geometry masking. See the <a href="https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation" target="_blank" rel="noopener noreferrer">MDN globalCompositeOperation Reference</a> for interactive visual examples.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">blend</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">'multiply' | 'screen' | 'overlay'...</span>
                    <span class="api-pill default-pill">default: 'source-over'</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Supports all 15 safe color blend modes (e.g. <code>'multiply'</code>, <code>'screen'</code>, <code>'overlay'</code>) cross-compatible with CSS and Canvas. See the <a href="https://developer.mozilla.org/en-US/docs/Web/CSS/mix-blend-mode" target="_blank" rel="noopener noreferrer">MDN mix-blend-mode Reference</a> for interactive visual examples.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">filter</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">array of functions | expr</span>
                    <span class="api-pill default-pill">default: 'none'</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Array of responsive visual filters (e.g. <code>filter="[blur(5), dropShadow(0, 0, 15, 'red')]"</code>). Values are unitless and scale responsively, so do not use <code>px</code> suffixes. Supports <code>blur</code>, <code>dropShadow</code>, <code>brightness</code>, <code>contrast</code>, <code>saturate</code>, <code>hueRotate</code>, <code>invert</code>, <code>grayscale</code>, <code>sepia</code>, and <code>opacity</code>.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">shadowcolor</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">color | expr</span>
                    <span class="api-pill default-pill">default: null</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Native Canvas 2D shadow color (e.g. <code>#38bdf8</code> or <code>rgba(56, 189, 248, 0.8)</code>). Rendered via native Gaussian blur on the shape's alpha silhouette for high-performance glows and drop shadows. Defaults to <code>null</code> (no shadow).
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">shadowblur</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number &gt;= 0 | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Native shadow blur radius. Scales responsively with the stage.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">shadowx / shadowy</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Horizontal and vertical offset distance of the native shadow.
                </div>
              </div>
            </div>
    `;
  }
}
customElements.define('docs-api-styling', DocsApiStyling);

// Web Component: Docs API Transforms Tab
class DocsApiTransforms extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
            <div class="api-list">
              <div class="api-subheading">Transform Attributes (HTML Markup)</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">x / y</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Center point of the shape in logical stage coordinates. This acts as the pivot origin for all other transformations (rotation, scaling, and skewing).
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">dx / dy</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Offset from the center point. The shape will be visually moved, but the pivot origin stays locked at the center point.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">rotate</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Rotation around <code>(x, y)</code> in degrees (e.g. <code>rotate="t * 90"</code> for 90°/second continuous spin).
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">zoom</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 1</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Scales in both directions: <code>zoom="2"</code> draws everything twice as large, the stroke included.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">scalex / scaley</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 1</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Scale in one direction only. <code>zoom</code> multiplies both: <code>zoom="2" scalex="1.5"</code> draws 3 times as wide and 2 times as high.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">skewx / skewy</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Horizontal and vertical shear skew angles in degrees (typically <code>-89</code> to <code>89</code> before infinite shearing at <code>±90</code>).
                </div>
              </div>

              <div class="api-subheading">Read-Only JS Properties (Runtime Getters)</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">tx / ty</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">read-only JS getter</span>
                    <span class="api-pill default-pill">default: x + dx</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Total Coordinates: Read-only JS properties returning the combined total position (<code>x + dx</code> and <code>y + dy</code>).
                </div>
              </div>
            </div>
    `;
  }
}
customElements.define('docs-api-transforms', DocsApiTransforms);

// Web Component: Docs API Events Tab
class DocsApiEvents extends HTMLElement {
  connectedCallback() {
    const item = (name, pills, desc) => `
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">${name}</code>
                  <div class="api-meta">${pills.map(([kind, text]) => `
                    <span class="api-pill ${kind}-pill">${text}</span>`).join('')}
                  </div>
                </div>
                <div class="api-item-desc">
                  ${desc}
                </div>
              </div>`;
    const handler = (name, desc) => item(name, [['values', 'script'], ['default', 'default: null']], desc);
    const event = (name, type, desc) => item(name, [['values', type]], desc);
    this.innerHTML = `
            <div class="api-list">
              <div class="api-subheading">Event Handlers (HTML Attributes, Also on &lt;pxl-group&gt;)</div>
              ${handler('pxl-on-click', 'Runs on a click: pressed and released on the shape. On a <code>&lt;pxl-group&gt;</code>, runs for a click on any shape inside it, also when the press and the release hit different shapes of the group. Shows the hand cursor.')}
              ${handler('pxl-on-enter', 'Runs when the pointer enters the shape. On a group: when the pointer enters the group as a whole; moving between its shapes doesn\'t run it again.')}
              ${handler('pxl-on-leave', 'Runs when the pointer leaves the shape, or the group as a whole.')}
              ${handler('pxl-on-move', 'Runs when the pointer moves over the shape (on a group: over any shape inside it), at most once per frame.')}
              ${handler('pxl-on-down', 'Runs when a press starts on the shape: mouse button, finger or pen. Shows the hand cursor.')}
              ${handler('pxl-on-up', 'Runs when a press ends over the shape. Shows the hand cursor.')}
              ${item('Handler code', [['values', 'script']], 'JavaScript statements with <code>this</code> = the element and the scope of expressions (<code>sin()</code>, <code>hsl()</code>, <code>toLocal()</code>, …). <code>ref.&lt;id&gt;</code> reads other elements, and an assignment changes them like the property: <code>pxl-on-click="ref.counter.value++"</code>, <code>ref.box.r += 10</code>, <code>ref.box.fill = \'red\'</code>. Strings are compiled, except <code>text</code>; a new expression goes through <code>setAttribute()</code>. A handler that throws is logged, and the other listeners still run.')}
              ${item('Handler order', [['values', 'note']], 'Handlers are listeners for DOM events: a shape\'s handler runs first, then its group\'s, then the groups further out. The hand cursor comes from CSS (<code>[pxl-on-click] { cursor: pointer }</code> in the default styles), so a page can change it.')}

              <div class="api-subheading">Reactive Interaction Properties (Runtime Getters)</div>
              ${item('isHovered', [['values', 'read-only boolean'], ['default', 'default: false']], 'Hover State: <code>true</code> while the pointer is over the shape, or over any shape inside a group. Can be referenced in dynamic expressions (e.g. <code>fill="ref.id.isHovered ? \'#38bdf8\' : \'#1e293b\'"</code>).')}
              ${item('isPressed', [['values', 'read-only boolean'], ['default', 'default: false']], 'Press State: <code>true</code> from a press on the shape (or on a shape inside a group) until the release, wherever the pointer is then.')}

              <div class="api-subheading">JavaScript and Frameworks: Properties and DOM Events</div>
              ${item('Properties', [['values', 'every attribute']], 'Every attribute is also a property: <code>el.r = 50</code>, React <code>r={50}</code>, Vue <code>:r="50"</code>, Angular <code>[r]</code>. Numbers, arrays (<code>linedash={[20, 10]}</code>) and gradient objects are stored as they are, without compiling; a string is an expression like the attribute; <code>undefined</code> or <code>null</code> gives the default. A string set as <code>text</code> is shown as it is. Reading <code>el.x</code> returns the current value. A property does not change the attribute: the last change wins.')}
              ${event('click, dblclick, contextmenu', 'MouseEvent', 'Dispatched on the shape under the pointer, with the shape as <code>event.target</code>. They bubble through its groups, layer and stage to the page, once per action: <code>addEventListener()</code>, React <code>onClick</code>, Vue <code>@click</code> and Angular <code>(click)</code> work on shapes and groups. <code>preventDefault()</code> reaches the browser\'s event.')}
              ${event('pointerdown, pointerup', 'PointerEvent', 'Dispatched on the shape where the press starts or ends, followed by <code>mousedown</code> / <code>mouseup</code>. <code>setPointerCapture()</code> on the shape works: the browser then sends the moves and the release to it.')}
              ${event('pointerover, pointerout, pointerenter, pointerleave', 'PointerEvent', 'Dispatched when the pointer enters or leaves a shape, with <code>relatedTarget</code> (the shape left or entered, or the layer). <code>pointerenter</code> / <code>pointerleave</code> also reach the groups entered or left and don\'t bubble. The mouse versions (<code>mouseover</code> … <code>mouseleave</code>) follow.')}
              ${event('pointermove, mousemove', 'PointerEvent', 'Dispatched on the shape under the moving pointer, once per frame; <code>movementX</code> / <code>movementY</code> add up the browser\'s moves since the last one. Listeners on the stage also get the browser\'s own moves.')}
              ${item('Coordinates', [['values', 'note']], '<code>clientX</code> / <code>clientY</code> are the browser\'s. <code>offsetX</code> / <code>offsetY</code> equal them, because shapes have no box on the page: use <code>clientX</code>, or <code>ref.&lt;stage&gt;.mouseX</code> / <code>mouseY</code> for stage units.')}
              ${item('Cursor and pointer-events', [['values', 'CSS']], 'A CSS <code>cursor</code> on a shape, group or layer shows over its shapes (<code>style="cursor: pointer"</code>, Tailwind <code>cursor-pointer</code>). <code>pointer-events: none</code> lets the pointer through to what is below, for decorations drawn on top; <code>pointer-events: auto</code> inside brings a shape back. Drags on touch screens need <code>touch-action: none</code> on the stage.')}
              ${item('Known limits', [['values', 'note']], 'A capture listener above the stage (React <code>onClickCapture</code>) sees the browser\'s click with the layer as target, then the shape\'s click. CSS <code>:hover</code> and Tailwind <code>hover:</code> never match a shape; use <code>isHovered</code>.')}
            </div>
    `;
  }
}
customElements.define('docs-api-events', DocsApiEvents);
