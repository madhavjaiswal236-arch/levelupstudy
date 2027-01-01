
/* The homepage: one ring for the day made of the parts of life, and a few cards around it. Also what every new kind of
   thing in the sentence box looks like, what it says when it is added, and how it is saved. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, K = WP.kit, T = WP.train, F = WP.fuel, ui = A.ui;
  function many(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function units(kind, n) { return n + ' ' + K.KINDS[kind][n === 1 ? 0 : 1]; }
  A.unitsOf = units;

  /* ================= kinds in the sentence box ================= */
  function b(t) { return h('b', { text: t, dir: 'auto' }); }
  function sp(t) { return h('span', { text: t, dir: 'auto' }); }
  function dim(t) { return h('span.dim', { text: t }); }
  function names(l) { return D.joinWords(l.map(function (s) { return s.name; })); }
  function newSupp(s, x) { var o = { id: S.uid(), name: x.name, pic: x.pic || 'capsule', dose: x.dose || '', time: x.time == null ? null : x.time, days: x.days || [], created: A.today(), log: {} }; s.supps.push(o); return o; }
  function newBook(s, x) { var o = { id: S.uid(), title: x.title, author: x.author || '', kind: x.unit || 'book', pages: x.of || 0, page: 0, shelf: 'now', rating: null, look: null, started: x.on || A.today(), finished: null, created: A.today(), nowAt: x.on && x.on < A.today() ? 1 : Date.now(), log: [], notes: [] }; s.books.push(o); return o; }
  function person(s, x) { var p = x.id && A.byId(s.people, x.id); if (!p) { p = { id: S.uid(), name: x.name, md: null, every: null, note: '', created: A.today(), log: {} }; s.people.push(p); } return p; }
  /* pages read on an earlier day go in at that day, and the book read last is still the one read last */
  function logged(bk, date, n) { bk.log.push({ id: S.uid(), date: date, n: n }); bk.log = bk.log.map(function (l, i) { return [l, i]; }).sort(function (p, q) { return p[0].date < q[0].date ? -1 : p[0].date > q[0].date ? 1 : p[1] - q[1]; }).map(function (p) { return p[0]; }); }
  function touch(bk, date) { bk.nowAt = date >= A.today() ? Date.now() : Math.max(bk.nowAt || 0, new Date(date + 'T12:00').getTime()); }
  /* moves the bookmark and writes down how much was read */
  function readMore(bk, date, n) {
    if (bk.pages) n = Math.min(n, bk.pages - bk.page); if (!n) return; touch(bk, date); ui.book = null; bk.page = Math.max(0, bk.page + n); if (bk.shelf !== 'now') { bk.shelf = 'now'; bk.finished = null; } if (!bk.started) bk.started = date;
    logged(bk, date, n); if (bk.pages && bk.page >= bk.pages) finish(bk, date);
  }
  /* "read to page 95 on Dec 27" when there was reading after it: that day gets its pages, and the bookmark never goes back or past what was said */
  function upTo(bk, date, to) {
    var later = bk.log.reduce(function (n, l) { return n + (l.date > date ? l.n : 0); }, 0), n = to - (bk.page - later); if (later <= 0) { readMore(bk, date, to - bk.page); return; }
    if (bk.pages) to = Math.min(to, bk.pages); if (n > 0) { logged(bk, date, bk.pages ? Math.min(n, bk.pages) : n); touch(bk, date); }
    if (to > bk.page) { bk.page = to; if (bk.pages && to >= bk.pages) finish(bk, date); }
  }
  function finish(bk, date) { bk.shelf = 'done'; bk.finished = date; if (!bk.started) bk.started = date; if (bk.pages) bk.page = bk.pages; }
  A.readMore = readMore; A.finishBook = finish; A.newSupp = newSupp; A.newBook = newBook;
  Object.assign(A.kinds, {
    took: { icon: 'pill', home: 'body', row: function (x) { return [b(names(x.list)), sp('taken'), x.list.some(function (s) { return !s.id; }) ? dim('new on your shelf') : null]; }, told: function (x) { return 'Took ' + names(x.list); },
      add: function (s, t, x) { x.list.forEach(function (y) { var o = (y.id && A.byId(s.supps, y.id)) || newSupp(s, y); o.log[t] = o.log[t] || Date.now(); x._ids = (x._ids || []).concat(o.id); }); }, spot: function (x) { var i = x._ids && document.querySelector('[data-supp="' + x._ids[0] + '"]'); return i || document.querySelector('.suppcard'); } },
    supp: { icon: 'pill', home: 'body', row: function (x) { return [b(x.name), x.dose ? sp(x.dose) : null, sp(when(x))]; }, told: function (x) { return x.name + ', ' + when(x).toLowerCase(); },
      add: function (s, t, x) { var o = x.id && A.byId(s.supps, x.id); if (!o) o = newSupp(s, x); else { o.time = x.time; o.days = x.days; if (x.dose) o.dose = x.dose; } x._ids = [o.id]; }, spot: function () { return document.querySelector('.suppcard'); } },
    read: { icon: 'reading', home: 'reading', row: function (x) { return [b(x.title), sp(x.done ? 'finished' : x.want ? 'want to read' : x.start ? 'reading now' + (x.of ? ', ' + x.of + ' pages' : '') : x.to ? 'to page ' + x.to : units(x.unit, x.pages)), x.id ? null : dim('new book')]; },
      told: function (x) { return x.done ? 'Finished ' + x.title : x.want ? x.title + ' is on your want to read shelf' : x.start ? 'Started ' + x.title : x.to ? x.title + ', page ' + x.to : 'Read ' + units(x.unit, x.pages) + ' of ' + x.title; },
      add: function (s, t, x) {
        var o = (x.id && A.byId(s.books, x.id)) || newBook(s, x); x._ids = [o.id]; if (x.of) o.pages = x.of; if (x.author && !o.author) o.author = x.author;
        if (x.want) { if (!x.id) { o.shelf = 'want'; o.started = null; } } else if (x.done) { if (o.pages > o.page) logged(o, t, o.pages - o.page); finish(o, t); } else if (x.start) { o.shelf = 'now'; o.started = o.started || t; o.finished = null; touch(o, t); ui.book = null; } else if (x.to != null) upTo(o, t, x.to); else readMore(o, t, x.pages);
      }, spot: function () { return document.querySelector('.bookcard .book3') || document.querySelector('.nowbook'); } },
    talk: { icon: 'people', home: 'people', row: function (x) { return [b(x.name), sp(x.how + (x.on ? '' : ' today')), x.id ? null : dim('new in People')]; }, told: function (x) { return 'Saved: ' + x.how + ' ' + x.name; }, add: function (s, t, x) { var p = person(s, x); p.log[t] = x.how; } },
    bday: { icon: 'people', home: 'people', row: function (x) { return [b(x.name), sp('birthday ' + D.MONTH_NAMES[+x.md.slice(0, 2) - 1] + ' ' + +x.md.slice(3))]; }, told: function (x) { return x.name + '\u2019s birthday is ' + D.MONTH_NAMES[+x.md.slice(0, 2) - 1] + ' ' + +x.md.slice(3); }, add: function (s, t, x) { person(s, x).md = x.md; } },
    streak: { icon: 'medal', home: 'goals', row: function (x) { return [b(x.name), sp(many(K.streakDays(x, A.today()), 'day') + ', since ' + D.label(x.since, null, { plain: true }))]; }, told: function (x) { return x.name + ', ' + many(K.streakDays(x, A.today()), 'day'); }, add: function (s, t, x) { var o = s.streaks.filter(function (y) { return y.name.toLowerCase() === x.name.toLowerCase(); })[0]; if (o) o.since = x.since; else s.streaks.push({ id: S.uid(), name: x.name, since: x.since, best: 0, past: [] }); } }
  });
  function days(l) { return !l.length || l.length === 7 ? 'Every day' : D.joinWords(l.slice().sort(function (a, z) { return (a || 7) - (z || 7); }).map(function (d) { return D.DAY_SHORT[d]; })); }
  function when(x) { return days(x.days) + (x.time != null ? ', ' + D.fmtTime(x.time, A.profile().clock) : ''); }
  A.suppWhen = when; A.daysText = days;

  /* ================= the day, line by line ================= */
  function lines(date) {
    var s = S.get(), p = s.profile, w = s.workout, out = [], from = D.addDays(date, -7), x = T.sessionOn(w, date), plan = T.planOn(w, date), o, n, l;
    function add(area, name, v, sub, more) { out.push(Object.assign({ area: area, name: name, v: v, sub: sub || '' }, more || {})); }
    function lately(map, test) { return Object.keys(map).some(function (d) { return d >= from && d <= date && (!test || test(map[d])); }); }
    /* body */
    if (x && x.sets.length) add('body', x.name, T.isDone(x) ? 1 : Math.min(1, x.sets.length / Math.max(1, T.setsIn(x.items))), many(x.sets.length, 'set'), { go: 'training' }); else if (plan && plan !== 'rest') add('body', plan.name, 0, 'not started', { go: 'training' });
    if ((o = s.supps.filter(function (q) { return K.suppDue(q, date); })).length) { n = o.filter(function (q) { return q.log[date]; }).length; add('body', 'Supplements', n / o.length, n + ' of ' + o.length, { go: 'supps' }); }
    if (lately(s.water)) { n = A.waterOn(date); add('body', 'Water', n / p.target, A.fmtWater(n) + ' of ' + A.fmtWater(p.target, true), { go: 'today' }); }
    if (lately(s.food)) { o = F.total(s.food[date]); if (p.pro) add('body', 'Protein', o.pro / p.pro, Math.round(o.pro) + ' of ' + p.pro + ' g', { go: 'food' }); else add('body', 'Food', o.n ? 1 : 0, o.n ? many(o.n, 'thing') + ' logged' : 'nothing logged', { go: 'food' }); }
    if (s.sleep && (s.sleep[date] || lately(s.sleep))) { var slp = s.sleep[date], slpGoal = p.sleepGoal || 420; if (slp && slp.min > 0) add('body', 'Sleep', slp.min / slpGoal, (Math.round(slp.min / 6) / 10) + ' of ' + (Math.round(slpGoal / 6) / 10) + ' h', { go: 'today' }); else add('body', 'Sleep', 0, 'not logged', { go: 'today' }); }
    /* mind */
    n = K.readOn(s.books, date); if (p.readGoal && s.books.length) add('mind', 'Reading', n / p.readGoal, n + ' of ' + p.readGoal + ' pages', { go: 'reading' }); else if (n || s.books.some(function (q) { return q.shelf === 'now' && K.lastRead(q) >= from; })) add('mind', 'Reading', n > 0 ? 1 : 0, n > 0 ? many(n, 'page') : 'not yet', { go: 'reading' });
    if (lately(s.journal, function (e) { return e.text || e.mood; })) { o = s.journal[date]; add('mind', 'Journal', o && (o.text || o.mood) ? 1 : 0, o && (o.text || o.mood) ? 'written' : 'not yet', { go: 'journal' }); }
    /* habits and the plan count for the part of life they belong to */
    s.habits.forEach(function (q) { if (D.scheduled(q, date)) add(K.areaOf(q, s.people), q.name, q.log[date] ? 1 : 0, 'habit', { habit: q.id, go: 'habits' }); });
    A.occurrences(date).forEach(function (q) { if (!q.item.wk) add(K.areaOf(q.item, s.people), q.item.title, q.done ? 1 : 0, A.timeOn(q.item, date) != null ? D.fmtTime(A.timeOn(q.item, date), p.clock) : 'plan', { item: q.item.id, go: 'today' }); });
    n = s.focus.sessions.reduce(function (k, f) { return k + (f.date === date ? f.minutes : 0); }, 0); if (n) add('work', 'Focus', 1, A.fmtMinutes(n), { go: 'focus' });
    /* people: only who is due */
    s.people.forEach(function (q) { var talked = q.log[date]; if (talked) add('people', q.name, 1, talked, { go: 'people' }); else if (K.personDue(q, s.items, date)) add('people', q.name, 0, 'time to talk', { go: 'people' }); });
    return out;
  }
  /* a part of life is only on the ring when it has a screen of its own; until then its things count for a neighbor */
  var STAND = { people: 'mind' };
  function live(a) { return !STAND[a] || !!A.views[a]; }
  function dayScore(date) { return K.score(lines(date).map(function (l) { if (!live(l.area)) l.area = STAND[l.area]; return l; }), A.profile().areas); }
  A.dayLines = lines; A.dayScore = dayScore;

  /* ================= the ring ================= */
  var GO = { body: 'training', mind: 'reading', work: 'week', people: 'people' }, R = 170, el = {}, shown = null, counting = 0;
  function pt(deg, r) { var a = deg * Math.PI / 180; return (200 + Math.cos(a) * r).toFixed(2) + ' ' + (200 + Math.sin(a) * r).toFixed(2); }
  function arc(a, z, r) { return 'M' + pt(a, r) + 'A' + r + ' ' + r + ' 0 ' + (z - a > 180 ? 1 : 0) + ' 1 ' + pt(z, r); }
  function onAreas() { return K.AREAS.filter(function (a) { return live(a) && A.profile().areas[a] !== false; }); }
  function buildRing() {
    var on = onAreas(), step = 360 / on.length, s = '<svg viewBox="0 0 400 400" aria-hidden="true"><defs><radialGradient id="rg-hole"><stop offset=".3" stop-color="#0a0504" stop-opacity=".78"/><stop offset=".78" stop-color="#0a0504" stop-opacity=".42"/><stop offset="1" stop-color="#0a0504" stop-opacity="0"/></radialGradient></defs><circle class="hole" cx="200" cy="200" r="168" fill="url(#rg-hole)"/>';
    on.forEach(function (a, i) { var c = -90 + i * step, g = on.length > 1 ? 7.4 : .01, d = arc(c - step / 2 + g, c + step / 2 - g, R); s += '<g data-a="' + a + '"><path class="rt" d="' + d + '"/><path class="rg" pathLength="100" d="' + d + '"/><path class="rf" pathLength="100" d="' + d + '"/><path class="rh" pathLength="100" d="' + d + '"/></g>'; });
    el.art.innerHTML = s + '</svg>'; el.art._raw = on.join();
    A.patch(el.names, on.map(function (a, i) { var c = (-90 + i * step) * Math.PI / 180; return h('button.aname', { type: 'button', key: a, 'data-a': a, 'data-fk': 'area-' + a, style: 'left:' + (50 + Math.cos(c) * 50).toFixed(2) + '%;top:' + (50 + Math.sin(c) * 50.5).toFixed(2) + '%;--dx:' + (Math.cos(c) * 50).toFixed(0) + '%;--dy:' + (Math.sin(c) * 50).toFixed(0) + '%', onclick: function () { openArea(a); } }, icon(a), h('span', { text: K.AREA_NAMES[a] }), h('em')); }));
  }
  function setArc(p, v) { p.style.strokeDasharray = (v * 100).toFixed(2) + ' 200'; p.style.opacity = v > .004 ? 1 : 0; }
  function drawRing() {
    var o = dayScore(A.today()), from = shown, calm = WP.glass.calm.matches;
    if (el.art._raw !== onAreas().join()) buildRing();
    onAreas().forEach(function (a) {
      var g = el.art.querySelector('[data-a="' + a + '"]'), n = el.names.querySelector('[data-a="' + a + '"]'), v = o.areas[a].v, dn = o.areas[a].lines.filter(function (l) { return l.v >= .999; }).length, k = o.areas[a].lines.length;
      g.setAttribute('class', v == null ? 'none' : v >= .999 ? 'full' : ''); setArc(g.querySelector('.rg'), v || 0); setArc(g.querySelector('.rf'), v || 0); setArc(g.querySelector('.rh'), v || 0);
      n.classList.toggle('off', v == null); n.classList.toggle('full', v != null && v >= .999); n.lastChild.textContent = v == null ? '' : Math.round(v * 100) + '%'; n.title = v == null ? 'Nothing for ' + K.AREA_NAMES[a] + ' today' : dn + ' of ' + k + ' done'; n.setAttribute('aria-label', K.AREA_NAMES[a] + ', ' + n.title + '. Open');
    });
    el.ring.classList.toggle('empty', o.shown == null);
    el.sub.textContent = o.shown == null ? (o.n ? 'Tick or log one thing and the ring starts to fill' : 'Your day fills this ring. Type one thing you did') : o.shown === 100 ? 'Everything for today is done' : 'of today done';
    el.num.setAttribute('aria-label', o.shown == null ? 'No score yet. See how it works' : o.shown + ' out of 100 today. See how it is worked out');
    if (o.shown === from) { if (!counting) el.val.firstChild.data = o.shown == null ? '' : o.shown; return; }
    shown = o.shown; if (o.shown == null) { cancelAnimationFrame(counting); counting = 0; el.val.firstChild.data = ''; return; }
    if (calm || document.hidden) { el.val.firstChild.data = o.shown; return; }
    var a0 = from || 0, t0 = 0; cancelAnimationFrame(counting);
    counting = requestAnimationFrame(function step(now) { t0 = t0 || now; var k = Math.min(1, (now - t0) / (from == null ? 1500 : 700)), e = 1 - Math.pow(1 - k, 3); el.val.firstChild.data = Math.round(a0 + (shown - a0) * e); counting = k < 1 && shown != null ? requestAnimationFrame(step) : 0; });
  }
  function openArea(a) { ui.day = null; if (A.views[GO[a]]) A.go(GO[a]); else explain(); }

  /* how the number was worked out, and which parts of life count */
  function explain() {
    A.openSheet('How today adds up', function (box) {
      function draw() {
        var o = dayScore(A.today()), on = A.profile().areas;
        A.patch(box, h('div.sheet-head', { key: 'h' }, h('h2', { text: 'How today adds up' }), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', onclick: A.closeSheet }, icon('x'))),
          h('p.sumline', { key: 's', text: o.shown == null ? 'Nothing is ticked or logged yet today, so there is no number.' : o.n === 1 ? 'Only one part of life has something to do today, so the middle shows the same number. Things you are halfway through count halfway.' : o.shown + '% is the average of ' + K.AREAS.filter(function (a) { return o.areas[a].v != null; }).map(function (a) { return Math.round(o.areas[a].v * 100); }).join(', ').replace(/, (\d+)$/, ' and $1') + '. Things you are halfway through count halfway.' }),
          h('div.sums', { key: 'l' }, K.AREAS.filter(live).map(function (a) {
            var x = o.areas[a], off = on[a] === false;
            return h('section.sum' + (off ? '.off' : ''), { key: a, 'data-a': a }, h('div.sum-head', null, icon(a), h('h3', { text: K.AREA_NAMES[a] }), h('b', { text: off ? 'Off' : x.v == null ? 'Nothing today' : Math.round(x.v * 100) + '%' }), h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(!off), 'aria-label': K.AREA_NAMES[a], 'data-fk': 'sw-' + a, onclick: function () { var left = onAreas(); if (!off && left.length === 1) { A.toast('Keep at least one part on'); return; } S.change(function (s) { if (off) delete s.profile.areas[a]; else s.profile.areas[a] = false; }); A.rail(); } }, h('i'))),
              off ? null : h('ul', null, x.lines.map(function (l, i) { return h('li', { key: i + l.name }, h('span.meter' + (l.v >= .999 ? '.full' : ''), { style: '--v:' + Math.max(0, Math.min(1, l.v)) }), h('button.sum-name', { type: 'button', text: l.name, dir: 'auto', onclick: function () { A.closeSheet(); A.go(l.go); } }), h('span.dim', { text: l.sub }), l.item || l.habit ? h('button.flip', { type: 'button', text: 'Move', title: 'Count this for another part of life', 'data-fk': 'mv-' + (l.item || l.habit), onclick: function () { place(this, l); } }) : null); })));
          })));
      }
      draw(); A.onSheet(draw);
    }, 'score');
  }
  A.explainDay = explain;
  function place(btn, l) { A.panel(btn, 'Counts for', function () { return h('div.poplist', { key: 'l' }, K.AREAS.filter(live).map(function (a) { return h('button.poprow' + (a === l.area ? '.sel' : ''), { type: 'button', key: a, onclick: function () { A.closePop(true); A.change(function (s) { var x = l.item ? A.findItem(l.item, s) : A.byId(s.habits, l.habit); if (x) x.area = a; }); } }, icon(a), h('span', { text: K.AREA_NAMES[a] })); })); }); }

  /* ================= cards ================= */
  var CARDS = [['plan', 'Today\u2019s plan'], ['training', 'Training'], ['supps', 'Supplements'], ['book', 'Reading'], ['water', 'Water'], ['habits', 'Habits'], ['people', 'People'], ['streaks', 'Streaks']], MAX = 4;
  var BASE = ['supps', 'book', 'water'];
  function cards() {
    var got = A.profile().cards, l = got ? got.filter(function (c) { return CARDS.some(function (x) { return x[0] === c.id; }); }) : [];
    CARDS.forEach(function (c) { if (!l.some(function (x) { return x.id === c[0]; })) l.push({ id: c[0], on: got ? false : c[0] === 'plan' || c[0] === 'training' || BASE.indexOf(c[0]) >= 0 }); });
    return l;
  }
  function arrange(btn) {
    A.panel(btn, 'Cards on this screen', function () {
      var l = cards(), row = l.filter(function (c) { return c.id !== 'plan' && c.id !== 'training'; });
      function save(fn) { var n = JSON.parse(JSON.stringify(l)); fn(n); S.change(function (s) { s.profile.cards = n; }); }
      return h('div.cardlist', { key: 'l' }, l.filter(function (c) { return c.id === 'plan' || c.id === 'training'; }).concat(row).map(function (c) {
        var i = row.indexOf(c), nm = CARDS.filter(function (x) { return x[0] === c.id; })[0][1];
        function shift(by) { save(function (n) { var a = n.map(function (x) { return x.id; }).indexOf(c.id), z = n.map(function (x) { return x.id; }).indexOf(row[i + by].id), t = n[a]; n[a] = n[z]; n[z] = t; }); }
        return h('div.cardrow', { key: c.id }, h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(c.on), 'aria-label': nm, 'data-fk': 'cd-' + c.id, onclick: function () { if (!c.on && i >= 0 && row.filter(function (x) { return x.on; }).length >= MAX) { A.toast('Four fit in the row. Turn one off first'); return; } save(function (n) { n.forEach(function (x) { if (x.id === c.id) x.on = !c.on; }); }); } }, h('i')), h('span', { text: nm }),
          i > 0 ? h('button.icon-btn.small', { type: 'button', 'aria-label': 'Move ' + nm + ' left', 'data-fk': 'cu-' + c.id, onclick: function () { shift(-1); } }, icon('left')) : null, i >= 0 && i < row.length - 1 ? h('button.icon-btn.small', { type: 'button', 'aria-label': 'Move ' + nm + ' right', 'data-fk': 'cn-' + c.id, onclick: function () { shift(1); } }, icon('right')) : null);
      }));
    });
  }
  function link(text, to, fk) { return h('h2', null, h('button.headlink', { type: 'button', text: text, 'data-fk': fk || 'go-' + to, onclick: function () { A.go(to); } })); }
  A.cardHead = link;

  A.life = {
    build: function (parts) {
      el.p = parts; el.art = h('div.ringart', { 'data-own': 1 }); el.names = h('div.anames'); el.val = h('b.rval', null, '', h('small', { text: '%' })); el.sub = h('span.rsub');
      el.num = h('button.rnum', { type: 'button', 'data-fk': 'score', onclick: explain }, el.val, el.sub); el.ring = h('div.dayring', { id: 'ring' }, el.art, el.num, el.names);
      el.left = h('div.lleft'); el.mid = h('div.lmid', null, el.ring); el.train = h('section.stage.small.glass.lens', { 'aria-label': 'Today\u2019s workout' });
      el.supps = h('section.suppcard.glass.lens', { 'aria-label': 'Supplements' }); el.book = h('section.bookcard.panel.glass.lens', { 'aria-label': 'Reading' });
      ['people', 'streaks'].forEach(function (k) { el[k] = h('section.panel.glass.lens.l' + k, { 'aria-label': K.AREA_NAMES[k] || 'Streaks' }); });
      el.row = h('div.lrow'); el.edit = h('button.icon-btn.arr', { type: 'button', title: 'Choose and order these cards', 'aria-label': 'Choose and order these cards', 'data-fk': 'arrange', onclick: function () { arrange(this); } }, icon('cards'));
      [[el.train, 'workout'], [el.book, 'reading'], [el.people, 'people'], [el.streaks, 'streaks']].forEach(function (x) { x[0].addEventListener('click', function (e) { if (!e.target.closest('button, input, a, .ed') && !A.editing() && e.target.isConnected) A.go(x[1]); }); });
      buildRing(); return el.root = h('div.lifeview', null, el.left, el.mid, el.train, el.row, el.edit);
    },
    draw: function () {
      var l = cards(), on = {}, row; l.forEach(function (c) { on[c.id] = c.on; }); row = l.filter(function (c) { return c.on && c.id !== 'plan' && c.id !== 'training'; }).slice(0, MAX).map(function (c) { return { supps: el.supps, book: el.book, water: el.p.water, habits: el.p.habits, people: el.people, streaks: el.streaks }[c.id]; });
      place_(el.left, [el.p.top].concat(on.plan ? [el.p.plan] : [])); place_(el.row, row); el.train.hidden = !on.training; el.root.classList.toggle('norow', !row.length); el.root.classList.toggle('four', row.length > 3);
      drawRing(); if (on.training) A.home.stage(el.train, 4); if (on.supps) A.suppRow(el.supps); if (on.book) A.bookCard(el.book); if (on.people && A.peopleCard) A.peopleCard(el.people); if (on.streaks && A.streakCard) A.streakCard(el.streaks);
    },
    again: function () { shown = null; }, spot: function () { return el.ring; }
  };
  function place_(box, l) { var k = Array.prototype.slice.call(box.children); if (k.length !== l.length || k.some(function (x, i) { return x !== l[i]; })) box.replaceChildren.apply(box, l); }
})();

