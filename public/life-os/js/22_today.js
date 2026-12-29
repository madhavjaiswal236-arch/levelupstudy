
/* The greeting and the sentence box, shared by Training and Today, and both of those screens.
   Today: the day's plan, habits, focus and the next 14 days. The training cards are drawn in home.js. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, P = WP.parse, T = WP.train, ui = A.ui;
  var root = null, home = null, life = null, el = {}, glass = null, lastFrac = null, recog = null, focusOn = null, sizing = false, saying = false;
  /* speaking only shows where the browser can really allow it: not on a plain http address */
  var SR = (window.isSecureContext || location.protocol === 'file:') && (window.SpeechRecognition || window.webkitSpeechRecognition);
  var EXAMPLES = ['call mom Sunday at 5', 'legs tomorrow at 6am', 'dentist Jan 14 at 2pm for 45 min'], TRY = 'read 20 pages, took creatine, call mom Sunday';
  function setLike() { return A.profile().weight === 'kg' ? 'bench 3x8 at 80' : 'bench 3x8 at 185'; }
  var rd = A.reader({ id: 'say', draft: 'say', date: viewDay, commands: true, names: true, redraw: function () { preview(); }, focus: function () { el.say.focus(); } });

  function onHome() { return ui.view !== 'day'; }
  function viewDay() { return (!onHome() && ui.day) || A.today(); }

  function mount() {
    glass = WP.water.create(); glass.onlevel = countOn;
    el.date = h('p.date.fadein'); el.hi = h('h1.fadein');
    el.say = h('input', { id: 'say', type: 'text', 'aria-label': 'Type your day in one sentence', placeholder: 'Type your day in one sentence', autocomplete: 'off', enterkeyhint: 'done', dir: 'auto', maxlength: 1500, value: rd.text, oninput: function () { A.closePop(); read(); } });
    el.mic = h('button.mic', { type: 'button', 'aria-label': 'Speak your day', 'aria-pressed': 'false', hidden: !SR, onclick: speak }, icon('mic'));
    el.ask = h('form.ask.glass.lens', { id: 'ask', 'data-blur': 3, onsubmit: submit }, el.say, el.mic, h('button.add', { type: 'submit', text: 'Add' }));
    el.note = h('div.note', { id: 'note', 'aria-live': 'polite' });
    el.planHead = h('div.head'); el.planBody = h('div.scroll', { 'data-sk': 'plan' });
    /* the panel is short and shows the next few things; this opens the whole day */
    el.planMore = h('button.link.more-link', { type: 'button', hidden: true, onclick: function () { A.openDay(viewDay()); } });
    /* what is left from earlier days folds into one line, so today's plan is what shows */
    el.planLate = h('button.link.more-link', { type: 'button', hidden: true, 'data-fk': 'late', onclick: function () { ui.lateOpen = !ui.lateOpen; autoTop = null; A.render(); } });
    el.planFoot = h('div.plan-foot', null, el.planMore, el.planLate);
    el.plan = h('section.panel.glass.lens.plan', { 'aria-label': 'Plan' }, el.planHead, el.planBody, el.planFoot);
    el.planBody.addEventListener('scroll', function () { if (!moreQueued) moreQueued = requestAnimationFrame(countMore); }, { passive: true });
    /* water */
    el.amount = h('span.amount');
    el.tap = h('button.glass-tap', { type: 'button', onclick: function () { addWater(A.glassMl()); } }, glass.el);
    el.state = h('p.water-state');
    el.sizes = h('div.sizes');
    el.water = h('section.panel.glass.lens.water', { 'aria-label': 'Water' }, h('div.head', null, h('h2', { text: 'Water' }), el.amount), el.tap, el.state, el.sizes);
    el.habits = h('section.panel.glass.lens.thabits', { 'aria-label': 'Habits today' });
    el.focus = h('section.panel.glass.lens.tfocus', { 'aria-label': 'Focus' });
    el.days = h('section.days.glass.lens', { 'aria-label': 'Next 14 days' });
    el.top = h('div.top', null, el.date, el.hi, el.ask, el.note);
    root = h('div.todayview', null, h('div.shelf', null, el.plan, h('div.side', null, el.habits, el.focus)), el.days);
    home = A.home.build(el.water); life = A.life.build(el);
    /* panels follow what is in them, so the bent glass edges are rebuilt whenever a panel changes size */
    el.plan.addEventListener('click', function (e) { if (!e.target.closest('button, input, li, a, .ed') && !A.editing()) el.say.focus(); });
    /* an empty part of these cards leads to the screen they belong to */
    [[el.water, 'habits'], [el.habits, 'habits'], [el.focus, 'focus']].forEach(function (x) { x[0].addEventListener('click', function (e) { if (!e.target.closest('button, input, a, .ed, .tick') && !A.editing() && !(sizing && x[1] === 'habits' && x[0] === el.water) && e.target.isConnected) A.go(x[1]); }); });
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { WP.glass.refresh(); countMore(); }); [el.plan, el.water, el.habits].forEach(function (x) { ro.observe(x); }); }
  }

  /* ---- sentence box ---- */
  function read() { rd.text = el.say.value; rd.keep(); preview(); }
  function preview() {
    var list = rd.list();
    if (list) { saying = false; A.patch(el.note, list); } else if (!saying) A.patch(el.note);
  }
  function say(msg, undo, extra) {
    saying = true;
    A.patch(el.note, h('p.said' + (msg.length > 58 ? '.long' : ''), { key: 'said' + Date.now() }, msg, undo ? h('button.link', { type: 'button', text: 'Undo', 'data-undo': true, onclick: function () { undo(); saying = false; A.patch(el.note); el.say.focus(); } }) : null, extra || null));
  }
  function hint() {
    say('Try something like:', null, h('button.link', { type: 'button', text: ui.view === 'training' ? setLike() : TRY, onclick: function () { fill(ui.view === 'training' ? setLike() : TRY); } }));
  }
  function fill(text) { el.say.value = text; read(); el.say.focus(); }
  function seen(li) { var b = el.planBody.getBoundingClientRect(), r = li && li.getBoundingClientRect(); return r && r.width && r.bottom > b.top && r.top < b.bottom ? r : null; }
  function rowOf(id, date) { return el.planBody.querySelector('li[data-id="' + id + '"][data-date="' + (date || '') + '"]'); }
  /* where a thing now is on this screen: its row, its day in the strip, or the Week button */
  function landing(id, date) {
    var row = date && date === viewDay() ? rowOf(id, date) : null, day;
    if (row) { reveal(row); return { target: row, small: false }; }
    day = !onHome() && date && el.days.querySelector('[data-day="' + date + '"] em');
    return { target: day || A.$('rail').querySelector('[data-view="' + (date === A.today() ? 'today' : 'week') + '"]'), small: true };
  }
  A.fillSay = fill;
  function submit(e) {
    e.preventDefault();
    if (recog) recog.stop();
    rd.text = el.say.value;
    var got = rd.take(), first;
    if (got && got.ask) { first = el.note.querySelector('.ask-which .chip'); if (first) first.focus(); return; }
    if (got && got.none) { say('Did not understand \u201c' + A.cut(got.none.text) + '\u201d. ' + got.none.what + ' is not in this planner, so nothing was saved.'); el.say.focus(); return; }
    if (!got) { if (el.say.value.trim()) say('That needs a few more words, like: dentist tomorrow at 5'); else hint(); el.say.focus(); return; }
    var res = got.list, box = el.ask.getBoundingClientRect(), t = A.today(), before = A.waterOn(t), adds = [];
    if (res.some(function (r) { return r.kind === 'water' && !old(r); })) ui.pour = 'pour';
    /* what was done on an earlier day flies to that day, not to today's cards */
    function old(r) { return r.on && r.on < t; }
    /* what is moved flies from where it was */
    res.forEach(function (r) { var c = r.kind === 'change' && r.choices[r.pick || 0]; if (c && r.verb === 'move') { var was = c.date ? seen(rowOf(c.id, c.date)) || seen(rowOf(c.id, '')) : null, day; if (!was && c.date) { day = el.days.querySelector('[data-day="' + c.date + '"]'); was = day && day.getBoundingClientRect(); } r._from = was && was.top > 0 && was.top < window.innerHeight ? was : box; } });
    /* muscles light when the piece of glass reaches the body, not before */
    if (!WP.glass.calm.matches && res.some(function (r) { return r.kind === 'sets' && !old(r); })) { document.documentElement.style.setProperty('--land', '.76s'); setTimeout(function () { document.documentElement.style.removeProperty('--land'); }, 1700); }
    var undo = A.act.run(res), line = A.told(res);
    el.say.value = ''; rd.clear();
    res.forEach(function (r) {
      var to, hid;
      if (old(r) && r.kind !== 'change') { to = landing(null, r.on); adds.push({ text: r.name || r.title || (r.groups && r.groups[0].ex.name) || (r.list && r.list[0] && r.list[0].name) || (r.kind === 'water' ? 'Water' : r.kind === 'scale' ? T.num(r.w) + ' ' + r.u : 'Added'), target: to.target, small: true }); }
      else if (r.kind === 'sets') adds.push({ text: r.groups[0].ex.name, target: A.home.spot('body'), small: true });
      else if (A.kinds[r.kind]) { to = A.kinds[r.kind].spot && A.kinds[r.kind].spot(r); adds.push({ text: r.name || r.title || (r.list && r.list[0].name) || 'Added', target: to || A.$('rail').querySelector('[data-view="' + A.kinds[r.kind].home + '"]'), small: true }); }
      else if (r.kind === 'food') adds.push({ text: r.name, target: A.home.spot('food'), small: true });
      else if (r.kind === 'scale') adds.push({ text: T.num(r.w) + ' ' + r.u, target: A.home.spot('progress'), small: true });
      else if (r.kind === 'water') adds.push({ text: 'Water', target: el.tap, small: true });
      else if (r.kind === 'change') {
        if (r.verb !== 'move') return;
        to = landing(r._id, r.to.date);
        WP.glass.fly(r._from, [{ text: r.choices[r.pick || 0].title, target: to.target, small: to.small }]);
      }
      else if (r.asHabit) { hid = el.habits.querySelector('[data-hid="' + r._id + '"]'); adds.push({ text: r.title, target: hid || el.habits, small: !hid }); }
      else { to = landing(r._id, r.date); adds.push({ text: r.title, target: to.target, small: to.small }); }
    });
    say(line + '.' + (got.left.length ? ' Left out: \u201c' + A.cut(got.left[0].text) + '\u201d. ' + got.left[0].what + ' is not in this planner.' : ''), undo);
    WP.glass.fly(box, adds.slice(0, 12));
    celebrateIfReached(before);
  }
  function speak() {
    if (recog) { recog.stop(); return; }
    try {
      recog = new SR(); recog.lang = navigator.language || 'en-US'; recog.interimResults = true;
      recog.onresult = function (e) { var txt = '', i; for (i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript; el.say.value = txt; read(); };
      recog.onerror = function (e) {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') say('The microphone is off for this page. Allow it from the icon beside the web address, or type instead.');
        else if (e.error !== 'aborted' && e.error !== 'no-speech') say('Could not hear that. Try typing it.');
      };
      recog.onend = function () { recog = null; el.mic.setAttribute('aria-pressed', 'false'); el.say.focus(); };
      recog.start(); el.mic.setAttribute('aria-pressed', 'true');
    } catch (err) { recog = null; el.mic.hidden = true; }
  }

  /* ---- water ---- */
  function addWater(ml) { var before = A.act.addWater(ml); celebrateIfReached(before); }
  function celebrateIfReached(before) {
    var p = A.profile(), now = A.waterOn(A.today());
    if (before < p.target - 0.5 && now >= p.target - 0.5) glass.celebrate();
  }
  function unitText(ml) { return A.fmtWater(ml, true); }
  function readWater(v, min, max, what) {
    var ml = P.amount(v, A.profile().unit);
    if (ml == null) return 'Type an amount, like ' + (A.profile().unit === 'oz' ? '40 or 1.2 L.' : '900 or 1.2 L.');
    if (ml < min || ml > max) return what + ' has to be between ' + unitText(min) + ' and ' + unitText(max) + '.';
    return ml;
  }
  /* shared with Habits, where the same numbers show */
  function editWater(date, key, show) {
    var now = A.num(A.waterShown(date));
    return A.edit({ key: key, text: now, show: show || h('b', { text: now }), value: now, label: 'Water ' + D.label(date, A.today()).toLowerCase() + ' in ' + A.profile().unit, kind: 'num', max: 12, title: 'Set the exact amount', save: function (v) {
      var ml = v ? readWater(v, 0, 30000, 'Water') : 0, before = A.waterOn(date), today = date === A.today();
      if (typeof ml === 'string') return ml;
      if (today) ui.pour = ml > before ? 'pour' : 'drain';
      A.toast('Water set to ' + unitText(ml), A.act.setWater(date, ml));
      if (today && el.water.isConnected) celebrateIfReached(before);
    } });
  }
  function editTarget(key, show) {
    var p = A.profile(), now = A.fmtWater(p.target);
    return A.edit({ key: key, text: now + ' ' + p.unit, show: show, value: now, label: 'Daily target', kind: 'num', max: 12, title: 'Change the daily target', save: function (v) {
      var ml = readWater(v, 100, 20000, 'The target'); if (typeof ml === 'string') return ml;
      A.toast('Target is ' + unitText(ml), A.change(function (s) { s.profile.target = ml; }));
    } });
  }
  A.editWater = editWater; A.editTarget = editTarget;
  function editSize(i) {
    var p = A.profile(), glassOne = i < 0, n = glassOne ? p.glass[p.unit] : p.sizes[p.unit][i], word = (glassOne ? '' : '+') + A.num(n);
    return A.edit({ key: 'size' + i, text: word, value: A.num(n), label: glassOne ? 'A full glass in ' + p.unit : 'Button ' + (i + 1) + ' in ' + p.unit, kind: 'num', max: 12, cls: glassOne ? '' : 'btn small', save: function (v) {
      var ml = readWater(v, 1, 5000, 'It'); if (typeof ml === 'string') return ml;
      var x = p.unit === 'oz' ? Math.round(ml / P.OZ * 10) / 10 : Math.round(ml);
      A.toast('Saved', A.change(function (s) { if (glassOne) s.profile.glass[p.unit] = x; else s.profile.sizes[p.unit][i] = x; }));
    } });
  }
  /* the number counts along with the water. What is saved is already the final amount. */
  var count = null, lastWater = null;
  function countOn(k) {
    var b = count && el.amount.querySelector('.now b'), v; if (!count) return;
    v = count.from + (count.to - count.from) * k; if (b && b.firstChild) b.firstChild.nodeValue = A.num(k >= 1 ? count.to : Math.round(v)); if (k >= 1) count = null;
  }
  function drawWater() {
    var p = A.profile(), t = A.today(), amt = A.waterOn(t), frac = amt / p.target, hit = amt >= p.target - 0.5, any = (S.get().water[t] || []).length > 0, one = unitText(A.glassMl());
    A.patch(el.amount, h('span.now', { key: 'a' }, editWater(t, 'wamt')), h('span.of', { key: 'b' }, ' of ', editTarget('wtgt')));
    el.tap.setAttribute('aria-label', 'Add a glass of water, ' + one); el.tap.title = 'Add ' + one;
    A.patch(el.state, sizing ? ['A full glass is ', editSize(-1), ' ' + p.unit] : hit ? 'Target reached' : amt ? A.num(Math.max(0, Math.round((A.inUnit(p.target) - A.waterShown(t)) * 10) / 10)) + ' ' + p.unit + ' to go' : 'Tap to add ' + one);
    el.state.classList.toggle('hit', hit && !sizing);
    A.patch(el.sizes, A.waterSizes().map(function (ml, i) {
      if (sizing) return editSize(i);
      return h('button.btn.small', { type: 'button', key: 'ws' + i, 'aria-label': 'Add ' + unitText(ml), text: '+' + A.fmtWater(ml), 'data-fk': 'w' + Math.round(ml), onclick: function () { addWater(ml); } });
    }), sizing ? h('button.btn.small.solid', { type: 'button', 'data-fk': 'wsized', onclick: function () { sizing = false; A.redraw(); } }, 'Done')
      : h('span.tools', { key: 'tools' }, h('button.icon-btn.small', { type: 'button', disabled: !any, 'data-fk': 'wundo', title: 'Take back the last one', 'aria-label': 'Take back the last one', onclick: A.act.undoWater }, icon('undo')),
        h('button.icon-btn.small.faint', { type: 'button', 'data-fk': 'wsize', title: 'Change these sizes', 'aria-label': 'Change the glass and button sizes', onclick: function () { sizing = true; A.redraw(); var b = el.sizes.querySelector('.ed-b'); if (b) b.focus(); } }, icon('pencil'))));
    var f = Math.min(1, frac), was = lastWater; if (was && (was.day !== t || was.unit !== p.unit)) count = null; lastWater = { n: A.waterShown(t), day: t, unit: p.unit };
    if (was && was.day === t && was.unit === p.unit && was.n !== lastWater.n) { count = { from: was.n, to: lastWater.n }; countOn(0); }
    if (lastFrac === null) glass.set(f, 'still');
    else if (Math.abs(f - lastFrac) > 1e-6) glass.set(f, ui.pour === 'pour' && f > lastFrac ? 'pour' : 'drain');
    else if (ui.pour === 'pour') glass.set(f, 'pour');
    else if (count) countOn(1);   /* the level stays where it is, so the water will not count: show what is saved */
    lastFrac = f; ui.pour = null;
  }

  /* ---- plan ---- */
  var moreQueued = 0, shownDay = null, autoTop = null;
  /* "2 left from Saturday" when they are all from one day, "3 left from earlier" when not */
  function lateText(late, t) {
    var d = late[0].date, one = late.every(function (o) { return o.date === d; }), by = D.diffDays(d, t);
    return late.length + ' left from ' + (!one ? 'earlier' : by < 7 ? D.DAY_NAMES[D.dow(d)] : D.label(d, null, { plain: true }).replace(/^\w+, /, ''));
  }
  /* How many of the day's things are out of sight in the short panel. A row counts as seen when its words can be read,
     whatever happens to the space around them, and the line only takes its place when something really is out of sight. */
  function countMore() {
    moreQueued = 0;
    var b = el.planBody, m = el.planMore, n;
    if (!b || !b.isConnected) return;
    function unseen() {
      var box = b.getBoundingClientRect(), top = box.top - 2, bot = box.top + b.clientHeight + 1, c = 0;
      Array.prototype.forEach.call(b.querySelectorAll('.list:not(.late) > li.item'), function (li) {
        var x = li.querySelector('.ed') || li, r = x.getBoundingClientRect(); if (r.top + r.height * .15 < top || r.bottom - r.height * .15 > bot) c++;
      });
      return c;
    }
    m.hidden = true; n = unseen();
    if (n) { m.hidden = false; m.textContent = '0 more'; n = unseen(); m.textContent = n + ' more'; m.setAttribute('aria-label', n + ' more. Open the whole day'); }
    var edge = b.getBoundingClientRect().top;
    b.classList.toggle('fits', !n); b.classList.toggle('end', b.scrollTop + b.clientHeight >= b.scrollHeight - 2);
    /* a row cut by the top edge fades; when only its last sliver is left, it is not shown at all */
    var cut = b.scrollTop > 2 ? Array.prototype.map.call(b.querySelectorAll('li, .sub'), function (x) { return x.getBoundingClientRect(); }).filter(function (r) { return r.height && r.top < edge - 5 && r.bottom > edge + 1; })[0] : null, sliver = !!cut && cut.bottom - edge < cut.height * .45;
    b.classList.toggle('up', !!cut && !sliver); b.style.setProperty('--hide', sliver ? Math.ceil(cut.bottom - edge) + 'px' : '0px');
  }
  /* bring a row into sight inside the panel without moving the page */
  function reveal(li) {
    var b = el.planBody, r, box;
    if (!li || b.scrollHeight <= b.clientHeight + 2) return;
    r = li.getBoundingClientRect(); box = b.getBoundingClientRect();
    if (r.top < box.top) b.scrollTop -= box.top - r.top + 4;
    else if (r.bottom > box.top + b.clientHeight - 14) b.scrollTop += r.bottom - (box.top + b.clientHeight) + 18;
  }
  function drawPlan() {
    var t = A.today(), day = viewDay(), isToday = day === t, list = A.occurrences(day), late = isToday ? A.overdue() : [], nm = A.nowMin(), p = A.profile(), open;
    if (!late.length) ui.lateOpen = false;
    open = late.length > 0 && !!ui.lateOpen;
    el.planLate.hidden = !late.length; el.planLate.textContent = open ? 'Hide earlier ones' : late.length ? lateText(late, t) : ''; el.planLate.setAttribute('aria-expanded', String(open));
    var doneN = list.filter(function (o) { return o.done; }).length;
    A.patch(el.planHead, h('h2', { text: isToday ? 'Today' : D.label(day, t, { long: true }) }),
      h('span.meta', null, list.length ? doneN + ' of ' + list.length + ' done' : '',
        !isToday ? h('button.link', { type: 'button', text: 'Back to today', 'data-fk': 'backtoday', onclick: function () { ui.day = null; A.render(); } }) : null));
    var kids = [];
    if (open) {
      kids.push(h('div.sub', null, h('h3', { text: 'From earlier' }), late.length > 1 ? h('button.link', { type: 'button', text: 'Move all to today', 'data-fk': 'moveall', onclick: function () {
        var ids = A.overdue().map(function (o) { return o.item.id; });
        var undo = A.change(function (s) { ids.forEach(function (id) { var it = A.findItem(id, s), by; if (!it || !it.date) return; by = D.diffDays(it.date, t); it.date = t; if (it.end) it.end = D.addDays(it.end, by); }); });
        A.toast('Moved ' + ids.length + ' to today', undo);
      } }) : null));
      kids.push(h('ul.list.late', null, late.map(function (o) {
        return A.itemRow(o, { meta: A.dayButton({ fk: 'od-' + o.item.id, date: o.date, text: D.label(o.date, t).replace(/^\w+, /, ''), later: true, pick: function (d) { var u = A.act.move(o.item.id, o.date, d); if (u) A.toast('Moved to ' + (d ? A.near(d) : 'Later'), u); } }), extra: h('button.btn.small', { type: 'button', text: 'To today', 'aria-label': 'Move to today: ' + o.item.title, 'data-fk': 'mv-' + o.item.id, onclick: function () { A.toast('Moved to today', A.act.move(o.item.id, o.date, t)); } }) });
      })));
      kids.push(h('div.sub', null, h('h3', { text: 'Today' })));
    }
    if (list.length) {
      var rows = [], marked = !isToday || !list.some(function (o) { return A.timeOn(o.item, day) != null; });
      list.forEach(function (o) {
        var it = o.item, tm = A.timeOn(it, day);
        if (!marked && tm != null && tm > nm) { rows.push(nowRow(nm, p)); marked = true; }
        else if (!marked && tm == null && !(it.end && day !== it.date)) { rows.push(nowRow(nm, p)); marked = true; }
        var live = isToday && tm != null && it.dur && tm <= nm && nm < tm + it.dur && !o.done;
        rows.push(A.itemRow(o, { cls: live ? 'live' : '' }));
      });
      if (!marked) rows.push(nowRow(nm, p));
      kids.push(h('ul.list', null, rows));
    } else {
      kids.push(h('div.empty', null, h('p', { text: isToday ? 'Nothing planned yet.' : 'Nothing planned.' }),
        h('div.examples', null, EXAMPLES.map(function (x) { return h('button.example', { type: 'button', text: x, onclick: function () { fill(x); } }); }))));
    }
    A.patch(el.planBody, kids);
    countMore();
    /* the panel stays at "now", so what is next is what shows, until the person scrolls it */
    var key = day + '|' + (root && root.isConnected), line = open ? null : el.planBody.querySelector('.nowline');
    if (shownDay !== key || autoTop === null || (Math.abs(el.planBody.scrollTop - autoTop) < 2 && !A.editing() && !open)) {
      shownDay = key;
      el.planBody.scrollTop = line ? Math.max(0, line.getBoundingClientRect().top - el.planBody.getBoundingClientRect().top + el.planBody.scrollTop + 3) : 0;
      autoTop = el.planBody.scrollTop;
      countMore();
    }
  }
  function nowRow(nm, p) { return h('li.nowline', { key: 'now', 'aria-label': 'Now, ' + D.fmtTime(nm, p.clock) }, h('span', { text: 'Now' }), h('i'), h('time', { text: D.fmtTime(nm, p.clock) })); }

  /* ---- habits and focus tiles ---- */
  function drawHabits() {
    var t = A.today(), all = S.get().habits, list = all.filter(function (hb) { return D.scheduled(hb, t); }), doneN = list.filter(function (hb) { return hb.log[t]; }).length;
    A.patch(el.habits,
      h('div.head', null, h('h2', null, h('button.headlink', { type: 'button', text: 'Habits', 'data-fk': 'hgo', onclick: function () { A.go('habits'); } })), h('span.meta', { text: list.length ? doneN + ' of ' + list.length : '' })),
      list.length ? h('ul.list.scroll', { 'data-sk': 'thabits' }, list.map(function (hb) {
        var n = D.streak(hb, t), on = !!hb.log[t];
        return h('li.item' + (on ? '.done' : ''), { key: 'hb-' + hb.id, 'data-hid': hb.id },
          h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': hb.name, 'data-fk': 'hb-' + hb.id, onclick: function () { A.act.toggleHabit(hb.id, t); } }, icon('check')),
          A.editHabit(hb, 'th'), h('button.item-open', { type: 'button', 'data-fk': 'ho-' + hb.id, title: 'Open', 'aria-label': 'Open ' + hb.name, onclick: function () { ui.habitEdit = { id: hb.id, name: hb.name, days: hb.days.length ? hb.days.slice() : [0, 1, 2, 3, 4, 5, 6] }; A.go('habits'); } }, icon('more')), h('time.item-when', { title: n ? n + (n === 1 ? ' day' : ' days') + ' in a row' : null, text: n ? String(n) : '' }));
      })) : h('div.empty', null, h('button.example', { type: 'button', 'data-fk': 'hadd', text: all.length ? 'None today' : 'Add a habit', onclick: function () { A.go('habits'); var i = all.length ? null : A.$('view').querySelector('input'); if (i) i.focus(); } })));
  }
  /* the numbers under the ring choose a length, the ring starts it. While it runs the ring empties. */
  function ring(frac) { return '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="t" cx="60" cy="60" r="54"/><circle class="a" cx="60" cy="60" r="54" pathLength="100" stroke-dasharray="' + (Math.max(0, Math.min(1, frac)) * 100).toFixed(2) + ' 101" transform="rotate(-90 60 60)"/></svg>'; }
  function drawFocus() {
    var st = A.focus.state(), tot = A.focusTotals(), lens = A.profile().lengths, n = ui.focusLen, at = lens.indexOf(n);
    focusOn = !!st;
    A.patch(el.focus, h('div.fdial' + (st ? '.on' : '') + (st && st.paused ? '.paused' : ''), { key: 'dial' }, h('div.fring', { key: 'ring', 'data-own': 1 }),
      h('div.fface', { key: 'face' },
        st ? h('b.clock', { key: 'c', text: A.fmtClock(st.left) }) : h('div.fset', { key: 'g' },
          h('button.fgo', { type: 'button', key: 'go', 'data-fk': 'fgo-start', title: 'Start ' + n + ' minutes', 'aria-label': 'Start ' + n + ' minutes of focus', onclick: function () { A.focus.start(n, null); } }, icon('play')),
          A.editFocusLength(at, 'tl')),
        h('button.headlink', { type: 'button', key: 'n', text: st && st.paused ? 'Paused' : 'Focus', title: tot.today ? A.fmtMinutes(tot.today) + ' today' : 'Open Focus', 'data-fk': 'fgo', onclick: function () { A.go('focus'); } }))),
      st ? h('div.lens3', { key: 'ctl' },
        h('button.btn.small', { type: 'button', key: 'p', 'data-fk': 'fpause', title: st.paused ? 'Resume' : 'Pause', 'aria-label': st.paused ? 'Resume' : 'Pause', onclick: st.paused ? A.focus.resume : A.focus.pause }, icon(st.paused ? 'play' : 'pause')),
        h('button.btn.small', { type: 'button', key: 'f', 'data-fk': 'ffinish', text: 'Finish', onclick: A.focus.finish }))
        /* a length is chosen here and changed by pressing the number in the ring */
        : h('div.lens3', { key: 'pick', role: 'group', 'aria-label': 'Minutes' }, lens.map(function (m, i) { return h('button.btn.small', { type: 'button', key: 'l' + i, 'data-fk': 'fs' + i, text: String(m), 'aria-pressed': String(m === n), title: m + ' minutes', 'aria-label': m + ' minutes', onclick: function () { ui.focusLen = m; A.redraw(); } }); })));
    el.ring = el.focus.querySelector('.fring'); el.ring.innerHTML = ring(st ? 1 - st.frac : 1); el.arc = el.ring.querySelector('.a');
    el.clock = el.focus.querySelector('.clock');
  }

  /* ---- next 14 days ---- */
  function drawDays() {
    var t = A.today(), sel = viewDay();
    A.patch(el.days, Array.apply(null, { length: 14 }).map(function (_, i) {
      var d = D.addDays(t, i), p = D.parts(d), n = A.occurrences(d), left = n.filter(function (o) { return !o.done; }).length, name = D.dayName(d);
      return h('button.day' + (i === 0 ? '.now' : '') + (d === sel && sel !== t ? '.sel' : ''), {
        type: 'button', 'data-day': d, 'data-fk': 'day-' + d, 'aria-pressed': String(d === sel),
        'aria-label': D.label(d, t, { long: true }) + (name ? ', ' + name : '') + ', ' + (n.length ? n.length + (n.length === 1 ? ' thing' : ' things') : 'nothing planned'),
        title: D.label(d, null, { long: true, plain: true }) + (name ? ' \u00b7 ' + name : ''),
        onclick: function () { ui.day = d === t ? null : d; A.render(); }
      }, h('small', null, h('span.wd', { text: i === 0 ? 'Today' : D.DAY_SHORT[D.dow(d)] }), p.d === 1 && i ? h('span.mo', { text: D.MONTH_SHORT[p.m - 1] }) : null), h('b', { text: p.d }),
        h('em', null, Array.apply(null, { length: Math.min(n.length, 4) }).map(function (_, k) { return h('i' + (k >= left ? '.off' : '')); }), n.length > 4 ? h('span', { text: '+' + (n.length - 4) }) : null));
    }));
  }
  function drawTop() {
    var now = new Date(), hr = now.getHours(), name = A.profile().name.trim();
    el.date.textContent = D.DAY_NAMES[now.getDay()] + ', ' + D.MONTH_NAMES[now.getMonth()] + ' ' + now.getDate();
    if (ui.view === 'training') { A.patch(el.hi, 'Body'); el.hi.style.fontSize = ''; el.say.placeholder = 'Type a set, a run or a meal'; return; }
    A.patch(el.hi, 'Good ' + (hr < 5 ? 'evening' : hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening') + (name ? ', ' : ''), name ? A.edit({ key: 'name', text: name, value: name, label: 'Your name', title: 'Change your name', max: 60, cls: 'ename', save: function (v) {
      A.toast(v ? 'Hello, ' + v : 'Name removed', A.change(function (s) { s.profile.name = v; }));
    } }) : null);
    document.body.setAttribute('data-part', hr >= 5 && hr < 12 ? 'morning' : hr >= 12 && hr < 18 ? 'afternoon' : 'evening');
    var small = document.documentElement.classList.contains('phone');
    /* a long name makes the line smaller, never cut off */
    if (!A.editing()) { el.hi.style.fontSize = ''; for (var i = 0; !small && i < 4 && el.hi.scrollWidth > el.hi.clientWidth + 1; i++) el.hi.style.fontSize = Math.max(22, Math.floor(parseFloat(getComputedStyle(el.hi).fontSize) * Math.min(.94, el.hi.clientWidth / el.hi.scrollWidth * .98))) + 'px'; }
    el.say.placeholder = ui.day && ui.day !== A.today() ? 'Add to ' + D.label(ui.day, A.today(), { long: !small }) : 'Type your day in one sentence';
  }

  /* the greeting and the sentence box stand on top of whichever of the two screens is open */
  function show(box, own) {
    if (own.parentNode === box) return;
    if (own === root) { own.insertBefore(el.top, own.firstChild); own.children[1].insertBefore(el.plan, own.children[1].firstChild); own.querySelector('.side').insertBefore(el.habits, el.focus); }
    else if (own === home) { own.insertBefore(el.top, own.firstChild); home.querySelector('.bcards').insertBefore(el.water, home.querySelector('.hprog')); }
    box.replaceChildren(own); lastFrac = null; shownDay = null; sizing = false;
    if (!el.say.value.trim()) { saying = false; A.patch(el.note); }
  }
  A.views.training = {
    render: function (box) {
      if (!root) mount();
      show(box, home); drawTop(); drawWater(); A.home.draw();
      if (el.say.value.trim()) read();
    },
    minute: drawTop,
    resize: function () { if (glass) glass.redraw(); if (root) drawTop(); A.home.draw(); },
    escape: function (target) {
      if (target === el.say) { if (el.say.value) { el.say.value = ''; rd.clear(); saying = false; read(); } else el.say.blur(); }
      else if (sizing) { sizing = false; A.render(); }
    }
  };
  A.views.today = {
    render: function (box) {
      if (!root) mount();
      ui.day = null; show(box, life); drawTop(); A.life.draw(); drawWater(); if (el.plan.isConnected) drawPlan(); if (el.habits.isConnected) drawHabits();
      if (el.say.value.trim()) read();
    },
    minute: function () { drawTop(); if (el.plan.isConnected) drawPlan(); },
    reset: function () { if (root) { el.say.value = ''; rd.clear(); saying = false; A.patch(el.note); } A.home.again(); A.life.again(); },
    resize: function () { if (glass) glass.redraw(); if (root) drawTop(); },
    escape: function (target) {
      if (target === el.say) { if (el.say.value) { el.say.value = ''; rd.clear(); saying = false; read(); } else el.say.blur(); }
      else if (sizing) { sizing = false; A.render(); }
    }
  };
})();

