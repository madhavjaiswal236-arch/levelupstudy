
/* The body: a dark figure, and the same figure lit in the look's color inside the trained muscles only.
   Drawn once, then only its light changes, so nothing jumps when a screen is redrawn. */
(function () {
  'use strict';
  var A = window.WP.app, h = A.h, T = window.WP.train, BODY = window.BODY, uid = 0;
  var PICS = { front: ['./assets/asset-09-bfde079222ea.webp', './assets/asset-10-bc6e98b41e74.webp'], back: ['./assets/asset-11-d773523608c6.webp', './assets/asset-12-e0c2b7c30148.webp'], 'front-big': ['./assets/asset-07-7452e8460527.webp', './assets/asset-13-fcf30fd92860.webp'], 'back-big': ['./assets/asset-08-3ba70f571ecb.webp', './assets/asset-14-5705cd18f207.webp'] };
  /* big: true for the two on Workout that can be pressed, 'lit' for the one on Body */
  function figure(side, lit, big, label) { return h('div.fig', { key: 'fig-' + (big === true || big === 'pair' ? side : 'one'), 'data-own': 1, 'data-fig': side + (big === true ? '-big' : big ? '-hero' : ''), 'data-lit': JSON.stringify(lit), role: 'img', 'aria-label': label }); }
  function light(el) {
    var kind = el.getAttribute('data-fig'), raw = el.getAttribute('data-lit'), side = kind.replace(/-\w+$/, ''), big = /-big$/.test(kind), lit = JSON.parse(raw), B = BODY[side], ox = side === 'back' ? 724 : 0, box = 'x="' + (36 + ox) + '" y="72" width="652" height="1298"', id, fresh = false;
    if (el._kind !== kind) {
      el._kind = kind; id = 'b' + (++uid) + '-'; fresh = true;
      el.innerHTML = '<svg viewBox="' + (36 + ox) + ' 72 652 1298" aria-hidden="true"><image href="' + PICS[kind.replace('hero', 'big')][0] + '" ' + box + '/><g class="lit">' + Object.keys(B).filter(function (m) { return T.MUSCLES[m]; }).map(function (m) { return '<clipPath id="' + id + m + '"><path d="' + B[m] + '"/></clipPath><g class="m" data-m="' + m + '"><image href="' + PICS[kind.replace('hero', 'big')][1] + '" ' + box + ' clip-path="url(#' + id + m + ')"/><path class="tint" d="' + B[m] + '"/></g>'; }).join('') + '</g>' + (big ? '<g class="hits">' + Object.keys(B).filter(function (m) { return T.MUSCLES[m]; }).map(function (m) { return '<path data-m="' + m + '" d="' + B[m] + '"><title>Add an exercise for ' + T.MUSCLES[m] + '</title></path>'; }).join('') + '</g>' : '') + '</svg>';
    }
    if (el._raw === raw && !fresh) return;
    el._raw = raw;
    Array.prototype.forEach.call(el.querySelectorAll('.m'), function (g) { var v = lit[g.getAttribute('data-m')] || 0; g.style.opacity = v; g.style.visibility = v ? '' : 'hidden'; });
  }
  A.figure = figure;
  A.lightUp = function (box) { Array.prototype.forEach.call(box.querySelectorAll('[data-fig]'), light); };
})();

