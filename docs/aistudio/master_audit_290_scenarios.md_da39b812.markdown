# LevelUp Study (Tracker 360) — Master Full-Codebase Audit & 290 Real-Student Scenario Report

**Commit Audited:** `9ba114e` (`origin/main`)  
**Scope:** 100% of production source files read line-by-line (8 audit passes) + **290 newly authored, executable real-student scenarios** + **129 baseline regression tests** (**419 total automated test cases executed**)

---

## 1. Executive Summary

| Check | Result |
|---|---|
| **Baseline Test Suite (`npm test`)** | **129 / 129 PASSED** (9 existing test files) |
| **New Real-Student Scenario Suite (`src/__tests__/scenarios/`)** | **169 PASSED / 121 FAILED** out of **290 executed** |
| **Combined Test Cases Executed** | **419 total** (**298 passed**, **121 failed** — every failure reproduces a real production defect) |
| **Static Line-by-Line Code Audit** | Every `.ts`, `.tsx`, `.css`, `.rules`, `server.ts`, and `api/index.ts` file read 100% line-by-line |
| **Audit Findings (raw per-subsystem counts)** | **31+ CRITICAL**, **120+ HIGH**, **140+ MEDIUM**, **75+ LOW** (overlapping cross-file defects such as `levelup_active_uid` vs `levelup_active_namespace` appear in multiple subsystem reports) |

### Subsystem Audit Breakdown

| Subsystem Audited | Files | Critical | High | Medium | Low | Total |
|---|---:|---:|---:|---:|---:|---:|
| Direct Core (`AppContext`, `utils`, `goalPresets`, `Store`, `HallOfFame`) | 5 | 2 | 12 | 9 | 3 | **26** *(see §2)* |
| Core Shell & Pages (`App`, `main`, `History`, `Protocols`, `Missions`, `Rivals`, `Strategy`, overlays/timers/shell) | 19 | 4 | 18 | 21 | 19 | **62** |
| Dashboard, `JeeSessionLogger`, `StudyCalendar` | 3 | 8 | 15 | 14 | 5 | **42** |
| Core Pages & Analytics (`Syllabus`, `Analytics`, `Profile`, `Settings`, `Onboarding`, `GoalPaceSelector`, `CoachAnalysisModal`) | 7 | 7 | 26 | 32 | 7 | **72** |
| Tracker 360 / BacklogHQ (`BacklogHQ`, 6 components, 6 libs) | 13 | 4 | 14 | 14 | 9 | **41** |
| AI Mentor & Offline Coach Engine (all AI & Coach modules/widgets) | 43 | 3 | 12 | 13 | 7 | **35** |
| Sync, Auth, Calendar, StudyBlock, Hooks, Backend (`server.ts`, `api/index.ts`, `firestore.rules`) | 20 | 1 | 16 | 30 | 16 | **63** |
| UI Primitives & `index.css` | 13 | 4 | 14 | 10 | 10 | **38** |

