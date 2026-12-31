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
                  Color of the inside: a CSS color (<code>fill="blue"</code>, <code>fill="#3b82f6"</code>, <code>fill="rgba(59, 130, 246, 0.5)"</code>), a gradient, or an expression. Without it, the shape has no fill. See <a href="fill.html">Fill &amp; Color</a>.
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
                  Color of the outline: a CSS color, a gradient, or an expression (<code>stroke="ref.box.isHovered ? 'blue' : 'red'"</code>). Without it, the shape has no outline. See <a href="stroke.html">Stroke &amp; Width</a>.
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
                  Width of the outline. Half of it lies inside the edge of the shape, half outside. <code>0</code> draws no outline.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">linecap</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">butt | round | square | expr</span>
                    <span class="api-pill default-pill">default: butt</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Shape of the ends of an open line, and of every dash. See <a href="caps.html">Caps &amp; Joins</a>.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">linejoin</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">miter | round | bevel | expr</span>
                    <span class="api-pill default-pill">default: miter</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Shape of the corners. See <a href="caps.html">Caps &amp; Joins</a>.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">miterlimit</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number &gt;= 1 | expr</span>
                    <span class="api-pill default-pill">default: 10</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Longest tip of a <code>miter</code> corner, in stroke widths. A sharper corner is cut off, like <code>bevel</code>.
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
                  Dash pattern: an array of dash and gap lengths (<code>linedash="[20, 10]"</code>), or one number if both are the same (<code>linedash="15"</code>). <code>none</code> or <code>0</code> draws a solid line. See <a href="dashes.html">Dashes</a>.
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
                  Moves the dashes along the line. <code>dashoffset="-t * 40"</code> moves them forward, 40 per second.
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
                  Transparency of the whole shape, from <code>0</code> (invisible) to <code>1</code> (opaque). See <a href="blend.html">Alpha &amp; Blend</a>.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">mask</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">destination-in | destination-out | … | expr</span>
                    <span class="api-pill default-pill">default: none</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Cuts what was drawn before it in the same layer or group: <code>destination-in</code> keeps only what is inside the shape, <code>destination-out</code> cuts a hole. Wins over <code>blend</code>. See <a href="mask.html">Mask</a> for all modes.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">blend</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">multiply | screen | overlay | … | expr</span>
                    <span class="api-pill default-pill">default: source-over</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Mixes the colors of the shape with what is drawn below it, in one of 16 modes. See <a href="blend.html">Alpha &amp; Blend</a>.
                </div>
              </div>

              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">filter</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">filter | array | expr</span>
                    <span class="api-pill default-pill">default: none</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  One filter (<code>filter="blur(5)"</code>) or an array of several (<code>filter="[blur(5), dropShadow(0, 0, 15, 'red')]"</code>), with plain numbers: no <code>px</code>, no <code>%</code>. Safari ignores filters on shapes; there, only a filter on a layer works. See <a href="filter.html">Filter</a> for all ten.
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
                  Color of the shadow (<code>#38bdf8</code>, <code>rgba(56, 189, 248, 0.8)</code>). Without it, there is no shadow. See <a href="shadow.html">Shadow</a>.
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
                  How soft the shadow is. <code>0</code> gives it a sharp edge.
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
                  How far the shadow is moved to the right and down.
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
              <div class="api-subheading">Transform Attributes</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">x / y</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">number | expr</span>
                    <span class="api-pill default-pill">default: 0</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Position in the layer or group around the shape, and the center of rotation, scaling and skew.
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
                  Offset from <code>x</code>, <code>y</code>. It moves the shape, but not the point it turns around: with <code>rotate="t * 60"</code>, the shape goes in a circle.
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
                  Rotation around <code>x</code>, <code>y</code>, clockwise in degrees. <code>rotate="t * 90"</code> turns by 90° per second.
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
                  Slants the shape sideways or up and down, by an angle between <code>-90</code> and <code>90</code> degrees.
                </div>
              </div>

              <div class="api-subheading">Read in Expressions</div>
              <div class="api-item">
                <div class="api-item-header">
                  <code class="api-name">ref.&lt;id&gt;.tx / ty</code>
                  <div class="api-meta">
                    <span class="api-pill values-pill">read-only number</span>
                  </div>
                </div>
                <div class="api-item-desc">
                  Where the shape is drawn: <code>x</code>, <code>y</code> plus the offset, turned and scaled with the shape. Use them to connect a line to a shape that has an offset.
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
