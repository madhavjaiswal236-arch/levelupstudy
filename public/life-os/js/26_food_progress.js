
/* Food: what was eaten on a day, the targets, the last two weeks and the list of typical foods.
   Progress: one lift, runs and body weight as lines, with every entry behind them. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, T = WP.train, F = WP.fuel, ui = A.ui;
  var draft = A.kept('meal') || { name: '', cal: '', pro: '' }, seek = '', wdraft = A.kept('scale') || '';
  function big(n) { return Math.round(n).toLocaleString('en-US'); }
  function units() { var p = A.profile(); return { unit: p.weight, dist: p.dist }; }
  function shortDay(d) { return D.label(d, null).replace(/^\w+, /, ''); }
  function number(v, hi) { v = String(v).replace(/[^\d.,]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'); var n = parseFloat(v); return n >= 0 && n <= hi ? n : null; }
  function foodDay() { return ui.foodDay && ui.foodDay <= A.today() ? ui.foodDay : A.today(); }
  function addFood(d, f) { var u = A.change(function (s) { (s.food[d] = s.food[d] || []).push({ id: S.uid(), name: f.name, cal: f.cal, pro: f.pro, list: f.list }); }); A.toast('Added ' + A.cut(f.name) + (d === A.today() ? '' : ' to ' + A.near(d)), u); }
  function changeFood(d, id, fn, said) { var u = A.change(function (s) { var x = A.byId(s.food[d] || [], id); if (x) fn(x); }); if (u) A.toast(said || 'Saved', u); }

  A.views.food = {
    render: function (box) {
      var t = A.today(), d = foodDay(), p = A.profile(), l = S.get().food[d] || [], o = F.total(l), days = [], i, x, max = p.cal || 0, q = seek.trim().toLowerCase(), usual = {}, order = [];
      for (i = 13; i >= 0; i--) { x = D.addDays(t, -i); days.push({ d: x, o: F.total(S.get().food[x]) }); max = Math.max(max, days[days.length - 1].o.cal); } max = max * 1.1 || 1;
      /* what this person logged before, newest first, is quicker than any list */
      Object.keys(S.get().food).sort().reverse().forEach(function (k) { S.get().food[k].forEach(function (f) { var n = f.name.toLowerCase(); if (!usual[n] && !f.list && (f.cal != null || f.pro != null)) { usual[n] = 1; order.push(f); } }); });
      function go(v) { ui.foodDay = v >= t ? null : v; A.render(); }
      function inp(k, ph, label, cls) { return h('input.field' + cls, { type: 'text', inputmode: k === 'name' ? null : 'decimal', value: draft[k], placeholder: ph, 'aria-label': label, 'data-fk': 'fm-' + k, 'data-draft': true, maxlength: k === 'name' ? 120 : 7, dir: 'auto', autocomplete: 'off', enterkeyhint: 'done', oninput: function () { draft[k] = this.value; A.keep('meal', draft.name || draft.cal || draft.pro ? draft : null); } }); }
      var pick = F.FOODS.filter(function (f) { return !q || f.words.some(function (w) { return w.indexOf(q) >= 0; }); }), mine = order.filter(function (f) { return !q || f.name.toLowerCase().indexOf(q) >= 0; }).slice(0, q ? 20 : 6);
      function quick(f, sub, list) { return h('li', { key: (list ? 'l-' : 'm-') + f.name }, h('button.result', { type: 'button', 'data-fk': (list ? 'fl-' : 'fu-') + f.name, title: 'Add it', onclick: function () { addFood(d, { name: f.name, cal: f.cal, pro: f.pro, list: list ? 1 : undefined }); } }, h('span.item-title', null, f.name, sub ? h('small', { text: sub }) : null), h('b', { text: A.foodText(f) }), icon('plus'))); }
      A.patch(box, h('div.pageview.foodview', null,
        h('div.bar', { key: 'bar' }, h('h1.title.fadein', { text: 'Food' }), h('div.bar-nav', null, h('button.icon-btn', { type: 'button', 'aria-label': 'Day before', 'data-fk': 'fd-prev', onclick: function () { go(D.addDays(d, -1)); } }, icon('left')),
          A.dayButton({ fk: 'fd-day', date: d, max: t, text: D.label(d, t, { long: true }), title: 'Go to a day', pick: function (v) { if (v) go(v); } }), h('button.icon-btn', { type: 'button', 'aria-label': 'Day after', disabled: d >= t, 'data-fk': 'fd-next', onclick: function () { go(D.addDays(d, 1)); } }, icon('right')))),
        h('div.two', { key: 'two' },
          h('section.panel.glass.lens.tall', { key: 'day', 'aria-label': 'Eaten' },
            h('div.fsum', { key: 'sum' }, h('div.rings', { key: 'r', 'data-own': 1 }),
              h('p.fcal', { key: 'c' }, h('b', { text: big(o.cal) }), h('span', null, p.cal ? ['of ', A.editAim('cal', 'f-cal'), ' calories'] : ['calories, ', A.editAim('cal', 'f-cal', 'set a target')])),
              h('p.fpro', { key: 'p' }, h('b', { text: T.num(o.pro) }), h('span', null, p.pro ? ['of ', A.editAim('pro', 'f-pro'), ' g protein'] : ['g protein, ', A.editAim('pro', 'f-pro', 'set a target')]))),
            h('form.inline-add.mealform', { key: 'f', onsubmit: function (e) {
              e.preventDefault(); var n = draft.name.trim(), c = draft.cal.trim() ? number(draft.cal, 20000) : null, g = draft.pro.trim() ? number(draft.pro, 1000) : null, r;
              if (!n) { this.querySelector('input').focus(); return; }
              /* the name box also understands a whole line, like "burrito 700 cal 38g protein" */
              r = c == null && g == null ? F.readFood(n) : null;
              addFood(d, r || { name: n.charAt(0).toUpperCase() + n.slice(1), cal: c == null ? null : Math.round(c), pro: g });
              draft = { name: '', cal: '', pro: '' }; A.keep('meal', null); Array.prototype.forEach.call(this.querySelectorAll('input'), function (b) { b.value = ''; b._v = ''; }); if (!A.touched()) this.querySelector('input').focus();
            } }, inp('name', 'What you ate', 'What you ate', '.fname'), inp('cal', 'Calories', 'Calories', '.num'), inp('pro', 'Protein g', 'Grams of protein', '.num'), h('button.btn.solid', { type: 'submit', text: 'Add' })),
            l.length ? h('ul.list.scroll.meals', { key: 'l' }, l.map(function (f) {
              function part(k, unit, hi) { return A.edit({ key: 'm' + k + f.id, text: f[k] == null ? 'Add ' + (k === 'cal' ? 'calories' : 'protein') : (k === 'cal' ? big(f.cal) : T.num(f.pro)) + unit, value: f[k] == null ? '' : f[k], label: k === 'cal' ? 'Calories' : 'Protein', kind: 'num', max: 8, cls: f[k] == null ? 'unset' : '', save: function (v) { var n = v ? number(v, hi) : null; if (v && n == null) return 'Type a number.'; changeFood(d, f.id, function (y) { y[k] = n == null ? null : k === 'cal' ? Math.round(n) : Math.round(n * 10) / 10; delete y.list; }); } }); }
              return h('li.item', { key: f.id }, A.edit({ key: 'mn' + f.id, text: f.name, value: f.name, label: 'Food', cls: 'fill item-title', max: 120, title: 'Rename', save: function (v) { if (!v) return 'It needs a name.'; changeFood(d, f.id, function (y) { y.name = v; }, 'Renamed'); } }), f.list ? h('span.dim.typ', { text: 'typical' }) : null, h('span.grow'), h('span.mnum', null, part('cal', ' cal', 20000)), h('span.mnum', null, part('pro', ' g', 1000)),
                h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove ' + f.name, 'data-fk': 'mx-' + f.id, onclick: function () { A.toast('Removed ' + A.cut(f.name), A.change(function (s) { s.food[d] = s.food[d].filter(function (y) { return y.id !== f.id; }); if (!s.food[d].length) delete s.food[d]; })); } }, icon('x')));
            })) : h('p.empty', { key: 'e', text: d === t ? 'Nothing logged yet.' : 'Nothing logged this day.' })),
          h('div.stack', { key: 'side' },
            h('section.panel.glass.lens.fhist', { key: 'hist', 'aria-label': 'Last 14 days' }, h('div.head', null, h('h2', { text: 'Calories' }), h('span.meta', { text: 'Last 14 days' })),
              h('div.wchart', null, p.cal ? h('div.wline', { style: 'bottom:' + p.cal / max * 100 + '%' }) : null, h('div.wbars', null, days.map(function (y) { var said = D.label(y.d, null, { plain: true }) + ': ' + big(y.o.cal) + ' calories, ' + T.num(y.o.pro) + ' g protein'; return h('button.wbar' + (y.d === d ? '.sel' : '') + (y.d === t ? '.now' : '') + (p.cal && y.o.cal >= p.cal ? '.hit' : ''), { type: 'button', key: y.d, 'data-fk': 'fb-' + y.d, title: said, 'aria-label': said, onclick: function () { go(y.d); } }, h('i', { style: 'height:' + y.o.cal / max * 100 + '%' })); }))),
              h('div.waxis', null, h('span', { text: shortDay(days[0].d) }), h('span', { text: 'Today' }))),
            h('section.panel.glass.lens.flist', { key: 'list', 'aria-label': 'Quick add', 'data-type': '[data-fk="fd-find"]' }, h('label.searchbox', { key: 's' }, icon('search'), h('input.field', { type: 'search', placeholder: 'Find a food', 'aria-label': 'Find a food', value: seek, 'data-fk': 'fd-find', 'data-draft': true, autocomplete: 'off', oninput: function () { seek = this.value; A.render(); } })),
              h('div.scroll', { key: 'l', 'data-sk': 'foods' }, mine.length ? [h('h3', { key: 'a', text: 'Logged before' }), h('ul.list', { key: 'al' }, mine.map(function (f) { return quick(f); }))] : null,
                h('h3', { key: 'b', text: 'Typical amounts, rounded' }), pick.length ? h('ul.list', { key: 'bl' }, pick.map(function (f) { return quick(f, f.per, true); })) : h('p.dim', { key: 'no', text: 'Not in the list. Type it with its numbers on the left.' })))))));
      var r = box.querySelector('.fsum .rings'), key = [o.cal, o.pro, p.cal, p.pro].join(); if (r._raw !== key) { r._raw = key; r.innerHTML = A.rings(p.cal ? o.cal / p.cal : 0, p.pro ? o.pro / p.pro : 0); }
    },
    dayChange: function () { ui.foodDay = null; },
    escape: function (el) { if (seek && el && el.getAttribute('data-fk') === 'fd-find') { seek = ''; A.render(); } else if (ui.foodDay) { ui.foodDay = null; A.render(); } }
  };

  /* ================= Progress ================= */
  function draw(box, sel, o) { var c = box.querySelector(sel + ' .chartbox'), key = JSON.stringify(o.pts || 0) + o.title; if (c && c._raw !== key) { c._raw = key; c.replaceChildren(A.chart(o.pts, o.title + ', ' + o.big + ' ' + o.unit + ', ' + o.sub)); } }
  /* one bar for each run, as tall as it was long. The longest is the lightest. */
  function bars(o, runs, dist) {
    var l = runs.slice(0, 14).reverse(), max = Math.max.apply(null, l.map(function (x) { return x.d; }));
    return h('div.rbars', { key: 'c', role: 'img', 'aria-label': 'The last ' + l.length + ' runs by distance' }, l.map(function (x) { return h('button.rbar' + (x.d === max ? '.top' : ''), { type: 'button', key: x.id, 'data-fk': 'rb-' + x.id, title: shortDay(x.date) + ': ' + T.num(x.d) + ' ' + dist, onclick: function () { A.openWorkout(x.date, 'run'); } }, h('span', { text: T.num(x.d) }), h('i', { style: 'height:' + Math.max(6, x.d / max * 100) + '%' }), h('small', { text: D.parts(x.date).d })); }));
  }
  function head(o, extra) { return h('div.head', { key: 'h' }, h('h2', null, extra || o.title), o.n > 1 ? h('span.meta', { text: shortDay(o.from) + ' to ' + shortDay(o.to) }) : null); }
  function num(o) { return h('p.pbig', { key: 'b' }, h('b', { text: o.big }), h('span', { text: o.unit }), h('em', { text: o.sub })); }
  A.views.progress = {
    render: function (box) {
      var s = S.get(), w = s.workout, u = units(), t = A.today(), a = A.trend('lift', null, 60), r = A.trend('run', null, 60), g = A.trend('scale', null, 365), runs = F.runs(w, u.dist).reverse(), sc = Object.keys(s.scale).sort().reverse(), wk = D.startOfWeek(t, s.profile.weekStart), far = runs.filter(function (x) { return x.date >= wk; }).reduce(function (n, x) { return n + x.d; }, 0), bests = T.bests(w);
      A.patch(box, h('div.pageview.progressview', null, h('div.bar', { key: 'bar' }, h('h1.title.fadein', { text: 'Progress' })),
        h('div.pgrid', { key: 'g' },
          h('section.panel.glass.lens.pg-lift', { key: 'lift', 'aria-label': 'Lift' }, head(a, a.id ? h('button.ed-b.dayb', { type: 'button', 'data-fk': 'pp-pick', title: 'Choose another exercise', text: a.title, onclick: function () { A.pickLift(this); } }) : null),
            a.pts ? [num(a), h('div.chartbox', { key: 'c', 'data-own': 1 })] : h('p.empty', { key: 'e', text: 'Log a few sets and the line starts here.' })),
          h('section.panel.glass.lens.pg-best', { key: 'best', 'aria-label': 'Personal bests' }, h('div.head', { key: 'h' }, h('h2', { text: 'Personal bests' })),
            bests.length ? h('ul.list.scroll', { key: 'l' }, bests.map(function (x) { var e = T.ex(w, x.ex); return h('li', { key: x.set.id }, h('button.result', { type: 'button', 'data-fk': 'pq-' + x.set.id, title: 'See that workout', onclick: function () { A.openWorkout(x.date, x.ex); } }, h('span.item-title', { text: x.cardio ? T.num(T.distIn(x.set, u.dist)) + ' ' + u.dist + ' ' + e.name.toLowerCase() : e.name, dir: 'auto' }), h('b', { text: x.cardio ? T.time(x.set.sec) : T.setText(x.set, u) }), h('span.dim', { text: shortDay(x.date) }))); })) : h('p.empty', { key: 'e', text: 'Your heaviest sets and fastest runs show here.' })),
          h('section.panel.glass.lens.pg-run', { key: 'run', 'aria-label': 'Runs' }, head(r), r.pts ? [num(r), bars(r, runs, u.dist), h('p.ysum', { key: 'y', text: T.num(Math.round(far * 100) / 100) + ' ' + u.dist + ' this week' }),
            h('ul.list.scroll', { key: 'l' }, runs.slice(0, 60).map(function (x) { return h('li', { key: x.id }, h('button.result', { type: 'button', 'data-fk': 'pr-' + x.id, onclick: function () { A.openWorkout(x.date, 'run'); } }, h('span.item-title', { text: shortDay(x.date) }), h('b', { text: T.setText(x.set, u) }), h('span.dim', { text: x.pace ? A.pace(x.pace) + ' / ' + u.dist : '' }))); }))] : h('p.empty', { key: 'e', text: 'Type a run on Today, like: ran ' + (u.dist === 'km' ? '5 km' : '3 miles') + ' in 28 min.' })),
          h('section.panel.glass.lens.pg-scale', { key: 'scale', 'aria-label': 'Body weight', 'data-type': '[data-fk="ps-in"]' }, head(g),
            h('form.inline-add', { key: 'f', onsubmit: function (e) {
              e.preventDefault(); var i = this.querySelector('input'), v = F.readWeight('weight ' + i.value, u.unit), x; if (!v) { A.toast('Type a weight, like ' + (u.unit === 'kg' ? '80.' : '176.')); i.focus(); return; }
              x = A.change(function (q) { q.scale[t] = { w: v.w, u: v.u }; }); wdraft = ''; A.keep('scale', null); i.value = ''; i._v = ''; A.toast('Saved for today', x);
            } }, h('input.field', { type: 'text', inputmode: 'decimal', 'data-fk': 'ps-in', 'data-draft': true, value: wdraft, placeholder: 'Today in ' + u.unit, 'aria-label': 'Body weight today in ' + u.unit, maxlength: 10, autocomplete: 'off', oninput: function () { wdraft = this.value; A.keep('scale', wdraft); } }), h('button.btn', { type: 'submit', text: 'Save' })),
            g.pts ? [num(g), h('div.chartbox', { key: 'c', 'data-own': 1 }), h('ul.list.scroll', { key: 'l' }, sc.slice(0, 120).map(function (d) { return h('li.item', { key: d }, h('span.item-title', { text: D.label(d, t) }), h('span.item-when', null, A.edit({ key: 'sw-' + d, text: T.num(F.weightIn(s.scale[d], u.unit)) + ' ' + u.unit, value: F.weightIn(s.scale[d], u.unit), label: 'Body weight', kind: 'num', max: 10, save: function (v) { var y = F.readWeight('weight ' + v, u.unit); if (!y) return 'Type a weight.'; A.toast('Saved', A.change(function (q) { q.scale[d] = { w: y.w, u: y.u }; })); } })), h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove ' + D.label(d, t), 'data-fk': 'sx-' + d, onclick: function () { A.toast('Removed', A.change(function (q) { delete q.scale[d]; })); } }, icon('x'))); }))] : null))));
      draw(box, '.pg-lift', a); draw(box, '.pg-scale', g);
    }
  };
})();

