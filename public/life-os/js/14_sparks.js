
/* Sparks that rise from the fire in the photo. Only for a look that asks for them (--sparks: x y of the fire, in parts
   of the canvas), only on the screens that show the photo, and still when the computer asks for less motion. */
(function () {
  'use strict';
  var A = window.WP.app, c = document.getElementById('embers'), at = null, x = null, P = [], W = 0, H = 0, last = 0, on = false, N = 95, rem = 16;
  function born(p, spread) {
    var up = Math.random(); p.life = 3.2 + Math.random() * 4.5; p.t = spread ? Math.random() * p.life : 0; p.x = W * at[0] + (Math.random() - .5) * rem * 5; p.y = H * at[1] + (Math.random() - .3) * rem * 2;
    p.vx = (Math.random() - .62) * rem * 2.6; p.vy = -(2.2 + up * 5.2) * rem; p.s = (.05 + Math.pow(Math.random(), 3) * .17) * rem; p.w = Math.random() * 6; p.f = .6 + Math.random() * 1.6; return p;
  }
  function size() { var r = c.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1); W = Math.round(r.width * k); H = Math.round(r.height * k); rem = k * parseFloat(getComputedStyle(document.documentElement).fontSize); c.width = W; c.height = H; P = []; for (var i = 0; i < N; i++) P.push(born({}, true)); }
  function draw(dt) {
    x.clearRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
    P.forEach(function (p) {
      p.t += dt; if (p.t > p.life) born(p); var k = p.t / p.life, a = Math.min(1, k * 7) * Math.pow(1 - k, 1.25) * (.72 + .28 * Math.sin(p.t * 9 + p.w)), px = p.x + p.vx * p.t + Math.sin(p.t * p.f + p.w) * rem * .7, py = p.y + p.vy * p.t * (1 - k * .32), g = p.s * (1 - k * .45);
      x.globalAlpha = a * .26; x.fillStyle = '#ff5a14'; x.beginPath(); x.arc(px, py, g * 3.4, 0, 7); x.fill();
      x.globalAlpha = a; x.fillStyle = k < .35 ? '#ffe2ae' : '#ffa050'; x.beginPath(); x.arc(px, py, g, 0, 7); x.fill();
    });
  }
  function want() { var v = document.body.getAttribute('data-view'); return at && !document.hidden && (v === 'training' || v === 'today'); }
  function step(now) { if (!want()) { on = false; return; } if (now - last >= 30) { draw(Math.min(.06, (now - last) / 1000)); last = now; } requestAnimationFrame(step); }
  function wake() { if (!want()) return; if (!W) size(); if (window.WP.glass.calm.matches) return draw(0); if (!on) { on = true; last = performance.now(); requestAnimationFrame(step); } }
  A.sparks = function () {
    var v = getComputedStyle(document.documentElement).getPropertyValue('--sparks').trim().split(/\s+/).map(Number); if (v.length !== 2 || !(v[0] >= 0)) return;
    at = v; x = c.getContext('2d'); c.style.display = 'block'; wake();
    window.addEventListener('resize', function () { W = 0; wake(); }); document.addEventListener('visibilitychange', wake); new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  };
})();

