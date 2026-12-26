# LevelUp Study release review

The original `CODEBASE_AUDIT_AND_MAP.md` describes the pre-fix checkout. Its score and failing test counts belong to that snapshot. This report covers the changes made after that review.

**CONDITIONAL — FIX BLOCKERS FIRST.** Local web and Android builds pass. No public deployment, account deletion, production data migration or store upload was performed.

## Results

| Check | Result |
|---|---|
| `npm.cmd test -- --maxWorkers=1` | 922 passed across 21 files, zero failed or skipped (923 passed after the 2026-12-26 `BacklogWizard` deduplication regression test) |
| `npm.cmd run lint` and `npm.cmd exec --offline -- eslint firestore.rules` | Both passed |
| `npm.cmd run build` and `npm.cmd run cap:sync` | Passed. The PWA precached 57 entries. No internal Markdown or source maps shipped in dist. |
| Production Chrome, installed worker and guest export/import | Passed at the scope below |
| Local Firestore rules emulator | Eight assertions passed |
| Android JDK 21, Gradle 8.14.3, SDK 36 | Debug APK, instrumentation APK, unit test and release bundle succeeded. One native unit test passed. Instrumentation was compiled only. Gradle reported flatDir and deprecation warnings. |
| Package verification | The debug APK passed v2 signature verification. The release AAB is unsigned. Both archives passed integrity checks and matched all 59 dist files byte for byte. Both contain the Google provider configuration. |
| `git diff --check` and `graphify update .` | Passed |

The [debug APK](android/app/build/outputs/apk/debug/app-debug.apk) is for local testing. The [release bundle](android/app/build/outputs/bundle/release/app-release.aab) needs upload signing. These build outputs are local and can be regenerated. Run the following in PowerShell with JDK 21 and the Android SDK configured. Complete the copy or sync step before starting Gradle.

```powershell
npm.cmd run build
npm.cmd run cap:sync
.\android\gradlew.bat -p android --max-workers=1 :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest :app:bundleRelease
```

## Changes to verify

| Audit references | Behavior after the repair |
|---|---|
| C1, C2, H3, H8, Q2–3 | Ordinary sync keeps unrelated work. Plan replacement requires confirmation and retains completed tasks. Ambiguous legacy tasks stay separate. Incomplete Calendar reads abort before state is applied. Linked events need matching private task and plan markers before modification. Unmarked or superseded Google events may remain and require manual review. |
| H2, H4–H7, M6–8, M12 | Sign-in selects a fresh profile provider. Exports use explicit fields. Reset removes scoped state. Explicit undo and deletion metadata travel with snapshots. Superseded writes settle together. The client estimates UTF-8 payload size and shows failed saves. An interrupted account deletion blocks subsequent writes on that device until retried. A mock verified this path. Large histories still use one bounded Firestore document. Keep an exported copy if the size guard triggers. Gemini keys last for one session. |
| Q1, Q4–12, Q16, Q18–21, M1–3, M5, M10–11 | Date-only keys stay local. Goal calculations include the deadline. Busy or expired blocks leave tasks unscheduled. Coaching uses dated evidence and schedule data. Tab guards cover shared navigation and custom XP goals. Rivals are simulated. A single reminder scheduler uses the sound preference. |
| Q13–15, Q17, H1, M4, M9 | Vite supplies one manifest. Public documents have clean routes. Internal audit material moved outside the public directory. Native calls share a validated API origin. JSON media-type errors use 415. The instrumentation package assertion and wrapper were repaired. Launcher icons and splash images were rebuilt from the existing SVG. Native Google sign-in is explicitly enabled. Four optional Facebook SDK types are excluded from R8 missing-class diagnostics while Facebook login is disabled. |

## Verification scope

- Production Chrome checks used fresh guest profiles at 390 × 844 and 1440 × 900 with external requests blocked. They exercised onboarding, navigation, the task form, layout overflow and browser errors.
- Backup checks seeded two unrelated profiles, matched the guest Store item in the download, reimported the JSON with an unrelated storage field and verified it could not change the active account. A separate worker-controlled browser loaded the shell and three public HTML documents offline.
- Eight local Firestore emulator assertions covered owner create, get and delete, denial of another user's get, write and delete, rejection of negative XP and denial of unexpected child documents. These used a demo project and the repository rules.
- Tests that assumed past dates became future-date fixtures. Assertions now require explicit tombstones and undo markers, preservation of unrelated tasks and a capped level 100. The 500-day check uses a warm-up and the median of five measured merges under the same 100 ms threshold.

