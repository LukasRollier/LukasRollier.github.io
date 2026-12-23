// ===== Part 1: the animated background =====
(function () {
  // ---------- Settings ----------
  var SPEED      = 1.0;   // 0.5 = slower, 2 = faster
  var CELL_SIZE  = 1.0;   // 0.7 = smaller cells, 1.5 = larger cells
  var BRIGHTNESS = 0.36;  // average grey: 0 = black, 1 = white
  var CONTRAST   = 1.0;   // 0.5 = subtle, 1.5 = strong
  var GROWTH     = 1.0;   // how much cells swell and shrink: 0 = not at all, 1 = a lot
  var LIFESPAN   = 1.0;   // 0.5 = cells are born and die twice as often, 2 = half as often
  // ------------------------------

  var canvas = document.createElement('canvas');
  canvas.id = 'living-bg';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  var gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) { canvas.style.display = 'none'; return; }

  var VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  var FRAG = `
    precision highp float;
    uniform vec2 uRes;
    uniform float uCell, uTime, uBright, uContrast, uGrowth, uLifespan;

    vec3 hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      q += dot(q, q.yxz + 33.33);
      return fract((q.xxy + q.yzz) * q.zyx);
    }

    // Soft cells: x = depth inside the cell (0 at borders), y = the cell's own tone (-1 to 1).
    // Every seed contributes a smooth weight, so there is no edge anywhere.
    vec2 cells(vec2 p, float k, float t, float salt, float rate) {
      vec2 g = floor(p), f = p - g;
      float s = 0.0, s2 = 0.0, tone = 0.0;
      for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 site = g + o + salt;
        vec3 h = hash(site);

        // Life cycle: age runs from 0 (birth) to 1 (death), then a new cell
        // with its own place, size and tone takes over while nothing is visible
        float clock = uTime * rate / uLifespan * (0.7 + 0.6 * h.x) + 10.0 * h.y;
        float age = fract(clock);
        h = hash(site + 0.37 * mod(floor(clock), 512.0) + 0.11);
        float life = smoothstep(0.0, 0.30, age) * (1.0 - smoothstep(0.70, 1.0, age));

        // Swelling and shrinking while alive
        float pulse = 0.5 + 0.5 * sin(t * (1.0 + 0.8 * h.z) + 6.2831 * h.y);
        float size = (1.07 - 0.42 * uGrowth * pulse) * mix(0.4, 1.0, life);

        vec2 seed = o + 0.5 + 0.27 * sin(t * (0.6 + 0.8 * h.yx) + 6.2831 * h.xy);
        vec2 d = seed - f;
        float w = life * pow(max(0.0, 1.0 - dot(d, d) / (1.29 * size * size)), k);
        s += w; s2 += w * w;
        tone += w * w * sin(6.2831 * h.z + t * 0.7);
      }
      // Near 1 at a cell's centre, falling gently to 0 between neighbours
      return vec2(smoothstep(-0.12, 0.42, 2.0 * s2 - s * s), tone);
    }

    void main() {
      vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uCell + 40.0;
      float t = uTime;

      // Slow bending, so the cells look organic
      p += 0.17 * sin(p.yx * 1.7 + vec2(0.31, -0.27) * t);
      p += 0.05 * sin(p.yx * 3.9 + vec2(-0.43, 0.37) * t + 2.0);

      vec2 a = cells(p, 5.5, t * 0.55, 0.0, 0.09);               // large cells
      vec2 b = cells(p * 2.1 + 7.0, 5.5, t * 0.75, 17.0, 0.14);  // cells within them
      vec2 c = cells(p * 4.4 + 3.0, 5.0, t * 0.95, 53.0, 0.22);  // smallest cells

      // Smaller cells fade out towards the border of the cell that holds them
      float ma = 0.12 + 0.88 * a.x;
      float mb = ma * (0.15 + 0.85 * b.x);

      float v = 0.40 * (a.x - 0.45) + 0.10 * a.y;
      v += ma * (0.34 * (b.x - 0.42) + 0.13 * b.y);
      v += mb * (0.26 * (c.x - 0.40) + 0.12 * c.y);

      // Gentle limit instead of a hard cut at black and white
      float g = uBright + 0.75 * uContrast * v;
      g = 1.0 / (1.0 + exp(-4.4 * (g - 0.5)));
      g += (hash(gl_FragCoord.xy).x - 0.5) / 255.0;         // prevents banding
      gl_FragColor = vec4(vec3(g), 1.0);
    }`;

  var u = {}, ready = false;
  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  }
  function setup() {
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Background shader failed:', gl.getProgramInfoLog(prog));
      canvas.style.display = 'none';
      return;
    }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uCell', 'uTime', 'uBright', 'uContrast', 'uGrowth', 'uLifespan'].forEach(function (n) {
      u[n] = gl.getUniformLocation(prog, n);
    });
    ready = true;
  }

  // A new visit starts at a random moment. After a full page load (a refresh,
  // or returning from a PDF) the animation resumes where it was.
  var time = NaN;
  try { time = parseFloat(sessionStorage.getItem('living-bg-time')); } catch (e) {}
  if (!isFinite(time)) time = Math.random() * 500;
  window.addEventListener('pagehide', function () {
    try { sessionStorage.setItem('living-bg-time', time); } catch (e) {}
  });

  function draw() {
    if (!ready) return;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    // The image is soft, so a reduced resolution looks the same and saves battery
    var q = Math.min(0.6, 1100 / Math.max(w, h, 1));
    var W = Math.max(1, Math.round(w * q)), H = Math.max(1, Math.round(h * q));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uCell, Math.max(230, 0.42 * Math.min(w, h)) * CELL_SIZE * q);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uBright, BRIGHTNESS);
    gl.uniform1f(u.uContrast, CONTRAST);
    gl.uniform1f(u.uGrowth, Math.min(1, Math.max(0, GROWTH)));
    gl.uniform1f(u.uLifespan, Math.max(0.05, LIFESPAN));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Visitors who ask their device for less motion get a still image
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (still.matches || now - last < 30) return;           // about 30 fps
    time += Math.min(now - last, 100) / 1000 * 0.12 * SPEED;
    last = now;
    draw();
  }

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); ready = false; });
  canvas.addEventListener('webglcontextrestored', function () { setup(); draw(); });
  window.addEventListener('resize', draw);
  setup(); draw();
  requestAnimationFrame(frame);
})();

