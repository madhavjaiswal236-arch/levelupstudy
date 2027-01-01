/* Money Hub: Combines Locked In monthly income goal tracker (dual milestones, 6-month bars,
   cash-in ledger, local CSV deposit importer) with Life OS's existing savings, bills, and spent.
   Zero external bank credentials; all currency formatted via profile.money. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, LI = WP.li;

  var csvOffers = [];

  function incomeInMonth(s, ym) {
    var out = [];
    Object.keys((s.money && s.money.income) || {}).filter(function (dk) { return dk.slice(0, 7) === ym; }).sort().reverse().forEach(function (dk) {
      (s.money.income[dk] || []).forEach(function (e) { out.push(Object.assign({ date: dk }, e)); });
    });
    return out;
  }
  function allIncome(s) {
    var out = [];
    Object.keys((s.money && s.money.income) || {}).forEach(function (dk) {
      (s.money.income[dk] || []).forEach(function (e) { out.push(Object.assign({ date: dk }, e)); });
    });
    return out;
  }

  A.views.money = {
    render: function (box) {
      var s = S.get();
      var p = A.profile();
      var sym = p.money != null && p.money !== '' ? p.money : '$';
      var t = A.today();
      var ym = t.slice(0, 7);
      var y = +t.slice(0, 4), m = +t.slice(5, 7) - 1;
      var entries = incomeInMonth(s, ym);
      var mtd = entries.reduce(function (a, e) { return a + (Number(e.amount) || 0); }, 0);
      var g1 = p.incGoal || 0;
      var g2 = p.topGoal > g1 ? p.topGoal : 0;
      var activeGoal = g1 && mtd < g1 ? g1 : (g2 || g1);
      var fullGoal = g2 || g1;
      var daysInMo = new Date(y, m + 1, 0).getDate();
      var leftDays = Math.max(0, daysInMo - +t.slice(8, 10));

      var months = [];
      for (var i = 5; i >= 0; i--) {
        var md = new Date(y, m - i, 1);
        var mk = md.getFullYear() + '-' + String(md.getMonth() + 1).padStart(2, '0');
        months.push({
          label: D.MONTH_SHORT[md.getMonth()],
          val: incomeInMonth(s, mk).reduce(function (a, e) { return a + (Number(e.amount) || 0); }, 0)
        });
      }
      var maxBar = Math.max(1, fullGoal, Math.max.apply(null, months.map(function (x) { return x.val; })));

      var spentEntries = [];
      Object.keys((s.money && s.money.spent) || {}).filter(function (dk) { return dk.slice(0, 7) === ym; }).sort().reverse().forEach(function (dk) {
        (s.money.spent[dk] || []).forEach(function (x) { spentEntries.push(Object.assign({ date: dk }, x)); });
      });
      var spentTotal = spentEntries.reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0);

      var skipped = (s.money && s.money.skippedCsv) || [];
      var existingIds = {};
      allIncome(s).forEach(function (e) { existingIds[e.id] = 1; });
      var pendingCsv = csvOffers.filter(function (r) { return !existingIds[r.id] && skipped.indexOf(r.id) < 0; });

      var goalCard = h('section.panel.glass.lens.span2', { key: 'm-goal' },
        h('div.head', null,
          h('h2', { text: D.MONTH_NAMES[m] + ' Income' }),
          h('div.row-actions', null,
            h('label.inline', { style: 'font-size:.82rem' }, h('span.dim', { text: 'Currency' }),
              h('select.field', { style: 'width:auto;padding:.24rem 1.8rem .24rem .5rem', 'aria-label': 'Currency symbol', onchange: function () { var val = this.value; A.change(function (st) { st.profile.money = val; }); } },
                ['$', '\u20b9', '\u20ac', '\u00a3'].map(function (c) { return h('option', { value: c, selected: sym === c, text: c }); }))),
            h('label.inline', { style: 'font-size:.82rem' }, h('span.dim', { text: 'First' }),
              h('input.field.num', { type: 'text', inputmode: 'decimal', value: g1 || '', placeholder: 'Goal', 'aria-label': 'First monthly income goal', style: 'width:5.8rem;padding:.25rem .45rem', onchange: function () { var q = LI.cashOf(this.value); A.change(function (st) { st.profile.incGoal = q && q > 0 ? q : null; }); } })),
            h('label.inline', { style: 'font-size:.82rem' }, h('span.dim', { text: 'Ultimate' }),
              h('input.field.num', { type: 'text', inputmode: 'decimal', value: p.topGoal || '', placeholder: 'Top', 'aria-label': 'Ultimate monthly income goal', style: 'width:5.8rem;padding:.25rem .45rem', onchange: function () { var q = LI.cashOf(this.value); A.change(function (st) { st.profile.topGoal = q && q > 0 ? q : null; }); } })))),
        h('p.li-huge', { text: LI.fmtMoney(mtd, sym) }),
        h('div.li-mw', { style: 'margin:.5rem 0' },
          h('div.li-meter', { style: 'height:.7rem' }, h('i', { style: 'width:' + (fullGoal ? Math.min(100, (100 * mtd) / fullGoal) : 0) + '%' })),
          g1 && g2 ? h('i.li-mark', { style: 'left:' + ((100 * g1) / g2) + '%', title: 'First goal: ' + LI.fmtMoney(g1, sym) }) : null),
        h('p.dim', { text: !activeGoal ? 'Set your monthly target above to track daily pace.' : mtd >= activeGoal ? 'Hit it with ' + leftDays + ' days left!' : LI.fmtMoney(activeGoal - mtd, sym) + ' to go \u00b7 ' + leftDays + ' days left (' + LI.fmtMoney(Math.ceil((activeGoal - mtd) / (leftDays + 1)), sym) + '/day).' }),
        h('div.li-mbars', { role: 'img', 'aria-label': 'Monthly income last 6 months' }, months.map(function (mo) {
          return h('div', { key: mo.label },
            h('small', { text: mo.val ? LI.fmtMoney(Math.round(mo.val), sym) : '' }),
            h('b', { style: 'height:' + (mo.val > 0 ? Math.max(6, (100 * mo.val) / maxBar) : 0) + '%' }),
            h('small', { text: mo.label }));
        })));

      var cashCard = h('section.panel.glass.lens', { key: 'm-in' },
        h('div.head', null, h('h2', { text: 'Money In' }), h('span.meta', { text: entries.length + ' entries' })),
        h('ul.list.scroll', { style: 'max-height:13rem' }, entries.length ? entries.map(function (e) {
          return h('li.item', { key: e.id },
            h('span.item-title', null, h('b', { text: e.name }), h('small.dim', { style: 'display:block', text: e.date })),
            h('b', { text: LI.fmtMoney(e.amount, sym) }),
            h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove ' + e.name, onclick: function () {
              A.change(function (st) { st.money.income[e.date] = (st.money.income[e.date] || []).filter(function (x) { return x.id !== e.id; }); if (!st.money.income[e.date].length) delete st.money.income[e.date]; });
            } }, icon('x')));
        }) : h('li.dim', { text: 'Nothing logged yet this month.' })),
        h('form.inline-add', { style: 'margin-top:.65rem', onsubmit: function (e) {
          e.preventDefault();
          var v = LI.cashOf(this.elements.amt.value);
          var n = this.elements.nm.value.trim() || 'Income';
          if (!(v > 0)) { A.toast('Enter a positive amount, e.g. 500 or 1.5k.'); return; }
          A.change(function (st) { (st.money.income[t] = st.money.income[t] || []).push({ id: S.uid(), name: n.slice(0, 90), amount: LI.r2(v), source: 'manual' }); });
          this.reset(); A.toast('Added ' + LI.fmtMoney(v, sym));
        } },
          h('input.field.num', { name: 'amt', inputmode: 'decimal', placeholder: sym + '500', 'aria-label': 'Income amount', 'data-fk': 'mn-amt' }),
          h('input.field', { name: 'nm', placeholder: 'What for', 'aria-label': 'Income description', 'data-fk': 'mn-nm' }),
          h('button.btn.solid', { type: 'submit', text: 'Add' })));

      var spentCard = h('section.panel.glass.lens', { key: 'm-sp' },
        h('div.head', null, h('h2', { text: 'Spent This Month' }), h('span.meta', { text: LI.fmtMoney(spentTotal, sym) })),
        h('ul.list.scroll', { style: 'max-height:13rem' }, spentEntries.length ? spentEntries.map(function (e) {
          return h('li.item', { key: e.id },
            h('span.item-title', null, h('b', { text: e.name }), h('small.dim', { style: 'display:block', text: e.date })),
            h('span', { text: LI.fmtMoney(e.amount, sym) }),
            h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove ' + e.name, onclick: function () {
              A.change(function (st) { st.money.spent[e.date] = (st.money.spent[e.date] || []).filter(function (x) { return x.id !== e.id; }); if (!st.money.spent[e.date].length) delete st.money.spent[e.date]; });
            } }, icon('x')));
        }) : h('li.dim', { text: 'No expenses logged this month.' })),
        h('form.inline-add', { style: 'margin-top:.65rem', onsubmit: function (e) {
          e.preventDefault();
          var v = LI.cashOf(this.elements.amt.value);
          var n = this.elements.nm.value.trim() || 'Spending';
          if (!(v > 0)) return;
          A.change(function (st) { (st.money.spent[t] = st.money.spent[t] || []).push({ id: S.uid(), name: n.slice(0, 80), amount: LI.r2(v) }); });
          this.reset(); A.toast('Logged expense ' + LI.fmtMoney(v, sym));
        } },
          h('input.field.num', { name: 'amt', inputmode: 'decimal', placeholder: sym + '50', 'aria-label': 'Expense amount' }),
          h('input.field', { name: 'nm', placeholder: 'What for', 'aria-label': 'Expense description' }),
          h('button.btn', { type: 'submit', text: 'Add' })));

      var savingsCard = h('section.panel.glass.lens', { key: 'm-sav' },
        h('div.head', null, h('h2', { text: 'Savings & Recurring Bills' })),
        h('div', { style: 'display:flex;flex-direction:column;gap:.55rem' },
          (s.money.savings || []).map(function (g) {
            var cur = (g.log || []).reduce(function (a, l) { return a + l.amount; }, 0);
            return h('div', { key: g.id },
              h('div.head', { style: 'margin:0;font-size:.9rem' }, h('b', { text: g.name }), h('span.dim', { text: LI.fmtMoney(cur, sym) + (g.goal ? ' / ' + LI.fmtMoney(g.goal, sym) : '') })),
              h('div.li-meter', null, h('i', { style: 'width:' + (g.goal ? Math.min(100, (100 * cur) / g.goal) : 0) + '%' })),
              h('button.link', { type: 'button', style: 'font-size:.82rem', text: '+ Add deposit', onclick: function () {
                var val = LI.cashOf(window.prompt('Amount to add to ' + g.name + '?') || '');
                if (val && val > 0) A.change(function (st) { var tg = A.byId(st.money.savings, g.id); if (tg) tg.log.push({ id: S.uid(), date: t, amount: LI.r2(val) }); });
              } }));
          }),
          h('form.inline-add', { onsubmit: function (e) {
            e.preventDefault();
            var n = this.elements.sn.value.trim(); if (!n) return;
            var gl = LI.cashOf(this.elements.sg.value) || 0;
            A.change(function (st) { st.money.savings.push({ id: S.uid(), name: n.slice(0, 80), goal: gl, log: [] }); });
            this.reset();
          } }, h('input.field', { name: 'sn', placeholder: 'New savings goal' }), h('input.field.num', { name: 'sg', placeholder: 'Target' }), h('button.btn.small', { type: 'submit', text: 'Add' })),
          (s.money.bills || []).length ? h('ul.list', { style: 'margin-top:.4rem' }, s.money.bills.map(function (b) {
            var paid = !!(b.paid && b.paid[ym]);
            return h('li.item', { key: b.id },
              h('button.li-tick', { type: 'button', 'aria-pressed': String(paid), onclick: function () {
                A.change(function (st) { var tb = A.byId(st.money.bills, b.id); if (!tb) return; tb.paid = tb.paid || {}; if (paid) delete tb.paid[ym]; else tb.paid[ym] = t; });
              } }, h('i'), h('b', { text: b.name }), h('time', { text: 'Day ' + b.dom + ' \u00b7 ' + LI.fmtMoney(b.amount, sym) })));
          })) : null,
          h('form.inline-add', { onsubmit: function (e) {
            e.preventDefault();
            var n = this.elements.bn.value.trim(); if (!n) return;
            var amt = LI.cashOf(this.elements.ba.value) || 0;
            var dom = Math.max(1, Math.min(31, Math.round(+this.elements.bd.value || 1)));
            A.change(function (st) { st.money.bills.push({ id: S.uid(), name: n.slice(0, 80), amount: amt, dom: dom, created: t, paid: {} }); });
            this.reset();
          } }, h('input.field', { name: 'bn', placeholder: 'Bill name' }), h('input.field.num', { name: 'ba', placeholder: 'Amt' }), h('input.field.num', { name: 'bd', type: 'number', min: 1, max: 31, placeholder: 'Day' }), h('button.btn.small', { type: 'submit', text: 'Add' }))));

      var csvCard = h('section.panel.glass.lens', { key: 'm-csv' },
        h('div.head', null, h('h2', { text: 'Import Bank CSV (Local Only)' })),
        h('p.dim', { style: 'margin-bottom:.6rem;font-size:.86rem', text: 'Read-only, parsed right in your browser. Nothing is uploaded or saved unless you click \u201cCount it\u201d.' }),
        h('button.btn', { type: 'button', text: 'Pick CSV file', 'data-fk': 'mn-csv', onclick: function () {
          A.pickFile('.csv,text/csv', function (text) {
            csvOffers = LI.parseCsvDeposits(text, allIncome(S.get()));
            A.toast(csvOffers.length ? 'Found ' + csvOffers.length + ' deposit row(s).' : 'No positive deposit rows found.');
            A.render();
          });
        } }),
        pendingCsv.length ? h('ul.list', { style: 'margin-top:.7rem;max-height:11rem;overflow-y:auto' }, pendingCsv.slice(0, 15).map(function (r) {
          return h('li.item', { key: r.id },
            h('span.item-title', null, h('b', { text: r.name }), h('small.dim', { style: 'display:block', text: r.date + (r.possibleDuplicate ? ' \u00b7 similar to \u201c' + r.possibleDuplicate + '\u201d' : '') })),
            h('span', { text: LI.fmtMoney(r.amount, sym) }),
            h('button.btn.small.solid', { type: 'button', text: 'Count it', onclick: function () {
              A.change(function (st) { (st.money.income[r.date] = st.money.income[r.date] || []).push({ id: r.id, name: r.name, amount: r.amount, source: 'csv' }); });
              A.toast('Counted ' + LI.fmtMoney(r.amount, sym));
            } }),
            h('button.icon-btn.small', { type: 'button', 'aria-label': 'Skip deposit', onclick: function () {
              A.change(function (st) { st.money.skippedCsv.push(r.id); });
            } }, icon('x')));
        })) : null);

      A.patch(box, h('div.pageview', null,
        h('div.bar', null, h('h1.title.fadein', { text: 'Money' })),
        h('div.li-money-grid', null, goalCard, cashCard, spentCard, savingsCard, csvCard)));
    }
  };
})();
