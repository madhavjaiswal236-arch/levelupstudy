# LevelUp Study — Update & Verification Summary (2026-12-26)

This update supersedes the earlier pre-pull partial notes and marks the complete release-safety hardening pass branched off `origin/main` (`23b3814`).

## Highlights Included in This Update

1. **Account Isolation, Cloud Queue & Deletion Safety**
   - Per-tab `bindStorageNamespace`, `profileKey`, and `profileSessionKey` isolate guest and signed-in accounts across tasks, Store, timers, tour state, AI config, and reminders.
   - Removed `localStorage.clear()` / `Preferences.clear()`; resets delete only the active profile.
   - Rebuilt the Firestore write queue in `src/lib/firebase.ts`: every debounced/immediate save promise settles, `cancelWrites` aborts pending batches on logout/account switch, interrupted account deletion persists `levelup:<uid>:pending-deletion` to block cloud writes, `localStorageDump` is stripped, and UTF-8 payloads `> 900 KB` are rejected with a visible retry alert in `OfflineIndicator.tsx`.
   - Added explicit `uncheckedAt` timestamps, soft-delete tombstones across tasks/habits/goals/practice sessions/backlog plans, and explicit profile backup validation (`backupSchema.ts`).

2. **Google Calendar Ownership & Non-Destructive Backlog Scheduling**
   - `isOwnedCalendarEvent` and `verifyEvent` require `levelupManaged`, matching `levelupTaskId`, and matching `levelupPlanId` before any remote `PATCH` or `DELETE`.
   - Incomplete Calendar reads abort sync before mutating state; legacy calendars require confirmation before adoption.
   - `calculateNextAvailableStudySlot` returns `null` when no slot fits (no truncation/stacking); `realignTasksToStudyBlock` carries overflow to subsequent days.
   - `canApplyRoadmap`, `ownedByPlan`/`removableByPlan`, confirmation prompts, and `filterCompletedBacklogDuplicates` (added in `src/lib/backlog/syncRoadmap.ts` and wired into `src/components/backlog/BacklogWizard.tsx`) preserve completed work without duplicating completed lectures/subtypes or colliding across subjects.

3. **AI Mentor, API Hardening & Notifications**
   - Gemini API keys remain strictly in session memory for a single owner namespace and abort on account switch; chat threads enforce a byte cap and UI/privacy copy accurately discloses server-to-Gemini forwarding.
   - `apiBase.ts` enforces bare HTTPS origins for native API calls; `api/index.ts` and `server.ts` enforce independent `>= 32`-char `SESSION_SECRET` in production, removed broad `Object.values(process.env)` secret scanning, return `415` on invalid/missing JSON `Content-Type`, and serve clean `/home`, `/privacy`, `/terms` routes.
   - Consolidated notification scheduler with `soundEnabled`, quiet Android channel (`study_quiet`), `/favicon.svg` icon, and no automatic browser permission prompts.

4. **Cleanup & Organization**
   - Moved the 4 internal audit Markdown files from `public/assets/aistudio/` to `docs/aistudio/` (excluded in `.vercelignore`).
   - Removed unused standalone helpers `src/lib/lifeMetrics.ts` and `src/lib/rivals.ts`, redundant `public/manifest.json`, and orphaned `public/assets/aistudio/image_82975a2b.png`.
   - Kept `src/lib/storePricing.ts` (actively imported by `src/pages/Store.tsx`).
   - Added `.gitattributes`, `RELEASE_READINESS.md`, `CODEBASE_AUDIT_AND_MAP.md`, and `src/lib/releaseSafety.test.ts`.
   - Restored `android/gradle/wrapper/gradle-wrapper.jar`, fixed `ExampleInstrumentedTest.java` package ID (`com.levelupstudy.app`), enabled Google provider in Capacitor config, added R8 `-dontwarn` rules for disabled Facebook SDK references, and regenerated Android launcher/splash PNGs.

