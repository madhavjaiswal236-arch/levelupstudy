
/* Workout: today's exercises and sets with last time beside them, the rest timer, the body that lights up,
   the week, the bests and every workout before. The rules are in train.js. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, T = WP.train, ui = A.ui;
  var text = A.kept('sets') || '', names = {}, draft = {}, fresh = null, rang = 0, seek = '', weekly = true, moved = false;
  function blankUi() { return { open: null, range: 1, day: null, week: null, side: 'bests' }; }
  ui.wo = blankUi();
  function many(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function short(t, n) { return t.length > n ? t.slice(0, n - 1).trim() + '\u2026' : t; }
  function units() { var p = A.profile(); return { unit: p.weight, dist: p.dist }; }
  function W() { return S.get().workout; }
  function dayOf() { return ui.wo.day || A.today(); }
  function act(fn, said, extra) { var u = A.change(fn); if (u && said) A.toast(said, u, extra); return u; }
  function shortDay(d) { return D.label(d, null).replace(/^\w+, /, ''); }
  function setsText(l) { var s = l.map(function (x) { return T.setText(x, units()); }); return s.every(function (x) { return x === s[0]; }) ? (s.length > 1 ? s.length + ' sets of ' : '') + s[0] : s.join(', '); }
  A.setsText = setsText;

  /* what a day holds: the workout under way, or the plan before it starts */
  function liveOn(w, d) { var x = T.sessionOn(w, d); return x && !(x.sets.length === 0 && d < A.today()) ? x : null; }
  function itemsOn(w, d) { var x = liveOn(w, d), p = T.planOn(w, d); return x ? x.items : p && p !== 'rest' ? p.items : []; }
  function itemOf(w, d, id) { return itemsOn(w, d).filter(function (i) { return i.ex === id; })[0] || { sets: 0 }; }
  function reshape(d, fn, said) {
    var w = W(), x = liveOn(w, d), p = T.planOn(w, d), linked; if (p === 'rest') p = null; linked = x && x.plan && A.byId(w.plans, x.plan);
    act(function (s) { var y = s.workout, t = liveOn(y, d); if (!t && !p) t = T.ensure(y, d, S.uid, Date.now()); fn((t || A.byId(y.plans, p.id)).items); }, said,
      linked ? ['Every ' + short(linked.name, 18), function () { act(function (s) { var q = A.byId(s.workout.plans, linked.id), t = liveOn(s.workout, d); if (q && t) q.items = t.items.map(function (i) { return { ex: i.ex, sets: i.sets }; }); }, 'Changed for every ' + short(linked.name, 24)); }] : null);
  }
  function addExercise(d, id) {
    ui.wo.open = id;
    reshape(d, function (l) { if (!l.some(function (i) { return i.ex === id; })) l.push({ ex: id, sets: T.ex(W(), id).kind === 'cardio' ? 1 : 3 }); }, 'Added ' + short(T.ex(W(), id).name, 40)); A.redraw();
  }

  /* ---- logging. Also used by the sentence box on Today. ---- */
  function record(s, d, groups, now) {
    var y = s.workout, was = T.sessionOn(y, d), fin = !!was && was.done, x = T.ensure(y, d, S.uid, now), o = { ids: [], made: [], last: null, done: false };
    groups.forEach(function (g) {
      var id = g.ex.id, e;
      if (!id) { e = T.find(y, g.ex.name); if (!e) { e = { id: S.uid(), name: g.ex.name, kind: g.ex.kind || 'strength', main: [], helpers: [] }; y.exercises.push(e); o.made.push(e.id); } id = e.id; }
      o.ids = o.ids.concat(T.log(y, x, id, g.sets, S.uid, now + o.ids.length)); o.last = id;
    });
    /* pressing Finish still stands when something is added later */
    if (fin || (x.plan && !T.left(x))) x.done = o.done = true;
    return o;
  }
  A.recordSets = record;
  function logSets(groups) {
    var d = dayOf(), now = Date.now(), o, u, w, best, id, x;
    u = A.change(function (s) {
      var y = s.workout; o = record(s, d, groups, now);
      y.timer = d === A.today() && !o.done && T.ex(y, o.last).kind !== 'cardio' ? { end: now + (y.rests[o.last] || 120) * 1000, length: y.rests[o.last] || 120, ex: o.last } : null;
    });
    if (!u) return;
    w = W(); x = liveOn(w, d); draft = {}; id = o.ids[o.ids.length - 1]; fresh = id;
    ui.wo.open = T.left(x) && T.doneSets(x, o.last).length >= itemOf(w, d, o.last).sets && groups.length === 1 ? null : o.last;
    best = o.ids.some(function (k) { return T.isBest(w, k); });
    A.armSound(); A.redraw(); setTimeout(function () { if (fresh === id) { fresh = null; if (ui.view === 'workout') A.render(); } }, 900);
    A.toast((best ? 'New best: ' : o.done ? 'Workout done. ' : 'Logged ') + short(T.ex(w, o.last).name, 30) + ' ' + setsText(groups[groups.length - 1].sets), u);
    if (o.made.length) askMuscles(document.querySelector('[data-fk="x-' + o.last + '"]') || A.$('wlog'), o.made[0]);
  }
  function openId(w, d) {
    var l = itemsOn(w, d), x = liveOn(w, d), i; if (l.some(function (y) { return y.ex === ui.wo.open; })) return ui.wo.open;
    for (i = 0; i < l.length; i++) if (!x || T.doneSets(x, l[i].ex).length < l[i].sets) return l[i].ex;
    return l.length ? l[l.length - 1].ex : null;
  }
  function readNow() { var u = units(); return T.read(text, { w: W(), open: openId(W(), dayOf()), unit: u.unit, dist: u.dist, names: names }); }
  function drawReads() { var i = A.$('wlog'); if (i) A.patch(i.form.querySelector('.add-hint'), reads()); }
  /* what was understood, before anything is logged. A new exercise is only made when its button is pressed. */
  function reads() {
    var l, like = units().unit === 'kg' ? 'bench 85 x 5' : 'bench 190 x 5'; if (!text.trim()) return null; l = readNow();
    function hold(e) { e.preventDefault(); }
    function call(raw, as) { names[T.norm(raw)] = as; drawReads(); var i = A.$('wlog'); if (i && !A.touched()) i.focus(); }
    return h('ul.readings', { key: 'reads' }, l.slice(0, 5).map(function (r, i) {
      if (r.kind !== 'sets') return h('li', { key: i }, r.why ? h('b', { text: r.ex.name, dir: 'auto' }) : null, h('span', { text: r.why === 'reps' ? 'How many reps? Write it like ' + like : r.why === 'weight' ? 'Add the weight, like ' + like : (l.length > 1 ? '\u201c' + short(r.text, 30) + '\u201d: write it like ' : 'Write it like ') + like + ', or run 5 km 24:10' }));
      return h('li', { key: i }, h('b', { text: r.ex.name, dir: 'auto' }), h('span', { text: setsText(r.sets) }),
        r.isNew ? [h('button.flip', { type: 'button', key: 'n', 'data-fk': 'newex', text: 'New exercise, add it', onclick: function () { call(r.ex.name, 'new'); submit(); } }), r.like ? h('button.flip', { type: 'button', key: 'k', text: 'Use ' + r.like.name, onmousedown: hold, onclick: function () { call(r.ex.name, r.like.id); } }) : null] : null,
        r.typed ? h('button.flip', { type: 'button', key: 'w', text: 'Add \u201c' + short(r.typed, 24) + '\u201d as a new one', onmousedown: hold, onclick: function () { call(r.typed, 'new'); } }) : null);
    }), l.length > 5 ? h('li', { key: 'more' }, h('span', { text: 'and ' + (l.length - 5) + ' more' })) : null);
  }
  function submit() {
    var i = A.$('wlog'), l, b; if (!i) return; text = i.value; if (!text.trim()) { i.focus(); return; }
    l = readNow(); drawReads();
    if (!l.length || l.some(function (r) { return r.kind !== 'sets'; })) { i.focus(); return; }
    /* the first Enter only shows that it is new and moves to the button that adds it */
    if (l.some(function (r) { return r.isNew; })) { b = document.querySelector('[data-fk="newex"]'); if (b) b.focus(); return; }
    text = ''; names = {}; A.keep('sets', null); i.value = ''; i._v = ''; logSets(l); if (!A.touched() && !A.popOpen() && i.isConnected) i.focus();
  }
  function logBox() {
    return h('form.inline-add', { key: 'log', onsubmit: function (e) { e.preventDefault(); submit(); } },
      h('input.field', { type: 'text', id: 'wlog', 'data-fk': 'wlog', 'data-draft': true, value: text, placeholder: 'Type a set, like: bench ' + (units().unit === 'kg' ? '85' : '190') + ' x 5', 'aria-label': 'Log a set', maxlength: 400, autocomplete: 'off', autocapitalize: 'none', enterkeyhint: 'done', dir: 'auto', oninput: function () { text = this.value; A.keep('sets', text); drawReads(); } }),
      h('button.btn.solid', { type: 'submit', text: 'Log' }), h('div.add-hint', { 'aria-live': 'polite' }, reads()));
  }

  /* ---- the open exercise ---- */
  /* what the next set starts at: the set before it, or the same set last time */
  function guess(e, i, done, last) {
    var from = done[done.length - 1] || last[Math.min(i, last.length - 1)], o = {}; if (draft[e.id]) return draft[e.id];
    if (e.kind === 'cardio') { if (from) { if (from.d != null) { o.d = from.d; o.du = from.du; } if (from.sec) o.sec = from.sec; } return o; }
    if (e.kind === 'hold') { o.sec = (from && from.sec) || 45; return o; }
    if (from && from.w != null) { o.w = from.w; o.u = from.u; } o.r = (from && from.r) || 8; return o;
  }
  function amount(e, g, i, part, save, live) {
    var u = units(), v, step, label, add, key = e.id + part + (g.id || 'n' + i), name = { w: 'weight', r: 'reps', d: 'distance', s: 'time' }[part];
    if (part === 'w') { v = T.weightIn(g, u.unit); step = u.unit === 'kg' ? 2.5 : 5; label = v == null ? (e.kind === 'body' ? 'None' : 'Add') : T.num(v) + ' ' + u.unit; add = function (n) { var x = v == null ? (n > 0 ? (e.kind === 'body' ? step : u.unit === 'kg' ? 20 : 45) : null) : Math.max(0, v + n * step); if (x === 0 && e.kind === 'body') x = null; return { w: x, u: u.unit }; }; }
    else if (part === 'r') { v = g.r; label = String(v); add = function (n) { return { r: Math.max(1, v + n) }; }; }
    else if (part === 'd') { v = T.distIn(g, u.dist); label = v == null ? 'Add' : T.num(v) + ' ' + u.dist; add = function (n) { return { d: Math.max(0.5, Math.round(((v || (n > 0 ? 0 : 1)) + n * 0.5) * 100) / 100), du: u.dist }; }; }
    else { v = g.sec; label = v == null ? 'Add' : e.kind === 'hold' && v < 100 ? v + ' s' : T.time(v); add = function (n) { return { sec: Math.max(5, (v || 0) + n * (e.kind === 'hold' ? 5 : 60)) }; }; }
    return h('span.stp', { key: part },
      live ? h('button.sb', { type: 'button', key: 'l', 'data-fk': 'less-' + key, 'aria-label': 'Less ' + name, onclick: function () { save(add(-1)); } }, icon('minus')) : null,
      A.edit({ key: 'a-' + key, text: label, value: part === 's' ? (v == null ? '' : e.kind === 'hold' ? v : T.time(v)) : v == null ? '' : v, label: cap(name), kind: 'num', cls: 'amt', max: 12, save: function (x) {
        var n; if (part === 's') { n = /^\d+$/.test(x) ? +x * (e.kind === 'hold' ? 1 : 60) : (T.seconds(x) || [0])[0]; if (!n) return 'Type a time, like ' + (e.kind === 'hold' ? '60.' : '24:10.'); save({ sec: n }); return; }
        if (!x && part === 'w') { save({ w: null }); return; }
        n = parseFloat(x.replace(',', '.')); if (!(n >= 0) || (part !== 'w' && !n) || n > (part === 'r' ? 500 : 2000)) return 'Type a number.';
        save(part === 'w' ? { w: n, u: /kg|kilo/i.test(x) ? 'kg' : /lb|pound/i.test(x) ? 'lb' : u.unit } : part === 'r' ? { r: Math.max(1, Math.round(n)) } : { d: n, du: /mi/i.test(x) ? 'mi' : /km/i.test(x) ? 'km' : u.dist });
      } }),
      live ? h('button.sb', { type: 'button', key: 'm', 'data-fk': 'more-' + key, 'aria-label': 'More ' + name, onclick: function () { save(add(1)); } }, icon('plus')) : null);
  }
  function merge(a, b) { var o = {}, k; for (k in a) if (/^(w|u|r|d|du|sec)$/.test(k)) o[k] = a[k]; for (k in b) if (b[k] == null) delete o[k]; else o[k] = b[k]; if (o.w == null) delete o.u; return o; }
  function ready(e, g) { return e.kind === 'cardio' ? g.d != null || g.sec != null : e.kind === 'hold' ? g.sec > 0 : g.r > 0; }
  function dots(e, d) { return h('button.item-open.exdots', { type: 'button', key: 'dots', 'data-fk': 'xo-' + e.id, title: 'Change this exercise', 'aria-label': 'Change ' + e.name, onclick: function () { openEx(this, d, e.id); } }, icon('more')); }
  function openPart(w, d, it, future) {
    var e = T.ex(w, it.ex), x = liveOn(w, d), done = x ? T.doneSets(x, it.ex) : [], last = T.lastTime(w, it.ex, x && x.id, d), n = Math.max(it.sets, done.length), rows = [], best = T.bestOf(w, it.ex), i, u = units();
    var parts = e.kind === 'cardio' ? ['d', 's'] : e.kind === 'hold' ? ['s'] : ['w', 'r'], heads = { w: e.kind === 'body' ? 'Added' : 'Weight', r: 'Reps', d: 'Distance', s: 'Time' };
    for (i = 0; i < n; i++) (function (i) {
      var g = done[i], live = !g && i === done.length && !future, was = last[i] ? T.setText(last[i], u) : '\u2013', top = g && T.isBest(w, g.id); g = g || guess(e, i, done, last);
      function save(v) {
        if (!g.id) { draft[e.id] = merge(g, v); A.redraw(); return; }
        act(function (s) { s.workout.sessions.forEach(function (y) { y.sets.forEach(function (z, k) { if (z.id !== g.id) return; var m = merge(z, v); m.id = z.id; m.ex = z.ex; m.at = z.at; y.sets[k] = m; }); }); }, 'Saved');
      }
      rows.push(h('div.set' + (done[i] ? '.done' : '') + (live ? '.live' : '') + (g.id && g.id === fresh ? '.fresh' : ''), { key: g.id || 'n' + i }, h('span.num', { key: 'i', text: String(i + 1) }), h('span.was' + (top ? '.top' : ''), { key: 'w0', text: top ? 'New best' : was }),
        parts.map(function (p) { return amount(e, g, i, p, save, live); }), parts.length < 2 ? h('span', { key: 'z' }) : null,
        h('button.tick', { type: 'button', key: 't', 'data-fk': 'ws-' + i, role: 'checkbox', 'aria-checked': String(!!done[i]), disabled: future && !done[i], 'aria-label': e.name + ', set ' + (i + 1), onclick: function () {
          var l = [], k;
          if (done[i]) { draft[e.id] = merge(g, {}); act(function (s) { s.workout.sessions.forEach(function (y) { y.sets = y.sets.filter(function (z) { return z.id !== g.id; }); if (y.id === x.id) y.done = false; }); }, 'Set taken back'); return; }
          if (!ready(e, g)) { A.toast('Add a distance or a time first.'); return; }
          /* a tick further down means the ones before it were done too */
          for (k = done.length; k <= i; k++) l.push(merge(g, {}));
          logSets([{ ex: e, sets: l }]);
        } }, icon('check'))));
    })(i);
    return h('li.goal.open.exopen', { key: e.id, 'data-ex': e.id },
      h('div.exhead', { key: 'h' }, h('button.goal-title', { type: 'button', 'data-fk': 'x-' + e.id, text: e.name, title: 'Change this exercise', dir: 'auto', onclick: function () { openEx(this, d, e.id); } }),
        best ? h('span.goal-meta', { text: 'Best ' + (best.cardio ? T.num(T.distIn(best.set, u.dist)) + ' ' + u.dist + ' in ' + T.time(best.set.sec) : T.setText(best.set, u)) + ', ' + shortDay(best.date) }) : null, dots(e, d)),
      h('div.set.heads', { key: 'hd', 'aria-hidden': 'true' }, h('span', { text: 'Set' }), h('span', { text: 'Last time' }), parts.map(function (p) { return h('span', { text: heads[p] }); }), parts.length < 2 ? h('span') : null, h('span')), rows,
      h('div.setx', { key: 'sx' }, h('button.link', { type: 'button', 'data-fk': 'set-add', text: 'Add a set', onclick: function () { reshape(d, function (l) { l.forEach(function (y) { if (y.ex === e.id) y.sets = Math.min(20, Math.max(y.sets, done.length) + 1); }); }, 'Added a set'); } }),
        n > done.length && n > 1 ? h('button.link', { type: 'button', 'data-fk': 'set-less', text: 'Remove a set', onclick: function () { reshape(d, function (l) { l.forEach(function (y) { if (y.ex === e.id) y.sets = Math.max(1, y.sets - 1); }); }, 'Removed a set'); } }) : null));
  }
  function closedPart(w, d, it) {
    var e = T.ex(w, it.ex), x = liveOn(w, d), done = x ? T.doneSets(x, it.ex).length : 0, last = T.top(T.lastTime(w, it.ex, x && x.id, d)), n = Math.max(done, it.sets), i, pips = [];
    for (i = 0; i < Math.min(n, 10); i++) pips.push(h('i' + (i < done ? '.on' : '')));
    return h('li.goal.exrow', { key: e.id, 'data-ex': e.id, onpointerdown: function (ev) { carry(ev, this, '[data-ex]', e.name, function (to) { var b = to.getAttribute('data-ex'); reshape(d, function (l) { var a = l.map(function (y) { return y.ex; }), f = a.indexOf(e.id), t = a.indexOf(b); if (f < 0 || t < 0) return; l.splice(t, 0, l.splice(f, 1)[0]); }, 'New order'); }); } },
      h('button.exopenb', { type: 'button', key: 'o', 'data-fk': 'x-' + e.id, 'aria-label': 'Open ' + e.name + ', ' + done + ' of ' + many(n, 'set') + ' done', onclick: function () { if (moved) return; ui.wo.open = e.id; A.render(); } },
        h('b', { text: e.name, dir: 'auto' }), h('span.pips', null, pips), h('span.goal-meta', { text: last ? 'Last ' + T.setText(last, units()) : '' })), dots(e, d));
  }
  /* carry one thing onto another of its kind. Mouse, or a long press on a phone. */
  function carry(e, node, find, name, drop) {
    if (e.button || e.target.closest('input, .item-open')) return;
    var x = e.clientX, y = e.clientY, on = false, over = null, ghost, touch = e.pointerType === 'touch', pid = e.pointerId, timer = touch ? setTimeout(begin, 330) : 0;
    function begin() { on = true; ghost = h('div.dragghost.carry', { text: name, style: 'left:' + (x - 20) + 'px;top:' + (y - 18) + 'px' }); document.body.appendChild(ghost); document.body.classList.add('is-dragging'); node.classList.add('dragging'); }
    function stop() { clearTimeout(timer); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); document.removeEventListener('touchmove', still); if (ghost) ghost.remove(); if (over) over.classList.remove('over'); node.classList.remove('dragging'); document.body.classList.remove('is-dragging'); }
    function still(ev) { if (on) ev.preventDefault(); }
    function mv(ev) {
      if (ev.pointerId !== pid) return; var dx = ev.clientX - x, dy = ev.clientY - y, u;
      if (!on) { if (Math.abs(dx) + Math.abs(dy) < (touch ? 12 : 7)) return; if (touch) { stop(); return; } begin(); }
      ghost.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; u = document.elementFromPoint(ev.clientX, ev.clientY); u = u && u.closest(find); if (u === node) u = null;
      if (u !== over) { if (over) over.classList.remove('over'); if (u) u.classList.add('over'); over = u; }
    }
    function up(ev) { if (ev.pointerId !== pid) return; var o = over, was = on; stop(); if (!was) return; moved = true; setTimeout(function () { moved = false; }, 60); if (o) drop(o); }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', stop); document.addEventListener('touchmove', still, { passive: false });
  }

  /* ---- small windows ---- */
  function chips(label, list) { return h('div.pop-chips', { role: 'group', 'aria-label': label }, list.map(function (c) { return h('button.btn.small', { type: 'button', key: c[0], 'data-fk': 'pc-' + c[0], text: c[1], 'aria-pressed': String(c[2]), onclick: c[3] }); })); }
  function line(key, t, fn, o) { o = o || {}; return h('button.poprow' + (o.on ? '.sel' : ''), { type: 'button', key: key, 'data-fk': 'pr-' + key, 'aria-pressed': o.on == null ? null : String(!!o.on), onclick: fn }, h('span', { text: t, dir: 'auto' }), o.sub ? h('i', { text: o.sub, dir: 'auto' }) : null); }
  function muscles(id) { var e = T.ex(W(), id); return chips('Muscles', T.TWELVE.map(function (m) { var yes = e.main.indexOf(m) >= 0; return [m, cap(T.MUSCLES[m]), yes, function () { S.change(function (s) { var x = own(s, id); x.main = yes ? x.main.filter(function (k) { return k !== m; }) : x.main.concat(m); }); }]; })); }
  /* an exercise from the list becomes the person's own copy the first time it is changed */
  function own(s, id) { var x = A.byId(s.workout.exercises, id), l; if (x) return x; l = T.ex(s.workout, id); x = { id: id, name: l.name, kind: l.kind, main: l.main.slice(), helpers: l.helpers.slice() }; s.workout.exercises.push(x); return x; }
  function askMuscles(anchor, id) {
    if (anchor) A.panel(anchor, 'Which muscles', function () { return [h('h3', { key: 't', text: 'What does ' + short(T.ex(W(), id).name, 30) + ' work?' }), muscles(id), h('div.pop-foot', { key: 'f' }, h('button.btn.small.solid', { type: 'button', text: 'Done', onclick: function () { A.closePop(true); } }))]; });
  }
  function openEx(anchor, d, id) {
    A.panel(anchor, 'Exercise', function () {
      var w = W(), e = T.ex(w, id), l = itemsOn(w, d), at = l.map(function (i) { return i.ex; }).indexOf(id), x = liveOn(w, d), past = T.history(w, id, x && x.id).slice(0, 4);
      function mv(by, t) { return at + by < 0 || at + by >= l.length ? null : h('button.btn.small', { type: 'button', key: t, text: t, onclick: function () { reshape(d, function (q) { q.splice(at + by, 0, q.splice(at, 1)[0]); }, 'New order'); } }); }
      return [h('input.field', { type: 'text', key: 't', 'data-fk': 'ex-name', value: e.name, 'aria-label': 'Exercise', maxlength: 80, dir: 'auto', onkeydown: function (ev) { if (ev.key === 'Enter') this.blur(); }, onchange: function () { var v = this.value.trim(); if (v) act(function (s) { own(s, id).name = v; }, 'Renamed'); else this.value = e.name; } }),
        h('div.pop-two', { key: 'r' }, h('label', null, h('span', { text: 'Rest after a set' }), h('input.field', { type: 'text', 'data-fk': 'ex-rest', value: T.time(w.rests[id] || 120), maxlength: 8, onkeydown: function (ev) { if (ev.key === 'Enter') this.blur(); }, onchange: function () { var v = this.value.trim(), n = /^\d+$/.test(v) ? (+v <= 10 ? +v * 60 : +v) : (T.seconds(v) || [0])[0]; if (!(n >= 5 && n <= 3600)) { this.value = T.time(w.rests[id] || 120); A.toast('Type a time, like 1:30.'); return; } act(function (s) { s.workout.rests[id] = n; }, 'Saved'); this.value = T.time(n); } })),
          h('label', null, h('span', { text: 'Counted in' }), h('select.field', { 'data-fk': 'ex-kind', onchange: function () { var v = this.value; act(function (s) { own(s, id).kind = v; }, 'Saved'); } }, [['strength', 'Weight and reps'], ['body', 'Reps'], ['hold', 'Seconds'], ['cardio', 'Distance and time']].map(function (o) { return h('option', { value: o[0], text: o[1], selected: e.kind === o[0] }); })))),
        h('h3', { key: 'm', text: 'Muscles' }), muscles(id),
        past.length ? [h('h3', { key: 'b', text: 'Before' }), h('div.poplist', { key: 'p' }, past.map(function (s) { return line('h' + s.id, shortDay(s.date), function () { goDay(s.date, id); }, { sub: T.doneSets(s, id).map(function (q) { return T.setText(q, units(), true); }).join(', ') }); }))] : null,
        at < 0 ? null : h('div.pop-foot', { key: 'o' }, mv(-1, 'Move up'), mv(1, 'Move down'), h('button.btn.small.danger', { type: 'button', key: 'x', text: 'Take it out', onclick: function () { A.closePop(); reshape(d, function (q) { var k = q.map(function (i) { return i.ex; }).indexOf(id); if (k >= 0) q.splice(k, 1); }, 'Took out ' + short(e.name, 40)); } }))];
    });
  }
  function pickExercise(anchor, d, muscle) {
    seek = ''; A.panel(anchor, 'Add an exercise', function () {
      var w = W(), q = seek.trim().toLowerCase(), has = itemsOn(w, d).map(function (i) { return i.ex; }), hit = q && T.find(w, q);
      var l = T.all(w).filter(function (e) { return has.indexOf(e.id) < 0 && (!muscle || q || e.main.indexOf(muscle) >= 0) && (!q || e.name.toLowerCase().indexOf(q) >= 0 || (e.words || []).some(function (x) { return x.indexOf(q) === 0; })); });
      function take(id) { A.closePop(); addExercise(d, id); }
      function make() { var id = S.uid(), n = cap(seek.trim()); A.closePop(); S.change(function (s) { s.workout.exercises.push({ id: id, name: n, kind: 'strength', main: [], helpers: [] }); }); addExercise(d, id); askMuscles(document.querySelector('[data-fk="x-' + id + '"]'), id); }
      return [h('input.field', { type: 'text', key: 'q', 'data-first': 1, 'data-draft': true, 'data-fk': 'ex-q', value: seek, placeholder: muscle ? cap(T.MUSCLES[muscle]) + ', or type a name' : 'Find one or type a new name', 'aria-label': 'Exercise', maxlength: 60, dir: 'auto', autocomplete: 'off', oninput: function () { seek = this.value; A.popRedraw(); }, onkeydown: function (e) { if (e.key !== 'Enter') return; e.preventDefault(); if (hit && has.indexOf(hit.id) < 0) take(hit.id); else if (l.length === 1) take(l[0].id); else if (q && !hit) make(); } }),
        h('div.poplist.tall', { key: 'l' }, q && !hit ? line('new', 'Add \u201c' + short(seek.trim(), 30) + '\u201d', make) : null, hit && has.indexOf(hit.id) >= 0 ? h('p.dim', { key: 'in', text: hit.name + ' is already in this workout' }) : null, l.map(function (e) { return line(e.id, e.name, function () { take(e.id); }, { sub: e.main.map(function (m) { return T.MUSCLES[m]; }).slice(0, 2).join(', ') }); }))];
    });
  }

  /* ---- what a day is ---- */
  function setDay(d, make, said) {
    act(function (s) {
      var w = s.workout, v = make(w), x = T.sessionOn(w, d); if (x && !x.sets.length) w.sessions = w.sessions.filter(function (y) { return y !== x; });
      if (weekly) { if (v) w.week[D.dow(d)] = v; else delete w.week[D.dow(d)]; delete w.dates[d]; } else if (v || w.week[D.dow(d)]) w.dates[d] = v; else delete w.dates[d];
    }, said);
  }
  function newPlan(w, name, items) { var p = { id: S.uid(), name: name, items: items || [] }; w.plans.push(p); return p.id; }
  function useReady(d, r) { setDay(d, function (w) { return newPlan(w, r.name, r.items.map(function (i) { return { ex: i.ex, sets: i.sets }; })); }, r.name + (weekly ? ' is on ' + D.DAY_NAMES[D.dow(d)] + 's now' : ' is on for ' + A.near(d))); ui.wo.open = null; }
  function chooseDay(anchor, d) {
    weekly = !(d in W().dates);
    A.panel(anchor, D.label(d, A.today(), { long: true }), function () {
      var w = W(), p = T.planOn(w, d), taken = w.plans.map(function (x) { return x.name.toLowerCase(); }), dn = D.DAY_NAMES[D.dow(d)], x = T.sessionOn(w, d), logged = x && x.sets.length;
      function to(v, said) { return function () { setDay(d, function () { return v; }, said); }; }
      return [h('h3', { key: 't', text: D.label(d, null, { long: true, plain: true }) }),
        h('div.seg', { key: 's', role: 'group', 'aria-label': 'Repeat' }, [[true, 'Every ' + dn], [false, 'Just this day']].map(function (o) { return h('button', { type: 'button', text: o[1], 'data-fk': 'wk-' + o[0], 'aria-pressed': String(weekly === o[0]), onclick: function () { weekly = o[0]; A.popRedraw(); } }); })),
        h('div.poplist.tall', { key: 'o' }, w.plans.map(function (y) { return line(y.id, y.name, to(y.id, short(y.name, 30) + ' on ' + dn), { on: p && p.id === y.id, sub: many(T.setsIn(y.items), 'set') }); }),
          line('rest', 'Rest', to('rest', 'Rest on ' + dn), { on: p === 'rest' }), p ? line('none', 'Nothing', to(null, dn + ' is empty'), { on: false }) : null,
          T.READY.filter(function (r) { return taken.indexOf(r.name.toLowerCase()) < 0; }).map(function (r) { return line('r' + r.name, 'Add ' + r.name, function () { useReady(d, r); }, { sub: r.items.length > 1 ? r.items.map(function (i) { return T.ex(w, i.ex).name; }).slice(0, 2).join(', ') : '' }); })),
        h('form.inline-add', { key: 'f', onsubmit: function (e) { e.preventDefault(); var i = this.querySelector('input'), v = i.value.trim(); if (!v) { i.focus(); return; } i.value = ''; i._v = ''; A.closePop(); setDay(d, function (y) { return newPlan(y, cap(v).slice(0, 80)); }, short(v, 30) + ' on ' + dn); goDay(d); } }, h('input.field', { type: 'text', 'data-draft': true, 'data-fk': 'plan-new', placeholder: 'Or name a new one', 'aria-label': 'Name a new workout', maxlength: 60, dir: 'auto', autocomplete: 'off' }), h('button.btn.small', { type: 'submit', text: 'Add' })),
        d !== dayOf() || (p && p !== 'rest') ? h('div.pop-foot', { key: 'g' }, d !== dayOf() ? h('button.btn.small', { type: 'button', key: 'go', 'data-fk': 'pd-open', text: logged ? 'See this workout' : 'Open this day', onclick: function () { goDay(d); } }) : null,
          p && p !== 'rest' ? h('button.btn.small.danger', { type: 'button', key: 'del', text: 'Delete ' + short(p.name, 18), title: 'Delete ' + p.name + ' from every day', onclick: function () { A.closePop(); act(function (s) { var y = s.workout; y.plans = y.plans.filter(function (q) { return q.id !== p.id; }); [y.week, y.dates].forEach(function (o) { Object.keys(o).forEach(function (k) { if (o[k] === p.id) delete o[k]; }); }); }, 'Deleted ' + short(p.name, 40)); } }) : null) : null];
    });
  }
  function goDay(d, ex) { A.closePop(); ui.wo.day = d === A.today() ? null : d; ui.wo.week = null; ui.wo.open = ex || null; if (ui.view !== 'workout') A.go('workout'); else { A.$('main').scrollTop = 0; A.redraw(); }
    var row = document.querySelector(ex ? '.exopen' : '.workoutview .title'); if (row) { row.scrollIntoView({ block: 'nearest' }); if (row.animate) row.animate([{ backgroundColor: 'rgba(' + getComputedStyle(document.documentElement).getPropertyValue('--rgb') + ', .32)' }, {}], { duration: 700, easing: 'ease-out' }); }
  }
  A.openWorkout = goDay; A.chooseWorkout = chooseDay; A.exerciseName = function (id) { return T.ex(W(), id).name; };

  /* ---- the rest timer ---- */
  function restLeft(t) { return Math.ceil((t.end - Date.now()) / 1000); }
  function timerPart(w) {
    var t = w.timer, n; if (!t || (n = restLeft(t)) < -600) return null;
    return h('div.rest', { key: 'rt' }, h('span.dim', { text: 'Rest' }), h('b', { id: 'rt', role: 'timer', text: n > 0 ? T.time(n) : 'Go' }),
      h('button.btn.small', { type: 'button', 'data-fk': 'rt-30', text: '+30 s', 'aria-label': 'Add 30 seconds', onclick: function () { S.change(function (s) { var y = s.workout.timer; if (!y) return; y.end = Math.max(y.end, Date.now()) + 3e4; y.length += 30; }); } }),
      h('button.btn.small', { type: 'button', 'data-fk': 'rt-x', text: 'Skip', onclick: function () { S.change(function (s) { s.workout.timer = null; }); } }));
  }
  setInterval(function () {
    var t = W().timer, n, el, x; if (!t) return; n = restLeft(t); el = A.$('rt'); if (el) { x = n > 0 ? T.time(n) : 'Go'; if (el.textContent !== x) el.textContent = x; }
    if (n <= 0 && rang !== t.end) { rang = t.end; if (n > -5) { A.chime(); A.notify('Rest is over', T.ex(W(), t.ex).name); } }
  }, 250);

  /* ---- the week, the bests, and every workout before ---- */
  function weekPart(s, w, t) {
    var ws = s.profile.weekStart, from = ui.wo.week || D.startOfWeek(dayOf(), ws), now = D.startOfWeek(t, ws), o = T.week(w, from, t), v = T.volume(o.sets, s.profile.weight), e = D.addDays(from, 6);
    function shift(n) { ui.wo.week = D.addDays(from, n * 7); A.closePop(); A.render(); }
    return h('section.panel.glass.lens.wkweek', { key: 'wk', 'aria-label': 'Workout week' },
      h('div.head', null, h('h2', { text: from === now ? 'This week' : D.MONTH_SHORT[D.parts(from).m - 1] + ' ' + D.parts(from).d + ' \u2013 ' + D.MONTH_SHORT[D.parts(e).m - 1] + ' ' + D.parts(e).d }), h('span.meta', { text: o.planned ? o.done + ' of ' + o.planned + ' done' + (v ? ', ' + T.num(v) + ' ' + s.profile.weight + ' lifted' : '') : '' }), h('span.grow'),
        h('span.bar-nav', null, from !== now ? h('button.btn.small', { type: 'button', key: 'n', 'data-fk': 'wo-now', text: 'This week', onclick: function () { ui.wo.week = now; A.render(); } }) : null,
          h('button.icon-btn.small', { type: 'button', key: 'p', 'aria-label': 'Week before', 'data-fk': 'wo-prev', onclick: function () { shift(-1); } }, icon('left')), h('button.icon-btn.small', { type: 'button', key: 'x', 'aria-label': 'Next week', 'data-fk': 'wo-next', onclick: function () { shift(1); } }, icon('right')))),
      h('ol.wkd', null, o.days.map(function (x) {
        var p = x.plan, n, sub = '', name, done = T.isDone(x.session), run, has = x.session && x.session.sets.length;
        if (has) { name = x.session.name; run = x.session.sets.filter(function (y) { return y.d; }); sub = done ? (run.length === x.session.sets.length ? T.num(run.reduce(function (a, y) { return a + T.distIn(y, s.profile.dist); }, 0)) + ' ' + s.profile.dist : many(x.session.sets.length, 'set')) : x.session.sets.length + ' of ' + many(Math.max(T.setsIn(x.session.items), x.session.sets.length), 'set'); }
        else if (p === 'rest') name = 'Rest'; else if (p) { name = p.name; n = T.setsIn(x.session ? x.session.items : p.items); sub = n > 1 ? many(n, 'set') : n ? '' : 'No exercises'; } else name = 'Choose';
        return h('li' + (x.date === t ? '.now' : '') + ((!p || p === 'rest') && !has ? '.off' : '') + (x.date === dayOf() && x.date !== t ? '.at' : ''), { key: x.date, 'data-wday': x.date, onpointerdown: function (e) { carry(e, this, '[data-wday]', name, function (to) { swapDays(x.date, to.getAttribute('data-wday')); }); } },
          h('button', { type: 'button', 'data-fk': 'wd-' + x.date, title: has ? 'See this workout' : 'Choose what this day is', 'aria-label': D.label(x.date, t, { long: true }) + ', ' + name + (done ? ', done' : ''), onclick: function () { if (moved) return; if (has && x.date !== dayOf()) goDay(x.date); else chooseDay(this, x.date); } },
            h('small', null, D.DAY_SHORT[D.dow(x.date)] + ' ' + D.parts(x.date).d, done ? icon('check') : null), h('b', { text: name, dir: 'auto' }), h('span', { text: sub || '\u00a0' })));
      })));
  }
  function swapDays(a, b) {
    act(function (s) {
      var w = s.workout, x = T.planOn(w, a), y = T.planOn(w, b); function v(p) { return !p ? null : p === 'rest' ? 'rest' : p.id; }
      if (a in w.dates || b in w.dates || D.dow(a) === D.dow(b)) { w.dates[a] = v(y); w.dates[b] = v(x); }
      else [[a, y], [b, x]].forEach(function (z) { if (z[1]) w.week[D.dow(z[0])] = v(z[1]); else delete w.week[D.dow(z[0])]; });
      w.sessions = w.sessions.filter(function (q) { return q.sets.length || (q.date !== a && q.date !== b); });
    }, 'Swapped ' + D.DAY_NAMES[D.dow(a)] + ' and ' + D.DAY_NAMES[D.dow(b)]);
  }
  function recordPart(w) {
    var u = units(), side = ui.wo.side, b, past, body;
    if (side === 'bests') {
      b = T.bests(w);
      body = b.length ? h('ul.list.scroll', { key: 'b' }, b.map(function (x) {
        var e = T.ex(w, x.ex); return h('li', { key: x.ex + (x.cardio ? x.set.d : '') }, h('button.result', { type: 'button', 'data-fk': 'pb-' + x.set.id, title: 'See that workout', onclick: function () { goDay(x.date, x.ex); } }, h('span.item-title', { text: x.cardio ? T.num(T.distIn(x.set, u.dist)) + ' ' + u.dist + ' ' + e.name.toLowerCase() : e.name, dir: 'auto' }), h('b', { text: x.cardio ? T.time(x.set.sec) : T.setText(x.set, u) }), h('span.dim', { text: shortDay(x.date) })));
      })) : h('p.empty', { key: 'e', text: 'Your heaviest sets and fastest runs show here.' });
    } else {
      past = w.sessions.filter(function (s) { return s.sets.length; }).sort(function (x, y) { return x.date < y.date ? 1 : -1; });
      body = past.length ? h('ul.list.scroll', { key: 'h' }, past.slice(0, 200).map(function (s) { var v = T.volume(s.sets, u.unit); return h('li', { key: s.id }, h('button.result', { type: 'button', 'data-fk': 'wh-' + s.id, onclick: function () { goDay(s.date); } }, h('span.item-title', { text: s.name, dir: 'auto' }), h('b', { text: v ? T.num(v) + ' ' + u.unit : many(s.sets.length, 'set') }), h('span.dim', { text: shortDay(s.date) }))); }))
        : h('p.empty', { key: 'e2', text: 'Workouts you log are kept here.' });
    }
    return h('section.panel.glass.lens.wkrec', { key: 'rec', 'aria-label': 'Bests and history' }, h('div.seg', { role: 'group', 'aria-label': 'Show' }, [['bests', 'Personal bests'], ['past', 'History']].map(function (o) { return h('button', { type: 'button', text: o[1], 'data-fk': 'wr-' + o[0], 'aria-pressed': String(side === o[0]), onclick: function () { ui.wo.side = o[0]; A.render(); } }); })), body);
  }
  function bodyPart(w, d) {
    var r = ui.wo.range, lit = T.body(w, d, r), text = T.caption(w, d, r, units());
    return h('section.panel.glass.lens.wkbody', { key: 'body', 'aria-label': 'Muscles worked' },
      h('div.seg', { role: 'group', 'aria-label': 'Which days' }, [[1, d === A.today() ? 'Today' : 'This day'], [7, 'Last 7 days'], [30, 'Last 30']].map(function (x) { return h('button', { type: 'button', 'data-fk': 'rg-' + x[0], 'aria-pressed': String(r === x[0]), text: x[1], onclick: function () { ui.wo.range = x[0]; A.render(); } }); })),
      h('div.figs', { onclick: function (e) { var m = e.target.closest('.hits path'); if (m) pickExercise(m, d, m.getAttribute('data-m')); } }, A.figure('front', lit, true, 'Front of the body. ' + text), A.figure('back', lit, true, 'Back of the body')), h('p.ysum', { text: text }));
  }

  A.views.workout = {
    render: function (box) {
      var s = S.get(), w = s.workout, t = A.today(), d = dayOf(), x = liveOn(w, d), p = T.planOn(w, d), items = itemsOn(w, d), future = d > t, op = openId(w, d), n = x ? x.sets.length : 0, of = Math.max(T.setsIn(items), n);
      var empty = !x && (!p || p === 'rest'), name = x ? x.name : p === 'rest' ? 'Rest day' : p ? p.name : 'What are you training' + (d === t ? ' today?' : '?'), vol = x ? T.volume(x.sets, s.profile.weight) : 0;
      var state = empty ? '' : x && T.isDone(x) ? many(n, 'set') + ' done' + (vol ? ', ' + T.num(vol) + ' ' + s.profile.weight : '') : of ? n + ' of ' + many(of, 'set') + ' done' : 'No exercises yet';
      function rename(v) { if (!v) return 'It needs a name.'; act(function (q) { var y = q.workout, z = liveOn(y, d), k = z ? z.plan : p && p.id, l = k && A.byId(y.plans, k); if (z) z.name = v.slice(0, 80); if (l) l.name = v.slice(0, 80); }, 'Renamed'); }
      function finish() { var on = !x.done; act(function (q) { T.sessionOn(q.workout, d).done = on; q.workout.timer = null; }, on ? 'Workout done, ' + many(n, 'set') : 'Open again'); }
      var ready = w.plans.concat(T.READY.filter(function (r) { return !w.plans.some(function (q) { return q.name.toLowerCase() === r.name.toLowerCase(); }); }));
      A.patch(box, h('div.pageview.workoutview', null,
        h('div.bar', { key: 'bar' }, h('h1.title.fadein', { key: 't' }, empty ? name : A.edit({ key: 'w-name', text: name, value: name, label: 'Workout', cls: 'fill', max: 80, title: 'Rename', save: rename })),
          h('span.meta', { key: 'm' }, d !== t ? A.dayButton({ fk: 'wo-day', date: d, text: D.label(d, t), title: 'Go to a day', pick: function (v) { if (v) goDay(v); } }) : null, d !== t && state ? ' \u00b7 ' : '', state), h('span.grow', { key: 'g' }),
          d === t ? timerPart(w) : h('button.btn', { type: 'button', key: 'bk', 'data-fk': 'wo-today', text: 'Back to today', onclick: function () { goDay(t); } }),
          n && !future ? h('button.btn' + (T.isDone(x) ? '' : '.solid'), { type: 'button', key: x.done ? 'again' : 'fin', 'data-fk': 'w-fin', text: x.done ? 'Open again' : 'Finish', onclick: finish }) : null),
        h('div.two.wkmain', { key: 'two' },
          h('section.panel.glass.lens.tall', { key: 'list', 'aria-label': 'Exercises', onclick: function (e) { var i = A.$('wlog'); if (i && !e.target.closest('button, input, li, a, .ed') && !A.editing()) i.focus(); } }, future ? null : logBox(),
            empty ? h('ul.goals.scroll', { key: 'rd' }, ready.map(function (r) {
              return h('li.goal.exrow', { key: r.id || r.name }, h('button.exopenb.readyb', { type: 'button', 'data-fk': 'rdy-' + (r.id || r.name), onclick: function () { if (r.id) { weekly = false; setDay(d, function () { return r.id; }, short(r.name, 40) + ' is on for ' + A.near(d)); } else { weekly = true; useReady(d, r); } } }, h('b', { text: r.name, dir: 'auto' }), h('span.goal-meta', { text: r.items.map(function (i) { return T.ex(w, i.ex).name; }).join(', ').replace(/^Run$/, 'Distance and time') || 'No exercises yet' })));
            }), h('li.goal.exrow', { key: 'own' }, h('button.exopenb.readyb', { type: 'button', 'data-fk': 'rdy-own', onclick: function () { chooseDay(this, d); var i = document.querySelector('[data-fk="plan-new"]'); if (i) i.focus(); } }, h('b', { text: 'Make your own' }), h('span.goal-meta', { text: 'Name it, then add exercises' }))))
              : h('ul.goals.scroll', { key: 'exs' }, items.map(function (it) { return it.ex === op ? openPart(w, d, it, future) : closedPart(w, d, it); }), h('li', { key: 'add' }, h('button.btn', { type: 'button', 'data-fk': 'ex-add', onclick: function () { pickExercise(this, d); } }, icon('plus'), 'Add an exercise')))),
          bodyPart(w, d)),
        h('div.two.wklow', { key: 'low' }, weekPart(s, w, t), recordPart(w))));
      A.lightUp(box);
    },
    reset: function () { text = ''; names = {}; draft = {}; ui.wo = blankUi(); },
    dayChange: function () { ui.wo.week = null; },
    escape: function (target) { if (target && target.id === 'wlog' && target.value) { text = target.value = ''; A.keep('sets', null); drawReads(); } else if (ui.wo.day) goDay(A.today()); else A.go('training'); }
  };
})();

