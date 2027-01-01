# Locked In × Life OS 2027 Unified Sanctuary — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge every feature of Locked In Dashboard into LevelUp Study's Life OS 2027 sanctuary using Locked In's layout/format with Guts as default theme, prominent 3D + 2D Body experience, WebGL opening transition on entering Habits → Life OS, full-page WebGL Brain galaxy with offline IndexedDB photos, custom user background image upload, lazy-loaded assets for lightning speed, and full unit + real-browser E2E verification.

**Architecture:** Preserve Life OS 2027's namespaced offline-first store (`lifeOS.v1:<ns>`), locale-aware units (`kg/lb`, `ml/oz`, `km/mi`, `$/€/£/₹`), rich existing modules (Reading shelf, People CRM, Journal book, Workout logger, `.ics`, slip parser), and non-destructive `levelup:` `postMessage` bridge (`27_bridge.js`). Layer Locked In's systems as clean, modular vanilla JS files (`08b_lockedin_core.js`, `26b_vitals_recomp.js`, `26c_mind_arcade.js`, `26d_money.js`, `26e_brain.js`, `26f_themes_intro.js`, `26g_interview.js`, `26h_lockedin_today.js`) plus `public/life-os/styles/locked-in-merge.css`, keeping zero bloat in LevelUp Study's React bundle.

**Tech Stack:** Vanilla ES/JS inside `public/life-os/`, WebGL + Canvas 2D, IndexedDB, Web Speech API, React 19 + TypeScript (only `LifeOsPortalGate.tsx`, `LifeOsWorkspaceOverlay.tsx`, `types.ts`, `progress.ts`, `Protocols.tsx` updated minimally), Vitest (Node), headless Chromium CDP E2E runner.

## Global Constraints
- **Account & storage isolation:** Zero global `lockedin*` or `trk` keys. Every key uses `lifeOS.v1:<ns>` (`:brain`, `:bg`, `:typing`, `.rev`, `.damaged`, `.summary`).
- **Non-destructive LevelUp sync:** `levelup:` UID ownership in `27_bridge.js` stays intact. Life OS XP/Level/Shields are strictly internal to Life OS alignment and never double-award LevelUp Study XP.
- **Units:** Every metric respects `profile.weight` (`kg`/`lb`), `profile.unit` (`ml`/`oz`), `profile.dist` (`km`/`mi`), and `profile.money` (`$`, `€`, `£`, `₹`).
- **Security & privacy:** Escape every user/imported/AI string via `esc()` / `textContent`. Brain notes stay strictly out of AI prompts. Supplement label numbers require explicit user/photo input (`labelOk()` anti-hallucination guard). No real bank credentials or external MCP calls in browser.
- **Copyright disclosure:** `guts.jpg` and `ship.jpg` are copied from the user's local clone for local personal use per request; Settings credits + README explicitly mark them as *Berserk* artwork by Kentaro Miura (not free to redistribute publicly/commercially). `figure.js` carries BodyParts3D CC BY 4.0 credit. Public-domain paintings are safe to bundle.
- **Performance:** Zero new imports in LevelUp Study's main React bundle. Lazy-load `figure.js` (1.03 MB), `learn.js` (36 KB), `games.js` (42 KB), and inactive paintings on demand. Respect `prefers-reduced-motion` everywhere. Clean up WebGL/RAF loops when views are hidden.

## Layout & Placement Map

### 1. Desktop Rail & Mobile Bottom Bar
- **Desktop left rail (top to bottom):** `Today` · `Calendar` · `Body` · `Mind` · `Money` · `Quests` · `Brain` · `Journal` · *(spacer)* · `Settings` · `LevelUp` (back button when embedded). Dynamic order respects onboarding `focus` + `pagesHidden` toggles (`Today`, `Settings`, `LevelUp` always visible).
- **Mobile bottom bar (`<= 760px`):** `Today` · `Calendar` · `Body` · `Brain` · `More` (sheet lists `Mind`, `Money`, `Quests`, `Journal`, `Settings`, `LevelUp`).
- **Top sub-tabs (`#tabs`):**
  - `Body`: `Overview` · `Workout` · `Food` · `Supplements` · `Progress`
  - `Mind`: `Lessons` · `Brain Mix` · `Arcade` · `Meditation` · `Reading`
  - `Quests`: `Goals` · `Habits` · `Streaks` · `People`
  - `Journal`: `Journal` · `Focus`
  - `Brain`: **Full-page galaxy viewport** with floating top search + Add + Zoom + Fullscreen/Collapse Panel controls (side panel overlays/docks cleanly on desktop, slides below on mobile).

