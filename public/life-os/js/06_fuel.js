
/* Food and body weight, with no screen in them: the small list of typical foods, reading "chicken bowl 45g protein"
   or "weighed 182", cutting one sentence into its parts, and the streak of planned workouts. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'), require('./train.js'));
  else (root.WP = root.WP || {}).fuel = factory(root.WP.dates, root.WP.train);
})(typeof self !== 'undefined' ? self : this, function (D, T) {
  'use strict';
  /* Typical, rounded amounts. name, other words, one serving, calories, grams of protein, grams in it (when it can be weighed) */
  var FOODS = [
    ['Egg', 'eggs|boiled egg|boiled eggs|fried egg|fried eggs|scrambled eggs', '1 large', 70, 6, 50], ['Egg white', 'egg whites', '1 large', 17, 4, 33],
    ['Chicken breast', 'chicken|grilled chicken|chicken breasts', '100 g cooked', 165, 31, 100], ['Turkey breast', 'turkey', '100 g cooked', 145, 30, 100], ['Ground beef', 'beef|beef mince|mince', '100 g cooked', 215, 26, 100],
    ['Salmon', 'salmon fillet', '100 g cooked', 205, 22, 100], ['Tuna', 'canned tuna|tuna in water', '100 g drained', 115, 25, 100], ['Shrimp', 'prawns|prawn', '100 g cooked', 100, 24, 100], ['Tofu', 'firm tofu', '100 g', 145, 17, 100],
    ['Greek yogurt', 'greek yoghurt|nonfat greek yogurt', '170 g, nonfat', 100, 17, 170], ['Cottage cheese', '', '113 g, low fat', 90, 12, 113], ['Cheddar', 'cheese|cheddar cheese', '28 g', 115, 7, 28], ['Milk', 'glass of milk', '1 cup, 2%', 120, 8, 244],
    ['Protein powder', 'whey|scoop of whey|scoop of protein|protein scoop|scoop of protein powder|protein shake', '1 scoop, 30 g', 120, 24, 30],
    ['White rice', 'rice', '1 cup cooked', 205, 4, 158], ['Brown rice', '', '1 cup cooked', 220, 5, 195], ['Pasta', 'spaghetti|noodles', '1 cup cooked', 220, 8, 140], ['Oats', 'oatmeal|porridge', '40 g dry', 150, 5, 40],
    ['Bread', 'toast|slice of bread|slice of toast', '1 slice', 75, 3, 28], ['Bagel', 'bagels', '1 medium', 275, 11, 105], ['Potato', 'baked potato|potatoes', '1 medium, baked', 160, 4, 173], ['Sweet potato', 'sweet potatoes', '1 medium, baked', 105, 2, 114],
    ['Black beans', 'beans', 'half a cup cooked', 115, 8, 86], ['Lentils', '', 'half a cup cooked', 115, 9, 99], ['Banana', 'bananas', '1 medium', 105, 1, 118], ['Apple', 'apples', '1 medium', 95, 0, 182], ['Orange', 'oranges', '1 medium', 60, 1, 131],
    ['Blueberries', 'berries', '1 cup', 85, 1, 148], ['Avocado', 'half an avocado', 'half', 160, 2, 100], ['Broccoli', '', '1 cup cooked', 55, 4, 156],
    ['Almonds', 'nuts|handful of almonds', '28 g', 165, 6, 28], ['Peanut butter', '', '2 tablespoons', 190, 7, 32], ['Olive oil', '', '1 tablespoon', 120, 0, 14], ['Pizza', 'slice of pizza|cheese pizza', '1 slice, cheese', 285, 12, 107]
  ].map(function (x) { return { name: x[0], words: [x[0].toLowerCase()].concat(x[1] ? x[1].split('|') : []), per: x[2], cal: x[3], pro: x[4], g: x[5] }; });
  var LB = 2.2046226, MAXCAL = 20000, MAXPRO = 1000;
  var ATE = '(?:i\\s+)?(?:just\\s+)?(?:ate|had|eaten|drank)\\s+', MEAL = '(?:for\\s+)?(?:breakfast|lunch|dinner|snack)', HALF = { half: .5, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  function r1(n) { return Math.round(n * 10) / 10; }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function food(name) {
    var q = String(name).toLowerCase().replace(/\s+/g, ' ').trim(), i;
    for (i = 0; i < FOODS.length; i++) if (FOODS[i].words.indexOf(q) >= 0) return FOODS[i];
    return null;
  }
  function tidy(t) {
    return t.replace(/\s*[(),:;]+\s*/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:with|and|of|at|about|around|for|-|~)\s+/i, '').replace(/\s+(?:with|and|of|at|about|around|for|is|was|had|has|-|~|=)$/i, '').trim();
  }
  /* a food with its own numbers: "chicken bowl 45g protein", "600 cal burrito", "lunch 700 calories 40 g protein" */
  function typed(text) {
    var t = ' ' + text + ' ', cal = null, pro = null, said = false, name;
    t = t.replace(/(?:^|\s)(?:about\s+|around\s+|~\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:k?cals?|calories|calorie)\b/i, function (a, n) { cal = parseFloat(n.replace(/,/g, '')); return ' '; });
    t = t.replace(/(?:^|\s)(?:about\s+|around\s+|~\s*)?(\d+(?:\.\d+)?)\s*(?:g|gr|gram|grams)?\s*(?:of\s+)?protein\b(?!\s+(?:shakes?|bars?|powder|pancakes?|balls?|scoops?))/i, function (a, n) { pro = parseFloat(n); return ' '; });
    if (pro == null) t = t.replace(/\bprotein\s*:?\s*(\d+(?:\.\d+)?)\s*(?:g|grams?)?(?=\s|$)/i, function (a, n) { pro = parseFloat(n); return ' '; });
    if (pro == null) t = t.replace(/(protein\s+(?:shake|bar|powder|pancakes?|balls?)\b.*?)\s(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/i, function (a, b, n) { pro = parseFloat(n); return ' ' + b; });
    if (cal == null && pro == null && (name = /^\s*(\d+(?:\.\d+)?)\s*g(?:rams?)?\s+(?:of\s+)?(protein\s+(?:shake|bar|pancakes?|balls?))\s*$/i.exec(t))) { pro = parseFloat(name[1]); t = ' ' + name[2] + ' '; }
    if (cal == null && pro == null) return null;
    if ((cal != null && !(cal <= MAXCAL)) || (pro != null && !(pro <= MAXPRO))) return null;
    name = tidy(t); name = name.replace(new RegExp('^' + ATE, 'i'), function () { said = true; return ''; });
    name = tidy(name).replace(/^(?:a|an|my|the|some)\s+/i, '').replace(new RegExp('\\s+' + MEAL + '$', 'i'), function (a) { return /\bfor\b/i.test(a) ? '' : a; });
    /* a plan with a number in it is not a meal: "eat 150 g protein every day", "protein target 160 g" */
    if (/\b(?:every|daily|a day|per day|goal|target|tomorrow|tonight|buy|cook|plan|prep|track|eat|burn|burned|burnt|at \d)\b/i.test(name)) return null;
    return { kind: 'food', name: name ? cap(name).slice(0, 120) : 'Food', cal: cal == null ? null : Math.round(cal), pro: pro == null ? null : r1(pro) };
  }
  /* a food from the small list: "2 eggs", "had a banana", "150 g chicken breast". Never without an amount or "had". */
  function listed(text) {
    var t = text.trim().replace(/[.!]+$/, ''), said = false, n = null, g = null, m, f, k;
    t = t.replace(new RegExp('^' + ATE, 'i'), function () { said = true; return ''; }).replace(new RegExp('\\s+for\\s+(?:breakfast|lunch|dinner|(?:a\\s+)?snack)$', 'i'), function () { said = true; return ''; });
    if ((m = /^(\d+(?:\.\d+)?)\s*(g|gr|grams?|kg|oz|ounces?|lbs?)\s+(?:of\s+)?(.+)$/i.exec(t))) { g = parseFloat(m[1]) * (/^kg/i.test(m[2]) ? 1000 : /^(?:oz|ou)/i.test(m[2]) ? 28.35 : /^lb/i.test(m[2]) ? 453.6 : 1); t = m[3]; }
    else if ((m = /^(\d+(?:\.\d+)?|half|one|an|a|two|three|four|five|six)\s*x?\s+(?:(?:an?|cups?|slices?|scoops?|servings?|pieces?)\s+(?:of\s+)?)?(.+)$/i.exec(t))) { k = food(t); if (!k) { n = HALF[m[1].toLowerCase()] || parseFloat(m[1]); t = m[2]; if (/^an?$/i.test(m[1]) && !said) n = null; } }
    f = food(t); if (!f || (n == null && g == null && !said)) return null;
    /* "half an avocado" is already what one serving is */
    k = g != null ? g / f.g : (n == null ? 1 : n) * (f.name === 'Avocado' && n != null && !/half/i.test(text) ? 2 : f.name === 'Avocado' && n === .5 ? 2 : 1);
    if (!(k > 0) || k > 40) return null;
    return { kind: 'food', name: g != null ? Math.round(g) + ' g ' + f.name.toLowerCase() : k === 1 && (n == null || n === 1) ? f.name : f.name + (f.name === 'Avocado' ? '' : ' \u00d7 ' + r1(n == null ? 1 : n)), cal: Math.round(f.cal * k), pro: r1(f.pro * k), list: 1, per: f.per };
  }
  function readFood(text) {
    var t = String(text).trim(), m; if (!t || t.length > 200) return null;
    m = typed(t) || listed(t); if (m) return m;
    /* eaten, but nobody said how much: kept with no numbers at all */
    if ((m = /^(?:i\s+)?(?:just\s+)?(?:ate|eaten)\s+(?:an?\s+|my\s+|the\s+|some\s+)?([^\d]{2,80})$/i.exec(t)) && !/\s(?:tomorrow|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?)[.!]*$/i.test(t)) return { kind: 'food', name: cap(tidy(m[1])), cal: null, pro: null };
    return null;
  }
  /* "weighed 182", "weight 82.5 kg", "body weight 181 lb this morning" */
  function readWeight(text, unit) {
    var m = /^(?:i\s+|my\s+)?(?:weigh(?:ed)?(?:\s+in)?(?:\s+at)?|body\s?weight|weight|scale(?:\s+says)?)\s*(?:is|was|today|:|=)?\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(lbs?|pounds?|kgs?|kilos?)?(?:\s+(?:today|this morning|now))?\s*[.!]?$/i.exec(String(text).trim()), w, u;
    if (!m) return null; w = parseFloat(m[1].replace(',', '.')); u = !m[2] ? unit : /^k/i.test(m[2]) ? 'kg' : 'lb';
    return w >= (u === 'kg' ? 20 : 45) && w <= (u === 'kg' ? 400 : 900) ? { kind: 'scale', w: w, u: u } : null;
  }
  /* "legs tomorrow 6am": a day of training, not a note. Needs a day or a time after the name. */
  var DAYS = [['Push day', 'push|push day|chest day|chest'], ['Pull day', 'pull|pull day|back day|back'], ['Leg day', 'legs|leg day|leg|lower body|lower'], ['Full body', 'full body|full body day|full-body'], ['Run', 'run|easy run|long run|running']];
  function dayName(title, plans) {
    var q = String(title).toLowerCase().replace(/\s+(?:workout|session|training)$/, '').replace(/\s+/g, ' ').trim(), i, hit = null;
    (plans || []).forEach(function (p) { var n = p.name.toLowerCase(); if (!hit && (n === q || n.replace(/\s+day$/, '') === q.replace(/s$/, '').replace(/\s+day$/, '') || n.replace(/\s+day$/, '') === q)) hit = { id: p.id, name: p.name }; });
    if (hit) return hit;
    if (/^(?:easy |long |tempo )?run\s+\d+(?:\.\d+)?\s*(?:k|km|mi|miles?|min|minutes?)$/.test(q)) q = 'run';
    for (i = 0; i < DAYS.length; i++) if (DAYS[i][1].split('|').indexOf(q) >= 0) { q = DAYS[i][0]; (plans || []).forEach(function (p) { if (p.name.toLowerCase() === q.toLowerCase()) hit = { id: p.id, name: p.name }; }); return hit || { id: null, name: q }; }
    return null;
  }

  /* ---- one sentence with several kinds of things in it ----
     Cut only where both sides stand on their own. claim(piece) says what a piece is, or null. Neighbours nobody claims stay together, word for word. */
  function cut(text, claim) {
    var out = [], bits = [], hard = /\s*(?:[;\n]+|,(?!\d{3}\b)|\.(?=\s+[A-Za-z]))\s*/g, at = 0, m, t = String(text);
    while ((m = hard.exec(t))) { bits.push([t.slice(at, m.index), m[0]]); at = m.index + m[0].length; }
    bits.push([t.slice(at), '']);
    /* "bench 185 x 8, 8, 6": bare numbers belong to what is before them */
    bits = bits.reduce(function (l, b) { var p = l[l.length - 1]; if (p && (/^\s*\d{1,3}(?:\s*reps?)?\s*$/.test(b[0]) && /\d\s*$/.test(p[0]) || /^\s*\d{2,5}\s+pages\s*$/i.test(b[0]) && /\b(?:started|want to read|like to read)\b/i.test(p[0]))) { p[0] += p[1] + b[0]; p[1] = b[1]; } else l.push(b); return l; }, []);
    function put(raw, sep) {
      var c, parts, got; if (!raw.trim()) return;
      parts = raw.split(/\s+(?:and then|and|then|plus|&)\s+/i);
      if (parts.length > 1) {
        got = parts.map(claim);
        if (got.every(Boolean)) { got.forEach(function (g) { out.push({ got: g, text: parts[got.indexOf(g)] }); }); return; }
        /* the food swallowed something else: "ran 5k and chicken bowl 45g protein" is caught above, "call Sam and ate a banana" here */
        if (!claim(raw) && got.some(Boolean)) { parts.forEach(function (p, i) { if (got[i]) out.push({ got: got[i], text: p }); else plain(p, i < parts.length - 1 ? ' and ' : sep); }); return; }
      }
      c = claim(raw); if (c) out.push({ got: c, text: raw }); else plain(raw, sep);
    }
    function plain(raw, sep) { var l = out[out.length - 1]; if (l && !l.got) { l.text += l.sep + raw; l.sep = sep; } else out.push({ text: raw, sep: sep }); }
    bits.forEach(function (b) { put(b[0], b[1]); });
    return out;
  }

  /* ---- adding up ---- */
  function total(list) { var o = { cal: 0, pro: 0, calN: 0, proN: 0, n: (list || []).length }; (list || []).forEach(function (f) { if (f.cal != null) { o.cal += f.cal; o.calN++; } if (f.pro != null) { o.pro += f.pro; o.proN++; } }); o.pro = r1(o.pro); return o; }
  function weightIn(x, unit) { return !x ? null : x.u === unit ? x.w : r1(unit === 'lb' ? x.w * LB : x.w / LB); }
  /* Workouts in a row without missing a planned one. Rest days and empty days do not break it, a workout left halfway neither counts nor breaks it, and today only counts once it is finished. */
  function streak(w, today) {
    var n = 0, d = today, i, s, p, first = w.sessions.reduce(function (m, x) { return x.sets.length && (!m || x.date < m) ? x.date : m; }, null); if (!first) return 0;
    for (i = 0; i < 3700 && d >= first; i++, d = D.addDays(d, -1)) {
      s = T.sessionOn(w, d); p = T.planOn(w, d);
      if (T.isDone(s)) n++; else if (d !== today && p && p !== 'rest' && !(s && s.sets.length)) break;
    }
    return n;
  }
  /* the best set of one exercise in each workout, oldest first: what the line on Progress is drawn from */
  function line(w, id, unit) {
    var e = T.ex(w, id);
    return w.sessions.filter(function (s) { return s.sets.some(function (x) { return x.ex === id; }); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (s) {
      var x = T.top(s.sets.filter(function (y) { return y.ex === id; })); return { date: s.date, set: x, v: e.kind === 'strength' ? T.weightIn(x, unit) : e.kind === 'hold' ? x.sec : x.r };
    }).filter(function (p) { return p.v > 0; });
  }
  function runs(w, dist) {
    var out = []; w.sessions.forEach(function (s) { s.sets.forEach(function (x) { if (x.ex !== 'run' || !x.d) return; var d = T.distIn(x, dist); out.push({ date: s.date, at: x.at || 0, id: x.id, set: x, d: d, sec: x.sec || null, pace: x.sec ? x.sec / d : null }); }); });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at; });
  }
  /* the lift trained most often, so the homepage has a line to show without being told */
  function main(w) { var c = {}, best = null; w.sessions.forEach(function (s) { var seen = {}; s.sets.forEach(function (x) { if (T.ex(w, x.ex).kind === 'strength' && x.w && !seen[x.ex]) { seen[x.ex] = 1; c[x.ex] = (c[x.ex] || 0) + 1; if (!best || c[x.ex] > c[best]) best = x.ex; } }); }); return best; }

  /* ---- anything loaded from storage or a backup, made safe ---- */
  function cleanFood(list, uid) {
    var out = (Array.isArray(list) ? list : []).filter(function (f) { return f && typeof f.name === 'string' && f.name.trim(); }).slice(0, 200).map(function (f) {
      var o = { id: String(f.id || uid()), name: f.name.slice(0, 120), cal: f.cal >= 0 && f.cal <= MAXCAL && f.cal !== null ? Math.round(f.cal) : null, pro: f.pro >= 0 && f.pro <= MAXPRO && f.pro !== null ? r1(f.pro) : null }; if (f.list) o.list = 1; return o;
    });
    return out.length ? out : null;
  }
  function cleanScale(x) { return x && x.w > 0 && x.w <= 900 ? { w: r1(+x.w), u: x.u === 'kg' ? 'kg' : 'lb' } : null; }
  return { FOODS: FOODS, food: food, readFood: readFood, readWeight: readWeight, dayName: dayName, cut: cut, total: total, weightIn: weightIn, streak: streak, line: line, runs: runs, main: main, cleanFood: cleanFood, cleanScale: cleanScale };
});