// ===== Part 2: change page without interrupting the background =====
// Links between this site's own pages load only the new text (header and main)
// into the current page, so the animation never stops. If anything goes wrong,
// the browser simply opens the link in the normal way.
(function () {
  if (!window.fetch || !history.pushState || !window.DOMParser) return;

  var current = location.pathname + location.search;
  var scrolls = {}, id = Date.now(), request = 0;
  history.scrollRestoration = 'manual';
  history.replaceState({ id: id }, '');
  // Let the browser restore the scroll position itself after a full page load
  window.addEventListener('pagehide', function () { history.scrollRestoration = 'auto'; });
  window.addEventListener('pageshow', function () { history.scrollRestoration = 'manual'; });

  function show(url, done) {
    var mine = ++request;
    fetch(url.href).then(function (res) {
      if (!res.ok) throw new Error(res.status);
      return res.text();
    }).then(function (html) {
      if (mine !== request) return;              // a newer click took over
      var page = new DOMParser().parseFromString(html, 'text/html');
      var header = page.querySelector('header'), main = page.querySelector('main');
      if (!header || !main) throw new Error('Unexpected page layout');
      scrolls[id] = window.scrollY;
      done();
      current = url.pathname + url.search;
      document.title = page.title;
      document.querySelector('header').replaceWith(header);
      document.querySelector('main').replaceWith(main);
      main.tabIndex = -1;                        // tells screen readers the page changed
      main.focus({ preventScroll: true });
      var target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (id in scrolls) window.scrollTo(0, scrolls[id]);
      else if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
    }).catch(function () {
      if (mine === request) location.href = url.href;
    });
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    var url = new URL(a.href);
    if (url.origin !== location.origin || !/(\.html|\/)$/.test(url.pathname)) return;  // PDFs, other sites
    if (url.hash && url.pathname + url.search === current) return;                    // jump within page
    e.preventDefault();
    show(url, function () {
      id = Date.now();
      if (url.href === location.href) history.replaceState({ id: id }, '');
      else history.pushState({ id: id }, '', url.href);
    });
  });

  // Back and forward buttons
  window.addEventListener('popstate', function (e) {
    var url = new URL(location.href), next = (e.state && e.state.id) || Date.now();
    if (url.pathname + url.search === current) {
      request++;
      scrolls[id] = window.scrollY; id = next;
      if (id in scrolls) window.scrollTo(0, scrolls[id]);
      return;
    }
    show(url, function () { id = next; });
  });
})();
