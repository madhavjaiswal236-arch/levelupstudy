/* Prominent 3D WebGL Body helper + Vitals, Mood, Recomp Pace, Cardio, Micronutrients,
   Saved Meals, Supplement Label Facts, and 14-day scrubbable spline charts. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, T = WP.train, F = WP.fuel, LI = WP.li;

  var MOOD_WORDS = ['', 'Rough', 'Low', 'Low', 'Flat', 'Okay', 'Decent', 'Good', 'Strong', 'Great', 'Unreal'];
  var bodyTapLabel = '';

  function fmtNum(x) { return (Math.round((Number(x) || 0) * 10) / 10).toLocaleString('en-US'); }
  function fmtDur(m) {
    if (m == null || !isFinite(m)) return '';
    m = Math.round(m);
    return (m / 60 | 0) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
  }
  function parseDur(s) {
    s = String(s || '').trim().toLowerCase();
    var m;
    if ((m = /^(\d\d?):(\d\d)$/.exec(s))) return (+m[1]) * 60 + (+m[2]);
    if ((m = /^(\d+)\s*(?:m|mins?|minutes?)$/.exec(s))) return +m[1];
    if ((m = /^(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)(?:\s*(?:and\s*)?(\d\d?)\s*(?:m|mins?|minutes?)?)?$/.exec(s))) return Math.round(+m[1] * 60 + (+(m[2] || 0)));
    if ((m = /^(\d+(?:\.\d+)?)$/.exec(s))) return Math.round(+m[1] > 16 ? +m[1] : +m[1] * 60);
    return null;
  }

  /* ---- 3D WebGL Body (BodyParts3D CC BY 4.0) with graceful 2D SVG fallback ---- */
  function workedMap3d(dateStr, daysRange) {
    var w = S.get().workout;
    var r = daysRange || 7;
    var todayMap = T.body(w, dateStr, 1);
    var twoDayMap = T.body(w, dateStr, 2);
    var weekMap = T.body(w, dateStr, r);
    var out = {};
    var add = function (src, lvl) {
      var m = LI.lifeOsToBody3dLevels(src);
      Object.keys(m).forEach(function (k) { if (!out[k] || lvl < out[k]) out[k] = lvl; });
    };
    add(weekMap, 3);
    add(twoDayMap, 2);
    add(todayMap, 1);
    // Also illuminate quads/calves when cardio is logged
    var cardio = S.get().cardio || {};
    for (var i = 0; i < r; i++) {
      var dk = D.addDays(dateStr, -i);
      if (cardio[dk] && cardio[dk].length) {
        var lvl = i === 0 ? 1 : i < 3 ? 2 : 3;
        if (!out.quads || lvl < out.quads) out.quads = lvl;
        if (!out.calves || lvl < out.calves) out.calves = lvl;
      }
    }
    return out;
  }

  function mountBody3d(container, opts) {
    opts = opts || {};
    var dateStr = opts.date || A.today();
    var levels = workedMap3d(dateStr, opts.range || 7);
    var lit2d = T.body(S.get().workout, dateStr, opts.range || 7);
    var p = A.profile();

    function fallback2d() {
      var front = A.figure('front', lit2d, 'lit', 'Muscles worked this week');
      var back = A.figure('back', lit2d, 'lit', 'Muscles worked (back)');
      front.style.cssText = 'height:100%;aspect-ratio:652/1298;flex:0 1 auto';
      back.style.cssText = 'height:100%;aspect-ratio:652/1298;flex:0 1 auto';
      container.replaceChildren(front, back);
      if (A.lightUp) A.lightUp(container);
    }

    if (p.bodyView === '2d') {
      fallback2d();
      return;
    }
    if (!container.firstChild) fallback2d();

    if (WP.lazy && WP.lazy.loadBody3d) {
      WP.lazy.loadBody3d().then(function () {
        if (!container.isConnected) return;
        if (window.Body && window.BODY3D) {
          var ok = window.Body(container, levels, function (muscle) {
            var lv = muscle ? levels[muscle] : 0;
            bodyTapLabel = muscle
              ? LI.cap(muscle) + ', ' + (lv === 1 ? 'worked today' : lv === 2 ? 'worked in last 2 days' : lv === 3 ? 'worked this week' : 'not worked this week')
              : 'Drag to spin, tap a muscle';
            if (opts.onHit) opts.onHit(bodyTapLabel, muscle);
          });
          if (!ok) fallback2d();
          else {
            Array.prototype.forEach.call(container.querySelectorAll('.fig'), function (fEl) { fEl.remove(); });
          }
        } else {
          fallback2d();
        }
      }).catch(fallback2d);
    }
  }

  /* ---- Scrubbable Trend Chart (uses widgets2.js lazily) ---- */
  function renderTrend(container, id, metrics) {
    if (!container) return;
    container.id = id;
    if (!WP.lazy || !WP.lazy.loadWidgets) return;
    WP.lazy.loadWidgets().then(function () {
      if (container.isConnected && window.W) window.W(container, 'Trend', { metrics: metrics });
    }).catch(function () {});
  }

  /* ---- Vitals + Mood Panel ---- */
  function buildVitalsPanel(dateStr) {
    var s = S.get();
    var v = (s.vitals && s.vitals[dateStr]) || {};
    var slp = (s.sleep && s.sleep[dateStr]) || {};
    var scale = (s.scale && s.scale[dateStr]) || null;
    var p = A.profile();

    function saveVital(key, raw) {
      raw = String(raw || '').trim();
      A.change(function (st) {
        if (key === 'sleepMin') {
          var dm = raw ? parseDur(raw) : null;
          if (dm && dm > 0 && dm <= 1440) st.sleep[dateStr] = Object.assign({}, st.sleep[dateStr] || {}, { min: dm });
          else if (!raw) delete st.sleep[dateStr];
          return;
        }
        if (key === 'bed' || key === 'woke') {
          var tm = /^(\d{1,2}):(\d{2})$/.exec(raw);
          if (tm && +tm[1] < 24 && +tm[2] < 60) {
            var mins = (+tm[1]) * 60 + (+tm[2]);
            st.sleep[dateStr] = Object.assign({ min: (st.sleep[dateStr] && st.sleep[dateStr].min) || 420 }, st.sleep[dateStr] || {});
            st.sleep[dateStr][key === 'bed' ? 'from' : 'to'] = mins;
          }
          return;
        }
        if (key === 'weight') {
          var wn = raw ? parseFloat(raw.replace(/[^\d.]/g, '')) : null;
          if (wn && wn >= 20 && wn <= 500) st.scale[dateStr] = { w: LI.r1(wn), u: p.weight };
          else if (!raw) delete st.scale[dateStr];
          return;
        }
        if (key === 'screen') {
          var sm = raw ? parseDur(raw) : null;
          st.vitals[dateStr] = Object.assign({}, st.vitals[dateStr] || {});
          if (sm != null && sm <= 1440) st.vitals[dateStr].screen = sm;
          else delete st.vitals[dateStr].screen;
          if (!Object.keys(st.vitals[dateStr]).length) delete st.vitals[dateStr];
          return;
        }
        var num = raw ? parseFloat(raw.replace(/,/g, '')) : null;
        var bounds = { sleepScore: [0, 100], hrv: [1, 300], rhr: [20, 200], spo2: [50, 100], stress: [0, 100], steps: [0, 120000] }[key];
        if (!bounds) return;
        st.vitals[dateStr] = Object.assign({}, st.vitals[dateStr] || {});
        if (num != null && isFinite(num) && num >= bounds[0] && num <= bounds[1]) st.vitals[dateStr][key] = Math.round(num);
        else if (!raw) delete st.vitals[dateStr][key];
        if (!Object.keys(st.vitals[dateStr]).length) delete st.vitals[dateStr];
      });
      A.toast('Saved vitals');
    }

    function mmToHHMM(m) {
      if (m == null) return '';
      return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    }

    var fields = [
      ['bed', 'Went to bed', 'time', mmToHHMM(slp.from)],
      ['woke', 'Woke up', 'time', mmToHHMM(slp.to)],
      ['sleepMin', 'Slept', 'text', slp.min ? fmtDur(slp.min) : ''],
      ['sleepScore', 'Sleep score', 'number', v.sleepScore != null ? v.sleepScore : ''],
      ['hrv', 'HRV (ms)', 'number', v.hrv != null ? v.hrv : ''],
      ['rhr', 'Resting HR', 'number', v.rhr != null ? v.rhr : ''],
      ['spo2', 'SpO2 (%)', 'number', v.spo2 != null ? v.spo2 : ''],
      ['stress', 'Stress (0-100)', 'number', v.stress != null ? v.stress : ''],
      ['steps', 'Steps', 'number', v.steps != null ? v.steps : ''],
      ['weight', 'Weight (' + p.weight + ')', 'text', scale ? LI.convertWeight(scale.w, scale.u, p.weight) : ''],
      ['screen', 'Screen time', 'text', v.screen != null ? fmtDur(v.screen) : '']
    ];

    var moodButtons = [];
    for (var i = 1; i <= 10; i++) {
      (function (val) {
        moodButtons.push(h('button', {
          type: 'button',
          class: (v.mood && val <= v.mood ? 'lit' : '') + (v.mood === val ? ' on' : ''),
          'aria-pressed': String(v.mood === val),
          'aria-label': 'Mood ' + val + ' of 10',
          'data-fk': 'li-mood-' + val,
          text: String(val),
          onclick: function () {
            A.change(function (st) {
              st.vitals[dateStr] = Object.assign({}, st.vitals[dateStr] || {});
              if (st.vitals[dateStr].mood === val) delete st.vitals[dateStr].mood;
              else st.vitals[dateStr].mood = val;
              if (!Object.keys(st.vitals[dateStr]).length) delete st.vitals[dateStr];
            });
          }
        }));
      })(i);
    }

    return h('section.panel.glass.lens', { key: 'li-vit', 'aria-label': 'Sleep, ring vitals and mood' },
      h('div.head', null, h('h2', { text: 'Sleep, Ring & Vitals' }), h('span.meta', { text: D.label(dateStr, A.today()) })),
      h('div.li-kv-grid', null, fields.map(function (f) {
        return h('label', { key: f[0] },
          h('span', { text: f[1] }),
          h('input', {
            type: f[2],
            value: f[3],
            placeholder: f[0] === 'sleepMin' ? '7h 30m' : f[0] === 'screen' ? '2h 15m' : '\u2013',
            'aria-label': f[1],
            'data-fk': 'vit-' + f[0],
            onchange: function () { saveVital(f[0], this.value); }
          }));
      })),
      h('div', { style: 'margin-top:.85rem;display:flex;flex-direction:column;gap:.4rem' },
        h('div.head', { style: 'margin-bottom:0' },
          h('h3', { text: 'Mood' }),
          h('span.meta', { text: v.mood ? v.mood + ' / 10 \u00b7 ' + MOOD_WORDS[v.mood] : 'Tap how today felt' })),
        h('div.li-moods', null, moodButtons)));
  }

  /* ---- Body Recomp / Fat Loss / Muscle / Healthy Panel ---- */
  function buildRecompPanel(dateStr) {
    var s = S.get();
    var p = A.profile();
    var u = p.weight || 'kg';
    var pace = LI.recompPace(s.scale, dateStr, u);
    var hold = LI.strengthHolding(s.workout.sessions, dateStr);
    var hn = hold.up + hold.same + hold.down;
    var cardio7 = 0;
    for (var i = 0; i < 7; i++) {
      var list = (s.cardio && s.cardio[D.addDays(dateStr, -i)]) || [];
      cardio7 += list.reduce(function (a, c) { return a + (c.min || 0); }, 0);
    }
    var proToday = Math.round(F.total(s.food[dateStr]).pro || 0);
    var aimLabel = { fat: 'Fat Loss', muscle: 'Building Muscle', healthy: 'Staying Healthy' }[p.aim] || 'Body Pace';
    var note = '';
    if (pace.pc != null) {
      if (pace.pc < -1) note = 'Dropping faster than 1% of body weight/week — consider eating slightly more to protect muscle.';
      else if (pace.pc <= -0.25) note = hn && !hold.down ? 'Strong pace: weight trending down while lifts are holding.' : 'Steady downward trend.';
      else if (pace.pc < 0.25) note = hold.up > hold.down ? 'Weight steady, lifts going up.' : 'Holding steady.';
      else note = p.aim === 'muscle' && hold.up >= hold.down ? 'Weight and lifts trending up.' : 'Weight trending up.';
    }

    return h('section.panel.glass.lens.full', { key: 'li-recomp', 'aria-label': aimLabel },
      h('div.head', null,
        h('h2', { text: aimLabel }),
        h('div.seg', { role: 'group', 'aria-label': 'Body goal' }, [['fat', 'Cut'], ['muscle', 'Build'], ['healthy', 'Health']].map(function (pair) {
          return h('button', { type: 'button', text: pair[1], 'aria-pressed': String(p.aim === pair[0]), onclick: function () { A.change(function (st) { st.profile.aim = st.profile.aim === pair[0] ? '' : pair[0]; }); } });
        }))),
      h('div.li-recomp-grid', null,
        h('div.li-recomp-stat', null, h('span.dim', { text: 'Weight (7d avg)' }), h('p.li-big', null, pace.now != null ? pace.now + ' ' : '\u2013', pace.now != null ? h('small', { text: u }) : null), h('small.dim', { text: pace.wk != null ? (pace.wk < 0 ? 'Down ' : 'Up ') + Math.abs(pace.wk) + ' ' + u + '/wk' : 'Pace shows after 10 days' })),
        h('div.li-recomp-stat', null, h('span.dim', { text: 'Protein today' }), h('p.li-big', null, proToday + ' ', h('small', { text: (p.pro ? 'of ' + p.pro + ' ' : '') + 'g' })), h('small.dim', { text: p.cal ? 'Target ' + p.cal + ' kcal' : 'Set targets in Food' })),
        h('div.li-recomp-stat', null, h('span.dim', { text: 'Cardio (7d)' }), h('p.li-big', null, Math.round(cardio7) + ' ', h('small', { text: (p.cardioGoal ? 'of ' + p.cardioGoal + ' ' : '') + 'min' })), h('small.dim', { text: 'last 7 days' })),
        h('div.li-recomp-stat', null, h('span.dim', { text: 'Strength' }), h('p.li-big', null, hn ? (hold.up + hold.same) + ' ' : '\u2013', hn ? h('small', { text: 'of ' + hn + ' holding' }) : null), h('small.dim', { text: hn ? [hold.up && hold.up + ' up', hold.same && hold.same + ' same', hold.down && hold.down + ' down'].filter(Boolean).join(', ') : 'Repeat a lift to compare' }))),
      note ? h('p.dim', { style: 'margin-top:.55rem;font-size:.9rem', text: note }) : null);
  }

  /* ---- Dedicated Cardio Panel (incline, climb ft auto-correct, speed, HR, cal) ---- */
  function buildCardioPanel(dateStr) {
    var s = S.get();
    var p = A.profile();
    var distUnit = p.dist || 'km';
    var list = (s.cardio && s.cardio[dateStr]) || [];
    var days = [];
    var weekSum = 0;
    for (var i = 6; i >= 0; i--) {
      var dk = D.addDays(dateStr, -i);
      var mins = ((s.cardio && s.cardio[dk]) || []).reduce(function (a, c) { return a + (c.min || 0); }, 0);
      weekSum += mins;
      days.push({ dk: dk, min: mins, lab: D.DAY_SHORT[new Date(dk + 'T12:00:00').getDay()].slice(0, 1) });
    }
    var maxM = Math.max(30, Math.max.apply(null, days.map(function (x) { return x.min; })));
    var goal = p.cardioGoal || 0;

    return h('section.panel.glass.lens', { key: 'li-cardio', 'aria-label': 'Cardio' },
      h('div.head', null,
        h('h2', { text: 'Cardio' }),
        h('div.inline', null,
          h('span.meta', { text: Math.round(weekSum) + ' of ' }),
          h('input.field.num', { type: 'number', value: goal || '', placeholder: 'Goal', 'aria-label': 'Weekly cardio goal minutes', style: 'width:4.4rem;padding:.2rem .4rem', onchange: function () {
            var v = Math.round(+this.value);
            A.change(function (st) { st.profile.cardioGoal = v >= 10 && v <= 2000 ? v : null; });
          } }),
          h('span.meta', { text: 'min/wk' }))),
      h('div.li-meter', { style: 'margin-bottom:.65rem' }, h('i', { style: 'width:' + (goal ? Math.min(100, (100 * weekSum) / goal) : 0) + '%' })),
      h('div.li-bars7', { role: 'img', 'aria-label': 'Cardio minutes last 7 days' }, days.map(function (d) {
        return h('div' + (d.dk === dateStr ? '.now' : ''), { key: d.dk },
          h('i', { style: 'height:' + (d.min ? Math.max(10, (100 * d.min) / maxM) : 0) + '%' }),
          h('small.dim', { text: d.lab }));
      })),
      h('ul.list', { style: 'margin:.7rem 0' }, list.length ? list.map(function (c) {
        var g = LI.gradeOf(c);
        var distVal = c.mi ? LI.convertDist(c.mi, 'mi', distUnit) : null;
        var spd = c.mph ? (distUnit === 'km' ? LI.r1(c.mph * 1.609344) + ' km/h' : c.mph + ' mph') : null;
        var bits = [c.min && LI.r1(c.min) + ' min', distVal && distVal + ' ' + distUnit, g && g[1] + g[0] + '% inc', spd, c.lvl && 'lvl ' + c.lvl, c.hr && c.hr + ' bpm', c.climb && c.climb + ' ft', c.cal && c.cal + ' cal'].filter(Boolean).join(' \u00b7 ');
        return h('li.item', { key: c.id },
          h('span.item-title', null, h('b', { text: c.n }), h('small.dim', { style: 'display:block', text: bits })),
          h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove ' + c.n, onclick: function () {
            A.change(function (st) { st.cardio[dateStr] = (st.cardio[dateStr] || []).filter(function (x) { return x.id !== c.id; }); if (!st.cardio[dateStr].length) delete st.cardio[dateStr]; });
          } }, icon('x')));
      }) : h('li.dim', { text: 'No cardio yet. Try: "walked 25 min at 12% incline 3 mph".' })),
      h('form.inline-add', { onsubmit: function (e) {
        e.preventDefault();
        var n = this.elements.cn.value.trim(), m = parseFloat(this.elements.cm.value), d = parseFloat(this.elements.cd.value), inc = parseFloat(this.elements.ci.value);
        if (!n) return;
        var rawMi = d > 0 ? LI.convertDist(d, distUnit, 'mi') : null;
        var rec = LI.cardioIn({ n: n, min: m > 0 ? m : null, mi: rawMi, inc: inc > 0 ? inc : null });
        rec.id = S.uid();
        A.change(function (st) { (st.cardio[dateStr] = st.cardio[dateStr] || []).push(rec); });
        this.reset(); A.toast('Added cardio: ' + rec.n);
      } },
        h('input.field', { name: 'cn', placeholder: 'Treadmill walk, bike…', 'aria-label': 'Cardio activity' }),
        h('input.field.num', { name: 'cm', inputmode: 'decimal', placeholder: 'Min', 'aria-label': 'Minutes' }),
        h('input.field.num', { name: 'cd', inputmode: 'decimal', placeholder: distUnit, 'aria-label': 'Distance in ' + distUnit }),
        h('input.field.num', { name: 'ci', inputmode: 'decimal', placeholder: 'Inc %', 'aria-label': 'Incline percent or climb ft' }),
        h('button.btn.solid', { type: 'submit', text: 'Add' })));
  }

  /* ---- 7 Micronutrients + Saved Meals Panel ---- */
  function buildMicrosAndMeals(dateStr) {
    var s = S.get();
    var foods = s.food[dateStr] || [];
    var takenIds = (s.supps || []).filter(function (x) { return x.log && x.log[dateStr]; }).map(function (x) { return x.id; });
    var res = LI.micronutrientsTotal(foods, takenIds, s.supps);
    var meals = s.savedMeals || [];

    return h('div.li-body-ext', { key: 'li-food-ext' },
      h('section.panel.glass.lens', { 'aria-label': 'Micronutrients' },
        h('div.head', null, h('h2', { text: 'Fiber, Vitamins & Minerals' }), h('span.meta', { text: 'Food + Supps label' })),
        h('div.li-nu-list', null, LI.NU.map(function (row) {
          var k = row[0], name = row[1], unit = row[2], dv = row[3], lim = row[5];
          var fv = res.food[k] || 0, sv = res.sup[k] || 0, tot = fv + sv;
          var max = Math.max(dv, tot);
          var over = res.over[k];
          return h('div.li-nu-item' + (over ? '.toomuch' : ''), { key: k },
            h('div.head', { style: 'margin:0;font-size:.86rem' },
              h('b', { text: name }),
              h('span.dim', { text: (res.total[k] != null ? fmtNum(tot) : '\u2013') + (lim === 'limit' ? ' / ' : ' of ') + dv.toLocaleString('en-US') + ' ' + unit })),
            h('div.li-meter', { role: 'img', 'aria-label': name + ': ' + fmtNum(tot) + ' of ' + dv + ' ' + unit },
              h('i', { style: 'width:' + ((100 * fv) / max) + '%' }),
              h('i.s', { style: 'width:' + ((100 * sv) / max) + '%' })),
            over ? h('small', { style: 'color:#ff9b8f', text: over === 'limit' ? 'Over daily limit' : 'Over adult upper limit (' + lim + ' ' + unit + ')' }) : null);
        }))),
      h('section.panel.glass.lens', { 'aria-label': 'Saved Meals' },
        h('div.head', null, h('h2', { text: 'Saved Meals (One-Tap)' }), h('span.meta', { text: meals.length + ' saved' })),
        h('div.row-actions', { style: 'margin-bottom:.65rem' }, meals.length ? meals.map(function (m) {
          return h('button.btn.small.solid', { type: 'button', key: m.id, 'data-fk': 'smeal-' + m.id, text: '+ ' + m.name + (m.creatineG ? ' (' + m.creatineG + 'g Cr)' : ''), onclick: function () {
            A.change(function (st) {
              (st.food[dateStr] = st.food[dateStr] || []).push({ id: S.uid(), name: m.name, cal: m.kcal, pro: m.pro, micro: m.micro ? Object.assign({}, m.micro) : undefined, creatineG: m.creatineG || undefined, mealId: m.id });
            });
            A.toast('Logged ' + m.name);
          } });
        }) : h('span.dim', { text: 'Save frequent meals for one-tap logging (e.g. Protein shake).' })),
        h('form.inline-add', { onsubmit: function (e) {
          e.preventDefault();
          var nm = this.elements.mn.value.trim(); if (!nm) return;
          var kc = parseFloat(this.elements.mk.value), pr = parseFloat(this.elements.mp.value), cr = parseFloat(this.elements.mcr.value);
          var fib = parseFloat(this.elements.mfb.value);
          A.change(function (st) {
            st.savedMeals.push({ id: S.uid(), name: nm.slice(0, 80), aliases: [nm.toLowerCase().split(/\s+/).pop()], kcal: isFinite(kc) ? Math.round(kc) : null, pro: isFinite(pr) ? LI.r1(pr) : null, creatineG: isFinite(cr) && cr > 0 ? LI.r1(cr) : 0, micro: isFinite(fib) && fib > 0 ? { fib: LI.r1(fib) } : null });
          });
          this.reset(); A.toast('Saved meal: ' + nm);
        } },
          h('input.field', { name: 'mn', placeholder: 'Meal name', 'aria-label': 'Saved meal name' }),
          h('input.field.num', { name: 'mk', inputmode: 'numeric', placeholder: 'kcal', 'aria-label': 'Calories' }),
          h('input.field.num', { name: 'mp', inputmode: 'decimal', placeholder: 'Pro g', 'aria-label': 'Protein grams' }),
          h('input.field.num', { name: 'mfb', inputmode: 'decimal', placeholder: 'Fib g', 'aria-label': 'Fiber grams' }),
          h('input.field.num', { name: 'mcr', inputmode: 'decimal', placeholder: 'Cr g', 'aria-label': 'Creatine grams' }),
          h('button.btn', { type: 'submit', text: 'Save' }))));
  }

  /* ---- 14-day Scrubbable Vitals & Screen vs Deep Work Trends ---- */
  function buildProgressTrends(dateStr) {
    var box = h('section.panel.glass.lens.full', { key: 'li-trends', 'aria-label': '14-day vitals and deep work trends' },
      h('div.head', null, h('h2', { text: '14-Day Vitals, Mood & Deep Work' }), h('span.meta', { text: 'Hover to inspect' })),
      h('div.li-trend', { id: 'li-tr-host', 'data-own': 1 }));
    setTimeout(function () {
      var host = box.querySelector('#li-tr-host');
      if (!host) return;
      var s = S.get();
      var days = [];
      for (var i = 13; i >= 0; i--) days.push(D.addDays(dateStr, -i));
      function pts(getter) {
        return days.map(function (dk) {
          var v = getter(dk);
          return v != null && isFinite(v) ? { date: new Date(dk + 'T12:00:00'), value: +v } : null;
        }).filter(Boolean);
      }
      var metrics = [
        { name: 'Slept', fmt: fmtDur, pts: pts(function (dk) { return s.sleep[dk] && s.sleep[dk].min; }) },
        { name: 'HRV', fmt: function (x) { return Math.round(x) + ' ms'; }, pts: pts(function (dk) { return s.vitals[dk] && s.vitals[dk].hrv; }) },
        { name: 'Mood', fmt: function (x) { return LI.r1(x) + ' / 10'; }, pts: pts(function (dk) { return s.vitals[dk] && s.vitals[dk].mood; }) },
        { name: 'Deep Work', fmt: fmtDur, pts: pts(function (dk) { var m = s.focus.sessions.reduce(function (a, f) { return a + (f.date === dk ? f.minutes : 0); }, 0); return m || null; }) },
        { name: 'Screen Time', fmt: fmtDur, pts: pts(function (dk) { return s.vitals[dk] && s.vitals[dk].screen; }) },
        { name: 'Water', fmt: function (x) { return Math.round(x) + ' ' + A.profile().unit; }, pts: pts(function (dk) { var w = A.waterOn(dk); return w ? A.inUnit(w) : null; }) },
        { name: 'Protein', fmt: function (x) { return Math.round(x) + ' g'; }, pts: pts(function (dk) { var f = F.total(s.food[dk]); return f.proN ? f.pro : null; }) },
        { name: 'Steps', fmt: function (x) { return Math.round(x).toLocaleString('en-US'); }, pts: pts(function (dk) { return s.vitals[dk] && s.vitals[dk].steps; }) }
      ];
      renderTrend(host, 'li-tr-host', metrics);
    }, 0);
    return box;
  }

  /* ---- Body Overview Enhancement (wraps/augments Life OS Body view with prominent 3D stage!) ---- */
  function buildBodyOverviewSection(dateStr) {
    var p = A.profile();
    var hitEl = h('span.meta', { text: p.bodyView === '2d' ? '2D anatomical view' : 'Drag to spin, tap a muscle' });
    var stage = h('div.li-3d-stage', { key: 'li-3d-box', 'data-own': 1 });
    var card = h('section.panel.glass.lens.full', { key: 'li-3d-card', 'aria-label': 'Interactive 3D Body' },
      h('div.head', null,
        h('h2', { text: 'Body Model (3D & 2D)' }),
        h('div.seg', { role: 'group', 'aria-label': 'Body model mode' },
          h('button', { type: 'button', text: '3D Model', 'aria-pressed': String(p.bodyView !== '2d'), 'data-fk': 'bv-3d', onclick: function () { A.change(function (st) { st.profile.bodyView = '3d'; }); } }),
          h('button', { type: 'button', text: '2D Map', 'aria-pressed': String(p.bodyView === '2d'), 'data-fk': 'bv-2d', onclick: function () { A.change(function (st) { st.profile.bodyView = '2d'; }); } }))),
      stage,
      h('div.li-3d-controls', null,
        hitEl,
        p.bodyView !== '2d' ? h('div.row-actions', null,
          h('button.btn.small', { type: 'button', text: 'Front', onclick: function () { if (window.Body && window.Body.turn) window.Body.turn(-0.3); } }),
          h('button.btn.small', { type: 'button', text: 'Back', onclick: function () { if (window.Body && window.Body.turn) window.Body.turn(2.84); } })) : null),
      h('p.dim', { style: 'font-size:.78rem;margin-top:.35rem', text: '3D model: BodyParts3D, \u00a9 DBCLS (CC BY 4.0). 2D map: react-native-body-highlighter (MIT).' }));

    setTimeout(function () {
      mountBody3d(stage, { date: dateStr, range: 7, onHit: function (txt) { hitEl.textContent = txt; } });
    }, 0);
    return card;
  }

  /* ---- Inject Locked In panels into Life OS Body / Food / Progress views ---- */
  function patchBodyViews() {
    var origTraining = A.views.training;
    if (origTraining && !origTraining._liPatched) {
      var oRender = origTraining.render;
      origTraining.render = function (box) {
        oRender.call(this, box);
        var host = box.querySelector('.bodyview') || box.firstElementChild;
        if (!host) return;
        // Put the prominent 3D Body + Vitals + Recomp + Cardio cleanly ABOVE/BELOW without crushing Life OS cards
        var extra = host.querySelector('#li-body-addons');
        if (!extra) {
          extra = h('div', { id: 'li-body-addons', class: 'li-body-addons' });
          host.appendChild(extra);
        }
        var d = A.today();
        extra.replaceChildren(
          buildBodyOverviewSection(d),
          h('div.li-body-ext', null, buildRecompPanel(d), buildVitalsPanel(d), buildCardioPanel(d), buildProgressTrends(d))
        );
      };
      origTraining._liPatched = true;
    }

    var origFood = A.views.food;
    if (origFood && !origFood._liPatched) {
      var fRender = origFood.render;
      origFood.render = function (box) {
        fRender.call(this, box);
        var host = box.querySelector('.foodview') || box.firstElementChild;
        if (!host) return;
        var extra = host.querySelector('#li-food-addons');
        if (!extra) { extra = h('div', { id: 'li-food-addons', style: 'margin-top:1rem;padding-bottom:1.5rem' }); host.appendChild(extra); }
        var d = (A.ui.foodDay && A.ui.foodDay <= A.today()) ? A.ui.foodDay : A.today();
        extra.replaceChildren(buildMicrosAndMeals(d));
      };
      origFood._liPatched = true;
    }

    var origProg = A.views.progress;
    if (origProg && !origProg._liPatched) {
      var pRender = origProg.render;
      origProg.render = function (box) {
        pRender.call(this, box);
        var host = box.querySelector('.progressview') || box.firstElementChild;
        if (!host) return;
        var extra = host.querySelector('#li-prog-addons');
        if (!extra) { extra = h('div', { id: 'li-prog-addons', style: 'margin-top:1rem;padding-bottom:1.5rem' }); host.appendChild(extra); }
        extra.replaceChildren(buildProgressTrends(A.today()));
      };
      origProg._liPatched = true;
    }
  }

  WP.bodyExt = {
    mountBody3d: mountBody3d,
    workedMap3d: workedMap3d,
    renderTrend: renderTrend,
    buildVitalsPanel: buildVitalsPanel,
    buildRecompPanel: buildRecompPanel,
    buildCardioPanel: buildCardioPanel,
    buildMicrosAndMeals: buildMicrosAndMeals,
    buildProgressTrends: buildProgressTrends,
    patchBodyViews: patchBodyViews
  };
})();
