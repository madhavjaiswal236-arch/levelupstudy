
/* Putting things in and fixing them right where they are shown: the quick day and time pickers,
   click to edit, and the one reader behind every box you can type a plan into. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, P = WP.parse, C = WP.change, T = WP.train, F = WP.fuel, K = WP.kit, $ = A.$;
  var byTouch = false;
  document.addEventListener('pointerdown', function (e) { byTouch = e.pointerType === 'touch'; }, true);
  /* the same thing can be on the screen and in the window over it: the one in the window is meant */
  function find(fk) {
    var q = '[data-fk="' + fk.replace(/["\\]/g, '\\$&') + '"]', d = $('sheet');
    return d.open ? d.querySelector(q) : document.querySelector(q);
  }
  function hold(e) { e.preventDefault(); }   /* keeps the cursor in the box being typed in */
  function fmt(min) { return D.fmtTime(min, A.profile().clock); }

  /* ================= quick pickers: a small window next to the thing that was pressed ================= */
  var pop = null;
  function closePop(back) {
    var p = pop; if (!p) return false;
    pop = null; p.el.remove();
    document.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('resize', place); document.removeEventListener('scroll', place, true);
    if (back === true && p.back) p.back();
    return true;
  }
  function outside(e) {
    if (!pop || pop.el.contains(e.target)) return;
    var a = anchorNow(), mine = a && a.closest('form, .readings'), on = e.target.closest && e.target.closest('form, .readings'); if (a && a.contains(e.target)) return;
    closePop();
    if (byTouch && !(mine && on)) swallow = e.timeStamp;
  }
  /* a tap that only puts a picker away does not also press whatever is under it */
  var swallow = 0;
  document.addEventListener('click', function (e) { var s = swallow; swallow = 0; if (s && e.timeStamp - s < 700) { e.preventDefault(); e.stopPropagation(); } }, true);
  function anchorNow() {
    var a = pop.anchor; if (a.isConnected) return a;
    var fk = a.getAttribute('data-fk'); return fk ? find(fk) : null;
  }
  function place() {
    if (!pop) return;
    var a = anchorNow(); if (!a) { closePop(); return; }
    var r = a.getBoundingClientRect(), el = pop.el, w = el.offsetWidth, hh = el.offsetHeight, vv = window.visualViewport, W = window.innerWidth, H = vv ? vv.height + vv.offsetTop : window.innerHeight;
    var top = r.bottom + 7; if (top + hh > H - 8) top = r.top - hh - 7 >= 8 ? r.top - hh - 7 : Math.max(8, H - hh - 8);
    el.style.left = Math.round(Math.max(8, Math.min(r.left - 6, W - w - 8))) + 'px'; el.style.top = Math.round(top) + 'px';
  }
  function openPop(anchor, label, o) {
    var d = $('sheet'), el;
    closePop();
    el = h('div.pop', { role: 'dialog', 'aria-label': label, onmousedown: function (e) { if (!e.target.closest('input, select, textarea, label')) hold(e); }, onkeydown: function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); }
      else if (e.key === 'Tab') { var b = Array.prototype.slice.call(el.querySelectorAll('button:not(:disabled), input, select')), at = b.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1); e.preventDefault(); (b[at] || b[e.shiftKey ? b.length - 1 : 0]).focus(); }
    } });
    (d.open ? d : document.body).appendChild(el);
    pop = { el: el, anchor: anchor, back: o.back || function () { var a = anchor.isConnected ? anchor : null; if (a) a.focus({ preventScroll: true }); } };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', place); document.addEventListener('scroll', place, true);
    return el;
  }
  /* a small window with anything in it. build() gives what is inside and runs again whenever the planner is redrawn. */
  function panel(anchor, label, build) {
    var same = pop && pop.draw && anchorNow() === anchor && pop.label === label, el, first; if (same) { closePop(); return; }
    el = openPop(anchor, label, {}); el.classList.add('pop-form'); pop.label = label;
    pop.draw = function () { if (pop && pop.el === el) { A.patch(el, build()); place(); } };
    pop.draw(); first = el.querySelector('[data-first]') || el.querySelector('button, input'); if (first && !(byTouch && first.nodeName === 'INPUT')) first.focus({ preventScroll: true });
  }
  function arrows(e, list, cols) {
    var by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key], at = list.indexOf(document.activeElement);
    if (!by || at < 0) return;
    e.preventDefault(); if (list[at + by]) list[at + by].focus();
  }
  /* o: { date, max, later, once, keys, back, pick(date or null, how) } */
  function pickDay(anchor, o) {
    var t = A.today(), shown = D.startOfMonth(o.date || t), el = openPop(anchor, 'Pick a day', o);
    function take(d, how) { closePop(); o.pick(d, how); if (o.keys && o.back) o.back(); else if (!byTouch && o.back) o.back(); }
    function draw(focus) {
      var ws = A.profile().weekStart, p = D.parts(shown), first = D.startOfWeek(shown, ws), cells = [], heads = [], i;
      for (i = 0; i < 7; i++) heads.push(h('span', { text: D.DAY_SHORT[(i + ws) % 7].slice(0, 2), 'aria-hidden': true }));
      for (i = 0; i < 42; i++) (function (d) {
        cells.push(h('button' + (d === t ? '.now' : '') + (D.parts(d).m !== p.m ? '.out' : ''), { type: 'button', 'data-d': d, text: D.parts(d).d, disabled: !!(o.max && d > o.max), 'aria-pressed': String(d === o.date), 'aria-label': D.label(d, t, { long: true }), onclick: function () { take(d); } }));
      })(D.addDays(first, i));
      function turn(n) { shown = D.addMonths(shown, n); draw(); }
      A.patch(el, h('div.pop-head', null,
        h('button.icon-btn.small', { type: 'button', 'aria-label': 'Month before', onclick: function () { turn(-1); } }, icon('left')),
        h('b', { text: D.MONTH_NAMES[p.m - 1] + ' ' + p.y }),
        h('button.icon-btn.small', { type: 'button', 'aria-label': 'Next month', disabled: !!(o.max && D.addMonths(shown, 1) > o.max), onclick: function () { turn(1); } }, icon('right'))),
        h('div.pop-days', { onkeydown: function (e) {
          var on = document.activeElement.getAttribute('data-d'), by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], to;
          if (!on || (!by && e.key !== 'PageUp' && e.key !== 'PageDown')) return;
          e.preventDefault(); to = by ? D.addDays(on, by) : D.addMonths(on, e.key === 'PageUp' ? -1 : 1);
          if (o.max && to > o.max) return;
          shown = D.startOfMonth(to); draw(to);
        } }, heads, cells),
        o.max ? null : h('div.pop-foot', null,
          h('button.btn.small', { type: 'button', text: 'Today', onclick: function () { take(t); } }), h('button.btn.small', { type: 'button', text: 'Tomorrow', onclick: function () { take(D.addDays(t, 1)); } }),
          o.later ? h('button.btn.small', { type: 'button', text: 'Later', onclick: function () { take(null); } }) : null,
          o.once ? h('button.btn.small', { type: 'button', text: 'Just once', onclick: function () { take(o.date, 'once'); } }) : null));
      if (focus) { var b = el.querySelector('[data-d="' + focus + '"]'); if (b) b.focus(); }
    }
    draw(); place();
    if (o.keys) { var b = el.querySelector('[data-d="' + (o.date || t) + '"]'); if (b) b.focus(); }
  }
  /* o: { time, none, keys, back, pick(minutes or null) }. Stays open after an hour so the minutes can follow. */
  function pickTime(anchor, o) {
    var cur = o.time, el = openPop(anchor, 'Pick a time', o), h24 = A.profile().clock === 24;
    function take(v, e) {
      cur = v; o.pick(v);
      if (v == null || (e && e.detail === 0)) { closePop(true); return; }
      if (pop) { draw(); place(); }
    }
    function hours(from, n) {
      var out = [], i;
      for (i = 0; i < n; i++) (function (hr) {
        out.push(h('button', { type: 'button', text: h24 ? D.pad(hr) : (hr + 11) % 12 + 1, 'data-hr': hr, 'aria-label': fmt(hr * 60), 'aria-pressed': String(cur != null && Math.floor(cur / 60) === hr), onclick: function (e) { take(hr * 60 + (cur == null ? 0 : cur % 60), e); } }));
      })(from + i);
      return out;
    }
    function draw() {
      A.patch(el, h('div.pop-hours' + (h24 ? '.h24' : ''), { onkeydown: function (e) { arrows(e, Array.prototype.slice.call(el.querySelectorAll('[data-hr]')), 6); } },
        h24 ? hours(0, 24) : [h('i', { text: 'AM' }), hours(0, 12), h('i', { text: 'PM' }), hours(12, 12)]),
        h('div.pop-foot', null, [0, 15, 30, 45].map(function (m) {
          return h('button.btn.small', { type: 'button', text: ':' + D.pad(m), disabled: cur == null, 'aria-pressed': String(cur != null && cur % 60 === m), onclick: function (e) { take(Math.floor(cur / 60) * 60 + m, e); } });
        }), o.none ? h('button.btn.small.ghost', { type: 'button', text: 'No time', onclick: function (e) { take(null, e); } }) : null));
    }
    draw(); place();
    if (o.keys) { var b = el.querySelector('[data-hr="' + (cur == null ? 9 : Math.floor(cur / 60)) + '"]'); if (b) b.focus(); }
  }

  /* ================= click to edit =================
     A thing on screen is a button that looks like plain text. Pressing it puts a box of the same size on top,
     so nothing moves. Enter or pressing anywhere else saves, Esc puts it back. The words being typed are kept
     here and not only in the box, so a redraw can never lose them. */
  var ed = null;
  function edInput() { return ed ? find('edi-' + ed.key) : null; }
  function edButton(key) { return find('ed-' + key); }
  function openEdit(o, e) {
    if (ed && ed.key === o.key) return;
    commit('leave');
    ed = { key: o.key, text: String(o.value), from: String(o.value), o: o, picked: undefined };
    A.hideToast(); A.redraw();
    var i = edInput(); if (!i) { ed = null; return; }
    i.focus({ preventScroll: !byTouch }); i.select();
    if (o.kind === 'time') pickTime(i, { time: o.time, none: o.none !== false, back: function () { var x = edInput(); if (x) x.focus(); }, pick: function (v) {
      var x = edInput(); if (!ed || !x) return;
      ed.picked = v; ed.text = v == null ? '' : fmt(v); x.value = ed.text;
    } });
  }
  /* how: 'enter' keeps the box open when the text cannot be used, 'leave' puts the old text back */
  function commit(how) {
    var e = ed, bad, txt; if (!e) return;
    ed = null; closePop();
    txt = e.text.replace(/\s+/g, ' ').trim();
    if (txt === e.from.trim() && e.picked === undefined) { A.redraw(); return; }
    bad = e.o.save(txt, e.picked);
    if (typeof bad === 'string') {
      if (how === 'enter') { ed = e; A.redraw(); var i = edInput(); if (i) { i.focus(); i.select(); } } else A.redraw();
      A.toast(bad); return;
    }
    A.redraw();
  }
  function cancel() { if (!ed) return; ed = null; closePop(); A.redraw(); }
  /* o: { key, text (shown), show (nodes shown instead), value (what the box starts with), label, cls, kind: 'num'|'time', wrap, off(), save(text) }
     save returns a sentence when the text cannot be used. */
  function edit(o) {
    var on = ed && ed.key === o.key, box = null;
    if (on) {
      ed.o = o;
      box = h(o.wrap ? 'textarea.ed-i' : 'input.ed-i', { type: o.wrap ? null : 'text', rows: o.wrap ? 1 : null, value: ed.text, 'aria-label': o.label, 'data-fk': 'edi-' + o.key, 'data-draft': true, maxlength: o.max || 500, dir: 'auto', autocomplete: 'off', enterkeyhint: 'done',
        inputmode: o.kind ? (o.kind === 'time' ? 'numeric' : 'decimal') : null, spellcheck: o.kind ? 'false' : null,
        oninput: function () { if (!ed) return; ed.text = this.value; ed.picked = undefined; if (ed.o.kind === 'time') closePop(); },
        onkeydown: function (e) {
          var key = o.key;
          if (e.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit('enter'); if (!ed) { var b = edButton(key); if (b) b.focus({ preventScroll: true }); } }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); var c = edButton(key); if (c) c.focus({ preventScroll: true }); }
          else e.stopPropagation();
        },
        onblur: function () { if (ed && ed.key === o.key) commit('leave'); } });
    }
    return h('span.ed' + (o.cls ? '.' + o.cls.split(' ').join('.') : '') + (on ? '.on' : '') + (o.kind ? '.k' + o.kind : ''), { key: 'ed-' + o.key },
      h('button.ed-b', { type: 'button', 'data-fk': 'ed-' + o.key, title: o.title || 'Change', 'aria-label': o.label + (o.text ? ', ' + o.text : '') + '. Change', tabindex: on ? -1 : null, dir: 'auto',
        onclick: function (e) { e.stopPropagation(); if (o.off && o.off()) return; openEdit(o, e); } }, o.show || o.text), box);
  }
  window.addEventListener('pagehide', function () { commit('leave'); });

  /* a typed hour with no am or pm stays in the half of the day the thing was in */
  function readTime(text, was) {
    var d, am, pm;
    if (!text) return { time: null };
    d = C.dest(text, { now: new Date() });
    if (!d || !d.saidTime) return null;
    if (!d.assumed) return { time: d.time, dur: d.dur, date: d.saidDate ? d.date : undefined };
    am = d.time % 720; pm = am + 720;
    return { time: A.profile().clock === 24 ? (/^\D*12/.test(text) ? pm : am) : was != null ? (Math.abs(am - was) <= Math.abs(pm - was) ? am : pm) : am >= 420 ? am : pm, dur: d.dur, date: d.saidDate ? d.date : undefined };
  }
  function keyFor(kind, o) { return kind + '-' + o.item.id + '-' + (o.date || ''); }
  function editTitle(o, x) {
    var it = o.item; x = x || {};
    return edit({ key: keyFor('t', o), text: it.title, value: it.title, label: 'Name', cls: 'fill ' + (x.cls || 'item-title'), wrap: x.wrap, show: x.wrap ? h('span.clamp', { text: it.title, dir: 'auto' }) : null, off: x.off, title: x.title || 'Rename', save: function (v) {
      if (!v) return 'It needs a name.';
      A.act.tweak(it.id, o.date, { title: v }, 'Renamed');
    } });
  }
  function saveTime(o, txt, picked) {
    var it = o.item, r = picked !== undefined ? { time: picked } : readTime(txt, it.time), p;
    if (!r) return 'Type a time, like 7:30 or 7 pm.';
    p = { time: r.time };
    if (r.time == null && it.part) p.noPart = true;
    if (r.dur) p.dur = r.dur;
    if (r.date) p.date = r.date;
    A.act.tweak(it.id, o.date, p, r.time == null ? 'Time removed' : 'Now at ' + fmt(r.time) + (r.date ? ', ' + near(r.date) : ''));
  }
  function editTime(o, x) {
    var it = o.item, tm = A.timeOn(it, o.date); x = x || {};
    return edit({ key: keyFor('w', o), text: x.text || (tm != null ? fmt(tm) : it.part ? it.part.charAt(0).toUpperCase() + it.part.slice(1) : 'Add time'), value: tm != null ? fmt(tm) : '', time: tm, label: 'Time', kind: 'time', max: 24, cls: 'etime' + (tm == null && !it.part ? ' quiet' : ''), off: x.off,
      title: tm != null ? 'Change the time' : 'Add a time', save: function (v, picked) { return saveTime(o, v, picked); } });
  }
  function editLength(o, x) {
    var it = o.item;
    return edit({ key: keyFor('l', o), text: D.fmtDur(it.dur), value: D.fmtDur(it.dur), label: 'How long', kind: 'num', max: 16, cls: 'elen', off: x && x.off, title: 'Change how long it takes', save: function (v) {
      var n = v ? P.length(v) : 0; if (n == null) return 'Type a length, like 45 or 1h30.';
      A.act.tweak(it.id, o.date, { dur: n || null }, n ? 'Now ' + D.fmtDur(n) : 'Length removed');
    } });
  }
  /* the right end of a row: time, length and which day of a longer thing it is. Each part can be pressed. */
  function whenParts(o, x) {
    var it = o.item, tm = A.timeOn(it, o.date), n = D.spanDays(it), inside = n > 1 && o.date && o.date !== it.date, out = []; x = x || {};
    if (tm != null || (it.part && !inside)) out.push(editTime(o, x));
    else if (!inside && o.date && x.add) out.push(editTime(o, x));
    if (x.len !== false && tm != null && it.dur) out.push(h('span.howlong', { key: 'len' }, h('span.dim.dot', { text: ' \u00b7 ' }), editLength(o, x)));
    if (n > 1) out.push(h('span.dim', { text: (out.length ? ' \u00b7 ' : '') + (o.date ? 'Day ' + (D.diffDays(it.date, o.date) + 1) + ' of ' + n : 'to ' + D.label(it.end, null, { plain: true })) }));
    return out;
  }
  /* a day written on screen that can be pressed to pick another one */
  function dayButton(o) {
    return h('button.ed-b.dayb', { type: 'button', 'data-fk': o.fk, title: o.title || 'Change the day', 'aria-label': (o.label || 'Day') + ', ' + o.text + '. Change', onclick: function (e) {
      e.stopPropagation(); if (pop) { closePop(); return; }
      pickDay(this, { date: o.date, max: o.max, later: o.later, keys: e.detail === 0, pick: o.pick });
    } }, o.show || o.text);
  }

  /* ================= the reader =================
     One per box. It keeps the words, reads them, and remembers what was corrected with a tap.
     o: { date(), time(), later, commands, names, redraw(), focus() } */
  function near(date) { var l = D.label(date, A.today()); return /^(Today|Tomorrow|Yesterday)$/.test(l) ? l.toLowerCase() : l; }
  function placeText(date, time, part) { return (date ? near(date) : 'Later') + (time != null ? ', ' + fmt(time) : part ? ', ' + part : ''); }
  function reader(o) {
    var kept = o.draft && A.kept(o.draft), rd = { text: (kept && kept.t) || '' }, over = {}, hinted = false;
    /* what is typed but not added yet comes back after a reload */
    rd.keep = function () { if (o.draft) A.keep(o.draft, rd.text.trim() ? { t: rd.text, d: o.date ? o.date() : null, m: o.time ? o.time() : null } : null); };
    function fixFor(k, seg, all) {
      var v = over[k], key;
      if (v && seg && (v.text.indexOf(seg) === 0 || seg.indexOf(v.text) === 0)) return v;
      /* something was typed in front of it: the same words further on keep their correction */
      if (all.filter(function (x) { return x.text === seg; }).length === 1) for (key in over) if (over[key].text === seg) return over[key];
      return null;
    }
    function setFix(x, parts) {
      var v = over[x._k] || x._fix || {}, n = {}, k;
      for (k in v) n[k] = v[k];
      for (k in parts) n[k] = parts[k];
      n.text = x.text;
      if ('pick' in parts || parts.plain) { delete n.date; delete n.time; }
      if ('swap' in parts) delete n.date;
      over[x._k] = n; o.redraw();
    }
    function toDay(x, d, how) {
      if (how === 'once') { x.repeat = null; x.asHabit = false; x.habitable = false; }
      if (x.repeat) { if (d) { x.repeat = D.shiftRule(x.repeat, x.date, d); x.date = d; } else { x.repeat = null; x.date = null; x.asHabit = false; } return; }
      if (x.end) { if (d) x.end = D.addDays(x.end, D.diffDays(x.date, d)); else delete x.end; }
      x.date = d;
    }
    function item(x, v) {
      /* two hours in a name, a number that may be an hour: the other way to read it is a tap away */
      if (v && v.name && x.asName) { x.title = x.asName; x.time = x.dur = x.alt = null; x.assumed = x.said.time = false; x.asName = null; }
      if (v && v.maybe && x.maybe) { x.title = x.maybe.title; x.time = x.maybe.time; x.dur = x.maybe.dur; x.date = x.maybe.date; x.said.time = x.fixedTime = true; x.maybe = null; }
      if (o.later && !x.said.date && !x.said.time && !x.repeat && !x.end && !x.part) x.date = null;
      if (!o.commands && x.asHabit) { x.asHabit = false; x.habitable = false; }
      if (!v) return;
      if (v.date && x.month) { x.title = x.short; x.month = null; }
      if ('date' in v || v.how) x.orDay = null;
      if (v.habit != null && x.habitable) x.asHabit = v.habit;
      if (x.other && v.swap) { x.date = x.other.date; if (x.other.repeat) { x.first = x.repeat; x.repeat = x.other.repeat; } x.swapped = true; x.night = null; }
      if ('date' in v || 'time' in v) { x.night = null; x.other = null; }
      if ('date' in v) { toDay(x, v.date, v.how); x.fixedDay = true; }
      if ('time' in v) { x.time = v.time; x.part = null; x.assumed = false; x.fixedTime = true; if (v.time == null) x.dur = null; }
    }
    rd.read = function () {
      if (!rd.text.trim()) { over = {}; return []; }
      var now = new Date(), t = A.today(), s = S.get(), opt = { now: now, defaultDate: (o.date && o.date()) || t, defaultTime: o.time ? o.time() : null }, out = [];
      var units = { w: s.workout, unit: s.profile.weight, dist: s.profile.dist }, kit = { now: now, supps: s.supps, books: s.books, people: s.people, units: units }, raw = o.commands ? P.joinDay(rd.text) : rd.text, cuts, whole = o.commands && !(over.sets && over.sets.plain) ? K.sets(raw, kit) : null;
      if (whole) { whole.text = raw; whole._k = 'sets'; whole._fix = over.sets && fixFor('sets', raw, [whole]); return days([whole]); }
      function claim(p) { return K.claim(p, kit); }
      /* the day each thing belongs to: the words, a day said for several things at once, and last what was picked with a tap */
      function days(l) { if (o.commands) C.spread(l, raw, t); l.forEach(function (x) { var v = x._fix; if (x.kind !== 'item' && x.kind !== 'change' && x.on && v && v.date) x.on = v.date; }); return l; }
      function asWorkout(x) { var v = x._fix; x.wkname = x.kind === 'item' && x.date && x.date >= t && !(x.repeat && x.repeat.freq !== 'week') ? F.dayName(x.title, s.workout.plans) : null; if (x.wkname && !(v && v.note)) { x.wk = x.wkname; if (x.repeat) { x.asHabit = false; x.habitable = false; } } return x; }
      /* sets, food, body weight and plans can all stand in one sentence */
      cuts = o.commands && !(over.sets && over.sets.plain) ? F.cut(raw, claim) : [];
      if (cuts.some(function (c) { return c.got; })) {
        cuts.forEach(function (c, i) {
          var k = 'c' + i, v = c.got && fixFor(k, c.text, cuts), g = c.got;
          if (g && !(v && v.plain)) { g._k = k; g._fix = v; g.text = c.text; out.push(g); return; }
          C.understand(c.text, { now: now, defaultDate: opt.defaultDate, items: s.items, habits: s.habits }).forEach(function (x, j) { x._top = g ? k : null; x.wasSets = !!g; x._k = k + '.' + j; place_(x, x._k, fixFor(x._k, x.text, [x])); });
        });
        return days(out);
      }
      var list = o.commands ? C.understand(raw, { now: now, defaultDate: opt.defaultDate, items: s.items, habits: s.habits, first: over.sets && over.sets.plain ? null : function (p) { var g = K.sets(p, kit); if (g) g.text = p; return g; } }) : P.parse(rd.text, opt);
      list.forEach(function (x, i) { place_(x, String(i), fixFor(String(i), x.text, list)); });
      return days(out);
      function add(x, k, v) { x._k = k; x._fix = v; if (x.kind === 'item') { if (!o.later) C.past(x, t, A.nowMin()); item(x, v); if (x.did && x.date > t) x.did = false; if (o.commands && !x.did) asWorkout(x); } out.push(x); }
      function place_(x, k, v) {
        var c, ctx = { today: t, nowMin: A.nowMin() };
        if (x.kind !== 'change') { add(x, k, v); return; }
        function plain() { P.parse(x.text, opt).forEach(function (y, j) { var kk = k + '.' + j; y.instead = x; y._top = k; add(y, kk, fixFor(kk, y.text, [y])); }); }
        x._k = k; x._fix = v;
        if (v && v.plain) { plain(); return; }
        x.pick = x.choices.length > 1 ? (v && v.pick != null && v.pick < x.choices.length ? v.pick : null) : 0;
        x.ask = x.pick == null;
        if (v && v.scope) x.scope = v.scope;
        if (!x.ask && x.verb === 'move') {
          c = x.choices[x.pick]; x.to = C.aim(c, x.dest, ctx);
          if (!x.to) { plain(); return; }
          if (v && 'date' in v) { x.to.date = v.date; x.fixedDay = true; }
          if (v && 'time' in v) { x.to.time = v.time; if (v.time == null) x.to.dur = null; x.to.assumed = false; x.fixedTime = true; }
        }
        out.push(x);
      }
    };
    /* ---- the preview ---- */
    function from(word) { return word ? 'Read from \u201c' + word + '\u201d. Press to change' : 'Press to change'; }
    function chip(x, part, text, shaky, word, open) {
      /* a guess is asked, not stated. The first one says what to do about it. */
      var ask = shaky && !hinted; if (shaky) hinted = true;
      return h('button.chip' + (part === 'time' && text === 'Add time' ? '.empty' : ''), { type: 'button', 'data-fk': 'chip-' + (o.id || '') + part + x._k, title: from(word), 'aria-label': (part === 'day' ? 'Day, ' : 'Time, ') + text + (shaky ? '? This is a guess' : '') + (word ? ', read from ' + word : '') + '. Change',
        onmousedown: hold, onclick: function (e) { if (pop && anchorNow() === this) { closePop(); return; } open(this, e.detail === 0); } }, h('span', { text: text + (shaky ? '?' : '') }), ask ? h('span.dim', { text: 'tap to change' }) : null);
    }
    function dayChip(x, date, text, extra) {
      var g = !x.fixedDay && x.guess && x.guess.day;
      return chip(x, 'day', text, !!g, g, function (btn, keys) {
        pickDay(btn, { date: date, later: true, once: extra && extra.once, keys: keys, back: o.focus, pick: function (d, how) { setFix(x, { how: how, date: d }); } });
      });
    }
    /* something that was done on another day says which one */
    function onChip(x) { return x.on ? chip(x, 'day', D.label(x.on, A.today()), false, null, function (btn, keys) { pickDay(btn, { date: x.on, max: A.today(), keys: keys, back: o.focus, pick: function (d) { if (d) setFix(x, { date: d }); } }); }) : null; }
    function timeChip(x, time, part, assumed) {
      var g = !x.fixedTime && x.guess && x.guess.time;
      return chip(x, 'time', time != null ? fmt(time) : part ? part.charAt(0).toUpperCase() + part.slice(1) : 'Add time', !!(g || assumed), g, function (btn, keys) {
        pickTime(btn, { time: time, none: time != null || !!part, keys: keys, back: o.focus, pick: function (v) { setFix(x, { time: v }); } });
      });
    }
    function flip(x, text, part, val) { var f = {}; f[part] = val; return h('button.flip', { type: 'button', text: text, 'data-fk': 'flip-' + (o.id || '') + part + x._k + val, onmousedown: hold, onclick: function () { setFix(x, f); if (!byTouch && o.focus) o.focus(); } }); }
    function where(c) { return c.habit ? 'habit' + (c.date && c.date !== A.today() ? ', ' + D.label(c.date, A.today()) : '') : c.date ? D.label(c.date, A.today()) + (c.time != null ? ' ' + fmt(c.time) : '') : 'Later'; }
    function changeRow(x) {
      var c, bits, scoped;
      if (x.ask) return h('li.ask-which', { key: 'r' + x._k }, h('span', { text: { move: 'Move which one?', done: 'Which one is done?', cancel: 'Delete which one?', rename: 'Rename which one?' }[x.verb] }),
        x.choices.map(function (y, i) { return h('button.chip', { type: 'button', 'data-fk': 'pick-' + x._k + '-' + i, onmousedown: hold, onclick: function () { setFix(x, { pick: i }); if (!byTouch && o.focus) o.focus(); } }, h('b', { text: y.title, dir: 'auto' }), h('span.dim', { text: where(y) })); }),
        flip(x, 'Add as new instead', 'plain', true));
      c = x.choices[x.pick]; scoped = c.repeat && x.verb !== 'done';
      if (x.already) return h('li', { key: 'r' + x._k }, h('b', { text: c.title, dir: 'auto' }), h('span', { text: 'is already done' }), flip(x, 'Add as new instead', 'plain', true));
      bits = [h('span', { text: { move: 'Move', done: 'Mark done', cancel: 'Delete', rename: 'Rename' }[x.verb] }), h('b', { text: c.title, dir: 'auto' })];
      if (x.verb === 'rename') bits.push(icon('arrow'), h('b', { text: x.name, dir: 'auto' }));
      else if (x.verb === 'move') bits.push(h('span.dim', { text: where(c) }), icon('arrow'), dayChip(x, x.to.date, x.to.date ? D.label(x.to.date, A.today()) : 'Later'), x.to.date ? timeChip(x, x.to.time, null, x.to.assumed && !x.to.settled) : null);
      else bits.push(h('span.dim', { text: where(c) }));
      if (scoped) bits.push(h('span.pair', { role: 'group', 'aria-label': 'Which days' }, [['one', 'Just this one'], ['all', 'All of them']].map(function (p) { return h('button', { type: 'button', text: p[1], 'aria-pressed': String(x.scope === p[0]), 'data-fk': 'scope-' + x._k + p[0], onmousedown: hold, onclick: function () { setFix(x, { scope: p[0] }); } }); })));
      if (x.choices.length > 1) bits.push(flip(x, 'Another one', 'pick', null));
      bits.push(flip(x, 'Add as new instead', 'plain', true));
      return h('li', { key: 'r' + x._k }, bits);
    }
    /* with many things in one sentence it is a small sign at the end of the row */
    function inPlan(x) { return h('button.flip' + (x._many ? '.toplan' : ''), { type: 'button', title: 'Put it in the plan instead', 'aria-label': 'Put it in the plan instead', 'data-fk': 'flipset' + x._k, onmousedown: hold, onclick: function () { if (x._k === 'sets') { over.sets = { plain: true, text: '\u0000' }; o.redraw(); } else setFix(x, { plain: true }); } }, x._many ? icon('week') : 'Put it in the plan'); }
    function row(x, many) {
      var t = A.today(), bits = [], home = o.later ? null : (o.date && o.date()) || t, away; x._many = many;
      if (x.kind === 'change') return changeRow(x);
      if (x.kind === 'unclear') return h('li', { key: 'r' + x._k }, h('span.dim', { text: 'Add a few more words to \u201c' + x.text + '\u201d' }));
      if (x.kind === 'none') return h('li.noneof', { key: 'r' + x._k }, icon('x'), h('span', { text: 'Not understood: \u201c' + x.text + '\u201d. ' + x.what + ' is not in this planner.' }), inPlan(x));
      if (A.kinds[x.kind]) return h('li', { key: 'r' + x._k }, icon(A.kinds[x.kind].icon), A.kinds[x.kind].row(x), onChip(x), inPlan(x));
      if (x.kind === 'sets') return h('li', { key: 'r' + x._k }, icon('workout'), x.groups.map(function (g, i) { return [i ? h('span.dim', { text: 'and' }) : null, h('b', { text: g.ex.name, dir: 'auto' }), h('span', { text: A.setsText(g.sets) })]; }),
        onChip(x), inPlan(x));
      if (x.kind === 'food') return h('li', { key: 'r' + x._k }, icon('food'), h('b', { text: x.name, dir: 'auto' }), h('span', { text: A.foodText(x) || 'no numbers yet' }), x.list ? h('span.dim', { text: 'typical amounts, ' + x.per }) : null, onChip(x), inPlan(x));
      if (x.kind === 'scale') return h('li', { key: 'r' + x._k }, icon('scale'), h('b', { text: 'Body weight' }), h('span', { text: T.num(x.w) + ' ' + x.u }), onChip(x), inPlan(x));
      if (x.kind === 'water') return h('li', { key: 'r' + x._k }, icon('drop'), h('b', { text: 'Water' }), h('span', { text: A.fmtWater(A.readingMl(x), true) }), onChip(x));
      away = !o.commands && (x.repeat || x.end || (x.date || null) !== home);
      if (many) bits.push(icon('week'));
      if (o.names || many || x.did) bits.push(h('b', { text: x.title, dir: 'auto' }));
      if (x.did) bits.push(h('span', { text: 'done' }));
      if (x.asHabit) bits.push(h('span', { text: 'Habit, ' + D.repeatText(x.repeat, x.date).toLowerCase() }));
      else if (x.month) bits.push(h('span.dim', { text: 'Goes to Later' }), chip(x, 'day', 'Pick a day in ' + D.MONTH_NAMES[+x.month.slice(5, 7) - 1], false, null, function (btn, keys) { pickDay(btn, { date: x.month, later: true, keys: keys, back: o.focus, pick: function (d) { if (d) setFix(x, { date: d }); } }); }));
      else {
        if (away) bits.push(h('span.dim.goes', { text: 'Goes to' }));
        bits.push(dayChip(x, x.date, x.repeat ? D.repeatText(x.repeat, x.date) : D.label(x.date, t) + (x.end ? ' to ' + D.label(x.end, t) : ''), { once: !!x.repeat }));
        if (x.orDay) bits.push(flip(x, 'or ' + near(x.orDay), 'date', x.orDay));
        if (x.maybe) bits.push(flip(x, 'At ' + fmt(x.maybe.time) + (x.maybe.dur ? ' for ' + D.fmtDur(x.maybe.dur) : '') + '?', 'maybe', true));
        else if (x.date && !(x.did && x.time == null)) bits.push(timeChip(x, x.time, x.part, x.assumed && !x.settled));
        if (x.night) bits.push(h('span.dim', { text: x.night === t ? 'midnight tonight' : 'the night of ' + near(x.night) }));
        if (x.dur) bits.push(h('span', { text: D.fmtDur(x.dur) }));
        if (x.repeat && x.date) bits.push(h('span.dim', { text: 'from ' + near(x.date) }));
        if (x.asName) bits.push(flip(x, 'Keep ' + x.span + ' in the name', 'name', true));
        /* words that can mean two things: the other one is a tap away */
        if (x.other) bits.push(flip(x, (x.other.repeat ? D.repeatText(x.swapped ? x.first : x.other.repeat) : x.swapped ? 'The night after' : D.label(x.other.date, t)) + ' instead', 'swap', !x.swapped));
      }
      if (x.wk) bits.push(icon('training'), h('span', { text: x.wk.name })); if (x.wkname && o.commands) bits.push(flip(x, x.wk ? 'Only a note' : 'Make it ' + x.wkname.name, 'note', !!x.wk));
      if (x.habitable && o.commands) bits.push(flip(x, x.asHabit ? 'Put it in the plan' : 'Make it a habit', 'habit', !x.asHabit));
      if (x.instead) bits.push(h('button.flip', { type: 'button', text: 'Change what is there instead', 'data-fk': 'flipback' + x._k, onmousedown: hold, onclick: function () { delete over[x._top]; o.redraw(); } }));
      return h('li', { key: 'r' + x._k }, bits);
    }
    rd.all = false;
    rd.list = function (list) {
      list = list || rd.read(); hinted = false;
      if (!list.length) return null;
      var shown = rd.all || list.length <= 6 ? list : list.slice(0, 5), many = list.length > 1;
      return h('ul.readings', null, shown.map(function (x) { return row(x, many); }), shown.length < list.length ? h('li', { key: 'more' }, h('button.flip', { type: 'button', 'data-fk': 'more-' + (o.id || ''), text: 'and ' + (list.length - shown.length) + ' more', onmousedown: hold, onclick: function () { rd.all = true; o.redraw(); } })) : null);
    };
    /* what would be saved now. { ask: true } while it is not clear which one is meant */
    rd.take = function () {
      var all = rd.read(), list = all.filter(function (x) { return x.kind !== 'unclear' && x.kind !== 'none'; }), left = all.filter(function (x) { return x.kind === 'none'; });
      if (!list.length) return left.length ? { none: left[0] } : null;
      return list.some(function (x) { return x.ask; }) ? { ask: true } : { list: list, left: left };
    };
    rd.clear = function () { rd.text = ''; over = {}; rd.all = false; rd.keep(); closePop(); };
    rd.o = o;
    return rd;
  }

  /* what happened, in one short line. short: the box already shows what was typed, so only say where it went */
  function cut(t) { return t.length > 42 ? t.slice(0, 40).trim() + '\u2026' : t; }
  function toldAdd(x, short) { return x.on && x.on !== A.today() ? toldWhat(x, short) + ', ' + near(x.on) : toldWhat(x, short); }
  function toldWhat(x, short) {
    if (A.kinds[x.kind]) return A.kinds[x.kind].told(x);
    if (x.kind === 'sets') return 'Logged ' + x.groups.map(function (g) { return g.ex.name + ' ' + A.setsText(g.sets); }).join(', ');
    if (x.kind === 'food') return 'Added ' + cut(x.name) + (A.foodText(x) ? ', ' + A.foodText(x) : '');
    if (x.kind === 'scale') return 'Saved your weight, ' + T.num(x.w) + ' ' + x.u;
    if (x.kind === 'water') return 'Added ' + A.fmtWater(A.readingMl(x), true) + ' of water';
    var name = short ? '' : ' ' + cut(x.title);
    if (x.did) return 'Saved ' + cut(x.title) + ' as done' + (x.date !== A.today() ? ', ' + near(x.date) : '');
    if (x.asHabit) return 'Added' + name + ' to Habits';
    if (x.repeat) return 'Added' + name + ', ' + D.repeatText(x.repeat, x.date).toLowerCase().replace(/\b(sun|mon|tue|wed|thu|fri|sat|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?=\b|[a-z]*day\b)/g, function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }) + (x.time != null ? ', ' + fmt(x.time) : '');
    return 'Added' + name + ' to ' + (x.night && x.night === A.today() ? 'midnight tonight (' + placeText(x.date, x.time) + ')' : placeText(x.date, x.time, x.part));
  }
  /* several things that all went to one earlier day */
  function sameDay(l) { var d = l[0].on || l[0].did && l[0].date; return d && d < A.today() && l.every(function (r) { return (r.on || r.did && r.date) === d; }) ? ' to ' + near(d) : ''; }
  function toldChange(x) {
    var c = x.choices[x.pick || 0], t = cut(c.title);
    return x.already ? t + ' is already done' : x.verb === 'done' ? 'Marked ' + t + ' done' + (x.on && x.on !== A.today() ? ', ' + near(x.on) : '') : x.verb === 'cancel' ? 'Deleted ' + t : x.verb === 'rename' ? 'Renamed to ' + cut(x.name) : 'Moved ' + t + ' to ' + placeText(x.to.date, x.to.time);
  }
  function told(list, short) {
    var adds = list.filter(function (x) { return x.kind !== 'change'; }), ch = list.filter(function (x) { return x.kind === 'change'; }), out = [];
    if (adds.length === 1) out.push(toldAdd(adds[0], short && !ch.length));
    else if (adds.length) out.push('Added ' + adds.length + ' things' + (adds.every(function (r) { return r.kind === 'item' && !r.asHabit && !r.date; }) ? ' to Later' : sameDay(adds)));
    if (ch.length > 2) out.push('Changed ' + ch.length + ' things'); else ch.forEach(function (x) { out.push(toldChange(x)); });
    return D.joinWords(out.map(function (w, i) { return i ? w.charAt(0).toLowerCase() + w.slice(1) : w; }));
  }
  /* add from one of the small boxes. True when something was added. */
  function addFrom(rd) {
    var got = rd.take(), undo; if (!got || got.ask || got.none) return false;
    undo = A.act.run(got.list); rd.clear();
    A.toast(told(got.list, true), undo);
    return true;
  }
  /* o: { cls, key, fk, placeholder, label, button, onblur, onadd } */
  function addForm(rd, o) {
    return h('form.' + o.cls, { key: o.key, style: o.style || null, onsubmit: function (e) {
      e.preventDefault(); var i = this.querySelector('input'); rd.text = i.value;
      if (!addFrom(rd)) { i.focus(); return; }
      i.value = ''; if (o.onadd) o.onadd(); rd.o.redraw(); if (i.isConnected && !byTouch) i.focus();
    } },
      h('input.field', { type: 'text', placeholder: o.placeholder, 'aria-label': o.label, value: rd.text, 'data-fk': o.fk, 'data-draft': true, dir: 'auto', enterkeyhint: 'done', autocomplete: 'off', maxlength: 1500,
        oninput: function () { rd.text = this.value; rd.keep(); closePop(); A.patch(this.form.querySelector('.add-hint'), rd.list()); }, onblur: o.onblur || null }),
      o.button ? h('button.btn.solid', { type: 'submit', text: 'Add' }) : null,
      h('div.add-hint', { 'aria-live': 'polite' }, rd.list()));
  }

  Object.assign(A, {
    pickDay: pickDay, pickTime: pickTime, closePop: closePop, popOpen: function () { return !!pop; },
    edit: edit, commitEdit: function () { commit('leave'); }, editing: function () { return !!ed; }, editTitle: editTitle, editTime: editTime, editLength: editLength, whenParts: whenParts, dayButton: dayButton,
    panel: panel, popRedraw: function () { if (pop && pop.draw) pop.draw(); }, cut: cut,
    reader: reader, addForm: addForm, addFrom: addFrom, told: told, placeText: placeText, near: near, touched: function () { return byTouch; }
  });
})();

