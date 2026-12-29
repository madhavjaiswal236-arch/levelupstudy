
/* The sentence box can change things too: "move gym to 7", "push lunch with Sam to friday 1pm", "gym done",
   "cancel dentist", "rename call Mike to call Mike and Ana". This file only works out what was meant and which
   thing it is about. It returns null when nothing in the plan matches, and then the words are added as usual. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'), require('./mend.js'), require('./parse.js'));
  else (root.WP = root.WP || {}).change = factory(root.WP.dates, root.WP.mend, root.WP.parse);
})(typeof self !== 'undefined' ? self : this, function (D, M, P) {
  'use strict';
  var FILL = /^(?:my|the|a|an|and|with|that|this|our|appointment|appt|task|item|event|thing|one)$/i;
  var N = '(\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|half an?)';
  var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

  function words(t) { return String(t || '').toLowerCase().replace(/\bw\//g, 'with ').replace(/&/g, ' and ').split(/[^0-9a-z\u00c0-\uffff]+/).filter(Boolean); }
  /* how well a title fits what was typed: 100 the same words, 80 starts with them, 60 has them side by side, 20 up when each word is in there */
  function fit(title, q) {
    var t = words(title), k = words(q).filter(function (w, i, all) { return all.length === 1 || !FILL.test(w); }), i, j, best, sum = 0;
    if (!k.length || !t.length) return 0;
    var a = t.join(' '), b = k.join(' ');
    if (a === b || t.filter(function (w) { return !FILL.test(w); }).join(' ') === b) return 100;
    if ((a + ' ').indexOf(b + ' ') === 0) return 80;
    if ((' ' + a + ' ').indexOf(' ' + b + ' ') >= 0) return 60;
    for (i = 0; i < k.length; i++) {
      best = 0;
      for (j = 0; j < t.length; j++) {
        if (t[j] === k[i]) best = 3;
        else if (k[i].length >= 3 && t[j].indexOf(k[i]) === 0) best = Math.max(best, 2);
        else if (k[i].length >= 4 && M.slip(t[j], k[i]) <= (k[i].length >= 8 ? 2 : 1)) best = Math.max(best, 1);
      }
      if (!best) return 0;
      sum += best;
    }
    return 20 + sum * 5 / k.length;
  }

  /* things in the plan that could be meant, best first. kind: done, move, cancel, rename */
  function find(q, kind, ctx, was, on) {
    var t = ctx.today, ref = on || t, out = [], seen = {}, said = null, plain = q.trim().replace(/^["']|["']$/g, '');
    function add(it, date, sc, habit) { var k = it.id + '|' + (date || ''); if (seen[k]) return; seen[k] = 1; out.push({ id: it.id, title: habit ? it.name : it.title, date: date || null, time: habit ? null : D.timeOn(it, date), dur: habit ? null : it.dur || null, repeat: !!it.repeat, habit: !!habit, sc: sc, done: false }); }
    function look(text, when) {
      ctx.items.forEach(function (it) {
        var sc = fit(it.title, text), d;
        if (!sc) return;
        if (it.repeat) {
          d = when && when.said.date ? (D.occursOn(it, when.date) ? when.date : null) : D.nextOccurrence(it, t, 400);
          if (was && D.occursOn(it, ref) && it.doneOn && it.doneOn[ref]) { add(it, ref, sc); return; }
          if (was || !d || (kind === 'done' && (d > t || (it.doneOn && it.doneOn[d])))) return;
          if (kind !== 'done' && !when && it.doneOn && it.doneOn[d]) d = D.nextOccurrence(it, D.addDays(d, 1), 400) || d;
        } else {
          if (was ? !it.done || (it.date !== ref && it.doneAt !== ref) : it.done && kind !== 'rename') return;
          if (it.cal && it.date && (it.end || it.date) < t) return;
          d = it.date;
          if (when && when.said.date && !(d && D.occursOn(it, when.date)) && !(when.date == null && d == null)) return;
        }
        if (when && when.said.time && (it.time == null || (it.time !== when.time && !(when.assumed && (it.time + 720) % 1440 === when.time)))) return;
        add(it, d, sc);
      });
      if (kind === 'done') (ctx.habits || []).forEach(function (hb) { var sc = fit(hb.name, text), d = when && when.said.date && when.date <= t ? when.date : t; if (sc && !hb.log[d] === !was) add(hb, d, sc, true); });
    }
    look(plain, on ? { date: on, said: { date: true } } : null);
    if (!on && !out.some(function (x) { return x.sc >= 60; })) {
      /* "friday's gym", "the 3pm meeting", "gym tomorrow": the day or time says which one */
      said = P.parse(plain.replace(/\b((?:sun|mon|tues|wednes|thurs|fri|satur)day|today|tomorrow|tonight)'s\b/i, '$1'), { now: ctx.now })[0];
      if (said && said.kind === 'item' && !said.repeat && (said.said.date || said.said.time)) look(said.title, said);
    }
    if (!out.length) return [];
    var top = Math.max.apply(null, out.map(function (x) { return x.sc; }));
    out = out.filter(function (x) { return top === 100 ? x.sc === 100 : top >= 60 ? x.sc >= 60 : x.sc > top - 6; });
    if (kind === 'done') {
      /* finished things are today's, earlier ones or ones with no day. Later days only when there is nothing else. */
      var near = out.filter(function (x) { return !x.date || x.date <= t; });
      if (near.length) out = near;
    }
    out.sort(function (a, b) { return b.sc - a.sc || (a.date || '9') .localeCompare(b.date || '9') || (a.time == null ? 2000 : a.time) - (b.time == null ? 2000 : b.time); });
    return out.slice(0, 6);
  }

  /* where something goes: { date, time } with only the parts that were said, or { by: days } or { mins } */
  function dest(text, ctx) {
    var t = text.trim().replace(/[.!]+$/, ''), w;
    if (/^(?:later|some ?day|the later list|no (?:day|date))$/i.test(t)) return { date: null, saidDate: true };
    w = P.when(t, { now: ctx.now });
    if (!w) return null;
    return { date: w.date, saidDate: w.said.date, time: w.time, saidTime: w.said.time, assumed: !!w.assumed, dur: w.dur || null, part: w.part, guess: w.guess || null, settled: !!w.settled, night: w.night || null };
  }
  /* the new day and time for one thing. An hour with no am or pm takes the half of the day the thing was in. */
  function aim(x, d, ctx) {
    var o = { date: x.date, time: x.time, dur: x.dur }, tm, base, total;
    if (d.mins != null) {
      if (x.time == null) return null;
      base = x.date || ctx.today; total = x.time + d.mins;
      o.date = D.addDays(base, Math.floor(total / 1440)); o.time = ((total % 1440) + 1440) % 1440;
      return o;
    }
    if (d.days != null) { o.date = D.addDays(x.date || ctx.today, d.days); return o; }
    if (d.saidDate) o.date = d.date;
    /* "to midnight" is the end of the night of the day it is on */
    if (d.night) { o.night = d.saidDate ? d.night : x.date && x.date >= ctx.today ? x.date : ctx.today; o.date = D.addDays(o.night, 1); o.time = 0; if (d.dur) o.dur = d.dur; return o; }
    if (d.saidDate && d.date == null) { o.time = x.time; return o; }
    if (d.saidTime) {
      tm = d.time;
      if (d.assumed) {
        var am = tm % 720, pm = am + 720;
        if (x.time != null) tm = Math.abs(am - x.time) <= Math.abs(pm - x.time) ? am : pm;
        if (am < 300 && x.time == null) tm = pm;
        if ((o.date || ctx.today) === ctx.today && tm < ctx.nowMin && pm >= ctx.nowMin) tm = pm;
        o.assumed = true; o.settled = d.settled || x.time != null; o.alt = (tm + 720) % 1440;
      }
      o.time = tm; if (d.dur) o.dur = d.dur;
      if (!o.date) o.date = ctx.today;
      if (!d.saidDate && o.date < ctx.today) o.date = tm >= ctx.nowMin ? ctx.today : D.addDays(ctx.today, 1);
    } else if (d.part && !d.saidDate) return null;
    return o;
  }

  function shift(text) {
    /* "by 30 min", "an hour later", "2 days", "back a week" */
    var m = new RegExp('^(.+?)\\s+(?:(?:out|back|up|forward|ahead|earlier|later)\\s+)?(?:by\\s+)?' + N + '\\s*(minutes?|mins?|min|hours?|hrs?|hr|days?|weeks?)(?:\\s+(later|earlier|back|forward|ahead|out))?$', 'i').exec(text), n, u;
    if (!m) return null;
    n = /^half/i.test(m[2]) ? 0.5 : NUM[m[2].toLowerCase()] || parseFloat(m[2]); u = m[3].charAt(0).toLowerCase();
    var sign = /earlier/i.test(text) || /^\s*(?:bring|move)\b.*\b(?:up|forward)\b/i.test(text) ? -1 : 1;
    return { q: m[1].replace(/\s+(?:out|back|up|forward|ahead|by)$/i, ''), d: u === 'm' ? { mins: Math.round(n) * sign } : u === 'h' ? { mins: Math.round(n * 60) * sign } : { days: Math.round(n) * (u === 'w' ? 7 : 1) * sign } };
  }
  function strip(t) { return t.trim().replace(/^(?:(?:please|can you|could you|i need to|i have to|need to|and|also|then)\s+)+/i, ''); }

  /* "mov gym to 7", "cancle dentist": the first word with a slip in it. Real words stay what they are. */
  var DO = 'move push shift reschedule postpone delay change switch bump cancel delete remove rename'.split(' '), REAL = /^(?:more|love|dove|cove|moved?|moves|mode|mole|mow|pus|rush|bush|posh|shirt|swift|relay|decay|chance|charge|swatch|stitch|dump|jump|pump|lump|hump|burp|bum|bumpy|remote|removed|canal|deleted|delayed|changes|changed|pushed|shifts)$/;
  function verb(t) {
    var m = /^([a-z]{3,})\s+(.+)$/i.exec(t), w = m && m[1].toLowerCase(), hit = null; if (!m || REAL.test(w) || DO.indexOf(w) >= 0) return t;
    DO.forEach(function (v) { if (v.charAt(0) === w.charAt(0) && M.slip(v, w) <= (v.length > 7 ? 2 : 1)) hit = v; });
    return hit ? hit + ' ' + m[2] : t;
  }
  /* the day or time at the end of the words, and the thing in front of it */
  function tailEnd(words, ctx, strict, out) {
    var w = words.split(/\s+/), i, d, list;
    for (i = 1; i < w.length; i++) {
      d = dest(w.slice(i).join(' '), ctx); if (!d) continue;
      list = find(w.slice(0, i).join(' '), 'move', ctx).filter(function (x) { return !strict || x.sc >= 60; });
      if (list.length) return out('move', list, { dest: d, guess: d.guess });
    }
    return null;
  }

  function read(piece, ctx, before) {
    var t = verb(strip(piece)), m, i, q, d, list, best, on = null, last = before && before[before.length - 1];
    function out(verb, q, extra) { var o = { kind: 'change', verb: verb, text: piece, choices: q, scope: 'one' }; if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; }); return o; }
    if ((m = /^rename\s+(.+)$/i.exec(t))) {
      var re = /\s+(?:to|as|into)\s+/gi, x; best = null;
      while ((x = re.exec(m[1]))) {
        q = m[1].slice(0, x.index); list = find(q, 'rename', ctx);
        if (list.length && (!best || list[0].sc > best.list[0].sc)) best = { list: list, name: m[1].slice(x.index + x[0].length).trim() };
      }
      if (!best || !best.name) return null;
      return out('rename', best.list, { name: best.name.replace(/^["']|["']$/g, '').slice(0, 500) });
    }
    if ((m = /^(?:move|push|shift|reschedule|postpone|delay|bring|change|switch|slide|bump)\s+(.+)$/i.exec(t)) || (last && last.kind === 'change' && last.verb === 'move' && (m = /^(.+\s+to\s+.+)$/i.exec(t)))) {
      var rest = m[1].replace(/[.!]+$/, ''), cuts = [], r2 = /\s+(?:to|until|till|for|on|onto|at|into)\s+/gi, c;
      while ((c = r2.exec(rest))) { cuts.push([c.index, /at|on|for/i.test(c[0].trim()) && !/to|until|till|into|onto/i.test(c[0].trim()) ? c[0].trim() + ' ' : '', c.index + c[0].length]); r2.lastIndex = c.index + 1; }
      for (i = 0; i < cuts.length; i++) {
        q = rest.slice(0, cuts[i][0]); d = dest(rest.slice(cuts[i][2]), ctx);
        if (!d) continue;
        list = find(q.replace(/\s+(?:back|out|up|forward|over)$/i, ''), 'move', ctx);
        if (list.length) return out('move', list, { dest: d, guess: d.guess });
      }
      if ((c = shift(rest))) { list = find(c.q, 'move', ctx).filter(function (x) { return c.d.mins == null || x.time != null; }); if (list.length) return out('move', list, { dest: c.d }); }
      /* "push gym tomorrow": no "to", so the day at the end is where it goes */
      return tailEnd(rest, ctx, false, out);
    }
    /* "call mom at 9 instead", "gym 7 instead of 6", "gym is now at 7" */
    if ((m = /^(?:(?:actually|no|ok|make|do|let'?s do)[\s,]+)*(.+?)[\s,]+instead(?:\s+of\s+.+)?[.!]*$/i.exec(t))) return tailEnd(m[1], ctx, true, out);
    if ((m = /^(.+?)\s+(?:is|was|got|has been)?\s*(?:now|moved)\s+((?:to|at|on)\s+.+?)[.!]*$/i.exec(t))) { d = dest(m[2].replace(/^to\s+/i, ''), ctx); list = d ? find(m[1], 'move', ctx).filter(function (x) { return x.sc >= 60; }) : []; return list.length ? out('move', list, { dest: d, guess: d.guess }) : null; }
    if ((m = /^(?:cancel|delete|remove|scrap|skip)\s+(.+)$/i.exec(t))) {
      list = find(m[1].replace(/[.!]+$/, ''), 'cancel', ctx);
      return list.length ? out('cancel', list) : null;
    }
    /* "finished laundry last night", "yesterday I did yoga": the one on that day */
    d = P.pastDay(t, ctx.today); if (d && !d.mixed) { on = d.date; t = strip(d.text).replace(/^i\s+/i, ''); }
    if ((m = /^(?:mark|tick(?:\s+off)?|check(?:\s+off)?|cross\s+off)\s+(.+?)\s+(?:as\s+|is\s+)?(?:done|complete|completed|finished|off)[.!]*$/i.exec(t)) || (m = /^(?:tick\s+off|check\s+off|cross\s+off|mark\s+off|finished|completed|done\s+with|did|done)\s+(.+?)[.!]*$/i.exec(t)) || (m = /^(.+?)\s+(?:is\s+|are\s+|was\s+)?(?:all\s+)?(?:done|finished|completed)[.!]*$/i.exec(t))) {
      list = find(m[1], 'done', ctx, false, on);
      if (list.length) return out('done', list, on ? { on: on } : null);
      /* ticked today already: say so, and do not put it in the plan a second time */
      list = find(m[1], 'done', ctx, true, on).filter(function (x) { return x.sc >= 60; });
      return list.length ? out('done', list.slice(0, 1), { already: true }) : null;
    }
    return null;
  }

  /* "did yoga", "went for a walk", "laundry done": already happened, so it is saved as done and not as something to do.
     A day or a time that can still be ahead always wins: "signed up for yoga Friday" is a plan for the coming Friday.
     When it is not clear, it stays a plan: a wrong tick is worse than an open one. */
  var DID = /^(?:i(?:'ve|\u2019ve| have)?\s+)?(?:just\s+|already\s+|finally\s+)?(did|done with|went|walked|ran|jogged|swam|biked|cycled|hiked|rowed|lifted|trained|exercised|meditated|journaled|journalled|prayed|stretched|cleaned|cooked|baked|studied|practiced|practised|worked|wrote|called|phoned|texted|emailed|messaged|sent|paid|bought|finished|completed|watched|played|made|fixed|washed|vacuumed|mowed|folded|ironed|organized|organised|tidied|submitted|visited|met|saw|had|ate|drank|attended|learned|learnt|painted|drew|packed|shipped|posted|filmed|recorded|edited|published|uploaded|took|gave|helped|talked|spoke|signed|delivered|picked|dropped|returned|renewed|ordered|tried|slept|napped|showered|flossed|brushed|fed|watered|taught|presented|reviewed|drove|flew|shopped)\b(?!\s+to\s+(?:do|call|be|get|buy|go|send|pay|make)\b)/i;
  var GOT = /^(?:i(?:'ve|\u2019ve| have)?\s+)?(?:just\s+|already\s+|finally\s+)?got\b(?!\s+to\b)/i;   /* "got dentist" says nothing about it being over */
  var ISDONE = /^(?!(?:get|have|need|want|make|be|to|must|should|gotta|try|check|see|ask|remind|tell)\b)(.+?)\s+(?:is\s+|are\s+)?(?:all\s+)?done[.!]*$/i, OPEN = /\b(?:got to|gotta|if|when|once|until|till|after|before|should|will|be|by|needs?|need|have|get|getting|not|hair|nails|it|that|this)\b/i;
  /* these set something up, so a time next to them is when it will happen */
  var SETUP = /^(?:i(?:'ve|\u2019ve| have)?\s+)?(?:just\s+|already\s+|finally\s+)?(?:signed|ordered|bought|paid|organi[sz]ed)\b|\b(?:reservations?|appointments?|appts?|bookings?|tickets?|plans?|meetings?|invit\w+|rsvp\w*|about)\b/i;
  var WD = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?', LASTDAY = new RegExp('\\b(?:last|this\\s+past|past)\\s+(' + WD + ')\\b', 'i'), ANYDAY = new RegExp('\\b' + WD + 's?\\b', 'i');
  var AGO = /\s*\b(an?|one|two|three|four|five|six|\d{1,3})\s+(day|week)s?\s+ago\b/i, SPAN = { morning: [0, 720], afternoon: [720, 1080], evening: [1020, 1440] };
  function past(x, today, nowMin) {
    var t = String(x.text || '').trim(), pd = x.repeat || x.end ? null : P.pastDay(t, today), y;
    /* a day that is over: the rest of the words say what it was, and it goes on that day */
    if (pd && !pd.mixed && !/\?$/.test(t)) {
      y = P.parse(pd.text, { now: new Date(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8), Math.floor(nowMin / 60), nowMin % 60), defaultDate: pd.date });
      if (y.length === 1 && y[0].kind === 'item' && !y[0].repeat && !y[0].said.date) { y = y[0]; ['title', 'time', 'dur', 'part', 'assumed', 'alt', 'settled', 'guess'].forEach(function (k) { if (y[k] == null) x[k] = k === 'assumed' ? false : null; else x[k] = y[k]; }); x.date = pd.date; x.said.date = true; x.said.time = y.said.time; x.maybe = x.other = x.orDay = x.night = null; t = pd.text; } else pd = null;
    } else pd = null;
    var got = GOT.test(t), m = DID.exec(t), tail = !m && ISDONE.exec(t), d = x.date, n, a, b, over = false, setup = SETUP.test(t), half, sp;
    if (tail && OPEN.test(tail[1])) tail = null; if (tail) got = false;
    if ((!m && !tail && !got) || !d || x.repeat || x.end || x.month || x.asHabit || /\b(?:not|never)\b|n['\u2019]t\b|\?$/i.test(t)) return x;
    n = x.title;
    /* words that can only mean a day or a time that is over */
    if (pd) { d = pd.date; over = d < today; }
    else if ((a = LASTDAY.exec(t))) {
      if (ANYDAY.test(t.replace(a[0], ' ')) || /\b(?:tomorrow|next)\b/i.test(t)) return x;
      b = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(a[1].slice(0, 3).toLowerCase()); d = D.addDays(today, -((D.dow(today) - b + 7) % 7 || 7)); over = true; n = n.replace(LASTDAY, ' ').replace(/\s*\b(?:last|this past|past)\s*$/i, '');
    } else if (ANYDAY.test(t) && x.said.date || /\b(?:tomorrow|next)\b/i.test(t)) {
      /* "signed up yesterday for yoga Friday 6pm": the Friday is the plan */
      a = ANYDAY.exec(x.title); if (d < today && a) { b = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(a[0].slice(0, 3).toLowerCase()); x.date = D.addDays(today, (b - D.dow(today) + 7) % 7 || 7); x.title = x.title.replace(a[0], ' ').replace(/\s+/g, ' ').trim(); }
      return x;
    }
    else if (/\byesterday\b/i.test(t) && d < today) over = true;
    else if (!x.said.date && /\blast night\b/i.test(t)) { d = D.addDays(today, -1); over = true; n = n.replace(/\s*\blast night\b/i, ''); }
    else if (!x.said.date && (a = AGO.exec(t))) { b = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[a[1].toLowerCase()] || +a[1]; d = D.addDays(today, -b * (/week/i.test(a[2]) ? 7 : 1)); over = true; n = n.replace(AGO, ''); }
    else if (d < today) over = true;
    else if (d > today && x.said.date && D.diffDays(today, d) > 200 && !got && !/\bfor\b/i.test(t) && !setup) { a = +d.slice(0, 4) - 1 + d.slice(4); if (D.isDateStr(a) && a < today) { d = a; over = true; } }
    if (!over) {
      half = /\bmorning\b/i.test(t) ? 'morning' : /\bafternoon\b/i.test(t) ? 'afternoon' : /\b(?:evening|tonight)\b/i.test(t) ? 'evening' : x.part || null; sp = half && SPAN[half];
      if (got) { if (!/\bthis (?:morning|afternoon)\b/i.test(t) || nowMin < sp[1]) return x; }
      if (setup && x.time == null && /\bfor\s+\d{1,2}[.!]*$/i.test(t)) return x;
      if (setup && x.said.date && x.time == null && !(sp && nowMin >= sp[1])) return x;
      if (x.time != null) {
        if (!x.assumed) { if (d > today || x.time > nowMin) return x; }
        else {
          if (d > today && x.said.date) return x;
          /* "at 7" without am or pm: the last 7 o'clock that is over, if there is one */
          a = x.time % 720; b = [a + 720, a].filter(function (z) { return !half || (half === 'morning') === (z < 720); }); a = b.filter(function (z) { return z <= nowMin && z >= 360; });
          if (!a.length || setup && b.some(function (z) { return z > nowMin; })) return x;
          d = today; x.time = a[0]; x.settled = true;
        }
      } else if (d > today || sp && nowMin < (setup ? sp[1] : sp[0])) return x;
    }
    n = n.replace(/^i(?:'ve|\u2019ve| have)?\s+/i, '').replace(/^(?:just|already|finally)\s+/i, '');
    if (tail) n = n.replace(/\s+(?:is\s+|are\s+)?(?:all\s+)?done[.!]*$/i, '').replace(/^got\s+/i, '');
    else if (m && /^(?:did|done with)$/i.test(m[1])) n = n.replace(/^(?:did|done with)\s+/i, '').replace(/^(?:of|my|some|the)\s+/i, '');
    n = n.replace(/\s+/g, ' ').trim(); if (n) x.title = n.charAt(0).toUpperCase() + n.slice(1);
    x.date = d; x.did = true; x.orDay = x.other = x.maybe = null; x.night = null; x.habitable = false; if (x.guess) x.guess = null;
    return x;
  }

  /* One day can count for several things: "yesterday I ran 5k, took creatine and read 20 pages", "ran 5k and took creatine yesterday".
     A day at the front goes on until another day is named. A day at the end also counts for what an "and" ties to it. */
  var OWN = /\b(?:today|tonight|now|earlier|this\s+(?:morning|afternoon|evening))\b/i;
  function spread(list, raw, today) {
    var at = 0, info = list.map(function (x) {
      var s = raw.indexOf(x.text, at), pd = P.pastDay(x.text, today), o = { from: s, to: s < 0 ? -1 : s + x.text.length, pd: pd && !pd.mixed ? pd : null }; if (s >= 0) at = o.to;
      o.open = !pd && !OWN.test(x.text) && (/^(?:sets|food|scale|water|took|talk)$/.test(x.kind) || x.kind === 'read' && !x.want || x.kind === 'item' && !!x.did && x.date === today && !x.said.date && !x.fixedDay || x.kind === 'change' && x.verb === 'done' && !x.already && x.choices.every(function (c) { return !c.repeat; }));
      return o;
    }), i, j, day = null;
    function gap(i) { return info[i].to < 0 || info[i + 1].from < 0 ? null : raw.slice(info[i].to, info[i + 1].from); }
    function put(i, d) { var x = list[i]; info[i].open = false; if (x.kind === 'item') { x.date = d; x.said.date = true; } else { x.on = d; if (x.kind === 'talk') x.back = D.diffDays(d, today); if (x.kind === 'change') x.choices.forEach(function (c) { if (c.habit) c.date = d; }); } }
    for (i = 0; i < list.length; i++) {
      if (i && /\n/.test(gap(i - 1) || '')) day = null;
      if (info[i].pd) {
        day = info[i].pd.lead ? info[i].pd.date : null;
        if (info[i].pd.tail) for (j = i - 1; j >= 0 && info[j].open; j--) {
          var g = gap(j), and = g != null && /^\s*,?\s*(?:and|&|plus|\+)\s*$/i.test(g), comma = g != null && /^\s*,\s*$/.test(g);
          if (!(and || comma && (j < i - 1 || list[j].kind === 'sets' && list[i].kind === 'sets'))) break;
          put(j, info[i].pd.date);
        }
      } else if (day && info[i].open) put(i, day);
      else if (OWN.test(list[i].text) || list[i].said && list[i].said.date) day = null;
    }
    return list;
  }

  /* The whole sentence. opts: { now, defaultDate, items, habits } */
  function understand(text, opts) {
    var now = opts.now || new Date(), ctx = { now: now, today: D.fromDate(now), nowMin: now.getHours() * 60 + now.getMinutes(), items: opts.items || [], habits: opts.habits || [] };
    /* a new name is taken exactly as typed, commas and all */
    if (/^\s*(?:please\s+)?rename\b/i.test(text) && !/[;\n]/.test(text)) { var one = read(text, ctx, null); if (one) return [one]; }
    return P.parse(text, { now: now, defaultDate: opts.defaultDate, each: function (piece, before) { return (opts.first && opts.first(piece)) || read(piece, ctx, before); } });
  }
  return { past: past, spread: spread, understand: understand, find: find, fit: fit, aim: aim, dest: dest };
});

