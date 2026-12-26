# LevelUp Study — New-User Onboarding Audit & 8-Step Implementation Strategy

> **Status:** Read-only audit & curated strategy report (no source code modified).  
> **Repo baseline:** `main` @ `aa904e4` (`npm run lint`, `npm test` 123/123, and `npm run build` previously green).  
> **Lenses applied:** **Gravitas** (evidence-first recon), **Superpowers** (brainstorming / writing-plans), **ECC** (code review & quality), **LevelUp Study Agentic Skills** (architecture, offline sync, adaptive coach), **Frontend UI & A11y**, and **Ponytail** (minimum clean change, reuse existing modules, zero bloat).

---

## 1. Executive Summary

Your first-launch flow is currently **broken in multiple compounding ways**. Instead of guiding a brand-new student smoothly from Welcome → Setup → Full Tour, a fresh install currently hits:

1. **A double-click Welcome trap** (`handleEnterApp()` skips `dismissWelcomeHero()` when `morningStep === "welcome"`).
2. **Up to 6 clashing popups** firing out of order or stacked over each other — including **two duplicate Name inputs**, a **hardcoded Class 11 / JEE Rules popup**, and **morning check-in / skull "Consistency Broken" / yesterday's sleep modals** meant only for returning users.
3. **A silently disabled app tour**: `TourGuide.tsx` literally initializes **every new user** with all tour steps set to `true` (completed!), and even if triggered manually it renders an opaque background with a broken `backdrop-` class, forces a checkbox before continuing, has no Skip/Back/Progress UI, and breaks if `class11EndDate` is empty or tabs are level-locked.

The good news: **almost every building block you want already exists** (`goalPresets.ts`, Settings pace cards, `hasMeaningfulUserData()`, `TourGuide.tsx`, `WelcomeHero`, and `computeDaysRemaining()`). A clean, Ponytail-sized refactor can unify everything into your exact **8-step journey** without adding any new dependencies.

---

## 2. Multi-Skill Audit Findings (Verified File:Line)

### Severity: CRITICAL

| ID | Lens | Location | Defect & Root Cause | User Impact |
|---|---|---|---|---|
| **C1** | Gravitas / Bug | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L27-L45) | When `localStorage.getItem('app_tour_completed')` is `null` (brand-new user), the `useState` initializer returns `allStepsComplete` with every step set to `true`! (It also omits `analytics-tracker`.) | **The entire guided tour is disabled by default for every new user.** |
| **C2** | Gravitas / Bug | [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L363-L370), [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1371), [AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L1305-L1331) | On fresh install, both `showWelcomeHero` (`true`) and `morningStep` (`"welcome"`) are active. Clicking **Continue as Guest / Launch Command Center** ([App.tsx:1500-1506](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1500-L1506)) hits `if (morningStep === "welcome")` and calls `setMorningStep("days_left")`, **without calling `dismissWelcomeHero()`**. Line `1371` keeps rendering the Welcome Hero because `showWelcomeHero` is still `true`. | New users are **trapped on the Welcome screen** and must click the primary CTA **twice** just to leave. |
| **C3** | Architecture / UX | [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L336-L350), [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L726-L733), [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1618-L1700), [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1580), [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L3882) | **6 uncoordinated onboarding/morning modals fire without a shared `onboardingCompleted` / `isNewUser` gate:** `WelcomeHero` → `morningStep="days_left"` → `morningStep="metrics"` (yesterday's sleep/screen time!) → `morningStep="absence"` (skull **"Consistency Broken"**!) → `showNameModal` (`z-[9999]`) → `Rules` modal (`z-[99999]`, asks for name *again*) → `!isClass11SetupDone` (`z-[9999]`). `Rollover` ([App.tsx:1825](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1825)) and `Missed Days` ([App.tsx:2130](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L2130)) also don't gate on `isNewUser`. | Hostile, confusing Day-1 experience; accuses brand-new users of breaking consistency and asks for yesterday's sleep/screen time before they've ever studied. |

### Severity: HIGH

| ID | Lens | Location | Defect & Root Cause | User Impact |
|---|---|---|---|---|
| **H1** | Frontend UI / A11y | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L160) | Truncated class `backdrop-` (invalid Tailwind utility), and `dark:bg-black bg-slate-50` is **100% opaque** instead of translucent. | Completely blacks/whites out the underlying app during the tour instead of spotlighting it. |
| **H2** | Architecture / Bug | [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L2284-L2298), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L259-L261) | The first tour step (`dashboard-log`) only mounts when `class11EndDate` is truthy. If a user skips the end date, `dashboard-log` never renders, breaking the entire `dashboard-log` → `dashboard-player` → `dashboard-tasks` chain. | Skipping end date silently kills the Dashboard tour. |
| **H3** | Architecture / UX | [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1245-L1261) + page files below | 3 tabs are **level-locked** for new Level 1 users: **Missions** (`quests`, Lvl 3), **Protocols** (`protocols`, Lvl 4), **Store** (`store`, Lvl 8). Meanwhile `Syllabus.tsx:62-65`, `Analytics.tsx:31-35`, `History.tsx:27-30`, `Missions.tsx:19-22`, `Protocols.tsx:27-30`, `Store.tsx:112-116` each fire isolated `setTimeout` triggers on mount — and **Tracker 360 (`BacklogHQ`), Profile, Settings, Calendar, and Floating AI Mentor have no tour steps at all.** | A new user cannot complete a real full-app tour on Day 1, and misses key features (Tracker 360, AI Mentor, Calendar, Settings). |
| **H4** | ECC / Bug | [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L3908-L3931) | Rules modal asks for `playerName` a **second time** and calls `setPlayerName(e.target.value)` on **every keystroke**. That triggers `App.tsx:726-733` (`useEffect` on `playerName`) which toggles `showNameModal` (`true`/`false`) mid-typing! | Input flickering / modal fighting if a user clears the name box. |
| **H5** | Offline Sync / Security | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L29), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L50), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L64), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L72) | `app_tour_completed` is stored **unscoped** in `localStorage` (not prefixed by account UID namespace). | One user completing the tour disables it for another Google account on the same device. |
| **H6** | Adaptive Coach / UX | [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1396-L1409) | `handleSetDate` hardcodes **8h/day** (`days * 8 * 300`), computes `days` with raw UTC `new Date(tempDate).getTime() - Date.now()` instead of `computeDaysRemaining(tempDate)`, and resets `dailyTarget` if `> 500` back to `100`. | No choice of study dedication (4h/6h/8h/10h/Custom), timezone off-by-one risk, and silently overrides high daily targets. |
| **H7** | Frontend UI / A11y | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L188-L214), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L107-L119) | Forces users to tick `"I understand how this works"` before enabling **Continue**; has **no Skip Tour button**, **no Back button**, **no Step X / Y counter**, **no `Escape` key handler**, and uses hardcoded tooltip offsets (`220`/`240`/`320`/`340`). | Frustrating UX, keyboard trap/no escape, and tooltip clipping on narrow phones. |

