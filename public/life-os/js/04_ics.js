
/* Calendar files (.ics): read events in, write the plan out. Browser and Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'));
  else (root.WP = root.WP || {}).ics = factory(root.WP.dates);
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  var BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  function unesc(v) { return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\s+/g, ' ').trim(); }
  function esc(v) { return String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }

  /* "20270114", "20270114T140000", "20270114T140000Z" -> { date, time } in local wall time */
  function stamp(v) {
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(String(v).trim());
    if (!m || !D.isValid(+m[1], +m[2], +m[3])) return null;
    if (m[4] == null) return { date: D.ymd(+m[1], +m[2], +m[3]), time: null };
    if (m[7]) {
      var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
      return { date: D.fromDate(dt), time: dt.getHours() * 60 + dt.getMinutes() };
    }
    if (+m[4] > 23 || +m[5] > 59) return null;
    return { date: D.ymd(+m[1], +m[2], +m[3]), time: +m[4] * 60 + (+m[5]) };
  }
  function duration(v) {
    var m = /^[+]?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
    if (!m) return null;
    return (+(m[1] || 0)) * 10080 + (+(m[2] || 0)) * 1440 + (+(m[3] || 0)) * 60 + (+(m[4] || 0));
  }
  function rrule(v, start) {
    var o = {}, r, n;
    String(v).split(';').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i).toUpperCase()] = kv.slice(i + 1); });
    var freq = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[(o.FREQ || '').toUpperCase()];
    if (!freq) return null;
    r = { freq: freq };
    n = parseInt(o.INTERVAL, 10); if (n > 1) r.every = n;
    if (freq === 'week') {
      var days = (o.BYDAY || '').split(',').map(function (d) { return BYDAY.indexOf(d.replace(/[^A-Z]/gi, '').toUpperCase()); }).filter(function (k) { return k >= 0; });
      r.days = days.length ? days.sort() : [D.dow(start)];
    }
    if (freq === 'month') {
      /* "first Tuesday": BYDAY=1TU, or BYDAY=TU with BYSETPOS=1. "last Friday": -1FR */
      var by = /^([+-]?\d)?([A-Z]{2})$/i.exec((o.BYDAY || '').trim()), pos = by ? parseInt(by[1] || o.BYSETPOS, 10) : NaN, wd = by ? BYDAY.indexOf(by[2].toUpperCase()) : -1;
      n = parseInt(o.BYMONTHDAY, 10);
      if (wd >= 0 && (pos === -1 || (pos >= 1 && pos <= 4))) { r.nth = pos; r.wd = wd; }
      else if (wd >= 0 && pos === 5) { r.nth = -1; r.wd = wd; }
      else r.dom = n === -1 ? 'last' : (n >= 1 && n <= 31 ? n : D.parts(start).d);
    }
    if (o.UNTIL) { var u = stamp(o.UNTIL); if (u) r.until = u.date; }
    else if (o.COUNT) {
      var count = parseInt(o.COUNT, 10), probe = { date: start, repeat: r }, d = start, seen = 0, guard = 0;
      for (; count > 0 && guard < 8000; guard++, d = D.addDays(d, 1)) if (D.occursOn(probe, d)) { seen++; if (seen === count) { r.until = d; break; } }
    }
    return r;
  }

  function parseICS(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    var out = [], ev = null, depth = 0;
    lines.forEach(function (line) {
      var i = line.indexOf(':'); if (i < 0) return;
      var head = line.slice(0, i), val = line.slice(i + 1), name = head.split(';')[0].toUpperCase();
      if (name === 'BEGIN') { if (val.toUpperCase() === 'VEVENT') ev = { ex: [] }; else if (ev) depth++; return; }
      if (name === 'END') {
        if (val.toUpperCase() === 'VEVENT' && ev) { out.push(ev); ev = null; depth = 0; } else if (ev && depth) depth--;
        return;
      }
      if (!ev || depth) return;
      if (name === 'SUMMARY') ev.title = unesc(val);
      else if (name === 'UID') ev.uid = val.trim();
      else if (name === 'DTSTART') ev.start = stamp(val);
      else if (name === 'DTEND') ev.end = stamp(val);
      else if (name === 'DURATION') ev.dur = duration(val);
      else if (name === 'RRULE') ev.rule = val;
      else if (name === 'EXDATE') val.split(',').forEach(function (x) { var s = stamp(x); if (s) ev.ex.push(s.date); });
      else if (name === 'RECURRENCE-ID') ev.rec = stamp(val);
      else if (name === 'STATUS' && /CANCELLED/i.test(val)) ev.cancelled = true;
      else if (name === 'X-PLANNER-TASK') ev.task = true;
      else if (name === 'X-PLANNER-DONE') ev.done = val.trim();
    });
    var items = [], byUid = {};
    out.forEach(function (e) {
      if (!e.start || e.cancelled) return;
      var it = { title: (e.title || 'Untitled').slice(0, 300), date: e.start.date, time: e.start.time, dur: null, repeat: null, uid: e.uid || null };
      /* how long it runs, in minutes; all-day events end on the morning after their last day */
      var total = e.dur != null ? e.dur : e.end ? D.diffDays(e.start.date, e.end.date) * 1440 + (e.end.time || 0) - (e.start.time || 0) : 0, last;
      if (e.start.time != null && total > 0 && total <= 1440) it.dur = total;
      else if (total > 1440) {
        last = D.addDays(e.start.date, Math.floor(((e.start.time || 0) + total - 1) / 1440));
        if (last > it.date && D.diffDays(it.date, last) <= 400) it.end = last;
      }
      if (e.task) it.task = true;
      if (e.done) { if (/^\d{8}/.test(e.done)) it.doneOn = e.done.split(',').map(function (x) { var st = stamp(x); return st && st.date; }).filter(Boolean); else it.done = true; }
      if (e.rec) { it.uid = (e.uid || '') + '/' + e.rec.date; it.recOf = e.uid; it.recDate = e.rec.date; }
      else {
        if (e.rule) it.repeat = rrule(e.rule, it.date);
        if (it.repeat) delete it.end;
        if (it.repeat && e.ex.length) it.skip = e.ex;
        if (e.uid) byUid[e.uid] = it;
      }
      items.push(it);
    });
    items.forEach(function (it) {
      var master = it.recOf && byUid[it.recOf];
      if (master && master.repeat) { master.skip = master.skip || []; if (master.skip.indexOf(it.recDate) < 0) master.skip.push(it.recDate); }
      delete it.recOf; delete it.recDate;
    });
    return items;
  }

  function compact(date, time) {
    var s = date.replace(/-/g, '');
    return time == null ? s : s + 'T' + D.pad(Math.floor(time / 60)) + D.pad(time % 60) + '00';
  }
  function fold(line) {
    var out = [], cur = '', bytes = 0, i, ch, b;
    for (i = 0; i < line.length; i++) {
      ch = line.charAt(i); b = line.charCodeAt(i) < 128 ? 1 : 3;
      if (bytes + b > 72) { out.push(cur); cur = ' '; bytes = 1; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }
  function buildICS(items, now) {
    now = now || new Date();
    var st = now.getUTCFullYear() + D.pad(now.getUTCMonth() + 1) + D.pad(now.getUTCDate()) + 'T' + D.pad(now.getUTCHours()) + D.pad(now.getUTCMinutes()) + D.pad(now.getUTCSeconds()) + 'Z';
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//2027 planner//EN', 'CALSCALE:GREGORIAN'];
    (items || []).forEach(function (it) {
      if (!it.date || !D.isDateStr(it.date)) return;
      L.push('BEGIN:VEVENT', 'UID:' + (it.uid || it.id + '@life-os'), 'DTSTAMP:' + st, 'SUMMARY:' + esc(it.title || 'Untitled'));
      var lastDay = !it.repeat && it.end && it.end > it.date ? it.end : it.date;
      if (it.time == null) {
        L.push('DTSTART;VALUE=DATE:' + compact(it.date), 'DTEND;VALUE=DATE:' + compact(D.addDays(lastDay, 1)));
      } else {
        var end = it.time + (it.dur || 30);
        L.push('DTSTART:' + compact(it.date, it.time), lastDay > it.date ? 'DTEND:' + compact(lastDay, 1439) : 'DTEND:' + compact(D.addDays(it.date, Math.floor(end / 1440)), end % 1440));
      }
      var more = (it.checks || []).map(function (c) { return '- ' + c.text; }); if (it.note) more.unshift(it.note);
      if (more.length) L.push('DESCRIPTION:' + esc(more.join('\n')));
      if (!it.cal) L.push('X-PLANNER-TASK:1');
      if (!it.repeat && it.done) L.push('X-PLANNER-DONE:1');
      else if (it.repeat && it.doneOn && Object.keys(it.doneOn).length) L.push('X-PLANNER-DONE:' + Object.keys(it.doneOn).sort().map(function (d) { return compact(d); }).join(','));
      var r = it.repeat;
      if (r) {
        var rule = 'FREQ=' + { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[r.freq];
        if (r.every > 1) rule += ';INTERVAL=' + r.every;
        if (r.freq === 'week' && r.days && r.days.length) rule += ';BYDAY=' + r.days.map(function (d) { return BYDAY[d]; }).join(',');
        if (r.freq === 'month') rule += r.nth ? ';BYDAY=' + r.nth + BYDAY[r.wd] : ';BYMONTHDAY=' + (r.dom === 'last' ? -1 : (r.dom || D.parts(it.date).d));
        if (r.until) rule += ';UNTIL=' + compact(r.until) + (it.time == null ? '' : 'T235959');
        L.push('RRULE:' + rule);
        if (it.skip && it.skip.length) L.push((it.time == null ? 'EXDATE;VALUE=DATE:' : 'EXDATE:') + it.skip.map(function (d) { return compact(d, it.time); }).join(','));
      }
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  return { parseICS: parseICS, buildICS: buildICS };
});