> [!CAUTION]
> **Top 10 Showstopper Issues (Verified in Code & Live Scenarios)**
> 1. **`levelup_active_uid` vs `levelup_active_namespace` mismatch** ([AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L636) vs [utils.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/utils.ts#L343)): `getActiveStorageNamespace()` **always returns `"guest"`** for signed-in users (`S051`–`S055` FAIL), causing cross-account leaks of settings, backlog plan, start date, rollover time, and tour state.
> 2. **Infinite XP Exploits (4 separate paths)**: Dashboard Quick Log ephemeral state ([Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L740-L742)), Uncheck→Re-check→`JeeSessionLogger` ([Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1289-L1328)), Syllabus lecture toggle off/on (`S083` FAIL, [taskContract.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/taskContract.ts#L173-L175)), and `ImmersiveTimer` `sessionStorage` clock/endTime editing ([ImmersiveTimer.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/ImmersiveTimer.tsx#L31-L43)).
> 3. **Refresh Token Leak to Web JS**: `POST /api/auth/google/exchange` trusts client-supplied `client_platform: "capacitor"` ([server.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/server.ts#L270-L281), [api/index.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/api/index.ts#L1372-L1418)).
> 4. **Cross-Account Gemini API Key & Chat Leak**: `levelup_gemini_api_key`, `levelup_ai_mentor_config_v1`, `levelup_ai_daily_briefing_v1`, and `levelup_ai_chat_threads_v1` are un-namespaced and never cleared on logout (`S242` FAIL, [aiConfigStore.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/ai/aiConfigStore.ts#L3-L6)).
> 5. **AI Mentor 100× Percentage & 10× Severity Corruption**: Gemini receives `Severity Axes (0-100): Overall=8.5` (actually `8.5/10` burnout) and `TaskCompletion=1%` (actually `100%`) (`S231`–`S232` FAIL, [studentContextBuilder.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/ai/studentContextBuilder.ts#L375-L378)).
> 6. **Sleep Safety Firewall Bypassed in 4 Places**: `CoachAnalysisModal` coerces `0h` sleep to `7h GREEN` ([CoachAnalysisModal.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/CoachAnalysisModal.tsx#L127-L130)); `Protocols` appends a 32nd `lifeMetrics` slot so `LiveDayOverlay` reads Day 0 (`sleep=0`, false RED!) ([Protocols.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Protocols.tsx#L183-L193)); `studentContextBuilder` reads Day 31 placeholder (`S233` FAIL); `engine.ts` double-counts today's sleep (`S193` FAIL).
> 7. **React 19 Empty-Array Cloud Wipe Race**: `handleAddTask`, `handleStartBacklog`, and `deleteTodo` mutate a local snapshot variable inside `setTodos(prev => ...)` and pass it to `saveStateToCloudNow` in a microtask — can overwrite `todos: []` in Firestore ([Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1091-L1358)).
> 8. **Tracker 360 Data Loss**: 1-click starter presets create a 0-lecture plan AND wipe today's tasks & Google Calendar events ([BacklogHQ.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/BacklogHQ.tsx#L465-L527)); `recalculateRoadmap` & `syncRoadmap` tombstone **non-backlog personal tasks** (`S174`, `S177`, `S180` FAIL); `legacy1` signature collision deletes Final Mastery Practice & Revisions (`S165`–`S168` FAIL); `"Thermodynamics"` collides across Physics & Chemistry (`S170` FAIL).
> 9. **Boss Day 100% Broken**: Triple date-format mismatch (`YYYY-MM-DD` vs `.toDateString()`) + `pendingBossDayBonus` never read/redeemed + `bossDayCompleted` never set `true` ([AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L2770-L2944), [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L2122)).
> 10. **ErrorBoundary Recovery & Premature Onboarding Trap**: `ErrorBoundary` repairs the dead unscoped `"jee_tracker_state"` key ([ErrorBoundary.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/ErrorBoundary.tsx#L52-L99)); `forceLoaded` (1.2s) launches New User Wizard over returning users before async cloud sync (2.5s) / native hydration (3.0s) finishes ([App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L296-L390)).

---

## 2. Deep-Dive Findings by Real-Student Flow

### A. Login, Auth, New User Onboarding & Settings
- **Auth & Logout**: `deleteUserAccountAndCloudData` swallows both `deleteDoc` and `user.delete()` errors and returns `true` ([firebase.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/firebase.ts#L1241-L1271)). `connectGoogleCalendarOffline` can attach Account B's Google Calendar to Account A's Firebase user if `signInWithCredential` fails ([firebase.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/firebase.ts#L1007-L1039)). `refreshGoogleToken` returns the exact rejected 401 token until T-0s ([firebase.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/firebase.ts#L893-L895)). `https://levelupstudy.vercel.app` redirect URI omits `/api/auth/google/callback` ([firebase.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/firebase.ts#L399)).
- **Onboarding & NEET**: `NewUserOnboardingWizard` Step 5 lacks `min` date and Step 6 hides `exceedsMaxLimit` warning when `compact=true` — changing the exam date after choosing Custom `10 h/d` silently saves `900,000 XP` (`76.9 h/day`!). NEET students can choose `NEET` but `Syllabus`, `Analytics`, `Profile`, `reconciliation.ts` (`S049`–`S050`), and AI prompts remain strictly PCM/JEE with no Biology tab or add-chapter UI.
- **Settings**: `handleSave()` never calls `setCachedRolloverTime(rolloverTime)` ([Settings.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Settings.tsx#L394-L416)). `getRolloverOffsetHours("05:30")` drops `:30` (`S066` FAIL) and clamps `22:00` to `12:00`. `"Save Configuration"` button for Section 01 is buried inside Section 05. Typing in `Player Name` triggers the blocking Name Setup Modal on empty string. `Deep Sync` reports success in Guest mode without touching Firestore. Hold-to-delete (`20s`) has no `onTouchCancel`/`onPointerCancel` or unmount cleanup.

### B. Dashboard Data Entries & Exact Ripple Effects
- **Quick Log (`Made Notes` / `Practiced 10-20 Qs` / `Homework Done`)**: Ephemeral `useState(false)` only — awards XP with **zero** ripple to `questionsSolved`, `practiceSessions`, `accuracy`, `speedScore`, `hoursStudiedToday`, `loggedTasksToday`, or `history`. Resets on tab switch/refresh.
- **Add Task**: `customDuration` hardcoded to `105` (dead defaults); `addToCalendar` catch block blames `"rate limit"` for 401/offline; 00:00–03:00 AM slot scheduled in yesterday's past ([studyBlock.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/studyBlock.ts#L275-L277)); React 19 snapshot wipe race.
- **Complete / Uncheck Task (`toggleTodo`)**: Does not award/revoke XP directly; opens `JeeSessionLogger` which **crashes on `"Personal"` tasks** ([JeeSessionLogger.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/JeeSessionLogger.tsx#L237)), **double-awards XP** (time XP + `logSession` question XP), overwrites `accuracy` with a conflicting formula without updating `status`/`confidence`, accepts `hours="0"` (giving 100% Speed Score), and leaks stale `dppStatus`/`errorCounts` between logs.
- **Delete Task**: Tombstone omits `updatedAt`, ignores `deleteCalendarEvent` boolean return, skips `deleteGoogleTask` if calendar event is local/missing, and can wipe `todos: []` via React 19 updater race.
- **Drag & Drop Reorder**: Missing `-1` guard, `updatedAt`, and immediate cloud save.
- **Edit Task**: **Does not exist** on Dashboard or `SortableTodoItem`.
- **Deep Focus / Immersive Timer**: Un-memoized `onComplete` causes timer drift; stale `triggerBreach` closure increments breaches forever; hold-to-abort lacks `onTouchCancel`; `CLAIM XP` button lacks double-click guard; completing a 90m Deep Focus **silently overwrites** a higher active boost.

### C. All Tabs Status
- **Syllabus**: `"Thermodynamics"` cross-subject collision ([Syllabus.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Syllabus.tsx#L585-L638)); `chapter.lectures` schema contradiction (count vs %); `S083` infinite XP exploit; `S084` `"Lecture 1"` completing `"Lecture 10"`; `S085` `lectureNumber: null` coerced to `0`; no add/edit/delete/search UI; `chapter.pyq` permanently `0%`; `allBacklogs` counts future roadmap tasks as pending backlogs.
- **Analytics**: Excludes today's live `hoursStudiedToday`/`xpGainedToday` (consistent 6h/day student sees **`-14%` red** Week-over-Week!); unweighted EMA accuracy (`1/1` + `40/100` = **`88%`** instead of `40.6%`!); mistake pie chart weights sessions instead of wrong questions (`40/42` Conceptual shown as `67%` Silly!); `speedScore` penalizes JEE Main (`65`) & JEE Adv (`42`) while calling slow NEET pace (`35 Q/hr`) `"Excellent!"`; Physics+Chem `"Thermodynamics"` merged; `sleepTime || 6.0` erases sleep debt; `ContributionSkyline` crashes on `null` items and ignores logical rollover date.
- **History**: Unsorted/un-deduplicated; runs 14-stage `generateDeterministicCoachReport` inline per card on every render; UTC vs local date shift (`S097` FAIL); no search/filter/edit/undo/pagination; crashes if `completedTasks` is non-array; `Next Rank: 25000 / 1 XP` at Level 100+.
- **Protocols**: Appends duplicate 32nd `lifeMetrics` slot breaking `LiveDayOverlay`; habit month switch wipes prior month; future days clickable; `YAxis [0,16]` clips `16.5–24h`; logging sleep on a fresh day creates a `0h / 0 XP` `"Missed"` history row.
- **Tracker 360 / BacklogHQ**: 41 verified defects (detailed in `S146`–`S185` — 23 failed live!). Empty plan graded `COMFORTABLE/98`, `MAX_PLAN_HORIZON_DAYS=730` drops chapters silently past day 730, `studyBlockStart`/`End` ignored (always `09:00 AM`), `EXTEND_DEADLINE` extends from past deadline, `"Mastery of Calculus"` & `"Electrostatics Part 2"` regex collisions, `exportPdf` strips Unicode math (`−`, `→`) and overflows on 4th subject.
- **Store**: `Streak Freeze` (1,000 XP) **does nothing** (`S035` FAIL); display cost diverges from charged cost after 20 uses (`12,625,584` shown vs `1,662,628` charged, `S028` FAIL) and hits `Infinity` at high uses (`S029` FAIL); `uses` never resets daily; `store_items`/`arcade_*` un-namespaced across accounts; double-click overspend race; disposed Arcade Keys resurrect on sync (`S038` FAIL); `"XP Multiplier Statue"` is vanity-only.
- **Profile**: Fallback `handleSaveSchedule` silently deletes overlapping tasks; `NUKE ACCOUNT DATA (20s)` skips `"DELETE"` confirmation; badges aren't persisted (`Century Crusader` resets to `0/100` daily!); `Chapter Mastery` averages `(pyq + acc + lecCount)/3`; `tempName` stale after Settings rename.
- **Missions / Rivals / HallOfFame / Strategy (Mocked/Broken)**:
  - **`HallOfFame.tsx`**: **100% static hardcoded mock data** — never imports `useAppContext()`; Global/Regional/Friends tabs render the exact same 5 fake entries.
  - **`Rivals.tsx`**: **Fake random leaderboard** mutating module-level constants every 5s; **unreachable route** (`App.tsx:1557` renders `<BacklogHQ />` for `'rivals'`!).
  - **`Missions.tsx`**: `toggleQuest` bypasses `updateTask` (0 XP awarded!); `"CONSISTENCY TRACKER"` card is 100% hardcoded with a dead button.
  - **`Strategy.tsx`**: Unrouted static design doc advertising non-existent Supabase/Redis, iOS Screen Time locks, and `$9/mo` Pro Pass.

### D. AI Mentor & Deterministic Coach Engine
- **Context & Prompt Safety**: `S231`–`S236` all failed live! Severity mislabeled `0-100` instead of `0-10`; completion percentages off by `100×`; Day 31 `lifeMetrics` masks `4h` sleep as `7.0h GREEN`; `0%` accuracy chapters dropped; newline/header injection inside `playerName`/`todo.text`; overdue non-backlog tasks invisible; `sanitizePromptDelimiterTags` misses attributed `<student_telemetry role="system">` (`S247` FAIL); long 100-message threads hit `802 KB > 512 KB` (`S245` FAIL); `loadChatThreads` accepts `null` message elements (`S244` FAIL).
- **Coach Engine**: `adaptAppContextToCoachInput` maps `isMissed: true` to `hours: 0` instead of `null` — **disengagement detection is completely dead** (`S187` FAIL); throws on Firestore Timestamp dates (`S188` FAIL); `generateDeterministicCoachReport` silently drops `examDate`, `targetSleepHours`, `scheduleProfile`, `completedTasks`, `plannedTasks`; `selectPrimaryMission` hardcodes `"Physics: Laws of Motion at 16:00"` (`S218` FAIL) and assigns Tier-3 `M10_STRETCH_SET` to novices (`S219` FAIL); BKT `errorTotals` exceeds wrong count (`S200` FAIL) and inflates `distinctDays` (`S202` FAIL); `retentionModel` turns `halfLifeDays` into `NaN` on ISO timestamps (`S203` FAIL); `migrateMentorState` strips `subject`/`chapter` (`S220` FAIL); `sanitizeHistoryArray` throws on `null` (`S221` FAIL); `SpacedMemoryWidget` overwrites `lastRetrievalDate` before `onRetrieval` (half-life never expands) and hardcodes `"2026-09-15"`.

### E. What Happens at Level 100 & After Level 100?
Exact verified behavior across every surface when a student hits **Level 100 (`800,000 XP`)** and pushes past it (`900k → 1.2M → 100M → Infinity`):
1. **Hard cap at Level 100** in [utils.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/utils.ts#L11-L55): `getLevelFromXp` returns `100`, `getLevelProgress` returns `100`, `getRankInfo(100)` returns `{ rank: 'God Tier', title: 'IIT Legend 🏆' }`. There is **no prestige system, Level 101+, or post-100 reward tier**.
2. **Cap mismatch across layers (`S010`, `S023` FAIL)**: `utils.ts` caps at `100`, while `backupSchema.ts`, `reconciliation.ts`, `firebase.ts`, and `firestore.rules` allow `level` up to **`10,000`** (and `firestore.rules` comment says `200`). Syncing a `level: 150` snapshot stays `150` in `reconciliation.ts`.
3. **Broken History "Next Rank" bar (`S011` FAIL)**: `getXpForLevel(101) === getXpForLevel(100) === 800,000`, so [History.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/History.tsx#L76-L80) renders **`Level 100 — Next Rank: 25000 / 1 XP`**.
4. **Overflow reset bug (`S012` FAIL)**: Non-finite `Infinity` XP resets the player from God Tier straight back to **Level 1**.
5. **Onboarding minimum goal bug (`S006` FAIL)**: At `totalXpGoal = 1000`, `getXpForLevel(2..4)` floor to `0`, so **1 XP jumps straight from Level 1 to Level 5**.
6. **Dashboard `level === 100` strict check**: If an imported/synced profile has `level > 100`, Dashboard drops `"MAX"` and leaves ring progress unguarded.
7. **Rivals overflow (`S021` FAIL)**: At `800,000 XP`, `userScore = 40,200` on a 300-point Mock Test leaderboard while banner still claims `"He is currently 1 points ahead"`.
8. **Protocols**: Still recommends `"Optimal Target: 8 hrs/day"` even when `remainingXp === 0`.
9. **AI Mentor**: `0h/day` required is labeled `ON_TRACK`, and `0.5h/day` is labeled `AHEAD`.
10. **LiveDayOverlay**: Hardcodes `800,000 - xp` instead of `totalXpGoal`, clamping `dailyXpRequired` to `100 XP/day`.
11. **HallOfFame**: Always shows the user stuck at hardcoded `LVL 42 / 45,000 XP`.

### F. UI Primitives, Light Mode & Styling
- **`src/index.css`**: `:root` (light mode) sets pure black `--background: oklch(0 0 0)` with white `--foreground`, colliding with light cards/muted surfaces; `body.is-scrolling * { pointer-events: none !important; }` kills touch taps during scroll; zero `@media (prefers-reduced-motion: reduce)` rule; custom classes sit outside `@layer utilities` overriding Tailwind classes.
- **`liquid-glass-button.tsx`**: `asChild` crashes Radix `<Slot>` (`React.Children.only`); `MetalButton` swallows touch/mouse handlers, ignores `disabled`, and lacks focus ring.
- **`slider.tsx`**: `data-horizontal:` / `data-vertical:` fail to match Base UI's `data-orientation`, collapsing tracks to `0px` height and duplicating scalar thumbs.
- **`lunar-gravity-card.tsx` / `shader-animation.tsx` / `web-gl-shader.tsx`**: Remote GitHub/HDR textures crash offline; unguarded WebGL2 creation crashes low-end Android; undisposed textures/contexts leak memory; `shader-animation` divides by zero (`NaN` flashes) and doesn't cap DPR.
- **`contribution-skyline.tsx`**: Crashes on `null` items or huge `Math.max(...dates)` spreads; tooltip clipped by `overflow-hidden`; invalid dates add hours to today.

---

## 3. Prioritized Remediation Roadmap

1. **P0 — Security & Data Loss (Fix Immediately)**
   - Remove trust in `client_platform: "capacitor"` in `server.ts` / `api/index.ts`; harden `isSensitiveStorageKey` (`levelup_active_namespace`, `*_id_token`, `*_uid`).
   - Unify `levelup_active_uid` across `AppContext.tsx` and `utils.ts`; UID-scope AI Mentor keys, `store_items`, `arcade_*`, and clear on logout.
   - Fix React 19 state-updater snapshot wipe race in `Dashboard.tsx`; guard `ErrorBoundary` against scoped keys; gate `NewUserOnboardingWizard` on `isLoaded && (!firebaseUser || isCloudSyncComplete)`.
   - Fix Tracker 360 empty starter presets, personal-task tombstoning, `legacy1` signature collisions, and cross-subject `"Thermodynamics"` collisions.
   - Fix `deleteUserAccountAndCloudData` error swallowing and `connectGoogleCalendarOffline` account-binding mismatch.
2. **P1 — Core Correctness, Exploits & Safety**
   - Close all 4 XP exploits (Quick Log persistence, Uncheck/Re-check `xpAwarded`, Syllabus toggle ledger, `ImmersiveTimer` elapsed-time validation).
   - Fix Boss Day date format & `pendingBossDayBonus` redemption.
   - Fix all 4 Sleep Safety Firewall bypasses (`CoachAnalysisModal`, `Protocols`/`LiveDayOverlay`, `studentContextBuilder`, `engine.ts` double-count).
   - Fix AI telemetry `0-10` severity scale, `×100` percentage formatting, newline sanitization, `isMissed → null` disengagement mapping, and `Express` vs `api/index.ts` parity.
   - Fix `reconcileState` (empty `backlogPlan`, `localIsNewer` on 15 fields, `lastLocalMutationTime`, `lifeMetrics` month keying, uncheck/tombstone handling, `Biology` syllabus).
3. **P2 — Analytics Accuracy, Level 100+ & UX Polish**
   - Switch `accuracy`/`speedScore` to question-weighted metrics with exam-aware pacing (JEE Main / JEE Adv / NEET), include today's live stats in Week-over-Week, weight mistakes by wrong questions, separate subjects for `"Thermodynamics"`.
   - Implement clean post-Level-100 UX (Prestige / Paragon rank or unified cap across `utils.ts`, `History.tsx`, `backupSchema.ts`, `firestore.rules`, `Infinity → Level 100`).
   - Implement or clearly label mocked pages (`HallOfFame`, `Rivals` route fix, `Missions` XP wiring & Consistency Tracker, `Strategy`).
   - Fix light-mode `:root` tokens, `slider.tsx` orientation attributes, `liquid-glass-button` `asChild`, WebGL2 fallbacks/cleanup, and `body.is-scrolling` pointer-events lock.

---

## Per-Suite Execution Results

| Suite | Total | Passed | Failed |
|---|---:|---:|---:|
| `01_xp_level100_and_store.scenarios.test.ts` | 40 | 29 | 11 |
| `02_auth_onboarding_settings.scenarios.test.ts` | 35 | 23 | 12 |
| `03_dashboard_tasks_and_rollover.scenarios.test.ts` | 40 | 31 | 9 |
| `04_continuous_tracking_365d_and_history.scenarios.test.ts` | 30 | 13 | 17 |
| `05_tracker360_backlog.scenarios.test.ts` | 40 | 17 | 23 |
| `06_analytics_and_coach_engine.scenarios.test.ts` | 45 | 19 | 26 |
| `07_ai_mentor_and_backend_security.scenarios.test.ts` | 35 | 23 | 12 |
| `08_calendar_and_studyblock.scenarios.test.ts` | 25 | 14 | 11 |
| **TOTAL** | **290** | **169** | **121** |

## All 121 Runtime-Verified Failures (Observed vs Expected)

### `01_xp_level100_and_store.scenarios.test.ts` (11 failed)

- **FAIL** — S006: Minimum allowed onboarding goal (1,000 XP) must not skip Levels 2 & 3 on 1 XP
  - `AssertionError: expected 5 to be less than or equal to 2`
- **FAIL** — S010: Post-Level-100: Level 101+ should either unlock prestige levels OR match cap across all layers
  - `AssertionError: expected 150 to be less than or equal to 100`
- **FAIL** — S011: Post-Level-100: getXpForLevel(101) should exceed getXpForLevel(100) so Next Rank bar never divides by 1
  - `AssertionError: expected 800000 to be greater than 800000`
- **FAIL** — S012: Post-Level-100: XP overflow to Infinity must stay at Level 100, never reset to Level 1
  - `AssertionError: expected 1 to be 100 // Object.is equality`
- **FAIL** — S021: Post-Level-100: Rivals score calculation should remain bounded and not claim bot is '1 points ahead' when user leads
  - `AssertionError: expected 40200 to be less than or equal to 300`
- **FAIL** — S023: Post-Level-100: Syncing a level 150 device with a level 100 device keeps consistent level math
  - `AssertionError: expected 150 to be 100 // Object.is equality`
- **FAIL** — S028: Store displayed cost must ALWAYS match charged cost after 20+ uses
  - `AssertionError: expected 12625584 to be 1662628 // Object.is equality`
- **FAIL** — S029: Store displayed cost at extreme uses (uses=2000) must stay finite
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S033: Store balance reconciles cleanly when phone spent XP and laptop earned XP offline
  - `AssertionError: expected 35000 to be 40000 // Object.is equality`
- **FAIL** — S035: Store Streak Freeze key must be tracked in UID-scoped/reconciled state (not dropped as local-only)
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S038: Store disposing an Arcade Key removes it from unlockedItems permanently across sync
  - `AssertionError: expected [ Array(1) ] to not include 'key:XM10-AAAA-BBBB-CCCC:10:1766480000…'`

### `02_auth_onboarding_settings.scenarios.test.ts` (12 failed)

- **FAIL** — S046: Returning student whose only task was soft-deleted still shows non-meaningful vs tombstone safety
  - `AssertionError: expected undefined to be true // Object.is equality`
- **FAIL** — S049: NEET student's Biology syllabus chapters are recognized as meaningful user data
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S051: CRITICAL: Signed-in user UID namespace in utils.ts must match AppContext levelup_active_uid
  - `AssertionError: expected 'guest' to be 'studentA_uid_123' // Object.is equality`
- **FAIL** — S052: CRITICAL: getActiveExtendedSettingsKey isolates Student A settings from Guest
  - `AssertionError: expected 'app_settings_extended_guest' to be 'app_settings_extended_studentA_uid_123' // Object.is equality`
- **FAIL** — S053: CRITICAL: getActiveBacklogPlanKey isolates Student A roadmap from Guest
  - `AssertionError: expected 'jee_tracker_backlog_plan_guest' to be 'jee_tracker_backlog_plan_studentA_uid…' // Object.is equality`
- **FAIL** — S054: CRITICAL: getActiveAppStartDateKey isolates Student A start date from Guest
  - `AssertionError: expected 'levelup_app_start_date_guest' to be 'levelup_app_start_date_studentA_uid_1…' // Object.is equality`
- **FAIL** — S055: CRITICAL: getActiveTourCompletedKey without explicit uid matches active uid
  - `AssertionError: expected 'app_tour_completed_guest' to be 'app_tour_completed_studentA_uid_123' // Object.is equality`
- **FAIL** — S064: calculate8HourGoalXp uses same local end-of-day calculation for YYYY-MM-DD as computeDaysRemaining
  - `AssertionError: expected 99 to be 100 // Object.is equality`
- **FAIL** — S066: getRolloverOffsetHours preserves fractional minutes (e.g. 05:30 -> 5.5h)
  - `AssertionError: expected 5 to be close to 5.5, received difference is 0.5, but expected 0.005`
- **FAIL** — S071: isSensitiveStorageKey MUST also block levelup_active_namespace and *_id_token / legacy owner keys
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S073: Backup rejects todos with NaN/Infinity/empty IDs to prevent merge collisions
  - `AssertionError: expected [ …(3) ] to have a length of +0 but got 3`
- **FAIL** — S075: Backup accepts legacy non-string history dates (numeric epoch) without dropping entries
  - `AssertionError: expected +0 to be 1 // Object.is equality`

### `03_dashboard_tasks_and_rollover.scenarios.test.ts` (9 failed)

- **FAIL** — S079: Intentional 0-XP reminder task grants 0 XP (must not silently replace 0 with 50)
  - `AssertionError: expected 50 to be +0 // Object.is equality`
- **FAIL** — S082: Unchecking Lecture 1 from lastLectureNumber=1 sets consistent status ('gray', matching toggle contract)
  - `AssertionError: expected 'red' to be 'gray' // Object.is equality`
- **FAIL** — S083: Syllabus toggle Lec 5 -> uncheck Lec 5 -> re-check Lec 5 must NOT farm infinite XP
  - `AssertionError: expected 50 to be +0 // Object.is equality`
- **FAIL** — S084: Syllabus toggle Lecture 1 must NOT falsely complete 'Lecture 10' or 'Lecture 11'
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S085: Syllabus toggle Lecture 1 must NOT mark a DPP/Practice with lectureNumber: null as completed
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S087: Syllabus toggle handles case-insensitive chapter lookup identically to canonical toggle
  - `AssertionError: expected +0 to be 2 // Object.is equality`
- **FAIL** — S097: getStandardDateKey converts UTC ISO string for 01:00 AM IST to local calendar day
  - `AssertionError: expected '2026-12-22' to be '2026-12-23' // Object.is equality`
- **FAIL** — S109: Returning after a 90-day hiatus must NOT silently truncate days 61..88
  - `AssertionError: expected 60 to be 89 // Object.is equality`
- **FAIL** — S112: reconcilePerDayHistory handles 90-day gap without dropping days 61..89
  - `AssertionError: expected 61 to be 90 // Object.is equality`

### `04_continuous_tracking_365d_and_history.scenarios.test.ts` (17 failed)

- **FAIL** — S121: 31-slot lifeMetrics ring must NOT lose January sleep when December is logged
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S123: Multi-device sync — empty-subjects local backlogPlan must NOT wipe cloud roadmap
  - `AssertionError: expected +0 to be 1 // Object.is equality`
- **FAIL** — S124: Multi-device sync — newer cloud totalXpGoal/dailyTarget/scheduleProfile must NOT be reverted by stale laptop
  - `AssertionError: expected 800000 to be 1200000 // Object.is equality`
- **FAIL** — S125: Multi-device sync — newer lastLocalMutationTime must beat stale lastSyncTimestamp
  - `AssertionError: expected 10 to be 15 // Object.is equality`
- **FAIL** — S127: Multi-device sync — unchecking a task locally with newer updatedAt must NOT revert to completed
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S128: Multi-device sync — task deduplication prefers completed copy over incomplete duplicate
  - `AssertionError: expected [ Array(2) ] to have a length of 1 but got 2`
- **FAIL** — S129: Multi-device sync — reducing syllabus backlog locally (5 -> 1) must NOT revert to cloud's 5
  - `AssertionError: expected 5 to be 1 // Object.is equality`
- **FAIL** — S130: Multi-device sync — unlogged 0h sleep on laptop must NOT wipe phone's 7.5h sleep
  - `AssertionError: expected +0 to be 7.5 // Object.is equality`
- **FAIL** — S131: Multi-device sync — deleted habit on phone stays deleted when laptop syncs
  - `AssertionError: expected [ { id: 'h_old', …(2) } ] to have a length of +0 but got 1`
- **FAIL** — S132: Multi-device sync — deleted monthly goal on phone stays deleted when laptop syncs
  - `AssertionError: expected [ Array(1) ] to have a length of +0 but got 1`
- **FAIL** — S133: Multi-device sync — deleted practice session on phone stays deleted
  - `AssertionError: expected [ { id: 'ps1', …(7) } ] to have a length of +0 but got 1`
- **FAIL** — S134: Multi-device sync — unchecking a monthly goal locally stays unchecked on newer sync
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S135: Multi-device sync — tombstone blocks resurrection even after offline reconnect
  - `AssertionError: expected undefined to be true // Object.is equality`
- **FAIL** — S136: Multi-device sync — tombstone blocks resurrection even when older cloud marked completed
  - `AssertionError: expected undefined to be true // Object.is equality`
- **FAIL** — S137: Multi-device sync — renaming playerName back to 'Player 1' persists
  - `AssertionError: expected 'OldNick' to be 'Player 1' // Object.is equality`
- **FAIL** — S143: Multi-device sync — localStorageDump in reconcileState strips sensitive keys even on local-only branch
  - `AssertionError: expected 'AIzaFakeSecret12345678901234' to be undefined`
- **FAIL** — S144: Multi-device sync — reconciling identical snapshots produces no unexpected cloud upload churn
  - `AssertionError: expected true to be false // Object.is equality`

### `05_tracker360_backlog.scenarios.test.ts` (23 failed)

- **FAIL** — S146: Empty 0-chapter plan should NOT be graded 98/100 COMFORTABLE as if backlog is solved
  - `AssertionError: expected 'COMFORTABLE' not to be 'COMFORTABLE' // Object.is equality`
- **FAIL** — S148: calculateMetrics revision count MUST match generateRoadmap revision count for 7 lectures / revEvery 6
  - `AssertionError: expected 45 to be 90 // Object.is equality`
- **FAIL** — S149: targetDailyMinutes=0 behaves identically between calculateMetrics and generateRoadmap
  - `AssertionError: expected '2026-12-01' to be '2026-12-08' // Object.is equality`
- **FAIL** — S150: targetDailyMinutes=1440 (24h/day) caps roadmap day load to 16h/day matching calculateMetrics
  - `AssertionError: expected 1440 to be less than or equal to 1080`
- **FAIL** — S152: Duplicate selectedLectures [1, 1, 2] are deduplicated to 2 lectures, not 3
  - `AssertionError: expected 3 to be 2 // Object.is equality`
- **FAIL** — S153: qCount=0 with customDurationMinutes>0 must agree between metrics and roadmap
  - `AssertionError: expected 60 to be +0 // Object.is equality`
- **FAIL** — S154: Massive 100-chapter plan (1500+ lectures) must NOT silently drop chapters past day 730
  - `AssertionError: expected 730 to be 1500 // Object.is equality`
- **FAIL** — S155: generateTodosFromRoadmap honors Night Owl studyBlockStart (23:00–08:00), not hardcoded 09:00
  - `AssertionError: expected '2026-12-01T09:00:00' to contain 'T23:00:00'`
- **FAIL** — S157: When projectedCompletionDate > deadlineDate, bufferDaysRemaining or overdue days should report >0 overdue
  - `AssertionError: expected 0 to be greater than 0`
- **FAIL** — S162: reconstructPlanFromTodos recovers plan metadata without fabricating fake Lecture 1 for practice-only chapter
  - `AssertionError: expected 1 to be +0 // Object.is equality`
- **FAIL** — S165: Chapter named 'Mastery of Calculus' keeps Mid-Chapter Practice distinct from Mastery Practice
  - `AssertionError: expected 'final' to be 'mid' // Object.is equality`
- **FAIL** — S166: Chapter named 'Electrostatics Part 2' keeps Part 1 Revision, Part 2 Revision, and Full Revision distinct
  - `AssertionError: expected 1 to be 3 // Object.is equality`
- **FAIL** — S167: getTaskSignaturesWithLegacy for mid-practice must NOT collide with final mastery practice legacy1
  - `AssertionError: expected [ 'c1_practice_0' ] to have a length of +0 but got 1`
- **FAIL** — S168: getTaskSignaturesWithLegacy for Revision Part 1 must NOT collide with Full Chapter Revision
  - `AssertionError: expected [ 'c1_revision_0' ] to have a length of +0 but got 1`
- **FAIL** — S170: Completing Physics Thermodynamics Lecs 1-3 must NOT erase Chemistry Thermodynamics Lecs 1-3
  - `AssertionError: expected 2 to be 5 // Object.is equality`
- **FAIL** — S171: Chapter with lecturesRemaining=10 (no selectedLectures) retains Lecs 8-10 after completing 1-3 and recalculating
  - `AssertionError: expected [ 4, 5, 6, 7 ] to deeply equal [ 4, 5, 6, 7, 8, 9, 10 ]`
- **FAIL** — S172: Returning 60 days past a 30-day deadline with EXTEND_DEADLINE extends from today, not past deadline
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S173: detectMissedBacklogTasks detects legacy backlog tasks missing backlogPlanId
  - `AssertionError: expected [] to have a length of 1 but got +0`
- **FAIL** — S174: Recalculating Plan A must NOT tombstone incomplete tasks belonging to Plan B
  - `AssertionError: expected true not to be true // Object.is equality`
- **FAIL** — S177: buildTodosFromRoadmapPreservingProgress must NOT tombstone non-backlog personal tasks in window
  - `AssertionError: expected true not to be true // Object.is equality`
- **FAIL** — S179: Unchecking a task while Google Calendar sync is in flight must stay unchecked after merge
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S180: syncScheduleWithRoadmap fails closed without deleting todos when calendar fetch errors
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S182: sanitizePdfText transliterates Unicode minus (−) and arrows (→) instead of erasing them
  - `AssertionError: expected 'x 5 y' to match /x.*[-].*5/`

### `06_analytics_and_coach_engine.scenarios.test.ts` (26 failed)

- **FAIL** — S187: appContextAdapter maps isMissed=true to hours=null so Disengagement triggers after 3+ missed days
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S188: appContextAdapter handles Firestore Timestamp history date without throwing
  - `TypeError: h.date.includes is not a function`
- **FAIL** — S189: appContextAdapter clamps correct <= attempted in practiceSessions
  - `AssertionError: expected 15 to be less than or equal to 10`
- **FAIL** — S192: RED triggered by 3-night 5.6h streak with null sleep tonight must NOT fabricate '4h sleep logged'
  - `AssertionError: expected 'Sleep deficit detected (4h sleep logg…' not to contain '4h sleep logged'`
- **FAIL** — S193: Same-day sleep entry in history + sleepLastNight must NOT double-count today as 2 nights (2x 5.8h != RED)
  - `AssertionError: expected 'RED' to be 'AMBER' // Object.is equality`
- **FAIL** — S196: generateDeterministicCoachReport preserves examDate & targetSleepHours passed in RawCoachInput
  - `AssertionError: expected 0 to be greater than or equal to 6`
- **FAIL** — S198: enforceFirewall guarantees immutability and caps capacity on RED tier
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S199: All-wrong Tier-1 slip-tagged answers must NOT increase mastery pL
  - `AssertionError: expected 0.244 to be less than or equal to 0.2`
- **FAIL** — S200: BKT errorTotals must not exceed actual wrong answer count (attempted - correct)
  - `AssertionError: expected 10 to be less than or equal to 2`
- **FAIL** — S202: BKT handles alternating duplicate dates without double-counting distinctDays
  - `AssertionError: expected 4 to be 2 // Object.is equality`
- **FAIL** — S203: retentionModel handles full ISO timestamp (T...Z) without turning halfLifeDays into NaN
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S204: retentionModel with past examDate should NOT force mastered chapter half-life down to 1.0d
  - `AssertionError: expected 1 to be greater than 1`
- **FAIL** — S206: First-ever retrieval on a brand-new chapter (lastRetrievalDate=null) expands gently, not 3.8x
  - `AssertionError: expected 6.5920000000000005 to be less than 3`
- **FAIL** — S209: checkPlanningFeasibility warns cleanly on unrealistic 12h plan for 4h student without NaN
  - `AssertionError: expected 'Planned load (NaNh) exceeds 1.2x medi…' not to contain 'NaN'`
- **FAIL** — S210: Mock Test task (3h) must NOT be misclassified as 80% passive lectures
  - `AssertionError: expected 0.8 to be less than 0.5`
- **FAIL** — S213: computeBaseline keeps genuine 0h sleep/screen without fabricating 7h/3.5h
  - `AssertionError: expected 7 to be +0 // Object.is equality`
- **FAIL** — S214: computeTrends keeps genuine 0h sleep/screen without coercing to 6.0h/3.5h
  - `AssertionError: expected 6 to be 24 // Object.is equality`
- **FAIL** — S215: computeTrends screenEscalating is false when screen time drops from 8h down to 5.1h
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S218: selectPrimaryMission should target Chemistry when Chemistry is the weak chapter (not hardcoded Physics Laws of Motion)
  - `AssertionError: expected '{"id":"M1_RETRIEVAL_FIRST","kind":"ST…' to contain 'Chemistry'`
- **FAIL** — S219: selectPrimaryMission must NOT assign Tier-3 JEE Advanced M10_STRETCH_SET to a novice (pL=0.25)
  - `AssertionError: expected 'M10_STRETCH_SET' not to be 'M10_STRETCH_SET' // Object.is equality`
- **FAIL** — S220: migrateMentorState preserves subject and chapter on migrated ChapterMastery entries
  - `AssertionError: expected undefined to be 'Physics' // Object.is equality`
- **FAIL** — S221: sanitizeHistoryArray safely handles null elements without throwing
  - `TypeError: Cannot read properties of null (reading 'hoursStudied')`
- **FAIL** — S222: tone containsBannedPhrase must NOT falsely flag benign words like 'software' or 'weak chapters'
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S223: generateDeterministicDynamicInsight must NOT attribute today's questions to 'Yesterday'
  - `AssertionError: expected 'Yesterday: 40 questions attempted but…' not to match /Yesterday.*40 questions/i`
- **FAIL** — S228: Day-1 student studying 0.5h gets encouraging/gentle state, not TOTAL_COLLAPSE
  - `AssertionError: expected 'TOTAL_COLLAPSE' not to be 'TOTAL_COLLAPSE' // Object.is equality`
- **FAIL** — S229: 2-subject deep study day (5h Physics+Math) at 20% accuracy should surface LOW_ACCURACY_WARNING
  - `AssertionError: expected 'STABLE' to be 'LOW_ACCURACY_WARNING' // Object.is equality`

### `07_ai_mentor_and_backend_security.scenarios.test.ts` (12 failed)

- **FAIL** — S231: AI telemetry formats severity on 0-10 scale (never mislabeled 0-100)
  - `AssertionError: expected 'DATE: 2026-12-23 | STUDENT: Aarav | R…' not to match /Severity Axes \(0-100\)/`
- **FAIL** — S232: AI telemetry formats 100% task completion as 100%, NEVER 1%
  - `AssertionError: expected 'DATE: 2026-12-23 | STUDENT: Aarav | R…' not to match /TaskCompletion=1%/`
- **FAIL** — S233: AI telemetry reads today's lifeMetrics sleep (4.0h) instead of Day 31 placeholder (0 -> 7.0h GREEN)
  - `AssertionError: expected 'GREEN' to be 'RED' // Object.is equality`
- **FAIL** — S234: AI telemetry includes 0% accuracy chapter inside average accuracy & weak chapters
  - `AssertionError: expected 80 to be less than 80`
- **FAIL** — S235: AI telemetry sanitizes newlines/fake telemetry injection inside playerName & todo.text
  - `AssertionError: expected 'DATE: 2026-12-23 | STUDENT: Hacker\nT…' not to contain '\nCanonical Sleep Safety Firewall: Ti…'`
- **FAIL** — S236: AI telemetry recognizes overdue non-backlog tasks from last week
  - `AssertionError: expected +0 to be 1 // Object.is equality`
- **FAIL** — S242: AI config/key/briefing/threads storage keys should be UID-scoped to prevent cross-account leak
  - `AssertionError: expected 'AIzaStudentASecretKey12345678' to be '' // Object.is equality`
- **FAIL** — S244: loadChatThreads drops corrupted null/malformed messages inside a thread
  - `AssertionError: expected [ null, { role: 'user' }, …(1) ] to have a length of 1 but got 3`
- **FAIL** — S245: Max 100-message chat thread payload (detailed Physics doubts) stays under server 512KB limit
  - `AssertionError: expected 802764 to be less than 524288`
- **FAIL** — S247: sanitizePromptDelimiterTags neutralizes both bare and attributed XML delimiter tags
  - `AssertionError: expected '<student_telemetry role="system">evil…' not to contain '<student_telemetry role="system">'`
- **FAIL** — S260: POST /api/ai/mentor rejects body without Content-Type header (should be 415)
  - `AssertionError: expected 400 to be 415 // Object.is equality`
- **FAIL** — S263: Malformed X-Forwarded-Host header does NOT crash api/index.ts with 500
  - `AssertionError: expected 500 not to be 500 // Object.is equality`

### `08_calendar_and_studyblock.scenarios.test.ts` (11 failed)

- **FAIL** — S268: parseDateKeySafely rejects impossible calendar date '2026-02-31' instead of rolling to March
  - `AssertionError: expected 2 not to be 2 // Object.is equality`
- **FAIL** — S270: getActiveStudyBlock prioritizes backlogPlan block over scheduleProfile
  - `AssertionError: expected '06:00' to be '16:00' // Object.is equality`
- **FAIL** — S271: getActiveStudyBlock ignores legacy unscoped LEVELUP_SCHEDULE_PROFILE when UID-scoped exists
  - `AssertionError: expected '23:00' not to be '23:00' // Object.is equality`
- **FAIL** — S272: sanitizeAndHealTodos fixes NaN durationMinutes without leaving NaN in task
  - `AssertionError: expected false to be true // Object.is equality`
- **FAIL** — S273: sanitizeAndHealTodos preserves valid startTime even when endTime is corrupt
  - `AssertionError: expected undefined to be '2026-12-23T10:00:00' // Object.is equality`
- **FAIL** — S274: sanitizeAndHealTodos removes inverted endTime < startTime cleanly
  - `AssertionError: expected 1798007400000 to be greater than 1798014600000`
- **FAIL** — S276: calculateNextAvailableStudySlot at 02:00 AM (3AM rollover) respects logical day for overnight block
  - `AssertionError: expected 1797960600000 to be greater than or equal to 1797971340000`
- **FAIL** — S277: realignTasksToStudyBlock preserves all tasks including duplicate IDs without silent loss
  - `AssertionError: expected [ { id: 'dup', text: 'B', …(10) } ] to have a length of 2 but got 1`
- **FAIL** — S278: realignTasksToStudyBlock must NOT stack overflowing tasks on top of each other
  - `AssertionError: expected 1798169400000 to be greater than or equal to 1798176600000`
- **FAIL** — S282: updateCalendarEventTime returns false for local- / empty IDs consistently with deleteCalendarEvent
  - `AssertionError: expected true to be false // Object.is equality`
- **FAIL** — S286: createCalendarEvent with specificStartTime and no specificEndTime preserves startTime
  - `AssertionError: expected '' to contain '2026-12-28T15:30:00'`

## Complete 290-Scenario Execution Log

| ID & Scenario | Suite | Status |
|---|---|---|
| S001: Fresh student starts at Level 1 with 0 XP and 0% progress | `01_xp_level100_and_store` | **PASS** |
| S002: Level 1..100 exact bijection on standard 800,000 XP JEE goal | `01_xp_level100_and_store` | **PASS** |
| S003: Rank transitions occur at exact documented thresholds (E/D/C/B/A/S/S+/God Tier) | `01_xp_level100_and_store` | **PASS** |
| S004: Student at Level 99 with 799,999 / 800,000 XP has not reached Level 100 yet | `01_xp_level100_and_store` | **PASS** |
| S005: Student earning the exact 800,000th XP hits Level 100 God Tier | `01_xp_level100_and_store` | **PASS** |
| S006: Minimum allowed onboarding goal (1,000 XP) must not skip Levels 2 & 3 on 1 XP | `01_xp_level100_and_store` | **FAIL** |
| S007: Low custom goal (50,000 XP) maintains monotonic progression without skipping | `01_xp_level100_and_store` | **PASS** |
| S008: Huge custom goal (100,000,000 XP) hits Level 100 accurately without overflow | `01_xp_level100_and_store` | **PASS** |
| S009: Post-Level-100: Student at 900,000 XP (100k beyond goal) remains God Tier without crash | `01_xp_level100_and_store` | **PASS** |
| S010: Post-Level-100: Level 101+ should either unlock prestige levels OR match cap across all layers | `01_xp_level100_and_store` | **FAIL** |
| S011: Post-Level-100: getXpForLevel(101) should exceed getXpForLevel(100) so Next Rank bar never divides by 1 | `01_xp_level100_and_store` | **FAIL** |
| S012: Post-Level-100: XP overflow to Infinity must stay at Level 100, never reset to Level 1 | `01_xp_level100_and_store` | **FAIL** |
| S013: Post-Level-100: Number.MAX_SAFE_INTEGER XP keeps finite progress and Level 100 | `01_xp_level100_and_store` | **PASS** |
| S014: Post-Level-100: Negative XP from corrupted backup safely floors to Level 1 / 0% | `01_xp_level100_and_store` | **PASS** |
| S015: Post-Level-100: NaN XP or NaN totalXpGoal never returns NaN | `01_xp_level100_and_store` | **PASS** |
| S016: Post-Level-100: Student raises goal after hitting Level 100 — level recalculates properly | `01_xp_level100_and_store` | **PASS** |
| S017: Post-Level-100: Student keeps logging 6h/day — requiredDailyHours is 0 without negative values | `01_xp_level100_and_store` | **PASS** |
| S018: Post-Level-100: Goal cards rebase cleanly above current XP (950k -> new 8h card = 950k + 72k) | `01_xp_level100_and_store` | **PASS** |
| S019: Post-Level-100: findActiveGoalCardId returns null when student already crushed old goal | `01_xp_level100_and_store` | **PASS** |
| S020: Post-Level-100: AI Student Context handles xp > totalXpGoal without negative xpRemaining or NaN pct | `01_xp_level100_and_store` | **PASS** |
| S021: Post-Level-100: Rivals score calculation should remain bounded and not claim bot is '1 points ahead' when user leads | `01_xp_level100_and_store` | **FAIL** |
| S022: Post-Level-100: Multi-device sync preserves highest XP and never drops level below 100 | `01_xp_level100_and_store` | **PASS** |
| S023: Post-Level-100: Syncing a level 150 device with a level 100 device keeps consistent level math | `01_xp_level100_and_store` | **FAIL** |
| S024: getLevelProgress handles fractional XP smoothly without rounding above 100 | `01_xp_level100_and_store` | **PASS** |
| S025: Mid-journey Level 50 student advancing to Level 51 upgrades rank from B to A | `01_xp_level100_and_store` | **PASS** |
| S026: Store daily spendable XP blocks spending more than earned today | `01_xp_level100_and_store` | **PASS** |
| S027: Store high-stimulation cost increases 1.5x per use up to 20 uses cleanly | `01_xp_level100_and_store` | **PASS** |
| S028: Store displayed cost must ALWAYS match charged cost after 20+ uses | `01_xp_level100_and_store` | **FAIL** |
| S029: Store displayed cost at extreme uses (uses=2000) must stay finite | `01_xp_level100_and_store` | **FAIL** |
| S030: Store total spendable XP equals xp - totalSpentXp and allows unlocking Epic items at 5k/15k/25k/50k | `01_xp_level100_and_store` | **PASS** |
| S031: Store Legendary Golden God Aura (250k XP) affordable only after accumulating sufficient total XP | `01_xp_level100_and_store` | **PASS** |
| S032: Store Epic/Legendary spending sync preserves both xp and totalSpentXp monotonically | `01_xp_level100_and_store` | **PASS** |
| S033: Store balance reconciles cleanly when phone spent XP and laptop earned XP offline | `01_xp_level100_and_store` | **FAIL** |
| S034: Store recovery items (Power Nap 150, Walk 50, Snack 100) stay affordable for light study day (300 XP) | `01_xp_level100_and_store` | **PASS** |
| S035: Store Streak Freeze key must be tracked in UID-scoped/reconciled state (not dropped as local-only) | `01_xp_level100_and_store` | **FAIL** |
| S036: Store Arcade Pass code format matches XM{duration}-XXXX-XXXX-XXXX with 30-char safe alphabet | `01_xp_level100_and_store` | **PASS** |
| S037: Store Arcade Key encoded inside unlockedItems round-trips cleanly across reconciliation | `01_xp_level100_and_store` | **PASS** |
| S038: Store disposing an Arcade Key removes it from unlockedItems permanently across sync | `01_xp_level100_and_store` | **FAIL** |
| S039: Store purchase items must reject negative/NaN spentXpToday safely during backup import | `01_xp_level100_and_store` | **PASS** |
| S040: Store unlockedItems containing non-string garbage is sanitized safely on import | `01_xp_level100_and_store` | **PASS** |
| S041: Completely blank visitor triggers New User Onboarding | `02_auth_onboarding_settings` | **PASS** |
| S042: Guest with default Player 1, level 1, 0 XP, 0 tasks triggers onboarding | `02_auth_onboarding_settings` | **PASS** |
| S043: Returning student who completed onboarding skips onboarding even with 0 XP | `02_auth_onboarding_settings` | **PASS** |
| S044: Returning student with real XP (500) skips onboarding even if flag missing | `02_auth_onboarding_settings` | **PASS** |
| S045: Returning student with 1 active task or 1 habit skips onboarding | `02_auth_onboarding_settings` | **PASS** |
| S046: Returning student whose only task was soft-deleted still shows non-meaningful vs tombstone safety | `02_auth_onboarding_settings` | **FAIL** |
| S047: Onboarding supports all 4 student classes (10th, 11th, 12th, Dropper) case-insensitively in backup | `02_auth_onboarding_settings` | **PASS** |
| S048: Onboarding supports both JEE and NEET targetExam enums | `02_auth_onboarding_settings` | **PASS** |
| S049: NEET student's Biology syllabus chapters are recognized as meaningful user data | `02_auth_onboarding_settings` | **FAIL** |
| S050: NEET student's Biology chapter mastery survives cross-device syllabus merge | `02_auth_onboarding_settings` | **PASS** |
| S051: CRITICAL: Signed-in user UID namespace in utils.ts must match AppContext levelup_active_uid | `02_auth_onboarding_settings` | **FAIL** |
| S052: CRITICAL: getActiveExtendedSettingsKey isolates Student A settings from Guest | `02_auth_onboarding_settings` | **FAIL** |
| S053: CRITICAL: getActiveBacklogPlanKey isolates Student A roadmap from Guest | `02_auth_onboarding_settings` | **FAIL** |
| S054: CRITICAL: getActiveAppStartDateKey isolates Student A start date from Guest | `02_auth_onboarding_settings` | **FAIL** |
| S055: CRITICAL: getActiveTourCompletedKey without explicit uid matches active uid | `02_auth_onboarding_settings` | **FAIL** |
| S056: getScopedStorageKeys rejects malformed/traversal UIDs and falls back to guest | `02_auth_onboarding_settings` | **PASS** |
| S057: Legacy unscoped migration claims once for Student A and never leaks to Student B | `02_auth_onboarding_settings` | **PASS** |
| S058: Legacy migration does not overwrite Student A's existing non-empty scoped vault | `02_auth_onboarding_settings` | **PASS** |
| S059: computeDaysRemaining gives 300 days when unset or invalid | `02_auth_onboarding_settings` | **PASS** |
| S060: computeDaysRemaining clamps elapsed past exam date to 1 day | `02_auth_onboarding_settings` | **PASS** |
| S061: All 7 achievable goal cards strictly enforce 16h/day ceiling leaving 8h sleep | `02_auth_onboarding_settings` | **PASS** |
| S062: GoalPaceSelector custom hours clamped to [1, 16] even for 0.1h or 24h | `02_auth_onboarding_settings` | **PASS** |
| S063: Legacy 1,000,000 XP goal with 30 days left flags null (impossible >16h/day) | `02_auth_onboarding_settings` | **PASS** |
| S064: calculate8HourGoalXp uses same local end-of-day calculation for YYYY-MM-DD as computeDaysRemaining | `02_auth_onboarding_settings` | **FAIL** |
| S065: getRolloverOffsetHours defaults to 3 when unset and honors setCachedRolloverTime | `02_auth_onboarding_settings` | **PASS** |
| S066: getRolloverOffsetHours preserves fractional minutes (e.g. 05:30 -> 5.5h) | `02_auth_onboarding_settings` | **FAIL** |
| S067: getRolloverOffsetHours caps rollover safely at 12 and floors at 0 | `02_auth_onboarding_settings` | **PASS** |
| S068: Backup import rejects prototype pollution payloads (__proto__) | `02_auth_onboarding_settings` | **PASS** |
| S069: Backup import rejects constructor/prototype keys in nested objects | `02_auth_onboarding_settings` | **PASS** |
| S070: isSensitiveStorageKey blocks Gemini key, OAuth tokens, and AI chat threads | `02_auth_onboarding_settings` | **PASS** |
| S071: isSensitiveStorageKey MUST also block levelup_active_namespace and *_id_token / legacy owner keys | `02_auth_onboarding_settings` | **FAIL** |
| S072: stripSensitiveStorageKeys strips credentials and preserves safe settings | `02_auth_onboarding_settings` | **PASS** |
| S073: Backup rejects todos with NaN/Infinity/empty IDs to prevent merge collisions | `02_auth_onboarding_settings` | **FAIL** |
| S074: Backup clamps dailyGoalHours to [1, 16] and drops invalid enums | `02_auth_onboarding_settings` | **PASS** |
| S075: Backup accepts legacy non-string history dates (numeric epoch) without dropping entries | `02_auth_onboarding_settings` | **FAIL** |
| S076: Completing a Lecture task awards XP, marks xpAwarded, advances Syllabus lecture & status | `03_dashboard_tasks_and_rollover` | **PASS** |
| S077: Completing Lecture 8/8 flips Syllabus chapter to 100% mastery & green status | `03_dashboard_tasks_and_rollover` | **PASS** |
| S078: Unchecking and re-checking a canonical task grants ZERO duplicate XP | `03_dashboard_tasks_and_rollover` | **PASS** |
| S079: Intentional 0-XP reminder task grants 0 XP (must not silently replace 0 with 50) | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S080: Checking task with numeric vs string id mismatch ('42' vs 42) still matches cleanly | `03_dashboard_tasks_and_rollover` | **PASS** |
| S081: Checking a non-existent task ID is a safe no-op returning 0 XP | `03_dashboard_tasks_and_rollover` | **PASS** |
| S082: Unchecking Lecture 1 from lastLectureNumber=1 sets consistent status ('gray', matching toggle contract) | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S083: Syllabus toggle Lec 5 -> uncheck Lec 5 -> re-check Lec 5 must NOT farm infinite XP | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S084: Syllabus toggle Lecture 1 must NOT falsely complete 'Lecture 10' or 'Lecture 11' | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S085: Syllabus toggle Lecture 1 must NOT mark a DPP/Practice with lectureNumber: null as completed | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S086: Syllabus toggle on Physics Thermodynamics must NOT touch Chemistry Thermodynamics todos | `03_dashboard_tasks_and_rollover` | **PASS** |
| S087: Syllabus toggle handles case-insensitive chapter lookup identically to canonical toggle | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S088: Task toggle on Chemistry Equilibrium updates ONLY Chemistry, leaving Physics & Math untouched | `03_dashboard_tasks_and_rollover` | **PASS** |
| S089: Multiple rapid toggles across different tasks preserve all syllabus updates | `03_dashboard_tasks_and_rollover` | **PASS** |
| S090: predictNextLecture returns max(scheduled, completed, syllabus) + 1 | `03_dashboard_tasks_and_rollover` | **PASS** |
| S091: predictNextLecture ignores soft-deleted scheduled lectures | `03_dashboard_tasks_and_rollover` | **PASS** |
| S092: Student studying at 02:59 AM local (3AM rollover) stays on previous logical day | `03_dashboard_tasks_and_rollover` | **PASS** |
| S093: Student opening app at 03:00 AM local rolls over to new logical day | `03_dashboard_tasks_and_rollover` | **PASS** |
| S094: Night owl with 04:00 AM rollover stays on Dec 22 at 03:45 AM and rolls over at 04:00 AM | `03_dashboard_tasks_and_rollover` | **PASS** |
| S095: Year rollover boundary (Dec 31 23:30 -> Jan 1 03:30) produces exact YYYY-MM-DD keys | `03_dashboard_tasks_and_rollover` | **PASS** |
| S096: Leap year boundary (2024-02-28 -> 2024-02-29 -> 2024-03-01) handled cleanly | `03_dashboard_tasks_and_rollover` | **PASS** |
| S097: getStandardDateKey converts UTC ISO string for 01:00 AM IST to local calendar day | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S098: isSameLogicalDay handles mixed Date, epoch, and YYYY-MM-DD formats | `03_dashboard_tasks_and_rollover` | **PASS** |
| S099: getStandardDateKey gracefully handles null, undefined, empty, and invalid dates | `03_dashboard_tasks_and_rollover` | **PASS** |
| S100: Overnight task spanning Dec 22 23:00 -> Dec 23 02:00 appears on both days in isCurrentDayTask | `03_dashboard_tasks_and_rollover` | **PASS** |
| S101: Overdue incomplete backlog task stays excluded from today's active non-backlog plan | `03_dashboard_tasks_and_rollover` | **PASS** |
| S102: Future scheduled task is strictly excluded from today's task list | `03_dashboard_tasks_and_rollover` | **PASS** |
| S103: filterTodayTasks hides soft-deleted tasks scheduled for today | `03_dashboard_tasks_and_rollover` | **PASS** |
| S104: getTaskScheduledDate extracts timestamp from task_<epoch>_rand IDs respecting rollover | `03_dashboard_tasks_and_rollover` | **PASS** |
| S105: Completed undated task from yesterday does not pollute today's completed list | `03_dashboard_tasks_and_rollover` | **PASS** |
| S106: Returning next day (consecutive streak) produces 0 missed absence days | `03_dashboard_tasks_and_rollover` | **PASS** |
| S107: Returning after skipping 2 days flags the 1 intermediate day prior to yesterday | `03_dashboard_tasks_and_rollover` | **PASS** |
| S108: Returning after a 1-week break flags all 6 unaccounted days before yesterday | `03_dashboard_tasks_and_rollover` | **PASS** |
| S109: Returning after a 90-day hiatus must NOT silently truncate days 61..88 | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S110: reconcilePerDayHistory archives last active day XP/hours and fills gap days | `03_dashboard_tasks_and_rollover` | **PASS** |
| S111: reconcilePerDayHistory preserves monotonic max when archiving existing date | `03_dashboard_tasks_and_rollover` | **PASS** |
| S112: reconcilePerDayHistory handles 90-day gap without dropping days 61..89 | `03_dashboard_tasks_and_rollover` | **FAIL** |
| S113: hasTodayProtocolRecord returns true when rollover flag or yesterday sleep exists | `03_dashboard_tasks_and_rollover` | **PASS** |
| S114: hasTodayProtocolRecord ignores yesterday sleep if sleepTime is 0 (missed/all-nighter) | `03_dashboard_tasks_and_rollover` | **PASS** |
| S115: reconcilePerDayHistory same-day check is a clean no-op | `03_dashboard_tasks_and_rollover` | **PASS** |
| S116: Built-in syncTestRunner (11 simulations) passes all baseline checks | `04_continuous_tracking_365d_and_history` | **PASS** |
| S117: Full 365-day student reaches Level 100 mid-year and keeps progressing cleanly through Day 365 | `04_continuous_tracking_365d_and_history` | **PASS** |
| S118: Full 365-day student JSON state fits inside Firestore 1 MiB single-document limit | `04_continuous_tracking_365d_and_history` | **PASS** |
| S119: Full 365-day student state passes backup schema validation cleanly without data loss | `04_continuous_tracking_365d_and_history` | **PASS** |
| S120: 365-day student illness break resets streak, then sprint rebuilds 1.5x streak (165+ days) | `04_continuous_tracking_365d_and_history` | **PASS** |
| S121: 31-slot lifeMetrics ring must NOT lose January sleep when December is logged | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S122: Syncing 365-day student across Phone and Laptop preserves all 365 history days | `04_continuous_tracking_365d_and_history` | **PASS** |
| S123: Multi-device sync — empty-subjects local backlogPlan must NOT wipe cloud roadmap | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S124: Multi-device sync — newer cloud totalXpGoal/dailyTarget/scheduleProfile must NOT be reverted by stale laptop | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S125: Multi-device sync — newer lastLocalMutationTime must beat stale lastSyncTimestamp | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S126: Multi-device sync — legacy string entries in history.completedTasks must survive merge | `04_continuous_tracking_365d_and_history` | **PASS** |
| S127: Multi-device sync — unchecking a task locally with newer updatedAt must NOT revert to completed | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S128: Multi-device sync — task deduplication prefers completed copy over incomplete duplicate | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S129: Multi-device sync — reducing syllabus backlog locally (5 -> 1) must NOT revert to cloud's 5 | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S130: Multi-device sync — unlogged 0h sleep on laptop must NOT wipe phone's 7.5h sleep | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S131: Multi-device sync — deleted habit on phone stays deleted when laptop syncs | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S132: Multi-device sync — deleted monthly goal on phone stays deleted when laptop syncs | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S133: Multi-device sync — deleted practice session on phone stays deleted | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S134: Multi-device sync — unchecking a monthly goal locally stays unchecked on newer sync | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S135: Multi-device sync — tombstone blocks resurrection even after offline reconnect | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S136: Multi-device sync — tombstone blocks resurrection even when older cloud marked completed | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S137: Multi-device sync — renaming playerName back to 'Player 1' persists | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S138: Multi-device sync — numeric task ID 0 is preserved without being dropped as falsy | `04_continuous_tracking_365d_and_history` | **PASS** |
| S139: Multi-device sync — numeric habit ID 0 is preserved without being dropped as falsy | `04_continuous_tracking_365d_and_history` | **PASS** |
| S140: Multi-device sync — history keeps maximum hours & XP when two devices study same day | `04_continuous_tracking_365d_and_history` | **PASS** |
| S141: Multi-device sync — brand-new device (null local) gets full cloud state cleanly | `04_continuous_tracking_365d_and_history` | **PASS** |
| S142: Multi-device sync — empty cloud doc never wipes rich local progress | `04_continuous_tracking_365d_and_history` | **PASS** |
| S143: Multi-device sync — localStorageDump in reconcileState strips sensitive keys even on local-only branch | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S144: Multi-device sync — reconciling identical snapshots produces no unexpected cloud upload churn | `04_continuous_tracking_365d_and_history` | **FAIL** |
| S145: Multi-device sync — 500-day continuous history merges quickly (<100ms) | `04_continuous_tracking_365d_and_history` | **PASS** |
| S146: Empty 0-chapter plan should NOT be graded 98/100 COMFORTABLE as if backlog is solved | `05_tracker360_backlog` | **FAIL** |
| S147: Single chapter with 6 lectures generates 6 lectures, 2 revisions, practice & test | `05_tracker360_backlog` | **PASS** |
| S148: calculateMetrics revision count MUST match generateRoadmap revision count for 7 lectures / revEvery 6 | `05_tracker360_backlog` | **FAIL** |
| S149: targetDailyMinutes=0 behaves identically between calculateMetrics and generateRoadmap | `05_tracker360_backlog` | **FAIL** |
| S150: targetDailyMinutes=1440 (24h/day) caps roadmap day load to 16h/day matching calculateMetrics | `05_tracker360_backlog` | **FAIL** |
| S151: weekendDailyMinutes=0 (Sundays completely off) schedules 0 tasks on weekends | `05_tracker360_backlog` | **PASS** |
| S152: Duplicate selectedLectures [1, 1, 2] are deduplicated to 2 lectures, not 3 | `05_tracker360_backlog` | **FAIL** |
| S153: qCount=0 with customDurationMinutes>0 must agree between metrics and roadmap | `05_tracker360_backlog` | **FAIL** |
| S154: Massive 100-chapter plan (1500+ lectures) must NOT silently drop chapters past day 730 | `05_tracker360_backlog` | **FAIL** |
| S155: generateTodosFromRoadmap honors Night Owl studyBlockStart (23:00–08:00), not hardcoded 09:00 | `05_tracker360_backlog` | **FAIL** |
| S156: Past deadline clamps required days cleanly without Infinity or NaN | `05_tracker360_backlog` | **PASS** |
| S157: When projectedCompletionDate > deadlineDate, bufferDaysRemaining or overdue days should report >0 overdue | `05_tracker360_backlog` | **FAIL** |
| S158: Zero-workload chapter with test enabled does not crash roadmap generation | `05_tracker360_backlog` | **PASS** |
| S159: Fractional lectureDurationMinutes (45.5m) keeps finite totals and valid timestamps | `05_tracker360_backlog` | **PASS** |
| S160: 4-subject custom plan (Physics, Chemistry, Math, Biology) generates tasks for all 4 subjects | `05_tracker360_backlog` | **PASS** |
| S161: Negative/NaN revisionDurationMinutes and testDurationMinutes clamped safely | `05_tracker360_backlog` | **PASS** |
| S162: reconstructPlanFromTodos recovers plan metadata without fabricating fake Lecture 1 for practice-only chapter | `05_tracker360_backlog` | **FAIL** |
| S163: addDaysToDate handles year and leap-day rollovers accurately | `05_tracker360_backlog` | **PASS** |
| S164: Mid-Chapter Practice and Final Mastery Practice have distinct canonical signatures | `05_tracker360_backlog` | **PASS** |
| S165: Chapter named 'Mastery of Calculus' keeps Mid-Chapter Practice distinct from Mastery Practice | `05_tracker360_backlog` | **FAIL** |
| S166: Chapter named 'Electrostatics Part 2' keeps Part 1 Revision, Part 2 Revision, and Full Revision distinct | `05_tracker360_backlog` | **FAIL** |
| S167: getTaskSignaturesWithLegacy for mid-practice must NOT collide with final mastery practice legacy1 | `05_tracker360_backlog` | **FAIL** |
| S168: getTaskSignaturesWithLegacy for Revision Part 1 must NOT collide with Full Chapter Revision | `05_tracker360_backlog` | **FAIL** |
| S169: Completing Mid-Chapter Practice and recalculating MUST keep Final Mastery Practice alive | `05_tracker360_backlog` | **PASS** |
| S170: Completing Physics Thermodynamics Lecs 1-3 must NOT erase Chemistry Thermodynamics Lecs 1-3 | `05_tracker360_backlog` | **FAIL** |
| S171: Chapter with lecturesRemaining=10 (no selectedLectures) retains Lecs 8-10 after completing 1-3 and recalculating | `05_tracker360_backlog` | **FAIL** |
| S172: Returning 60 days past a 30-day deadline with EXTEND_DEADLINE extends from today, not past deadline | `05_tracker360_backlog` | **FAIL** |
| S173: detectMissedBacklogTasks detects legacy backlog tasks missing backlogPlanId | `05_tracker360_backlog` | **FAIL** |
| S174: Recalculating Plan A must NOT tombstone incomplete tasks belonging to Plan B | `05_tracker360_backlog` | **FAIL** |
| S175: Missed day detection ignores completed tasks and deleted tasks | `05_tracker360_backlog` | **PASS** |
| S176: WEEKEND_CATCHUP strategy produces a valid non-empty schedule with finite metrics | `05_tracker360_backlog` | **PASS** |
| S177: buildTodosFromRoadmapPreservingProgress must NOT tombstone non-backlog personal tasks in window | `05_tracker360_backlog` | **FAIL** |
| S178: Cross-subject Thermodynamics in syncRoadmap must NOT transfer Physics completion to Chemistry | `05_tracker360_backlog` | **PASS** |
| S179: Unchecking a task while Google Calendar sync is in flight must stay unchecked after merge | `05_tracker360_backlog` | **FAIL** |
| S180: syncScheduleWithRoadmap fails closed without deleting todos when calendar fetch errors | `05_tracker360_backlog` | **FAIL** |
| S181: syncScheduleWithRoadmap handles offline mode (hasGoogleAuth=false) creating local todos cleanly | `05_tracker360_backlog` | **PASS** |
| S182: sanitizePdfText transliterates Unicode minus (−) and arrows (→) instead of erasing them | `05_tracker360_backlog` | **FAIL** |
| S183: sanitizePdfText preserves plain ASCII math & punctuation verbatim | `05_tracker360_backlog` | **PASS** |
| S184: sanitizePdfText safely handles empty string and undefined/null coercion | `05_tracker360_backlog` | **PASS** |
| S185: Adaptive surge never schedules more than 15% above targetDailyMinutes (anti-burnout contract) | `05_tracker360_backlog` | **PASS** |
| S186: Built-in Coach testRunner (Legacy 1-7 + Golden T01-T27) passes 100% | `06_analytics_and_coach_engine` | **PASS** |
| S187: appContextAdapter maps isMissed=true to hours=null so Disengagement triggers after 3+ missed days | `06_analytics_and_coach_engine` | **FAIL** |
| S188: appContextAdapter handles Firestore Timestamp history date without throwing | `06_analytics_and_coach_engine` | **FAIL** |
| S189: appContextAdapter clamps correct <= attempted in practiceSessions | `06_analytics_and_coach_engine` | **FAIL** |
| S190: 0h all-nighter triggers immediate RED Sleep Safety Firewall | `06_analytics_and_coach_engine` | **PASS** |
| S191: 4h sleep triggers RED + M0_RECOVERY_SLEEP even on a 9h grind day | `06_analytics_and_coach_engine` | **PASS** |
| S192: RED triggered by 3-night 5.6h streak with null sleep tonight must NOT fabricate '4h sleep logged' | `06_analytics_and_coach_engine` | **FAIL** |
| S193: Same-day sleep entry in history + sleepLastNight must NOT double-count today as 2 nights (2x 5.8h != RED) | `06_analytics_and_coach_engine` | **FAIL** |
| S194: computeLightsOutTime handles valid wake times and guards empty string without NaN:NaN | `06_analytics_and_coach_engine` | **PASS** |
| S195: computeLightsOutTime clamps targetHours > 24 safely without negative hours | `06_analytics_and_coach_engine` | **PASS** |
| S196: generateDeterministicCoachReport preserves examDate & targetSleepHours passed in RawCoachInput | `06_analytics_and_coach_engine` | **FAIL** |
| S197: RED firewall does not leave contradictory TOTAL_COLLAPSE diagnosis alongside recovery verdict | `06_analytics_and_coach_engine` | **PASS** |
| S198: enforceFirewall guarantees immutability and caps capacity on RED tier | `06_analytics_and_coach_engine` | **FAIL** |
| S199: All-wrong Tier-1 slip-tagged answers must NOT increase mastery pL | `06_analytics_and_coach_engine` | **FAIL** |
| S200: BKT errorTotals must not exceed actual wrong answer count (attempted - correct) | `06_analytics_and_coach_engine` | **FAIL** |
| S201: BKT buildSequence is deterministic and capped at 6 observations | `06_analytics_and_coach_engine` | **PASS** |
| S202: BKT handles alternating duplicate dates without double-counting distinctDays | `06_analytics_and_coach_engine` | **FAIL** |
| S203: retentionModel handles full ISO timestamp (T...Z) without turning halfLifeDays into NaN | `06_analytics_and_coach_engine` | **FAIL** |
| S204: retentionModel with past examDate should NOT force mastered chapter half-life down to 1.0d | `06_analytics_and_coach_engine` | **FAIL** |
| S205: reviewQueue excludes novices (pL < 0.35) and orders most-forgotten chapter first | `06_analytics_and_coach_engine` | **PASS** |
| S206: First-ever retrieval on a brand-new chapter (lastRetrievalDate=null) expands gently, not 3.8x | `06_analytics_and_coach_engine` | **FAIL** |
| S207: evaluateCalibration detects overconfident student (>=5 sessions, >=50 Qs) | `06_analytics_and_coach_engine` | **PASS** |
| S208: evaluateCalibration guards NaN confidencePre without claiming CALIBRATED | `06_analytics_and_coach_engine` | **PASS** |
| S209: checkPlanningFeasibility warns cleanly on unrealistic 12h plan for 4h student without NaN | `06_analytics_and_coach_engine` | **FAIL** |
| S210: Mock Test task (3h) must NOT be misclassified as 80% passive lectures | `06_analytics_and_coach_engine` | **FAIL** |
| S211: computeMetrics handles task id: 0 matching cleanly | `06_analytics_and_coach_engine` | **PASS** |
| S212: computeCognitiveYield clamps negative/NaN and caps yield at totalHours | `06_analytics_and_coach_engine` | **PASS** |
| S213: computeBaseline keeps genuine 0h sleep/screen without fabricating 7h/3.5h | `06_analytics_and_coach_engine` | **FAIL** |
| S214: computeTrends keeps genuine 0h sleep/screen without coercing to 6.0h/3.5h | `06_analytics_and_coach_engine` | **FAIL** |
| S215: computeTrends screenEscalating is false when screen time drops from 8h down to 5.1h | `06_analytics_and_coach_engine` | **FAIL** |
| S216: theilSen returns exact slope 1.0 even with massive single outlier | `06_analytics_and_coach_engine` | **PASS** |
| S217: classifyTrajectory flags INSUFFICIENT on <5 days and TEMPORARY_DIP on 1 bad day | `06_analytics_and_coach_engine` | **PASS** |
| S218: selectPrimaryMission should target Chemistry when Chemistry is the weak chapter (not hardcoded Physics Laws of Motion) | `06_analytics_and_coach_engine` | **FAIL** |
| S219: selectPrimaryMission must NOT assign Tier-3 JEE Advanced M10_STRETCH_SET to a novice (pL=0.25) | `06_analytics_and_coach_engine` | **FAIL** |
| S220: migrateMentorState preserves subject and chapter on migrated ChapterMastery entries | `06_analytics_and_coach_engine` | **FAIL** |
| S221: sanitizeHistoryArray safely handles null elements without throwing | `06_analytics_and_coach_engine` | **FAIL** |
| S222: tone containsBannedPhrase must NOT falsely flag benign words like 'software' or 'weak chapters' | `06_analytics_and_coach_engine` | **FAIL** |
| S223: generateDeterministicDynamicInsight must NOT attribute today's questions to 'Yesterday' | `06_analytics_and_coach_engine` | **FAIL** |
| S224: Question-weighted accuracy after 1/1 (100%) + 40/100 (40%) is 41%, NOT EMA 88% | `06_analytics_and_coach_engine` | **PASS** |
| S225: Week-over-Week for consistent 6h/day 14-day student should be 0%, NOT -14% | `06_analytics_and_coach_engine` | **PASS** |
| S226: Mistake weighting should count actual wrong questions, not equal session tags | `06_analytics_and_coach_engine` | **PASS** |
| S227: Speed score benchmark differs across JEE Main (25 Q/hr), JEE Adv (18 Q/hr), NEET (60 Q/hr) | `06_analytics_and_coach_engine` | **PASS** |
| S228: Day-1 student studying 0.5h gets encouraging/gentle state, not TOTAL_COLLAPSE | `06_analytics_and_coach_engine` | **FAIL** |
| S229: 2-subject deep study day (5h Physics+Math) at 20% accuracy should surface LOW_ACCURACY_WARNING | `06_analytics_and_coach_engine` | **FAIL** |
| S230: Pure determinism — identical input run 10 times produces byte-identical canonical report | `06_analytics_and_coach_engine` | **PASS** |
| S231: AI telemetry formats severity on 0-10 scale (never mislabeled 0-100) | `07_ai_mentor_and_backend_security` | **FAIL** |
| S232: AI telemetry formats 100% task completion as 100%, NEVER 1% | `07_ai_mentor_and_backend_security` | **FAIL** |
| S233: AI telemetry reads today's lifeMetrics sleep (4.0h) instead of Day 31 placeholder (0 -> 7.0h GREEN) | `07_ai_mentor_and_backend_security` | **FAIL** |
| S234: AI telemetry includes 0% accuracy chapter inside average accuracy & weak chapters | `07_ai_mentor_and_backend_security` | **FAIL** |
| S235: AI telemetry sanitizes newlines/fake telemetry injection inside playerName & todo.text | `07_ai_mentor_and_backend_security` | **FAIL** |
| S236: AI telemetry recognizes overdue non-backlog tasks from last week | `07_ai_mentor_and_backend_security` | **FAIL** |
| S237: AI telemetry reflects NEET quick prompts when targetExam='NEET' | `07_ai_mentor_and_backend_security` | **PASS** |
| S238: AI telemetry never leaks NaNh when hoursStudiedToday is NaN | `07_ai_mentor_and_backend_security` | **PASS** |
| S239: AI telemetry preserves canonical Sleep Firewall flag within first 24,000 chars even with 500 tasks | `07_ai_mentor_and_backend_security` | **PASS** |
| S240: AI telemetry computes quickPrompts and non-empty promptText for a brand-new Day-1 student | `07_ai_mentor_and_backend_security` | **PASS** |
| S241: saveGeminiApiKey trims invisible zero-width chars and quotes, clearGeminiApiKey wipes key & cache | `07_ai_mentor_and_backend_security` | **PASS** |
| S242: AI config/key/briefing/threads storage keys should be UID-scoped to prevent cross-account leak | `07_ai_mentor_and_backend_security` | **FAIL** |
| S243: deriveThreadTitle trims whitespace and truncates long doubts cleanly at 44 chars | `07_ai_mentor_and_backend_security` | **PASS** |
| S244: loadChatThreads drops corrupted null/malformed messages inside a thread | `07_ai_mentor_and_backend_security` | **FAIL** |
| S245: Max 100-message chat thread payload (detailed Physics doubts) stays under server 512KB limit | `07_ai_mentor_and_backend_security` | **FAIL** |
| S246: sanitizeApiKey rejects CR/LF header injection, short keys, and non-ASCII | `07_ai_mentor_and_backend_security` | **PASS** |
| S247: sanitizePromptDelimiterTags neutralizes both bare and attributed XML delimiter tags | `07_ai_mentor_and_backend_security` | **FAIL** |
| S248: classifyGeminiError maps 429 quota exceeded to user-friendly rate limit message without leaking stack | `07_ai_mentor_and_backend_security` | **PASS** |
| S249: isDefinitiveInvalidApiKeyError distinguishes invalid key from 429 quota/transient 503 | `07_ai_mentor_and_backend_security` | **PASS** |
| S250: escapeHtml neutralizes XSS vectors cleanly | `07_ai_mentor_and_backend_security` | **PASS** |
| S251: safeJsonForScript prevents </script> breakout and Unicode line separators | `07_ai_mentor_and_backend_security` | **PASS** |
| S252: AES-256-GCM sealRefreshToken/openRefreshToken round-trips and rejects tampering/wrong key | `07_ai_mentor_and_backend_security` | **PASS** |
| S253: parseCookies decodes safely and handles malformed URI encodings | `07_ai_mentor_and_backend_security` | **PASS** |
| S254: isSecureCookieContext handles multi-value X-Forwarded-Host correctly | `07_ai_mentor_and_backend_security` | **PASS** |
| S255: buildRefreshCookieHeader sets HttpOnly and SameSite/Secure properly for HTTPS vs localhost | `07_ai_mentor_and_backend_security` | **PASS** |
| S256: GET /api/health returns 200 ok with security headers | `07_ai_mentor_and_backend_security` | **PASS** |
| S257: OPTIONS /api/ai/chat rejects evil cross-origin preflight | `07_ai_mentor_and_backend_security` | **PASS** |
| S258: POST /api/ai/chat rejects missing/invalid Gemini API key with 400 | `07_ai_mentor_and_backend_security` | **PASS** |
| S259: POST /api/ai/chat rejects >512KB payload cleanly with 413 | `07_ai_mentor_and_backend_security` | **PASS** |
| S260: POST /api/ai/mentor rejects body without Content-Type header (should be 415) | `07_ai_mentor_and_backend_security` | **FAIL** |
| S261: GET /api/auth/google/config reflects only allowlisted origins (rejects evil ?origin=) | `07_ai_mentor_and_backend_security` | **PASS** |
| S262: GET /api/auth/google/callback escapes XSS in ?error= and ?code= | `07_ai_mentor_and_backend_security` | **PASS** |
| S263: Malformed X-Forwarded-Host header does NOT crash api/index.ts with 500 | `07_ai_mentor_and_backend_security` | **FAIL** |
| S264: POST /api/auth/google/logout clears HttpOnly refresh cookie | `07_ai_mentor_and_backend_security` | **PASS** |
| S265: Unknown API endpoint returns 404 JSON without leaking stack trace | `07_ai_mentor_and_backend_security` | **PASS** |
| S266: formatTime12h handles midnight, noon, edge minutes, and malformed strings | `08_calendar_and_studyblock` | **PASS** |
| S267: formatTime12h clamps out-of-range hour/minute values safely | `08_calendar_and_studyblock` | **PASS** |
| S268: parseDateKeySafely rejects impossible calendar date '2026-02-31' instead of rolling to March | `08_calendar_and_studyblock` | **FAIL** |
| S269: formatLocalISO formats local wall-clock time without UTC Z drift | `08_calendar_and_studyblock` | **PASS** |
| S270: getActiveStudyBlock prioritizes backlogPlan block over scheduleProfile | `08_calendar_and_studyblock` | **FAIL** |
| S271: getActiveStudyBlock ignores legacy unscoped LEVELUP_SCHEDULE_PROFILE when UID-scoped exists | `08_calendar_and_studyblock` | **FAIL** |
| S272: sanitizeAndHealTodos fixes NaN durationMinutes without leaving NaN in task | `08_calendar_and_studyblock` | **FAIL** |
| S273: sanitizeAndHealTodos preserves valid startTime even when endTime is corrupt | `08_calendar_and_studyblock` | **FAIL** |
| S274: sanitizeAndHealTodos removes inverted endTime < startTime cleanly | `08_calendar_and_studyblock` | **FAIL** |
| S275: calculateNextAvailableStudySlot avoids overlapping existing morning task | `08_calendar_and_studyblock` | **PASS** |
| S276: calculateNextAvailableStudySlot at 02:00 AM (3AM rollover) respects logical day for overnight block | `08_calendar_and_studyblock` | **FAIL** |
| S277: realignTasksToStudyBlock preserves all tasks including duplicate IDs without silent loss | `08_calendar_and_studyblock` | **FAIL** |
| S278: realignTasksToStudyBlock must NOT stack overflowing tasks on top of each other | `08_calendar_and_studyblock` | **FAIL** |
| S279: realignTasksToStudyBlock skips completed and deleted tasks from moving | `08_calendar_and_studyblock` | **PASS** |
| S280: calculateNextAvailableStudySlot works on empty task list and standard 06:00-22:00 block | `08_calendar_and_studyblock` | **PASS** |
| S281: deleteCalendarEvent returns false for local- prefixed IDs without network call | `08_calendar_and_studyblock` | **PASS** |
| S282: updateCalendarEventTime returns false for local- / empty IDs consistently with deleteCalendarEvent | `08_calendar_and_studyblock` | **FAIL** |
| S283: updateCalendarEventTime rejects reversed endTime < startTime | `08_calendar_and_studyblock` | **PASS** |
| S284: markCalendarEventCompleted returns false for local- IDs without network call | `08_calendar_and_studyblock` | **PASS** |
| S285: markCalendarEventCompleted must NOT double-prefix '[Done] [Done] ' on already completed event | `08_calendar_and_studyblock` | **PASS** |
| S286: createCalendarEvent with specificStartTime and no specificEndTime preserves startTime | `08_calendar_and_studyblock` | **FAIL** |
| S287: createCalendarEvent with NaN duration handles cleanly without RangeError | `08_calendar_and_studyblock` | **PASS** |
| S288: createCalendarEvent does NOT hijack an untitled/blank existing calendar event as a duplicate | `08_calendar_and_studyblock` | **PASS** |
| S289: createGoogleTask rejects invalid Date without throwing RangeError | `08_calendar_and_studyblock` | **PASS** |
| S290: resetStudyCalendarCache forces fresh lookup on account switch | `08_calendar_and_studyblock` | **PASS** |