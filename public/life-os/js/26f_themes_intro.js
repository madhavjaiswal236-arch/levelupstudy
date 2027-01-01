/* Theme manager (Guts default + Ship + 5 PD + Campfire + Custom IndexedDB wallpaper),
   WebGL light-streak opening intro, and lazy asset loaders so landing stays instant. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var S = WP.store;

  var THEMES = {
    guts: { label: 'Guts', file: './assets/li/guts.jpg', credit: 'Guts, from Berserk by Kentaro Miura (local personal use only)', a1: '#eaf5ff', a2: '#4d97e6', a3: '#28527f', bg: '#070a0e', acc: '#cfe4fa', pos: '60% 56%' },
    ship: { label: 'Ship', file: './assets/li/ship.jpg', credit: 'Guts at the window, from Berserk by Kentaro Miura (local personal use only)', a1: '#f4f6f9', a2: '#8fa3ba', a3: '#4e5a69', bg: '#08090b', acc: '#e6e9ee', pos: '62% 25%' },
    twilight: { label: 'Twilight', file: './assets/li/twilight.jpg', credit: 'Twilight in the Wilderness, Frederic Edwin Church, 1860 (public domain)', a1: '#fff0e2', a2: '#e08a55', a3: '#83584a', bg: '#0d0a0c', acc: '#ffb98a', pos: '50% 45%' },
    empire: { label: 'Empire', file: './assets/li/empire.jpg', credit: 'Destruction, Thomas Cole, 1836 (public domain)', a1: '#fff3d6', a2: '#d59a4a', a3: '#7d6240', bg: '#0f0f0b', acc: '#e8c98f', pos: '75% 35%' },
    sierra: { label: 'Sierra', file: './assets/li/sierra.jpg', credit: 'Among the Sierra Nevada, Albert Bierstadt, 1868 (public domain)', a1: '#fff4dc', a2: '#d9a257', a3: '#7e6546', bg: '#0e0d0b', acc: '#f0cf95', pos: '55% 40%' },
    wave: { label: 'Wave', file: './assets/li/wave.jpg', credit: 'The Ninth Wave, Ivan Aivazovsky, 1850 (public domain)', a1: '#fff2cf', a2: '#f0a02e', a3: '#8a6a2e', bg: '#0b0f0a', acc: '#ffc65c', pos: '62% 50%' },
    vesuvius: { label: 'Vesuvius', file: './assets/li/vesuvius.jpg', credit: 'Mount Vesuvius at Midnight, Albert Bierstadt, 1868 (public domain)', a1: '#fff0e2', a2: '#e08a55', a3: '#83584a', bg: '#0d0a0c', acc: '#ffb98a', pos: '35% 35%' },
    campfire: { label: 'Campfire', file: './assets/photo-desktop.jpg', credit: 'Campfire, Jeferson Argueta (Unsplash)', a1: '#fff0dc', a2: '#ff7a2f', a3: '#8f3b16', bg: '#0a0706', acc: '#ff7a2f', pos: '50% 30%' }
  };

  /* ---------- per-namespace IndexedDB custom wallpaper ---------- */
  var DB_NAME = (S && S.baseKey ? S.baseKey : 'lifeOS.v1') + ':bg';
  var customUrl = '';
  var customMeta = null;

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('bg'); };
      req.onerror = function () { reject(req.error); };
      req.onsuccess = function () { resolve(req.result); };
    });
  }
  function idbRun(mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('bg', mode);
        var req = fn(tx.objectStore('bg'));
        tx.oncomplete = function () { resolve(req ? req.result : null); db.close(); };
        tx.onerror = function () { reject(tx.error); db.close(); };
      });
    });
  }
  function processImageFile(file) {
    if (!file || !/^image\//.test(file.type || '')) return Promise.reject(new Error('Pick a JPG, PNG or WebP image.'));
    return createImageBitmap(file).then(function (bmp) {
      var scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * scale));
      c.height = Math.max(1, Math.round(bmp.height * scale));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      return new Promise(function (resolve, reject) {
        c.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('Could not encode image.'));
        }, 'image/jpeg', 0.88);
      });
    });
  }

  function applyTheme(themeId) {
    var p = (S && S.get && S.get().profile) || {};
    var id = themeId || p.theme || 'guts';
    var photoEl = document.getElementById('photo');
    var info = THEMES[id] || THEMES.guts;
    if (id === 'custom' && customMeta && customUrl) {
      document.body.dataset.bg = 'guts';
      if (photoEl) {
        photoEl.removeAttribute('data-src');
        photoEl.style.backgroundImage = 'url("' + customUrl + '")';
        photoEl.style.backgroundPosition = '50% 45%';
        photoEl.classList.toggle('flipped', !!customMeta.flip);
        photoEl.classList.add('on');
      }
      if (window.Body && window.Body.tint) window.Body.tint('#eaf5ff', '#4d97e6', '#28527f');
      return;
    }
    var resolved = id === 'custom' ? 'guts' : id;
    document.body.dataset.bg = resolved;
    if (photoEl) {
      photoEl.classList.remove('flipped');
      photoEl.style.backgroundPosition = info.pos;
      var target = resolved === 'campfire' && window.innerWidth <= 760
        ? './assets/photo-mobile.jpg'
        : info.file;
      var curBg = photoEl.style.backgroundImage || '';
      if (photoEl.getAttribute('data-src') !== target || curBg.indexOf(target) === -1) {
        photoEl.setAttribute('data-src', target);
        var img = new Image();
        img.onload = function () {
          if (photoEl.getAttribute('data-src') === target) {
            photoEl.style.backgroundImage = 'url("' + target + '")';
            photoEl.classList.add('on');
          }
        };
        img.onerror = function () {
          photoEl.classList.add('on');
        };
        img.src = target;
      } else {
        photoEl.classList.add('on');
      }
    }
    if (window.Body && window.Body.tint) {
      window.Body.tint(info.a1, info.a2, info.a3);
    }
  }

  function loadSavedCustomBg() {
    return idbRun('readonly', function (st) { return st.get('img'); })
      .then(function (rec) {
        if (rec && rec.blob) {
          if (customUrl) URL.revokeObjectURL(customUrl);
          customUrl = URL.createObjectURL(rec.blob);
          customMeta = rec;
          var p = S && S.get && S.get().profile;
          if (p && p.theme === 'custom') applyTheme('custom');
        }
        return customMeta;
      })
      .catch(function () { return null; });
  }
  function saveCustomBg(file) {
    return processImageFile(file).then(function (blob) {
      var rec = { blob: blob, flip: false, name: String(file.name || 'image').slice(0, 80), at: Date.now() };
      return idbRun('readwrite', function (st) { return st.put(rec, 'img'); }).then(function () {
        if (customUrl) URL.revokeObjectURL(customUrl);
        customUrl = URL.createObjectURL(blob);
        customMeta = rec;
        if (S && S.change) S.change(function (s) { s.profile.theme = 'custom'; });
        applyTheme('custom');
        return rec;
      });
    });
  }
  function flipCustomBg() {
    if (!customMeta) return Promise.resolve(null);
    customMeta = { blob: customMeta.blob, flip: !customMeta.flip, name: customMeta.name, at: customMeta.at };
    return idbRun('readwrite', function (st) { return st.put(customMeta, 'img'); })
      .catch(function () { return null; })
      .then(function () { applyTheme('custom'); return customMeta; });
  }
  function removeCustomBg() {
    if (customUrl) URL.revokeObjectURL(customUrl);
    customUrl = '';
    customMeta = null;
    return idbRun('readwrite', function (st) { return st.delete('img'); })
      .catch(function () { return null; })
      .then(function () {
        var photoEl = document.getElementById('photo');
        if (photoEl) photoEl.removeAttribute('data-src');
        if (S && S.change) S.change(function (s) { if (s.profile.theme === 'custom') s.profile.theme = 'guts'; });
        applyTheme('guts');
      });
  }
  function selectTheme(id) {
    if (!THEMES[id] && id !== 'custom') id = 'guts';
    if (S && S.change) S.change(function (s) { s.profile.theme = id; });
    applyTheme(id);
  }

  /* ---------- Lazy script loaders (keep landing ultra-fast) ---------- */
  var loadedScripts = {};
  function loadScript(src) {
    if (loadedScripts[src]) return loadedScripts[src];
    loadedScripts[src] = new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      el.src = src;
      el.async = true;
      el.onload = function () { resolve(true); };
      el.onerror = function (e) { delete loadedScripts[src]; reject(e); };
      document.head.appendChild(el);
    });
    return loadedScripts[src];
  }
  var lazy = {
    loadWidgets: function () { return window.W ? Promise.resolve(true) : loadScript('./assets/li/widgets2.js'); },
    loadBody3d: function () {
      return openingReady.then(function () {
        return loadScript('./assets/li/body.js').then(function () {
          var t = THEMES[(S && S.get && S.get().profile && S.get().profile.theme) || 'guts'] || THEMES.guts;
          if (window.Body && window.Body.tint) window.Body.tint(t.a1, t.a2, t.a3);
          return window.BODY3D ? true : loadScript('./assets/li/figure.js');
        });
      });
    },
    loadLearn: function () { return window.LESSONS ? Promise.resolve(true) : loadScript('./assets/li/learn.js'); },
    loadGames: function () { return window.GAMES ? Promise.resolve(true) : loadScript('./assets/li/games.js'); }
  };

  /* ---------- WebGL Light-Streak Opening Intro (from Locked In intro.js) ---------- */
  var resolveOpening;
  var openingReady = new Promise(function (r) { resolveOpening = r; });
  var inRaf = 0;
  var inCtx = null;

  function inEase(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function inRnd(n) { var x = Math.sin(n * 91.7 + 3.1) * 47453.5; return x - Math.floor(x); }
  function inHex(h) {
    h = String(h || '#070a0e').replace('#', '');
    if (h.length !== 6) h = '070a0e';
    return [0, 2, 4].map(function (k) { return parseInt(h.slice(k, k + 2), 16) / 255; });
  }
  var INC = ['ff2d46', 'ff5a1f', 'ff9f0a', 'ffd60a', 'a6e22e', '24c95a', '00c2a8', '12c4ff', '1a7bff', '3b46ff', '7a3cff', 'b832ff', 'ff2fb3', 'ff6f91'].map(inHex);

  function ensureCanvas() {
    var cv = document.getElementById('li-intro');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = 'li-intro';
      cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv);
    }
    return cv;
  }
  function buildGl(cv) {
    if (inCtx && !inCtx.g.isContextLost()) return inCtx;
    var g = null;
    try { g = cv.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: false }); } catch (e) {}
    if (!g) return null;
    function prog(v, f, attrs) {
      var P = g.createProgram();
      [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]].forEach(function (pair) {
        var sh = g.createShader(pair[0]);
        g.shaderSource(sh, pair[1]);
        g.compileShader(sh);
        g.attachShader(P, sh);
      });
      attrs.forEach(function (n, i) { g.bindAttribLocation(P, i, n); });
      g.linkProgram(P);
      if (!g.getProgramParameter(P, g.LINK_STATUS)) return null;
      var u = {};
      for (var i = g.getProgramParameter(P, g.ACTIVE_UNIFORMS); i--;) {
        var nm = g.getActiveUniform(P, i).name;
        u[nm] = g.getUniformLocation(P, nm);
      }
      return { P: P, u: u, b: g.createBuffer(), k: 1, n: 0 };
    }
    var room = prog(
      'attribute vec4 c;void main(){gl_Position=vec4(c.xy,0.,1.);}',
      'precision highp float;uniform vec3 dark,lit;uniform vec2 size;uniform float glow,hole;void main(){vec2 p=(gl_FragCoord.xy-size*.5)/max(size.x,size.y);float r=dot(p,p),a=1./(1.+r*300.),b=a*a,q=sqrt(r),e=hole>0.?smoothstep(hole-.3,hole+.02,q):1.,rim=hole>0.?e*(1.-e)*2.2*(1.-hole):0.;gl_FragColor=vec4((dark+mix(lit,vec3(1.),b*b*b)*(b*b*.95+.2/(1.+r*34.))*glow)*e+lit*rim*.5,e);}',
      ['c']
    );
    var bars = prog(
      'attribute vec4 c;attribute vec4 b;attribute vec4 d;uniform float go,roll,wide;uniform vec2 fit;varying vec3 col;varying float far;varying vec2 at;void main(){float a=b.x+roll,z=mod(floor(d.x/64.)-go,150.)-34.+c.z*mod(d.x,64.);vec2 p=vec2(cos(a),sin(a))*b.y+vec2(-sin(a),cos(a))*c.x*b.z;col=d.yzw;at=c.xz;far=z;gl_Position=vec4(p*fit*wide,z*1.002-.2,z);}',
      'precision highp float;varying vec3 col;varying float far;varying vec2 at;uniform float lum;void main(){float x=abs(at.x)*2.,body=1.-x*x,hot=max(0.,1.-x*2.4),e=1./(1.+max(far,0.)*.011),l=lum*e*e*smoothstep(.2,4.,far)*smoothstep(0.,.1,at.y)*(1.-smoothstep(.25,1.,at.y));vec3 k=(col*body*1.15+hot*hot*.55)*l;k=min(k,1.);gl_FragColor=vec4(k,max(k.r,max(k.g,k.b)));}',
      ['c', 'b', 'd']
    );
    if (!room || !bars) return null;
    function fill(o, arr, k) {
      g.bindBuffer(g.ARRAY_BUFFER, o.b);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array(arr), g.STATIC_DRAW);
      o.k = k; o.n = arr.length / k / 4;
    }
    fill(room, [-1, -1, 0, 0, 1, -1, 0, 0, -1, 1, 0, 0, 1, 1, 0, 0], 1);
    var V = [];
    for (var i = 0; i < 1100; i++) {
      var R = function (n) { return inRnd(i * 7 + n); };
      var r = 1.5 + Math.pow(R(1), 1.5) * 9;
      var w = (0.03 + Math.pow(R(2), 3) * 0.3) * (1 + r * 0.12);
      var at = ((R(5) * 150) | 0) * 64 + 10 + R(4) * 30;
      var col = INC[(R(3) * INC.length) | 0];
      [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]].forEach(function (f) {
        V.push(f[0], 0, f[1], 0, R(0) * 6.2832, r, w, 0, at, col[0], col[1], col[2]);
      });
    }
    fill(bars, V, 3);
    function use(o, U) {
      g.useProgram(o.P);
      g.bindBuffer(g.ARRAY_BUFFER, o.b);
      for (var i = 0; i < 3; i++) {
        if (i < o.k) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, 4, g.FLOAT, false, o.k * 16, i * 16); }
        else g.disableVertexAttribArray(i);
      }
      Object.keys(U).forEach(function (nm) {
        if (o.u[nm]) {
          var v = Array.isArray(U[nm]) ? U[nm] : [U[nm]];
          g['uniform' + v.length + 'fv'](o.u[nm], v);
        }
      });
    }
    inCtx = { g: g, room: room, bars: bars, use: use };
    return inCtx;
  }

  function playOpening() {
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) {
      resolveOpening(true);
      return Promise.resolve(false);
    }
    cancelAnimationFrame(inRaf);
    var cv = ensureCanvas();
    var root = document.documentElement;
    var w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    var T = buildGl(cv);
    if (!T) {
      root.classList.remove('li-inn', 'li-inpush');
      resolveOpening(true);
      return Promise.resolve(false);
    }
    var g = T.g, m = Math.max(w, h), fit = [m / w, m / h];
    var th = THEMES[(S && S.get && S.get().profile && S.get().profile.theme) || 'guts'] || THEMES.guts;
    var R = { size: [cv.width, cv.height], dark: inHex(th.bg), lit: inHex(th.acc) };
    g.viewport(0, 0, cv.width, cv.height);
    g.disable(g.DEPTH_TEST);
    g.enable(g.BLEND);
    root.classList.remove('li-inpush');
    root.classList.add('li-inn');
    cv.style.opacity = '1';

    var gone = false, t0 = null, left = 0, last = 0, slow = 0;
    var THROUGH = 620, CLEAR = 1040, PILE = 1520;
    return new Promise(function (done) {
      function finish() {
        if (gone) return;
        gone = true;
        cancelAnimationFrame(inRaf);
        root.classList.remove('li-inn');
        cv.width = cv.height = 1;
        cv.style.opacity = '';
        window.removeEventListener('pointerdown', skip, true);
        window.removeEventListener('keydown', skip, true);
        resolveOpening(true);
        setTimeout(function () { root.classList.remove('li-inpush'); }, 900);
        done(true);
      }
      function skip(e) {
        if (e.type === 'keydown' && /^(Shift|Control|Alt|Meta|Tab)$/.test(e.key)) return;
        if (!left) left = performance.now();
      }
      window.addEventListener('pointerdown', skip, true);
      window.addEventListener('keydown', skip, true);

      function frame(now) {
        if (gone) return;
        if (g.isContextLost()) return finish();
        if (t0 == null) t0 = now;
        var t = Math.max(0, now - t0), s = t / 1000, off = left ? Math.max(0, now - left) / 260 : 0;
        if (t >= THROUGH) root.classList.add('li-inpush');
        if (t >= PILE || off >= 1) return finish();
        cv.style.opacity = left ? String(1 - inEase(off)) : '1';
        if (last && now - last > 48 && ++slow >= 3 && cv.width > w * 0.55) {
          slow = 0;
          var q = Math.max(0.5, (cv.width / w) * 0.65);
          cv.width = Math.round(w * q); cv.height = Math.round(h * q);
          R.size = [cv.width, cv.height];
          g.viewport(0, 0, cv.width, cv.height);
        }
        last = now;
        g.clear(g.COLOR_BUFFER_BIT);
        if (t < CLEAR) {
          var x = (t - THROUGH) / (CLEAR - THROUGH);
          R.glow = inEase(t / 240) * (1 + 1.2 * inEase((t - 240) / 480));
          R.hole = x > 0 ? x * x * 1.06 + 0.001 : 0;
          g.blendFunc(g.ONE, g.ZERO);
          T.use(T.room, R);
          g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
          g.blendFuncSeparate(g.ONE, g.ONE_MINUS_SRC_COLOR, g.ONE, g.ONE_MINUS_SRC_ALPHA);
          T.use(T.bars, { fit: fit, go: 34 * s + 58 * s * s * s, roll: 0.16 * s * s, wide: 1.2 - 0.4 * inEase(t / 980), lum: inEase(t / 170) * (1 - inEase((x - 0.24) / 0.76)) });
          g.drawArrays(g.TRIANGLES, 0, T.bars.n);
        }
        inRaf = requestAnimationFrame(frame);
      }
      inRaf = requestAnimationFrame(frame);
    });
  }

  function init() {
    applyTheme();
    loadSavedCustomBg();
    var p = (S && S.get && S.get().profile) || {};
    var qs = new URLSearchParams(window.location.search);
    var forceIntro = qs.get('intro') === '1';
    var seenKey = (S && S.baseKey ? S.baseKey : 'lifeOS.v1') + '.introSeen';
    var already = false;
    try { already = sessionStorage.getItem(seenKey) === '1'; } catch (e) {}
    if ((forceIntro || !already) && p.openingOnLaunch !== false) {
      try { sessionStorage.setItem(seenKey, '1'); } catch (e) {}
      playOpening();
    } else {
      resolveOpening(true);
    }
  }

  WP.themes = {
    LIST: THEMES,
    apply: applyTheme,
    select: selectTheme,
    getCustom: function () { return customMeta ? { name: customMeta.name, flip: !!customMeta.flip, url: customUrl } : null; },
    uploadCustom: saveCustomBg,
    flipCustom: flipCustomBg,
    removeCustom: removeCustomBg,
    loadCustom: loadSavedCustomBg,
    init: init
  };
  WP.opening = { play: playOpening, ready: openingReady, markReady: function () { resolveOpening(true); } };
  WP.lazy = lazy;
})();
