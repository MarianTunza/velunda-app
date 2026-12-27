// The year's book: its cover opens, the pages run by and slow down, and it
// stays open at one day. Plain WebGL, no library. Without WebGL, or with
// Reduce Motion, the picture under the canvas is all there is.
(function () {
function openBook(stage, pages, leaves, last, ratio, done) {
  var canvas = stage.querySelector('canvas');
  var gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  var H = ratio, N = 36, BOARD = 0.022, THICK = 0.085;
  function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(s); return s; }
  var prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER,
    'attribute vec3 p; attribute vec2 t; attribute float l; uniform mat4 m; varying vec2 v; varying float s; void main(){ v=t; s=l; gl_Position=m*vec4(p,1.); }'));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER,
    'precision mediump float; varying vec2 v; varying float s; uniform sampler2D i; uniform vec4 c; uniform float k;' +
    'void main(){ vec3 q = c.a>.5 ? c.rgb : texture2D(i,v).rgb*c.rgb; if(k>0.) q*=.955+.045*sin(v.y*k); gl_FragColor=vec4(q*s,1.); }'));
  gl.linkProgram(prog); gl.useProgram(prog);
  var at = { p: gl.getAttribLocation(prog, 'p'), t: gl.getAttribLocation(prog, 't'), l: gl.getAttribLocation(prog, 'l') };
  var un = { m: gl.getUniformLocation(prog, 'm'), c: gl.getUniformLocation(prog, 'c'), k: gl.getUniformLocation(prog, 'k') };
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  ['p', 't', 'l'].forEach(function (n, j) { gl.enableVertexAttribArray(at[n]); gl.vertexAttribPointer(at[n], [3, 2, 1][j], gl.FLOAT, false, 24, [0, 12, 20][j]); });
  gl.enable(gl.DEPTH_TEST);
  var aniso = gl.getExtension('EXT_texture_filter_anisotropic'), tex = {};
  function upload(n, img) {
    // Mipmaps need sides that are powers of two here: the page is drawn onto one.
    var w = img.naturalWidth > 1000 ? 2048 : 1024, c = document.createElement('canvas'); c.width = w; c.height = w;
    c.getContext('2d').drawImage(img, 0, 0, w, w);
    var t = tex[n] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  function mul(a, b) { var o = []; for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o.push(s); } return o; }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(x) { x = clamp(x); return x * x * (3 - 2 * x); }
  function smoother(x) { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); }

  // The slope of a page at rest: up out of the spine, then gently down.
  function slope(s) { return 1.05 * Math.exp(-s * 9) - 0.055; }
  // A page's section, from the spine out: q says how far each part of it has turned.
  function section(q, lift, shut) {
    var x = 0, z = lift, d = 1 / N, out = [];
    for (var i = 0; i <= N; i++) {
      var s = i / N, a = slope(s) * shut, t = q(s), f = a + (Math.PI - 2 * a) * t;
      out.push([x, z, f, s]); x += Math.cos(f) * d; z += Math.sin(f) * d;
    }
    return out;
  }
  function light(f, s, back) {
    // From above, a little to the left; darker into the spine.
    var nx = -Math.sin(f), nz = Math.cos(f); if (back) { nx = -nx; nz = -nz; }
    return Math.min(1, 0.56 + 0.46 * Math.max(0, nz * 0.95 - nx * 0.2)) * (1 - 0.42 * Math.exp(-s * 13));
  }
  function strip(sec, n, back, tint, shade, h) {
    var v = [], half = (h || H) / 2;
    sec.forEach(function (e) {
      var l = light(e[2], e[3], back) * (shade ? shade(e[3]) : 1), u = back ? 1 - e[3] : e[3];
      v.push(e[0], half, e[1], u, 0, l, e[0], -half, e[1], u, 1, l);
    });
    draw(v, tex[n], tint || [1, 0.985, 0.955, 0], 0);
  }
  function draw(v, t, c, k) {
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    if (t) gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform4fv(un.c, c); gl.uniform1f(un.k, k); gl.drawArrays(gl.TRIANGLE_STRIP, 0, v.length / 6);
  }
  // The block of pages under an open side: its foot and its fore edge.
  function block(sec, floor) {
    var v = [], paper = [0.90, 0.875, 0.83, 1], f = -H / 2, u = function (z) { return z / THICK; };
    sec.forEach(function (e) { var l = 0.95 - 0.35 * Math.exp(-e[3] * 12); v.push(e[0], f, e[1], e[3], u(e[1]), l, e[0], f, floor, e[3], u(floor), l * 0.8); });
    draw(v, null, paper, 38);
    var e = sec[N]; draw([e[0], H / 2, e[1], 0, u(e[1]), .8, e[0], H / 2, floor, 0, u(floor), .66, e[0], f, e[1], 1, u(e[1]), .88, e[0], f, floor, 1, u(floor), .72], null, paper, 38);
  }
  function board(side, cloth) {
    var a = side > 0 ? -0.03 : -1.03, b = side > 0 ? 1.03 : 0.03, t = H / 2 + 0.028, z = 0, d = -BOARD, c = cloth.concat(1);
    draw([a, t, z, 0, 0, 1, a, -t, z, 0, 0, 1, b, t, z, 0, 0, 1, b, -t, z, 0, 0, 1], null, c, 0);
    draw([a, -t, z, 0, 0, .74, a, -t, d, 0, 0, .5, b, -t, z, 0, 0, .74, b, -t, d, 0, 0, .5], null, c, 0);
    var x = side > 0 ? b : a; draw([x, t, z, 0, 0, .7, x, t, d, 0, 0, .5, x, -t, z, 0, 0, .7, x, -t, d, 0, 0, .5], null, c, 0);
  }
  var cloth = [0.43, 0.26, 0.2];

  // When each leaf begins and how long it takes: the cover slowly, then
  // faster and faster, then slower until the day.
  var plan = [{ from: 0.5, long: 1.7 }], clock = 1.75, n = leaves.length;
  leaves.forEach(function (_, i) {
    var u = n > 1 ? i / (n - 1) : 1, slow = Math.pow(Math.abs(u - 0.45) / 0.55, 2);
    plan.push({ from: clock, long: 0.85 + 0.75 * slow }); clock += 0.17 + 0.5 * Math.pow(u, 3) + (i === 0 ? 0.35 : 0);
  });
  var end = plan[n].from + plan[n].long;

  function frame(time) {
    var w = canvas.clientWidth, h = canvas.clientHeight, dpr = w < 600 ? Math.min(Math.max(window.devicePixelRatio || 1, 2), 3) : 2;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var p = plan.map(function (e) { return clamp((time - e.from) / e.long); });
    var opened = smoother(p[0]), near = smoother((time - end + 1.1) / 2.2);
    // The view: from above, a little closer once the day is found.
    var tilt = -(0.40 - 0.04 * near), cs = Math.cos(tilt), sn = Math.sin(tilt), asp = w / h;
    var far = Math.max(4.0, 4.5 / asp) * (1 - 0.07 * near), g = 1 / Math.tan(0.30);
    var P = [g / asp, 0, 0, 0, 0, g, 0, 0, 0, 0, -1.02, -1, 0, 0, -0.2, 0];
    // The foot of the book keeps its place on the screen while the view comes closer.
    var fy = -H / 2 - 0.028, fz = -BOARD, c0 = Math.cos(-0.40), s0 = Math.sin(-0.40), far0 = Math.max(4.0, 4.5 / asp);
    var foot = (c0 * fy - s0 * fz - 0.30 * Math.min(1, asp)) / (far0 - s0 * fy - c0 * fz);
    var ty = foot * (far - sn * fy - cs * fz) - (cs * fy - sn * fz);
    var V = [1, 0, 0, 0, 0, cs, sn, 0, 0, -sn, cs, 0, -0.5 * (1 - opened), ty, -far, 1];
    gl.uniformMatrix4fv(un.m, false, mul(P, V));

    // Pages pass from the right block to the left one as the leaves turn.
    var turned = leaves.reduce(function (a, _, i) { return a + smooth(p[i + 1]); }, 0) / n * 0.74;
    var lift = { r: THICK * (1 - turned), l: THICK * turned * opened + 0.004 };
    var flat = 1 - (1 - smooth(p[0] * 1.6)) ;          // closed, the pages lie flat under the cover
    // The leaves in the air, and the shadow each lets fall: only under it,
    // softer the higher it is.
    var air = [];
    leaves.forEach(function (a, i) {
      var x = p[i + 1]; if (x <= 0 || x >= 1) return;
      var go = smooth(x), lag = 0.34 * Math.sin(Math.PI * x);
      var sec = section(function (s) { return clamp(go + lag * 0.35 - lag * Math.pow(s, 1.3)); }, lift.r + (lift.l - lift.r) * go + 0.0008, 1);
      var to = 0, from = 0, high = 0; sec.forEach(function (e) { to = Math.max(to, e[0]); from = Math.max(from, -e[0]); high = Math.max(high, e[1]); });
      air.push({ a: a, go: go, sec: sec, to: to, from: from, soft: 0.04 + 0.3 * high });
    });
    function shadow(side, by, much) { return function (s) {
      var k = 1; (by || air).forEach(function (e) { var d = side > 0 ? e.to : e.from; k *= 1 - 0.26 * clamp(d * 8) * (1 - smooth((s - d) / e.soft)); });
      k = Math.max(0.62, k); return by ? 1 + (k - 1) * much : k;
    }; }
    var right = section(function () { return 0; }, lift.r, flat), left = section(function () { return 1; }, lift.l, smooth(p[1]));

    board(1, cloth);
    var next = 0; while (next < n && p[next + 1] > 0) next++;
    block(right, 0);
    strip(right, next < n ? leaves[next] : last, false, null, shadow(1));

    var q0 = smoother(p[0]);
    if (q0 >= 1) {
      board(-1, cloth);
      var under = 0; while (under < n && p[under + 1] >= 1) under++;
      block(left, 0);
      strip(left, under ? leaves[under - 1] + 1 : 1, true, null, shadow(-1));
    } else {
      // The cover is stiff: it turns in one piece, on its hinge.
      var f = Math.PI * q0, z0 = lift.r + 0.012 - (lift.r + 0.008) * q0, t = H / 2 + 0.028, cx = Math.cos(f) * 1.03, cz = Math.sin(f) * 1.03;
      var lf = 0.60 + 0.42 * Math.max(0, Math.cos(f) * 0.95 + Math.sin(f) * 0.2), lb = 0.60 + 0.42 * Math.max(0, -Math.cos(f) * 0.95 - Math.sin(f) * 0.2);
      var ox = -Math.sin(f) * BOARD, oz = Math.cos(f) * BOARD;
      draw([ox, t, z0 + oz, 0, 0, lf * .86, ox, -t, z0 + oz, 0, 1, lf * .86, cx * .03 + ox, t, z0 + cz * .03 + oz, .03, 0, lf * .8, cx * .03 + ox, -t, z0 + cz * .03 + oz, .03, 1, lf * .8, cx * .05 + ox, t, z0 + cz * .05 + oz, .05, 0, lf, cx * .05 + ox, -t, z0 + cz * .05 + oz, .05, 1, lf, cx + ox, t, z0 + cz + oz, 1, 0, lf, cx + ox, -t, z0 + cz + oz, 1, 1, lf], tex[0], [1, 1, 1, 0], 0);
      draw([0, t, z0, 1, 0, lb, 0, -t, z0, 1, 1, lb, cx, t, z0 + cz, 0, 0, lb, cx, -t, z0 + cz, 0, 1, lb], null, cloth.concat(1), 0);
      var inside = []; for (var j = 0; j <= N; j++) inside.push([Math.cos(f) * j / N + Math.sin(f) * 0.003, z0 + Math.sin(f) * j / N - Math.cos(f) * 0.003, f, j / N]);
      strip(inside, 1, true);
      var edge = cloth.concat(1);
      draw([0, -t, z0, 0, 0, .74, ox, -t, z0 + oz, 0, 0, .5, cx, -t, z0 + cz, 0, 0, .74, cx + ox, -t, z0 + cz + oz, 0, 0, .5], null, edge, 0);
      draw([cx, t, z0 + cz, 0, 0, .7, cx + ox, t, z0 + cz + oz, 0, 0, .5, cx, -t, z0 + cz, 0, 0, .7, cx + ox, -t, z0 + cz + oz, 0, 0, .5], null, edge, 0);
    }

    // The leaves in the air. The free edge trails behind the hand that turns it.
    // Close to landing it all but touches the page below, which must not show through.
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -400);
    gl.enable(gl.CULL_FACE);
    air.forEach(function (e, i) {
      // It leaves the shadow of those before it, and lands in that of those after.
      gl.cullFace(gl.BACK); strip(e.sec, e.a, false, null, shadow(1, air.slice(0, i), 1 - smooth(e.go / 0.5)));
      gl.cullFace(gl.FRONT); strip(e.sec, e.a + 1, true, null, shadow(-1, air.slice(i + 1), smooth(e.go * 2 - 1)));
    });
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    stage.classList.toggle('open', time > plan[0].from + 0.2);
  }

  var names = [0, 1, last]; leaves.forEach(function (a) { names.push(a, a + 1); });
  var ready = Promise.all(names.map(function (k) {
    return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { upload(k, im); ok(); }; im.onerror = no; im.src = pages[k]; });
  }));
  var start = 0, run = 0, told = false, shown = false;
  ready.then(function () { shown = true; });
  function tick(now) {
    var t = (now - start) / 1000; frame(t);
    if (!told && t > end - 0.5) { told = true; done(); }
    run = t < end + 1.4 ? requestAnimationFrame(tick) : 0;
  }
  window.addEventListener('resize', function () { if (shown && !run) frame(start ? 1e3 : 0); });
  return {
    length: end, ready: ready, at: function (t) { cancelAnimationFrame(run); run = 0; start = 1; frame(t); },
    play: function () { return ready.then(function () { cancelAnimationFrame(run); told = false; start = performance.now(); run = requestAnimationFrame(tick); }); },
    still: function () { return ready.then(function () { start = 1; frame(1e3); done(); }); }, rest: function () { return ready.then(function () { frame(0); }); }
  };
}

