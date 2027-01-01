/* LevelUp Study <-> Life OS 2027 same-origin postMessage bridge.
 * Performs idempotent, non-destructive merging of uid-tagged LevelUp records
 * while preserving all personal Life OS entries (water, food, scale, workout,
 * supplements, people, journal, and user-created items/habits/goals/focus).
 */
(function () {
  'use strict';

  var WP = (window.WP = window.WP || {});
  var S = WP.store;
  var D = WP.dates;

  var LU_PREFIX = 'levelup:';
  var isEmbedded = !!(window.parent && window.parent !== window);
  var origin = window.location.origin;
  var isApplyingSync = false;
  var lastSyncedSnapshot = null;
  var emittedFocusIds = {};
  var emittedCreateIds = {};
  var aiEnabled = false;
  var aiSeq = 0;
  var aiPending = {};
  var aiStatusListeners = [];
  var syncCount = 0;
  var rolloverMinutes = 0;
  var lastPayloadSig = '';
  var progressTimer = null;

  function isLuId(val) {
    return typeof val === 'string' && val.indexOf(LU_PREFIX) === 0;
  }

  function postToParent(msg) {
    if (!isEmbedded) return;
    try {
      window.parent.postMessage(msg, origin);
    } catch (e) {
      // Ignore cross-origin/detached parent errors
    }
  }

  function snapshotTrackedState(state) {
    var todos = {};
    var personalItemIds = {};
    var habits = {};
    var goals = {};
    var focusIds = {};

    (state.items || []).forEach(function (it) {
      if (isLuId(it.uid) && it.uid.indexOf('levelup:todo:') === 0) {
        todos[it.uid] = {
          todoId: it.uid.slice('levelup:todo:'.length),
          done: !!it.done,
          date: it.date || null,
          time: it.time == null ? null : it.time,
          dur: it.dur == null ? null : it.dur,
          title: it.title || '',
        };
      } else if (it && it.id) {
        personalItemIds[it.id] = true;
      }
    });

    (state.habits || []).forEach(function (hb) {
      if (isLuId(hb.id) && hb.id.indexOf('levelup:habit:') === 0) {
        habits[hb.id] = {
          habitId: hb.id.slice('levelup:habit:'.length),
          log: Object.assign({}, hb.log || {}),
        };
      }
    });

    (state.goals || []).forEach(function (g) {
      if (isLuId(g.id) && g.id.indexOf('levelup:goal:') === 0) {
        goals[g.id] = {
          goalId: g.id.slice('levelup:goal:'.length),
          done: !!g.done,
        };
      }
    });

    ((state.focus && state.focus.sessions) || []).forEach(function (f) {
      if (f && f.id) focusIds[f.id] = true;
    });

    return { todos: todos, personalItemIds: personalItemIds, habits: habits, goals: goals, focusIds: focusIds };
  }

  function minutesToHHMM(mins) {
    if (mins == null || !isFinite(mins)) return undefined;
    var clamped = Math.max(0, Math.min(1439, Math.round(mins)));
    var hh = String(Math.floor(clamped / 60)).padStart(2, '0');
    var mm = String(clamped % 60).padStart(2, '0');
    return hh + ':' + mm;
  }

  function computePayloadSig(payload) {
    try {
      return JSON.stringify({
        p: payload.profile,
        t: payload.todayStr,
        i: payload.items,
        h: payload.habits,
        g: payload.goals,
        st: payload.streaks,
        f: payload.focus,
        b: payload.books,
        sl: payload.sleep,
      });
    } catch (e) {
      return '';
    }
  }

  function applySyncPayload(payload) {
    if (!payload || typeof payload !== 'object' || !S) return;
    var nextSig = computePayloadSig(payload);
    if (nextSig && nextSig === lastPayloadSig && syncCount > 0) {
      return;
    }
    var isFirstSync = syncCount === 0;
    isApplyingSync = true;
    try {
      S.change(
        function (s) {
          // 1. Profile hydration (skip onboarding & align sleepGoal / name)
          var p = payload.profile || {};
          if (typeof p.name === 'string' && p.name.trim()) {
            s.profile.name = p.name.trim().slice(0, 60);
          }
          s.profile.setup = true;
          if (typeof p.sleepGoal === 'number' && p.sleepGoal >= 60 && p.sleepGoal <= 960) {
            s.profile.sleepGoal = Math.round(p.sleepGoal);
          }
          if (Array.isArray(p.lengths) && p.lengths.length === 3) {
            s.profile.lengths = p.lengths.map(function (v) {
              return Math.max(5, Math.min(300, Math.round(v)));
            });
          }
          if (p.weekStart === 0 || p.weekStart === 1 || p.weekStart === 6) {
            s.profile.weekStart = p.weekStart;
          }
          if (typeof p.rolloverMinutes === 'number' && isFinite(p.rolloverMinutes) && p.rolloverMinutes >= 0 && p.rolloverMinutes <= 720) {
            rolloverMinutes = Math.round(p.rolloverMinutes);
          }

          // 2. Non-destructive merge for calendar/plan items (keep all non-levelup items)
          if (Array.isArray(payload.items)) {
            var personalItems = (s.items || []).filter(function (it) {
              return !isLuId(it.uid);
            });
            var existingByUid = {};
            (s.items || []).forEach(function (it) {
              if (isLuId(it.uid)) existingByUid[it.uid] = it;
            });
            var mergedItems = payload.items.map(function (incoming) {
              var prev = existingByUid[incoming.uid];
              var merged = Object.assign({}, incoming, {
                id: prev ? prev.id : incoming.id,
              });
              // Preserve user-added notes/steps if incoming has none
              if (!merged.note && prev && prev.note) merged.note = prev.note;
              if ((!merged.checks || !merged.checks.length) && prev && prev.checks && prev.checks.length) {
                merged.checks = prev.checks;
              }
              return merged;
            });
            s.items = personalItems.concat(mergedItems);
          }

          // 3. Non-destructive merge for habits (keep personal habits)
          if (Array.isArray(payload.habits)) {
            var personalHabits = (s.habits || []).filter(function (hb) {
              return !isLuId(hb.id);
            });
            var existingHabitById = {};
            (s.habits || []).forEach(function (hb) {
              if (isLuId(hb.id)) existingHabitById[hb.id] = hb;
            });
            var mergedHabits = payload.habits.map(function (incoming) {
              var prev = existingHabitById[incoming.id];
              var nextLog = {};
              // Preserve prior months from existing log so past history isn't wiped on month rollover
              if (prev && prev.log && incoming.activeMonthKey) {
                Object.keys(prev.log).forEach(function (dk) {
                  if (dk.slice(0, 7) !== incoming.activeMonthKey) {
                    nextLog[dk] = prev.log[dk];
                  }
                });
              }
              Object.keys(incoming.log || {}).forEach(function (dk) {
                if (incoming.log[dk]) nextLog[dk] = 1;
              });
              return {
                id: incoming.id,
                name: incoming.name,
                area: (prev && prev.area) || incoming.area || 'work',
                days: Array.isArray(incoming.days) ? incoming.days : [0, 1, 2, 3, 4, 5, 6],
                created: (prev && prev.created) || incoming.created || D.fromDate(new Date()),
                log: nextLog,
              };
            });
            s.habits = personalHabits.concat(mergedHabits);
          }

          // 4. Non-destructive merge for goals (keep personal goals)
          if (Array.isArray(payload.goals)) {
            var personalGoals = (s.goals || []).filter(function (g) {
              return !isLuId(g.id);
            });
            var existingGoalById = {};
            (s.goals || []).forEach(function (g) {
              if (isLuId(g.id)) existingGoalById[g.id] = g;
            });
            var mergedGoals = payload.goals.map(function (incoming) {
              var prev = existingGoalById[incoming.id];
              return Object.assign({}, incoming, {
                why: incoming.why || (prev && prev.why) || '',
                marks: (prev && prev.marks) || incoming.marks || {},
              });
            });
            s.goals = personalGoals.concat(mergedGoals);
          }

          // 5. Non-destructive merge for streaks (keep personal streaks)
          if (Array.isArray(payload.streaks)) {
            var personalStreaks = (s.streaks || []).filter(function (st) {
              return !isLuId(st.id);
            });
            s.streaks = personalStreaks.concat(payload.streaks);
          }

          // 6. Non-destructive merge for focus sessions (keep personal timer sessions!)
          if (payload.focus && Array.isArray(payload.focus.sessions)) {
            var personalSessions = ((s.focus && s.focus.sessions) || []).filter(function (f) {
              return !isLuId(f.id);
            });
            s.focus.sessions = personalSessions.concat(payload.focus.sessions);
          }

          // 7. Non-destructive merge for Reading shelf active subject chapters
          if (Array.isArray(payload.books)) {
            var personalBooks = (s.books || []).filter(function (bk) {
              return !isLuId(bk.id);
            });
            var existingBookById = {};
            (s.books || []).forEach(function (bk) {
              if (isLuId(bk.id)) existingBookById[bk.id] = bk;
            });
            var mergedBooks = payload.books.map(function (incoming) {
              var prev = existingBookById[incoming.id];
              return Object.assign({}, incoming, {
                notes: (prev && prev.notes) || incoming.notes || [],
                look: prev && prev.look != null ? prev.look : incoming.look,
              });
            });
            s.books = personalBooks.concat(mergedBooks);
          }

          // 8. Non-destructive merge for sleep records (LevelUp fills dates it tracks; personal entries survive)
          if (payload.sleep && typeof payload.sleep === 'object') {
            s.sleep = s.sleep || {};
            Object.keys(payload.sleep).forEach(function (dk) {
              var rec = payload.sleep[dk];
              if (D && D.isDateStr(dk) && rec && rec.min > 0 && rec.min <= 1440) {
                s.sleep[dk] = { min: Math.round(rec.min) };
              }
            });
          }

          // Normalize once on initial sync only so subsequent incremental syncs stay sub-millisecond
          if (isFirstSync) {
            var normalized = S.normalize(s);
            Object.keys(normalized).forEach(function (k) {
              s[k] = normalized[k];
            });
          }
        },
        { why: 'levelup-sync' },
      );

      syncCount += 1;
      lastPayloadSig = nextSig;
      lastSyncedSnapshot = snapshotTrackedState(S.get());
      // Seed emittedFocusIds & emittedCreateIds so historical items are never echoed back on first open
      Object.keys(lastSyncedSnapshot.focusIds).forEach(function (id) {
        emittedFocusIds[id] = true;
      });
      if (isFirstSync) {
        Object.keys(lastSyncedSnapshot.personalItemIds).forEach(function (id) {
          emittedCreateIds[id] = true;
        });
      }
    } finally {
      isApplyingSync = false;
    }

    if (WP.app && WP.app.newDay && WP.app.newDay()) {
      // Logical day shifted to match LevelUp rolloverTime; newDay already redrew views
    }
    postToParent({
      type: 'LIFEOS_SYNC_ACK',
      syncCount: syncCount,
      namespace: S.ns || 'guest',
    });
    scheduleProgressSnapshot(false);
  }

  function computeProgressSnapshot() {
    if (!S || !WP.app || !WP.app.today || !WP.app.dayScore) return null;
    try {
      var date = WP.app.today();
      var st = S.get();
      var p = st.profile || {};
      var ds = WP.app.dayScore(date);
      if (!ds || !ds.areas) return null;

      function areaSummary(key) {
        var entry = ds.areas[key] || { lines: [], v: null };
        var lns = Array.isArray(entry.lines) ? entry.lines : [];
        return {
          percent: entry.v == null ? null : Math.max(0, Math.min(100, Math.round(entry.v * 100))),
          done: lns.filter(function (l) { return l && l.v >= 0.999; }).length,
          total: lns.length,
        };
      }

      var occ = WP.app.occurrences ? WP.app.occurrences(date) : [];
      var tasksTotal = 0, tasksDone = 0;
      occ.forEach(function (o) {
        if (o && o.item && !o.item.wk) {
          tasksTotal += 1;
          if (o.done) tasksDone += 1;
        }
      });

      var habitsTotal = 0, habitsDone = 0;
      (st.habits || []).forEach(function (hb) {
        if (D && D.scheduled && D.scheduled(hb, date)) {
          habitsTotal += 1;
          if (hb.log && hb.log[date]) habitsDone += 1;
        }
      });

      var focusMinutesToday = ((st.focus && st.focus.sessions) || []).reduce(function (acc, f) {
        return acc + (f && f.date === date ? Math.max(0, Number(f.minutes) || 0) : 0);
      }, 0);

      var sleepMin = st.sleep && st.sleep[date] && st.sleep[date].min > 0 ? Math.round(st.sleep[date].min) : null;
      var sleepGoalMin = p.sleepGoal >= 60 ? Math.round(p.sleepGoal) : 420;

      var waterMl = WP.app.waterOn ? WP.app.waterOn(date) : 0;
      var waterLabel = waterMl > 0 && WP.app.fmtWater ? (WP.app.fmtWater(waterMl, true) + ' water') : undefined;

      var workoutLabel;
      if (WP.train && WP.train.sessionOn) {
        var wo = WP.train.sessionOn(st.workout, date);
        if (wo && wo.sets && wo.sets.length) workoutLabel = wo.sets.length + ' sets';
      }

      var suppsDue = (st.supps || []).filter(function (q) { return WP.kit && WP.kit.suppDue && WP.kit.suppDue(q, date); });
      var suppsDone = suppsDue.filter(function (q) { return q.log && q.log[date]; }).length;
      var suppsLabel = suppsDue.length ? (suppsDone + '/' + suppsDue.length + ' supps') : undefined;

      var pagesRead = WP.kit && WP.kit.readOn ? WP.kit.readOn(st.books || [], date) : 0;
      var readingLabel = pagesRead > 0
        ? (p.readGoal ? (pagesRead + '/' + p.readGoal + 'p read') : (pagesRead + 'p read'))
        : undefined;

      var jr = st.journal && st.journal[date];
      var journalDone = !!(jr && (jr.text || jr.mood));

      var talkedCount = (st.people || []).filter(function (q) { return q.log && q.log[date]; }).length;
      var peopleLabel = talkedCount > 0 ? (talkedCount + ' connected') : undefined;

      var personalEntriesCount =
        (st.items || []).filter(function (x) { return !isLuId(x.uid); }).length +
        (st.habits || []).filter(function (x) { return !isLuId(x.id); }).length +
        (st.goals || []).filter(function (x) { return !isLuId(x.id); }).length +
        (st.books || []).filter(function (x) { return !isLuId(x.id); }).length +
        suppsDue.length +
        ((st.workout && st.workout.sessions) || []).length +
        (st.people || []).length +
        (waterMl > 0 ? 1 : 0) +
        (journalDone ? 1 : 0);

      var snap = {
        date: date,
        updatedAt: Date.now(),
        overallPercent: ds.shown != null ? ds.shown : 0,
        areas: {
          body: areaSummary('body'),
          mind: areaSummary('mind'),
          work: areaSummary('work'),
          people: areaSummary('people'),
        },
        tasksDone: tasksDone,
        tasksTotal: tasksTotal,
        habitsDone: habitsDone,
        habitsTotal: habitsTotal,
        focusMinutesToday: Math.round(focusMinutesToday),
        sleepMinutesToday: sleepMin,
        sleepGoalMinutes: sleepGoalMin,
        waterLabel: waterLabel,
        workoutLabel: workoutLabel,
        suppsLabel: suppsLabel,
        readingLabel: readingLabel,
        journalDone: journalDone,
        peopleLabel: peopleLabel,
        personalEntriesCount: personalEntriesCount,
      };

      try {
        localStorage.setItem(((S && S.baseKey) || 'lifeOS.v1') + '.summary', JSON.stringify(snap));
      } catch (e) {}

      return snap;
    } catch (e) {
      return null;
    }
  }

  function emitProgressSnapshot() {
    if (progressTimer) {
      clearTimeout(progressTimer);
      progressTimer = null;
    }
    var snap = computeProgressSnapshot();
    if (snap) {
      postToParent({
        type: 'LIFEOS_PROGRESS_SNAPSHOT',
        progress: snap,
      });
    }
    return snap;
  }

  function scheduleProgressSnapshot(immediate) {
    if (immediate) {
      emitProgressSnapshot();
      return;
    }
    if (progressTimer) clearTimeout(progressTimer);
    progressTimer = setTimeout(function () {
      progressTimer = null;
      emitProgressSnapshot();
    }, 100);
  }

  function handleLocalChange(why) {
    if (isApplyingSync || why === 'levelup-sync' || why === 'status' || why === 'remote') {
      if (why === 'remote') {
        lastSyncedSnapshot = snapshotTrackedState(S.get());
        scheduleProgressSnapshot(false);
      }
      return;
    }
    if (!lastSyncedSnapshot || !isEmbedded) {
      scheduleProgressSnapshot(false);
      return;
    }

    var next = snapshotTrackedState(S.get());
    var prev = lastSyncedSnapshot;
    lastSyncedSnapshot = next;

    // 0. Brand-new personal items (including scheduled workouts like "workout at 7") created in Life OS
    //    -> create personal Todo in LevelUp Study + Google Calendar
    var currentItems = S.get().items || [];
    currentItems.forEach(function (it) {
      if (!it || !it.id || isLuId(it.uid)) return;
      if (!String(it.title || '').trim()) return;
      if ((prev.personalItemIds && prev.personalItemIds[it.id]) || emittedCreateIds[it.id]) return;
      emittedCreateIds[it.id] = true;
      var dateStr = it.date || null;
      var startIso = dateStr && it.time != null ? dateStr + 'T' + minutesToHHMM(it.time) + ':00' : undefined;
      postToParent({
        type: 'LIFEOS_ACTION',
        action: {
          kind: 'CREATE_TODO',
          clientItemId: String(it.id),
          title: String(it.title).trim().slice(0, 140),
          dateScheduled: dateStr,
          startTime: startIso,
          durationMinutes: it.dur != null && it.dur >= 15 ? Math.min(720, Math.round(it.dur)) : 60,
          completed: !!it.done,
          repeat: it.rep || null,
        },
      });
    });

    // 1. Todo completion & reschedule diffs
    Object.keys(next.todos).forEach(function (uid) {
      var cur = next.todos[uid];
      var old = prev.todos[uid];
      if (!old) return;

      if (cur.done !== old.done) {
        postToParent({
          type: 'LIFEOS_ACTION',
          action: {
            kind: 'TOGGLE_TODO',
            todoId: cur.todoId,
            completed: cur.done,
          },
        });
      }

      if (cur.date !== old.date || cur.time !== old.time || cur.dur !== old.dur) {
        postToParent({
          type: 'LIFEOS_ACTION',
          action: {
            kind: 'RESCHEDULE_TODO',
            todoId: cur.todoId,
            dateScheduled: cur.date,
            startTime: cur.date && cur.time != null ? cur.date + 'T' + minutesToHHMM(cur.time) + ':00' : undefined,
            durationMinutes: cur.dur != null ? cur.dur : undefined,
          },
        });
      }
    });

    // 2. Habit day toggles
    Object.keys(next.habits).forEach(function (hid) {
      var cur = next.habits[hid];
      var old = prev.habits[hid];
      if (!old) return;
      var allDays = {};
      Object.keys(cur.log).forEach(function (k) { allDays[k] = true; });
      Object.keys(old.log).forEach(function (k) { allDays[k] = true; });
      Object.keys(allDays).forEach(function (dateStr) {
        var wasOn = !!old.log[dateStr];
        var isOn = !!cur.log[dateStr];
        if (wasOn !== isOn) {
          postToParent({
            type: 'LIFEOS_ACTION',
            action: {
              kind: 'TOGGLE_HABIT_DAY',
              habitId: cur.habitId,
              date: dateStr,
              completed: isOn,
            },
          });
        }
      });
    });

    // 3. Goal completion toggles
    Object.keys(next.goals).forEach(function (gid) {
      var cur = next.goals[gid];
      var old = prev.goals[gid];
      if (!old) return;
      if (cur.done !== old.done) {
        postToParent({
          type: 'LIFEOS_ACTION',
          action: {
            kind: 'TOGGLE_GOAL',
            goalId: cur.goalId,
            completed: cur.done,
          },
        });
      }
    });

    // 4. Newly logged personal focus timer sessions -> grant LevelUp focus credit
    var sessions = (S.get().focus && S.get().focus.sessions) || [];
    sessions.forEach(function (sess) {
      if (!sess || !sess.id || isLuId(sess.id)) return;
      if (prev.focusIds[sess.id] || emittedFocusIds[sess.id]) return;
      emittedFocusIds[sess.id] = true;
      postToParent({
        type: 'LIFEOS_ACTION',
        action: {
          kind: 'LOG_FOCUS_SESSION',
          sessionId: String(sess.id),
          minutes: Math.max(1, Math.round(Number(sess.minutes) || 0)),
          date: sess.date,
          label: sess.label || '',
        },
      });
    });

    scheduleProgressSnapshot(false);
  }

  function onMessage(event) {
    if (event.origin !== origin) return;
    if (isEmbedded && event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'LEVELUP_SYNC_SNAPSHOT' && data.payload) {
      applySyncPayload(data.payload);
    } else if (data.type === 'LEVELUP_ITEM_LINKED' && typeof data.clientItemId === 'string' && typeof data.uid === 'string' && isLuId(data.uid)) {
      isApplyingSync = true;
      try {
        S.change(function (s) {
          var hit = (s.items || []).filter(function (it) { return String(it.id) === data.clientItemId; })[0];
          if (hit && !isLuId(hit.uid)) {
            hit.uid = data.uid;
          }
        }, { why: 'levelup-sync' });
        lastSyncedSnapshot = snapshotTrackedState(S.get());
      } finally {
        isApplyingSync = false;
      }
    } else if (data.type === 'LEVELUP_AI_STATUS') {
      var nextEnabled = !!data.enabled;
      if (aiEnabled !== nextEnabled) {
        aiEnabled = nextEnabled;
        aiStatusListeners.slice().forEach(function (fn) {
          try { fn(aiEnabled); } catch (e) {}
        });
      }
    } else if (data.type === 'LEVELUP_AI_RESPONSE' && typeof data.requestId === 'string') {
      var entry = aiPending[data.requestId];
      if (entry) {
        clearTimeout(entry.timer);
        delete aiPending[data.requestId];
        entry.resolve({
          ok: !!data.ok,
          reason: data.reason,
          data: data.data,
          error: data.error,
        });
      }
    } else if (data.type === 'LEVELUP_NAVIGATE' && typeof data.view === 'string') {
      if (WP.app && WP.app.views && WP.app.views[data.view]) {
        WP.app.go(data.view, { quiet: true });
      }
    }
  }

  WP.bridge = {
    initBeforeStart: function () {
      if (S) {
        lastSyncedSnapshot = snapshotTrackedState(S.get());
        Object.keys(lastSyncedSnapshot.focusIds).forEach(function (id) {
          emittedFocusIds[id] = true;
        });
        Object.keys(lastSyncedSnapshot.personalItemIds).forEach(function (id) {
          emittedCreateIds[id] = true;
        });
        S.on(handleLocalChange);
      }
      window.addEventListener('message', onMessage);
    },
    afterStart: function () {
      emitProgressSnapshot();
      postToParent({
        type: 'LIFEOS_READY',
        namespace: (S && S.ns) || 'guest',
      });
    },
    getProgressSnapshot: computeProgressSnapshot,
    close: function () {
      emitProgressSnapshot();
      postToParent({ type: 'LIFEOS_CLOSE' });
    },
    getToday: function () {
      if (!D) return '';
      return D.fromDate(new Date(Date.now() - rolloverMinutes * 60000));
    },
    applySyncPayload: applySyncPayload,
    ai: {
      isEnabled: function () { return aiEnabled; },
      onStatus: function (fn) {
        if (typeof fn !== 'function') return function () {};
        aiStatusListeners.push(fn);
        return function () {
          var idx = aiStatusListeners.indexOf(fn);
          if (idx >= 0) aiStatusListeners.splice(idx, 1);
        };
      },
      ask: function (kind, text, context) {
        if (!isEmbedded || !aiEnabled) {
          return Promise.resolve({ ok: false, reason: 'no_key' });
        }
        var requestId = 'req_' + (++aiSeq) + '_' + Date.now().toString(36);
        return new Promise(function (resolve) {
          var timer = setTimeout(function () {
            if (aiPending[requestId]) {
              delete aiPending[requestId];
              resolve({ ok: false, reason: 'timeout' });
            }
          }, 26000);
          aiPending[requestId] = { resolve: resolve, timer: timer };
          postToParent({
            type: 'LIFEOS_AI_REQUEST',
            requestId: requestId,
            kind: kind,
            text: String(text || '').slice(0, 600),
            context: context || {},
          });
        });
      },
    },
    getStats: function () {
      var st = S ? S.get() : null;
      return {
        namespace: (S && S.ns) || 'guest',
        syncCount: syncCount,
        embedded: isEmbedded,
        itemsCount: st ? st.items.length : 0,
        levelupItemsCount: st ? st.items.filter(function (i) { return isLuId(i.uid); }).length : 0,
        habitsCount: st ? st.habits.length : 0,
        goalsCount: st ? st.goals.length : 0,
        streaksCount: st ? st.streaks.length : 0,
        focusSessionsCount: st ? st.focus.sessions.length : 0,
        sleepDatesCount: st ? Object.keys(st.sleep || {}).length : 0,
        booksCount: st ? st.books.length : 0,
        view: (WP.app && WP.app.ui && WP.app.ui.view) || 'today',
      };
    },
  };
})();
