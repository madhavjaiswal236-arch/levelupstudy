
/* Dates, repeats and streaks. Plain date strings (YYYY-MM-DD) and minutes since
   midnight, so clock changes can never shift a day. Runs in the browser and in Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.WP = root.WP || {}).dates = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DAY = 864e5;
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var NTH_NAMES = ['first', 'second', 'third', 'fourth'];
  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function fromDate(dt) { return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }
  function parts(s) { return { y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10) }; }
  function toUTC(s) { var p = parts(s); return Date.UTC(p.y, p.m - 1, p.d); }
  function fromUTC(ms) { var d = new Date(ms); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  function addDays(s, n) { return fromUTC(toUTC(s) + n * DAY); }
  function diffDays(a, b) { return Math.round((toUTC(b) - toUTC(a)) / DAY); }
  function dow(s) { return new Date(toUTC(s)).getUTCDay(); }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function isValid(y, m, d) { return y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m); }
  function isDateStr(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)); }
  function addMonths(s, n) {
    var p = parts(s), t = p.y * 12 + (p.m - 1) + n, y = Math.floor(t / 12), m = t - y * 12 + 1;
    return ymd(y, m, Math.min(p.d, daysInMonth(y, m)));
  }
  function startOfWeek(s, weekStart) { return addDays(s, -((dow(s) - (weekStart || 0) + 7) % 7)); }
  function startOfMonth(s) { return s.slice(0, 8) + '01'; }
  function toLocal(s, minutes) { var p = parts(s); return new Date(p.y, p.m - 1, p.d, 0, minutes || 0); }
  function dayOfYear(s) { return diffDays(s.slice(0, 4) + '-01-01', s) + 1; }
  function daysInYear(y) { return isValid(y, 2, 29) ? 366 : 365; }

  /* ---- words ---- */
  function fmtTime(min, clock) {
    if (min == null) return '';
    var h = Math.floor(min / 60) % 24, m = min % 60;
    if (clock === 24) return pad(h) + ':' + pad(m);
    return ((h + 11) % 12 + 1) + ':' + pad(m) + (h < 12 ? ' AM' : ' PM');
  }
  function fmtDur(min) {
    if (!min) return '';
    var h = Math.floor(min / 60), m = min % 60;
    return (h ? h + ' hr' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : '');
  }
  function ordinal(n) { var v = n % 100; return n + (v > 10 && v < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][Math.min(n % 10, 4) % 4]); }
  function label(s, today, opts) {
    opts = opts || {};
    if (!s) return 'Later';
    if (today && !opts.plain) {
      var k = diffDays(today, s);
      if (k === 0) return 'Today';
      if (k === 1) return 'Tomorrow';
      if (k === -1) return 'Yesterday';
    }
    var p = parts(s), out = (opts.long ? DAY_NAMES : DAY_SHORT)[dow(s)] + ', ' + (opts.long ? MONTH_NAMES : MONTH_SHORT)[p.m - 1] + ' ' + p.d;
    if (opts.year || (today && Math.abs(diffDays(today, s)) > 300)) out += ', ' + p.y;
    return out;
  }
  function joinWords(list) {
    if (list.length < 2) return list.join('');
    return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }
  function repeatText(r, start) {
    if (!r) return '';
    if (r.until) { var o = JSON.parse(JSON.stringify(r)), e = parts(r.until); delete o.until; return repeatText(o, start) + ' until ' + MONTH_SHORT[e.m - 1] + ' ' + e.d; }
    var n = r.every || 1, days;
    if (r.freq === 'day') return n === 1 ? 'Every day' : n === 2 ? 'Every other day' : 'Every ' + n + ' days';
    if (r.freq === 'week') {
      days = (r.days && r.days.length ? r.days : (start ? [dow(start)] : [])).slice().sort();
      var pre = n === 1 ? 'Every ' : n === 2 ? 'Every other ' : 'Every ' + n + ' weeks on ';
      if (days.length === 7 && n === 1) return 'Every day';
      if (days.length === 6 && n === 1) return 'Every day except ' + DAY_SHORT[[0, 1, 2, 3, 4, 5, 6].filter(function (d) { return days.indexOf(d) < 0; })[0]];
      if (days.join() === '1,2,3,4,5') return n === 1 ? 'Every weekday' : pre + 'weekdays';
      if (days.join() === '0,6') return n === 1 ? 'Every weekend' : pre + 'weekends';
      if (!days.length) return n === 1 ? 'Every week' : 'Every ' + n + ' weeks';
      return pre + joinWords(days.map(function (d) { return DAY_SHORT[d]; }));
    }
    if (r.freq === 'month') {
      var dom = r.nth ? 'the ' + (r.nth < 0 ? 'last' : NTH_NAMES[r.nth - 1]) + ' ' + DAY_NAMES[r.wd] : r.dom === 'last' ? 'the last day' : 'the ' + ordinal(r.dom || (start ? parts(start).d : 1));
      return (n === 1 ? 'Every month on ' : 'Every ' + n + ' months on ') + dom;
    }
    if (r.freq === 'year') return n === 1 ? 'Every year' : 'Every ' + n + ' years';
    return '';
  }

  /* ---- repeats ---- */
  function occursOn(item, date) {
    if (!item || !item.date) return false;
    var r = item.repeat;
    if (!r) return item.end ? date >= item.date && date <= item.end : item.date === date;
    if (date < item.date) return false;
    if (r.until && date > r.until) return false;
    if (item.skip && item.skip.indexOf(date) >= 0) return false;
    var every = r.every || 1, a, b;
    if (r.freq === 'day') return diffDays(item.date, date) % every === 0;
    if (r.freq === 'week') {
      var days = r.days && r.days.length ? r.days : [dow(item.date)];
      if (days.indexOf(dow(date)) < 0) return false;
      if (every === 1) return true;
      return (diffDays(startOfWeek(item.date, 1), startOfWeek(date, 1)) / 7) % every === 0;
    }
    a = parts(item.date); b = parts(date);
    if (r.freq === 'month') {
      if (((b.y - a.y) * 12 + (b.m - a.m)) % every) return false;
      var last = daysInMonth(b.y, b.m);
      if (r.nth) return dow(date) === r.wd && (r.nth < 0 ? b.d + 7 > last : Math.ceil(b.d / 7) === r.nth);
      return b.d === (r.dom === 'last' ? last : Math.min(r.dom || a.d, last));
    }
    if (r.freq === 'year') {
      if ((b.y - a.y) % every || b.m !== a.m) return false;
      return b.d === Math.min(a.d, daysInMonth(b.y, b.m));
    }
    return false;
  }
  /* First day on or after `from` that a rule can start on. */
  function firstStart(r, from) {
    var d = from, i;
    for (i = 0; i < 800; i++, d = addDays(d, 1)) {
      if (r.freq === 'day' || r.freq === 'year') return d;
      if (r.freq === 'week') { if (!r.days || !r.days.length || r.days.indexOf(dow(d)) >= 0) return d; }
      else if (r.freq === 'month') {
        var p = parts(d), last = daysInMonth(p.y, p.m);
        if (r.nth) { if (dow(d) === r.wd && (r.nth < 0 ? p.d + 7 > last : Math.ceil(p.d / 7) === r.nth)) return d; }
        else if (p.d === (r.dom === 'last' ? last : Math.min(r.dom || p.d, last))) return d;
      }
    }
    return from;
  }
  function nextOccurrence(item, from, limit) {
    if (!item.date) return null;
    if (!item.repeat) return item.date >= from ? item.date : null;
    var d = from < item.date ? item.date : from, i;
    for (i = 0; i < (limit || 1500); i++, d = addDays(d, 1)) if (occursOn(item, d)) return d;
    return null;
  }

  /* The 2nd Tuesday of a month, or the last one with nth = -1. */
  function nthDate(y, m, nth, wd) {
    var dim = daysInMonth(y, m), d, c = 0;
    if (nth < 0) { for (d = dim; d > dim - 7; d--) if (dow(ymd(y, m, d)) === wd) return ymd(y, m, d); }
    for (d = 1; d <= dim; d++) if (dow(ymd(y, m, d)) === wd && ++c === nth) return ymd(y, m, d);
    return null;
  }
  /* A repeating thing shown on `from` is moved to `to`: the rule follows, so Mondays become Wednesdays. */
  function shiftRule(r, from, to) {
    var o = JSON.parse(JSON.stringify(r)), p = parts(to), dim = daysInMonth(p.y, p.m), n = Math.ceil(p.d / 7);
    if (from === to) return o;
    if (o.freq === 'week') {
      var days = (o.days && o.days.length ? o.days : [dow(from)]).filter(function (d) { return d !== dow(from); });
      if (days.indexOf(dow(to)) < 0) days.push(dow(to));
      o.days = days.sort();
    } else if (o.freq === 'month') {
      if (o.nth) { o.wd = dow(to); o.nth = (o.nth < 0 && p.d + 7 > dim) || n > 4 ? -1 : n; }
      else if (!(o.dom === 'last' && p.d === dim)) o.dom = p.d;
    }
    if (o.until && o.until < to) delete o.until;
    return o;
  }
  /* Something that lasts several days has its hour on the first day only. */
  function timeOn(item, date) { return item.end && date && date !== item.date ? null : item.time == null ? null : item.time; }
  /* Things at the same time stand side by side. list: [{ start, end }] in minutes. Gives each one a lane and how many lanes its group has. */
  function lanes(list) {
    var order = list.map(function (x, i) { return { i: i, s: x.start, e: Math.max(x.end, x.start + 1) }; }).sort(function (a, b) { return a.s - b.s || b.e - a.e || a.i - b.i; });
    var out = [], group = [], ends = [], until = -1;
    function close() { group.forEach(function (g) { out[g.i].of = ends.length; }); group = []; ends = []; until = -1; }
    order.forEach(function (g) {
      if (group.length && g.s >= until) close();
      var k = 0; while (k < ends.length && ends[k] > g.s) k++;
      ends[k] = g.e; until = Math.max(until, g.e); group.push(g); out[g.i] = { lane: k, of: 1 };
    });
    close();
    return out;
  }
  /* What really happened in one week. Days that have not come yet are not counted. */
  function weekNumbers(state, start, today) {
    var end = addDays(start, 6), last = end < today ? end : today, o = { done: 0, kept: 0, due: 0, water: 0, waterDays: 0, focus: 0, open: [] }, d, n;
    function inside(x) { return x && x >= start && x <= end; }
    state.items.forEach(function (it) {
      if (it.repeat) Object.keys(it.doneOn || {}).forEach(function (x) { if (inside(x)) o.done++; });
      else if (it.done) { if (inside(it.doneAt || it.date)) o.done++; }
      else if (inside(it.date) && !it.cal && ((it.end || it.date) < today || (end < today))) o.open.push(it.id);
    });
    state.habits.forEach(function (h) {
      for (n = 0, d = start; n < 7 && d <= last; n++, d = addDays(d, 1)) {
        if (h.log[d]) o.kept++;
        if (h.log[d] || (scheduled(h, d) && d >= h.created)) o.due++;
      }
    });
    for (n = 0, d = start; n < 7; n++, d = addDays(d, 1)) if ((state.water[d] || []).length) { o.waterDays++; state.water[d].forEach(function (e) { o.water += e.ml; }); }
    state.focus.sessions.forEach(function (f) { if (inside(f.date)) o.focus += f.minutes; });
    if (o.waterDays) o.water = o.water / o.waterDays;
    o.any = !!(o.done || o.kept || o.waterDays || o.focus);
    return o;
  }
  /* Days people know by name. */
  function dayName(s) { return s.slice(5) === '01-01' ? 'New Year\u2019s Day' : ''; }
  /* How many days a thing covers. */
  function spanDays(item) { return item && item.date && item.end && !item.repeat && item.end > item.date ? diffDays(item.date, item.end) + 1 : 1; }

  /* ---- habits ---- */
  function scheduled(h, date) { return !h.days || !h.days.length || h.days.length === 7 || h.days.indexOf(dow(date)) >= 0; }
  function streak(h, today) {
    var log = h.log || {}, d = today, n = 0, i;
    if (!log[d]) d = addDays(d, -1);
    for (i = 0; i < 4000; i++, d = addDays(d, -1)) {
      if (h.created && d < h.created && !log[d]) break;
      if (log[d]) { n++; continue; }
      if (scheduled(h, d)) break;
    }
    return n;
  }
  function bestStreak(h, today) {
    var log = h.log || {}, keys = Object.keys(log).sort();
    if (!keys.length) return 0;
    var d = keys[0], best = 0, run = 0, guard = 0;
    for (; d <= today && guard < 4000; d = addDays(d, 1), guard++) {
      if (log[d]) { run++; if (run > best) best = run; }
      else if (scheduled(h, d)) run = 0;
    }
    return best;
  }

  return {
    DAY_NAMES: DAY_NAMES, DAY_SHORT: DAY_SHORT, NTH_NAMES: NTH_NAMES, nthDate: nthDate, shiftRule: shiftRule, spanDays: spanDays, timeOn: timeOn, lanes: lanes, weekNumbers: weekNumbers, dayName: dayName, MONTH_NAMES: MONTH_NAMES, MONTH_SHORT: MONTH_SHORT,
    pad: pad, ymd: ymd, fromDate: fromDate, parts: parts, addDays: addDays, diffDays: diffDays, dow: dow,
    daysInMonth: daysInMonth, isValid: isValid, isDateStr: isDateStr, addMonths: addMonths, startOfWeek: startOfWeek,
    startOfMonth: startOfMonth, toLocal: toLocal, dayOfYear: dayOfYear, daysInYear: daysInYear,
    fmtTime: fmtTime, fmtDur: fmtDur, ordinal: ordinal, label: label, joinWords: joinWords, repeatText: repeatText,
    occursOn: occursOn, firstStart: firstStart, nextOccurrence: nextOccurrence,
    scheduled: scheduled, streak: streak, bestStreak: bestStreak
  };
});