var stage = document.querySelector('.book-stage');
if (!stage || !('IntersectionObserver' in window) || !window.Promise) return;
var day = document.querySelector('.book-day'), again = day.querySelector('button');
var leaves = stage.dataset.leaves.split(',').map(Number), last = leaves[leaves.length - 1] + 2;
// No animation (no WebGL, or a picture that did not come): the open book, still.
function plain() { stage.classList.add('plain'); day.hidden = true; }
var near = new IntersectionObserver(function (e) {
  if (!e[0].isIntersecting) return;
  near.disconnect();
  var book;
  try {
    var pages = {}; [0, 1, last].concat(leaves, leaves.map(function (a) { return a + 1; })).forEach(function (n) { pages[n] = stage.dataset.pages + n + '.webp'; });
    book = openBook(stage, pages, leaves, last, +stage.dataset.ratio, function () { day.classList.add('on'); });
  } catch (x) { book = null; }
  if (!book) return plain();
  book.ready.catch(plain);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { again.hidden = true; book.still().catch(plain); return; }
  book.rest().catch(function () {});
  function play() { day.classList.remove('on'); book.play().catch(function () {}); }
  again.addEventListener('click', play);
  var seen = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { seen.disconnect(); play(); } }, { threshold: 0.45 });
  seen.observe(stage);
}, { rootMargin: '900px 0px' });
near.observe(stage);
})();
