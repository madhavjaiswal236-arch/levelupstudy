
/* Week: seven day columns, an hour view or a month, the Later list, the week in numbers, drag, and search. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, ui = A.ui;
  var drag = null, justDragged = false, STEP = 15;
  /* the add boxes that are open. A box with words in it is never closed for you. */
  var boxes = {};
  function focusBox(key) { return function () { var i = document.querySelector('[data-fk="add-' + key + '"]'); if (i) i.focus(); }; }
  function newBox(key, date, time) { return A.reader({ id: key, draft: 'add:' + key, date: function () { return date; }, time: time == null ? null : function () { return time; }, later: key === 'later', redraw: A.render, focus: focusBox(key) }); }
  boxes.later = newBox('later', null);
  Object.keys(A.keptAll()).forEach(function (k) { var w = A.kept(k); if (k.indexOf('add:') === 0 && k !== 'add:later') boxes[k.slice(4)] = newBox(k.slice(4), w.d, w.m); });
  function closeEmpty(except) { Object.keys(boxes).forEach(function (k) { if (k !== 'later' && k !== except && !boxes[k].text.trim()) delete boxes[k]; }); }
  function openBox(key, date, time) { closeEmpty(key); if (!boxes[key]) boxes[key] = newBox(key, date, time); A.render(); focusBox(key)(); }
  function leaveBox(key) { return function () { var el = this; setTimeout(function () { if (boxes[key] && !boxes[key].text.trim() && document.activeElement !== el) { delete boxes[key]; A.render(); } }, 150); }; }

  function weekStart() { return ui.week || D.startOfWeek(A.today(), A.profile().weekStart); }
  function monthStart() { return ui.month || D.startOfMonth(A.today()); }
  function phone() { return document.documentElement.classList.contains('phone'); }
  function fmt(m) { return D.fmtTime(m, A.profile().clock); }
  function busy() { return justDragged || !!(drag && drag.on); }

  /* ---- drag with mouse, pen or a long press; Alt + arrows and the editor do the same job ---- */
  function finishDrag() {
    var st = drag; drag = null;
    if (!st) return;
    clearTimeout(st.timer); clearInterval(st.roll);
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', finishDrag);
    if (st.ghost) st.ghost.remove();
    if (st.slot) st.slot.remove();
    if (st.drop) st.drop.classList.remove('over');
    st.node.classList.remove('dragging', 'sizing'); st.node._keepStyle = false; document.body.classList.remove('is-dragging', 'is-sizing');
    return st;
  }
  function beginDrag(st) {
    st.on = true; A.closePop(); A.hideToast();
    if (st.size) { st.node.classList.add('sizing'); st.node._keepStyle = true; document.body.classList.add('is-sizing'); return; }
    var r = st.node.getBoundingClientRect();
    st.ghost = st.node.cloneNode(true); st.ghost.classList.add('dragghost');
    st.ghost.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + (st.hour ? 'auto' : r.height + 'px') + ';';
    document.body.appendChild(st.ghost);
    st.node.classList.add('dragging'); document.body.classList.add('is-dragging');
  }
  function perMin(col) { return col.getBoundingClientRect().height / 1440; }
  function snap(m) { return Math.round(m / STEP) * STEP; }
  /* near the top or bottom edge the hours roll along */
  function rollEdge(st, y) {
    var sc = document.querySelector('.hscroll'), r, head, by;
    clearInterval(st.roll); st.roll = 0;
    if (!sc) return;
    r = sc.getBoundingClientRect(); head = sc.querySelector('.htop'); r = { top: r.top + (head ? head.offsetHeight : 0), bottom: r.bottom, left: r.left, right: r.right };
    if (st.last.clientX < r.left || st.last.clientX > r.right) { st.edge = 0; return; }
    if (!st.size && (y < r.top - 6 || y > r.bottom + 30)) { st.edge = 0; return; }
    by = y > r.bottom - 34 && y < r.bottom + 30 ? 9 : y < r.top + 26 && y > r.top - (st.size ? 60 : 6) ? -9 : 0;
    if (!by) st.inside = true;
    if (!st.inside) return;   /* a thing coming from outside the hours does not roll them on its way in */
    if (by !== st.edge) { st.edge = by; st.since = Date.now(); }
    if (by) st.roll = setInterval(function () { if (Date.now() - st.since < 260) return; var was = sc.scrollTop; sc.scrollTop += by; if (sc.scrollTop !== was) follow(st, st.last); }, 24);
  }
  function follow(st, e) {
    var col, r, min, dur, under, drop;
    if (st.size) {
      col = st.node.closest('[data-hcol]'); if (!col) return;
      r = col.getBoundingClientRect(); min = snap((e.clientY - r.top) / perMin(col));
      st.dur = Math.max(STEP, Math.min(min, 1440) - st.start);
      st.node.style.height = 'calc(var(--hh) * ' + st.dur / 60 + ' - 2px)';
      st.label.textContent = 'to ' + fmt((st.start + st.dur) % 1440) + ', ' + D.fmtDur(st.dur);
      return;
    }
    st.ghost.style.transform = 'translate(' + (e.clientX - st.x) + 'px,' + (e.clientY - st.y) + 'px) rotate(1.5deg)';
    under = document.elementFromPoint(e.clientX, e.clientY); col = under && under.closest ? under.closest('[data-hcol]') : null; drop = !col && under && under.closest ? under.closest('[data-drop]') : null;
    if (drop !== st.drop) { if (st.drop) st.drop.classList.remove('over'); st.drop = drop; if (drop) drop.classList.add('over'); }
    st.to = null;
    if (col) {
      dur = st.dur || 30;
      min = Math.max(0, Math.min(1440 - STEP, snap((e.clientY - col.getBoundingClientRect().top) / perMin(col) - st.grab)));
      st.to = { date: col.getAttribute('data-hcol'), time: min };
      if (!st.slot) st.slot = h('div.hslot', null, h('b'), h('span'));
      if (st.slot.parentNode !== col) col.appendChild(st.slot);
      st.slot.classList.toggle('low', dur < 50);
      st.slot.style.cssText = 'top:calc(var(--hh) * ' + min / 60 + ');height:calc(var(--hh) * ' + Math.max(Math.min(dur, 1440 - min), 30) / 60 + ' - 2px)';
      st.slot.firstChild.textContent = st.title; st.slot.lastChild.textContent = fmt(min);
    } else if (st.slot) { st.slot.remove(); st.slot = null; }
    st.ghost.classList.toggle('away', !!col);
  }
  function onMove(e) {
    var st = drag; if (!st || e.pointerId !== st.pid) return;
    var far = Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y);
    if (!st.on) {
      if (st.touch && !st.size) { if (far > 12) finishDrag(); return; }
      if (far < (st.size ? 3 : 7)) return;
      beginDrag(st);
    }
    st.last = { clientX: e.clientX, clientY: e.clientY };
    follow(st, st.last); rollEdge(st, e.clientY);
  }
  function onUp(e) {
    var st = drag, to; if (!st || e.pointerId !== st.pid) return;
    finishDrag();
    if (!st.on) return;
    justDragged = true; setTimeout(function () { justDragged = false; }, 60);
    if (st.size) { if (st.dur) setLength(st.id, st.date, st.dur); return; }
    if (st.to) { moveTo(st.id, st.date, st.to.date, st.to.time); return; }
    if (!st.drop) return;
    to = st.drop.getAttribute('data-drop');
    moveTo(st.id, st.date, to === 'later' ? null : to, st.drop.hasAttribute('data-allday') && st.hour ? null : undefined);
  }
  /* time: minutes, null for no time, left out to keep the one it has. Gives back what now stands there. */
  function moveTo(id, from, to, time) {
    var it = A.findItem(id), patch = {}, undo, now; if (!it) return null;
    if (!to) { if (from) { undo = A.act.move(id, from, null); if (undo) A.toast('Moved to Later', undo); } return null; }
    if (to !== from) patch.date = it.repeat || !it.date ? to : D.addDays(it.date, D.diffDays(from, to));
    if (time !== undefined && time !== it.time) { patch.time = time; if (time == null && it.part) patch.noPart = true; }
    if (!Object.keys(patch).length) return null;
    now = A.act.tweak(id, from, patch, 'Moved to ' + A.placeText(to, time === undefined ? null : time));
    return now ? { id: now, date: to } : null;
  }
  function setLength(id, date, dur) { var n = A.act.tweak(id, date, { dur: dur }, 'Now ' + D.fmtDur(dur)); return n ? { id: n, date: date } : null; }
  function grab(o, x) {
    var it = o.item;
    return function (e) {
      if (e.button || !e.target.closest || e.target.closest('.tick, input, textarea, .marks')) return;
      var size = !!e.target.closest('.hgrip'), r = this.getBoundingClientRect(), col = this.closest('[data-hcol]');
      finishDrag();
      drag = { id: it.id, date: o.date, title: it.title, node: this, x: e.clientX, y: e.clientY, last: { clientX: e.clientX, clientY: e.clientY }, pid: e.pointerId, touch: e.pointerType === 'touch', on: false, timer: 0, hour: !!x.hour, inside: !!x.hour,
        dur: it.dur || 0, grab: col ? (e.clientY - r.top) / perMin(col) : 0, size: size, start: it.time, label: size ? this.querySelector('.hsize') : null };
      if (size) { drag.dur = 0; e.preventDefault(); }
      else if (drag.touch) { var st = drag; st.timer = setTimeout(function () { if (drag === st) { beginDrag(st); follow(st, st.last); } }, 330); }
      window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', finishDrag);
    };
  }
  function noMenu(e) { if (drag && drag.touch) e.preventDefault(); }
  document.addEventListener('touchmove', function (e) { if (drag && (drag.on || drag.size)) e.preventDefault(); }, { passive: false });

  /* Alt and arrows: a day or a week in the list, a day or a quarter hour in the hour view. With Shift the length changes. */
  function cardKeys(o, x) {
    var it = o.item;
    return function (e) {
      var k = e.key, now, el;
      if (!e.altKey || !o.date || /^(INPUT|TEXTAREA)$/.test(e.target.nodeName) || !/^Arrow(Left|Right|Up|Down)$/.test(k)) return;
      e.preventDefault();
      if (k === 'ArrowLeft' || k === 'ArrowRight') now = moveTo(it.id, o.date, D.addDays(o.date, k === 'ArrowLeft' ? -1 : 1));
      else if (!x.hour) now = moveTo(it.id, o.date, D.addDays(o.date, k === 'ArrowUp' ? -7 : 7));
      else if (it.time == null) return;
      else if (e.shiftKey) now = setLength(it.id, o.date, Math.max(STEP, Math.min(1440 - it.time, (it.dur || 30) + (k === 'ArrowUp' ? -STEP : STEP))));
      else now = moveTo(it.id, o.date, o.date, Math.max(0, Math.min(1440 - STEP, it.time + (k === 'ArrowUp' ? -STEP : STEP))));
      el = now && document.querySelector('[data-fk="card-' + now.id + '-' + now.date + '"]');
      if (el) el.focus({ preventScroll: false });
    };
  }
  /* x: { mini, hour, style, cls } */
  function card(o, x) {
    x = x || {};
    var it = o.item, fk = it.id + '-' + (o.date || ''), li, parts;
    function open() { if (!busy()) A.editItem(it.id, o.date); }
    li = { key: 'card-' + fk, 'data-id': it.id, style: x.style || null, onpointerdown: grab(o, x), oncontextmenu: noMenu, onkeydown: cardKeys(o, x), onclick: function (e) { if (!e.target.closest('button, input, textarea')) open(); } };
    if (x.mini) return h('li.card.mini' + (o.done ? '.done' : '') + (it.end ? '.span' : ''), li, h('button.card-main', { type: 'button', 'data-fk': 'card-' + fk, title: it.title, onclick: open }, h('span.card-title', { text: it.title, dir: 'auto' })));
    parts = A.whenParts(o, { off: busy, len: !!x.hour && (it.dur || 0) >= 60 });
    return h('li.card' + (x.cls || '') + (o.done ? '.done' : '') + (it.end ? '.span' : ''), li, A.tick(o),
      h('div.card-main', null, A.editTitle(o, { wrap: true, cls: 'card-title', off: busy }),
        parts.length || it.repeat || it.note || it.checks ? h('span.card-when', null, parts, it.repeat ? icon('repeat', 'rep') : null, A.marks(o, open)) : null),
      h('button.card-open', { type: 'button', 'data-fk': 'card-' + fk, title: 'Open', 'aria-label': 'Open ' + it.title + (o.date ? '. Alt and arrow keys move it' : ''), onclick: open }, icon('more')),
      x.hour ? h('span.hgrip', { title: 'Drag to change how long', 'aria-hidden': true }, h('i')) : null, x.hour ? h('span.hsize') : null);
  }
  function addBox(key, date, label) {
    var later = key === 'later';
    if (!boxes[key]) return h('button.addbtn', { type: 'button', key: 'plus-' + key, 'aria-label': label, title: label, 'data-fk': 'addbtn-' + key, onclick: function () { openBox(key, date); } }, icon('plus'));
    return A.addForm(boxes[key], { cls: 'col-add', key: 'form-' + key, fk: 'add-' + key, placeholder: later ? 'Add for later' : 'Add', label: label, onblur: later ? null : leaveBox(key) });
  }
  function dayHead(d) {
    var t = A.today(), p = D.parts(d), name = D.dayName(d), long = D.label(d, t, { long: true, plain: true });
    return h('button.colhead', { type: 'button', 'data-fk': 'col-' + d, title: 'Open ' + long, 'aria-label': 'Open ' + long + (name ? ', ' + name : ''), onclick: function () { A.openDay(d); } }, h('small', { text: D.DAY_SHORT[D.dow(d)] }), h('b', { text: p.d }), name ? h('em', { text: name }) : null);
  }

  function drawWeek() {
    var t = A.today(), start = weekStart(), cols = [], total = 0, i;
    for (i = 0; i < 7; i++) (function (d) {
      var list = A.occurrences(d); total += list.length;
      cols.push(h('div.col' + (d === t ? '.today' : '') + (d < t ? '.past' : ''), { key: 'col-' + d, 'data-drop': d, onclick: function (e) { if (!busy() && !e.target.closest('button, input, textarea, li, form, .ed')) openBox(d, d); } }, dayHead(d),
        h('ul.cards', null, list.map(function (o) { return card(o); })),
        addBox(d, d, 'Add to ' + D.label(d, t, { long: true, plain: true }))));
    })(D.addDays(start, i));
    return [h('div.cols', { key: 'cols' }, cols), total || Object.keys(boxes).length > 1 ? null : h('p.week-hint', { key: 'hint', text: 'Nothing planned this week.' })];
  }

  /* ---- the hours of the week ---- */
  var spot = null;   /* the hour picked with the arrow keys */
  function hourDay() { var s = weekStart(), t = A.today(), d = ui.hourDay; return d && d >= s && d <= D.addDays(s, 6) ? d : t >= s && t <= D.addDays(s, 6) ? t : s; }
  function openHour(d, min) { spot = null; openBox('h' + d + '@' + min, d, min); }
  function hourCol(d) {
    var t = A.today(), nm = A.nowMin(), all = A.occurrences(d).filter(function (o) { return A.timeOn(o.item, d) != null; }), label = D.label(d, t, { long: true, plain: true });
    var sizes = all.map(function (o) { return { start: o.item.time, end: Math.min(1440, o.item.time + Math.max(o.item.dur || 30, 30)) }; }), lanes = D.lanes(sizes);
    function hh(m) { return 'calc(var(--hh) * ' + Math.round(m / 60 * 1000) / 1000 + ')'; }
    return h('div.hcol' + (d === t ? '.today' : ''), { key: 'hc-' + d, 'data-hcol': d, 'data-fk': 'hc-' + d, tabindex: 0, role: 'group', 'aria-label': label + '. Arrow keys pick an hour, Enter adds something there',
      onclick: function (e) {
        if (busy() || (e.target !== this && !e.target.classList.contains('hblocks'))) return;
        var y = (e.clientY - this.getBoundingClientRect().top) / perMin(this);
        openHour(d, Math.max(0, Math.min(1410, Math.floor(y / 30) * 30)));
      },
      onkeydown: function (e) {
        if (e.target !== this || e.altKey || e.ctrlKey || e.metaKey) return;
        var min = spot && spot.date === d ? spot.min : null, to;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); spot = { date: d, min: min == null ? (d === t ? Math.min(1410, Math.ceil(nm / 30) * 30) : 540) : Math.max(0, Math.min(1410, min + (e.key === 'ArrowDown' ? 30 : -30))) }; }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { to = D.addDays(d, e.key === 'ArrowLeft' ? -1 : 1); if (!document.querySelector('[data-fk="hc-' + to + '"]')) return; e.preventDefault(); spot = { date: to, min: min == null ? 540 : min }; }
        else if ((e.key === 'Enter' || e.key === ' ') && min != null) { e.preventDefault(); openHour(d, min); return; }
        else return;
        A.render();
        var c = document.querySelector('[data-fk="hc-' + spot.date + '"]'), s = c && c.querySelector('.hspot');
        if (c) c.focus({ preventScroll: true }); if (s) s.scrollIntoView({ block: 'nearest' });
      },
      onblur: function () { if (spot && spot.date === d) { spot = null; setTimeout(A.render, 0); } } },
      h('ul.hblocks', null, all.map(function (o, i) {
        var L = lanes[i], len = sizes[i].end - sizes[i].start, live = d === t && !o.done && o.item.dur && o.item.time <= nm && nm < o.item.time + o.item.dur;
        return card(o, { hour: true, cls: (len < 50 ? '.short' : '') + (L.of > 2 ? '.thin' : '') + (o.item.dur ? '' : '.open') + (live ? '.live' : ''),
          style: 'top:' + hh(sizes[i].start) + ';height:calc(var(--hh) * ' + len / 60 + ' - 2px);left:' + (L.lane / L.of * 100).toFixed(3) + '%;width:calc(' + (100 / L.of).toFixed(3) + '% - 3px)' });
      })),
      d === t ? h('div.hnow', { key: 'now', style: 'top:' + hh(nm), 'aria-label': 'Now, ' + fmt(nm) }) : null,
      spot && spot.date === d ? h('div.hspot', { key: 'spot', style: 'top:' + hh(spot.min) }, h('span', { text: fmt(spot.min) })) : null,
      Object.keys(boxes).filter(function (k) { return k.indexOf('h' + d + '@') === 0; }).map(function (k) {
        var min = +k.split('@')[1];
        return A.addForm(boxes[k], { cls: 'hadd', key: 'form-' + k, fk: 'add-' + k, placeholder: 'At ' + fmt(min), label: 'Add to ' + label + ' at ' + fmt(min), style: 'top:' + hh(min), onblur: leaveBox(k), onadd: function () { delete boxes[k]; if (!A.touched()) setTimeout(function () { var c = document.querySelector('[data-fk="hc-' + d + '"]'); if (c && document.activeElement === document.body) c.focus({ preventScroll: true }); }, 0); } });
      }));
  }
  function drawHours() {
    var t = A.today(), start = weekStart(), small = phone(), days = [], labels = [], i, on = hourDay();
    for (i = 0; i < 7; i++) days.push(D.addDays(start, i));
    var shown = small ? [on] : days;
    for (i = 1; i < 24; i++) labels.push(h('span', { style: 'top:calc(var(--hh) * ' + i + ')', text: A.profile().clock === 24 ? D.pad(i) + ':00' : (i + 11) % 12 + 1 + (i < 12 ? ' AM' : ' PM') }));
    return h('div.hours', { key: 'hours', style: '--n:' + shown.length },
      small ? h('div.htabs', { role: 'group', 'aria-label': 'Day' }, days.map(function (d) {
        return h('button' + (d === t ? '.today' : ''), { type: 'button', key: 'tab-' + d, 'data-drop': d, 'data-fk': 'tab-' + d, 'aria-pressed': String(d === on), 'aria-label': D.label(d, t, { long: true }), onclick: function () { ui.hourDay = d; A.render(); } }, h('small', { text: D.DAY_SHORT[D.dow(d)] }), h('b', { text: D.parts(d).d }), h('i', { class: A.occurrences(d).length ? 'has' : null }));
      })) : null,
      h('div.hscroll', { key: 'hscroll' },
        h('div.htop', null,
          small ? null : h('div.hrow.hheads', null, h('span'), shown.map(function (d) { return h('div.hhead' + (d === t ? '.today' : '') + (d < t ? '.past' : ''), { key: 'hh-' + d }, dayHead(d)); })),
          h('div.hrow.hall', null, h('span.hlab', { text: 'Any time' }), shown.map(function (d) {
            /* whole rows only: three at most, or two and the way to the rest */
            var any = A.occurrences(d).filter(function (o) { return A.timeOn(o.item, d) == null; }), many = any.length > 3 ? 2 : 3;
            return h('div.hallcell', { key: 'ha-' + d, 'data-drop': d, 'data-allday': true }, h('ul.cards', null, any.slice(0, many).map(function (o) { return card(o); })), any.length > many ? h('button.more', { type: 'button', 'data-fk': 'hm-' + d, text: any.length - many + ' more', 'aria-label': any.length - many + ' more on ' + D.label(d, t, { long: true, plain: true }), onclick: function () { A.openDay(d); } }) : null, addBox(d, d, 'Add to ' + D.label(d, t, { long: true, plain: true })));
          }))),
        h('div.hrow.hbody', null, h('div.hlabels', { 'aria-hidden': true }, labels), shown.map(hourCol))));
  }
  /* the first look at a week starts a little before now, or at the start of the day */
  var scrolled = '', wasPhone = phone();
  function settle() {
    var sc = document.querySelector('.hscroll'), key, body, t = A.today(), here, min;
    if (!sc) { scrolled = ''; return; }
    key = weekStart() + (phone() ? hourDay() : ''); if (scrolled === key && sc._set) return;
    scrolled = key; sc._set = true; body = sc.querySelector('.hbody'); here = phone() ? hourDay() === t : t >= weekStart() && t <= D.addDays(weekStart(), 6);
    min = here ? Math.max(0, Math.min(A.nowMin() - 100, 1440)) : 420;
    sc.scrollTop = body.offsetHeight * Math.floor(min / 30) * 30 / 1440 - 12;
  }

  function drawMonth() {
    var t = A.today(), first = monthStart(), pm = D.parts(first), ws = A.profile().weekStart, d = D.startOfWeek(first, ws), cells = [], heads = [], i;
    var last = D.ymd(pm.y, pm.m, D.daysInMonth(pm.y, pm.m)), weeks = Math.ceil((D.diffDays(d, last) + 1) / 7);
    for (i = 0; i < 7; i++) heads.push(h('div.mhead', { text: D.DAY_SHORT[(i + ws) % 7] }));
    for (i = 0; i < weeks * 7; i++, d = D.addDays(d, 1)) (function (d) {
      var list = A.occurrences(d), p = D.parts(d), out = p.m !== pm.m, name = D.dayName(d);
      cells.push(h('div.cell' + (d === t ? '.today' : '') + (out ? '.out' : ''), { key: 'cell-' + d, 'data-drop': d, onclick: function (e) { if (!busy() && !e.target.closest('button, input, li, .ed')) A.openDay(d); } },
        h('button.cellhead', { type: 'button', 'data-fk': 'cell-' + d, 'aria-label': 'Open ' + D.label(d, t, { long: true, plain: true }) + (name ? ', ' + name : '') + ', ' + list.length + ' planned', onclick: function () { A.openDay(d); } }, h('b', { text: p.d }), name ? h('em', { text: name }) : null, h('span.count', { text: list.length ? list.length + (list.length === 1 ? ' thing' : ' things') : '' })),
        h('ul.cards', null, list.slice(0, 3).map(function (o) { return card(o, { mini: true }); })),
        list.length > 3 ? h('button.more', { type: 'button', text: '+' + (list.length - 3) + ' more', onclick: function () { A.openDay(d); } }) : null));
    })(d);
    return h('div.month', { key: 'month-' + first, style: 'grid-template-rows:auto repeat(' + weeks + ',minmax(0,1fr))' }, heads, cells);
  }

  /* ---- the week in numbers: only what really happened, next to the week before ---- */
  function recap() {
    var t = A.today(), start = weekStart(), now = D.startOfWeek(t, A.profile().weekStart), s = S.get(), a, b, rows = [], n, to;
    if (start > now) return null;
    a = D.weekNumbers(s, start, t); b = D.weekNumbers(s, D.addDays(start, -7), t); n = a.open.length;
    var tr = WP.train, lift = s.profile.weight, wa = tr.week(s.workout, start, t), wb = tr.week(s.workout, D.addDays(start, -7), t), va = tr.volume(wa.sets, lift), vb = tr.volume(wb.sets, lift);
    a.any = a.any || wa.done > 0 || va > 0; b.any = b.any || wb.done > 0 || vb > 0;
    if (!a.any && !b.any && !n) return null;
    function hours(m) { return m < 60 ? m + ' min' : A.num(m / 60) + ' hr'; }
    function add(name, x, y) { rows.push(h('tr', { key: 'rc-' + name }, h('th', { scope: 'row', text: name }), h('td', { text: x }), b.any ? h('td.before', { text: y }) : null)); }
    if (a.done || b.done) add('Finished', String(a.done), String(b.done));
    if (a.kept || b.kept) add('Habits kept', a.kept + ' of ' + a.due, b.due ? b.kept + ' of ' + b.due : '0');
    if (a.waterDays || b.waterDays) add('Water a day', a.waterDays ? A.fmtWater(a.water, true) : '0', b.waterDays ? A.fmtWater(b.water, true) : '0');
    if (a.focus || b.focus) add('Focus', hours(a.focus), hours(b.focus));
    if (wa.done || wb.done) add('Workouts', wa.done + ' of ' + wa.planned, wb.planned ? wb.done + ' of ' + wb.planned : '0');
    /* two big totals side by side need the room, so the unit is said once, in the name */
    var big = b.any && Math.max(va, vb) >= 10000, unit = big ? '' : ' ' + lift;
    if (va || vb) add(big ? 'Lifted, ' + lift : 'Lifted', tr.num(va) + unit, tr.num(vb) + unit);
    to = start === now ? 'next week' : 'this week';
    function carry() {
      var ids = a.open.slice(), undo = A.change(function (st) {
        ids.forEach(function (id) {
          var it = A.findItem(id, st), d, by; if (!it || !it.date) return;
          d = start === now ? D.addDays(it.date, 7) : D.addDays(now, D.diffDays(start, it.date)); if (d < t) d = t;
          by = D.diffDays(it.date, d); it.date = d; if (it.end) it.end = D.addDays(it.end, by);
        });
      });
      A.toast('Moved ' + ids.length + ' to ' + to, undo);
    }
    return h('section.panel.glass.lens.recap', { key: 'recap', 'aria-label': 'The week in numbers' },
      h('div.head', null, h('h2', { text: start === now ? 'This week' : 'That week' })),
      rows.length ? h('table', null, b.any ? h('thead', null, h('tr', null, h('td'), h('th', { scope: 'col' }, h('span.sr', { text: start === now ? 'This week' : 'That week' })), h('th.before', { scope: 'col', text: 'Week before' }))) : null, h('tbody', null, rows)) : null,
      n ? h('button.btn.small', { type: 'button', 'data-fk': 'carry', text: 'Move the ' + (n === 1 ? '1' : n) + ' unfinished to ' + to, onclick: carry }) : null);
  }

  /* ---- search across everything ---- */
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function score(text, q, tokens) {
    var s = (text || '').toLowerCase();
    if (!s) return 0;
    if (s === q) return 100;
    if (s.indexOf(q) === 0) return 80;
    if (s.indexOf(q) > 0) return 60;
    var words = s.split(/[^0-9a-z\u00c0-\uffff]+/).filter(Boolean), total = 0, k, w, best;
    for (k = 0; k < tokens.length; k++) {
      best = 0;
      for (w = 0; w < words.length && best < 3; w++) {
        if (words[w] === tokens[k]) best = 3;
        else if (words[w].indexOf(tokens[k]) === 0) best = Math.max(best, 2);
        else if (tokens[k].length >= 4 && near(words[w], tokens[k]) <= (tokens[k].length >= 8 ? 2 : 1)) best = Math.max(best, 1);
        else if (tokens[k].length >= 4 && words[w].indexOf(tokens[k]) > 0) best = Math.max(best, 1);
      }
      if (!best) return 0;
      total += best;
    }
    return 20 + total * 5 / tokens.length;
  }
  function search(raw) {
    var q = raw.trim().toLowerCase(), tokens = q.split(/\s+/).filter(Boolean), t = A.today(), s = S.get(), groups = { Plan: [], Later: [], Goals: [], Habits: [], Workout: [], Journal: [] };
    s.items.forEach(function (it) {
      var sc = Math.max(score(it.title, q, tokens), it.note ? score(it.note, q, tokens) - 10 : 0, Math.max.apply(null, [0].concat((it.checks || []).map(function (c) { return score(c.text, q, tokens) - 10; })))); if (sc <= 0) return;
      var d = it.repeat ? (D.nextOccurrence(it, t) || it.date) : it.date;
      (it.date ? groups.Plan : groups.Later).push({ sc: sc, date: d, title: it.title, sub: it.date ? (it.repeat ? D.repeatText(it.repeat, it.date) + ', next ' : '') + D.label(d, t) + (it.end ? ' to ' + D.label(it.end, t) : '') + (it.time != null ? ', ' + D.fmtTime(it.time, A.profile().clock) : '') : '', done: !it.repeat && it.done, go: function () { A.editItem(it.id, d); } });
    });
    s.goals.forEach(function (g) {
      var sc = Math.max(score(g.title, q, tokens), score(g.why, q, tokens) - 10, Math.max.apply(null, [0].concat(g.steps.map(function (st) { return score(st.text, q, tokens) - 10; })))); if (sc <= 0) return;
      groups.Goals.push({ sc: sc, title: g.title, sub: g.why, go: function () { ui.goalOpen = g.id; A.go('goals'); } });
    });
    s.habits.forEach(function (hb) { var sc = score(hb.name, q, tokens); if (sc > 0) groups.Habits.push({ sc: sc, title: hb.name, sub: D.repeatText({ freq: 'week', days: hb.days.length ? hb.days : [0, 1, 2, 3, 4, 5, 6] }), go: function () { A.go('habits'); } }); });
    var tr = WP.train, W = s.workout, u = { unit: s.profile.weight, dist: s.profile.dist };
    W.plans.forEach(function (p) { var sc = score(p.name, q, tokens); if (sc > 0) groups.Workout.push({ sc: sc + 1, title: p.name, sub: p.items.map(function (i) { return tr.ex(W, i.ex).name; }).join(', '), go: function () { var d = t, i; for (i = 0; i < 14; i++) { d = D.addDays(t, i); if (tr.planOn(W, d) === p) break; } A.openWorkout(i < 14 ? d : t); } }); });
    tr.all(W).forEach(function (e) {
      var past = tr.history(W, e.id)[0], inPlan = W.plans.some(function (p) { return p.items.some(function (i) { return i.ex === e.id; }); }), sc; if (!past && !inPlan) return;
      sc = Math.max(score(e.name, q, tokens), Math.max.apply(null, [0].concat((e.words || []).map(function (x) { return score(x, q, tokens) - 5; })))); if (sc <= 0) return;
      groups.Workout.push({ sc: sc, date: past && past.date, title: e.name, sub: past ? 'Last ' + tr.setText(tr.top(tr.doneSets(past, e.id)), u) + ', ' + D.label(past.date, t) : 'In your plan', go: function () { A.openWorkout(past ? past.date : t, e.id); } });
    });
    Object.keys(s.journal).forEach(function (d) {
      var e = s.journal[d], sc = score(e.text, q, tokens); if (sc <= 0) return;
      var at = Math.max(0, e.text.toLowerCase().indexOf(tokens[0]) - 30);
      groups.Journal.push({ sc: sc, date: d, title: D.label(d, t, { long: true }), sub: (at ? '\u2026' : '') + e.text.slice(at, at + 110).replace(/\s+/g, ' '), go: function () { ui.journalDay = d; A.go('journal'); } });
    });
    Object.keys(groups).forEach(function (k) { groups[k].sort(function (a, b) { return b.sc - a.sc || ((a.date || '') < (b.date || '') ? -1 : 1); }); });
    return groups;
  }
  var finder = A.reader({ id: 'find', names: true, redraw: A.render, focus: function () { var q = A.$('search'); if (q) q.focus(); } });
  function drawSearch() {
    var g = search(ui.query), total = 0, kids = [], list;
    Object.keys(g).forEach(function (k) {
      if (!g[k].length) return;
      total += g[k].length;
      kids.push(h('h3', { key: 'h-' + k, text: k }), h('ul.list.results', { key: 'u-' + k }, g[k].slice(0, 30).map(function (r, i) {
        return h('li', null, h('button.result' + (r.done ? '.done' : ''), { type: 'button', 'data-fk': 'res-' + k + i, onclick: r.go }, h('span.item-title', { text: r.title, dir: 'auto' }), r.sub ? h('span.dim', { text: r.sub, dir: 'auto' }) : null));
      })));
    });
    finder.text = ui.query; list = finder.read();
    return h('div.search-results.scroll', { key: 'search' },
      h('p.meta', { key: 'count', text: total ? total + (total === 1 ? ' result' : ' results') : 'Nothing found' }), kids,
      list.some(function (x) { return x.kind !== 'unclear'; }) ? h('div.find-add', { key: 'find-add' }, h('button.btn', { type: 'button', 'data-fk': 'find-add', onclick: function () { finder.text = ui.query; if (A.addFrom(finder)) { ui.query = ''; A.render(); } } }, icon('plus'), 'Add to the plan'), finder.list(list)) : null);
  }

  A.views.week = {
    render: function (box) {
      var t = A.today(), mode = ui.weekMode, month = mode === 'month', start = weekStart(), end = D.addDays(start, 6), ps = D.parts(start), pe = D.parts(end), pm = D.parts(monthStart());
      var title = month ? D.MONTH_NAMES[pm.m - 1] + ' ' + pm.y : D.MONTH_SHORT[ps.m - 1] + ' ' + ps.d + ' \u2013 ' + (pe.m !== ps.m ? D.MONTH_SHORT[pe.m - 1] + ' ' : '') + pe.d + (pe.y !== D.parts(t).y ? ', ' + pe.y : '');
      var isNow = month ? monthStart() === D.startOfMonth(t) : start === D.startOfWeek(t, A.profile().weekStart);
      function shift(n) { if (month) ui.month = D.addMonths(monthStart(), n); else { ui.week = D.addDays(start, n * 7); if (ui.hourDay) ui.hourDay = D.addDays(ui.hourDay, n * 7); } A.render(); }
      function show(m) { return function () { ui.weekMode = m; if (m === 'month' && !ui.month) ui.month = D.startOfMonth(ui.week || t); closeEmpty(); S.change(function (s) { s.profile.weekView = m; }, { silent: true }); A.render(); }; }
      function jump(d) { if (month) ui.month = D.startOfMonth(d); ui.week = D.startOfWeek(d, A.profile().weekStart); ui.hourDay = d; A.render(); }
      var later = A.laterItems(), searching = !!ui.query.trim();
      var search = h('input.field', { id: 'search', type: 'search', placeholder: 'Search plan, goals, habits, workouts, journal', title: 'Searches the plan, goals, habits, workouts and journal. New words can be added to the plan.', 'aria-label': 'Search plan, goals, habits, workouts and journal, or add to the plan', value: ui.query, 'data-fk': 'search', dir: 'auto', autocomplete: 'off', enterkeyhint: 'search', maxlength: 1500, oninput: function () { ui.query = this.value; A.closePop(); A.render(); } });
      A.patch(box, h('div.weekview', null,
        h('div.bar', null,
          h('h1.title.fadein', null, searching ? 'Search' : A.dayButton({ fk: 'weekjump', date: month ? monthStart() : start <= t && t <= end ? t : start, text: title, title: 'Go to a day', label: 'Showing', pick: function (d) { if (d) jump(d); } })),
          h('div.bar-nav.fadein', null,
            h('button.icon-btn', { type: 'button', 'aria-label': month ? 'Month before' : 'Week before', 'data-fk': 'prev', disabled: searching, onclick: function () { shift(-1); } }, icon('left')),
            h('button.icon-btn', { type: 'button', 'aria-label': month ? 'Next month' : 'Next week', 'data-fk': 'next', disabled: searching, onclick: function () { shift(1); } }, icon('right')),
            h('button.btn', { type: 'button', text: month ? 'This month' : 'This week', 'data-fk': 'thisweek', disabled: isNow || searching, onclick: function () { ui.week = null; ui.month = null; ui.hourDay = null; A.render(); } })),
          h('div.seg.fadein', { role: 'group', 'aria-label': 'Show' }, [['week', 'List', 'modew'], ['hours', 'Hours', 'modeh'], ['month', 'Month', 'modem']].map(function (m) {
            return h('button', { type: 'button', text: m[1], 'aria-pressed': String(mode === m[0]), 'data-fk': m[2], onclick: show(m[0]) });
          })),
          h('label.searchbox.fadein', null, icon('search'), search)),
        h('div.week-body', null,
          h('section.glass.lens.board', { 'aria-label': searching ? 'Search results' : title }, searching ? drawSearch() : month ? drawMonth() : mode === 'hours' ? drawHours() : drawWeek()),
          h('div.wside', null,
            h('section.panel.glass.lens.later', { key: 'later', 'aria-label': 'Later', 'data-drop': 'later', 'data-type': 'form input' },
              h('div.head', null, h('h2', { text: 'Later' }), h('span.meta', { text: later.length ? String(later.length) : '' })),
              later.length ? h('ul.cards.scroll', null, later.map(function (o) { return card(o); })) : h('p.empty', { text: 'Things with no day yet.' }),
              addBox('later', null, 'Add to Later')),
            searching || month ? null : recap()))));
      settle();
    },
    minute: function () { if (!drag && !A.editing() && ui.weekMode === 'hours') A.render(); },
    resize: function () { if (phone() !== wasPhone) { wasPhone = phone(); scrolled = ''; A.render(); } },
    escape: function (target) {
      var fk = (target && target.getAttribute && target.getAttribute('data-fk')) || '';
      if (drag) finishDrag();
      if (target && target.id === 'search' && ui.query) ui.query = '';
      else if (fk === 'add-later') { boxes.later.clear(); target.value = ''; }
      else if (fk.indexOf('add-') === 0) { A.keep('add:' + fk.slice(4), null); delete boxes[fk.slice(4)]; }
      else closeEmpty();
      A.render();
    }
  };
})();

