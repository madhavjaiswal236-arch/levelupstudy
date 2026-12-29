
/* Supplements: a row of real-looking pills to press on the homepage, and the shelf where they are added and changed.
   What, how much and when always comes from the person. Nothing here suggests a dose or says what anything does. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, K = WP.kit, ui = A.ui, form = null, spin = {};
  var PIC = { capsule: './assets/asset-15-f8d377ec541f.webp', gold: './assets/asset-16-5a0c1f751ae4.webp', oil: './assets/asset-17-b41a6fdfa8eb.webp', caplet: './assets/asset-18-787847e456e3.webp', orange: './assets/asset-19-0cae322e74be.webp', coated: './assets/asset-20-0aa813e2a82f.webp', beads: './assets/asset-21-2d2095371398.webp', white: './assets/asset-22-7f07b4788117.webp', powder: './assets/asset-23-cffedcad6fab.webp', shake: './assets/asset-24-e7b1144a89f8.webp', spark: './assets/asset-25-95c154570dea.webp' };
  var SAY = { capsule: 'Capsule', gold: 'Round softgel', oil: 'Long softgels', caplet: 'Long tablets', orange: 'Orange tablet', coated: 'Coated tablet', beads: 'Clear capsule', white: 'White tablets', powder: 'White powder', shake: 'Tan powder', spark: 'Orange powder' };
  function art(pic) { return h('span.part', { 'aria-hidden': 'true' }, h('img', { src: PIC[pic], alt: '', draggable: 'false' })); }
  function sorted(l) { return l.slice().sort(function (a, b) { return (a.time == null ? 2000 : a.time) - (b.time == null ? 2000 : b.time); }); }
  function due(date) { return sorted(S.get().supps.filter(function (s) { return K.suppDue(s, date); })); }
  function under(s) { return [s.dose, s.time != null ? D.fmtTime(s.time, A.profile().clock) : ''].filter(Boolean).join(', '); }

  function toggle(id, date, from) {
    var s = A.byId(S.get().supps, id), on = s && !s.log[date], u; if (!s) return;
    if (on) spin[id] = Date.now();
    u = A.change(function (x) { var y = A.byId(x.supps, id); if (on) y.log[date] = Date.now(); else delete y.log[date]; });
    if (on && from) swallow(from);
    if (u && on) { var l = due(date), left = l.filter(function (y) { return !y.log[date]; }).length; A.toast(left ? s.name + ' taken' : 'All ' + (l.length === 1 ? 'done' : l.length + ' taken'), u); }
  }
  /* the pill lifts, tips and drops away, a ring of light opens, and the check draws itself */
  function swallow(tile) {
    if (WP.glass.calm.matches || !tile.animate) return;
    var a = tile.querySelector('.part img'), i, ring, s; if (!a) return;
    a.animate([{ transform: 'none', opacity: 1, filter: 'none', easing: 'cubic-bezier(.3,0,.2,1)' }, { transform: 'translateY(-9%) scale(1.13) rotate(-9deg)', opacity: 1, filter: 'brightness(1.25)', offset: .36, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: 'translateY(34%) scale(.12) rotate(38deg)', opacity: 0, filter: 'brightness(1.9)', offset: .66 }, { transform: 'scale(.86)', opacity: 0, offset: .67, easing: 'cubic-bezier(.2,.8,.2,1)' }, { transform: 'none', opacity: 1, filter: 'none' }], { duration: 980 });
    ring = h('span.burst', { 'aria-hidden': 'true' }); for (i = 0; i < 14; i++) ring.appendChild(h('i', { style: '--a:' + (i * 360 / 14 + (i % 2) * 9) + 'deg;--l:' + (3.2 + (i * 7 % 5) * .42).toFixed(2) + 'rem' }));
    s = tile.querySelector('.part'); if (!s) return; s.parentNode.appendChild(ring); setTimeout(function () { ring.remove(); }, 1300);
  }
  function tile(s, t, over, tight) {
    var on = !!s.log[t], n = K.suppStreak(s, t);
    return h('li.pill' + (on ? '.on' : '') + (s.name.length > 14 ? '.longname' : '') + (over ? '.over' : ''), { key: s.id, 'data-supp': s.id, title: s.name.length > 14 || tight && s.dose ? s.name + (under(s) ? ', ' + under(s) : '') : null },
      h('button.pill-b', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': s.name + (under(s) ? ', ' + under(s) : ''), 'data-fk': 'sp-' + s.id, onclick: function () { toggle(s.id, t, this); } },
        art(s.pic), h('span.took', { 'aria-hidden': 'true' }, icon('check')), h('b', { text: s.name, dir: 'auto' }), h('small', { text: on ? 'Taken' + (n > 1 ? ', ' + n + ' days' : '') : tight && s.time != null ? D.fmtTime(s.time, A.profile().clock) : under(s) || 'Tap when taken', dir: 'auto' })));
  }
  /* the row on the homepage: ten places, the last one leads to the rest when there are more */
  var ROOM = 10;
  A.suppRow = function (box) {
    var t = A.today(), all = S.get().supps, l = due(t), n = l.filter(function (s) { return s.log[t]; }).length;
    A.patch(box, h('div.head', { key: 'h' }, A.cardHead('Supplements', 'supps', 'sp-go'), h('span.meta', { text: l.length ? n + ' of ' + l.length + ' taken' : all.length ? 'None today' : '' }), h('button.icon-btn.small', { type: 'button', title: 'Add one', 'aria-label': 'Add a supplement', 'data-fk': 'sp-add', onclick: function () { edit(null); } }, icon('plus'))),
      l.length ? h('ul.pills' + (l.length > 5 ? '.many' : ''), { key: 'l', 'data-sk': 'pills', onwheel: null, style: '--n:' + (l.length > 5 ? Math.min(5, Math.ceil(l.length / 2)) : Math.max(4, l.length)) }, l.map(function (s, i) { return tile(s, t, l.length > ROOM && i >= ROOM - 1, l.length > 5); }), l.length > ROOM ? h('li.pill.all', { key: 'all' }, h('button.pill-b', { type: 'button', 'data-fk': 'sp-all', 'aria-label': (l.length - ROOM + 1) + ' more, open Supplements', onclick: function () { A.go('supps'); } }, h('span.plusart', { text: '+' + (l.length - ROOM + 1) }), h('b', { text: 'more' }), h('small', { text: 'See all' }))) : null, l.length < 4 ? h('li.pill.addone', { key: 'new' }, h('button.pill-b', { type: 'button', 'data-fk': 'sp-more', onclick: function () { edit(null); } }, h('span.plusart', null, icon('plus')), h('b', { text: 'Add one' }), h('small', { text: 'Your own list' }))) : null)
        : h('ul.pills.start', { key: 's' }, ['Creatine', 'Vitamin D', 'Omega-3', 'Magnesium'].map(function (nm) { var c = K.suppOf(nm, []); return h('li.pill', { key: nm }, h('button.pill-b', { type: 'button', 'aria-label': 'Add ' + nm, onclick: function () { edit(null, c); } }, art(c.pic), h('b', { text: nm }), h('small', { text: 'Tap to add' }))); })));
    slide(box.querySelector('.pills'));
  };
  /* drag the row with a mouse too; a drag is not a tap */
  function slide(ul) {
    if (!ul || ul._slide) return; ul._slide = 1; var x0 = null, s0 = 0, moved = false;
    ul.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || e.button || ul.scrollWidth <= ul.clientWidth + 1) return; x0 = e.clientX; s0 = ul.scrollLeft; moved = false; });
    window.addEventListener('pointermove', function (e) { if (x0 == null) return; if (Math.abs(e.clientX - x0) > 5) { moved = true; ul.classList.add('drag'); } if (moved) ul.scrollLeft = s0 - (e.clientX - x0); });
    window.addEventListener('pointerup', function () { x0 = null; setTimeout(function () { ul.classList.remove('drag'); moved = false; }, 0); });
    ul.addEventListener('click', function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
  }

  /* ---- add or change one ---- */
  function edit(id, start) {
    var s = id && A.byId(S.get().supps, id), f = s ? { name: s.name, pic: s.pic, dose: s.dose, time: s.time, days: s.days.length ? s.days.slice() : [0, 1, 2, 3, 4, 5, 6] } : { name: start ? start.name : '', pic: start ? start.pic : 'capsule', dose: '', time: null, days: [0, 1, 2, 3, 4, 5, 6] }, chosen = !!(s || start);
    A.openSheet(s ? s.name : 'Add a supplement', function (box) {
      function save() {
        var nm = f.name.trim(), u, made; if (!nm) { A.toast('It needs a name'); return; }
        if (!s && S.get().supps.some(function (x) { return x.name.toLowerCase() === nm.toLowerCase(); })) { A.toast(nm + ' is already on your list'); return; }
        u = A.change(function (x) { var o = s ? A.byId(x.supps, s.id) : (made = A.newSupp(x, { name: nm })); if (!o) return; o.name = nm.slice(0, 80); o.pic = f.pic; o.dose = f.dose.trim().slice(0, 60); o.time = f.time; o.days = f.days.length === 7 ? [] : f.days.slice(); });
        A.closeSheet(); if (u) A.toast(s ? 'Saved' : nm + ' added', u);
      }
      function draw() {
        var ws = A.profile().weekStart, known = K.SUPPS.filter(function (c) { return !S.get().supps.some(function (x) { return x.name === c.name; }); });
        A.patch(box, h('div.sheet-head', { key: 'h' }, h('h2', { text: s ? 'Change ' + s.name : 'Add a supplement' }), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', 'data-fk': 'sh-x', onclick: A.leaveSheet }, icon('x'))),
          h('div.supp-edit', { key: 'e' }, h('div.supp-big', { key: 'big' + f.pic }, art(f.pic)),
            h('div.supp-form', { key: 'f' },
              h('input.field', { type: 'text', value: f.name, placeholder: 'Name', 'aria-label': 'Name', 'data-fk': 'se-name', 'data-draft': true, maxlength: 80, dir: 'auto', autocomplete: 'off', oninput: function () { f.name = this.value; if (!chosen) { var c = K.suppOf(f.name, []); if (c && c.pic !== f.pic) { f.pic = c.pic; draw(); } } }, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } } }),
              h('div.two', null, h('input.field', { type: 'text', value: f.dose, placeholder: 'Your dose, if you like', 'aria-label': 'Your dose', 'data-fk': 'se-dose', 'data-draft': true, maxlength: 60, dir: 'auto', autocomplete: 'off', oninput: function () { f.dose = this.value; } }),
                h('button.btn', { type: 'button', 'data-fk': 'se-time', text: f.time == null ? 'Any time' : D.fmtTime(f.time, A.profile().clock), 'aria-label': 'Time', onclick: function () { A.pickTime(this, { time: f.time, none: true, pick: function (v) { f.time = v; draw(); } }); } })),
              h('div.daypick', { role: 'group', 'aria-label': 'Days' }, [0, 1, 2, 3, 4, 5, 6].map(function (i) { var d = (i + ws) % 7, on = f.days.indexOf(d) >= 0; return h('button', { type: 'button', 'aria-pressed': String(on), text: D.DAY_SHORT[d].slice(0, 2), 'aria-label': D.DAY_NAMES[d], 'data-fk': 'se-d' + d, onclick: function () { if (on && f.days.length === 1) return; f.days = on ? f.days.filter(function (x) { return x !== d; }) : f.days.concat(d); draw(); } }); })))),
          h('div.picgrid', { key: 'p', role: 'group', 'aria-label': 'Picture' }, K.PICS.map(function (p) { return h('button', { type: 'button', 'aria-pressed': String(f.pic === p), title: SAY[p], 'aria-label': SAY[p], 'data-fk': 'se-p' + p, onclick: function () { f.pic = p; chosen = true; draw(); } }, art(p)); })),
          s ? null : h('div.known', { key: 'k' }, known.slice(0, 18).map(function (c) { return h('button.chip', { type: 'button', text: c.name, 'aria-pressed': String(f.name === c.name), onclick: function () { f.name = c.name; f.pic = c.pic; chosen = true; draw(); } }); })),
          h('div.sheet-foot', { key: 'z' }, s ? h('button.btn.danger', { type: 'button', text: 'Remove', onclick: function () { var u = A.change(function (x) { x.supps = x.supps.filter(function (y) { return y.id !== s.id; }); }); A.closeSheet(); A.toast(s.name + ' removed', u); } }) : null, h('span.grow'), h('button.btn.lit', { type: 'button', 'data-fk': 'se-save', text: s ? 'Save' : 'Add', onclick: save })));
      }
      draw(); if (!s && !start && !A.touched()) setTimeout(function () { var i = box.querySelector('input'); if (i) i.focus(); }, 30);
      A.askFirst({ fresh: !s, now: function () { return JSON.stringify([f.name.trim(), f.dose.trim(), f.time, f.days.slice().sort(), chosen ? f.pic : 0]); }, save: save, redraw: draw });
    }, 'supp');
  }
  A.editSupp = edit;

  /* a long word gets smaller letters instead of being cut in two */
  var pen = null;
  function fitWord(name) {
    pen = pen || document.createElement('canvas').getContext('2d'); pen.font = "600 100px 'Archivo', sans-serif";
    var w = Math.max.apply(null, name.split(/[\s-]+/).map(function (x) { return pen.measureText(x).width / 100 - x.length * .02; }));
    return w * 1.55 > 9.1 ? 'font-size:' + Math.max(.95, 9.1 / w).toFixed(2) + 'rem' : null;
  }

  /* ---- the whole shelf ---- */
  A.views.supps = {
    render: function (box) {
      var t = A.today(), d = ui.suppDay && ui.suppDay <= t ? ui.suppDay : t, all = sorted(S.get().supps), l = due(d), n = l.filter(function (s) { return s.log[d]; }).length, from = D.addDays(D.startOfWeek(t, A.profile().weekStart), -28);
      A.patch(box, h('div.pageview.suppsview', null, h('div.bar', { key: 'bar' }, h('h1.title.fadein', { text: 'Supplements' }), all.length ? h('div.bar-nav', null, h('button.icon-btn', { type: 'button', 'aria-label': 'Day before', 'data-fk': 'sd-prev', onclick: function () { ui.suppDay = D.addDays(d, -1); A.render(); } }, icon('left')), h('span', { text: D.label(d, t) + (l.length ? ', ' + n + ' of ' + l.length : '') }), h('button.icon-btn', { type: 'button', 'aria-label': 'Day after', 'data-fk': 'sd-next', disabled: d >= t, onclick: function () { ui.suppDay = D.addDays(d, 1); A.render(); } }, icon('right'))) : null, h('span.grow'), h('button.btn.lit', { type: 'button', 'data-fk': 'sv-add', onclick: function () { edit(null); } }, icon('plus'), 'Add')),
        all.length ? h('ul.shelfgrid', { key: 'g' }, all.map(function (s) {
          var on = !!s.log[d], can = K.suppDue(s, d), k = K.suppStreak(s, t);
          return h('li.bigpill.glass.lens' + (on ? '.on' : ''), { key: s.id, 'data-supp': s.id },
            h('button.pill-b', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': s.name + ' on ' + D.label(d, t), 'data-fk': 'sv-' + s.id, onclick: function () { toggle(s.id, d, this); } }, art(s.pic), h('span.took', { 'aria-hidden': 'true' }, icon('check'))),
            h('div.bp-words', null, h('b', { text: s.name, dir: 'auto', style: fitWord(s.name) }), h('span', { text: A.suppWhen(s) }), s.dose ? h('span', { text: s.dose, dir: 'auto' }) : null, h('span.dim', { text: on ? (k > 1 ? k + ' days in a row' : 'Taken') : can ? 'Tap when taken' : 'Not for this day' })),
            h('div.hist', { role: 'img', 'aria-label': 'Last five weeks' }, Array.apply(null, { length: 35 }).map(function (_, i) { var x = D.addDays(from, i); return h('i' + (x > t ? '.soon' : s.log[x] ? '.on' : K.suppDue(s, x) && x < t ? '.miss' : ''), { title: D.label(x, t) + (s.log[x] ? ', taken' : '') }); })),
            h('button.icon-btn.small', { type: 'button', 'aria-label': 'Change ' + s.name, title: 'Change', 'data-fk': 'sx-' + s.id, onclick: function () { edit(s.id); } }, icon('pencil')));
        }), h('li.addpill', { key: 'new' }, h('button', { type: 'button', 'data-fk': 'sv-more', onclick: function () { edit(null); } }, icon('plus'), h('b', { text: 'Add one' })))) : h('div.bigempty.glass.lens', { key: 'e' }, h('div.fan', { 'aria-hidden': 'true' }, ['powder', 'gold', 'capsule', 'oil', 'orange'].map(art)), h('h2', { text: 'Put your own supplements on the shelf' }), h('div.known', null, K.SUPPS.slice(0, 10).map(function (c) { return h('button.chip', { type: 'button', text: c.name, onclick: function () { edit(null, c); } }); })), h('button.link', { type: 'button', text: 'or type \u201cvitamin D every day 8am\u201d', onclick: function () { A.jumpToAsk(); A.fillSay('vitamin D every day 8am'); } }))));
    },
    reset: function () { ui.suppDay = null; }
  };
})();

