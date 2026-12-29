
/* Streaks: things a person is staying off or keeping up, with a medal for every mark they pass. They count by themselves.
   People: who matters, when they last talked, birthdays and plans with them. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, K = WP.kit, P = WP.parse, ui = A.ui, form = null;
  function many(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function plain(d) { return D.label(d, null, { plain: true }).replace(/^\w+, /, '') + (d.slice(0, 4) !== A.today().slice(0, 4) ? ', ' + d.slice(0, 4) : ''); }
  function sheetHead(t) { return h('div.sheet-head', { key: 'h' }, h('h2', { text: t }), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', 'data-fk': 'sh-x', onclick: A.leaveSheet }, icon('x'))); }
  function focusFirst(box) { if (!A.touched()) setTimeout(function () { var i = box.querySelector('input'); if (i) i.focus(); }, 30); }

  /* ================= medals ================= */
  function tier(n) { return n < 14 ? 1 : n < 60 ? 2 : n < 180 ? 3 : n < 500 ? 4 : 5; }
  function mark(n) { return n >= 365 && n % 365 === 0 ? [n / 365, n === 365 ? 'year' : 'years'] : [n, 'days']; }
  /* state: got, next (with how far, 0 to 1) or later */
  function coin(n, state, frac) { var m = mark(n); return h('span.coin.t' + tier(n) + '.' + state, { style: state === 'next' ? '--p:' + (frac * 100).toFixed(1) + '%' : null }, h('i'), h('b', { text: m[0], 'data-u': m[1] === 'days' ? null : 'y' }), h('small', { text: m[1] })); }
  A.coin = coin;
  var IDEAS = ['No sugar', 'No alcohol', 'No smoking', 'Daily walk', 'Up before 7', 'No takeout', 'No phone in bed', 'Cold shower'];

  function editStreak(id, start) {
    var s = id && A.byId(S.get().streaks, id); form = { name: s ? s.name : start || '', since: s ? s.since : A.today() };
    A.openSheet(s ? 'Change ' + s.name : 'Start a streak', function (box) {
      var f = form;
      function save() {
        var n = f.name.trim(), u; if (!n) { var i = box.querySelector('input'); if (i) i.focus(); return; }
        u = A.change(function (x) { var y = id && A.byId(x.streaks, id); if (y) { y.name = n; y.since = f.since; } else x.streaks.push({ id: S.uid(), name: n, since: f.since, best: 0, past: [] }); });
        A.closeSheet(); if (u) A.toast(id ? 'Saved' : n + ' started', u);
      }
      function draw() {
        var d = K.streakDays(f, A.today()), m = K.medals(d);
        A.patch(box, sheetHead(s ? 'Change ' + s.name : 'What are you staying off or keeping up?'),
          h('div.supp-edit', { key: 'e' }, h('div.supp-big.coinbox', { key: 'c' }, m.prev ? coin(m.prev, 'got') : coin(m.next, 'next', m.frac)),
            h('div.supp-form', { key: 'f' }, h('input.field', { type: 'text', value: f.name, placeholder: 'Like: no sugar', 'aria-label': 'Name', 'data-fk': 'st-name', 'data-draft': true, maxlength: 80, dir: 'auto', autocomplete: 'off', oninput: function () { f.name = this.value; }, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } } }),
              h('div.sincebox', null, h('span', { text: 'Counting from' }), A.dayButton({ fk: 'st-since', date: f.since, max: A.today(), text: f.since === A.today() ? 'today' : plain(f.since), pick: function (v) { if (v) { f.since = v; draw(); } } })),
              h('p.dim', { text: d ? many(d, 'day') + ' so far' : 'The first medal is at 3 days' }))),
          s ? null : h('div.known', { key: 'k' }, IDEAS.map(function (n) { return h('button.chip', { type: 'button', text: n, 'aria-pressed': String(f.name === n), onclick: function () { f.name = n; draw(); } }); })),
          h('div.sheet-foot', { key: 'z' }, s ? h('button.btn.danger', { type: 'button', text: 'Remove', onclick: function () { var u = A.change(function (x) { x.streaks = x.streaks.filter(function (y) { return y.id !== s.id; }); }); A.closeSheet(); A.toast(s.name + ' removed', u); } }) : null, h('span.grow'), h('button.btn.lit', { type: 'button', 'data-fk': 'st-save', text: s ? 'Save' : 'Start', onclick: save })));
      }
      draw(); if (!s) focusFirst(box);
      A.askFirst({ fresh: !s, now: function () { return f.name.trim() + '|' + f.since; }, save: save, redraw: draw });
    }, 'streak');
  }
  function again(id) {
    var t = A.today(), n, u = A.change(function (x) { var y = A.byId(x.streaks, id); if (!y) return; n = K.streakDays(y, t); y.best = Math.max(y.best || 0, n); if (n) y.past.push({ from: y.since, to: t }); y.since = t; });
    if (u) A.toast(n ? 'Back to day one. Your ' + many(n, 'day') + ' are kept' : 'Back to day one', u);
  }
  function longest(l, t) { return l.slice().sort(function (a, b) { return K.streakDays(b, t) - K.streakDays(a, t); }); }
  A.views.streaks = {
    render: function (box) {
      var t = A.today(), l = longest(S.get().streaks, t);
      A.patch(box, h('div.pageview.streaksview', null, h('div.bar', { key: 'bar' }, h('h1.title.fadein', { text: 'Streaks' }), h('span.grow'), l.length ? h('button.btn.lit', { type: 'button', 'data-fk': 'st-add', onclick: function () { editStreak(null); } }, icon('plus'), 'Start one') : null),
        l.length ? h('ul.medalgrid' + (l.length === 1 ? '.one' : ''), { key: 'g' }, l.map(function (s) {
          var d = K.streakDays(s, t), m = K.medals(d), show, best = Math.max(s.best || 0, d), at;
          /* six marks around where the person is now: what is won, the next one, and what comes after */
          at = K.MEDALS.indexOf(m.next); if (at < 0) show = m.got.slice(-5).concat(m.next); else { at = Math.max(0, Math.min(K.MEDALS.length - 6, at - 3)); show = K.MEDALS.slice(at, at + 6); }
          return h('li.mcard.panel.glass.lens', { key: s.id, 'data-streak': s.id },
            h('div.mc-coin', { key: 'c' }, m.prev ? coin(m.prev, 'got') : coin(m.next, 'next', m.frac)),
            h('div.mc-words', { key: 'w' }, h('h2', { text: s.name, dir: 'auto' }), h('p.mc-n', null, h('b', { text: d }), h('span', { text: d === 1 ? 'day' : 'days' })), h('p.dim', { text: (d ? 'Since ' + plain(s.since) : 'Started today') + (best > d ? ', best ' + many(best, 'day') : '') })),
            h('div.mc-next', { key: 'n' }, h('div.pbar', { role: 'img', 'aria-label': Math.round(m.frac * 100) + ' percent of the way to the next medal' }, h('i', { style: 'width:' + (m.frac * 100).toFixed(1) + '%' })), h('p', null, h('b', { text: many(m.next - d, 'day') }), ' to the ' + mark(m.next).join('-').replace(/s$/, '') + ' medal')),
            h('ol.mrow', { key: 'r' }, show.map(function (x) { return h('li', { key: x, title: x <= d ? 'Won on ' + plain(D.addDays(s.since, x)) : 'On ' + plain(D.addDays(s.since, x)) }, coin(x, x <= d ? 'got' : x === m.next ? 'next' : 'ahead', m.frac)); })),
            h('div.mc-act', { key: 'a' }, h('button.btn.small', { type: 'button', 'data-fk': 'sr-' + s.id, title: 'Slipped? Count from today again', onclick: function () { again(s.id); } }, icon('undo'), 'Start over'), h('button.icon-btn.small', { type: 'button', 'aria-label': 'Change ' + s.name, title: 'Change', 'data-fk': 'sc-' + s.id, onclick: function () { editStreak(s.id); } }, icon('pencil'))));
        })) : h('div.bigempty.glass.lens', { key: 'e' }, h('div.fan.coins', { 'aria-hidden': 'true' }, [3, 14, 30, 90, 365].map(function (n) { return coin(n, 'got'); })), h('h2', { text: 'Pick one thing to stay off or keep up' }), h('div.known', null, IDEAS.map(function (n) { return h('button.chip', { type: 'button', text: n, onclick: function () { editStreak(null, n); } }); })), h('button.link', { type: 'button', text: 'or type \u201cno sugar since Monday\u201d', onclick: function () { A.jumpToAsk(); A.fillSay('no sugar since Monday'); } }))));
    }
  };
  /* on the homepage: the longest ones */
  A.streakCard = function (box) {
    var t = A.today(), l = longest(S.get().streaks, t);
    A.patch(box, h('div.head', { key: 'h' }, A.cardHead('Streaks', 'streaks', 'sk-go'), h('button.icon-btn.small', { type: 'button', title: 'Start one', 'aria-label': 'Start a streak', 'data-fk': 'sk-add', onclick: function () { editStreak(null); } }, icon('plus'))),
      l.length ? h('ul.minis.scroll', { key: 'l' }, l.slice(0, 6).map(function (s) { var d = K.streakDays(s, t), m = K.medals(d); return h('li', { key: s.id }, m.prev ? coin(m.prev, 'got') : coin(m.next, 'next', m.frac), h('span.mini-w', null, h('b', { text: s.name, dir: 'auto' }), h('small', { text: many(d, 'day') }))); }))
        : h('div.empty', { key: 'e' }, h('button.example', { type: 'button', text: 'No sugar since Monday', onclick: function () { A.fillSay('no sugar since Monday'); } })));
  };

  /* ================= people ================= */
  var EVERY = [[0, 'Off'], [7, 'Week'], [14, '2 weeks'], [30, 'Month'], [90, '3 months']], HOW = [['called', 'Called'], ['texted', 'Texted'], ['saw', 'Saw']];
  function first(n) { return n.trim().charAt(0).toUpperCase(); }
  function mdText(md) { return D.MONTH_NAMES[+md.slice(0, 2) - 1] + ' ' + +md.slice(3); }
  function facts(p) {
    var t = A.today(), s = S.get(), l = K.lastTalk(p, s.items, t), o = { last: l, days: l ? D.diffDays(l, t) : null, due: K.personDue(p, s.items, t) };
    /* how warm it is: full on the day itself, cooling to nothing by the time it is due again */
    o.warm = l ? Math.max(0, 1 - o.days / (p.every || 30)) : 0;
    o.said = !l ? 'Not yet' : o.days === 0 ? 'Today' : o.days === 1 ? 'Yesterday' : o.days + ' days ago'; o.how = l && p.log[l] !== 'talked' ? p.log[l] : ''; return o;
  }
  function face(p, f) { return h('span.face' + (f && f.due ? '.due' : ''), { style: '--w:' + (f ? f.warm : 0).toFixed(3), 'aria-hidden': 'true' }, h('b', { text: first(p.name) })); }
  function talk(id, how, back) {
    var t = back || A.today(), p = A.byId(S.get().people, id), had = p && p.log[t] === how;
    var u = A.change(function (s) { var y = A.byId(s.people, id); if (!y) return; if (had) delete y.log[t]; else y.log[t] = how; }); if (u && !had) A.toast('Saved: ' + how + ' ' + p.name, u);
  }
  function soon(days) {
    var t = A.today(), end = D.addDays(t, days), out = [], s = S.get();
    s.people.forEach(function (p) { var b = K.nextBday(p.md, t); if (b && b <= D.addDays(t, 366)) out.push({ date: b, text: p.name + '\u2019s birthday', icon: 'star', id: p.id, key: 'b' + p.id, far: b > end }); });
    for (var i = 0; i <= 30; i++) (function (d) { A.occurrences(d).forEach(function (o) { if (o.done || !s.people.some(function (p) { return K.about(o.item, p); })) return; if (out.some(function (x) { return x.item === o.item.id; })) return; out.push({ date: d, time: A.timeOn(o.item, d), text: o.item.title, icon: 'week', item: o.item.id, key: 'i' + o.item.id + d }); }); })(D.addDays(t, i));
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time == null ? 2000 : a.time) - (b.time == null ? 2000 : b.time); });
  }
  function editPerson(id, start) {
    var p = id && A.byId(S.get().people, id); form = { name: p ? p.name : start || '', md: p ? p.md : null, bday: p && p.md ? mdText(p.md) : '', every: p ? p.every || 0 : 7, note: p ? p.note : '' };
    A.openSheet(p ? p.name : 'Add someone', function (box) {
      var f = form, bad = false, live = p && A.liveBox({ key: 'pn-' + p.id, get: function () { return (A.byId(S.get().people, p.id) || p).note || ''; }, set: function (s, v) { var y = A.byId(s.people, p.id); if (y) y.note = v; } });
      function save() {
        var n = f.name.trim(), md = null, x, u; if (!n) { var i = box.querySelector('input'); if (i) i.focus(); return; }
        if (f.bday.trim()) { x = P.parse('x ' + f.bday.trim(), { now: new Date(), defaultDate: A.today() })[0]; if (!x || !x.date || !x.said.date) { bad = true; draw(); i = box.querySelector('[data-fk="pe-bday"]'); if (i) i.focus(); return; } md = x.date.slice(5); }
        u = A.change(function (s) { var y = id && A.byId(s.people, id); if (!y) { y = { id: S.uid(), name: n, md: null, every: null, note: '', created: A.today(), log: {} }; s.people.push(y); } y.name = n; y.md = md; y.every = f.every || null; y.note = f.note.trim(); });
        A.closeSheet(); if (u) A.toast(id ? 'Saved' : n + ' added', u);
      }
      function draw() {
        var q = id && A.byId(S.get().people, id), days = q ? Object.keys(q.log).sort().reverse() : [];
        A.patch(box, sheetHead(p ? p.name : 'Who matters to you?'),
          h('div.supp-edit', { key: 'e' }, h('div.supp-big.facebox', { key: 'c' }, face({ name: f.name || '?' }, q ? facts(q) : { warm: 1 })),
            h('div.supp-form', { key: 'f' }, h('input.field', { type: 'text', value: f.name, placeholder: 'Name', 'aria-label': 'Name', 'data-fk': 'pe-name', 'data-draft': true, maxlength: 80, dir: 'auto', autocomplete: 'off', oninput: function () { var a = first(f.name); f.name = this.value; if (first(f.name) !== a) draw(); }, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } } }),
              h('input.field', { type: 'text', value: f.bday, placeholder: 'Birthday, like May 4', 'aria-label': 'Birthday', 'aria-invalid': bad ? 'true' : null, 'data-fk': 'pe-bday', 'data-draft': true, maxlength: 30, autocomplete: 'off', oninput: function () { f.bday = this.value; bad = false; } }), bad ? h('p.err', { text: 'Type a day, like May 4.' }) : null,
              h('div.everybox', null, h('span', { text: 'Remind me to talk every' }), h('div.seg', { role: 'group', 'aria-label': 'Remind me to talk every' }, EVERY.map(function (x) { return h('button', { type: 'button', text: x[1], 'aria-pressed': String(f.every === x[0]), 'data-fk': 'pe-e' + x[0], onclick: function () { f.every = x[0]; draw(); } }); }))))),
          h('textarea.field', { key: 'n', rows: 2, value: f.note, placeholder: 'Things to remember, like gift ideas', 'aria-label': 'Notes', 'data-fk': 'pe-note', 'data-draft': true, maxlength: 4000, dir: 'auto', oninput: function () { f.note = this.value; if (live) live.input.call(this); }, onchange: live ? live.change : null }),
          days.length ? h('ul.list.talks', { key: 'l' }, days.slice(0, 40).map(function (d) { return h('li.item', { key: d }, h('span.item-title', { text: q.log[d].charAt(0).toUpperCase() + q.log[d].slice(1) }), h('span.item-when', { text: D.label(d, A.today()) }), h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove ' + D.label(d, A.today()), 'data-fk': 'pt-' + d, onclick: function () { A.change(function (s) { delete A.byId(s.people, id).log[d]; }); draw(); } }, icon('x'))); })) : null,
          h('div.sheet-foot', { key: 'z' }, p ? h('button.btn.danger', { type: 'button', text: 'Remove', onclick: function () { var u = A.change(function (x) { x.people = x.people.filter(function (y) { return y.id !== p.id; }); }); A.closeSheet(); A.toast(p.name + ' removed', u); } }) : null, h('span.grow'), h('button.btn.lit', { type: 'button', 'data-fk': 'pe-save', text: p ? 'Save' : 'Add', onclick: save })));
      }
      draw(); if (!p) focusFirst(box);
      /* notes on someone already here save as they are typed, so only the rest is asked about */
      A.askFirst({ fresh: !p, now: function () { return JSON.stringify([f.name.trim(), f.bday.trim(), f.every, p ? 0 : f.note.trim()]); }, save: save, redraw: draw });
    }, 'person');
  }
  function order(l) { return l.map(function (p) { return { p: p, f: facts(p) }; }).sort(function (a, b) { return (b.f.due ? 1 : 0) - (a.f.due ? 1 : 0) || a.f.warm - b.f.warm || (a.p.name < b.p.name ? -1 : 1); }); }
  A.views.people = {
    render: function (box) {
      var t = A.today(), l = order(S.get().people), next = soon(60);
      A.patch(box, h('div.pageview.peopleview', null, h('div.bar', { key: 'bar' }, h('h1.title.fadein', { text: 'People' }), h('span.grow'), l.length ? h('button.btn.lit', { type: 'button', 'data-fk': 'pp-add', onclick: function () { editPerson(null); } }, icon('plus'), 'Add someone') : null),
        l.length ? h('div.peoplegrid', { key: 'g' },
          h('ul.folk', { key: 'f' }, l.map(function (x) {
            var p = x.p, f = x.f, b = K.nextBday(p.md, t), left = b && D.diffDays(t, b);
            return h('li.pcard.panel.glass.lens' + (f.due ? '.due' : ''), { key: p.id, 'data-person': p.id },
              h('button.pc-main', { type: 'button', key: 'm', 'data-fk': 'pp-' + p.id, 'aria-label': p.name + '. Last talked: ' + f.said + '. Open', onclick: function () { editPerson(p.id); } }, face(p, f),
                h('span.pc-w', null, h('b', { text: p.name, dir: 'auto' }), h('span.pc-last', { text: f.said }), h('small', { text: f.due ? 'Time to talk' : f.how ? f.how.charAt(0).toUpperCase() + f.how.slice(1) : p.every ? 'Every ' + (p.every === 7 ? 'week' : p.every === 14 ? '2 weeks' : p.every === 30 ? 'month' : p.every === 90 ? '3 months' : p.every + ' days') : '' }))),
              h('p.pc-b', { key: 'b' }, left != null ? [icon('star'), h('span', { text: left === 0 ? 'Birthday today' : mdText(p.md) + (left < 100 ? ', in ' + many(left, 'day') : '') })] : p.note ? h('span', { text: p.note.split('\n')[0], dir: 'auto' }) : null),
              h('div.pc-act', { key: 'a', role: 'group', 'aria-label': 'Today' }, HOW.map(function (w) { return h('button.btn.small', { type: 'button', text: w[1], 'aria-pressed': String(p.log[t] === w[0]), 'data-fk': 'pl-' + p.id + w[0], onclick: function () { talk(p.id, w[0]); } }); })));
          })),
          h('section.panel.glass.lens.comingup', { key: 'c', 'aria-label': 'Coming up' }, h('div.head', null, h('h2', { text: 'Coming up' })),
            next.length ? h('ul.list.scroll', { key: 'l' }, next.map(function (x) { return h('li', { key: x.key }, h('button.cu', { type: 'button', 'data-fk': 'cu-' + x.key, onclick: function () { if (x.id) editPerson(x.id); else A.openDay(x.date); } }, h('span.cu-d', null, h('small', { text: D.MONTH_SHORT[+x.date.slice(5, 7) - 1] }), h('b', { text: +x.date.slice(8) })), h('span.cu-w', null, h('b', { text: x.text, dir: 'auto' }), h('small', { text: D.diffDays(t, x.date) < 2 ? D.label(x.date, t) + (x.time != null ? ', ' + D.fmtTime(x.time, A.profile().clock) : '') : x.time != null ? D.DAY_NAMES[D.dow(x.date)] + ', ' + D.fmtTime(x.time, A.profile().clock) : 'In ' + many(D.diffDays(t, x.date), 'day') })))); }))
              : h('div.empty', { key: 'e' }, h('p', { text: 'Birthdays and plans with people show here.' })),
            h('button.example', { type: 'button', key: 'x', text: 'call ' + l[0].p.name.split(' ')[0] + ' Sunday at 5', onclick: function () { var v = this.textContent; A.jumpToAsk(); A.fillSay(v); } })))
          : h('div.bigempty.glass.lens', { key: 'e' }, h('div.fan.faces', { 'aria-hidden': 'true' }, [['M', .35], ['D', .7], ['S', 1], ['J', .55], ['A', .2]].map(function (x) { return face({ name: x[0] }, { warm: x[1] }); })), h('h2', { text: 'Add the people you want to stay close to' }), h('div.known', null, ['Mom', 'Dad', 'Partner', 'Best friend', 'Brother', 'Sister'].map(function (n) { return h('button.chip', { type: 'button', text: n, onclick: function () { editPerson(null, n); } }); })), h('button.link', { type: 'button', text: 'or type \u201ccalled Mom\u201d', onclick: function () { A.jumpToAsk(); A.fillSay('called Mom'); } }))));
    }
  };
  A.peopleCard = function (box) {
    var t = A.today(), l = order(S.get().people);
    A.patch(box, h('div.head', { key: 'h' }, A.cardHead('People', 'people', 'pc-go'), h('button.icon-btn.small', { type: 'button', title: 'Add someone', 'aria-label': 'Add someone', 'data-fk': 'pc-add', onclick: function () { editPerson(null); } }, icon('plus'))),
      l.length ? h('ul.minis.scroll', { key: 'l' }, l.slice(0, 6).map(function (x) { return h('li', { key: x.p.id }, face(x.p, x.f), h('span.mini-w', null, h('b', { text: x.p.name, dir: 'auto' }), h('small', { text: x.f.said })), x.p.log[t] ? null : h('button.btn.small', { type: 'button', text: 'Called', 'data-fk': 'pq-' + x.p.id, onclick: function () { talk(x.p.id, 'called'); } })); }))
        : h('div.empty', { key: 'e' }, h('button.example', { type: 'button', text: 'called Mom', onclick: function () { A.fillSay('called Mom'); } })));
  };
})();

