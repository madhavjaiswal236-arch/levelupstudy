/* Wires Locked In Today, Body 3D/Vitals/Recomp/Cardio/Micros, Quests Main Goals,
   Streak Shields + 365-Day Grid, and Settings (Themes, Custom Wallpaper, Intro, Interview, Brain Export). */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, h = A.h, D = WP.dates, S = WP.store, LI = WP.li;

  function monthIncomeTotal(s, ym) {
    return Object.keys((s.money && s.money.income) || {}).filter(function (dk) { return dk.slice(0, 7) === ym; }).reduce(function (sum, dk) {
      return sum + (s.money.income[dk] || []).reduce(function (a, e) { return a + (Number(e.amount) || 0); }, 0);
    }, 0);
  }
  function avgWeight7(s, t, unit) {
    var vals = [];
    for (var i = 0; i < 7; i++) {
      var dk = D.addDays(t, -i);
      if (s.scale && s.scale[dk] && s.scale[dk].w > 0) vals.push(LI.convertWeight(s.scale[dk].w, s.scale[dk].u || 'kg', unit));
    }
    return vals.length ? LI.r1(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : null;
  }
  function mainQuestAuto(g, s, t) {
    var n = String(g.n || '');
    if (/\bmonth/i.test(n) && /\$|\u20b9|\u20ac|\u00a3|income|money|\dk\b/i.test(n)) {
      return { kind: 'money', val: Math.round(monthIncomeTotal(s, t.slice(0, 7))).toLocaleString('en-US'), note: 'Auto-fills from Money (this month)' };
    }
    if (/\blean\b|\bweigh/i.test(n)) {
      var w = avgWeight7(s, t, s.profile.weight || 'kg');
      return { kind: 'weight', val: w != null ? String(w) : '', note: '7-day avg (' + (s.profile.weight || 'kg') + ') from Body scale' };
    }
    if (/instagram|followers/i.test(n)) {
      var f = s.profile.igFollowers && s.profile.igFollowers.n;
      return { kind: 'ig', val: f ? f.toLocaleString('en-US') : g.now, note: 'Type "followers 12.4k" on Today to update' };
    }
    return null;
  }

  function buildMainQuestsCard() {
    var s = S.get(), t = A.today(), list = s.mainQuests || [{ n: '', now: '', to: '' }, { n: '', now: '', to: '' }, { n: '', now: '', to: '' }];
    return h('section.panel.glass.lens', { key: 'li-mq', style: 'margin-bottom:1rem' },
      h('div.head', null, h('h2', { text: 'Main Quests (Top 3)' }), h('span.meta', { text: 'now / target' })),
      h('div', { style: 'display:flex;flex-direction:column;gap:.75rem' }, [0, 1, 2].map(function (i) {
        var g = list[i] || { n: '', now: '', to: '' };
        var auto = mainQuestAuto(g, s, t);
        var nowVal = auto ? auto.val : g.now;
        var nNum = LI.cashOf(nowVal) || 0;
        var tStr = String(g.to || '');
        var tNum = LI.cashOf(tStr.split(/[-–]/)[0]) || 0;
        var pct = tNum > 0 ? Math.max(0, Math.min(100, (100 * nNum) / tNum)) : 0;
        return h('div', { key: i, style: 'display:flex;flex-direction:column;gap:.3rem' },
          h('div.inline-add', null,
            h('input.field', { value: g.n, placeholder: ['The big one', 'For your body', 'For your craft'][i], 'aria-label': 'Main quest ' + (i + 1), onchange: function () { var v = this.value; A.change(function (st) { st.mainQuests[i].n = v.slice(0, 100); }); } }),
            h('input.field.num', { value: nowVal, placeholder: 'now', readOnly: !!(auto && auto.kind !== 'ig'), 'aria-label': 'Main quest ' + (i + 1) + ' current', onchange: function () { var v = this.value; A.change(function (st) { st.mainQuests[i].now = v.slice(0, 40); }); } }),
            h('input.field.num', { value: g.to, placeholder: 'target', 'aria-label': 'Main quest ' + (i + 1) + ' target', onchange: function () { var v = this.value; A.change(function (st) { st.mainQuests[i].to = v.slice(0, 40); }); } })),
          h('div.li-meter', null, h('i', { style: 'width:' + pct + '%' })),
          auto ? h('small.dim', { text: auto.note }) : null);
      })));
  }

  function buildShieldsAndYearCard() {
    var s = S.get(), t = A.today(), Y = +t.slice(0, 4);
    var dmap = WP.liToday ? WP.liToday.dayMapForCore(s) : {};
    var streak = LI.walkStreaksAndShields(dmap, t);
    var shieldSet = {}; streak.shieldDates.forEach(function (d) { shieldSet[d] = 1; });

    var months = [];
    for (var m = 0; m < 12; m++) {
      var daysInMo = new Date(Y, m + 1, 0).getDate();
      var dots = [];
      for (var d = 1; d <= daysInMo; d++) {
        var dk = Y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        var info = dmap[dk];
        var cls = info && info.locked ? 'on' : info && info.done && info.done.length ? 'kept' : shieldSet[dk] ? 'shd' : dk < t ? 'miss' : '';
        if (dk === t) cls += ' now';
        dots.push(h('i', { key: dk, class: cls, title: dk }));
      }
      months.push(h('div', { key: m }, h('span', { text: D.MONTH_SHORT[m] }), dots));
    }

    var shieldSvg = function (on) {
      return '<svg viewBox="0 0 24 24" class="' + (on ? 'on' : '') + '"><path d="M12 3l7.5 3v5.5c0 4.5-3 7.8-7.5 9.5-4.5-1.7-7.5-5-7.5-9.5V6z"/></svg>';
    };
    var shieldsEl = h('div.li-shields', { 'data-own': 1 });
    shieldsEl.innerHTML = shieldSvg(streak.shields > 0) + shieldSvg(streak.shields > 1) +
      '<span class="dim" style="font-size:.86rem">' + (streak.shields === 2 ? 'Two shields ready.' : streak.shields ? 'One shield ready.' : 'No shields.') + ' A missed day uses one. 7 kept days earn one.</span>';

    return h('section.panel.glass.lens', { key: 'li-shields', style: 'margin-bottom:1rem' },
      h('div.head', null, h('h2', { text: 'Daily Quest Streak & Shields' }), h('span.meta', { text: streak.n + 'd streak \u00b7 Best ' + streak.best + 'd' })),
      shieldsEl,
      h('div.li-year-grid', { style: 'margin-top:.85rem', role: 'img', 'aria-label': 'Year streak heatmap ' + Y }, months));
  }

  function buildAppearanceSettingsCard() {
    var p = A.profile();
    var ths = (WP.themes && WP.themes.LIST) || {};
    var custom = WP.themes && WP.themes.getCustom ? WP.themes.getCustom() : null;
    var activeCredit = p.theme === 'custom' ? 'Your custom image (saved locally in IndexedDB for this account).' : (ths[p.theme] && ths[p.theme].credit) || '';

    var fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, 'data-fk': 'li-bg-file', onchange: function () {
      var f = this.files && this.files[0]; this.value = '';
      if (!f || !WP.themes) return;
      WP.themes.uploadCustom(f).then(function () { A.toast('Custom wallpaper saved.'); A.render(); }).catch(function (e) { A.toast(e.message || 'Could not load image.'); });
    } });

    return h('section.panel.glass.lens', { key: 'li-app-set', 'aria-label': 'Appearance, Guts Theme & Opening' },
      h('h2', { text: 'Themes, Wallpaper & Opening' }),
      h('div.li-theme-grid', null, Object.keys(ths).map(function (k) {
        return h('button.li-theme-btn', { type: 'button', key: k, 'aria-pressed': String((p.theme || 'guts') === k), 'data-fk': 'th-' + k, onclick: function () { WP.themes.select(k); A.render(); } },
          h('div.li-theme-sw', { style: 'background-image:url(' + ths[k].file + ')' }),
          h('span', { text: ths[k].label }));
      })),
      h('div.row-actions', { style: 'margin:.5rem 0' },
        fileIn,
        h('button.btn.small.solid', { type: 'button', text: custom ? 'Change my image' : 'Use my own image', 'data-fk': 'li-bg-pick', onclick: function () { fileIn.click(); } }),
        custom ? h('button.btn.small', { type: 'button', text: 'Flip image', 'data-fk': 'li-bg-flip', onclick: function () { WP.themes.flipCustom().then(function () { A.render(); }); } }) : null,
        custom ? h('button.btn.small.danger', { type: 'button', text: 'Remove image', 'data-fk': 'li-bg-drop', onclick: function () { WP.themes.removeCustom().then(function () { A.render(); }); } }) : null),
      h('p.dim', { style: 'font-size:.78rem;margin-bottom:.65rem', text: activeCredit }),
      h('div.row-actions', null,
        h('div.seg', { role: 'group', 'aria-label': 'Today dashboard layout' },
          h('button', { type: 'button', text: 'Guts / Locked In', 'aria-pressed': String(p.todayLayout !== 'classic'), 'data-fk': 'li-layout-lockedin', onclick: function () { A.change(function (st) { st.profile.todayLayout = 'lockedin'; st.profile.theme = 'guts'; }); if (WP.themes) WP.themes.apply('guts'); A.toast('Switched to Guts / Locked In.'); } }),
          h('button', { type: 'button', text: 'Classic Life OS', 'aria-pressed': String(p.todayLayout === 'classic'), 'data-fk': 'li-layout-classic', onclick: function () { A.change(function (st) { st.profile.todayLayout = 'classic'; st.profile.theme = 'campfire'; }); if (WP.themes) WP.themes.apply('campfire'); A.toast('Switched to Classic Life OS (Campfire).'); } })),
        h('div.seg', { role: 'group', 'aria-label': 'Body model style' },
          h('button', { type: 'button', text: '3D Body', 'aria-pressed': String(p.bodyView !== '2d'), onclick: function () { A.change(function (st) { st.profile.bodyView = '3d'; }); } }),
          h('button', { type: 'button', text: '2D Body', 'aria-pressed': String(p.bodyView === '2d'), onclick: function () { A.change(function (st) { st.profile.bodyView = '2d'; }); } })),
        h('button.btn.small', { type: 'button', text: p.openingOnLaunch !== false ? 'Opening: On' : 'Opening: Off', 'data-fk': 'li-open-tog', onclick: function () { A.change(function (st) { st.profile.openingOnLaunch = st.profile.openingOnLaunch === false; }); } }),
        h('button.btn.small', { type: 'button', text: 'Play opening', 'data-fk': 'li-open-play', onclick: function () { if (WP.opening) WP.opening.play(); } }),
        h('button.btn.small', { type: 'button', text: 'Redo interview', 'data-fk': 'li-iv-redo', onclick: function () { if (WP.interview) WP.interview.open(true); } }),
        h('button.btn.small', { type: 'button', text: 'Export Brain JSON', onclick: function () { if (WP.brain) A.download('life-os-brain-' + A.today() + '.json', WP.brain.exportText(), 'application/json'); } })));
  }

  function init() {
    // 1. Today view dispatcher -> lets users choose between Locked In / Guts (default) and Classic Life OS
    var classicToday = A.views.today;
    if (WP.liToday) {
      A.views.today = {
        render: function (box) {
          if (A.profile().todayLayout === 'classic' && classicToday && classicToday.render) {
            return classicToday.render.call(this, box);
          }
          return WP.liToday.render.call(this, box);
        },
        minute: function () {
          if (A.profile().todayLayout === 'classic' && classicToday && classicToday.minute) {
            classicToday.minute();
          }
        },
        reset: function () {
          if (classicToday && classicToday.reset) classicToday.reset();
        },
        resize: function () {
          if (A.profile().todayLayout === 'classic' && classicToday && classicToday.resize) {
            classicToday.resize();
          }
        },
        escape: function (target) {
          if (A.profile().todayLayout === 'classic' && classicToday && classicToday.escape) {
            classicToday.escape(target);
          }
        }
      };
    }
    // 2. Patch Body / Food / Progress with prominent 3D Body, Vitals, Recomp, Cardio, Micros & Saved Meals
    if (WP.bodyExt) WP.bodyExt.patchBodyViews();

    // 3. Augment Goals with 3 Main Quests
    var gOrig = A.views.goals && A.views.goals.render;
    if (gOrig) {
      A.views.goals.render = function (box) {
        gOrig.call(this, box);
        var host = box.querySelector('.goalsview') || box.firstElementChild;
        if (!host) return;
        var extra = host.querySelector('#li-mq-slot');
        if (!extra) { extra = h('div', { id: 'li-mq-slot' }); var bar = host.querySelector('.bar'); if (bar && bar.nextSibling) host.insertBefore(extra, bar.nextSibling); else host.appendChild(extra); }
        extra.replaceChildren(buildMainQuestsCard());
      };
    }

    // 4. Augment Streaks with Shields + 365-day grid
    var sOrig = A.views.streaks && A.views.streaks.render;
    if (sOrig) {
      A.views.streaks.render = function (box) {
        sOrig.call(this, box);
        var host = box.querySelector('.streaksview') || box.firstElementChild;
        if (!host) return;
        var extra = host.querySelector('#li-sh-slot');
        if (!extra) { extra = h('div', { id: 'li-sh-slot' }); var bar = host.querySelector('.bar'); if (bar && bar.nextSibling) host.insertBefore(extra, bar.nextSibling); else host.appendChild(extra); }
        extra.replaceChildren(buildShieldsAndYearCard());
      };
    }

    // 5. Augment Settings with Theme Picker, Custom Wallpaper, Body 3D/2D, Opening Replay & Redo Interview
    var stOrig = A.views.settings && A.views.settings.render;
    if (stOrig) {
      A.views.settings.render = function (box) {
        stOrig.call(this, box);
        var grid = box.querySelector('.set-grid');
        if (!grid) return;
        var slot = grid.querySelector('#li-set-slot');
        if (!slot) { slot = h('div', { id: 'li-set-slot', style: 'grid-column:1/-1' }); grid.insertBefore(slot, grid.firstChild); }
        slot.replaceChildren(buildAppearanceSettingsCard());
      };
    }
  }

  WP.mergeWire = { init: init };
})();