### 2. Today Screen (Locked In Format — Mixed with Life OS)
1. **Hero Band (`#li-top`):** Over dusk-to-ink painted scene (`guts` default, custom photo or 6 other paintings / campfire):
   - Eyebrow: `Day X of 365` + greeting (`Good evening, <Name>`).
   - Level & XP bar (`Level N` · fill · `X XP to go` · floating `+XP` pop).
   - Status line: lock/streak/shield/up-next sentence + contextual **`Start 5 min`** button (when an unfinished deep-work/business quest exists).
   - Universal command box (`#say` / `#ask`): offline slip-tolerant Life OS parser **plus** Locked In intents (`vitals`, `mood`, `screen time`, `cardio` + corrections, `saved meal` + creatine, `meditation`, `cash in`, `lifts`, `timer 5/25/50/90`, `lock it`, `followers`), Web Speech mic button, live interpretation preview, and **Undo (3-way merge `rev()`)**.
   - Contextual philosophy quote (`teach()`).
2. **Main Grid (3 columns desktop `>= 1240px`, 2 col tablet, 1 col mobile):**
   - **Row 1:** `Daily Quests` (2-of-7 Lift rest day, auto-lock badge, yesterday check-off) | `Today's Plan` (Bring over past 3d, inline ticks, 8 PM "One thing for tomorrow" box) | **`Training & 3D Body`** (live interactive 3D WebGL model, Front/Back snap, muscles trained today/week, `N of 7 days`, `Open Body` CTA).
   - **Row 2:** `Water` (animated 13-frame **potion flask** `potion.webp` default, toggle to Life OS tumbler canvas, goal editor, `+8/+16/+24/-8` unit-aware pads) | `Focus Timer` (animated 25-frame **hourglass** `glass.webp`, `5/25/50/90` length chips, live countdown, auto-ticks focus habit & bridges to LevelUp once) | `Quick Sanctuary` (compact Life OS **4-area Alignment Ring** + Due Supplements pills + Reading bookmark + People due).
   - **Row 3:** **7-Day Strip** (`Today` + next 6 days + `Today's lesson` / recall-due teaser card linking directly to Mind).

### 3. Opening Scene & Custom Background Flow
- Entering **Life OS** from the Habits tab (`LifeOsPortalGate.tsx`) triggers the **WebGL light-streak opening** (`26f_themes_intro.js`) opening straight onto the user's selected painting (Guts by default) or their custom IndexedDB wallpaper!
- Skippable via any tap/key; skipped instantly under `prefers-reduced-motion`.
- Exposes `WP.opening.play()` + Settings button `"Play the opening"` + toggle `"Play opening on launch"` and a clean `data-opening` hook so the main LevelUp app can trigger it after yesterday-analysis later without rewriting anything.

### 4. Brain Full-Page Mode
- Inside the `Brain` tab, `#brainv` expands edge-to-edge across the entire viewport (hiding outer page scroll/chrome padding, with an optional **Collapse Panel / Fullscreen Galaxy** toggle `⤢` that hides the right panel and rail for a true 100vw×100vh cosmos view!).
- Retains every Locked In Brain feature: WebGL spiral sky/dust/stars, 2D hit/label canvas, 8 built-in groups + custom groups (create/rename/delete), markdown-lite safe rendering, bidirectional links, live search highlighting, zoom/pan/pinch, **IndexedDB photo attachments** per namespace (offline!), 30s undo delete, read-only guide doc, and separate `lifeOS.v1:<ns>:brain` storage.

### 5. Review Focus (Top 5 Failure Modes to Guard & Test)
1. **Unit conversion drift:** Logging `80 kg` bench or `500 ml` water or `5 km` run must display & compute recomp/pace cleanly in `kg`/`lb`, `ml`/`oz`, `km`/`mi`, and `₹`/`$` without NaN or cross-unit corruption.
2. **Account switch / namespace bleed:** Switching `?ns=userA` → `?ns=userB` must isolate main store, `brain` notes, `brain` photos, custom `bg` wallpaper, and typing drafts completely.
3. **Destructive undo:** Reverting an earlier entry with `rev()` must NOT erase unrelated fields edited afterward (e.g., logging water, then toggling a habit, then hitting Undo on water keeps the habit toggled).
4. **Malicious / malformed input:** HTML in Brain notes, custom group names, CSV bank imports, or lesson titles must never execute markup (`esc()` everywhere); typed supplement facts not in the message must be rejected by `labelOk()`.
5. **WebGL unavailability / reduced motion / mobile layout:** Intro, 3D Body, and Brain galaxy must all gracefully fall back (skip intro, 2D SVG body, 2D starfield canvas) without throwing errors or overflowing `360px` mobile width.

