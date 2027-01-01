
/* Everything the planner remembers lives here, saved on this device only.
   Safe when storage is blocked, full or damaged, and when two tabs are open. */
(function () {
  'use strict';
  var WP = window.WP = window.WP || {};
  var D = WP.dates;
  var NS = (function () {
    try {
      var q = new URLSearchParams(window.location.search).get('ns') || '';
      if (q === 'guest' || /^[A-Za-z0-9_-]{3,128}$/.test(q)) return q;
    } catch (e) {}
    return '';
  })();
  var BASE_KEY = NS ? ('lifeOS.v1:' + NS) : 'lifeOS.v1';
  var KEY = BASE_KEY, REV = BASE_KEY + '.rev', BAD = BASE_KEY + '.damaged', VERSION = 1;
  var state = null, rev = 0, listeners = [];
  var status = { saving: true, problem: null, recovered: false };

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function localDefaults() {
    var o = { unit: 'ml', weekStart: 1, clock: 24 };
    try {
      var lang = navigator.language || 'en-US';
      if (/-(US|LR|MM)$/i.test(lang)) o.unit = 'oz';
      o.clock = new Intl.DateTimeFormat(lang, { hour: 'numeric' }).resolvedOptions().hour12 === false ? 24 : 12;
      var loc = new Intl.Locale(lang), info = loc.getWeekInfo ? loc.getWeekInfo() : loc.weekInfo;
      if (info && info.firstDay) o.weekStart = info.firstDay === 7 ? 0 : info.firstDay === 6 ? 6 : 1;
      else if (/-(US|CA|MX|JP|BR|AU|PH|IL|IN|ZA|KR|TW|HK|CO|PE|VE|SA)$/i.test(lang)) o.weekStart = 0;
    } catch (e) { }
    return o;
  }
  function blank() {
    var d = localDefaults();
    return {
      v: VERSION,
      profile: { name: '', setup: false, unit: d.unit, target: d.unit === 'oz' ? 64 * WP.parse.OZ : 2000, weekStart: d.weekStart, clock: d.clock, reminders: false, sound: false, glass: { oz: 8, ml: 250 }, sizes: { oz: [4, 16, 24], ml: [125, 500, 750] }, lengths: [25, 50, 90], weekView: 'week', weight: d.unit === 'oz' ? 'lb' : 'kg', dist: d.unit === 'oz' ? 'mi' : 'km', cal: null, pro: null, lift: null, chart: 'lift', cards: null, areas: {}, bookGoal: null, readGoal: null, money: null, sleepGoal: null, theme: 'guts', todayLayout: 'lockedin', bodyView: '3d', waterView: 'potion', openingOnLaunch: true, aim: '', cardioGoal: null, incGoal: null, topGoal: null, focusAreas: [], navOrder: null, pagesHidden: [], interviewDone: false, igFollowers: null },
      items: [], water: {}, food: {}, scale: {}, habits: [], goals: [], focus: { sessions: [], active: null }, journal: {}, workout: WP.train.blank(), supps: [], books: [], streaks: [], people: [], money: { savings: [], bills: [], spent: {}, income: {}, skippedCsv: [] }, sleep: {}, vitals: {}, savedMeals: [], cardio: {}, meditation: {}, brainMix: {}, learn: { got: {}, made: [], best: {}, track: 'Mind' }, mainQuests: [{ n: '', now: '', to: '' }, { n: '', now: '', to: '' }, { n: '', now: '', to: '' }], dayLocks: {}
    };
  }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function str(x, max) { return typeof x === 'string' ? x.slice(0, max || 2000) : ''; }
  function mins(x) { return typeof x === 'number' && isFinite(x) && x >= 0 && x < 1440 ? Math.round(x) : null; }
  function dateMap(x, fn) { var o = {}, src = obj(x); Object.keys(src).forEach(function (k) { if (D.isDateStr(k)) { var v = fn(src[k]); if (v != null) o[k] = v; } }); return o; }
  function cleanRepeat(r) {
    r = obj(r);
    if (['day', 'week', 'month', 'year'].indexOf(r.freq) < 0) return null;
    var o = { freq: r.freq };
    if (r.every > 1 && r.every < 1000) o.every = Math.round(r.every);
    if (r.freq === 'week') o.days = arr(r.days).filter(function (d) { return d >= 0 && d <= 6; });
    if (r.freq === 'month') {
      if ((r.nth === -1 || (r.nth >= 1 && r.nth <= 4)) && r.wd >= 0 && r.wd <= 6) { o.nth = r.nth; o.wd = Math.round(r.wd); }
      else o.dom = r.dom === 'last' ? 'last' : (r.dom >= 1 && r.dom <= 31 ? Math.round(r.dom) : undefined);
    }
    if (D.isDateStr(r.until)) o.until = r.until;
    return o;
  }
  function numbers(x, was, max) { x = arr(x); return was.map(function (w, i) { return x[i] > 0 && x[i] <= max ? +x[i] : w; }); }
  /* Repair anything loaded from storage or a backup file so the screens can trust it. */
  function normalize(d) {
    var b = blank(), p;
    d = obj(d); p = obj(d.profile);
    b.profile.name = str(p.name, 60);
    b.profile.setup = !!p.setup;
    if (p.unit === 'ml' || p.unit === 'oz') b.profile.unit = p.unit;
    b.profile.target = p.target >= 100 && p.target <= 20000 ? +p.target : (b.profile.unit === 'oz' ? 64 * WP.parse.OZ : 2000);
    if (p.weekStart === 0 || p.weekStart === 1 || p.weekStart === 6) b.profile.weekStart = p.weekStart;
    if (p.clock === 12 || p.clock === 24) b.profile.clock = p.clock;
    b.profile.glass = { oz: numbers([obj(p.glass).oz], [8], 500)[0], ml: numbers([obj(p.glass).ml], [250], 10000)[0] };
    b.profile.sizes = { oz: numbers(obj(p.sizes).oz, [4, 16, 24], 500), ml: numbers(obj(p.sizes).ml, [125, 500, 750], 10000) };
    b.profile.lengths = numbers(p.lengths, [25, 50, 90], 600).map(Math.round);
    if (['week', 'hours', 'month'].indexOf(p.weekView) >= 0) b.profile.weekView = p.weekView;
    if (p.weight === 'lb' || p.weight === 'kg') b.profile.weight = p.weight;
    if (p.dist === 'mi' || p.dist === 'km') b.profile.dist = p.dist;
    b.profile.cal = p.cal >= 500 && p.cal <= 10000 ? Math.round(p.cal) : null; b.profile.pro = p.pro >= 10 && p.pro <= 600 ? Math.round(p.pro) : null;
    b.profile.lift = p.lift ? String(p.lift).slice(0, 60) : null; if (['lift', 'run', 'scale'].indexOf(p.chart) >= 0) b.profile.chart = p.chart;
    b.profile.cards = Array.isArray(p.cards) ? p.cards.filter(function (c, i, l) { return c && typeof c.id === 'string' && l.map(function (x) { return x && x.id; }).indexOf(c.id) === i; }).map(function (c) { return { id: c.id.slice(0, 20), on: !!c.on }; }) : null;
    WP.kit.AREAS.forEach(function (a) { if (obj(p.areas)[a] === false) b.profile.areas[a] = false; });
    b.profile.bookGoal = p.bookGoal >= 1 && p.bookGoal <= 1000 ? Math.round(p.bookGoal) : null; b.profile.readGoal = p.readGoal >= 1 && p.readGoal <= 1000 ? Math.round(p.readGoal) : null; b.profile.money = ['$', '\u20ac', '\u00a3', '\u20b9', ''].indexOf(p.money) >= 0 ? p.money : null; b.profile.sleepGoal = p.sleepGoal >= 60 && p.sleepGoal <= 960 ? Math.round(p.sleepGoal) : null;
    b.profile.reminders = !!p.reminders; b.profile.sound = !!p.sound;
    var THEMES = ['guts', 'ship', 'twilight', 'empire', 'sierra', 'wave', 'vesuvius', 'campfire', 'custom'];
    b.profile.theme = THEMES.indexOf(p.theme) >= 0 ? p.theme : 'guts';
    b.profile.todayLayout = p.todayLayout === 'classic' ? 'classic' : 'lockedin';
    b.profile.bodyView = p.bodyView === '2d' ? '2d' : '3d';
    b.profile.waterView = p.waterView === 'glass' ? 'glass' : 'potion';
    b.profile.openingOnLaunch = p.openingOnLaunch !== false;
    b.profile.aim = ['fat', 'muscle', 'healthy'].indexOf(p.aim) >= 0 ? p.aim : '';
    b.profile.cardioGoal = p.cardioGoal >= 10 && p.cardioGoal <= 2000 ? Math.round(+p.cardioGoal) : null;
    b.profile.incGoal = p.incGoal > 0 && p.incGoal <= 1e8 ? Math.round(+p.incGoal * 100) / 100 : null;
    b.profile.topGoal = p.topGoal > 0 && p.topGoal <= 1e8 ? Math.round(+p.topGoal * 100) / 100 : null;
    b.profile.focusAreas = arr(p.focusAreas).filter(function (x) { return ['body', 'money', 'mind', 'calm', 'study'].indexOf(x) >= 0; });
    b.profile.navOrder = Array.isArray(p.navOrder) ? p.navOrder.filter(function (x) { return typeof x === 'string'; }).slice(0, 12) : null;
    b.profile.pagesHidden = arr(p.pagesHidden).filter(function (x) { return typeof x === 'string' && x !== 'today' && x !== 'settings'; }).slice(0, 12);
    b.profile.interviewDone = !!p.interviewDone;
    b.profile.igFollowers = p.igFollowers && p.igFollowers.n > 0 ? { n: Math.round(+p.igFollowers.n), at: +p.igFollowers.at || 0 } : null;
    b.items = arr(d.items).filter(function (x) { return x && typeof x.title === 'string' && x.id; }).map(function (x) {
      var it = { id: String(x.id), title: str(x.title, 500), date: D.isDateStr(x.date) ? x.date : null, time: mins(x.time), dur: x.dur > 0 && x.dur <= 1440 ? Math.round(x.dur) : null, done: !!x.done };
      if (x.doneAt) it.doneAt = D.isDateStr(x.doneAt) ? x.doneAt : null;
      if (it.time == null && ['morning', 'afternoon', 'evening'].indexOf(x.part) >= 0) it.part = x.part;
      if (it.date) { var r = cleanRepeat(x.repeat); if (r) { it.repeat = r; it.skip = arr(x.skip).filter(D.isDateStr); it.doneOn = dateMap(x.doneOn, function (v) { return v ? 1 : null; }); } }
      if (it.date && !it.repeat && D.isDateStr(x.end) && x.end > it.date) it.end = x.end;
      if (x.cal) it.cal = 1;
      if (x.wk) it.wk = 1; if (WP.kit.AREAS.indexOf(x.area) >= 0) it.area = x.area;
      if (x.note) it.note = str(x.note, 4000);
      /* small steps inside a plan item. On a repeating one each day has its own ticks. */
      var steps = arr(x.checks).filter(function (c) { return c && typeof c.text === 'string' && c.text.trim(); }).slice(0, 200).map(function (c) {
        var o = { id: String(c.id || uid()), text: str(c.text, 300) };
        if (it.repeat) o.on = dateMap(c.on, function (v) { return v ? 1 : null; }); else o.done = !!c.done;
        return o;
      });
      if (steps.length) it.checks = steps;
      if (x.uid) it.uid = str(x.uid, 300);
      return it;
    });
    b.water = dateMap(d.water, function (list) {
      var out = arr(list).filter(function (e) { return e && e.ml > 0 && e.ml <= 10000; }).map(function (e) { return { id: String(e.id || uid()), ml: +e.ml }; });
      return out.length ? out : null;
    });
    b.food = dateMap(d.food, function (l) {
      var clean = WP.fuel.cleanFood(l, uid);
      var raw = arr(l);
      return clean.map(function (f, i) {
        var src = raw.filter(function (r) { return r && (r.id === f.id || r.name === f.name); })[0] || raw[i];
        if (src && WP.li) {
          var m = WP.li.cleanMicro(src.micro || src.x);
          if (m) f.micro = m;
          if (src.creatineG > 0 && src.creatineG <= 30) f.creatineG = Math.round(+src.creatineG * 10) / 10;
          if (typeof src.mealId === 'string' && src.mealId) f.mealId = src.mealId.slice(0, 64);
        }
        return f;
      });
    }); b.scale = dateMap(d.scale, WP.fuel.cleanScale);
    b.habits = arr(d.habits).filter(function (h) { return h && typeof h.name === 'string' && h.id; }).map(function (h) {
      return { id: String(h.id), area: WP.kit.AREAS.indexOf(h.area) >= 0 ? h.area : undefined, name: str(h.name, 200), days: arr(h.days).filter(function (x) { return x >= 0 && x <= 6; }), created: D.isDateStr(h.created) ? h.created : D.fromDate(new Date()), log: dateMap(h.log, function (v) { return v ? 1 : null; }) };
    });
    b.goals = arr(d.goals).filter(function (g) { return g && typeof g.title === 'string' && g.id; }).map(function (g) {
      var t = obj(g.target), o = { id: String(g.id), title: str(g.title, 300), why: str(g.why, 1000), month: g.month >= 1 && g.month <= 12 ? Math.round(g.month) : null, habitId: g.habitId ? String(g.habitId) : null, done: !!g.done, created: D.isDateStr(g.created) ? g.created : D.fromDate(new Date()) };
      o.steps = arr(g.steps).filter(function (s) { return s && typeof s.text === 'string'; }).map(function (s) { return { id: String(s.id || uid()), text: str(s.text, 300), done: !!s.done, doneAt: D.isDateStr(s.doneAt) ? s.doneAt : null }; });
      o.target = t.n > 0 ? { n: +t.n, unit: str(t.unit, 30), have: t.have > 0 ? +t.have : 0 } : null;
      o.marks = dateMap(g.marks, function (v) { return v ? 1 : null; });
      return o;
    });
    var life = WP.kit.clean(d, uid, D.fromDate(new Date())); Object.keys(life).forEach(function (k) { b[k] = life[k]; });
    // Preserve optional Locked In supplement label facts on supps
    if (WP.li && Array.isArray(d.supps)) {
      b.supps.forEach(function (s) {
        var raw = d.supps.filter(function (x) { return x && x.id === s.id; })[0];
        if (!raw) return;
        if (typeof raw.serving === 'string') s.serving = raw.serving.slice(0, 40);
        if (raw.nutrients && typeof raw.nutrients === 'object') {
          var nm = WP.li.cleanMicro(raw.nutrients) || {};
          if (raw.nutrients.kcal >= 0 && raw.nutrients.kcal <= 2000) nm.kcal = WP.li.r1(+raw.nutrients.kcal);
          if (raw.nutrients.p >= 0 && raw.nutrients.p <= 200) nm.p = WP.li.r1(+raw.nutrients.p);
          if (Object.keys(nm).length) s.nutrients = nm;
        }
        if (Array.isArray(raw.other)) {
          s.other = raw.other.slice(0, 12).filter(function (q) { return q && q.n && isFinite(+q.amt); }).map(function (q) { return { n: str(q.n, 40), amt: +q.amt, u: str(q.u, 8) }; });
        }
      });
    }
    var dm = obj(d.money);
    b.money.income = dateMap(dm.income, function (list) {
      var out = arr(list).filter(function (x) { return x && isFinite(+x.amount) && +x.amount !== 0; }).map(function (x) {
        return { id: String(x.id || uid()), name: str(x.name, 90) || 'Income', amount: Math.round(+x.amount * 100) / 100, source: x.source === 'csv' ? 'csv' : 'manual' };
      });
      return out.length ? out : null;
    });
    b.money.skippedCsv = arr(dm.skippedCsv).filter(function (x) { return typeof x === 'string'; }).slice(-300);
    b.vitals = dateMap(d.vitals, function (v) {
      v = obj(v); var o = {};
      if (v.sleepScore >= 0 && v.sleepScore <= 100) o.sleepScore = Math.round(+v.sleepScore);
      if (v.hrv >= 1 && v.hrv <= 300) o.hrv = Math.round(+v.hrv);
      if (v.rhr >= 20 && v.rhr <= 200) o.rhr = Math.round(+v.rhr);
      if (v.spo2 >= 50 && v.spo2 <= 100) o.spo2 = Math.round(+v.spo2);
      if (v.stress >= 0 && v.stress <= 100) o.stress = Math.round(+v.stress);
      if (v.steps >= 0 && v.steps <= 120000) o.steps = Math.round(+v.steps);
      if (v.screen >= 0 && v.screen <= 1440) o.screen = Math.round(+v.screen);
      if (v.mood >= 1 && v.mood <= 10) o.mood = Math.round(+v.mood);
      return Object.keys(o).length ? o : null;
    });
    b.savedMeals = arr(d.savedMeals).filter(function (m) { return m && str(m.name, 80).trim(); }).slice(0, 40).map(function (m) {
      return { id: String(m.id || uid()), name: str(m.name, 80), aliases: arr(m.aliases).map(function (a) { return str(a, 40); }).filter(Boolean).slice(0, 8), kcal: m.kcal >= 0 && m.kcal <= 6000 ? Math.round(+m.kcal) : null, pro: m.pro >= 0 && m.pro <= 500 ? Math.round(+m.pro * 10) / 10 : null, micro: WP.li ? WP.li.cleanMicro(m.micro) : null, creatineG: m.creatineG > 0 && m.creatineG <= 30 ? Math.round(+m.creatineG * 10) / 10 : 0 };
    });
    b.cardio = dateMap(d.cardio, function (list) {
      var out = arr(list).filter(function (c) { return c && str(c.n, 80).trim(); }).map(function (c) {
        var clean = WP.li ? WP.li.cardioIn(c) : { n: str(c.n, 80), min: +c.min || 0 };
        clean.id = String(c.id || uid());
        return clean;
      });
      return out.length ? out : null;
    });
    b.meditation = dateMap(d.meditation, function (list) {
      var out = arr(list).filter(function (x) { return x && +x.min > 0 && +x.min <= 600; }).map(function (x) {
        return { id: String(x.id || uid()), min: Math.round(+x.min * 10) / 10, at: +x.at || 0 };
      });
      return out.length ? out : null;
    });
    b.brainMix = dateMap(d.brainMix, function (r) {
      r = obj(r);
      if (!(r.score >= 0 && r.score <= 100 && r.rt > 0)) return null;
      return { rt: Math.round(+r.rt), mem: Math.round(+r.mem || 0), acc: Math.max(0, Math.min(1, +r.acc || 0)), ft: Math.round(+r.ft || 0), score: Math.round(+r.score), dev: r.dev === 'touch' ? 'touch' : 'keys' };
    });
    var ln = obj(d.learn);
    var got = {};
    Object.keys(obj(ln.got)).forEach(function (k) {
      var g = ln.got[k];
      if (g && typeof g === 'object') got[k] = { d: D.isDateStr(g.d) ? g.d : D.fromDate(new Date()), n: Math.max(0, Math.round(+g.n || 0)), due: D.isDateStr(g.due) ? g.due : D.fromDate(new Date()), s: Math.max(0, Math.round(+g.s || 0)) };
    });
    b.learn = {
      got: got,
      made: arr(ln.made).slice(-80).filter(function (x) { return x && x.id && x.t; }),
      best: obj(ln.best),
      track: ['Biz', 'AI', 'Mind'].indexOf(ln.track) >= 0 ? ln.track : 'Mind'
    };
    b.mainQuests = [0, 1, 2].map(function (i) {
      var q = obj(arr(d.mainQuests)[i]);
      return { n: str(q.n, 100), now: str(q.now, 40), to: str(q.to, 40) };
    });
    b.dayLocks = dateMap(d.dayLocks, function (v) { return v ? 1 : null; });
    var f = obj(d.focus), a = f.active;
    b.focus.sessions = arr(f.sessions).filter(function (s) { return s && D.isDateStr(s.date) && s.minutes > 0; }).map(function (s) { return { id: String(s.id || uid()), date: s.date, minutes: Math.round(s.minutes), label: str(s.label, 300), at: +s.at || 0 }; });
    if (a && a.start > 0 && a.length > 0) b.focus.active = { start: +a.start, length: +a.length, pausedAt: a.pausedAt > 0 ? +a.pausedAt : null, paused: +a.paused || 0, itemId: a.itemId ? String(a.itemId) : null, label: str(a.label, 300) };
    b.workout = WP.train.clean(d.workout, uid);
    b.journal = dateMap(d.journal, function (e) {
      e = obj(e); var o = { text: str(e.text, 50000), mood: e.mood >= 1 && e.mood <= 5 ? Math.round(e.mood) : null };
      return o.text || o.mood ? o : null;
    });
    return b;
  }

  function emit(why) { listeners.slice().forEach(function (fn) { try { fn(why || 'change'); } catch (e) { console.error(e); } }); }
  function readStored() {
    var raw = localStorage.getItem(KEY);
    if (raw == null) return blank();
    try { var got = JSON.parse(raw); if (!got || typeof got !== 'object' || Array.isArray(got)) throw new Error('not a planner'); return normalize(got); }
    catch (e) {
      /* the fullest copy stays, so a second accident cannot replace a year with a scrap */
      try { if ((localStorage.getItem(BAD) || '').length <= raw.length) localStorage.setItem(BAD, raw); } catch (e2) { }
      status.recovered = true;
      return blank();
    }
  }
  function load() {
    try {
      localStorage.setItem(KEY + '.test', '1'); localStorage.removeItem(KEY + '.test');
      state = readStored();
      rev = +localStorage.getItem(REV) || 0;
    } catch (e) {
      status.saving = false; status.problem = 'blocked';
      state = state || blank();
    }
  }
  function write() {
    if (!status.saving) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      rev = (+localStorage.getItem(REV) || 0) + 1;
      localStorage.setItem(REV, String(rev));
      if (status.problem) { status.problem = null; emit('status'); }
      return true;
    } catch (e) {
      status.problem = 'full';
      emit('status');
      return false;
    }
  }
  /* Pick up what another tab saved before changing anything here. */
  function sync() {
    if (!status.saving) return false;
    try {
      var r = +localStorage.getItem(REV) || 0;
      if (r === rev) return false;
      state = readStored(); rev = r;
      return true;
    } catch (e) { return false; }
  }
  function change(fn, opts) {
    sync();
    var out = fn(state);
    write();
    if (!opts || !opts.silent) emit(opts && opts.why ? opts.why : 'change');
    return out;
  }
  /* some browsers do not tell a tab what another one saved, so it also looks for itself */
  function look() { if (sync()) emit('remote'); }
  window.addEventListener('focus', look); if (window.setInterval) window.setInterval(function () { if (!document.hidden) look(); }, 10000);
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === REV || e.key === null) { if (e.key === null) { state = blank(); rev = 0; emit('remote'); } else if (sync()) emit('remote'); }
  });

  /* a backup, read and repaired. Says why when it cannot be used. */
  function readBackup(text) {
    var d, s, w;
    try { d = JSON.parse(text); } catch (e) { throw new Error('That file could not be read as a planner backup.'); }
    if (!d || typeof d !== 'object' || !(d.app === 'life-os' && d.data) && !(d.profile && d.items)) throw new Error('That file is not a planner backup.');
    s = normalize(d.data || d); w = s.workout;
    s._any = ['items', 'goals', 'habits', 'supps', 'books', 'streaks', 'people', 'savedMeals'].some(function (k) { return s[k].length; }) || ['water', 'food', 'scale', 'journal', 'sleep', 'vitals', 'cardio', 'meditation', 'brainMix', 'dayLocks'].some(function (k) { return Object.keys(s[k]).length; }) || s.focus.sessions.length > 0 || w.sessions.length > 0 || w.plans.length > 0 || w.exercises.length > 0 || s.money.savings.length > 0 || s.money.bills.length > 0 || Object.keys(s.money.spent).length > 0 || Object.keys(s.money.income || {}).length > 0 || Object.keys(s.learn.got || {}).length > 0;
    return s;
  }
  function checkBackup(text) { var s = readBackup(text); if (!s._any) throw new Error('That backup has nothing in it, so nothing was changed.'); delete s._any; return s; }

  load();
  WP.store = {
    get: function () { return state; },
    change: change,
    on: function (fn) { listeners.push(fn); },
    status: status,
    uid: uid,
    exportText: function () { sync(); return JSON.stringify({ app: 'life-os', v: VERSION, saved: new Date().toISOString(), data: state }, null, 1); },
    checkBackup: checkBackup,
    /* the copy of what could not be read, or null */
    damaged: function () { try { return localStorage.getItem(BAD); } catch (e) { return null; } },
    /* own: putting back what was here a moment ago, which may well be empty */
    importText: function (text, own) {
      var got = own ? readBackup(text) : checkBackup(text); delete got._any;
      state = got; state.profile.setup = true;
      write(); emit('change');
    },
    erase: function () { state = blank(); try { localStorage.removeItem(BAD); } catch (e) { } write(); emit('change'); },
    ns: NS,
    baseKey: BASE_KEY,
    normalize: normalize
  };
})();

