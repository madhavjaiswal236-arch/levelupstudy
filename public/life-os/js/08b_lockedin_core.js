/* Pure logic ported from Locked In Dashboard, unified with Life OS 2027 units and safety rules.
   UMD: runs in both browser (window.WP.li) and Node/Vitest (module.exports). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) (root.WP = root.WP || {}).li = api;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  var LB_PER_KG = 2.2046226;
  var KM_PER_MI = 1.609344;
  var ML_PER_OZ = 29.57353;

  var NU = [
    ['fib', 'Fiber', 'g', 28, 200, null],
    ['na', 'Sodium', 'mg', 2300, 20000, 'limit'],
    ['k', 'Potassium', 'mg', 4700, 20000, null],
    ['mg', 'Magnesium', 'mg', 420, 5000, null],
    ['ca', 'Calcium', 'mg', 1300, 10000, null],
    ['fe', 'Iron', 'mg', 18, 500, null],
    ['vd', 'Vitamin D', 'mcg', 20, 2500, 100]
  ];

  var SM2_STEPS = [1, 3, 7, 21, 60];
  var WN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 };
  var BR_GROUP_IDS = ['people', 'business', 'goals', 'close', 'health', 'voice', 'decisions', 'claude'];
  var BR_EXTRA_COLORS = ['#c9e265', '#ffa765', '#7fe3ff', '#e2a8ff'];

  function r1(x) { return Math.round(x * 10) / 10; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function clamp01(x) { return Math.max(0, Math.min(1, x || 0)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cap(s) {
    s = String(s || '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }
  function nn(x, lo, hi) {
    if (x == null || x === '') return null;
    var n = Number(x);
    if (!Number.isFinite(n) || n < lo || n > hi) return null;
    return n;
  }
  function addDays(dateStr, delta) {
    var d = new Date(dateStr + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }
  function diffDays(a, b) {
    return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  }
  function isDateStr(x) {
    return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x + 'T12:00:00Z'));
  }

  /* ---- unit helpers ---- */
  function convertWeight(val, from, to) {
    if (!Number.isFinite(val)) return null;
    if (from === to) return r1(val);
    return r1(to === 'lb' ? val * LB_PER_KG : val / LB_PER_KG);
  }
  function convertDist(val, from, to) {
    if (!Number.isFinite(val)) return null;
    if (from === to) return r2(val);
    return r2(to === 'mi' ? val / KM_PER_MI : val * KM_PER_MI);
  }
  function convertWater(val, from, to) {
    if (!Number.isFinite(val)) return null;
    if (from === to) return Math.round(val);
    return r1(to === 'oz' ? val / ML_PER_OZ : val * ML_PER_OZ);
  }
  function fmtMoney(n, symbol) {
    var sym = symbol == null ? '$' : symbol;
    var num = Math.round((Number(n) || 0) * 100) / 100;
    var sign = num < 0 ? '\u2212' : '';
    return sign + sym + Math.abs(num).toLocaleString('en-US');
  }
  function cashOf(s) {
    var raw = String(s || '').toLowerCase().replace(/[\s,$\u20ac\u00a3\u20b9]/g, '');
    var m = /^(-?)(\d+(?:\.\d+)?|\.\d+)(k|m)?(?:usd|inr|eur|gbp|bucks|dollars?|rs)?$/.exec(raw);
    if (!m) return null;
    var mult = m[3] === 'k' ? 1e3 : m[3] === 'm' ? 1e6 : 1;
    var v = parseFloat(m[2]) * mult;
    return Number.isFinite(v) ? (m[1] ? -v : v) : null;
  }

  /* ---- 3-way structural merge undo (never clobbers unrelated edits) ---- */
  function itemKey(x, i) {
    return x && typeof x === 'object' ? (x.id != null ? x.id : i) : x;
  }
  function rev(w, f, c) {
    var J = JSON.stringify;
    if (J(w) === J(f)) return c;
    if (J(c) === J(f)) return w;
    if (Array.isArray(f) || Array.isArray(w)) {
      var wa = Array.isArray(w) ? w : [];
      var fa = Array.isArray(f) ? f : [];
      var ca = Array.isArray(c) ? c : [];
      var findItem = function (list, k) {
        for (var i = 0; i < list.length; i++) if (itemKey(list[i], i) === k) return list[i];
        return undefined;
      };
      var hasItem = function (list, k) {
        for (var i = 0; i < list.length; i++) if (itemKey(list[i], i) === k) return true;
        return false;
      };
      var out = ca
        .filter(function (x, i) {
          var k = itemKey(x, i);
          return !hasItem(fa, k) || hasItem(wa, k);
        })
        .map(function (x, i) {
          var k = itemKey(x, i);
          return x && typeof x === 'object' && hasItem(fa, k) ? rev(findItem(wa, k), findItem(fa, k), x) : x;
        });
      wa.forEach(function (x, i) {
        var k = itemKey(x, i);
        if (!hasItem(fa, k) && !hasItem(ca, k)) out.push(x);
      });
      return out;
    }
    if ((w == null || typeof w === 'number') && typeof f === 'number' && typeof c === 'number') {
      return c + (w || 0) - f;
    }
    if (f && c && typeof f === 'object' && typeof c === 'object') {
      var res = Object.assign({}, c);
      var keys = {};
      Object.keys(w || {}).forEach(function (k) { keys[k] = 1; });
      Object.keys(f).forEach(function (k) { keys[k] = 1; });
      Object.keys(keys).forEach(function (k) {
        var v = rev(w ? w[k] : undefined, f[k], c[k]);
        if (v === undefined) delete res[k];
        else res[k] = v;
      });
      return res;
    }
    return c;
  }

  /* ---- Daily quest lock, 2-of-7 lift rest days, streak shields & XP ---- */
  function habitName(h) { return String((h && (h.name || h.n)) || ''); }
  function isKept(dayObj) { return !!(dayObj && (dayObj.locked || (dayObj.done && dayObj.done.length))); }
  function restDayForLift(dateStr, habits, days, maxRest) {
    var limit = typeof maxRest === 'number' ? maxRest : 2;
    if (!Array.isArray(habits) || habits.length < 2) return null;
    var lift = null;
    for (var i = 0; i < habits.length; i++) {
      if (/^lift|gym|workout/i.test(habitName(habits[i]))) { lift = habits[i]; break; }
    }
    if (!lift) return null;
    var cur = days && days[dateStr];
    if (cur && Array.isArray(cur.done) && cur.done.indexOf(lift.id) >= 0) return null;
    var keptKeys = Object.keys(days || {}).filter(function (k) { return isKept(days[k]); }).sort();
    var first = keptKeys[0] || dateStr;
    var off = 0;
    for (var d = 1; d < 7; d++) {
      var q = addDays(dateStr, -d);
      var dd = days && days[q];
      if (q >= first && !(dd && Array.isArray(dd.done) && dd.done.indexOf(lift.id) >= 0)) off++;
    }
    return off < limit ? lift.id : null;
  }
  function openQuestsForDay(dateStr, habits, days, maxRest) {
    var restId = restDayForLift(dateStr, habits, days, maxRest);
    var done = (days && days[dateStr] && days[dateStr].done) || [];
    return (habits || []).filter(function (h) {
      return h && h.id !== restId && done.indexOf(h.id) < 0;
    });
  }
  function isDayLocked(dateStr, habits, days, todayStr, maxRest) {
    var d = days && days[dateStr];
    if (!d) return false;
    var hasAll = Array.isArray(habits) && habits.length > 0 && openQuestsForDay(dateStr, habits, days, maxRest).length === 0;
    return hasAll || (!!todayStr && dateStr < todayStr && !!d.locked);
  }
  function walkStreaksAndShields(days, todayStr) {
    var shieldDates = [];
    var ks = Object.keys(days || {}).filter(function (k) { return k <= todayStr && isKept(days[k]); }).sort();
    var r = { n: 0, best: 0, days: ks.length, shields: 1, shieldDates: shieldDates, back: 0, gap: 0 };
    if (!ks.length) return r;
    var run = 0;
    var gap = 0;
    var cursor = ks[0];
    var guard = 0;
    while (cursor <= todayStr && guard++ < 4000) {
      if (isKept(days[cursor])) {
        if (gap) { r.back++; gap = 0; }
        run++;
        if (run > r.best) r.best = run;
        if (run % 7 === 0 && r.shields < 2) r.shields++;
      } else if (cursor < todayStr) {
        gap++;
        if (run && r.shields) {
          r.shields--;
          shieldDates.push(cursor);
        } else {
          run = 0;
        }
      }
      cursor = addDays(cursor, 1);
    }
    r.n = run;
    r.gap = gap;
    return r;
  }
  function xpOfDay(d, waterTargetMet) {
    if (!d) return 0;
    return (
      10 * ((d.done && d.done.length) || 0) +
      (d.locked ? 50 : 0) +
      (d.moved ? 20 : 0) +
      5 * Math.min(5, d.planDone || 0) +
      (waterTargetMet ? 10 : 0) +
      15 * Math.min(3, (d.les && d.les.length) || 0) +
      (d.brain ? 15 : 0)
    );
  }
  function levelFromXp(totalXp) {
    var q = Math.max(0, Math.round(totalXp || 0));
    var level = 1;
    while (q >= 50 + 10 * level) {
      q -= 50 + 10 * level;
      level++;
    }
    var need = 50 + 10 * level;
    return { level: level, current: q, need: need, toGo: need - q, pct: Math.round((q / need) * 100) };
  }

  /* ---- micronutrients & supplement label anti-hallucination guard ---- */
  function cleanMicro(j) {
    if (!j || typeof j !== 'object') return null;
    var x = {};
    var any = false;
    for (var i = 0; i < NU.length; i++) {
      var k = NU[i][0];
      var hi = NU[i][4];
      var q = nn(j[k], 0, hi);
      if (q != null) { x[k] = r1(q); any = true; }
    }
    return any ? x : null;
  }
  function labelIn(j) {
    if (!j || typeof j !== 'object') return null;
    var x = Object.assign({}, cleanMicro(j) || {});
    var kcal = nn(j.kcal, 0, 2000);
    var p = nn(j.p, 0, 200);
    if (kcal != null) x.kcal = r1(kcal);
    if (p != null) x.p = r1(p);
    var o = (Array.isArray(j.other) ? j.other : [])
      .slice(0, 12)
      .filter(function (q) { return q && String(q.n || '').trim() && nn(q.amt, 0, 1e6) != null; })
      .map(function (q) { return { n: String(q.n).trim().slice(0, 40), amt: +q.amt, u: String(q.u || '').trim().slice(0, 8) }; });
    if (!Object.keys(x).length && !o.length) return null;
    return { sv: String(j.serving || '').trim().slice(0, 40), x: x, o: o };
  }
  function labelOk(a, txt) {
    if (!a || !Array.isArray(a.label) || !a.label.length) return [];
    var addNote = function (t) { a.note = [a.note, t].filter(Boolean).join(', and '); };
    var text = String(txt || '');
    if (a.photo) {
      if (!(a.food.length || a.lifts.length || a.cardio.length) || /\blabels?\b|supplement facts/i.test(text)) return a.label;
      addNote('the supplement label, so send it on its own or say \u201clabel\u201d');
      return [];
    }
    var nums = (text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?|\.\d+/g) || []).map(Number);
    var words = (text.toLowerCase().match(/\b(?:one|two|three|four|five|six|half)\b/g) || []).map(function (w) { return WN[w]; });
    var B = nums.concat(words);
    var P = B.slice();
    B.forEach(function (x, i) {
      B.forEach(function (y, k) { if (k !== i) P.push(x * y); });
    });
    var N = [];
    P.forEach(function (x) { N.push(x, x * 1000, x / 1000, x / 40); });
    var has = function (v) {
      return N.some(function (x) { return Math.abs(x - v) <= Math.max(0.051, v * 0.001); });
    };
    var hasUnit = /\d\s?(?:g|mg|mcg|\u00b5g|iu|grams?|cals?|calories)\b/i.test(text);
    var cut = false;
    var out = a.label
      .map(function (q) {
        var x = {};
        Object.keys(q.l.x || {}).forEach(function (k) {
          var v = q.l.x[k];
          if (v && hasUnit && has(v)) x[k] = v;
        });
        var o = (q.l.o || []).filter(function (z) { return hasUnit && has(z.amt); });
        var nMatch = (String(q.l.sv || '').match(/\d+(?:\.\d+)?/) || [])[0];
        if (Object.keys(q.l.x || {}).filter(function (k) { return q.l.x[k]; }).length > Object.keys(x).length || (q.l.o || []).length > o.length) {
          cut = true;
        }
        return Object.assign({}, q, { l: { sv: nMatch && B.indexOf(+nMatch) >= 0 ? q.l.sv : '', x: x, o: o } });
      })
      .filter(function (q) { return Object.keys(q.l.x).length || q.l.o.length; });
    if (cut) addNote('some amounts that weren\u2019t in your message, so I left them out');
    return out;
  }
  function micronutrientsTotal(foods, takenSuppIds, supps) {
    var food = {};
    var sup = {};
    var total = {};
    var over = {};
    var takenSet = {};
    (takenSuppIds || []).forEach(function (id) { takenSet[id] = true; });
    (foods || []).forEach(function (f) {
      var m = f && (f.micro || f.x);
      if (!m) return;
      Object.keys(m).forEach(function (k) {
        if (m[k] != null && Number.isFinite(Number(m[k]))) {
          food[k] = r1((food[k] || 0) + Number(m[k]));
        }
      });
    });
    (supps || []).forEach(function (s) {
      if (!s || !takenSet[s.id]) return;
      var m = s.nutrients || s.x;
      if (!m) return;
      Object.keys(m).forEach(function (k) {
        if (m[k] != null && Number.isFinite(Number(m[k]))) {
          sup[k] = r1((sup[k] || 0) + Number(m[k]));
        }
      });
    });
    for (var i = 0; i < NU.length; i++) {
      var k = NU[i][0];
      var dv = NU[i][3];
      var lim = NU[i][5];
      if (food[k] != null || sup[k] != null) {
        total[k] = r1((food[k] || 0) + (sup[k] || 0));
        if (lim === 'limit' && total[k] > dv) over[k] = 'limit';
        else if (typeof lim === 'number' && total[k] > lim) over[k] = 'upper';
      }
    }
    return { food: food, sup: sup, total: total, over: over };
  }

  /* ---- cardio parsing & treadmill incline auto-correction ---- */
  var CV = {
    ran: 'Run', run: 'Run', running: 'Run', jogged: 'Jog', jog: 'Jog',
    walked: 'Walk', walk: 'Walk', walking: 'Walk', bike: 'Bike', biked: 'Bike',
    cycled: 'Bike', cycling: 'Bike', hiked: 'Hike', hike: 'Hike',
    swam: 'Swim', swim: 'Swim', swimming: 'Swim', rowed: 'Row machine',
    row: 'Row machine', rower: 'Row machine', rowing: 'Row machine', stairs: 'Stairs'
  };
  var CN = /^(?:(?:incline|outdoor|indoor|stationary|assault|easy|spin) )*(?:treadmill|walk(?:ed|ing)?|ran|run(?:ning)?|jog(?:ged)?|bike[d]?|cycl(?:ed|ing)|spin(?: class)?|hik(?:ed|e)|sw(?:am|im|imming)|row(?:ed|er|ing)?|elliptical|stairs?(?: ?(?:master|climber|mill|stepper))?|cardio|jump rope)(?: (?:treadmill|machine|walk|run|bike))?$/;

  function cardioIn(j) {
    if (!j || typeof j !== 'object') return null;
    var o = { n: cap(String(j.n || '').trim().slice(0, 80)) };
    var set = function (k, lo, hi) {
      var q = nn(j[k], lo, hi);
      if (q != null && q > 0) o[k] = r2(q);
    };
    set('min', 0.1, 1000);
    set('mi', 0.01, 300);
    set('inc', 0.1, 40);
    set('mph', 0.1, 60);
    set('hr', 30, 240);
    set('cal', 1, 6000);
    set('climb', 1, 40000);
    set('lvl', 1, 100);
    if (j.inc > 40 && !o.climb && j.inc < 40000) o.climb = Math.round(j.inc);
    return o;
  }
  function gradeOf(c) {
    if (!c) return null;
    if (c.inc) return [c.inc, ''];
    if (c.climb && c.mi) return [r1((100 * c.climb) / (c.mi * 5280)), 'about '];
    return null;
  }
  function parseCardioLine(raw, moreOnly) {
    var s = String(raw || '').toLowerCase().trim().replace(/[.!]+$/, '');
    if (!s) return null;
    var o = {};
    var q = ' ' + s + ' ';
    var take = function (re, fn) {
      var m = re.exec(q);
      if (m) { fn(m); q = q.replace(m[0], ' '); }
    };
    take(/(?<!\d ?)\b(?:avg |average )?(?:hr|heart rate)(?: of| is| was)? (\d+)(?: ?bpm)?\b/, function (m) { o.hr = +m[1]; });
    take(/\b(\d+) ?bpm\b/, function (m) { o.hr = +m[1]; });
    take(/\b(\d+(?:\.\d+)?) ?mph\b/, function (m) { o.mph = +m[1]; });
    take(/\b(\d+(?:\.\d+)?) ?(?:%|percent)?(?: incline|(?<=%|percent))/, function (m) { o.inc = +m[1]; });
    take(/\bincline(?: of| at| is| was)? (\d+(?:\.\d+)?) ?(?:%|percent)?(?![\s]*(?:mph|bpm|km|mi|min|h)\b)/, function (m) { o.inc = +m[1]; });
    take(/\blevel (\d+)\b/, function (m) { o.lvl = +m[1]; });
    take(/\b(\d+) ?(?:cals?|calories|kcal)\b/, function (m) { o.cal = +m[1]; });
    take(/\b(\d+(?:\.\d+)?) ?(miles?|mi|km|k)\b/, function (m) { o.mi = +m[1] * (m[2][0] === 'k' ? 0.621371 : 1); });
    take(/\b(\d+(?:\.\d+)?) ?(?:meters?|metres?)\b/, function (m) { o.mi = +m[1] / 1609.344; });
    take(/\b(\d+(?:\.\d+)?) ?(?:hours?|hrs?|h)\b(?: (?:and )?(\d+) ?(?:minutes?|mins?|m)\b)?/, function (m) { o.min = +m[1] * 60 + (+(m[2] || 0)); });
    take(/\b(\d+(?:\.\d+)?) ?(?:minutes?|mins?|m)\b/, function (m) { o.min = (o.min || 0) + (+m[1]); });
    var n = q.replace(/\b(?:i|did|for|at|on|the|a|an|of|in|with|and|burned|it|was|is)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (moreOnly) {
      var patch = !n && cardioIn(Object.assign({ n: 'x' }, o));
      return patch && Object.keys(patch).length > 1 ? patch : null;
    }
    if (!CN.test(n)) return null;
    var label = cap(n.split(' ').map(function (w, i, a) {
      return a.length < 2 ? (CV[w] || w) : w === 'walked' ? 'walk' : w === 'ran' ? 'run' : w;
    }).join(' '));
    var out = cardioIn(Object.assign({ n: label }, o));
    return out && (out.min || out.mi) ? out : null;
  }

  /* ---- saved meals + creatine qty ---- */
  function savedMealMatch(raw, meals) {
    if (!Array.isArray(meals) || !meals.length) return null;
    var q = String(raw || '')
      .toLowerCase()
      .trim()
      .replace(/[.!]+$/, '')
      .replace(/ (?:today|this morning|this afternoon|this evening|just now|now)$/, '')
      .replace(/ (?:for|as) (?:my )?(?:breakfast|lunch|dinner|a snack)$/, '');
    var verb = /^(?:i )?(?:just )?(?:made|had|drank|ate|finished|downed) /.exec(q);
    if (verb) q = q.slice(verb[0].length);
    q = q.replace(/^(?:my|the|a|another|one)(?: usual| normal)? /, '');
    for (var i = 0; i < meals.length; i++) {
      var m = meals[i];
      if (!m) continue;
      var names = [m.name || m.n].concat(m.aliases || m.says || []).filter(Boolean).map(function (x) { return String(x).toLowerCase(); }).sort(function (a, b) { return b.length - a.length; });
      for (var j = 0; j < names.length; j++) {
        var nm = names[j];
        if (q === nm || q.indexOf(nm + ' ') === 0) {
          var rest = q.slice(nm.length).trim();
          var baseCr = m.creatineG != null ? m.creatineG : m.cr;
          var cr = baseCr;
          if (rest) {
            var cleaned = rest.replace(/^(?:with |and |\+\s?|w\/\s?)/, '');
            if (/^(?:no|without(?: any)?) creatine$/.test(cleaned)) {
              cr = 0;
            } else {
              var cm = /^(?:with )?(\d+(?:\.\d+)?|an?|one|two|three) ?(g|grams?|scoops?|servings?)(?: of)? creatine$/.exec(cleaned);
              if (!cm) continue;
              var qty = WN[cm[1]] || (/^an?$/.test(cm[1]) ? 1 : +cm[1]);
              cr = nn(qty * (/^g/.test(cm[2]) ? 1 : (baseCr || 5)), 0.5, 30);
              if (cr == null) continue;
            }
          }
          return {
            mealId: m.id,
            name: m.name || m.n,
            cal: m.kcal != null ? m.kcal : m.cal != null ? m.cal : null,
            pro: m.pro != null ? m.pro : m.p != null ? m.p : null,
            micro: m.micro || m.x || null,
            creatineG: cr
          };
        }
      }
    }
    return null;
  }

  /* ---- fat loss / recomp linear regression & strength-holding check ---- */
  function recompPace(scaleMap, endDate, unit) {
    var pts = [];
    for (var i = 27; i >= 0; i--) {
      var dk = addDays(endDate, -i);
      var entry = scaleMap && scaleMap[dk];
      if (entry && entry.w > 0) {
        pts.push([27 - i, convertWeight(entry.w, entry.u || 'kg', unit)]);
      }
    }
    if (!pts.length) return { n: 0, now: null, wk: null, pc: null, span: 0 };
    var lastDay = pts[pts.length - 1][0];
    var recent = pts.filter(function (p) { return p[0] > lastDay - 7; });
    var now = r1(recent.reduce(function (a, p) { return a + p[1]; }, 0) / recent.length);
    var span = lastDay - pts[0][0];
    var out = { n: pts.length, now: now, wk: null, pc: null, span: span };
    if (pts.length > 2 && span >= 10) {
      var mx = pts.reduce(function (a, p) { return a + p[0]; }, 0) / pts.length;
      var my = pts.reduce(function (a, p) { return a + p[1]; }, 0) / pts.length;
      var num = pts.reduce(function (a, p) { return a + (p[0] - mx) * (p[1] - my); }, 0);
      var den = pts.reduce(function (a, p) { return a + (p[0] - mx) * (p[0] - mx); }, 0);
      if (den > 0) {
        out.wk = r2((7 * num) / den);
        out.pc = my > 0 ? r2((100 * out.wk) / my) : null;
      }
    }
    return out;
  }
  function strengthHolding(sessions, endDate) {
    var minDate = addDays(endDate, -56);
    var recentDate = addDays(endDate, -14);
    var byEx = {};
    (sessions || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (sess) {
      if (!sess || sess.date > endDate || sess.date <= minDate) return;
      (sess.sets || []).forEach(function (s) {
        if (!s || !s.ex || !(s.r > 0)) return;
        if (!byEx[s.ex]) byEx[s.ex] = [];
        var wLb = s.w > 0 ? convertWeight(s.w, s.u || 'kg', 'lb') : 0;
        var e1rm = wLb > 0 ? wLb * (1 + s.r / 30) : s.r;
        byEx[s.ex].push([sess.date, e1rm]);
      });
    });
    var res = { up: 0, same: 0, down: 0 };
    Object.keys(byEx).forEach(function (ex) {
      var bestByDate = {};
      byEx[ex].forEach(function (pair) {
        if (!bestByDate[pair[0]] || pair[1] > bestByDate[pair[0]]) bestByDate[pair[0]] = pair[1];
      });
      var dates = Object.keys(bestByDate).sort();
      if (dates.length < 2) return;
      var last = dates.pop();
      if (last <= recentDate) return;
      var prevBest = Math.max.apply(null, dates.map(function (d) { return bestByDate[d]; }));
      if (!(prevBest > 0)) return;
      var ratio = bestByDate[last] / prevBest;
      if (ratio > 1.01) res.up++;
      else if (ratio >= 0.97) res.same++;
      else res.down++;
    });
    return res;
  }

  /* ---- Life OS muscle IDs -> 3D BodyParts3D groups ---- */
  var LIFEOS_TO_3D = {
    chest: 'chest',
    'upper-back': 'back',
    'lower-back': 'back',
    trapezius: 'back',
    deltoids: 'shoulders',
    biceps: 'biceps',
    triceps: 'triceps',
    forearm: 'forearms',
    abs: 'abs',
    obliques: 'abs',
    gluteal: 'glutes',
    quadriceps: 'quads',
    adductors: 'quads',
    hamstring: 'hamstrings',
    calves: 'calves',
    tibialis: 'calves'
  };
  function lifeOsToBody3dLevels(lifeOsMap) {
    var out = {};
    Object.keys(lifeOsMap || {}).forEach(function (k) {
      var v = Number(lifeOsMap[k]);
      var target = LIFEOS_TO_3D[k] || (['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'glutes', 'quads', 'hamstrings', 'calves'].indexOf(k) >= 0 ? k : null);
      if (!target || !(v > 0)) return;
      var lvl = v >= 0.75 ? 1 : v >= 0.35 ? 2 : 3;
      if (!out[target] || lvl < out[target]) out[target] = lvl;
    });
    return out;
  }

  /* ---- Mind: SM-2 spacing & Brain Mix scoring ---- */
  function sm2Next(prevStage, ok, todayStr) {
    var n = ok ? (Number(prevStage) || 0) + 1 : 0;
    var wait = ok ? SM2_STEPS[Math.min(SM2_STEPS.length - 1, n)] : 1;
    return { n: n, due: addDays(todayStr, wait) };
  }
  function brainScore(r) {
    if (!r) return 0;
    return Math.round(
      (100 * (clamp01((500 - r.rt) / 300) + clamp01((r.mem - 2) / 8) + clamp01((r.acc * 1000 / Math.max(1, r.ft) - 0.6) / 1.6))) / 3
    );
  }

  /* ---- Brain graph helpers ---- */
  function brHash(s) {
    var a = 5381;
    var b = 52711;
    var str = String(s || '');
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      a = (a * 33) ^ c;
      b = (b * 31) ^ c;
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  function brStrs(x, n) {
    if (!Array.isArray(x)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < x.length && out.length < n; i++) {
      var v = x[i];
      if (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) && !seen[v]) {
        seen[v] = true;
        out.push(v);
      }
    }
    return out;
  }
  function brClean(o) {
    if (!o || typeof o !== 'object') return null;
    var n = typeof o.n === 'string' ? o.n.slice(0, 120) : '';
    var at = Number(o.at) || 0;
    if (o.k === 'g') {
      return { k: 'g', n: n, c: /^#[0-9a-f]{6}$/i.test(o.c) ? o.c : BR_EXTRA_COLORS[0], at: at };
    }
    if (o.k !== 'p') return null;
    return {
      k: 'p',
      g: typeof o.g === 'string' ? o.g.slice(0, 64) : '',
      n: n,
      b: typeof o.b === 'string' ? o.b.slice(0, 50000) : '',
      l: brStrs(o.l, 60),
      ph: brStrs(o.ph, 40),
      made: Number(o.made) || at,
      at: at
    };
  }

  /* ---- Local CSV deposit importer with duplicate detection ---- */
  function splitCsvLine(line) {
    var out = [];
    var cur = '';
    var q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') { cur += '"'; i++; }
        else q = !q;
      } else if (ch === ',' && !q) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }
  function parseCsvDeposits(csvText, existingIncome) {
    var lines = String(csvText || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    if (lines.length < 2) return [];
    var head = splitCsvLine(lines[0]).map(function (h) { return h.toLowerCase(); });
    var iDate = head.findIndex(function (h) { return /date/.test(h); });
    var iDesc = head.findIndex(function (h) { return /desc|name|merchant|memo|narration/.test(h); });
    var iAmt = head.findIndex(function (h) { return /amount|amt|credit|deposit|value/.test(h); });
    if (iDate < 0 || iAmt < 0) return [];
    if (iDesc < 0) iDesc = iAmt === 1 ? 2 : 1;
    var existing = Array.isArray(existingIncome) ? existingIncome : [];
    var out = [];
    for (var i = 1; i < lines.length && out.length < 200; i++) {
      var cols = splitCsvLine(lines[i]);
      var rawDate = String(cols[iDate] || '').trim();
      var date = isDateStr(rawDate) ? rawDate : null;
      if (!date) {
        var md = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(rawDate);
        if (md) date = md[3] + '-' + md[1].padStart(2, '0') + '-' + md[2].padStart(2, '0');
      }
      var amt = cashOf(cols[iAmt]);
      if (!date || !isDateStr(date) || !(amt > 0)) continue;
      var desc = String(cols[iDesc] || 'Deposit').trim().slice(0, 90) || 'Deposit';
      var dup = existing.find(function (e) {
        return e && Math.abs((Number(e.amount) || 0) - amt) < 0.01 && Math.abs(diffDays(e.date, date)) <= 7;
      });
      out.push({
        id: 'csv-' + brHash(date + '|' + desc + '|' + amt),
        date: date,
        name: desc,
        amount: r2(amt),
        possibleDuplicate: dup ? (dup.name || 'Entry') : null
      });
    }
    return out;
  }

  return {
    NU: NU,
    SM2_STEPS: SM2_STEPS,
    BR_GROUP_IDS: BR_GROUP_IDS,
    BR_EXTRA_COLORS: BR_EXTRA_COLORS,
    esc: esc,
    cap: cap,
    r1: r1,
    r2: r2,
    nn: nn,
    addDays: addDays,
    diffDays: diffDays,
    isDateStr: isDateStr,
    convertWeight: convertWeight,
    convertDist: convertDist,
    convertWater: convertWater,
    fmtMoney: fmtMoney,
    cashOf: cashOf,
    rev: rev,
    restDayForLift: restDayForLift,
    openQuestsForDay: openQuestsForDay,
    isDayLocked: isDayLocked,
    walkStreaksAndShields: walkStreaksAndShields,
    xpOfDay: xpOfDay,
    levelFromXp: levelFromXp,
    cleanMicro: cleanMicro,
    labelIn: labelIn,
    labelOk: labelOk,
    micronutrientsTotal: micronutrientsTotal,
    cardioIn: cardioIn,
    gradeOf: gradeOf,
    parseCardioLine: parseCardioLine,
    savedMealMatch: savedMealMatch,
    recompPace: recompPace,
    strengthHolding: strengthHolding,
    lifeOsToBody3dLevels: lifeOsToBody3dLevels,
    sm2Next: sm2Next,
    brainScore: brainScore,
    brHash: brHash,
    brClean: brClean,
    parseCsvDeposits: parseCsvDeposits
  };
});
