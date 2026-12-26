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
   - Moved the 4 internal audit Markdown files from `public/assets/aistudio/` to `docs/aistudio/` (excluded in `.vercelignore`). Note: `public/assets/aistudio/image_82975a2b.png` remains in `public/`.
   - Removed unused standalone helpers `src/lib/lifeMetrics.ts` and `src/lib/rivals.ts` (zero production imports); scenario assertions in `src/__tests__/scenarios/` now define local models matching `src/pages/Rivals.tsx` and `src/pages/Protocols.tsx`.
   - Kept `src/lib/storePricing.ts` (actively imported by `src/pages/Store.tsx`).
   - Added `.gitattributes`, `RELEASE_READINESS.md`, `CODEBASE_AUDIT_AND_MAP.md`, and `src/lib/releaseSafety.test.ts`.
   - Restored `android/gradle/wrapper/gradle-wrapper.jar`, fixed `ExampleInstrumentedTest.java` package ID (`com.levelupstudy.app`), enabled Google provider in Capacitor config, added R8 `-dontwarn` rules for disabled Facebook SDK references, and regenerated Android launcher/splash PNGs.

## Known Notes & Open Release Gates

- `firebase.json` rewrites `/api/**` to `public/api-unavailable.json` (`{"configured":false,...}`); on static Firebase Hosting this responds with HTTP `200`, so callers must check `configured`/`error` rather than `res.ok` alone.
- `android/app/build/outputs/bundle/release/app-release.aab` is unsigned and requires the owner's upload key before distribution.
- Live deployment gates remain tracked in `RELEASE_READINESS.md` (production `SESSION_SECRET`, deployed Firestore rules/child-collection check, live Google OAuth/Calendar & Gemini checks, and physical Android device testing).
