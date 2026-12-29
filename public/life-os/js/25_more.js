
/* Goals, Habits, Focus, Journal, Settings and the first run. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, P = WP.parse, ui = A.ui;
  function fmtNum(n) { return (+n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function seg(label, options, value, onpick, fk) {
    return h('div.seg', { role: 'group', 'aria-label': label }, options.map(function (o) {
      return h('button', { type: 'button', text: o[1], 'aria-pressed': String(o[0] === value), 'data-fk': fk + '-' + o[0], onclick: function () { onpick(o[0]); } });
    }));
  }
  /* an empty list offers a few to start from: a tap puts the words in the box above, ready to change or add */
  function starter(title, ideas, fk) {
    return h('div.starter', { key: 'none' }, h('h2', { text: title }), h('div.known', null, ideas.map(function (n) { return h('button.chip', { type: 'button', text: n, onclick: function () { var i = document.querySelector('[data-fk="' + fk + '"]'); if (!i) return; i.value = n; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); } }); })));
  }
  function bar(title, extra) { return h('div.bar', null, h('h1.title.fadein', { text: title, dir: 'auto' }), extra || null); }

  /* ================= Goals ================= */
  function splitUnit(unit) { var m = /^[$\u20ac\u00a3\u00a5]/.exec(unit || ''); return { sym: m ? m[0] : '', rest: (unit || '').slice(m ? 1 : 0).trim() }; }
  function amount(n, unit, bare) { var u = splitUnit(unit); return u.sym + fmtNum(n) + (!bare && u.rest ? ' ' + u.rest : ''); }
  function parseTarget(text) {
    var m = /^\s*([$\u20ac\u00a3\u00a5]?)\s*(\d[\d,]*(?:\.\d+)?)\s*(?:(k|m)(?![a-z]))?\s*(.*)$/i.exec(text || '');
    if (!m) return null;
    var n = parseFloat(m[2].replace(/,/g, '')); if (m[3]) n *= /k/i.test(m[3]) ? 1e3 : 1e6;
    if (!(n > 0) || !isFinite(n)) return null;
    return { n: n, unit: (m[1] || '') + m[4].trim().slice(0, 28) };
  }
  function habitCount(id, year) {
    var hb = A.byId(S.get().habits, id); if (!hb) return null;
    return Object.keys(hb.log).filter(function (d) { return +d.slice(0, 4) === year; }).length;
  }
  function progress(g) {
    var year = A.planYear(), linked = g.habitId ? habitCount(g.habitId, year) : null, done;
    if (g.target) { var have = linked != null ? linked : g.target.have; return { frac: Math.min(1, have / g.target.n), have: have, text: amount(have, g.target.unit, true) + ' of ' + amount(g.target.n, g.target.unit) }; }
    if (linked != null) return { frac: null, text: linked + (linked === 1 ? ' time' : ' times') + ' in ' + year };
    if (g.steps.length) { done = g.steps.filter(function (s) { return s.done; }).length; return { frac: done / g.steps.length, text: done + ' of ' + g.steps.length + (g.steps.length === 1 ? ' step' : ' steps') }; }
    return { frac: null, text: '' };
  }
  function goalChange(id, fn, msg) {
    var undo = A.change(function (s) { var g = A.byId(s.goals, id); if (g) fn(g, s); });
    if (undo && msg) A.toast(msg, undo);
  }
  var stepDrafts = A.kept('steps') || {}, goalDraft = A.kept('goal') || '';
  function noteStep(id, v) { if (v) stepDrafts[id] = v; else delete stepDrafts[id]; A.keep('steps', Object.keys(stepDrafts).length ? stepDrafts : null); }
  /* the count, the number to reach and the words of a step can be changed where they stand */
  function setHave(x, n) { var was = x.target.have; x.target.have = Math.max(0, Math.round(n * 100) / 100); if (x.target.have > was) { x.marks = x.marks || {}; x.marks[A.today()] = 1; } }
  function editHave(g) {
    return A.edit({ key: 'gh-' + g.id, text: amount(g.target.have, g.target.unit, true), value: fmtNum(g.target.have), label: 'So far', kind: 'num', max: 14, title: 'Change how far you are', save: function (v) {
      var p = v === '0' || v === '' ? { n: 0 } : parseTarget(v); if (!p) return 'Type a number, like 12.';
      goalChange(g.id, function (x) { if (x.target) setHave(x, p.n); }, 'Now ' + amount(p.n, g.target.unit));
    } });
  }
  function editTarget(g) {
    var now = amount(g.target.n, g.target.unit);
    return A.edit({ key: 'gt2-' + g.id, text: now, value: now, label: 'Number to reach', max: 40, cls: 'knum', title: 'Change the number to reach', save: function (v) {
      var p = parseTarget(v); if (!p) return 'Type a number, like 100 workouts.';
      if (!p.unit) p.unit = g.target.unit;
      goalChange(g.id, function (x) { if (x.target) { x.target.n = p.n; x.target.unit = p.unit; } }, 'Now ' + amount(p.n, p.unit));
    } });
  }
  function goalRow(g) {
    var open = ui.goalOpen === g.id, pr = progress(g), t = A.today(), next = g.steps.filter(function (s) { return !s.done; })[0];
    function flip() { ui.goalOpen = open ? null : g.id; A.render(); }
    var counted = g.habitId && habitCount(g.habitId, A.planYear()) != null, extra = [g.month ? 'by ' + D.MONTH_NAMES[g.month - 1] : '', pr.frac === 1 ? 'reached' : ''].filter(Boolean);
    var head = h('div.goal-head', { onclick: function (e) { if (!e.target.closest('button, input')) flip(); } },
      h('button.goal-title', { type: 'button', 'aria-expanded': String(open), 'data-fk': 'goal-' + g.id, text: g.title, dir: 'auto', onclick: flip }),
      pr.frac != null ? h('b.goal-pct', { text: Math.round(pr.frac * 100) + '%', 'aria-hidden': 'true' }) : null,
      h('span.goal-meta', null, g.target ? [counted ? pr.text.split(' of ')[0] : editHave(g), ' of ', editTarget(g)] : pr.text, extra.length ? (pr.text ? ' \u00b7 ' : '') + extra.join(' \u00b7 ') : ''),
      pr.frac != null ? h('span.pbar', { role: 'img', 'aria-label': Math.round(pr.frac * 100) + ' percent' }, h('i', { style: 'width:' + (pr.frac * 100).toFixed(1) + '%' })) : null,
      !open && next ? h('span.goal-next', null, h('span.dim', { text: 'Next: ' }), h('span', { text: next.text, dir: 'auto' })) : null);
    if (!open) return h('li.goal', { key: 'goal-' + g.id, 'data-gid': g.id }, head);
    var linked = g.habitId && A.byId(S.get().habits, g.habitId);
    var liveTitle = A.liveBox({ key: 'gt-' + g.id, get: function () { return (A.byId(S.get().goals, g.id) || g).title; }, set: function (s, v) { var x = A.byId(s.goals, g.id); if (x) x.title = v; }, ok: function (v) { return !!v; } });
    var liveWhy = A.liveBox({ key: 'gw-' + g.id, get: function () { return (A.byId(S.get().goals, g.id) || g).why || ''; }, set: function (s, v) { var x = A.byId(s.goals, g.id); if (x) x.why = v; } });
    var title = h('input.field', { type: 'text', value: g.title, 'aria-label': 'Goal', 'data-fk': 'gt-' + g.id, maxlength: 300, dir: 'auto', oninput: liveTitle.input, onchange: liveTitle.change });
    var why = h('textarea.field', { rows: 2, value: g.why || '', placeholder: 'Why this matters to you', 'aria-label': 'Why this matters to you', 'data-fk': 'gw-' + g.id, maxlength: 1000, dir: 'auto', oninput: liveWhy.input, onchange: liveWhy.change });
    var stepIn = h('input.field', { type: 'text', value: stepDrafts[g.id] || '', placeholder: 'Add a step', 'aria-label': 'Add a step', 'data-fk': 'gs-' + g.id, 'data-draft': true, maxlength: 300, dir: 'auto', enterkeyhint: 'done', oninput: function () { noteStep(g.id, this.value); } });
    var tgt = h('input.field', { type: 'text', value: g.target ? amount(g.target.n, g.target.unit) : '', placeholder: '100 workouts', 'aria-label': 'Number to reach, like 100 workouts or $20,000 saved', 'data-fk': 'gn-' + g.id, maxlength: 40, onchange: function () {
      var p = parseTarget(this.value);
      goalChange(g.id, function (x) { x.target = p ? { n: p.n, unit: p.unit, have: x.target ? x.target.have : 0 } : null; }, 'Saved');
    } });
    function bump(by) { goalChange(g.id, function (x) { if (!x.target) return; x.target.have = Math.max(0, Math.round((x.target.have + by) * 100) / 100); if (by > 0) { x.marks = x.marks || {}; x.marks[t] = 1; } }); }
    var have = h('input.field.num', { type: 'text', inputmode: 'decimal', value: g.target ? fmtNum(g.target.have) : '', 'aria-label': 'How many so far', 'data-fk': 'gso-' + g.id, onchange: function () {
      var n = parseFloat(String(this.value).replace(/[^\d.]/g, ''));
      goalChange(g.id, function (x) { if (x.target) setHave(x, n >= 0 ? n : 0); }, 'Saved');
    } });
    return h('li.goal.open', { key: 'goal-' + g.id, 'data-gid': g.id }, head, h('div.goal-detail', null,
      title, why,
      h('ul.list.steps', null, g.steps.map(function (st) {
        return h('li.item' + (st.done ? '.done' : ''), { key: 'st-' + st.id },
          h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(st.done), 'aria-label': st.text, 'data-fk': 'st-' + st.id, onclick: function () { goalChange(g.id, function (x) { var s = A.byId(x.steps, st.id); if (s) { s.done = !s.done; s.doneAt = s.done ? t : null; } }); } }, icon('check')),
          A.edit({ key: 'sp-' + st.id, text: st.text, value: st.text, label: 'Step', cls: 'fill item-title', max: 300, title: 'Change', save: function (v) { if (!v) return 'It needs a few words.'; goalChange(g.id, function (x) { var s = A.byId(x.steps, st.id); if (s) s.text = v; }, 'Saved'); } }),
          h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove step: ' + st.text, 'data-fk': 'sx-' + st.id, onclick: function () { goalChange(g.id, function (x) { x.steps = x.steps.filter(function (s) { return s.id !== st.id; }); }, 'Step removed'); } }, icon('x')));
      })),
      h('form.inline-add', { onsubmit: function (e) {
        e.preventDefault(); var i = this.querySelector('input'), v = i.value.trim(); if (!v) { i.focus(); return; }
        noteStep(g.id, ''); i.value = '';
        goalChange(g.id, function (x) { x.steps.push({ id: S.uid(), text: v, done: false, doneAt: null }); }, 'Step added');
        i.focus();
      } }, stepIn, h('button.btn', { type: 'submit', text: 'Add step' })),
      h('div.goal-grid', null,
        h('label.gcell', { key: 'c-num' }, h('span', { text: 'Number to reach' }), tgt),
        g.target && !linked ? h('div.gcell', { key: 'c-have' }, h('span', { text: 'So far' }), h('div.stepper', null,
          h('button.icon-btn', { type: 'button', 'aria-label': 'One less', 'data-fk': 'gm-' + g.id, onclick: function () { bump(-1); } }, h('b', { text: '\u2212' })), have,
          h('button.icon-btn', { type: 'button', 'aria-label': 'One more', 'data-fk': 'gp-' + g.id, onclick: function () { bump(1); } }, icon('plus')))) : g.target && linked ? h('div.gcell', { key: 'c-counted' }, h('span', { text: 'So far' }), h('p.fixed', { text: fmtNum(progress(g).have) + ', counted from the habit' })) : null,
        h('label.gcell', { key: 'c-habit' }, h('span', { text: 'Count a habit' }), h('select.field', { 'data-fk': 'gb-' + g.id, onchange: function () { var v = this.value; goalChange(g.id, function (x) { x.habitId = v || null; }, 'Saved'); } },
          h('option', { value: '', text: S.get().habits.length ? 'None' : 'No habits yet' }), S.get().habits.map(function (hb) { return h('option', { value: hb.id, text: hb.name, selected: g.habitId === hb.id }); }))),
        h('label.gcell', { key: 'c-month' }, h('span', { text: 'Aim for' }), h('select.field', { 'data-fk': 'gmo-' + g.id, onchange: function () { var v = +this.value; goalChange(g.id, function (x) { x.month = v || null; }, 'Saved'); } },
          h('option', { value: '', text: 'Any time in ' + A.planYear() }), D.MONTH_NAMES.map(function (m, i) { return h('option', { value: i + 1, text: m, selected: g.month === i + 1 }); })))),
      h('div.goal-foot', null, h('button.btn.ghost.danger', { type: 'button', 'data-fk': 'gd-' + g.id, onclick: function () {
        ui.goalOpen = null;
        A.toast('Goal deleted', A.change(function (s) { s.goals = s.goals.filter(function (x) { return x.id !== g.id; }); }));
      } }, icon('trash'), 'Delete goal'))));
  }
  function newGoal(text) {
    var tg = P.goal(text);
    return { id: S.uid(), title: text.slice(0, 300), why: '', steps: [], target: tg ? { n: tg.n, unit: tg.unit, have: 0 } : null, month: null, habitId: null, done: false, created: A.today(), marks: {} };
  }
  function yearPanel() {
    var year = A.planYear(), t = A.today(), map = A.finishedMap(), n = D.daysInYear(year), first = year + '-01-01', gone = 0, fin = 0, rows = [], m, d;
    for (m = 1; m <= 12; m++) {
      var cells = [];
      for (d = 1; d <= D.daysInMonth(year, m); d++) {
        var ds = D.ymd(year, m, d), c = map[ds] || 0, state = ds === t ? 'now' : c ? 'done' : ds < t ? 'gone' : 'ahead';
        if (ds < t) gone++; if (c && ds <= t) fin++;
        cells.push(h('i.' + state, { 'data-d': ds, title: D.MONTH_SHORT[m - 1] + ' ' + d + (c ? ': ' + c + ' finished' : ds < t ? ': nothing finished' : '') }));
      }
      rows.push(h('div.yrow', null, h('button.ymon', { type: 'button', 'data-fk': 'ym-' + m, 'data-m': first.slice(0, 5) + D.pad(m) + '-01', title: 'Open ' + D.MONTH_NAMES[m - 1], 'aria-label': 'Open ' + D.MONTH_NAMES[m - 1], text: D.MONTH_SHORT[m - 1] }), h('div.ydots', null, cells)));
    }
    var before = D.diffDays(t, first), meta = before > 0 ? 'Starts in ' + before + (before === 1 ? ' day' : ' days') : t.slice(0, 4) > year ? 'Finished' : 'Day ' + D.dayOfYear(t) + ' of ' + n;
    return h('section.panel.glass.lens.year', { 'aria-label': year + ' at a glance' },
      h('div.head', null, h('h2', { text: String(year) }), h('span.meta', { text: meta })),
      h('div.ygrid', { role: 'group', onclick: function (e) { var x = e.target.closest('[data-d], [data-m]'), d; if (!x) return; d = x.getAttribute('data-d'); if (d) { A.openDay(d); return; } ui.month = x.getAttribute('data-m'); S.change(function (s) { s.profile.weekView = 'month'; }, { silent: true }); ui.weekMode = 'month'; A.go('week'); }, 'aria-label': n + ' days. ' + gone + ' gone, ' + fin + ' with something finished.' }, rows),
      before > 0 ? null : h('p.ysum', { text: fin + (fin === 1 ? ' day' : ' days') + ' with something finished, ' + gone + ' gone, ' + Math.max(0, n - gone - 1) + ' ahead.' }),
      h('div.legend', null, h('span', null, h('i.done'), 'Something finished'), h('span', null, h('i.gone'), 'Day gone'), h('span', null, h('i.ahead'), 'Ahead'), h('span', null, h('i.now'), 'Today')));
  }
  A.views.goals = {
    render: function (box) {
      var goals = S.get().goals;
      var add = h('input.field', { type: 'text', value: goalDraft, placeholder: document.documentElement.classList.contains('phone') ? 'Like: read 12 books' : 'Add a goal, like: read 12 books', 'aria-label': 'Add a goal', 'data-fk': 'goal-add', 'data-draft': true, maxlength: 300, dir: 'auto', enterkeyhint: 'done', oninput: function () { goalDraft = this.value; A.keep('goal', goalDraft); } });
      A.patch(box, h('div.pageview.goalsview', null, bar('What you want from ' + A.planYear()),
        h('div.two', null,
          h('section.panel.glass.lens.tall', { 'aria-label': 'Goals', 'data-type': '[data-fk="goal-add"]' },
            h('form.inline-add', { onsubmit: function (e) {
              e.preventDefault(); var i = this.querySelector('input'), v = i.value.trim(); if (!v) { i.focus(); return; }
              var g = newGoal(v); ui.goalOpen = g.id; goalDraft = ''; A.keep('goal', null); i.value = '';
              A.toast('Goal added', A.change(function (s) { s.goals.push(g); }));
            } }, add, h('button.btn.solid', { type: 'submit', text: 'Add goal' })),
            goals.length ? h('ul.goals.scroll', null, goals.map(goalRow))
              : starter('What would make ' + A.planYear() + ' a good year?', ['Read 12 books', 'Run a 10k', '100 workouts', 'Learn Spanish', 'Two weeks away', 'Change jobs'], 'goal-add')),
          yearPanel())));
    },
    escape: function () { if (ui.goalOpen) { ui.goalOpen = null; A.render(); } }
  };

  /* ================= Habits ================= */
  var newDays = [0, 1, 2, 3, 4, 5, 6], newName = A.kept('habit') || '';
  /* the habit being changed, with its words so far */
  ui.habitEdit = A.kept('habitEdit') || null;
  function noteHabit() { A.keep('habitEdit', ui.habitEdit); }
  function dayPick(days, onchange, fk) {
    var ws = A.profile().weekStart;
    return h('div.daypick', { role: 'group', 'aria-label': 'Days of the week' }, [0, 1, 2, 3, 4, 5, 6].map(function (k) {
      var d = (k + ws) % 7;
      return h('button', { type: 'button', text: D.DAY_SHORT[d], 'aria-label': D.DAY_NAMES[d], 'aria-pressed': String(days.indexOf(d) >= 0), 'data-fk': fk + d, onclick: function () { var at = days.indexOf(d); if (at >= 0) { if (days.length > 1) days.splice(at, 1); } else days.push(d); onchange(); } });
    }));
  }
  function editHabit(hb, key) {
    return A.edit({ key: key + '-' + hb.id, text: hb.name, value: hb.name, label: 'Habit', cls: 'fill ' + (key === 'th' ? 'item-title' : 'habit-name'), max: 200, title: 'Rename', save: function (v) {
      if (!v) return 'It needs a name.';
      var undo = A.change(function (s) { var x = A.byId(s.habits, hb.id); if (x) x.name = v; }); if (undo) A.toast('Renamed', undo);
    } });
  }
  A.editHabit = editHabit;
  function daysText(hb) { return D.repeatText({ freq: 'week', days: hb.days.length ? hb.days : [0, 1, 2, 3, 4, 5, 6] }); }
  function habitGrid(hb) {
    var t = A.today(), ws = A.profile().weekStart, start = D.addDays(D.startOfWeek(t, ws), -15 * 7), cells = [], w, r;
    for (r = 0; r < 7; r++) for (w = 0; w < 16; w++) (function (d) {
      /* days before the habit existed are left clearly blank: they are neither done nor missed */
      var on = !!hb.log[d], future = d > t, sched = D.scheduled(hb, d), before = !on && !future && d < hb.created;
      cells.push(h('button.hcell' + (on ? '.on' : '') + (future ? '.future' : '') + (before ? '.before' : sched ? '' : '.rest') + (d === t ? '.now' : ''), {
        type: 'button', disabled: future, 'aria-pressed': String(on), 'data-fk': 'hc-' + hb.id + d, title: D.label(d, null, { plain: true }) + (on ? ': done' : future ? '' : before ? ': before you started' : sched ? ': not done' : ': rest day'),
        'aria-label': D.label(d, null, { plain: true, long: true }) + (on ? ', done' : before ? ', before you started' : ', not done'), onclick: function () { A.act.toggleHabit(hb.id, d); }
      }));
    })(D.addDays(start, w * 7 + r));
    return h('div.hgrid', { role: 'group', 'aria-label': 'Last 16 weeks of ' + hb.name }, cells);
  }
  function habitRow(hb) {
    var t = A.today(), on = !!hb.log[t], sched = D.scheduled(hb, t), n = D.streak(hb, t), best = D.bestStreak(hb, t);
    function openHabit() { ui.habitEdit = { id: hb.id, name: hb.name, days: hb.days.length ? hb.days.slice() : [0, 1, 2, 3, 4, 5, 6] }; A.render(); }
    function shut() { ui.habitEdit = null; noteHabit(); }
    if (ui.habitEdit && ui.habitEdit.id === hb.id) {
      var e = ui.habitEdit;
      return h('li.habit.editing', { key: 'hb-' + hb.id }, h('form.habit-edit', { onsubmit: function (ev) {
        ev.preventDefault(); var v = e.name.trim(); if (!v) return;
        shut();
        var undo = A.change(function (s) { var x = A.byId(s.habits, hb.id); if (x) { x.name = v; x.days = e.days.length === 7 ? [] : e.days.slice().sort(); } });
        if (undo) A.toast('Saved', undo);
      } }, h('input.field', { type: 'text', value: e.name, 'aria-label': 'Habit name', 'data-fk': 'he-name', maxlength: 200, dir: 'auto', oninput: function () { e.name = this.value; noteHabit(); } }),
        dayPick(e.days, function () { noteHabit(); A.render(); }, 'hed'), h('div.row-actions', null,
        h('button.btn.ghost.danger', { type: 'button', 'data-fk': 'he-del', onclick: function () {
          shut();
          A.toast('Habit deleted', A.change(function (s) { s.habits = s.habits.filter(function (x) { return x.id !== hb.id; }); }));
        } }, icon('trash'), 'Delete'),
        h('span.grow'), h('button.btn.ghost', { type: 'button', text: 'Cancel', onclick: function () { shut(); A.render(); } }), h('button.btn.solid', { type: 'submit', text: 'Save' }))));
    }
    return h('li.habit', { key: 'hb-' + hb.id, 'data-hid': hb.id, onclick: function (e) { if (!A.editing() && !e.target.closest('button, input, .ed, .hgrid')) openHabit(); } },
      h('div.habit-main', null,
        h('button.tick.big', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': hb.name + ', today', 'data-fk': 'ht-' + hb.id, onclick: function () { A.act.toggleHabit(hb.id, t); } }, icon('check')),
        h('div.habit-text', null,
          editHabit(hb, 'hn'),
          h('span.dim', null, h('button.ed-b', { type: 'button', title: 'Change the days', 'aria-label': daysText(hb) + '. Change the days', 'data-fk': 'hd-' + hb.id, text: daysText(hb), onclick: openHabit }), sched ? null : ' \u00b7 rest day today'),
          h('span.habit-streak', null, h('b', { text: n }), n === 1 ? ' day in a row' : ' days in a row', best > n ? h('span.dim', { text: ' \u00b7 best ' + best }) : null)),
        h('button.icon-btn', { type: 'button', 'aria-label': 'Change ' + hb.name, title: 'Change', 'data-fk': 'hx-' + hb.id, onclick: openHabit }, icon('pencil'))),
      habitGrid(hb));
  }
  function waterPanel() {
    var p = A.profile(), t = A.today(), days = [], i, max = p.target, hit = 0, sum = 0, used = 0, run = 0, counting = true;
    for (i = 29; i >= 0; i--) { var d = D.addDays(t, -i), ml = A.waterOn(d); days.push({ d: d, ml: ml }); if (ml > max) max = ml; if (ml >= p.target - 0.5) hit++; if (ml) { sum += ml; used++; } }
    for (i = 29; i >= 0; i--) { if (days[i].ml >= p.target - 0.5) run++; else if (i !== 29) break; }
    max *= 1.12;
    var pickd = ui.waterDay && ui.waterDay >= days[0].d && ui.waterDay <= t ? ui.waterDay : null;
    function choose(d) { ui.waterDay = d; A.render(); }
    return h('section.panel.glass.lens.waterhist', { 'aria-label': 'Water, last 30 days' },
      h('div.head', null, h('h2', { text: 'Water' }), h('span.meta', { text: 'Last 30 days' })),
      h('div.stats', null,
        h('div', null, A.editWater(t, 'hwamt'), h('span', { text: p.unit + ' today' })),
        h('div', null, h('b', { text: hit }), h('span', { text: hit === 1 ? 'day at target' : 'days at target' })),
        h('div', null, h('b', { text: used ? A.fmtWater(sum / used) : '0' }), h('span', { text: p.unit + ' on an average day' }))),
      h('div.wchart', { role: 'group', 'aria-label': 'Water each day for 30 days against a target of ' + A.fmtWater(p.target, true) + '. ' + hit + ' days reached it.' },
        h('div.wline', { style: 'bottom:' + (p.target / max * 100) + '%' }, h('span', null, 'Target ', A.editTarget('hwtgt'))),
        h('div.wbars', { onkeydown: function (e) { var at = pickd || t, to; if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; to = D.addDays(at, e.key === 'ArrowLeft' ? -1 : 1); if (to < days[0].d || to > t) return; e.preventDefault(); choose(to); var b = document.querySelector('[data-fk="wb-' + to + '"]'); if (b) b.focus(); } }, days.map(function (x) {
          var said = D.label(x.d, null, { plain: true }) + ': ' + A.num(A.waterShown(x.d)) + ' ' + p.unit;
          return h('button.wbar' + (x.d === t ? '.now' : '') + (x.ml >= p.target - 0.5 ? '.hit' : '') + (x.d === pickd ? '.sel' : ''), { type: 'button', key: 'wb-' + x.d, 'data-fk': 'wb-' + x.d, tabindex: x.d === (pickd || t) ? 0 : -1, title: said, 'aria-label': said + '. Change', 'aria-pressed': String(x.d === pickd), onclick: function () { choose(x.d === pickd ? null : x.d); } }, h('i', { style: 'height:' + (x.ml / max * 100) + '%' }));
        }))),
      h('div.waxis', null, h('span', { text: D.label(days[0].d, null, { plain: true }).replace(/^\w+, /, '') }), h('span', { text: D.label(days[15].d, null, { plain: true }).replace(/^\w+, /, '') }), h('span', { text: 'Today' })),
      h('div.legend.wkey', { key: 'key' }, h('span', null, h('i.hit'), 'Reached the target'), h('span', null, h('i.low'), 'Below it'), h('span', null, h('i.now'), 'Today')),
      pickd ? h('div.wday', { key: 'wday' },
        h('button.icon-btn.small', { type: 'button', 'aria-label': 'Day before', 'data-fk': 'wd-prev', disabled: pickd <= days[0].d, onclick: function () { choose(D.addDays(pickd, -1)); } }, icon('left')),
        h('span', { text: document.documentElement.classList.contains('phone') ? D.label(pickd, t) : D.label(pickd, t, { long: true }) }),
        h('button.icon-btn.small', { type: 'button', 'aria-label': 'Day after', 'data-fk': 'wd-next', disabled: pickd >= t, onclick: function () { choose(D.addDays(pickd, 1)); } }, icon('right')),
        h('span.grow'), A.editWater(pickd, 'wd-' + pickd, h('b', { text: A.num(A.waterShown(pickd)) + ' ' + p.unit })))
        : run > 1 ? h('p.ysum', { key: 'run', text: run + ' days in a row at target.' }) : null);
  }
  A.views.habits = {
    render: function (box) {
      var list = S.get().habits;
      var name = h('input.field', { type: 'text', value: newName, placeholder: 'New habit, like: stretch for 10 minutes', 'aria-label': 'New habit', 'data-fk': 'habit-add', 'data-draft': true, maxlength: 200, dir: 'auto', enterkeyhint: 'done', oninput: function () { newName = this.value; A.keep('habit', newName); } });
      A.patch(box, h('div.pageview.habitsview', null, bar('Habits'),
        h('div.two', null,
          h('section.panel.glass.lens.tall', { 'aria-label': 'Your habits', 'data-type': '[data-fk="habit-add"]' },
            h('form.habit-add', { onsubmit: function (e) {
              e.preventDefault(); var i = this.querySelector('input'), v = i.value.trim(); if (!v) { i.focus(); return; }
              var days = newDays.length === 7 ? [] : newDays.slice().sort();
              newDays = [0, 1, 2, 3, 4, 5, 6]; newName = ''; A.keep('habit', null); i.value = '';
              A.toast('Habit added', A.change(function (s) { s.habits.push({ id: S.uid(), name: v, days: days, created: A.today(), log: {} }); }));
              i.focus();
            } }, name, dayPick(newDays, A.render, 'hnd'), h('button.btn.solid', { type: 'submit', text: 'Add habit' })),
            list.length ? h('ul.habits.scroll', null, list.map(habitRow))
              : starter('Start with one small thing', ['Read 10 pages', 'Stretch', 'Walk outside', 'Lights out by 11', 'Plan tomorrow', 'Make the bed'], 'habit-add')),
          waterPanel())));
    },
    escape: function () { if (ui.habitEdit) { ui.habitEdit = null; noteHabit(); A.render(); } }
  };

  /* ================= Focus ================= */
  var fel = {}, customLen = '';
  function minutes(v) { var n = P.length(v); return n >= 1 && n <= 600 ? n : null; }
  /* the three lengths are the person's own: press the number to set another one */
  function editFocusLength(i, key, onopen) {
    var n = i < 0 ? ui.focusLen : A.profile().lengths[i];   /* below 0: a length of its own, not one of the three */
    return A.edit({ key: key + i, text: String(n), show: h('b', { text: n }), value: n, label: 'Minutes', kind: 'num', max: 6, title: 'Set your own minutes', save: function (v) {
      var m = minutes(v); if (!m) return 'Pick between 1 and 600 minutes.';
      if (ui.focusLen === n) ui.focusLen = m; if (i < 0) return;
      var undo = A.change(function (s) { s.profile.lengths[i] = m; }); A.toast('Now ' + m + ' minutes', undo && function () { if (ui.focusLen === m) ui.focusLen = n; undo(); });
    } });
  }
  A.editFocusLength = editFocusLength;
  function sessionChange(id, fn, msg) { var undo = A.change(function (s) { var x = A.byId(s.focus.sessions, id); if (x) fn(x); }); if (undo) A.toast(msg || 'Saved', undo); }
  var R = 118, CIRC = 2 * Math.PI * R;
  function ring() {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), a = document.createElementNS(NS, 'circle'), b = document.createElementNS(NS, 'circle');
    s.setAttribute('viewBox', '0 0 260 260'); s.setAttribute('class', 'ring'); s.setAttribute('aria-hidden', 'true');
    [a, b].forEach(function (c) { c.setAttribute('cx', 130); c.setAttribute('cy', 130); c.setAttribute('r', R); });
    a.setAttribute('class', 'track'); b.setAttribute('class', 'prog'); b.setAttribute('stroke-dasharray', CIRC); b.setAttribute('transform', 'rotate(-90 130 130)');
    s.appendChild(a); s.appendChild(b);
    return s;
  }
  function setRing(frac) { if (fel.prog) fel.prog.setAttribute('stroke-dashoffset', CIRC * (1 - Math.max(0, Math.min(1, frac)))); }
  A.views.focus = {
    render: function (box) {
      var st = A.focus.state(), p = A.profile(), t = A.today(), tot = A.focusTotals(), open = A.occurrences(t).filter(function (o) { return !o.done; });
      var sessions = S.get().focus.sessions.slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 40);
      fel.on = !!st;
      var custom = h('input.field.num', { type: 'text', inputmode: 'numeric', placeholder: 'Other', 'aria-label': 'Other length in minutes', value: customLen, 'data-fk': 'fcustom', 'data-draft': true, maxlength: 3, oninput: function () {
        customLen = this.value.replace(/\D/g, ''); var n = +customLen;
        if (n >= 1 && n <= 600) { ui.focusLen = n; A.render(); }
      } });
      var controls = st ? h('div.focus-controls', { key: 'run' },
        st.paused ? h('button.btn.solid', { type: 'button', 'data-fk': 'f-pause', onclick: A.focus.resume }, icon('play'), 'Resume') : h('button.btn.solid', { type: 'button', 'data-fk': 'f-pause', onclick: A.focus.pause }, icon('pause'), 'Pause'),
        h('button.btn', { type: 'button', 'data-fk': 'f-finish', title: 'Stop now and save the minutes so far', onclick: A.focus.finish }, icon('check'), 'Finish and save'),
        h('button.btn.ghost', { type: 'button', 'data-fk': 'f-discard', title: 'Stop without saving', onclick: A.focus.discard }, 'Stop without saving'))
        : h('div.focus-controls.setup', { key: 'setup' },
          h('div.seg.lenpick', { role: 'group', 'aria-label': 'Length' }, p.lengths.map(function (n, i) {
            return h('span.lp' + (ui.focusLen === n ? '.on' : ''), { key: 'lp' + i }, editFocusLength(i, 'fl'), h('button', { type: 'button', 'data-len': n, 'aria-pressed': String(ui.focusLen === n), 'aria-label': n + ' minutes', 'data-fk': 'fl-' + n, text: 'min', onclick: function () { ui.focusLen = n; customLen = ''; var c = document.querySelector('[data-fk="fcustom"]'); if (c) c.value = ''; A.render(); } }));
          }), custom),
          h('select.field', { 'aria-label': 'What you are working on', 'data-fk': 'f-item', onchange: function () { ui.focusItem = this.value; } },
            h('option', { value: '', text: open.length ? 'No plan item' : 'Nothing open today' }),
            open.map(function (o) { return h('option', { value: o.item.id, text: o.item.title, selected: ui.focusItem === o.item.id }); })),
          h('button.btn.solid.start', { type: 'button', 'data-fk': 'f-start', onclick: function () { A.focus.start(ui.focusLen, ui.focusItem || null); } }, icon('play'), 'Start'));
      var sound = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(p.sound), 'data-fk': 'f-sound', onclick: function () { S.change(function (s) { s.profile.sound = !s.profile.sound; }); A.armSound(); } }, h('i'), h('span', { text: 'Soft sound when time is up' }));
      A.patch(box, h('div.pageview.focusview', null, bar('Focus'),
        h('div.two', null,
          h('section.panel.glass.lens.timer' + (st ? (st.paused ? '.paused' : '.running') : ''), { 'aria-label': 'Timer', 'data-type': '[data-fk="fcustom"]' },
            h('div.dial', { title: st ? (st.paused ? 'Resume' : 'Pause') : 'Start', onclick: function (e) { if (e.target.closest('.ed') || A.editing()) return; if (!st) A.focus.start(ui.focusLen, ui.focusItem || null); else if (st.paused) A.focus.resume(); else A.focus.pause(); } }, ring(), h('div.dial-text', { role: 'timer', 'aria-live': 'off' },
              st ? h('b.bigclock', { key: 'live', text: A.fmtClock(st.left) }) : A.edit({ key: 'bigclock', cls: 'bigclock', text: A.fmtClock(ui.focusLen * 60000), value: ui.focusLen, label: 'Minutes', kind: 'num', max: 6, title: 'Set the minutes', save: function (v) {
                var m = minutes(v); if (!m) return 'Pick between 1 and 600 minutes.'; ui.focusLen = m; customLen = p.lengths.indexOf(m) < 0 ? String(m) : '';
              } }),
              h('span.dim', { text: st ? (st.paused ? 'Paused' : (st.a.label || 'Focus time')) : ui.focusLen + (ui.focusLen === 1 ? ' minute' : ' minutes'), dir: 'auto' }))), controls, sound),
          h('section.panel.glass.lens.focuslog', { 'aria-label': 'Focus time saved' },
            h('div.head', null, h('h2', { text: 'Focus time' })),
            h('div.stats', null,
              h('div', null, h('b', { text: A.fmtMinutes(tot.today) }), h('span', { text: 'today' })),
              h('div', null, h('b', { text: A.fmtMinutes(tot.week) }), h('span', { text: 'this week' })),
              h('div', null, h('b', { text: A.fmtMinutes(tot.all) }), h('span', { text: 'all time' }))),
            sessions.length ? h('ul.list.scroll', null, sessions.map(function (f) {
              return h('li.item', { key: 'fs-' + f.id },
                A.edit({ key: 'fsl-' + f.id, text: f.label || 'Focus time', value: f.label, label: 'What it was', cls: 'fill item-title', max: 300, title: 'Change', save: function (v) { sessionChange(f.id, function (x) { x.label = v; }); } }),
                h('span.grow'), h('span.item-when', null, A.dayButton({ fk: 'fsd-' + f.id, date: f.date, max: t, text: D.label(f.date, t), pick: function (d) { if (d) sessionChange(f.id, function (x) { x.at += D.diffDays(x.date, d) * 864e5; x.date = d; }); } }), h('span.dim', { text: ' \u00b7 ' }),
                  A.edit({ key: 'fsm-' + f.id, text: A.fmtMinutes(f.minutes), value: f.minutes, label: 'Minutes', kind: 'num', max: 8, title: 'Correct the minutes', save: function (v) { var m = minutes(v); if (!m) return 'Pick between 1 and 600 minutes.'; sessionChange(f.id, function (x) { x.minutes = m; }); } })),
                h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove this session', 'data-fk': 'fx-' + f.id, onclick: function () {
                  A.toast('Session removed', A.change(function (s) { s.focus.sessions = s.focus.sessions.filter(function (x) { return x.id !== f.id; }); }));
                } }, icon('x')));
            })) : h('div.empty', null, h('p', { text: 'Nothing saved yet.' }))))));
      /* the pieces on screen are kept from one redraw to the next, so look them up again each time */
      fel.clock = box.querySelector('.bigclock'); fel.prog = box.querySelector('.ring .prog');
      setRing(st ? 1 - st.frac : 1);
    },
    focusBeat: function (st) {
      if (!!st !== fel.on) { A.render(); return; }
      if (st && fel.clock && fel.clock.isConnected && !fel.clock.firstElementChild) { fel.clock.textContent = A.fmtClock(st.left); setRing(1 - st.frac); }
    }
  };

  /* ================= Journal ================= */
  var PROMPTS = ['What went well today?', 'What is one thing you want to remember from today?', 'What took more energy than it should have?', 'Who made today better?', 'What are you looking forward to?', 'What would make tomorrow easier?', 'What did you learn today?', 'What are you putting off, and why?', 'What felt good to finish?', 'What is on your mind right now?', 'What would you do differently if today started over?', 'What small thing are you grateful for?', 'Where did your time really go today?', 'What do you want more of this week?', 'What can you let go of?', 'What was the best part of today?', 'What is one step toward a goal you can take tomorrow?', 'How did you look after yourself today?', 'What surprised you today?', 'What do you need right now?', 'What made you laugh today?', 'What is worth saying no to?', 'What are you proud of this week?', 'What would a calm version of tomorrow look like?'];
  var MOODS = [[1, 'Rough', 'M8.5 16.6c1-2.2 6-2.2 7 0'], [2, 'Low', 'M9 16.2c1-1.2 5-1.2 6 0'], [3, 'Okay', 'M9 15.6h6'], [4, 'Good', 'M9 14.6c1 1.6 5 1.6 6 0'], [5, 'Great', 'M8.4 14c1 3.2 6.2 3.2 7.2 0']];
  var FACE = 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z M9.2 10v.9 M14.8 10v.9 ';
  /* jw is the entry being typed: the day it belongs to, what was saved when typing began, and the words now.
     Saving compares all three, so words written in another tab are joined in and never replaced. */
  var jw = null, jTimer = 0;
  function jBox() { return ui.view === 'journal' ? document.querySelector('[data-fk="j-text"]') : null; }
  function grow(el) {
    if (!el) return;
    if (!document.documentElement.classList.contains('phone')) { if (el.style.height) el.style.height = ''; return; }
    el._keepStyle = true; el.style.height = 'auto'; el.style.height = (el.scrollHeight + 2) + 'px';
  }
  function jFlush() {
    clearTimeout(jTimer); jTimer = 0;
    if (!jw) return;
    var w = jw, saved = w.text, joined = false, el; jw = null;
    S.change(function (s) {
      var e = s.journal[w.day] || { text: '', mood: null };
      saved = P.joinTexts(w.base, w.text, e.text || '').slice(0, 50000); joined = saved !== w.text;
      e.text = saved;
      if (e.text.trim() || e.mood) s.journal[w.day] = e; else delete s.journal[w.day];
    }, { silent: true });
    el = jBox();
    if (el && el.getAttribute('data-day') === w.day) { if (joined) el.value = saved; el._v = saved; grow(el); }
    if (joined) A.toast('This day was also written in another tab. Both sets of words are kept.');
  }
  window.addEventListener('pagehide', jFlush);
  A.views.journal = {
    render: function (box) {
      var t = A.today(), day = ui.journalDay && ui.journalDay <= t ? ui.journalDay : t, e = S.get().journal[day] || { text: '', mood: null }, q = ui.journalQuery.trim().toLowerCase(), tokens = q.split(/\s+/).filter(Boolean);
      function goDay(d) { jFlush(); ui.journalDay = d >= A.today() ? null : d; A.render(); }
      var text = h('textarea.field.page', { key: 'jt-' + day, value: e.text, placeholder: 'Write a few lines', 'aria-label': 'Journal entry for ' + D.label(day, t, { long: true }), 'data-fk': 'j-text', 'data-day': day, 'data-draft': true, dir: 'auto', maxlength: 50000,
        oninput: function () {
          var d = this.getAttribute('data-day'), lab = document.querySelector('.jfoot .saved');
          if (!jw || jw.day !== d) { jFlush(); jw = { day: d, base: this._v || '' }; }
          jw.text = this.value; grow(this);
          if (lab) lab.textContent = 'Saving';
          clearTimeout(jTimer); jTimer = setTimeout(function () { jFlush(); if (ui.view === 'journal') A.render(); }, 500);
        },
        onblur: function () { if (jw) { jFlush(); A.render(); } } });
      var entries = Object.keys(S.get().journal).sort().reverse().filter(function (d) {
        if (!tokens.length) return true;
        var x = S.get().journal[d], hay = (x.text + ' ' + (x.mood ? MOODS[x.mood - 1][1] : '') + ' ' + D.label(d, null, { plain: true, long: true })).toLowerCase();
        return tokens.every(function (k) { return hay.indexOf(k) >= 0; });
      });
      var search = h('input.field', { type: 'search', placeholder: 'Search your journal', 'aria-label': 'Search your journal', value: ui.journalQuery, 'data-fk': 'j-search', dir: 'auto', autocomplete: 'off', oninput: function () { ui.journalQuery = this.value; A.render(); } });
      function jump(d) { if (d && d <= A.today()) goDay(d); }
      var head = D.label(day, t, { long: true }) + (day === t || D.diffDays(day, t) === 1 ? ', ' + D.label(day, null, { plain: true }).replace(/^\w+, /, '') : '');
      A.patch(box, h('div.pageview.journalview', null, bar('Journal'),
        h('div.jbook', null,
          h('section.pg.l.jp.entry', { 'aria-label': 'Entry', 'data-type': '[data-fk="j-text"]' },
            h('div.jnav', null,
              h('button.icon-btn', { type: 'button', 'aria-label': 'Day before', 'data-fk': 'j-prev', onclick: function () { goDay(D.addDays(day, -1)); } }, icon('left')),
              h('h2', null, A.dayButton({ fk: 'j-date', date: day, max: t, text: head, title: 'Go to a day', pick: jump })),
              h('button.icon-btn', { type: 'button', 'aria-label': 'Day after', 'data-fk': 'j-next', disabled: day >= t, onclick: function () { goDay(D.addDays(day, 1)); } }, icon('right')),
              h('span.grow'),
              h('button.icon-btn', { type: 'button', 'aria-label': 'Pick a day', title: 'Pick a day', 'data-fk': 'j-pick', onclick: function (e) { if (A.popOpen()) { A.closePop(); return; } A.pickDay(this, { date: day, max: t, keys: e.detail === 0, pick: jump }); } }, icon('week')),
              day !== t ? h('button.btn', { type: 'button', text: 'Today', 'data-fk': 'j-today', onclick: function () { goDay(A.today()); } }) : null),
            h('div.moods', { role: 'group', 'aria-label': 'How the day felt' }, MOODS.map(function (m) {
              return h('button', { type: 'button', 'aria-pressed': String(e.mood === m[0]), 'data-fk': 'mood-' + m[0], onclick: function () {
                jFlush();
                S.change(function (s) { var x = s.journal[day] || { text: '', mood: null }; x.mood = x.mood === m[0] ? null : m[0]; if (x.text.trim() || x.mood) s.journal[day] = x; else delete s.journal[day]; });
              } }, icon(FACE + m[2]), h('span', { text: m[1] }));
            })),
            h('p.prompt', { text: PROMPTS[(D.dayOfYear(day) + +day.slice(0, 4)) % PROMPTS.length] }),
            text, h('div.jfoot', null, h('span.dim.saved', { text: jw && jw.day === day ? 'Saving' : e.text ? 'Saved' : '' }))),
          h('section.pg.r.jp.past', { 'aria-label': 'Past entries', 'data-type': '[data-fk="j-search"]' },
            h('label.searchbox', null, icon('search'), search),
            entries.length ? h('ul.list.entries.scroll', null, entries.slice(0, 200).map(function (d) {
              var x = S.get().journal[d];
              return h('li', { key: 'je-' + d }, h('button.entry-row' + (d === day ? '.cur' : ''), { type: 'button', 'data-fk': 'je-' + d, onclick: function () { goDay(d); } },
                h('span.entry-top', null, h('b', { text: D.label(d, t) }), x.mood ? h('span.dim', { text: MOODS[x.mood - 1][1] }) : null),
                x.text ? h('span.entry-text', { text: x.text.slice(0, 160), dir: 'auto' }) : null));
            })) : h('div.empty', null, h('p', { text: q ? 'No entries match \u201c' + ui.journalQuery.trim() + '\u201d.' : 'No entries yet.' }))))));
      grow(box.querySelector('[data-fk="j-text"]'));
    },
    resize: function () { grow(jBox()); },
    /* midnight while writing: stay on the entry being written, so its words never land on the new day */
    dayChange: function (was) {
      var el = jBox();
      if (el && !ui.journalDay && el.getAttribute('data-day') === was && (jw || (document.activeElement === el && el.value.trim()))) ui.journalDay = was;
      jFlush();
    },
    escape: function (target) { if (ui.journalQuery && target && target.getAttribute('data-fk') === 'j-search') { ui.journalQuery = ''; A.render(); } }
  };

  /* ================= Settings ================= */
  var confirmErase = false, pendingBackup = null, noteLine = '';
  function row(label, control, help) { return h('div.set-row', { 'data-type': 'input' }, h('div.set-label', null, h('span', { text: label }), help ? h('small', { text: help }) : null), control); }
  A.views.settings = {
    render: function (box) {
      var p = A.profile(), canNotify = 'Notification' in window, perm = canNotify ? Notification.permission : 'denied';
      function set(fn, msg) { var undo = A.change(function (s) { fn(s.profile); }); if (undo && msg) A.toast(msg, undo); }
      var liveName = A.liveBox({ key: 's-name', get: function () { return A.profile().name; }, set: function (s, v) { s.profile.name = v; } });
      var name = h('input.field', { type: 'text', value: p.name, placeholder: 'Your name', 'aria-label': 'Your name', 'data-fk': 's-name', maxlength: 60, dir: 'auto', autocomplete: 'off', oninput: liveName.input, onchange: liveName.change });
      var target = h('input.field.num', { type: 'text', inputmode: 'decimal', value: A.fmtWater(p.target), 'aria-label': 'Daily water target in ' + p.unit, 'data-fk': 's-target', maxlength: 12, onchange: function () {
        var ml = P.amount(this.value, p.unit);
        if (ml >= 100 && ml <= 20000) set(function (x) { x.target = ml; }, 'Saved'); else { this.value = A.fmtWater(p.target); A.toast(p.unit === 'oz' ? 'Pick a target between 4 and 670 oz.' : 'Pick a target between 100 and 20,000 ml.'); }
      } });
      function aim(k, lo, hi, unit) { return h('div.inline', null, h('input.field.num', { type: 'text', inputmode: 'numeric', value: p[k] || '', placeholder: 'None', 'aria-label': (k === 'cal' ? 'Calories' : 'Grams of protein') + ' each day', 'data-fk': 's-' + k, maxlength: 6, onchange: function () { var v = this.value.replace(/[^\d.]/g, ''), n = Math.round(+v); if (v && !(n >= lo && n <= hi)) { this.value = p[k] || ''; A.toast('Pick a number between ' + lo + ' and ' + hi.toLocaleString('en-US') + ', or leave it empty.'); return; } set(function (x) { x[k] = v ? n : null; }, 'Saved'); } }), h('span.dim', { text: unit })); }
      var remind = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(p.reminders && perm === 'granted'), disabled: !canNotify, 'data-fk': 's-remind', onclick: function () {
        if (p.reminders && perm === 'granted') { set(function (x) { x.reminders = false; }); return; }
        if (perm === 'denied') { noteLine = 'Notifications are blocked for this page in your browser settings.'; A.render(); return; }
        Promise.resolve(Notification.requestPermission()).then(function (r) { noteLine = r === 'granted' ? '' : 'Notifications were not allowed, so reminders stay off.'; set(function (x) { x.reminders = r === 'granted'; }); });
      } }, h('i'), h('span', { text: 'Remind me when a planned time arrives' }));
      var data;
      if (confirmErase) data = h('div.confirm', { key: 'erase', role: 'alertdialog', 'aria-label': 'Erase everything' }, h('p', { text: 'Erase your plan, goals, habits, streaks, workouts, food, water, supplements, books, people, focus time and journal?' }),
        h('div.row-actions', null, h('button.btn.danger-solid', { type: 'button', text: 'Erase for good', 'data-fk': 's-erase2', onclick: function () {
          var before = S.exportText();
          confirmErase = false; A.forget(); S.erase(); A.$('app').hidden = true; WP.welcome();
          A.toast('Everything erased', function () { S.importText(before, true); A.begin(); });
        } }),
          h('button.btn', { type: 'button', text: 'Keep my data', 'data-fk': 's-keep', onclick: function () { confirmErase = false; A.render(); } })));
      else if (pendingBackup) data = h('div.confirm', { key: 'load', role: 'alertdialog', 'aria-label': 'Load backup' }, h('p', { text: 'Replace everything here with the backup \u201c' + pendingBackup.name + '\u201d?' }),
        h('div.row-actions', null, h('button.btn.solid', { type: 'button', text: 'Replace with backup', 'data-fk': 's-load2', onclick: function () {
          var b = pendingBackup, before = S.exportText(); pendingBackup = null;
          try { S.importText(b.text); A.toast('Backup loaded', function () { S.importText(before, true); }); } catch (err) { A.toast(err.message); A.render(); }
        } }), h('button.btn', { type: 'button', text: 'Cancel', 'data-fk': 's-load-no', onclick: function () { pendingBackup = null; A.render(); } })));
      else data = h('div.data-actions', { key: 'actions' },
        h('button.btn', { type: 'button', text: 'Download a backup', 'data-fk': 's-save', onclick: function () { A.download('life-os-backup-' + A.today() + '.json', S.exportText(), 'application/json'); A.toast('Backup downloaded'); } }),
        h('button.btn', { type: 'button', text: 'Load a backup', 'data-fk': 's-load', onclick: function () { A.pickFile('.json,application/json', function (text, fname) {
          try { S.checkBackup(text); pendingBackup = { text: text, name: fname }; A.render(); }
          catch (err) { A.toast(err.message); }
        }); } }),
        S.damaged() ? h('button.btn', { type: 'button', text: 'Download the damaged copy', 'data-fk': 's-dmg', title: 'What was saved here before it could not be read', onclick: A.saveCopy }) : null,
        h('button.btn', { type: 'button', text: 'Add events from a calendar file', 'data-fk': 's-ics-in', title: 'Reads a .ics file from Google, Apple or Outlook calendar', onclick: function () { A.pickFile('.ics,text/calendar', importCalendar); } }),
        h('button.btn', { type: 'button', text: 'Save the plan as a calendar file', 'data-fk': 's-ics-out', onclick: function () {
          var items = S.get().items.filter(function (i) { return i.date; });
          if (!items.length) { A.toast('There is nothing with a day in the plan yet.'); return; }
          A.download('life-os-' + A.today() + '.ics', WP.ics.buildICS(items), 'text/calendar'); A.toast(items.length + (items.length === 1 ? ' item' : ' items') + ' saved as a calendar file');
        } }),
        h('button.btn.ghost.danger', { type: 'button', 'data-fk': 's-erase', onclick: function () { confirmErase = true; A.render(); } }, icon('trash'), 'Erase everything'));
      A.patch(box, h('div.pageview.settingsview', null, bar('Settings'),
        h('div.set-grid', null,
          h('section.panel.glass.lens', { 'aria-label': 'You and your days' }, h('h2', { text: 'You' }),
            row('Name', name),
            row('Week starts on', seg('Week starts on', [[0, 'Sunday'], [1, 'Monday'], [6, 'Saturday']], p.weekStart, function (v) { ui.week = null; set(function (x) { x.weekStart = v; }); }, 's-ws')),
            row('Clock', seg('Clock', [[12, '12 hour'], [24, '24 hour']], p.clock, function (v) { set(function (x) { x.clock = v; }); }, 's-clock'))),
          h('section.panel.glass.lens', { 'aria-label': 'Training, food and water' }, h('h2', { text: 'Training, food and water' }),
            row('Water unit', seg('Water unit', [['ml', 'Milliliters'], ['oz', 'Ounces']], p.unit, function (v) {
              set(function (x) { if (x.unit === v) return; var per = x.target / (x.unit === 'oz' ? P.OZ : 1); x.unit = v; x.target = v === 'oz' ? Math.round(x.target / P.OZ) * P.OZ : Math.round(x.target / 50) * 50; if (!(per > 0)) x.target = v === 'oz' ? 64 * P.OZ : 2000; });
            }, 's-unit')),
            row('Water each day', h('div.inline', null, target, h('span.dim', { text: p.unit }))),
            row('Weights', seg('Weights', [['lb', 'Pounds'], ['kg', 'Kilos']], p.weight, function (v) { set(function (x) { x.weight = v; }); }, 's-weight')),
            row('Distance', seg('Distance', [['mi', 'Miles'], ['km', 'Kilometers']], p.dist, function (v) { set(function (x) { x.dist = v; }); }, 's-dist')),
            row('Calories each day', aim('cal', 500, 10000, 'cal')), row('Protein each day', aim('pro', 10, 600, 'g'))),
          h('section.panel.glass.lens', { 'aria-label': 'Reminders' }, h('h2', { text: 'Reminders' }),
            remind,
            h('p.help', { text: canNotify ? 'Only works while this planner is open.' : 'This browser cannot show notifications.' }),
            noteLine ? h('p.help.warn', { text: noteLine }) : null),
          h('section.panel.glass.lens', { 'aria-label': 'Your data' }, h('h2', { text: 'Your data' }),
            h('p.help', { text: 'Saved in this browser only. Download a backup to move it or keep it safe.' }),
            data)),
        h('p.credit', null, 'Photo: ' + getComputedStyle(document.documentElement).getPropertyValue('--by').replace(/["'']/g, '').trim() + ', Unsplash. Muscle drawing: react-native-body-highlighter, MIT licence. Fonts: SIL Open Font License.')));
    },
    escape: function () { if (confirmErase || pendingBackup) { confirmErase = false; pendingBackup = null; A.render(); } }
  };
  /* ---- events from a calendar file. An event already in the plan is never added twice: it is known by the
     calendar's own id for it, by the planner's id when the file came from here, or by being the same thing
     at the same time. Events are history and dates, not chores, so past ones never show as overdue. ---- */
  function ruleKey(r) { return r ? [r.freq, r.every || 1, (r.days || []).slice().sort().join(''), r.dom || '', r.nth || '', r.wd == null ? '' : r.wd, r.until || ''].join(',') : ''; }
  function sameThing(x) { return [String(x.title || '').trim().toLowerCase(), x.date || '', (!x.repeat && x.end) || '', x.time == null ? '' : x.time, ruleKey(x.repeat)].join('|'); }
  function importCalendar(text) {
    var events = WP.ics.parseICS(text), added = 0, dup = 0;
    if (!events.length) { A.toast('No events were found in that file.'); return; }
    var undo = A.change(function (s) {
      var ids = {}, uids = {}, sigs = {};
      s.items.forEach(function (i) { ids[i.id] = 1; if (i.uid) uids[i.uid] = 1; sigs[sameThing(i)] = 1; });
      events.slice(0, 5000).forEach(function (ev) {
        var own = /^(.+)@life-os$/.exec(ev.uid || ''), sg = sameThing(ev);
        if ((ev.uid && uids[ev.uid]) || (own && ids[own[1]]) || sigs[sg]) { dup++; return; }
        if (ev.uid) uids[ev.uid] = 1;
        sigs[sg] = 1;
        var it = { id: S.uid(), title: ev.title, date: ev.date, time: ev.time, dur: ev.dur, done: false };
        if (ev.uid) it.uid = ev.uid;
        if (!ev.task) it.cal = 1;
        if (ev.repeat) { it.repeat = ev.repeat; it.skip = ev.skip || []; it.doneOn = {}; (ev.doneOn || []).forEach(function (d) { it.doneOn[d] = 1; }); }
        else { if (ev.end && ev.end > ev.date) it.end = ev.end; if (ev.done) { it.done = true; it.doneAt = ev.end || ev.date; } }
        s.items.push(it); added++;
      });
    });
    var some = added + (added === 1 ? ' event' : ' events'), were = dup === 1 ? '1 was already here' : dup + ' were already here';
    A.toast(added ? 'Added ' + some + (dup ? '. ' + were + '.' : '') : dup === 1 ? 'That event is already in your plan.' : 'All ' + dup + ' events are already in your plan.', added ? undo : null);
  }

  /* ================= First run ================= */
  WP.welcome = function () {
    var box = A.$('welcome'), d = S.get().profile, data = A.kept('setup') || { name: '' }, field;
    A.$('app').hidden = true; box.hidden = false;
    ui.day = ui.week = ui.month = ui.goalOpen = ui.journalDay = ui.habitEdit = ui.waterDay = null; ui.query = ui.journalQuery = ''; ui.weekMode = d.weekView; ui.focusLen = d.lengths[1];
    A.views.today.reset(); A.views.workout.reset(); ui.hourDay = null; ui.view = 'today';
    field = h('input.field.big', { type: 'text', value: data.name, 'aria-label': 'Your first name', maxlength: 60, autocomplete: 'given-name', dir: 'auto', enterkeyhint: 'done', oninput: function () { data.name = field.value; A.keep('setup', data); } });
    box.replaceChildren(S.status.recovered ? h('div.notice.dmg', { role: 'alert' }, A.damaged()) : '', h('form.welcome-box.glass.lens', { 'aria-label': 'Set up', onsubmit: function (e) {
      e.preventDefault(); A.keep('setup', null);
      S.change(function (s) { s.profile.setup = true; s.profile.name = field.value.trim().slice(0, 60); }, { silent: true });
      A.begin(); A.jumpToAsk();
    } }, h('div.welcome-body', null, h('h1', { text: 'What\u2019s your name?' }), field), h('div.welcome-foot', null, h('span.grow'), h('button.btn.solid', { type: 'submit', text: 'Start' }))));
    WP.glass.refresh(); setTimeout(function () { field.focus(); }, 30);
  };
})();

