# LevelUp Study — Full 290-Scenario Bug Audit & Remediation Plan

A complete, line-referenced remediation blueprint covering all **121 runtime-verified scenario failures** and **every static audit finding across P0 (Security & Data Loss), P1 (Core Correctness, Exploits & Safety), and P2 (Analytics Accuracy, Level 100+ Cap, NEET Biology, Mocked Pages & UI Polish)**.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All four key product decisions have been confirmed and locked into this plan before any code changes begin:

- **Remediation Scope (Confirmed):** Fix **all P0, P1, and P2 bugs end-to-end** in ordered, testable waves so every scenario suite and baseline test passes cleanly.
- **Level 100+ Progression (Confirmed):** Enforce a **hard unified cap at Level 100** (`800,000 XP` baseline) with a clean **`MAX` / God Tier** badge everywhere — removing the `10,000` cap mismatch across sync/backup/rules, fixing the `25000 / 1 XP` Next Rank bug, and preventing `Infinity` XP from resetting users to Level 1.
- **Mocked & Unrouted Pages (Confirmed):** Wire **real user XP, streak, and task completion data** into Missions, Rivals, and Hall of Fame, fix the unreachable `Rivals` route, clearly label any demo leaderboard peers, and ensure Strategy is honest/scoped cleanly.
- **NEET Biology Support (Confirmed):** Add **Biology subject support** across Syllabus, reconciliation/meaningful-data checks, Analytics, Profile, and AI Mentor telemetry so NEET students have first-class tracking alongside Physics, Chemistry, and Mathematics.

---

## 1. Overview & Core Concept

- **What It Does:** Eliminates every cross-account security leak, cloud data-wipe race, infinite XP exploit, sleep-safety bypass, Tracker 360 deletion bug, AI telemetry scaling error, analytics distortion, and UI primitive breakage verified across the 290-scenario audit.
- **Target Audience / Persona:** JEE (Main & Advanced) and NEET aspirants tracking daily study hours, syllabus mastery, backlog catch-up plans, sleep/screen recovery, streaks, and AI mentor guidance across web and mobile devices.
- **Key Value:** Students can trust **every number, XP point, sleep alert, backlog schedule, cloud sync merge, and AI briefing** across multiple accounts and 365+ continuous days without lost tasks or misleading coaching.

---

## 2. User Experience & Visual Design

- **Key User Flows After Fix:**
  - *Account & Onboarding:* Returning users never see the New User Wizard prematurely while cloud sync finishes; switching Google accounts isolates all settings, Gemini keys, chat threads, store items, and tour state cleanly; onboarding catches impossible exam dates and displays pace warnings clearly even in compact mobile view.
  - *Daily Study & XP Integrity:* Quick Log actions persist cleanly and feed real daily totals; completing/unchecking tasks awards/revokes XP exactly once via a single ledger; `JeeSessionLogger` handles Personal tasks safely without double-awarding XP; Deep Focus timers prevent time-tampering and double-clicks.
  - *Level 100 MAX Experience:* At Level 100 (`800,000 XP+`), Dashboard, History, Profile, Protocols, LiveDayOverlay, Rivals, and AI Mentor consistently display `Level 100 · MAX` / `God Tier` with no broken division bars or reset bugs.
  - *NEET Biology & Tracker 360:* NEET students see a Biology section across Syllabus/Analytics/AI Mentor with custom chapter creation; Tracker 360 separates Physics vs Chemistry `"Thermodynamics"`, protects personal non-backlog tasks, handles 1,500+ lectures without dropping past day 730, and honors custom Night Owl study blocks.
  - *Real-Data Social/Mission Tabs:* Missions awards real XP and tracks live consistency; Hall of Fame and Rivals show the student's real live level/XP/score with demo peers clearly badged as simulated.
- **Visual Identity & Theme:**
  - *Light & Dark Mode Parity:* Fix `:root` tokens in `src/index.css` so light mode uses crisp white/slate surfaces (`--background: oklch(0.99 0 0)`, `--foreground: oklch(0.145 0 0)`) instead of pure black, while preserving deep obsidian `.dark` styling.
  - *UI Primitives & Motion:* Fix `slider.tsx` orientation attributes so sliders never collapse to `0px`, repair `liquid-glass-button.tsx` `asChild` / touch handling, remove `body.is-scrolling * { pointer-events: none !important; }` so taps register reliably, add `@media (prefers-reduced-motion: reduce)` safeguards, and add WebGL2 fallbacks + resource cleanup.