### Severity: MEDIUM

| ID | Lens | Location | Defect & Root Cause |
|---|---|---|---|
| **M1** | Offline Sync / Schema | [AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L250-L330), [reconciliation.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/reconciliation.ts#L720-L760), [backupSchema.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/backupSchema.ts#L155-L250) | No `studentClass`, `targetExam`, `dailyGoalHours`, `goalMode`, `onboardingCompleted`, or `onboardingCompletedAt` fields exist. `reconciliation.ts:736-739` also omits `hasSeenRules`. | Class/Exam/Goal choices wouldn't persist across devices or backups unless added here. |
| **M2** | Adaptive Coach / Copy | [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1598), [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L3903), [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L3934), [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1698) | Hardcoded `"Class 11th academic year"`, `"JEE RPG Study Deck"`, `"Conquer your JEE Rank"`, `"The JEE competition does not pause"`. | Breaks tone for Class 10, Class 12, Dropper, and NEET students. |
| **M3** | ECC / Memory & Closures | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L260), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L275), `Syllabus.tsx:63`, `Protocols.tsx:28`, `Missions.tsx:20`, `History.tsx:28` | Uncleaned `setTimeout` calls on unmount; `handleGotIt` omitted from `useEffect` deps in `TourGuide.tsx:275` (stale closure risk). | Orphaned timers firing after tab switches or stale step transitions. |
| **M4** | Gravitas / Date Bug | [App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L357-L361), [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1416-L1421) | `targetDateStr` fallback `${new Date().getFullYear() + 1}-04-01` drifts during Jan–Mar; `daysLeft` uses raw `new Date(class11EndDate).getTime() - Date.now()` instead of `computeDaysRemaining()`. | Inconsistent countdown days vs Settings goal cards (`goalPresets.ts:108-128`). |
| **M5** | Architecture / Overlap | [Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1516-L1519), [OnboardingIntake.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/coach/OnboardingIntake.tsx#L155-L207) | Separate 4-question SRL intake modal (`OnboardingIntake`) exists outside onboarding. | Keep it optional inside Coach/Settings — do **not** stack it on Day 1. |
| **M6** | Offline Sync / Export | [AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L3253-L3313) | `exportLocalBackup` exports `class11EndDate`/`isClass11SetupDone`/`hasSeenRules` and raw `appTourCompleted`, but needs the new onboarding profile fields once added. | Incomplete cross-device cloning if omitted. |

### Severity: LOW

| ID | Lens | Location | Defect |
|---|---|---|---|
| **L1** | Tailwind Cleanup | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L198), [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L207) | Duplicate/conflicting classes: `text-slate-600 ... text-slate-600`, `dark:text-cyan-300 dark:text-cyan-400`, `hover:dark:text-white text-slate-900`. |
| **L2** | UX / Discoverability | `src/pages/Settings.tsx` | No **Replay App Tour** button if a user skips or wants to revisit the tour later. |
| **L3** | Tour Coverage | [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L31-L40) | `analytics-tracker` is rendered in `Analytics.tsx:831` but missing from `allStepsComplete` in `TourGuide.tsx`. |

