
/* Sentence reader: turns "call Mike at 6:30, gym at 8 and send proposal tomorrow"
   into plan items, repeating items, habits and water. Runs in the browser and in Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'), require('./mend.js'));
  else (root.WP = root.WP || {}).parse = factory(root.WP.dates, root.WP.mend);
})(typeof self !== 'undefined' ? self : this, function (D, M) {
  'use strict';
  var OZ = 29.5735;
  var SEP = '\u0001', COMMA = '\u0002', RNG = '\u0003';
  var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  var N = '(\\d+(?:\\.\\d+)?|an|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
  var DAYW = '(?:sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sun|mon|tues?|weds?|thu(?:rs?)?|fri|sat)';
  var DAYLIST = DAYW + '(?:' + SEP + DAYW + ')*';
  var REL = '(?:' + DAYW + '|today|tomorrow)';
  var RELLIST = REL + '(?:' + SEP + REL + ')+';
  var MONTH = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?(?![a-z])';
  var MER = '(?:\\s?(?:am|pm)|[ap])(?![a-z])';
  var ORD = '(?:st|nd|rd|th)';
  var ORDW = '(first|second|third|fourth|last|1st|2nd|3rd|4th)';
  var TX = '(?:\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)|\\d{1,2}:\\d{2}|noon|midday|midnight)';
  var SPAN = '(?:-|to|through|thru|until|till)';
  var AFTER_TIMES = new RegExp('^\\s*(?:$|[,.;!?)\\n]|(?:every|each|daily|weekly|on|today|tomorrow|tonight|this|next|for|from|starting|until|till|weekdays?|weekends?|except|with|w|' + DAYW + ')\\b)', 'i');
  /* a bare number in front of one of these is the hour: "12 lunch with Priya", "fri 6 drinks". "2 movie tickets" and "3 calls" are not. */
  var THING = new RegExp('^\\s+([a-z\'-]+(?:\\s+(?:run|night|drop[ -]?off|pick[ -]?up|class|lesson|practice|call|meeting|appointment|appt|party|session|training|game|match))?)(?=\\s*(?:$|[,.!?]|(?:w|with|and|at|in|on|for|by|to|the|my|from|until|till|then|today|tomorrow|' + DAYW + ')\\b))', 'i');
  /* could a number at the very end be an hour? Not after a count, a sum, a distance or something to buy. */
  function hourAtEnd(before, h) {
    return h >= 1 && h <= 12 && /[a-z]['a-z]*\s*$/i.test(before) && !M.COUNT_BEFORE.test(before + ' ') && !COUNT_HERE.test(before) && !GROUPS.test(before) && !M.SUMS.test(before) && !M.DISTANCE.test(before) && !/^\s*(?:buy|get|grab|order|watch|read)\b/i.test(before) && !/\b(?:for|to|least|than|of|and|or|about|over|under)\s*$/i.test(before);
  }
  function hourBefore(after, h, day) {
    var m = THING.exec(after), w = m && m[1].toLowerCase();
    if (!m || !(h >= 1 && h <= 12) || !M.EVENT.test(w) || /^(?:kids|nails)\b/.test(w) || (w === 'drinks' && !day)) return false;
    return h > 1 || /^(?:lunch|brunch|coffee)\b/.test(w);
  }
  var GROUPS = /\b(?:class|team|group|year|squad|phase|cohort|block|bay|unit|district|ward|table|room|floor|round|part|week|day)\s*$/i;
  var PREPARING = /^\s*(?:please\s+)?(?:plan|buy|get|order|book|shop|prep|prepare|organi[sz]e|wrap|find|pick|make|write|send|call|text|email|ask|decide|design|invite|clean|research|choose|return|sell)\b/i;
  var HAS_CLOCK = /\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|\d{1,2}:\d{2}|(?:\bat\s+|@\s*)\d(?!\d?\s?x\s?\d)|\bnoon\b|\bmidnight\b|\b\d{1,2}\s*(?:-|to)\s*\d{1,2}\b/i;
  var HAS_DAY = new RegExp('\\b(?:today|tomorrow|tonight|' + DAYW + ')\\b', 'i');
  var COUNT_HERE = /(?:^|[^a-z])(?:chapters?|ch|pages?|pp?|lessons?|units?|levels?|sections?|steps?|items?|rows?|grades?|ages?|questions?|problems?|exercises?|episodes?|sets?|reps?|rooms?|gates?|numbers?|no|parts?|modules?|weeks?|days?|rounds?|tasks?|sizes?|[#$])\.?\s*$/i;
  var COUNT_AFTER = /^\s*(?:pages?|miles?|km|k\b|reps?|sets?|times\b|people|guests|glasses|cups|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|%|percent|lbs?|kg|chapters?|items?|things|tasks|emails?|calls?|boxes)/i;
  var SCHEDULED = /^\s*(?:work|shift|school|class|office|meeting|lunch|study|practice|training|workshop|nap|sleep|appointment|daycare|clinic|lab|lecture|rehearsal|open|on call|babysit|babysitting)\b/i;
  var AM_WORDS = /\b(?:wake|wake-up|woke|get up|breakfast|sunrise|dawn|morning|alarm|school run|school drop-?off|commute)\b/i;
  var PM_WORDS = /\b(?:dinner|supper|drinks|party|movie|concert|date night|happy hour|bedtime|lights out|sunset)\b|^(?:go to |in )?bed$|^sleep$/i;
  var VERBS = ('call email text send buy get grab pick pay book schedule go do make write read finish start clean wash cook meet visit check review plan prepare prep submit order renew cancel fix update walk run workout work study practice practise drop return reply message ping take bring pack post film record edit upload ship file sign print organize organise water feed stretch meditate journal gym swim bike ride drive fly apply draft research set move mail deposit transfer invoice follow watch listen learn build design test deploy charge shop refill attend join host lunch dinner breakfast coffee drank drink had tidy vacuum mow iron fold cut wrap bake try ask tell remind remember confirm reschedule collect deliver draw paint sell hire fire train teach present pitch launch publish sort backup yoga pilates laundry groceries dentist doctor haircut').split(' ');
  var LEAD = /^(?:(?:and|then|also|to|please|i need to|i have to|i must|i should|i want to|need to|have to|gotta|remind me to|remember to|don'?t forget to|-|:)\s+)+/i;
  var TRAIL = /(?:\s+|^)(?:on|at|by|this|next|for|the|in|every|each|from|until|till|of|starting|and|or|@|-|:)$/i;
  var cache = {};
  function R(src) { return cache[src] || (cache[src] = new RegExp(src, 'gi')); }
  function num(s) { s = String(s).toLowerCase(); return NUM[s] != null ? NUM[s] : parseFloat(s); }
  function dayIndex(w) { return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.slice(0, 3).toLowerCase()); }
  function monthIndex(w) { return ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(w.slice(0, 3).toLowerCase()) + 1; }
  function daysOf(list) {
    var out = [];
    list.split(SEP).forEach(function (w) { var k = dayIndex(w); if (k >= 0 && out.indexOf(k) < 0) out.push(k); });
    return out.sort();
  }
  function partOf(w) { w = w.toLowerCase(); return w === 'morning' ? 'morning' : w === 'afternoon' ? 'afternoon' : 'evening'; }
  function mer(s) { if (!s) return null; return /p/i.test(s) ? 'pm' : 'am'; }
  function nthOf(w) { w = w.toLowerCase(); return w === 'last' ? -1 : /^(?:first|1st)$/.test(w) ? 1 : /^(?:second|2nd)$/.test(w) ? 2 : /^(?:third|3rd)$/.test(w) ? 3 : 4; }

  /* ---- step 1: tidy and protect things that must not be split ---- */
  function prep(text) {
    var s = String(text == null ? '' : text).replace(/[\u2012-\u2015]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\r/g, '');
    s = s.replace(/\b([ap])\.m\.?/gi, '$1m');
    s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1' + COMMA + '$2');
    s = s.replace(/,\s*(?=(?:except|but not|apart from|excluding|until|till)\b)/gi, ' ');
    s = s.replace(R('\\b(' + MONTH + '\\s+\\d{1,2}' + ORD + '?),\\s*(20\\d{2})\\b'), '$1 $2');
    s = s.replace(/\bbetween\s+(\d{1,2}(?::\d{2})?\s?(?:am|pm)?)\s+and\s+(\d{1,2}(?::\d{2})?\s?(?:am|pm)?)/gi, 'from $1 to $2');
    var LISTSEP = '\\s*(?:,\\s*and\\b|,\\s*or\\b|,|&|\\band\\b|\\bor\\b)\\s*';
    s = s.replace(R('\\b' + REL + '(?:' + LISTSEP + REL + '\\b)+'), function (m, at, all) {
      var before = all.slice(Math.max(0, at - 8), at);
      if (/,/.test(m) && !/\b(?:and|or)\b|&/i.test(m) && !/\b(?:every|each|on)\s+$/i.test(before)) return m;
      return m.replace(R(LISTSEP), SEP);
    });
    /* "mon to fri" is kept together, "mon wed fri" is a list, "8am and 6pm" is a list of times */
    s = s.replace(R('\\b(' + REL + ')\\s*(?:-|\\bto\\b|\\bthrough\\b|\\bthru\\b)\\s*(' + DAYW + ')\\b'), function (m, a, b) { return a + RNG + b; });
    s = s.replace(R('\\b' + DAYW + '(?:\\s+' + DAYW + '\\b)+'), function (m) { return m.replace(/\s+/g, SEP); });
    s = s.replace(R('\\b(at\\s+(?:' + TX + '|\\d{1,2}))((?:' + LISTSEP + '(?:' + TX + '|\\d{1,2})(?![\\d:\\/]|' + ORD + '\\b))+)'), function (m, first, rest, at, all) {
      return AFTER_TIMES.test(all.slice(at + m.length)) ? first + rest.replace(R(LISTSEP), SEP) : m;
    });
    s = s.replace(R('\\b(' + TX + ')((?:' + LISTSEP + TX + '(?![\\d:]))+)'), function (m, first, rest, at, all) {
      return AFTER_TIMES.test(all.slice(at + m.length)) ? first + rest.replace(R(LISTSEP), SEP) : m;
    });
    s = s.replace(R('\\b(\\d{1,2}' + ORD + ')(?:\\s*(?:,|&|\\band\\b)\\s*\\d{1,2}' + ORD + '\\b)+'), function (m) {
      return m.replace(/\s*(?:,|&|\band\b)\s*/gi, SEP);
    });
    s = s.replace(/([A-Za-z0-9]{2,})[.!?]\s+(?=[A-Z])/g, function (m, w) { return /^(?:dr|mr|mrs|ms|st|vs|jr|sr|etc|no)$/i.test(w) ? m : w + '\n'; });
    return s;
  }

  /* ---- step 2: split into separate things ---- */
  var WHEN = [
    '\\d{1,2}(?::\\d{2})?' + MER, '\\d{1,2}:\\d{2}', '(?:at|@)\\s*\\d{1,2}(?!\\d?\\s?x\\s?\\d)',
    'noon|midday|midnight|today|tonight|tomorrow|tmrw|morning|afternoon|evening|daily|weekly|monthly|yearly|every\\s?day|weekdays?|weekends?|next (?:week|month|year)|later|someday',
    DAYLIST, MONTH + '\\s+\\d{1,2}' + ORD + '?(?:\\s+20\\d{2})?', '\\d{1,2}' + ORD + '?\\s+' + MONTH, '\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?',
    '(?:the\\s+)?\\d{1,2}' + ORD, 'in\\s+' + N + '\\s+(?:days?|weeks?|months?|hours?|hrs?|minutes?|mins?)',
    'for\\s+' + N + '\\s*(?:minutes?|mins?|m|hours?|hrs?|h)', 'every\\s+(?:week|month|year|other\\s+\\w+)'
  ].join('|');
  var WHEN_END = new RegExp('(?:^|\\s)(?:' + WHEN + ')\\s*$', 'i');
  var WHEN_ANY = new RegExp('(?:^|[\\s(])(?:' + WHEN + ')(?=$|[\\s,.)])', 'i');
  function startsVerb(t) { var w = (t.replace(LEAD, '').match(/^[a-z']+/i) || [''])[0].toLowerCase(); return VERBS.indexOf(w) >= 0; }
  function shouldSplit(left, right, sep) {
    if (!right.trim()) return false;
    if (!left.trim()) return true;
    var rv = startsVerb(right), rw = WHEN_ANY.test(right), lw = WHEN_ANY.test(left);
    if (/and|&/i.test(sep)) return WHEN_END.test(left) || rv || (lw && rw) || parseWater(right) != null;
    var listy = /^\s*(?:buy|get|grab|pick up|order|pack|bring|shop for)\b/i.test(left) || /\bwith\b/i.test(left);
    if (listy && !rw && !rv && right.trim().split(/\s+/).length <= 3) return false;
    return true;
  }
  function segments(text) { var m = M.mend(text); return pieces(m.text).map(function (x) { return M.release(x, m.held); }); }
  /* after (if given) collects the numbers of the pieces that follow a "then": those stay on the day of the one before */
  function pieces(text, after) {
    var out = [], parts = prep(text).split(/\s*(;|\n+|\band then\b|,\s*then\b|\bthen\b)\s*/i), then = [], brk = [];
    parts.forEach(function (piece, n) {
      if (n % 2) { (/then/i.test(piece) ? then : brk).push(out.length); return; }
      var bits = piece.split(/(\s*,\s*and\s+|\s*,\s*|\s+and\s+|\s+&\s+)/i), cur = bits[0] || '', i;
      for (i = 1; i < bits.length; i += 2) {
        if (shouldSplit(cur, bits[i + 1] || '', bits[i])) { out.push(cur); cur = bits[i + 1] || ''; }
        else cur += bits[i] + (bits[i + 1] || '');
      }
      out.push(cur);
    });
    out = out.map(function (x, i) { return { t: x.trim(), then: then.indexOf(i) >= 0, brk: brk.indexOf(i) >= 0 }; }).filter(function (x) { return x.t; });
    if (after) after.brk = out.map(function (x, i) { return x.brk ? i : -1; });
    if (after) out.forEach(function (x, i) { if (x.then && i) after.push(i); });
    return out.map(function (x) { return x.t; });
  }

  /* ---- water ---- */
  function waterUnit(u) {
    u = (u || 'glass').toLowerCase();
    if (/^glass/.test(u)) return 'glass'; if (/^cup/.test(u)) return 'cup'; if (/^bottle/.test(u)) return 'bottle';
    if (u === 'ml') return 'ml'; if (/^(oz|ounce)/.test(u)) return 'oz'; return 'l';
  }
  function parseWater(t) {
    t = t.trim().replace(/[.!]+$/, '');
    var U = '(glass(?:es)?|cups?|bottles?|ml|oz|ounces?|l|liters?|litres?)';
    var m = new RegExp('^(?:i\\s+)?(?:just\\s+)?(?:drank|drunk|had)\\s+(?:' + N + '\\s*)?' + U + '?\\s*(?:of\\s+)?(water)?\\s*(?:today|just now|now)?$', 'i').exec(t), n, unit;
    if (m && (m[2] || m[3])) { n = m[1] ? num(m[1]) : 1; unit = waterUnit(m[2]); }
    else if ((m = new RegExp('^\\+?\\s*' + N + '\\s*' + U + '\\s*(?:of\\s+)?water$', 'i').exec(t))) { n = num(m[1]); unit = waterUnit(m[2]); }
    else if ((m = new RegExp('^water\\s*\\+?\\s*(\\d+(?:\\.\\d+)?)\\s*' + U + '?$', 'i').exec(t))) { n = parseFloat(m[1]); unit = m[2] ? waterUnit(m[2]) : (n > 20 ? 'ml' : 'glass'); }
    else return null;
    if (!(n > 0) || !isFinite(n)) return null;
    return { kind: 'water', n: n, unit: unit, text: t };
  }
  function waterMl(w, pref) {
    var per = { glass: pref === 'oz' ? 8 * OZ : 250, cup: pref === 'oz' ? 8 * OZ : 240, bottle: pref === 'oz' ? 16.9 * OZ : 500, ml: 1, oz: OZ, l: 1000 }[w.unit] || 250;
    return Math.min(w.n * per, 10000);
  }

  /* ---- step 3: read one thing ---- */
  function parseSegment(raw, ctx) {
    var fixes = ctx.fixes || [], held = ctx.held || [], text = M.release(raw, held);
    var water = parseWater(raw);
    if (water) { water.text = text; return [water]; }
    var s = ' ' + raw.trim() + ' ';
    var today = ctx.today, nowMin = ctx.nowMin;
    var rep = null, doms = null, part = null, tonight = false, thisPart = false, dur = null, relMin = null;
    var date = null, explicit = false, lead = false, multi = null, pending = null, later = false;
    var time = null, endT = null, amb = null, ambEnd = null, times = null, end = null, spanDays = null, dayjob = false;
    var month1 = null, carried = false, bare = null, midnight = false, second = false, but = false, repMonth = null, repTo = null, repFor = null, named = false;

    function take(src, fn) {
      var re = R(src), m, r;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        r = fn(m);
        if (r !== false) { s = s.slice(0, m.index) + (typeof r === 'string' ? r : ' ') + s.slice(m.index + m[0].length); return true; }
        if (re.lastIndex === m.index) re.lastIndex++;
      }
      return false;
    }
    function weekOn(m, n, w) {
      n = Math.round(n); if (!(n >= 1) || n > 60) return false;
      w = w.toLowerCase();
      setDate(D.addDays(today, n * 7 + (w === 'today' ? 0 : w === 'tomorrow' ? 1 : (dayIndex(w) - D.dow(today) + 7) % 7 || 7)), m);
    }
    function isLead(m) { return s.slice(0, m.index).replace(LEAD, '').trim() === ''; }
    function setDate(d, m) { date = d; explicit = true; lead = isLead(m); }
    function clock(h, mi, p, rawH) {
      if (mi > 59) return null;
      if (p) { if (h < 1 || h > 12) return null; return { t: (h % 12 + (p === 'pm' ? 12 : 0)) * 60 + mi }; }
      if (h === 24 && mi === 0) return { t: 0 };
      if (h > 23) return null;
      if (h > 12 || h === 0 || (rawH && rawH.length === 2 && rawH.charAt(0) === '0')) return { t: h * 60 + mi };
      return { amb: { h: h, m: mi } };
    }
    function resolveMD(mo, d, y) {
      if (y) return D.isValid(y, mo, d) ? D.ymd(y, mo, d) : null;
      var ty = +today.slice(0, 4), i, c;
      for (i = 0; i < 9; i++) if (D.isValid(ty + i, mo, d)) { c = D.ymd(ty + i, mo, d); if (c >= today) return c; }
      return null;
    }
    function nextDom(n) {
      if (n < 1 || n > 31) return null;
      var p = D.parts(today), y = p.y, mo = p.m, i, c;
      for (i = 0; i < 14; i++) {
        if (n <= D.daysInMonth(y, mo)) { c = D.ymd(y, mo, n); if (c >= today) return c; }
        if (++mo > 12) { mo = 1; y++; }
      }
      return null;
    }

    /* a start and an end written as month and day; picks the year so the end is not already gone */
    function spanMD(mo1, d1, mo2, d2, y) {
      var ty = y || +today.slice(0, 4), i, a, b, by;
      for (i = 0; i < (y ? 1 : 3); i++) {
        by = ty + i + (mo2 < mo1 || (mo2 === mo1 && d2 < d1) ? 1 : 0);
        if (!D.isValid(ty + i, mo1, d1) || !D.isValid(by, mo2, d2)) continue;
        a = D.ymd(ty + i, mo1, d1); b = D.ymd(by, mo2, d2);
        if ((y || b >= today) && D.diffDays(a, b) <= 400) return [a, b];
      }
      return null;
    }
    function setSpan(pair, m) { setDate(pair[0], m); if (pair[1] > pair[0]) end = pair[1]; }
    function bareRange(m) {
      var h1 = +m[2], h2 = +m[5];
      if (h1 < 1 || h1 > 12 || h2 < 1 || h2 > 12 || h1 === h2) return false;
      var before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
      if (COUNT_HERE.test(before) || M.COUNT_BEFORE.test(before) || COUNT_AFTER.test(after) || !(AFTER_TIMES.test(after) || (rep && !before.trim()))) return false;
      if (!(rep || HAS_DAY.test(raw) || explicit || SCHEDULED.test(before) || M.EVENT.test(before) || ((ctx.near || /until|till/i.test(m[0])) && !M.SUMS.test(before)))) return false;
      dayjob = /^\s*(?:work|shift|school|daycare|on call)\b(?!\s+on\b)/i.test(before);
      return true;
    }

    /* "from 9 tomorrow to 5" is the same as "tomorrow from 9 to 5" */
    s = s.replace(R('\\bfrom\\s+(\\d{1,2}(?::\\d{2})?(?:\\s?(?:am|pm))?)\\s+((?:on\\s+)?' + REL + ')\\s+(?:to|until|till)\\s+(?=\\d|noon|midnight)'), '$2 from $1 to ');
    /* "mon to fri": with a time or "every" it means each of those days, otherwise one thing that lasts */
    (function () {
      var each = /\b(?:every|each)\b/i.test(s) || HAS_CLOCK.test(s.replace(R(RNG), ' '));
      s = s.replace(R('(' + REL + ')' + RNG + '(' + DAYW + ')'), function (m0, a, b, at) {
        var w = a.toLowerCase(), k1 = w === 'today' ? D.dow(today) : w === 'tomorrow' ? (D.dow(today) + 1) % 7 : dayIndex(a), k2 = dayIndex(b), names = [], k = k1, n = 0;
        if (each) {
          for (; n < 7; n++, k = (k + 1) % 7) { names.push(D.DAY_NAMES[k].toLowerCase()); if (k === k2) break; }
          return names.join(SEP);
        }
        var d1 = w === 'today' ? today : w === 'tomorrow' ? D.addDays(today, 1) : D.addDays(today, (k1 - D.dow(today) + 7) % 7), gap = (k2 - D.dow(d1) + 7) % 7 || 7;
        date = d1; explicit = true; end = D.addDays(d1, gap); lead = s.slice(0, at).replace(LEAD, '').replace(/\b(?:from|on)\s*$/i, '').trim() === '';
        return ' ';
      });
      if (explicit) s = s.replace(/\b(?:from|on)\s+(?=\s)/i, ' ');
    })();

    /* part of day, read before repeats so "every Monday night" leaves nothing behind */
    take('\\b(in the|this|at|tomorrow|today)\\s+(morning|afternoon|evening|night)\\b', function (m) {
      var p = m[1].toLowerCase();
      if (p === 'at' && m[2].toLowerCase() !== 'night') return false;
      part = partOf(m[2]);
      if (p === 'this') { thisPart = true; return ' '; }
      return p === 'tomorrow' || p === 'today' ? ' ' + m[1] + ' ' : ' ';
    });
    /* "Sunday nights" is every Sunday, "Sunday night" is one */
    function many(m) { return m[3] && !/\b(?:every|each|other|except|but|not)\s+$/i.test(s.slice(0, m.index)) ? ' every ' : ' '; }
    take('\\b(' + DAYLIST + ')\\s+(morning|afternoon|evening|night)(s?)\\b', function (m) { part = partOf(m[2]); return many(m) + m[1] + ' '; });
    take('\\b(weekdays?|weekends?|every\\s?day|each day|daily)\\s+(morning|afternoon|evening|night)(s?)\\b', function (m) { part = partOf(m[2]); return (/^week/i.test(m[1]) ? many(m) : ' ') + m[1] + ' '; });
    take('\\bin the (morning|afternoon|evening)s\\b', function (m) { part = partOf(m[1]); return ' every day '; });
    take('\\btonight\\b', function (m) {
      var n = /^\s*(\d{1,2})(?![\d:.\/%-]|\s?(?:am|pm)\b)/i.exec(s.slice(m.index + 7)), rest = n && s.slice(m.index + 7 + n[0].length);
      part = 'evening'; tonight = true;
      return n && +n[1] >= 1 && +n[1] <= 12 && (AFTER_TIMES.test(rest) || hourBefore(rest, +n[1], true)) ? ' at ' : ' ';
    });

    /* "mon to fri 7am until Feb 1" goes on every week until then */
    if (!/\b(?:every|each)\b/i.test(s) && new RegExp('\\b(?:until|till|til|through|thru)\\s+(?:' + MONTH + '|\\d{1,2}(?:\\/|' + ORD + '?\\s+' + MONTH + '))', 'i').test(s)) s = s.replace(R('\\b' + DAYW + '(?:' + SEP + DAYW + ')+'), 'every $&');

    /* repeats */
    take('\\b(?:(?:on\\s+)?the\\s+)?' + ORDW + '\\s+(' + DAYW + ')\\s+(?:of\\s+)?(?:(?:every|each)\\s+month|monthly)\\b', function (m) { rep = { freq: 'month', nth: nthOf(m[1]), wd: dayIndex(m[2]) }; });
    if (!rep) take('\\b(?:(?:every|each)\\s+month|monthly)\\s+(?:on\\s+)?(?:the\\s+)?' + ORDW + '\\s+(' + DAYW + ')\\b', function (m) { rep = { freq: 'month', nth: nthOf(m[1]), wd: dayIndex(m[2]) }; });
    /* "every second Monday" is every two weeks unless the month is named; the other reading is offered */
    if (!rep) take('\\b(?:every|each)\\s+' + ORDW + '\\s+(' + DAYLIST + ')(\\s+(?:of|in)\\s+(?:the|every|each|a)\\s+month)?\\b', function (m) {
      var days = daysOf(m[2]);
      rep = { freq: 'month', nth: nthOf(m[1]), wd: days[0] };
      if (rep.nth === 2 && !m[3]) { second = days.length === 1; rep = { freq: 'week', every: 2, days: days }; }
      else if (days.length > 1) { rep = null; return false; }
    });
    if (!rep) take('\\bevery\\s+(second|2nd|third|3rd|fourth|4th)\\s+(day|week|month|year)\\b', function (m) { rep = { freq: m[2].toLowerCase(), every: nthOf(m[1]) }; });
    if (!rep) take('\\bevery\\s+other\\s+(day|week|month|year)\\b', function (m) { rep = { freq: m[1].toLowerCase(), every: 2 }; });
    if (!rep) take('\\bevery\\s+' + N + '\\s+(day|week|month|year)s\\b', function (m) { var n = Math.round(num(m[1])); if (!(n >= 1)) return false; rep = { freq: m[2].toLowerCase() }; if (n > 1) rep.every = n; });
    if (!rep) take('\\bevery\\s+other\\s+(' + DAYLIST + ')\\b', function (m) { rep = { freq: 'week', every: 2, days: daysOf(m[1]) }; });
    if (!rep) take('\\b(?:every\\s?day|each day|daily)\\b', function () { rep = { freq: 'day' }; });
    if (!rep) take('\\b(?:every|each)\\s+(morning|afternoon|evening|night)\\b', function (m) { rep = { freq: 'day' }; part = partOf(m[1]); });
    if (!rep) take('\\b(?:every\\s+weekday|(?:on\\s+)?weekdays)\\b', function () { rep = { freq: 'week', days: [1, 2, 3, 4, 5] }; });
    if (!rep) take('\\b(?:(?:every|on)\\s+weekends?|weekends)\\b', function () { rep = { freq: 'week', days: [0, 6] }; });
    if (!rep) take('\\b(?:every|each)\\s+(' + DAYLIST + ')\\b', function (m) { rep = { freq: 'week', days: daysOf(m[1]) }; });
    if (!rep) take('\\b(?:on\\s+)?((?:sun|mon|tues|wednes|thurs|fri|satur)days(?:' + SEP + DAYW + ')*)\\b', function (m) { rep = { freq: 'week', days: daysOf(m[1]) }; });
    if (!rep) take('\\b(?:(?:every|each)\\s+week|weekly)\\b', function () { rep = { freq: 'week' }; });
    if (!rep) take('\\b(?:every|each)\\s+(\\d{1,2})' + ORD + '\\b', function (m) { var n = +m[1]; if (n < 1 || n > 31) return false; rep = { freq: 'month', dom: n }; });
    if (!rep) take('\\b(?:(?:of\\s+)?(?:every|each)\\s+month|monthly)\\b', function () { rep = { freq: 'month' }; });
    if (!rep) take('\\b(?:(?:every|each)\\s+year|yearly|annually)\\b', function () { rep = { freq: 'year' }; });
    if (rep && rep.freq === 'month' && !rep.dom && !rep.nth) {
      take('\\b(?:on\\s+)?(?:the\\s+)?last day\\b', function () { rep.dom = 'last'; }) ||
      take('\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})' + ORD + '((?:' + SEP + '\\d{1,2}' + ORD + ')*)(?:\\s+of)?\\b', function (m) {
        var list = [+m[1]].concat((m[2] || '').split(SEP).filter(Boolean).map(function (x) { return parseInt(x, 10); }));
        if (list.some(function (n) { return n < 1 || n > 31; })) return false;
        rep.dom = list[0]; if (list.length > 1) doms = list;
      });
    }
    if (rep && !(rep.every > 1) && (rep.freq === 'day' || rep.days)) take('\\b(?:except|but\\s+not|but|apart\\s+from|excluding|other\\s+than|not)\\s+(?:for\\s+)?(?:on\\s+)?(' + DAYLIST + '|weekends?|weekdays?)\\b', function (m) {
      var out = /^weekend/i.test(m[1]) ? [0, 6] : /^weekday/i.test(m[1]) ? [1, 2, 3, 4, 5] : daysOf(m[1]), left = (rep.days || [0, 1, 2, 3, 4, 5, 6]).filter(function (d) { return out.indexOf(d) < 0; });
      if (!left.length) return false;
      but = rep.freq === 'day'; rep = { freq: 'week', days: left };
    });
    /* how long a repeat goes on: "in January", "until March 1", "for 6 weeks" */
    if (rep) {
      take('\\b(?:in|during|throughout|all(?:\\s+of)?)\\s+(' + MONTH + ')(?:\\s+(20\\d{2}))?(?!\\s*\\d{1,2}(?:' + ORD + ')?(?![\\d:]|\\s?(?:am|pm)\\b))', function (m) { repMonth = { mo: monthIndex(m[1]), y: m[2] ? +m[2] : null }; });
      take('\\b(?:until|till|til|through|thru|ending|up\\s+to)\\s+(?:the\\s+)?(?:(end\\s+of)\\s+)?(?:(' + MONTH + ')(?:\\s+(\\d{1,2})' + ORD + '?(?![\\d:]|\\s?(?:am|pm)\\b))?|(\\d{1,2})' + ORD + '?\\s+(?:of\\s+)?(' + MONTH + ')|(\\d{1,2})\\/(\\d{1,2}))(?:,?\\s+(20\\d{2}))?', function (m) {
        var mo = m[6] ? +m[6] : monthIndex(m[2] || m[5]), d = m[3] || m[4] || m[7], y = m[8] ? +m[8] : null, r;
        if (d) r = resolveMD(mo, +d, y);
        else { r = resolveMD(mo, 1, y); if (r) r = m[1] || /^(?:through|thru)/i.test(m[0]) ? D.ymd(+r.slice(0, 4), mo, D.daysInMonth(+r.slice(0, 4), mo)) : D.addDays(r, -1); }
        if (!r) return false; repTo = r;
      }) ||
      take('\\bfor\\s+(?:the\\s+next\\s+)?' + N + '\\s+(days|weeks?|months?)\\b', function (m) { var n = Math.round(num(m[1])); if (!(n >= 1) || n > 400) return false; repFor = { n: n, u: m[2].charAt(0).toLowerCase() }; });
    }
    if (rep) take('\\b(?:starting|beginning|from)\\s+(?=\\S)', function (m) { return /^\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*(?:-|to)\b/i.test(s.slice(m.index + m[0].length)) ? false : ' '; });

    /* "in 2 hours" */
    take('\\bin\\s+half an hour\\b', function () { relMin = 30; }) ||
    take('\\bin\\s+' + N + '\\s*(hours?|hrs?|h|minutes?|mins?|m)\\b', function (m) { var n = num(m[1]); relMin = Math.round(/^h/i.test(m[2]) ? n * 60 : n); if (!(relMin > 0)) { relMin = null; return false; } });

    /* how long */
    if (!rep) take('\\bfor\\s+' + N + '\\s+(days?|nights?|weeks?)\\b', function (m) {
      var n = Math.round(num(m[1])), u = m[2].charAt(0).toLowerCase(); if (!(n >= 1) || n > 400) return false;
      spanDays = u === 'w' ? n * 7 : u === 'n' ? n + 1 : n;
    });
    take('\\bfor\\s+half an hour\\b', function () { dur = 30; }) ||
    take('\\bfor\\s+an hour and a half\\b', function () { dur = 90; }) ||
    take('\\b(?:for\\s+)?' + N + '\\s*(?:hours?|hrs?|h)\\s*(?:and\\s+)?(\\d{1,2})\\s*(?:minutes?|mins?|m)?\\b', function (m) { if (/^(a|an)$/i.test(m[1]) && !/^\s*for/i.test(m[0])) return false; dur = Math.round(num(m[1]) * 60) + (+m[2]); }) ||
    take('\\bfor\\s+' + N + '\\s*(hours?|hrs?|h|minutes?|mins?|m)\\b', function (m) { dur = Math.round(/^h/i.test(m[2]) ? num(m[1]) * 60 : num(m[1])); }) ||
    take('\\b(\\d+(?:\\.\\d+)?)\\s?(hours?|hrs?|minutes?|mins?)\\b', function (m) { dur = Math.round(/^h/i.test(m[2]) ? parseFloat(m[1]) * 60 : parseFloat(m[1])); });
    if (dur != null && !(dur > 0 && dur <= 1440)) dur = null;

    /* a first and a last day: "June 3 to June 10", "June 3-10", "3/6 to 3/10" */
    take('\\b(?:from\\s+|on\\s+)?(' + MONTH + ')\\s+(\\d{1,2})' + ORD + '?(?:,?\\s+(20\\d{2}))?\\s*' + SPAN + '\\s*(?:(' + MONTH + ')\\s+)?(\\d{1,2})' + ORD + '?(?![\\d:]|\\s?(?:am|pm)\\b)(?:,?\\s+(20\\d{2}))?', function (m) {
      var mo1 = monthIndex(m[1]), r = spanMD(mo1, +m[2], m[4] ? monthIndex(m[4]) : mo1, +m[5], m[3] ? +m[3] : m[6] && !m[4] ? +m[6] : null);
      if (!r) return false; setSpan(r, m);
    }) ||
    take('\\b(?:from\\s+|on\\s+)?(\\d{1,2})\\/(\\d{1,2})\\s*' + SPAN + '\\s*(\\d{1,2})\\/(\\d{1,2})(?![\\/\\d])', function (m) {
      var r = spanMD(+m[1], +m[2], +m[3], +m[4], null); if (!r) return false; setSpan(r, m);
    });
    /* dates written with numbers */
    if (!explicit) take('\\b(?:on\\s+|by\\s+)?(20\\d{2})-(\\d{1,2})-(\\d{1,2})\\b', function (m) { if (!D.isValid(+m[1], +m[2], +m[3])) return false; setDate(D.ymd(+m[1], +m[2], +m[3]), m); });
    if (!explicit) take('\\b(?:on\\s+|by\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?(?![\\/\\d])(?!\\s*(?:cups?|lbs?|tsp|tbsp|kg|inch|in|miles?|of|marathon|price|off|pint|gallon|tank|done|full|rating|stars?|teaspoons?|pounds?|batch|dozen|loaf|pan|bag|bottle|glass|hour|day|mile|size)\\b)', function (m) {
      var mo = +m[1], d = +m[2], y = m[3] ? (m[3].length === 2 ? 2000 + (+m[3]) : +m[3]) : null, t;
      if (mo > 12 && d <= 12) { t = mo; mo = d; d = t; }
      var r = resolveMD(mo, d, y); if (!r) return false; setDate(r, m);
    });
    if (!explicit) take('\\b(?:on\\s+|by\\s+)?(?:the\\s+)?(\\d{1,2})' + ORD + '?\\s+(?:of\\s+)?(' + MONTH + ')(?:,?\\s+(20\\d{2}))?', function (m) {
      /* in "at 4 jan 5" the 4 is the hour */
      if (/(?:\bat|@|\baround)\s*$/i.test(s.slice(0, m.index)) || (!m[3] && /^\s*\d{1,2}(?:st|nd|rd|th)?(?![\d:]|\s?(?:am|pm)\b)/i.test(s.slice(m.index + m[0].length)))) return false;
      var r = resolveMD(monthIndex(m[2]), +m[1], m[3] ? +m[3] : null); if (!r) return false; setDate(r, m);
    });
    if (!explicit) take('\\b(?:on\\s+|by\\s+)?(' + MONTH + ')\\s+(\\d{1,2})' + ORD + '?(?![\\d:]|\\s?(?:am|pm)\\b)(?:,?\\s+(20\\d{2}))?(?!\\d)', function (m) {
      if (!m[3] && COUNT_AFTER.test(s.slice(m.index + m[0].length)) && !/(?:st|nd|rd|th)$/i.test(m[0])) return false;
      var r = resolveMD(monthIndex(m[1]), +m[2], m[3] ? +m[3] : null); if (!r) return false; setDate(r, m);
    });
    if (!explicit && !(rep && rep.freq === 'month')) {
      take('\\b(?:on|by)\\s+(?:the\\s+)?(\\d{1,2})' + ORD + '\\b', function (m) { var r = nextDom(+m[1]); if (!r) return false; setDate(r, m); }) ||
      take('\\b(?:the\\s+)?(\\d{1,2})' + ORD + '(?=\\s*(?:$|at\\b|@|\\d|noon|midnight))', function (m) { var r = nextDom(+m[1]); if (!r) return false; setDate(r, m); });
    }
    if (!explicit) {
      var HOL = "(new year'?s'? eve|nye|new year'?s'? day|new year'?s'?|christmas eve|christmas day|christmas|xmas eve|xmas day|xmas|boxing day|valentine'?s'? day|valentine'?s'?|halloween)";
      var holDate = function (w) {
        w = w.toLowerCase();
        var md = /^nye|new.*eve/.test(w) ? [12, 31] : /eve/.test(w) ? [12, 24] : /new/.test(w) ? [1, 1] : /christ|xmas/.test(w) ? [12, 25] : /box/.test(w) ? [12, 26] : /valen/.test(w) ? [2, 14] : [10, 31];
        return resolveMD(md[0], md[1], null);
      };
      var hol = function (m) {
        if (s.slice(0, m.index).trim() === '' && s.slice(m.index + m[0].length).trim() === '') return false;
        setDate(holDate(m[1]), m);
      };
      take('\\b(?:on|by)\\s+' + HOL + '\\b', hol) || take('\\b' + HOL + '(?=\\s*$)', hol) ||
      /* "new years eve party 8pm" is on that day and keeps its name. "buy christmas eve pyjamas" is not. */
      take('\\b' + HOL + '(?=\\s+\\S)', function (m) {
        var after = s.slice(m.index + m[0].length), clockNext = new RegExp('^\\s*(?:at\\s+|@\\s*|around\\s+)?(?:' + TX + '|\\d{1,2}(?=\\s*$))', 'i').test(after);
        if (HAS_DAY.test(s) || PREPARING.test(s)) return false;
        if (!/(?:eve|day|nye)$/i.test(m[1]) && !clockNext) return false;
        if (!clockNext && !(M.EVENT.test(after) || /\b(?:fireworks|countdown|celebrations?|meal|walk|mass|service|swim|run|drive|visit)\b/i.test(after))) return false;
        setDate(holDate(m[1]), m); named = !clockNext || m.index <= 1;
        return named ? ' ' + m[1] + ' ' : ' ';
      });
    }

    /* an end said apart from the start: "at 8 Saturday until noon". Set aside first so it is not taken for the start. */
    var UNTIL = '\\b(?:until|untill|till|til|ending(?:\\s+at)?|finishing(?:\\s+at)?)\\s+(?:(noon|midday|midnight)|(\\d{1,2})(?::(\\d{2}))?(' + MER + ')?)(?![\\d:])', stop = null;
    take(UNTIL, function (m) {
      var before = s.slice(0, m.index);
      if (!AFTER_TIMES.test(s.slice(m.index + m[0].length)) || /(?:\d\s?(?:am|pm|a|p)?|noon|midday|midnight)\s*$/i.test(before)) return false;
      if (!HAS_CLOCK.test(before) && !new RegExp('\\b' + REL + '\\s+\\d{1,2}\\b', 'i').test(before)) return false;
      stop = m;
    });

    /* times */
    take('(?:\\b(?:at|by|around|about)\\s+|@\\s*)?\\b((?:' + TX + '|\\d{1,2})(?:' + SEP + '(?:' + TX + '|\\d{1,2}))+)', function (m) {
      var list = m[1].split(SEP).map(function (x) {
        x = x.trim(); if (/^(?:noon|midday)$/i.test(x)) return { t: 720 }; if (/^midnight$/i.test(x)) return { t: 0 };
        var k = /^(\d{1,2})(?::(\d{2}))?\s?(am|pm)?$/i.exec(x); return k ? clock(+k[1], +(k[2] || 0), mer(k[3]), k[1]) : null;
      }), i, c, pm;
      if (list.some(function (c) { return !c; })) return false;
      /* "at 7 and 5pm": an hour with no am or pm takes the half of the day that keeps the list in order */
      for (i = list.length - 2; i >= 0; i--) {
        c = list[i]; if (!c.amb || list[i + 1].t == null) continue;
        pm = (c.amb.h % 12) * 60 + c.amb.m + 720;
        list[i] = { t: pm < list[i + 1].t ? pm : pm - 720 };
      }
      times = list;
    }) ||
    take('\\b(?:from\\s+|at\\s+)?(\\d{1,2})(?::(\\d{2}))?(' + MER + ')?\\s*(?:-|to|until|till)\\s*(noon|midday|midnight)\\b', function (m) {
      var stop = /midnight/i.test(m[4]) ? 1440 : 720, c = clock(+m[1], +(m[2] || 0), mer(m[3]), m[1]); if (!c) return false;
      time = c.amb ? (c.amb.h % 12) * 60 + c.amb.m + (stop === 1440 ? 720 : 0) : c.t;
      if (time >= stop) return false;
      endT = stop;
    }) ||
    take('\\b(from\\s+|at\\s+)?(\\d{1,2})(?::(\\d{2}))?(' + MER + ')?\\s*(?:-|to|until|till)\\s*(\\d{1,2})(?::(\\d{2}))?(' + MER + ')?(?![\\d:])', function (m) {
      var p1 = mer(m[4]), p2 = mer(m[7]);
      if (!m[1] && !p1 && !p2 && m[3] == null && m[6] == null && !bareRange(m)) return false;
      var a = clock(+m[2], +(m[3] || 0), p1, m[2]), b = clock(+m[5], +(m[6] || 0), p2, m[5]);
      if (!a || !b) return false;
      if (a.amb && b.t != null && p2) { a = clock(a.amb.h, a.amb.m, p2); if (a.t > b.t) a.t -= 720; if (a.t < 0) return false; }
      else if (b.amb && a.t != null && p1) { b = clock(b.amb.h, b.amb.m, p1); if (b.t <= a.t) b.t += 720; }
      if (a.amb) { amb = a.amb; ambEnd = b.amb || { t: b.t }; }
      else { time = a.t; endT = b.amb ? null : b.t; if (b.amb) { endT = (b.amb.h % 12) * 60 + b.amb.m; while (endT <= time) endT += 720; } }
    }) ||
    take('(?:\\b(at|by|before|around|about)\\s+|@\\s*)?\\b(noon|midday|midnight)\\b', function (m) {
      if (!/midnight/i.test(m[2])) { time = 720; return; }
      /* "by midnight" is the last minute of the day; "at midnight" is the end of the night of that day */
      if (/^(?:by|before)$/i.test(m[1] || '')) time = 1439; else { time = 0; midnight = true; }
    }) ||
    take('(?:\\b(?:at|by|around|about)\\s+|@\\s*)?\\b(\\d{1,2})(?::(\\d{2})|\\.(\\d{2})(?=\\s?[ap]m))(' + MER + ')?(?![\\d:])', function (m) {
      var c = clock(+m[1], +(m[2] || m[3]), mer(m[4]), m[1]); if (!c) return false;
      if (c.amb) amb = c.amb; else time = c.t;
    }) ||
    take('(?:\\b(?:at|by|around|about)\\s+|@\\s*)?\\b(\\d{1,2})(' + MER + ')', function (m) { var c = clock(+m[1], 0, mer(m[2])); if (!c) return false; time = c.t; }) ||
    take("(?:\\b(?:at|around)\\s+|@\\s*)(\\d{1,2})(?:\\s*o'?clock)?(?![\\d:.\\/%]|-[a-z]|" + ORD + "\\b|\\s*(?:guys\\b|degrees|houses|homes|options|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|people|pages?|percent|k\\b|x\\b|x\\s*\\d|times?\\b))", function (m) {
      if (/\b(?:look|looking|peek|glance|stare|laugh|throw|yell|aim|shout|point)\s*$/i.test(s.slice(0, m.index)) && /^\s*[a-z]/i.test(s.slice(m.index + m[0].length))) return false;
      var c = clock(+m[1], 0, null, m[1]); if (!c) return false;
      if (c.amb) amb = c.amb; else time = c.t;
    }) ||
    take("\\b(\\d{1,2})\\s*o'?clock\\b", function (m) { var c = clock(+m[1], 0, null); if (!c) return false; if (c.amb) amb = c.amb; else time = c.t; }) ||
    take('\\b((?:' + REL + ')(?:' + SEP + REL + ')*)\\s+(\\d{1,2})(?![\\d:.\\/%-])', function (m) {
      var after = s.slice(m.index + m[0].length), c;
      if (!/^\s*(?:$|(?:for|with|w|until|till)\b)/i.test(after) && !hourBefore(after, +m[2], true)) return false;
      c = clock(+m[2], 0, null, m[2]); if (!c) return false;
      if (c.amb) amb = c.amb; else time = c.t;
      /* "sat" and "sun" are words too, so say that this one is a day */
      return (/^(?:sat|sun|mon|wed)$/i.test(m[1]) && !/\b(?:this|next|on|by|every|each)\s*$/i.test(s.slice(0, m.index)) ? ' on ' : ' ') + m[1] + ' ';
    }) ||
    /* an hour with nothing to mark it: "12 lunch with Priya", "breakfast w Al 8", "pick kids up 3 tomorrow" */
    take('^\\s*(\\d{1,2})(?=\\s+[a-z])', function (m) { if (!hourBefore(s.slice(m.index + m[0].length), +m[1])) return false; amb = { h: +m[1], m: 0 }; bare = m[1]; }) ||
    take('\\s(\\d{1,2})(?=\\s*(?:$|(?:for|until|till|on|this|next|today|tomorrow|' + DAYW + ')\\b))', function (m) {
      var before = s.slice(0, m.index), h = +m[1], met = new RegExp("\\b(?:w|with)\\s+[a-z][a-z'. &-]*$", 'i').test(before), day = new RegExp('^\\s*(?:on\\s+|this\\s+|next\\s+)?(?:today|tomorrow|' + DAYW + ')\\b', 'i').test(s.slice(m.index + m[0].length));
      if (h < 1 || h > 12 || M.COUNT_BEFORE.test(before) || COUNT_HERE.test(before) || GROUPS.test(before) || M.SUMS.test(before) || M.DISTANCE.test(before) || /\b(?:buy|get|grab|order|for|to|least|than|with|w)\s*$/i.test(before) || /^\s*(?:buy|get|grab|order)\b/i.test(before)) return false;
      if (!((met && M.EVENT.test(before)) || (day && (M.EVENT.test(before) || /^\s*(?:pick|drop|collect|meet|leave)\b/i.test(before))))) return false;
      if (/\b(?:movie|game|match)\b/i.test(before) && !met) return false;
      amb = { h: h, m: 0 }; bare = m[1];
    }) ||
    /* the others in the sentence have a time, so a number at the end of this one is a time as well: "gym 6am, breakfast 7" */
    (ctx.near && take('\\s(\\d{1,2})(?=\\s*$)', function (m) { if (!hourAtEnd(s.slice(0, m.index), +m[1])) return false; amb = { h: +m[1], m: 0 }; bare = m[1]; }));
    if (stop && (time != null || amb) && endT == null && !ambEnd && !midnight) (function (m) {
      var c = m[1] ? { t: /midnight/i.test(m[1]) ? 1440 : 720 } : clock(+m[2], +(m[3] || 0), mer(m[4]), m[2]), e; if (!c) return;
      if (amb) { ambEnd = c.amb || { t: c.t }; return; }
      if (!c.amb) { endT = c.t; return; }
      e = (c.amb.h % 12) * 60 + c.amb.m; while (e <= time) e += 720; endT = e;
    })(stop);

    /* dates written with words */
    if (!explicit) take('\\b(?:(?:on\\s+)?the\\s+)?' + ORDW + '\\s+(' + DAYW + ')\\s+(?:of|in)\\s+(?:(the|this|next)\\s+month|(' + MONTH + '))', function (m) {
      var p = D.parts(today), nth = nthOf(m[1]), wd = dayIndex(m[2]), y = p.y, mo = p.m, i, c;
      if (m[4]) mo = monthIndex(m[4]); else if (/next/i.test(m[3])) { if (++mo > 12) { mo = 1; y++; } }
      for (i = 0; i < 14; i++) {
        c = D.nthDate(y, mo, nth, wd);
        if (c && c >= today) { setDate(c, m); return; }
        if (m[4]) y++; else if (++mo > 12) { mo = 1; y++; }
      }
      return false;
    });
    if (!explicit) {
      take('\\b(this\\s+|next\\s+|on\\s+|by\\s+)?(' + RELLIST + ')\\b', function (m) {
        var pre = (m[1] || '').trim().toLowerCase();
        multi = m[2].split(SEP).map(function (w) { return { w: w.toLowerCase(), pre: pre }; });
        lead = isLead(m);
      }) ||
      /* "a week from Tuesday", "a week today", "Tuesday week" */
      take('\\b(?:in\\s+)?(?:(?:(' + N.slice(1, -1) + ')\\s+)?(weeks?)|(?:a\\s+)?(fortnight))\\s+(?:(?:from|on|after)\\s+)?(today|tomorrow|' + DAYW + ')\\b', function (m) { return !m[1] && /\b(?:next|this|last|every|each|other|per)\s*$/i.test(s.slice(0, m.index)) ? false : weekOn(m, m[3] ? 2 : m[1] ? num(m[1]) : 1, m[4]); }) ||
      take('\\b(?:on\\s+)?(today|tomorrow|' + DAYW + ')\\s+(week|fortnight)(?=\\s*(?:$|[,.;]|at\\b|@|\\d|for\\b|with\\b|w\\b|noon|midnight)|\\s+[a-z])', function (m) {
        var after = s.slice(m.index + m[0].length);
        if (/^\s+[a-z]/i.test(after) && !/^\s+(?:at|for|with|w|noon|midnight)\b/i.test(after) && !(isLead(m) && hourBefore(after, 2, true))) return false;
        return weekOn(m, /^f/i.test(m[2]) ? 2 : 1, m[1]);
      }) ||
      /* "Monday next week", "next week Monday" */
      take('\\b(?:on\\s+)?(?:(' + DAYW + ')\\s+(?:of\\s+)?next\\s+week|next\\s+week\\s+(?:on\\s+)?(' + DAYW + '))\\b', function (m) { setDate(D.addDays(D.addDays(D.startOfWeek(today, 1), 7), (dayIndex(m[1] || m[2]) + 6) % 7), m); }) ||
      take('\\bday after tomorrow\\b', function (m) { setDate(D.addDays(today, 2), m); }) ||
      take('\\b(?:on\\s+|by\\s+)?(today|tomorrow|tmrw|tmr|yesterday(?![\'\u2019]s))\\b', function (m) { var w = m[1].toLowerCase(); setDate(D.addDays(today, w === 'today' ? 0 : w === 'yesterday' ? -1 : 1), m); }) ||
      take('\\b(?:in|after)\\s+' + N + '\\s+(days?|weeks?|months?|years?)\\b', function (m) {
        var n = Math.round(num(m[1])), u = m[2].toLowerCase().charAt(0); if (!(n >= 0) || n > 5000) return false;
        setDate(u === 'd' ? D.addDays(today, n) : u === 'w' ? D.addDays(today, n * 7) : D.addMonths(today, u === 'm' ? n : n * 12), m);
      }) ||
      take('\\b' + N + '\\s+(days?|weeks?|months?)\\s+from\\s+(?:now|today)\\b', function (m) {
        var n = Math.round(num(m[1])), u = m[2].toLowerCase().charAt(0);
        setDate(u === 'd' ? D.addDays(today, n) : u === 'w' ? D.addDays(today, n * 7) : D.addMonths(today, n), m);
      }) ||
      take('\\b(?:(this|next|on|the)\\s+)?weekend\\b', function (m) {
        if (!m[1] && !/^\s*(?:$|[,.;:!?]|at\b|@|with\b|for\b)/i.test(s.slice(m.index + m[0].length))) return false;
        var k = D.dow(today), d = k === 0 ? today : D.addDays(today, 6 - k);
        setDate(/next/i.test(m[1] || '') ? D.addDays(d, k === 0 ? 6 : 7) : d, m);
      }) ||
      take('\\bnext\\s+(week|month|year)\\b', function (m) { var u = m[1].toLowerCase(); setDate(u === 'week' ? D.addDays(today, 7) : D.addMonths(today, u === 'month' ? 1 : 12), m); }) ||
      take('\\b(?:(?:by|at|before)\\s+)?(?:the\\s+)?end of (?:the\\s+)?(month|year)\\b', function (m) {
        var p = D.parts(today); setDate(/month/i.test(m[1]) ? D.ymd(p.y, p.m, D.daysInMonth(p.y, p.m)) : D.ymd(p.y, 12, 31), m);
      }) ||
      take('\\b(this\\s+|next\\s+|on\\s+|by\\s+)?(' + DAYW + ')\\b(?!' + SEP + ')', function (m) {
        var w = m[2].toLowerCase(), pre = (m[1] || '').trim().toLowerCase();
        if (!pre && /^(sun|sat|mon|wed)$/.test(w) && !/^\s*(?:$|[,.;:]|at\b|@|noon|midnight|morning|afternoon|evening|night)/i.test(s.slice(m.index + m[0].length)) &&
          !new RegExp('\\b' + w + '\\s+(?:at\\s+|@\\s*|around\\s+)?(?:noon|midnight|\\d{1,2}(?::\\d\\d|\\s?(?:am|pm|[ap])\\b))', 'i').test(raw)) return false;
        pending = { dow: dayIndex(w), pre: pre }; lead = isLead(m);
      });
    }
    /* only a month: "party in march". There is no day in that, so it is not put on one. */
    if (!explicit && !pending && !multi && !rep && relMin == null && !tonight && !thisPart) (function () {
      var whole = s;
      take('\\b(?:(?:some\\s?time\\s+)?(?:in|during|by|around|this|next)\\s+(?:the\\s+)?)?(?:(?:early|mid|late|beginning\\s+of|start\\s+of|middle\\s+of|end\\s+of)[\\s-]+)?(' + MONTH + ')(?:\\s+(20\\d{2}))?(?=\\s*(?:$|[,.;!?)]|at\\b|@|with\\b|for\\b|\\d{1,2}(?::\\d\\d)?\\s?(?:am|pm)))', function (m) {
        var said = m[0].trim().split(/\s+/).length > 1, mo = monthIndex(m[1]), y, d;
        if (!said) return false;   /* a bare month can be a name: "Thank June" */
        y = m[2] ? +m[2] : +today.slice(0, 4); d = D.ymd(y, mo, 1); if (!m[2] && d.slice(0, 7) < today.slice(0, 7)) d = D.ymd(y + 1, mo, 1); if (/\bnext\b/i.test(m[0]) && d.slice(0, 4) === today.slice(0, 4)) d = D.ymd(y + 1, mo, 1);
        month1 = { from: d < today ? today : d, long: whole.replace(/\s+/g, ' ').trim() };
      });
    })();
    if (explicit || pending || multi) take('\\blater\\b', function () { });
    else if (time == null && !amb && !rep && relMin == null && !tonight && !thisPart) take('(?:\\b(?:some ?day|sometime|eventually|later)(?=\\s*$)|^\\s*(?:some ?day|sometime|eventually|later)\\b:?)', function () { later = true; });

    /* what is left is the title */
    var title = s.replace(/\s+/g, ' ').trim(), prev;
    do { prev = title; title = title.replace(LEAD, '').replace(TRAIL, '').replace(/^[\s,.;:!\-]+|[\s,.;:!\-]+$/g, ''); } while (title !== prev);
    title = M.restore(title.split(SEP).join(' and ').split(COMMA).join(',').replace(/\u0003/g, ' to '), fixes, held);
    var guess = M.guesses(raw, title, fixes);
    if (bare) { guess = guess || {}; guess.time = guess.time || bare; }
    if (named) title = title.replace(/\bnye\b/i, 'NYE');
    if (title && /^[a-z]/.test(title)) title = title.charAt(0).toUpperCase() + title.slice(1);

    /* work out the day and the hour */
    var hint = part === 'morning' ? 'am' : part ? 'pm' : AM_WORDS.test(title) ? 'am' : PM_WORDS.test(title) ? 'pm' : null;
    /* after a "then" the hour comes later in the day than the one before it */
    function pick(a, isToday, fixedDay) {
      var c = pickHour(a, isToday, fixedDay), late = ctx.then ? ctx.then.time : carried ? ctx.trail.time : null;
      if (late != null && !hint && c.t < late && c.t < 720 && c.t + 720 > late) c = { t: c.t + 720 };
      return c;
    }
    function pickHour(a, isToday, fixedDay) {
      var am = (a.h % 12) * 60 + a.m, pm = am + 720;
      /* a morning or evening word settles the hour; when that hour has already gone by today, it means tomorrow */
      if (hint) { var ht = hint === 'am' ? am : pm; return { t: ht, roll: isToday && !fixedDay && ht < nowMin ? 1 : 0 }; }
      if (dayjob && a.h >= 5 && a.h < 12) return { t: am, roll: isToday && !fixedDay && am < nowMin ? 1 : 0 };
      if (a.h === 12) return { t: pm };
      if (isToday) {
        if ((a.h >= 7 || (a.h >= 5 && nowMin >= 240)) && am >= nowMin) return { t: am };
        if (pm >= nowMin) return { t: pm };
        if (!fixedDay) return { t: a.h >= 7 ? am : pm, roll: 1 };
        return { t: pm };
      }
      return { t: a.h >= 7 ? am : pm };
    }
    function dayFor(el, t, a) {
      if (el.w === 'today') return today;
      if (el.w === 'tomorrow') return D.addDays(today, 1);
      var k = el.dow != null ? el.dow : dayIndex(el.w), diff = (k - D.dow(today) + 7) % 7;
      if (el.pre === 'next') return D.addDays(D.addDays(D.startOfWeek(today, 1), 7), (k + 6) % 7);
      if (diff) return D.addDays(today, diff);
      if (el.pre === 'this') return today;
      if (a) { var c = pick(a, true, true); return c.t >= nowMin ? today : D.addDays(today, 7); }
      if (t == null && part) return nowMin < (part === 'morning' ? 720 : part === 'afternoon' ? 1080 : 1440) ? today : D.addDays(today, 7);
      return t != null && t >= nowMin ? today : D.addDays(today, 7);
    }
    function build(d, fixed, plain) {
      var o = { kind: 'item', title: title, date: d, time: time, dur: dur, part: null, repeat: null, text: text }, c, e;
      /* what the sentence itself said, as opposed to what was filled in */
      o.said = { date: !!(explicit || pending || multi || rep || later || tonight || thisPart || relMin != null), time: time != null || !!amb };
      if (guess) o.guess = guess;
      if (amb) {
        c = pick(amb, !plain && d === today, fixed);
        if (c.roll) o.date = D.addDays(d, 1);
        o.time = c.t; o.assumed = true; o.alt = (c.t + 720) % 1440;
        /* nothing to ask when a word in the sentence settles it, or when it is lunch time to mid afternoon */
        o.settled = !!hint || dayjob || ((amb.h === 12 || amb.h < 5) && !/\b(?:flight|fly|train|bus|ferry|airport|leave|shift|alarm|drive)\b/i.test(title));
        if (ambEnd) { e = ambEnd.t != null ? ambEnd.t : (ambEnd.h % 12) * 60 + ambEnd.m; while (e <= o.time) e += 720; if (e - o.time < 1440) o.dur = e - o.time; }
      } else if (time != null && endT != null && endT !== time) {
        /* an end that is earlier than the start is on the next morning */
        e = endT > time ? endT - time : endT + 1440 - time; if (endT > time || e <= 960) o.dur = e;
      }
      if (o.time == null && part) o.part = part;
      return o;
    }
    if (month1 && !title) return [{ kind: 'unclear', text: text }];
    if (!title) return (explicit || pending || multi || time != null || amb || times || rep || relMin != null) ? [{ kind: 'unclear', text: text }] : [];

    var list = [], carry = null, trail = null;
    function lasting(o) { if (end && o.date) o.end = D.addDays(o.date, D.diffDays(date, end)); else if (spanDays > 1 && o.date) o.end = D.addDays(o.date, spanDays - 1); return o; }
    /* midnight closes the night of the day it was said for, so it is the very start of the next one */
    function night(o, byName) {
      if (!midnight || o.time !== 0 || !o.date || o.end) return o;
      o.night = o.date; if (byName) o.other = { date: o.date, night: null };
      o.date = D.addDays(o.date, 1); return o;
    }
    var prevT = null;
    (times || [null]).forEach(function (slot) {
    if (slot) {
      amb = slot.amb || null; time = slot.amb ? null : slot.t;
      if (amb && prevT != null) { time = (amb.h % 12) * 60 + amb.m; if (time <= prevT) time += 720; amb = null; }
    }
    if (rep) {
      var anchor = explicit ? date : pending ? dayFor(pending, null, null) : today, until = end && explicit ? end : repTo;
      if (repMonth) {
        var y0 = repMonth.y || +today.slice(0, 4), a0, b0, k0;
        for (k0 = 0; k0 < 3; k0++) {
          a0 = D.ymd(y0 + k0, repMonth.mo, 1); b0 = D.ymd(y0 + k0, repMonth.mo, D.daysInMonth(y0 + k0, repMonth.mo));
          if (a0 < anchor) a0 = anchor;
          if (a0 <= b0 && (!rep.days || D.firstStart(rep, a0) <= b0)) { anchor = a0; until = b0; break; }
        }
      }
      if (midnight && !explicit && !pending && anchor === today) anchor = D.addDays(today, 1);
      if (rep.freq === 'week' && !rep.days) rep.days = [D.dow(anchor)];
      if (rep.freq === 'month' && !rep.dom && !rep.nth) rep.dom = D.parts(anchor).d;
      (doms || [rep.dom]).forEach(function (dom) {
        var r = { freq: rep.freq }; if (rep.every > 1) r.every = rep.every; if (rep.days) r.days = rep.days;
        if (rep.nth) { r.nth = rep.nth; r.wd = rep.wd; } else if (rep.freq === 'month') r.dom = dom;
        var o = build(D.firstStart(r, anchor), true, true);
        o.date = D.firstStart(r, anchor); o.repeat = r;
        if (repFor) until = D.addDays(repFor.u === 'm' ? D.addMonths(o.date, repFor.n) : D.addDays(o.date, repFor.n * (repFor.u === 'w' ? 7 : 1)), -1);
        if (until) { while (until < o.date) until = D.addMonths(until, 12); r.until = until; }
        o.habitable = (r.freq === 'day' || r.freq === 'week') && !(r.every > 1) && !r.until;
        o.asHabit = (r.freq === 'day' || but) && o.habitable && o.time == null && !explicit;
        if (second) { o.other = { repeat: { freq: 'month', nth: 2, wd: r.days[0] } }; o.other.date = D.firstStart(o.other.repeat, anchor); }
        list.push(o);
      });
    } else if (multi) {
      multi.forEach(function (el) { list.push(night(build(dayFor(el, time, amb), true), true)); });
    } else if (relMin != null && !slot) {
      var total = nowMin + relMin, o1 = build(D.addDays(today, Math.floor(total / 1440)), true);
      o1.time = total % 1440; o1.assumed = false; list.push(o1);
    } else if (later) {
      list.push(build(null, true));
    } else if (month1) {
      /* it waits in Later with the month in its name, and the preview asks for the day */
      var o2 = build(month1.from, true, true); o2.date = null; o2.month = month1.from; o2.short = o2.title; o2.title = month1.long.charAt(0).toUpperCase() + month1.long.slice(1); o2.said.date = true; list.push(o2);
    } else {
      var d0, fixed = true;
      if (explicit) d0 = date;
      else if (pending) d0 = dayFor(pending, time, amb);
      else if (tonight || thisPart) d0 = today;
      else if (ctx.then) d0 = ctx.then.date;
      else if (ctx.carry) d0 = ctx.carry;
      else if (ctx.trail && (time != null || amb)) { d0 = ctx.trail.date; carried = d0 !== ctx.defaultDate; }
      else { d0 = ctx.defaultDate; fixed = false; }
      list.push(night(lasting(build(d0, fixed, !!times && !fixed)), (explicit || pending) && d0 !== today));
      if (lead && (explicit || pending)) carry = d0;
      /* "gym 6am tomorrow, breakfast 7": the day said last goes on for the ones with a time. The preview offers the other day. */
      if (carried) { var o3 = list[list.length - 1]; o3.said.date = true; if (o3.time == null || ctx.defaultDate !== today || o3.time > nowMin) o3.orDay = ctx.defaultDate; }
      else if ((explicit || pending) && !end && d0) trail = { date: d0, time: list[list.length - 1].time };
    }
    if (list.length) prevT = list[list.length - 1].time;
    });
    if (carry) ctx.carry = carry; if (trail) ctx.trail = trail; else if (carried && list[0].time != null) ctx.trail = { date: ctx.trail.date, time: list[0].time };
    /* a number left at the end may still be an hour: "zumba 7". It stays in the name, and the preview asks. */
    var tail = !ctx.asking && list.length === 1 && list[0].time == null && !list[0].part && !later && !month1 && /^(.*[a-z].*?)\s+(\d{1,2})(?:\s*(?:to|-|until|till)\s*(\d{1,2}))?$/i.exec(list[0].title), k, q;
    /* two hours, "proposal 9-11" or "9-11 gym", are a time. The preview offers to leave them in the name. */
    var lead9 = !tail && !ctx.asking && list.length === 1 && list[0].time == null && !list[0].part && !later && !month1 && /^(\d{1,2})\s*(?:to|-)\s*(\d{1,2})\s+([a-z].*)$/i.exec(list[0].title);
    if (lead9 && +lead9[2] >= 1 && +lead9[2] <= 12 && hourBefore(' ' + lead9[3], +lead9[1])) tail = [0, lead9[3], lead9[1], lead9[2]];
    if (tail && hourAtEnd(tail[1], +tail[2]) && (!tail[3] || (+tail[3] >= 1 && +tail[3] <= 12))) {
      k = { today: today, nowMin: nowMin, defaultDate: list[0].date || ctx.defaultDate, asking: true };
      q = parseSegment(tail[1] + (tail[3] ? ' from ' + tail[2] + ' to ' + tail[3] : ' at ' + tail[2]), k)[0];
      if (q && q.time != null && tail[3]) {
        var it9 = list[0], day9 = it9.said.date; it9.asName = it9.title; it9.span = tail[2] + '-' + tail[3];
        ['title', 'time', 'dur', 'assumed', 'alt', 'guess', 'settled'].forEach(function (f) { if (f in q) it9[f] = q[f]; }); if (!day9) it9.date = q.date; it9.said.time = true;
      } else if (q && q.time != null) list[0].maybe = { title: q.title, time: q.time, dur: q.dur, date: list[0].said.date ? list[0].date : q.date };
    }
    return list;
  }

  /* opts.each(piece) may read a piece its own way ("move gym to 7"); it returns null to leave it to the reader */
  function parse(text, opts) {
    opts = opts || {};
    var now = opts.now || new Date(), today = D.fromDate(now), m = M.mend(text);
    var ctx = { today: today, nowMin: now.getHours() * 60 + now.getMinutes(), defaultDate: opts.defaultDate || today, carry: null, fixes: m.fixes, held: m.held };
    var out = [], after = [];
    pieces(m.text, after).forEach(function (seg, i, segs) {
      ctx.near = segs.some(function (x, j) { return j !== i && HAS_CLOCK.test(x); }); if ((after.brk || []).indexOf(i) >= 0) ctx.trail = null;
      var last = out[out.length - 1];
      ctx.then = after.indexOf(i) >= 0 && last && last.kind === 'item' && last.date && !last.repeat ? { date: last.night || last.date, time: last.night ? null : last.time } : null;
      var own = opts.each ? opts.each(M.release(seg, m.held).split(SEP).join(' and ').split(COMMA).join(',').replace(/\u0003/g, ' to '), out) : null;
      out = out.concat(own ? [own] : parseSegment(seg, ctx));
    });
    /* an hour that was clicked or picked before typing fills in only what the sentence leaves open */
    if (opts.defaultTime != null) out.forEach(function (o) { if (o.kind === 'item' && o.time == null && !o.part && (!o.said.date || o.repeat)) { o.time = opts.defaultTime; } });
    return out;
  }
  /* ---- a day that is over: "yesterday", "last night", "last Monday", "2 days ago", "on Dec 27" ----
     Gives { date, text (the words without it), lead, tail, mixed (another day is named too) }, or null. later: a date that is still ahead.
     A bare weekday is never one of these. "leftovers from yesterday", "since last Monday" and "Last Night in Montreal" are not either. */
  var WDAY = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)', PARTS = '(?:,?\\s+(?:in the\\s+)?(?:morning|afternoon|evening|night))?', NOTMORE = '(?![\\d:.\\/]*\\d|\\s*(?:am|pm|x\\s*\\d|km|k|mi|miles?|min(?:ute)?s?|hours?|pages?|lbs?|kgs?|reps?|sets?|cal(?:orie)?s?|g|oz|ml)\\b)';
  var OVER = [
    [new RegExp('\\b(?:the\\s+)?day\\s+before\\s+yesterday' + PARTS + '\\b', 'gi'), function (m, t) { return D.addDays(t, -2); }],
    [new RegExp('\\b(?:(?:late|early|earlier)\\s+)?yesterday' + PARTS + '\\b', 'gi'), function (m, t) { return D.addDays(t, -1); }],
    [/\b(?:late\s+)?last\s+night\b/gi, function (m, t) { return D.addDays(t, -1); }],
    [new RegExp('\\b(?:on\\s+)?(?:last|this\\s+past|past)\\s+' + WDAY + PARTS + '\\b', 'gi'), function (m, t) { return D.addDays(t, -((D.dow(t) - dayIndex(m[1]) + 7) % 7 || 7)); }],
    [new RegExp('\\b(?:about\\s+)?(?:(a\\s+couple(?:\\s+of)?)|' + N.slice(0, -1) + '))\\s+(day|night|week)s?\\s+ago' + PARTS + '\\b', 'gi'), function (m, t) { var n = m[1] ? 2 : num(m[2]); return n % 1 || n > 3000 ? null : D.addDays(t, -n * (/^w/i.test(m[3]) ? 7 : 1)); }],
    [new RegExp('\\b(?:on\\s+)?(?:' + WDAY + ',?\\s+)?(' + MONTH + ')\\s+(\\d{1,2})' + ORD + '?(?:,?\\s+(20\\d{2})\\b)?' + NOTMORE, 'gi'), function (m, t) { return gone(t, monthIndex(m[2]), +m[3], m[4] && +m[4]); }],
    [new RegExp('\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})' + ORD + '?\\s+(?:of\\s+)?(' + MONTH + ')(?:,?\\s+(20\\d{2})\\b)?' + NOTMORE, 'gi'), function (m, t) { return gone(t, monthIndex(m[2]), +m[1], m[3] && +m[3]); }],
    [/\bon\s+(20\d{2})-(\d{1,2})-(\d{1,2})\b/gi, function (m, t) { return gone(t, +m[2], +m[3], +m[1]); }],
    [/\bon\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d\/])/gi, function (m, t) { var a = +m[1], b = +m[2], y = m[3] && +m[3]; if (a > 12 && b <= 12) { a = b; b = +m[1]; } return gone(t, a, b, y && y < 100 ? 2000 + y : y); }]
  ];
  /* without a year the date nearest to now is meant: up to about five months back it is over, otherwise it is still coming */
  function gone(t, mo, d, y) {
    var i, c, ty = +t.slice(0, 4); if (y) return D.isValid(y, mo, d) ? D.ymd(y, mo, d) : null;
    for (i = 0; i < 9; i++) if (D.isValid(ty - i, mo, d) && (c = D.ymd(ty - i, mo, d)) <= t) break; else c = null;
    if (c && D.diffDays(c, t) < 165) return c;
    for (i = 0; i < 9; i++) if (D.isValid(ty + i, mo, d) && (c = D.ymd(ty + i, mo, d)) > t) return c;
    return null;
  }
  function findPast(text, today) {
    var i, m, before, after, d;
    for (i = 0; i < OVER.length; i++) { OVER[i][0].lastIndex = 0; while ((m = OVER[i][0].exec(text))) {
      before = text.slice(0, m.index); after = text.slice(m.index + m[0].length);
      if (/\b(?:since|from|until|till|til|before|after|for|by|about|than|of|like|the)\s*$/i.test(before) || /^['\u2019]s\b/.test(after)) continue;
      if (/^[LY]/.test(m[0]) && /\b(?:of|read|reading|finished|started|watched)\s*$/.test(before)) continue;   /* "read 20 pages of Last Night": a name */
      if (/[a-z0-9]/i.test(before) && !/^[\s.,!;:]*$/.test(after) && !/^\s*,?\s*(?:in\s+\d|(?:at|with|for|of|from|to|before|after|while|during)\b|@|\d)/i.test(after)) continue;
      d = OVER[i][1](m, today); if (d) return { date: d, before: before, after: after };
    } }
    return null;
  }
  var STILL = new RegExp('\\b(?:tomorrow|tonight|today|this\\s+(?:morning|afternoon|evening|weekend)|next\\s+(?:week|month|' + DAYW + ')|(?:on\\s+)?' + DAYW + '(?=\\s*(?:$|[,.!]|at\\b|@|\\d{1,2}(?::|\\s?(?:am|pm)\\b))))', 'i');
  function pastDay(text, now) {
    var today = typeof now === 'string' ? now : D.fromDate(now), t = String(text || ''), f = findPast(t, today), left; if (!f) return null;
    left = (f.before.replace(/[\s,;:]+$/, '') + ' ' + f.after.replace(/^[\s,;:]+/, '')).replace(/\s+/g, ' ').trim(); if (!/[a-z0-9]/i.test(left)) return null;
    return { date: f.date, text: left, lead: !/[a-z0-9]/i.test(f.before.replace(/^\s*(?:and|so|also|ok|okay|well)\b/i, '')), tail: !/[a-z0-9]/i.test(f.after), later: f.date > today, mixed: f.date > today || STILL.test(left) || !!findPast(left, today) };
  }
  /* "Yesterday, ran 5k" and "ran 5k, yesterday": the comma does not cut the day off */
  /* "mom's birthday is May 4, 1960", "born 5/4/1960": a birthday is kept as a month and a day, so the year is not a thing of its own */
  var MON_ = '(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\\.?', DAY_ = '(?:' + MON_ + '\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MON_ + '|\\d{1,2}[/.-]\\d{1,2})', YEAR_ = '(?:\\s*,\\s*|\\s+|[/.-])(?:19|20)\\d\\d', BORN_ = '\\b(?:birthday|b-?day|born)\\b';
  var BIRTH1 = new RegExp('(' + BORN_ + '[\\s,:]*(?:(?:is|was|falls|on|the)\\s+)*' + DAY_ + ')' + YEAR_ + '(?=\\s*(?:$|[,.;!?\\n)]|(?:and|then|plus)\\b|&))', 'gi'), BIRTH2 = new RegExp('(' + DAY_ + ')' + YEAR_ + '(?=\\s+(?:is|was)\\s+[^,;\\n]{1,60}?' + BORN_ + ')', 'gi'), BIRTH3 = new RegExp('(' + BORN_ + '[\\s,:]*(?:(?:is|was|falls|on)\\s+)*)(?:19|20)\\d\\d-(\\d\\d)-(\\d\\d)\\b', 'gi');
  function noBirthYear(t) { return t.replace(BIRTH3, '$1$2/$3').replace(BIRTH1, '$1').replace(BIRTH2, '$1'); }
  function joinDay(text) {
    text = noBirthYear(String(text));
    var t = String(text), m = /^(\s*[^,:;\n]{4,32}?)\s*[,:]\s+(?=\S)/.exec(t), p; function only(x) { var d = pastDay('zzq ' + x.charAt(0).toLowerCase() + x.slice(1), '2027-06-15'); return d && d.text === 'zzq'; }
    if (m && only(m[1].trim())) t = m[1] + ' ' + t.slice(m[0].length);
    p = /\s*,\s*([^,;\n]{4,32})$/.exec(t); if (p && only(p[1].trim().replace(/[.!]+$/, ''))) t = t.slice(0, p.index) + ' ' + p[1];
    return t;
  }
  /* reads only a day or a time: "friday 1pm", "7", "later". Null when there is anything else in it. */
  function when(text, opts) {
    var r = parse('zzq ' + String(text || '').trim().replace(/^(\d{1,2})$/, 'at $1').replace(/^(\d{1,2})([0-5]\d)$/, 'at $1:$2').replace(/^(\d{1,2})\.([0-5]\d)$/, 'at $1:$2'), opts);
    if (r.length !== 1 || r[0].kind !== 'item' || r[0].title !== 'Zzq' || r[0].repeat) return null;
    return r[0].said.date || r[0].said.time || r[0].part ? r[0] : null;
  }
  /* a length of time: "45", "1h30", "1.5 hours", "90 min" */
  function length(text) {
    var t = String(text || '').trim().toLowerCase().replace(/,/g, '.'), m, n;
    if ((m = /^(\d+)\s*:\s*(\d{1,2})$/.exec(t))) n = +m[1] * 60 + (+m[2]);
    else if ((m = /^(\d+(?:\.\d+)?)\s*h[a-z]*\.?\s*(?:and\s*)?(?:(\d{1,2})\s*(?:m[a-z]*\.?)?)?$/.exec(t))) n = parseFloat(m[1]) * 60 + (+m[2] || 0);
    else if ((m = /^(\d+(?:\.\d+)?)\s*(?:m[a-z]*\.?)?$/.exec(t))) n = parseFloat(m[1]);
    else return null;
    n = Math.round(n); return n >= 0 && n <= 1440 ? n : null;
  }
  /* an amount of water in ml: "40" in the person's own unit, "40oz", "1.2 L", "3 glasses" */
  function amount(text, unit) {
    var m = /^\s*(\d[\d,]*(?:\.\d+)?|\.\d+|\d+,\d{1,2})\s*(ml|millilit(?:er|re)s?|oz|ounces?|fl\.? ?oz|l|lit(?:er|re)s?|cl|cups?|glass(?:es)?|bottles?)?\.?\s*$/i.exec(text || ''), n, u;
    if (!m) return null;
    n = /^\d+,\d{1,2}$/.test(m[1]) ? parseFloat(m[1].replace(',', '.')) : parseFloat(m[1].replace(/,/g, ''));
    u = (m[2] || unit).toLowerCase();
    if (!isFinite(n)) return null;
    if (/^cl/.test(u)) return n * 10;
    if (/^(?:oz|ounce|fl)/.test(u)) return n * OZ;
    if (/^m/.test(u)) return n;
    if (/^l/.test(u)) return n * 1000;
    return waterMl({ n: n, unit: waterUnit(u) }, unit);
  }

  /* ---- a goal written as a plain line: "Read 12 books" has a number to reach, "Run a marathon" does not ---- */
  var MONEY_WORDS = /\b(sav(?:e|ing)|earn|make|invest|pay off|pay down|raise|bank|put away|revenue|income|salary|debt|loan)\b/i;
  var GOAL_STOP = /^(for|in|by|this|before|a|an|the|per|of|to|and|with|at|on|each|every|or|from|so|next|total|over|during|until|than|then|that|i|my|daily|weekly|nightly|monthly|new)$/i;
  var NOT_A_COUNT = /^(at|by|before|in|on|under|sub|top|age|aged|level|grade|since|until|till|room|no|number|day|week|chapter|a|the|version|v|around|about|over|from|than)$/i;
  var RATE = /\b(a|per|each|every)\s+(day|week|night|month|morning|evening|weekday)\b|\b(daily|weekly|nightly|monthly)\b/i;
  function goal(text) {
    var t = String(text || ''), re = /([$\u20ac\u00a3\u00a5])?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?([a-z%]*)/gi, m;
    while ((m = re.exec(t))) {
      var at = m.index + (m[1] ? 0 : m[0].length - m[0].replace(/^\s/, '').length), before = t.slice(0, at), rest = t.slice(m.index + m[0].length);
      var n = parseFloat(m[2].replace(/,/g, '') + (m[3] || '')), suf = (m[4] || '').toLowerCase(), mult = suf === 'k' ? 1e3 : suf === 'm' ? 1e6 : suf === '' ? 1 : 0;
      if (!m[1] && /[\w.#]$/.test(before)) continue;
      if (/^[:\/\-]\d/.test(rest)) continue;
      if (!(n > 0) || !isFinite(n)) continue;
      if (m[1]) { if (!mult) continue; return { n: n * mult, unit: m[1] }; }
      if (suf) { if ((suf === 'k' || suf === 'm') && MONEY_WORDS.test(before)) return { n: n * mult, unit: '' }; continue; }
      var prev = (/([a-z]+)\s*$/i.exec(before) || [])[1] || '';
      if (NOT_A_COUNT.test(prev)) continue;
      if (!m[2].includes(',') && m[2].length === 4 && n >= 1900 && n <= 2100) continue;
      if (n < 2 || RATE.test(rest)) continue;
      var words = rest.trim().split(/\s+/), unit = [], i, w, end;
      for (i = 0; i < words.length && unit.length < 2; i++) {
        end = /[.,;:!?)]$/.test(words[i]); w = words[i].replace(/[.,;:!?)]+$/, '');
        if (!/^[a-z\u00c0-\uffff][a-z\u00c0-\uffff'\-]*$/i.test(w) || (GOAL_STOP.test(w) && !(w.toLowerCase() === 'new' && words[i + 1]))) break;
        unit.push(w); if (end) break;
      }
      if (unit.length && /^new$/i.test(unit[unit.length - 1])) unit.pop();
      if (!unit.length) { if (n >= 100 && MONEY_WORDS.test(t)) return { n: n, unit: '' }; continue; }
      if (/^to$/i.test(prev) && /^(seconds?|secs?|minutes?|mins?|hours?|hrs?)$/i.test(unit[0])) continue;
      return { n: n, unit: unit.join(' ').slice(0, 28) };
    }
    return null;
  }

  /* ---- two copies of the same writing, changed in two places: put them together so no words are lost ---- */
  function joinTexts(base, mine, theirs) {
    base = base || ''; mine = mine || ''; theirs = theirs || '';
    if (theirs === base || theirs === mine || mine.indexOf(theirs) >= 0) return mine;
    if (mine === base || theirs.indexOf(mine) >= 0) return theirs;
    var p = 0, s = 0, n = Math.min(base.length, mine.length);
    while (p < n && base.charCodeAt(p) === mine.charCodeAt(p)) p++;
    while (s < n - p && base.charCodeAt(base.length - 1 - s) === mine.charCodeAt(mine.length - 1 - s)) s++;
    /* two people's words side by side need a space between them */
    function by(a, b) { return a + (/\S$/.test(a) && /^\S/.test(b) ? ' ' : '') + b; }
    var added = mine.slice(p, mine.length - s), gone = base.slice(p, base.length - s), pre = base.slice(0, p), suf = base.slice(base.length - s), at;
    /* my change was "gone became added" at one spot; make the same change in the other copy when that spot is still there */
    if (!gone) {
      if (suf && theirs.slice(-suf.length) === suf && (!pre || s >= p)) { at = theirs.slice(0, theirs.length - suf.length); return (at === pre ? at + added : by(at, added)) + suf; }
      if (pre && theirs.indexOf(pre) === 0) return theirs.slice(p) === suf ? pre + added + suf : by(pre + added, theirs.slice(p));
      if (!suf && pre && theirs.slice(-pre.length) === pre) return theirs + added;
      if (!suf) return theirs + (/\n$/.test(theirs) || /^\n/.test(added) ? '' : '\n') + added;
    } else {
      at = theirs.indexOf(gone);
      if (at >= 0 && theirs.indexOf(gone, at + 1) < 0) return theirs.slice(0, at) + added + theirs.slice(at + gone.length);
    }
    return theirs + (/\n$/.test(theirs) ? '\n' : '\n\n') + mine;
  }

  /* takes the mark off a line that was typed or pasted as a list: "1. ", "2) ", "- ". A number that belongs to the words stays. */
  function unlist(line) { return String(line || '').replace(/^\s*(?:[-*\u2022\u2013\u2014\u00b7](?:\s+|$)|\u2022|\(?\d{1,3}[.)]\s+|\d{1,3}\)(?=[a-z])|\[[ x]?\]\s+)+/i, '').trim(); }

  return { unlist: unlist, parse: parse, pastDay: pastDay, joinDay: joinDay, segments: segments, parseWater: parseWater, waterMl: waterMl, OZ: OZ, goal: goal, joinTexts: joinTexts, when: when, length: length, amount: amount };
});

