
/* Training, the homepage: the body with today's muscles lit, today's workout, the week and the streak, food, and one
   line that shows progress. Everything is worked out from what was logged. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, T = WP.train, F = WP.fuel, ui = A.ui;
  var el = {}, turned = null, first = true, areaN = 0;
  function many(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function units() { var p = A.profile(); return { unit: p.weight, dist: p.dist }; }
  function big(n) { return Math.round(n).toLocaleString('en-US'); }
  function setProfile(k, v, said) { var u = A.change(function (s) { s.profile[k] = v; }); if (u && said) A.toast(said, u); }
  function foodText(f) { return [f.cal != null ? big(f.cal) + ' cal' : '', f.pro != null ? T.num(f.pro) + ' g protein' : ''].filter(Boolean).join(', '); }
  function pace(sec) { return T.time(Math.round(sec)); }
  A.foodText = foodText; A.pace = pace;

  /* a number that can be set or cleared where it stands */
  function aim(k, key, show) {
    var p = A.profile(), lo = k === 'cal' ? 500 : 10, hi = k === 'cal' ? 10000 : 600;
    return A.edit({ key: key, text: p[k] ? big(p[k]) : 'Set a target', show: show, value: p[k] || '', label: k === 'cal' ? 'Calories to aim for' : 'Protein to aim for', kind: 'num', max: 7, title: 'Change the target', save: function (v) {
      var n = Math.round(+v.replace(/[^\d.]/g, '')); if (v && !(n >= lo && n <= hi)) return 'Pick a number between ' + lo + ' and ' + big(hi) + '.';
      setProfile(k, v ? n : null, v ? 'Target is ' + big(n) + (k === 'cal' ? ' calories' : ' g protein') : 'Target removed');
    } });
  }
  A.editAim = aim;

  /* ---- drawings ---- */
  /* calories outside, protein inside */
  function rings(cal, pro) {
    function c(r, cls, f) { return '<circle class="t" cx="60" cy="60" r="' + r + '"/>' + (f > 0 ? '<circle class="' + cls + '" cx="60" cy="60" r="' + r + '" pathLength="100" stroke-dasharray="' + (Math.min(1, f) * 100).toFixed(1) + ' 101" transform="rotate(-90 60 60)"/>' : ''); }
    return '<svg viewBox="0 0 120 120" aria-hidden="true">' + c(53, 'a', cal) + c(40, 'b', pro) + '</svg>';
  }
  A.rings = rings;
  /* pts: [{ x: 0..1, y: 0..1, tip }]. The last one is marked. */
  function chart(pts, label) {
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + (p.x * 1000).toFixed(1) + ' ' + ((1 - p.y) * 300).toFixed(1); }).join(''), z = pts[pts.length - 1];
    var box = h('div.chart', { key: 'chart', 'data-own': 1, role: 'img', 'aria-label': label });
    var gid = 'ar' + (++areaN);
    box.innerHTML = '<svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop class="a0" offset="0"/><stop class="a1" offset="1"/></linearGradient></defs><path class="area" fill="url(#' + gid + ')" d="' + d + 'L' + (z.x * 1000).toFixed(1) + ' 300L' + (pts[0].x * 1000).toFixed(1) + ' 300Z"/><path class="ln" pathLength="100" d="' + d + '"/></svg>' + pts.map(function (p, i) { return '<i' + (i === pts.length - 1 ? ' class="end"' : '') + ' style="left:' + (p.x * 100).toFixed(2) + '%;top:' + ((1 - p.y) * 100).toFixed(2) + '%"></i>'; }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('i'), function (n, i) { n.title = pts[i].tip; });
    return box;
  }
  function plot(list, value, tip, low) {
    var a = list.map(value), lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), from = list[0].date, span = Math.max(1, D.diffDays(from, list[list.length - 1].date));
    return list.map(function (p, i) { var y = hi === lo ? .5 : (a[i] - lo) / (hi - lo); if (low) y = 1 - y; return { x: list.length < 2 ? 1 : D.diffDays(from, p.date) / span, y: .08 + y * .84, tip: tip(p) }; });
  }
  function shortDay(d) { return D.label(d, null).replace(/^\w+, /, ''); }
  /* what a line says: the newest number, how it moved, and the points. kind: lift, run, scale */
  function trend(kind, id, n) {
    var s = S.get(), w = s.workout, u = units(), l, z, o = { kind: kind }, by, e;
    if (kind === 'run') {
      l = F.runs(w, u.dist).slice(-(n || 14)); o.title = 'Runs'; if (!l.length) return o; z = l[l.length - 1];
      o.big = T.num(z.d); o.unit = u.dist; o.sub = z.pace ? pace(z.pace) + ' a ' + (u.dist === 'mi' ? 'mile' : 'kilometer') : shortDay(z.date);
      o.pts = plot(l, function (p) { return p.d; }, function (p) { return shortDay(p.date) + ': ' + T.setText(p.set, u); });
    } else if (kind === 'scale') {
      l = Object.keys(s.scale).sort().map(function (d) { return { date: d, v: F.weightIn(s.scale[d], u.unit) }; }).slice(-(n || 30)); o.title = 'Body weight'; if (!l.length) return o; z = l[l.length - 1];
      o.big = T.num(z.v); o.unit = u.unit; by = Math.round((z.v - l[0].v) * 10) / 10; o.sub = l.length > 1 ? (by ? (by > 0 ? '+' : '\u2212') + T.num(Math.abs(by)) + ' ' + u.unit : 'Same as') + (by ? ' since ' : ' ') + shortDay(l[0].date) : shortDay(z.date);
      o.pts = plot(l, function (p) { return p.v; }, function (p) { return shortDay(p.date) + ': ' + T.num(p.v) + ' ' + u.unit; });
    } else {
      id = id || s.profile.lift || F.main(w); o.title = id ? T.ex(w, id).name : 'Lifts'; o.id = id; if (!id) return o;
      e = T.ex(w, id); l = F.line(w, id, u.unit).slice(-(n || 14)); if (!l.length) return o; z = l[l.length - 1];
      o.big = T.num(z.v); o.unit = e.kind === 'strength' ? u.unit : e.kind === 'hold' ? 's' : 'reps'; by = z.v - l[0].v;
      o.sub = l.length > 1 && by ? (by > 0 ? '+' : '\u2212') + T.num(Math.abs(by)) + ' ' + o.unit + ' since ' + shortDay(l[0].date) : e.kind === 'strength' ? '\u00d7 ' + z.set.r + ', ' + shortDay(z.date) : shortDay(z.date);
      o.pts = plot(l, function (p) { return p.v; }, function (p) { return shortDay(p.date) + ': ' + T.setText(p.set, u); });
    }
    o.n = l.length; o.from = l[0].date; o.to = z.date; return o;
  }
  A.trend = trend; A.chart = chart;
  /* choose which exercise a line follows */
  A.pickLift = function (anchor) {
    A.panel(anchor, 'Which exercise', function () {
      var w = S.get().workout, c = {}; w.sessions.forEach(function (s) { s.sets.forEach(function (x) { var k = T.ex(w, x.ex).kind; if (k !== 'cardio') c[x.ex] = 1; }); });
      var ids = Object.keys(c); if (!ids.length) return h('p.dim', { key: 'n', text: 'Log a set first.' });
      return h('div.poplist.tall', { key: 'l' }, ids.map(function (id) { return h('button.poprow' + (trend('lift').id === id ? '.sel' : ''), { type: 'button', key: id, 'data-fk': 'lf-' + id, onclick: function () { A.closePop(true); S.change(function (s) { s.profile.lift = id; s.profile.chart = 'lift'; }); } }, h('span', { text: T.ex(w, id).name, dir: 'auto' })); }));
    });
  };

  /* ---- the screen ---- */
  A.home = {
    build: function (water) {
      el.stage = h('section.bstage.glass.lens', { 'aria-label': 'Muscles and today\u2019s workout' });
      el.food = h('section.panel.glass.lens.hfood', { 'aria-label': 'Food today' });
      el.prog = h('section.panel.glass.lens.hprog', { 'aria-label': 'Progress' });
      el.week = h('section.hweek.glass.lens', { 'aria-label': 'Training week' });
      [[el.stage, 'workout'], [el.food, 'food'], [el.prog, 'progress']].forEach(function (x) { x[0].addEventListener('click', function (e) { if (!e.target.closest('button, input, a, .ed') && !A.editing() && e.target.isConnected) A.go(x[1]); }); });
      return el.root = h('div.bodyview', null, el.stage, el.week, h('div.bcards', null, el.food, water, el.prog));
    },
    spot: function (k) { if (!el.stage.isConnected) return (k === 'body' && document.querySelector('.stage.small .figbtn')) || A.$('rail').querySelector('[data-view=body]'); return k === 'body' ? el.stage.querySelector('.bfig') : k === 'food' ? el.food.querySelector('.rings') || el.food : el.prog; },
    again: function () { turned = null; first = true; },
    stage: stage,
    draw: function () { bigStage(); food(); prog(); week(); if (first) { first = false; intro(); } }
  };
  function stage(box, few) {
    box = box || el.stage;
    var t = A.today(), w = S.get().workout, u = units(), x = T.sessionOn(w, t), plan = T.planOn(w, t), live = x && (x.sets.length || !x.done), items = live ? x.items : plan && plan !== 'rest' ? plan.items : [], n = Math.max(T.setsIn(items), x ? x.sets.length : 0), got = x ? x.sets.length : 0;
    var lit = got ? T.body(w, t, 1) : T.planned(w, items), name, sub, act, start, side, room = few || 6, words;
    if (live && got) { name = x.name; sub = T.isDone(x) ? many(got, 'set') + ' done' : got + ' of ' + many(n, 'set'); act = T.isDone(x) ? 'See it' : 'Continue'; }
    else if (items.length) { name = live ? x.name : plan.name; sub = many(items.length, 'exercise') + (n > 1 ? ', ' + many(n, 'set') : ''); act = 'Start'; start = !live; }
    else if (plan === 'rest') { name = 'Rest day'; sub = 'Nothing planned today'; act = 'Train anyway'; lit = T.body(w, t, 7); words = Object.keys(lit).length ? 'Last 7 days' : ''; }
    else if (plan) { name = plan.name; sub = 'No exercises yet'; act = 'Add exercises'; }
    else { name = 'Pick a workout'; sub = 'Push, pull, legs, full body, a run or your own'; act = 'Choose'; }
    side = turned || T.side(lit); words = words || T.TWELVE.filter(function (m) { return lit[m] >= .6; }).slice(0, 3).map(function (m) { return T.MUSCLES[m]; }).join(', '); words = words.charAt(0).toUpperCase() + words.slice(1);
    function open() { if (start) S.change(function (s) { T.ensure(s.workout, t, S.uid, Date.now()); }); A.go('workout'); }
    A.patch(box,
      h('div.sthead', { key: 'h' }, h('h2.stname' + (name.length > 11 ? '.long' : ''), null, h('button.headlink', { type: 'button', 'data-fk': 'st-go', text: name, dir: 'auto', onclick: function () { A.go('workout'); } })), h('p.stsub', { text: sub })),
      h('div.stbody', { key: 'b' },
        h('button.figbtn', { type: 'button', key: 'fig', 'data-fk': 'st-fig', title: side === 'front' ? 'Show the back' : 'Show the front', 'aria-label': 'Turn the body around', onclick: function () { turned = (turned || side) === 'front' ? 'back' : 'front'; A.render(); } }, h('span.halo', { key: 'halo' }), A.figure(side, lit, 'lit', 'Muscles for today: ' + (words || 'none yet')), h('span.rim.' + side, { key: 'rim' }), icon('flip', 'turn'))),
      words ? h('p.stwords', { key: 'w', text: words }) : null,
      items.length ? h('ul.exl', { key: 'l' }, items.slice(0, items.length > room ? room - 1 : room).map(function (it) {
        var e = T.ex(w, it.ex), dn = x ? T.doneSets(x, it.ex).length : 0, k = Math.max(it.sets, dn), i, pips = [], last = T.top(dn ? T.doneSets(x, it.ex) : T.lastTime(w, it.ex, x && x.id, t));
        for (i = 0; i < Math.min(k, 6); i++) pips.push(h('i' + (i < dn ? '.on' : '')));
        return h('li', { key: e.id }, h('button' + (dn >= k ? '.did' : ''), { type: 'button', 'data-fk': 'hx-' + e.id, 'aria-label': e.name + ', ' + dn + ' of ' + many(k, 'set') + ' done. Open', onclick: function () { A.openWorkout(t, it.ex); } }, h('b', { text: e.name, dir: 'auto' }), h('span.lastw', { text: last ? T.setText(last, u, true) : '' }), h('span.pips', null, pips)));
      }), items.length > room ? h('li', { key: 'more' }, h('button', { type: 'button', 'data-fk': 'hx-more', onclick: function () { A.go('workout'); } }, h('span', { text: 'and ' + (items.length - room + 1) + ' more' }))) : null) : null,
      h('button.btn.lit.go', { type: 'button', key: 'go', 'data-fk': 'st-act', onclick: open }, act));
    A.lightUp(box);
  }
  /* the big one on Body: front and back side by side, and each muscle named with its sets */
  var FRONT = ['deltoids', 'chest', 'biceps', 'forearm', 'abs', 'quadriceps'], REAR = ['upper-back', 'triceps', 'lower-back', 'gluteal', 'hamstring', 'calves'], SHORT = { quadriceps: 'Front of legs', hamstring: 'Back of legs', forearm: 'Forearms' };
  function bigStage() {
    var t = A.today(), w = S.get().workout, u = units(), x = T.sessionOn(w, t), plan = T.planOn(w, t), live = x && (x.sets.length || !x.done), items = live ? x.items : plan && plan !== 'rest' ? plan.items : [], got = x ? x.sets.length : 0, n = Math.max(T.setsIn(items), got), any7 = T.setsBetween(w, D.addDays(t, -6), t).length;
    var range = ui.bodyRange || (items.length || got ? 1 : any7 ? 7 : 1), lit = range > 1 ? T.body(w, t, range) : got ? T.body(w, t, 1) : T.planned(w, items), name, sub, act, start, next = [], i, p, said;
    if (live && got) { name = x.name; sub = T.isDone(x) ? many(got, 'set') + ' done' : got + ' of ' + many(n, 'set') + ' done'; act = T.isDone(x) ? 'See it' : 'Continue'; }
    else if (items.length) { name = live ? x.name : plan.name; sub = many(items.length, 'exercise') + (n > 1 ? ', ' + many(n, 'set') : ''); act = 'Start'; start = !live; }
    else if (plan === 'rest') { name = 'Rest day'; sub = 'Nothing planned today'; act = 'Train anyway'; }
    else if (plan) { name = plan.name; sub = 'No exercises yet'; act = 'Add exercises'; }
    else { name = 'Pick a workout'; sub = 'Push, pull, legs, full body, a run or your own'; act = 'Choose'; }
    if (!items.length) for (i = 1; i < 8 && next.length < 4; i++) { p = T.planOn(w, D.addDays(t, i)); if (p && p !== 'rest') next.push([p, D.addDays(t, i)]); }
    /* what was done and, for today, what is still planned, counted per muscle */
    var made = T.counts(w, range > 1 ? T.setsBetween(w, D.addDays(t, 1 - range), t) : x ? x.sets : []).whole, want = {}, fake = [];
    if (range === 1) { items.forEach(function (it) { for (i = 0; i < Math.max(it.sets, x ? T.doneSets(x, it.ex).length : 0); i++) fake.push({ ex: it.ex }); }); want = T.counts(w, fake).whole; }
    /* runs, rides and rows have no sets to count, so the muscles they lit carry their name */
    var moved = {}; (range > 1 ? T.setsBetween(w, D.addDays(t, 1 - range), t) : x ? x.sets : []).forEach(function (y) { var e = T.ex(w, y.ex); if (e && e.kind === 'cardio') e.main.forEach(function (m) { if (!moved[m]) moved[m] = e.name; }); });
    function call(list) { return list.filter(function (m) { return (range > 1 ? made[m] : want[m] || made[m]) || moved[m]; }).sort(function (a, z) { return (want[z] || made[z] || 0) - (want[a] || made[a] || 0); }).slice(0, 4).map(function (m) { var a = made[m] || 0, z = want[m] || a, nm = SHORT[m] || T.MUSCLES[m]; return { m: m, name: nm.charAt(0).toUpperCase() + nm.slice(1), text: !a && !z ? moved[m] : range > 1 || a >= z ? many(a, 'set') : a ? a + ' of ' + many(z, 'set') : many(z, 'set') }; }); }
    var fr = call(FRONT), bk = call(REAR); said = fr.concat(bk).map(function (c) { return c.name.toLowerCase() + ' ' + c.text; }).join(', ') || 'none yet';
    function open() { if (start) S.change(function (s) { T.ensure(s.workout, t, S.uid, Date.now()); }); A.go('workout'); }
    function fig(side, calls) { return h('div.bfig.' + side, { key: side }, A.figure(side, lit, 'pair', (side === 'front' ? 'Front' : 'Back') + ' of the body. Muscles: ' + said), h('span.rim.' + side, { key: 'rim' }), h('div.calls', { key: 'calls', 'data-own': 1, 'data-calls': JSON.stringify(calls), 'aria-hidden': 'true' })); }
    A.patch(el.stage,
      h('div.bmap', { key: 'map' }, h('span.halo', { key: 'halo' }),
        h('div.seg', { key: 'seg', role: 'group', 'aria-label': 'Which days' }, [[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30']].map(function (o) { return h('button', { type: 'button', text: o[1], 'data-fk': 'br-' + o[0], 'aria-pressed': String(range === o[0]), onclick: function () { ui.bodyRange = o[0]; A.render(); } }); })),
        h('div.bfigs', { key: 'figs' }, fig('front', fr), fig('back', bk)),
        !fr.length && !bk.length ? h('p.bnone', { key: 'none', text: range > 1 ? 'Nothing logged in the last ' + range + ' days' : 'Muscles light up here as you log sets' }) : null),
      h('div.bwords', { key: 'w' },
        h('div.sthead', { key: 'h' }, h('h2.stname' + (name.length > 11 ? '.long' : ''), null, h('button.headlink', { type: 'button', 'data-fk': 'st-go', text: name, dir: 'auto', onclick: function () { A.go('workout'); } })), h('p.stsub', { text: sub })),
        items.length ? h('ul.exl', { key: 'l' }, items.slice(0, items.length > 7 ? 6 : 7).map(function (it) {
          var e = T.ex(w, it.ex), dn = x ? T.doneSets(x, it.ex).length : 0, k = Math.max(it.sets, dn), j, pips = [], last = T.top(dn ? T.doneSets(x, it.ex) : T.lastTime(w, it.ex, x && x.id, t));
          for (j = 0; j < Math.min(k, 6); j++) pips.push(h('i' + (j < dn ? '.on' : '')));
          return h('li', { key: e.id }, h('button' + (dn >= k ? '.did' : ''), { type: 'button', 'data-fk': 'hx-' + e.id, 'aria-label': e.name + ', ' + dn + ' of ' + many(k, 'set') + ' done. Open', onclick: function () { A.openWorkout(t, it.ex); } }, h('b', { text: e.name, dir: 'auto' }), h('span.lastw', { text: last ? T.setText(last, u, true) : '' }), h('span.pips', null, pips)));
        }), items.length > 7 ? h('li', { key: 'more' }, h('button', { type: 'button', 'data-fk': 'hx-more', onclick: function () { A.go('workout'); } }, h('span', { text: 'and ' + (items.length - 6) + ' more' }))) : null)
          : next.length ? h('div.bnext', { key: 'n' }, h('p.dim', { text: 'Coming up' }), h('ul.exl', null, next.map(function (q) { return h('li', { key: q[1] }, h('button', { type: 'button', 'data-fk': 'nx-' + q[1], onclick: function () { A.openWorkout(q[1]); } }, h('b', { text: q[0].name, dir: 'auto' }), h('span.lastw', { text: D.label(q[1], t).replace(/,.*/, '') === D.label(q[1], t) ? D.label(q[1], t) : D.DAY_NAMES[D.dow(q[1])] }))); }))) : null,
        h('button.btn.lit.go', { type: 'button', key: 'go', 'data-fk': 'st-act', onclick: open }, act)));
    A.lightUp(el.stage); callouts();
  }
  /* a thin line from each muscle to its name. Names that would touch are moved apart. */
  function callouts() {
    Array.prototype.forEach.call(el.stage.querySelectorAll('.calls'), function (box) {
      var raw = box.getAttribute('data-calls'), left = box.parentNode.classList.contains('front'), fig = box.parentNode.querySelector('.fig svg'), l, s = '', gap = 128, i;
      if (box._raw === raw || !fig || !fig.getClientRects().length) return; box._raw = raw;
      l = JSON.parse(raw).map(function (c) {
        var p = fig.querySelector('.m[data-m="' + c.m + '"] .tint'), v = fig.viewBox.baseVal, b, k; if (!p) return null; b = p.getBBox(); k = /^(?:deltoids|biceps|triceps|forearm)$/.test(c.m) ? .07 : .2;
        c.x = (left ? b.x + b.width * k : b.x + b.width * (1 - k)) - v.x; c.y = b.y + b.height * (/^(?:quadriceps|hamstring|calves|upper-back)$/.test(c.m) ? .38 : .5) - v.y; return c;
      }).filter(Boolean).sort(function (a, z) { return a.y - z.y; });
      /* no names where the hands are: the upper ones stand above them, the lower ones below */
      function stack(p, lo, hi) { p.forEach(function (c, j) { c.at = Math.max(c.y - 26, j ? p[j - 1].at + gap : lo); }); for (i = p.length - 1; i >= 0; i--) c1(p, i, hi); }
      function c1(p, i, hi) { var top = i < p.length - 1 ? p[i + 1].at - gap : hi; if (p[i].at > top) p[i].at = top; }
      stack(l.filter(function (c) { return c.y < 610; }), 60, 440); stack(l.filter(function (c) { return c.y >= 610; }), 800, 1240);
      /* the name stands as close as the arms and hands allow at that height */
      l.forEach(function (c) { var in_ = c.at < 460 ? 96 : 150, k = in_ + 34; c.e = in_; s += '<path d="M' + c.x.toFixed(0) + ' ' + c.y.toFixed(0) + 'L' + (left ? k : 652 - k) + ' ' + c.at.toFixed(0) + 'H' + (left ? in_ : 652 - in_) + '"/><circle cx="' + c.x.toFixed(0) + '" cy="' + c.y.toFixed(0) + '" r="8"/>'; });
      box.innerHTML = '<svg viewBox="0 0 652 1298">' + s + '</svg>';
      l.forEach(function (c) { box.appendChild(h('p', { style: 'top:' + (c.at / 12.98).toFixed(2) + '%;' + (left ? 'right:' : 'left:') + (100 - c.e / 6.52).toFixed(1) + '%' }, h('b', { text: c.name }), h('span', { text: c.text }))); });
    });
  }
  function food() {
    var t = A.today(), p = A.profile(), o = F.total(S.get().food[t]), l = S.get().food[t] || [], z = l[l.length - 1];
    A.patch(el.food, h('div.head', { key: 'h' }, h('h2', null, h('button.headlink', { type: 'button', text: 'Food', 'data-fk': 'fd-go', onclick: function () { A.go('food'); } }))),
      h('div.rings', { key: 'r', 'data-own': 1 }),
      h('div.fnums', { key: 'n' },
        h('p.fcal', { key: 'c' }, h('b', { 'data-n': o.cal, text: big(o.cal) }), h('span', null, p.cal ? ['of ', aim('cal', 'h-cal', null), ' cal'] : ['calories'])),
        h('p.fpro', { key: 'p' }, h('b', { 'data-n': o.pro, text: T.num(o.pro) }), h('span', null, p.pro ? ['of ', aim('pro', 'h-pro', null), ' g protein'] : ['g protein']))),
      z || (p.cal && p.pro) ? h('p.flast', { key: 'l', title: z ? z.name : null, text: z ? z.name : 'Nothing logged yet', dir: 'auto' }) : h('div.flast', { key: 'l2' }, aim(p.cal ? 'pro' : 'cal', 'h-aim', p.cal ? 'Set a protein target' : 'Set a calorie target')),
      h('button.btn.small', { type: 'button', key: 'a', 'data-fk': 'fd-add', onclick: function () { A.fillSay(''); A.toast('Type what you ate, like: chicken bowl 45g protein'); } }, icon('plus'), 'Add food'));
    var r = el.food.querySelector('.rings'), key = [o.cal, o.pro, p.cal, p.pro].join(); if (r._raw !== key) { r._raw = key; r.innerHTML = rings(p.cal ? o.cal / p.cal : 0, p.pro ? o.pro / p.pro : 0); }
  }
  function prog() {
    var p = A.profile(), kind = p.chart, o = trend(kind), key = kind + JSON.stringify(o.pts || 0) + o.title, c;
    var pick = h('div.seg.tiny', { role: 'group', 'aria-label': 'Show' }, [['lift', 'Lift'], ['run', 'Run'], ['scale', 'Weight']].map(function (x) { return h('button', { type: 'button', text: x[1], 'data-fk': 'pg-' + x[0], 'aria-pressed': String(kind === x[0]), onclick: function () { S.change(function (s) { s.profile.chart = x[0]; }); } }); }));
    A.patch(el.prog, h('div.head', { key: 'h' }, h('h2', null, kind === 'lift' && o.id ? h('button.headlink', { type: 'button', text: o.title, title: 'Choose another exercise', 'data-fk': 'pg-pick', onclick: function () { A.pickLift(this); } }) : h('span', { text: o.title })), o.pts ? h('em', { text: o.sub }) : pick),

      o.pts ? h('p.pbig', { key: 'b' }, h('b', { 'data-n': o.big, text: o.big }), h('span', { text: o.unit }), pick) : null,
      o.pts ? h('div.chartbox', { key: 'c', 'data-own': 1 }) : h('div.empty', { key: 'e' }, h('p', { text: { lift: 'Your lifts draw a line here.', run: 'Your runs draw a line here.', scale: 'Your weight draws a line here.' }[kind] }), h('button.example', { type: 'button', text: { lift: p.weight === 'kg' ? 'squat 100 x 5' : 'squat 225 x 5', run: p.dist === 'km' ? 'ran 5 km in 28 min' : 'ran 3 miles in 28 min', scale: p.weight === 'kg' ? 'weight 80 kg' : 'weight 176 lb' }[kind], onclick: function () { A.fillSay(this.textContent); } })));
    c = el.prog.querySelector('.chartbox'); if (c && c._raw !== key) { c._raw = key; c.replaceChildren(chart(o.pts, o.title + ', ' + o.big + ' ' + o.unit + ', ' + o.sub)); }
  }
  function week() {
    var s = S.get(), w = s.workout, t = A.today(), from = D.startOfWeek(t, s.profile.weekStart), o = T.week(w, from, t), n = F.streak(w, t);
    A.patch(el.week, h('div.streak', { key: 's', title: 'Workouts in a row without missing a planned one. Rest days do not break it.' }, h('b', { 'data-n': n, text: n }), h('span', null, n === 1 ? 'workout' : 'workouts', h('br'), 'in a row')),
      h('ol.wdays', { key: 'd' }, o.days.map(function (x) {
        var p = x.plan, has = x.session && x.session.sets.length, fin = T.isDone(x.session), name = has ? x.session.name : p === 'rest' ? 'Rest' : p ? p.name : 'Choose', d = D.parts(x.date);
        return h('li', { key: x.date, 'data-wday': x.date, class: [x.date === t ? 'now' : '', fin ? 'has' : '', !has && (!p || p === 'rest') ? 'off' : ''].join(' ').trim() || null }, h('button', { type: 'button', 'data-fk': 'hw-' + x.date, 'aria-label': D.label(x.date, t, { long: true }) + ', ' + name + (fin ? ', done' : has ? ', ' + x.session.sets.length + ' of ' + many(T.setsIn(x.session.items), 'set') : ''), onclick: function () { if (has) A.openWorkout(x.date); else A.chooseWorkout(this, x.date); } },
          h('small', null, D.DAY_SHORT[D.dow(x.date)] + ' ' + d.d, fin ? icon('check') : null), h('b', { text: name, dir: 'auto' })));
      })));
  }

  /* the first second: muscles light one after another, the rings and the line draw, the numbers count up */
  function intro() {
    if (WP.glass.calm.matches || document.hidden) return;
    var root = el.root, t0 = 0, list = []; root.classList.add('intro'); setTimeout(function () { root.classList.remove('intro'); }, 2400);
    Array.prototype.forEach.call(el.stage.querySelectorAll('.m'), function (g, i) { if (g.style.visibility === 'hidden') return; g.animate([{ opacity: 0 }, { opacity: 1, offset: .55 }, { opacity: +g.style.opacity }], { duration: 760, delay: 220 + (i % 8) * 95, fill: 'backwards', easing: 'ease-out' }); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-n]'), function (b) { var raw = b.textContent, n = parseFloat(raw.replace(/,/g, '')); if (n > 0) list.push([b, n, raw, (raw.split('.')[1] || '').length]); });
    requestAnimationFrame(function step(now) {
      t0 = t0 || now; var k = Math.min(1, (now - t0) / 1150), e = 1 - Math.pow(1 - k, 3);
      list.forEach(function (x) { x[0].textContent = k < 1 ? (x[1] * e).toLocaleString('en-US', { minimumFractionDigits: x[3], maximumFractionDigits: x[3] }) : x[2]; });
      if (k < 1) requestAnimationFrame(step); else A.render();
    });
  }
})();