## Public release gates

- [ ] Confirm the intended production origin, Firebase project, deployed rules, existing child collections and deletion behavior with two disposable accounts. Verify export and restore across those accounts and a stale device. No production writes were performed.
- [ ] Configure an independent server-side `SESSION_SECRET` of at least 32 characters and verify Google sign-in, consent, refresh, logout and Calendar/Tasks ownership against a disposable calendar. Use Express or the Vercel API for full functionality. Static Firebase Hosting alone does not provide those endpoints.
- [ ] Verify AI opt-in, refusal, fallback and key removal using approved test credentials. Confirm the deployment's logging and privacy practices before enabling the feature publicly.
- [ ] Verify the Android application on a designated device. Check native sign-in, notifications, offline resume, permissions, backup and reset. Sign with the owner's upload key and complete store testing before distribution.
- [ ] Include the new modules, moved documents, scenario files and test fixtures in the source revision. Regenerate the native assets after every web build. Git ignores some generated assets. Keep local credentials and signing material private.

## Post-review addendum (2026-12-26)

- Added `filterCompletedBacklogDuplicates` in `src/lib/backlog/syncRoadmap.ts` and wired it into `src/components/backlog/BacklogWizard.tsx` so replacing a plan with a new `planId` never appends fresh incomplete duplicates of completed tasks from the replaced plan (without cross-subject or mid/final subtype collisions). Regression coverage added in `src/lib/backlog/syncRoadmap.test.ts`.
- Removed unused standalone helpers `src/lib/lifeMetrics.ts` and `src/lib/rivals.ts`; the two scenario suites now define local models matching `src/pages/Rivals.tsx` and `src/pages/Protocols.tsx`. Kept `src/lib/storePricing.ts` (imported by `src/pages/Store.tsx`).
- Verified `public/assets/aistudio/` no longer ships any internal Markdown audit files (`docs/aistudio/` is excluded via `.vercelignore`), and removed redundant `public/manifest.json` and orphaned `public/assets/aistudio/image_82975a2b.png`.
- Note: `firebase.json` rewrites `/api/**` to `public/api-unavailable.json` (`{"configured":false,...}`), which returns HTTP `200` on static Firebase Hosting; callers must inspect `configured`/`error`.

## Pass 2 — Performance, Routing, Strict CSP & CI (2026-12-26)

| Check | Result |
|---|---|
| `npm.cmd run lint` (`tsc --noEmit` with `alwaysStrict`, `noImplicitThis`, `strictBindCallApply`, `strictFunctionTypes`) | Passed (`exit 0`). Enabling `noImplicitAny` or `strictNullChecks` currently reports `92` errors each (tracked for next pass). |
| `npm.cmd exec --offline -- eslint firestore.rules` | Passed (`exit 0`) |
| `npm.cmd test -- --maxWorkers=2` | **931 passed across 24 files**, zero failed or skipped (`13.39s`) |
| `npm.cmd run build` & `npm.cmd run cap:sync` | Passed (`exit 0`). `index`: `910.38 kB` (`265.25 kB` gzip) → `782.73 kB` (`229.78 kB` gzip). `BacklogHQ`: `553.95 kB` → `68.34 kB`. PWA precache: `4,715.43 KiB` → `3,360.00 KiB` (`65` entries). `dist-server/server.cjs`: `52.3kb`. |
| `node scripts/verify-web.mjs` (headless Chrome against `dist/` with `vercel.json` CSP) | Passed (`exit 0`): `cspStrict: true`, `0` CSP violations, `0` console/page errors, `0` overflow at `390×844` & `1440×900`, `/home`/`/privacy`/`/terms` `200`, `vendor-charts` removed from `modulepreload` (`totalJsKb`: `2,622` → `2,233`), `/syllabus` ↔ `/backlog` Back/Forward passed, SW registered & offline reload rendered. |
| Firestore scaling note | Single `users/{uid}` document remains capped at `900 KB` (`src/lib/sync/payloadBudget.ts` now names the largest section in user alerts). No destructive subcollection migration was run; future `history_days/{yyyy-mm-dd}` / `practice_sessions/{id}` split requires verifying live deployed child collections first. |
| Remaining external owner-only gates | Upload signing for `app-release.aab`, production `SESSION_SECRET`, live Google OAuth/Calendar/Gemini credentials, deployed Firestore rules check, and physical Android device testing remain unverified locally. |