---

## Task Checklist

### Task 1: Asset Migration & Pure Core Logic (`08b_lockedin_core.js`)
- Copy Locked In assets to `public/life-os/assets/li/` (all paintings + `thumbs.jpg` + `glass.webp` + `potion.webp` + `body.js` + `figure.js` + `learn.js` + `games.js` + `widgets2.js`).
- Build `public/life-os/js/08b_lockedin_core.js` (UMD/browser+Node export for direct Vitest testing!) containing:
  - `rev()` 3-way structural merge undo
  - `restDayForLift()` (2-of-7 rest day rule), `isDayLocked()`, `walkStreaksAndShields()` (1 start, +1/7d, cap 2, comeback +20 XP), `xpOfDay()`, `levelFromXp()`
  - `labelOk()` anti-hallucination supplement facts validator + `micronutrientsTotal()` (food vs label split + RDA/UL flags)
  - `cardioIn()` (feet climbed >40 auto-correction, speed/grade derivation) + `parseCardioLine()`
  - `recompPace()` (linear regression slope, >1% warning, strength-holding ratio across 6w history)
  - `savedMealMatch()` + creatine qty parser
  - `sm2Next()` (`[1, 3, 7, 21, 60]` days), `brainScore()` (reaction/memory/flanker)
  - `brClean()`, `brHash()`, `parseCsvDeposits()` (safe local CSV import w/ duplicate matching)
  - Unit converters (`lbToKg`, `kgToLb`, `ozToMl`, `mlToOz`, `miToKm`, `kmToMi`, `fmtMoney`)
- Extend `public/life-os/js/08_store.js` `blank()`, `normalize()`, and `readBackup()` backwards-compatibly (all new fields optional, `theme` defaults to `'guts'`, `bodyView` defaults to `'3d'`, `waterView` defaults to `'potion'`, `openingOnLaunch` defaults to `true`).
- Write Vitest test suite `src/lib/lifeos/lockedInCore.test.ts` covering every pure function + edge cases (TDD first!).

### Task 2: Visual System, Themes, Custom Wallpaper & WebGL Opening (`locked-in-merge.css` + `26f_themes_intro.js`)
- Create `public/life-os/styles/locked-in-merge.css` delivering:
  - Full Locked In aesthetic tokens for `guts` (default!), `ship`, `twilight`, `empire`, `sierra`, `wave`, `vesuvius`, and `campfire`.
  - Potion flask & hourglass sprite styling, Today grid (desktop/tablet/mobile), Body 3D stage, Mind/Lessons/Arcade/Brain Mix, Money dual-goal bars, Quests year grid, Full-page Brain galaxy + collapse toggle, Setup Interview modal w/ live preview, and Opening canvas overlay.
- Create `public/life-os/js/26f_themes_intro.js`:
  - Theme manager + lazy painting preloader (only loads active theme image!).
  - Custom wallpaper IndexedDB store keyed per namespace (`lifeOS.v1:<ns>:bg`) with upload (downscaled JPEG max 2800px), flip horizontally, remove.
  - WebGL light-streak opening intro (`WP.opening.play()`) with adaptive resolution scaling, skip-on-tap/key, `prefers-reduced-motion` instant bypass, and `inDone` promise that gates lazy loading of `figure.js` so landing never stutters!
  - Lazy loader helpers: `WP.lazy.loadFigure()`, `WP.lazy.loadLearn()`, `WP.lazy.loadGames()`, `WP.lazy.loadWidgets()`.

### Task 3: Locked In Today Format, Universal Input & Shell Wiring (`26h_lockedin_today.js` + `11_shell.js`)
- Update `11_shell.js`:
  - Add `mind`, `money`, `brain` icons & menu definitions (`MENUS`, `GROUPS`), dynamic ordering/hiding driven by `profile.navOrder` & `profile.pagesHidden`.
  - Keep `buildRail()` clean (mobile bottom bar = 4 + More; desktop rail = all enabled + Settings + LevelUp).
  - Support `brain` full-bleed layout mode (`body.brain-full`).
