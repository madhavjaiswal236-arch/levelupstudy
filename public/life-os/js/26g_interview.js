/* 7-Step Onboarding Interview (from Locked In setup.js) with live preview sidebar,
   dynamic nav ordering/toggling, custom background picker, and non-destructive Redo. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, S = WP.store, LI = WP.li;

  var IVF = [['body', 'Body', 'Training, food, vitals, sleep'], ['mind', 'Mind', 'Lessons, brain games, reading'], ['money', 'Money', 'Income goals, savings, bills'], ['calm', 'Calm', 'Meditation & mood'], ['study', 'Study', 'LevelUp exams & deep focus']];
  var IVP = [['week', 'Calendar', 'Week, hours, month & .ics'], ['training', 'Body', '3D body, lifts, cardio, food, vitals'], ['lessons', 'Mind', 'Lessons, Brain Mix, Arcade, Reading'], ['money', 'Money', 'Income, savings, bills & CSV'], ['goals', 'Quests', 'Goals, habits, shields & People'], ['brain', 'Brain', 'Full-page 3D galaxy notes'], ['journal', 'Journal', 'Open book journal & focus']];
  var IVQ = ['Lift', 'Walk', 'Eat right', 'Read', 'Meditate', 'Study', 'Stretch', 'Deep work', 'Sleep by 11'];

  var iv = null, el = null;

  function ensureModal() {
    if (el) return el;
    el = document.createElement('div');
    el.id = 'li-iv';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Personalize Life OS');
    document.body.appendChild(el);
    return el;
  }

  function steps() {
    return ['name', 'focus', 'quests', 'body', 'pages', 'view'];
  }

  function previewHtml() {
    var greet = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
    var name = iv.name.trim() ? ', ' + LI.esc(iv.name.trim()) : '';
    var shown = ['Today'].concat(IVP.filter(function (x) { return iv.hidden.indexOf(x[0]) < 0; }).map(function (x) { return x[1]; }));
    return '<h3>Your sanctuary preview</h3><p style="font-size:1.25rem;font-weight:600">' + greet + name + '</p>' +
      '<div class="li-iv-chips">' + shown.map(function (s) { return '<span style="padding:.25rem .6rem;border-radius:999px;background:rgba(var(--rgb),.18);font-size:.78rem">' + LI.esc(s) + '</span>'; }).join('') + '</div>' +
      (iv.habits.length ? '<div style="margin-top:.5rem"><small class="dim">Daily quests</small><p style="font-size:.86rem">' + iv.habits.map(LI.esc).join(' \u00b7 ') + '</p></div>' : '') +
      '<div style="margin-top:.4rem"><small class="dim">Theme</small><p style="font-size:.86rem">' + LI.esc((WP.themes && WP.themes.LIST[iv.theme] ? WP.themes.LIST[iv.theme].label : 'Custom')) + '</p></div>';
  }

  function draw() {
    var box = ensureModal();
    var T = steps();
    var isWelcome = iv.at < 0;
    box.className = isWelcome ? 'w0' : '';
    var step = isWelcome ? '' : T[iv.at];
    var content = '';

    if (isWelcome) {
      content = '<h1>Make this dashboard yours</h1><p class="dim">Six quick steps set your goals, quests, pages, and Guts / custom theme. You can redo this anytime in Settings without losing data.</p>' +
        '<div class="row-actions" style="justify-content:center"><button type="button" class="btn solid" data-iv="1">Start</button><button type="button" class="btn" data-iskip>Skip</button></div>';
    } else if (step === 'name') {
      content = '<h1>What should it call you?</h1><input id="li-iv-name" class="field big" maxlength="40" value="' + LI.esc(iv.name) + '" placeholder="Your first name">';
    } else if (step === 'focus') {
      content = '<h1>What matters most right now?</h1><div class="li-iv-opts">' + IVF.map(function (x) {
        var on = iv.focus.indexOf(x[0]) >= 0;
        return '<button type="button" class="li-iv-opt' + (on ? ' on' : '') + '" data-if="' + x[0] + '" aria-pressed="' + on + '"><b>' + x[1] + '</b><small class="dim">' + x[2] + '</small></button>';
      }).join('') + '</div>';
    } else if (step === 'quests') {
      content = '<h1>Pick your daily quests</h1><p class="dim">One quest keeps your streak. All of them lock the day (Lift allows 2 rest days/week).</p><div class="li-iv-chips">' +
        IVQ.concat(iv.extra).map(function (q) {
          var on = iv.habits.indexOf(q) >= 0;
          return '<button type="button" class="' + (on ? 'on' : '') + '" data-iq="' + LI.esc(q) + '" aria-pressed="' + on + '">' + (on ? '\u2713 ' : '+ ') + LI.esc(q) + '</button>';
        }).join('') + '</div>' +
        '<form id="li-iv-qf" class="inline-add"><input id="li-iv-qi" class="field" placeholder="Add your own quest"><button type="submit" class="btn small">Add</button></form>';
    } else if (step === 'body') {
      var p = A.profile();
      content = '<h1>Any body targets?</h1><p class="dim">Leave blank if you prefer not to set one yet.</p>' +
        '<div class="seg">' + [['fat', 'Lose fat'], ['muscle', 'Build muscle'], ['healthy', 'Stay healthy']].map(function (x) {
          return '<button type="button" data-ia="' + x[0] + '" aria-pressed="' + (iv.aim === x[0]) + '">' + x[1] + '</button>';
        }).join('') + '</div>' +
        '<div class="li-kv-grid"><label>Protein (g)<input data-in="pro" type="number" value="' + LI.esc(iv.pro) + '"></label><label>Water (' + p.unit + ')<input data-in="water" type="number" value="' + LI.esc(iv.water) + '"></label><label>Cardio (min/wk)<input data-in="cardio" type="number" value="' + LI.esc(iv.cardio) + '"></label></div>';
    } else if (step === 'pages') {
      content = '<h1>Which pages do you want?</h1><div class="li-iv-opts">' + IVP.map(function (x) {
        var on = iv.hidden.indexOf(x[0]) < 0;
        return '<button type="button" class="li-iv-opt' + (on ? ' on' : '') + '" data-ip="' + x[0] + '" aria-pressed="' + on + '"><b>' + x[1] + '</b><small class="dim">' + x[2] + '</small></button>';
      }).join('') + '</div>';
    } else if (step === 'view') {
      var ths = WP.themes ? WP.themes.LIST : {};
      content = '<h1>Pick your view</h1><div class="li-iv-bgs">' + Object.keys(ths).map(function (k) {
        var on = iv.theme === k;
        return '<button type="button" class="' + (on ? 'on' : '') + '" data-ib="' + k + '" style="background-image:url(' + ths[k].file + ')"><span>' + ths[k].label + '</span></button>';
      }).join('') + '<button type="button" class="' + (iv.theme === 'custom' ? 'on' : '') + '" data-iu><span>+ My Photo</span></button></div><input id="li-iv-file" type="file" accept="image/*" hidden>';
    }

    box.innerHTML = '<div class="li-iv-pg">' +
      '<div class="li-iv-q">' +
        (isWelcome ? '' : '<div class="head" style="margin:0"><div class="li-iv-segs">' + T.map(function (_, i) { return '<i class="' + (i <= iv.at ? 'on' : '') + '"></i>'; }).join('') + '</div><button type="button" class="link" data-ix>Close</button></div>') +
        content +
        (isWelcome ? '' : '<div class="row-actions" style="justify-content:space-between;margin-top:.5rem"><button type="button" class="btn" data-iv="-1"' + (iv.at === 0 ? ' hidden' : '') + '>Back</button><button type="button" class="btn solid" data-iv="1">' + (iv.at === T.length - 1 ? 'Save & Open' : 'Next') + '</button></div>') +
      '</div>' +
      (isWelcome ? '' : '<aside class="li-iv-pv">' + previewHtml() + '</aside>') +
    '</div>';

    box.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var s = b.dataset;
      if ('iskip' in s || 'ix' in s) { close(); return; }
      if (s.iv) {
        var nxt = iv.at + (+s.iv);
        if (nxt >= T.length) { save(); return; }
        iv.at = Math.max(0, nxt); draw(); return;
      }
      if (s.if) { var i = iv.focus.indexOf(s.if); if (i >= 0) iv.focus.splice(i, 1); else iv.focus.push(s.if); draw(); }
      else if (s.iq) { var j = iv.habits.indexOf(s.iq); if (j >= 0) iv.habits.splice(j, 1); else iv.habits.push(s.iq); draw(); }
      else if (s.ia) { iv.aim = iv.aim === s.ia ? '' : s.ia; draw(); }
      else if (s.ip) { var k = iv.hidden.indexOf(s.ip); if (k >= 0) iv.hidden.splice(k, 1); else iv.hidden.push(s.ip); draw(); }
      else if (s.ib) { iv.theme = s.ib; if (WP.themes) WP.themes.apply(s.ib); draw(); }
      else if ('iu' in s) { var fi = box.querySelector('#li-iv-file'); if (fi) fi.click(); }
    };
    box.oninput = function (e) {
      if (e.target.id === 'li-iv-name') iv.name = e.target.value;
      else if (e.target.dataset.in) iv[e.target.dataset.in] = e.target.value;
      var pv = box.querySelector('.li-iv-pv'); if (pv) pv.innerHTML = previewHtml();
    };
    box.onsubmit = function (e) {
      e.preventDefault();
      var qi = box.querySelector('#li-iv-qi'); if (!qi || !qi.value.trim()) return;
      var v = LI.cap(qi.value.trim().slice(0, 60));
      if (iv.extra.indexOf(v) < 0) iv.extra.push(v);
      if (iv.habits.indexOf(v) < 0) iv.habits.push(v);
      draw();
    };
    var fi = box.querySelector('#li-iv-file');
    if (fi) fi.onchange = function () {
      var f = fi.files && fi.files[0]; if (!f || !WP.themes) return;
      WP.themes.uploadCustom(f).then(function () { iv.theme = 'custom'; draw(); }).catch(function () {});
    };
  }

  function save() {
    A.change(function (st) {
      if (iv.name.trim()) st.profile.name = iv.name.trim().slice(0, 60);
      st.profile.focusAreas = iv.focus.slice();
      st.profile.aim = iv.aim;
      if (+iv.pro >= 10 && +iv.pro <= 600) st.profile.pro = Math.round(+iv.pro);
      if (+iv.water > 0) st.profile.target = st.profile.unit === 'oz' ? Math.round(+iv.water * WP.parse.OZ) : Math.round(+iv.water);
      if (+iv.cardio >= 10 && +iv.cardio <= 2000) st.profile.cardioGoal = Math.round(+iv.cardio);
      st.profile.pagesHidden = iv.hidden.slice();
      st.profile.theme = iv.theme;
      st.profile.interviewDone = true;
      st.profile.setup = true;
      iv.habits.forEach(function (nm) {
        if (!st.habits.some(function (h) { return h.name.toLowerCase() === nm.toLowerCase(); })) {
          st.habits.push({ id: S.uid(), name: nm, area: /lift|walk|eat|stretch|sleep/i.test(nm) ? 'body' : /read|meditat/i.test(nm) ? 'mind' : 'work', days: [0, 1, 2, 3, 4, 5, 6], created: A.today(), log: {} });
        }
      });
    });
    if (WP.themes) WP.themes.apply(iv.theme);
    close();
    if (A.rail) A.rail();
    A.toast('Sanctuary personalized.');
  }

  function open(redo) {
    var s = S.get(), p = s.profile;
    iv = {
      redo: !!redo,
      at: redo ? 0 : -1,
      name: p.name || '',
      focus: (p.focusAreas || []).slice(),
      habits: s.habits.map(function (h) { return h.name; }),
      extra: [],
      aim: p.aim || '',
      pro: p.pro || '',
      water: p.target ? Math.round(A.inUnit(p.target)) : '',
      cardio: p.cardioGoal || '',
      hidden: (p.pagesHidden || []).slice(),
      theme: p.theme || 'guts'
    };
    ensureModal().hidden = false;
    draw();
  }
  function close() { if (el) el.hidden = true; iv = null; }

  WP.interview = { open: open, close: close };
})();
