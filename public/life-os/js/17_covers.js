
/* A cover and a spine for any book, drawn from its title: eight layouts and eight sets of ink. Nothing is ever downloaded. */
(function () {
  'use strict';
  var A = window.WP.app, h = A.h;
  /* paper, letters, first ink, second ink */
  var INK = [['#c23f17', '#f8e9d2', '#3a160a', '#f6b04d'], ['#eee0c6', '#1f1510', '#d4461a', '#e8a13a'], ['#33292a', '#f5e6cf', '#ff7430', '#b9927a'], ['#e79d2c', '#25130a', '#ad310f', '#f9e6ba'], ['#7d211a', '#f4dec3', '#f08038', '#d3ad76'], ['#50573a', '#f3ead2', '#eda73e', '#a9b183'], ['#2c4654', '#f0e5d1', '#f17c2d', '#8db0b9'], ['#d5bd97', '#2a1a10', '#8f3015', '#5b6040']];
  function hash(s) { var n = 7, i; s = String(s).toLowerCase(); for (i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0; return n; }
  function look(b) { return b.look != null ? b.look % 64 : hash(b.title) % 64; }
  function rnd(seed) { var a = seed || 1; return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
  /* pictures are 200 by 300. Every shape stays between 20 and 180 across and 120 and 250 down, so the cover's own color
     makes the outline on all four sides, the title has the top and the author has the bottom to themselves */
  function box(x, y, w, h, f, r) { return '<rect x="' + (+x).toFixed(1) + '" y="' + (+y).toFixed(1) + '" width="' + (+w).toFixed(1) + '" height="' + (+h).toFixed(1) + '"' + (r ? ' rx="' + r + '"' : '') + ' fill="' + f + '"/>'; }
  var ART = [
    /* a sun going down */
    function (c, r) { var y = 186, s = '<circle cx="100" cy="' + y + '" r="62" fill="' + c[3] + '"/>', i, t = y - 2 - r() * 10; for (i = 0; i < 6; i++) { s += box(30, t, 140, 2.4 + i * 1.3, c[0]); t += 13 - i * .3; } return s; },
    /* arches */
    function (c) { var s = '', k = [c[2], c[0], c[3], c[0], c[1]], w = [80, 62, 53, 35, 26], i; for (i = 0; i < 5; i++) s += '<path d="M' + (100 - w[i]) + ' 248v-46a' + w[i] + ' ' + w[i] + ' 0 0 1 ' + 2 * w[i] + ' 0v46z" fill="' + k[i] + '"/>'; return s; },
    /* leaning strokes */
    function (c, r) { var s = '', w = [], i, x = 20, sum = 0; for (i = 0; i < 5; i++) { w[i] = 9 + r() * 14; sum += w[i]; } for (i = 0; i < 5; i++) { var d = w[i] / sum * 68; s += '<path d="M' + x.toFixed(1) + ' 248l64-124h' + d.toFixed(1) + 'l-64 124z" fill="' + [c[2], c[3], c[1]][i % 3] + '"/>'; x += d + 7; } return s; },
    /* quarter circles */
    function (c, r) { var s = '', i, j, k = [c[2], c[3], c[1], c[2]]; for (j = 0; j < 3; j++) for (i = 0; i < 4; i++) { var x = 20 + i * 40, y = 126 + j * 40, t = Math.floor(r() * 4), f = k[Math.floor(r() * 4)]; s += r() < .22 ? '<circle cx="' + (x + 20) + '" cy="' + (y + 20) + '" r="20" fill="' + f + '"/>' : '<path transform="translate(' + x + ' ' + y + ') rotate(' + t * 90 + ' 20 20)" d="M0 0h40a40 40 0 0 1-40 40z" fill="' + f + '"/>'; } return s; },
    /* the first letter, large */
    function (c, r, b) { var l = (/[a-z0-9\u00c0-\u024f]/i.exec(b.title.replace(/^(?:the|a|an)\s+/i, '')) || ['?'])[0].toUpperCase(); return '<text x="100" y="246" text-anchor="middle" font-family="Newsreader, Georgia, serif" font-size="' + (/[MW]/.test(l) ? 158 : 186) + '" font-weight="500" fill="' + c[2] + '">' + l + '</text>'; },
    /* small blocks that pile up: one more each day */
    function (c) { var s = '', n = [1, 2, 2, 3, 5, 7, 10], i, j; for (i = 0; i < 7; i++) for (j = 0; j < n[i]; j++) s += box(20 + i * 23.4, 238 - j * 12.6, 19.6, 9.8, i === 6 || j === n[i] - 1 ? c[2] : c[1], 1.4); return s; },
    /* water lines */
    function (c, r) { var s = '', i, x, a = 5 + r() * 4, f = .03 + r() * .02; for (i = 0; i < 8; i++) { var d = ''; for (x = 23; x <= 177; x += 7) d += (d ? 'L' : 'M') + x + ' ' + (134 + i * 14.6 + Math.sin(x * f + i * .5) * a).toFixed(1); s += '<path d="' + d + '" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="' + (i % 3 === 1 ? c[3] : c[2]) + '" stroke-width="' + (i % 3 === 1 ? 7.5 : 4.6) + '"/>'; } return s; },
    /* a frame and a star */
    function (c) { var s = '<rect x="17" y="12" width="166" height="276" rx="1.5" fill="none" stroke="' + c[3] + '" stroke-width="1.8"/><rect x="22" y="17" width="156" height="266" rx="1" fill="none" stroke="' + c[3] + '" stroke-width=".8"/>', i; for (i = 0; i < 24; i++) s += '<path d="M100 197L' + (100 + Math.cos(i * Math.PI / 12) * (i % 2 ? 24 : 36)).toFixed(1) + ' ' + (197 + Math.sin(i * Math.PI / 12) * (i % 2 ? 24 : 36)).toFixed(1) + '" stroke="' + c[2] + '" stroke-width="2.6" stroke-linecap="round"/>'; return s + '<circle cx="100" cy="197" r="13" fill="' + c[0] + '"/><circle cx="100" cy="197" r="9" fill="' + c[3] + '"/>'; }
  ];
  /* the biggest letters that still fit the longest word and the number of lines */
  function letters(t) { var long = t.split(/\s+/).reduce(function (m, w) { return Math.max(m, w.length); }, 1); return Math.max(6.6, Math.min(24, 140 / Math.max(long, 4), 80 / Math.sqrt(t.length + 2))).toFixed(1); }
  function short(t) { var x = t.split(/:\s/)[0]; return x.length > 70 ? x.slice(0, 67).trim() + '\u2026' : x; }
  function cover(b, attrs) {
    var n = look(b), k = n % 8, c = INK[(n >> 3) % 8], art = h('div.cv-art', { 'data-own': 1, 'aria-hidden': 'true' }), t = short(b.title), key = n + b.title;
    art.innerHTML = '<svg viewBox="-6 0 200 300" preserveAspectRatio="xMidYMid slice">' + ART[k](c, rnd(hash(b.title) + n), b) + '</svg>'; art._raw = key;
    return h('div.cover.cv' + k, Object.assign({ key: 'cv' + key, style: '--cp:' + c[0] + ';--ci:' + c[1] + ';--c2:' + c[2] + ';--c3:' + c[3] }, attrs || {}), art, h('b', { text: t, dir: 'auto', style: 'font-size:' + (letters(t) * (k === 7 ? .8 : 1)).toFixed(1) + 'cqw' }), b.author ? h('i', { text: b.author, dir: 'auto' }) : null);
  }
  function spine(b) {
    var n = look(b), c = INK[(n >> 3) % 8], r = rnd(hash(b.title));
    return { style: '--cp:' + c[0] + ';--ci:' + c[1] + ';--c2:' + c[2] + ';--c3:' + c[3] + ';--sw:' + (2.3 + Math.min(1.7, (b.pages || 260) / 330)).toFixed(2) + 'rem;--sh:' + (84 + r() * 16).toFixed(0) + '%', kind: n % 4 };
  }
  /* a whole book: two boards, the pages between them, a round back and the shadow it throws. Thicker with more pages */
  function book(b, cls, attrs) {
    var c = INK[(look(b) >> 3) % 8], t = Math.max(11, Math.min(23, 8.5 + (b.pages || 260) / 40)).toFixed(1);
    return h('div.book3' + (cls ? '.' + cls : ''), Object.assign({ 'data-bk': b.id || null }, attrs || {}), h('div.bk-in', { style: '--t:' + t + 'cqw;--cp:' + c[0] },
      ['shade', 'back', 'foot', 'round', 'side'].map(function (k) { return h('i.bk-' + k, { 'aria-hidden': 'true' }); }), cover(b), h('i.bk-lip', { 'aria-hidden': 'true' }), h('i.bk-edge', { 'aria-hidden': 'true' })));
  }
  A.cover = cover; A.spine = spine; A.book3 = book; A.coverLook = look;
})();