- Build `26h_lockedin_today.js`:
  - Full Locked In Today screen format over Guts backdrop with XP bar, Day X of Y, greeting, `Start 5 min`, 8 PM tomorrow prompt, Daily Quests w/ 2-of-7 rest day + lock + yesterday check-off, Today's Plan w/ Bring Over 3d, **live 3D WebGL Body card**, **Water Potion Flask card** (with toggle to Life OS tumbler), **Focus Hourglass card** (5/25/50/90 + Life OS focus sync), **7-day strip + Today's lesson teaser**, **Life OS Alignment Ring + quick pills (Supps/Reading/People)**, and contextual quote (`teach()`).
  - Extend command box parsing (`#say` submit handler) with Locked In quick intents (`vitals`, `mood`, `screen`, `cardio` + fix, `saved meal` + creatine, `meditation`, `cash in`, `timer 5/25/50/90`, `lock it`, `followers`) seamlessly alongside Life OS's existing slip-tolerant parser — plus optional BYOK Gemini notice/hook!

### Task 4: Body Upgrades — Prominent 3D Model, Cardio, Micros, Saved Meals, Supps Facts, Vitals & Recomp (`26b_vitals_recomp.js` + `16_training_home.js` / `23_workout.js` / `26_food_progress.js`)
- Add **prominent interactive 3D WebGL Body** (`body.js` + lazy `figure.js`) to Body Overview & Today with Front/Back snap, orbit drag, tap-to-inspect muscle status, AND seamless toggle to Life OS's dual 2D SVG callout map (and auto-fallback if WebGL unavailable).
- Build Body enhancement panels via `26b_vitals_recomp.js`:
  - **Fat Loss / Build Muscle / Stay Healthy** pace panel (4w slope, >1% alert, strength-holding ratio).
  - **Sleep & Ring Vitals** (`bed`, `woke`, `sleepMin`, `sleepScore`, `hrv`, `rhr`, `spo2`, `stress`, `steps`, `weight`, `screen`) + **Mood 1–10**.
  - **Cardio** logger (min, dist, incline %, climb ft, speed, level, HR, machine cal, weekly goal bar, 7d chart).
  - **7 Micronutrients RDA/UL** bars split food vs supplement label + **Saved Meals** (one-tap + creatine g) + **Supplement Label Facts** (`serving`, `x`, `o[]`, `labelOk()` guard).
  - **14-day scrubbable spline charts** + **Lift progress** + **Screen time vs Deep work** chart.

### Task 5: Mind Hub — Lessons, Brain Mix, Arcade, Meditation & Reading (`26c_mind_arcade.js`)
- Lazy-load `learn.js` (21 lessons, 34 topics, 62 quotes) & `games.js` (`Echo`, `Clash`, `Last Stand`).
- Build `views.lessons` (3 tracks: Business AI / AI & Building / Psychology, SM-2 recall `[1,3,7,21,60]`, "What you know" mastery dots, review past lessons).
- Build `views.brainmix` (3-test cognitive benchmark: Reaction, Memory, Flanker Focus + sleep correlation `≥7h` vs `<7h` + trend chart).
- Build `views.arcade` (launch/stop `Echo`, `Clash`, `Last Stand` w/ persistent best scores).
- Build `views.meditation` (+5/+10/+20 min, 7d bar chart, streak, remove entries).
- Keep existing `views.reading` (Life OS book shelf & covers) inside the `Mind` tab group!

### Task 6: Money Hub & Quests/Streaks Upgrade (`26d_money.js` + `25_more.js`)
- Build `views.money` uniting:
  - Locked In monthly income goal meter (`incGoal`, `topGoal` marker, run-rate per day remaining, 6-month bar chart, cash-in ledger).
  - Life OS existing `savings` goals, recurring `bills` (monthly paid toggles), and daily `spent` tracker.
  - Client-side **CSV deposit importer** with preview & duplicate detection ("Count it" / "Skip") — zero cloud secrets.
  - Full `profile.money` currency formatting (`$`, `€`, `£`, `₹`).
- Upgrade `Quests` group (`Goals`, `Habits`, `Streaks`, `People`):
  - Add 3 Main Quests auto-tracking **monthly income**, **7-day avg weight vs target/range**, and **Instagram followers** (manual).
  - Add **Streak Shields** (1–2 shields, earned every 7 kept days), **365-day year grid** (locked / kept / shield / missed), and **Phone screen time vs Deep work** chart on `Streaks`.

### Task 7: Full-Page Brain Galaxy (`26e_brain.js`)
- Port complete `brain.js` WebGL spiral sky + dust + stars + suns + lit-phase orbiting planets + pulsing link arcs + 2D hit/label canvas.
- Store notes strictly in `lifeOS.v1:<ns>:brain` and photos in IndexedDB `lifeOS.v1:<ns>:brainPhotos` (working 100% offline without Claude `/_blob/`!).
- Add **Full-Page / Expand Galaxy** toggle (`⤢ Fullscreen` / `Show panel`) so the galaxy spans 100% of the viewport cleanly!
- Retain all 8 built-in groups + custom group add/rename/delete, markdown-lite safe renderer, bidirectional links, search, zoom/pan/pinch, 30s undo delete, and read-only guide docs.
- Never include Brain content in any AI prompt or LevelUp Study sync payload.

