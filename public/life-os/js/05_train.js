
/* The rules of Workout, with no screen in them: the exercises, reading "bench 190 x 5", last time, bests,
   the week and which muscles light up. Everything is worked out from the sets that were logged. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'), require('./mend.js'));
  else (root.WP = root.WP || {}).train = factory(root.WP.dates, root.WP.mend);
})(typeof self !== 'undefined' ? self : this, function (D, M) {
  'use strict';
  var LB = 2.2046226, MI = 1.609344;
  var MUSCLES = { chest: 'chest', deltoids: 'shoulders', triceps: 'triceps', biceps: 'biceps', forearm: 'forearms', 'upper-back': 'upper back', 'lower-back': 'lower back', abs: 'abs', gluteal: 'glutes', quadriceps: 'front of legs', hamstring: 'back of legs', calves: 'calves', obliques: 'sides', trapezius: 'neck and upper back', adductors: 'inner legs', tibialis: 'shins' };
  var TWELVE = ['chest', 'deltoids', 'triceps', 'biceps', 'forearm', 'upper-back', 'lower-back', 'abs', 'gluteal', 'quadriceps', 'hamstring', 'calves'], BACK = ['upper-back', 'lower-back', 'gluteal', 'hamstring', 'trapezius', 'triceps'];
  /* id, name, other words for it, kind (strength, body: own weight, hold: seconds, cardio), main, helpers */
  var LIB = [
    ['bench', 'Bench press', 'bench|flat bench|chest press|barbell bench press|barbell bench|flat bench press', 'strength', 'chest', 'deltoids triceps'], ['incline', 'Incline dumbbell press', 'incline|incline press|incline bench|incline bench press', 'strength', 'chest', 'deltoids triceps'],
    ['pushup', 'Push up', 'push ups|pushup|pushups|press up|press ups', 'body', 'chest', 'deltoids triceps'], ['dip', 'Dip', 'dips', 'body', 'chest', 'deltoids triceps'], ['fly', 'Chest fly', 'fly|flys|flies|flyes|cable fly', 'strength', 'chest', 'deltoids'],
    ['ohp', 'Overhead press', 'overhead|ohp|shoulder press|military press|press', 'strength', 'deltoids', 'triceps'], ['lateral', 'Lateral raise', 'lateral raises|lat raise|lat raises|side raise|side raises|laterals', 'strength', 'deltoids', ''],
    ['pushdown', 'Triceps pushdown', 'pushdown|pushdowns|tricep pushdown|triceps|triceps extension|tricep extension', 'strength', 'triceps', ''],
    ['row', 'Barbell row', 'row|rows|bent over row|cable row|dumbbell row|seated row', 'strength', 'upper-back', 'biceps trapezius forearm'], ['pullup', 'Pull up', 'pull ups|pullup|pullups|chin up|chin ups|chinup|chinups', 'body', 'upper-back', 'biceps trapezius forearm'],
    ['pulldown', 'Lat pulldown', 'pulldown|pulldowns|lat pulldowns|pull down', 'strength', 'upper-back', 'biceps trapezius forearm'], ['curl', 'Biceps curl', 'curl|curls|bicep curl|bicep curls|dumbbell curl|dumbbell curls|hammer curl|barbell curl', 'strength', 'biceps', 'forearm'],
    ['squat', 'Squat', 'squats|back squat|front squat|barbell squat|barbell back squat', 'strength', 'quadriceps', 'gluteal adductors hamstring'], ['legpress', 'Leg press', 'leg presses', 'strength', 'quadriceps', 'gluteal adductors hamstring'], ['lunge', 'Lunge', 'lunges|split squat|split squats', 'strength', 'quadriceps', 'gluteal adductors hamstring'],
    ['deadlift', 'Deadlift', 'deadlifts|dead lift|rdl|romanian deadlift', 'strength', 'hamstring gluteal lower-back', 'trapezius forearm'], ['legcurl', 'Leg curl', 'leg curls|hamstring curl', 'strength', 'hamstring', ''], ['legext', 'Leg extension', 'leg extensions', 'strength', 'quadriceps', ''],
    ['hip', 'Hip thrust', 'hip thrusts|glute bridge|bridge', 'strength', 'gluteal', 'hamstring'], ['calf', 'Calf raise', 'calf raises|calves', 'strength', 'calves', ''], ['plank', 'Plank', 'planks', 'hold', 'abs', 'obliques'], ['crunch', 'Crunch', 'crunches|sit up|sit ups|situps', 'body', 'abs', 'obliques'],
    ['run', 'Run', 'ran|running|jog|jogged|treadmill|easy run|long run', 'cardio', 'quadriceps calves', 'hamstring tibialis gluteal'], ['bike', 'Bike', 'biked|cycle|cycled|cycling|ride|rode|spin', 'cardio', 'quadriceps', 'calves gluteal'],
    ['walk', 'Walk', 'walked|walking|hike|hiked', 'cardio', 'calves', 'quadriceps tibialis'], ['swim', 'Swim', 'swam|swimming', 'cardio', 'upper-back deltoids', 'triceps abs'], ['erg', 'Rowing machine', 'rowing|rower|erg|rowed', 'cardio', 'upper-back quadriceps', 'biceps hamstring gluteal']
  ].map(function (x) { return { id: x[0], name: x[1], words: x[2].split('|').concat(x[1].toLowerCase()), kind: x[3], main: x[4].split(' '), helpers: x[5] ? x[5].split(' ') : [] }; });
  var READY = [['Push day', [['bench', 4], ['ohp', 3], ['incline', 3], ['lateral', 2], ['pushdown', 2]]], ['Pull day', [['pullup', 3], ['row', 4], ['pulldown', 3], ['curl', 3]]], ['Leg day', [['squat', 4], ['legpress', 3], ['legcurl', 3], ['calf', 3], ['plank', 2]]], ['Full body', [['squat', 3], ['bench', 3], ['row', 3], ['ohp', 2], ['plank', 2]]], ['Run', [['run', 1]]]]
    .map(function (x) { return { name: x[0], items: x[1].map(function (y) { return { ex: y[0], sets: y[1] }; }) }; });

  function byId(l, id) { for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function blank() { return { exercises: [], plans: [], week: {}, dates: {}, sessions: [], rests: {}, timer: null }; }
  function ex(w, id) { return byId(w.exercises, id) || byId(LIB, id) || { id: id, name: 'Exercise', kind: 'strength', main: [], helpers: [], words: [] }; }
  function all(w) { var own = {}; w.exercises.forEach(function (x) { own[x.id] = 1; }); return w.exercises.concat(LIB.filter(function (x) { return !own[x.id]; })); }

  /* ---- which exercise is meant ---- */
  function norm(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]+/g, ' ').trim(); }
  function find(w, name) {
    var q = norm(name), list = all(w), hit = null, i, one = q.replace(/s$/, ''); if (!q) return null;
    function words(x) { return [norm(x.name)].concat(x.words || (byId(LIB, x.id) || {}).words || []); }
    for (i = 0; i < list.length; i++) if (words(list[i]).some(function (n) { return n === q || n.replace(/s$/, '') === one; })) return list[i];
    if (q.length >= 4) list.forEach(function (x) { if (!hit && norm(x.name).indexOf(q) === 0) hit = x; });
    return hit;
  }

  /* a name with a slip in it: "benhc", "dumbell curl". Null when two exercises are as close as each other. */
  function near(w, name) {
    var q = norm(name).replace(/\bdb\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell'), hit = null, best = 9, tie = false, x = find(w, q); if (x) return x;
    all(w).forEach(function (x) {
      var n = 9; [norm(x.name)].concat(x.words || (byId(LIB, x.id) || {}).words || []).forEach(function (k) { if (Math.abs(k.length - q.length) <= 2 && k.length >= 4) n = Math.min(n, M.slip(q, k)); });
      if (n > (q.length < 4 ? 0 : q.length < 7 ? 1 : 2) || n > best) return; tie = n === best && hit !== null; hit = x; best = n;
    });
    return tie ? null : hit;
  }
  /* an exercise whose name is inside what was typed: "heavy bench" */
  function inside(w, name) {
    var q = ' ' + norm(name) + ' ', hit = null, len = 0;
    all(w).forEach(function (x) { [norm(x.name)].concat(x.words || (byId(LIB, x.id) || {}).words || []).forEach(function (k) { if (k.length > len && k.length >= 3 && q.indexOf(' ' + k + ' ') >= 0) { hit = x; len = k.length; } }); });
    return hit;
  }

  /* ---- reading what was typed ---- */
  var N = '(\\d+(?:[.,]\\d+)?)', WU = '(?:\\s*(lbs?|pounds?|kgs?|kilos?|#))?';
  function f(x) { return parseFloat(String(x).replace(',', '.')); }
  function wunit(u, d) { return !u ? d : /^k/i.test(u) ? 'kg' : 'lb'; }
  function seconds(t) {
    var m = /(\d+):(\d\d):(\d\d)/.exec(t); if (m) return [+m[1] * 3600 + (+m[2]) * 60 + (+m[3]), m[0]];
    if ((m = /(\d+):(\d\d)/.exec(t))) return [+m[1] * 60 + (+m[2]), m[0]];
    if ((m = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b(?:\s*(\d+)\s*(?:m|min|mins|minutes?)?\b)?/i.exec(t))) return [Math.round(f(m[1]) * 3600) + (+m[2] || 0) * 60, m[0]];
    if ((m = /(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b(?:\s*(\d+)\s*(?:s|sec|secs|seconds?)?\b)?/i.exec(t))) return [Math.round(f(m[1]) * 60) + (+m[2] || 0), m[0]];
    if ((m = /(\d+)\s*(?:s|sec|secs|seconds?)\b/i.exec(t))) return [+m[1], m[0]];
    return null;
  }
  /* one line can hold several sets: "squat 225 x 5 and curl 30 x 12". An "and" inside a name ("clean and jerk") stays. */
  function split(text) {
    var out = [];
    String(text).split(/\s*(?:[;\n]|,(?!\s*\d)|,(?=\s*\d+(?:\.\d+)?\s*(?:lbs?|kgs?|pounds?|kilos?)?\s*(?:x|\u00d7|\*|for)\s*\d)|\s+then\s+)\s*/i).forEach(function (part) {
      var cur = '';
      part.split(/(\s+(?:and|&|plus|\+)\s+)/i).forEach(function (x, i, l) {
        if (i % 2) return;
        if (i && !(/\d/.test(cur) && (/^[a-z][^\d]*\d/i.test(x) || /^\d+(?:\.\d+)?\s*(?:[a-z]+\s*)?(?:x|\u00d7|\*|for)\s*\d/i.test(x) || /^(?:clean|snatch)\b/i.test(x)))) { cur += l[i - 1] + x; return; }
        if (cur) out.push(cur); cur = x;
      });
      out.push(cur);
    });
    /* nothing between them at all: "squat 225 x 5 curl 30 x 12" */
    return out.reduce(function (l, x) {
      return l.concat(x.replace(/([a-z][^;]*?\d\s*(?:x|\u00d7|\*|for)\s*\d{1,3}(?:\s*reps?)?)\s+(?=(?!(?:x|for|reps?|sets?|at|with|lbs?|kgs?|pounds?|kilos?|mins?|secs?|minutes?|seconds?)\b)[a-z][a-z' -]*\d)/gi, '$1;').split(';'));
    }, []).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  /* o: { w (the saved workout data), open (id of the open exercise), unit: lb|kg, dist: km|mi, names: { typed name: 'new' or an exercise id } } */
  function read(text, o) {
    var out = [], prev = null;
    split(text).forEach(function (raw) {
      var t = ' ' + raw.replace(/[\u00d7*]/g, 'x').replace(/^\s*(?:and\s+)?(?:i\s+)?(?:did|do|done|just did)\s+/i, '').trim() + ' ', times = 1, name, e, m, sets = [], n, i, more, sec, dist, tail, a, b, r = { text: raw };
      t = t.replace(/^\s*(\d{1,2})\s*sets?\s+(?:of\s+)?(?=[a-z])/i, function (x, k) { times = Math.min(20, +k) || 1; return ' '; });
      t = t.replace(/^\s*(\d+\s*x\s*\d+)\s+(?:of\s+)?([a-z][a-z -]*[a-z])(\s+(?:at\s+|@\s*)?\d.*)?$/i, function (a, n1, nm, rest) { return / (km|k|mi)$/i.test(' ' + nm) ? a : ' ' + nm + ' ' + n1 + ' ' + (rest || ''); }) + ' ';
      function lead(at) { return t.slice(0, at).replace(/\b(?:at|for|with|of|a|the|x|sets?)\b\s*$/i, '').replace(/[:,-]+\s*$/, '').trim(); }
      function who(nm) {
        var x, was; if (!nm) return prev || (o.open ? ex(o.w, o.open) : null);
        was = (o.names || {})[norm(nm)]; if (was && was !== 'new') return ex(o.w, was);
        if ((x = find(o.w, nm))) return x;
        if (!was && (x = near(o.w, nm))) { r.typed = nm; return x; }
        r.typed = null; r.like = inside(o.w, nm); r.agreed = !!was;
        return { id: null, name: nm.charAt(0).toUpperCase() + nm.slice(1, 60), kind: null, main: [], helpers: [] };
      }
      function put(w, u, reps) { sets.push({ w: w, u: wunit(u, o.unit), r: reps }); }
      function several(rest, nm) {
        var l = [], k = 0, x, e, a, b, j, AFTER = '(?:\\s*reps?)?(?=[\\s,]|$)';
        while (rest) {
          if ((x = new RegExp('^' + N + WU + '\\s+(\\d{1,2})\\s*x\\s*(\\d{1,3})' + AFTER, 'i').exec(rest)) && (x[2] || f(x[1]) >= 10) && +x[3] && +x[3] <= 20) { for (j = 0; j < +x[3]; j++) l.push({ w: f(x[1]), u: wunit(x[2], o.unit), r: +x[4] }); k += 2; }
          else if ((x = new RegExp('^(\\d{1,2})\\s*x\\s*(\\d{1,3})(?:\\s*reps?)?(?:\\s*(?:@|at)\\s*|\\s+)' + N + WU + '(?=[\\s,]|$)(?!\\s*x|\\s+\\d{1,2}\\s*x\\s*\\d)', 'i').exec(rest)) && +x[1] && +x[1] <= 10) { for (j = 0; j < +x[1]; j++) l.push({ w: f(x[3]), u: wunit(x[4], o.unit), r: +x[2] }); k++; }
          else if ((x = new RegExp('^' + N + WU + '\\s*x\\s*(\\d{1,3})' + AFTER, 'i').exec(rest))) {
            e = e || who(nm); a = f(x[1]); b = +x[3]; k++;
            if (!x[2] && a % 1 === 0 && e && e.kind !== 'body' && a <= 6 && b >= 60) l.push({ w: b, u: o.unit, r: a });
            else if (!x[2] && a % 1 === 0 && a <= (e && e.kind === 'body' ? 12 : 6)) for (j = 0; j < a; j++) l.push({ r: b });
            else l.push({ w: a, u: wunit(x[2], o.unit), r: b });
          } else return null;
          rest = rest.slice(x[0].length).replace(/^[\s,]+/, '');
        }
        return k > 1 && l.length ? l : null;
      }
      function no(why) { r.kind = 'unclear'; r.why = why; out.push(r); }
      function junk(x) { return !!x && !x.id && (/\d/.test(x.name) || !/[a-z\u00c0-\uffff]{2}/i.test(x.name)); }
      /* distance and time */
      m = new RegExp('(?:^|\\s)' + N + '\\s*(km|kms|k|kilometers?|kilometres?|mi|miles?)\\b', 'i').exec(t);
      if (m) dist = { d: f(m[1]), du: /^k/i.test(m[2]) ? 'km' : 'mi', at: m.index };
      sec = seconds(t);
      /* "ran 5k in 26": beside a distance a bare number is minutes, as long as it is a speed a person can go */
      if (dist && !sec && (m = /\bin\s+(\d{1,3})(?:([.,])(\d{1,2}))?(?=\s*(?:(?:today|this morning|just now)\s*)?$)/i.exec(t))) {
        n = +m[1] * 60 + (m[3] ? (m[3].length === 2 && +m[3] < 60 ? +m[3] : Math.round(f('0.' + m[3]) * 60)) : 0); a = n / (dist.d * (dist.du === 'mi' ? MI : 1));
        if (a >= 60 && a <= 2400) sec = [n, m[0]];
      }
      e = who(lead(Math.min(dist ? dist.at : 1e9, sec ? t.indexOf(sec[1]) : 1e9, (/\d/.exec(t) || { index: t.length }).index)));
      /* "50s x 10": a pair of 50s, not seconds */
      if (e && e.kind !== 'hold' && e.kind !== 'cardio' && !dist && /\d'?s\b/i.test(t) && /\d\s*x\s*\d|\d'?s\s+for\s+\d/i.test(t.replace(/(\d)'?s\b/gi, '$1'))) { t = t.replace(/(\d)'?s\b/gi, '$1'); sec = null; }
      if ((dist && e && (e.kind === 'cardio' || (!e.id && dist))) || (sec && e && (e.kind === 'cardio' || e.kind === 'hold')) || (sec && e && !e.id && !/\bx\b|\dx\d/i.test(t))) {
        if (junk(e)) { no(); return; }
        if (!e.id) e.kind = dist ? 'cardio' : 'hold';
        n = {}; if (dist) { n.d = dist.d; n.du = dist.du; } if (sec) n.sec = sec[0];
        m = /(\d+)\s*x\s*\d/i.exec(t); more = e.kind === 'hold' && m && +m[1] <= 20 ? +m[1] : e.kind === 'hold' ? times : 1;
        for (i = 0; i < more; i++) sets.push(JSON.parse(JSON.stringify(n)));
        r.kind = 'sets'; r.ex = e; r.sets = sets; r.isNew = !e.id && !r.agreed; prev = e; out.push(r); return;
      }
      if (e && e.kind === 'cardio') {   /* "run 5": the number is a distance */
        m = new RegExp('(?:^|\\s)' + N + '\\s*$').exec(t.trimEnd()); if (m) { r.kind = 'sets'; r.ex = e; r.sets = [{ d: f(m[1]), du: o.dist }]; prev = e; out.push(r); return; }
      }
      /* several sets in a row, or sets x reps after the weight: "bench 135x8 135x8 145x6", "squat 225 5x5", "squat 225 3x5, 245 1x3" */
      if ((m = /\d/.exec(t)) && (n = several(t.slice(m.index).trim(), name = lead(m.index)))) sets = n;
      /* weight and reps */
      tail = t.trimEnd().replace(/\s+(\d{1,2})\s*sets?$/i, function (x, k) { times = Math.min(20, +k) || 1; return ''; });
      if (sets.length) { times = 1; }
      else if ((m = new RegExp('(?:^|\\s)(\\d{1,2})\\s*(?:x|sets?\\s+(?:of\\s+)?)\\s*(\\d{1,3})(?:\\s*reps?)?(?:\\s*(?:@|at|with|x)\\s*|\\s+)' + N + WU + '\\s*$', 'i').exec(tail)) && (+m[1] <= 10 || m[4])) { name = lead(m.index); for (i = 0; i < +m[1]; i++) put(f(m[3]), m[4], +m[2]); }
      else if ((m = new RegExp('(?:^|\\s)@?' + N + WU + '\\s*(?:x|for)\\s*(\\d{1,4})' + WU + '\\s*(?:reps?)?(?:\\s*(?:x|for)\\s*(\\d{1,2})\\s*(?:sets?)?)?((?:\\s*,\\s*\\d{1,3})*)\\s*$', 'i').exec(tail))) {
        name = lead(m.index); e = who(name); a = f(m[1]); b = +m[3];
        /* the reps came first: "bench 5 x 190" */
        if (!m[2] && !m[5] && !m[6] && a % 1 === 0 && (m[4] || (e && e.kind !== 'body' && ((a <= 6 && b >= 60) || (a > 6 && a <= 20 && b > 30))))) put(b, m[4], a);
        else if (!m[2] && !m[5] && a <= (e && e.kind === 'body' ? 12 : 6) && a % 1 === 0) { for (i = 0; i < a; i++) sets.push({ r: b }); }
        else { for (i = 0; i < Math.min(20, +m[5] || 1); i++) put(a, m[2], b); (m[6].match(/\d+/g) || []).forEach(function (k) { put(a, m[2], +k); }); }
      } else if ((m = new RegExp('(?:^|\\s)@?' + N + WU + '((?:(?:\\s*,\\s*|\\s+)\\d{1,3})+)\\s*(?:reps?)?\\s*$', 'i').exec(tail)) && (name = lead(m.index), e = who(name)) && (m[2] || (e.kind !== 'body' && e.kind !== 'hold'))) {
        /* no x at all: "bench 190 5", "bench 190 5 5 4" */
        n = m[3].match(/\d+/g).map(Number); a = f(m[1]);
        if (n.length === 1 && !m[2] && a <= 20 && n[0] > 30) put(n[0], null, a); else n.forEach(function (k) { put(a, m[2], k); });
      } else if ((m = /(?:^|\s)(\d{1,4})((?:(?:\s*,\s*|\s+)\d{1,3})*)\s*(reps?)?\s*$/i.exec(tail))) {
        name = lead(m.index); e = who(name);
        if (e && e.kind === 'strength' && !m[3]) { r.ex = e; no(+m[1] > 30 ? 'reps' : 'weight'); return; }
        if (e && e.kind !== 'cardio') [m[1]].concat(m[2].match(/\d+/g) || []).forEach(function (k) { sets.push(e.kind === 'hold' ? { sec: +k } : { r: +k }); });
      } else if ((m = new RegExp('(?:^|\\s)' + N + WU + '\\s*$', 'i').exec(tail)) && (e = who(lead(m.index))) && !junk(e)) { r.ex = e; no('reps'); return; }
      if (sets.length === 1 && times > 1) for (i = 1; i < times; i++) sets.push(JSON.parse(JSON.stringify(sets[0])));
      e = sets.length ? who(name) : null;
      if (!e || junk(e) || sets.length > 20 || sets.some(function (s) { return s.r > 500 || s.w > 2000 || s.r === 0; })) { no(); return; }
      if (!e.kind) e.kind = sets[0].w == null ? 'body' : 'strength';
      r.kind = 'sets'; r.ex = e; r.sets = sets; r.isNew = !e.id && !r.agreed; prev = e; out.push(r);
    });
    return out;
  }

  /* the sentence box: only what is plainly a set of a known exercise is taken as one ("bench 190 x 5", "run 5 km 24:10", "ran 3 miles").
     Anything else stays a plan. Null when it is not a workout. */
  function logged(text, o) {
    var l = read(text, { w: o.w, open: null, unit: o.unit, dist: o.dist, names: {} }); if (!l.length) return null;
    return l.every(function (r) {
      var t = r.text, s = r.sets && r.sets[0], pace; if (r.kind !== 'sets' || !r.ex.id || r.isNew) return false;
      if (r.ex.kind !== 'cardio') {
        if (/\d\s*(?:lbs?|pounds?|kgs?|kilos?|#|'?s\b)?\s*[x\u00d7*]\s*\d/i.test(t)) return true;
        /* "squat 225 for 5": only with a real weight and a name that is spelled right */
        return s.w >= 20 && /\d\s*(?:lbs?|pounds?|kgs?|kilos?|#|'?s\b)?\s+for\s+\d{1,3}(?:\s*reps?)?(?:\s*,\s*\d{1,3})*\s*$/i.test(t) && (!r.typed || !!find(o.w, norm(r.typed).replace(/\bdb\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell')));
      }
      if (/\b(?:at|am|pm|on|by|to|every|weekend|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?)\b/i.test(t.replace(/\d(?=[ap]m)/gi, ' ')) || s.d == null) return false;
      pace = s.sec ? s.sec / km(s) : 0;
      return /^\s*(?:i\s+)?(?:did|ran|jogged|biked|cycled|rode|walked|hiked|swam|rowed)\b/i.test(t) || (/\d:\d\d\s*$/.test(t) && pace >= 60 && pace <= 1800 && (pace >= 150 || r.ex.id !== 'run'));
    }) ? l : null;
  }

  /* ---- showing amounts in the person's units. What is stored never changes. ---- */
  function num(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function weightIn(s, unit) { if (s.w == null) return null; if ((s.u || unit) === unit) return s.w; return Math.round((unit === 'lb' ? s.w * LB : s.w / LB) * 2) / 2; }
  function distIn(s, unit) { if (s.d == null) return null; if ((s.du || unit) === unit) return s.d; return Math.round((unit === 'mi' ? s.d / MI : s.d * MI) * 100) / 100; }
  function kg(s) { return s.w == null ? 0 : s.u === 'kg' ? s.w : s.w / LB; }
  function km(s) { return s.d == null ? 0 : s.du === 'mi' ? s.d * MI : s.d; }
  function time(sec) { var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = Math.round(sec) % 60; return h ? h + ':' + D.pad(m) + ':' + D.pad(s) : m + ':' + D.pad(s); }
  function setText(s, u, short) {
    if (s.d != null || (s.sec != null && s.r == null)) return [s.d != null ? num(distIn(s, u.dist)) + ' ' + u.dist : '', s.sec != null ? (s.d == null && s.sec < 100 ? s.sec + ' s' : time(s.sec)) : ''].filter(Boolean).join(short ? ' ' : ' in ');
    return s.w ? num(weightIn(s, u.unit)) + (short ? '' : ' ' + u.unit) + ' \u00d7 ' + s.r : s.r + (s.r === 1 ? ' rep' : ' reps');
  }

  /* ---- the plan ---- */
  /* a plan, 'rest', or null when nothing was chosen. One date wins over the week that repeats. */
  function planOn(w, date) { var v = date in w.dates ? w.dates[date] : w.week[D.dow(date)]; return !v ? null : v === 'rest' ? 'rest' : byId(w.plans, v); }
  function setsIn(items) { return items.reduce(function (n, i) { return n + i.sets; }, 0); }
  function sessionOn(w, date) { var l = w.sessions.filter(function (s) { return s.date === date; }); return l[l.length - 1] || null; }
  /* finished: every set that was planned is logged, or the person pressed Finish. The one rule every screen uses. */
  function isDone(s) { return !!s && s.sets.length > 0 && (!!s.done || !left(s)); }
  /* today's workout, made from the plan the first time something is logged or started */
  function ensure(w, date, uid, now, name) {
    var s = sessionOn(w, date), p; if (s && !s.done) return s; if (s) { s.done = false; return s; }
    p = planOn(w, date); if (p === 'rest') p = null;
    s = { id: uid(), date: date, plan: p ? p.id : null, name: p ? p.name : name || 'Workout', items: p ? p.items.map(function (i) { return { ex: i.ex, sets: i.sets }; }) : [], sets: [], done: false, at: now };
    w.sessions.push(s); return s;
  }
  function doneSets(s, id) { return s.sets.filter(function (x) { return x.ex === id; }); }
  /* log sets into a workout. Extra ones make the exercise longer. */
  function log(w, s, id, sets, uid, now) {
    var it = s.items.filter(function (i) { return i.ex === id; })[0], ids = [];
    if (!it) { it = { ex: id, sets: 0 }; s.items.push(it); }
    sets.forEach(function (x) { var y = { id: uid(), ex: id, at: now }, k; for (k in x) y[k] = x[k]; s.sets.push(y); ids.push(y.id); });
    it.sets = Math.max(it.sets, doneSets(s, id).length); return ids;
  }
  function left(s) { return s.items.reduce(function (n, i) { return n + Math.max(0, i.sets - doneSets(s, i.ex).length); }, 0); }

  /* ---- last time and bests ---- */
  function history(w, id, not) { return w.sessions.filter(function (s) { return s.id !== not && s.sets.some(function (x) { return x.ex === id; }); }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at; }); }
  /* the workout before the one on day d (or before today's, without a day) */
  function lastTime(w, id, not, d) { var h = history(w, id, not).filter(function (s) { return !d || s.date <= d; })[0]; return h ? doneSets(h, id) : []; }
  /* above 0 when a beats b */
  function beats(a, b) {
    if (a.d != null || b.d != null) return a.sec && b.sec && Math.abs(km(a) - km(b)) < 0.05 ? b.sec - a.sec : 0;
    if (a.r == null) return (a.sec || 0) - (b.sec || 0);
    return Math.abs(kg(a) - kg(b)) > 0.01 ? kg(a) - kg(b) : a.r - b.r;
  }
  function top(sets) { return sets.reduce(function (m, x) { return !m || beats(x, m) > 0 ? x : m; }, null); }
  /* one best for each exercise, and for cardio one for each distance. Newest first. */
  function bests(w) {
    var o = {};
    w.sessions.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (s) {
      s.sets.forEach(function (x) { var c = x.d != null, k; if (c && !x.sec) return; k = x.ex + (c ? '/' + Math.round(km(x) * 10) : ''); if (!o[k] || beats(x, o[k].set) > 0) o[k] = { ex: x.ex, set: x, date: s.date, cardio: c }; });
    });
    return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.set.at || 0) - (a.set.at || 0); });
  }
  function bestOf(w, id) { return bests(w).filter(function (b) { return b.ex === id; })[0] || null; }
  /* true when this set beat everything logged before it. The first one ever is not a record. */
  function isBest(w, setId) {
    var me = null, list = [], key;
    w.sessions.forEach(function (s) { s.sets.forEach(function (x) { if (x.id === setId) me = x; }); }); if (!me) return false; key = me.d != null ? Math.round(km(me) * 10) : null;
    w.sessions.forEach(function (s) { s.sets.forEach(function (x) { if (x !== me && x.ex === me.ex && (key == null ? x.d == null : x.d != null && Math.round(km(x) * 10) === key) && (x.at || 0) <= (me.at || 0)) list.push(x); }); });
    return !!list.length && list.every(function (x) { return beats(me, x) > 0; });
  }

  /* ---- the body ---- */
  function counts(w, sets) {
    var c = {}, whole = {};
    sets.forEach(function (x) { var e = ex(w, x.ex), n = e.kind === 'cardio' ? 3 : 1; e.main.forEach(function (m) { c[m] = (c[m] || 0) + n; if (e.kind !== 'cardio') whole[m] = (whole[m] || 0) + 1; }); e.helpers.forEach(function (m) { c[m] = (c[m] || 0) + n / 2; if (e.kind !== 'cardio') whole[m] = (whole[m] || 0) + 1; }); });
    return { c: c, whole: whole };
  }
  function setsBetween(w, from, to) { return w.sessions.reduce(function (l, s) { return s.date >= from && s.date <= to ? l.concat(s.sets) : l; }, []); }
  /* range: 1, 7 or 30 days. Gives how bright each muscle is, 0 to 1. */
  function body(w, today, range) {
    var k = counts(w, setsBetween(w, D.addDays(today, 1 - range), today)), o = {};
    Object.keys(k.c).forEach(function (m) { var n = k.c[m]; o[m] = Math.min(1, range === 1 ? 0.28 + 0.24 * n : 0.2 + n / (range === 7 ? 12 : 45)); });
    return o;
  }
  /* what a plan is going to work, for the small figure before it starts */
  function planned(w, items) { var o = {}; items.forEach(function (i) { var e = ex(w, i.ex); e.main.forEach(function (m) { o[m] = 1; }); }); items.forEach(function (i) { ex(w, i.ex).helpers.forEach(function (m) { o[m] = Math.max(o[m] || 0, 0.55); }); }); return o; }
  /* the side of the body that shows the most of it */
  function side(lit) { var b = 0, fr = 0; Object.keys(lit).forEach(function (m) { if (m === 'triceps') return; if (BACK.indexOf(m) >= 0) b += lit[m]; else fr += lit[m]; }); return b > fr ? 'back' : 'front'; }
  function words(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' or ' + l[l.length - 1]; }
  function caption(w, today, range, u) {
    var sets = setsBetween(w, D.addDays(today, 1 - range), today), k = counts(w, sets).whole, keys = TWELVE.filter(function (m) { return k[m]; }).sort(function (a, b) { return k[b] - k[a]; }), none = TWELVE.filter(function (m) { return !k[m]; }), run = sets.filter(function (x) { return ex(w, x.ex).kind === 'cardio'; }), text;
    if (!sets.length) return range === 1 ? 'Muscles light up as you log sets' : 'Nothing logged in the last ' + range + ' days';
    if (range > 1 && keys.length && none.length && none.length <= 4) return 'No sets for ' + words(none.map(function (m) { return MUSCLES[m]; }));
    text = keys.slice(0, 3).map(function (m, i) { return MUSCLES[m] + ' ' + k[m] + (i ? '' : k[m] === 1 ? ' set' : ' sets'); }).concat(range === 1 || !keys.length ? run.slice(0, 2).map(function (x) { return ex(w, x.ex).name.toLowerCase() + ' ' + setText(x, u); }) : []).join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /* the muscles of the day in a few words, for the homepage: "Chest, shoulders, triceps" */
  function worked(w, date, u) {
    var sets = setsBetween(w, date, date), k = counts(w, sets).whole, main = {}, l, run; sets.forEach(function (x) { ex(w, x.ex).main.forEach(function (m) { main[m] = 1; }); });
    l = TWELVE.filter(function (m) { return main[m] && k[m]; }).sort(function (a, b) { return k[b] - k[a]; }).slice(0, 3).map(function (m) { return MUSCLES[m]; });
    run = sets.filter(function (x) { return ex(w, x.ex).kind === 'cardio'; })[0]; if (!l.length && run) l = [ex(w, run.ex).name + ' ' + setText(run, u)];
    l = l.join(', '); return l.charAt(0).toUpperCase() + l.slice(1);
  }

  /* ---- the week ---- */
  function volume(sets, unit) { return Math.round(sets.reduce(function (n, x) { return n + (x.w && x.r ? kg(x) * x.r : 0); }, 0) * (unit === 'lb' ? LB : 1)); }
  function week(w, start, today) {
    var o = { days: [], planned: 0, done: 0, sets: [] }, i, d, s, p;
    for (i = 0; i < 7; i++) { d = D.addDays(start, i); s = sessionOn(w, d); p = planOn(w, d); if (s && !s.sets.length && s.date < today) s = null; if (isDone(s)) o.done++; if ((p && p !== 'rest') || isDone(s)) o.planned++; if (s) o.sets = o.sets.concat(s.sets); o.days.push({ date: d, session: s, plan: p }); }
    return o;
  }

  /* ---- anything loaded from storage or a backup, made safe ---- */
  function clean(x, uid) {
    var b = blank(), seen = {}; x = x && typeof x === 'object' ? x : {};
    function arr(v) { return Array.isArray(v) ? v : []; }
    function n(v, max) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= max ? v : null; }
    function mus(v) { return arr(v).filter(function (m) { return MUSCLES[m]; }); }
    function items(v) { return arr(v).filter(function (i) { return i && i.ex; }).slice(0, 40).map(function (i) { return { ex: String(i.ex), sets: Math.max(1, Math.min(20, Math.round(i.sets) || 1)) }; }); }
    function str(v, d) { return typeof v === 'string' && v.trim() ? v.slice(0, 80) : d; }
    b.exercises = arr(x.exercises).filter(function (e) { return e && e.id && str(e.name) && !seen[e.id] && (seen[e.id] = 1); }).map(function (e) { return { id: String(e.id), name: str(e.name), kind: /^(strength|body|hold|cardio)$/.test(e.kind) ? e.kind : 'strength', main: mus(e.main), helpers: mus(e.helpers) }; });
    b.plans = arr(x.plans).filter(function (p) { return p && p.id && !seen['p' + p.id] && (seen['p' + p.id] = 1); }).map(function (p) { return { id: String(p.id), name: str(p.name, 'Workout'), items: items(p.items) }; });
    function ok(v) { return v === 'rest' || !!byId(b.plans, v); }
    Object.keys(x.week || {}).forEach(function (k) { if (/^[0-6]$/.test(k) && ok(x.week[k])) b.week[k] = x.week[k]; });
    Object.keys(x.dates || {}).forEach(function (k) { if (D.isDateStr(k) && (x.dates[k] === null || ok(x.dates[k]))) b.dates[k] = x.dates[k]; });
    Object.keys(x.rests || {}).forEach(function (k) { if (n(x.rests[k], 3600)) b.rests[k] = Math.round(x.rests[k]); });
    b.sessions = arr(x.sessions).filter(function (s) { return s && D.isDateStr(s.date); }).map(function (s) {
      return { id: String(s.id || uid()), date: s.date, plan: s.plan ? String(s.plan) : null, name: str(s.name, 'Workout'), items: items(s.items), done: !!s.done, at: n(s.at, 1e14) || 0, sets: arr(s.sets).filter(function (y) { return y && y.ex && (n(y.r, 1000) || n(y.sec, 1e6) || n(y.d, 1e4)); }).map(function (y) {
        var z = { id: String(y.id || uid()), ex: String(y.ex), at: n(y.at, 1e14) || 0 }; if (n(y.r, 1000)) z.r = Math.round(y.r); if (n(y.w, 1e4)) { z.w = y.w; z.u = y.u === 'kg' ? 'kg' : 'lb'; } if (n(y.sec, 1e6)) z.sec = Math.round(y.sec); if (n(y.d, 1e4)) { z.d = y.d; z.du = y.du === 'mi' ? 'mi' : 'km'; } return z;
      }) };
    });
    if (x.timer && x.timer.end > 0 && x.timer.length > 0) b.timer = { end: +x.timer.end, length: Math.min(3600, +x.timer.length), ex: String(x.timer.ex || '') };
    return b;
  }
  return { counts: counts, setsBetween: setsBetween, MUSCLES: MUSCLES, TWELVE: TWELVE, LIB: LIB, READY: READY, blank: blank, clean: clean, ex: ex, all: all, find: find, norm: norm, near: near, read: read, logged: logged, history: history, seconds: seconds, num: num, weightIn: weightIn, distIn: distIn, time: time, setText: setText, planOn: planOn, setsIn: setsIn, sessionOn: sessionOn, isDone: isDone, ensure: ensure, doneSets: doneSets, log: log, left: left, lastTime: lastTime, top: top, bests: bests, bestOf: bestOf, isBest: isBest, body: body, planned: planned, side: side, caption: caption, worked: worked, volume: volume, week: week };
});

