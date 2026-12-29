
/* Supplements, reading, streaks and people with no screen in them: what a sentence means, what is due,
   how a day is scored, and making loaded data safe. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'), require('./parse.js'), require('./mend.js'), require('./train.js'), require('./fuel.js'));
  else (root.WP = root.WP || {}).kit = factory(root.WP.dates, root.WP.parse, root.WP.mend, root.WP.train, root.WP.fuel);
})(typeof self !== 'undefined' ? self : this, function (D, P, M, T, F) {
  'use strict';
  /* name, picture, other words. Names only: how much and when is always the person's own. */
  var SUPPS = [['Creatine', 'powder', 'creatine monohydrate'], ['Protein', 'shake', 'whey|whey protein|protein powder'], ['Vitamin D', 'gold', 'vit d|vitamin d3|d3'], ['Magnesium', 'caplet', 'magnesium glycinate|magnesium citrate'], ['Omega-3', 'oil', 'omega 3|omega3|fish oil|omegas'], ['Multivitamin', 'coated', 'multi|multivitamins|multi vitamin|vitamins'],
    ['Vitamin C', 'orange', 'vit c'], ['Zinc', 'white', ''], ['Vitamin B12', 'capsule', 'b12|vit b12'], ['Pre-workout', 'spark', 'preworkout|pre workout'], ['Electrolytes', 'spark', 'electrolyte'], ['Collagen', 'powder', ''], ['Iron', 'coated', ''], ['Calcium', 'caplet', ''], ['Probiotic', 'beads', 'probiotics'], ['Ashwagandha', 'beads', ''], ['Turmeric', 'capsule', 'curcumin'],
    ['Vitamin K2', 'gold', 'k2'], ['Vitamin E', 'gold', 'vit e'], ['CoQ10', 'oil', ''], ['L-theanine', 'capsule', 'theanine|l theanine'], ['Melatonin', 'white', ''], ['BCAA', 'spark', 'bcaas'], ['Glutamine', 'powder', 'l-glutamine'], ['Beta-alanine', 'powder', 'beta alanine'], ['Biotin', 'capsule', ''], ['Folate', 'white', 'folic acid'], ['Fiber', 'shake', 'psyllium|fibre'], ['Caffeine', 'white', 'caffeine pill']
  ].map(function (x) { return { name: x[0], pic: x[1], words: [x[0].toLowerCase()].concat(x[2] ? x[2].split('|') : []) }; });
  var PICS = ['capsule', 'gold', 'oil', 'caplet', 'orange', 'coated', 'beads', 'white', 'powder', 'shake', 'spark'];
  var KINDS = { book: ['page', 'pages'], course: ['lesson', 'lessons'], podcast: ['episode', 'episodes'], article: ['', ''] };
  var AREAS = ['body', 'mind', 'work', 'people'], AREA_NAMES = { body: 'Body', mind: 'Mind', work: 'Work', people: 'People' };
  var MEDALS = [3, 7, 14, 30, 60, 90, 180, 365, 500, 730, 1000];
  function low(s) { return String(s).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim(); }
  function cap(s) { s = String(s).trim(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function num(s) { return parseFloat(String(s).replace(/,/g, '')); }
  function tidy(s) { return String(s).replace(/^[\s,.:;"\u201c\u201d']+|[\s,.:;!"\u201c\u201d']+$/g, '').replace(/\s+/g, ' ').trim(); }
  function title(s) { s = tidy(s); return s === s.toLowerCase() ? s.replace(/(^|[\s:(-])([a-z\u00e0-\u00ff])([^\s]*)/g, function (m, a, b, c, at) { return a + (at && /^(?:a|an|the|of|and|to|in|on|for|or|with|by)$/.test(b + c) ? b : b.toUpperCase()) + c; }) : s; }

  /* ---------- supplements ---------- */
  var DOSE = /\b\d[\d.,]*\s*(?:mg|mcg|\u00b5g|g|iu|ml|grams?|caps?(?:ules?)?|tab(?:let)?s?|pills?|scoops?|softgels?|drops?|servings?)\b/i;
  /* one slip in a word: "creatin", "ashwaganda". Short parts have to be exact, so vitamin A is never read as vitamin C. */
  function slipped(q, w) {
    var a = q.split(' '), b = w.split(' '); if (a.length !== b.length || q === w) return false;
    return a.every(function (x, i) { return x === b[i] || (Math.min(x.length, b[i].length) >= 4 && x.charAt(0) === b[i].charAt(0) && M.slip(x, b[i]) <= 1); });
  }
  function suppOf(name, mine, loose) {
    var j, q = low(name).replace(/^(?:my|the|some|an?)\s+/, '').replace(/\s+(?:pill|pills|supplement|supplements|capsules?|tablets?|powder|gummy|gummies)$/, ''), i;
    for (i = 0; i < (mine || []).length; i++) if (low(mine[i].name) === q) return { id: mine[i].id, name: mine[i].name, pic: mine[i].pic };
    for (i = 0; i < SUPPS.length; i++) if (SUPPS[i].words.indexOf(q) >= 0) {
      var c = SUPPS[i]; for (j = 0; j < (mine || []).length; j++) if (low(mine[j].name) === low(c.name)) return { id: mine[j].id, name: mine[j].name, pic: mine[j].pic };
      return { id: null, name: c.name, pic: c.pic };
    }
    if (loose) {
      for (i = 0; i < (mine || []).length; i++) if (slipped(q, low(mine[i].name))) return { id: mine[i].id, name: mine[i].name, pic: mine[i].pic };
      for (i = 0; i < SUPPS.length; i++) for (j = 0; j < SUPPS[i].words.length; j++) if (slipped(q, SUPPS[i].words[j])) return suppOf(SUPPS[i].name, mine);
    }
    return null;
  }
  function readSupp(text, mine, now) {
    var t = String(text).trim(), m, l, d, x, core, s, bare; if (!t || t.length > 200 || /\btonight\b/i.test(t) && (now || new Date()).getHours() < 17) return null;
    if ((m = /^(?:i\s+)?(?:just\s+|already\s+)?(?:took|taken|had)\s+(.+?)(?:\s+(?:today|this morning|just now|already|tonight|at lunch|with breakfast))?[.!]?$/i.exec(t))) {
      l = m[1].split(/\s*(?:,|\band\b|&|\+)\s*/i).filter(Boolean).map(function (p) { d = DOSE.exec(p); s = suppOf(tidy(d ? p.replace(d[0], '') : p).replace(/^of\s+/, ''), mine, /\b(?:took|taken)\b/i.test(t)); if (s && d) s.dose = d[0].trim(); return s; });
      return l.length && l.every(Boolean) ? { kind: 'took', list: l } : null;
    }
    /* just the name of one the person already keeps */
    bare = suppOf(t.replace(/[.!]$/, ''), mine); if (bare && bare.id) return { kind: 'took', list: [bare] };
    core = t.replace(/^(?:take|add|start(?: taking)?)\s+(?:my\s+)?/i, ''); d = DOSE.exec(core); m = d ? core.replace(d[0], ' ') : core;
    if (!/\b(?:daily|every|each|mornings?|nights?|evenings?|mon|tue|wed|thu|fri|sat|sun|weekdays|\d\s*(?:am|pm)|\d:\d\d)/i.test(m) || !P) return null;
    for (l = m.split(/\s+/), x = Math.min(4, l.length - 1); x > 0; x--) if ((s = suppOf(l.slice(0, x).join(' '), mine))) {
      d = d && d[0]; m = l.slice(x).join(' ').replace(/\bdaily\b/i, 'every day').replace(/\b(?:in|with)\s+the\s+/i, 'every ');
      l = P.parse('Take ' + m, { now: now || new Date(), defaultDate: D.fromDate(now || new Date()) }); if (l.length !== 1 || !l[0].repeat || (l[0].repeat.every || 1) > 1 || !/^(?:day|week)$/.test(l[0].repeat.freq)) return null;
      s = { kind: 'supp', id: s.id, name: s.name, pic: s.pic, time: l[0].time, part: l[0].part || null, days: l[0].repeat.freq === 'week' ? (l[0].repeat.days || []).slice() : [] };
      if (d) s.dose = d.trim(); if (s.time == null && s.part) s.time = { morning: 480, afternoon: 780, evening: 1200 }[s.part]; return s;
    }
    return null;
  }
  function suppDue(s, date) { return date >= s.created && (!s.days.length || s.days.indexOf(D.dow(date)) >= 0) || !!s.log[date]; }
  /* days in a row, only counting days it was meant for. Today only counts once it is taken. */
  function suppStreak(s, today) { var n = 0, d = today, i; for (i = 0; i < 3700; i++, d = D.addDays(d, -1)) { if (s.log[d]) { n++; continue; } if (d === today) continue; if (d < s.created) break; if (!s.days.length || s.days.indexOf(D.dow(d)) >= 0) break; } return n; }

  /* ---------- reading ---------- */
  function bookOf(name, books) {
    var q = low(tidy(name)).replace(/^(?:the|a|an)\s+/, ''), hit = null; if (q.length < 2) return null;
    (books || []).forEach(function (b) { var n = low(b.title).replace(/^(?:the|a|an)\s+/, ''); if (n === q) hit = b; else if (!hit && q.length > 2 && (n.indexOf(q) === 0 || n.split(':')[0] === q)) hit = b; }); return hit;
  }
  /* the book touched last: set to Reading now, or read from */
  function current(books) { return (books || []).filter(function (b) { return b.shelf === 'now'; }).sort(function (a, b) { return (b.nowAt || 0) - (a.nowAt || 0) || (lastRead(a) < lastRead(b) ? 1 : lastRead(a) > lastRead(b) ? -1 : 0); })[0] || null; }
  function lastRead(b) { var l = b.log[b.log.length - 1]; return l ? l.date : b.started || ''; }
  var LATER = /\b(?:every|each|daily|tomorrow|tonight|weekly|next|on\s+(?:mon|tue|wed|thu|fri|sat|sun)|at\s+\d)/i;
  var ENDDAY = /\s(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tues?|thu(?:rs?)?|fri)$/i;
  function named(x, books) { x = x && tidy(x.replace(/\s+(?:today|this morning|just now)$/i, '')); if (!x) return { book: current(books) }; var b = bookOf(x, books), m = /^(.+?)\s+by\s+(.+)$/i.exec(x); return b ? { book: b } : { title: title(m ? m[1] : x), author: m ? title(m[2]) : '' }; }
  function readBook(text, books) {
    var t = String(text).trim().replace(/[.!]$/, ''), m, r, n; if (!t || t.length > 260 || LATER.test(t) || ENDDAY.test(t) && !(books || []).some(function (b) { return ENDDAY.test(b.title) && low(t).slice(-low(b.title).length) === low(b.title); })) return null;   /* "finished reading Dune Friday": a day, not part of the name */
    function out(o, x) { r = named(x, books); if (!r.book && !r.title) { if (o.pages) r.title = 'My book'; else return null; } o.kind = 'read'; o.id = r.book ? r.book.id : null; o.title = r.book ? r.book.title : r.title; if (r.author) o.author = r.author; o.unit = r.book ? r.book.kind : o.unit || 'book'; return o; }
    if ((m = /^(?:i\s+)?(?:just\s+)?read\s+(\d{1,4})\s*(?:pages?|pgs?|pp?)?(?:\s+(?:more\s+)?(?:of|from|in)\s+(.+))?(?:\s+(?:today|this morning))?$/i.exec(t)) && +m[1] > 0) return out({ pages: +m[1] }, m[2]);
    if ((m = /^(?:i(?:'m| am)\s+)?(?:read\s+(?:up\s+)?to|on|at|got to|reached)\s+page\s+(\d{1,5})(?:\s+(?:of|in)\s+(.+))?$/i.exec(t)) || (m = /^page\s+(\d{1,5})(?:\s+(?:of|in)\s+(.+))?$/i.exec(t))) return out({ to: +m[1] }, m[2]);
    if ((m = /^(?:i\s+)?read\s+(.+?)\s+(?:up\s+)?to\s+page\s+(\d{1,5})$/i.exec(t))) return out({ to: +m[2] }, m[1]);
    if ((m = /^(?:i\s+)?(?:watched|did|finished)\s+(?:(\d{1,3})|an?|one|two|three)\s+(lessons?|episodes?)(?:\s+(?:of|from|in)\s+(.+))$/i.exec(t))) { n = +m[1] || { two: 2, three: 3 }[(/\b(two|three)\b/i.exec(t) || [''])[0].toLowerCase()] || 1; return out({ pages: n, unit: /^l/i.test(m[2]) ? 'course' : 'podcast' }, m[3]); }
    if ((m = /^(?:i\s+)?(?:just\s+)?finished\s+(?:reading\s+)?(.+)$/i.exec(t))) { r = bookOf(m[1], books); return r ? { kind: 'read', done: 1, id: r.id, title: r.title, unit: r.kind } : /reading/i.test(t) && m[1] ? out({ done: 1 }, m[1]) : null; }
    if ((m = /^(?:i\s+)?(?:just\s+)?started\s+(?:reading\s+)?(.+?)(?:,?\s+(\d{2,5})\s+pages)?$/i.exec(t)) && (/reading/i.test(t) || m[2] || / by /i.test(t) || bookOf(m[1], books))) { r = out({ start: 1 }, m[1]); if (r && m[2]) r.of = +m[2]; return r; }
    if ((m = /^(?:i\s+)?(?:want|would like|like) to read\s+(.+?)(?:,?\s+(\d{2,5})\s+pages)?$/i.exec(t))) { r = out({ want: 1 }, m[1]); if (r && m[2]) r.of = +m[2]; return r; }
    return null;
  }
  function pct(b) { return b.shelf === 'done' ? 1 : b.pages > 0 ? Math.min(1, b.page / b.pages) : 0; }
  function readOn(books, date) { return (books || []).reduce(function (n, b) { return n + b.log.reduce(function (k, l) { return k + (l.date === date ? l.n : 0); }, 0); }, 0); }
  /* pages a day over the last two weeks, counting only from the first day read. Needs three days of reading to say anything. */
  function pace(b, today) {
    var l = b.log.filter(function (x) { return x.date > D.addDays(today, -14) && x.n > 0; }), days = {}, sum = 0, from; if (!l.length) return null;
    l.forEach(function (x) { days[x.date] = 1; sum += x.n; if (!from || x.date < from) from = x.date; }); if (Object.keys(days).length < 3) return null;
    return { perDay: sum / (D.diffDays(from, today) + 1), left: b.pages > b.page ? Math.ceil((b.pages - b.page) / (sum / (D.diffDays(from, today) + 1))) : null };
  }
  /* finished books this year against an even pace. diff: books ahead (+) or behind (-) */
  function yearly(books, goal, today) {
    var y = today.slice(0, 4), done = (books || []).filter(function (b) { return b.shelf === 'done' && b.finished && b.finished.slice(0, 4) === y && b.kind === 'book'; }).length, want = goal * D.dayOfYear(today) / D.daysInYear(+y);
    return { done: done, goal: goal, diff: goal ? done - Math.floor(want) : 0 };
  }

  /* ---------- streaks ---------- */
  function streakDays(s, today) { return s.since > today ? 0 : D.diffDays(s.since, today); }
  function medals(days) { var got = MEDALS.filter(function (m) { return days >= m; }), next = MEDALS.filter(function (m) { return days < m; })[0] || Math.ceil((days + 1) / 365) * 365, prev = got[got.length - 1] || 0; return { got: got, next: next, prev: prev, frac: (days - prev) / (next - prev) }; }
  function day(words, now) { var x = P.parse('x ' + words, { now: now, defaultDate: D.fromDate(now) })[0]; if (!x || !x.date) return null; var t = D.fromDate(now), d = x.date; if (d > t) { d = +d.slice(0, 4) - 1 + d.slice(4); if (d > t) return null; if (/\b(?:mon|tue|wed|thu|fri|sat|sun)/i.test(words)) d = D.addDays(x.date, -7); } return d; }
  function readStreak(text, now) {
    var t = String(text).trim().replace(/[.!]$/, ''), m, d; now = now || new Date();
    if ((m = /^((?:no|sober from|off|without|quit)\s+.{2,40}?|sober|sugar[- ]free|smoke[- ]free|alcohol[- ]free|.{2,30}[- ]free)\s+since\s+(.+)$/i.exec(t))) { d = day(/^yesterday$/i.test(m[2]) ? 'yesterday' : m[2], now); return d ? { kind: 'streak', name: cap(m[1]), since: d } : null; }
    if ((m = /^day\s+(\d{1,4})\s+(?:of\s+|without\s+)?(.{2,40})$/i.exec(t)) && /^(?:no |sober|.*free$)/i.test(m[2])) return { kind: 'streak', name: cap(m[2]), since: D.addDays(D.fromDate(now), 1 - m[1]) };
    return null;
  }

  /* ---------- people ---------- */
  var KIN = /^(?:mom|mum|dad|mama|papa|mother|father|grandma|grandpa|granny|nana|sis|sister|bro|brother|wife|husband|son|daughter|aunt \w+|uncle \w+)$/i;
  function personOf(name, people) { var q = low(name).replace(/^my\s+/, ''); return (people || []).filter(function (p) { return low(p.name) === q || low(p.name).split(' ')[0] === q; })[0] || null; }
  var DAYEND = /(?:^|\s)(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?$/i;
  function whoIs(raw, people) { raw = tidy(raw).replace(/^my\s+/i, ''); var p = personOf(raw, people); if (p) return { id: p.id, name: p.name }; if (DAYEND.test(raw)) return null; /* "met Sam Friday": a day, not a surname */ if (KIN.test(raw) || /^[A-Z\u00c0-\u00de][\w'\u00c0-\u00ff-]+(?:\s[A-Z\u00c0-\u00de][\w'\u00c0-\u00ff-]+)?$/.test(raw)) return { id: null, name: cap(raw) }; return null; }
  function readPeople(text, people, now) {
    var t = String(text).trim().replace(/[.!]$/, ''), m, w, x, how; now = now || new Date();
    if ((m = /^(?:i\s+)?(?:just\s+)?(called|phoned|talked (?:to|with)|spoke (?:to|with)|texted|messaged|facetimed|saw|visited|met(?: up with| with)?|caught up with|had (?:lunch|dinner|coffee|breakfast) with)\s+(.+?)(?:\s+(?:today|this morning|just now|(yesterday)|last\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*))?$/i.exec(t))) {
      w = whoIs(m[2], people); if (!w) return null; how = m[1].toLowerCase(); x = m[4] ? (now.getDay() - ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[4].toLowerCase()) + 7) % 7 || 7 : m[3] ? 1 : 0; return { kind: 'talk', id: w.id, name: w.name, how: how, back: x };
    }
    return readBday(t, people, now);
  }
  /* "mom's birthday May 4", "May 4 is mom's bday", "Sam turned 30 yesterday". Only a name and a day: a party, a gift or a time makes it a plan. */
  var BDAY = '(?:birthday|b-?day)', NOTNAME = /^(?:my|his|her|our|your|their|the|a|an|this|that|today|tomorrow|yesterday|happy|celebrate|plan|buy|get|order|book|call|text|organi[sz]e|prep|prepare|remember|host|attend|wrap|make|send|bake|invite|go|for|before|after|on)(?:\s|$)/i;
  function onDay(words, now) {
    var w = tidy(words).replace(/[\s,]*\b(?:every|each) year$|[\s,]*\byearly$/i, '').replace(/^(?:on|the)\s+/i, ''), p = P.pastDay('zzq ' + w, now), x; if (p && p.text === 'zzq') return p.date.slice(5);
    x = P.when(w, { now: now, defaultDate: D.fromDate(now) }); return x && x.date && x.said.date && !x.said.time && !x.part ? x.date.slice(5) : null;
  }
  function readBday(text, people, now) {
    var t = String(text).trim().replace(/[.!]$/, ''), m, who, day, own, w, md; now = now || new Date();
    if ((m = new RegExp('^(.+?)(\'s|\u2019s|s\'|s\u2019)?\\s+' + BDAY + '(?:\\s+|\\s*[,:]\\s*)(?:(?:is|was|falls)\\s+)?(.+)$', 'i').exec(t))) { who = m[1]; own = m[2]; day = m[3]; }
    else if ((m = new RegExp('^(.+?)\\s+(?:is|was)\\s+(.+?)(\'s|\u2019s|s\'|s\u2019)\\s+' + BDAY + '$', 'i').exec(t))) { who = m[2]; own = m[3]; day = m[1]; }
    else if ((m = /^(.+?)\s+(?:turned|turns|is turning|will turn|will be turning)\s+\d{1,3}\s+(.+)$/i.exec(t))) { who = m[1]; day = m[2]; }
    else if ((m = /^(.+?)\s+(?:(?:is|was)\s+)?born\s+(.+)$/i.exec(t))) { who = m[1]; day = m[2]; }
    else return null;
    if (/^s./i.test(own || '')) who += 's';   /* James' */
    who = tidy(who).replace(/^my\s+(?=\S)/i, ''); if (NOTNAME.test(who)) return null;
    w = whoIs(who, people) || (own && /^[a-z\u00df-\u00ff][\w\u00c0-\u00ff-]+$/.test(who) ? { id: null, name: cap(who) } : null); md = w && onDay(day, now);
    return md ? { kind: 'bday', id: w.id, name: w.name, md: md } : null;
  }
  var SEE = /\b(?:call|phone|ring|text|message|facetime|see|visit|meet|lunch|dinner|coffee|breakfast|drinks|date|catch up|talk|speak|hang)/i;
  function about(item, person) { var n = low(person.name).split(' ')[0].replace(/[^\w\u00c0-\u00ff]/g, ''); return n.length > 1 && SEE.test(item.title) && new RegExp('(?:^|[^\\w])' + n + '(?:$|[^\\w])', 'i').test(item.title); }
  /* the last time, from what was logged and from finished plans that name the person */
  function lastTalk(p, items, today) {
    var d = Object.keys(p.log).filter(function (x) { return x <= today; }).sort().pop() || null;
    (items || []).forEach(function (it) { if (!about(it, p)) return; if (it.repeat) Object.keys(it.doneOn || {}).forEach(function (x) { if (x <= today && (!d || x > d)) d = x; }); else if (it.done && it.date && it.date <= today && (!d || it.date > d)) d = it.date; }); return d;
  }
  /* 'due' when it has been longer than the person chose */
  function personDue(p, items, today) { var l; if (!p.every) return null; l = lastTalk(p, items, today) || p.created; return D.diffDays(l, today) >= p.every; }
  function nextBday(md, today) { if (!md) return null; var y = +today.slice(0, 4), i, d; for (i = 0; i < 9; i++) { d = (y + i) + '-' + md; if (D.isDateStr(d) && D.isValid(y + i, +md.slice(0, 2), +md.slice(3)) && d >= today) return d; } return null; }

  /* ---------- things this planner has no screen for ----------
     They are said to be left out, never saved where nobody can find them again. */
  function notKept(text) {
    var t = String(text).trim(); if (!t || t.length > 160 || LATER.test(t)) return null;
    if (/^(?:i\s+)?(?:slept\b|sleep\s+\d|got\s+\d.*\bsleep\b)/i.test(t)) return { kind: 'none', what: 'Sleep' };
    if (/^(?:i\s+)?(?:just\s+)?(?:spent|saved|paid|put aside|set aside)\s+[$\u20ac\u00a3]?\s?\d/i.test(t) && !/\d\s*(?:h|hrs?|hours?|m|mins?|minutes?|days?|weeks?)\b/i.test(t)) return { kind: 'none', what: 'Money' };
    return null;
  }

  /* ---------- what a piece of a sentence logs ----------
     o: { now, supps, books, people, units }. on: the day it belongs to, when the words name one that is over ("ran 5k yesterday"). */
  function run(p, o) { return /\b(?:tomorrow|next\s+(?:week|month))\b/i.test(p) || MORE.test(p) ? null : T.logged(p.replace(/^\s*i\s+(?=(?:ran|jogged|biked|cycled|rode|walked|hiked|swam|rowed)\b)/i, ''), o.units); }
  function plain(p, o) {
    var g = readSupp(p, o.supps, o.now) || readBook(p, o.books) || readPeople(p, o.people, o.now) || readStreak(p, o.now) || notKept(p); if (g) return g;
    g = run(p, o); return g ? { kind: 'sets', groups: g } : F.readWeight(p, o.units.unit) || F.readFood(p);
  }
  /* "ran 5k and finished laundry": the second half is a thing of its own, not more about the run */
  var MORE = /(?:\s(?:and then|and|then|plus|&)|\.)\s+(?:i\s+)?(?:did|finished|completed|went|cleaned|cooked|called|phoned|texted|messaged|emailed|sent|paid|meditated|journaled|stretched|studied|washed|worked|met|saw|visited|wrote|practi[cs]ed|took|read|ate|had|drank|weighed|call|text|email|buy|pay|go|do|take)\s/i;
  var AND = /\s+(?:and then|and|then|plus|&)\s+/i, CLOCK = /\s+(?:at|around|about)\s+(?:\d{1,2}(?::\d\d)?\s*(?:am|pm)?|noon|midnight)$/i;
  function claim(p, o) {
    /* a birthday comes back every year, so its day is never one that is over */
    var d, g, b = readBday(p, o.people, o.now); if (b) return b; d = P.pastDay(p, o.now);
    /* "ran 5k yesterday and call mom tomorrow": two things, each with its own day */
    if (!d) return p.split(AND).length > 1 && p.split(AND).some(function (q) { return P.pastDay(q, o.now); }) ? null : plain(p, o);
    /* a book that has the day in its name */
    b = readBook(p, o.books); if (b && b.id && P.pastDay(b.title + ' x', o.now)) return b;
    if (d.mixed) return null;
    g = P.parseWater(d.text) || plain(d.text, o); if (!g && CLOCK.test(d.text)) g = P.parseWater(d.text.replace(CLOCK, '')) || plain(d.text.replace(CLOCK, ''), o);
    if (!g || g.kind === 'none') return g; if (/^(?:supp|bday|streak)$/.test(g.kind) || g.want) return null;
    g.on = d.date; if (g.kind === 'talk') g.back = D.diffDays(d.date, D.fromDate(o.now)); return g;
  }
  /* only sets, for a whole line of them: "bench 190 x 5, squat 225 x 5 yesterday" */
  function sets(text, o) {
    var d = P.pastDay(text, o.now), g; if (d && (d.mixed || !(d.lead || d.tail)) || !d && /\b(?:yesterday|last night|ago)\b/i.test(text)) return null;
    g = run(d ? d.text : text, o); if (!g || g.some(function (x) { return x.ex.kind === 'cardio' && AND.test(x.text); })) return null;   /* "ran 5k and took creatine" is two things */
    g = { kind: 'sets', groups: g }; if (d) g.on = d.date; return g;
  }

  /* ---------- the day ----------
     Which part of life a habit or a plan counts for, unless the person said so themselves (area on the thing). */
  var WORDS = [['body', /\b(?:walk|run|ran|jog|gym|work ?out|train|stretch|yoga|swim|bike|cycle|ride|steps?|push ?ups?|water|sleep|bed|protein|vitamins?|doctor|dentist|physio|floss|skincare|legs|lift|sauna|cold shower|hike|meal prep|cook)/i], ['people', /\b(?:mom|mum|dad|wife|husband|sister|brother|kids?|son|daughter|friends?|family|date night|birthday|party|grandma|grandpa|parents)\b/i], ['work', /\b(?:pay|bills?|rent|budget|savings?|save|invest|tax|taxes|bank|invoice)\b/i], ['mind', /\b(?:read|journal|meditat\w*|pray|study|learn|language|spanish|french|guitar|piano|draw|paint|write|therapy|gratitude|podcast|no phone|breathe?)/i]];
  function areaOf(x, people) { if (x.area && AREAS.indexOf(x.area) >= 0) return x.area; var t = x.title || x.name || '', i; if (x.wk) return 'body'; for (i = 0; i < (people || []).length; i++) if (about({ title: t }, people[i])) return 'people'; for (i = 0; i < WORDS.length; i++) if (WORDS[i][1].test(t)) return WORDS[i][0]; return x.title != null ? 'work' : 'mind'; }
  /* f: facts of one day (see life.js). Every line is something real the person set up or logged; an area with nothing to do is left out. */
  function score(lines, on) {
    var by = {}, out = { areas: {}, any: false }, sum = 0, n = 0;
    lines.forEach(function (l) { (by[l.area] = by[l.area] || []).push(l); if (l.v > 0) out.any = true; });
    AREAS.forEach(function (a) { var l = on && on[a] === false ? [] : by[a] || [], v = 0; l.forEach(function (x) { v += Math.max(0, Math.min(1, x.v)); }); v = l.length ? Math.round(v / l.length * 100) / 100 : null; out.areas[a] = { lines: l, v: v }; if (l.length) { sum += v; n++; } });
    out.n = n; out.v = n ? sum / n : null; out.shown = n && out.any ? Math.round(sum / n * 100) : null; return out;
  }

  /* ---------- anything loaded, made safe ---------- */
  function arr(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function str(x, n) { return typeof x === 'string' ? x.slice(0, n) : ''; }
  function map(x, fn) { var o = {}; x = obj(x); Object.keys(x).forEach(function (k) { if (D.isDateStr(k)) { var v = fn(x[k]); if (v != null) o[k] = v; } }); return o; }
  function one(v) { return v ? 1 : null; }
  function money2(x, max) { return x >= 0 && x <= (max || 1e9) && x !== null ? Math.round(x * 100) / 100 : 0; }
  function clean(d, uid, today) {
    var o = {}, m = obj(d.money); d = obj(d);
    function made(x) { return D.isDateStr(x) ? x : today; }
    function id(x) { return String(x || uid()); }
    o.supps = arr(d.supps).filter(function (s) { return s && str(s.name, 80).trim(); }).slice(0, 60).map(function (s) { return { id: id(s.id), name: str(s.name, 80), pic: PICS.indexOf(s.pic) >= 0 ? s.pic : 'capsule', dose: str(s.dose, 60), time: s.time >= 0 && s.time < 1440 && s.time !== null ? Math.round(s.time) : null, days: arr(s.days).filter(function (x) { return x >= 0 && x <= 6; }), created: made(s.created), log: map(s.log, function (v) { return v > 0 ? +v : null; }) }; });
    o.books = arr(d.books).filter(function (b) { return b && str(b.title, 300).trim(); }).slice(0, 3000).map(function (b) {
      var x = { id: id(b.id), title: str(b.title, 300), author: str(b.author, 200), kind: KINDS[b.kind] ? b.kind : 'book', pages: b.pages > 0 && b.pages < 1e5 ? Math.round(b.pages) : 0, page: b.page > 0 && b.page < 1e5 ? Math.round(b.page) : 0, shelf: ['now', 'want', 'done'].indexOf(b.shelf) >= 0 ? b.shelf : 'want', rating: b.rating >= 1 && b.rating <= 5 ? Math.round(b.rating) : null, look: b.look != null && b.look >= 0 ? Math.floor(b.look) : null, started: D.isDateStr(b.started) ? b.started : null, finished: D.isDateStr(b.finished) ? b.finished : null, created: made(b.created) }; if (b.nowAt > 0 && b.nowAt < 1e14) x.nowAt = Math.round(b.nowAt);
      x.log = arr(b.log).filter(function (l) { return l && D.isDateStr(l.date) && isFinite(l.n) && l.n; }).map(function (l) { return { id: id(l.id), date: l.date, n: Math.round(l.n) }; }).sort(function (p, q) { return p.date < q.date ? -1 : p.date > q.date ? 1 : 0; });
      x.notes = arr(b.notes).filter(function (n) { return n && str(n.text, 4000).trim(); }).map(function (n) { var y = { id: id(n.id), text: str(n.text, 4000), date: made(n.date) }; if (n.line) y.line = 1; if (n.page > 0) y.page = Math.round(n.page); return y; }); return x;
    });
    o.streaks = arr(d.streaks).filter(function (s) { return s && str(s.name, 80).trim() && D.isDateStr(s.since); }).slice(0, 60).map(function (s) { return { id: id(s.id), name: str(s.name, 80), since: s.since, best: s.best > 0 ? Math.round(s.best) : 0, past: arr(s.past).filter(function (p) { return p && D.isDateStr(p.from) && D.isDateStr(p.to); }).map(function (p) { return { from: p.from, to: p.to }; }) }; });
    o.people = arr(d.people).filter(function (p) { return p && str(p.name, 80).trim(); }).slice(0, 500).map(function (p) { return { id: id(p.id), name: str(p.name, 80), md: /^\d\d-\d\d$/.test(p.md) && D.isValid(2028, +p.md.slice(0, 2), +p.md.slice(3)) ? p.md : null, every: p.every > 0 && p.every < 1000 ? Math.round(p.every) : null, note: str(p.note, 4000), created: made(p.created), log: map(p.log, function (v) { return v ? (typeof v === 'string' ? v.slice(0, 200) : 'talked') : null; }) }; });
    o.money = { savings: arr(m.savings).filter(function (g) { return g && str(g.name, 80).trim(); }).map(function (g) { return { id: id(g.id), name: str(g.name, 80), goal: money2(g.goal), log: arr(g.log).filter(function (l) { return l && D.isDateStr(l.date) && isFinite(l.amount) && l.amount; }).map(function (l) { return { id: id(l.id), date: l.date, amount: Math.round(l.amount * 100) / 100 }; }) }; }),
      bills: arr(m.bills).filter(function (b) { return b && str(b.name, 80).trim() && b.dom >= 1 && b.dom <= 31; }).map(function (b) { var pd = {}; Object.keys(obj(b.paid)).forEach(function (k) { if (/^\d{4}-\d\d$/.test(k) && b.paid[k]) pd[k] = D.isDateStr(b.paid[k]) ? b.paid[k] : k + '-01'; }); return { id: id(b.id), name: str(b.name, 80), amount: money2(b.amount), dom: Math.round(b.dom), created: made(b.created), paid: pd }; }),
      spent: map(m.spent, function (l) { l = arr(l).filter(function (x) { return x && x.amount > 0; }).map(function (x) { return { id: id(x.id), name: str(x.name, 80) || 'Spending', amount: money2(x.amount) }; }); return l.length ? l : null; }) };
    o.sleep = map(d.sleep, function (s) { s = obj(s); if (!(s.min >= 1 && s.min <= 1440)) return null; var y = { min: Math.round(s.min) }; if (s.from >= 0 && s.from < 1440 && s.to >= 0 && s.to < 1440 && s.from !== null && s.to !== null) { y.from = Math.round(s.from); y.to = Math.round(s.to); } return y; });
    return o;
  }
  return { claim: claim, sets: sets, SUPPS: SUPPS, PICS: PICS, KINDS: KINDS, AREAS: AREAS, AREA_NAMES: AREA_NAMES, MEDALS: MEDALS, suppOf: suppOf, readSupp: readSupp, suppDue: suppDue, suppStreak: suppStreak, bookOf: bookOf, current: current, readBook: readBook, pct: pct, readOn: readOn, pace: pace, yearly: yearly, lastRead: lastRead, streakDays: streakDays, medals: medals, readStreak: readStreak, personOf: personOf, readPeople: readPeople, about: about, lastTalk: lastTalk, personDue: personDue, nextBday: nextBday, notKept: notKept, areaOf: areaOf, score: score, clean: clean, title: title };
});