- **Interactive Feedback & Motion:** Clear validation messages on impossible dates/durations, honest offline/401 error messages (never falsely blaming `"rate limit"`), safe undo/confirm prompts for destructive actions (`DELETE` confirmation + touch-cancel cleanup on hold-to-delete), and stable `ErrorBoundary` recovery targeting the active UID-scoped key.

---

## 3. Key Product Decisions & Trade-Offs

- **Single Canonical Storage Namespace (`levelup_active_uid`):**
  - *Chosen Approach:* Unify `src/lib/utils.ts` and `src/context/AppContext.tsx` on `levelup_active_uid`, and UID-scope AI config/key/briefing/threads, `store_items`, and `arcade_*` keys, clearing sensitive entries on logout.
  - *Why:* Eliminates cross-account data leaks (`S051`–`S055`, `S242`) while keeping existing guest-to-account migration intact.
  - *Alternatives Considered:* Maintaining dual keys — rejected due to drift and sync bugs.
- **Unified Hard Cap at Level 100 (`MAX` Badge):**
  - *Chosen Approach:* Cap `level` at `100` in `utils.ts`, `reconciliation.ts`, `backupSchema.ts`, `firebase.ts`, and `firestore.rules`, handle `Infinity`/`NaN` safely as Level 100 when `xp === Infinity`, and fix `getXpForLevel(2..4)` minimum-step monotonicity for low custom goals (`1,000 XP`).
  - *Why:* Confirmed by user; guarantees deterministic rank math and fixes `S006`, `S010`, `S011`, `S012`, `S021`, `S023`.
- **Atomic Pure State Mutations & Tombstone Sync:**
  - *Chosen Approach:* Never compute cloud payloads inside React `setTodos(prev => ...)` updater callbacks; compute next state synchronously from refs/current state before dispatching both React updates and cloud saves; preserve tombstones with `updatedAt` across habits, monthly goals, practice sessions, and tasks.
  - *Why:* Eliminates React 19 empty-array cloud wipe races and deleted-item resurrections.
- **Security Safeguards (Server & AI Telemetry):**
  - Remove client-controlled `client_platform: "capacitor"` trust for refresh-token JSON responses; return refresh tokens only via `HttpOnly; Secure; SameSite=None; Partitioned` cookies on web.
  - Enforce `Content-Type: application/json` (`415`), safe `X-Forwarded-Host` parsing (no `500` crash), strict `isSensitiveStorageKey` blocking (`levelup_active_namespace`, `*_id_token`, `*_uid`), and full newline/attributed-XML tag sanitization before sending student telemetry to Gemini.
  - Fail closed in `deleteUserAccountAndCloudData` (never report `true` on failed delete) and reject mismatched Firebase UID attachment in `connectGoogleCalendarOffline`.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Data Flow

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Client UI (React 19)                         │
│  App Shell / Onboarding / Dashboard / Syllabus (PCM+Bio) / Backlog   │
│  Analytics / History / Protocols / Store / Missions / Rivals / AI    │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
             ┌──────────────────┴──────────────────┐
             ▼                                     ▼
