/* Full-Page Brain Galaxy — ported 1:1 from Locked In Dashboard's brain.js with:
   - Per-namespace localStorage (`lifeOS.v1:<ns>:brain`)
   - Per-namespace offline IndexedDB photo attachments (`lifeOS.v1:<ns>:brainPhotos`)
   - Full-page edge-to-edge mode + Fullscreen Galaxy (hide panel & rail) toggle
   - Strictly excluded from AI prompts & LevelUp Study cloud/snapshot payloads. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, S = WP.store, LI = WP.li;

  var BASE = (S && S.baseKey ? S.baseKey : 'lifeOS.v1');
  var BRK = BASE + ':brain';
  var PHOTO_DB = BASE + ':brainPhotos';
  var BRG = [
    ['people', 'People', '#ff8570'],
    ['business', 'Business', '#ffc857'],
    ['goals', 'Goals', '#7ddc7a'],
    ['close', 'Close to me', '#ff86bd'],
    ['health', 'Health', '#3fd6c6'],
    ['voice', 'Voice', '#b08cff'],
    ['decisions', 'Decisions', '#5fa8ff'],
    ['system', 'Guide', '#cdd6e4']
  ];
  var BRX = ['#c9e265', '#ffa765', '#7fe3ff', '#e2a8ff'];
  var SYSTEM_DOCS = [
    ['c-dash', 'How this sanctuary works',
      'One unified sanctuary combining **Locked In** and **Life OS 2027**.\n\n' +
      '- **Today**: Daily quests (2-of-7 rest days for Lift), Level & XP bar, Streak Shields, 3D WebGL body, animated Water Potion & Focus Hourglass.\n' +
      '- **Body**: Prominent interactive 3D + 2D muscle maps, set logger, cardio machine parser, 7 micronutrients, saved meals, vitals & recomp pace.\n' +
      '- **Mind**: 21 spaced-repetition lessons, Brain Mix (reaction, memory, flanker focus + sleep correlation), Arcade games, Meditation & Reading.\n' +
      '- **Money**: Dual monthly income goals, cash-in ledger, savings, bills, spending & local CSV import.\n' +
      '- **Brain**: Private notes stored separately on this device (`' + BRK + '`). Never sent to AI prompts.\n\n' +
      'Press **Fullscreen Galaxy** to explore the entire cosmos edge to edge.']
  ];

  var calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion:reduce)') : { matches: false };
  var esc = LI.esc, cap = LI.cap, brHash = LI.brHash, brClean = LI.brClean;

  /* ---------- per-namespace storage ---------- */
  function readStore() {
    var r = { p: {}, d: {}, b: {} };
    try {
      var q = JSON.parse(localStorage.getItem(BRK) || 'null');
      if (q && q.p) Object.keys(q.p).forEach(function (id) {
        var c = brClean(q.p[id]);
        if (c) r.p[id] = c;
      });
    } catch (e) {}
    return r;
  }
  var brl = readStore();
  var brs = { v: 'home', g: null, id: null };
  var brNew = null, brQ = '', brMsg = '', brUn = null, brUT = 0, panelHidden = false, brFullRail = false;
  var photoUrls = {};

  function saveStore() {
    try { localStorage.setItem(BRK, JSON.stringify(brl)); } catch (e) {}
  }
  window.addEventListener('storage', function (e) {
    if (e.key === BRK) { brl = readStore(); if (A.ui.view === 'brain') refreshUi(); }
  });

  /* ---------- per-namespace offline IndexedDB photo store ---------- */
  function openPhotoDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
      var req = indexedDB.open(PHOTO_DB, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('photos'); };
      req.onerror = function () { reject(req.error); };
      req.onsuccess = function () { resolve(req.result); };
    });
  }
  function idbPhoto(mode, fn) {
    return openPhotoDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('photos', mode);
        var req = fn(tx.objectStore('photos'));
        tx.oncomplete = function () { resolve(req ? req.result : null); db.close(); };
        tx.onerror = function () { reject(tx.error); db.close(); };
      });
    });
  }
  function loadPhotoUrl(id) {
    if (photoUrls[id]) return Promise.resolve(photoUrls[id]);
    return idbPhoto('readonly', function (st) { return st.get(id); }).then(function (blob) {
      if (!blob) return '';
      var u = URL.createObjectURL(blob);
      photoUrls[id] = u;
      return u;
    }).catch(function () { return ''; });
  }
  function savePhotoBlob(file) {
    return createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      return new Promise(function (resolve, reject) {
        c.toBlob(function (b) { if (b) resolve(b); else reject(new Error('encode')); }, 'image/jpeg', 0.85);
      });
    }).then(function (blob) {
      var id = 'ph-' + S.uid();
      return idbPhoto('readwrite', function (st) { return st.put(blob, id); }).then(function () {
        photoUrls[id] = URL.createObjectURL(blob);
        return id;
      });
    });
  }
  function dropPhotos(ids) {
    (ids || []).forEach(function (id) {
      var stillUsed = Object.keys(brl.p).some(function (k) { return (brl.p[k].ph || []).indexOf(id) >= 0; });
      if (!stillUsed) {
        if (photoUrls[id]) { URL.revokeObjectURL(photoUrls[id]); delete photoUrls[id]; }
        idbPhoto('readwrite', function (st) { return st.delete(id); }).catch(function () {});
      }
    });
  }

  /* ---------- starter seed if completely empty ---------- */
  if (!Object.keys(brl.p).length) {
    var now0 = Date.now();
    var seed = function (id, g, n, b, l) {
      brl.p[id] = { k: 'p', g: g, n: n, b: b, l: l || [], ph: [], made: now0 - Object.keys(brl.p).length * 3600000, at: now0 };
    };
    seed('s-goals', 'goals', 'This year', 'My top three outcomes and why they matter.', ['s-why']);
    seed('s-why', 'close', 'Why I am doing this', 'A note to come back to when discipline gets hard.');
    seed('s-split', 'health', 'Training split', 'Push, pull, legs — focus on beating last session by one rep or 2.5 units.', ['s-sleep']);
    seed('s-sleep', 'health', 'Sleep protocol', 'Lights dim 1 hour before bed. Track HRV & resting HR in Body.', []);
    seed('s-voice', 'voice', 'Principles', 'Short. Clear. Zero hype. Action over planning loops.', ['s-goals']);
    saveStore();
  }

  /* ---------- data accessors ---------- */
  function brName(p) { return (p.n || '').trim() || (p.b || '').trim().split('\n')[0].replace(/^#+ /, '').slice(0, 60) || 'Untitled'; }
  function brGroups() {
    var P = brl.p;
    var o = BRG.map(function (pair) {
      var ov = P['g-' + pair[0]];
      return { id: pair[0], n: (ov && ov.n.trim()) || pair[1], c: pair[2], own: 0 };
    });
    Object.keys(P).sort().forEach(function (id) {
      if (P[id].k === 'g' && !BRG.some(function (g) { return 'g-' + g[0] === id; })) {
        o.splice(-1, 0, { id: id, n: P[id].n.trim() || 'Untitled', c: P[id].c, own: 1 });
      }
    });
    if (Object.keys(P).some(function (k) { var p = P[k]; return p.k === 'p' && !o.some(function (g) { return g.id === p.g && g.id !== 'system'; }); })) {
      o.splice(-1, 0, { id: 'loose', n: 'Loose pages', c: '#aab2bf', own: 0 });
    }
    return o;
  }
  function brPages() {
    var G = {}; brGroups().forEach(function (g) { G[g.id] = 1; });
    var P = brl.p;
    var user = Object.keys(P).filter(function (id) { return P[id].k === 'p'; }).map(function (id) {
      var p = P[id];
      return Object.assign({}, p, { id: id, g: G[p.g] && p.g !== 'system' ? p.g : 'loose' });
    }).sort(function (a, b) { return a.made - b.made || (a.id < b.id ? -1 : 1); });
    var sys = SYSTEM_DOCS.map(function (x) { return { id: x[0], k: 'p', g: 'system', n: x[1], b: x[2], l: [], ph: [], ro: 1, made: 0, at: 0 }; });
    return user.concat(sys);
  }
  function brGet(id) { return brPages().filter(function (p) { return p.id === id; })[0] || null; }
  function brCur() { return brNew && brNew.id === brs.id ? brNew.p : brl.p[brs.id]; }
  function brLinks(p, all) {
    all = all || brPages();
    return all.filter(function (q) { return q.id !== p.id && ((p.l || []).indexOf(q.id) >= 0 || (q.l || []).indexOf(p.id) >= 0); });
  }
  function brFind(q) {
    var words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return brPages().filter(function (p) {
      var t = (p.n + ' ' + p.b).toLowerCase();
      return words.every(function (w) { return t.indexOf(w) >= 0; });
    });
  }
  function brMarkdown(text) {
    var inl = function (s) {
      return esc(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/(^|\s)(https:\/\/[^\s<).,;:!?]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    };
    var out = '', li = false;
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      var m = /^\s*(?:[-*]|\d+\.) +(.*)$/.exec(line);
      if (!m && li) { out += '</ul>'; li = false; }
      if (m) { if (!li) { out += '<ul>'; li = true; } out += '<li>' + inl(m[1]) + '</li>'; }
      else if (!line.trim()) return;
      else if (/^#{1,6} /.test(line)) out += '<h4>' + inl(line.replace(/^#+ /, '')) + '</h4>';
      else out += '<p>' + inl(line) + '</p>';
    });
    return out + (li ? '</ul>' : '');
  }

  function brSay(msg, undoFn, endFn) {
    clearTimeout(brUT);
    var prev = brUn;
    brUn = undoFn ? { un: undoFn, end: endFn } : null;
    brMsg = msg;
    if (prev && prev.end) prev.end();
    if (endFn) brUT = setTimeout(function () { if (brUn && brUn.end === endFn) { brUn = null; brMsg = ''; endFn(); renderStatus(); } }, 30000);
    renderStatus();
  }
  function brLeave() {
    if (brs.v === 'edit') {
      var p = brl.p[brs.id];
      if (p && !p.n.trim() && !p.b.trim() && !(p.ph && p.ph.length)) { delete brl.p[brs.id]; saveStore(); }
    }
    brNew = null;
  }

  /* ---------- WebGL Spiral Galaxy + 2D Hit/Label Canvas ---------- */
  var BRW = 2.6, TAU = 6.28319;
  var brN = new Map(), brSuns = [], brE = [], brR = [], brPts = new Map(), brSp = {}, brSurf = null;
  var brHome = { yaw: null, pitch: 0.74, roll: 0.2, up: 0.085, T: [0, 0, 0] };
  var BRO = { yaw: 0.35, pitch: 0.74, roll: 0.2, up: 0.085, D: 5, T: [0, 0, 0] };
  var brTo = Object.assign({}, brHome, { D: 5 });
  var brSky = null, brSkyCv = null, brCv = null, brCtx = null;
  var brRaf = 0, brLast = 0, brDrag = null, brHov = null, brVy = 0, brW = 0, brH = 0, brZ = 1, brFit = 0, brFo = '', brVis = true;
  var brTch = new Map(), brPin = 0, brC = [1, 0, 1, 0, 1, 0, 1, 0];

  function brClamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function brRnd(s) {
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function brRgb(c) { return [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); }
  function brArm(r, n) { return 0.4 + BRW * Math.log(r / 0.8) + n * Math.PI; }
  function brDull(c, k, w) {
    var h = brRgb(c), g = w != null ? w : (h[0] * 0.3 + h[1] * 0.59 + h[2] * 0.11);
    return h.map(function (x) { return Math.round(x + (g - x) * k); });
  }
  function brSkin() {
    if (brSurf) return brSurf;
    var H = function (a, b) { var s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); };
    var N = function (x, y) {
      var i = Math.floor(x), j = Math.floor(y);
      var f = (x - i) * (x - i) * (3 - 2 * (x - i)), g = (y - j) * (y - j) * (3 - 2 * (y - j));
      return (H(i, j) * (1 - f) + H(i + 1, j) * f) * (1 - g) + (H(i, j + 1) * (1 - f) + H(i + 1, j + 1) * f) * g;
    };
    var F = function (x, y) { return N(x, y) * 0.55 + N(x * 2.1, y * 2.1) * 0.28 + N(x * 4.3, y * 4.3) * 0.17; };
    brSurf = new Float32Array(16384);
    for (var y = 0; y < 128; y++) for (var x = 0; x < 128; x++) {
      var u = (x - 63.5) / 62, v = (y - 63.5) / 62, q = u * u + v * v;
      if (q > 1.05) continue;
      var w = u / (0.35 + Math.sqrt(Math.max(0, 1 - q)));
      brSurf[y * 128 + x] = 0.62 + 0.72 * F(w * 1.5 + F(w * 3, v * 4) * 1.1, v * 6 + 4);
    }
    return brSurf;
  }
  function brBall(c) {
    if (brSp[c]) return brSp[c];
    var h = brDull(c, 0.34), pale = brDull(c, 0.72, 232);
    var mk = function (n, f) { var v = document.createElement('canvas'); v.width = v.height = n; f(v.getContext('2d')); return v; };
    var m = function (k, t) { return 'rgba(' + h.map(function (x) { return Math.round(k > 0 ? x + (255 - x) * k : x * (1 + k)); }).join() + ',' + (t != null ? t : 1) + ')'; };
    var sk = brSkin();
    var ph = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      return mk(128, function (g) {
        var d = g.createImageData(128, 128), a = (i / 6) * Math.PI, lx = Math.sin(a), lz = Math.cos(a);
        for (var y = 0; y < 128; y++) for (var x = 0; x < 128; x++) {
          var u = (x - 63.5) / 62, v = (y - 63.5) / 62, q = u * u + v * v;
          if (q > 1.05) continue;
          var z = Math.sqrt(Math.max(0, 1 - q)), l = Math.pow(brClamp((u * lx + z * lz) * 0.78 + 0.3, 0, 1), 1.25);
          var b = sk[y * 128 + x], rim = Math.pow(1 - z, 3), sh = Math.pow(Math.max(0, u * lx * 0.75 + z * Math.max(lz, 0.25) * 0.8 - v * 0.3), 16), o = (y * 128 + x) * 4;
          for (var k = 0; k < 3; k++) d.data[o + k] = h[k] * (0.13 + 1.02 * l) * b + 255 * (0.16 * sh * l) + h[k] * rim * l * 0.45;
          d.data[o + 3] = 255 * brClamp((1.01 - Math.sqrt(q)) * 32, 0, 1);
        }
        g.putImageData(d, 0, 0);
      });
    });
    brSp[c] = {
      ph: ph,
      line: pale.join(),
      sun: mk(128, function (g) { var q = g.createRadialGradient(64, 64, 0, 64, 64, 62); q.addColorStop(0, '#fff'); q.addColorStop(0.3, m(0.9)); q.addColorStop(0.52, m(0.42, 0.92)); q.addColorStop(0.74, m(0.12, 0.42)); q.addColorStop(1, m(0, 0)); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }),
      glow: mk(128, function (g) { var q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, m(0.6, 0.6)); q.addColorStop(0.16, m(0.4, 0.2)); q.addColorStop(0.5, m(0.25, 0.04)); q.addColorStop(1, m(0, 0)); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }),
      flare: mk(256, function (g) {
        g.translate(128, 128); g.globalCompositeOperation = 'lighter';
        [[0, 126], [Math.PI / 2, 96]].forEach(function (pair) {
          g.save(); g.rotate(pair[0]); g.scale(1, 0.011);
          var q = g.createRadialGradient(0, 0, 0, 0, 0, pair[1]);
          q.addColorStop(0, m(0.7, 0.9)); q.addColorStop(0.35, m(0.2, 0.3)); q.addColorStop(1, m(0, 0));
          g.fillStyle = q; g.beginPath(); g.arc(0, 0, pair[1], 0, 7); g.fill(); g.restore();
        });
      })
    };
    return brSp[c];
  }
  function brPlace(C) {
    var n = C.length, P = [];
    [0, 1].forEach(function (s) {
      var I = C.map(function (_, i) { return i; }).filter(function (i) { return i % 2 === s; });
      var w = I.map(function (i) { return 0.75 + 0.32 * Math.sqrt(C[i]); });
      var sum = w.reduce(function (a, b) { return a + b; }, 0) - (w[0] + w[w.length - 1]) / 2 || 1;
      var at = 0;
      I.forEach(function (i, j) {
        if (j) at += (w[j - 1] + w[j]) / 2;
        var r = 0.84 * Math.pow(2.5, I.length > 1 ? at / sum : 0.4), a = brArm(r, s);
        P[i] = { pos: [Math.cos(a) * r, 0.13 * Math.sin(i * 2.4 + 0.6), Math.sin(a) * r], R: 0.17 + 0.088 * Math.sqrt(C[i]) };
      });
    });
    var k = 1.25;
    for (var i = 0; i < n; i++) for (var j = 0; j < i; j++) {
      var d = Math.hypot(P[i].pos[0] - P[j].pos[0], P[i].pos[1] - P[j].pos[1], P[i].pos[2] - P[j].pos[2]);
      k = Math.min(k, (d * 0.96) / (P[i].R + P[j].R));
    }
    P.forEach(function (p) { p.R = Math.min(0.62, p.R * k); });
    return P;
  }
  function brOrbit(m, R) {
    var rings = [], left = m, k = 0;
    while (left > 0) { var c = Math.min(left, 3 + 2 * k + (left - 3 - 2 * k === 1 ? 1 : 0)); rings.push(c); left -= c; k++; }
    var o = [];
    rings.forEach(function (c, q) {
      var r = R * (rings.length === 1 ? 0.72 : 0.46 + (0.54 * q) / (rings.length - 1));
      for (var j = 0; j < c; j++) o.push({ r: r, a: (j / c) * TAU + q * 1.1, w: 0.075 * Math.pow((R * 0.5) / r, 1.5) + 0.012 });
    });
    return o;
  }
  function brSel() { return ['page', 'edit', 'link'].indexOf(brs.v) >= 0 ? brs.id : null; }
  function brNear(id) {
    var s = new Set();
    brE.forEach(function (pair) { if (pair[0] === id) s.add(pair[1]); if (pair[1] === id) s.add(pair[0]); });
    return s;
  }
  function brF() { return Math.min(brH * 1.15, brW * 1.5); }
  function brBack(R, p) { var F = brF(); return Math.max((R * F) / (brW * 0.47), (R * F * Math.sin(Math.abs(p) + 0.12)) / (brH * 0.4)) + R * 0.28; }
  function brAim() {
    if (!brW) { brFit = 0; return; }
    brFit = 1; brZ = 1;
    var parts = brFo.split('|'), g = parts[0], id = parts[1];
    var s = brN.get('g:' + g), p = brN.get(id);
    if (!s) {
      var tall = brH > brW * 1.15, pitch = tall ? 1.02 : brHome.pitch;
      Object.assign(brTo, brHome, { T: [0, 0, 0], pitch: pitch, up: tall ? 0.03 : brHome.up, D: brBack(tall ? 1.82 : 1.98, pitch) });
      return;
    }
    var T = s.pos.slice(), R = s.R * 1.25;
    if (p) {
      var at = [p].concat(Array.from(brNear(id)).map(function (i) { return brN.get(i); }).filter(Boolean)).map(function (n) { return n.t === 'p' ? n.sun.pos : n.pos; });
      if (at.length > 1) {
        T = [0, 1, 2].map(function (i) { return at.reduce(function (a, q) { return a + q[i]; }, 0) / at.length; });
        R = Math.max.apply(null, [R].concat(at.map(function (q) { return Math.hypot(q[0] - T[0], q[2] - T[2]) + 0.3; })));
      }
    }
    brTo.T = T; brTo.up = R < 0.9 ? 0 : 0.05; brTo.pitch = R < 0.9 ? 0.6 : 0.74; brTo.roll = R < 0.9 ? 0.07 : 0.13; brTo.D = Math.max(0.95, brBack(R, brTo.pitch));
    var y = Math.atan2(-s.pos[0], s.pos[2]) + 0.25;
    brTo.yaw = y + Math.round((BRO.yaw - y) / TAU) * TAU;
  }
  function brBuild() {
    if (!brCv) return;
    var G = brGroups(), all = brPages(), keep = new Set(['you']);
    var put = function (id, o, from) {
      keep.add(id);
      var x = brN.get(id);
      brN.set(id, x ? Object.assign(x, o) : Object.assign({}, o, { id: id, cur: (calm.matches && o.pos ? o.pos : from).slice(), s: calm.matches ? 1 : 0 }));
    };
    var acc = (getComputedStyle(document.body).getPropertyValue('--li-a1').trim().match(/^#[0-9a-f]{6}$/i) || ['#fff3dc'])[0];
    put('you', { t: 'y', pos: [0, 0, 0], r: 0.088, c: acc, n: 'You' }, [0, 0, 0]);
    var Spos = brPlace(G.map(function (g) { return all.filter(function (p) { return p.g === g.id; }).length; }));
    brSuns = [];
    G.forEach(function (g, i) {
      var L = all.filter(function (p) { return p.g === g.id; }), pos = Spos[i].pos, R = Spos[i].R;
      var tl = 0.13 + 0.1 * Math.sin(i * 1.7), tz = i * 2.1;
      put('g:' + g.id, { t: 'g', g: g.id, pos: pos, R: R, r: 0.05 + Math.min(0.022, L.length * 0.003), c: g.c, n: g.n, u: [Math.cos(tz), 0, Math.sin(tz)], v: [-Math.sin(tz) * Math.cos(tl), Math.sin(tl), Math.cos(tz) * Math.cos(tl)] }, [0, 0, 0]);
      var sun = brN.get('g:' + g.id); brSuns.push(sun);
      var O = brOrbit(L.length, R);
      var ringSet = {}; O.forEach(function (o) { ringSet[o.r] = 1; }); sun.rings = Object.keys(ringSet).map(Number);
      L.forEach(function (p, j) { put(p.id, { t: 'p', g: g.id, o: O[j], sun: sun, r: L.length > 24 ? 0.022 : 0.033, c: g.c, n: brName(p) }, sun.cur); });
    });
    brE = [];
    var seen = {};
    all.forEach(function (p) {
      (p.l || []).forEach(function (l) {
        var key = [p.id, l].sort().join('|');
        if (l !== p.id && brN.get(l) && brN.get(l).t === 'p' && keep.has(l) && !seen[key]) {
          seen[key] = 1; brE.push([p.id, l]);
        }
      });
    });
    Array.from(brN.keys()).forEach(function (id) { if (!keep.has(id)) brN.delete(id); });
    var sel = brSel();
    var f = sel ? ((brGet(sel) || {}).g || '') + '|' + sel : (brs.g && brs.v !== 'home' ? brs.g + '|' : '');
    if (f !== brFo) { brFo = f; brAim(); }
    brCv.setAttribute('aria-label', 'Galaxy of your brain: ' + G.length + ' groups, ' + all.length + ' pages, ' + brE.length + ' links.');
    brKick();
  }
  function brAt(p) {
    var X = p[0] - BRO.T[0], Y = p[1] - BRO.T[1], Z = p[2] - BRO.T[2];
    var a = brC[0], b = brC[1], c = brC[2], s = brC[3], F = brC[4], oy = brC[5], m = brC[6], n = brC[7];
    var x = X * a + Z * b, z0 = Z * a - X * b, y = Y * c - z0 * s, z = Y * s + z0 * c, w = BRO.D - z;
    if (w < 0.12) return null;
    var U = F / w;
    return { x: brW / 2 + (x * m - y * n) * U, y: oy - (x * n + y * m) * U, z: z, w: w, s: U };
  }
  function brSpot(n, t) {
    if (n.t !== 'p') return n.pos;
    var a = n.o.a + (calm.matches ? 0 : t * 0.001 * n.o.w), x = Math.cos(a) * n.o.r * n.s, y = Math.sin(a) * n.o.r * n.s, s = n.sun;
    return [0, 1, 2].map(function (i) { return s.cur[i] + s.u[i] * x + s.v[i] * y; });
  }

  /* ---------- WebGL Spiral Sky Shader (with automatic 2D starfield fallback) ---------- */
  var BRV = 'attribute vec3 p;attribute vec4 c;attribute vec3 k;uniform vec4 r;uniform vec3 T;uniform vec4 v;uniform vec4 e;uniform vec2 l;varying vec4 C;varying float K;void main(){float far=step(1.5,k.y);vec3 q=p-T*(1.-far);float x=q.x*r.x+q.z*r.y,z0=q.z*r.x-q.x*r.y,y=q.y*r.z-z0*r.w,z=q.y*r.w+z0*r.z,w=mix(v.z-z,12.-z,far);float s=mix(k.x*v.w/max(w,.01),k.x,far)*e.y,a=c.a;if(k.y<.5||far>.5){a*=.74+.26*sin(e.x*(.6+fract(k.z*7.)*1.6)+k.z*40.);}a*=mix(smoothstep(.12,.7,w),1.,far);float m=1.5*e.y;if(s<m){a*=max(.18,s/m);s=m;}if(k.y>.5&&far<.5)a*=mix(.45,1.,smoothstep(1.,4.5,w));C=vec4(c.rgb,a);K=k.y;gl_PointSize=min(s,e.z);gl_Position=w<.1?vec4(2.,2.,2.,1.):vec4((x*l.x-y*l.y)*v.x,(x*l.y+y*l.x)*v.y-e.w*w,0.,w);}';
  var BRP = 'precision mediump float;varying vec4 C;varying float K;void main(){vec2 d=gl_PointCoord*2.-1.;float q=dot(d,d);if(q>1.)discard;float a=K>.5&&K<1.5?pow(1.-q,2.6):exp(-q*4.5)*(1.-q);gl_FragColor=vec4(C.rgb*C.a*a+vec3(C.a*a*a*.35)*(1.-step(.5,K)),0.);}';
  var BRD = 'precision highp float;varying vec2 u;uniform vec4 g[16];uniform vec3 h[16];float H(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float N(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(H(i),H(i+vec2(1,0)),f.x),mix(H(i+vec2(0,1)),H(i+vec2(1,1)),f.x),f.y);}float B(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*N(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}void main(){vec2 p=u*3.;vec2 w=vec2(B(p*1.7),B(p*1.7+9.))-.5;vec2 q=p+w*.34;float r=length(q)+1e-3,t=atan(q.y,q.x),a=2.*(t-.4-2.60*log(r/.8));float arm=pow(.5+.5*cos(a),3.2),two=pow(.5+.5*cos(a+3.14),6.)*.22,n=B(q*2.6+4.),f=B(q*7.+w*3.),e=B(q*19.+w*5.);float fall=exp(-r*.82)*smoothstep(2.95,1.7,r),d=(arm*1.25+two+.06)*fall*(.35+1.5*n*n*2.)*(.3+.75*f+.75*e);float lane=pow(.5+.5*cos(a+1.25),7.)*smoothstep(.22,.55,r)*smoothstep(2.6,1.2,r),dust=clamp(lane*(.25+1.1*f+.9*e)+smoothstep(.5,.75,B(q*4.3+17.))*.6*arm,0.,.93);vec3 cool=mix(vec3(.50,.60,.80),vec3(.72,.71,.74),n),c=mix(vec3(.95,.80,.60),cool,smoothstep(.2,1.25,r))*d*1.35;c+=vec3(.80,.36,.38)*pow(max(0.,f*e*3.3-.72),2.)*arm*fall*1.5;for(int i=0;i<16;i++){float z=length(p+w*.5-g[i].xy);c+=h[i]*exp(-z*z/(g[i].z*g[i].z))*(.12+.75*n*f*2.)*.055*g[i].w;}c+=vec3(1.,.84,.64)*(exp(-r*r*26.)*.30+exp(-r*4.)*.30);c*=1.-dust*vec3(.78,.86,.93);gl_FragColor=vec4(c*smoothstep(3.,2.3,length(p)),1.);}';
  var brFlatStars = null;

  function drawStarsFlat() {
    if (!brSkyCv) return;
    var W = Math.max(1, Math.round(brW)), H = Math.max(1, Math.round(brH));
    if (brSkyCv.width !== W || brSkyCv.height !== H) { brSkyCv.width = W; brSkyCv.height = H; }
    var g = brSkyCv.getContext('2d'); if (!g) return;
    if (!brFlatStars) {
      var R = brRnd(3);
      brFlatStars = [];
      for (var i = 0; i < 800; i++) {
        var r = 0.15 + 2.6 * R(), a = R() < 0.75 ? brArm(r, R() < 0.5 ? 0 : 1) + (R() - 0.5) * 0.7 : TAU * R();
        brFlatStars.push([Math.cos(a) * r, (R() - 0.5) * 0.08, Math.sin(a) * r, 0.7 + R() * 1.2, 0.25 + R() * 0.65]);
      }
    }
    g.fillStyle = '#04040a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#cfdcff';
    brFlatStars.forEach(function (s) {
      var p = brAt(s);
      if (p) { g.globalAlpha = s[4] * 0.72; g.fillRect(p.x, p.y, s[3], s[3]); }
    });
    g.globalAlpha = 1;
  }

  function makeSky(cv) {
    var gl = null;
    try { gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' }); } catch (e) {}
    if (!gl) return { draw: drawStarsFlat, ease: function () {} };
    var small = window.innerWidth < 700, TX = small ? 512 : 1024, lv = 0, dead = false, key = '';
    var sh = function (v, f) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (pair) {
        var o = gl.createShader(pair[0]); gl.shaderSource(o, pair[1]); gl.compileShader(o); gl.attachShader(p, o);
      });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('sky');
      var c = {}; return { p: p, u: function (x) { return c[x] != null ? c[x] : (c[x] = gl.getUniformLocation(p, x)); }, a: function (x) { return gl.getAttribLocation(p, x); } };
    };
    var prog, disc, quad, tex, fb, vb, buf, n = 0, far = 0, big = 0;
    try {
      prog = sh(BRV, BRP);
      disc = sh('attribute vec2 p;varying vec2 u;void main(){u=p;gl_Position=vec4(p,0.,1.);}', BRD);
      quad = sh('attribute vec2 p;varying vec2 u;uniform vec4 r;uniform vec3 T;uniform vec4 v;uniform float y,o;uniform vec2 l;void main(){u=p*.5+.5;vec3 q=vec3(p.x*3.,y,p.y*3.)-T;float x=q.x*r.x+q.z*r.y,z0=q.z*r.x-q.x*r.y,Y=q.y*r.z-z0*r.w,z=q.y*r.w+z0*r.z;gl_Position=vec4((x*l.x-Y*l.y)*v.x,(x*l.y+Y*l.x)*v.y-o*(v.z-z),0.,v.z-z);}', 'precision mediump float;varying vec2 u;uniform sampler2D s;uniform float a;void main(){gl_FragColor=vec4(texture2D(s,u).rgb*a,0.);}');
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TX, TX, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
      fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      buf = gl.createBuffer();
    } catch (e) { return { draw: drawStarsFlat, ease: function () {} }; }
    var tri = function (o) {
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      var a = o.a('p'); for (var i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    var buildStars = function () {
      var R = brRnd(7), gs = function () { return Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(TAU * R()); };
      var V = [], BRDIM = 0.42;
      var add = function (x, y, z, c, a, s, k) { k = k || 0; V.push(x, y, z, c[0] / 255, c[1] / 255, c[2] / 255, a * (k === 2 ? 0.72 : k ? BRDIM : BRDIM * 1.3), s, k, R()); };
      var hue = function () { var h = R(); return h < 0.34 ? [198, 214, 250] : h < 0.72 ? [240, 242, 248] : h < 0.93 ? [255, 236, 212] : [255, 208, 176]; };
      for (var i = 0, N0 = small ? 400 : 900; i < N0; i++) { var y = 2 * R() - 1, a = TAU * R(), r = Math.sqrt(1 - y * y), b = R(); add(Math.cos(a) * r * 9, y * 9, Math.sin(a) * r * 9, hue(), 0.25 + 0.6 * b * b, 1.1 + 2.1 * Math.pow(b, 4), 2); }
      far = V.length / 10;
      for (var i1 = 0, N1 = small ? 4500 : 12000; i1 < N1; i1++) {
        var r1; do r1 = -Math.log((1 - R()) * (1 - R()) + 1e-6) * 0.52; while (r1 > 2.9 || r1 < 0.16);
        var a1 = R() < 0.84 ? brArm(r1, R() < 0.5 ? 0 : 1) + gs() * (0.2 + 0.09 / r1) * (R() < 0.5 ? 1 : 0.5) : TAU * R();
        var b1 = R(); add(Math.cos(a1) * r1 + gs() * 0.03, gs() * (0.03 + 0.05 * Math.exp(-r1 * 2)), Math.sin(a1) * r1 + gs() * 0.03, r1 < 0.5 && R() < 0.75 ? [255, 228, 192] : hue(), 0.24 + 0.55 * b1, 0.005 + 0.013 * Math.pow(b1, 12), 0);
      }
      brSuns.forEach(function (sn) {
        var c = brRgb(sn.c);
        for (var q = 0; q < (small ? 60 : 150); q++) {
          var d = Math.abs(gs()) * sn.R * 0.62 + 0.02, yq = 2 * R() - 1, aq = TAU * R(), rq = Math.sqrt(1 - yq * yq), mq = 0.72 + 0.25 * R();
          add(sn.pos[0] + Math.cos(aq) * rq * d, sn.pos[1] + yq * d * 0.7, sn.pos[2] + Math.sin(aq) * rq * d, c.map(function (x) { return x + (255 - x) * mq; }), 0.25 + 0.5 * R(), 0.005 + 0.009 * Math.pow(R(), 7), 0);
        }
        add(sn.pos[0], sn.pos[1], sn.pos[2], brDull(sn.c, 0.6), 0.016, sn.R * 1.4, 1);
      });
      add(0, 0, 0, [255, 216, 176], 0.1, 1.5, 1);
      n = V.length / 10; big = 0;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, TX, TX); gl.disable(gl.BLEND); gl.useProgram(disc.p);
      var A4 = new Float32Array(64), C3 = new Float32Array(48);
      brSuns.slice(0, 16).forEach(function (sn, idx) { A4.set([sn.pos[0], sn.pos[2], sn.R * 1.15, 1], idx * 4); C3.set(brRgb(sn.c).map(function (x) { return x / 255; }), idx * 3); });
      for (var ii = brSuns.length; ii < 16; ii++) A4[ii * 4 + 2] = 1;
      gl.uniform4fv(disc.u('g[0]'), A4); gl.uniform3fv(disc.u('h[0]'), C3); tri(disc); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    return {
      ease: function () { lv = Math.min(3, lv + 1); },
      draw: function (t) {
        if (dead) return;
        var k = brSuns.map(function (sn) { return sn.id + sn.c; }).join();
        if (k !== key) { key = k; buildStars(); }
        var S2 = Math.min([small ? 1.5 : 2, 1.25, 1, 0.7][lv], window.devicePixelRatio || 1);
        var W = Math.max(1, Math.round(brW * S2)), H = Math.max(1, Math.round(brH * S2));
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        gl.viewport(0, 0, W, H); gl.clearColor(0.016, 0.014, 0.034, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        var a = brC[0], b = brC[1], c = brC[2], s = brC[3], F = brC[4], m = brC[6], q = brC[7];
        var cam = function (o) { gl.useProgram(o.p); gl.uniform2f(o.u('l'), m, q); gl.uniform4f(o.u('r'), a, b, c, s); gl.uniform3f(o.u('T'), BRO.T[0], BRO.T[1], BRO.T[2]); gl.uniform4f(o.u('v'), (2 * F) / brW, (2 * F) / brH, BRO.D, F); };
        var pts = function (from, count) {
          cam(prog);
          gl.uniform4f(prog.u('e'), calm.matches ? 0 : t * 0.001, S2, Math.max(brW, brH) * S2, (32 - 2 * brH * BRO.up) / brH);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          [['p', 3, 0], ['c', 4, 12], ['k', 3, 28]].forEach(function (spec) { var l = prog.a(spec[0]); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, spec[1], gl.FLOAT, false, 40, spec[2]); });
          gl.drawArrays(gl.POINTS, from, count);
        };
        pts(0, far);
        cam(quad); gl.uniform1f(quad.u('o'), (32 - 2 * brH * BRO.up) / brH); gl.bindTexture(gl.TEXTURE_2D, tex);
        var L = lv > 1 ? [0] : [-0.03, 0, 0.03];
        L.forEach(function (yv) { gl.uniform1f(quad.u('y'), yv); gl.uniform1f(quad.u('a'), ((yv ? 0.85 : 1.45) * 0.42) / L.length); tri(quad); });
        pts(far, Math.round((n - far) * [1, 0.78, 0.55, 0.35][lv]));
      }
    };
  }

  function brPaint(t, dt) {
    if (!brCv || !brCtx) return;
    var g = brCtx, S2 = Math.min(2, window.devicePixelRatio || 1), q = brCv.getBoundingClientRect();
    if (!q.width || !q.height) return;
    var sized = brW !== q.width || brH !== q.height;
    brW = q.width; brH = q.height;
    if (brCv.width !== Math.round(brW * S2) || brCv.height !== Math.round(brH * S2)) { brCv.width = Math.round(brW * S2); brCv.height = Math.round(brH * S2); }
    if (sized || !brFit) { var z = brZ; brAim(); brZ = z; }
    var still = calm.matches, ez = still ? 1 : 1 - Math.pow(0.0022, dt / 1000), ec = still ? 1 : 1 - Math.pow(0.035, dt / 1000);
    BRO.D += (brTo.D * brZ - BRO.D) * ec;
    for (var i = 0; i < 3; i++) BRO.T[i] += (brTo.T[i] - BRO.T[i]) * ec;
    if (!brDrag) {
      if (Math.abs(brVy) > 0.0002) { BRO.yaw += brVy; if (brTo.yaw != null) brTo.yaw += brVy; brVy *= 0.94; }
      if (brTo.yaw != null) BRO.yaw += (brTo.yaw + (still ? 0 : Math.sin(t / 5200) * 0.12) - BRO.yaw) * ec;
      else if (!still && !brHov) BRO.yaw += dt * 0.00004;
      BRO.pitch += (brTo.pitch - BRO.pitch) * ec;
    }
    BRO.roll += (brTo.roll - BRO.roll) * ec; BRO.up += (brTo.up - BRO.up) * ec;
    brC = [Math.cos(BRO.yaw), Math.sin(BRO.yaw), Math.cos(BRO.pitch), Math.sin(BRO.pitch), brF(), brH / 2 + 16 - brH * BRO.up, Math.cos(BRO.roll), Math.sin(BRO.roll)];
    if (brSky) brSky.draw(t);
    else if (brSkyCv) { brSky = makeSky(brSkyCv); brSky.draw(t); }

    g.setTransform(S2, 0, 0, S2, 0, 0); g.clearRect(0, 0, brW, brH); g.lineCap = g.lineJoin = 'round';
    var P = new Map(), hit = brQ.trim() ? new Set(brFind(brQ).map(function (p) { return p.id; })) : null;
    var sel = brSel(), fg = brFo.split('|')[0], hv = brHov && brN.get(brHov), lit = hv && hv.t === 'p' ? brHov : sel, near = lit ? brNear(lit) : new Set();
    brN.forEach(function (n) {
      var to = brSpot(n, t); n.s += (1 - n.s) * ez;
      for (var ii = 0; ii < 3; ii++) n.cur[ii] = n.t === 'p' && n.s > 0.98 ? to[ii] : n.cur[ii] + (to[ii] - n.cur[ii]) * ez;
      var p = brAt(n.cur); if (!p) return;
      p.n = n; p.r = Math.max(n.t === 'p' ? 4.4 : n.t === 'g' ? 7 : 12, n.r * p.s) * n.s;
      var a = 1;
      if (hit) a = n.t === 'p' ? (hit.has(n.id) ? 1 : 0.14) : 0.4;
      else if (lit) a = n.id === lit || near.has(n.id) ? 1 : n.t === 'p' ? 0.2 : n.t === 'g' ? 0.45 : 0.6;
      else if (fg && n.t !== 'y' && n.g !== fg) a = 0.34;
      p.k = a; p.fog = brClamp(1.02 - (p.w - BRO.D) * 0.17, 0.45, 1); p.a = a * p.fog;
      P.set(n.id, p);
    });
    brPts = P;
    g.globalCompositeOperation = 'lighter';
    brSuns.forEach(function (n) { var p = P.get(n.id); if (!p) return; var r = p.s * n.R * 1.5; g.globalAlpha = 0.12 * p.a; g.drawImage(brBall(n.c).glow, p.x - r, p.y - r, 2 * r, 2 * r); });
    g.globalCompositeOperation = 'source-over';
    brSuns.forEach(function (n) {
      var p = P.get(n.id); if (!p) return;
      g.strokeStyle = 'rgb(' + brBall(n.c).line + ')'; g.lineWidth = 1;
      (n.rings || []).forEach(function (R) {
        [true, false].forEach(function (back) {
          g.globalAlpha = (back ? 0.09 : 0.22) * p.a * n.s; g.beginPath(); var on = false;
          for (var ii = 0; ii <= 56; ii++) {
            var a = (ii / 56) * TAU, x = Math.cos(a) * R, y = Math.sin(a) * R;
            var o = brAt([0, 1, 2].map(function (k) { return n.cur[k] + n.u[k] * x + n.v[k] * y; }));
            if (!o || (o.z < p.z) !== back) { on = false; continue; }
            if (on) g.lineTo(o.x, o.y); else g.moveTo(o.x, o.y); on = true;
          }
          g.stroke();
        });
      });
    });
    // Pulsing link arcs
    brE.forEach(function (pair) {
      var a = pair[0], b = pair[1], A0 = P.get(a), B0 = P.get(b); if (!A0 || !B0) return;
      var hot = lit && (a === lit || b === lit), ca = brBall(A0.n.c), cb = brBall(B0.n.c);
      var p = A0.n.cur, q2 = B0.n.cur, len = Math.hypot(p[0] - q2[0], p[1] - q2[1], p[2] - q2[2]);
      var mid = [0, 1, 2].map(function (k) { return (p[k] + q2[k]) / 2; }); mid[1] += 0.05 + len * 0.21;
      var at = function (u) { var v = 1 - u; return brAt([0, 1, 2].map(function (k) { return v * v * p[k] + 2 * v * u * mid[k] + u * u * q2[k]; })); };
      var al = hot ? 0.88 : lit ? 0.04 : hit ? (hit.has(a) && hit.has(b) ? 0.55 : 0.05) : fg ? (A0.n.g === fg || B0.n.g === fg ? 0.34 : 0.05) : 0.2;
      g.beginPath(); var on = false, N = len < 0.7 ? 10 : 18;
      for (var ii = 0; ii <= N; ii++) { var o = at(ii / N); if (!o) { on = false; continue; } if (on) g.lineTo(o.x, o.y); else g.moveTo(o.x, o.y); on = true; }
      var G = g.createLinearGradient(A0.x, A0.y, B0.x + 0.01, B0.y);
      G.addColorStop(0, 'rgb(' + ca.line + ')'); G.addColorStop(1, 'rgb(' + cb.line + ')');
      g.strokeStyle = G; g.globalCompositeOperation = 'lighter'; g.globalAlpha = al; g.lineWidth = hot ? 1.6 : 1; g.stroke();
      if (!calm.matches && (hot || (!lit && !hit && al > 0.1))) {
        var hh = (parseInt(brHash(a + b).slice(0, 5), 36) % 1000) / 1000;
        var u2 = (t * (hot ? 0.00026 : 0.00007) / Math.max(0.5, len) + hh) % 1;
        var op = at(u2); if (op) { var rr = hot ? 7 : 3.5; g.globalAlpha = (hot ? 0.9 : 0.45) * Math.sin(u2 * Math.PI); g.drawImage((u2 < 0.5 ? ca : cb).glow, op.x - rr, op.y - rr, 2 * rr, 2 * rr); }
      }
      g.globalCompositeOperation = 'source-over';
    });
    // Planets & Suns
    var O = Array.from(P.values()).sort(function (a, b) { return a.z - b.z; });
    O.forEach(function (p) {
      var n = p.n, b = brBall(n.c), h2 = n.id === brHov || n.id === sel, r = p.r * (h2 ? 1.16 : 1);
      g.globalCompositeOperation = 'lighter';
      if (n.t === 'p') {
        var k = 2.6; g.globalAlpha = 0.22 * p.a * (h2 ? 2.2 : 1); g.drawImage(b.glow, p.x - r * k, p.y - r * k, 2 * r * k, 2 * r * k);
        g.globalCompositeOperation = 'source-over';
        var s = P.get(n.sun.id), dx = s ? s.x - p.x : 0, dy = s ? s.y - p.y : 0, dz = s ? (s.z - p.z) * p.s : 0, L = Math.hypot(dx, dy, dz) || 1;
        var f = brClamp(Math.round((Math.acos(brClamp((dz / L) * 0.8 + 0.2, -1, 1)) / Math.PI) * 6), 0, 3);
        g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(dy, dx)); g.globalAlpha = p.k; g.drawImage(b.ph[f], -r, -r, 2 * r, 2 * r); g.restore();
      } else {
        var k2 = n.t === 'g' ? 4.2 : 4.6, fl = r * (n.t === 'g' ? 5.4 : 7);
        g.globalAlpha = 0.85 * p.a * (h2 ? 1.25 : 1); g.drawImage(b.glow, p.x - r * k2, p.y - r * k2, 2 * r * k2, 2 * r * k2);
        g.globalAlpha = 0.42 * p.a; g.drawImage(b.flare, p.x - fl, p.y - fl, 2 * fl, 2 * fl);
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = p.k < 1 ? 0.35 + 0.65 * p.k : 1; g.drawImage(b.sun, p.x - r * 1.22, p.y - r * 1.22, 2.44 * r, 2.44 * r);
      }
      g.globalCompositeOperation = 'source-over';
      if (n.id === sel) { g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.arc(p.x, p.y, r + 6, 0, 7); g.stroke(); }
    });
    // Labels
    brR = []; var box = [];
    g.textAlign = 'center'; g.textBaseline = 'top';
    O.slice().reverse().forEach(function (p) {
      var n = p.n; brR.push(p);
      var must = n.id === sel || n.id === brHov;
      if (n.t === 'p' && !must && !near.has(n.id) && !(hit ? hit.has(n.id) : fg ? n.g === fg : brW > 640)) return;
      var z = n.t === 'y' ? 18 : n.t === 'g' ? brClamp(p.s * 0.095, 14, 20) : brClamp(p.s * 0.064, 12.5, 16);
      g.font = (n.t === 'p' ? 400 : 600) + ' ' + z + 'px Archivo, system-ui, sans-serif';
      var tx = n.n.length > 26 ? n.n.slice(0, 25) + '\u2026' : n.n, w = g.measureText(tx).width;
      if (p.x < -20 || p.x > brW + 20 || p.y < 48 || p.y > brH + 16) return;
      var x = brClamp(p.x, w / 2 + 8, brW - w / 2 - 8), y = p.y + p.r + 6;
      var B = [x - w / 2 - 4, y - 2, x + w / 2 + 4, y + z + 3];
      if (!must && box.some(function (c) { return B[0] < c[2] && B[2] > c[0] && B[1] < c[3] && B[3] > c[1]; })) return;
      box.push(B); p.box = B;
      g.globalAlpha = must || near.has(n.id) ? 1 : 0.88;
      g.shadowColor = 'rgba(2,2,6,.95)'; g.shadowBlur = 8 * S2; g.fillStyle = n.t === 'p' ? '#e4e8f0' : '#fff';
      g.fillText(tx, x, y); g.shadowBlur = 0;
    });
    g.globalAlpha = 1;
  }

  function brLoop(t) {
    brRaf = 0;
    if (A.ui.view !== 'brain' || document.hidden || !brVis || !brCv || !brCv.isConnected) return;
    var dt = Math.min(60, t - brLast || 16); brLast = t;
    brPaint(t, dt);
    if (!calm.matches || brDrag || Math.abs(brVy) > 0.0002) brRaf = requestAnimationFrame(brLoop);
  }
  function brKick() { if (!brRaf && A.ui.view === 'brain' && brCv && brCv.isConnected) brRaf = requestAnimationFrame(brLoop); }
  function brHit(e, pad) {
    if (!brCv) return null;
    var q = brCv.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top, best = null, bd = 1e9;
    brR.forEach(function (p) {
      var d = Math.hypot(p.x - x, p.y - y) - p.r;
      var inBox = p.box && x > p.box[0] && x < p.box[2] && y > p.box[1] && y < p.box[3];
      var v = inBox ? 0 : d;
      if ((inBox || d < pad) && v < bd) { bd = v; best = p; }
    });
    return best ? best.n : null;
  }

  /* ---------- UI Panel ---------- */
  var rootEl = null, panelEl = null, statusEl = null;

  function renderStatus() {
    if (!statusEl) return;
    if (!brMsg) { statusEl.hidden = true; return; }
    statusEl.hidden = false;
    statusEl.innerHTML = '<span>' + esc(brMsg) + '</span>' + (brUn ? ' <button type="button" class="btn small" id="li-brun">Undo</button>' : '');
    var btn = statusEl.querySelector('#li-brun');
    if (btn) btn.onclick = function () { var u = brUn; brUn = null; clearTimeout(brUT); brMsg = ''; if (u && u.un) u.un(); renderStatus(); };
  }

  function renderPanel() {
    if (!panelEl) return;
    var G = brGroups(), all = brPages(), g = G.filter(function (x) { return x.id === brs.g; })[0];
    var row = function (p, sub) {
      var grp = G.filter(function (x) { return x.id === p.g; })[0] || G[0];
      return '<li><button type="button" class="li-brr" data-bp="' + esc(p.id) + '"><i class="li-brd" style="--c:' + grp.c + '"></i><span><b>' + esc(brName(p)) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></button></li>';
    };
    var subOf = function (p) { return p.n.trim() ? p.b.replace(/[#*`|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) : ''; };
    var html = '';

    if (brs.v === 'find') {
      var hits = brFind(brQ);
      html = '<h3>' + (hits.length || 'No') + ' ' + (hits.length === 1 ? 'page' : 'pages') + '</h3><ul>' + hits.map(function (p) { return row(p, subOf(p)); }).join('') + '</ul>' + (hits.length ? '' : '<p class="dim">Nothing matches.</p>');
    } else if (brs.v === 'group' && g) {
      var list = all.filter(function (p) { return p.g === g.id; });
      html = '<button type="button" class="link" data-bh>\u2039 Everything</button><h3><i class="li-brd" style="--c:' + g.c + '"></i> ' + esc(g.n) + '</h3><ul>' + list.map(function (p) { return row(p, g.id === 'system' ? '' : subOf(p)); }).join('') + '</ul>' + (list.length ? '' : '<p class="dim">Nothing here yet.</p>') + (g.id === 'system' ? '' : '<div class="row-actions">' + (g.id !== 'loose' ? '<button type="button" class="btn solid small" data-ba>Add page</button><button type="button" class="btn small" data-bn>Rename</button>' : '') + (g.own && !list.length ? '<button type="button" class="btn small danger" data-bx>Remove group</button>' : '') + '</div>');
    } else if (brs.v === 'name' && g) {
      html = '<h3>Rename ' + esc(g.n) + '</h3><form id="li-brn" class="inline-add"><input id="li-brni" class="li-br-input" maxlength="40" value="' + esc(g.n) + '"><button type="submit" class="btn solid small">Save</button></form>';
    } else if (brs.v === 'page' && brGet(brs.id)) {
      var pg = brGet(brs.id), grp2 = G.filter(function (x) { return x.id === pg.g; })[0] || G[0], L = brLinks(pg, all);
      html = '<button type="button" class="link" data-bg="' + esc(grp2.id) + '">\u2039 ' + esc(grp2.n) + '</button><h3>' + esc(brName(pg)) + '</h3>' +
        (pg.ph && pg.ph.length ? '<div class="li-brs" id="li-brshots">' + pg.ph.map(function (id) { return '<figure><img data-ph="' + esc(id) + '" alt="Attached photo"></figure>'; }).join('') + '</div>' : '') +
        '<div class="li-brt">' + brMarkdown(pg.b) + '</div>' +
        (L.length ? '<p class="dim" style="font-size:.8rem">Linked to</p><div class="li-brlinks">' + L.map(function (x) { var yg = G.filter(function (y) { return y.id === x.g; })[0] || G[0]; return '<button type="button" data-bp="' + esc(x.id) + '"><i class="li-brd" style="--c:' + yg.c + '"></i>' + esc(brName(x)) + '</button>'; }).join('') + '</div>' : '') +
        (pg.ro ? '' : '<div class="row-actions"><button type="button" class="btn solid small" data-be>Edit</button><button type="button" class="btn small" data-bl>Link to</button></div>');
    } else if (brs.v === 'link' && brGet(brs.id)) {
      var lp = brGet(brs.id);
      html = '<h3>Link \u201c' + esc(brName(lp)) + '\u201d to</h3><input id="li-brlq" class="li-br-input" placeholder="Find a page"><ul id="li-brll"></ul><button type="button" class="btn solid small" data-bp="' + esc(lp.id) + '">Done</button>';
    } else if (brs.v === 'edit' && brCur()) {
      var ep = brCur();
      html = '<label class="dim" style="font-size:.8rem">Title</label><input id="li-brti" class="li-br-input" maxlength="120" value="' + esc(ep.n) + '">' +
        '<label class="dim" style="font-size:.8rem">Group</label><select id="li-brgi" class="li-br-input">' + G.filter(function (x) { return x.id !== 'system' && x.id !== 'loose'; }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === ep.g ? ' selected' : '') + '>' + esc(x.n) + '</option>'; }).join('') + '</select>' +
        '<label class="dim" style="font-size:.8rem">Notes (Markdown-lite)</label><textarea id="li-brbi" class="li-br-input" maxlength="50000">' + esc(ep.b) + '</textarea>' +
        (ep.ph && ep.ph.length ? '<div class="li-brs" id="li-brshots">' + ep.ph.map(function (id) { return '<figure><img data-ph="' + esc(id) + '" alt="Photo"><button type="button" data-by="' + esc(id) + '" aria-label="Remove photo">\u2715</button></figure>'; }).join('') + '</div>' : '') +
        '<input type="file" id="li-brfi" accept="image/*" multiple hidden>' +
        '<div class="row-actions"><button type="button" class="btn solid small" data-bd>Done</button><button type="button" class="btn small" data-bi>Add photo</button><button type="button" class="btn small danger" data-bz>Delete</button></div>';
    } else {
      brs = { v: 'home' };
      html = '<h3>Everything</h3><p class="dim" style="font-size:.86rem">Spin the galaxy, zoom in, or pick a group. A glowing arc links two related pages. Private to this device &amp; never sent to AI prompts.</p><ul>' +
        G.map(function (x) { var cnt = all.filter(function (p) { return p.g === x.id; }).length; return '<li><button type="button" class="li-brr" data-bg="' + esc(x.id) + '"><i class="li-brd" style="--c:' + x.c + '"></i><span><b>' + esc(x.n) + '</b></span><small>' + (cnt || '') + '</small></button></li>'; }).join('') +
        '</ul><form id="li-brg" class="inline-add"><input id="li-brgn" class="li-br-input" maxlength="40" placeholder="New group"><button type="submit" class="btn small">Add</button></form>';
    }

    var body = panelEl.querySelector('#li-brbody');
    if (body) body.innerHTML = html;

    // Hydrate offline IndexedDB photos
    panelEl.querySelectorAll('img[data-ph]').forEach(function (img) {
      var id = img.getAttribute('data-ph');
      loadPhotoUrl(id).then(function (u) { if (u && img.isConnected) img.src = u; });
    });
    if (brs.v === 'link') {
      var qEl = panelEl.querySelector('#li-brlq');
      var drawLinkList = function (q) {
        var cur = brGet(brs.id); if (!cur) return;
        var ul = panelEl.querySelector('#li-brll'); if (!ul) return;
        ul.innerHTML = (q.trim() ? brFind(q) : brPages()).filter(function (x) { return x.id !== cur.id && !x.ro; }).slice(0, 60).map(function (x) {
          var on = (cur.l || []).indexOf(x.id) >= 0 || (x.l || []).indexOf(cur.id) >= 0;
          var yg = G.filter(function (y) { return y.id === x.g; })[0] || G[0];
          return '<li><button type="button" class="li-brr" data-bk="' + esc(x.id) + '" aria-pressed="' + on + '"><i class="li-brd" style="--c:' + yg.c + '"></i><span><b>' + esc(brName(x)) + '</b></span></button></li>';
        }).join('') || '<li class="dim">No matching page.</li>';
      };
      drawLinkList('');
      if (qEl) qEl.oninput = function () { drawLinkList(this.value); };
    }
    var fi = panelEl.querySelector('#li-brfi');
    if (fi) fi.onchange = function () {
      var files = Array.prototype.slice.call(fi.files || []).slice(0, 6); fi.value = '';
      if (!files.length || !brCur()) return;
      Promise.all(files.map(savePhotoBlob)).then(function (ids) {
        if (brNew && brNew.id === brs.id) { brl.p[brs.id] = brNew.p; brNew = null; }
        var p = brl.p[brs.id]; if (!p) return;
        p.ph = (p.ph || []).concat(ids); p.at = Date.now(); saveStore(); renderPanel();
        brSay('Added ' + ids.length + ' photo(s) locally.');
      }).catch(function () { brSay('Could not save photo.'); });
    };
    renderStatus();
    brBuild();
  }

  function refreshUi() {
    document.body.classList.toggle('brain-full', !!brFullRail && A.ui.view === 'brain');
    if (rootEl) rootEl.classList.toggle('panel-hidden', panelHidden);
    renderPanel();
  }

  function mount(box) {
    if (!rootEl || !rootEl.isConnected) {
      rootEl = document.createElement('div');
      rootEl.className = 'li-brain';
      rootEl.innerHTML =
        '<div class="li-bmap">' +
          '<canvas id="li-brsky" aria-hidden="true"></canvas>' +
          '<canvas id="li-brc" role="img" aria-label="Brain knowledge graph"></canvas>' +
          '<div class="li-brtop">' +
            '<input id="li-brq" type="search" autocomplete="off" aria-label="Search your brain" placeholder="Search your brain\u2026">' +
            '<button type="button" class="btn solid small" id="li-bradd">+ Page</button>' +
            '<button type="button" class="btn small" id="li-brpanel">' + (panelHidden ? 'Show panel' : 'Hide panel') + '</button>' +
            '<button type="button" class="btn small" id="li-brfull">' + (brFullRail ? 'Exit Fullscreen' : 'Fullscreen Galaxy') + '</button>' +
          '</div>' +
          '<div class="li-brz"><button type="button" id="li-brzi" aria-label="Zoom in">+</button><button type="button" id="li-brzo" aria-label="Zoom out">\u2212</button></div>' +
        '</div>' +
        '<aside class="li-bread">' +
          '<p id="li-brst" class="dim" role="status" hidden></p>' +
          '<div id="li-brbody"></div>' +
        '</aside>';
      box.replaceChildren(rootEl);

      brSkyCv = rootEl.querySelector('#li-brsky');
      brCv = rootEl.querySelector('#li-brc');
      brCtx = brCv.getContext('2d');
      brSky = null;
      panelEl = rootEl.querySelector('.li-bread');
      statusEl = rootEl.querySelector('#li-brst');

      rootEl.querySelector('#li-brq').oninput = function () {
        brQ = this.value;
        brs = brQ.trim() ? { v: 'find' } : { v: 'home' };
        renderPanel();
      };
      rootEl.querySelector('#li-bradd').onclick = function () {
        var id = 'p' + S.uid(), now = Date.now();
        var g = brs.g && brs.g !== 'system' && brs.g !== 'loose' ? brs.g : 'close';
        brNew = { id: id, p: { k: 'p', g: g, n: '', b: '', l: [], ph: [], made: now, at: now } };
        brs = { v: 'edit', id: id }; panelHidden = false; refreshUi();
        var ti = panelEl.querySelector('#li-brti'); if (ti) ti.focus();
      };
      rootEl.querySelector('#li-brpanel').onclick = function () {
        panelHidden = !panelHidden; this.textContent = panelHidden ? 'Show panel' : 'Hide panel';
        rootEl.classList.toggle('panel-hidden', panelHidden); brAim(); brKick();
      };
      rootEl.querySelector('#li-brfull').onclick = function () {
        brFullRail = !brFullRail;
        if (brFullRail) panelHidden = true; else panelHidden = false;
        this.textContent = brFullRail ? 'Exit Fullscreen' : 'Fullscreen Galaxy';
        rootEl.querySelector('#li-brpanel').textContent = panelHidden ? 'Show panel' : 'Hide panel';
        document.body.classList.toggle('brain-full', brFullRail);
        rootEl.classList.toggle('panel-hidden', panelHidden);
        brAim(); brKick();
      };
      rootEl.querySelector('#li-brzi').onclick = function () { brZ = brClamp(brZ * 0.72, 0.32, 1.8); brKick(); };
      rootEl.querySelector('#li-brzo').onclick = function () { brZ = brClamp(brZ / 0.72, 0.32, 1.8); brKick(); };

      // Pointer drag/pinch/click on galaxy
      brCv.onpointerdown = function (e) {
        if (e.button) return;
        brTch.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try { brCv.setPointerCapture(e.pointerId); } catch (err) {}
        if (brTch.size === 2) {
          var pts = Array.from(brTch.values());
          brDrag = null; brPin = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1; return;
        }
        brDrag = { x: e.clientX, y: e.clientY, yaw: BRO.yaw, p: BRO.pitch, m: 0 }; brVy = 0; brKick();
      };
      brCv.onpointermove = function (e) {
        if (brTch.has(e.pointerId)) brTch.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (brPin && brTch.size === 2) {
          var pts = Array.from(brTch.values()), sp = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
          brZ = brClamp(brZ * (brPin / sp), 0.32, 1.8); brPin = sp; brKick(); return;
        }
        if (!brDrag) {
          var hit = brHit(e, 10);
          var nid = hit ? hit.id : null;
          if (nid !== brHov) { brHov = nid; brCv.style.cursor = nid ? 'pointer' : ''; brKick(); }
          return;
        }
        var ny = brDrag.yaw + (e.clientX - brDrag.x) * 0.0062;
        brVy = brClamp(ny - BRO.yaw, -0.05, 0.05);
        BRO.yaw = ny; if (brTo.yaw != null) brTo.yaw = ny;
        BRO.pitch = brTo.pitch = brClamp(brDrag.p + (e.clientY - brDrag.y) * 0.005, -0.35, 1.5);
        brDrag.m = Math.max(brDrag.m, Math.hypot(e.clientX - brDrag.x, e.clientY - brDrag.y));
        brKick();
      };
      brCv.onpointerup = brCv.onpointercancel = function (e) {
        brTch.delete(e.pointerId);
        if (brPin) { if (!brTch.size) brPin = 0; return; }
        var d = brDrag; brDrag = null; brKick();
        if (!d || e.type !== 'pointerup' || d.m >= 7) return;
        var n = brHit(e, e.pointerType === 'touch' ? 20 : 10);
        if (!n) { brs = { v: 'home' }; }
        else if (n.t === 'y') { brs = { v: 'home' }; }
        else if (n.t === 'g') { brs = { v: 'group', g: n.g }; panelHidden = false; }
        else { brs = { v: 'page', id: n.id }; panelHidden = false; }
        refreshUi();
      };
      brCv.addEventListener('wheel', function (e) {
        brZ = brClamp(brZ * Math.exp(brClamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * 0.0016), 0.32, 1.8);
        e.preventDefault(); brKick();
      }, { passive: false });

      // Panel delegation
      panelEl.oninput = function (e) {
        var k = { 'li-brti': 'n', 'li-brbi': 'b', 'li-brgi': 'g' }[e.target.id];
        if (!k || !brCur()) return;
        if (brNew && brNew.id === brs.id) { brl.p[brs.id] = brNew.p; brNew = null; }
        brl.p[brs.id][k] = e.target.value;
        brl.p[brs.id].at = Date.now();
        saveStore();
        if (k !== 'b') brBuild();
      };
      panelEl.onsubmit = function (e) {
        e.preventDefault();
        if (e.target.id === 'li-brg') {
          var n = panelEl.querySelector('#li-brgn').value.trim(); if (!n) return;
          var id = 'g' + S.uid();
          brl.p[id] = { k: 'g', n: n.slice(0, 40), c: BRX[brGroups().filter(function (x) { return x.own; }).length % BRX.length], at: Date.now() };
          saveStore(); brs = { v: 'group', g: id }; renderPanel();
        } else if (e.target.id === 'li-brn') {
          var nn = panelEl.querySelector('#li-brni').value.trim();
          var g = brGroups().filter(function (x) { return x.id === brs.g; })[0];
          if (nn && g) { brl.p[g.own ? g.id : 'g-' + g.id] = { k: 'g', n: nn.slice(0, 40), c: g.c, at: Date.now() }; saveStore(); }
          brs = { v: 'group', g: brs.g }; renderPanel();
        }
      };
      panelEl.onclick = function (e) {
        var b = e.target.closest('button'); if (!b || b.type === 'submit') return;
        var s = b.dataset, id = brs.id;
        if ('bh' in s) { brLeave(); brs = { v: 'home' }; renderPanel(); }
        else if (s.bg) { brLeave(); brs = { v: 'group', g: s.bg }; renderPanel(); }
        else if (s.bp) { brLeave(); brs = { v: 'page', id: s.bp }; renderPanel(); }
        else if ('ba' in s) { rootEl.querySelector('#li-bradd').click(); }
        else if ('bn' in s) { brs = { v: 'name', g: brs.g }; renderPanel(); }
        else if ('be' in s) { brs = { v: 'edit', id: id }; renderPanel(); }
        else if ('bl' in s) { brs = { v: 'link', id: id }; renderPanel(); }
        else if ('bd' in s) { brLeave(); brs = brl.p[id] ? { v: 'page', id: id } : { v: 'home' }; renderPanel(); }
        else if ('bi' in s) { var fi2 = panelEl.querySelector('#li-brfi'); if (fi2) fi2.click(); }
        else if (s.by) {
          var p0 = brl.p[id]; if (!p0) return;
          p0.ph = (p0.ph || []).filter(function (x) { return x !== s.by; }); saveStore(); renderPanel();
          brSay('Photo removed.', function () { p0.ph.push(s.by); saveStore(); renderPanel(); }, function () { dropPhotos([s.by]); });
        } else if (s.bk) {
          var p1 = brl.p[id], q1 = brl.p[s.bk]; if (!p1) return;
          var has = (p1.l || []).indexOf(s.bk) >= 0 || (q1 && (q1.l || []).indexOf(id) >= 0);
          if (has) {
            p1.l = (p1.l || []).filter(function (x) { return x !== s.bk; });
            if (q1) q1.l = (q1.l || []).filter(function (x) { return x !== id; });
          } else { p1.l = (p1.l || []).concat([s.bk]); }
          saveStore(); b.setAttribute('aria-pressed', String(!has)); brBuild();
        } else if ('bz' in s) {
          var old = brl.p[id]; brNew = null; if (!old) { brs = { v: 'home' }; renderPanel(); return; }
          delete brl.p[id]; saveStore(); brs = { v: 'group', g: old.g || 'close' }; renderPanel();
          brSay('Deleted \u201c' + brName(old) + '\u201d.', function () { brl.p[id] = old; saveStore(); brs = { v: 'page', id: id }; renderPanel(); }, function () { dropPhotos(old.ph); });
        } else if ('bx' in s) {
          var og = brl.p[brs.g]; delete brl.p[brs.g]; saveStore(); var gid = brs.g; brs = { v: 'home' }; renderPanel();
          brSay('Removed group.', function () { brl.p[gid] = og; saveStore(); brs = { v: 'group', g: gid }; renderPanel(); });
        }
      };

      if (window.ResizeObserver) new ResizeObserver(function () { brKick(); }).observe(brCv);
      if (window.IntersectionObserver) new IntersectionObserver(function (es) { brVis = es[es.length - 1].isIntersecting; brKick(); }).observe(brCv);
      document.addEventListener('visibilitychange', brKick);
    }
    refreshUi();
  }

  A.views.brain = {
    render: mount,
    resize: brKick,
    escape: function () {
      if (brFullRail) { brFullRail = false; panelHidden = false; document.body.classList.remove('brain-full'); refreshUi(); }
    }
  };

  WP.brain = {
    exportText: function () { return JSON.stringify({ app: 'life-os-brain', ns: S.ns || 'guest', data: brl }, null, 2); },
    getStats: function () { return { key: BRK, pages: Object.keys(brl.p).filter(function (k) { return brl.p[k].k === 'p'; }).length }; },
    addIdea: function (title, body, groupId) {
      var safeTitle = String(title || '').trim().slice(0, 120);
      var safeBody = String(body || '').trim().slice(0, 4000);
      if (!safeTitle && !safeBody) return null;
      var id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      var grp = groupId && typeof groupId === 'string' && BRG.some(function (x) { return x[0] === groupId; }) ? groupId : 'decisions';
      var now = Date.now();
      brl.p[id] = { k: 'p', g: grp, n: safeTitle || 'Mind Note', b: safeBody, l: [], ph: [], made: now, at: now };
      saveStore();
      return id;
    }
  };
})();