### Task 8: 7-Step Onboarding Interview & Settings Enhancements (`26g_interview.js` + `25_more.js`)
- Build 7-step setup interview (`name`, `focus`, `goals`, `quests`, `body`, `pages`, `view`) with live mini-preview sidebar, dynamic nav ordering/hiding, resume draft per namespace, and non-destructive **Redo the interview** in Settings.
- Add Settings cards for: **Appearance & Background** (8 themes incl. Guts default, custom IndexedDB image upload/flip/remove, `3D vs 2D Body`, `Potion vs Glass Water`, `Opening Intro on Launch` toggle + `Play opening` button), **Preview Demo Mode** (`Preview it in July`), **Redo Interview**, **Brain JSON Export**, and credits (explicitly noting *Berserk* non-commercial notice + BodyParts3D CC BY 4.0 + public-domain paintings!).

### Task 9: LevelUp Host Integration & Bridge (`LifeOsPortalGate.tsx`, `LifeOsWorkspaceOverlay.tsx`, `27_bridge.js`, `types.ts`, `progress.ts`, `Protocols.tsx`)
- Update `LifeOsPortalGate.tsx` to showcase the Guts backdrop (with toggleable Life OS branding), show new optional live telemetry pills (meditation, cardio week, brain score, lessons due, mood, income MTD), and add a direct `"Open Brain Galaxy"` button alongside `"Enter Life OS"`.
- Add `initialView` support (`LEVELUP_NAVIGATE`) in `LifeOsWorkspaceOverlay.tsx` + `27_bridge.js` so `"Open Brain Galaxy"` jumps straight into full-page Brain!
- Pass `?intro=1` only on intentional launch from `LifeOsPortalGate` so reloads / background syncs stay instantaneous.
- Add optional read-only fields to `LifeOsProgressSnapshot` & `LifeOsAlignmentSummary` (100% backwards compatible with existing tests!).

### Task 10: Comprehensive Verification Loop (Unit Tests + New Scenarios + Real Chromium E2E + Screenshots)
- Run Vitest unit tests (`lockedInCore.test.ts` + all existing tests!).
- Run a **real headless Chromium CDP E2E suite** (`scripts/verify-lifeos-merge.mjs`) testing:
  1. First load plays WebGL opening intro onto Guts backdrop and finishes/skips cleanly with zero console errors.
  2. Today renders Locked In layout (`Level/XP`, `Start 5 min`, `Daily Quests`, `Plan`, **3D WebGL Body**, **Potion Flask**, **Hourglass**, `7-day strip`, `Alignment Ring`).
  3. Universal input logs water, mood, cardio + incline correction, lifts, saved meal + creatine, meditation, cash, timer, `"lock it"` — plus 3-way Undo preserves unrelated edits!
  4. Body Overview renders interactive 3D body AND toggles cleanly to Life OS 2D SVG map, logs vitals/recomp/micros/supplements.
  5. Mind loads `learn.js` & `games.js` lazily, completes a lesson quiz, runs Brain Mix, opens Arcade, logs meditation, keeps Reading shelf working.
  6. Money tracks dual income goals, cash-in, Life OS savings/bills/spent, and CSV import duplicate guard in `₹` and `$`.
  7. Quests shows 3 main goals, 2-of-7 Lift rest day, Streak Shields, 365-day year grid.
  8. **Brain Galaxy opens full-page** (100% viewport expand + panel collapse), creates/links/searches/deletes+undoes notes, attaches an offline IndexedDB photo, and confirms **zero Brain leakage** into main store!
  9. **Custom background image upload** persists in IndexedDB across reload, flips horizontally, and removes cleanly.
  10. **Multi-account namespace isolation** (`?ns=acct_a` vs `?ns=acct_b`) isolates main store, Brain, custom bg, and drafts.
  11. **Mobile `360×780` & Desktop `1440×900`** layout checks (zero horizontal overflow, readable contrast, tap targets) + **save real screenshots** and visually inspect them with `read_file`!
  12. Performance timing checks (initial load, lazy loading confirmed: `figure.js`, `games.js`, inactive paintings NOT requested until needed).
- Run `npm.cmd run lint`, `npm.cmd test -- --maxWorkers=2`, `npm.cmd exec --offline -- eslint firestore.rules`, `npm.cmd run build`, inspect `git status --short` & `git diff --check`, and run `graphify update .`.