---

## 3. Alignment With Existing Draft Plan

Your repo already contains an unimplemented draft: [2026-10-29-new-user-onboarding-architecture.md](file:///c:/Users/pc/Downloads/levelup-study%20(5)/docs/superpowers/plans/2026-10-29-new-user-onboarding-architecture.md).

| Area | Existing Draft Plan | Your Exact Requested Journey (Authoritative) |
|---|---|---|
| Wizard steps | 3-step `CadetOnboardingWizard` (Identity+Cohort+Exam, Schedule Archetype, Backlog) | **8-step journey:** Welcome → Name → Rules → Class → Exam → End Date → Goal/Dedication Cards + Custom → Full App Tour |
| Class options | `CLASS_11`, `CLASS_12`, `DROPPER` | **`10th`, `11th`, `12th`, `Dropper`** (with clear note: *"Currently uses Class 11 syllabus; more syllabi coming soon"*) |
| Exam options | `JEE_MAINS_ADVANCED`, `NEET_UG` | **`JEE`, `NEET`** (keep UI/copy exam-aware; syllabus stays current PCM with future-ready `targetExam` field) |
| Daily dedication | Schedule archetypes (School/Dummy/Dropper) | **Existing Settings pace cards (`4h, 6h, 8h, 10h, 12h, 14h, 16h` from `goalPresets.ts`) + `Custom` hours/XP card** |
| Rules step | Dropped/folded away | **Explicit Rules step** right after Name (exam-adaptive copy, no duplicate name field!) |
| Full app tour | Not addressed | **First-class redesigned full-app tour** right after setup finishes |
| Reusable existing check | Proposed custom `isNewUser` logic | **Reuse existing `hasMeaningfulUserData(boot.state)`** ([reconciliation.ts:40](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/reconciliation.ts#L40)) |

---

## 4. Target 8-Step First-Time User Journey

```mermaid
flowchart LR
    S1["1. Welcome Screen\n(Google Sign-In or Guest)"] --> S2["2. Enter Name\n(playerName)"]
    S2 --> S3["3. Rules of the Arena\n(Exam-adaptive, no dup name)"]
    S3 --> S4["4. Select Class\n10th / 11th / 12th / Dropper"]
    S4 --> S5["5. Target Exam\nJEE / NEET"]
    S5 --> S6["6. Syllabus End Date\n(computeDaysRemaining)"]
    S6 --> S7["7. Dedication Goal Cards\n4h / 6h / 8h* / 10h / 12h / 14h / 16h + Custom"]
    S7 --> S8["8. Full App Tour\n(Interactive Spotlight + Locked-Tab Previews)"]
    S8 --> D["Dashboard (Clean Day 1)\nNo skull / No yesterday sleep modal"]
```

### Step-by-Step UX Specification

| Step | Screen / Component | Input / Action | Notes & Edge Cases |
|---|---|---|---|
| **1** | **Welcome Screen** (`App.tsx:1371`) | Optional **Sign in with Google** + **Continue as Guest / Start Setup** | Fix C2 so clicking Continue **always** calls `dismissWelcomeHero()` and routes new users into the onboarding wizard (returning users with `hasMeaningfulUserData` skip steps 2–7 and go straight to morning check-in). If Google sign-in pulls an existing cloud account with data, **skip straight to Dashboard**. |
| **2** | **Enter Name** (Wizard Step 1/6) | Single text input (`playerName`, trimmed, 2–40 chars) | Pre-fills from `firebaseUser.displayName` if signed in via Google. Replaces both `showNameModal` and the duplicate name box in Rules. |
| **3** | **Rules** (Wizard Step 2/6) | Read concise 4-rule deck + **I'm Ready** | Replaces `Dashboard.tsx:3882` popup. No duplicate name input! Copy adapts later once exam is chosen, or stays clean/universal (*"Conquer your target exam"*). |
| **4** | **Class Selection** (Wizard Step 3/6) | 4 tactile cards: **`10th`**, **`11th`**, **`12th`**, **`Dropper`** | Include a calm, honest inline badge: *"Note: The syllabus library is currently built for Class 11. Your class is saved to personalize future updates & pacing."* |
| **5** | **Exam Aim** (Wizard Step 4/6) | 2 tactile cards: **`JEE`** (Mains & Advanced) / **`NEET`** (UG) | If `NEET` is chosen, show a light info chip: *"Chemistry & Physics are ready now; Biology syllabus expansion is coming soon."* Saves `targetExam` for AI Mentor tone, dashboard copy, and future syllabus switching. |
| **6** | **Syllabus Completion End Date** (Wizard Step 5/6) | Date picker (`class11EndDate`) with smart defaults by class + `Skip` option | Reuse `computeDaysRemaining()` from [goalPresets.ts:108-128](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/goalPresets.ts#L108-L128). Smart suggested default date buttons (e.g., `+6 mo`, `Jan 31`, `Apr 1` computed safely — no Jan–Mar year bug!). If skipped, `daysRemaining` cleanly falls back to `DEFAULT_DAYS_REMAINING` (`300`). |
| **7** | **Daily Goal / Dedication Cards** (Wizard Step 6/6) | Shared `<GoalPaceSelector />` component showing **4h / 6h / 8h (Recommended) / 10h / 12h / 14h / 16h + `Custom`** | Shows `dailyXp`, `totalHoursRemaining`, and `goalXp` auto-calculated from Step 6's end date via `buildAchievableGoalCards()`. **Custom card** lets user drag a slider / type custom hours (`1–16 h/day`, decimal steps `0.5`) and shows live XP equivalent (no raw confusing `800000` input required by default; optional toggle for advanced users who want raw XP). Finishing Step 7 atomically saves all fields, marks `onboardingCompleted = true`, `hasSeenRules = true`, `isClass11SetupDone = true`, `morning_roadmap_completed_${todayKey} = true`, and launches **Step 8 (Tour)**. |
| **8** | **Full App Tour Journey** (Enhanced `TourGuide.tsx`) | Guided, skippable spotlight tour across the whole app | Starts immediately on Dashboard after clicking **Launch Dashboard & Start Tour** (also offers **Skip Tour — Explore on my own**, replayable anytime from Settings). Supports **Back / Next / Skip / `Escape`**, **Step X / Y** progress bar, and **preview cards** for level-locked tabs so new users see the entire app! |

---

## 5. Data Model, Offline Sync & Backward Compatibility

### Minimal New Fields (Pure Ponytail — no over-engineering)

Add these optional, backward-compatible fields to `AppContext` (`AppState`), `reconciliation.ts`, `backupSchema.ts`, and `exportLocalBackup`:

```ts
export type StudentClassOption = '10th' | '11th' | '12th' | 'dropper';
export type TargetExamOption = 'JEE' | 'NEET';
export type GoalMode = 'preset' | 'custom';

// Add to AppContext / AppState / Sync payload:
studentClass: StudentClassOption | null;      // default: null (returning users unaffected)
targetExam: TargetExamOption | null;          // default: null (UI falls back to 'JEE' display copy)
dailyGoalHours: number | null;                // default: null (e.g. 4, 6, 8, 10, 12, 14, 16, or custom 7.5)
goalMode: GoalMode;                           // default: 'preset'
onboardingCompleted: boolean;                 // default: false
onboardingCompletedAt: number | null;         // epoch ms
```

### Safe Returning-User Bypass Rule (Zero Surprise Re-Onboarding)

A user skips the new onboarding wizard (`isNewUser === false`) if **ANY** of these are true:
1. `onboardingCompleted === true`, OR
2. `hasMeaningfulUserData(state)` ([reconciliation.ts:40](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/reconciliation.ts#L40)) is `true` (has XP, history, todos, backlog, etc.), OR
3. `hasSeenRules && isClass11SetupDone && playerName && playerName !== "Player 1"` (legacy completed setup).

### Reconciliation Rules ([reconciliation.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/reconciliation.ts#L720-L760))
- `hasSeenRules`: `Boolean(localState.hasSeenRules || cloudState.hasSeenRules)` *(fixes existing omission!)*
- `onboardingCompleted`: `Boolean(localState.onboardingCompleted || cloudState.onboardingCompleted)`
- `onboardingCompletedAt`: earliest non-null finite timestamp (or `localState` if only one set)
- `studentClass`: `localState.studentClass || cloudState.studentClass || null` (prefer whichever side has newer `lastSyncTimestamp` when both are non-null)
- `targetExam`: same timestamp tie-break, fallback `null`
- `dailyGoalHours`: clamp finite number to `[1, MAX_ACHIEVABLE_DAILY_HOURS]` (`1..16`)
- `goalMode`: `'custom'` if explicit, else `'preset'`

### UID-Scoped Tour Storage (Fixes H5)
Replace hardcoded `'app_tour_completed'` in [TourGuide.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/components/TourGuide.tsx#L29) with:
```ts
const getTourStorageKey = (uid?: string | null) =>
  uid ? `app_tour_completed_${uid}` : 'app_tour_completed_guest';
```
*(Using `getScopedStorageKeys(uid)` pattern already used in `AppContext.tsx:1463`!)*

---

## 6. Curated Step-by-Step Implementation Plan (Exact Files & Lines)

Each task is an atomic, testable slice (<150–200 lines diff where practical) following **GSD / Superpowers TDD / Ponytail**.

---

### Task 1: Add Schema, Sync, Backup & `isNewUser` Gate (Data Layer First)
**Files to modify:**
- [src/context/AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L250-L330) — add state interface fields + setters (`studentClass`, `targetExam`, `dailyGoalHours`, `goalMode`, `onboardingCompleted`, `onboardingCompletedAt`, `isNewUser`, `completeOnboarding(payload)`).
- [src/context/AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L1018-L1078) — add boot defaults (`studentClass: null`, `targetExam: null`, `dailyGoalHours: null`, `goalMode: "preset"`, `onboardingCompleted: false`, `onboardingCompletedAt: null`).
- [src/context/AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L1460-L1515) — hydrate new fields inside `applyStateSnapshot`.
- [src/context/AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L1970-L1990) — **guard cloud-sync rollover**: if `!onboardingCompleted && !hasMeaningfulUserData(mergedState)`, do **not** call `setNeedsRollover(true)` or `setPendingMissedDays(gaps)`.
- [src/context/AppContext.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/context/AppContext.tsx#L3253-L3313) — include new fields in `exportLocalBackup`.
- [src/lib/sync/reconciliation.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/reconciliation.ts#L720-L760) — reconcile `hasSeenRules`, `studentClass`, `targetExam`, `dailyGoalHours`, `goalMode`, `onboardingCompleted`, `onboardingCompletedAt`.
- [src/lib/sync/backupSchema.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/sync/backupSchema.ts#L179-L207) — allowlist & validate `studentClass` (`['10th','11th','12th','dropper']`), `targetExam` (`['JEE','NEET']`), `dailyGoalHours` (`1..16`), `goalMode` (`['preset','custom']`), `onboardingCompleted` (`boolean`), `onboardingCompletedAt`.

**Add one pure helper** (easy to unit test in Vitest):
```ts
// Inside src/lib/sync/reconciliation.ts (or src/lib/onboarding.ts)
export function shouldRunOnboarding(state: any): boolean {
  if (!state) return true;
  if (state.onboardingCompleted) return false;
  if (hasMeaningfulUserData(state)) return false;
  const legacyDone =
    Boolean(state.hasSeenRules) &&
    Boolean(state.isClass11SetupDone) &&
    Boolean(state.playerName && state.playerName.trim() && state.playerName !== "Player 1");
  return !legacyDone;
}
```

**Optional tiny AI context hook (3 lines):**
- [src/lib/ai/studentContextBuilder.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/ai/studentContextBuilder.ts#L21-L46) — add optional `studentClass?: string | null; targetExam?: string | null;` so the AI Mentor knows whether the student is a Class 11 JEE aspirant vs Dropper NEET aspirant.

---

### Task 2: Extract Shared `<GoalPaceSelector />` + Add **Custom** Goal Card (Ponytail Reuse)
**Create:** `src/components/GoalPaceSelector.tsx`  
**Modify:** [src/pages/Settings.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Settings.tsx#L675-L925) (replace inline JSX with `<GoalPaceSelector />`).

**Why:** Eliminates 250 lines of duplication and guarantees Onboarding Step 7 and Settings Section 02 share the exact same `4h / 6h / 8h (Recommended) / 10h / 12h / 14h / 16h + Custom` cards and math from [src/lib/goalPresets.ts](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/lib/goalPresets.ts#L37-L236).

**Minimal Custom Card spec inside `<GoalPaceSelector />`:**
- Renders right alongside `otherCards` in the same grid.
- Selecting **Custom** reveals:
  - Daily hours slider + numeric input (`min={1}`, `max={16}`, `step={0.5}`) — reuses `calculateGoalXpForDailyHours(customHours, daysRemaining, currentXp)`.
  - Live summary: `X.X h/day · (X*300) XP/day · totalHours h total · goalXp XP`.
  - Optional collapsible `"Enter custom total XP instead"` link for power users.
- Props:
  ```ts
  interface GoalPaceSelectorProps {
    endDateStr: string | null | undefined;
    currentXp: number;
    totalXpGoal: number;
    dailyGoalHours?: number | null;
    goalMode?: 'preset' | 'custom';
    onSelect: (payload: {
      goalXp: number;
      hoursPerDay: number;
      goalMode: 'preset' | 'custom';
    }) => void;
    compact?: boolean; // slightly tighter padding for onboarding modal
  }
  ```

---

### Task 3: Build `<NewUserOnboardingWizard />` (Steps 2–7 in One Clean Modal)
**Create:** `src/components/onboarding/NewUserOnboardingWizard.tsx`

A single centered, scrollable, glassmorphic modal with a thin top progress bar (`Step X of 6`), **Back** button, **Enter** keyboard submit, and Framer Motion slide transitions covering:
1. **Name** (`playerName`, pre-filled from `firebaseUser?.displayName`, autofocus, trimmed validation).
2. **Rules** (4 concise rules — zero duplicate name input; adapts wording once user picks exam or uses clean universal wording).
3. **Class** (`10th`, `11th`, `12th`, `Dropper` — note that current syllabus is Class 11).
4. **Target Exam** (`JEE`, `NEET` — note that Physics & Chemistry are active; Biology coming soon for NEET).
5. **Syllabus End Date** (date input + 3 quick-preset chips + `Skip` button, live `computeDaysRemaining()` preview).
6. **Dedication Goal** (`<GoalPaceSelector compact />` with `4h–16h + Custom`, defaulting to `8h Recommended`).

**On Finish (`handleComplete`):**
1. Call `completeOnboarding({ playerName, studentClass, targetExam, class11EndDate, totalXpGoal, dailyGoalHours, goalMode })`:
   - Sets `hasSeenRules = true`, `isClass11SetupDone = true`, `onboardingCompleted = true`, `onboardingCompletedAt = Date.now()`.
   - Writes `morning_roadmap_completed_${todayKey} = "true"` and `rollover_completed_${todayKey} = "true"` (prevents skull/sleep modals right after finishing onboarding!).
   - Calls `dismissWelcomeHero()`.
   - Keeps `dailyTarget` if `> 0` (fixes H6 bug where `dailyTarget > 500` got reset to `100`).
2. Offers primary button **`Start Full App Tour →`** (calls `tour.startFullTour()`) and secondary subtle link **`Skip tour for now`** (marks tour skipped/completed for this UID).

**Accessibility built-in:** `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focus moves to step heading on change, `radiogroup` / `aria-checked` on Class/Exam/Goal cards, contrast-checked dark & light mode tokens.

---

### Task 4: Fix Welcome Trap & Suppress Clashing Popups in `App.tsx` and `Dashboard.tsx`
**Files to modify:**
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L336-L350) — when initializing `morningStep`, return `null` if `shouldRunOnboarding(boot.state)` (Wait: `App.tsx` can simply check `if (isNewUser) return null` or initialize safely via `useEffect` once `isLoaded`).
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L363-L370) — **Fix C2 directly:**
  ```ts
  const handleEnterApp = () => {
    dismissWelcomeHero(); // ALWAYS dismiss so user never gets trapped!
    if (isNewUser) {
      setMorningStep(null); // Go straight into NewUserOnboardingWizard (Steps 2–7)
    } else if (morningStep === "welcome") {
      setMorningStep("days_left"); // Returning users keep morning roadmap
    }
    vibrate(HAPTIC_PATTERNS.SUCCESS);
  };
  ```
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L357-L361) — replace raw `Date.now()` / `${getFullYear()+1}-04-01` math with `computeDaysRemaining(class11EndDate)`. (Fixes M4.)
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L726-L733) — gate `showNameModal` with `if (!isLoaded || isNewUser) { setShowNameModal(false); return; }` (stops fighting the wizard/Rules input — fixes H4).
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1825) & [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L2130) — add `&& !isNewUser` to Rollover and Missed Days portals.
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L2984-L2987) — hide `<FloatingAIMentor />` while `isNewUser` onboarding wizard is open.
- [src/App.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L2997-L3006) — pass `activeTab`, `onNavigateTab={handleTabChange}`, and `userLevel={level}` into `<TourProvider>` so the tour can **auto-switch tabs**!
- [src/pages/Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1580) — gate legacy `!isClass11SetupDone` modal behind `&& !isNewUser` (or delete it completely once legacy fallback isn't needed — Settings already edits end date!).
- [src/pages/Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L3882) — gate legacy `!hasSeenRules` modal behind `&& !isNewUser`, AND **remove the duplicate `playerName` input block** ([Dashboard.tsx:3908-L3931](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L3908-L3931)).
- [src/pages/Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1396-L1421) — reuse `computeDaysRemaining()` and `calculateGoalXpForDailyHours()` instead of hardcoded UTC math.
- [src/pages/Dashboard.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L327-L348) — **remove** the old auto-fire `setTimeout(..., 1000)` that depended on `hasSeenReminder` (the wizard explicitly starts the tour on completion!).

---

### Task 5: Redesign `TourGuide.tsx` In-Place (Fix C1, H1–H3, H5, H7, M3, L1, L3)

Keep `TourGuide.tsx` (Ponytail: **zero new tour libraries**), and upgrade it cleanly:

1. **Fix C1:** Empty `{}` default when storage key is missing (never pre-populate `allStepsComplete` for new users!). Still mark complete for returning users (`hasMeaningfulUserData` / `xp > 50 || history.length > 0`) when the key doesn't exist yet.
2. **Fix H5:** Scope storage key by UID (`app_tour_completed_${uid || 'guest'}`).
3. **Fix H1:** Replace broken `dark:bg-black bg-slate-50 backdrop-` with proper translucent dimming:
   ```tsx
   className="fixed inset-0 z-[99] bg-slate-950/65 backdrop-blur-[2px] pointer-events-auto"
   ```
   *(Plus spotlight highlight ring on active element raised to `z-[100]`, or centered modal card for overview/locked-tab steps!)*
4. **Fix H7 (UX & A11y):**
   - **Remove** the annoying `"I understand how this works"` checkbox gate.
   - Add **Step X / Y** progress badge + thin progress bar.
   - Add **Back**, **Next / Finish**, and **Skip Tour** buttons.
   - Add **`Escape`** key listener to close/skip tour cleanly.
   - Dynamic viewport-safe tooltip clamping (measure tooltip rect via `getBoundingClientRect()` or fallback to a bottom-sheet card on screens `< 640px` so mobile never clips!).
5. **Fix H2 & H3 (Centralized `TOUR_STEPS` Manifest):**
   Replace scattered `useEffect` `setTimeout` triggers in `Dashboard`, `Syllabus`, `Analytics`, `History`, `Missions`, `Protocols`, and `Store` with **one ordered array** inside `TourGuide.tsx`:

| # | Step ID | Target Tab | Spotlight Target / Mode | What It Teaches |
|---|---|---|---|---|
| 1 | `tour-dashboard-timer` | `dashboard` | `TimeBar` (fallback: Overview card if `class11EndDate` unset!) | Countdown timer, daily required hours & Deep Focus button |
| 2 | `tour-dashboard-player` | `dashboard` | Player XP/Streak card (`dashboard-player`) | XP bar, Rank, Level, Streak multiplier |
| 3 | `tour-dashboard-tasks` | `dashboard` | Daily tasks section (`dashboard-tasks`) | Adding tasks, logging study sessions & earning XP |
| 4 | `tour-syllabus` | `syllabus` | Syllabus tracker (`syllabus-tracker`) | Chapter mastery, PYQs, Physics/Chemistry/Maths progress |
| 5 | `tour-tracker360` | `backlog` | Tracker 360 (`backlog-hq`) | Smart backlog scheduling & daily recovery plan |
| 6 | `tour-analytics` | `analytics` | Analytics view (`analytics-tracker`) | Accuracy trends, speed score, study-hour charts |
| 7 | `tour-history` | `history` | History log (`history-intro`) | Daily timeline, past sessions & sleep/screen correlation |
| 8 | `tour-locked-quests` | *(preview card — Level 3 lock)* | Centered Tour Preview Card | **Missions** (unlocks at Level 3): daily/weekly XP quests |
| 9 | `tour-locked-protocols` | *(preview card — Level 4 lock)* | Centered Tour Preview Card | **Protocols** (unlocks at Level 4): structured discipline rules |
| 10 | `tour-locked-store` | *(preview card — Level 8 lock)* | Centered Tour Preview Card | **Store** (unlocks at Level 8): spend earned XP on titles, auras & rewards |
| 11 | `tour-ai-mentor` | `dashboard` | Floating AI Mentor button (`#floating-ai-mentor-btn` or centered card) | Instant study coaching, schedule help & doubt triage |
| 12 | `tour-settings` | `settings` | Settings goal section (or centered card) | Change Class/Exam/Goal Pace, Google Sync & Replay Tour |

   *If a user is already Level 8+, steps 8–10 seamlessly switch to the real tab instead of a preview card!*  
   *If any DOM target fails to mount within `400ms` (e.g. skipped end date), auto-render the step as a **centered card** instead of stalling forever!*
6. **Fix M3:** Clean up all timers on unmount (`return () => clearTimeout(t)`) and remove stale-closure omissions.
7. **Fix L1:** Clean duplicated/conflicting Tailwind classes on lines `198` and `207`.

---

### Task 6: Add "Replay Tour" & Edit Class/Exam Controls in Settings (Fixes L2)
**Modify:** [src/pages/Settings.tsx](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Settings.tsx)
- Add a clean **"Student Profile"** mini-card (above or inside Section 02) allowing students to change **Class (`10th/11th/12th/Dropper`)** and **Exam (`JEE/NEET`)** anytime.
- Add a **"Replay App Tour"** button that calls `startFullTour()` and jumps to `dashboard`.

---

### Task 7: Clean Up Hardcoded "JEE / Class 11" Copy (Fixes M2)
Quick, surgical copy updates:
- [src/pages/Dashboard.tsx:1598](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/pages/Dashboard.tsx#L1598) & `:3903` & `:3934` — use `${targetExam || 'JEE'}` instead of hardcoded `"JEE"`.
- [src/App.tsx:1698](file:///c:/Users/pc/Downloads/levelup-study%20(5)/src/App.tsx#L1698) — replace `"The JEE competition does not pause"` with `"The ${targetExam || 'exam'} preparation does not pause"`.

---

### Task 8: Remove Redundant Per-Page Tour Auto-Triggers
Remove the isolated `useEffect(() => setTimeout(() => setActiveStep(...)))` auto-triggers from:
- `src/pages/Syllabus.tsx:62-65`
- `src/pages/Analytics.tsx:31-35`
- `src/pages/History.tsx:27-30`
- `src/pages/Missions.tsx:19-22`
- `src/pages/Protocols.tsx:27-30`
- `src/pages/Store.tsx:112-116`

Keep the `<TourStep id="...">` wrappers intact so the centralized `TourGuide` can spotlight them smoothly!

---

## 7. Verification, Testing & Accessibility Plan

### Automated Unit Tests (Vitest)
Add `src/lib/__tests__/onboarding.test.ts` covering:
1. `shouldRunOnboarding()` returns `true` for fresh empty state.
2. `shouldRunOnboarding()` returns `false` when `onboardingCompleted === true`, when `hasMeaningfulUserData()` is `true`, or when legacy `hasSeenRules && isClass11SetupDone && playerName !== 'Player 1'`.
3. `reconcileState()` preserves `hasSeenRules`, `studentClass`, `targetExam`, `dailyGoalHours` (clamped `1..16`), `goalMode`, and `onboardingCompleted`.
4. `validateAndSanitizeBackup()` accepts valid Class/Exam/Goal values and safely strips invalid strings/out-of-range hours.
5. `calculateGoalXpForDailyHours()` handles custom decimal hours (`5.5`, `7.5`, `10`, `16`) and clamps `< 1` / `> 16`.
6. Tour storage key is scoped per UID (`guest` vs Google UID).

### Build & Type Checks
- `npm run lint` (`tsc --noEmit`) — 0 errors
- `npm test` (`vitest run`) — all existing 123 tests + new onboarding tests pass
- `npm run build` — Vite + esbuild clean

### Manual QA Checklist (End-to-End)
- [ ] **Fresh Guest Install (Incognito):** Welcome → single click Continue → Name → Rules → Class (`10th/11th/12th/Dropper`) → Exam (`JEE/NEET`) → End Date (and test `Skip`) → Goal Cards (`4h–16h` + `Custom 7.5h`) → Full Tour (all 12 steps, `Back`, `Next`, `Skip`, `Escape`, unlocked + locked previews) → clean Dashboard (no skull, no sleep modal, no duplicate name prompt).
- [ ] **Fresh Google Sign-In:** Welcome → Google auth → Name pre-filled → finishes onboarding → reloads → data persisted & synced.
- [ ] **Existing Returning User:** Loads directly into normal morning roadmap/Dashboard without seeing the onboarding wizard or tour.
- [ ] **Two Different Accounts on Same Browser:** Completing tour on Account A does **not** suppress tour for Account B.
- [ ] **Mobile Viewport (360–414px):** Bottom-sheet/clamped tour tooltip never clips off-screen; wizard scrolls cleanly with keyboard open.
- [ ] **Light & Dark Themes:** Check contrast on Class/Exam/Goal cards, Rules text, and Tour translucent backdrop.
- [ ] **Replay Tour from Settings:** Re-runs Steps 1–12 smoothly from any tab.

---

## 8. Open Decisions for Your Approval Before Coding

Please confirm these 4 quick points and I can start implementing slice-by-slice immediately:

1. **Class options:** You wrote *"3 options 10th 11th 12th dropper"* — should we show **all 4 cards (`10th`, `11th`, `12th`, `Dropper`)** with the clear note that syllabus currently uses Class 11? *(Recommended: yes, 4 cards.)*
2. **Custom dedication input:** Should **Custom** ask for **hours/day (`1–16 h`, `0.5` step)** with an optional expandable toggle for custom total XP? *(Recommended: yes — much easier for new students than raw XP numbers.)*
3. **Existing `OnboardingIntake.tsx` (4-question SRL survey):** Keep it tucked inside Coach/Settings as an optional calibration tool rather than showing it on Day 1? *(Recommended: yes.)*
4. **Full Tour depth:** Do you want the **12-step tour** (including preview cards for level-locked Missions/Protocols/Store + Tracker 360 + AI Mentor + Settings), or a shorter 7-step core tour? *(Recommended: 12-step with instant **Skip Tour** button so users who want the full tour get it, and impatient users can skip in 1 tap.)*

---

> **Not audited / out of scope:** `OnboardingIntake.tsx` internal scoring math, `FloatingAIMentor.tsx` chat focus trap (noted earlier outside onboarding), and Android APK visual testing (`npm run build:android` not run in this read-only pass).