5. **Performance, Routing, Strict CSP, Level 100 Vault & CI (2026-12-26 Pass 2)**
   - **Bundle & Load-Speed Gains** (measured via `npm.cmd run build` & `scripts/verify-web.mjs`):
     - Fixed Rollup `manualChunks` (`vite.config.ts`) so `clsx`/`tailwind-merge`/`class-variance-authority` live in `vendor-ui` (`27.30 kB`) instead of pulling `vendor-charts` (`397.20 kB` / `116.30 kB` gzip) into `index.html` `modulepreload` — removing `recharts` completely from initial load (`totalJsKb` `2,622 kB` → `2,233 kB` in desktop Chrome).
     - Lazy-loaded `exportRoadmapToPdf` (dynamic `import()`), `BacklogWizard`, `BacklogSimulator`, `BacklogMissedModal`, `ChapterLectureModal`, `NewUserOnboardingWizard`, `FloatingAIMentor`, and `Level100VaultModal`, and moved `DEFAULT_SUBJECTS` into `src/lib/backlog/defaults.ts`.
     - Guarded `syncTestRunner` behind `import.meta.env.DEV` dynamic import and skipped `<WebGLShader />` (`vendor-three`, `502.37 kB`) when `isPowerSaver` or `prefers-reduced-motion: reduce`.
     - Entry chunk `index`: `910.38 kB` (`265.25 kB` gzip) → `782.73 kB` (`229.78 kB` gzip, `-14.0%`).
     - `BacklogHQ` route chunk: `553.95 kB` → `68.34 kB` (`-87.7%`).
     - PWA precache total: `4,715.43 KiB` (`57` entries) → `3,360.00 KiB` (`65` entries, `-28.7%`), excluding `vendor-three`, `html2canvas`, `index.es`, `purify.es`, `exportPdf`, `og-image.png`, and `logo.png` while adding Workbox runtime caching.
   - **Strict CSP & Web SEO/PWA Hygiene**:
     - Extracted inline theme script to `public/theme-init.js`; removed `'unsafe-inline'` from `script-src` across `firebase.json`, `vercel.json`, `src/lib/server/authSecurity.ts`, `server.ts`, and `api/index.ts`. OAuth popup callbacks now issue per-request cryptographic script nonces (`buildCspHeader(nonce)`).
     - Added `public/apple-touch-icon.png` (`180×180`), `public/og-image.png` (`1200×630`), `public/sitemap.xml`, `Sitemap:` in `public/robots.txt`, canonical/OG/Twitter/JSON-LD metadata in `index.html`, and JEE + NEET copy in `public/home.html`.
   - **Real URL Routing, Level 100 Ascension Vault & Modularity**:
     - Added `src/lib/routes.ts` + `src/lib/routes.test.ts` and wired History API URL sync (`/`, `/syllabus`, `/analytics`, `/backlog`, `/history`, `/quests`, `/protocols`, `/store`, `/rivals`, `/profile`, `/settings`) with `popstate`, level-lock clamping after `isLoaded`, and `capacitor://`/`file://` safety.
     - Updated `getRankInfo(level, targetExam?)` (`IIT Legend 🏆` for JEE/default, `AIIMS Legend 🏆` for NEET, `Apex Legend 🏆` for other tracks) and added lazy `src/components/Level100VaultModal.tsx` (Day-1 Time Capsule sealed locally in `profileKey('level100_capsule')`, Journey Wrapped stats, lazy `html2canvas` Gold Certificate PNG export, and optional Prestige counter).
     - Extracted `src/context/initialSyllabus.ts` from `AppContext.tsx` and added `src/lib/sync/payloadBudget.ts` so `> 900 KB` Firestore write errors identify the largest section.
     - Enabled 4 passing strict TypeScript flags in `tsconfig.json` (`alwaysStrict`, `noImplicitThis`, `strictBindCallApply`, `strictFunctionTypes`). Remaining errors if enabled: `noImplicitAny` (`92`) and `strictNullChecks` (`92`).
   - **CI & Automated Browser Verification**:
     - Added `.github/workflows/ci.yml` (`lint`, `eslint firestore.rules`, `test -- --maxWorkers=2`, `build`) and `scripts/verify-web.mjs` (headless Chrome over `dist/` enforcing `vercel.json`'s strict CSP header). Verified `931/931` unit/scenario tests (`24` files), zero console/page/CSP errors, zero overflow at `390×844` and `1440×900`, clean `/home`/`/privacy`/`/terms` 200s, `/syllabus` ↔ `/backlog` Back/Forward, and SW offline reload.

## Known Notes & Open Release Gates

- `firebase.json` rewrites `/api/**` to `public/api-unavailable.json` (`{"configured":false,...}`); on static Firebase Hosting this responds with HTTP `200`, so callers must check `configured`/`error` rather than `res.ok` alone.
- `android/app/build/outputs/bundle/release/app-release.aab` is unsigned and requires the owner's upload key before distribution.
- Live deployment gates remain tracked in `RELEASE_READINESS.md` (production `SESSION_SECRET`, deployed Firestore rules/child-collection check, live Google OAuth/Calendar & Gemini checks, and physical Android device testing).
