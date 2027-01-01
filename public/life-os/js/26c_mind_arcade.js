/* Mind Hub: Spaced-Repetition Lessons (21 built-in + 3 tracks), Brain Mix (Reaction / Memory /
   Flanker Focus + sleep correlation), Arcade Skill Games (Echo, Clash, Last Stand), Meditation.
   Lives alongside Life OS's existing Reading shelf in the Mind tab group. */
(function () {
  'use strict';
  var WP = (window.WP = window.WP || {});
  var A = WP.app, h = A.h, icon = A.icon, D = WP.dates, S = WP.store, LI = WP.li;

  var KN = { Mind: 'Psychology', AI: 'AI & Building', Biz: 'Business AI' };
  var lessonState = { s: 'home', L: null, Q: [], i: 0, r: 0, back: false };
  var sparkState = { mode: 'idea', prompt: '', busy: false, result: null, err: '', savedBrain: false, savedLesson: false, addedTasks: {} };
  var sparkStatusWired = false;
  var arcStop = null, arcResult = null;
  var bmActive = false, bmTimer = 0, bmCleanup = null, bmLastPractice = null;

  function stopArcade() {
    if (arcStop) { try { arcStop(); } catch (e) {} arcStop = null; }
  }
  function stopBrainMix() {
    bmActive = false;
    clearTimeout(bmTimer);
    if (bmCleanup) { try { bmCleanup(); } catch (e) {} bmCleanup = null; }
  }
  function mix(arr) {
    var a = arr.slice();
    for (var i = a.length; i > 1; i--) {
      var j = (Math.random() * i--) | 0;
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function median(arr) {
    if (!arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /* ---- 1. LESSONS (lazy loads learn.js) ---- */
  function allLessons() {
    var made = ((S.get().learn && S.get().learn.made) || []).filter(function (l) {
      return l && l.id && l.t && Array.isArray(l.b) && Array.isArray(l.q) && l.q.length > 0;
    });
    return (window.LESSONS || []).concat(made);
  }

  A.views.lessons = {
    render: function (box) {
      var s = S.get();
      var ln = s.learn || { got: {}, made: [], best: {}, track: 'Mind' };
      var trk = KN[ln.track] ? ln.track : 'Mind';
      var t = A.today();

      if (!window.LESSONS) {
        A.patch(box, h('div.pageview', null, h('div.bar', null, h('h1.title', { text: 'Lessons' })), h('section.panel.glass.lens', null, h('p.dim', { text: 'Loading lessons\u2026' }))));
        WP.lazy.loadLearn().then(function () { if (A.ui.view === 'lessons') A.render(); }).catch(function () {});
        return;
      }

      var list = allLessons();
      var got = ln.got || {};
      var nextL = list.filter(function (l) { return l.k === trk && !got[l.id]; })[0];
      var dueL = list.filter(function (l) { return got[l.id] && got[l.id].due <= t; });
      var learnedCount = Object.keys(got).length;
      var masteredCount = Object.keys(got).filter(function (id) { return got[id].n >= 3; }).length;

      var card;
      if (lessonState.s === 'read' && lessonState.L) {
        var L = lessonState.L;
        card = h('section.panel.glass.lens', { key: 'l-read' },
          h('div.head', null, h('h2', { text: KN[L.k] || 'Lesson' }), h('button.btn.small', { type: 'button', text: 'Close', onclick: function () { lessonState = { s: 'home' }; A.render(); } })),
          h('h3', { style: 'font-size:1.35rem;color:#fff;margin-bottom:.6rem', text: L.t }),
          L.b.map(function (para, i) { return h('p', { key: i, style: 'margin-bottom:.7rem;line-height:1.58;max-width:44rem', text: para }); }),
          h('div.row-actions', { style: 'margin-top:.5rem' },
            h('button.btn.solid', { type: 'button', text: 'Quiz me', 'data-fk': 'ls-quiz', onclick: function () {
              lessonState = { s: 'quiz', L: L, back: false, i: 0, r: 0, Q: L.q.map(function (q) { return { L: L, q: q, o: mix([0, 1, 2]), p: null }; }) };
              A.render();
            } })));
      } else if (lessonState.s === 'quiz') {
        var c = lessonState.Q[lessonState.i];
        var q = c.q;
        card = h('section.panel.glass.lens', { key: 'l-quiz' },
          h('div.head', null, h('h2', { text: lessonState.back ? 'Recall Review' : 'Quiz' }), h('span.meta', { text: (lessonState.i + 1) + ' of ' + lessonState.Q.length })),
          lessonState.back ? h('p.dim', { style: 'margin-bottom:.4rem', text: 'From \u201c' + c.L.t + '\u201d' }) : null,
          h('h3', { style: 'font-size:1.18rem;color:#fff', text: q[0] }),
          h('div.li-opts', null, c.o.map(function (idx) {
            var cls = c.p == null ? '' : (idx === q[2] ? 'yes' : idx === c.p ? 'no' : 'off');
            return h('button', { type: 'button', key: idx, class: cls, disabled: c.p != null, onclick: function () { c.p = idx; A.render(); } }, q[1][idx] + (c.p != null && idx === q[2] ? ' \u2713' : c.p === idx ? ' \u2715' : ''));
          })),
          c.p != null ? [
            h('p', { key: 'why', role: 'status', style: 'margin-bottom:.6rem;color:var(--second)', text: (c.p === q[2] ? 'Yes. ' : 'Not quite. ') + q[3] }),
            h('button.btn.solid', { key: 'nxt', type: 'button', text: lessonState.i + 1 < lessonState.Q.length ? 'Next' : 'Finish', onclick: function () {
              if (lessonState.i + 1 < lessonState.Q.length) { lessonState.i++; A.render(); return; }
              var right = lessonState.Q.filter(function (x) { return x.p === x.q[2]; }).length;
              A.change(function (st) {
                st.learn.got = st.learn.got || {};
                if (lessonState.back) {
                  lessonState.Q.forEach(function (item) {
                    var prev = st.learn.got[item.L.id]; if (!prev) return;
                    var nxt = LI.sm2Next(prev.n, item.p === item.q[2], t);
                    st.learn.got[item.L.id] = { d: t, n: nxt.n, due: nxt.due, s: prev.s };
                  });
                } else {
                  var nxt0 = LI.sm2Next(0, right === lessonState.Q.length, t);
                  st.learn.got[lessonState.L.id] = { d: t, n: st.learn.got[lessonState.L.id] ? st.learn.got[lessonState.L.id].n : 0, due: nxt0.due, s: right };
                  var lh = (st.habits || []).filter(function (hb) { return /^learn|read/i.test(hb.name); })[0];
                  if (lh) lh.log[t] = 1;
                }
              });
              lessonState.r = right; lessonState.s = 'end'; A.render();
            } })
          ] : null);
      } else if (lessonState.s === 'end') {
        card = h('section.panel.glass.lens', { key: 'l-end' },
          h('div.head', null, h('h2', { text: lessonState.back ? 'Recall complete' : 'Lesson complete' })),
          h('p.li-big', { text: lessonState.r + ' of ' + lessonState.Q.length + ' right' }),
          h('p.dim', { style: 'margin:.5rem 0 .85rem', text: 'Scheduled with spaced repetition (1, 3, 7, 21, 60 days) as you keep recalling it.' }),
          h('button.btn.solid', { type: 'button', text: 'Done', onclick: function () { lessonState = { s: 'home' }; A.render(); } }));
      } else {
        card = h('section.panel.glass.lens', { key: 'l-home' },
          h('div.head', null, h('h2', { text: 'Today\u2019s lesson' }), h('span.meta', { text: list.length + ' total' })),
          h('div.seg', { role: 'group', 'aria-label': 'Lesson track', style: 'margin-bottom:.85rem' }, Object.keys(KN).map(function (k) {
            return h('button', { type: 'button', key: k, text: KN[k], 'aria-pressed': String(k === trk), onclick: function () { A.change(function (st) { st.learn.track = k; }); } });
          })),
          nextL ? [
            h('h3', { key: 't', style: 'font-size:1.3rem;color:#fff;margin-bottom:.35rem', text: nextL.t }),
            h('p.dim', { key: 'p', style: 'margin-bottom:.85rem;line-height:1.5', text: nextL.b[0].slice(0, 210) + (nextL.b[0].length > 210 ? '\u2026' : '') }),
            h('div.row-actions', { key: 'r' },
              h('button.btn.solid', { type: 'button', text: 'Start (~3 min)', 'data-fk': 'ls-start', onclick: function () { lessonState = { s: 'read', L: nextL }; A.render(); } }),
              dueL.length ? h('button.btn', { type: 'button', text: 'Recall ' + dueL.length + ' due', onclick: function () {
                lessonState = { s: 'quiz', back: true, i: 0, r: 0, Q: mix(dueL).slice(0, 8).map(function (L) { return { L: L, q: L.q[(got[L.id].n) % L.q.length], o: mix([0, 1, 2]), p: null }; }) };
                A.render();
              } }) : null)
          ] : h('p.dim', { text: 'You completed every built-in ' + KN[trk] + ' lesson! Switch tracks above or review any idea on the right.' }));
      }

      var knownCard = h('section.panel.glass.lens', { key: 'l-know' },
        h('div.head', null, h('h2', { text: 'What you know' }), h('span.meta', { text: masteredCount + ' locked in' })),
        h('p.li-big', null, learnedCount + ' ', h('small', { text: learnedCount === 1 ? 'idea learned' : 'ideas learned' })),
        h('ul.list.scroll', { style: 'max-height:20rem;margin-top:.65rem' }, list.filter(function (l) { return got[l.id]; }).reverse().map(function (l) {
          var st = got[l.id];
          return h('li.item', { key: l.id },
            h('button.li-tick', { type: 'button', onclick: function () { lessonState = { s: 'read', L: l }; A.render(); } },
              h('b', { text: l.t }),
              h('span.li-dots', { style: 'margin-left:auto', 'aria-label': Math.min(4, st.n) + ' of 4 mastery' }, [1, 2, 3, 4].map(function (i) { return h('i' + (st.n >= i ? '.on' : '')); }))));
        })));

      var sparkCard = null;
      if (WP.bridge && WP.bridge.ai && WP.bridge.ai.isEnabled()) {
        if (!sparkStatusWired && WP.bridge.ai.onStatus) {
          sparkStatusWired = true;
          WP.bridge.ai.onStatus(function () { if (A.ui.view === 'lessons') A.render(); });
        }
        var sparkModes = [
          ['idea', 'New Idea'],
          ['plan', 'Unstuck Plan'],
          ['lesson', 'Deep Lesson'],
          ['ask', 'Ask']
        ];
        var sparkInput = h('input.field', {
          type: 'text',
          maxlength: 400,
          value: sparkState.prompt,
          'data-fk': 'li-spark-in',
          'aria-label': 'Topic or question for Ideas and Productivity',
          placeholder: sparkState.mode === 'lesson'
            ? 'Topic to turn into a micro-lesson (e.g. Second-order thinking)'
            : sparkState.mode === 'plan'
              ? 'Goal to break into steps (e.g. Master Electrostatics this week)'
              : 'Ask for a fresh idea, mental model, or focus tactic\u2026',
          oninput: function () { sparkState.prompt = this.value; }
        });
        var runSpark = function (e) {
          if (e) e.preventDefault();
          if (sparkState.busy) return;
          var liveInp = (this && this.querySelector && this.querySelector('[data-fk="li-spark-in"]')) || document.querySelector('[data-fk="li-spark-in"]');
          var q = String((liveInp && liveInp.value) || sparkState.prompt || '').trim() || (sparkState.mode === 'idea' ? 'Give me one fresh productivity idea for ' + (KN[trk] || 'deep focus') : '');
          if (!q) return;
          sparkState.prompt = q;
          sparkState.busy = true;
          sparkState.err = '';
          sparkState.result = null;
          sparkState.savedBrain = false;
          sparkState.savedLesson = false;
          sparkState.addedTasks = {};
          A.render();
          WP.bridge.ai.ask('mind_spark', q, { today: t, track: trk, mode: sparkState.mode }).then(function (resp) {
            sparkState.busy = false;
            if (resp && resp.ok && resp.data) {
              sparkState.result = resp.data;
            } else {
              sparkState.err = (resp && resp.reason === 'offline')
                ? 'You are offline right now. Your 21 built-in lessons remain available.'
                : 'Could not generate a response right now. Try a shorter prompt.';
            }
            if (A.ui.view === 'lessons') A.render();
          }).catch(function () {
            sparkState.busy = false;
            sparkState.err = 'Could not generate a response right now.';
            if (A.ui.view === 'lessons') A.render();
          });
        };
        var res = sparkState.result;
        sparkCard = h('section.panel.glass.lens.li-spark-card', { key: 'l-spark', 'data-fk': 'li-spark-panel' },
          h('div.head', null, h('h2', { text: 'Ideas & Productivity' }), h('span.meta', { text: KN[trk] || 'Mind' })),
          h('div.seg', { role: 'group', 'aria-label': 'Idea mode' }, sparkModes.map(function (pm) {
            return h('button', {
              type: 'button', key: pm[0], text: pm[1], 'data-fk': 'li-sp-' + pm[0],
              'aria-pressed': String(sparkState.mode === pm[0]),
              onclick: function () { sparkState.mode = pm[0]; sparkState.err = ''; A.render(); }
            });
          })),
          h('form.inline-add', { onsubmit: runSpark },
            sparkInput,
            h('button.btn.solid', { type: 'submit', disabled: sparkState.busy, 'data-fk': 'li-spark-go', text: sparkState.busy ? 'Thinking\u2026' : 'Generate' })),
          sparkState.err ? h('p.dim', { role: 'status', text: sparkState.err }) : null,
          res ? h('div.li-spark-out', { key: 'sp-out' },
            h('h3', { style: 'color:#fff;font-size:1.08rem', text: res.title || 'Idea' }),
            h('p.li-spark-body', { text: res.body || '' }),
            h('div.row-actions', null,
              WP.brain && WP.brain.addIdea ? h('button.btn.small', {
                type: 'button', disabled: sparkState.savedBrain, 'data-fk': 'li-spark-brain',
                text: sparkState.savedBrain ? 'Saved to Brain' : 'Save to Brain',
                onclick: function () {
                  var targetGrp = sparkState.mode === 'plan' ? 'goals' : trk === 'Biz' ? 'business' : 'decisions';
                  if (WP.brain.addIdea(res.title, res.body, targetGrp)) {
                    sparkState.savedBrain = true;
                    A.toast('Saved to Brain Galaxy.');
                    A.render();
                  }
                }
              }) : null,
              res.lesson ? h('button.btn.small.solid', {
                type: 'button', disabled: sparkState.savedLesson, 'data-fk': 'li-spark-lesson',
                text: sparkState.savedLesson ? 'Lesson saved' : 'Save & Review Lesson',
                onclick: function () {
                  A.change(function (st) {
                    st.learn.made = st.learn.made || [];
                    st.learn.made.push(res.lesson);
                  });
                  sparkState.savedLesson = true;
                  lessonState = { s: 'read', L: res.lesson };
                  A.toast('Lesson added to spaced repetition.');
                  A.render();
                }
              }) : null),
            Array.isArray(res.suggestedTasks) && res.suggestedTasks.length ? h('div.li-spark-tasks', null,
              res.suggestedTasks.map(function (tk, idx) {
                var added = !!sparkState.addedTasks[idx];
                return h('button.btn.small', {
                  type: 'button', key: idx, disabled: added, 'data-fk': 'li-spark-task-' + idx,
                  text: added ? ('Added: ' + tk.title) : ('+ Task: ' + tk.title),
                  onclick: function () {
                    A.change(function (st) {
                      st.items.push({
                        id: S.uid(),
                        title: String(tk.title || '').slice(0, 120),
                        date: tk.date || t,
                        time: tk.time == null ? null : tk.time,
                        dur: tk.dur || 60,
                        done: false
                      });
                    });
                    sparkState.addedTasks[idx] = true;
                    A.toast('Added to Today & synced to LevelUp Calendar.');
                    A.render();
                  }
                });
              })) : null) : null);
      }

      A.patch(box, h('div.pageview', null,
        h('div.bar', null, h('h1.title.fadein', { text: 'Mind & Lessons' })),
        h('div.li-mind-grid', null, card, knownCard),
        sparkCard));
    }
  };

  /* ---- 2. BRAIN MIX (Reaction / Memory / Flanker Focus + sleep correlation) ---- */
  function startBrainMix(host) {
    stopBrainMix();
    bmActive = true;
    var rts = [], memBest = 2, memMiss = 0, memN = 3, flRes = [];

    function setContent(title, sub, bodyEl) {
      host.replaceChildren(
        h('div.head', null, h('h2', { text: title }), h('button.btn.small', { type: 'button', text: 'Stop', onclick: function () { stopBrainMix(); A.render(); } })),
        h('p.dim', { style: 'margin-bottom:.75rem', text: sub }),
        bodyEl
      );
    }

    function phase1Intro() {
      if (!bmActive) return;
      setContent('1 of 3: Reaction', 'Wait for the pad to light up, then tap immediately (5 rounds).',
        h('button.li-pad', { type: 'button', text: 'Tap to start', onclick: phase1Round }));
    }
    function phase1Round() {
      if (!bmActive) return;
      if (rts.length >= 5) { phase2Intro(); return; }
      var lit = false, t0 = 0;
      var pad = h('button.li-pad', { type: 'button', text: 'Wait\u2026' });
      pad.onclick = function () {
        if (!bmActive) return;
        if (!lit) { clearTimeout(bmTimer); pad.textContent = 'Too early! Restarting round\u2026'; bmTimer = setTimeout(phase1Round, 800); return; }
        rts.push(Math.max(90, performance.now() - t0));
        pad.classList.remove('lit');
        pad.textContent = Math.round(rts[rts.length - 1]) + ' ms';
        bmTimer = setTimeout(phase1Round, 550);
      };
      setContent('1 of 3: Reaction', 'Round ' + (rts.length + 1) + ' of 5', pad);
      bmTimer = setTimeout(function () {
        if (!bmActive) return;
        lit = true; pad.classList.add('lit'); pad.textContent = 'NOW!'; t0 = performance.now();
      }, 1100 + Math.random() * 1900);
    }

    function phase2Intro() {
      if (!bmActive) return;
      setContent('2 of 3: Memory', 'Memorize the lit tiles, then tap them after they go dark.',
        h('button.li-pad', { type: 'button', text: 'Start Memory', onclick: phase2Round }));
    }
    function phase2Round() {
      if (!bmActive) return;
      if (memMiss >= 2 || memN > 10) { phase3Intro(); return; }
      var pick = mix([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]).slice(0, memN);
      var on = {}; pick.forEach(function (i) { on[i] = true; });
      var left = {}; pick.forEach(function (i) { left[i] = true; });
      var leftCount = memN, interactive = false;
      var btns = [];
      for (var i = 0; i < 16; i++) {
        (function (idx) {
          var b = h('button', { type: 'button', class: on[idx] ? 'lit' : '', 'aria-label': 'Tile ' + (idx + 1) });
          b.onclick = function () {
            if (!interactive || !bmActive) return;
            if (left[idx]) {
              delete left[idx]; leftCount--; b.classList.add('lit');
              if (leftCount === 0) { memBest = memN; memN++; interactive = false; bmTimer = setTimeout(phase2Round, 450); }
            } else if (!on[idx]) {
              interactive = false; memMiss++; b.classList.add('no');
              pick.forEach(function (p) { btns[p].classList.add('lit'); });
              bmTimer = setTimeout(phase2Round, 900);
            }
          };
          btns.push(b);
        })(i);
      }
      setContent('2 of 3: Memory', memN + ' tiles \u00b7 ' + (memMiss ? '1 miss left' : 'Watch carefully'), h('div.li-tiles', null, btns));
      bmTimer = setTimeout(function () {
        if (!bmActive) return;
        btns.forEach(function (b) { b.classList.remove('lit'); });
        interactive = true;
      }, 900 + memN * 140);
    }

    function phase3Intro() {
      if (!bmActive) return;
      setContent('3 of 3: Focus', 'Which way does the MIDDLE arrow point? 14 quick rounds (keys or tap).',
        h('button.li-pad', { type: 'button', text: 'Start Focus', onclick: function () { phase3Round(0); } }));
    }
    function phase3Round(idx) {
      if (!bmActive) return;
      if (idx >= 14) { finish(); return; }
      var dir = Math.random() < 0.5 ? 'l' : 'r';
      var same = idx % 2 === 0;
      var flank = same ? dir : (dir === 'l' ? 'r' : 'l');
      var sym = function (x) { return x === 'l' ? '\u2039' : '\u203a'; };
      var t0 = performance.now();
      var answered = false;
      function answer(v) {
        if (answered || !bmActive) return;
        answered = true;
        window.removeEventListener('keydown', onKey);
        flRes.push([v === dir, performance.now() - t0]);
        bmTimer = setTimeout(function () { phase3Round(idx + 1); }, 220);
      }
      function onKey(e) {
        if (e.key === 'ArrowLeft') answer('l');
        else if (e.key === 'ArrowRight') answer('r');
      }
      bmCleanup = function () { window.removeEventListener('keydown', onKey); };
      window.addEventListener('keydown', onKey);
      setContent('3 of 3: Focus', 'Round ' + (idx + 1) + ' of 14', h('div', null,
        h('p.li-arr', { text: sym(flank) + sym(flank) + sym(dir) + sym(flank) + sym(flank) }),
        h('div.li-lr', null,
          h('button', { type: 'button', text: '\u2039', 'aria-label': 'Left', onclick: function () { answer('l'); } }),
          h('button', { type: 'button', text: '\u203a', 'aria-label': 'Right', onclick: function () { answer('r'); } }))));
      bmTimer = setTimeout(function () { answer('late'); }, 2500);
    }

    function finish() {
      stopBrainMix();
      var good = flRes.filter(function (x) { return x[0]; });
      var rec = {
        rt: Math.round(median(rts)),
        mem: memBest,
        acc: flRes.length ? Math.round((good.length / flRes.length) * 100) / 100 : 0,
        ft: Math.round(good.length ? median(good.map(function (x) { return x[1]; })) : 2500),
        dev: 'keys'
      };
      rec.score = LI.brainScore(rec);
      var t = A.today();
      if (!S.get().brainMix[t]) {
        A.change(function (st) { st.brainMix[t] = rec; });
      } else {
        bmLastPractice = rec;
      }
      A.render();
    }
    phase1Intro();
  }

  A.views.brainmix = {
    render: function (box) {
      var s = S.get();
      var t = A.today();
      var cur = bmLastPractice || (s.brainMix && s.brainMix[t]);
      var good = [], short = [];
      Object.keys(s.brainMix || {}).forEach(function (dk) {
        var slp = s.sleep && s.sleep[dk];
        if (slp && slp.min) (slp.min >= 420 ? good : short).push(s.brainMix[dk].score);
      });
      var avg = function (a) { return Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length); };
      var host = h('section.panel.glass.lens', { key: 'bm-host' });

      if (!bmActive) {
        A.patch(host,
          h('div.head', { key: 'h' }, h('h2', { text: 'Daily Brain Mix' }), h('span.meta', { text: '~3 min benchmark' })),
          cur ? [
            h('p.li-big', { key: 'sc' }, cur.score + ' ', h('small', { text: 'of 100' + (bmLastPractice ? ' (practice)' : '') })),
            h('p.dim', { key: 'dt', style: 'margin:.4rem 0 .85rem', text: 'Reaction ' + cur.rt + ' ms \u00b7 Memory ' + cur.mem + ' tiles \u00b7 Focus ' + Math.round(cur.acc * 100) + '% at ' + cur.ft + ' ms' }),
            h('button.btn', { key: 'go', type: 'button', text: 'Play again for practice', onclick: function () { startBrainMix(host); } })
          ] : [
            h('p.dim', { key: 'i', style: 'margin-bottom:.85rem', text: 'Measure reaction speed, spatial memory span, and flanker focus. Your first run each day is saved and correlated with sleep.' }),
            h('button.btn.solid', { key: 'go', type: 'button', text: 'Play today\u2019s mix', 'data-fk': 'bm-start', onclick: function () { startBrainMix(host); } })
          ],
          h('p.dim', { key: 'ft', style: 'margin-top:.85rem;font-size:.82rem', text: 'Internal scale only — compare only with yourself on this device.' }));
      }

      var sleepCard = h('section.panel.glass.lens', { key: 'bm-slp' },
        h('div.head', null, h('h2', { text: 'Sleep Correlation' })),
        h('p.dim', { text: good.length > 2 && short.length > 2 ? 'You average ' + avg(good) + ' after 7h+ sleep vs ' + avg(short) + ' after less.' : 'After 3 runs on 7h+ sleep and 3 on short sleep, this compares them automatically.' }),
        h('div.li-trend', { id: 'bm-tr', 'data-own': 1, style: 'margin-top:.8rem' }));

      A.patch(box, h('div.pageview', null,
        h('div.bar', null, h('h1.title.fadein', { text: 'Brain Mix' })),
        h('div.li-mind-grid', null, host, sleepCard)));

      setTimeout(function () {
        var tr = box.querySelector('#bm-tr');
        if (!tr || !WP.bodyExt) return;
        var days = [];
        for (var i = 13; i >= 0; i--) days.push(D.addDays(t, -i));
        function pts(fn) { return days.map(function (dk) { var v = fn(s.brainMix[dk]); return v != null ? { date: new Date(dk + 'T12:00:00'), value: v } : null; }).filter(Boolean); }
        WP.bodyExt.renderTrend(tr, 'bm-tr', [
          { name: 'Score', fmt: function (x) { return Math.round(x) + '/100'; }, pts: pts(function (x) { return x && x.score; }) },
          { name: 'Reaction', fmt: function (x) { return Math.round(x) + ' ms'; }, pts: pts(function (x) { return x && x.rt; }) },
          { name: 'Memory', fmt: function (x) { return x + ' tiles'; }, pts: pts(function (x) { return x && x.mem; }) }
        ]);
      }, 0);
    }
  };

  /* ---- 3. ARCADE (lazy loads games.js: Echo, Clash, Last Stand) ---- */
  A.views.arcade = {
    render: function (box) {
      if (!window.GAMES) {
        A.patch(box, h('div.pageview', null, h('div.bar', null, h('h1.title', { text: 'Arcade' })), h('section.panel.glass.lens', null, h('p.dim', { text: 'Loading games\u2026' }))));
        WP.lazy.loadGames().then(function () { if (A.ui.view === 'arcade') A.render(); }).catch(function () {});
        return;
      }
      var stage = h('section.panel.glass.lens', { key: 'arc-stage', 'data-own': 1 });
      var bests = (S.get().learn && S.get().learn.best) || {};

      function drawMenu() {
        stopArcade();
        var games = window.GAMES || [];
        A.patch(stage,
          arcResult ? h('div', { key: 'res', style: 'margin-bottom:1rem;padding:.8rem;border-radius:.85rem;background:rgba(var(--rgb),.14);border:1px solid rgba(var(--rgb),.4)' },
            h('p.li-big', null, arcResult.score + ' ', h('small', { text: arcResult.unit + (arcResult.isBest ? ' \u00b7 NEW BEST!' : '') })),
            h('p.dim', { text: arcResult.detail || '' })) : null,
          h('div.li-arc-list', { key: 'list' }, games.map(function (g) {
            return h('button', { type: 'button', key: g.id, 'data-fk': 'arc-' + g.id, onclick: function () { launch(g); } },
              h('b', { style: 'font-size:1.12rem', text: g.name }),
              h('span.dim', { style: 'font-size:.86rem', text: g.line }),
              h('em', { style: 'font-style:normal;color:var(--ac);font-size:.82rem', text: bests[g.id] ? 'Best ' + bests[g.id] + ' ' + g.unit : 'No score yet' }));
          })));
      }
      function launch(g) {
        stopArcade();
        arcResult = null;
        var wrap = h('div');
        stage.replaceChildren(
          h('div.head', null, h('h2', { text: g.name }), h('button.btn.small', { type: 'button', text: 'Stop', onclick: drawMenu })),
          wrap
        );
        var prev = bests[g.id] || 0;
        arcStop = g.start(wrap, {
          best: prev || null,
          reduced: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          done: function (res) {
            stopArcade();
            var isBest = res.score > prev;
            if (isBest) A.change(function (st) { st.learn.best = Object.assign({}, st.learn.best, (function () { var o = {}; o[g.id] = res.score; return o; })()); });
            arcResult = { score: res.score, unit: g.unit, detail: res.detail, isBest: isBest };
            drawMenu();
          }
        });
      }
      drawMenu();
      A.patch(box, h('div.pageview', null, h('div.bar', null, h('h1.title.fadein', { text: 'Arcade' })), stage));
    }
  };

  /* ---- 4. MEDITATION ---- */
  A.views.meditation = {
    render: function (box) {
      var s = S.get();
      var t = A.today();
      var medMap = s.meditation || {};
      var todayList = medMap[t] || [];
      var sumToday = todayList.reduce(function (a, x) { return a + x.min; }, 0);
      var days = [], weekSum = 0;
      for (var i = 6; i >= 0; i--) {
        var dk = D.addDays(t, -i);
        var mins = (medMap[dk] || []).reduce(function (a, x) { return a + x.min; }, 0);
        weekSum += mins;
        days.push({ dk: dk, min: mins, lab: D.DAY_SHORT[new Date(dk + 'T12:00:00').getDay()].slice(0, 1) });
      }
      var maxM = Math.max(10, Math.max.apply(null, days.map(function (x) { return x.min; })));
      var streak = 0, cur = t;
      for (var k = 0; k < 365; k++) {
        if ((medMap[cur] || []).length) { streak++; cur = D.addDays(cur, -1); }
        else if (cur === t) cur = D.addDays(cur, -1);
        else break;
      }

      function addMed(min) {
        A.change(function (st) {
          (st.meditation[t] = st.meditation[t] || []).push({ id: S.uid(), min: min, at: Date.now() });
          var mh = (st.habits || []).filter(function (hb) { return /meditat/i.test(hb.name); })[0];
          if (mh) mh.log[t] = 1;
        });
        A.toast('Meditated ' + min + ' min');
      }

      A.patch(box, h('div.pageview', null,
        h('div.bar', null, h('h1.title.fadein', { text: 'Meditation' })),
        h('section.panel.glass.lens', { style: 'max-width:44rem' },
          h('div.head', null, h('h2', { text: Math.round(sumToday) + ' min today' }), h('span.meta', { text: Math.round(weekSum) + ' min last 7 days' })),
          h('p.dim', { style: 'margin-bottom:.8rem', text: streak > 1 ? streak + ' days in a row' : streak ? 'Keep it going tomorrow' : 'Tap after you sit, or type "meditated 12 min" on Today.' }),
          h('div.li-bars7', { role: 'img', 'aria-label': 'Meditation minutes last 7 days' }, days.map(function (d) {
            return h('div' + (d.dk === t ? '.now' : ''), { key: d.dk },
              h('i', { style: 'height:' + (d.min ? Math.max(10, (100 * d.min) / maxM) : 0) + '%' }),
              h('small.dim', { text: d.lab }));
          })),
          h('div.row-actions', { style: 'margin:.9rem 0' }, [5, 10, 20, 30].map(function (m) {
            return h('button.btn.solid', { type: 'button', key: m, 'data-fk': 'med-' + m, text: '+ ' + m + ' min', onclick: function () { addMed(m); } });
          })),
          h('ul.list', null, todayList.map(function (x) {
            return h('li.item', { key: x.id },
              h('span.item-title', { text: LI.r1(x.min) + ' min' }),
              h('button.icon-btn.small', { type: 'button', 'aria-label': 'Remove meditation entry', onclick: function () {
                A.change(function (st) { st.meditation[t] = (st.meditation[t] || []).filter(function (y) { return y.id !== x.id; }); if (!st.meditation[t].length) delete st.meditation[t]; });
              } }, icon('x')));
          })))));
    }
  };
})();
