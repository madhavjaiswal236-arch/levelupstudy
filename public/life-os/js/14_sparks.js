/* Sparks that rise from the fire in the photo. Sprite-cached at 1x DPR and masked outside
   .glass panels so SVG bent-glass backdrops stay statically cached on the GPU at 60 FPS. */
(function () {
  'use strict';
  var A = window.WP.app, c = document.getElementById('embers'), at = null, x = null, P = [], W = 0, H = 0, last = 0, on = false, N = 95, rem = 16;
  var ox = 0, oy = 0, hotSprite = null, warmSprite = null, maskCanvas = null, maskCtx = null, maskDirty = true;
  function makeSprite(coreColor) {
    var sc = document.createElement('canvas'); sc.width = 48; sc.height = 48;
    var g = sc.getContext('2d');
    var halo = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    halo.addColorStop(0, 'rgba(255, 90, 20, 0.34)');
    halo.addColorStop(0.32, 'rgba(255, 90, 20, 0.22)');
    halo.addColorStop(1, 'rgba(255, 90, 20, 0)');
    g.fillStyle = halo; g.fillRect(0, 0, 48, 48);
    g.fillStyle = coreColor; g.beginPath(); g.arc(24, 24, 6.8, 0, 6.2832); g.fill();
    return sc;
  }
  function born(p, spread) {
    var up = Math.random(); p.life = 3.2 + Math.random() * 4.5; p.t = spread ? Math.random() * p.life : 0;
    p.x = W * at[0] + (Math.random() - .5) * rem * 5; p.y = H * at[1] + (Math.random() - .3) * rem * 2;
    p.vx = (Math.random() - .62) * rem * 2.6; p.vy = -(2.2 + up * 5.2) * rem;
    p.s = (.05 + Math.pow(Math.random(), 3) * .17) * rem; p.w = Math.random() * 6; p.f = .6 + Math.random() * 1.6; return p;
  }
  function roundRectPath(ctx, rx, ry, rw, rh, rad) {
    var r = Math.min(rad, rw / 2, rh / 2);
    ctx.beginPath(); ctx.moveTo(rx + r, ry);
    ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
    ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
    ctx.arcTo(rx, ry + rh, rx, ry, r);
    ctx.arcTo(rx, ry, rx + rw, ry, r);
    ctx.closePath();
  }
  function rebuildMask() {
    maskDirty = false;
    if (!W || !H) return;
    maskCanvas = maskCanvas || document.createElement('canvas');
    maskCanvas.width = W; maskCanvas.height = H;
    maskCtx = maskCanvas.getContext('2d');
    maskCtx.clearRect(0, 0, W, H);
    maskCtx.fillStyle = '#000';
    var els = document.querySelectorAll('.app .glass');
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      if (!r.width || !r.height) continue;
      var lx = r.left - ox, ly = r.top - oy;
      if (lx > W || ly > H || lx + r.width < 0 || ly + r.height < 0) continue;
      var rad = parseFloat(getComputedStyle(els[i]).borderTopLeftRadius) || 0;
      roundRectPath(maskCtx, lx, ly, r.width, r.height, rad);
      maskCtx.fill();
    }
  }
  function size() {
    var r = c.getBoundingClientRect();
    ox = r.left; oy = r.top;
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    c.width = W; c.height = H;
    P = []; for (var i = 0; i < N; i++) P.push(born({}, true));
    maskDirty = true;
  }
  function draw(dt) {
    if (maskDirty) rebuildMask();
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      p.t += dt; if (p.t > p.life) born(p);
      var k = p.t / p.life, a = Math.min(1, k * 7) * Math.pow(1 - k, 1.25) * (.72 + .28 * Math.sin(p.t * 9 + p.w));
      var px = p.x + p.vx * p.t + Math.sin(p.t * p.f + p.w) * rem * .7;
      var py = p.y + p.vy * p.t * (1 - k * .32);
      var g = p.s * (1 - k * .45), d = g * 7.2;
      x.globalAlpha = a;
      x.drawImage(k < .35 ? hotSprite : warmSprite, px - d / 2, py - d / 2, d, d);
    }
    if (maskCanvas) {
      x.globalCompositeOperation = 'destination-out';
      x.globalAlpha = 1;
      x.drawImage(maskCanvas, 0, 0);
    }
  }
  function want() { var v = document.body.getAttribute('data-view'); return at && !document.hidden && (v === 'training' || v === 'today'); }
  function step(now) { if (!want()) { on = false; return; } if (now - last >= 30) { draw(Math.min(.06, (now - last) / 1000)); last = now; } requestAnimationFrame(step); }
  function wake() {
    if (!want()) { c.style.display = 'none'; return; }
    c.style.display = 'block';
    if (!W) size(); else maskDirty = true;
    if (window.WP.glass.calm.matches) return draw(0);
    if (!on) { on = true; last = performance.now(); requestAnimationFrame(step); }
  }
  A.sparks = function () {
    var v = getComputedStyle(document.documentElement).getPropertyValue('--sparks').trim().split(/\s+/).map(Number); if (v.length !== 2 || !(v[0] >= 0)) return;
    at = v; x = c.getContext('2d'); hotSprite = makeSprite('#ffe2ae'); warmSprite = makeSprite('#ffa050');
    wake();
    window.addEventListener('resize', function () { W = 0; wake(); });
    document.addEventListener('visibilitychange', wake);
    new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
    if (window.WP.store && window.WP.store.on) {
      window.WP.store.on(function () { maskDirty = true; });
    }
  };
})();
