/* Locked In Today dashboard format merged with Life OS 2027 alignment, 3D WebGL body,
   potion flask water sprite, hourglass focus sprite, 3-way rev() undo, 2-of-7 lift rest day,
   streak shields, XP/level bar, Start 5 min, 8 PM tomorrow prompt, and universal parser. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, P = WP.parse, LI = WP.li, T = WP.train, F = WP.fuel, K = WP.kit, ui = A.ui;

  var qd = 0; // 0 = today, 1 = yesterday check-off
  var saidMsg = '';
  var lastUndo = null; // { wasJson, aftJson, label }
  var lastXp = null;
  var xpPopText = '';
  var timerLen = 50;
  var timerLeft = 50 * 60;
  var timerRun = false;
  var timerEnd = 0;
  var timerTick = 0;
  var recog = null;
  var isListening = false;
  var aiBusy = false;

  var BZ_RE = /\b(business|deep\s*work|study|focus|jee|neet)\b/i;
  var SR = (window.isSecureContext || location.protocol === 'file:') && (window.SpeechRecognition || window.webkitSpeechRecognition);
  var EXAMPLES = ['walked 25 min at 12% incline 3 mph', 'had 16 oz water, mood 8', 'meditated 10 min', 'made $500 from client'];

  function dayMapForCore(s) {
    var out = {};
    var t = A.today();
    var allDates = {};
    allDates[t] = 1;
    (s.habits || []).forEach(function (hb) {
      Object.keys(hb.log || {}).forEach(function (dk) { allDates[dk] = 1; });
    });
    Object.keys(s.dayLocks || {}).forEach(function (dk) { allDates[dk] = 1; });
    Object.keys(s.meditation || {}).forEach(function (dk) { allDates[dk] = 1; });
    Object.keys(s.cardio || {}).forEach(function (dk) { allDates[dk] = 1; });
    Object.keys(s.brainMix || {}).forEach(function (dk) { allDates[dk] = 1; });
    Object.keys(s.learn && s.learn.got || {}).forEach(function (id) {
      var g = s.learn.got[id]; if (g && g.d) allDates[g.d] = 1;
    });
    (s.workout.sessions || []).forEach(function (w) { if (w && w.date) allDates[w.date] = 1; });
    s.items.forEach(function (it) { if (it.done && (it.doneAt || it.date)) allDates[it.doneAt || it.date] = 1; });

    Object.keys(allDates).forEach(function (dk) {
      var done = (s.habits || []).filter(function (hb) { return hb.log && hb.log[dk]; }).map(function (hb) { return hb.id; });
      var moved = !!((s.cardio && s.cardio[dk] && s.cardio[dk].length) || (s.workout.sessions || []).some(function (w) { return w.date === dk && w.sets && w.sets.length; }));
      var planDone = s.items.filter(function (it) { return it.done && (it.doneAt || it.date) === dk; }).length;
      var lesCount = Object.keys((s.learn && s.learn.got) || {}).filter(function (id) { return s.learn.got[id].d === dk; }).length;
      out[dk] = {
        done: done,
        locked: !!(s.dayLocks && s.dayLocks[dk]),
        moved: moved,
        planDone: planDone,
        les: lesCount ? new Array(lesCount) : [],
        brain: !!(s.brainMix && s.brainMix[dk])
      };
    });
    return out;
  }

  function syncDayLock(s, dk) {
    var dmap = dayMapForCore(s);
    var lock = LI.isDayLocked(dk, s.habits || [], dmap, A.today(), 2);
    if (lock) s.dayLocks[dk] = 1;
    else delete s.dayLocks[dk];
  }

  function computeLifeOsLevel(s) {
    var dmap = dayMapForCore(s);
    var t = A.today();
    var streak = LI.walkStreaksAndShields(dmap, t);
    var totalXp = 20 * streak.back;
    Object.keys(dmap).forEach(function (dk) {
      var waterMet = A.waterOn(dk) >= (s.profile.target || 2000);
      totalXp += LI.xpOfDay(dmap[dk], waterMet);
    });
    return { xp: totalXp, info: LI.levelFromXp(totalXp), streak: streak, dmap: dmap };
  }

  function snapStore() { return JSON.stringify(S.get()); }
  function runWithUndo(label, mutator) {
    var wasJson = snapStore();
    A.change(mutator);
    var aftJson = snapStore();
    lastUndo = { wasJson: wasJson, aftJson: aftJson, label: label };
  }
  function doThreeWayUndo() {
    if (!lastUndo) { saidMsg = 'Nothing to undo.'; A.render(); return; }
    var u = lastUndo;
    lastUndo = null;
    try {
      var was = JSON.parse(u.wasJson);
      var aft = JSON.parse(u.aftJson);
      var cur = JSON.parse(snapStore());
      var merged = LI.rev(was, aft, cur);
      A.change(function (s) {
        Object.keys(s).forEach(function (k) { delete s[k]; });
        Object.assign(s, S.normalize(merged));
      });
      saidMsg = 'Undone: ' + u.label;
    } catch (e) {
      saidMsg = 'Could not undo cleanly.';
    }
    A.render();
  }

  /* ---- Timer state persisted per namespace ---- */
  var TIMER_KEY = (S.baseKey || 'lifeOS.v1') + '.liTimer';
  try {
    var savedT = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
    if (savedT && savedT[1] >= 5 && savedT[1] <= 120) {
      timerRun = !!savedT[0];
      timerLen = savedT[1];
      if (timerRun) { timerEnd = savedT[2]; timerLeft = Math.max(0, Math.round((timerEnd - Date.now()) / 1000)); }
      else timerLeft = Math.min(savedT[2], timerLen * 60);
    }
  } catch (e) {}

  function persistTimer() {
    try { localStorage.setItem(TIMER_KEY, JSON.stringify([timerRun, timerLen, timerRun ? timerEnd : timerLeft])); } catch (e) {}
  }
  function bankFocusMinutes(mins, label) {
    if (mins < 1) return;
    var t = A.today();
    A.change(function (s) {
      s.focus.sessions.push({ id: S.uid(), date: t, minutes: Math.round(mins), label: label || 'Deep focus', at: Date.now() });
      var hMatch = (s.habits || []).filter(function (hb) { return BZ_RE.test(hb.name); })[0];
      if (hMatch) hMatch.log[t] = 1;
      syncDayLock(s, t);
    });
    if (A.chime) A.chime();
    saidMsg = Math.round(mins) + ' min focus logged.';
  }
  function tickTimer() {
    if (timerRun) {
      timerLeft = Math.max(0, Math.round((timerEnd - Date.now()) / 1000));
      if (timerLeft <= 0) {
        timerRun = false;
        var doneLen = timerLen;
        timerLeft = timerLen * 60;
        persistTimer();
        bankFocusMinutes(doneLen, 'Locked In focus');
        A.render();
        return;
      }
    }
    var clk = document.getElementById('li-clock');
    var dial = document.getElementById('li-dial');
    var card = document.getElementById('li-focus-card');
    if (clk) clk.textContent = (timerLeft / 60 | 0) + ':' + String(timerLeft % 60).padStart(2, '0');
    if (card) card.classList.toggle('run', timerRun);
    if (dial && window.W) window.W(dial, 'Glass', { f: timerLeft / (timerLen * 60) });
  }
  if (!timerTick) timerTick = setInterval(tickTimer, 1000);

  /* ---- Universal Natural Language Box (Locked In intents + Life OS parser) ---- */
  function handleCommand(raw) {
    var text = String(raw || '').trim();
    if (!text) { saidMsg = 'Try: "walked 25 min at 12% incline", "mood 8", or "dentist tomorrow at 5"'; A.render(); return; }
    if (/^undo( that| it)?[.!]?$/i.test(text)) { doThreeWayUndo(); return; }

    var s = S.get();
    var t = A.today();
    var handled = [];

    // 1. Check Locked In intents per clause
    var clauses = text.split(/[,;\n]+(?!\d{3}\b)/).map(function (x) { return x.trim(); }).filter(Boolean);
    var leftover = [];
    var mutators = [];

    clauses.forEach(function (rawClause) {
      var c = rawClause.toLowerCase().replace(/[.!]+$/, '').replace(/ (?:today|just now|now)$/, '').trim();
      var m;

      if (/^lock( it| today| the day| my day)?( in)?$/.test(c)) {
        mutators.push(function (st) { syncDayLock(st, t); });
        var open = LI.openQuestsForDay(t, s.habits || [], dayMapForCore(s), 2);
        handled.push(open.length ? 'Still open: ' + open.map(function (x) { return x.name; }).join(', ') : 'Every quest is done — today is locked!');
        return;
      }
      if ((m = /^(?:start )?(?:a )?(?:focus|timer)(?: timer)?(?: for)? (5|25|50|90)(?: ?min(?:ute)?s?)?$/.exec(c))) {
        timerLen = +m[1]; timerLeft = timerLen * 60; timerRun = true; timerEnd = Date.now() + timerLeft * 1000; persistTimer();
        handled.push('Focus timer started: ' + timerLen + ' min');
        return;
      }
      if ((m = /^(?:mood|feeling|felt)(?: was| is)? (\d\d?)(?:\/10)?$/.exec(c)) && +m[1] >= 1 && +m[1] <= 10) {
        var mv = +m[1];
        mutators.push(function (st) { st.vitals[t] = Object.assign({}, st.vitals[t] || {}, { mood: mv }); });
        handled.push('Mood ' + mv + '/10');
        return;
      }
      if ((m = /^hrv (\d+)$/.exec(c)) && +m[1] > 0 && +m[1] <= 300) {
        var hv = +m[1];
        mutators.push(function (st) { st.vitals[t] = Object.assign({}, st.vitals[t] || {}, { hrv: hv }); });
        handled.push('HRV ' + hv + ' ms');
        return;
      }
      if ((m = /^(?:rhr|resting (?:hr|heart rate)) (\d+)$/.exec(c)) && +m[1] >= 20 && +m[1] <= 200) {
        var rv = +m[1];
        mutators.push(function (st) { st.vitals[t] = Object.assign({}, st.vitals[t] || {}, { rhr: rv }); });
        handled.push('RHR ' + rv + ' bpm');
        return;
      }
      if ((m = /^([\d,]+) steps$/.exec(c)) && +m[1].replace(/,/g, '') <= 120000) {
        var stp = +m[1].replace(/,/g, '');
        mutators.push(function (st) { st.vitals[t] = Object.assign({}, st.vitals[t] || {}, { steps: stp }); });
        handled.push(stp.toLocaleString('en-US') + ' steps');
        return;
      }
      if ((m = /^(?:screen ?time|phone)(?: was| of)? (.+)$/.exec(c))) {
        var scMin = P.length ? P.length(m[1]) : null;
        if (!scMin) {
          var dm = /^(\d+(?:\.\d+)?)\s*h(?:rs?)?(?:\s*(\d+)\s*m)?$/.exec(m[1]);
          if (dm) scMin = Math.round(+dm[1] * 60 + (+(dm[2] || 0)));
          else if (/^\d+$/.test(m[1])) scMin = +m[1];
        }
        if (scMin > 0 && scMin <= 1440) {
          mutators.push(function (st) { st.vitals[t] = Object.assign({}, st.vitals[t] || {}, { screen: scMin }); });
          handled.push('Screen time ' + A.fmtMinutes(scMin));
          return;
        }
      }
      if ((m = /^(?:meditated?|did meditation)(?: for)?\s*(\d+(?:\.\d+)?)?\s*(?:min|mins|minutes|m)?$/.exec(c))) {
        var mm = m[1] ? Math.max(1, Math.min(600, +m[1])) : 10;
        mutators.push(function (st) {
          (st.meditation[t] = st.meditation[t] || []).push({ id: S.uid(), min: mm, at: Date.now() });
          var mh = (st.habits || []).filter(function (hb) { return /meditat/i.test(hb.name); })[0];
          if (mh) mh.log[t] = 1;
          syncDayLock(st, t);
        });
        handled.push('Meditated ' + mm + ' min');
        return;
      }
      if ((m = /^(?:made|earned|got paid|sold)\s+[$\u20ac\u00a3\u20b9]?([\d,]+(?:\.\d+)?k?)(?:\s+(?:from|for|on|by)\s+(.+))?$/.exec(c))) {
        var amt = LI.cashOf(m[1]);
        if (amt && amt > 0 && amt <= 1e7) {
          var label = LI.cap(m[2] || 'Income');
          mutators.push(function (st) {
            (st.money.income[t] = st.money.income[t] || []).push({ id: S.uid(), name: label, amount: amt, source: 'manual' });
          });
          handled.push('Income ' + LI.fmtMoney(amt, s.profile.money || '$') + ' (' + label + ')');
          return;
        }
      }
      if ((m = /^(?:instagram|insta|ig|followers)(?: followers)?(?: is| at| now)?\s*([\d.,]+ ?[km]?)$/.exec(c))) {
        var fn = LI.cashOf(m[1]);
        if (fn && fn > 0) {
          mutators.push(function (st) { st.profile.igFollowers = { n: Math.round(fn), at: Date.now() }; });
          handled.push('Followers set to ' + Math.round(fn).toLocaleString('en-US'));
          return;
        }
      }
      var meal = LI.savedMealMatch(c, s.savedMeals);
      if (meal) {
        mutators.push(function (st) {
          (st.food[t] = st.food[t] || []).push({ id: S.uid(), name: meal.name, cal: meal.cal, pro: meal.pro, micro: meal.micro ? Object.assign({}, meal.micro) : undefined, creatineG: meal.creatineG || undefined, mealId: meal.mealId });
        });
        handled.push('Logged ' + meal.name + (meal.creatineG ? ' (' + meal.creatineG + 'g creatine)' : ''));
        return;
      }
      var car = LI.parseCardioLine(c, false);
      if (car) {
        car.id = S.uid();
        mutators.push(function (st) { (st.cardio[t] = st.cardio[t] || []).push(car); });
        handled.push('Cardio: ' + car.n + (car.min ? ' ' + car.min + ' min' : ''));
        return;
      }
      leftover.push(rawClause);
    });

    if (mutators.length) {
      runWithUndo(handled.join(', '), function (st) { mutators.forEach(function (fn) { fn(st); }); });
    }

    // 2. Delegate remaining clauses to Life OS's full offline slip-tolerant reader (tasks, sets, food, water, supps, books, people, streaks, edits)
    if (leftover.length) {
      var rd = A.reader ? A.reader({ id: 'li-rd', date: A.today, commands: true, names: true, redraw: function () {}, focus: function () {} }) : null;
      if (rd) {
        var rawLeft = leftover.join(', ');
        rd.text = rawLeft;
        var got = rd.take();
        var gotList = (got && got.list) || [];
        var aiReady = !!(WP.bridge && WP.bridge.ai && WP.bridge.ai.isEnabled() && !aiBusy && !mutators.length);
        var weakUntimed = gotList.length > 0 && gotList.every(function (x) {
          return x && x.kind === 'item' && x.time == null && !x.dur && !x.repeat && !x.did && !x.wk && !x.asHabit && !(x.said && (x.said.date || x.said.time));
        });
        var naturalPromptCue = /\?|\b(plan|schedule|suggest|help me|break down|should i|organize|organise|routine|flow|prepare for|figure out|build me|make me|create a)\b|\b(after|before|then)\b/i.test(rawLeft) || rawLeft.split(/\s+/).length >= 6;
        var shouldTrySilentAi = aiReady && (!gotList.length || (weakUntimed && naturalPromptCue));

        if (shouldTrySilentAi) {
          aiBusy = true;
          saidMsg = 'Reading that\u2026';
          A.render();
          WP.bridge.ai.ask('parse_command', text, { today: t }).then(function (resp) {
            aiBusy = false;
            if (!resp || !resp.ok || !resp.data || !Array.isArray(resp.data.actions) || !resp.data.actions.length) {
              // Fall back gracefully to offline save so nothing the user typed is ever lost
              if (gotList.length && A.act && A.act.run) {
                var fbUndo = A.act.run(gotList);
                saidMsg = (A.told ? A.told(gotList) : 'Added') + '.';
                if (fbUndo) A.toast(saidMsg, fbUndo);
              } else {
                saidMsg = 'Try phrasing like "gym at 8", "had 16 oz water", "walked 25 min at 10% incline", or "mood 8".';
              }
              A.render();
              return;
            }
            var aiNotes = [];
            runWithUndo(resp.data.reply || 'Added', function (st) {
              resp.data.actions.forEach(function (act) {
                if (!act || !act.kind) return;
                if (act.kind === 'task' && act.title) {
                  st.items.push({
                    id: S.uid(),
                    title: String(act.title).slice(0, 120),
                    date: act.date || t,
                    time: act.time == null ? null : act.time,
                    dur: act.dur || 60,
                    done: false,
                  });
                  aiNotes.push(act.title);
                } else if (act.kind === 'water' && act.ml > 0) {
                  (st.water[t] = Array.isArray(st.water[t]) ? st.water[t] : []).push({ id: S.uid(), ml: act.ml });
                  aiNotes.push(act.ml + ' ml water');
                } else if (act.kind === 'mood' && act.value >= 1 && act.value <= 10) {
                  st.vitals[t] = Object.assign({}, st.vitals[t] || {}, { mood: act.value });
                  aiNotes.push('Mood ' + act.value + '/10');
                } else if (act.kind === 'meditation' && act.min > 0) {
                  (st.meditation[t] = st.meditation[t] || []).push({ id: S.uid(), min: act.min, at: Date.now() });
                  aiNotes.push('Meditated ' + act.min + ' min');
                } else if (act.kind === 'cardio' && act.min > 0) {
                  (st.cardio[t] = st.cardio[t] || []).push({ id: S.uid(), n: act.name || 'Cardio', min: act.min });
                  aiNotes.push((act.name || 'Cardio') + ' ' + act.min + ' min');
                } else if (act.kind === 'income' && act.amount > 0) {
                  (st.money.income[t] = st.money.income[t] || []).push({ id: S.uid(), name: act.name || 'Income', amount: act.amount, source: 'manual' });
                  aiNotes.push(LI.fmtMoney(act.amount, s.profile.money || '$'));
                }
              });
            });
            saidMsg = resp.data.reply || (aiNotes.length ? 'Added: ' + aiNotes.join(', ') + '.' : 'Updated your day.');
            A.render();
          }).catch(function () {
            aiBusy = false;
            if (gotList.length && A.act && A.act.run) {
              var fbUndo = A.act.run(gotList);
              saidMsg = (A.told ? A.told(gotList) : 'Added') + '.';
              if (fbUndo) A.toast(saidMsg, fbUndo);
            } else {
              saidMsg = 'Try phrasing like "gym at 8", "had 16 oz water", "walked 25 min at 10% incline", or "mood 8".';
            }
            A.render();
          });
          return;
        }

        if (gotList.length && A.act && A.act.run) {
          var lifeUndo = A.act.run(gotList);
          handled.push(A.told ? A.told(gotList) : 'Added');
          if (lifeUndo && !mutators.length) A.toast(handled.join('. '), lifeUndo);
        } else if (!mutators.length) {
          saidMsg = 'Try phrasing like "gym at 8", "had 16 oz water", "walked 25 min at 10% incline", or "mood 8".';
          A.render();
          return;
        }
      }
    }

    saidMsg = handled.join('. ') + '.';
    A.render();
  }

  /* ---- Quotes ---- */
  function pickQuote() {
    var list = window.QUOTES || [];
    if (!list.length) return { t: 'Small daily reps compound faster than bursts of motivation.', a: 'Life OS', m: '' };
    var idx = Math.floor(Date.now() / 86400000) % list.length;
    var q = list[idx];
    return { t: q[1], a: q[2], m: q[3] };
  }

  /* ---- Interactive Life OS Alignment Ring (floating upper-right on desktop, hidden on mobile) ---- */
  var RING_COLORS = { body: '#5ca8f6', mind: '#c084fc', work: '#ffd9a0', people: '#4ade80' };
  var RING_GO = { body: 'training', mind: 'lessons', work: 'week', people: 'people' };
  var RING_R = 166;
  var hoveredArea = null;

  function ringPt(deg, r) {
    var a = deg * Math.PI / 180;
    return (200 + Math.cos(a) * r).toFixed(2) + ' ' + (200 + Math.sin(a) * r).toFixed(2);
  }
  function ringArc(a, z, r) {
    return 'M' + ringPt(a, r) + 'A' + r + ' ' + r + ' 0 ' + (z - a > 180 ? 1 : 0) + ' 1 ' + ringPt(z, r);
  }
  function activeRingAreas(p) {
    var areas = (K && K.AREAS) ? K.AREAS : ['body', 'mind', 'work', 'people'];
    var map = (p && p.areas) || {};
    var on = areas.filter(function (a) { return map[a] !== false; });
    return on.length ? on : ['body'];
  }
  function heroRingSvg(score, on) {
    var step = 360 / on.length;
    var gap = on.length > 1 ? 8 : 0.01;
    var segs = on.map(function (a, i) {
      var c = -90 + i * step;
      var d = ringArc(c - step / 2 + gap, c + step / 2 - gap, RING_R);
      var col = RING_COLORS[a] || '#8ec5ff';
      var info = score && score.areas && score.areas[a];
      var v = info && info.v != null ? Math.max(0.015, Math.min(1, info.v)) : 0;
      var cls = info && info.v == null ? 'none' : info && info.v >= 0.999 ? 'full' : '';
      var dash = (v * 100).toFixed(2) + ' 200';
      return '<g data-a="' + a + '" class="' + cls + '">' +
        '<path class="li-rt" d="' + d + '"/>' +
        (v > 0 ? '<path class="li-rg" pathLength="100" d="' + d + '" stroke="' + col + '" stroke-dasharray="' + dash + '"/>' : '') +
        (v > 0 ? '<path class="li-rf" pathLength="100" d="' + d + '" stroke="' + col + '" stroke-dasharray="' + dash + '"/>' : '') +
        (v > 0 ? '<path class="li-rh" pathLength="100" d="' + d + '" stroke-dasharray="' + dash + '"/>' : '') +
        '</g>';
    }).join('');
    return '<svg viewBox="0 0 400 400" aria-hidden="true">' +
      '<defs><radialGradient id="li-rg-hole"><stop offset=".25" stop-color="#05080d" stop-opacity=".56"/><stop offset=".75" stop-color="#05080d" stop-opacity=".22"/><stop offset="1" stop-color="#05080d" stop-opacity="0"/></radialGradient></defs>' +
      '<circle cx="200" cy="200" r="168" fill="url(#li-rg-hole)"/>' +
      segs + '</svg>';
  }
  function ringSubText(score, area) {
    if (area && score && score.areas && score.areas[area]) {
      var x = score.areas[area];
      var nm = (K && K.AREA_NAMES && K.AREA_NAMES[area]) || area;
      if (x.v == null) return nm + ' \u00b7 nothing yet';
      var dn = (x.lines || []).filter(function (l) { return l.v >= 0.999; }).length;
      return nm + ' \u00b7 ' + dn + ' of ' + x.lines.length;
    }
    if (!score || score.shown == null) return score && score.n ? 'Tick one to start' : 'of today';
    return score.shown === 100 ? 'All aligned' : 'of today';
  }
  function openRingSheet() {
    if (A.explainDay) A.explainDay();
    else A.go('habits');
  }

  /* ---- Main Locked In Today Screen ---- */
  function renderLockedInToday(box) {
    var s = S.get();
    var p = A.profile();
    var t = A.today();
    var yk = D.addDays(t, -1);
    var dayNum = D.diffDays(t.slice(0, 4) + '-01-01', t) + 1;
    var daysInYr = 365 + (new Date(+t.slice(0, 4), 1, 29).getDate() === 29 ? 1 : 0);
    var hr = new Date().getHours();
    var greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    var titleText = p.name ? greet + ', ' + p.name : 'Day ' + dayNum + ' of ' + daysInYr;

    var lv = computeLifeOsLevel(s);
    if (lastXp != null && lv.xp > lastXp) xpPopText = '+' + (lv.xp - lastXp) + ' XP';
    lastXp = lv.xp;

    var locked = !!(s.dayLocks && s.dayLocks[t]);
    var qDay = qd ? yk : t;
    var restId = LI.restDayForLift(qDay, s.habits || [], lv.dmap, 2);
    var openToday = LI.openQuestsForDay(t, s.habits || [], lv.dmap, 2);
    var doneCount = (s.habits || []).filter(function (hb) { return hb.log && hb.log[qDay]; }).length;
    var statusBits = [];
    if (p.name) statusBits.push('Day ' + dayNum + ' of ' + daysInYr + '.');
    if (locked) statusBits.push(lv.streak.n > 1 ? 'All done today — ' + lv.streak.n + ' days in a row.' : 'All done today.');
    else if (lv.streak.gap && lv.streak.n) statusBits.push('A shield saved your streak. Pick one thing.');
    else if (lv.streak.n) statusBits.push(lv.streak.n + (lv.streak.n === 1 ? ' day' : ' days') + ' in a row.');
    var nextUnfin = A.occurrences(t).filter(function (o) { return !o.done; })[0];
    if (nextUnfin) statusBits.push('Next: ' + nextUnfin.item.title + '.');
    var start5Habit = (s.habits || []).filter(function (hb) { return BZ_RE.test(hb.name) && !(hb.log && hb.log[t]); })[0];

    var qObj = pickQuote();
    var occToday = A.occurrences(t);
    var overdueItems = A.overdue ? A.overdue().slice(0, 8) : [];

    // 7-day strip + lesson teaser (also drives compact dot view on mobile)
    var stripDays = [];
    for (var i = 0; i < 7; i++) {
      (function (dk, idx) {
        var list = A.occurrences(dk).filter(function (o) { return !o.done; });
        var dt = new Date(dk + 'T12:00:00');
        stripDays.push(h('button' + (idx === 0 ? '.now' : '') + (list.length ? '.has' : ''), {
          type: 'button', key: dk,
          onclick: function () { ui.day = dk; A.go('week'); }
        },
          h('span', null, idx === 0 ? 'Today ' : D.DAY_SHORT[dt.getDay()] + ' ', h('b', { text: String(dt.getDate()) })),
          h('em', { text: list[0] ? list[0].item.title : 'Clear' }),
          h('em.dim', { text: list.length > 1 ? '+' + (list.length - 1) + ' more' : (list[0] && list[0].item.time != null ? D.fmtTime(list[0].item.time, p.clock) : '') })));
      })(D.addDays(t, i), i);
    }
    var dueLessons = (window.LESSONS || []).filter(function (l) { var g = s.learn.got[l.id]; return g && g.due <= t; });
    var nextLesson = (window.LESSONS || []).filter(function (l) { return l.k === (s.learn.track || 'Mind') && !s.learn.got[l.id]; })[0];
    stripDays.push(h('button.les', { type: 'button', key: 'les', onclick: function () { A.go('lessons'); } },
      h('span', { text: dueLessons.length ? 'Recall due' : 'Today\u2019s lesson' }),
      h('em', { text: dueLessons.length ? dueLessons.length + ' to review' : (nextLesson ? nextLesson.t : 'Open Mind lessons') })));

    // Water card
    var wMl = A.waterOn(t);
    var wTarget = p.target || 2000;
    var wRatio = Math.min(1, wMl / Math.max(1, wTarget));
    var wUnit = p.unit || 'ml';
    var pads = wUnit === 'oz' ? [8, 16, 24, -8] : [250, 500, 750, -250];
    var flaskEl = h('div.li-flask.art', { key: 'li-flask', 'data-own': 1 });

    // Body 3D card
    var body3dEl = h('div.li-b3-wrap.art', { key: 'li-today-b3', 'data-own': 1 });
    var trained7 = 0;
    for (var j = 0; j < 7; j++) {
      var dd = D.addDays(t, -j);
      var hasWo = (s.workout.sessions || []).some(function (x) { return x.date === dd && x.sets && x.sets.length; });
      var hasCa = s.cardio && s.cardio[dd] && s.cardio[dd].length;
      if (hasWo || hasCa) trained7++;
    }
    var todayWo = T.sessionOn(s.workout, t);
    var bodySub = todayWo && todayWo.sets.length ? 'Today: ' + todayWo.sets.length + ' sets logged' : 'days trained. Tap Open to log.';

    // Focus card
    var dialEl = h('div.li-dial', { key: 'li-dial', 'data-own': 1 });
    var focusMinToday = s.focus.sessions.reduce(function (a, f) { return a + (f.date === t ? f.minutes : 0); }, 0);

    // Interactive Life OS Alignment Ring (desktop/tablet sky space; hidden on mobile)
    var ds = A.dayScore ? A.dayScore(t) : null;
    var ringAreas = activeRingAreas(p);
    var ringStep = 360 / ringAreas.length;
    var dueSupps = (s.supps || []).filter(function (q) { return K.suppDue(q, t); });
    var takenSupps = dueSupps.filter(function (q) { return q.log && q.log[t]; }).length;
    var duePeople = (s.people || []).filter(function (q) { return K.personDue(q, s.items, t); }).length;

    function setRingHover(area) {
      hoveredArea = area;
      var ringEl = box.querySelector('#li-hero-ring');
      var subEl = box.querySelector('#li-ring-sub');
      if (ringEl) {
        ringEl.classList.toggle('li-ring-hov', !!area);
        ringEl.querySelectorAll('[data-a]').forEach(function (node) {
          node.classList.toggle('hot', !!area && node.getAttribute('data-a') === area);
        });
      }
      if (subEl) subEl.textContent = ringSubText(ds, area);
    }

    var ringBtns = ringAreas.map(function (a, idx) {
      var ang = (-90 + idx * ringStep) * Math.PI / 180;
      var info = ds && ds.areas && ds.areas[a];
      var pctText = info && info.v != null ? Math.round(info.v * 100) + '%' : '';
      var nm = (K && K.AREA_NAMES && K.AREA_NAMES[a]) || a;
      var full = info && info.v != null && info.v >= 0.999;
      var off = !info || info.v == null;
      return h('button.li-ring-btn' + (full ? '.full' : '') + (off ? '.off' : ''), {
        type: 'button', key: a, 'data-a': a, 'data-fk': 'li-area-' + a,
        style: 'left:' + (50 + Math.cos(ang) * 51).toFixed(2) + '%;top:' + (50 + Math.sin(ang) * 51).toFixed(2) + '%;--dx:' + (Math.cos(ang) * 46).toFixed(0) + '%;--dy:' + (Math.sin(ang) * 46).toFixed(0) + '%;--rc:' + (RING_COLORS[a] || '#8ec5ff'),
        'aria-label': nm + (pctText ? ' ' + pctText : ', nothing yet') + '. Open',
        onmouseenter: function () { setRingHover(a); },
        onmouseleave: function () { setRingHover(null); },
        onfocus: function () { setRingHover(a); },
        onblur: function () { setRingHover(null); },
        onclick: function () { A.go(RING_GO[a] || 'today'); }
      }, icon(a), h('span', { text: nm }), pctText ? h('em', { text: pctText }) : null);
    });

    var sayInput = h('input', {
      id: 'say', type: 'text', autocomplete: 'off', maxlength: 500,
      'aria-label': 'Tell Life OS anything about your day',
      placeholder: 'Tell it anything: gym at 8, mood 8, made $500'
    });

    var root = h('div.li-today', { key: 'li-today-root' },
      // UPPER SKY: Locked In Hero (left) + Floating Interactive Life OS Alignment Circle (right, desktop only)
      h('header.li-top', { key: 'top' },
        h('div.li-hero-left', { key: 'hero-left' },
          h('h1.li-title', { text: titleText }),
          h('div.li-lvl', { 'aria-label': 'Life OS Level ' + lv.info.level },
            h('b', { text: 'Level ' + lv.info.level }),
            h('div.li-track', null, h('i', { style: 'width:' + lv.info.pct + '%' })),
            h('span.dim', { text: lv.info.toGo + ' XP to go' }),
            xpPopText ? h('span.li-xp-pop', { text: xpPopText }) : null),
          h('div.li-sub-row', null,
            h('p.li-sub', { text: statusBits.join(' ') || 'Say what today is for.' }),
            start5Habit && !timerRun ? h('button.btn.solid.small', { type: 'button', text: 'Start 5 min', 'data-fk': 'li-five', onclick: function () {
              timerLen = 5; timerLeft = 300; timerRun = true; timerEnd = Date.now() + 300000; persistTimer();
              saidMsg = 'Five minutes started. Just begin.'; tickTimer(); A.render();
            } }) : null),
          h('form.li-ask.glass.lens', { onsubmit: function (e) { e.preventDefault(); if (recog) { try { recog.stop(); } catch (err) {} } var inp = this.querySelector('#say') || document.getElementById('say'); var v = inp ? inp.value : ''; if (inp) { inp.value = ''; inp._v = ''; } handleCommand(v); } },
            sayInput,
            SR ? h('button.icon-btn.small' + (isListening ? '.li-mic-on' : ''), {
              type: 'button',
              'aria-label': isListening ? 'Stop listening' : 'Talk instead',
              'aria-pressed': String(isListening),
              'data-fk': 'li-mic',
              onclick: function () {
                if (recog) { try { recog.stop(); } catch (err) {} return; }
                try {
                  recog = new SR();
                  recog.lang = navigator.language || 'en-US';
                  recog.interimResults = true;
                  recog.onresult = function (e) {
                    var tx = '';
                    for (var k = 0; k < e.results.length; k++) tx += e.results[k][0].transcript;
                    var inp = document.getElementById('say');
                    if (inp) { inp.value = tx; inp._v = tx; }
                  };
                  recog.onerror = function (e) {
                    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
                      saidMsg = 'Microphone is blocked. Allow it from the lock icon beside the address bar, or type instead.';
                      A.render();
                    } else if (e.error === 'audio-capture') {
                      saidMsg = 'No microphone detected. Check your device settings or type instead.';
                      A.render();
                    } else if (e.error !== 'aborted' && e.error !== 'no-speech') {
                      saidMsg = 'Could not hear that. Try again or type instead.';
                      A.render();
                    }
                  };
                  recog.onend = function () {
                    recog = null;
                    isListening = false;
                    A.render();
                  };
                  isListening = true;
                  recog.start();
                  A.render();
                } catch (e) {
                  recog = null;
                  isListening = false;
                  saidMsg = 'Voice input is unavailable in this browser. Type instead.';
                  A.render();
                }
              }
            }, icon('mic')) : null,
            h('button.btn.solid.small', { type: 'submit', text: 'Send', 'data-fk': 'li-send' })),
          h('div.li-told', { role: 'status' },
            saidMsg ? h('span', { text: saidMsg }) : null,
            lastUndo ? h('button.link', { type: 'button', text: 'Undo', 'data-fk': 'li-undo', onclick: doThreeWayUndo }) : null),
          h('p.li-quote', null, h('span', { text: '\u201c' + qObj.t + '\u201d' }), h('cite', { text: qObj.a }))),

        // Interactive Life OS Alignment Circle in the open upper-right sky (hidden on mobile for pure Locked In mobile)
        h('div.li-ring-zone', { key: 'ring-zone', 'aria-label': 'Life OS Alignment' },
          h('div.li-hero-ring' + (ds && ds.shown == null ? '.empty' : ''), { id: 'li-hero-ring' },
            h('div.li-ring-art', { id: 'li-ring-svg', 'data-own': 1 }),
            h('button.li-ring-num', {
              type: 'button', 'data-fk': 'li-ring-score',
              'aria-label': (ds && ds.shown != null ? ds.shown + '% today. ' : 'No score yet. ') + 'See how today adds up and toggle pillars',
              onclick: openRingSheet
            },
              h('b.li-ring-val', { text: ds && ds.shown != null ? String(ds.shown) : '\u2013' }, ds && ds.shown != null ? h('small', { text: '%' }) : null),
              h('span.li-ring-sub', { id: 'li-ring-sub', text: ringSubText(ds, hoveredArea) })),
            h('div.li-ring-names', null, ringBtns)),
          h('div.li-ring-chips', { role: 'navigation', 'aria-label': 'Life OS quick jumps' },
            h('button.li-rchip', { type: 'button', onclick: function () { A.go('supps'); } }, 'Supps ', h('b', { text: dueSupps.length ? takenSupps + '/' + dueSupps.length : '\u2013' })),
            h('button.li-rchip', { type: 'button', onclick: function () { A.go('reading'); } }, 'Read ', h('b', { text: K.readOn(s.books, t) + 'p' })),
            h('button.li-rchip', { type: 'button', onclick: function () { A.go('people'); } }, 'People ', h('b', { text: duePeople ? duePeople + ' due' : 'OK' })),
            h('button.li-rchip', { type: 'button', 'data-fk': 'li-open-brain', onclick: function () { A.go('brain'); } }, 'Brain ', h('b', { text: '\u2726' })),
            h('button.li-rchip', { type: 'button', onclick: function () { A.go('money'); } }, 'Money')))),

      // LOWER DOCK: Exact Locked In 5 small cards + 7-day strip pinned to the bottom
      h('div.li-dock', { key: 'dock' },
        h('div.li-grid', { key: 'grid' },
          // 1. Daily Quests
          h('section.li-card.li-list-card.li-quests.glass.lens', { 'aria-label': 'Daily quests' },
            h('div.li-card-head', null,
              h('h2', { text: qd ? 'Yesterday\u2019s quests' : 'Daily quests' }),
              h('span.li-badge' + (!qd && locked ? '.locked' : ''), { text: !qd && locked ? 'All done' : doneCount + ' of ' + (s.habits || []).length })),
            h('ul.li-list', null, (s.habits || []).length ? s.habits.map(function (hb) {
              var isDone = !!(hb.log && hb.log[qDay]);
              var isRest = hb.id === restId;
              return h('li.li-row', { key: hb.id },
                h('button.li-tick', {
                  type: 'button', 'aria-pressed': String(isDone),
                  'data-fk': 'lq-' + hb.id,
                  onclick: function () {
                    runWithUndo((isDone ? 'Unticked ' : 'Ticked ') + hb.name, function (st) {
                      var target = A.byId(st.habits, hb.id); if (!target) return;
                      if (isDone) { delete target.log[qDay]; delete st.dayLocks[qDay]; }
                      else { target.log[qDay] = 1; syncDayLock(st, qDay); }
                    });
                    A.render();
                  }
                }, h('i'), h('b', { text: hb.name }), isRest ? h('time', { text: 'or rest' }) : null));
            }) : h('li.dim', { text: 'Add daily quests in Quests \u2192 Habits.' })),
            h('button.link.li-yd', { type: 'button', text: qd ? 'Back to today' : 'Yesterday — forgot one?', onclick: function () { qd = qd ? 0 : 1; A.render(); } })),

          // 2. Today's Plan + 8 PM Tomorrow Prompt
          h('section.li-card.li-list-card.li-plan.glass.lens', { 'aria-label': 'Today plan' },
            h('div.li-card-head', null,
              h('h2', { text: 'Today' }),
              h('span.meta', { text: D.label(t, null, { plain: true }) })),
            overdueItems.length ? h('button.btn.small', { type: 'button', style: 'align-self:flex-start', text: 'Bring over ' + overdueItems.length, onclick: function () {
              runWithUndo('Brought over tasks', function (st) {
                overdueItems.forEach(function (o) {
                  var it = A.byId(st.items, o.item.id);
                  if (it) { it.date = t; it.time = null; }
                });
              });
              saidMsg = 'Brought over ' + overdueItems.length + ' item(s) to today.';
              A.render();
            } }) : null,
            h('ul.li-list', null, occToday.length ? occToday.map(function (o) {
              var it = o.item;
              return h('li.li-row', { key: it.id },
                h('button.li-tick', {
                  type: 'button', 'aria-pressed': String(o.done),
                  onclick: function () {
                    runWithUndo((o.done ? 'Unticked ' : 'Ticked ') + it.title, function (st) {
                      var target = A.byId(st.items, it.id); if (!target) return;
                      if (target.repeat) { target.doneOn = target.doneOn || {}; if (o.done) delete target.doneOn[t]; else target.doneOn[t] = 1; }
                      else { target.done = !o.done; target.doneAt = target.done ? t : null; }
                    });
                    A.render();
                  }
                }, h('i'), h('b', { text: it.title }), it.time != null ? h('time', { text: D.fmtTime(it.time, p.clock) }) : null));
            }) : [
              h('li.dim', { key: 'e', text: 'Nothing planned yet. Try:' }),
              h('li.li-examples', { key: 'ex' }, EXAMPLES.slice(0, 2).map(function (ex) {
                return h('button', { type: 'button', text: ex, onclick: function () { handleCommand(ex); } });
              }))
            ]),
            hr >= 20 ? h('form.inline-add', { style: 'margin-top:auto', onsubmit: function (e) {
              e.preventDefault();
              var v = this.elements.tmr.value.trim(); if (!v) return;
              var tmr = D.addDays(t, 1);
              runWithUndo('Planned for tomorrow', function (st) {
                st.items.push({ id: S.uid(), title: v.slice(0, 140), date: tmr, time: null, dur: null, done: false });
              });
              this.reset(); saidMsg = 'Set for tomorrow: ' + v; A.render();
            } }, h('input.field', { name: 'tmr', placeholder: 'Tomorrow', 'aria-label': 'One thing for tomorrow' }), h('button.btn.solid.small', { type: 'submit', text: 'Set' })) : null),

          // 3. Training & Popping 3D WebGL Body Card
          h('section.li-card.li-pop.li-body-card.glass.lens', { 'aria-label': 'Training and 3D Body' },
            body3dEl,
            h('div.li-pop-body', null,
              h('h2', { text: 'Training' }),
              h('p.li-big', null, trained7 + ' of 7'),
              h('p.dim.li-pop-sub', { text: bodySub }),
              h('div.li-pop-acts', null,
                h('button.btn.solid.small', { type: 'button', text: 'Open', 'data-fk': 'li-open-body', onclick: function () { A.go('training'); } }),
                h('button.btn.small', { type: 'button', text: p.bodyView === '2d' ? '3D' : '2D', onclick: function () { A.change(function (st) { st.profile.bodyView = st.profile.bodyView === '2d' ? '3d' : '2d'; }); } })))),

          // 4. Water Popping Potion Sprite Card
          h('section.li-card.li-pop.li-water-card.glass.lens', { 'aria-label': 'Water' },
            flaskEl,
            h('div.li-pop-body', null,
              h('h2', { text: 'Water' }),
              h('p.li-big', null, String(Math.round(A.inUnit(wMl))), ' ', h('small', { text: '/ ' + Math.round(A.inUnit(wTarget)) + ' ' + wUnit })),
              h('div.li-pads', null, pads.map(function (amt) {
                return h('button', { type: 'button', key: amt, text: (amt > 0 ? '+' : '\u2212') + Math.abs(amt), 'data-fk': 'lw-' + amt, onclick: function () {
                  var deltaMl = wUnit === 'oz' ? amt * P.OZ : amt;
                  runWithUndo('Water ' + (amt > 0 ? '+' : '') + amt + ' ' + wUnit, function (st) {
                    var list = st.water[t] || [];
                    if (deltaMl > 0) list.push({ id: S.uid(), ml: deltaMl });
                    else {
                      var rem = -deltaMl;
                      while (list.length && rem > 0) {
                        var last = list[list.length - 1];
                        if (last.ml <= rem) { rem -= last.ml; list.pop(); }
                        else { last.ml -= rem; rem = 0; }
                      }
                    }
                    if (list.length) st.water[t] = list; else delete st.water[t];
                  });
                  A.render();
                } });
              })))),

          // 5. Focus Timer Popping Hourglass Card
          h('section.li-card.li-pop.li-focus-card.glass.lens' + (timerRun ? '.run' : ''), { id: 'li-focus-card', 'aria-label': 'Focus timer' },
            h('button.li-focus-go', { type: 'button', 'data-fk': 'li-focus-go', onclick: function () {
              timerRun = !timerRun;
              if (timerRun) timerEnd = Date.now() + timerLeft * 1000;
              persistTimer(); tickTimer();
            } },
              dialEl,
              h('span.li-focus-txt', null,
                h('b.li-clock', { id: 'li-clock', role: 'timer', text: (timerLeft / 60 | 0) + ':' + String(timerLeft % 60).padStart(2, '0') }),
                h('i.li-golab', { text: timerRun ? 'Pause' : (timerLeft < timerLen * 60 ? 'Resume' : (focusMinToday ? focusMinToday + ' min today' : 'Start focus')) }))),
            h('div.li-lens', null, [5, 25, 50, 90].map(function (m) {
              return h('button', { type: 'button', key: m, text: String(m), 'aria-pressed': String(timerLen === m), onclick: function () {
                var elapsed = Math.floor(timerLen - timerLeft / 60);
                if (timerRun && elapsed >= 1) bankFocusMinutes(elapsed, 'Focus session');
                timerRun = false; timerLen = m; timerLeft = m * 60; persistTimer(); tickTimer(); A.render();
              } });
            }))),

          // 7-DAY STRIP + LESSON TEASER (inside .li-grid so mobile order matches Locked In 1:1)
          h('section.li-strip', { key: 'strip', 'aria-label': 'Next 7 days and today\u2019s lesson' }, stripDays))));

    A.patch(box, root);

    // Hydrate owned/sprite/3D/ring elements cleanly using LIVE DOM nodes after A.patch()
    setTimeout(function () {
      var rHost = box.querySelector('#li-ring-svg');
      if (rHost) rHost.innerHTML = heroRingSvg(ds, ringAreas);
      if (hoveredArea) setRingHover(hoveredArea);
      var liveFlask = box.querySelector('.li-flask');
      var liveDial = box.querySelector('.li-dial');
      var liveBody3d = box.querySelector('.li-b3-wrap');
      if (WP.lazy && WP.lazy.loadWidgets) {
        WP.lazy.loadWidgets().then(function () {
          if (liveFlask && liveFlask.isConnected && window.W) window.W(liveFlask, 'Flask', { f: wRatio, label: 'Water ' + Math.round(A.inUnit(wMl)) + ' of ' + Math.round(A.inUnit(wTarget)) + ' ' + wUnit });
          if (liveDial && liveDial.isConnected && window.W) window.W(liveDial, 'Glass', { f: timerLeft / (timerLen * 60) });
        }).catch(function () {});
      }
      if (WP.bodyExt && WP.bodyExt.mountBody3d && liveBody3d && liveBody3d.isConnected) {
        WP.bodyExt.mountBody3d(liveBody3d, { date: t, range: 7 });
      }
      if (!window.LESSONS && WP.lazy && WP.lazy.loadLearn) {
        WP.lazy.loadLearn().catch(function () {});
      }
    }, 0);
  }

  WP.liToday = {
    render: renderLockedInToday,
    computeLevel: computeLifeOsLevel,
    dayMapForCore: dayMapForCore,
    handleCommand: handleCommand,
    undo: doThreeWayUndo,
    openBrainFull: function () { A.go('brain'); }
  };
})();