┌─────────────────────────────┐       ┌────────────────────────────────┐
│   Unified State & Storage   │       │  Backend Proxy (Express/Vercel)│
│  • AppContext (Atomic Refs) │       │  • /api/auth/google/*          │
│  • levelup_active_uid scope │       │    (HttpOnly cookies, no JS    │
│  • Task XP Ledger           │       │     refresh token leak)        │
│  • Single Sleep/Coach Core  │       │  • /api/ai/chat & /mentor      │
│  • Tracker 360 Engine       │       │    (415 CT check, size cap,    │
└──────────────┬──────────────┘       │     delimiter sanitization)    │
               │                      └────────────────────────────────┘
               ▼
┌─────────────────────────────┐
│   Firebase / Sync Layer     │
│  • reconcileState (LWW +    │
│    tombstones + Level 100)  │
│  • backupSchema (strict)    │
│  • firestore.rules (cap 100)│
└─────────────────────────────┘
```

### Complete Categorized Bug Matrix (Files & Line Numbers)

#### Wave 1 — P0: Security, Auth, Namespace Isolation & Data Loss

| Bug / Scenario IDs | Category | File & Line(s) | Exact Fix |
|---|---|---|---|
| `S051`–`S055`: `getActiveStorageNamespace()` always returns `"guest"` | Cross-Account Leak | `src/lib/utils.ts:340-350` vs `src/context/AppContext.tsx:636` | Read `"levelup_active_uid"` (falling back to `"levelup_active_namespace"` for migration) so all scoped keys isolate signed-in accounts. |
| `S242`: Gemini key, config, briefing & threads un-namespaced / survive logout | Security / Leak | `src/lib/ai/aiConfigStore.ts:3-6`, `src/lib/ai/aiChatStore.ts`, `src/lib/firebase.ts:1208-1216` | UID-scope AI storage keys (`_${uid}`), clear on logout/account switch, and read scoped keys with guest fallback only when signed out. |
| Refresh token leaked to web JS via client `client_platform: "capacitor"` | Auth Security | `server.ts:245, 270-281`, `api/index.ts:1372-1418` | Never return `refresh_token` in JSON body for browser origins; require verified non-browser/native secret header or server config and keep web refresh tokens strictly in `HttpOnly` cookies. |
| `S071`: `isSensitiveStorageKey` misses `levelup_active_namespace`, `*_id_token`, legacy owner keys | Security / Backup | `src/lib/sync/backupSchema.ts:18-45` | Add `levelup_active_namespace`, `*_id_token`, `*_refresh_token`, `*_uid`, and `levelup_gemini_*` patterns to blocklist. |
| `S143`: `localStorageDump` retains sensitive keys on local-only reconcile branch | Security / Sync | `src/lib/sync/reconciliation.ts` (local-only path) | Run `stripSensitiveStorageKeys` unconditionally on all returned `localStorageDump` payloads. |
| `S247`, `S235`: Prompt injection via attributed XML tags & newlines in `playerName`/`todo.text` | AI Safety | `src/lib/ai/aiMentorServer.ts` (`sanitizePromptDelimiterTags`), `src/lib/ai/studentContextBuilder.ts:364, 419, 427, 435` | Strip/neutralize attributed XML tags (`/<\/?\s*student_telemetry[^>]*>/gi`), collapse CR/LF and control characters inside interpolated telemetry fields. |
| `S260`, `S263`: Missing `Content-Type` returns 400 not 415; malformed `X-Forwarded-Host` crashes `api/index.ts` with 500 | Backend Hardening | `server.ts:385`, `api/index.ts:494` & host parsing helper | Reject missing/non-JSON `Content-Type` on POST AI routes with `415`; wrap host/URL parsing in `try/catch` returning sanitized origin fallback instead of `500`. |
| `deleteUserAccountAndCloudData` swallows errors and returns `true` | Auth Integrity | `src/lib/firebase.ts:1241-1271` | Track delete failures, return `false` / throw descriptive error if Firestore doc delete or `user.delete()` fails (only log out on success). |
| `connectGoogleCalendarOffline` attaches Account B token to Account A user on `signInWithCredential` failure | Auth Integrity | `src/lib/firebase.ts:1007-1041` | Reject and clear temporary tokens if `auth.currentUser` email/UID mismatches or `signInWithCredential` fails. |
| `refreshGoogleToken` returns rejected 401 token until T-0s; redirect URI missing callback path | Auth / Calendar | `src/lib/firebase.ts:399, 893-895` | Add `forceRefresh` option (bypassing cache after 401), invalidate cached token on 401, and append `/api/auth/google/callback` to Vercel redirect URI. |
| React 19 empty-array cloud wipe race on `handleAddTask`, `handleStartBacklog`, `deleteTodo` | Data Loss | `src/pages/Dashboard.tsx:1091-1358` | Compute `nextTodos` outside `setTodos(...)` using a live `todosRef.current`, update state with `setTodos(nextTodos)`, and persist that exact `nextTodos` snapshot. |
| `ErrorBoundary` repairs dead unscoped `"jee_tracker_state"` key | Recovery Bug | `src/components/ErrorBoundary.tsx:52-99` | Target active UID-scoped key via `levelup_active_uid` (with legacy fallback) and preserve backup before pruning corrupt entries. |
| Premature Onboarding Wizard launch before cloud sync completes | UX / Data Trap | `src/App.tsx:293-390` | Gate wizard on `isLoaded && (!firebaseUser || isCloudSyncComplete)` and remove premature `1.2s` `forceLoaded` override for signed-in sessions awaiting sync. |
| Tracker 360: 1-click presets wipe tasks/calendar; `recalculateRoadmap` & `syncRoadmap` tombstone personal/other-plan tasks; `legacy1` collisions; `"Thermodynamics"` cross-subject collision (`S165`–`S171`, `S174`, `S177`, `S180`) | Data Loss | `src/pages/BacklogHQ.tsx:465-527`, `src/lib/backlog/signature.ts:123-126`, `src/lib/backlog/syncRoadmap.ts`, `src/lib/backlog/roadmap.ts` | Guard 0-lecture presets; scope tombstones strictly to matching `backlogPlanId` and `isBacklogTask: true`; include `subject` in chapter signature keys; tighten mid/final/part-revision regex matching; fail closed without deleting todos when calendar fetch fails. |

#### Wave 2 — P1: Core Correctness, XP Exploits, Sleep Safety & Sync Reconciliation

| Bug / Scenario IDs | Category | File & Line(s) | Exact Fix |
|---|---|---|---|
| 4 Infinite XP Exploits: Quick Log ephemeral state, Uncheck→Re-check→`JeeSessionLogger`, `S083` Syllabus toggle farm, `ImmersiveTimer` `sessionStorage` tamper | XP Integrity | `src/pages/Dashboard.tsx:740-742, 1289-1328`, `src/lib/taskContract.ts:173-175`, `src/components/ImmersiveTimer.tsx:31-43` | Persist Quick Log completion per logical day in state; track `xpAwarded`/`awardedLectureNumbers` ledger so uncheck/re-check grants `0` duplicate XP; guard `CLAIM XP` button against double-clicks; validate elapsed focus time against server/monotonic start bounds and never overwrite higher active boost. |
| `S079`, `S082`, `S084`, `S085`, `S087`: 0-XP tasks replaced with 50; status mismatch; `"Lecture 1"` completing `"Lecture 10"`; `lectureNumber: null` coerced to 0; case sensitivity | Task Contract | `src/lib/taskContract.ts` (toggle & matcher logic), `src/pages/Syllabus.tsx:585-638` | Preserve explicit `xpReward === 0` (`?? 50` instead of `\|\| 50`); match exact integer `lectureNumber` (reject `null`/`NaN` and word-boundary check `"Lecture 1"` vs `"Lecture 10"`); normalize case and scope by `subject`; unify unchecked status to `'gray'`. |
| `JeeSessionLogger` crashes on `"Personal"` tasks, double-awards XP, accepts `0` hours, leaks stale state | Logging Bug | `src/components/JeeSessionLogger.tsx:237` (and submit/reset handlers) | Guard missing subject/chapter for Personal tasks; remove duplicate XP award when task/time XP already awarded; require `hours > 0` for speed score; reset `dppStatus`/`errorCounts` whenever opened for a new task. |
| Boss Day 100% broken (`YYYY-MM-DD` vs `.toDateString()`, unused `pendingBossDayBonus`, `bossDayCompleted` never set) | Progression | `src/context/AppContext.tsx:1368-1369, 2770-2944`, `src/pages/Dashboard.tsx:2124` | Standardize on `getLocalDateString()`, wire `pendingBossDayBonus` redemption into XP grant & clear flag atomically, set `bossDayCompleted: true` on completion. |
| 4 Sleep Safety Firewall bypasses: `CoachAnalysisModal` (`0h -> 7h GREEN`), `Protocols` 32nd slot shifting `LiveDayOverlay`, `studentContextBuilder` Day 31 placeholder (`S233`), `engine.ts` double-count (`S193`), `S192` fabricated `"4h sleep logged"`, `S196`, `S198` | Student Safety | `src/components/CoachAnalysisModal.tsx:127-130`, `src/pages/Protocols.tsx:183-193`, `src/components/LiveDayOverlay.tsx:144`, `src/lib/ai/studentContextBuilder.ts:194-195`, `src/lib/coach/engine.ts` | Match `lifeMetrics` strictly by `date` (`YYYY-MM-DD`) and never append a 32nd duplicate slot; preserve explicit `0h` sleep (`??` not `\|\|`); deduplicate same-day history sleep vs `sleepLastNight`; fix RED message text when tonight is `null`; preserve `examDate`/`targetSleepHours`; enforce immutable capacity cap on RED tier. |
| `S231`, `S232`, `S234`, `S236`, `S244`, `S245`: AI Mentor 10× severity label, 100× completion %, missing 0% chapters, invisible overdue non-backlog tasks, malformed chat threads, >512KB payload | AI Telemetry | `src/lib/ai/studentContextBuilder.ts:375-378, 431`, `src/lib/ai/aiChatStore.ts` | Fix label to `Severity Axes (0-10)`; multiply `taskCompletionRate`/`avgCompletionRate` ratios properly by `100` (clamp 0–100%); include `0%` accuracy chapters in average/weak list; list overdue non-backlog tasks; strip `null`/invalid chat messages on load; cap outbound context/history window under 512KB. |
| `S187`–`S189`, `S199`–`S204`, `S206`, `S209`–`S210`, `S213`–`S215`, `S218`–`S223`, `S228`–`S229`: Coach engine bugs (dead disengagement, Timestamp throw, BKT slip/error totals/distinctDays, retention `NaN`, mission hardcoding, baseline/trend 0h coercion, tone false positives, Day-1 `TOTAL_COLLAPSE`) | Coach Engine | `src/lib/coach/` (`appContextAdapter.ts`, `bkt.ts`, `retentionModel.ts`, `trends.ts`, `baseline.ts`, `planning.ts`, `missions.ts`, `migrate.ts`, `tone.ts`, `dynamicInsight.ts`) & `src/components/coach/SpacedMemoryWidget.tsx` | Map `isMissed: true` → `hours: null`; safely convert Firestore Timestamps; clamp `correct <= attempted`; bound BKT `errorTotals <= attempted - correct` & deduplicate `distinctDays`; fix ISO date parsing and past-`examDate` floor in `retentionModel`; gentle first-retrieval expansion; guard `NaN` in planning & classify Mock Tests as active practice; preserve genuine `0h` sleep/screen; check `screenEscalating` against downward slope; replace hardcoded Physics mission with actual weakest chapter & respect novice tier; preserve `subject`/`chapter` in migration; guard `null` in `sanitizeHistoryArray`; tighten word-boundary regex in `containsBannedPhrase`; separate today vs yesterday in dynamic insight; soften Day-1 state and trigger `LOW_ACCURACY_WARNING` on 20% accuracy deep days. |
| `S121`, `S123`–`S125`, `S127`–`S137`, `S144`: Multi-device sync reconciliation flaws (31-slot ring overwriting Jan with Dec, empty `backlogPlan` wiping cloud, stale local overwriting 15 newer cloud fields, uncheck reversion, duplicate preference, missing tombstones for habits/goals/sessions, `"Player 1"` rename revert, identical-snapshot churn) | Sync Engine | `src/lib/sync/reconciliation.ts`, `src/lib/sync/backupSchema.ts` | Key `lifeMetrics` by `YYYY-MM-DD` (retaining full year history); guard empty `backlogPlan` overwrite; compare `localIsNewer` / `lastLocalMutationTime` properly on goals/profiles/tasks/syllabus/sleep; preserve unchecks & tombstones for todos, habits, monthlyGoals, and practiceSessions; support explicit rename back to `"Player 1"`; return `changed: false` on identical snapshots; reject `NaN`/`Infinity`/empty todo IDs & accept numeric epoch history dates in backup schema (`S073`, `S075`). |
| `S028`–`S029`, `S033`, `S035`, `S038`: Store displayed vs charged cost divergence, `Infinity` cost, offline spend/earn merge, Streak Freeze local-only, Arcade Key resurrection | Store & Economy | `src/pages/Store.tsx`, `src/lib/sync/reconciliation.ts`, `src/context/AppContext.tsx` | Use one single `getStoreItemCost(base, uses)` helper capped at safe finite max (`uses <= 20` or clamped cap); reconcile `xp` and `totalSpentXp` monotonically with additive delta merging; UID-scope & sync `store_items`, `streakFreezes`, and `arcade_*`; track disposed Arcade Key tombstones so they never resurrect. |
| `S064`, `S066`, `S097`, `S109`, `S112`: Rollover `:30` truncation, `YYYY-MM-DD` UTC shift, 90-day hiatus truncation, `Settings.handleSave()` missing `setCachedRolloverTime` | Dates & Settings | `src/lib/utils.ts:138-182, 213-219`, `src/lib/goalPresets.ts`, `src/pages/Settings.tsx:394-416`, `src/lib/rollover.ts` | Parse `HH:MM` as `hours + minutes / 60` (`"05:30" -> 5.5`); use consistent local end-of-day math in `calculate8HourGoalXp`; convert UTC ISO strings to local logical date in `getStandardDateKey`; remove 60-day truncation cap for absence/history backfill; call `setCachedRolloverTime(rolloverTime)` on Settings save and fix hold-to-delete touch/unmount cleanup. |
| `S146`, `S148`–`S150`, `S152`–`S155`, `S157`, `S162`, `S172`–`S173`, `S179`, `S182`: Tracker 360 math, horizon, Night Owl start time, overdue reporting, legacy detection, in-flight uncheck race, PDF Unicode | Backlog Engine | `src/lib/backlog/metrics.ts`, `src/lib/backlog/roadmap.ts`, `src/lib/backlog/adaptive.ts`, `src/lib/backlog/pdfExport.ts` | Grade 0-chapter plan honestly (not `COMFORTABLE/98`); unify revision/qCount/daily-cap math between `calculateMetrics` and `generateRoadmap`; deduplicate `selectedLectures`; raise horizon guard safely beyond 730 days; honor `studyBlockStart`/`End` instead of hardcoded `09:00`; report positive overdue days; avoid fabricating Lecture 1 on practice-only chapters; extend past deadline from `today`; detect legacy backlog tasks; merge in-flight calendar sync with latest local check state; transliterate `−`, `→`, `×` in `sanitizePdfText`. |
| `S268`, `S270`–`S274`, `S276`–`S278`, `S282`, `S286`: StudyBlock & Calendar validation/alignment | Calendar & StudyBlock | `src/lib/studyBlock.ts`, `src/lib/calendar.ts`, `src/pages/StudyCalendar.tsx` | Reject impossible dates like `2026-02-31`; prioritize `backlogPlan` block over `scheduleProfile` and ignore legacy unscoped profile when scoped exists; heal `NaN` duration, preserve valid `startTime` when `endTime` is corrupt, strip inverted `endTime < startTime`; respect 3AM logical day at `02:00 AM`; preserve duplicate IDs & spill overflowing tasks cleanly to next day; return `false` for `local-`/empty IDs in `updateCalendarEventTime`; preserve `specificStartTime` when `specificEndTime` omitted. |

#### Wave 3 — P2: Level 100 MAX Cap, NEET Biology, Analytics Accuracy, Real-Data Tabs & UI Polish

| Bug / Scenario IDs | Category | File & Line(s) | Exact Fix |
|---|---|---|---|
| `S006`, `S010`–`S012`, `S021`, `S023`: Level 100 cap mismatch, `Infinity -> Level 1`, low-goal jump 1→5, `25000 / 1 XP` Next Rank bar | Level 100 MAX | `src/lib/utils.ts:11-55`, `src/pages/History.tsx:215`, `src/pages/Dashboard.tsx`, `src/pages/Protocols.tsx`, `src/components/LiveDayOverlay.tsx`, `src/lib/sync/backupSchema.ts`, `src/lib/sync/reconciliation.ts`, `firestore.rules:12, 37` | Cap `level` strictly at `100` everywhere (including `firestore.rules:37`); map `Infinity` XP → `Level 100`; ensure minimum monotonic gap for Levels 2..4 on `1,000 XP` goals; render `MAX · God Tier` in History/Dashboard/LiveDayOverlay/Protocols instead of `25000 / 1 XP` or hardcoded `800000 - xp`. |
| `S046`, `S049`: NEET Biology recognition + tombstone safety; Biology UI support | NEET / Biology | `src/lib/sync/reconciliation.ts`, `src/context/AppContext.tsx`, `src/pages/Syllabus.tsx`, `src/pages/Analytics.tsx`, `src/pages/Profile.tsx`, `src/lib/ai/studentContextBuilder.ts` | Add `Biology` subject key across default syllabus state, `hasMeaningfulUserData`, Syllabus tabs (plus add/edit/delete/search chapter UI), Analytics breakdown, Profile mastery, and AI Mentor context when `targetExam === 'NEET'`. |
| Analytics distortions: exclude today from WoW, unweighted EMA accuracy, session-weighted mistakes, slow NEET speed benchmark, `sleepTime \|\| 6.0`, `ContributionSkyline` null crash | Analytics | `src/pages/Analytics.tsx`, `src/components/coach/AnalyticsCoachSection.tsx:174-212`, `src/pages/History.tsx:142`, `src/lib/coach/trends.ts:280`, `src/components/ui/contribution-skyline.tsx` | Include today's live hours/XP in WoW; compute question-weighted accuracy and wrong-question-weighted mistakes; use exam-aware speed benchmarks (JEE Main 25, Adv 18, NEET 60 Q/hr); separate `subject:chapter` for `"Thermodynamics"`; keep real `0h` sleep; guard `null` items & large date spreads in `ContributionSkyline` + memoize History coach reports. |
| Mocked / Unrouted tabs: `Missions`, `HallOfFame`, `Rivals`, `Strategy` | Real-Data Tabs | `src/pages/Missions.tsx:19, 131`, `src/pages/HallOfFame.tsx:136`, `src/pages/Rivals.tsx`, `src/App.tsx:1557` | Wire `Missions.toggleQuest` through canonical XP/task updater and drive Consistency Tracker from real `streakDays`/history; route `'rivals'` in `App.tsx` to `<Rivals />` (with bounded 0–300 score math fixing `S021` and clear demo-peer labels); replace hardcoded `LVL 42` in `HallOfFame` with live user XP/rank and label demo peers clearly. |
| Onboarding Step 5/6 & Dashboard Task Edit/Drag/Sort polish | UX Polish | `src/components/onboarding/NewUserOnboardingWizard.tsx`, `src/pages/Dashboard.tsx`, `src/pages/Profile.tsx` | Add `min` date check and show `exceedsMaxLimit` warning even when `compact=true`; add inline Task Edit & `-1` guard / `updatedAt` / cloud save on drag reorder; add `"DELETE"` confirmation in Profile nuke modal & persist badge progress. |
| Light-mode `:root` black background, `slider.tsx` orientation, `liquid-glass-button` `asChild`, `body.is-scrolling` lock, WebGL2 cleanup & `prefers-reduced-motion` | UI Primitives | `src/index.css:65-67`, `src/components/ui/slider.tsx`, `src/components/ui/liquid-glass-button.tsx`, `src/components/ui/lunar-gravity-card.tsx`, `src/components/ui/shader-animation.tsx`, `src/components/ui/web-gl-shader.tsx` | Restore light-mode `--background`/`--foreground` tokens; match Base UI `data-orientation` in `slider.tsx`; fix `React.Children.only` & disabled/focus states in `liquid-glass-button`; remove `pointer-events: none !important` scroll lock; wrap WebGL2 init in safe fallback + dispose textures/contexts + cap DPR + add `@media (prefers-reduced-motion: reduce)`. |

### Verification Strategy

1. Run `compile_applet` and `lint_applet` (`tsc --noEmit`) with zero errors after each wave.
2. Run `npx eslint firestore.rules` with zero errors after updating the Level `100` cap rule.
3. Run `npm test` (all 129 existing baseline tests) **plus** targeted Vitest checks reproducing every key scenario failure across Suites `01`–`08` (Level 100+, namespace isolation, XP exploit guards, sleep firewall, AI telemetry scaling/sanitization, Tracker 360 signatures, multi-device sync tombstones, StudyBlock/Calendar edge cases, backend `415`/host safety).
4. Visually verify mobile and desktop layouts for light/dark contrast, onboarding, Dashboard, Syllabus (including Biology for NEET), Analytics, History `MAX` badge, Store, Missions, Rivals, and Hall of Fame, then restart the dev server cleanly.
