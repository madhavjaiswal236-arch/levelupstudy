
/* The shell: menus, keys, shared pieces (rows, editor, day sheet, toast), actions on the
   plan, the focus timer and reminders. Each screen lives in today.js, week.js and more.js. */
(function () {
  'use strict';
  var WP = window.WP, D = WP.dates, S = WP.store, P = WP.parse, C = WP.change;
  var MENUS = [['today', 'Today'], ['week', 'Calendar'], ['body', 'Body'], ['mind', 'Mind'], ['money', 'Money'], ['goals', 'Quests'], ['brain', 'Brain'], ['journal', 'Journal']], FEW = 4;   /* on a phone the first four stay in the bar */
  /* a menu can hold a few screens, shown as tabs on top */
  var GROUPS = { body: [['training', 'Overview'], ['workout', 'Workout'], ['food', 'Food'], ['supps', 'Supplements'], ['progress', 'Progress']], mind: [['lessons', 'Lessons'], ['brainmix', 'Brain Mix'], ['arcade', 'Arcade'], ['meditation', 'Meditation'], ['reading', 'Reading']], goals: [['goals', 'Goals'], ['habits', 'Habits'], ['streaks', 'Streaks'], ['people', 'People']], journal: [['journal', 'Journal'], ['focus', 'Focus']] }, OFF = { body: 'body', mind: 'mind', reading: 'mind', people: 'people' };
  function menuOf(v) { for (var k in GROUPS) if (GROUPS[k].some(function (x) { return x[0] === v; })) return k; return v; }
  function menusOn() {
    var hidden = (S.get().profile && S.get().profile.pagesHidden) || [];
    return MENUS.filter(function (m) {
      if (m[0] !== 'today' && hidden.indexOf(firstOf(m[0])) >= 0) return false;
      return (views[m[0]] || GROUPS[m[0]]) && S.get().profile.areas[OFF[m[0]]] !== false;
    });
  }
  function firstOf(m) { return GROUPS[m] ? GROUPS[m][0][0] : m; }
  function drawTabs() {
    var g = GROUPS[menuOf(ui.view)], box = $('tabs'); if (g) g = g.filter(function (x) { return views[x[0]]; }); box.hidden = !g || g.length < 2; document.body.classList.toggle('tabbed', !box.hidden);
    patch(box, box.hidden ? [] : g.map(function (x) { return h('button', { type: 'button', role: 'tab', 'aria-selected': String(x[0] === ui.view), text: x[1], 'data-fk': 'tab-' + x[0], onclick: function () { go(x[0], { quiet: true }); } }); }));
    if (!box.hidden) { box.onscroll = edges; var on = box.querySelector('[aria-selected=true]'); if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2; edges(); }
  }
  /* on a narrow phone the row of tabs slides: the one that is open is in view, and the side with more fades */
  function edges() { var b = $('tabs'), left = b.scrollLeft > 4, right = b.scrollLeft + b.clientWidth < b.scrollWidth - 4; b.classList.toggle('more-r', right); b.classList.toggle('more-l', left && !right); }
  var ui = { view: 'today', day: null, week: null, weekMode: S.get().profile.weekView, query: '', goalOpen: null, journalDay: null, journalQuery: '', habitEdit: null, focusLen: S.get().profile.lengths[1], focusItem: '', pour: null };
  var views = {}, viewEl, sheetRefresh = null, sheetGuard = null, lastDay = null, toastTimer = 0, focusTimer = 0, audio = null;

  function $(id) { return document.getElementById(id); }
  function append(el, kids) {
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k == null || k === false) continue;
      if (Array.isArray(k)) append(el, k); else el.appendChild(k.nodeType ? k : document.createTextNode(String(k)));
    }
  }
  /* Listeners are kept on the element itself, so a redraw can hand the newest ones to the element
     that is already on screen instead of swapping it for a copy. */
  function relay(e) {
    var f = this._on && this._on[e.type];
    if (e.type === 'change' && 'value' in this && !this.hasAttribute('data-draft')) this._v = this.value;
    if (f) return f.call(this, e);
  }
  function wire(el) { var k; el._wired = el._wired || {}; for (k in el._on) if (!el._wired[k]) { el._wired[k] = 1; el.addEventListener(k, relay); } }
  /* h('button.btn.solid', { onclick: fn, text: 'Add' }, child, child) - text is always set as text, never as HTML.
     Inside a handler use `this` for the element: after a redraw the one on screen is not the one in the closure. */
  function h(spec, attrs) {
    var parts = spec.split('.'), el = document.createElement(parts[0] || 'div'), from = 1, k, val;
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    if (attrs && typeof attrs === 'object' && !attrs.nodeType && !Array.isArray(attrs)) {
      from = 2;
      for (k in attrs) {
        val = attrs[k];
        if (val == null || val === false) continue;
        if (k.slice(0, 2) === 'on' && typeof val === 'function') (el._on = el._on || {})[k.slice(2)] = val;
        else if (k === 'key') el._k = String(val);
        else if (k === 'text') el.textContent = val;
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') el[k] = val;
        else if (k === 'class') el.className += (el.className ? ' ' : '') + val;
        else el.setAttribute(k, val === true ? '' : val);
      }
      if (el._on) wire(el);
    }
    append(el, Array.prototype.slice.call(arguments, from));
    return el;
  }
  /* ---- redraw without replacing: what is on screen is changed in place, so a button being pressed
     stays under the pointer, the box being typed in keeps its focus, and half-typed text is never dropped ---- */
  var passId = 0;
  function keyOf(n) { return n.nodeType === 1 ? (n._k != null ? n._k : n.getAttribute('data-fk')) : null; }
  function alike(a, b) { return a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.nodeName !== 'INPUT' || a.type === b.type); }
  function seal(n) {
    if (n.nodeType !== 1) return;
    if (n.nodeName === 'INPUT' || n.nodeName === 'TEXTAREA') n._v = n.value;
    else Array.prototype.forEach.call(n.querySelectorAll('input, textarea'), function (x) { x._v = x.value; });
  }
  function morph(o, n) {
    if (o === n) return;
    if (o.nodeType !== 1) { if (o.data !== n.data) o.data = n.data; return; }
    var i, a, nv;
    for (i = o.attributes.length - 1; i >= 0; i--) { a = o.attributes[i].name; if (!n.hasAttribute(a) && !(a === 'style' && o._keepStyle)) o.removeAttribute(a); }
    for (i = 0; i < n.attributes.length; i++) { a = n.attributes[i]; if (o.getAttribute(a.name) !== a.value && !(a.name === 'style' && o._keepStyle)) o.setAttribute(a.name, a.value); }
    o._on = n._on || null; if (o._on) wire(o);
    o._k = n._k;
    if (o.nodeName === 'INPUT' || o.nodeName === 'TEXTAREA') {
      /* text the person typed and has not saved wins over what the redraw would put there */
      nv = n.value;
      if (o.value === nv) o._v = nv; else if (o.value === o._v) { o.value = nv; o._v = nv; }
      return;
    }
    if (o.nodeName === 'CANVAS' || o.hasAttribute('data-own')) return;
    nv = o.nodeName === 'SELECT' ? n.value : null;
    patch(o, Array.prototype.slice.call(n.childNodes));
    if (nv != null && o.value !== nv) o.value = nv;
  }
  function patch(el) {
    var kids = [], olds = Array.prototype.slice.call(el.childNodes), keyed = {}, free = [], plan = [], fi = 0, id = ++passId, ref;
    (function flat(list) { for (var i = 0; i < list.length; i++) { var k = list[i]; if (k == null || k === false) continue; if (Array.isArray(k)) flat(k); else kids.push(k.nodeType ? k : document.createTextNode(String(k))); } })(Array.prototype.slice.call(arguments, 1));
    olds.forEach(function (c) { var k = keyOf(c); if (k == null) free.push(c); else if (!keyed[k]) keyed[k] = c; });
    kids.forEach(function (c) {
      var k = keyOf(c), m = null, j;
      if (c.parentNode === el) m = c;
      else if (k != null) { m = keyed[k]; if (m && (m._pass === id || !alike(m, c))) m = null; }
      else for (j = fi; j < free.length; j++) if (free[j]._pass !== id && alike(free[j], c)) { m = free[j]; fi = j + 1; break; }
      if (m) m._pass = id;
      plan.push(m);
    });
    ref = el.firstChild;
    kids.forEach(function (c, i) {
      var m = plan[i];
      while (ref && ref._pass !== id) ref = ref.nextSibling;
      if (!m) { seal(c); el.insertBefore(c, ref); }
      else { if (m !== c) morph(m, c); if (m === ref) ref = ref.nextSibling; else el.insertBefore(m, ref); }
    });
    olds.forEach(function (c) { if (c._pass !== id && c.parentNode === el) el.removeChild(c); });
    return el;
  }
  var ICONS = {
    today: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M12 2.5v2 M12 19.5v2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M2.5 12h2 M19.5 12h2 M5.3 18.7l1.4-1.4 M17.3 6.7l1.4-1.4',
    week: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z M4 10h16 M8 3v4 M16 3v4',
    goals: 'M3 20l6.5-10.5 3.5 5.5 2.5-3.5L21 20z M9.5 9.5V4l4 1.5-4 1.5',
    habits: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z M8.5 12.2l2.4 2.4 4.6-5',
    workout: 'M7 7v10 M4 9.5v5 M17 7v10 M20 9.5v5 M7 12h10',
    training: 'M7 7v10 M4 9.5v5 M17 7v10 M20 9.5v5 M7 12h10',
    food: 'M7 4v6a2.5 2.5 0 0 0 5 0V4 M9.5 4v16 M17.5 20v-7 M17.5 13c-2 0-2.5-2-2.5-4.5S16 4 17.5 4z',
    progress: 'M4 19h16 M5 15l4.5-5 3.5 3 6-7.5 M15.2 5.3l3.9 .1 .2 3.9',
    scale: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M8.5 11a4 4 0 0 1 7 0z M12 11l1.2-2.2',
    body: 'M12 3a2.3 2.3 0 1 0 0 4.6A2.3 2.3 0 0 0 12 3z M6.5 10.5c1.8-1 3.6-1.4 5.5-1.4s3.7.4 5.5 1.4 M9 9.6V21 M15 9.6V21 M9 15h6',
    mind: 'M9.5 19.5h5 M10 17c0-2-3.8-3.2-3.8-7.2a5.8 5.8 0 0 1 11.6 0c0 4-3.8 5.200-3.800 7.200z',
    work: 'M5.500 8h13A1.500 1.500 0 0 1 20 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500v-8A1.500 1.500 0 0 1 5.500 8z M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2 M4 13h16',
    people: 'M9 5a3 3 0 1 0 0 6a3 3 0 0 0 0-6z M3.500 19c0-3.300 2.400-5.300 5.500-5.300s5.500 2 5.500 5.300 M15.500 5.300a3 3 0 0 1 0 5.500 M17 14c2.200.600 3.500 2.400 3.500 5',
    money: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z M14.600 9.300c-.500-.900-1.500-1.300-2.600-1.300-1.500 0-2.600.800-2.600 2s1.100 1.700 2.600 2 2.600.800 2.600 2-1.100 2-2.600 2c-1.200 0-2.200-.500-2.700-1.400 M12 6.500v11',
    reading: 'M12 7c-1.700-1.300-4-1.800-7.500-1.800v12.600c3.500 0 5.800.500 7.500 1.800 1.700-1.300 4-1.800 7.500-1.800V5.200C16 5.200 13.700 5.700 12 7z M12 7v12.600',
    cards: 'M5 5h5.500v5.500H5z M13.500 5H19v5.500h-5.500z M5 13.500h5.500V19H5z M13.500 13.500H19V19h-5.500z',
    pill: 'M5.600 12.700l7.100-7.100a4 4 0 0 1 5.700 5.700l-7.100 7.100a4 4 0 0 1-5.700-5.700z M9.200 9.200l5.700 5.700',
    moon: 'M19 14.500A7.500 7.500 0 0 1 9.500 5 7.500 7.500 0 1 0 19 14.500z', medal: 'M12 10a5 5 0 1 0 0 10a5 5 0 0 0 0-10z M9 10.500L6.500 4h11L15 10.500',
    star: 'M12 4.200l2.400 4.900 5.400.800-3.900 3.800.900 5.400-4.800-2.600-4.800 2.600.900-5.400-3.900-3.800 5.400-.800z',
    flip: 'M7 8h11l-3-3 M17 16H6l3 3',
    minus: 'M5 12h14',
    focus: 'M12 7a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M12 10.5V14 M9.5 3.5h5 M12 3.5V7',
    journal: 'M6 4h11a1 1 0 0 1 1 1v15H7.5A1.5 1.5 0 0 1 6 18.5z M6 18.5A1.5 1.5 0 0 1 7.5 17H18 M9.5 8h5 M9.5 11h3.5',
    settings: 'M4 7h10 M18 7h2 M16 5v4 M4 17h2 M10 17h10 M8 15v4',
    plus: 'M12 5v14 M5 12h14', x: 'M6 6l12 12 M18 6L6 18', left: 'M14.5 6l-6 6 6 6', right: 'M9.5 6l6 6-6 6',
    undo: 'M9 7L5 11l4 4 M5 11h9a5 5 0 0 1 0 10h-2',
    mic: 'M12 4a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0v-5A2.5 2.5 0 0 0 12 4z M6.5 11.5a5.5 5.5 0 0 0 11 0 M12 17v3',
    trash: 'M5 7h14 M10 7V5h4v2 M7 7l1 12h8l1-12',
    repeat: 'M5 10V9a3 3 0 0 1 3-3h10 M15.5 3.5L18 6l-2.5 2.5 M19 14v1a3 3 0 0 1-3 3H6 M8.5 20.5L6 18l2.5-2.5',
    search: 'M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12z M15.5 15.5L20 20', pencil: 'M5 19l1-4L16.5 4.5l3 3L9 18z',
    pause: 'M9 6v12 M15 6v12', play: 'M8 5.5v13l10-6.5z', check: 'M5 12.5l4.5 4.5L19 7.5',
    note: 'M6 6h12 M6 10.5h12 M6 15h7', more: 'M6 12h.01 M12 12h.01 M18 12h.01', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    drop: 'M12 4c3 4 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0C6.5 10.6 9 8 12 4z', arrow: 'M5 12h13 M13.5 7.5L18 12l-4.5 4.5',
    brain: 'M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.6z M5 6a1.7 1.7 0 1 0 0 3.4 M19 7a1.7 1.7 0 1 0 0 3.4 M6 19a1.7 1.7 0 1 0 0 3.4 M18 18a1.7 1.7 0 1 0 0 3.4 M6.3 7.1l3.6 3 M17.6 7.9l-3.3 2.5 M7.2 17.8l2.9-3.7 M16.8 16.9l-2.8-3'
  };
  var fill = patch;
  function icon(name, cls) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', ICONS[name] || name || ''); s.appendChild(p);
    return s;
  }

  /* ---- facts about now and the saved data ---- */
  function today() { return (WP.bridge && WP.bridge.getToday) ? WP.bridge.getToday() : D.fromDate(new Date()); }
  function nowMin() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
  function profile() { return S.get().profile; }
  function planYear() { return Math.max(2027, new Date().getFullYear()); }
  function findItem(id, s) { var list = (s || S.get()).items, i; for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  /* something that lasts several days has its hour on the first day only */
  function timeOn(it, date) { return D.timeOn(it, date); }
  function orderKey(it, date) { var tm = timeOn(it, date); return tm != null ? tm : it.end && date && date !== it.date ? -1 : it.part === 'morning' ? 539.5 : it.part === 'afternoon' ? 839.5 : it.part === 'evening' ? 1139.5 : 5000; }
  /* a planned workout ticks itself once that day's workout is finished */
  function trained(it, date) { if (!it.wk || !date) return false; var x = WP.train.sessionOn(S.get().workout, date); return WP.train.isDone(x); }
  function occurrences(date) {
    var out = [];
    S.get().items.forEach(function (it, i) {
      if (D.occursOn(it, date)) out.push({ item: it, date: date, done: (it.repeat ? !!(it.doneOn && it.doneOn[date]) : it.done) || trained(it, date), i: i });
    });
    return out.sort(function (a, b) { return orderKey(a.item, date) - orderKey(b.item, date) || a.i - b.i; });
  }
  function laterItems() { return S.get().items.filter(function (it) { return !it.date; }).map(function (it) { return { item: it, date: null, done: it.done }; }); }
  function overdue() {
    var t = today();
    /* things brought in from a calendar file are events, not chores, so they are never "from earlier" */
    return S.get().items.filter(function (it) { return it.date && !it.repeat && !it.done && !it.cal && !trained(it, it.date) && (it.end || it.date) < t; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : orderKey(a) - orderKey(b); })
      .map(function (it) { return { item: it, date: it.date, done: false }; });
  }
  function whenText(it, date) {
    var p = profile(), n = D.spanDays(it), inside = n > 1 && date && date !== it.date, out = '';
    if (timeOn(it, date) != null) out = D.fmtTime(it.time, p.clock);
    else if (it.part && !inside) out = it.part.charAt(0).toUpperCase() + it.part.slice(1);
    if (n > 1) out += (out ? ' \u00b7 ' : '') + (date ? 'Day ' + (D.diffDays(it.date, date) + 1) + ' of ' + n : 'to ' + D.label(it.end, null, { plain: true }));
    return out;
  }
  /* water. Saved in ml, shown in the person's unit. Each glass is read in that unit before adding up, so four 8 oz glasses are 32. */
  function waterOn(date) { return (S.get().water[date] || []).reduce(function (n, e) { return n + e.ml; }, 0); }
  function glassMl() { var p = profile(); return p.unit === 'oz' ? p.glass.oz * P.OZ : p.glass.ml; }
  function waterSizes() { var p = profile(); return p.sizes[p.unit].map(function (n) { return p.unit === 'oz' ? n * P.OZ : n; }); }
  function inUnit(ml) {
    if (profile().unit !== 'oz') return Math.round(ml);
    var v = ml / P.OZ, r = Math.round(v);
    return Math.abs(v - r) < 0.1 ? r : Math.round(v * 10) / 10;
  }
  function waterShown(date) {
    if (profile().unit !== 'oz') return Math.round(waterOn(date));
    return Math.round((S.get().water[date] || []).reduce(function (n, e) { return n + inUnit(e.ml); }, 0) * 10) / 10;
  }
  function num(n) { return n.toLocaleString('en-US', { maximumFractionDigits: 1 }); }
  function fmtWater(ml, unit) { return num(inUnit(ml)) + (unit ? ' ' + profile().unit : ''); }
  function readingMl(r) { return r.unit === 'glass' ? Math.min(r.n * glassMl(), 10000) : P.waterMl(r, profile().unit); }
  /* which days of a year had something finished */
  function finishedMap() {
    var s = S.get(), m = {};
    function add(d) { if (d) m[d] = (m[d] || 0) + 1; }
    s.items.forEach(function (it) { if (it.repeat) Object.keys(it.doneOn || {}).forEach(add); else if (it.done) add(it.doneAt || it.date); });
    s.habits.forEach(function (hb) { Object.keys(hb.log).forEach(add); });
    s.goals.forEach(function (g) { g.steps.forEach(function (st) { if (st.done) add(st.doneAt); }); Object.keys(g.marks || {}).forEach(add); });
    s.focus.sessions.forEach(function (f) { add(f.date); });
    s.workout.sessions.forEach(function (x) { if (WP.train.isDone(x)) add(x.date); });
    Object.keys(s.food).forEach(add);
    return m;
  }

  /* ---- words that are typed but not added or saved yet. They are kept for this tab, so a reload does not lose them. ---- */
  var TYPING = ((WP.store && WP.store.baseKey) || 'lifeOS.v1') + '.typing', words = {};
  try { words = JSON.parse(sessionStorage.getItem(TYPING) || '{}') || {}; } catch (e) { words = {}; }
  function kept(key) { return words[key]; }
  function keep(key, value) {
    if (value == null || value === '') { if (!(key in words)) return; delete words[key]; } else words[key] = value;
    try { sessionStorage.setItem(TYPING, JSON.stringify(words)); } catch (e) { }
  }
  function forget() { words = {}; try { sessionStorage.removeItem(TYPING); } catch (e) { } }

  /* ---- a box that saves by itself while it is typed in, like the journal. Leaving it offers the way back.
     o: { key, get(), set(state, text), ok(text) } ---- */
  var live = null;
  function liveSave() {
    if (!live) return;
    clearTimeout(live.timer);
    var o = live.o, v = live.text.trim();
    if ((!o.ok || o.ok(v)) && v !== o.get()) S.change(function (s) { o.set(s, v); }, { silent: true });
  }
  function liveBox(o) {
    return {
      input: function () { if (!live || live.o.key !== o.key) { liveSave(); live = { from: o.get() }; } live.o = o; live.text = this.value; clearTimeout(live.timer); live.timer = setTimeout(liveSave, 400); },
      change: function () {
        var v = this.value.trim(), was = live && live.o.key === o.key ? live.from : o.get(), undo;
        if (live) clearTimeout(live.timer); live = null;
        if (o.ok && !o.ok(v)) { v = was; this.value = v; }
        if (o.get() !== was) S.change(function (s) { o.set(s, was); }, { silent: true });
        undo = change(function (s) { o.set(s, v); }); if (undo) toast('Saved', undo);
      }
    };
  }
  function putAway() {
    liveSave();
    var a = document.activeElement; if (a && a.matches && a.matches('input:not([data-draft]), textarea:not([data-draft])')) a.blur();
  }
  window.addEventListener('pagehide', putAway);
  document.addEventListener('visibilitychange', function () { if (document.hidden) liveSave(); });

  /* ---- every change can be taken back. change() notes exactly which saved things a step touched and
     returns a function that puts only those back, so nothing done since (or in another tab) is lost. ---- */
  function snap(s) {
    var m = {};
    ['items', 'goals', 'habits', 'supps', 'books', 'streaks', 'people'].forEach(function (k) { s[k].forEach(function (x, i) { m[k + '\n' + x.id] = [JSON.stringify(x), i]; }); });
    s.focus.sessions.forEach(function (x, i) { m['sessions\n' + x.id] = [JSON.stringify(x), i]; });
    ['water', 'journal', 'food', 'scale', 'sleep'].forEach(function (k) { Object.keys(s[k]).forEach(function (d) { m[k + '\n' + d] = [JSON.stringify(s[k][d]), 0]; }); });
    ['exercises', 'plans', 'sessions'].forEach(function (k) { s.workout[k].forEach(function (x, i) { m['w.' + k + '\n' + x.id] = [JSON.stringify(x), i]; }); });
    ['week', 'dates', 'rests', 'timer'].forEach(function (k) { m['w.' + k + '\n'] = [JSON.stringify(s.workout[k]), 0]; });
    m['money\n'] = [JSON.stringify(s.money), 0]; m['profile\n'] = [JSON.stringify(s.profile), 0];
    return m;
  }
  function change(fn) {
    var undo = null;
    S.change(function (s) {
      var a = snap(s); fn(s);
      var b = snap(s), diff = [];
      Object.keys(a).forEach(function (k) { if (!b[k] || b[k][0] !== a[k][0]) diff.push([k, a[k]]); });
      Object.keys(b).forEach(function (k) { if (!a[k]) diff.push([k, null]); });
      if (!diff.length) return;
      diff.sort(function (x, y) { return (x[1] ? x[1][1] : 0) - (y[1] ? y[1][1] : 0); });
      undo = function () {
        S.change(function (s2) {
          diff.forEach(function (d) {
            var at = d[0].indexOf('\n'), kind = d[0].slice(0, at), id = d[0].slice(at + 1), was = d[1], list, i, pos = -1;
            if (kind.slice(0, 2) === 'w.' && !id) { s2.workout[kind.slice(2)] = JSON.parse(was[0]); return; }
            if (kind === 'profile' || kind === 'money') { s2[kind] = JSON.parse(was[0]); return; }
            if (kind === 'water' || kind === 'journal' || kind === 'food' || kind === 'scale' || kind === 'sleep') { if (was) s2[kind][id] = JSON.parse(was[0]); else delete s2[kind][id]; return; }
            list = kind === 'sessions' ? s2.focus.sessions : kind.slice(0, 2) === 'w.' ? s2.workout[kind.slice(2)] : s2[kind];
            for (i = 0; i < list.length; i++) if (list[i].id === id) { pos = i; break; }
            if (!was) { if (pos >= 0) list.splice(pos, 1); }
            else if (pos >= 0) list[pos] = JSON.parse(was[0]);
            else list.splice(Math.min(was[1], list.length), 0, JSON.parse(was[0]));
          });
        });
      };
    });
    return undo;
  }

  /* ---- small steps inside an item. On a repeating item the ticks belong to a day. ---- */
  function stepOn(c, date) { return c.on ? !!c.on[date] : !!c.done; }
  function stepsAs(list, date, repeating) {
    return (list || []).map(function (c) {
      var on = stepOn(c, date), o = { id: c.id, text: c.text };
      if (repeating) { o.on = c.on ? JSON.parse(JSON.stringify(c.on)) : {}; if (!c.on && on && date) o.on[date] = 1; } else o.done = on;
      return o;
    });
  }

  /* ---- changes to the plan. Each one names things by id so a second tab can never be overwritten.
     mut works on the data itself; act wraps each one so it is saved, drawn and can be taken back. ---- */
  /* "legs tomorrow 6am" also puts Leg day on that day of the training week */
  function planWorkout(s, r) {
    var w = s.workout, id = r.wk.id, name = r.wk.name, ready, x;
    if (!id) w.plans.forEach(function (p) { if (p.name.toLowerCase() === name.toLowerCase()) id = p.id; });
    if (!id) { ready = WP.train.READY.filter(function (q) { return q.name === name; })[0]; id = S.uid(); w.plans.push({ id: id, name: name, items: ready ? ready.items.map(function (i) { return { ex: i.ex, sets: i.sets }; }) : [] }); }
    if (r.repeat) { if (r.repeat.freq === 'week') (r.repeat.days || []).forEach(function (d) { w.week[d] = id; }); return; }
    x = WP.train.sessionOn(w, r.date); if (x && !x.sets.length) w.sessions = w.sessions.filter(function (y) { return y !== x; });
    w.dates[r.date] = id;
  }
  var mut = {
    add: function (s, r) {
      var t = r.on || today(), id = S.uid();
      if (WP.app.kinds[r.kind]) { WP.app.kinds[r.kind].add(s, t, r); return; }
      if (r.kind === 'sets') { WP.app.recordSets(s, t, r.groups, Date.now()); return; }
      if (r.kind === 'food') { (s.food[t] = s.food[t] || []).push({ id: id, name: r.name, cal: r.cal, pro: r.pro, list: r.list }); r._id = id; return; }
      if (r.kind === 'scale') { s.scale[t] = { w: r.w, u: r.u }; return; }
      if (r.wk && r.date) planWorkout(s, r);
      if (r.kind === 'water') { (s.water[t] = s.water[t] || []).push({ id: id, ml: readingMl(r) }); r._id = id; }
      else if (r.kind === 'item' && r.asHabit && r.repeat) {
        s.habits.push({ id: id, name: r.title, days: r.repeat.freq === 'week' ? (r.repeat.days || []).slice() : [], created: t, log: {} });
        r._id = id;
      } else if (r.kind === 'item') {
        var it = { id: id, title: r.title, date: r.date, time: r.time, dur: r.dur || null, done: !!r.did }; if (r.did) it.doneAt = r.date;
        if (r.part && r.time == null) it.part = r.part;
        if (r.repeat && r.date) { it.repeat = JSON.parse(JSON.stringify(r.repeat)); it.skip = []; it.doneOn = {}; }
        else if (r.end && r.date && r.end > r.date) it.end = r.end;
        if (r.wk) it.wk = 1;
        s.items.push(it); r._id = id;
      }
    },
    /* move one thing (or one day of a repeating thing) to another day, or to Later with null */
    move: function (s, id, occDate, to) {
      var it = findItem(id, s); if (!it || (occDate || null) === (to || null)) return;
      if (it.repeat) {
        var copy = { id: S.uid(), title: it.title, date: to, time: it.time, dur: it.dur, done: !!(it.doneOn && it.doneOn[occDate]) };
        if (it.part) copy.part = it.part; if (it.note) copy.note = it.note; if (it.cal) copy.cal = 1;
        if (it.checks) copy.checks = stepsAs(it.checks, occDate, false);
        it.skip = it.skip || []; it.skip.push(occDate); s.items.push(copy);
        return copy.id;
      }
      if (!to) { it.date = null; delete it.end; }
      else if (!it.date) it.date = to;
      else {
        var by = D.diffDays(occDate || it.date, to);
        it.date = D.addDays(it.date, by); if (it.end) it.end = D.addDays(it.end, by);
      }
      return it.id;
    },
    remove: function (s, id, occDate, scope) {
      var it = findItem(id, s); if (!it) return;
      if (it.repeat && scope === 'one') { it.skip = it.skip || []; it.skip.push(occDate); }
      else s.items.splice(s.items.indexOf(it), 1);
    },
    /* f: { title, date, end, time, dur, note, checks, repeat, sameRule }. sameRule: the person did not touch how it repeats.
       Returns the id of the thing that now stands for this day. */
    save: function (s, id, occDate, f, scope) {
      var it = findItem(id, s); if (!it) return;
      function fields(x, date) {
        x.title = f.title; x.time = f.time; x.dur = f.dur;
        if (f.time != null || f.noPart) delete x.part;
        if ('note' in f) { if (f.note) x.note = f.note; else delete x.note; }
        if (f.checks) x.checks = f.checks;
        if (x.checks) { x.checks = stepsAs(x.checks, date, !!x.repeat); if (!x.checks.length) delete x.checks; }
      }
      function single(x) {
        x.date = f.date;
        if (f.date && f.end && f.end > f.date) x.end = f.end; else delete x.end;
      }
      if (!it.repeat) {
        if (f.repeat && f.date) {
          it.repeat = f.repeat; it.skip = []; it.doneOn = {}; delete it.end;
          it.date = D.firstStart(it.repeat, f.date);
          if (it.done) it.doneOn[it.date] = 1;
          it.done = false; delete it.doneAt;
          fields(it, it.date);
        } else { single(it); fields(it, it.date); }
        return it.id;
      }
      var ticked = !!(it.doneOn && it.doneOn[occDate]), first = D.nextOccurrence(it, it.date), hasPast = !!first && first < occDate, one;
      if (scope === 'one' || !f.repeat || !f.date) {
        /* this one day becomes its own thing; with "all of them" the rest stop here and what came before stays */
        one = { id: S.uid(), title: it.title, date: null, time: null, dur: null, done: ticked };
        if (it.part) one.part = it.part; if (it.cal) one.cal = 1; if (it.note) one.note = it.note;
        if (it.checks) one.checks = it.checks;
        fields(one, occDate); single(one);
        if (scope === 'one') { it.skip = it.skip || []; it.skip.push(occDate); s.items.push(one); return one.id; }
        if (hasPast) { it.repeat.until = D.addDays(occDate, -1); s.items.splice(s.items.indexOf(it) + 1, 0, one); }
        else { one.id = it.id; if (it.uid) one.uid = it.uid; s.items[s.items.indexOf(it)] = one; }
        return one.id;
      }
      var rule = f.sameRule ? (f.date !== occDate ? D.shiftRule(it.repeat, occDate, f.date) : it.repeat) : f.repeat;
      if (f.date === occDate && JSON.stringify(rule) === JSON.stringify(it.repeat)) { fields(it, occDate); return it.id; }
      /* the days it falls on change from here on. Earlier days and their ticks stay as they were. */
      var later = JSON.parse(JSON.stringify(it)), keep = function (map, test) { var o = {}; Object.keys(map || {}).forEach(function (d) { if (test(d)) o[d] = 1; }); return o; };
      fields(later, occDate); later.repeat = JSON.parse(JSON.stringify(rule)); later.date = D.firstStart(later.repeat, f.date);
      later.skip = (it.skip || []).filter(function (d) { return d >= occDate; });
      later.doneOn = keep(it.doneOn, function (d) { return d >= occDate && d !== occDate; });
      if (ticked) later.doneOn[later.date] = 1;
      if (!hasPast) { s.items[s.items.indexOf(it)] = later; return later.id; }
      later.id = S.uid(); delete later.uid;
      it.repeat.until = D.addDays(occDate, -1);
      it.skip = (it.skip || []).filter(function (d) { return d < occDate; });
      it.doneOn = keep(it.doneOn, function (d) { return d < occDate; });
      s.items.splice(s.items.indexOf(it) + 1, 0, later);
      return later.id;
    },
    /* the exact amount drunk on a day: tops up or trims from the last glass back, so the glasses before it stay */
    water: function (s, date, ml) {
      /* added up the way it is shown, so the number that was typed is the number that stands there */
      var oz = s.profile.unit === 'oz', one = oz ? P.OZ : 1, list = s.water[date] || [], want = oz ? inUnit(ml) : ml, id = S.uid(), left;
      function sum() { return list.reduce(function (n, e) { return n + (oz ? inUnit(e.ml) : e.ml); }, 0); }
      while (list.length && sum() - want > 0.01) list.pop();
      left = want - sum(); if (left > 0.01) list.push({ id: id, ml: Math.min(left * one, 10000) });
      if (list.length) s.water[date] = list; else delete s.water[date];
    }
  };
  /* everything about an item, with a few parts changed */
  function shape(it, occDate, patch) {
    var f = { title: it.title, date: it.repeat ? occDate : it.date, end: it.end || null, time: it.time, dur: it.dur, repeat: it.repeat ? JSON.parse(JSON.stringify(it.repeat)) : null, sameRule: !!it.repeat }, k;
    if (patch.date && f.end && it.date) f.end = D.addDays(f.end, D.diffDays(it.date, patch.date));
    for (k in patch) f[k] = patch[k];
    if (f.time == null) f.dur = null;
    return f;
  }
  function picked(r) { return r.choices[r.pick == null ? 0 : r.pick]; }
  var act = {
    addParsed: function (results) { return change(function (s) { results.forEach(function (r) { mut.add(s, r); }); }); },
    /* a whole sentence at once: new things and changes together, taken back together */
    run: function (results) {
      return change(function (s) {
        results.forEach(function (r) {
          if (r.kind !== 'change') { mut.add(s, r); return; }
          if (r.already) return;
          var c = picked(r), it, hb;
          r._id = c.id; r._date = c.date;
          if (r.verb === 'done') {
            if (c.habit) { hb = byId(s.habits, c.id); if (hb) hb.log[c.date] = 1; return; }
            it = findItem(c.id, s); if (!it) return;
            if (it.repeat) { it.doneOn = it.doneOn || {}; it.doneOn[c.date] = 1; } else { it.done = true; it.doneAt = r.on || today(); }
          } else if (r.verb === 'cancel') mut.remove(s, c.id, c.date, r.scope);
          else {
            it = findItem(c.id, s); if (!it) return;
            if (r.verb === 'rename') r._id = mut.save(s, c.id, c.date, shape(it, c.date, { title: r.name }), r.scope);
            else if (!r.to.date) { r._id = mut.move(s, c.id, c.date, null); r._date = null; }
            else {
              var f = shape(it, c.date, { date: r.to.date, time: r.to.time, dur: r.to.dur });
              if (it.repeat && r.scope === 'one') f.repeat = null;
              r._id = mut.save(s, c.id, c.date, f, r.scope); r._date = r.to.date;
            }
          }
        });
      });
    },
    toggle: function (id, date) {
      S.change(function (s) {
        var it = findItem(id, s); if (!it) return;
        if (it.repeat) { it.doneOn = it.doneOn || {}; if (it.doneOn[date]) delete it.doneOn[date]; else it.doneOn[date] = 1; }
        else { it.done = !it.done; it.doneAt = it.done ? today() : null; }
      });
    },
    toggleStep: function (id, stepId, date) {
      S.change(function (s) {
        var it = findItem(id, s), c = it && byId(it.checks || [], stepId); if (!c) return;
        if (c.on) { if (c.on[date]) delete c.on[date]; else c.on[date] = 1; } else c.done = !c.done;
      });
    },
    move: function (id, occDate, to) { return change(function (s) { mut.move(s, id, occDate, to); }); },
    remove: function (id, occDate, scope) { return change(function (s) { mut.remove(s, id, occDate, scope); }); },
    save: function (id, occDate, f, scope, got) { return change(function (s) { var n = mut.save(s, id, occDate, f, scope); if (got) got.id = n; }); },
    /* change a few parts of one item right where it is shown. On a repeating item only this day changes, and the message offers all of them. */
    tweak: function (id, occDate, patch, msg) {
      var it = findItem(id), undo, got = {}; if (!it) return null;
      function f(all) { var x = findItem(id), o = shape(x, occDate, patch); if (x.repeat && !all) o.repeat = null; return o; }
      undo = act.save(id, occDate, f(false), it.repeat ? 'one' : 'all', got);
      if (!undo) return null;
      if (!it.repeat) { toast(msg || 'Saved', undo); return got.id; }
      toast((msg || 'Saved') + ', just this one', undo, ['All of them', function () { undo(); var u = act.save(id, occDate, f(true), 'all'); if (u) toast((msg || 'Saved') + ', all of them', u); }]);
      return got.id;
    },
    setWater: function (date, ml) { return change(function (s) { mut.water(s, date, ml); }); },
    addWater: function (ml) {
      var t = today(), id = S.uid(), before = waterOn(t);
      ui.pour = 'pour';
      S.change(function (s) { (s.water[t] = s.water[t] || []).push({ id: id, ml: ml }); });
      return before;
    },
    undoWater: function () {
      var t = today();
      ui.pour = 'drain';
      S.change(function (s) { if (s.water[t] && s.water[t].length) { s.water[t].pop(); if (!s.water[t].length) delete s.water[t]; } });
    },
    toggleHabit: function (id, date) {
      S.change(function (s) { var hb = byId(s.habits, id); if (!hb) return; if (hb.log[date]) delete hb.log[date]; else hb.log[date] = 1; });
    }
  };

  /* ---- toast. While a window is open the rest of the page cannot be pressed, so the toast moves into the window. ---- */
  function toastHome() { var t = $('toast'), d = $('sheet'), home = d.open ? d : document.body; if (t.parentNode !== home) home.appendChild(t); }
  function hideToast() { clearTimeout(toastTimer); $('toast').classList.remove('on'); }
  function toast(msg, undo, extra) {
    var t = $('toast');
    toastHome();
    t.replaceChildren(h('span', { text: msg }));
    if (extra) t.appendChild(h('button.link', { type: 'button', text: extra[0], onclick: function () { hideToast(); extra[1](); } }));
    if (undo) t.appendChild(h('button.link', { type: 'button', text: 'Undo', 'data-undo': true, onclick: function () { hideToast(); undo(); } }));
    t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, undo ? 8000 : 3600);
  }

  /* ---- shared rows ---- */
  function tick(o) {
    var it = o.item;
    return h('button.tick', {
      type: 'button', role: 'checkbox', 'aria-checked': String(!!o.done), 'aria-label': (o.done ? 'Mark not done: ' : 'Mark done: ') + it.title,
      'data-fk': 'tick-' + it.id + '-' + (o.date || ''), onclick: function (e) { e.stopPropagation(); act.toggle(it.id, o.date); }
    }, icon('check'));
  }
  /* a quiet sign that there is more inside: a note, and how many steps are ticked */
  function marks(o, open) {
    var it = o.item, n = (it.checks || []).length, dn = (it.checks || []).filter(function (c) { return stepOn(c, o.date); }).length;
    if (!it.note && !n) return null;
    return h('button.marks', { type: 'button', title: n ? dn + ' of ' + n + ' steps done' + (it.note ? ', and a note' : '') : 'Has a note', 'aria-label': (it.note ? 'Note' : '') + (it.note && n ? ' and ' : '') + (n ? 'steps, ' + dn + ' of ' + n + ' done' : '') + '. Open', 'data-fk': 'mk-' + it.id + '-' + (o.date || ''), onclick: function (e) { e.stopPropagation(); open(); } },
      it.note ? icon('note') : null, n ? h('span', { text: dn + '/' + n }) : null);
  }
  /* Press the name or the time to change it right there. The empty part of the row opens everything else. */
  function itemRow(o, opts) {
    opts = opts || {};
    var X = WP.app, it = o.item, id = it.id + '-' + (o.date || '');
    function open() { editItem(it.id, o.date, opts.back ? { back: opts.back } : null); }
    return h('li.item.planrow' + (o.done ? '.done' : '') + (opts.cls ? '.' + opts.cls : ''), { key: 'it-' + id, 'data-id': it.id, 'data-date': o.date || '' },
      tick(o), X.editTitle(o), it.repeat ? icon('repeat', 'rep') : null, marks(o, open),
      h('button.item-open', { type: 'button', 'data-fk': 'item-' + id, title: 'Open', 'aria-label': 'Open ' + it.title, onclick: open }, icon('more')),
      opts.extra || null,
      h('span.item-when', null, opts.meta || X.whenParts(o, { add: true })));
  }

  /* ---- sheets (item editor, day sheet). A sheet of the same kind is redrawn in place. ---- */
  function openSheet(label, build, kind) {
    var d = $('sheet'), old = d.querySelector('.sheet-box'), box = h('div.sheet-box');
    d.setAttribute('aria-label', label);
    sheetGuard = null; build(box);
    if (old && kind && d.open && d._kind === kind) { patch(old, Array.prototype.slice.call(box.childNodes)); return; }
    if (old) old.remove();
    d._kind = kind || null; d.insertBefore(box, d.firstChild);
    if (!d.open) d.showModal();
    toastHome();
  }
  function closeSheet() { liveSave(); keep('item', null); WP.app.commitEdit(); WP.app.closePop(); sheetRefresh = sheetGuard = null; var d = $('sheet'); if (d.open) d.close(); toastHome(); }
  /* pressing outside or Esc: a window with unsaved words asks first */
  function leaveSheet(then) { if (sheetGuard && sheetGuard()) return false; if (typeof then === 'function') then(); else closeSheet(); return true; }
  /* a window with boxes that are only kept when Save is pressed. o: { now() the words as they stand, save(), redraw(), leave() } */
  function askFirst(o) {
    var first = o.now();
    sheetGuard = function () {
      var foot = $('sheet').querySelector('.sheet-foot'); if (!foot || o.now() === first) return false;
      if (foot.querySelector('.keep')) return true;
      patch(foot, [h('span.ask-scope', { key: 'as', text: o.fresh ? 'Save this before you close?' : 'Save your changes?' }),
        h('button.btn.lit.keep', { type: 'button', key: 'ak', 'data-fk': 'ask-save', text: 'Save', onclick: o.save }),
        h('button.btn', { type: 'button', key: 'an', 'data-fk': 'ask-no', text: 'Don\u2019t save', onclick: function () { (o.leave || closeSheet)(); } }),
        h('button.btn.ghost', { type: 'button', key: 'ab', 'data-fk': 'ask-back', text: 'Keep editing', onclick: o.redraw })]);
      foot.scrollIntoView({ block: 'nearest' }); foot.querySelector('button').focus();
      return true;
    };
  }

  function timeValue(m) { return m == null ? '' : D.pad(Math.floor(m / 60)) + ':' + D.pad(m % 60); }
  function findLinks(t) { var out = [], m, re = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, u; while ((m = re.exec(t || ''))) { u = m[0].replace(/[.,;:!?)\]]+$/, ''); if (!/^https?:/i.test(u)) u = 'https://' + u; try { new URL(u); } catch (e) { continue; } if (out.indexOf(u) < 0) out.push(u); } return out.slice(0, 12); }
  /* the ways a thing can repeat, worded for the day it is on */
  function repChoices(date) {
    var p = D.parts(date), dim = D.daysInMonth(p.y, p.m), n = Math.ceil(p.d / 7), wd = D.dow(date);
    var out = [['none', 'Does not repeat', null], ['day', 'Every day', { freq: 'day' }], ['weekdays', 'Every weekday', { freq: 'week', days: [1, 2, 3, 4, 5] }], ['week', 'Every week', null],
      ['mdom', 'Every month on the ' + D.ordinal(p.d), { freq: 'month', dom: p.d }]];
    if (n <= 4) out.push(['mnth', 'Every month on the ' + D.NTH_NAMES[n - 1] + ' ' + D.DAY_NAMES[wd], { freq: 'month', nth: n, wd: wd }]);
    if (p.d + 7 > dim) out.push(['mlastwd', 'Every month on the last ' + D.DAY_NAMES[wd], { freq: 'month', nth: -1, wd: wd }]);
    if (p.d === dim) out.push(['mlast', 'Every month on the last day', { freq: 'month', dom: 'last' }]);
    out.push(['year', 'Every year', { freq: 'year' }]);
    return out;
  }
  function repeatKey(r, date) {
    if (!r) return 'none';
    if (r.every > 1 || r.until) return 'keep';
    if (r.freq === 'day') return 'day';
    if (r.freq === 'week') return (r.days || []).join() === '1,2,3,4,5' ? 'weekdays' : 'week';
    if (r.freq === 'year') return 'year';
    var p = D.parts(date), dim = D.daysInMonth(p.y, p.m);
    if (r.nth) return r.wd !== D.dow(date) ? 'keep' : r.nth < 0 ? (p.d + 7 > dim ? 'mlastwd' : 'keep') : r.nth === Math.ceil(p.d / 7) ? 'mnth' : 'keep';
    if (r.dom === 'last') return p.d === dim ? 'mlast' : 'keep';
    return (r.dom || p.d) === p.d ? 'mdom' : 'keep';
  }
  function editItem(id, occDate, opts) {
    var it = findItem(id); if (!it) return;
    opts = opts || {};
    var t = today(), date = it.repeat ? (occDate || it.date) : it.date, wasRepeat = !!it.repeat, repTouched = false;
    var done = function () { keep('item', null); if (opts.back) opts.back(); else closeSheet(); };
    sheetRefresh = null;
    openSheet('Edit', function (box) {
      var title = h('input.field.big', { type: 'text', value: it.title, 'aria-label': 'What it is', maxlength: 500, dir: 'auto', enterkeyhint: 'done' });
      var dateI = h('input.field', { type: 'date', value: date || '', 'aria-label': 'Day' });
      var endI = h('input.field', { type: 'date', value: it.end || '', 'aria-label': 'Last day, if it runs for several days' });
      var timeI = h('input.field', { type: 'time', value: timeValue(it.time), 'aria-label': 'Time' });
      var lens = [15, 30, 45, 60, 90, 120, 180]; if (it.dur && lens.indexOf(it.dur) < 0) lens.push(it.dur);
      var durI = h('select.field', { 'aria-label': 'How long' }, h('option', { value: '', text: 'No length' }), lens.sort(function (a, b) { return a - b; }).map(function (n) { return h('option', { value: n, text: D.fmtDur(n), selected: it.dur === n }); }));
      var days = it.repeat && it.repeat.freq === 'week' && it.repeat.days && it.repeat.days.length ? it.repeat.days.slice() : [D.dow(date || t)];
      var repI = h('select.field', { 'aria-label': 'Repeats' });
      var dayRow = h('div.daypick', { role: 'group', 'aria-label': 'Days of the week' });
      var endRow = h('div.form-row', null, h('label', { text: 'Until' }), h('div.form-cell.inline', null, endI, h('button.btn.small', { type: 'button', text: 'One day only', hidden: !endI.value, onclick: function () { endI.value = ''; this.hidden = true; endI.focus(); } })));
      endI.addEventListener('input', function () { endRow.querySelector('button').hidden = !endI.value; });
      function base() { return D.isDateStr(dateI.value) ? dateI.value : t; }
      function drawDays() {
        dayRow.hidden = repI.value !== 'week'; endRow.hidden = repI.value !== 'none';
        dayRow.replaceChildren.apply(dayRow, [0, 1, 2, 3, 4, 5, 6].map(function (k) {
          var d = (k + profile().weekStart) % 7;
          return h('button', { type: 'button', 'aria-pressed': String(days.indexOf(d) >= 0), 'aria-label': D.DAY_NAMES[d], text: D.DAY_SHORT[d], onclick: function () { var at = days.indexOf(d); if (at >= 0) { if (days.length > 1) days.splice(at, 1); } else days.push(d); repTouched = true; drawDays(); } });
        }));
      }
      /* the wording follows the day: "the 5th" becomes "the 12th" when the day is moved */
      function drawRep(want) {
        var list = repChoices(base()), has = false;
        repI.replaceChildren.apply(repI, list.map(function (o) { if (o[0] === want) has = true; return h('option', { value: o[0], text: o[1] }); })
          .concat(wasRepeat && repeatKey(it.repeat, date) === 'keep' ? [h('option', { value: 'keep', text: D.repeatText(it.repeat, it.date) })] : []));
        repI.value = has || want === 'keep' ? want : want.charAt(0) === 'm' ? 'mdom' : 'none';
        drawDays();
      }
      repI.addEventListener('change', function () { repTouched = true; drawDays(); });
      dateI.addEventListener('change', function () { drawRep(repI.value); });
      drawRep(repeatKey(it.repeat, date || t));
      var note = h('textarea.field', { rows: 2, placeholder: 'Note', 'aria-label': 'Note', dir: 'auto', maxlength: 4000, oninput: drawLinks }); note.value = it.note || '';
      /* web addresses in the note can be pressed */
      var links = h('div.links');
      function drawLinks() {
        note.style.height = 'auto'; if (note.scrollHeight) note.style.height = Math.min(note.scrollHeight + 2, 260) + 'px';
        var urls = findLinks(note.value); links.hidden = !urls.length;
        links.replaceChildren.apply(links, urls.map(function (u) { return h('a.linkout', { href: u, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), h('span', { text: u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') })); }));
      }
      /* small steps. Ticking one that is already saved counts at once; words wait for Save. */
      var was = opts.words, steps = was ? was.steps : (it.checks || []).map(function (c) { return { id: c.id, text: c.text, done: stepOn(c, date), saved: true }; });
      var stepList = h('ul.list.esteps'), stepIn = h('input.field', { type: 'text', placeholder: 'Add a step', 'aria-label': 'Add a step', maxlength: 300, dir: 'auto', enterkeyhint: 'done',
        onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing && this.value.trim()) { e.preventDefault(); addSteps(this.value); this.value = ''; } },
        onpaste: function (e) { var t = e.clipboardData && e.clipboardData.getData('text'); if (t && /\n/.test(t.trim())) { e.preventDefault(); addSteps(this.value + t); this.value = ''; } } });
      function addSteps(t) { t.split(/\n+/).forEach(function (x) { x = P.unlist(x); if (x && steps.length < 200) steps.push({ id: S.uid(), text: x.slice(0, 300), done: false }); }); drawSteps(); stepIn.scrollIntoView({ block: 'nearest' }); }
      function drawSteps() {
        patch(stepList, steps.map(function (c) {
          return h('li.item' + (c.done ? '.done' : ''), { key: 'es-' + c.id },
            h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(c.done), 'aria-label': c.text, 'data-fk': 'es-' + c.id, onclick: function () { c.done = !c.done; if (c.saved) act.toggleStep(id, c.id, date); drawSteps(); } }, icon('check')),
            h('input.steptext', { type: 'text', value: c.text, 'aria-label': 'Step', 'data-fk': 'et-' + c.id, maxlength: 300, dir: 'auto', enterkeyhint: 'done', oninput: function () { c.text = this.value; }, onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); stepIn.focus(); } } }),
            h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove step: ' + c.text, 'data-fk': 'ex-' + c.id, onclick: function () { steps.splice(steps.indexOf(c), 1); drawSteps(); } }, icon('x')));
        }));
        note_();
      }
      /* everything in this window as it stands, so a reload brings it back with the words still in it */
      function note_() {
        if (!sheetGuard) return;
        keep('item', same() === first ? null : { id: id, on: occDate || null, title: title.value, day: dateI.value, end: endI.value, time: timeI.value, dur: durI.value, rep: repI.value, touched: repTouched, days: days, note: note.value, steps: steps, step: stepIn.value });
      }
      drawSteps();
      var quick = h('div.quick', null, [['Today', t], ['Tomorrow', D.addDays(t, 1)], ['Next week', D.addDays(t, 7)], ['Later', '']].map(function (q) {
        return h('button.btn.small', { type: 'button', text: q[0], onclick: function () {
          var span = D.isDateStr(dateI.value) && D.isDateStr(endI.value) && endI.value > dateI.value ? D.diffDays(dateI.value, endI.value) : 0;
          dateI.value = q[1]; endI.value = q[1] && span ? D.addDays(q[1], span) : ''; drawRep(repI.value);
        } });
      }));
      var err = h('p.err', { role: 'alert' });
      var bar = h('div.sheet-actions');
      function read() {
        var m = /^(\d{2}):(\d{2})/.exec(timeI.value), f = { title: title.value.trim(), date: D.isDateStr(dateI.value) ? dateI.value : null, time: m ? +m[1] * 60 + (+m[2]) : null, dur: durI.value ? +durI.value : null, note: note.value.trim() }, r = repI.value, pickd, now = findItem(id) || it;
        f.checks = steps.filter(function (c) { return c.text.trim(); }).map(function (c) { var was = byId(now.checks || [], c.id), x = { id: c.id, text: c.text.trim(), done: c.done }; if (was && was.on) x.on = was.on; return x; });
        if (stepIn.value.trim()) f.checks.push({ id: 'typed', text: stepIn.value.trim(), done: false });
        if (f.time == null) f.dur = null;
        if (wasRepeat && (!repTouched || r === 'keep')) { f.repeat = JSON.parse(JSON.stringify(it.repeat)); f.sameRule = true; }
        else if (r === 'none') f.repeat = null;
        else if (r === 'week') f.repeat = { freq: 'week', days: days.slice().sort() };
        else { pickd = repChoices(base()).filter(function (o) { return o[0] === r; })[0]; f.repeat = pickd ? pickd[2] : null; }
        f.end = !f.repeat && f.date && D.isDateStr(endI.value) && endI.value > f.date ? endI.value : null;
        return f;
      }
      function same() { var f = read(); return JSON.stringify([f.title, f.date, f.end, f.time, f.dur, f.note, f.repeat, f.checks.map(function (c) { return [c.id, c.text]; })]); }
      function save(scope) {
        var f = read();
        f.checks.forEach(function (c) { if (c.id === 'typed') c.id = S.uid(); });
        if (!f.title) { err.textContent = 'Give it a name first.'; title.focus(); return; }
        if (f.repeat && !f.date) { err.textContent = 'A repeating item needs a day to start on.'; dateI.focus(); return; }
        if (!f.repeat && D.isDateStr(endI.value) && f.date && endI.value < f.date) { err.textContent = 'The last day is before the first day.'; endI.focus(); return; }
        if (scope === 'one') f.repeat = null;
        var undo = act.save(id, date, f, scope); done();
        if (undo) toast('Saved', undo);
      }
      function del(scope) { var undo = act.remove(id, date, scope); done(); toast('Deleted', undo); }
      function ask(verb, go) {
        bar.replaceChildren(h('span.ask-scope', { text: verb + ' just this one, or all of them?' }),
          h('button.btn', { type: 'button', text: 'Just this one', onclick: function () { go('one'); } }),
          h('button.btn', { type: 'button', text: 'All of them', onclick: function () { go('all'); } }),
          h('button.btn.ghost', { type: 'button', text: 'Back', onclick: normal }));
        bar.querySelector('button').focus();
      }
      function normal() {
        bar.replaceChildren(
          h('button.btn.ghost.danger', { type: 'button', onclick: function () { if (wasRepeat) ask('Delete', del); else del('all'); } }, icon('trash'), 'Delete'),
          h('span.grow'),
          h('button.btn.ghost', { type: 'button', text: 'Cancel', onclick: done }),
          h('button.btn.solid', { type: 'submit', text: 'Save' }));
      }
      function send() { if (wasRepeat) ask('Change', save); else save('all'); }
      normal();
      box.appendChild(h('form.editor', { oninput: note_, onclick: function () { setTimeout(note_, 0); }, onchange: function () { setTimeout(note_, 0); }, onsubmit: function (e) { e.preventDefault(); send(); } },
        title,
        h('div.form-row', null, h('label', { text: 'Day' }), h('div.form-cell', null, dateI, quick)),
        endRow,
        h('div.form-row', null, h('label', { text: 'Time' }), h('div.form-cell.inline', null, timeI, h('button.btn.small', { type: 'button', text: 'No time', onclick: function () { timeI.value = ''; } }), durI)),
        h('div.form-row', null, h('label', { text: 'Repeats' }), h('div.form-cell', null, repI, dayRow)),
        note, links, h('div.esteps-box', null, stepList, stepIn), err, bar));
      drawLinks();
      var first = same();
      if (was) {
        title.value = was.title; dateI.value = was.day; timeI.value = was.time; durI.value = was.dur; note.value = was.note; stepIn.value = was.step; days = was.days; repTouched = was.touched;
        drawRep(was.rep); endI.value = was.end; drawLinks();
      }
      sheetGuard = function () {
        if (!box.isConnected || same() === first) return false;
        if (bar.querySelector('.keep')) return true;
        bar.replaceChildren(h('span.ask-scope', { text: 'Save your changes?' }),
          h('button.btn.solid.keep', { type: 'button', text: 'Save', onclick: send }),
          h('button.btn', { type: 'button', text: 'Don\u2019t save', onclick: done }),
          h('button.btn.ghost', { type: 'button', text: 'Keep editing', onclick: function () { normal(); title.focus(); } }));
        bar.scrollIntoView({ block: 'nearest' }); bar.querySelector('button').focus();
        return true;
      };
      setTimeout(function () { drawLinks(); if (!WP.app.touched()) { title.focus(); if (!was) title.select(); } }, 30);
    });
  }

  var dayWords = {};   /* words typed for a day but not added yet are still there when it is opened again */
  function openDay(date) {
    var first = true, X = WP.app, rd = dayWords[date] = dayWords[date] || X.reader({ id: 'day', draft: 'day:' + date, date: function () { return date; }, names: true, focus: function () { var i = $('sheet').querySelector('[data-fk="day-add"]'); if (i) i.focus(); } });
    rd.o.redraw = function () { build(); };
    function back() { first = true; build(); }
    function build() {
      openSheet(D.label(date, today(), { long: true }), function (box) {
        var list = occurrences(date), t = today(), k = D.diffDays(t, date), name = D.dayName(date);
        box.appendChild(h('div.daysheet', null,
          h('div.head', null, h('h2', null, X.dayButton({ fk: 'day-pick', date: date, title: 'Go to another day', text: D.label(date, t, { long: true }) + (k >= 0 && k <= 1 ? ', ' + D.label(date, null, { plain: true }) : ''), pick: function (d) { if (d && d !== date) openDay(d); } }), name ? h('span.dim', { text: name }) : null),
            h('button.icon-btn', { type: 'button', 'aria-label': 'Close', 'data-fk': 'day-close', onclick: closeSheet }, icon('x'))),
          list.length ? h('ul.list', null, list.map(function (o) { return itemRow(o, { back: back }); })) : h('p.empty', { text: 'Nothing planned.' }),
          X.addForm(rd, { cls: 'inline-add', key: 'day-form', fk: 'day-add', placeholder: 'Add to this day', label: 'Add to this day', button: true })));
      }, 'day-' + date);
      if (first) { first = false; setTimeout(function () { if (!X.touched()) rd.o.focus(); }, 30); }
      sheetRefresh = build;
    }
    build();
  }

  /* ---- focus timer: counts from saved clock times, so sleep and reload cannot break it ---- */
  function fmtClock(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), hrs = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (hrs ? hrs + ':' + D.pad(m) : m) + ':' + D.pad(s % 60);
  }
  var focus = {
    state: function () {
      var a = S.get().focus.active; if (!a) return null;
      var el = (a.pausedAt || Date.now()) - a.start - a.paused;
      return { a: a, elapsed: Math.max(0, el), left: Math.max(0, a.length - el), paused: !!a.pausedAt, frac: Math.min(1, Math.max(0, el / a.length)) };
    },
    start: function (minutes, itemId) {
      minutes = Math.max(1, Math.min(600, Math.round(minutes) || 25));
      var it = itemId ? findItem(itemId) : null;
      armSound();
      S.change(function (s) { s.focus.active = { start: Date.now(), length: minutes * 60000, pausedAt: null, paused: 0, itemId: it ? it.id : null, label: it ? it.title : '' }; });
      focus.run();
    },
    pause: function () { S.change(function (s) { var a = s.focus.active; if (a && !a.pausedAt) a.pausedAt = Date.now(); }); },
    resume: function () { armSound(); S.change(function (s) { var a = s.focus.active; if (a && a.pausedAt) { a.paused += Date.now() - a.pausedAt; a.pausedAt = null; } }); focus.run(); },
    save: function (ms, endAt) {
      var mins = Math.round(ms / 60000), saved = false, id = S.uid();
      S.change(function (s) {
        var a = s.focus.active; if (!a) return;
        if (mins >= 1) { s.focus.sessions.push({ id: id, date: D.fromDate(new Date(endAt)), minutes: mins, label: a.label || '', at: endAt }); saved = true; }
        s.focus.active = null;
      });
      return saved ? { mins: mins, id: id } : null;
    },
    restore: function (was, sessionId) {
      return function () {
        S.change(function (s) {
          if (sessionId) s.focus.sessions = s.focus.sessions.filter(function (x) { return x.id !== sessionId; });
          if (!s.focus.active) s.focus.active = was;
        });
        focus.run();
      };
    },
    finish: function () {
      var st = focus.state(); if (!st) return;
      var now = Date.now(), was = JSON.parse(JSON.stringify(st.a)); if (!was.pausedAt) was.pausedAt = now;
      var got = focus.save(st.elapsed, now);
      toast(got ? got.mins + (got.mins === 1 ? ' minute' : ' minutes') + ' of focus saved' : 'Under a minute, so nothing was saved', focus.restore(was, got && got.id));
    },
    discard: function () {
      var st = focus.state(); if (!st) return;
      var was = JSON.parse(JSON.stringify(st.a)); if (!was.pausedAt) was.pausedAt = Date.now();
      S.change(function (s) { s.focus.active = null; });
      toast('Timer stopped, nothing saved', focus.restore(was, null));
    },
    check: function () {
      var st = focus.state();
      if (!st || st.paused || st.left > 0) return;
      var got = focus.save(st.a.length, st.a.start + st.a.paused + st.a.length);
      if (!got) return;
      toast('Focus time is up. ' + got.mins + ' minutes saved');
      chime(); notify('Focus time is up', got.mins + ' minutes saved');
    },
    run: function () {
      clearInterval(focusTimer); focusTimer = 0;
      var st = focus.state();
      if (!st) { document.title = 'Life OS 2027'; return; }
      focusTimer = setInterval(focus.beat, 500); focus.beat();
    },
    beat: function () {
      focus.check();
      var st = focus.state();
      if (!st) { clearInterval(focusTimer); focusTimer = 0; document.title = 'Life OS 2027'; return; }
      document.title = fmtClock(st.left) + (st.paused ? ' paused' : '') + ' \u00b7 Focus';
      var v = views[ui.view]; if (v && v.focusBeat) v.focusBeat(st);
    }
  };
  function focusTotals() {
    var t = today(), wk = D.startOfWeek(t, profile().weekStart), o = { today: 0, week: 0, all: 0 };
    S.get().focus.sessions.forEach(function (f) { o.all += f.minutes; if (f.date === t) o.today += f.minutes; if (f.date >= wk && f.date <= t) o.week += f.minutes; });
    return o;
  }
  function fmtMinutes(n) { return n < 60 ? n + ' min' : Math.floor(n / 60) + ' hr' + (n % 60 ? ' ' + (n % 60) + ' min' : ''); }
  function armSound() {
    if (!profile().sound) return;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { }
  }
  function chime() {
    if (!profile().sound || !audio) return;
    try {
      var t = audio.currentTime;
      [[523.25, 0], [783.99, 0.3]].forEach(function (n) {
        var o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]); g.gain.linearRampToValueAtTime(0.11, t + n[1] + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 1.8);
        o.connect(g); g.connect(audio.destination); o.start(t + n[1]); o.stop(t + n[1] + 1.9);
      });
    } catch (e) { }
  }

  /* ---- reminders: only while the planner is open ---- */
  function notify(title, body, tag) {
    if (!profile().reminders || !('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification(title, { body: body || '', tag: tag || undefined }); } catch (e) { }
  }
  function checkReminders() {
    if (!profile().reminders || !('Notification' in window) || Notification.permission !== 'granted') return;
    var t = today(), nm = nowMin(), seen = { date: t, keys: [] }, changed = false;
    try { var raw = JSON.parse(localStorage.getItem(((WP.store && WP.store.baseKey) || 'lifeOS.v1') + '.reminded') || 'null'); if (raw && raw.date === t && Array.isArray(raw.keys)) seen = raw; } catch (e) { }
    occurrences(t).forEach(function (o) {
      var it = o.item, key = it.id + '@' + it.time;
      if (o.done || timeOn(it, t) == null || nm < it.time || nm - it.time > 5 || seen.keys.indexOf(key) >= 0) return;
      seen.keys.push(key); changed = true;
      notify(it.title, D.fmtTime(it.time, profile().clock), key);
    });
    if (changed) try { localStorage.setItem(((WP.store && WP.store.baseKey) || 'lifeOS.v1') + '.reminded', JSON.stringify(seen)); } catch (e) { }
  }

  /* ---- files ---- */
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type })), a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function pickFile(accept, then) {
    var input = h('input', { type: 'file', accept: accept, hidden: true, onchange: function () {
      var f = input.files && input.files[0]; input.remove(); if (!f) return;
      if (f.size > 20e6) { toast('That file is too big to read.'); return; }
      var r = new FileReader(); r.onload = function () { then(String(r.result || ''), f.name); }; r.onerror = function () { toast('That file could not be read.'); }; r.readAsText(f);
    } });
    document.body.appendChild(input); input.click();
  }

  /* ---- drawing the current screen. Screens redraw in place (see patch), so this only has to put the
     cursor back in the rare case where the box itself had to go. ---- */
  function render() {
    var v = views[ui.view]; if (!v || !viewEl) return;
    var a = document.activeElement, fk = a && viewEl.contains(a) ? a.getAttribute('data-fk') : null;
    var sel = fk && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null, mainTop = $('main').scrollTop;
    v.render(viewEl);
    $('main').scrollTop = mainTop;
    if (fk && document.activeElement !== a) {
      var el = viewEl.querySelector('[data-fk="' + fk.replace(/["\\]/g, '\\$&') + '"]');
      if (el) {
        el.focus({ preventScroll: true });
        if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { }
      }
    }
    WP.glass.refresh();
  }
  function redraw() { render(); if (sheetRefresh && $('sheet').open) sheetRefresh(); WP.app.popRedraw(); }
  function enter() {
    if (WP.glass.calm.matches) return;
    var els = viewEl.querySelectorAll('.glass, .fadein'), i;
    for (i = 0; i < els.length && i < 14; i++) els[i].animate([{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: Math.min(i, 5) * 22, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' });
  }
  function go(view, opts) {
    if (!views[view]) return;
    var same = ui.view === view;
    WP.app.commitEdit(); WP.app.closePop();
    ui.view = view;
    if (view !== 'brain') document.body.classList.remove('brain-full');
    document.body.setAttribute('data-view', view);
    var lit = menuOf(view), few = menusOn().slice(0, FEW).some(function (m) { return m[0] === lit; }); drawTabs(); $('rail').querySelector('.rail-more').classList.toggle('on', !few);
    Array.prototype.forEach.call($('rail').querySelectorAll('button[data-view]'), function (b) { if (b.getAttribute('data-view') === lit) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (!same) { viewEl.replaceChildren(); viewEl.className = 'view view-' + view; $('main').scrollTop = 0; }
    render();
    if (!same && !(opts && opts.quiet)) enter();
    focus.beat();
  }
  function jumpToAsk() {
    if ($('sheet').open && !leaveSheet()) return;
    if (ui.view !== 'today' && ui.view !== 'training' && ui.view !== 'day') go('today', { quiet: true });
    var say = $('say'); if (say) { say.focus(); say.select(); }
  }
  function moreMenus() {
    openSheet('Menus', function (box) { box.appendChild(h('div.menulist', null, menusOn().slice(FEW).concat([['settings', 'Settings']]).map(function (m) { return h('button', { type: 'button', 'aria-current': menuOf(ui.view) === m[0] ? 'page' : null, onclick: function () { closeSheet(); go(firstOf(m[0])); } }, icon(m[0]), h('span', { text: m[1] })); }))); });
  }
  function buildRail() {
    var rail = $('rail');
    rail.replaceChildren(
      h('div.rail-main', null, menusOn().map(function (m, i) {
        return h('button' + (i >= FEW ? '.extra' : ''), { type: 'button', 'data-view': m[0], title: m[1] + ' (' + (i + 1) + ')', onclick: function () { go(firstOf(m[0])); } }, icon(m[0]), h('span', { text: m[1] }));
      }), h('button.rail-more', { type: 'button', 'aria-label': 'More menus', onclick: moreMenus }, icon('more'), h('span', { text: 'More' }))),
      h('button.rail-settings', { type: 'button', 'data-view': 'settings', title: 'Settings', onclick: function () { go('settings'); } }, icon('settings'), h('span', { text: 'Settings' })));
    if (window.parent && window.parent !== window) {
      rail.appendChild(h('button.rail-back', { type: 'button', title: 'Back to LevelUp Habits', 'aria-label': 'Back to LevelUp Habits', 'data-fk': 'lu-back', onclick: function () { if (WP.bridge && WP.bridge.close) WP.bridge.close(); } }, icon('left'), h('span', { text: 'LevelUp' })));
    }
  }
  function fit() {
    var w = window.innerWidth, hh = window.innerHeight, phone = w <= 760;
    document.documentElement.style.fontSize = (phone ? 15 : Math.max(11.5, Math.min(w / 96, hh / 53, 20))) + 'px';
    document.documentElement.classList.toggle('phone', phone);
    WP.glass.refresh();
  }
  /* what was saved could not be read: say so, hand over the copy, and say how it comes back */
  function saveCopy() { download('life-os-damaged-copy.json', S.damaged() || '', 'application/json'); }
  function damaged() {
    return [h('b', { key: 'a', text: 'Your saved planner was damaged and could not be opened. ' }), h('span', { key: 'b', text: 'A copy was kept, and this one starts empty. You can load a backup in Settings, and the copy stays there too. It is plain text, so it can be repaired and loaded the same way. ' }),
      h('button.btn.small', { type: 'button', key: 'c', 'data-fk': 'dmg', text: 'Download the copy', onclick: saveCopy })];
  }
  function showNotice() {
    var st = S.status, n = $('notice'), msg = '';
    if (st.problem === 'blocked') msg = 'This browser is blocking saved data, so the planner forgets everything when this tab closes.';
    else if (st.problem === 'full') msg = 'Storage is full, so your latest changes are not saved. Download a backup in Settings.';
    n.hidden = !msg; n.replaceChildren(msg);
  }

  /* Single keys only switch menus when nobody is typing: not in a box, and not in the moment after. */
  var typedAt = 0;
  function isBox(t) { return !!(t && t.matches && t.matches('input, textarea, select, [contenteditable]')); }
  function noteTyping(e) {
    if (!isBox(e.target)) return;
    if (e.type === 'input' || (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey)) typedAt = Date.now();
    else if (e.key === 'Escape') typedAt = 0;
  }
  function keys(e) {
    var t = e.target, typing = isBox(t);
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (!$('app').hidden) jumpToAsk(); return; }
    /* the same as pressing the Undo that is showing */
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && !typing) { var u = document.querySelector('.toast.on [data-undo]') || document.querySelector('#note [data-undo]'); if (u) { e.preventDefault(); u.click(); } return; }
    if (e.key === 'Escape') {
      if (WP.app.closePop(true)) { e.preventDefault(); return; }
      hideToast();
      var v = views[ui.view]; if (!$('sheet').open && v && v.escape) v.escape(t);
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || $('sheet').open || $('app').hidden || Date.now() - typedAt < 1200) return;
    if (e.key >= '1' && e.key <= String(menusOn().length)) { go(firstOf(menusOn()[+e.key - 1][0]), { quiet: true }); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); jumpToAsk(); }
    else if (e.key === '/') { e.preventDefault(); go('week', { quiet: true }); var q = $('search'); if (q) q.focus(); }
  }

  function start() {
    viewEl = $('view');
    WP.glass.photo();
    buildRail(); fit(); if (WP.app.sparks) WP.app.sparks();
    window.addEventListener('resize', function () { fit(); var v = views[ui.view]; if (v && v.resize) v.resize(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { WP.glass.refresh(); var v = views[ui.view]; if (v && v.resize) v.resize(); });
    document.addEventListener('keydown', noteTyping, true); document.addEventListener('input', noteTyping, true);
    document.addEventListener('keydown', keys);
    var outside = false;
    /* on the window, so it looks before the same press closes an open picker: that press must not also close the window behind it */
    window.addEventListener('pointerdown', function (e) { outside = e.target === $('sheet') && !WP.app.popOpen() && !WP.app.editing(); }, true);
    /* pressing an empty part of a panel starts typing in it */
    var wasTyping = false;
    document.addEventListener('pointerdown', function (e) { var a = document.activeElement; wasTyping = e.pointerType === 'touch' && !!a && /^(INPUT|TEXTAREA)$/.test(a.nodeName); }, true);
    document.addEventListener('click', function (e) {
      var p = e.target.closest && e.target.closest('[data-type]'), i, sel = window.getSelection();
      if (!p || e.defaultPrevented || wasTyping || WP.app.editing() || WP.app.popOpen() || (sel && !sel.isCollapsed) || e.target.closest('button, input, textarea, select, a, label, li, .ed, .dial')) return;
      i = p.querySelector(p.getAttribute('data-type')); if (i) i.focus();
    });
    $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet') && outside) leaveSheet(); });
    $('sheet').addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); /* or the page would hide the Undo this may just have shown */ if (!WP.app.closePop(true)) leaveSheet(); });
    $('sheet').addEventListener('cancel', function (e) { e.preventDefault(); if (!WP.app.closePop(true)) leaveSheet(); });
    $('sheet').addEventListener('close', function () { if (this.open) return; /* another window opened in the same moment */ sheetRefresh = sheetGuard = null; toastHome(); });
    S.on(function (why) {
      showNotice();
      if (why === 'status') return;
      if (!$('welcome').hidden) { if (why === 'remote' && S.get().profile.setup) { keep('setup', null); begin(); } return; }   /* set up, or put back, in another tab */
      if (why === 'remote' && !S.get().profile.setup && !S.get().items.length && !(window.parent && window.parent !== window)) { location.reload(); return; }
      redraw();
      if (!!S.get().focus.active !== !!focusTimer) focus.run();
    });
    lastDay = today();
    setInterval(function () {
      if (!newDay()) { var v = views[ui.view]; if (v && v.minute && !$('app').hidden) v.minute(); }
      checkReminders();
    }, 15000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { focus.beat(); newDay(); } });
    showNotice();
    var s = S.get();
    if (!(window.parent && window.parent !== window) && !s.profile.setup && !s.items.length && !s.goals.length && !s.habits.length) WP.welcome();
    else begin();
  }
  /* midnight passed: each screen may first say what it wants to hold on to (the journal keeps the entry being written) */
  function newDay() {
    var t = today(), was = lastDay;
    if (t === was) return false;
    lastDay = t;
    Object.keys(views).forEach(function (k) { if (views[k].dayChange) views[k].dayChange(was, t); });
    if (!$('app').hidden) render();
    return true;
  }
  function begin() {
    $('welcome').hidden = true; $('welcome').replaceChildren(); $('app').hidden = false;
    go(ui.view); focus.run(); fit();
    var open = kept('item'); if (open && findItem(open.id)) editItem(open.id, open.on, { words: open }); else keep('item', null);
  }

  WP.app = {
    onSheet: function (fn) { sheetRefresh = fn; }, guardSheet: function (fn) { sheetGuard = fn; }, askFirst: askFirst, leaveSheet: function () { leaveSheet(); }, leaveTo: leaveSheet, rail: function () { buildRail(); go(ui.view, { quiet: true }); }, menuOf: menuOf,
    kinds: {}, snapIcons: ICONS,
    damaged: damaged, saveCopy: saveCopy, keep: keep, kept: kept, keptAll: function () { return words; }, forget: forget, liveBox: liveBox,
    start: start, begin: begin, go: go, render: render, ui: ui, views: views, h: h, fill: fill, patch: patch, change: change, icon: icon, $: $, act: act, toast: toast, hideToast: hideToast,
    timeOn: timeOn, newDay: newDay, redraw: redraw, marks: marks, stepOn: stepOn, readingMl: readingMl, waterShown: waterShown, inUnit: inUnit, num: num,
    today: today, nowMin: nowMin, profile: profile, planYear: planYear, menus: MENUS, findItem: findItem, byId: byId, occurrences: occurrences, laterItems: laterItems, overdue: overdue,
    whenText: whenText, waterOn: waterOn, glassMl: glassMl, waterSizes: waterSizes, fmtWater: fmtWater, finishedMap: finishedMap, tick: tick, itemRow: itemRow,
    editItem: editItem, openDay: openDay, openSheet: openSheet, closeSheet: closeSheet,
    focus: focus, focusTotals: focusTotals, fmtClock: fmtClock, fmtMinutes: fmtMinutes, armSound: armSound, chime: chime, notify: notify, download: download, pickFile: pickFile, jumpToAsk: jumpToAsk, fit: fit
  };
})();

