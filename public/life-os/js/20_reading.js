
/* Reading: the book on the go, a shelf of covers and spines, a goal for the year, and an open book with turning pages. */
(function () {
  'use strict';
  var WP = window.WP, A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, K = WP.kit, ui = A.ui, turning = 0;
  function pc(b) { return Math.round(K.pct(b) * 100); }
  function get(id) { return A.byId(S.get().books, id); }
  function word(b, n) { return K.KINDS[b.kind][n === 1 ? 0 : 1]; }
  function where(b) { return b.kind === 'article' ? (b.shelf === 'done' ? 'Read' : 'Not read yet') : b.pages ? b.page + ' of ' + b.pages + ' ' + word(b, b.pages) : b.page ? b.page + ' ' + word(b, b.page) + ' so far' : 'No ' + word(b, 2) + ' logged yet'; }
  function log(id, n) {
    var u = A.change(function (s) { var b = A.byId(s.books, id); if (b) A.readMore(b, A.today(), n); }), b = get(id); if (!u) return;
    A.toast(b.shelf === 'done' ? 'You finished ' + b.title : n > 0 ? '+' + n + ' ' + word(b, n) : 'Now at ' + b.page, u);
  }
  function setPage(b, v) { var n = Math.round(+String(v).replace(/[^\d.]/g, '')); if (!(n >= 0 && n < 1e5) || v === '') return 'Type a page number.'; if (b.pages && n > b.pages) return 'This one has ' + b.pages + ' ' + word(b, 2) + '.'; if (n !== b.page) log(b.id, n - b.page); }
  function pageEdit(b, key) { return A.edit({ key: key, text: String(b.page), value: String(b.page), label: 'Where you are', kind: 'num', max: 6, title: 'Set where you are', save: function (v) { return setPage(b, v); } }); }
  function quick(b, fk) { var l = b.kind === 'book' ? [5, 10, 20] : [1]; return h('div.quick', { key: 'q' }, l.map(function (n) { return h('button.btn.small', { type: 'button', text: '+' + n, 'aria-label': 'Add ' + n + ' ' + word(b, n), 'data-fk': fk + n, onclick: function () { log(b.id, n); } }); })); }
  function bar(b) { return h('div.pbar', { key: 'bar', role: 'img', 'aria-label': pc(b) + ' percent' }, h('i', { style: 'width:' + pc(b) + '%' })); }
  function speed(b) { var p = K.pace(b, A.today()); return !p ? '' : p.left ? 'About ' + p.left + (p.left === 1 ? ' day' : ' days') + ' left at your pace' : Math.round(p.perDay) + ' ' + word(b, 2) + ' a day lately'; }

  /* the card on the homepage */
  A.bookCard = function (box) {
    var b = K.current(S.get().books);
    A.patch(box, b ? [A.book3(b, 'stand', { key: 'bk' + b.id, 'data-open': 1 }), h('div.bc-words', { key: 'w' }, h('small', { text: 'Reading now' }), h('button.headlink.bc-t', { type: 'button', text: b.title, dir: 'auto', 'data-fk': 'bc-open', onclick: function () { open(b.id); } }), h('span.dim', { text: b.author, dir: 'auto' }), h('span.grow'), h('p.bc-pc', null, h('b', { text: b.pages ? pc(b) : b.page }), h('span', { text: b.pages ? '%' : ' ' + word(b, b.page) })), bar(b), h('p.bc-at', null, b.pages ? ['Page ', pageEdit(b, 'bc-page'), ' of ' + b.pages] : where(b)), quick(b, 'bcq'))]
      : [h('div.book3.stand.ghost', { key: 'g' }, h('div.bk-in', null, h('div.cover', null, icon('reading')))), h('div.bc-words', { key: 'w' }, h('small', { text: 'Reading' }), h('b.bc-t', { text: 'What are you reading?' }), h('span.grow'), h('button.btn.lit', { type: 'button', 'data-fk': 'bc-add', text: 'Add a book', onclick: function () { edit(null, 'now'); } }))]);
    var k = box.querySelector('[data-open]'); if (k) k.onclick = function (e) { e.stopPropagation(); open(b.id); };
  };

  /* ================= the open book ================= */
  function sheets(b) {
    var notes = b.notes.slice().sort(function (x, y) { return (x.page || 1e6) - (y.page || 1e6) || (x.date < y.date ? -1 : 1); }), out = [['front', null], ['log', null]], i, cur = [], n = 0;
    notes.forEach(function (x) { var c = 1.6 + x.text.length / 34; if (cur.length && n + c > 13) { out.push(['notes', cur]); cur = []; n = 0; } cur.push(x); n += c; }); if (cur.length) out.push(['notes', cur]);
    out.push(['add', null]); if (out.length % 2) out.push(['blank', null]); return out;
  }
  function pageOf(b, p, no) {
    var t = A.today(), k = p[0], body, ln = b.notes.filter(function (n) { return n.line && n.text.length < 260; }).pop();
    if (k === 'front') body = [h('p.pg-kind', { text: { now: 'Reading now', want: 'Want to read', done: 'Finished' }[b.shelf] }), h('h2.pg-title', { text: b.title, dir: 'auto', style: 'font-size:' + Math.max(1.5, Math.min(3.1, 34 / Math.sqrt(b.title.length + 30) - 1.6)).toFixed(2) + 'rem' }), b.author ? h('p.pg-by', { text: b.author, dir: 'auto' }) : null, h('i.pg-rule'), ln ? h('p.pg-quote', { text: '\u201c' + ln.text + '\u201d', dir: 'auto' }) : null, ln && ln.page ? h('small', { text: 'page ' + ln.page }) : null, h('span.grow'),
      b.shelf === 'done' || b.rating ? h('div.stars', { role: 'group', 'aria-label': 'Rating' }, [1, 2, 3, 4, 5].map(function (n) { return h('button', { type: 'button', 'aria-label': n + ' of 5', 'aria-pressed': String(b.rating >= n), 'data-fk': 'st' + n, onclick: function () { A.change(function (s) { var x = A.byId(s.books, b.id); x.rating = x.rating === n ? null : n; }); } }, icon('star')); })) : null,
      h('p.pg-dates', { text: [b.started ? 'Started ' + D.label(b.started, null, { plain: true }) : '', b.finished ? 'finished ' + D.label(b.finished, null, { plain: true }) : ''].filter(Boolean).join(', ') })];
    else if (k === 'log') body = b.shelf === 'want' ? [h('p.pg-kind', { text: 'On your list' }), h('span.grow'), h('button.pg-btn', { type: 'button', 'data-fk': 'bk-start', text: 'Start reading', onclick: function () { move(b, 'now'); } }), h('span.grow')]
      : [h('p.pg-kind', { text: b.shelf === 'done' ? 'Read' : 'Where you are' }), h('p.pg-num', null, h('b', { text: b.pages ? pc(b) : b.page }), h('span', { text: b.pages ? '%' : ' ' + word(b, b.page) })), b.kind === 'article' ? null : h('p.pg-at', null, b.shelf === 'done' ? where(b) : [b.kind === 'book' ? 'Page ' : 'At ', pageEdit(b, 'bk-page'), b.pages ? ' of ' + b.pages : '']), bars(b, t), h('p.pg-dates', { text: b.shelf === 'now' ? speed(b) : '' }), h('span.grow'), b.shelf === 'now' ? h('div.pg-quick', null, (b.kind === 'book' ? [5, 10, 20] : b.kind === 'article' ? [] : [1]).map(function (n) { return h('button.pg-btn', { type: 'button', text: '+' + n, 'aria-label': 'Add ' + n + ' ' + word(b, n), 'data-fk': 'bkq' + n, onclick: function () { log(b.id, n); flutter(); } }); }), h('button.pg-btn', { type: 'button', text: 'Finished', 'data-fk': 'bk-done', onclick: function () { move(b, 'done'); } })) : h('div.pg-quick', null, h('button.pg-btn', { type: 'button', text: 'Read it again', 'data-fk': 'bk-again', onclick: function () { move(b, 'now', true); } }))];
    else if (k === 'notes') body = [h('ul.pg-notes', null, p[1].map(function (n) { return h('li' + (n.line ? '.line' : ''), { key: n.id }, A.edit({ key: 'n-' + n.id, text: n.text, value: n.text, label: n.line ? 'Favorite line' : 'Note', cls: 'fill', wrap: true, max: 4000, show: h('span', { text: n.line ? '\u201c' + n.text + '\u201d' : n.text, dir: 'auto' }), save: function (v) { var u = A.change(function (s) { var x = A.byId(s.books, b.id); if (v) x.notes.forEach(function (y) { if (y.id === n.id) y.text = v; }); else x.notes = x.notes.filter(function (y) { return y.id !== n.id; }); }); if (!v) A.toast('Note removed', u); } }), h('small', { text: n.page ? 'page ' + n.page : D.label(n.date, t).replace(/^\w+, /, '') })); }))];
    else if (k === 'add') body = [h('p.pg-kind', { text: b.notes.length ? 'Write another' : 'Notes and favorite lines' }), noteForm(b)];
    else body = [];
    return h('div.pg-in.p-' + k, null, body, h('span.pg-no', { text: k === 'blank' ? '' : no }));
  }
  var draft = { text: '', line: false };
  /* also when the book is closed with words still in the box, so nothing typed is lost */
  function keepNote(b, quiet) {
    var v = draft.text.trim(), at = /^p(?:age)?\.?\s*(\d{1,5})[:.,]?\s+/i.exec(v), u; if (!v || !b) return; if (at) v = v.slice(at[0].length); u = A.change(function (s) { var n = { id: S.uid(), text: v, date: A.today() }; if (draft.line) n.line = 1; if (at) n.page = +at[1]; else if (b.shelf === 'now' && b.page) n.page = b.page; A.byId(s.books, b.id).notes.push(n); }); draft.text = ''; if (!quiet) A.toast(draft.line ? 'Line saved' : 'Note saved', u);
  }
  window.addEventListener('pagehide', function () { if (draft.text) keepNote(get(openId), true); });
  function noteForm(b) {
    return h('form.pg-form', { onsubmit: function (e) { e.preventDefault(); keepNote(b); var a = this.querySelector('textarea'); if (a) a.value = ''; A.redraw(); } },
      h('textarea', { rows: 6, placeholder: draft.line ? 'A line worth keeping' : 'What stayed with you?', 'aria-label': 'Note', 'data-fk': 'bk-note', 'data-draft': true, maxlength: 4000, dir: 'auto', value: draft.text, oninput: function () { draft.text = this.value; } }),
      h('div.pg-quick', null, h('button.pg-btn', { type: 'button', 'aria-pressed': String(draft.line), 'data-fk': 'bk-line', text: 'Favorite line', onclick: function () { draft.line = !draft.line; A.redraw(); } }), h('button.pg-btn.dark', { type: 'submit', text: 'Save' })));
  }
  function bars(b, t) { var l = [], m = 1, i, d, n; for (i = 13; i >= 0; i--) { d = D.addDays(t, -i); n = b.log.reduce(function (k, x) { return k + (x.date === d ? x.n : 0); }, 0); l.push([d, n]); m = Math.max(m, n); } return h('div.pg-bars', { role: 'img', 'aria-label': 'Read each day, last 14 days' }, l.map(function (x) { return h('i', { title: D.label(x[0], t) + ', ' + Math.max(0, x[1]) + ' ' + word(b, x[1]), style: 'height:' + Math.max(3, Math.max(0, x[1]) / m * 100).toFixed(0) + '%', class: x[1] > 0 ? 'on' : null }); })); }
  function move(b, shelf, again) { var u = A.change(function (s) { var x = A.byId(s.books, b.id), t = A.today(); if (shelf === 'done') { if (x.pages > x.page) x.log.push({ id: S.uid(), date: t, n: x.pages - x.page }); A.finishBook(x, t); } else { x.shelf = shelf; if (shelf === 'now') { x.nowAt = Date.now(); ui.book = null; x.started = again ? t : x.started || t; x.finished = null; if (again) x.page = 0; } } }); A.toast({ now: 'Reading ' + b.title, done: 'You finished ' + b.title, want: 'Back on your list' }[shelf], u); }
  function flutter() { var s = document.querySelector('.spread'); if (s && !WP.glass.calm.matches) turn(1, true); }

  /* two still pages and one leaf that turns between them */
  var at = 0, openId = null;
  function open(id) {
    at = 0; turning = 0; openId = id; draft = { text: '', line: false };
    A.openSheet('Book', function (box) { box.classList.add('booksheet'); draw(box); A.onSheet(function () { draw(box); }); A.guardSheet(function () { keepNote(get(openId)); return false; }); }, 'book'); unfold(id);
  }
  /* one move: the closed book leaves its place, and its cover and first leaves swing over the spine until the spread lies open */
  function unfold(id) {
    var box = document.querySelector('.booksheet'), sp = box && box.querySelector('.spread'), lid = sp && sp.querySelector('.lid'), pg = sp && sp.querySelector('.pg.l'), src = null, T = 1250, all = [], bits = [], half, high, r, wide, sx, sy, tx, ty, hx, end, tilt;
    if (!lid || !lid.animate || WP.glass.calm.matches || document.documentElement.classList.contains('phone') || getComputedStyle(lid).display === 'none') return;
    [].forEach.call(document.querySelectorAll('[data-bk="' + id + '"]'), function (x) { var k = x.getBoundingClientRect(); if (!src && !box.contains(x) && k.width && k.right > 0 && k.left < innerWidth && k.bottom > 0 && k.top < innerHeight) src = x; });
    box.classList.add('opening'); r = sp.getBoundingClientRect(); half = r.width / 2; high = r.height; wide = high * 2 / 3;
    /* start with the size and place of the book that was pressed; a spine has no cover to start from, so it starts in the middle */
    var k = src ? src.getBoundingClientRect() : null, w0 = src ? src.offsetWidth : wide * .7, h0 = w0 * 1.5, cx = k ? k.left + k.width / 2 : r.left + half, cy = k ? k.top + k.height / 2 : r.top + high / 2;
    sx = w0 / half; sy = h0 / high; hx = half / 2 * sx; tx = cx - (r.left + half); ty = cy - (r.top + high / 2);
    lid.style.width = wide + 'px'; tilt = src ? [src.closest('.covers') ? 0 : 17, -26] : [8, -18];
    function bit(cls) { var x = h('div.' + cls, { 'aria-hidden': 'true' }); bits.push(x); return x; }
    function go(x, frames, ease, delay, len) { var a = x.animate(frames, { duration: (len || 1) * T, delay: (delay || 0) * T, easing: ease, fill: 'both' }); all.push(a); return a; }
    var glow = bit('ob-glow'), right = bit('ob.r'), left = bit('ob.l'), dark = bit('ob-dark'), side = src && bit('ob-side'), a = bit('ob-leaf'), b = bit('ob-leaf'), c = bit('ob-leaf'), E = 'cubic-bezier(.42,.04,.22,1)';
    a.style.zIndex = 6; b.style.zIndex = 5; c.style.zIndex = 4; sp.insertBefore(right, sp.firstChild); sp.insertBefore(glow, sp.firstChild); [left, dark, a, b, c, side].forEach(function (x) { if (x) sp.appendChild(x); });
    function place(x, y, m, rx, ry, a1, a2) { return 'translate(' + x + 'px,' + y + 'px) perspective(1300px) rotateX(' + rx + 'deg) rotateY(' + ry + 'deg) translateX(' + -m + 'px) scale(' + a1 + ',' + a2 + ')'; }
    end = go(sp, [{ transform: place(tx, ty, hx, tilt[0], tilt[1], sx, sy) }, { transform: place(0, 0, 0, 0, 0, 1, 1) }], 'cubic-bezier(.4,0,.16,1)', 0, 1);
    if (!src) go(sp, [{ opacity: 0 }, { opacity: 1 }], 'linear', 0, .14); else src.animate([{ opacity: 0 }, { opacity: 0, offset: .9 }, { opacity: 1 }], { duration: T });
    /* swing(x, true): seen from the front, gone after the half turn. The left side is the same swing seen from behind */
    function swing(x, front, delay, len, wide) {
      var y = wide ? ' scaleX(' + wide + ')' : '';
      go(x, front === false ? [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(0deg)' }] : [{ transform: 'rotateY(0deg)' + y }, { transform: 'rotateY(-180deg)' + y }], E, delay, len);
      if (front != null) go(x, [{ opacity: front ? 1 : 0, offset: 0 }, { opacity: front ? 1 : 0, offset: .5 }, { opacity: front ? 0 : 1, offset: .5 }, { opacity: front ? 0 : 1, offset: 1 }], E, delay, len);
    }
    swing(lid, true, .06, .8, half / wide); swing(left, false, .06, .8); swing(a, null, .1, .81); swing(b, null, .14, .82); swing(c, true, .18, .82); swing(pg, false, .18, .82);
    /* the thickness of the closed book goes out of sight as it turns to face you */
    if (side) go(side, [{ transform: 'scaleX(1.12)' }, { transform: 'scaleX(0)' }], 'cubic-bezier(.4,0,.5,1)', 0, .42);
    go(dark, [{ opacity: 1 }, { opacity: 0 }], 'ease-out', .2, .7); go(glow, [{ opacity: 0 }, { opacity: 1 }], 'ease-in', .55, .45);
    end.onfinish = end.oncancel = function () { end.onfinish = end.oncancel = null; bits.forEach(function (x) { x.remove(); }); box.classList.remove('opening'); /* the page buttons show once they work */ box.querySelector('.bk-nav').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease' }); all.forEach(function (x) { x.cancel(); }); lid.style.width = ''; };
  }
  A.openBook = open;
  function draw(box) {
    var b = get(openId), l, n, phone = document.documentElement.classList.contains('phone'); if (!b) { A.closeSheet(); return; } l = sheets(b); n = l.length; if (at > n - 2) at = Math.max(0, n - 2);
    if (turning) return;
    var c = A.cover(b, { key: 'lid', class: 'cover cv' + A.coverLook(b) % 8 + ' lid' });
    A.patch(box, h('div.bk-top', { key: 'top' }, h('button.btn.small', { type: 'button', 'data-fk': 'bk-edit', text: 'Change details', onclick: function () { keepNote(b); edit(b.id); } }), h('span.grow'), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', 'data-fk': 'sh-x', onclick: A.leaveSheet }, icon('x'))),
      h('div.spread', { key: 'sp', style: c.getAttribute('style') }, h('div.pg.l', { key: 'l' }, pageOf(b, l[at], at + 1)), h('div.pg.r', { key: 'r' }, pageOf(b, l[at + 1], at + 2)), c),
      h('div.bk-nav', { key: 'n' }, h('button.icon-btn', { type: 'button', 'aria-label': 'Page back', 'data-fk': 'bk-prev', disabled: at === 0, onclick: function () { turn(-1); } }, icon('left')), h('span.dim', { text: at === 0 ? 'Your notes are on the next pages' : 'Pages ' + (at + 1) + ' and ' + (at + 2) + ' of ' + n }), h('button.icon-btn', { type: 'button', 'aria-label': 'Next page', 'data-fk': 'bk-next', disabled: at + 2 >= n, onclick: function () { turn(1); } }, icon('right'))));
  }
  function turn(by, fake) {
    var sp = document.querySelector('.spread'), box = sp && sp.closest('.sheet-box'), b = get(openId), l, leaf, a, to, k = Date.now(); if (!sp || turning || box.classList.contains('opening')) return;   /* no page turns until the book lies open */
    l = sheets(b); to = fake ? at : at + by * 2; if (to < 0 || to >= l.length) return;
    if (WP.glass.calm.matches || document.documentElement.classList.contains('phone')) { at = to; draw(box); return; }
    /* the front of the leaf is the page that goes away, its back is the page that comes */
    leaf = h('div.leaf', { 'aria-hidden': 'true' }, h('div.pg.r.pgside', null, pageOf(b, l[by > 0 ? at + 1 : to + 1], '')), h('div.pg.l.pgside.back', null, pageOf(b, l[by > 0 ? to : at], '')));
    at = to; if (!fake) { A.patch(sp.querySelector('.pg.' + (by > 0 ? 'r' : 'l')), pageOf(b, l[by > 0 ? to + 1 : to], to + (by > 0 ? 2 : 1))); }
    sp.appendChild(leaf); turning = k;
    a = leaf.animate([{ transform: 'rotateY(' + (by > 0 ? 0 : -180) + 'deg) skewY(0)' }, { transform: 'rotateY(-90deg) skewY(' + (by > 0 ? -1.6 : 1.6) + 'deg)' }, { transform: 'rotateY(' + (by > 0 ? -180 : 0) + 'deg) skewY(0)' }], { duration: fake ? 620 : 820, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both' });
    /* the side facing away is hidden by hand at the half turn: some browsers draw it, mirrored, through the page */
    [].forEach.call(leaf.children, function (x, i) { var y = (i === 0) === by > 0 ? 1 : 0; x.animate([{ opacity: y, offset: 0 }, { opacity: y, offset: .5 }, { opacity: 1 - y, offset: .5 }, { opacity: 1 - y, offset: 1 }], { duration: fake ? 620 : 820, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both' }); });
    a.onfinish = a.oncancel = function () { if (turning === k) turning = 0; leaf.remove(); if (box.isConnected) draw(box); };
  }

  /* ---- add or change ---- */
  var KINDN = [['book', 'Book'], ['course', 'Course'], ['podcast', 'Podcast'], ['article', 'Article']];
  function edit(id, shelf) {
    var b = id && get(id), f = b ? { title: b.title, author: b.author, pages: b.pages || '', kind: b.kind, shelf: b.shelf, look: b.look } : { title: '', author: '', pages: '', kind: 'book', shelf: shelf || 'want', look: null };
    A.openSheet(b ? 'Change details' : 'Add something to read', function (box) {
      function done() { if (b) open(b.id); else A.closeSheet(); }
      function save() {
        var n = Math.round(+String(f.pages).replace(/[^\d]/g, '')) || 0, u, made; if (!f.title.trim()) { A.toast('It needs a title'); return; }
        u = A.change(function (s) { var x = b ? A.byId(s.books, b.id) : (made = A.newBook(s, { title: '', unit: f.kind })); x.title = K.title(f.title).slice(0, 300); x.author = f.author.trim().slice(0, 200); x.pages = n < 1e5 ? n : 0; if (x.pages && x.page > x.pages) x.page = x.pages; x.kind = f.kind; x.look = f.look; if (!b) { x.shelf = f.shelf; if (f.shelf === 'want') x.started = null; if (f.shelf === 'done') A.finishBook(x, A.today()); ui.book = null; } });
        done(); if (u) A.toast(b ? 'Saved' : K.title(f.title) + ' is on your shelf', u);
      }
      function field(k, ph, cls) { return h('input.field' + (cls || ''), { type: 'text', inputmode: k === 'pages' ? 'numeric' : null, value: f[k], placeholder: ph, 'aria-label': ph, 'data-fk': 'be-' + k, 'data-draft': true, maxlength: 300, dir: 'auto', autocomplete: 'off', oninput: function () { f[k] = this.value; if (k !== 'pages') art(); }, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } } }); }
      function show() { return A.book3({ title: K.title(f.title) || 'Your title', author: f.author, look: f.look, pages: +f.pages || 0 }, 'stand', { key: 'pv' }); }
      function art() { A.patch(box.querySelector('.be-art'), show()); }
      function draw() {
        A.patch(box, h('div.sheet-head', { key: 'h' }, h('h2', { text: b ? 'Change details' : 'Add to your shelf' }), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', 'data-fk': 'sh-x', onclick: function () { A.leaveTo(done); } }, icon('x'))),
          h('div.book-edit', { key: 'e' }, h('div', { key: 'a' }, h('div.be-art', null, show()), h('button.btn.small', { type: 'button', text: 'Another cover', 'data-fk': 'be-look', onclick: function () { f.look = ((f.look == null ? A.coverLook({ title: K.title(f.title) || 'Your title' }) : f.look) + 13) % 64; draw(); } })),
            h('div.supp-form', { key: 'f' }, h('div.seg', { role: 'group', 'aria-label': 'Kind' }, KINDN.map(function (k) { return h('button', { type: 'button', text: k[1], 'aria-pressed': String(f.kind === k[0]), 'data-fk': 'be-k' + k[0], onclick: function () { f.kind = k[0]; draw(); } }); })), field('title', 'Title'), field('author', { book: 'Author', course: 'Teacher or school', podcast: 'Host', article: 'Writer or site' }[f.kind]), f.kind === 'article' ? null : field('pages', 'How many ' + K.KINDS[f.kind][1]),
              b ? null : h('div.seg', { role: 'group', 'aria-label': 'Shelf' }, [['now', 'Reading now'], ['want', 'Want to read'], ['done', 'Finished']].map(function (k) { return h('button', { type: 'button', text: k[1], 'aria-pressed': String(f.shelf === k[0]), 'data-fk': 'be-s' + k[0], onclick: function () { f.shelf = k[0]; draw(); } }); })))),
          h('div.sheet-foot', { key: 'z' }, b ? h('button.btn.danger', { type: 'button', text: 'Remove', onclick: function () { var u = A.change(function (s) { s.books = s.books.filter(function (x) { return x.id !== b.id; }); }); A.closeSheet(); A.toast(b.title + ' removed', u); } }) : null, h('span.grow'), h('button.btn.lit', { type: 'button', text: b ? 'Save' : 'Add', 'data-fk': 'be-save', onclick: save })));
      }
      draw(); if (!b && !A.touched()) setTimeout(function () { var i = box.querySelector('input'); if (i) i.focus(); }, 30);
      A.askFirst({ fresh: !b, now: function () { return JSON.stringify([f.title.trim(), f.author.trim(), String(f.pages).trim(), f.kind, f.shelf, f.look]); }, save: save, redraw: draw, leave: done });
    }, 'bookedit');
  }
  A.editBook = edit;

  /* ================= the shelf ================= */
  function goalLine(y) {
    var t = A.today(), p = A.profile(), g = A.edit({ key: 'bgoal', text: p.bookGoal ? String(p.bookGoal) : 'Set a goal', value: p.bookGoal || '', label: 'Books to finish this year', kind: 'num', max: 4, title: 'Books to finish this year', save: function (v) { var n = Math.round(+v); if (v && !(n >= 1 && n <= 1000)) return 'Pick a number from 1 to 1,000.'; A.change(function (s) { s.profile.bookGoal = v ? n : null; }); } });
    return h('div.ygoal', { key: 'y' }, h('b', { text: y.done }), h('span', null, p.bookGoal ? ['of ', g, ' books in ' + t.slice(0, 4)] : [(y.done === 1 ? 'book' : 'books') + ' finished in ' + t.slice(0, 4) + '. ', g]), p.bookGoal ? h('em', { text: y.done >= y.goal ? 'Goal reached' : y.diff > 0 ? y.diff + ' ahead' : y.diff < 0 ? -y.diff + ' behind' : 'On pace' }) : null);
  }
  A.views.reading = {
    render: function (box) {
      var s = S.get(), l = s.books, now = l.filter(function (b) { return b.shelf === 'now'; }), cur = (ui.book && now.filter(function (b) { return b.id === ui.book; })[0]) || K.current(l), want = l.filter(function (b) { return b.shelf === 'want'; }), done = l.filter(function (b) { return b.shelf === 'done'; }).sort(function (a, b) { return (a.finished || '') < (b.finished || '') ? 1 : -1; }), y = K.yearly(l, A.profile().bookGoal || 0, A.today());
      A.patch(box, h('div.pageview.readview', null,
        h('div.bar', { key: 'bar' }, h('h1.title.fadein', { text: 'Reading' }), l.length ? goalLine(y) : null, h('span.grow'), h('button.btn.lit', { type: 'button', 'data-fk': 'rd-add', onclick: function () { edit(null, l.length ? 'want' : 'now'); } }, icon('plus'), 'Add')),
        l.length ? h('div.readgrid', { key: 'g' },
          h('section.panel.glass.lens.nowbook', { key: 'now', 'aria-label': 'Reading now' }, cur ? [h('button.bookbtn', { type: 'button', key: 'b' + cur.id, 'data-fk': 'nb-open', 'aria-label': 'Open ' + cur.title, onclick: function () { open(cur.id); } }, A.book3(cur, 'hero')),
            h('div.nb-words', { key: 'w' }, h('h2.nb-t', { text: cur.title, dir: 'auto' }), h('p.dim', { text: cur.author, dir: 'auto' }), h('div.nb-prog', null, h('p.bc-pc', null, h('b', { text: cur.pages ? pc(cur) : cur.page }), h('span', { text: cur.pages ? '%' : ' ' + word(cur, cur.page) })), h('p.bc-at', null, h('span', null, cur.pages ? [cur.kind === 'book' ? 'Page ' : 'At ', pageEdit(cur, 'nb-page'), ' of ' + cur.pages] : where(cur)), h('br'), speed(cur))), bar(cur), h('div.nb-act', null, quick(cur, 'nbq'), h('button.btn.small', { type: 'button', text: 'Open the book', 'data-fk': 'nb-open2', onclick: function () { open(cur.id); } })),
              now.length > 1 ? h('div.others', null, now.filter(function (b) { return b !== cur; }).slice(0, 4).map(function (b) { return h('button', { type: 'button', key: b.id, title: b.title, 'aria-label': 'Show ' + b.title, 'data-fk': 'ob-' + b.id, onclick: function () { ui.book = b.id; A.render(); } }, A.cover(b)); })) : null)]
            : h('div.empty', { key: 'e' }, h('p', { text: want.length ? 'Pick your next one from the shelf.' : 'Nothing open right now.' }), h('button.btn.lit', { type: 'button', text: 'Add a book', onclick: function () { edit(null, 'now'); } }))),
          h('section.panel.glass.lens.shelfp', { key: 'want', 'aria-label': 'Want to read' }, h('div.head', null, h('h2', { text: 'Want to read' }), h('span.meta', { text: want.length || '' })), want.length ? h('ul.covers', { 'data-sk': 'want' }, want.map(function (b) { return h('li', { key: b.id }, h('button.bookbtn', { type: 'button', 'data-fk': 'wb-' + b.id, 'aria-label': b.title, title: b.title, onclick: function () { open(b.id); } }, A.book3(b, 'stand'))); })) : h('div.empty', null, h('button.example', { type: 'button', text: 'want to read Dune', onclick: function () { A.jumpToAsk(); A.fillSay('want to read Dune'); } })), h('i.ledge')),
          h('section.panel.glass.lens.shelfp.donep', { key: 'done', 'aria-label': 'Finished' }, h('div.head', null, h('h2', { text: 'Finished' }), h('span.meta', { text: done.length || '' })), done.length ? h('ul.spines', { 'data-sk': 'done' }, done.map(function (b) { var x = A.spine(b); return h('li', { key: b.id }, h('button.spine.k' + x.kind, { type: 'button', style: x.style, 'data-fk': 'db-' + b.id, title: b.title + (b.author ? ', ' + b.author : '') + (b.rating ? ', ' + b.rating + ' of 5' : ''), 'aria-label': b.title, onclick: function () { open(b.id); } }, h('span', { text: b.title.split(/:\s/)[0], dir: 'auto' }), b.rating ? h('em', { 'aria-hidden': 'true' }, icon('star'), String(b.rating)) : null)); })) : h('div.empty', null, h('p', { text: 'Finished books stand here.' })), h('i.ledge')))
        : h('div.bigempty.glass.lens', { key: 'e' }, h('div.fan.books', { 'aria-hidden': 'true' }, [['The one on your nightstand', 9], ['Your next book', 29], ['That one from a friend', 48]].map(function (x) { return A.book3({ title: x[0], author: '', look: x[1] }, 'stand', { key: x[0] }); })), h('h2', { text: 'What are you reading?' }), h('button.btn.lit', { type: 'button', 'data-fk': 'rd-first', text: 'Add your first book', onclick: function () { edit(null, 'now'); } }), h('button.link', { type: 'button', text: 'or type \u201cstarted Dune by Frank Herbert\u201d', onclick: function () { A.jumpToAsk(); A.fillSay('started Dune by Frank Herbert'); } }))));
      Array.prototype.forEach.call(box.querySelectorAll('.nowbook'), function (n) { WP.glass.refresh(n); });
    },
    reset: function () { ui.book = null; }
  };
})();

