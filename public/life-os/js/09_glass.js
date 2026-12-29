
/* The scene: photo, bent glass edges, and the flying pieces of glass. */
(function () {
  'use strict';
  var WP = window.WP = window.WP || {};
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var canBend = !!(window.CSS && CSS.supports && CSS.supports('backdrop-filter', 'url(#a)')) && /Chrome\//.test(navigator.userAgent);
  var filters = {}, defs = null, queued = 0, n = 0;

  /* ---- glass edges that bend the photo behind them; rebuilt only when a size changes ---- */
  function buildFilter(w, h, r, blur) {
    var band = Math.max(4, Math.min(r, h / 2, w / 2) * 0.95), q = w * h > 900000 ? 4 : w * h > 250000 ? 3 : 2;
    var W = Math.ceil(w / q), H = Math.ceil(h / q), c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d'), im = x.createImageData(W, H), data = im.data, i, j;
    for (j = 0; j < H; j++) for (i = 0; i < W; i++) {
      var px = (i + 0.5) * q - w / 2, py = (j + 0.5) * q - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      var ox = Math.max(qx, 0), oy = Math.max(qy, 0), l = Math.sqrt(ox * ox + oy * oy), dist = l + Math.min(Math.max(qx, qy), 0) - r, nx = 0, ny = 0;
      if (l > 0) { nx = ox / l; ny = oy / l; } else if (qx > qy) nx = 1; else ny = 1;
      var k = Math.pow(Math.max(0, 1 + dist / band), 2.2), o = (j * W + i) * 4;
      data[o] = 128 - (px < 0 ? -1 : 1) * nx * k * 127; data[o + 1] = 128 - (py < 0 ? -1 : 1) * ny * k * 127; data[o + 2] = 128; data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    var id = 'lens' + (++n);
    defs.insertAdjacentHTML('beforeend', '<filter id="' + id + '" x="0" y="0" width="' + w + '" height="' + h + '" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="' + c.toDataURL() + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="' + blur + '" result="b"/><feDisplacementMap in="b" in2="m" scale="' + (band * 2.4) + '" xChannelSelector="R" yChannelSelector="G"/></filter>');
    return id;
  }
  function refreshNow() {
    queued = 0;
    if (!canBend) return;
    defs = defs || document.getElementById('defs');
    var used = {};
    Array.prototype.forEach.call(document.querySelectorAll('.lens'), function (g) {
      var w = g.offsetWidth, h = g.offsetHeight;
      if (!w || !h) return;
      /* a panel much taller than the screen keeps the plain blur: the bent edge would cut its corners off square */
      if (h > 1500) { if (g._lens) { g._lens = null; g.style.backdropFilter = ''; } return; }
      var r = Math.min(parseFloat(getComputedStyle(g).borderTopLeftRadius) || 0, h / 2, w / 2), blur = g.getAttribute('data-blur') || 9;
      var key = w + '_' + h + '_' + Math.round(r) + '_' + blur;
      if (!filters[key]) filters[key] = buildFilter(w, h, r, blur);
      used[key] = 1;
      /* compare the effect's own name, not its size: a screen that was away gets a freshly built effect under a new name */
      if (g._lens !== filters[key] || !g.style.backdropFilter) { g._lens = filters[key]; g._keepStyle = true; g.style.backdropFilter = 'url(#' + filters[key] + ') saturate(1.35)'; }
    });
    Object.keys(filters).forEach(function (key) {
      if (used[key]) return;
      var el = document.getElementById(filters[key]); if (el) el.remove();
      delete filters[key];
    });
  }
  function refresh() { if (!queued) queued = requestAnimationFrame(refreshNow); }

  /* ---- photo: named once, at the top of styles.css. Fades in when it is ready, stays dark if it is not ---- */
  function photo() {
    var el = document.getElementById('photo'), m = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(el).backgroundImage), img = new Image();
    function on() { el.classList.add('on'); }
    if (!m) return;
    img.src = m[1]; if (img.decode) img.decode().then(on, on); else img.onload = on;
  }

  /* ---- pieces of glass fly from the sentence box to where each thing landed ---- */
  function fly(from, pieces, done) {
    pieces = pieces.filter(function (p) { return p.target && p.target.isConnected; });
    if (calm.matches || !pieces.length || !from.width) { if (done) done(); return; }
    var x0 = from.left + 18, hh = Math.min(from.height * 0.82, 52), left = pieces.length;
    pieces.forEach(function (p, i) {
      var g = document.createElement('div');
      g.className = 'drop'; g.textContent = p.text.length > 34 ? p.text.slice(0, 32) + '\u2026' : p.text; g.style.height = hh + 'px';
      document.body.appendChild(g);
      var w = g.offsetWidth, r = p.target.getBoundingClientRect(), y0 = from.top + (from.height - hh) / 2;
      if (x0 + w > from.right) x0 = from.left + 18;
      g.style.left = x0 + 'px'; g.style.top = y0 + 'px';
      var small = p.small || r.width < w * 0.8, end = small ? 0.3 : Math.min(1, Math.max(0.5, r.width / w));
      var dx = r.left + (small ? r.width / 2 - w / 2 : Math.min(12, r.width * 0.04) - (w - w * end) / 2) - x0, dy = r.top + r.height / 2 - hh / 2 - y0;
      x0 += w + 10;
      /* the landing spot is dimmed by an animation of its own, never by a style left on it, so whatever
         happens (leaving the screen, a redraw, a cancelled flight) it always ends fully visible */
      var total = 900 + Math.min(i, 6) * 90 + 220;
      if (p.target.getAnimations) p.target.getAnimations().forEach(function (old) { if (old.id === 'landing') old.cancel(); });
      /* something new appears when its piece lands; a card that was already there stays put and flashes warm instead */
      var dim = p.target.animate(p.small ? [{ filter: 'brightness(1)', offset: 0 }, { filter: 'brightness(1)', offset: (total - 260) / (total + 420), easing: 'ease-out' }, { filter: 'brightness(1.45)', offset: total / (total + 420), easing: 'ease-in-out' }, { filter: 'brightness(1)', offset: 1 }]
        : [{ opacity: 0.15, offset: 0 }, { opacity: 0.15, offset: (total - 220) / total }, { opacity: 1, offset: 1 }], { duration: p.small ? total + 420 : total, easing: 'linear' });
      dim.id = 'landing';
      var a = g.animate([
        { transform: 'scale(.9)', opacity: 0, offset: 0 },
        { transform: 'scale(1)', opacity: 1, offset: 0.14, easing: 'cubic-bezier(.77,0,.175,1)' },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + end + ')', opacity: 1, offset: 0.88 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + end * (small ? 0.5 : 1) + ')', opacity: 0, offset: 1 }
      ], { duration: 900, delay: Math.min(i, 6) * 90, fill: 'both' });
      a.onfinish = a.oncancel = function () {
        g.remove();
        if (--left === 0 && done) done();
      };
    });
  }

  WP.glass = { refresh: refresh, photo: photo, fly: fly, calm: calm };
})();

