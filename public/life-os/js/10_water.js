
/* The water glass: a real tumbler drawn on a canvas, with clear water that is
   poured in, sways and settles. Still when nothing is moving. */
(function () {
  'use strict';
  /* the colors named at the top of the look */
  var tones = {};
  function tone(name, a) {
    var c = tones[name], v;
    if (!c) { v = getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim().replace('#', ''); c = tones[name] = [0, 2, 4].map(function (i) { return parseInt(v.slice(i, i + 2), 16) || 0; }).join(','); }
    return 'rgba(' + c + ',' + a + ')';
  }
  function white(a) { return 'rgba(255,255,255,' + a + ')'; }
  function black(a) { return 'rgba(10,6,6,' + a + ')'; }
  var WP = window.WP = window.WP || {};
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var N = 40, STEP = 1000 / 60, FALL = 0.0056;
  /* three slow ways the surface can sway. how fast, how quickly it calms down */
  var SWAY = [[0.0105, 0.0042], [0.0165, 0.0052], [0.0235, 0.0068]];

  function create() {
    var c = document.createElement('canvas'), x = c.getContext('2d');
    c.className = 'water-canvas'; c.setAttribute('aria-hidden', 'true');
    var W = 0, H = 0, dpr = 1, g = null, back = null, front = null, lens = null;
    var q = [0, 0, 0], p = [0, 0, 0], level = 0, target = 0, raf = 0, last = 0, acc = 0, clock = 0;
    var move = null, pour = null, rings = [], bubbles = [], glow = -1, spawn = 0, ringAt = 0, told = 1;

    function measure() {
      var w = c.clientWidth, hh = c.clientHeight;
      if (!w || !hh) return false;
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (w === W && hh === H && c.width === Math.round(w * dpr)) return true;
      W = w; H = hh; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      /* the stream starts inside the card, so the card's own top edge is needed */
      var card = c.closest && c.closest('.panel'), lip = card ? card.getBoundingClientRect().top - c.getBoundingClientRect().top : 0;
      /* a drinking glass as wide for its height as --glass says */
      var shape = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--glass')) || 0.7, from = Math.max(1, lip + 3), a = Math.min(W * 0.485, (H - from) * 0.38 * shape), bot = H - a * 0.27 - Math.max(3, H * 0.015), top = bot - a * (2 / shape - 0.448);
      g = { cx: W / 2, a: a, b: a * 0.85, top: top, bot: bot, from: from, wall: Math.max(2, a * 0.05), ry: a * 0.2, s: a / 66 };
      g.floor = bot - (bot - top) * 0.115; g.full = top + (g.floor - top) * 0.14;
      back = layer(paintBack); lens = layer(paintLens); front = layer(paintFront);
      return true;
    }
    function layer(paint) { var o = document.createElement('canvas'), k = o.getContext('2d'); o.width = c.width; o.height = c.height; k.scale(dpr, dpr); k.lineCap = 'round'; k.lineJoin = 'round'; paint(k); return o; }
    function half(y) { return g.b + (g.a - g.b) * ((g.bot - y) / (g.bot - g.top)); }
    function inner(y) { return half(y) - g.wall; }
    /* seen a little from above, so lower circles look rounder */
    function round(y) { return g.ry * (1 + 0.24 * (y - g.top) / (g.bot - g.top)); }
    function surfaceY(l) { return g.floor - Math.max(0, Math.min(1, l)) * (g.floor - g.full); }
    function fade(k, x0, y0, x1, y1, stops) { var r = k.createLinearGradient(x0, y0, x1, y1), i; for (i = 0; i < stops.length; i += 2) r.addColorStop(stops[i], stops[i + 1]); return r; }

    /* soft upright bands that follow the slope of the glass: [center, half width, color, strength] from -1 to 1 */
    function bands(k, y0, y1, list, ends) {
      var y, d = 1 / dpr;
      list.forEach(function (b) {
        for (y = y0; y < y1; y += d) {
          var w = inner(y), m = g.cx + b[0] * w, r = Math.max(0.6, b[1] * w), t = (y - y0) / (y1 - y0), e = ends ? Math.min(1, t / ends[0], (1 - t) / ends[1]) : 1;
          e = e * e * (3 - 2 * e); if (e <= 0) continue;
          k.fillStyle = fade(k, m - r, 0, m + r, 0, [0, 'rgba(' + b[2] + ',0)', 0.5, 'rgba(' + b[2] + ',' + (b[3] * e).toFixed(3) + ')', 1, 'rgba(' + b[2] + ',0)']); k.fillRect(m - r, y, r * 2, d);
        }
      });
    }
    function body(k, y, r) {
      var f = r ? g.bot : g.floor, w = r ? half : inner;
      k.beginPath(); k.moveTo(g.cx - w(y), y); k.lineTo(g.cx - w(f), f);
      k.ellipse(g.cx, f, w(f), round(f), 0, Math.PI, 0, true); k.lineTo(g.cx + w(y), y);
    }

    /* behind the water: the shadow and the light it throws, and the far side of the rim */
    function paintBack(k) {
      var y = g.bot + g.ry * 0.5, r;
      k.save(); k.translate(g.cx, y); k.scale(1, 0.2);
      r = k.createRadialGradient(0, 0, g.b * 0.5, 0, 0, g.b * 1.5); r.addColorStop(0, black(0.7)); r.addColorStop(0.45, black(0.42)); r.addColorStop(1, black(0)); k.fillStyle = r; k.beginPath(); k.arc(0, 0, g.b * 1.5, 0, 7); k.fill();
      k.restore();
      body(k, g.top, true); k.closePath(); k.fillStyle = fade(k, g.cx - g.a, 0, g.cx + g.a, 0, [0, white(0.1), 0.14, white(0.025), 0.8, white(0.015), 1, white(0.075)]); k.fill();
      k.beginPath(); k.ellipse(g.cx, g.top, g.a, g.ry, 0, Math.PI, Math.PI * 2); k.strokeStyle = fade(k, g.cx - g.a, 0, g.cx + g.a, 0, [0, white(0.55), 0.3, white(0.2), 0.62, white(0.42), 1, white(0.3)]); k.lineWidth = 1; k.stroke();
      k.beginPath(); k.ellipse(g.cx, g.top + 0.6, g.a - g.wall, g.ry * 0.82, 0, Math.PI, Math.PI * 2); k.strokeStyle = white(0.14); k.stroke();
      k.beginPath(); k.ellipse(g.cx, g.floor, inner(g.floor) * 0.985, round(g.floor), 0, Math.PI, Math.PI * 2); k.strokeStyle = white(0.2); k.stroke();
    }

    /* how a glass full of water bends the light behind it: dark near the walls, a bright sliver outside that, clear in the middle */
    function paintLens(k) {
      var y0 = g.top, y1 = g.floor + round(g.floor);
      bands(k, y0, y1, [[-0.9, 0.1, '6,72,132', 0.42], [0.91, 0.09, '6,72,132', 0.4], [-0.66, 0.14, '196,238,255', 0.2], [0.72, 0.12, '196,238,255', 0.2], [-0.985, 0.03, '226,246,255', 0.8], [0.985, 0.028, '226,246,255', 0.66], [0.05, 0.5, '150,222,255', 0.12]]);
    }

    /* in front of the water: walls, highlights, base and rim */
    function paintFront(k) {
      var cx = g.cx, w = inner(g.floor), rf = round(g.floor), rb = round(g.bot), hb = half(g.bot), i, t0 = g.top + (g.floor - g.top) * 0.07, r;
      /* thick base: a slab of glass, dark in the middle, with bright curved slivers */
      k.save(); k.beginPath(); k.moveTo(cx - half(g.floor - 2), g.floor - 2); k.lineTo(cx - hb, g.bot); k.ellipse(cx, g.bot, hb, rb, 0, Math.PI, 0, true); k.lineTo(cx + half(g.floor - 2), g.floor - 2); k.lineTo(cx + w, g.floor); k.ellipse(cx, g.floor, w, rf, 0, 0, Math.PI); k.closePath(); k.clip();
      k.fillStyle = fade(k, 0, g.floor, 0, g.bot + rb, [0, tone('w1', 0.34), 0.4, tone('w1', 0.2), 0.68, tone('w2', 0.2), 0.86, tone('w0', 0.22), 1, tone('w0', 0.46)]); k.fillRect(0, g.floor - 4, W, H);
      k.fillStyle = fade(k, cx - hb, 0, cx + hb, 0, [0, white(0.42), 0.07, black(0.16), 0.2, white(0.14), 0.45, white(0), 0.68, white(0.16), 0.82, white(0.02), 0.93, black(0.16), 1, white(0.34)]); k.fillRect(0, g.floor - 4, W, H);
      k.restore();
      function arc(y, wx, ry, a0, a1, width, stops) { k.beginPath(); k.ellipse(cx, y, wx, ry, 0, a0, a1); k.strokeStyle = fade(k, cx - wx, 0, cx + wx, 0, stops); k.lineWidth = width; k.stroke(); }
      arc(g.floor + 0.5, w, rf, 0.05, Math.PI - 0.05, 2.6, [0, white(0.1), 0.3, white(0.2), 0.7, white(0.1), 1, white(0.16)]);
      arc(g.floor, w, rf, 0.02, Math.PI - 0.02, 1, [0, white(0.5), 0.26, white(0.85), 0.5, white(0.28), 0.76, white(0.62), 1, white(0.4)]);
/* a soft crescent of light inside the slab, not a line */
      k.save(); k.beginPath(); k.ellipse(cx, g.floor + (g.bot - g.floor) * 0.62, w * 0.93, rf * 1.05, 0, 0, Math.PI); k.ellipse(cx, g.floor + (g.bot - g.floor) * 0.2, w * 0.93, rf * 1.02, 0, Math.PI, 0, true); k.closePath();
      k.fillStyle = fade(k, cx - w, 0, cx + w, 0, [0, tone('w0', 0), 0.16, tone('w0', 0.1), 0.3, tone('w0', 0.42), 0.42, tone('w0', 0.08), 0.6, tone('w0', 0.02), 0.74, tone('w0', 0.24), 0.86, tone('w0', 0.04), 1, tone('w0', 0)]); k.fill(); k.restore();
      arc(g.bot - 1, hb - 1, rb, 0.04, Math.PI - 0.04, 3, [0, white(0.12), 0.24, white(0.34), 0.5, white(0.06), 0.72, white(0.3), 1, white(0.14)]);
      arc(g.bot, hb, rb, 0, Math.PI, 1.1, [0, white(0.55), 0.24, white(0.95), 0.46, white(0.34), 0.74, white(0.72), 1, white(0.4)]);
      /* the thickness of the wall catches light unevenly */
      [-1, 1].forEach(function (d) { k.beginPath(); k.moveTo(cx + d * half(g.top), g.top); k.lineTo(cx + d * half(g.floor), g.floor); k.lineTo(cx + d * inner(g.floor), g.floor); k.lineTo(cx + d * inner(g.top), g.top); k.closePath(); k.fillStyle = fade(k, 0, g.top, 0, g.floor, d < 0 ? [0, white(0.3), 0.2, white(0.07), 0.5, white(0.22), 0.8, white(0.06), 1, white(0.26)] : [0, white(0.2), 0.3, white(0.05), 0.62, white(0.18), 1, white(0.1)]); k.fill(); });
      /* walls: two edges each, never one even line */
      function wall(side, off, width, stops) { k.beginPath(); k.moveTo(cx + side * (half(g.top) - off), g.top); k.lineTo(cx + side * (half(g.bot) - off), g.bot - (off ? g.bot - g.floor : 0)); k.strokeStyle = fade(k, 0, g.top, 0, g.bot, stops); k.lineWidth = width; k.stroke(); }
      wall(-1, 0, 1.15, [0, white(0.9), 0.18, white(0.42), 0.34, white(0.24), 0.56, white(0.72), 0.8, white(0.2), 1, white(0.72)]);
      wall(1, 0, 1, [0, white(0.62), 0.25, white(0.16), 0.6, white(0.5), 0.86, white(0.14), 1, white(0.6)]);
      wall(-1, g.wall, 0.8, [0, white(0.34), 0.5, white(0.14), 1, white(0.4)]); wall(1, g.wall, 0.8, [0, white(0.2), 0.5, white(0.26), 1, white(0.3)]);
      /* a window on the left, its thin echo on the right */
      bands(k, t0, g.floor - (g.floor - g.top) * 0.16, [[-0.72, 0.085, '255,255,255', 0.36], [-0.745, 0.024, '255,255,255', 0.42]], [0.1, 0.45]);
      bands(k, t0 + 10, g.floor - (g.floor - g.top) * 0.3, [[0.82, 0.022, '255,255,255', 0.4]], [0.3, 0.4]);
      bands(k, g.floor - (g.floor - g.top) * 0.42, g.floor - 3, [[0.66, 0.045, '255,255,255', 0.16]], [0.5, 0.3]);
      /* quarter marks; the longest one is the daily target */
      for (i = 1; i <= 4; i++) { var y = surfaceY(i / 4), m = inner(y), th = i === 4 ? 0.62 : 0.4; k.beginPath(); for (r = 0; r <= 8; r++) { var an = th * (r / 8) + 0.16; k[r ? 'lineTo' : 'moveTo'](cx + Math.cos(an) * m * 0.985, y + Math.sin(an) * round(y)); } k.strokeStyle = white(i === 4 ? 0.5 : 0.2); k.lineWidth = i === 4 ? 1.1 : 0.8; k.stroke(); }
      /* the near side of the rim, rounded, with two bright spots */
      k.beginPath(); k.ellipse(cx, g.top, g.a, g.ry, 0, 0, Math.PI * 2); k.ellipse(cx, g.top + 0.5, g.a - g.wall, g.ry * 0.8, 0, 0, Math.PI * 2); k.fillStyle = white(0.09); k.fill('evenodd');
      arc(g.top, g.a, g.ry, 0, Math.PI, 1.3, [0, white(0.8), 0.2, white(0.95), 0.44, white(0.4), 0.7, white(0.78), 1, white(0.5)]);
      arc(g.top + 0.6, g.a - g.wall, g.ry * 0.8, 0.1, Math.PI - 0.1, 0.8, [0, white(0.2), 0.3, white(0.4), 0.6, white(0.1), 1, white(0.24)]);
      arc(g.top + 0.2, g.a - 0.4, g.ry - 0.3, 0, Math.PI, 2.3, [0, white(0), 0.08, white(0.1), 0.19, white(0.95), 0.33, white(0.06), 0.72, white(0), 0.83, white(0.8), 0.92, white(0.05), 1, white(0)]);
    }

    function sway(u) {
      var d = u - 0.5, v = q[0] * Math.sin(Math.PI * d) + q[1] * Math.cos(2 * Math.PI * d) + q[2] * Math.sin(3 * Math.PI * d);
      if (pour && pour.wet) v -= pour.wet * 0.7 * Math.exp(-Math.pow((u - pour.u) / 0.24, 2));
      return v * g.s;
    }
    function head(t) { return g.from + 0.12 * t + FALL * t * t; }

    /* clear water falling: wide at the top, thinner as it speeds up, bright on its edges */
    function drawStream(ys) {
      var y0 = pour.off == null ? g.from : head(pour.t - pour.off), y1 = Math.min(ys, head(pour.t)), i, L = [], R = [], C = [], n = 22, len = ys - g.from, w0 = g.a * 0.062;
      if (y1 - y0 < 1) return;
      for (i = 0; i <= n; i++) {
        var y = y0 + (y1 - y0) * i / n, f = (y - g.from) / len, w = w0 * (1 - 0.42 * Math.sqrt(Math.max(0, f))) * (1 + 0.13 * Math.sin(y / 8.5 - clock * 0.034)), m = pour.x + Math.sin(y / 21 - clock * 0.017) * g.s * 1.1 * f;
        if (pour.off != null) w *= Math.min(1, (y - y0) / 26 + 0.06);
        if (pour.t < 220 && y1 < ys) w *= Math.min(1, (y1 - y) / 12 + 0.2);
        L.push([m - w, y]); R.push([m + w, y]); C.push([m + w * 0.2, y]);
      }
      function along(rgb, a) { var s = 'rgba(' + rgb + ','; return fade(x, 0, g.from, 0, g.from + 20, [0, s + (pour.off == null ? 0 : a) + ')', 1, s + a + ')']); }
      x.beginPath(); curve(L, true); curve(R.slice().reverse(), false); x.closePath(); x.fillStyle = along('140,212,246', 0.62); x.fill();
      x.beginPath(); curve(L, true); x.strokeStyle = along('244,252,255', 0.9); x.lineWidth = 1; x.stroke();
      x.beginPath(); curve(R, true); x.strokeStyle = along('226,244,250', 0.42); x.lineWidth = 0.8; x.stroke();
      x.beginPath(); curve(C, true); x.strokeStyle = along('22,112,176', 0.26); x.lineWidth = Math.max(0.8, w0 * 0.42); x.stroke();
    }
    function curve(pts, start) {
      var i, mx, my;
      if (start) x.moveTo(pts[0][0], pts[0][1]); else x.lineTo(pts[0][0], pts[0][1]);
      for (i = 1; i < pts.length - 1; i++) { mx = (pts[i][0] + pts[i + 1][0]) / 2; my = (pts[i][1] + pts[i + 1][1]) / 2; x.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
      x.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    }

    function drawWater(ys) {
      var cx = g.cx, lw = inner(ys), ry = round(ys), near = [], far = [], i, u, an, deep = g.floor + round(g.floor), d = Math.max(1, g.floor - ys);
      for (i = 0; i < N; i++) {
        u = i / (N - 1); an = Math.PI * (1 - u);
        var px = cx + Math.cos(an) * lw, s = Math.sin(an), k = (px - cx) / lw / 2 + 0.5, lift = sway(k), climb = Math.pow(Math.abs(k - 0.5) * 2, 14) * g.s * 1.5;
        near.push([px, ys + s * ry - lift - climb]); far.push([px, ys - s * ry - lift * 0.7 - climb]);
      }
      x.save(); x.beginPath(); curve(near, true); x.lineTo(cx + inner(g.floor), g.floor); x.ellipse(cx, g.floor, inner(g.floor), round(g.floor), 0, 0, Math.PI); x.closePath(); x.clip();
      /* one clean blue, a little deeper low down */
      x.fillStyle = tone('w2', 0.62); x.fillRect(0, ys - 20, W, H); x.fillStyle = fade(x, 0, ys, 0, deep, [0, tone('w1', 0.78), 0.4, tone('w1', 0.6), 1, tone('w1', 0.16)]); x.fillRect(0, ys - 20, W, H);
      x.drawImage(lens, 0, 0, W, H);
      /* the far edge of the bottom, seen through the water */
      x.beginPath(); x.ellipse(cx, g.floor, inner(g.floor) * 0.985, round(g.floor), 0, Math.PI, Math.PI * 2); x.strokeStyle = tone('w0', 0.3); x.lineWidth = 1; x.stroke();
      x.fillStyle = fade(x, 0, ys + ry, 0, ys + ry + Math.min(d, 20 * g.s + 6), [0, tone('w0', 0.24), 0.35, tone('w0', 0.07), 1, tone('w0', 0)]); x.fillRect(0, ys - 8, W, H);
      /* light gathered on the bottom */
      x.save(); x.globalCompositeOperation = 'lighter'; x.translate(cx - g.b * 0.16, g.floor + round(g.floor) * 0.2); x.scale(1, 0.5);
      var r = x.createRadialGradient(0, 0, 0, 0, 0, g.b * 0.95); r.addColorStop(0, tone('w1', 0.13)); r.addColorStop(0.5, tone('w1', 0.07)); r.addColorStop(1, tone('w1', 0)); x.fillStyle = r; x.fillRect(-W, -W, W * 2, W * 2); x.restore();
      if (glow >= 0) {
        var e = Math.sin(Math.PI * glow), rad = g.b * (1.3 + glow * 0.9);
        r = x.createRadialGradient(cx, g.floor, 0, cx, g.floor, rad); r.addColorStop(0, tone('w0', 0.16 * e)); r.addColorStop(0.5, tone('w0', 0.09 * e)); r.addColorStop(1, tone('w0', 0));
        x.globalCompositeOperation = 'lighter'; x.fillStyle = r; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
      }
      /* where the stream goes in, the water turns bright for a moment */
      if (pour && pour.wet > 0.02) {
        var plunge = Math.min(d * 0.55, g.a * 1.15) * pour.wet; x.save(); x.translate(pour.x + Math.sin(clock / 90) * g.s, ys); x.scale(0.17, 1);
        r = x.createRadialGradient(0, plunge * 0.25, 0, 0, plunge * 0.3, plunge); r.addColorStop(0, tone('w0', 0.42 * pour.wet)); r.addColorStop(0.4, tone('w0', 0.17 * pour.wet)); r.addColorStop(1, tone('w0', 0)); x.fillStyle = r; x.fillRect(-W * 3, -plunge, W * 6, plunge * 3); x.restore();
      }
      bubbles.forEach(function (b) { r = x.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, 0, b.x, b.y, b.r); r.addColorStop(0, white(0.85 * b.a)); r.addColorStop(0.35, tone('w0', 0.42 * b.a)); r.addColorStop(1, tone('w0', 0.05 * b.a)); x.fillStyle = r; x.beginPath(); x.arc(b.x, b.y, b.r, 0, 7); x.fill(); });
      x.restore();

      /* the surface: a thin see-through oval */
      x.save(); x.beginPath(); curve(near, true); curve(far.slice().reverse(), false); x.closePath();
      x.fillStyle = tone('w1', 0.8); x.fill(); x.fillStyle = fade(x, 0, ys - ry, 0, ys + ry, [0, tone('w0', 0.2), 0.55, tone('w0', 0.34), 1, tone('w0', 0.56)]); x.fill();
      x.fillStyle = fade(x, cx - lw, 0, cx + lw, 0, [0, white(0.22), 0.2, white(0.03), 0.62, white(0.02), 0.78, white(0.16), 1, white(0.05)]); x.fill();
      x.clip();
      rings.forEach(function (o) {
        var k = o.t / o.life, a = Math.pow(1 - k, 1.6) * o.a, rx = lw * (0.06 + 0.98 * k), yy = ys - sway(0.5);
        x.beginPath(); x.ellipse(o.x, yy, rx, rx * ry / lw, 0, 0, 7); x.strokeStyle = tone('w0', 0.7 * a); x.lineWidth = 1.3 - 0.5 * k; x.stroke();
        x.beginPath(); x.ellipse(o.x, yy + 1, rx * 0.93, rx * 0.93 * ry / lw, 0, 0, 7); x.strokeStyle = 'rgba(12,84,140,' + (0.4 * a) + ')'; x.lineWidth = 1.2; x.stroke();
      });
      x.restore();
      x.beginPath(); curve(far, true); x.strokeStyle = fade(x, cx - lw, 0, cx + lw, 0, [0, tone('w0', 0.6), 0.3, tone('w0', 0.2), 0.66, tone('w0', 0.5), 1, tone('w0', 0.3)]); x.lineWidth = 0.8; x.stroke();
      /* the near edge: soft light, then a fine bright line that comes and goes */
      x.beginPath(); curve(near, true); x.strokeStyle = tone('w0', 0.2); x.lineWidth = 3.4; x.stroke();
      x.strokeStyle = glow >= 0 ? tone('ac', 0.9) : fade(x, cx - lw, 0, cx + lw, 0, [0, tone('w0', 0.35), 0.17, white(0.98), 0.4, tone('w0', 0.42), 0.6, tone('w0', 0.34), 0.8, white(0.9), 1, tone('w0', 0.35)]); x.lineWidth = 1.1; x.stroke();
    }

    function draw() {
      if (!g) return;
      var ys = surfaceY(level);
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); x.lineCap = 'round'; x.lineJoin = 'round';
      x.drawImage(back, 0, 0, W, H);
      if (level > 0.003) drawWater(ys);
      if (pour) drawStream(level > 0.003 ? ys - sway(pour.u) + round(ys) * 0.1 : g.floor + round(g.floor) * 0.3);
      x.drawImage(front, 0, 0, W, H);
      if (glow >= 0) { x.beginPath(); x.ellipse(g.cx, g.top, g.a, g.ry, 0, 0, Math.PI); x.strokeStyle = tone('ac', 0.7 * Math.sin(Math.PI * glow)); x.lineWidth = 1.6; x.stroke(); }
    }

    /* the number beside the glass counts along with the water */
    function tell(k) { if (told === k) return; told = k; if (api.onlevel) api.onlevel(k); }
    function step() {
      var i, ys, k;
      clock += STEP;
      if (move) {
        move.t += STEP; k = Math.max(0, Math.min(1, (move.t - move.wait) / move.dur)); k = 1 - Math.pow(1 - k, 2.1);
        level = move.from + (target - move.from) * k; if (k >= 1) { level = target; move = null; } tell(k);
      }
      ys = surfaceY(level);
      if (pour) {
        pour.t += STEP; if (pour.off == null && pour.t >= pour.stop) pour.off = pour.stop;
        var on = head(pour.t) >= ys && (pour.off == null || head(pour.t - pour.off) < ys - 4);
        pour.wet += ((on ? 1 : 0) - pour.wet) * (on ? 0.2 : 0.09);
        if (on) {
          p[0] += Math.sin(clock / 170) * 0.0011; p[1] -= 0.0013 + Math.sin(clock / 60) * 0.0012; p[2] += Math.sin(clock / 97) * 0.0016;
          ringAt -= STEP; if (ringAt <= 0) { ringAt = 150; rings.push({ x: pour.x, t: 0, life: 760, a: 0.8 }); }
          spawn += STEP; if (spawn > 62 && bubbles.length < 9 && level > 0.04) { spawn = 0; k = Math.random(); bubbles.push({ x: pour.x + (Math.random() - 0.5) * g.a * 0.3, y: ys + round(ys) + 5 + k * Math.min(g.a * 0.85, (g.floor - ys) * 0.6), r: (1 + Math.random() * 1.7) * g.s, vy: 0.55 + Math.random() * 0.5, ph: Math.random() * 6, a: 0.9 }); }
        } else if (pour.off != null && pour.wet < 0.02) pour = null;
      }
      for (i = 0; i < 3; i++) { p[i] += (-SWAY[i][0] * SWAY[i][0] * q[i] - SWAY[i][1] * p[i]) * STEP; q[i] += p[i] * STEP; if (q[i] > 3.4) q[i] = 3.4; else if (q[i] < -3.4) q[i] = -3.4; }
      for (i = rings.length - 1; i >= 0; i--) { rings[i].t += STEP; if (rings[i].t >= rings[i].life) rings.splice(i, 1); }
      for (i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i]; b.y -= b.vy * g.s * 1.5; b.x += Math.sin(clock / 150 + b.ph) * 0.2;
        if (b.y - b.r < ys + round(ys) * 0.8) b.a -= 0.16;
        if (b.a <= 0) bubbles.splice(i, 1);
      }
      if (glow >= 0) { glow += STEP / 1900; if (glow >= 1) glow = -1; }
    }
    function settled() {
      if (move || pour || rings.length || bubbles.length || glow >= 0) return false;
      for (var i = 0; i < 3; i++) if (Math.abs(q[i]) > 0.05 || Math.abs(p[i]) > 0.0006) return false;
      return true;
    }
    function rest() { level = target; move = pour = null; rings = []; bubbles = []; glow = -1; q = [0, 0, 0]; p = [0, 0, 0]; tell(1); }
    function frame(t) {
      raf = 0;
      if (!measure()) { rest(); return; }
      acc += Math.min(60, t - (last || t)); last = t;
      while (acc >= STEP) { step(); acc -= STEP; }
      if (settled()) { rest(); draw(); last = 0; acc = 0; return; }
      draw();
      raf = requestAnimationFrame(frame);
    }
    function kick() {
      if (!measure()) { rest(); return; }
      if (calm.matches) { rest(); draw(); return; }
      if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; rest(); }
      else if (measure()) draw();
    });
    if (window.ResizeObserver) new ResizeObserver(function () { if (measure()) { if (raf) return; draw(); } }).observe(c);

    var api = {
      el: c, onlevel: null,
      /* frac: 0 to 1 of the daily target. how: 'pour', 'drain' or 'still' */
      set: function (frac, how) {
        frac = Math.max(0, Math.min(1, frac || 0));
        var delta = Math.abs(frac - target), dir = Math.random() < 0.5 ? -1 : 1, on, fall;
        target = frac; told = 0;
        if (!measure() || document.hidden || how === 'still' || calm.matches) { rest(); if (g && W) draw(); return; }
        if (how === 'pour') {
          on = pour && pour.off == null; for (fall = 0; head(fall) < surfaceY(level) && fall < 400;) fall += 8;
          move = { t: 0, from: level, wait: on ? 0 : fall, dur: 600 + Math.min(420, delta * 520) };
          if (on) pour.stop = pour.t + move.dur * 0.72;
          else { pour = { t: 0, off: null, stop: fall + move.dur * 0.66, x: g.cx + g.a * 0.13 * dir, wet: 0 }; pour.u = 0.5 + 0.065 * dir; ringAt = 0; p[0] += 0.02 * dir; }
        } else { move = { t: 0, from: level, wait: 0, dur: 560 }; p[0] += 0.026 * dir; }
        kick();
      },
      celebrate: function () { if (calm.matches) return; glow = 0; kick(); },
      moving: function () { return !!raf; },
      redraw: function () { if (measure() && !raf) draw(); }
    };
    return api;
  }

  WP.water = { create: create };
})();

