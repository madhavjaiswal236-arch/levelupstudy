# LevelUp Study · Codebase audit and map

> This audit records the original checkout. See [the release review](RELEASE_READINESS.md) for the subsequent fixes, current test results and remaining publication gates.


## 1. Executive Overview & Tech Stack

**5.4/10 · NOT READY TO PUBLISH.** Students can plan JEE or NEET study, log practice, review progress, earn XP and recover a backlog. The most consequential behavior is schedule replacement. Applying a roadmap can discard unrelated tasks and queue unrelated Google events for deletion. See C1 and C2 before connecting a real calendar. A second risk is the breadth of account reset and backup operations. The Android checkout cannot build through its wrapper.

**Navigation** · [Architecture](#2-complete-architecture--codebase-map) · [Features](#3-exhaustive-feature-inventory-miss-nothing) · [Diagnostics and fixes](#4-errors-bugs--restorable-features-with-exact-solutions) · [Upgrades](#5-best-changes--high-impact-positive-upgrades) · [Scores](#6-honest-app-rating-scorecard-110) · [Release gates](#7-publish-readiness-verdict)

**Scope.** The 24 December 2026 working tree contains 1,573 input files in scope, including 273 outside the local agent library and 1,300 under `.agents/`. This includes hidden configuration, ignored app configuration, 146 files under `src/`, eight untracked scenario suites, prior reports and developer scripts. It excludes Git internals, dependencies, Gradle caches, lockfiles, generated graph outputs, compiled web/server directories and the packaged Android public web copy. The new report is excluded from its own input count. Existing untracked work was retained.

**Evidence boundary.** Every included file was read programmatically and fingerprinted. The TypeScript compiler traversed 387,302 syntax nodes across 152 application, test, configuration and script files. The index includes 528 JSX control declarations and 522 state or ref bindings, including repeated templates and unused modules. The register derives from this walk, full-file text processing, binary checks and targeted manual source review. This does not establish manual line-by-line comprehension of every support file, every device state or absence of other bugs. Findings distinguish observed failures from risks inferred from code. Live deployments, credentials, remote data, provider availability, release signing and installed-device behavior are **[UNVERIFIED]**. No credentials are reproduced.

### Runtime and toolchain

| Layer | Implementation and evidence |
|---|---|
| Browser | TypeScript, React 19, React DOM, TSX and HTML. Custom tab state instead of a URL router (`src/App.tsx:115`, `src/App.tsx:1538`). ES2022 type target, ESNext modules, bundler resolution and JSX transform (`tsconfig.json:2`). Strict mode is not enabled in tsconfig. |
| Presentation | Tailwind 4, tw-animate-css, Geist, Outfit and Space Grotesk variable fonts, custom dark variant and theme variables (`src/index.css:1`). Lucide, Motion, dnd-kit, Recharts, Three, canvas, confetti, date-fns and jsPDF (`package.json:34`, `src/components/ui/contribution-skyline.tsx:650`, `src/lib/backlog/exportPdf.ts:47`). |
| State | React hooks and Context with mutable current-state refs, localStorage, sessionStorage, Capacitor Preferences, Firebase Auth and Cloud Firestore. The explicit Firestore cache is memory-backed (`src/lib/firebase.ts:68`). No application-owned IndexedDB replication engine was found. |
| Server | Node ≥22, Express 4, express-rate-limit, Google Auth Library, Google GenAI, Node crypto, plus a separate Vercel handler and optional Worker (`server.ts:1`, `api/index.ts:972`, `scripts/cloudflare-worker/worker.js:9`). Google Calendar v3, Tasks v1 and OAuth are separate from Firebase sign-in (`src/lib/calendar.ts:201`, `src/lib/calendar.ts:683`, `src/lib/firebase.ts:749`). |
| Build and QA | npm scripts, tsx, Vite 6, Tailwind and React plugins, PWA/Workbox, esbuild CJS server with external packages, Vitest Node environment, TypeScript no-emit and Firebase rules ESLint (`package.json:9`, `vite.config.ts:111`, `vitest.config.ts:5`, `eslint.config.mjs:1`). |
| Android | Capacitor 8, Java, Gradle 8.14.3, Android Gradle plugin 8.13.0, Java 21 compile target, SDK 36/min 24, app ID `com.levelupstudy.app` (`capacitor.config.ts:4`, `android/gradle/wrapper/gradle-wrapper.properties:3`, `android/build.gradle:10`, `android/app/capacitor.build.gradle:5`, `android/variables.gradle:2`). Native plugins include authentication, app, keyboard, haptics, preferences, local/push notifications, splash and status bar (`android/capacitor.settings.gradle:2`). |

### Configuration contract

| Scope | Names and resolution |
|---|---|
| Browser Firebase | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID` and `VITE_FIREBASE_DATABASE_ID` override the virtual JSON values. Missing database ID falls back to `(default)`. Supply valid app identifiers in one source. Measurement and bucket entries alone do not activate services (`.env.example:4`, `src/lib/firebase.ts:36`, `vite.config.ts:8`). |
| Server OAuth | Provide `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for offline Google consent, or supported credential JSON. ID fallback `VITE_GOOGLE_CLIENT_ID`, secret aliases `GOOGLE_OAUTH_SECRET` and `CLIENT_SECRET`. JSON candidates also include `GOOGLE_CLIENT_SECRET_JSON`, `GOOGLE_OAUTH_JSON`, `GOOGLE_CREDENTIALS`, `GOOGLE_AUTH_JSON` and `CLIENT_SECRET_JSON`. Both implementations also inspect environment values. Set an explicit `GOOGLE_REDIRECT_URI` matching the deployment and an independent stable `SESSION_SECRET` for cookie sealing. `NATIVE_CLIENT_SECRET` is a server-side native-flow option (`server.ts:102`, `server.ts:124`, `server.ts:173`, `server.ts:230`, `server.ts:271`, `api/index.ts:304`). Never expose secrets via VITE variables. |
| Host | `PORT` defaults to 3000. Set `NODE_ENV=production` for built assets. `VERCEL` changes server startup. `ALLOWED_ORIGINS`, `APP_URL`, `VERCEL_URL`, `VERCEL_BRANCH_URL` and `VERCEL_PROJECT_PRODUCTION_URL` inform origin checks (`server.ts:385`, `server.ts:425`, `server.ts:643`, `api/index.ts:413`). The server reads process.env before Vite middleware. Supply environment to Node explicitly. |
| AI and Worker | Gemini uses the student's optional API key in a JSON request, with header support server-side. The client chooses the same origin on web and a fixed Vercel host on native (`src/lib/ai/aiMentorClient.ts:218`, `src/lib/ai/aiConfigStore.ts:103`, `api/index.ts:1065`). The optional Worker reads `ALLOWED_ORIGIN`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (`scripts/cloudflare-worker/wrangler.toml:5`). Active host and service configuration [UNVERIFIED]. |

### Execution lifecycle

1. `package.json:9` starts `server.ts:665`. Development uses Vite middleware. Production Express serves dist. Vercel maps API paths separately (`vercel.json:71`). Firebase Hosting points the catch-all to the SPA and includes no API function rewrite (`firebase.json:32`).
2. `index.html:33` loads `src/main.tsx:1`. Imports initialize Firebase, OAuth results are handed to a parent or channel, the web production worker registers, and native storage is hydrated before React mounts (`src/main.tsx:11`, `src/main.tsx:46`, `src/main.tsx:112`).
3. `src/App.tsx:3039` wraps the shell in AppProvider, TourProvider and ErrorBoundary. Bootstrap chooses the last namespace, reconstructs a snapshot, watches auth and attempts cloud reconciliation (`src/context/AppContext.tsx:1207`, `src/context/AppContext.tsx:2107`). Entry, onboarding and daily prompts gate interaction (`src/App.tsx:1396`, `src/App.tsx:3007`).
4. A local action updates provider state, then debounced persistence and cloud work run. Storage events, focus and snapshots can re-enter the merge path (`src/context/AppContext.tsx:1862`, `src/context/AppContext.tsx:1987`, `src/context/AppContext.tsx:2252`, `src/context/AppContext.tsx:2307`). Notifications and coach calculations consume the same study data.

## 2. Complete Architecture & Codebase Map

### System and data flow

```mermaid
flowchart LR
  HTML[index.html] --> Boot[main.tsx]
  Native[Android BridgeActivity] --> Boot
  Boot --> SW[Web service worker]
  Boot --> Shell[App + tour + boundaries]
  Shell --> Tabs[Pages and modals]
  Tabs <--> State[AppContext]
  State <--> Local[Scoped localStorage and backups]
  Local <--> Pref[Native Preferences]
  State <--> Merge[Reconciliation and validation]
  Merge <--> FB[Firebase client and queue]
  FB <--> Auth[Firebase Auth]
  FB <--> DB[(Firestore users)]
  State --> Coach[Local coach]
  Coach --> Tabs
  State <--> Plan[Backlog and study blocks]
  Plan <--> Cal[Calendar and Tasks client]
  Cal <--> Google[Google APIs]
  FB <--> Proxy[Express or Vercel]
  Proxy <--> OAuth[OAuth token service]
  State --> Context[Student context]
  Context --> AI[AI client and cache]
  AI <--> Proxy
  Proxy <--> Gemini[Gemini]
  AI --> Tabs
```

<details><summary>Declared dependency versions and import evidence</summary>

| Declaration | Range | First direct application or tooling import |
|---|---|---|
| `@base-ui/react` · `package.json:22` | `^1.3.0` | `src/components/ui/button.tsx:1` |
| `@capacitor-firebase/authentication` · `package.json:23` | `^8.3.0` | `src/lib/firebase.ts:30` |
| `@capacitor/android` · `package.json:24` | `^8.4.3` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@capacitor/app` · `package.json:25` | `^8.1.0` | `src/App.tsx:109` |
| `@capacitor/core` · `package.json:26` | `^8.4.3` | `src/App.tsx:108` |
| `@capacitor/haptics` · `package.json:27` | `^8.0.2` | `src/lib/fortressSecurity.test.ts:2` |
| `@capacitor/keyboard` · `package.json:28` | `^8.0.5` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@capacitor/local-notifications` · `package.json:29` | `^8.2.0` | `src/lib/notifications.ts:2` |
| `@capacitor/preferences` · `package.json:30` | `^8.0.1` | `src/main.tsx:4` |
| `@capacitor/push-notifications` · `package.json:31` | `^8.1.1` | `src/hooks/useCapacitorSetup.ts:5` |
| `@capacitor/splash-screen` · `package.json:32` | `^8.0.1` | `src/hooks/useCapacitorSetup.ts:4` |
| `@capacitor/status-bar` · `package.json:33` | `^8.0.2` | `src/hooks/useCapacitorSetup.ts:3` |
| `@dnd-kit/core` · `package.json:34` | `^6.3.1` | `src/pages/Dashboard.tsx:79` |
| `@dnd-kit/sortable` · `package.json:35` | `^10.0.0` | `src/components/SortableTodoItem.tsx:2` |
| `@dnd-kit/utilities` · `package.json:36` | `^3.2.2` | `src/components/SortableTodoItem.tsx:3` |
| `@fontsource-variable/geist` · `package.json:37` | `^5.2.8` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@fontsource-variable/outfit` · `package.json:38` | `^5.3.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@fontsource-variable/space-grotesk` · `package.json:39` | `^5.3.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@google/genai` · `package.json:40` | `^3.10.0` | `api/index.ts:5` |
| `@radix-ui/react-slot` · `package.json:41` | `^1.3.0` | `src/components/ui/liquid-glass-button.tsx:4` |
| `@react-three/drei` · `package.json:42` | `^10.7.7` | `src/components/ui/lunar-gravity-card.tsx:6` |
| `@react-three/fiber` · `package.json:43` | `^9.6.1` | `src/components/ui/lunar-gravity-card.tsx:5` |
| `@tailwindcss/vite` · `package.json:44` | `^4.1.14` | `vite.config.ts:1` |
| `@types/canvas-confetti` · `package.json:45` | `^1.9.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@vitejs/plugin-react` · `package.json:46` | `^5.0.4` | `vite.config.ts:2` |
| `canvas-confetti` · `package.json:47` | `^1.9.4` | `src/App.tsx:58` |
| `class-variance-authority` · `package.json:48` | `^0.7.1` | `src/components/ui/button.tsx:2` |
| `clsx` · `package.json:49` | `^2.1.1` | `src/lib/utils.ts:1` |
| `date-fns` · `package.json:50` | `^4.4.0` | `src/components/StudyCalendar.tsx:45` |
| `dotenv` · `package.json:51` | `^17.2.3` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `express` · `package.json:52` | `^4.21.2` | `server.ts:2` |
| `express-rate-limit` · `package.json:53` | `^8.5.2` | `server.ts:1` |
| `firebase` · `package.json:54` | `^12.14.0` | `src/hooks/useAuthToken.ts:3` |
| `google-auth-library` · `package.json:55` | `^10.7.0` | `server.ts:5` |
| `googleapis` · `package.json:56` | `^173.0.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `jspdf` · `package.json:57` | `^4.2.1` | `src/lib/backlog/exportPdf.ts:1` |
| `lucide-react` · `package.json:58` | `^0.546.0` | `src/App.tsx:12` |
| `motion` · `package.json:59` | `^12.23.24` | `src/App.tsx:11` |
| `react` · `package.json:60` | `^19.0.0` | `src/App.tsx:1` |
| `react-dom` · `package.json:61` | `^19.0.0` | `src/App.tsx:10` |
| `recharts` · `package.json:62` | `^3.8.1` | `src/pages/Analytics.tsx:7` |
| `tailwind-merge` · `package.json:63` | `^3.5.0` | `src/lib/utils.ts:2` |
| `three` · `package.json:64` | `^0.185.1` | `src/components/ui/lunar-gravity-card.tsx:7` |
| `tw-animate-css` · `package.json:65` | `^1.4.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `vite-plugin-pwa` · `package.json:66` | `^1.3.0` | `vite.config.ts:6` |
| `@capacitor/cli` · `package.json:72` | `^8.4.3` | `capacitor.config.ts:1` |
| `@firebase/eslint-plugin-security-rules` · `package.json:73` | `^0.0.2` | `eslint.config.mjs:1` |
| `@types/express` · `package.json:74` | `^4.17.21` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@types/node` · `package.json:75` | `^22.14.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `@types/three` · `package.json:76` | `^0.185.1` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `autoprefixer` · `package.json:77` | `^10.4.21` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `babel-plugin-react-compiler` · `package.json:78` | `^1.0.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `esbuild` · `package.json:79` | `^0.28.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `eslint` · `package.json:80` | `^10.16.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `tailwindcss` · `package.json:81` | `^4.1.14` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `tsx` · `package.json:82` | `^4.21.0` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `typescript` · `package.json:83` | `~5.8.2` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |
| `vite` · `package.json:84` | `^6.2.0` | `server.ts:644` |
| `vitest` · `package.json:85` | `^5.0.4` | `vitest.config.ts:2` |
| `fetch-blob` · `package.json:69` | `3.1.3` | No direct JS import found. Check CLI, CSS, types, native plugins or transitive use. |

</details>

### Annotated file tree

Paths are relative to the root. Expand a directory for the complete register. Line 1 anchors a module, even when the first executable statement follows imports. Binary entries include byte counts. Companion tooling is catalogued separately. The count uses the input tree, including the original AGENTS.md and excluding the new report.

<details><summary>Root · 28 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `.env.example:1` | Document Firebase browser parameters and Google server credentials. | 20 |
| `.firebaserc:1` | Bind the Firebase CLI project alias. | 6 |
| `.gitignore:1` | Exclude local configuration, output, dependencies and private service files. | 16 |
| `.vercelignore:1` | Exclude Android and non-web inputs during Vercel uploads. | 13 |
| `AGENTS.md:1` | Local development commands and graph navigation rules, refreshed alongside this report. | 25 |
| `ANDROID_DEPLOYMENT.md:1` | Native deployment guide for the Android wrapper. | 45 |
| `ANDROID_WIDGETS.md:1` | Native widget guidance, with no widget receiver in the current main manifest. | 75 |
| `CLAUDE.md:1` | Companion coding-agent instructions. | 22 |
| `FIXES_SUMMARY.md:1` | Local, untracked account of previous changes. | 44 |
| `LICENSE:1` | Project redistribution and copyright terms. | 21 |
| `README.md:1` | Setup, feature descriptions, system design and operations reference. | 738 |
| `audit_report.md:1` | Earlier audit narrative, separate from the fresh diagnostic run. | 745 |
| `capacitor.config.ts:1` | Set Android app identity, webDir, splash and push options. | 29 |
| `components.json:1` | Configure component generator paths, style and aliases. | 25 |
| `eslint.config.mjs:1` | Apply the Firebase security-rules recommended preset and ignores. | 8 |
| `firebase-applet-config.json:1` | Supply public Firebase web application identifiers and OAuth client configuration. | 12 |
| `firebase-blueprint.json:1` | Describe the intended user progress document shape. | 35 |
| `firebase.json:1` | Configure Firestore rules, hosting headers, static pages and SPA fallback. | 39 |
| `firestore.rules:1` | Restrict access by owner and bound selected user fields. | 78 |
| `index.html:1` | Bootstrap document, initial theme, metadata, manifest and React entry. | 37 |
| `metadata.json:1` | Declare app identity and server-side Gemini capability. | 6 |
| `package.json:1` | Declare Node floor, direct packages, overrides, scripts and version. | 87 |
| `scenario-results.json:1` | Previously saved scenario output, superseded for this review by a fresh run. | 1 |
| `server.ts:1` | Start Express, serve assets or Vite middleware and expose Google, AI and health routes. | 667 |
| `tsconfig.json:1` | Set bundler resolution, aliases, JSX, DOM and no-emit checking. | 33 |
| `vercel.json:1` | Map public routes, API function, headers and catch-all. | 87 |
| `vite.config.ts:1` | Inject Firebase config, customize HMR, chunk vendors and build PWA. | 190 |
| `vitest.config.ts:1` | Run Node tests with globals and Firebase alias. | 16 |

</details>

<details><summary>.claude · 1 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `.claude/settings.json:1` | Configure Graphify guards before Bash, search and read tools. | 26 |

</details>

<details><summary>.codex · 1 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `.codex/hooks.json:1` | Invoke graphify hook-check before Bash. | 15 |

</details>

<details><summary>android · 64 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `android/.gitignore:1` | Android IDE, build and signing exclusions. | 101 |
| `android/app/.gitignore:1` | Exclude app build output. | 2 |
| `android/app/build.gradle:1` | Set applicationId, version, SDK references, libraries and conditional Google services. | 57 |
| `android/app/capacitor.build.gradle:1` | Generated Android plugin dependencies and Java target. | 27 |
| `android/app/google-services.json:1` | Local Android Firebase client registration, ignored by Git. | 47 |
| `android/app/proguard-rules.pro:1` | App-specific shrinker configuration. | 23 |
| `android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java:1` | Compare the launched package with the template expectation. | 26 |
| `android/app/src/main/AndroidManifest.xml:1` | Declare launcher, network restrictions, file provider and permissions. | 45 |
| `android/app/src/main/assets/capacitor.config.json:1` | Synced WebView configuration snapshot. | 29 |
| `android/app/src/main/assets/capacitor.plugins.json:1` | Map native plugin packages to bridge class names. | 38 |
| `android/app/src/main/java/com/levelupstudy/app/MainActivity.java:1` | Enter the Capacitor BridgeActivity. | 5 |
| `android/app/src/main/res/drawable-land-hdpi/splash.png` | Splash resource for drawable-land-hdpi devices. Invalid PNG signature. | 13,623 B |
| `android/app/src/main/res/drawable-land-mdpi/splash.png` | Splash resource for drawable-land-mdpi devices. Invalid PNG signature. | 7,144 B |
| `android/app/src/main/res/drawable-land-xhdpi/splash.png` | Splash resource for drawable-land-xhdpi devices. Invalid PNG signature. | 14,937 B |
| `android/app/src/main/res/drawable-land-xxhdpi/splash.png` | Splash resource for drawable-land-xxhdpi devices. Invalid PNG signature. | 22,726 B |
| `android/app/src/main/res/drawable-land-xxxhdpi/splash.png` | Splash resource for drawable-land-xxxhdpi devices. Invalid PNG signature. | 26,008 B |
| `android/app/src/main/res/drawable-port-hdpi/splash.png` | Splash resource for drawable-port-hdpi devices. Invalid PNG signature. | 13,922 B |
| `android/app/src/main/res/drawable-port-mdpi/splash.png` | Splash resource for drawable-port-mdpi devices. Invalid PNG signature. | 7,352 B |
| `android/app/src/main/res/drawable-port-xhdpi/splash.png` | Splash resource for drawable-port-xhdpi devices. Invalid PNG signature. | 15,891 B |
| `android/app/src/main/res/drawable-port-xxhdpi/splash.png` | Splash resource for drawable-port-xxhdpi devices. Invalid PNG signature. | 21,017 B |
| `android/app/src/main/res/drawable-port-xxxhdpi/splash.png` | Splash resource for drawable-port-xxxhdpi devices. Invalid PNG signature. | 25,883 B |
| `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml:1` | Ic launcher foreground resource for drawable-v24 devices. | 63 |
| `android/app/src/main/res/drawable/ic_launcher_background.xml:1` | Ic launcher background resource for drawable devices. | 11 |
| `android/app/src/main/res/drawable/ic_launcher_foreground.xml:1` | Ic launcher foreground resource for drawable devices. | 63 |
| `android/app/src/main/res/drawable/splash.png` | Splash resource for drawable devices. Invalid PNG signature. | 7,144 B |
| `android/app/src/main/res/layout/activity_main.xml:1` | Define the Android host activity layout. | 12 |
| `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml:1` | Ic launcher resource for mipmap-anydpi-v26 devices. | 5 |
| `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml:1` | Ic launcher round resource for mipmap-anydpi-v26 devices. | 5 |
| `android/app/src/main/res/mipmap-hdpi/ic_launcher.png` | Ic launcher resource for mipmap-hdpi devices. Invalid PNG signature. | 4,948 B |
| `android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png` | Ic launcher foreground resource for mipmap-hdpi devices. Invalid PNG signature. | 6,132 B |
| `android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png` | Ic launcher round resource for mipmap-hdpi devices. Invalid PNG signature. | 7,709 B |
| `android/app/src/main/res/mipmap-mdpi/ic_launcher.png` | Ic launcher resource for mipmap-mdpi devices. Invalid PNG signature. | 3,231 B |
| `android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png` | Ic launcher foreground resource for mipmap-mdpi devices. Invalid PNG signature. | 3,792 B |
| `android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png` | Ic launcher round resource for mipmap-mdpi devices. Invalid PNG signature. | 4,944 B |
| `android/app/src/main/res/mipmap-xhdpi/ic_launcher.png` | Ic launcher resource for mipmap-xhdpi devices. Invalid PNG signature. | 7,192 B |
| `android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png` | Ic launcher foreground resource for mipmap-xhdpi devices. Invalid PNG signature. | 8,895 B |
| `android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png` | Ic launcher round resource for mipmap-xhdpi devices. Invalid PNG signature. | 11,788 B |
| `android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png` | Ic launcher resource for mipmap-xxhdpi devices. Invalid PNG signature. | 11,965 B |
| `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png` | Ic launcher foreground resource for mipmap-xxhdpi devices. Invalid PNG signature. | 17,617 B |
| `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png` | Ic launcher round resource for mipmap-xxhdpi devices. Invalid PNG signature. | 18,617 B |
| `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` | Ic launcher resource for mipmap-xxxhdpi devices. Invalid PNG signature. | 16,899 B |
| `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png` | Ic launcher foreground resource for mipmap-xxxhdpi devices. Invalid PNG signature. | 27,456 B |
| `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png` | Ic launcher round resource for mipmap-xxxhdpi devices. Invalid PNG signature. | 28,737 B |
| `android/app/src/main/res/values/ic_launcher_background.xml:1` | Ic launcher background Android values resource. | 4 |
| `android/app/src/main/res/values/strings.xml:1` | Android label, app ID and URL scheme string resources. | 7 |
| `android/app/src/main/res/values/styles.xml:1` | Set launcher and application themes. | 22 |
| `android/app/src/main/res/xml/config.xml:1` | Cordova widget compatibility configuration. | 6 |
| `android/app/src/main/res/xml/file_paths.xml:1` | Define FileProvider roots. | 5 |
| `android/app/src/main/res/xml/network_security_config.xml:1` | Require encrypted traffic with system trust anchors. | 8 |
| `android/app/src/test/java/com/getcapacitor/myapp/ExampleUnitTest.java:1` | Template arithmetic test for JVM setup. | 18 |
| `android/build.gradle:1` | Resolve Android and Google build plugins and top-level repositories. | 29 |
| `android/capacitor-cordova-android-plugins/build.gradle:1` | Compile the Cordova compatibility library. | 59 |
| `android/capacitor-cordova-android-plugins/cordova.variables.gradle:1` | Define Cordova compatibility properties. | 7 |
| `android/capacitor-cordova-android-plugins/src/main/AndroidManifest.xml:1` | Provide the manifest merged for the Cordova adapter. | 8 |
| `android/capacitor-cordova-android-plugins/src/main/java/.gitkeep:1` | Retain the empty Cordova java source directory. | 1 |
| `android/capacitor-cordova-android-plugins/src/main/res/.gitkeep:1` | Retain the empty Cordova res source directory. | 1 |
| `android/capacitor.settings.gradle:1` | Map plugin projects into Gradle from node_modules. | 30 |
| `android/gradle.properties:1` | Set Gradle and Android project flags. | 22 |
| `android/gradle/wrapper/gradle-wrapper.jar` | Bootstrap the pinned Gradle distribution. | 74,059 B |
| `android/gradle/wrapper/gradle-wrapper.properties:1` | Define Gradle distribution location and wrapper policy. | 7 |
| `android/gradlew:1` | POSIX launcher for the Gradle wrapper. | 251 |
| `android/gradlew.bat:1` | Windows launcher for the Gradle wrapper. | 94 |
| `android/settings.gradle:1` | Include app, Cordova adapter and Capacitor projects. | 5 |
| `android/variables.gradle:1` | Central Android SDK levels and dependency versions. | 16 |

</details>

<details><summary>api · 1 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `api/index.ts:1` | Independent serverless request handler for policy, Google OAuth, AI and health. | 1518 |

</details>

<details><summary>docs · 14 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `docs/FIREBASE_SECURITY_AUDIT.md:1` | Reference document on LEVELUP STUDY: FIREBASE & CLOUD SECURITY AUDIT. | 90 |
| `docs/GOOGLE_CALENDAR_OFFLINE_FRAMEWORK.md:1` | Reference document on Google Calendar Persistent OAuth & Offline Token Refresh Framework. | 130 |
| `docs/GOOGLE_OAUTH_SETUP_AND_COMPLIANCE_GUIDE.md:1` | Reference document on GOOGLE CLOUD OAUTH & FIREBASE AUTHENTICATION PRODUCTION GUIDE. | 150 |
| `docs/PRIVACY_DATA_INVENTORY.md:1` | Reference document on LEVELUP STUDY: PRIVACY AUDIT & DATA INVENTORY. | 39 |
| `docs/SECURITY_MASTER_AUDIT.md:1` | Reference document on LEVELUP STUDY: OPERATION FORTRESS — MASTER SECURITY AUDIT REPORT. | 68 |
| `docs/SECURITY_SCORECARD.md:1` | Reference document on LEVELUP STUDY: COMPREHENSIVE SECURITY & QUALITY SCORECARD. | 61 |
| `docs/SECURITY_THREAT_MODEL.md:1` | Reference document on LEVELUP STUDY: FORMAL SECURITY ARCHITECTURE & THREAT MODEL. | 77 |
| `docs/SECURITY_VERIFICATION_REPORT.md:1` | Reference document on LEVELUP STUDY: SECURITY VERIFICATION & QA AUDIT REPORT. | 40 |
| `docs/SECURITY_VULNERABILITY_REGISTER.md:1` | Reference document on LEVELUP STUDY: SECURITY VULNERABILITY REGISTER. | 101 |
| `docs/TRACKER360_DATA_FLOW_AUDIT.md:1` | Reference document on TRACKER 360: END-TO-END DATA-FLOW & ARCHITECTURE AUDIT. | 144 |
| `docs/TRACKER360_FORENSIC_AUDIT.md:1` | Reference document on TRACKER 360: FORENSIC AUDIT & ROOT-CAUSE INVESTIGATION REPORT. | 242 |
| `docs/TRACKER360_ROOT_CAUSE_MATRIX.md:1` | Reference document on TRACKER 360: ROOT-CAUSE AND REMEDIATION MATRIX. | 27 |
| `docs/TRACKER360_VERIFICATION_REPORT.md:1` | Reference document on TRACKER 360: VERIFICATION & AUDIT EVIDENCE REPORT. | 110 |
| `docs/superpowers/plans/2026-10-29-new-user-onboarding-architecture.md:1` | Reference document on Unified New-User Onboarding & First-Launch Experience Plan. | 170 |

</details>

<details><summary>public · 15 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `public/app-icon.png` | Install artwork in public assets. Invalid PNG signature. | 16,899 B |
| `public/assets/aistudio/image_82975a2b.png` | Reference artwork shipped in the public planning directory. | 48,078 B |
| `public/assets/aistudio/implementation_plan__2__02140834.md:1` | Reference document on LevelUp Study — Full 290-Scenario Bug Audit & Remediation Plan. | 147 |
| `public/assets/aistudio/master_audit_290_scenarios.md_da39b812.markdown:1` | Reference document on LevelUp Study (Tracker 360) — Master Full-Codebase Audit & 290 Real-Student Scenario Report. | 700 |
| `public/assets/aistudio/master_audit_290_scenarios_da39b812.md:1` | Reference document on LevelUp Study (Tracker 360) — Master Full-Codebase Audit & 290 Real-Student Scenario Report. | 700 |
| `public/assets/aistudio/onboarding_audit_and_strategy_bd95142d.md:1` | Reference document on LevelUp Study — New-User Onboarding Audit & 8-Step Implementation Strategy. | 379 |
| `public/favicon.svg:1` | Vector brand and install icon. | 23 |
| `public/google60c479b81a6c9198.html:1` | Site verification response. | 1 |
| `public/home.html:1` | Standalone product introduction and entry links. | 441 |
| `public/llms.txt:1` | Plain-text product summary for automated readers. | 10 |
| `public/logo.png` | Public brand artwork. Invalid PNG signature. | 16,899 B |
| `public/manifest.json:1` | Handwritten web app manifest in addition to the Vite-generated one. | 25 |
| `public/privacy.html:1` | Public disclosure of account, study and Google data handling. | 186 |
| `public/robots.txt:1` | Crawler directives. | 2 |
| `public/terms.html:1` | Public terms and service conditions. | 138 |

</details>

<details><summary>scripts · 3 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `scripts/_probe.mjs:1` | Local Windows Playwright guest-page probe with hardcoded browser and screenshot paths. | 18 |
| `scripts/cloudflare-worker/worker.js:1` | Alternative Cloudflare token exchange and refresh service. | 126 |
| `scripts/cloudflare-worker/wrangler.toml:1` | Set Worker entry, compatibility date and allowed origin. | 9 |

</details>

<details><summary>src · 4 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/App.tsx:1` | Compose providers, start screen, navigation, shortcuts, morning flow and global overlays. | 3049 |
| `src/index.css:1` | Define Tailwind variants, fonts, tokens, animations, layout utilities and motion overrides. | 703 |
| `src/main.tsx:1` | Hand off OAuth, register web caching, hydrate native preferences and mount React. | 116 |
| `src/vite-env.d.ts:1` | Type the Vite, PWA and virtual Firebase modules. | 18 |

</details>

<details><summary>src/__tests__ · 9 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/__tests__/scenarios/01_xp_level100_and_store.scenarios.test.ts:1` | Vitest coverage of Suite 01: XP Curve, Level 100 & Post-Level-100, and Store Economy (S001–S040). | 384 |
| `src/__tests__/scenarios/02_auth_onboarding_settings.scenarios.test.ts:1` | Vitest coverage of Suite 02: Auth, Namespace Isolation, Onboarding & Settings (S041–S075). | 342 |
| `src/__tests__/scenarios/03_dashboard_tasks_and_rollover.scenarios.test.ts:1` | Vitest coverage of Suite 03: Dashboard Task Ripples, Syllabus Toggles, Logical Day & Rollover (S076–S115). | 362 |
| `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:1` | Vitest coverage of Suite 04: Continuous 365-Day Tracking, History Integrity & Multi-Device Sync (S116–S145). | 431 |
| `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:1` | Vitest coverage of Suite 05: Tracker 360 / BacklogHQ Engine, Adaptive Recovery, Sync & PDF (S146–S185). | 573 |
| `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:1` | Vitest coverage of Suite 06: Analytics Math & Deterministic Offline Coach Engine (S186–S230). | 602 |
| `src/__tests__/scenarios/07_ai_mentor_and_backend_security.scenarios.test.ts:1` | Vitest coverage of Suite 07: AI Mentor Context, Config/Chat Stores, Prompt Safety & Backend Security (S231–S265). | 456 |
| `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:1` | Vitest coverage of Suite 08: StudyBlock Scheduling, Overnight Blocks & Google Calendar API Edge Cases (S266–S290). | 287 |
| `src/__tests__/scenarios/testEnv.ts:1` | Provide test doubles and storage environment for local scenarios. | 104 |

</details>

<details><summary>src/components · 43 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/components/AnimatedNumber.tsx:1` | Animate a change in a numeric display. | 14 |
| `src/components/CoachAnalysisModal.tsx:1` | Analysis modal. | 848 |
| `src/components/DeepFocusOverlay.tsx:1` | Display an elapsed clock over the focus interface. | 76 |
| `src/components/ErrorBoundary.tsx:1` | Session recovery actions. | 126 |
| `src/components/GoalPaceSelector.tsx:1` | Pace configuration. | 576 |
| `src/components/ImmersiveTimer.tsx:1` | Immersive timer, Timer recovery. | 390 |
| `src/components/JeeSessionLogger.tsx:1` | Practice and lecture logging, Log duplicate checks. | 1437 |
| `src/components/LiveDayOverlay.tsx:1` | Live day timeline. | 506 |
| `src/components/NotificationToastContainer.tsx:1` | Toast delivery. | 123 |
| `src/components/OfflineIndicator.tsx:1` | Connectivity banner. | 61 |
| `src/components/PageSkeleton.tsx:1` | Render a loading placeholder during page imports. | 84 |
| `src/components/SortableTodoItem.tsx:1` | Bind a task row to drag handles, status controls and actions. | 281 |
| `src/components/StudyCalendar.tsx:1` | Calendar preview, Day navigation and timeline, Time scrubber and jump, Month view. | 3934 |
| `src/components/TiltWrapper.tsx:1` | Convert pointer position into transient card tilt. | 95 |
| `src/components/TimeBar.tsx:1` | Display live day and target time progress. | 154 |
| `src/components/TourGuide.tsx:1` | Guided highlights. | 855 |
| `src/components/ai/AiMentorSettingsCard.tsx:1` | User-supplied AI key. | 326 |
| `src/components/ai/FloatingAIMentor.tsx:1` | Floating mentor, Chat and regeneration. | 1111 |
| `src/components/ai/MentorMarkdown.tsx:1` | Markdown chat display. | 249 |
| `src/components/backlog/BacklogMissedModal.tsx:1` | Missed-task recovery. | 337 |
| `src/components/backlog/BacklogProgressJourney.tsx:1` | Progress journey. | 623 |
| `src/components/backlog/BacklogSimulator.tsx:1` | What-if simulator. | 522 |
| `src/components/backlog/BacklogWizard.tsx:1` | Custom plan wizard, Roadmap commit. | 1689 |
| `src/components/backlog/ChapterLectureModal.tsx:1` | Select syllabus chapters, lecture counts, specific numbers and practice details. | 758 |
| `src/components/backlog/Tracker360GoalBox.tsx:1` | Present today's plan and task launch choices. | 304 |
| `src/components/coach/AnalyticsCoachSection.tsx:1` | Derive companion days, prior feedback and coaching diagnostics. | 781 |
| `src/components/coach/OnboardingIntake.tsx:1` | Collect a student schedule for coach calibration. | 207 |
| `src/components/coach/ScheduleProfileEditor.tsx:1` | Edit profile timing and capacity outside initial account setup. | 227 |
| `src/components/coach/SpacedMemoryWidget.tsx:1` | Spaced memory. | 239 |
| `src/components/coach/WeeklyReview.tsx:1` | Weekly review. | 312 |
| `src/components/onboarding/NewUserOnboardingWizard.tsx:1` | Six-step initial setup, Class and exam choice, Preset date or skip, Guided tour and direct entry. | 879 |
| `src/components/ui/button.tsx:1` | Wrap button slots and variant styling. | 58 |
| `src/components/ui/card.tsx:1` | Compose styled card sections, headings and actions. | 69 |
| `src/components/ui/contribution-skyline.tsx:1` | Project daily data onto an interactive canvas with hit testing and alternate views. | 1367 |
| `src/components/ui/demo.tsx:1` | Demonstrate visual components separately from app pages. | 35 |
| `src/components/ui/input.tsx:1` | Style and forward input attributes. | 20 |
| `src/components/ui/liquid-glass-button.tsx:1` | Glass and metal button variants with filters and pointer feedback. | 392 |
| `src/components/ui/lunar-gravity-card.tsx:1` | Build a Three scene with a moon, particles and asteroid interaction. | 508 |
| `src/components/ui/neon-checkbox.tsx:1` | Toggle a styled checkbox by key or pointer. | 59 |
| `src/components/ui/shader-animation.tsx:1` | Prototype shader lifecycle, uniforms and animation. | 185 |
| `src/components/ui/slider.tsx:1` | Styled range control prototype. | 52 |
| `src/components/ui/text-reveal.tsx:1` | Split and animate text segments. | 249 |
| `src/components/ui/web-gl-shader.tsx:1` | Initialize and resize the animated landing scene. | 209 |

</details>

<details><summary>src/context · 1 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/context/AppContext.tsx:1` | Own domain data, hydration, reconciliation, daily lifecycle, progress mutations and backups. | 4063 |

</details>

<details><summary>src/hooks · 5 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/hooks/useAiMentor.ts:1` | Build a live student snapshot, observe configuration and load a daily briefing. | 246 |
| `src/hooks/useAuthToken.ts:1` | Subscribe a component to auth token state. | 30 |
| `src/hooks/useCapacitorSetup.ts:1` | Manage splash and push lifecycle on native platforms. | 83 |
| `src/hooks/useHaptic.ts:1` | Return named feedback wrappers. | 24 |
| `src/hooks/useNotificationScheduler.ts:1` | Evaluate foreground reminders every 30 seconds. | 146 |

</details>

<details><summary>src/lib · 69 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/lib/__tests__/masterAudit290Verify.test.ts:1` | Vitest coverage of Suite A: Auth, Namespace Isolation, Logout & Backup Security (25 scenarios) / Suite B: Onboarding, NEET Support, Rollover & Backup Schema (25 scenarios). | 1442 |
| `src/lib/__tests__/onboarding.test.ts:1` | Vitest coverage of onboarding & schema reconciliation. | 108 |
| `src/lib/__tests__/realStudentScenarios.test.ts:1` | Vitest coverage of Suite 1: Dynamic-Goal Level 100 Cap & Post-Level-100 Lifecycle (30 scenarios) / Suite 2: Auth Namespace Isolation, AI Storage & Prompt Safety (25 scenarios). | 1708 |
| `src/lib/__tests__/remainingAuditFixes.test.ts:1` | Vitest coverage of Remaining Audit Fixes Regression Suite / Sync Reconciliation & Key Denylist. | 341 |
| `src/lib/ai/aiConfigStore.ts:1` | Scope Gemini key, enable state, API origin, cache and launcher preferences. | 259 |
| `src/lib/ai/aiMentor.test.ts:1` | Vitest coverage of AI Mentor privacy & sensitive storage isolation / Server API key sanitization and Gemini error classification. | 856 |
| `src/lib/ai/aiMentorClient.ts:1` | Daily AI briefing. | 417 |
| `src/lib/ai/chatHistoryStore.ts:1` | Bounded conversation history. | 243 |
| `src/lib/ai/studentContextBuilder.ts:1` | Context snapshot. | 585 |
| `src/lib/backlog/adaptive.ts:1` | Automatic replanning. | 250 |
| `src/lib/backlog/engine.ts:1` | Estimate capacity, build plans, convert todos and reconstruct metadata. | 767 |
| `src/lib/backlog/exportPdf.ts:1` | PDF export. | 387 |
| `src/lib/backlog/signature.ts:1` | Compute canonical and legacy identities for lecture, revision and practice tasks. | 151 |
| `src/lib/backlog/syncRoadmap.test.ts:1` | Vitest coverage of syncRoadmap. | 1150 |
| `src/lib/backlog/syncRoadmap.ts:1` | Local schedule replacement, Google schedule replacement, Edits during sync. | 825 |
| `src/lib/backlog/types.ts:1` | Define subjects, settings, feasibility, days, tasks and recalculation differences. | 119 |
| `src/lib/calendar.test.ts:1` | Vitest coverage of calendar API rate-limit, date validation & secondary calendar isolation. | 166 |
| `src/lib/calendar.ts:1` | Study calendar discovery, Create and check conflicts, Calendar write queue and retry, Calendar completion and reschedule. | 859 |
| `src/lib/coach/adapters/appContextAdapter.ts:1` | Adapt app activity into the coach input contract. | 172 |
| `src/lib/coach/baseline.ts:1` | Capacity and trend baselines. | 144 |
| `src/lib/coach/coach.test.ts:1` | Vitest coverage of Cognitive Mentor Engine - Audit & Verification Suite / Cloud State Sync & Offline Reconciliation. | 34 |
| `src/lib/coach/diagnostics/hypotheses.ts:1` | Hypotheses and evidence. | 373 |
| `src/lib/coach/engine.ts:1` | Run the offline analysis pipeline and adapt older report and insight calls. | 398 |
| `src/lib/coach/evidence/evidenceRegistry.ts:1` | Map coaching interventions to supporting evidence. | 125 |
| `src/lib/coach/interventions/missionPlanner.ts:1` | Mission selection. | 280 |
| `src/lib/coach/interventions/outcomeTracker.ts:1` | Outcome weighting. | 88 |
| `src/lib/coach/interventions/strategyCatalog.ts:1` | Define intervention options and construct concrete missions. | 203 |
| `src/lib/coach/metrics.ts:1` | Practice classification. | 185 |
| `src/lib/coach/missions.ts:1` | Select deterministic template wording from the legacy classification. | 155 |
| `src/lib/coach/normalize.ts:1` | Sanitize coach inputs, history and coverage estimates. | 200 |
| `src/lib/coach/persistence/migrate.ts:1` | Coach persistence migration. | 123 |
| `src/lib/coach/persistence/schema.ts:1` | Define persisted mentor state and sanity bounds. | 57 |
| `src/lib/coach/priority.ts:1` | Select the primary coaching concern from severity axes. | 38 |
| `src/lib/coach/reporting/composeReport.ts:1` | Report composition and tone. | 117 |
| `src/lib/coach/reporting/tone.ts:1` | Check disallowed wording and select reproducible mindset anchors. | 86 |
| `src/lib/coach/reporting/validateReport.ts:1` | Enforce sleep-based limits and recovery overrides on reports. | 162 |
| `src/lib/coach/safety/sleepTier.ts:1` | Sleep tier and recovery overrides. | 70 |
| `src/lib/coach/severity.ts:1` | Score the coaching classification across axes. | 100 |
| `src/lib/coach/states.ts:1` | Multiaxis coaching. | 123 |
| `src/lib/coach/student-model/knowledgeTracing.ts:1` | Knowledge tracing. | 190 |
| `src/lib/coach/student-model/profile.ts:1` | Define default student schedule and expected capacity per day type. | 55 |
| `src/lib/coach/student-model/retentionModel.ts:1` | Estimate recall, adjust half-life and prioritize reviews. | 88 |
| `src/lib/coach/student-model/srlModel.ts:1` | Evaluate learning estimates against results and check feasible plans. | 107 |
| `src/lib/coach/templates.ts:1` | Static pools of diagnoses, mission messages and verdicts. | 196 |
| `src/lib/coach/testRunner.ts:1` | Execute deterministic coach regression scenarios. | 409 |
| `src/lib/coach/trends.ts:1` | Screen and performance trends. | 360 |
| `src/lib/coach/types.ts:1` | Define normalized evidence, states, mastery, trends and reports. | 427 |
| `src/lib/firebase.ts:1` | Initialize Firebase, manage per-user cloud queues, Google consent, refresh, session and deletion. | 1297 |
| `src/lib/firebaseConfig.ts:1` | Give the virtual Firebase module a typed configuration surface. | 17 |
| `src/lib/fortressSecurity.test.ts:1` | Vitest coverage of Operation Fortress security & reliability regressions. | 714 |
| `src/lib/gemini.ts:1` | Legacy re-export of offline coach functions. | 5 |
| `src/lib/goalPresets.ts:1` | Convert dates, pace and earned XP into achievable goal cards. | 236 |
| `src/lib/haptics.ts:1` | Translate vibration patterns to native actions or web vibration. | 93 |
| `src/lib/lifeMetrics.ts:1` | Standalone date normalization and life-metric upsert helper outside boot imports. | 89 |
| `src/lib/mathAndWorkflows.test.ts:1` | Vitest coverage of XP & Level Curve Mathematical Bijection / Canonical Task Toggle & XP Idempotency. | 504 |
| `src/lib/notifications.ts:1` | Handle permission, channels, delivery, reminders and in-app subscribers. | 377 |
| `src/lib/offlineCoach.ts:1` | Legacy coaching interface. | 89 |
| `src/lib/rivals.ts:1` | Standalone rival scoring and gap calculations outside the Rivals page. | 23 |
| `src/lib/server/aiMentorServer.ts:1` | AI proxy and model fallback. | 655 |
| `src/lib/server/authSecurity.ts:1` | Seal and parse refresh cookies, define browser policies and escape callback payloads. | 225 |
| `src/lib/storePricing.ts:1` | Standalone capped cost calculation alongside the Store implementation. | 16 |
| `src/lib/studyBlock.test.ts:1` | Vitest coverage of Study Block Realignment & Cross-Midnight 30-Day Robustness Suite. | 170 |
| `src/lib/studyBlock.ts:1` | Overnight block handling, Corrupt time repair. | 455 |
| `src/lib/sync/backupSchema.ts:1` | Validate nested backup fields, block unsafe object keys and strip credentials. | 700 |
| `src/lib/sync/reconciliation.test.ts:1` | Vitest coverage of Local-First Data Safety & Reconciliation. | 244 |
| `src/lib/sync/reconciliation.ts:1` | New or returning decision, Merge and deduplication. | 1071 |
| `src/lib/sync/syncTestRunner.ts:1` | Exercise reconciliation and report sync scenario outcomes. | 181 |
| `src/lib/taskContract.ts:1` | Resolve canonical task, lecture and one-time XP transitions. | 274 |
| `src/lib/utils.ts:1` | Join Tailwind classes and share XP, date, task, retry and namespace helpers. | 385 |

</details>

<details><summary>src/pages · 14 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/pages/Analytics.tsx:1` | Build practice, mistake, time, XP, activity and coaching views. | 1050 |
| `src/pages/BacklogHQ.tsx:1` | Own roadmap setup, progress, recalculation, export and calendar application. | 1748 |
| `src/pages/Dashboard.tsx:1` | Host daily progress, logging, task actions, coach, timers and calendar. | 3960 |
| `src/pages/HallOfFame.tsx:1` | Hall of Fame. | 260 |
| `src/pages/History.tsx:1` | Group archived days and show task, XP and coach details. | 757 |
| `src/pages/Missions.tsx:1` | Missions, Review session launch. | 315 |
| `src/pages/Profile.tsx:1` | Edit identity, inspect achievements and preview or synchronize a schedule. | 1296 |
| `src/pages/Protocols.tsx:1` | Monthly goals, Habit calendar, Daily life metrics, Automatic daily target. | 539 |
| `src/pages/Rivals.tsx:1` | Simulated rivals. | 243 |
| `src/pages/Settings.tsx:1` | Control goals, timing, AI, notifications, backups, cloud operations and reset. | 1500 |
| `src/pages/Store.tsx:1` | Manage XP spending, rewards, inventory and local break passes. | 1042 |
| `src/pages/Strategy.tsx:1` | Unmounted product strategy and architecture presentation. | 143 |
| `src/pages/Syllabus.tsx:1` | Organize subjects, chapters, lecture tasks and progress metrics. | 1171 |
| `src/pages/levelup-study (5).code-workspace:1` | Editor workspace pointing two levels up. | 8 |

</details>

<details><summary>src/server · 1 files</summary>

| Path | Responsibility | Lines or bytes |
|---|---|---|
| `src/server/googleAuth.ts:1` | Compatibility export of the Express Google router, importing the server entry. | 3 |

</details>

<details><summary>Local agent library · a–f · 321 files</summary>

| Path | Tooling responsibility | Lines or bytes |
|---|---|---|
| `.agents/references/accessibility-checklist.md:1` | accessibility-checklist.md guide · Accessibility Checklist | 160 |
| `.agents/references/definition-of-done.md:1` | definition-of-done.md guide · Definition of Done | 67 |
| `.agents/skills/academy-guide/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/academy-guide/SKILL.md:1` | academy-guide guide · Claude Academy guide | 147 |
| `.agents/skills/algorithmic-art/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/algorithmic-art/SKILL.md:1` | algorithmic-art guide · ALGORITHMIC PHILOSOPHY CREATION | 405 |
| `.agents/skills/algorithmic-art/templates/generator_template.js:1` | algorithmic-art script for generator template · initializeSeed, setup, draw, Entity. | 223 |
| `.agents/skills/algorithmic-art/templates/viewer.html:1` | algorithmic-art templates supporting .html file for viewer. | 599 |
| `.agents/skills/anthropic-frontend-design/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 177 |
| `.agents/skills/anthropic-frontend-design/SKILL.md:1` | anthropic-frontend-design guide · Frontend Design | 71 |
| `.agents/skills/api-and-interface-design/SKILL.md:1` | api-and-interface-design guide · API and Interface Design | 367 |
| `.agents/skills/ask-matt/PHASE-BOUNDARIES.md:1` | ask-matt guide · Phase boundaries | 55 |
| `.agents/skills/ask-matt/SKILL.md:1` | ask-matt guide · Ask Matt | 97 |
| `.agents/skills/ask-matt/agents/openai.yaml:1` | ask-matt agent display metadata and defaults. | 5 |
| `.agents/skills/brainstorming/SKILL.md:1` | brainstorming guide · Brainstorming | 225 |
| `.agents/skills/brainstorming/builder-check-prompt.md:1` | brainstorming guide · Builder Check Prompt | 23 |
| `.agents/skills/brainstorming/scripts/frame-template.html:1` | brainstorming scripts supporting .html file for frame template. | 213 |
| `.agents/skills/brainstorming/scripts/helper.js:1` | brainstorming script for helper · nextReconnectDelay, sessionKey, websocketUrl, reloadAfterRecovery. | 167 |
| `.agents/skills/brainstorming/scripts/server.cjs:1` | brainstorming script for server · computeAcceptKey, encodeFrame, decodeFrame, preferredPort. | 723 |
| `.agents/skills/brainstorming/scripts/start-server.sh:1` | brainstorming script for start server. | 209 |
| `.agents/skills/brainstorming/scripts/stop-server.sh:1` | brainstorming script for stop server. | 120 |
| `.agents/skills/brainstorming/visual-companion.md:1` | brainstorming guide · Visual Companion Guide | 299 |
| `.agents/skills/brand-guidelines/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/brand-guidelines/SKILL.md:1` | brand-guidelines guide · Anthropic Brand Styling | 73 |
| `.agents/skills/browser-testing-with-devtools/SKILL.md:1` | browser-testing-with-devtools guide · Browser Testing with DevTools | 317 |
| `.agents/skills/canvas-design/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/canvas-design/SKILL.md:1` | canvas-design guide · DESIGN PHILOSOPHY CREATION | 130 |
| `.agents/skills/canvas-design/canvas-fonts/ArsenalSC-OFL.txt:1` | Usage and redistribution terms for ArsenalSC OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/ArsenalSC-Regular.ttf` | Font face for canvas-design / ArsenalSC Regular. | 165,848 B |
| `.agents/skills/canvas-design/canvas-fonts/BigShoulders-Bold.ttf` | Font face for canvas-design / BigShoulders Bold. | 94,528 B |
| `.agents/skills/canvas-design/canvas-fonts/BigShoulders-OFL.txt:1` | Usage and redistribution terms for BigShoulders OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/BigShoulders-Regular.ttf` | Font face for canvas-design / BigShoulders Regular. | 94,396 B |
| `.agents/skills/canvas-design/canvas-fonts/Boldonse-OFL.txt:1` | Usage and redistribution terms for Boldonse OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Boldonse-Regular.ttf` | Font face for canvas-design / Boldonse Regular. | 77,168 B |
| `.agents/skills/canvas-design/canvas-fonts/BricolageGrotesque-Bold.ttf` | Font face for canvas-design / BricolageGrotesque Bold. | 90,952 B |
| `.agents/skills/canvas-design/canvas-fonts/BricolageGrotesque-OFL.txt:1` | Usage and redistribution terms for BricolageGrotesque OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/BricolageGrotesque-Regular.ttf` | Font face for canvas-design / BricolageGrotesque Regular. | 90,920 B |
| `.agents/skills/canvas-design/canvas-fonts/CrimsonPro-Bold.ttf` | Font face for canvas-design / CrimsonPro Bold. | 107,352 B |
| `.agents/skills/canvas-design/canvas-fonts/CrimsonPro-Italic.ttf` | Font face for canvas-design / CrimsonPro Italic. | 108,828 B |
| `.agents/skills/canvas-design/canvas-fonts/CrimsonPro-OFL.txt:1` | Usage and redistribution terms for CrimsonPro OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/CrimsonPro-Regular.ttf` | Font face for canvas-design / CrimsonPro Regular. | 106,696 B |
| `.agents/skills/canvas-design/canvas-fonts/DMMono-OFL.txt:1` | Usage and redistribution terms for DMMono OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/DMMono-Regular.ttf` | Font face for canvas-design / DMMono Regular. | 48,852 B |
| `.agents/skills/canvas-design/canvas-fonts/EricaOne-OFL.txt:1` | Usage and redistribution terms for EricaOne OFL. | 94 |
| `.agents/skills/canvas-design/canvas-fonts/EricaOne-Regular.ttf` | Font face for canvas-design / EricaOne Regular. | 24,872 B |
| `.agents/skills/canvas-design/canvas-fonts/GeistMono-Bold.ttf` | Font face for canvas-design / GeistMono Bold. | 78,304 B |
| `.agents/skills/canvas-design/canvas-fonts/GeistMono-OFL.txt:1` | Usage and redistribution terms for GeistMono OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/GeistMono-Regular.ttf` | Font face for canvas-design / GeistMono Regular. | 78,232 B |
| `.agents/skills/canvas-design/canvas-fonts/Gloock-OFL.txt:1` | Usage and redistribution terms for Gloock OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Gloock-Regular.ttf` | Font face for canvas-design / Gloock Regular. | 95,156 B |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexMono-Bold.ttf` | Font face for canvas-design / IBMPlexMono Bold. | 136,008 B |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexMono-OFL.txt:1` | Usage and redistribution terms for IBMPlexMono OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexMono-Regular.ttf` | Font face for canvas-design / IBMPlexMono Regular. | 133,796 B |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexSerif-Bold.ttf` | Font face for canvas-design / IBMPlexSerif Bold. | 161,000 B |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexSerif-BoldItalic.ttf` | Font face for canvas-design / IBMPlexSerif BoldItalic. | 169,840 B |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexSerif-Italic.ttf` | Font face for canvas-design / IBMPlexSerif Italic. | 170,004 B |
| `.agents/skills/canvas-design/canvas-fonts/IBMPlexSerif-Regular.ttf` | Font face for canvas-design / IBMPlexSerif Regular. | 160,380 B |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSans-Bold.ttf` | Font face for canvas-design / InstrumentSans Bold. | 68,084 B |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSans-BoldItalic.ttf` | Font face for canvas-design / InstrumentSans BoldItalic. | 70,004 B |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSans-Italic.ttf` | Font face for canvas-design / InstrumentSans Italic. | 69,900 B |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSans-OFL.txt:1` | Usage and redistribution terms for InstrumentSans OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSans-Regular.ttf` | Font face for canvas-design / InstrumentSans Regular. | 68,028 B |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSerif-Italic.ttf` | Font face for canvas-design / InstrumentSerif Italic. | 70,868 B |
| `.agents/skills/canvas-design/canvas-fonts/InstrumentSerif-Regular.ttf` | Font face for canvas-design / InstrumentSerif Regular. | 69,312 B |
| `.agents/skills/canvas-design/canvas-fonts/Italiana-OFL.txt:1` | Usage and redistribution terms for Italiana OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Italiana-Regular.ttf` | Font face for canvas-design / Italiana Regular. | 27,184 B |
| `.agents/skills/canvas-design/canvas-fonts/JetBrainsMono-Bold.ttf` | Font face for canvas-design / JetBrainsMono Bold. | 114,828 B |
| `.agents/skills/canvas-design/canvas-fonts/JetBrainsMono-OFL.txt:1` | Usage and redistribution terms for JetBrainsMono OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/JetBrainsMono-Regular.ttf` | Font face for canvas-design / JetBrainsMono Regular. | 114,904 B |
| `.agents/skills/canvas-design/canvas-fonts/Jura-Light.ttf` | Font face for canvas-design / Jura Light. | 154,308 B |
| `.agents/skills/canvas-design/canvas-fonts/Jura-Medium.ttf` | Font face for canvas-design / Jura Medium. | 154,488 B |
| `.agents/skills/canvas-design/canvas-fonts/Jura-OFL.txt:1` | Usage and redistribution terms for Jura OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/LibreBaskerville-OFL.txt:1` | Usage and redistribution terms for LibreBaskerville OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/LibreBaskerville-Regular.ttf` | Font face for canvas-design / LibreBaskerville Regular. | 147,584 B |
| `.agents/skills/canvas-design/canvas-fonts/Lora-Bold.ttf` | Font face for canvas-design / Lora Bold. | 133,828 B |
| `.agents/skills/canvas-design/canvas-fonts/Lora-BoldItalic.ttf` | Font face for canvas-design / Lora BoldItalic. | 140,332 B |
| `.agents/skills/canvas-design/canvas-fonts/Lora-Italic.ttf` | Font face for canvas-design / Lora Italic. | 139,328 B |
| `.agents/skills/canvas-design/canvas-fonts/Lora-OFL.txt:1` | Usage and redistribution terms for Lora OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Lora-Regular.ttf` | Font face for canvas-design / Lora Regular. | 133,888 B |
| `.agents/skills/canvas-design/canvas-fonts/NationalPark-Bold.ttf` | Font face for canvas-design / NationalPark Bold. | 79,208 B |
| `.agents/skills/canvas-design/canvas-fonts/NationalPark-OFL.txt:1` | Usage and redistribution terms for NationalPark OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/NationalPark-Regular.ttf` | Font face for canvas-design / NationalPark Regular. | 76,424 B |
| `.agents/skills/canvas-design/canvas-fonts/NothingYouCouldDo-OFL.txt:1` | Usage and redistribution terms for NothingYouCouldDo OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/NothingYouCouldDo-Regular.ttf` | Font face for canvas-design / NothingYouCouldDo Regular. | 32,020 B |
| `.agents/skills/canvas-design/canvas-fonts/Outfit-Bold.ttf` | Font face for canvas-design / Outfit Bold. | 55,392 B |
| `.agents/skills/canvas-design/canvas-fonts/Outfit-OFL.txt:1` | Usage and redistribution terms for Outfit OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Outfit-Regular.ttf` | Font face for canvas-design / Outfit Regular. | 54,912 B |
| `.agents/skills/canvas-design/canvas-fonts/PixelifySans-Medium.ttf` | Font face for canvas-design / PixelifySans Medium. | 51,072 B |
| `.agents/skills/canvas-design/canvas-fonts/PixelifySans-OFL.txt:1` | Usage and redistribution terms for PixelifySans OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/PoiretOne-OFL.txt:1` | Usage and redistribution terms for PoiretOne OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/PoiretOne-Regular.ttf` | Font face for canvas-design / PoiretOne Regular. | 45,244 B |
| `.agents/skills/canvas-design/canvas-fonts/RedHatMono-Bold.ttf` | Font face for canvas-design / RedHatMono Bold. | 34,420 B |
| `.agents/skills/canvas-design/canvas-fonts/RedHatMono-OFL.txt:1` | Usage and redistribution terms for RedHatMono OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/RedHatMono-Regular.ttf` | Font face for canvas-design / RedHatMono Regular. | 34,488 B |
| `.agents/skills/canvas-design/canvas-fonts/Silkscreen-OFL.txt:1` | Usage and redistribution terms for Silkscreen OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Silkscreen-Regular.ttf` | Font face for canvas-design / Silkscreen Regular. | 31,960 B |
| `.agents/skills/canvas-design/canvas-fonts/SmoochSans-Medium.ttf` | Font face for canvas-design / SmoochSans Medium. | 59,704 B |
| `.agents/skills/canvas-design/canvas-fonts/SmoochSans-OFL.txt:1` | Usage and redistribution terms for SmoochSans OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Tektur-Medium.ttf` | Font face for canvas-design / Tektur Medium. | 76,248 B |
| `.agents/skills/canvas-design/canvas-fonts/Tektur-OFL.txt:1` | Usage and redistribution terms for Tektur OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/Tektur-Regular.ttf` | Font face for canvas-design / Tektur Regular. | 75,604 B |
| `.agents/skills/canvas-design/canvas-fonts/WorkSans-Bold.ttf` | Font face for canvas-design / WorkSans Bold. | 191,304 B |
| `.agents/skills/canvas-design/canvas-fonts/WorkSans-BoldItalic.ttf` | Font face for canvas-design / WorkSans BoldItalic. | 175,772 B |
| `.agents/skills/canvas-design/canvas-fonts/WorkSans-Italic.ttf` | Font face for canvas-design / WorkSans Italic. | 174,280 B |
| `.agents/skills/canvas-design/canvas-fonts/WorkSans-OFL.txt:1` | Usage and redistribution terms for WorkSans OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/WorkSans-Regular.ttf` | Font face for canvas-design / WorkSans Regular. | 188,916 B |
| `.agents/skills/canvas-design/canvas-fonts/YoungSerif-OFL.txt:1` | Usage and redistribution terms for YoungSerif OFL. | 93 |
| `.agents/skills/canvas-design/canvas-fonts/YoungSerif-Regular.ttf` | Font face for canvas-design / YoungSerif Regular. | 105,136 B |
| `.agents/skills/chief-of-staff/SKILL.md:1` | chief-of-staff guide · Schedules | 68 |
| `.agents/skills/chief-of-staff/agents/openai.yaml:1` | chief-of-staff agent display metadata and defaults. | 5 |
| `.agents/skills/ci-cd-and-automation/SKILL.md:1` | ci-cd-and-automation guide · CI/CD and Automation | 390 |
| `.agents/skills/claude-api/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/claude-api/SKILL.md:1` | claude-api guide · Building LLM-Powered Applications with Claude | 616 |
| `.agents/skills/claude-api/csharp/claude-api/README.md:1` | claude-api guide · Claude API - C | 363 |
| `.agents/skills/claude-api/csharp/claude-api/batches.md:1` | claude-api guide · Message Batches - C | 14 |
| `.agents/skills/claude-api/csharp/claude-api/files-api.md:1` | claude-api guide · Files API - C | 25 |
| `.agents/skills/claude-api/csharp/claude-api/streaming.md:1` | claude-api guide · Streaming - C | 28 |
| `.agents/skills/claude-api/csharp/claude-api/tool-use.md:1` | claude-api guide · Tool Use - C | 178 |
| `.agents/skills/claude-api/curl/examples.md:1` | claude-api guide · Claude API - cURL / Raw HTTP | 257 |
| `.agents/skills/claude-api/curl/managed-agents.md:1` | claude-api guide · Managed Agents - cURL / Raw HTTP | 417 |
| `.agents/skills/claude-api/go/claude-api/README.md:1` | claude-api guide · Claude API - Go | 190 |
| `.agents/skills/claude-api/go/claude-api/files-api.md:1` | claude-api guide · Files API - Go | 23 |
| `.agents/skills/claude-api/go/claude-api/streaming.md:1` | claude-api guide · Streaming - Go | 43 |
| `.agents/skills/claude-api/go/claude-api/tool-use.md:1` | claude-api guide · Tool Use - Go | 234 |
| `.agents/skills/claude-api/go/managed-agents/README.md:1` | claude-api guide · Managed Agents - Go | 611 |
| `.agents/skills/claude-api/java/claude-api/README.md:1` | claude-api guide · Claude API - Java | 239 |
| `.agents/skills/claude-api/java/claude-api/files-api.md:1` | claude-api guide · Files API - Java | 27 |
| `.agents/skills/claude-api/java/claude-api/streaming.md:1` | claude-api guide · Streaming - Java | 24 |
| `.agents/skills/claude-api/java/claude-api/tool-use.md:1` | claude-api guide · Tool Use - Java | 242 |
| `.agents/skills/claude-api/java/managed-agents/README.md:1` | claude-api guide · Managed Agents - Java | 487 |
| `.agents/skills/claude-api/php/claude-api/README.md:1` | claude-api guide · Claude API - PHP | 175 |
| `.agents/skills/claude-api/php/claude-api/batches.md:1` | claude-api guide · Message Batches - PHP | 15 |
| `.agents/skills/claude-api/php/claude-api/files-api.md:1` | claude-api guide · Files API - PHP | 13 |
| `.agents/skills/claude-api/php/claude-api/streaming.md:1` | claude-api guide · Streaming - PHP | 27 |
| `.agents/skills/claude-api/php/claude-api/tool-use.md:1` | claude-api guide · Tool Use - PHP | 267 |
| `.agents/skills/claude-api/php/managed-agents/README.md:1` | claude-api guide · Managed Agents - PHP | 490 |
| `.agents/skills/claude-api/python/claude-api/README.md:1` | claude-api guide · Claude API - Python | 568 |
| `.agents/skills/claude-api/python/claude-api/batches.md:1` | claude-api guide · Message Batches API - Python | 200 |
| `.agents/skills/claude-api/python/claude-api/files-api.md:1` | claude-api guide · Files API - Python | 170 |
| `.agents/skills/claude-api/python/claude-api/sdk-upgrade.md:1` | claude-api guide · Upgrading the ′anthropic′ Python SDK: 0.x -&gt; 1.x | 286 |
| `.agents/skills/claude-api/python/claude-api/streaming.md:1` | claude-api guide · Streaming - Python | 255 |
| `.agents/skills/claude-api/python/claude-api/tool-use.md:1` | claude-api guide · Tool Use - Python | 643 |
| `.agents/skills/claude-api/python/managed-agents/README.md:1` | claude-api guide · Managed Agents - Python | 400 |
| `.agents/skills/claude-api/ruby/claude-api/README.md:1` | claude-api guide · Claude API - Ruby | 135 |
| `.agents/skills/claude-api/ruby/claude-api/streaming.md:1` | claude-api guide · Streaming - Ruby | 16 |
| `.agents/skills/claude-api/ruby/claude-api/tool-use.md:1` | claude-api guide · Tool Use - Ruby | 55 |
| `.agents/skills/claude-api/ruby/managed-agents/README.md:1` | claude-api guide · Managed Agents - Ruby | 425 |
| `.agents/skills/claude-api/shared/admin-api.md:1` | claude-api guide · Admin API (Organization Management) | 179 |
| `.agents/skills/claude-api/shared/agent-design.md:1` | claude-api guide · Agent Design Patterns | 101 |
| `.agents/skills/claude-api/shared/anthropic-cli.md:1` | claude-api guide · Anthropic CLI (′ant′) | 308 |
| `.agents/skills/claude-api/shared/claude-platform-on-aws.md:1` | claude-api guide · Claude Platform on AWS | 59 |
| `.agents/skills/claude-api/shared/cost-optimization.md:1` | claude-api guide · Cost Optimization - Cutting Spend per Completed Task | 245 |
| `.agents/skills/claude-api/shared/error-codes.md:1` | claude-api guide · HTTP Error Codes Reference | 277 |
| `.agents/skills/claude-api/shared/evals/build-eval.md:1` | claude-api guide · Building an Eval for a Claude-Powered Application | 233 |
| `.agents/skills/claude-api/shared/evals/cost-hillclimb.md:1` | claude-api guide · Cost-reduction search: how to structure it | 442 |
| `.agents/skills/claude-api/shared/evals/eval-audit.md:1` | claude-api guide · Eval health checklist | 204 |
| `.agents/skills/claude-api/shared/evals/eval-hillclimb.md:1` | claude-api guide · Hill-Climbing on an Eval | 338 |
| `.agents/skills/claude-api/shared/evals/report/SCHEMA.md:1` | claude-api guide · Hillclimb state schema (v2) | 339 |
| `.agents/skills/claude-api/shared/evals/report/build-report-lite.mjs:1` | claude-api script for build report lite · assertContained, resolveOutputRoot, writeNoFollow, mkdirNoFollow. | 488 |
| `.agents/skills/claude-api/shared/evals/report/runner-scaffold.mjs:1` | claude-api script for runner scaffold · and, assertInFlow, openNoFollow, writeFileNoFollow. | 602 |
| `.agents/skills/claude-api/shared/live-sources.md:1` | claude-api guide · Live Documentation Sources | 167 |
| `.agents/skills/claude-api/shared/managed-agents-api-reference.md:1` | claude-api guide · Managed Agents - Endpoint Reference | 462 |
| `.agents/skills/claude-api/shared/managed-agents-client-patterns.md:1` | claude-api guide · Managed Agents - Common Client Patterns | 220 |
| `.agents/skills/claude-api/shared/managed-agents-core.md:1` | claude-api guide · Managed Agents - Core Concepts | 375 |
| `.agents/skills/claude-api/shared/managed-agents-environments.md:1` | claude-api guide · Managed Agents - Environments & Resources | 239 |
| `.agents/skills/claude-api/shared/managed-agents-events.md:1` | claude-api guide · Managed Agents - Events & Steering | 291 |
| `.agents/skills/claude-api/shared/managed-agents-memory.md:1` | claude-api guide · Managed Agents - Memory Stores | 201 |
| `.agents/skills/claude-api/shared/managed-agents-multiagent.md:1` | claude-api guide · Managed Agents - Multiagent Sessions | 470 |
| `.agents/skills/claude-api/shared/managed-agents-onboarding-from-quickstart.md:1` | claude-api guide · Managed Agents - Onboarding From a Bundled Quickstart | 162 |
| `.agents/skills/claude-api/shared/managed-agents-onboarding-from-url.md:1` | claude-api guide · Managed Agents - Onboarding From a URL | 312 |
| `.agents/skills/claude-api/shared/managed-agents-onboarding.md:1` | claude-api guide · Managed Agents - Onboarding Flow | 86 |
| `.agents/skills/claude-api/shared/managed-agents-outcomes.md:1` | claude-api guide · Managed Agents - Outcomes | 110 |
| `.agents/skills/claude-api/shared/managed-agents-overview.md:1` | claude-api guide · Managed Agents - Overview | 80 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/bug-hunter.md:1` | claude-api guide · Bug hunter | 106 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/contract-tracker.md:1` | claude-api guide · Contract tracker | 44 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/data-analyst.md:1` | claude-api guide · Data analyst | 42 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/deep-researcher.md:1` | claude-api guide · Deep researcher | 50 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/explainer-video-maker.md:1` | claude-api guide · Explainer video maker | 100 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/field-monitor.md:1` | claude-api guide · Field monitor | 66 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/incident-commander.md:1` | claude-api guide · Incident commander | 55 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/performance-tuner.md:1` | claude-api guide · Performance tuner | 182 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/sprint-retro-facilitator.md:1` | claude-api guide · Sprint retro facilitator | 73 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/structured-extractor.md:1` | claude-api guide · Structured extractor | 35 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/support-agent.md:1` | claude-api guide · Support agent | 45 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/support-to-eng-escalator.md:1` | claude-api guide · Support-to-eng escalator | 52 |
| `.agents/skills/claude-api/shared/managed-agents-quickstarts/watchlist-scanner.md:1` | claude-api guide · Watchlist scanner | 96 |
| `.agents/skills/claude-api/shared/managed-agents-scheduled-deployments.md:1` | claude-api guide · Managed Agents - Scheduled Deployments | 156 |
| `.agents/skills/claude-api/shared/managed-agents-self-hosted-sandboxes.md:1` | claude-api guide · Managed Agents - Self-Hosted Sandboxes | 282 |
| `.agents/skills/claude-api/shared/managed-agents-tools.md:1` | claude-api guide · Managed Agents - Tools & Skills | 506 |
| `.agents/skills/claude-api/shared/managed-agents-webhooks.md:1` | claude-api guide · Managed Agents - Webhooks | 143 |
| `.agents/skills/claude-api/shared/model-migration.md:1` | claude-api guide · Model Migration Guide | 2420 |
| `.agents/skills/claude-api/shared/models.md:1` | claude-api guide · Claude Model Catalog | 153 |
| `.agents/skills/claude-api/shared/platform-availability.md:1` | claude-api guide · Platform Availability | 54 |
| `.agents/skills/claude-api/shared/preserved-thinking-migration.md:1` | claude-api guide · Preserved Thinking - Keeping Earlier Reasoning Valid Across a Conversation | 249 |
| `.agents/skills/claude-api/shared/preserved-thinking-migration/causes.md:1` | claude-api guide · Preserved Thinking - Causes, Fixes, and the Keep List | 98 |
| `.agents/skills/claude-api/shared/preserved-thinking-migration/drop_block_probe.py:1` | drop_block_probe.py -- replay a captured conversation against the Messages API with the | 1066 |
| `.agents/skills/claude-api/shared/preserved-thinking-migration/prefix_diff.py:1` | prefix_diff.py -- find what changed between two consecutive Messages API requests | 1532 |
| `.agents/skills/claude-api/shared/prompt-audit.md:1` | claude-api guide · Prompt Audit - Finding and Removing Dated Prompting Patterns | 237 |
| `.agents/skills/claude-api/shared/prompt-caching.md:1` | claude-api guide · Prompt Caching - Design & Optimization | 297 |
| `.agents/skills/claude-api/shared/token-counting.md:1` | claude-api guide · Token Counting | 56 |
| `.agents/skills/claude-api/shared/tool-use-concepts.md:1` | claude-api guide · Tool Use Concepts | 577 |
| `.agents/skills/claude-api/typescript/claude-api/README.md:1` | claude-api guide · Claude API - TypeScript | 407 |
| `.agents/skills/claude-api/typescript/claude-api/batches.md:1` | claude-api guide · Message Batches API - TypeScript | 106 |
| `.agents/skills/claude-api/typescript/claude-api/files-api.md:1` | claude-api guide · Files API - TypeScript | 98 |
| `.agents/skills/claude-api/typescript/claude-api/streaming.md:1` | claude-api guide · Streaming - TypeScript | 221 |
| `.agents/skills/claude-api/typescript/claude-api/tool-use.md:1` | claude-api guide · Tool Use - TypeScript | 665 |
| `.agents/skills/claude-api/typescript/managed-agents/README.md:1` | claude-api guide · Managed Agents - TypeScript | 436 |
| `.agents/skills/claude-handoff/SKILL.md:1` | claude-handoff reference · SKILL (claude-handoff). | 18 |
| `.agents/skills/claude-handoff/agents/openai.yaml:1` | claude-handoff agent display metadata and defaults. | 5 |
| `.agents/skills/code-review-and-quality/SKILL.md:1` | code-review-and-quality guide · Code Review and Quality | 398 |
| `.agents/skills/code-review/SKILL.md:1` | code-review guide · Process | 89 |
| `.agents/skills/code-review/agents/openai.yaml:1` | code-review agent display metadata and defaults. | 3 |
| `.agents/skills/code-simplification/SKILL.md:1` | code-simplification guide · Code Simplification | 331 |
| `.agents/skills/codebase-design/DEEPENING.md:1` | codebase-design guide · Deepening | 37 |
| `.agents/skills/codebase-design/DESIGN-IT-TWICE.md:1` | codebase-design guide · Design It Twice | 44 |
| `.agents/skills/codebase-design/SKILL.md:1` | codebase-design guide · Codebase Design | 114 |
| `.agents/skills/codebase-design/agents/openai.yaml:1` | codebase-design agent display metadata and defaults. | 3 |
| `.agents/skills/constraint-driven-development/SKILL.md:1` | constraint-driven-development guide · Constraint-Driven Development | 311 |
| `.agents/skills/constraint-driven-development/references/floor-guard.md:1` | constraint-driven-development guide · Floor guard: reference implementation | 182 |
| `.agents/skills/context-engineering/SKILL.md:1` | context-engineering guide · Context Engineering | 353 |
| `.agents/skills/debugging-and-error-recovery/SKILL.md:1` | debugging-and-error-recovery guide · Debugging and Error Recovery | 300 |
| `.agents/skills/deprecation-and-migration/SKILL.md:1` | deprecation-and-migration guide · Deprecation and Migration | 247 |
| `.agents/skills/diagnosing-bugs/SKILL.md:1` | diagnosing-bugs guide · Diagnosing Bugs | 138 |
| `.agents/skills/diagnosing-bugs/agents/openai.yaml:1` | diagnosing-bugs agent display metadata and defaults. | 3 |
| `.agents/skills/diagnosing-bugs/scripts/hitl-loop.template.sh:1` | diagnosing-bugs script for hitl loop.template. | 44 |
| `.agents/skills/diagnosing-superpowers/SKILL.md:1` | diagnosing-superpowers guide · Diagnosing Superpowers | 120 |
| `.agents/skills/diagnosing-superpowers/prompts/analyst-common.md:1` | diagnosing-superpowers guide · &lt;Dimension&gt; findings | 38 |
| `.agents/skills/diagnosing-superpowers/prompts/cost-and-time.md:1` | diagnosing-superpowers reference · cost and time (prompts). | 28 |
| `.agents/skills/diagnosing-superpowers/prompts/plan-adherence.md:1` | diagnosing-superpowers reference · plan adherence (prompts). | 29 |
| `.agents/skills/diagnosing-superpowers/prompts/quality-evidence.md:1` | diagnosing-superpowers reference · quality evidence (prompts). | 26 |
| `.agents/skills/diagnosing-superpowers/prompts/repeated-work.md:1` | diagnosing-superpowers reference · repeated work (prompts). | 30 |
| `.agents/skills/diagnosing-superpowers/prompts/request-conflicts.md:1` | diagnosing-superpowers reference · request conflicts (prompts). | 20 |
| `.agents/skills/diagnosing-superpowers/prompts/scrub-audit.md:1` | diagnosing-superpowers reference · scrub audit (prompts). | 33 |
| `.agents/skills/diagnosing-superpowers/prompts/scrub.md:1` | diagnosing-superpowers reference · scrub (prompts). | 29 |
| `.agents/skills/diagnosing-superpowers/prompts/similar-session.md:1` | diagnosing-superpowers reference · similar session (prompts). | 38 |
| `.agents/skills/diagnosing-superpowers/prompts/skill-timeline.md:1` | diagnosing-superpowers reference · skill timeline (prompts). | 30 |
| `.agents/skills/diagnosing-superpowers/prompts/stumbles.md:1` | diagnosing-superpowers reference · stumbles (prompts). | 28 |
| `.agents/skills/diagnosing-superpowers/references/context-safety.md:1` | diagnosing-superpowers guide · Context safety for session transcripts | 22 |
| `.agents/skills/diagnosing-superpowers/references/github-issues.md:1` | diagnosing-superpowers guide · GitHub issues | 47 |
| `.agents/skills/diagnosing-superpowers/references/redaction-policy.md:1` | diagnosing-superpowers guide · Redaction policy | 34 |
| `.agents/skills/diagnosing-superpowers/references/session-discovery.md:1` | diagnosing-superpowers guide · Discover the session history | 31 |
| `.agents/skills/diagnosing-superpowers/templates/bundle-README.md:1` | diagnosing-superpowers guide · Superpowers session diagnosis bundle | 77 |
| `.agents/skills/diagnosing-superpowers/templates/case.md:1` | diagnosing-superpowers guide · Case: &lt;session-id&gt; | 64 |
| `.agents/skills/diagnosing-superpowers/templates/issue.md:1` | diagnosing-superpowers guide · Environment (required) | 51 |
| `.agents/skills/diagnosing-superpowers/templates/report.md:1` | diagnosing-superpowers guide · Session diagnosis: &lt;session-id&gt; | 82 |
| `.agents/skills/discernment-nudge/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/discernment-nudge/SKILL.md:1` | discernment-nudge guide · Discernment nudge | 209 |
| `.agents/skills/dispatching-parallel-agents/SKILL.md:1` | dispatching-parallel-agents guide · Dispatching Parallel Agents | 167 |
| `.agents/skills/doc-coauthoring/SKILL.md:1` | doc-coauthoring guide · Doc Co-Authoring Workflow | 375 |
| `.agents/skills/documentation-and-adrs/SKILL.md:1` | documentation-and-adrs guide · Documentation and ADRs | 297 |
| `.agents/skills/docx/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 30 |
| `.agents/skills/docx/SKILL.md:1` | docx guide · DOCX creation, editing, and analysis | 91 |
| `.agents/skills/docx/scripts/__init__.py:1` | docx script for init . | 1 |
| `.agents/skills/docx/scripts/accept_changes.py:1` | Accept all tracked changes in a DOCX file using LibreOffice. | 135 |
| `.agents/skills/docx/scripts/comment.py:1` | Add comments to a DOCX document. | 368 |
| `.agents/skills/docx/scripts/merge_runs.py:1` | Merge adjacent identically-formatted runs in a DOCX. | 310 |
| `.agents/skills/docx/scripts/office/helpers/__init__.py:1` | docx utility implementing opc_target, rels_source_part, part_text, rendered_text, safe_extract. | 111 |
| `.agents/skills/docx/scripts/office/helpers/pptx_chart.py:1` | Find chart XML that PowerPoint refuses but the schema accepts. | 170 |
| `.agents/skills/docx/scripts/office/helpers/pptx_slide.py:1` | Pick the slide-XML schema errors PowerPoint refuses the file over. | 60 |
| `.agents/skills/docx/scripts/office/helpers/pptx_theme.py:1` | Find masters sharing a theme part in the way PowerPoint refuses to open. | 114 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-chart.xsd:1` | XML schema for dml chart in ISO-IEC29500-4_2016. | 1499 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-chartDrawing.xsd:1` | XML schema for dml chartDrawing in ISO-IEC29500-4_2016. | 146 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-diagram.xsd:1` | XML schema for dml diagram in ISO-IEC29500-4_2016. | 1085 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-lockedCanvas.xsd:1` | XML schema for dml lockedCanvas in ISO-IEC29500-4_2016. | 11 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-main.xsd:1` | XML schema for dml main in ISO-IEC29500-4_2016. | 3081 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-picture.xsd:1` | XML schema for dml picture in ISO-IEC29500-4_2016. | 23 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-spreadsheetDrawing.xsd:1` | XML schema for dml spreadsheetDrawing in ISO-IEC29500-4_2016. | 185 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-wordprocessingDrawing.xsd:1` | XML schema for dml wordprocessingDrawing in ISO-IEC29500-4_2016. | 287 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/pml.xsd:1` | XML schema for pml in ISO-IEC29500-4_2016. | 1676 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-additionalCharacteristics.xsd:1` | XML schema for shared additionalCharacteristics in ISO-IEC29500-4_2016. | 28 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-bibliography.xsd:1` | XML schema for shared bibliography in ISO-IEC29500-4_2016. | 144 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-commonSimpleTypes.xsd:1` | XML schema for shared commonSimpleTypes in ISO-IEC29500-4_2016. | 174 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlDataProperties.xsd:1` | XML schema for shared customXmlDataProperties in ISO-IEC29500-4_2016. | 25 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlSchemaProperties.xsd:1` | XML schema for shared customXmlSchemaProperties in ISO-IEC29500-4_2016. | 18 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesCustom.xsd:1` | XML schema for shared documentPropertiesCustom in ISO-IEC29500-4_2016. | 59 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesExtended.xsd:1` | XML schema for shared documentPropertiesExtended in ISO-IEC29500-4_2016. | 56 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesVariantTypes.xsd:1` | XML schema for shared documentPropertiesVariantTypes in ISO-IEC29500-4_2016. | 195 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-math.xsd:1` | XML schema for shared math in ISO-IEC29500-4_2016. | 582 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-relationshipReference.xsd:1` | XML schema for shared relationshipReference in ISO-IEC29500-4_2016. | 25 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/sml.xsd:1` | XML schema for sml in ISO-IEC29500-4_2016. | 4439 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-main.xsd:1` | XML schema for vml main in ISO-IEC29500-4_2016. | 570 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-officeDrawing.xsd:1` | XML schema for vml officeDrawing in ISO-IEC29500-4_2016. | 509 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-presentationDrawing.xsd:1` | XML schema for vml presentationDrawing in ISO-IEC29500-4_2016. | 12 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-spreadsheetDrawing.xsd:1` | XML schema for vml spreadsheetDrawing in ISO-IEC29500-4_2016. | 108 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-wordprocessingDrawing.xsd:1` | XML schema for vml wordprocessingDrawing in ISO-IEC29500-4_2016. | 96 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/wml.xsd:1` | XML schema for wml in ISO-IEC29500-4_2016. | 3646 |
| `.agents/skills/docx/scripts/office/schemas/ISO-IEC29500-4_2016/xml.xsd:1` | XML schema for xml in ISO-IEC29500-4_2016. | 116 |
| `.agents/skills/docx/scripts/office/schemas/ecma/fouth-edition/opc-contentTypes.xsd:1` | XML schema for opc contentTypes in fouth-edition. | 42 |
| `.agents/skills/docx/scripts/office/schemas/ecma/fouth-edition/opc-coreProperties.xsd:1` | XML schema for opc coreProperties in fouth-edition. | 50 |
| `.agents/skills/docx/scripts/office/schemas/ecma/fouth-edition/opc-digSig.xsd:1` | XML schema for opc digSig in fouth-edition. | 49 |
| `.agents/skills/docx/scripts/office/schemas/ecma/fouth-edition/opc-relationships.xsd:1` | XML schema for opc relationships in fouth-edition. | 33 |
| `.agents/skills/docx/scripts/office/schemas/mce/mc.xsd:1` | XML schema for mc in mce. | 75 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-2010.xsd:1` | XML schema for wml 2010 in microsoft. | 560 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-2012.xsd:1` | XML schema for wml 2012 in microsoft. | 67 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-2018.xsd:1` | XML schema for wml 2018 in microsoft. | 14 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-cex-2018.xsd:1` | XML schema for wml cex 2018 in microsoft. | 20 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-cid-2016.xsd:1` | XML schema for wml cid 2016 in microsoft. | 13 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-sdtdatahash-2020.xsd:1` | XML schema for wml sdtdatahash 2020 in microsoft. | 4 |
| `.agents/skills/docx/scripts/office/schemas/microsoft/wml-symex-2015.xsd:1` | XML schema for wml symex 2015 in microsoft. | 8 |
| `.agents/skills/docx/scripts/office/soffice.py:1` | Helper for running LibreOffice (soffice) in environments where AF_UNIX | 192 |
| `.agents/skills/docx/scripts/office/validate.py:1` | Command line tool to validate Office document XML files against XSD schemas and tracked changes. | 173 |
| `.agents/skills/docx/scripts/office/validators/__init__.py:1` | Validation modules for Word document processing. | 15 |
| `.agents/skills/docx/scripts/office/validators/base.py:1` | Base validator with common validation logic for document files. | 875 |
| `.agents/skills/docx/scripts/office/validators/docx.py:1` | Validator for Word document XML files against XSD schemas. | 466 |
| `.agents/skills/docx/scripts/office/validators/pptx.py:1` | Validator for PowerPoint presentation XML files against XSD schemas. | 441 |
| `.agents/skills/docx/scripts/office/validators/redlining.py:1` | Validator for tracked changes in Word documents. | 299 |
| `.agents/skills/docx/scripts/templates/comments.xml:1` | docx templates supporting .xml file for comments. | 3 |
| `.agents/skills/docx/scripts/templates/commentsExtended.xml:1` | docx templates supporting .xml file for commentsExtended. | 3 |
| `.agents/skills/docx/scripts/templates/commentsExtensible.xml:1` | docx templates supporting .xml file for commentsExtensible. | 3 |
| `.agents/skills/docx/scripts/templates/commentsIds.xml:1` | docx templates supporting .xml file for commentsIds. | 3 |
| `.agents/skills/docx/scripts/templates/people.xml:1` | docx templates supporting .xml file for people. | 3 |
| `.agents/skills/domain-modeling/ADR-FORMAT.md:1` | domain-modeling guide · ADR Format | 47 |
| `.agents/skills/domain-modeling/GLOSSARY-FORMAT.md:1` | domain-modeling guide · GLOSSARY.md Format | 60 |
| `.agents/skills/domain-modeling/SKILL.md:1` | domain-modeling guide · Domain Modeling | 74 |
| `.agents/skills/domain-modeling/agents/openai.yaml:1` | domain-modeling agent display metadata and defaults. | 3 |
| `.agents/skills/doubt-driven-development/SKILL.md:1` | doubt-driven-development guide · Doubt-Driven Development | 243 |
| `.agents/skills/executing-plans/SKILL.md:1` | executing-plans guide · Executing Plans | 373 |
| `.agents/skills/executing-plans/scripts/task-done:1` | executing-plans scripts supporting text file for task done. | 52 |
| `.agents/skills/executing-plans/scripts/task-start:1` | executing-plans scripts supporting text file for task start. | 28 |
| `.agents/skills/finishing-a-development-branch/SKILL.md:1` | finishing-a-development-branch guide · Finishing a Development Branch | 225 |
| `.agents/skills/frontend-ui-engineering/SKILL.md:1` | frontend-ui-engineering guide · Frontend UI Engineering | 340 |

</details>

<details><summary>Local agent library · g–p · 257 files</summary>

| Path | Tooling responsibility | Lines or bytes |
|---|---|---|
| `.agents/references/observability-checklist.md:1` | observability-checklist.md guide · Observability Checklist | 92 |
| `.agents/references/orchestration-patterns.md:1` | orchestration-patterns.md guide · Orchestration Patterns | 370 |
| `.agents/references/performance-checklist.md:1` | performance-checklist.md guide · Performance Checklist | 238 |
| `.agents/rules/graphify.md:1` | graphify.md guide · graphify | 14 |
| `.agents/skills/git-guardrails-claude-code/SKILL.md:1` | git-guardrails-claude-code guide · Setup Git Guardrails | 95 |
| `.agents/skills/git-guardrails-claude-code/agents/openai.yaml:1` | git-guardrails-claude-code agent display metadata and defaults. | 3 |
| `.agents/skills/git-guardrails-claude-code/scripts/block-dangerous-git.sh:1` | git-guardrails-claude-code script for block dangerous git. | 25 |
| `.agents/skills/git-workflow-and-versioning/SKILL.md:1` | git-workflow-and-versioning guide · Git Workflow and Versioning | 355 |
| `.agents/skills/graphify/SKILL.md:1` | graphify guide · /graphify | 742 |
| `.agents/skills/graphify/references/add-watch.md:1` | graphify guide · graphify reference: add a URL and watch a folder | 56 |
| `.agents/skills/graphify/references/exports.md:1` | graphify guide · graphify reference: extra exports and benchmark | 91 |
| `.agents/skills/graphify/references/extraction-spec.md:1` | graphify guide · graphify reference: extraction subagent prompt | 70 |
| `.agents/skills/graphify/references/github-and-merge.md:1` | graphify guide · graphify reference: GitHub clone and cross-repo merge | 46 |
| `.agents/skills/graphify/references/hooks.md:1` | graphify guide · graphify reference: commit hook and native AGENTS.md integration | 33 |
| `.agents/skills/graphify/references/query.md:1` | graphify guide · graphify reference: query, path, explain | 317 |
| `.agents/skills/graphify/references/transcribe.md:1` | graphify guide · graphify reference: transcribe video and audio | 52 |
| `.agents/skills/graphify/references/update.md:1` | graphify guide · graphify reference: incremental update and cluster-only | 221 |
| `.agents/skills/gravitas/PROMPT-TEMPLATE.md:1` | gravitas guide · GRAVITAS Prompt Template | 259 |
| `.agents/skills/gravitas/SESSION_FAILURES.md:1` | gravitas guide · Session Failures | 7 |
| `.agents/skills/gravitas/SKILL.md:1` | gravitas guide · GRAVITAS -- Engineering Reliability Runtime | 184 |
| `.agents/skills/gravitas/agents/coordinator.md:1` | gravitas guide · Archived v3 Coordinator Role | 8 |
| `.agents/skills/gravitas/agents/explore.md:1` | gravitas guide · Agent: Explore | 158 |
| `.agents/skills/gravitas/agents/general.md:1` | gravitas guide · Agent: General | 195 |
| `.agents/skills/gravitas/agents/plan.md:1` | gravitas guide · Agent: Plan | 273 |
| `.agents/skills/gravitas/agents/verify.md:1` | gravitas guide · Agent: Verify | 208 |
| `.agents/skills/gravitas/references/delegation.md:1` | gravitas guide · Gravitas -- Delegation Reference | 74 |
| `.agents/skills/gravitas/references/model-routing.md:1` | gravitas guide · Gravitas -- Model Routing Reference | 70 |
| `.agents/skills/gravitas/references/reasoning.md:1` | gravitas guide · Gravitas -- Adaptive Reasoning Reference | 59 |
| `.agents/skills/gravitas/references/reconnaissance.md:1` | gravitas guide · Gravitas -- Reconnaissance Reference | 51 |
| `.agents/skills/gravitas/references/recovery.md:1` | gravitas guide · Gravitas -- Interruption Recovery Reference | 63 |
| `.agents/skills/gravitas/references/task-contract.md:1` | gravitas guide · Gravitas -- Task Contract Reference | 75 |
| `.agents/skills/gravitas/references/verification.md:1` | gravitas guide · Gravitas -- Verification Reference | 136 |
| `.agents/skills/gravitas/resources/adversarial-critique.md:1` | gravitas guide · Adversarial Critique Protocol | 198 |
| `.agents/skills/gravitas/resources/anti-rationalization.md:1` | gravitas guide · Anti-Rationalization Defense | 314 |
| `.agents/skills/gravitas/resources/context-management.md:1` | gravitas guide · Context Management | 208 |
| `.agents/skills/gravitas/resources/gemini-native.md:1` | gravitas guide · Model-Native Optimization Notes (Gemini tuned) | 260 |
| `.agents/skills/gravitas/resources/memory-protocol.md:1` | gravitas guide · Memory Protocol | 219 |
| `.agents/skills/gravitas/resources/persona-protocol.md:1` | gravitas guide · Persona Protocol | 216 |
| `.agents/skills/gravitas/resources/subagent-patterns.md:1` | gravitas guide · Subagent Patterns | 214 |
| `.agents/skills/gravitas/resources/tool-orchestration.md:1` | gravitas guide · Tool Orchestration | 246 |
| `.agents/skills/gravitas/resources/verification-engine.md:1` | gravitas guide · Verification Engine | 268 |
| `.agents/skills/gravitas/scripts/detect_project.py:1` | Gravitas project detector. | 109 |
| `.agents/skills/gravitas/scripts/doctor.py:1` | Report portable GRAVITAS Core and known Native plugin discovery state. | 58 |
| `.agents/skills/gravitas/scripts/run-checks.sh:1` | gravitas script for run checks. | 181 |
| `.agents/skills/gravitas/scripts/verify.py:1` | Gravitas verification runner. | 127 |
| `.agents/skills/gravitas/scripts/verify.sh:1` | gravitas script for verify. | 308 |
| `.agents/skills/grill-me/SKILL.md:1` | grill-me reference · SKILL (grill-me). | 7 |
| `.agents/skills/grill-me/agents/openai.yaml:1` | grill-me agent display metadata and defaults. | 5 |
| `.agents/skills/grill-with-docs/SKILL.md:1` | grill-with-docs reference · SKILL (grill-with-docs). | 7 |
| `.agents/skills/grill-with-docs/agents/openai.yaml:1` | grill-with-docs agent display metadata and defaults. | 5 |
| `.agents/skills/grilling/SKILL.md:1` | grilling reference · SKILL (grilling). | 30 |
| `.agents/skills/grilling/agents/openai.yaml:1` | grilling agent display metadata and defaults. | 3 |
| `.agents/skills/handoff/SKILL.md:1` | handoff reference · SKILL (handoff). | 16 |
| `.agents/skills/handoff/agents/openai.yaml:1` | handoff agent display metadata and defaults. | 5 |
| `.agents/skills/idea-refine/SKILL.md:1` | idea-refine guide · Idea Refine | 193 |
| `.agents/skills/idea-refine/examples.md:1` | idea-refine guide · Ideation Session Examples | 238 |
| `.agents/skills/idea-refine/frameworks.md:1` | idea-refine guide · Ideation Frameworks Reference | 99 |
| `.agents/skills/idea-refine/refinement-criteria.md:1` | idea-refine guide · Refinement & Evaluation Criteria | 113 |
| `.agents/skills/idea-refine/scripts/idea-refine.sh:1` | idea-refine script for idea refine. | 15 |
| `.agents/skills/img2threejs/SKILL.md:1` | img2threejs guide · img2threejs — Image to procedural Three.js | 447 |
| `.agents/skills/img2threejs/skills/generic-extract-skill.md:1` | img2threejs reference · generic extract skill (skills). | 14 |
| `.agents/skills/impeccable/SKILL.md:1` | impeccable guide · Setup | 86 |
| `.agents/skills/impeccable/agents/impeccable_asset_producer.toml:1` | impeccable agents data or configuration for impeccable asset producer. | 47 |
| `.agents/skills/impeccable/agents/impeccable_documenter.toml:1` | impeccable agents data or configuration for impeccable documenter. | 27 |
| `.agents/skills/impeccable/agents/impeccable_finish_reviewer.toml:1` | impeccable agents data or configuration for impeccable finish reviewer. | 41 |
| `.agents/skills/impeccable/agents/impeccable_manual_edit_applier.toml:1` | impeccable agents data or configuration for impeccable manual edit applier. | 95 |
| `.agents/skills/impeccable/agents/openai.yaml:1` | impeccable agent display metadata and defaults. | 4 |
| `.agents/skills/impeccable/reference/adapt.md:1` | impeccable guide · Assess Adaptation Challenge | 318 |
| `.agents/skills/impeccable/reference/adapt.native.md:1` | impeccable guide · Assess Adaptation Challenge | 58 |
| `.agents/skills/impeccable/reference/android.md:1` | impeccable guide · Android platform | 46 |
| `.agents/skills/impeccable/reference/animate.md:1` | impeccable guide · Visitor mode | 89 |
| `.agents/skills/impeccable/reference/audit.md:1` | impeccable guide · Diagnostic Scan | 139 |
| `.agents/skills/impeccable/reference/audit.native.md:1` | impeccable guide · Diagnostic Scan | 139 |
| `.agents/skills/impeccable/reference/bolder.md:1` | impeccable guide · Scope is sovereign | 33 |
| `.agents/skills/impeccable/reference/clarify.md:1` | impeccable guide · Audit the language | 94 |
| `.agents/skills/impeccable/reference/colorize.md:1` | impeccable guide · Visitor mode | 86 |
| `.agents/skills/impeccable/reference/component-review.md:1` | impeccable guide · Plan and asset review | 63 |
| `.agents/skills/impeccable/reference/craft-floor.md:1` | impeccable guide · Craft floor | 50 |
| `.agents/skills/impeccable/reference/craft.md:1` | impeccable guide · Craft (deprecated alias) | 5 |
| `.agents/skills/impeccable/reference/critique.md:1` | impeccable guide · Reference Material | 841 |
| `.agents/skills/impeccable/reference/degraded/asset-producer.md:1` | impeccable guide · Impeccable Asset Producer | 44 |
| `.agents/skills/impeccable/reference/degraded/documenter.md:1` | impeccable guide · Impeccable Documenter | 24 |
| `.agents/skills/impeccable/reference/degraded/finish-reviewer.md:1` | impeccable guide · Impeccable Finish Reviewer | 38 |
| `.agents/skills/impeccable/reference/degraded/manual-edit-applier.md:1` | impeccable guide · Impeccable Manual Edit Applier | 92 |
| `.agents/skills/impeccable/reference/delight.md:1` | impeccable guide · Visitor mode | 70 |
| `.agents/skills/impeccable/reference/distill.md:1` | impeccable guide · Assess Current State | 111 |
| `.agents/skills/impeccable/reference/doctor.md:1` | impeccable guide · What this owns, and what it does not | 54 |
| `.agents/skills/impeccable/reference/document.md:1` | impeccable guide · The frontmatter: token schema | 416 |
| `.agents/skills/impeccable/reference/extract.md:1` | impeccable guide · Extract Flow | 69 |
| `.agents/skills/impeccable/reference/generate.md:1` | impeccable guide · Step 1: Parse the request | 101 |
| `.agents/skills/impeccable/reference/harden.md:1` | impeccable guide · Assess Hardening Needs | 343 |
| `.agents/skills/impeccable/reference/hooks.md:1` | impeccable guide · $impeccable hooks | 113 |
| `.agents/skills/impeccable/reference/init.md:1` | impeccable guide · Init flow | 131 |
| `.agents/skills/impeccable/reference/ios.md:1` | impeccable guide · iOS platform | 51 |
| `.agents/skills/impeccable/reference/layout.md:1` | impeccable guide · Visitor mode | 84 |
| `.agents/skills/impeccable/reference/live-setup.md:1` | impeccable guide · Write the config | 104 |
| `.agents/skills/impeccable/reference/live.md:1` | impeccable guide · Prerequisites | 327 |
| `.agents/skills/impeccable/reference/mode-operate.md:1` | impeccable guide · Operate | 21 |
| `.agents/skills/impeccable/reference/mode-persuade.md:1` | impeccable guide · Persuade and Experience | 19 |
| `.agents/skills/impeccable/reference/mode-read.md:1` | impeccable guide · Read | 21 |
| `.agents/skills/impeccable/reference/new-work.md:1` | impeccable guide · New visual work | 152 |
| `.agents/skills/impeccable/reference/onboard.md:1` | impeccable guide · Assess Onboarding Needs | 234 |
| `.agents/skills/impeccable/reference/operate.md:1` | impeccable guide · Operate mode depth (and Read notes) | 61 |
| `.agents/skills/impeccable/reference/optimize.md:1` | impeccable guide · Assess Performance Issues | 258 |
| `.agents/skills/impeccable/reference/overdrive.md:1` | impeccable guide · Assess What "Extraordinary" Means Here | 127 |
| `.agents/skills/impeccable/reference/polish.md:1` | impeccable guide · 1. Establish the system | 105 |
| `.agents/skills/impeccable/reference/quieter.md:1` | impeccable guide · Visitor mode | 99 |
| `.agents/skills/impeccable/reference/region-map.md:1` | impeccable guide · Region map | 26 |
| `.agents/skills/impeccable/reference/routing.md:1` | impeccable guide · Command guidance | 24 |
| `.agents/skills/impeccable/reference/shape.md:1` | impeccable guide · Shape | 59 |
| `.agents/skills/impeccable/reference/typeset.md:1` | impeccable guide · Visitor mode | 90 |
| `.agents/skills/impeccable/reference/visualize.md:1` | impeccable guide · Visualize: Direction Comps & Asset Production | 47 |
| `.agents/skills/impeccable/scripts/VERSION:1` | impeccable scripts supporting text file for VERSION. | 1 |
| `.agents/skills/impeccable/scripts/command-metadata.json:1` | impeccable scripts data or configuration for command metadata. | 98 |
| `.agents/skills/impeccable/scripts/data/font-index-failures.json:1` | impeccable data data or configuration for font index failures. | 121 |
| `.agents/skills/impeccable/scripts/data/font-index.json:1` | impeccable data data or configuration for font index. | 1 |
| `.agents/skills/impeccable/scripts/impeccable:1` | impeccable scripts supporting text file for impeccable. | 212 |
| `.agents/skills/impeccable/scripts/impeccable.cmd:1` | impeccable script for impeccable. | 239 |
| `.agents/skills/impeccable/scripts/live-browser-dom.js:1` | impeccable script for live browser dom · createLiveBrowserDomHelpers, own, pickable, desc. | 320 |
| `.agents/skills/impeccable/scripts/live-browser-ignores.js:1` | impeccable script for live browser ignores · normalizeIgnoreRule, normalizeIgnoreValue, globToRegex, pageCandidates. | 242 |
| `.agents/skills/impeccable/scripts/live-browser-session.js:1` | impeccable script for live browser session · randomUUID, randomId8, createLiveBrowserSessionState, safeRead. | 180 |
| `.agents/skills/impeccable/scripts/live-browser.js:1` | impeccable script for live browser · shouldAdvancePhase, writeScrollY, readScrollY, clearScrollY. | 13557 |
| `.agents/skills/impeccable/scripts/modern-screenshot.umd.js:1` | impeccable script for modern screenshot.umd · v, q, P, W. | 14 |
| `.agents/skills/implement-spec/SKILL.md:1` | implement-spec guide · Steps | 40 |
| `.agents/skills/implement-spec/agents/openai.yaml:1` | implement-spec agent display metadata and defaults. | 5 |
| `.agents/skills/implement/SKILL.md:1` | implement reference · SKILL (implement). | 17 |
| `.agents/skills/implement/agents/openai.yaml:1` | implement agent display metadata and defaults. | 5 |
| `.agents/skills/improve-codebase-architecture/HTML-REPORT.md:1` | improve-codebase-architecture guide · HTML Report Format | 123 |
| `.agents/skills/improve-codebase-architecture/SKILL.md:1` | improve-codebase-architecture guide · Improve Codebase Architecture | 71 |
| `.agents/skills/improve-codebase-architecture/agents/openai.yaml:1` | improve-codebase-architecture agent display metadata and defaults. | 5 |
| `.agents/skills/incremental-implementation/SKILL.md:1` | incremental-implementation guide · Incremental Implementation | 249 |
| `.agents/skills/internal-comms/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/internal-comms/SKILL.md:1` | internal-comms guide · When to use this skill | 32 |
| `.agents/skills/internal-comms/examples/3p-updates.md:1` | internal-comms guide · Instructions | 47 |
| `.agents/skills/internal-comms/examples/company-newsletter.md:1` | internal-comms guide · Instructions | 65 |
| `.agents/skills/internal-comms/examples/faq-answers.md:1` | internal-comms guide · Instructions | 30 |
| `.agents/skills/internal-comms/examples/general-comms.md:1` | internal-comms reference · general comms (examples). | 16 |
| `.agents/skills/interview-me/SKILL.md:1` | interview-me guide · Interview Me | 235 |
| `.agents/skills/karpathy-guidelines/SKILL.md:1` | karpathy-guidelines guide · Karpathy Guidelines | 67 |
| `.agents/skills/levelup-study-adaptive-coach/SKILL.md:1` | levelup-study-adaptive-coach guide · LevelUp Study Adaptive Coach & Backlog Skill | 30 |
| `.agents/skills/levelup-study-architecture/SKILL.md:1` | levelup-study-architecture guide · LevelUp Study / Tracker 360 Architecture Skill | 26 |
| `.agents/skills/levelup-study-offline-sync/SKILL.md:1` | levelup-study-offline-sync guide · LevelUp Study Offline-First Sync & Reconciliation Skill | 44 |
| `.agents/skills/loop-me/SKILL.md:1` | loop-me guide · The loop lens | 32 |
| `.agents/skills/loop-me/agents/openai.yaml:1` | loop-me agent display metadata and defaults. | 5 |
| `.agents/skills/mattpocock-tdd/SKILL.md:1` | mattpocock-tdd guide · Test-Driven Development | 38 |
| `.agents/skills/mattpocock-tdd/agents/openai.yaml:1` | mattpocock-tdd agent display metadata and defaults. | 3 |
| `.agents/skills/mattpocock-tdd/mocking.md:1` | mattpocock-tdd guide · When to Mock | 59 |
| `.agents/skills/mattpocock-tdd/tests.md:1` | mattpocock-tdd guide · Good and Bad Tests | 77 |
| `.agents/skills/mcp-builder/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/mcp-builder/SKILL.md:1` | mcp-builder guide · MCP Server Development Guide | 236 |
| `.agents/skills/mcp-builder/reference/evaluation.md:1` | mcp-builder guide · MCP Server Evaluation Guide | 602 |
| `.agents/skills/mcp-builder/reference/mcp_best_practices.md:1` | mcp-builder guide · MCP Server Best Practices | 249 |
| `.agents/skills/mcp-builder/reference/node_mcp_server.md:1` | mcp-builder guide · Node/TypeScript MCP Server Implementation Guide | 970 |
| `.agents/skills/mcp-builder/reference/python_mcp_server.md:1` | mcp-builder guide · Python MCP Server Implementation Guide | 719 |
| `.agents/skills/mcp-builder/scripts/connections.py:1` | Lightweight connection handling for MCP servers. | 151 |
| `.agents/skills/mcp-builder/scripts/evaluation.py:1` | MCP Server Evaluation Harness | 373 |
| `.agents/skills/mcp-builder/scripts/example_evaluation.xml:1` | mcp-builder scripts supporting .xml file for example evaluation. | 22 |
| `.agents/skills/mcp-builder/scripts/requirements.txt:1` | mcp-builder reference · requirements (scripts). | 2 |
| `.agents/skills/migrate-to-shoehorn/SKILL.md:1` | migrate-to-shoehorn guide · Migrate to Shoehorn | 118 |
| `.agents/skills/migrate-to-shoehorn/agents/openai.yaml:1` | migrate-to-shoehorn agent display metadata and defaults. | 3 |
| `.agents/skills/observability-and-instrumentation/SKILL.md:1` | observability-and-instrumentation guide · Observability and Instrumentation | 238 |
| `.agents/skills/pdf/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 30 |
| `.agents/skills/pdf/SKILL.md:1` | pdf guide · PDF Processing Guide | 314 |
| `.agents/skills/pdf/forms.md:1` | pdf guide · Fillable fields | 294 |
| `.agents/skills/pdf/reference.md:1` | pdf guide · PDF Processing Advanced Reference | 612 |
| `.agents/skills/pdf/scripts/check_bounding_boxes.py:1` | pdf utility implementing RectAndField, get_bounding_box_messages. | 65 |
| `.agents/skills/pdf/scripts/check_fillable_fields.py:1` | pdf script for check fillable fields. | 11 |
| `.agents/skills/pdf/scripts/convert_pdf_to_images.py:1` | pdf utility implementing convert. | 33 |
| `.agents/skills/pdf/scripts/create_validation_image.py:1` | pdf utility implementing create_validation_image. | 37 |
| `.agents/skills/pdf/scripts/extract_form_field_info.py:1` | pdf utility implementing get_full_annotation_field_id, make_field_dict, get_field_info, write_field_info. | 122 |
| `.agents/skills/pdf/scripts/extract_form_structure.py:1` | Extract form structure from a non-fillable PDF. | 115 |
| `.agents/skills/pdf/scripts/fill_fillable_fields.py:1` | pdf utility implementing fill_pdf_fields, validation_error_for_field_value, monkeypatch_pydpf_method. | 98 |
| `.agents/skills/pdf/scripts/fill_pdf_form_with_annotations.py:1` | pdf utility implementing transform_from_image_coords, transform_from_pdf_coords, fill_pdf_form. | 107 |
| `.agents/skills/performance-optimization/SKILL.md:1` | performance-optimization guide · Performance Optimization | 267 |
| `.agents/skills/performance-optimization/references/optimization-patterns.md:1` | performance-optimization guide · Optimization Patterns | 250 |
| `.agents/skills/planning-and-task-breakdown/SKILL.md:1` | planning-and-task-breakdown guide · Planning and Task Breakdown | 257 |
| `.agents/skills/playwright-cli/SKILL.md:1` | playwright-cli guide · Browser Automation with playwright-cli | 489 |
| `.agents/skills/playwright-cli/references/element-attributes.md:1` | playwright-cli guide · Inspecting Element Attributes | 23 |
| `.agents/skills/playwright-cli/references/playwright-tests.md:1` | playwright-cli guide · Running Playwright Tests | 39 |
| `.agents/skills/playwright-cli/references/pr-attachments.md:1` | playwright-cli guide · Attaching Screenshots and Videos to Pull Requests | 60 |
| `.agents/skills/playwright-cli/references/request-mocking.md:1` | playwright-cli guide · Request Mocking | 87 |
| `.agents/skills/playwright-cli/references/running-code.md:1` | playwright-cli guide · Running Custom Playwright Code | 245 |
| `.agents/skills/playwright-cli/references/session-management.md:1` | playwright-cli guide · Browser Session Management | 227 |
| `.agents/skills/playwright-cli/references/storage-state.md:1` | playwright-cli guide · Storage Management | 275 |
| `.agents/skills/playwright-cli/references/test-generation.md:1` | playwright-cli guide · Test generation (plan → generate → heal) | 433 |
| `.agents/skills/playwright-cli/references/tracing.md:1` | playwright-cli guide · Tracing | 139 |
| `.agents/skills/playwright-cli/references/video-recording.md:1` | playwright-cli guide · Video Recording | 216 |
| `.agents/skills/ponytail-audit/SKILL.md:1` | ponytail-audit guide · 1. Map first | 103 |
| `.agents/skills/ponytail-debt/SKILL.md:1` | ponytail-debt guide · Scan | 44 |
| `.agents/skills/ponytail-gain/SKILL.md:1` | ponytail-gain guide · Ponytail Gain | 52 |
| `.agents/skills/ponytail-help/SKILL.md:1` | ponytail-help guide · Ponytail Help | 76 |
| `.agents/skills/ponytail-review/SKILL.md:1` | ponytail-review guide · 1. Understand first | 101 |
| `.agents/skills/ponytail/SKILL.md:1` | ponytail guide · Ponytail | 52 |
| `.agents/skills/pptx/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 30 |
| `.agents/skills/pptx/SKILL.md:1` | pptx guide · PPTX creation, editing, and analysis | 238 |
| `.agents/skills/pptx/scripts/__init__.py:1` | pptx script for init . | 1 |
| `.agents/skills/pptx/scripts/add_slide.py:1` | Add a slide to a PPTX: duplicate an existing slide or instantiate a layout. | 367 |
| `.agents/skills/pptx/scripts/clean.py:1` | Remove unreferenced files from an unpacked PPTX directory. | 309 |
| `.agents/skills/pptx/scripts/office/helpers/__init__.py:1` | pptx utility implementing opc_target, rels_source_part, part_text, rendered_text, safe_extract. | 111 |
| `.agents/skills/pptx/scripts/office/helpers/pptx_chart.py:1` | Find chart XML that PowerPoint refuses but the schema accepts. | 170 |
| `.agents/skills/pptx/scripts/office/helpers/pptx_slide.py:1` | Pick the slide-XML schema errors PowerPoint refuses the file over. | 60 |
| `.agents/skills/pptx/scripts/office/helpers/pptx_theme.py:1` | Find masters sharing a theme part in the way PowerPoint refuses to open. | 114 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-chart.xsd:1` | XML schema for dml chart in ISO-IEC29500-4_2016. | 1499 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-chartDrawing.xsd:1` | XML schema for dml chartDrawing in ISO-IEC29500-4_2016. | 146 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-diagram.xsd:1` | XML schema for dml diagram in ISO-IEC29500-4_2016. | 1085 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-lockedCanvas.xsd:1` | XML schema for dml lockedCanvas in ISO-IEC29500-4_2016. | 11 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-main.xsd:1` | XML schema for dml main in ISO-IEC29500-4_2016. | 3081 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-picture.xsd:1` | XML schema for dml picture in ISO-IEC29500-4_2016. | 23 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-spreadsheetDrawing.xsd:1` | XML schema for dml spreadsheetDrawing in ISO-IEC29500-4_2016. | 185 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-wordprocessingDrawing.xsd:1` | XML schema for dml wordprocessingDrawing in ISO-IEC29500-4_2016. | 287 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/pml.xsd:1` | XML schema for pml in ISO-IEC29500-4_2016. | 1676 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-additionalCharacteristics.xsd:1` | XML schema for shared additionalCharacteristics in ISO-IEC29500-4_2016. | 28 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-bibliography.xsd:1` | XML schema for shared bibliography in ISO-IEC29500-4_2016. | 144 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-commonSimpleTypes.xsd:1` | XML schema for shared commonSimpleTypes in ISO-IEC29500-4_2016. | 174 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlDataProperties.xsd:1` | XML schema for shared customXmlDataProperties in ISO-IEC29500-4_2016. | 25 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlSchemaProperties.xsd:1` | XML schema for shared customXmlSchemaProperties in ISO-IEC29500-4_2016. | 18 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesCustom.xsd:1` | XML schema for shared documentPropertiesCustom in ISO-IEC29500-4_2016. | 59 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesExtended.xsd:1` | XML schema for shared documentPropertiesExtended in ISO-IEC29500-4_2016. | 56 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesVariantTypes.xsd:1` | XML schema for shared documentPropertiesVariantTypes in ISO-IEC29500-4_2016. | 195 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-math.xsd:1` | XML schema for shared math in ISO-IEC29500-4_2016. | 582 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-relationshipReference.xsd:1` | XML schema for shared relationshipReference in ISO-IEC29500-4_2016. | 25 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/sml.xsd:1` | XML schema for sml in ISO-IEC29500-4_2016. | 4439 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-main.xsd:1` | XML schema for vml main in ISO-IEC29500-4_2016. | 570 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-officeDrawing.xsd:1` | XML schema for vml officeDrawing in ISO-IEC29500-4_2016. | 509 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-presentationDrawing.xsd:1` | XML schema for vml presentationDrawing in ISO-IEC29500-4_2016. | 12 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-spreadsheetDrawing.xsd:1` | XML schema for vml spreadsheetDrawing in ISO-IEC29500-4_2016. | 108 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-wordprocessingDrawing.xsd:1` | XML schema for vml wordprocessingDrawing in ISO-IEC29500-4_2016. | 96 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/wml.xsd:1` | XML schema for wml in ISO-IEC29500-4_2016. | 3646 |
| `.agents/skills/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/xml.xsd:1` | XML schema for xml in ISO-IEC29500-4_2016. | 116 |
| `.agents/skills/pptx/scripts/office/schemas/ecma/fouth-edition/opc-contentTypes.xsd:1` | XML schema for opc contentTypes in fouth-edition. | 42 |
| `.agents/skills/pptx/scripts/office/schemas/ecma/fouth-edition/opc-coreProperties.xsd:1` | XML schema for opc coreProperties in fouth-edition. | 50 |
| `.agents/skills/pptx/scripts/office/schemas/ecma/fouth-edition/opc-digSig.xsd:1` | XML schema for opc digSig in fouth-edition. | 49 |
| `.agents/skills/pptx/scripts/office/schemas/ecma/fouth-edition/opc-relationships.xsd:1` | XML schema for opc relationships in fouth-edition. | 33 |
| `.agents/skills/pptx/scripts/office/schemas/mce/mc.xsd:1` | XML schema for mc in mce. | 75 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-2010.xsd:1` | XML schema for wml 2010 in microsoft. | 560 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-2012.xsd:1` | XML schema for wml 2012 in microsoft. | 67 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-2018.xsd:1` | XML schema for wml 2018 in microsoft. | 14 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-cex-2018.xsd:1` | XML schema for wml cex 2018 in microsoft. | 20 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-cid-2016.xsd:1` | XML schema for wml cid 2016 in microsoft. | 13 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-sdtdatahash-2020.xsd:1` | XML schema for wml sdtdatahash 2020 in microsoft. | 4 |
| `.agents/skills/pptx/scripts/office/schemas/microsoft/wml-symex-2015.xsd:1` | XML schema for wml symex 2015 in microsoft. | 8 |
| `.agents/skills/pptx/scripts/office/soffice.py:1` | Helper for running LibreOffice (soffice) in environments where AF_UNIX | 192 |
| `.agents/skills/pptx/scripts/office/validate.py:1` | Command line tool to validate Office document XML files against XSD schemas and tracked changes. | 173 |
| `.agents/skills/pptx/scripts/office/validators/__init__.py:1` | Validation modules for Word document processing. | 15 |
| `.agents/skills/pptx/scripts/office/validators/base.py:1` | Base validator with common validation logic for document files. | 875 |
| `.agents/skills/pptx/scripts/office/validators/docx.py:1` | Validator for Word document XML files against XSD schemas. | 466 |
| `.agents/skills/pptx/scripts/office/validators/pptx.py:1` | Validator for PowerPoint presentation XML files against XSD schemas. | 441 |
| `.agents/skills/pptx/scripts/office/validators/redlining.py:1` | Validator for tracked changes in Word documents. | 299 |
| `.agents/skills/pptx/scripts/thumbnail.py:1` | Create thumbnail grids from PowerPoint presentation slides. | 311 |
| `.agents/skills/pr/CREDITS.md:1` | pr guide · Credits | 3 |
| `.agents/skills/pr/SKILL.md:1` | pr guide · Summary | 170 |
| `.agents/skills/pr/agents/openai.yaml:1` | pr agent display metadata and defaults. | 3 |
| `.agents/skills/prototype/LOGIC.md:1` | prototype guide · Logic Prototype | 67 |
| `.agents/skills/prototype/SKILL.md:1` | prototype guide · Prototype | 26 |
| `.agents/skills/prototype/UI.md:1` | prototype guide · UI Prototype | 112 |
| `.agents/skills/prototype/agents/openai.yaml:1` | prototype agent display metadata and defaults. | 3 |
| `.agents/workflows/graphify.md:1` | graphify.md guide · Workflow: graphify | 10 |

</details>

<details><summary>Local agent library · q–z · 722 files</summary>

| Path | Tooling responsibility | Lines or bytes |
|---|---|---|
| `.agents/references/security-checklist.md:1` | security-checklist.md guide · Security Checklist | 248 |
| `.agents/references/testing-patterns.md:1` | testing-patterns.md guide · Testing Patterns Reference (JavaScript/TypeScript) | 235 |
| `.agents/skills/rea-analysis-optimization/SKILL.md:1` | rea-analysis-optimization guide · REA analysis optimization | 113 |
| `.agents/skills/rea-analysis-optimization/agents/openai.yaml:1` | rea-analysis-optimization agent display metadata and defaults. | 4 |
| `.agents/skills/rea-analysis-optimization/references/kuna-case-study.md:1` | rea-analysis-optimization guide · Kuna: reuse before adding machinery | 112 |
| `.agents/skills/rea-changelog-update/SKILL.md:1` | rea-changelog-update guide · REA changelog update | 134 |
| `.agents/skills/rea-ci-tests-audit/SKILL.md:1` | rea-ci-tests-audit guide · REA CI and tests audit | 112 |
| `.agents/skills/rea-ci-tests-audit/agents/openai.yaml:1` | rea-ci-tests-audit agent display metadata and defaults. | 4 |
| `.agents/skills/rea-ci-tests-audit/references/measurement-and-ci.md:1` | rea-ci-tests-audit guide · Measurement and CI checks | 65 |
| `.agents/skills/rea-tool-design/SKILL.md:1` | rea-tool-design guide · REA tool design | 20 |
| `.agents/skills/receiving-code-review/SKILL.md:1` | receiving-code-review guide · Code Review Reception | 205 |
| `.agents/skills/requesting-code-review/SKILL.md:1` | requesting-code-review guide · Requesting Code Review | 95 |
| `.agents/skills/requesting-code-review/code-reviewer.md:1` | requesting-code-review guide · Code Reviewer Prompt Template | 198 |
| `.agents/skills/research/SKILL.md:1` | research reference · SKILL (research). | 12 |
| `.agents/skills/research/agents/openai.yaml:1` | research agent display metadata and defaults. | 3 |
| `.agents/skills/retro/SKILL.md:1` | retro guide · Steps | 44 |
| `.agents/skills/retro/agents/openai.yaml:1` | retro agent display metadata and defaults. | 5 |
| `.agents/skills/reverse-engineer-anything/SKILL.md:1` | reverse-engineer-anything guide · REA | 364 |
| `.agents/skills/reverse-engineer-anything/references/android-applications.md:1` | reverse-engineer-anything guide · Android application artifacts | 36 |
| `.agents/skills/reverse-engineer-anything/references/connection-and-recovery.md:1` | reverse-engineer-anything guide · Connection and task recovery | 127 |
| `.agents/skills/reverse-engineer-anything/references/evidence-workflows.md:1` | reverse-engineer-anything guide · Evidence, comparison, and verification workflows | 79 |
| `.agents/skills/reverse-engineer-anything/references/javascript-applications.md:1` | reverse-engineer-anything guide · JavaScript and Electron application artifacts | 218 |
| `.agents/skills/reverse-engineer-anything/references/native-and-artifacts.md:1` | reverse-engineer-anything guide · Native, managed, and packaged artifacts | 328 |
| `.agents/skills/reverse-engineer-anything/references/runtime-observation.md:1` | reverse-engineer-anything guide · Browser and Electron runtime observation | 78 |
| `.agents/skills/scaffold-exercises/SKILL.md:1` | scaffold-exercises guide · Scaffold Exercises | 106 |
| `.agents/skills/scaffold-exercises/agents/openai.yaml:1` | scaffold-exercises agent display metadata and defaults. | 3 |
| `.agents/skills/security-and-hardening/SKILL.md:1` | security-and-hardening guide · Security and Hardening | 216 |
| `.agents/skills/security-and-hardening/references/hardening-patterns.md:1` | security-and-hardening guide · Hardening Patterns | 324 |
| `.agents/skills/setup-matt-pocock-skills/SKILL.md:1` | setup-matt-pocock-skills guide · Setup Matt Pocock's Skills | 118 |
| `.agents/skills/setup-matt-pocock-skills/agents/openai.yaml:1` | setup-matt-pocock-skills agent display metadata and defaults. | 5 |
| `.agents/skills/setup-matt-pocock-skills/domain.md:1` | setup-matt-pocock-skills guide · Domain Docs | 51 |
| `.agents/skills/setup-matt-pocock-skills/issue-tracker-github.md:1` | setup-matt-pocock-skills guide · Issue tracker: GitHub | 46 |
| `.agents/skills/setup-matt-pocock-skills/issue-tracker-gitlab.md:1` | setup-matt-pocock-skills guide · Issue tracker: GitLab | 46 |
| `.agents/skills/setup-matt-pocock-skills/issue-tracker-local.md:1` | setup-matt-pocock-skills guide · Issue tracker: Local Markdown | 30 |
| `.agents/skills/setup-matt-pocock-skills/triage-labels.md:1` | setup-matt-pocock-skills guide · Triage Labels | 15 |
| `.agents/skills/setup-pre-commit/SKILL.md:1` | setup-pre-commit guide · Setup Pre-Commit Hooks | 91 |
| `.agents/skills/setup-pre-commit/agents/openai.yaml:1` | setup-pre-commit agent display metadata and defaults. | 3 |
| `.agents/skills/setup-ts-deep-modules/SKILL.md:1` | setup-ts-deep-modules guide · Setup TS Deep Modules | 102 |
| `.agents/skills/setup-ts-deep-modules/agents/openai.yaml:1` | setup-ts-deep-modules agent display metadata and defaults. | 5 |
| `.agents/skills/setup-ts-deep-modules/dependency-cruiser.config.cjs:1` | setup-ts-deep-modules script for dependency cruiser.config. | 95 |
| `.agents/skills/shipping-and-launch/SKILL.md:1` | shipping-and-launch guide · Shipping and Launch | 336 |
| `.agents/skills/skill-creator/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/skill-creator/SKILL.md:1` | skill-creator guide · Skill Creator | 485 |
| `.agents/skills/skill-creator/agents/analyzer.md:1` | skill-creator guide · Post-hoc Analyzer Agent | 274 |
| `.agents/skills/skill-creator/agents/comparator.md:1` | skill-creator guide · Blind Comparator Agent | 202 |
| `.agents/skills/skill-creator/agents/grader.md:1` | skill-creator guide · Grader Agent | 223 |
| `.agents/skills/skill-creator/assets/eval_review.html:1` | skill-creator assets supporting .html file for eval review. | 146 |
| `.agents/skills/skill-creator/eval-viewer/generate_review.py:1` | Generate and serve a review page for eval results. | 471 |
| `.agents/skills/skill-creator/eval-viewer/viewer.html:1` | skill-creator eval-viewer supporting .html file for viewer. | 1325 |
| `.agents/skills/skill-creator/references/schemas.md:1` | skill-creator guide · JSON Schemas | 430 |
| `.agents/skills/skill-creator/scripts/__init__.py:1` | skill-creator script for init . | 1 |
| `.agents/skills/skill-creator/scripts/aggregate_benchmark.py:1` | Aggregate individual run results into benchmark summary statistics. | 401 |
| `.agents/skills/skill-creator/scripts/generate_report.py:1` | Generate an HTML report from run_loop.py output. | 326 |
| `.agents/skills/skill-creator/scripts/improve_description.py:1` | Improve a skill description based on eval results. | 247 |
| `.agents/skills/skill-creator/scripts/package_skill.py:1` | Skill Packager - Creates a distributable .skill file of a skill folder | 136 |
| `.agents/skills/skill-creator/scripts/quick_validate.py:1` | Quick validation script for skills - minimal version | 103 |
| `.agents/skills/skill-creator/scripts/run_eval.py:1` | Run trigger evaluation for a skill description. | 310 |
| `.agents/skills/skill-creator/scripts/run_loop.py:1` | Run the eval + improve loop until all pass or max iterations reached. | 328 |
| `.agents/skills/skill-creator/scripts/utils.py:1` | Shared utilities for skill-creator scripts. | 47 |
| `.agents/skills/slack-gif-creator/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/slack-gif-creator/SKILL.md:1` | slack-gif-creator guide · Slack GIF Creator | 254 |
| `.agents/skills/slack-gif-creator/core/easing.py:1` | Easing Functions - Timing functions for smooth animations. | 234 |
| `.agents/skills/slack-gif-creator/core/frame_composer.py:1` | Frame Composer - Utilities for composing visual elements into frames. | 176 |
| `.agents/skills/slack-gif-creator/core/gif_builder.py:1` | GIF Builder - Core module for assembling frames into GIFs optimized for Slack. | 269 |
| `.agents/skills/slack-gif-creator/core/validators.py:1` | Validators - Check if GIFs meet Slack's requirements. | 136 |
| `.agents/skills/slack-gif-creator/requirements.txt:1` | slack-gif-creator reference · requirements (slack-gif-creator). | 4 |
| `.agents/skills/source-driven-development/SKILL.md:1` | source-driven-development guide · Source-Driven Development | 216 |
| `.agents/skills/spec-driven-development/SKILL.md:1` | spec-driven-development guide · Spec-Driven Development | 259 |
| `.agents/skills/subagent-driven-development/SKILL.md:1` | subagent-driven-development guide · Subagent-Driven Development | 568 |
| `.agents/skills/subagent-driven-development/implementer-prompt.md:1` | subagent-driven-development guide · Implementer Subagent Prompt Template | 154 |
| `.agents/skills/subagent-driven-development/re-review-prompt.md:1` | subagent-driven-development guide · Scoped Re-Review Prompt Template | 115 |
| `.agents/skills/subagent-driven-development/scripts/review-package:1` | subagent-driven-development scripts supporting text file for review package. | 53 |
| `.agents/skills/subagent-driven-development/scripts/sdd-workspace:1` | subagent-driven-development scripts supporting text file for sdd workspace. | 87 |
| `.agents/skills/subagent-driven-development/scripts/task-brief:1` | subagent-driven-development scripts supporting text file for task brief. | 43 |
| `.agents/skills/subagent-driven-development/task-reviewer-prompt.md:1` | subagent-driven-development guide · Task Reviewer Prompt Template | 207 |
| `.agents/skills/superpowers-test-driven-development/SKILL.md:1` | superpowers-test-driven-development guide · Test-Driven Development (TDD) | 330 |
| `.agents/skills/superpowers-test-driven-development/writing-good-tests.md:1` | superpowers-test-driven-development guide · Writing Good Tests | 198 |
| `.agents/skills/systematic-debugging/CREATION-LOG.md:1` | systematic-debugging guide · Creation Log: Systematic Debugging Skill | 119 |
| `.agents/skills/systematic-debugging/SKILL.md:1` | systematic-debugging guide · Systematic Debugging | 283 |
| `.agents/skills/systematic-debugging/condition-based-waiting-example.ts:1` | systematic-debugging script for condition based waiting example · waitForEvent, waitForEventCount, waitForEventMatch. | 158 |
| `.agents/skills/systematic-debugging/condition-based-waiting.md:1` | systematic-debugging guide · Condition-Based Waiting | 115 |
| `.agents/skills/systematic-debugging/defense-in-depth.md:1` | systematic-debugging guide · Defense-in-Depth Validation | 122 |
| `.agents/skills/systematic-debugging/find-polluter.sh:1` | systematic-debugging script for find polluter. | 72 |
| `.agents/skills/systematic-debugging/root-cause-tracing.md:1` | systematic-debugging guide · Root Cause Tracing | 169 |
| `.agents/skills/systematic-debugging/test-academic.md:1` | systematic-debugging guide · Academic Test: Systematic Debugging Skill | 14 |
| `.agents/skills/systematic-debugging/test-pressure-1.md:1` | systematic-debugging guide · Pressure Test 1: Emergency Production Fix | 58 |
| `.agents/skills/systematic-debugging/test-pressure-2.md:1` | systematic-debugging guide · Pressure Test 2: Sunk Cost + Exhaustion | 68 |
| `.agents/skills/systematic-debugging/test-pressure-3.md:1` | systematic-debugging guide · Pressure Test 3: Authority + Social Pressure | 69 |
| `.agents/skills/taste-skill/README.md:1` | taste-skill guide · tasteskill v2 (′design-taste-frontend′) | 81 |
| `.agents/skills/taste-skill/SKILL.md:1` | taste-skill guide · tasteskill v2 | 529 |
| `.agents/skills/taste-skill/assets/app.css:1` | taste-skill assets supporting .css file for app. | 216 |
| `.agents/skills/taste-skill/assets/base.css:1` | taste-skill assets supporting .css file for base. | 105 |
| `.agents/skills/taste-skill/assets/base.js:1` | taste-skill script for base. | 37 |
| `.agents/skills/taste-skill/assets/charts.js:1` | taste-skill script for charts · ticks, xPicks, frame, tooltip. | 617 |
| `.agents/skills/taste-skill/assets/scenes/stage.css:1` | taste-skill scenes supporting .css file for stage. | 28 |
| `.agents/skills/taste-skill/assets/scenes/stage.js:1` | taste-skill script for stage. | 133 |
| `.agents/skills/taste-skill/evals/evals.json:1` | taste-skill evals data or configuration for evals. | 76 |
| `.agents/skills/taste-skill/library/app.json:1` | taste-skill library data or configuration for app. | 1327 |
| `.agents/skills/taste-skill/library/directions.json:1` | taste-skill library data or configuration for directions. | 1078 |
| `.agents/skills/taste-skill/library/heroes.json:1` | taste-skill library data or configuration for heroes. | 1086 |
| `.agents/skills/taste-skill/library/motions.json:1` | taste-skill library data or configuration for motions. | 92 |
| `.agents/skills/taste-skill/library/palettes.json:1` | taste-skill library data or configuration for palettes. | 1485 |
| `.agents/skills/taste-skill/library/photos.json:1` | taste-skill library data or configuration for photos. | 7240 |
| `.agents/skills/taste-skill/library/sections.json:1` | taste-skill library data or configuration for sections. | 4429 |
| `.agents/skills/taste-skill/library/sites.json:1` | taste-skill library data or configuration for sites. | 8350 |
| `.agents/skills/taste-skill/library/type.json:1` | taste-skill library data or configuration for type. | 2024 |
| `.agents/skills/taste-skill/references/app-screens.md:1` | taste-skill guide · App screens | 1199 |
| `.agents/skills/taste-skill/references/colour.md:1` | taste-skill guide · Colour | 141 |
| `.agents/skills/taste-skill/references/copy.md:1` | taste-skill guide · Words | 177 |
| `.agents/skills/taste-skill/references/critique.md:1` | taste-skill guide · Critique — judging the render | 182 |
| `.agents/skills/taste-skill/references/imagery.md:1` | taste-skill guide · Imagery | 791 |
| `.agents/skills/taste-skill/references/layout.md:1` | taste-skill guide · Layout | 292 |
| `.agents/skills/taste-skill/references/motion.md:1` | taste-skill guide · Motion | 980 |
| `.agents/skills/taste-skill/references/research.md:1` | taste-skill guide · The study | 356 |
| `.agents/skills/taste-skill/references/scenes.md:1` | taste-skill guide · Scroll scenes | 174 |
| `.agents/skills/taste-skill/references/tells.md:1` | taste-skill guide · Tells — the dated registry | 115 |
| `.agents/skills/taste-skill/references/type.md:1` | taste-skill guide · Type | 170 |
| `.agents/skills/taste-skill/scripts/assets.mjs:1` | taste-skill script for assets · fail, number, pickSources, pickLicences. | 865 |
| `.agents/skills/taste-skill/scripts/draw.mjs:1` | taste-skill script for draw · imageryMode, pictureLed, worksWithoutPictures, directionPool. | 584 |
| `.agents/skills/taste-skill/scripts/inspect.mjs:1` | taste-skill script for inspect · sheet. | 303 |
| `.agents/skills/taste-skill/scripts/lib/app-draw.mjs:1` | taste-skill script for app draw · stylePool, dealStyle, dealShell, dealScreen. | 203 |
| `.agents/skills/taste-skill/scripts/lib/cdp.mjs:1` | taste-skill script for cdp · findChrome, sweepProfiles, Browser, Page. | 237 |
| `.agents/skills/taste-skill/scripts/lib/probe.mjs:1` | taste-skill script for probe · probe, frame, layout, app. | 909 |
| `.agents/skills/taste-skill/scripts/lib/rules.mjs:1` | taste-skill script for rules · colourFamily, judge, judgeLayout, judgeApp. | 243 |
| `.agents/skills/taste-skill/scripts/lint.mjs:1` | taste-skill script for lint. | 119 |
| `.agents/skills/taste-skill/scripts/scenes.mjs:1` | taste-skill script for scenes · sheet, run. | 124 |
| `.agents/skills/teach/GLOSSARY-FORMAT.md:1` | teach guide · GLOSSARY.md Format | 35 |
| `.agents/skills/teach/LEARNING-RECORD-FORMAT.md:1` | teach guide · Learning Record Format | 46 |
| `.agents/skills/teach/MISSION-FORMAT.md:1` | teach guide · MISSION.md Format | 31 |
| `.agents/skills/teach/RESOURCES-FORMAT.md:1` | teach guide · RESOURCES.md Format | 32 |
| `.agents/skills/teach/SKILL.md:1` | teach guide · Teaching Workspace | 140 |
| `.agents/skills/teach/agents/openai.yaml:1` | teach agent display metadata and defaults. | 5 |
| `.agents/skills/test-driven-development/SKILL.md:1` | test-driven-development guide · Test-Driven Development | 398 |
| `.agents/skills/theme-factory/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/theme-factory/SKILL.md:1` | theme-factory guide · Theme Factory Skill | 59 |
| `.agents/skills/theme-factory/theme-showcase.pdf` | PDF reference for theme-factory / theme showcase. | 124,310 B |
| `.agents/skills/theme-factory/themes/arctic-frost.md:1` | theme-factory guide · Arctic Frost | 19 |
| `.agents/skills/theme-factory/themes/botanical-garden.md:1` | theme-factory guide · Botanical Garden | 19 |
| `.agents/skills/theme-factory/themes/desert-rose.md:1` | theme-factory guide · Desert Rose | 19 |
| `.agents/skills/theme-factory/themes/forest-canopy.md:1` | theme-factory guide · Forest Canopy | 19 |
| `.agents/skills/theme-factory/themes/golden-hour.md:1` | theme-factory guide · Golden Hour | 19 |
| `.agents/skills/theme-factory/themes/midnight-galaxy.md:1` | theme-factory guide · Midnight Galaxy | 19 |
| `.agents/skills/theme-factory/themes/modern-minimalist.md:1` | theme-factory guide · Modern Minimalist | 19 |
| `.agents/skills/theme-factory/themes/ocean-depths.md:1` | theme-factory guide · Ocean Depths | 19 |
| `.agents/skills/theme-factory/themes/sunset-boulevard.md:1` | theme-factory guide · Sunset Boulevard | 19 |
| `.agents/skills/theme-factory/themes/tech-innovation.md:1` | theme-factory guide · Tech Innovation | 19 |
| `.agents/skills/to-questionnaire/SKILL.md:1` | to-questionnaire guide · Document structure | 54 |
| `.agents/skills/to-questionnaire/agents/openai.yaml:1` | to-questionnaire agent display metadata and defaults. | 5 |
| `.agents/skills/to-spec/SKILL.md:1` | to-spec guide · Process | 75 |
| `.agents/skills/to-spec/agents/openai.yaml:1` | to-spec agent display metadata and defaults. | 5 |
| `.agents/skills/to-tickets/SKILL.md:1` | to-tickets guide · To Tickets | 105 |
| `.agents/skills/to-tickets/agents/openai.yaml:1` | to-tickets agent display metadata and defaults. | 5 |
| `.agents/skills/triage/AGENT-BRIEF.md:1` | triage guide · Writing Agent Briefs | 207 |
| `.agents/skills/triage/OUT-OF-SCOPE.md:1` | triage guide · Out-of-Scope Knowledge Base | 105 |
| `.agents/skills/triage/SKILL.md:1` | triage guide · Triage | 112 |
| `.agents/skills/triage/agents/openai.yaml:1` | triage agent display metadata and defaults. | 5 |
| `.agents/skills/unslop-prose/.github/ISSUE_TEMPLATE/config.yml:1` | unslop-prose ISSUE_TEMPLATE data or configuration for config. | 5 |
| `.agents/skills/unslop-prose/.github/ISSUE_TEMPLATE/new-ai-ism.yml:1` | unslop-prose ISSUE_TEMPLATE data or configuration for new ai ism. | 46 |
| `.agents/skills/unslop-prose/.github/PULL_REQUEST_TEMPLATE.md:1` | unslop-prose guide · Specimen & source | 33 |
| `.agents/skills/unslop-prose/.github/workflows/evals.yml:1` | unslop-prose workflows data or configuration for evals. | 26 |
| `.agents/skills/unslop-prose/.gitignore:1` | unslop-prose unslop-prose supporting text file for .gitignore. | 37 |
| `.agents/skills/unslop-prose/AGENTS.md:1` | unslop-prose guide · Agent Instructions | 93 |
| `.agents/skills/unslop-prose/CLAUDE.md:1` | unslop-prose guide · Claude Instructions | 65 |
| `.agents/skills/unslop-prose/CONTRIBUTING.md:1` | unslop-prose guide · Contributing to unslop | 45 |
| `.agents/skills/unslop-prose/README.md:1` | unslop-prose guide · unslop | 535 |
| `.agents/skills/unslop-prose/SKILL.md:1` | unslop-prose guide · Unslop | 131 |
| `.agents/skills/unslop-prose/assets/examples/before-after-article.md:1` | unslop-prose guide · Before/After: Article Style | 118 |
| `.agents/skills/unslop-prose/assets/examples/before-after-linkedin.md:1` | unslop-prose guide · Before/After: LinkedIn Style | 218 |
| `.agents/skills/unslop-prose/assets/examples/before-after-sales.md:1` | unslop-prose guide · Before/After: Sales/Marketing Style | 214 |
| `.agents/skills/unslop-prose/docs/DECISIONS.md:1` | unslop-prose guide · Decisions | 161 |
| `.agents/skills/unslop-prose/docs/PRODUCT.md:1` | unslop-prose guide · unslop: Product Doctrine | 110 |
| `.agents/skills/unslop-prose/evals/ADVERSARIAL-WRITING-ANALYSIS.md:1` | unslop-prose guide · Adversarial Analysis: unslop's Writing Quality | 107 |
| `.agents/skills/unslop-prose/evals/BEHAVIORAL-EVALS.md:1` | unslop-prose guide · Behavioral Evals | 109 |
| `.agents/skills/unslop-prose/evals/CHECKS.md:1` | unslop-prose guide · Check Matrix | 151 |
| `.agents/skills/unslop-prose/evals/CORE-BENCHMARK.md:1` | unslop-prose guide · Core Product Benchmark | 206 |
| `.agents/skills/unslop-prose/evals/CORE-RESULTS.md:1` | unslop-prose guide · Core Product Results | 227 |
| `.agents/skills/unslop-prose/evals/CRITIQUE.md:1` | unslop-prose guide · unslop — Critical Evaluation & Adversarial Eval Suite | 193 |
| `.agents/skills/unslop-prose/evals/LIVE-MIMIC-PROTOCOL.md:1` | unslop-prose guide · Live Mimic Fidelity Protocol | 302 |
| `.agents/skills/unslop-prose/evals/TUNE-RESULTS.md:1` | unslop-prose guide · Tune Results | 103 |
| `.agents/skills/unslop-prose/evals/_check_support.py:1` | Shared helpers for evals/check_*.py scripts. | 158 |
| `.agents/skills/unslop-prose/evals/_contract_batch.py:1` | Run a named checker family once and keep successful output compact. | 43 |
| `.agents/skills/unslop-prose/evals/adversarial-evals.json:1` | unslop-prose evals data or configuration for adversarial evals. | 918 |
| `.agents/skills/unslop-prose/evals/build_shared_benchmark.py:1` | Generate evals/shared-benchmark.json (the skill-eval-harness manifest) from the | 382 |
| `.agents/skills/unslop-prose/evals/cache_judge.py:1` | Content-hash stdin cache for ′′skill-benchmark judge --judge-cmd′′. | 155 |
| `.agents/skills/unslop-prose/evals/check.py:1` | Run the canonical UNSLOP repository checks once, without duplicate slices. | 134 |
| `.agents/skills/unslop-prose/evals/check_climb.py:1` | Deterministic checks for the macro-structure climb (CLIMB-* rows). | 307 |
| `.agents/skills/unslop-prose/evals/check_commands.py:1` | Parity gate for the subcommand router. | 130 |
| `.agents/skills/unslop-prose/evals/check_complexity_budget.py:1` | Keep the deterministic evidence surface small and honestly counted. | 346 |
| `.agents/skills/unslop-prose/evals/check_contrib.py:1` | Deterministic eval helper for the contribution scaffolder. | 334 |
| `.agents/skills/unslop-prose/evals/check_core_benchmark.py:1` | Validate the committed span-annotated core product corpus. | 160 |
| `.agents/skills/unslop-prose/evals/check_core_benchmark_v2.py:1` | Validate the frozen blind-Luna v2 core corpus without opening holdback. | 254 |
| `.agents/skills/unslop-prose/evals/check_evals_schema.py:1` | Schema gate for evals/adversarial-evals.json. | 151 |
| `.agents/skills/unslop-prose/evals/check_gates_doc.py:1` | Check that the gate matrix embedded in evals/CHECKS.md matches --list-gates. | 64 |
| `.agents/skills/unslop-prose/evals/check_maintenance_contract.py:1` | Run the detailed deterministic matrix behind one maintenance contract. | 52 |
| `.agents/skills/unslop-prose/evals/check_mimic.py:1` | Deterministic checks for the teach/mimic feature (MIMIC-* and CARD-* rows). | 462 |
| `.agents/skills/unslop-prose/evals/check_packs.py:1` | Eval entry point for detector pack integrity. | 8 |
| `.agents/skills/unslop-prose/evals/check_pairs.py:1` | unslop-prose utility implementing words, scan_banned, scan_structure, main. | 77 |
| `.agents/skills/unslop-prose/evals/check_pattern_coverage.py:1` | Enforce that every scanner pattern is exercised and every category FP-protected. | 182 |
| `.agents/skills/unslop-prose/evals/check_preservation_contract.py:1` | Run all preservation fixtures as one table-driven API contract. | 88 |
| `.agents/skills/unslop-prose/evals/check_scanner_contract.py:1` | Run the stdin scanner matrix as one parallel, table-driven contract. | 136 |
| `.agents/skills/unslop-prose/evals/check_seeded_docs.py:1` | unslop-prose utility implementing scan_phrase, scan_struct, main. | 33 |
| `.agents/skills/unslop-prose/evals/check_silhouette.py:1` | Drift and separation gate for the silhouette scanner. | 228 |
| `.agents/skills/unslop-prose/evals/check_skill_examples.py:1` | Validate canonical rewrite example outputs against shipping gates. | 50 |
| `.agents/skills/unslop-prose/evals/check_taboo_parity.py:1` | Check that scanner dictionary phrases are documented in taboo-phrases.md. | 44 |
| `.agents/skills/unslop-prose/evals/check_voice.py:1` | Voice scorer regression checks for WP10a. | 210 |
| `.agents/skills/unslop-prose/evals/core-benchmark-v2.json:1` | unslop-prose evals data or configuration for core benchmark v2. | 1329 |
| `.agents/skills/unslop-prose/evals/core-benchmark.json:1` | unslop-prose evals data or configuration for core benchmark. | 240 |
| `.agents/skills/unslop-prose/evals/core-holdback-metadata-v2.json:1` | unslop-prose evals data or configuration for core holdback metadata v2. | 37 |
| `.agents/skills/unslop-prose/evals/core-holdback-metadata.json:1` | unslop-prose evals data or configuration for core holdback metadata. | 19 |
| `.agents/skills/unslop-prose/evals/core-holdout-v9.json:1` | unslop-prose evals data or configuration for core holdout v9. | 440 |
| `.agents/skills/unslop-prose/evals/core-source-pool-v2.json:1` | unslop-prose evals data or configuration for core source pool v2. | 70 |
| `.agents/skills/unslop-prose/evals/core-thresholds-v2.json:1` | unslop-prose evals data or configuration for core thresholds v2. | 50 |
| `.agents/skills/unslop-prose/evals/core-thresholds.json:1` | unslop-prose evals data or configuration for core thresholds. | 48 |
| `.agents/skills/unslop-prose/evals/core_acceptance.py:1` | Enforce the frozen, end-to-end UNSLOP core shipping contract. | 586 |
| `.agents/skills/unslop-prose/evals/core_metrics.py:1` | Score the end-to-end UNSLOP product contract without hiding failure modes. | 1474 |
| `.agents/skills/unslop-prose/evals/core_runner.py:1` | Run the UNSLOP core benchmark with and without the rewrite contract. | 2174 |
| `.agents/skills/unslop-prose/evals/eval_groups.py:1` | Small gate topology for the larger table of regression examples. | 183 |
| `.agents/skills/unslop-prose/evals/evals.json:1` | unslop-prose evals data or configuration for evals. | 152 |
| `.agents/skills/unslop-prose/evals/fixtures/andor_and.txt:1` | unslop-prose reference · andor and (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/andor_or.txt:1` | unslop-prose reference · andor or (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/andor_original.txt:1` | unslop-prose reference · andor original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/cache/check_behavioral_luna.py:1` | Exercise the canonical behavioral wrapper against fake Luna/Codex tools. | 199 |
| `.agents/skills/unslop-prose/evals/fixtures/cache/check_generation.py:1` | Deterministic probe for the run_local generation cache. | 256 |
| `.agents/skills/unslop-prose/evals/fixtures/cache/check_judge.py:1` | Deterministic probe for the stdin judge cache. | 118 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/base_connectives.txt:1` | unslop-prose reference · base connectives (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/base_contractions.txt:1` | unslop-prose reference · base contractions (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/base_em_dash.txt:1` | unslop-prose reference · base em dash (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/base_sentence_length.txt:1` | unslop-prose reference · base sentence length (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/base_staccato.txt:1` | unslop-prose reference · base staccato (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/contractions_clean.txt:1` | unslop-prose reference · contractions clean (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/inexpressible_contractions.txt:1` | unslop-prose reference · inexpressible contractions (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/preferences_canned.jsonl:1` | unslop-prose calibrate data or configuration for preferences canned. | 28 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/profile_conflict.json:1` | unslop-prose calibrate data or configuration for profile conflict. | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/proper_noun_contraction.txt:1` | unslop-prose reference · proper noun contraction (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/calibrate/staccato_flagged.txt:1` | unslop-prose reference · staccato flagged (calibrate). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/capped/round0.md:1` | unslop-prose reference · round0 (capped). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/capped/round1.md:1` | unslop-prose reference · round1 (capped). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/converge/round0.md:1` | unslop-prose reference · round0 (converge). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/converge/round1.md:1` | unslop-prose reference · round1 (converge). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/converge/round2.md:1` | unslop-prose reference · round2 (converge). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/fake_codex.py:1` | Deterministic stand-in for the real ′′codex′′ binary, used offline to test | 54 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/mock_generate.py:1` | Deterministic stand-in for ′′--generate-cmd′′ in the structure climb. | 45 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/preservation/round0.md:1` | unslop-prose reference · round0 (preservation). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/preservation/round1.md:1` | unslop-prose reference · round1 (preservation). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/climb/task_prompt.txt:1` | unslop-prose reference · task prompt (climb). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/contracts/maintenance-examples.json:1` | unslop-prose contracts data or configuration for maintenance examples. | 278 |
| `.agents/skills/unslop-prose/evals/fixtures/contracts/preservation-examples.json:1` | unslop-prose contracts data or configuration for preservation examples. | 150 |
| `.agents/skills/unslop-prose/evals/fixtures/contracts/scanner-examples.json:1` | unslop-prose contracts data or configuration for scanner examples. | 775 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/already-caught.txt:1` | unslop-prose reference · already caught (contrib). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/capitalized-tell.txt:1` | unslop-prose reference · capitalized tell (contrib). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/expected-manifest.json:1` | unslop-prose contrib data or configuration for expected manifest. | 10 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/expected-row-fn.json:1` | unslop-prose contrib data or configuration for expected row fn. | 17 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/redacted-snippet.txt:1` | unslop-prose reference · redacted snippet (contrib). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/sample-gate-results.md:1` | unslop-prose reference · sample gate results (contrib). | 8 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/structure-only.txt:1` | unslop-prose reference · structure only (contrib). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/tell-redaction-snippet.txt:1` | unslop-prose reference · tell redaction snippet (contrib). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/contrib/uncaught-snippet.txt:1` | unslop-prose reference · uncaught snippet (contrib). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/core/check_acceptance.py:1` | Exercise the frozen core acceptance gate with valid and forged inputs. | 472 |
| `.agents/skills/unslop-prose/evals/fixtures/core/check_evidence.py:1` | Prove that core scoring is bound to raw runner evidence. | 810 |
| `.agents/skills/unslop-prose/evals/fixtures/core/check_metrics.py:1` | Exercise the core scorecard with misses, false alarms, and damage. | 174 |
| `.agents/skills/unslop-prose/evals/fixtures/core/check_runner.py:1` | Offline contract test for the end-to-end core benchmark runner. | 1169 |
| `.agents/skills/unslop-prose/evals/fixtures/diff_original.txt:1` | unslop-prose reference · diff original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/diff_transformed.txt:1` | unslop-prose reference · diff transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/engineering_report_clean.md:1` | unslop-prose guide · Import Reliability Review | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/engineering_report_manifest.json:1` | unslop-prose docs data or configuration for engineering report manifest. | 19 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/engineering_report_seeded.md:1` | unslop-prose guide · Import Reliability Review | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/personal_blog_clean.md:1` | unslop-prose reference · personal blog clean (docs). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/personal_blog_manifest.json:1` | unslop-prose docs data or configuration for personal blog manifest. | 19 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/personal_blog_seeded.md:1` | unslop-prose reference · personal blog seeded (docs). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/product_update_clean.md:1` | unslop-prose reference · product update clean (docs). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/product_update_manifest.json:1` | unslop-prose docs data or configuration for product update manifest. | 19 |
| `.agents/skills/unslop-prose/evals/fixtures/docs/product_update_seeded.md:1` | unslop-prose reference · product update seeded (docs). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/classifier_candidates.json:1` | unslop-prose harvest data or configuration for classifier candidates. | 17 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/fixture_bad_encoding/good.md:1` | unslop-prose reference · good (fixture_bad_encoding). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/fixture_codex_session.jsonl:1` | unslop-prose harvest data or configuration for fixture codex session. | 14 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/fixture_session.jsonl:1` | unslop-prose harvest data or configuration for fixture session. | 8 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/merge_candidates.json:1` | unslop-prose harvest data or configuration for merge candidates. | 20 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/merge_results.jsonl:1` | unslop-prose harvest data or configuration for merge results. | 3 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/single_um_short.jsonl:1` | unslop-prose harvest data or configuration for single um short. | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/text-folder/ai_tell.txt:1` | unslop-prose reference · ai tell (text-folder). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/harvest/unknown-jsonl/bad.jsonl:1` | unslop-prose unknown-jsonl data or configuration for bad. | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/live-mimic/prompts/01-explaining-technical.md:1` | unslop-prose guide · Task 01 — explaining-technical | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/live-mimic/prompts/02-anecdote.md:1` | unslop-prose guide · Task 02 — anecdote | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/live-mimic/prompts/03-argument.md:1` | unslop-prose guide · Task 03 — argument | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/live-mimic/prompts/04-disagreement.md:1` | unslop-prose guide · Task 04 — disagreement | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/live-mimic/prompts/05-hedging-uncertainty.md:1` | unslop-prose guide · Task 05 — hedging-uncertainty | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/live-mimic/prompts/06-numbers-data.md:1` | unslop-prose guide · Task 06 — numbers-data | 6 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/accept/iter0/cand01.md:1` | unslop-prose reference · cand01 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/accept/iter1/cand01.md:1` | unslop-prose reference · cand01 (iter1). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/accept/iter2/cand01.md:1` | unslop-prose reference · cand01 (iter2). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/copygate/iter0/cand01.md:1` | unslop-prose reference · cand01 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/divergence/iter0/cand01.md:1` | unslop-prose reference · cand01 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/divergence/iter1/cand01.md:1` | unslop-prose reference · cand01 (iter1). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/divergence/iter2/cand01.md:1` | unslop-prose reference · cand01 (iter2). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/factgate/iter0/cand01.md:1` | unslop-prose reference · cand01 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/patience/iter0/cand01.md:1` | unslop-prose reference · cand01 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/patience/iter1/cand01.md:1` | unslop-prose reference · cand01 (iter1). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/patience/iter2/cand01.md:1` | unslop-prose reference · cand01 (iter2). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/stuffed/iter0/cand01.md:1` | unslop-prose reference · cand01 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/candidates/stuffed/iter0/cand02.md:1` | unslop-prose reference · cand02 (iter0). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/card_corpora/no_numbers/d1.md:1` | unslop-prose reference · d1 (no_numbers). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/card_corpora/no_numbers/d2.md:1` | unslop-prose reference · d2 (no_numbers). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/card_corpora/no_numbers/d3.md:1` | unslop-prose reference · d3 (no_numbers). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/div_samples/a1.md:1` | unslop-prose reference · a1 (div_samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/div_samples/a2.md:1` | unslop-prose reference · a2 (div_samples). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/div_samples/a3.md:1` | unslop-prose reference · a3 (div_samples). | 17 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/div_samples/b1.md:1` | unslop-prose reference · b1 (div_samples). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/div_samples/b2.md:1` | unslop-prose reference · b2 (div_samples). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/draft.md:1` | unslop-prose reference · draft (mimic). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/mock_generator.py:1` | Deterministic stand-in for ′′--generate-cmd′′ in the mimic refine loop. | 46 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/samples/doc1.md:1` | unslop-prose reference · doc1 (samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/samples/doc2.md:1` | unslop-prose reference · doc2 (samples). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/samples/doc3.md:1` | unslop-prose reference · doc3 (samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/samples/doc4.md:1` | unslop-prose reference · doc4 (samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/samples/doc5.md:1` | unslop-prose reference · doc5 (samples). | 17 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/small_samples/doc1.md:1` | unslop-prose reference · doc1 (small_samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/small_samples/doc2.md:1` | unslop-prose reference · doc2 (small_samples). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/small_samples/doc3.md:1` | unslop-prose reference · doc3 (small_samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/small_samples/doc4.md:1` | unslop-prose reference · doc4 (small_samples). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/stats/null.json:1` | unslop-prose stats data or configuration for null. | 10 |
| `.agents/skills/unslop-prose/evals/fixtures/mimic/stats/win.json:1` | unslop-prose stats data or configuration for win. | 10 |
| `.agents/skills/unslop-prose/evals/fixtures/neg_original.txt:1` | unslop-prose reference · neg original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/neg_transformed.txt:1` | unslop-prose reference · neg transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/anti_slop_register_with.txt:1` | unslop-prose reference · anti slop register with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/anti_slop_register_without.txt:1` | unslop-prose reference · anti slop register without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/conclusion_scaffold_with.txt:1` | unslop-prose reference · conclusion scaffold with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/conclusion_scaffold_without.txt:1` | unslop-prose reference · conclusion scaffold without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/constitutes_a_with.txt:1` | unslop-prose reference · constitutes a with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/constitutes_a_without.txt:1` | unslop-prose reference · constitutes a without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/emphasis_crutch_with.txt:1` | unslop-prose reference · emphasis crutch with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/emphasis_crutch_without.txt:1` | unslop-prose reference · emphasis crutch without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/false_agency_with.txt:1` | unslop-prose reference · false agency with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/false_agency_without.txt:1` | unslop-prose reference · false agency without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/functions_as_a_with.txt:1` | unslop-prose reference · functions as a with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/functions_as_a_without.txt:1` | unslop-prose reference · functions as a without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/harness_energy_with.txt:1` | unslop-prose reference · harness energy with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/harness_energy_without.txt:1` | unslop-prose reference · harness energy without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/hedge_stack_with.txt:1` | unslop-prose reference · hedge stack with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/hedge_stack_without.txt:1` | unslop-prose reference · hedge stack without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/jargon_leverage_with.txt:1` | unslop-prose reference · jargon leverage with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/jargon_leverage_without.txt:1` | unslop-prose reference · jargon leverage without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/macro_burstiness_with.md:1` | unslop-prose reference · macro burstiness with (pairs). | 3 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/macro_burstiness_without.md:1` | unslop-prose reference · macro burstiness without (pairs). | 3 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/macro_coda_with.md:1` | unslop-prose reference · macro coda with (pairs). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/macro_coda_without.md:1` | unslop-prose reference · macro coda without (pairs). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/manifest.json:1` | unslop-prose pairs data or configuration for manifest. | 71 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/negative_parallelism_with.txt:1` | unslop-prose reference · negative parallelism with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/negative_parallelism_without.txt:1` | unslop-prose reference · negative parallelism without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/reader_addressing_with.txt:1` | unslop-prose reference · reader addressing with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/reader_addressing_without.txt:1` | unslop-prose reference · reader addressing without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/rhetorical_question_with.txt:1` | unslop-prose reference · rhetorical question with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/rhetorical_question_without.txt:1` | unslop-prose reference · rhetorical question without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/significance_inflation_with.txt:1` | unslop-prose reference · significance inflation with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/significance_inflation_without.txt:1` | unslop-prose reference · significance inflation without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/throat_clearing_with.txt:1` | unslop-prose reference · throat clearing with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/throat_clearing_without.txt:1` | unslop-prose reference · throat clearing without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/vague_attribution_with.txt:1` | unslop-prose reference · vague attribution with (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pairs/vague_attribution_without.txt:1` | unslop-prose reference · vague attribution without (pairs). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/parity/canned_responses.json:1` | unslop-prose parity data or configuration for canned responses. | 64 |
| `.agents/skills/unslop-prose/evals/fixtures/parity/models_live.json:1` | unslop-prose parity data or configuration for models live. | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/parity/models_openweights.json:1` | unslop-prose parity data or configuration for models openweights. | 8 |
| `.agents/skills/unslop-prose/evals/fixtures/pres01_original.txt:1` | unslop-prose reference · pres01 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres01_transformed.txt:1` | unslop-prose reference · pres01 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres02_original.txt:1` | unslop-prose reference · pres02 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres02_transformed.txt:1` | unslop-prose reference · pres02 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres03_original.txt:1` | unslop-prose reference · pres03 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres03_transformed.txt:1` | unslop-prose reference · pres03 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres04_original.txt:1` | unslop-prose reference · pres04 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres04_transformed.txt:1` | unslop-prose reference · pres04 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres05_original.txt:1` | unslop-prose reference · pres05 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres05_transformed.txt:1` | unslop-prose reference · pres05 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres06_original.txt:1` | unslop-prose reference · pres06 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres06_transformed.txt:1` | unslop-prose reference · pres06 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres07_original.txt:1` | unslop-prose reference · pres07 original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/pres07_transformed.txt:1` | unslop-prose reference · pres07 transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/ref_dropped_original.txt:1` | unslop-prose reference · ref dropped original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/ref_dropped_transformed.txt:1` | unslop-prose reference · ref dropped transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/ref_kept_original.txt:1` | unslop-prose reference · ref kept original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/ref_kept_transformed.txt:1` | unslop-prose reference · ref kept transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/runner/check_contract_batch_coverage.py:1` | Prove family compaction cannot swallow new or strengthened eval rows. | 180 |
| `.agents/skills/unslop-prose/evals/fixtures/runner/check_parallel_isolation.py:1` | Prove serial subprocess cases finish before the parallel pool starts. | 99 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/01_linkedin.txt:1` | unslop-prose reference · 01 linkedin (ai). | 27 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/02_blog_intro.txt:1` | unslop-prose reference · 02 blog intro (ai). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/03_product_announcement.txt:1` | unslop-prose guide · Introducing FlowSync: The Future of Team Collaboration | 33 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/04_howto_guide.txt:1` | unslop-prose guide · How to Start a Morning Routine That Actually Sticks | 31 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/05_essay.txt:1` | unslop-prose guide · The Impact of Social Media on Modern Society | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/06_readme.txt:1` | unslop-prose guide · TaskMaster | 49 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/07_email.txt:1` | unslop-prose reference · 07 email (ai). | 26 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/08_listicle.txt:1` | unslop-prose guide · 7 Habits of Highly Productive People | 35 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/09_exec_summary.txt:1` | unslop-prose guide · Executive Summary: Market Expansion Strategy | 35 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/10_personal_story.txt:1` | unslop-prose reference · 10 personal story (ai). | 23 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/11_technical_explainer.txt:1` | unslop-prose guide · Understanding How Neural Networks Work | 35 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/ai/12_news_summary.txt:1` | unslop-prose guide · Tech Giant Unveils Ambitious Climate Plan | 27 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/01_linkedin.txt:1` | unslop-prose reference · 01 linkedin (human). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/02_blog_intro.txt:1` | unslop-prose reference · 02 blog intro (human). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/03_howto.txt:1` | unslop-prose guide · Replacing the thermostat on a 2009 Subaru Forester | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/04_essay.txt:1` | unslop-prose reference · 04 essay (human). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/05_readme.txt:1` | unslop-prose guide · qgrep | 33 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/06_email.txt:1` | unslop-prose reference · 06 email (human). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/07_personal_story.txt:1` | unslop-prose reference · 07 personal story (human). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/corpus/human/08_technical_explainer.txt:1` | unslop-prose guide · Why your database is slow and it's probably the N+1 | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/doctrine_reprise.md:1` | unslop-prose guide · unslop: Product Doctrine | 102 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/human_reference.json:1` | unslop-prose silhouette data or configuration for human reference. | 66 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/sil01_templated_essay.md:1` | unslop-prose reference · sil01 templated essay (silhouette). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/sil02_bursty_narrative.md:1` | unslop-prose reference · sil02 bursty narrative (silhouette). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/sil04_recap_loop.md:1` | unslop-prose reference · sil04 recap loop (silhouette). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/sil05_cue_deletion.md:1` | unslop-prose reference · sil05 cue deletion (silhouette). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/silhouette/sil08_two_paragraphs.md:1` | unslop-prose reference · sil08 two paragraphs (silhouette). | 3 |
| `.agents/skills/unslop-prose/evals/fixtures/skill/approx01_original.txt:1` | unslop-prose reference · approx01 original (skill). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/skill/disambig01_original.txt:1` | unslop-prose reference · disambig01 original (skill). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/skill/donoharm01_original.txt:1` | unslop-prose reference · donoharm01 original (skill). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/skill/donoharm02_original.txt:1` | unslop-prose reference · donoharm02 original (skill). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/skill/legal02_original.txt:1` | unslop-prose reference · legal02 original (skill). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/owner_every_single.md:1` | unslop-prose reference · owner every single (structure). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/owner_every_template.md:1` | unslop-prose reference · owner every template (structure). | 3 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct01_uniform_essay.md:1` | unslop-prose reference · struct01 uniform essay (structure). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct02_bursty_narrative.md:1` | unslop-prose reference · struct02 bursty narrative (structure). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct03_coda_essay.md:1` | unslop-prose reference · struct03 coda essay (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct04_concrete_end.md:1` | unslop-prose reference · struct04 concrete end (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct05_bold_listicle.md:1` | unslop-prose reference · struct05 bold listicle (structure). | 8 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct07_staccato.md:1` | unslop-prose reference · struct07 staccato (structure). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct09_connectives.md:1` | unslop-prose reference · struct09 connectives (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct10_varied_openers.md:1` | unslop-prose reference · struct10 varied openers (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct11_signpost.md:1` | unslop-prose reference · struct11 signpost (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct12_moderate_signpost.md:1` | unslop-prose reference · struct12 moderate signpost (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct13_opener_repetition.md:1` | unslop-prose reference · struct13 opener repetition (structure). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct14_participial.md:1` | unslop-prose reference · struct14 participial (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct15_one_closer.md:1` | unslop-prose reference · struct15 one closer (structure). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct16_parallel_enumeration.md:1` | unslop-prose reference · struct16 parallel enumeration (structure). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/structure/struct17_academic_roadmap.md:1` | unslop-prose reference · struct17 academic roadmap (structure). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/suggest/sugg01_seed.md:1` | unslop-prose reference · sugg01 seed (suggest). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/suggest/sugg02_soft.md:1` | unslop-prose reference · sugg02 soft (suggest). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/suggest/sugg03_oversized.json:1` | unslop-prose suggest data or configuration for sugg03 oversized. | 17 |
| `.agents/skills/unslop-prose/evals/fixtures/suggest/sugg04_accept.json:1` | unslop-prose suggest data or configuration for sugg04 accept. | 29 |
| `.agents/skills/unslop-prose/evals/fixtures/suggest/sugg05_overlap.json:1` | unslop-prose suggest data or configuration for sugg05 overlap. | 29 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/amara/doc1.md:1` | unslop-prose reference · doc1 (amara). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/amara/doc2.md:1` | unslop-prose reference · doc2 (amara). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/amara/doc3.md:1` | unslop-prose reference · doc3 (amara). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/amara/doc4.md:1` | unslop-prose reference · doc4 (amara). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/amara/doc5.md:1` | unslop-prose reference · doc5 (amara). | 17 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/boris/doc1.md:1` | unslop-prose reference · doc1 (boris). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/boris/doc2.md:1` | unslop-prose reference · doc2 (boris). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/boris/doc3.md:1` | unslop-prose reference · doc3 (boris). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/boris/doc4.md:1` | unslop-prose reference · doc4 (boris). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/boris/doc5.md:1` | unslop-prose reference · doc5 (boris). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/celia/doc1.md:1` | unslop-prose reference · doc1 (celia). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/celia/doc2.md:1` | unslop-prose reference · doc2 (celia). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/celia/doc3.md:1` | unslop-prose reference · doc3 (celia). | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/celia/doc4.md:1` | unslop-prose reference · doc4 (celia). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/authors/celia/doc5.md:1` | unslop-prose reference · doc5 (celia). | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/copy_lift.md:1` | unslop-prose reference · copy lift (voice). | 3 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp01.txt:1` | unslop-prose reference · imp01 (impostors). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp02.txt:1` | unslop-prose reference · imp02 (impostors). | 5 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp03.txt:1` | unslop-prose guide · Replacing the thermostat on a 2009 Subaru Forester | 13 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp04.txt:1` | unslop-prose reference · imp04 (impostors). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp05.txt:1` | unslop-prose guide · qgrep | 33 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp06.txt:1` | unslop-prose reference · imp06 (impostors). | 15 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp07.txt:1` | unslop-prose reference · imp07 (impostors). | 9 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp08.txt:1` | unslop-prose guide · Why your database is slow and it's probably the N+1 | 11 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp09.md:1` | unslop-prose reference · imp09 (impostors). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp10.md:1` | unslop-prose reference · imp10 (impostors). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp11.md:1` | unslop-prose reference · imp11 (impostors). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/impostors/imp12.md:1` | unslop-prose reference · imp12 (impostors). | 7 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/profiles/amara.json:1` | unslop-prose profiles data or configuration for amara. | 2951 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/profiles/boris.json:1` | unslop-prose profiles data or configuration for boris. | 3157 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/profiles/celia.json:1` | unslop-prose profiles data or configuration for celia. | 3142 |
| `.agents/skills/unslop-prose/evals/fixtures/voice/stuffed_boris_for_amara.md:1` | unslop-prose reference · stuffed boris for amara (voice). | 44 |
| `.agents/skills/unslop-prose/evals/fixtures/wiki/snapshot.wikitext:1` | unslop-prose reference · snapshot (wiki). | 53 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_and_or_original.txt:1` | unslop-prose reference · wp3 and or original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_and_or_transformed.txt:1` | unslop-prose reference · wp3 and or transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_api_drop_original.txt:1` | unslop-prose reference · wp3 api drop original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_api_drop_transformed.txt:1` | unslop-prose reference · wp3 api drop transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_curly_quote_changed_original.txt:1` | unslop-prose reference · wp3 curly quote changed original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_curly_quote_changed_transformed.txt:1` | unslop-prose reference · wp3 curly quote changed transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_curly_quote_restyle_original.txt:1` | unslop-prose reference · wp3 curly quote restyle original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_curly_quote_restyle_transformed.txt:1` | unslop-prose reference · wp3 curly quote restyle transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_exception_dropped_original.txt:1` | unslop-prose reference · wp3 exception dropped original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_exception_dropped_transformed.txt:1` | unslop-prose reference · wp3 exception dropped transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_magnitude_numeric_original.txt:1` | unslop-prose reference · wp3 magnitude numeric original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_magnitude_numeric_transformed.txt:1` | unslop-prose reference · wp3 magnitude numeric transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_magnitude_swap_original.txt:1` | unslop-prose reference · wp3 magnitude swap original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_magnitude_swap_transformed.txt:1` | unslop-prose reference · wp3 magnitude swap transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_modal_strengthen_original.txt:1` | unslop-prose reference · wp3 modal strengthen original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_modal_strengthen_transformed.txt:1` | unslop-prose reference · wp3 modal strengthen transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_modal_survives_original.txt:1` | unslop-prose reference · wp3 modal survives original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_modal_survives_transformed.txt:1` | unslop-prose reference · wp3 modal survives transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_overedit_original.txt:1` | unslop-prose reference · wp3 overedit original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_overedit_transformed.txt:1` | unslop-prose reference · wp3 overedit transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_proper_misspell_original.txt:1` | unslop-prose reference · wp3 proper misspell original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_proper_misspell_transformed.txt:1` | unslop-prose reference · wp3 proper misspell transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_proper_reorder_original.txt:1` | unslop-prose reference · wp3 proper reorder original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_proper_reorder_transformed.txt:1` | unslop-prose reference · wp3 proper reorder transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_quarter_reword_original.txt:1` | unslop-prose reference · wp3 quarter reword original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_quarter_reword_transformed.txt:1` | unslop-prose reference · wp3 quarter reword transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_quarter_swap_original.txt:1` | unslop-prose reference · wp3 quarter swap original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_quarter_swap_transformed.txt:1` | unslop-prose reference · wp3 quarter swap transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_range_reword_original.txt:1` | unslop-prose reference · wp3 range reword original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_range_reword_transformed.txt:1` | unslop-prose reference · wp3 range reword transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_range_truncated_original.txt:1` | unslop-prose reference · wp3 range truncated original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_range_truncated_transformed.txt:1` | unslop-prose reference · wp3 range truncated transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_reorder_original.txt:1` | unslop-prose reference · wp3 reorder original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_reorder_transformed.txt:1` | unslop-prose reference · wp3 reorder transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_strict_neg_original.txt:1` | unslop-prose reference · wp3 strict neg original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_strict_neg_transformed.txt:1` | unslop-prose reference · wp3 strict neg transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_time_reword_original.txt:1` | unslop-prose reference · wp3 time reword original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_time_reword_transformed.txt:1` | unslop-prose reference · wp3 time reword transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_time_swap_original.txt:1` | unslop-prose reference · wp3 time swap original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_time_swap_transformed.txt:1` | unslop-prose reference · wp3 time swap transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_family_original.txt:1` | unslop-prose reference · wp3 unit family original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_family_swapped.txt:1` | unslop-prose reference · wp3 unit family swapped (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_family_transformed.txt:1` | unslop-prose reference · wp3 unit family transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_swap_original.txt:1` | unslop-prose reference · wp3 unit swap original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_swap_transformed.txt:1` | unslop-prose reference · wp3 unit swap transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_synonym_original.txt:1` | unslop-prose reference · wp3 unit synonym original (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/fixtures/wp3_unit_synonym_transformed.txt:1` | unslop-prose reference · wp3 unit synonym transformed (fixtures). | 1 |
| `.agents/skills/unslop-prose/evals/golden/contrib_report.md:1` | unslop-prose guide · Add significance_inflation pattern: durable bridge | 48 |
| `.agents/skills/unslop-prose/evals/kata_add_pattern.py:1` | Rehearse the add-a-pattern procedure and prove each safety net fires in order. | 157 |
| `.agents/skills/unslop-prose/evals/mimic_stats.py:1` | Paired small-sample statistics for mimic candidate comparisons. | 172 |
| `.agents/skills/unslop-prose/evals/model_generate.py:1` | Text generation adapter for writing pipelines and paired product evaluations. | 374 |
| `.agents/skills/unslop-prose/evals/run_adversarial.py:1` | Runner for the deterministic (target=="script") cases in adversarial-evals.json. | 848 |
| `.agents/skills/unslop-prose/evals/run_behavioral.sh:1` | unslop-prose script for run behavioral. | 154 |
| `.agents/skills/unslop-prose/evals/run_local.py:1` | Local runner for the behavioral harness: turn prepared tasks into output.md | 382 |
| `.agents/skills/unslop-prose/evals/run_mimic_refine.py:1` | Iterative ′′--refine′′ loop for the mimic feature (formerly the onslaught | 468 |
| `.agents/skills/unslop-prose/evals/run_model_parity.py:1` | Model-parity harness for the two model-dependent product surfaces. | 664 |
| `.agents/skills/unslop-prose/evals/run_structure_climb.py:1` | Macro-structure hill-climb: generate -&gt; scan -&gt; targeted directives -&gt; regenerate. | 542 |
| `.agents/skills/unslop-prose/evals/shared-benchmark.json:1` | unslop-prose evals data or configuration for shared benchmark. | 639 |
| `.agents/skills/unslop-prose/plans/001-python-floor.md:1` | unslop-prose guide · Plan 001: Make the advertised Python 3.8+ floor true, and test it in CI | 189 |
| `.agents/skills/unslop-prose/plans/002-input-encoding-robustness.md:1` | unslop-prose guide · Plan 002: Harden every input surface against bad bytes and unreadable files | 202 |
| `.agents/skills/unslop-prose/plans/003-contribute-slug-and-redos.md:1` | unslop-prose guide · Plan 003: Validate contribute's pattern-name slug and fix the exclamation ReDoS | 181 |
| `.agents/skills/unslop-prose/plans/004-eval-suite-self-validation.md:1` | unslop-prose guide · Plan 004: Give the eval suite a schema gate and drive CI from the gate matrix | 213 |
| `.agents/skills/unslop-prose/plans/005-scan-offsets-and-containment.md:1` | unslop-prose guide · Plan 005: Compute violation offsets once, correctly, and make containment linear | 200 |
| `.agents/skills/unslop-prose/plans/006-silhouette-english-decline.md:1` | unslop-prose guide · Plan 006: Give silhouette_scan the same English-decline behavior as its sibling scanners | 171 |
| `.agents/skills/unslop-prose/plans/007-wiki-sync-fixtures.md:1` | unslop-prose guide · Plan 007: Put wiki_sync's parser under eval coverage with an offline fixture | 140 |
| `.agents/skills/unslop-prose/plans/008-shared-prose-view.md:1` | unslop-prose guide · Plan 008: Unify the drifted prose-view helpers shared by the structural scanners | 153 |
| `.agents/skills/unslop-prose/plans/009-import-seam-convention.md:1` | unslop-prose guide · Plan 009: Standardize the check-script import seam and document it | 125 |
| `.agents/skills/unslop-prose/plans/010-dx-polish.md:1` | unslop-prose guide · Plan 010: DX polish — real --help on three scripts, and a lint baseline that matches the noqa markers | 135 |
| `.agents/skills/unslop-prose/plans/011-inprocess-eval-runner.md:1` | unslop-prose guide · Plan 011: Cut suite runtime by dispatching scanner cases in-process | 162 |
| `.agents/skills/unslop-prose/plans/012-mimic-live-fidelity-eval.md:1` | unslop-prose guide · Plan 012: Design and run the first live mimic-fidelity evaluation (spike) | 150 |
| `.agents/skills/unslop-prose/plans/013-adversarial-refresh-procedure.md:1` | unslop-prose guide · Plan 013: Make the adversarial-refresh promise operational (procedure + staleness signal + decision record) | 151 |
| `.agents/skills/unslop-prose/plans/014-contributor-onramp.md:1` | unslop-prose guide · Plan 014: Give the contribute flywheel a human on-ramp | 142 |
| `.agents/skills/unslop-prose/plans/015-per-author-silhouette-spike.md:1` | unslop-prose guide · Plan 015: Spike — can per-author silhouette references be stable enough to ship? | 139 |
| `.agents/skills/unslop-prose/plans/015-report-silhouette-stability.md:1` | unslop-prose guide · Report 015: Can per-author silhouette references be stable enough to ship? | 229 |
| `.agents/skills/unslop-prose/plans/README.md:1` | unslop-prose guide · Implementation Plans | 105 |
| `.agents/skills/unslop-prose/plans/scratch/015-silhouette-stability.py:1` | Spike harness for Plan 015: per-author silhouette reference stability. | 382 |
| `.agents/skills/unslop-prose/presets/crisp-human.md:1` | unslop-prose guide · Preset: Crisp Human | 27 |
| `.agents/skills/unslop-prose/presets/expert-human.md:1` | unslop-prose guide · Preset: Expert Human | 120 |
| `.agents/skills/unslop-prose/presets/story-lean.md:1` | unslop-prose guide · Preset: Story Lean | 136 |
| `.agents/skills/unslop-prose/presets/warm-human.md:1` | unslop-prose guide · Preset: Warm Human | 121 |
| `.agents/skills/unslop-prose/references/calibrate.md:1` | unslop-prose guide · Teach Calibration Game (A/B Preference Elicitation) | 122 |
| `.agents/skills/unslop-prose/references/commands/cleanup.md:1` | unslop-prose guide · /unslop cleanup | 59 |
| `.agents/skills/unslop-prose/references/commands/contribute.md:1` | unslop-prose guide · /unslop contribute | 51 |
| `.agents/skills/unslop-prose/references/commands/mimic.md:1` | unslop-prose guide · /unslop mimic | 66 |
| `.agents/skills/unslop-prose/references/commands/rewrite.md:1` | unslop-prose guide · /unslop rewrite | 49 |
| `.agents/skills/unslop-prose/references/commands/teach.md:1` | unslop-prose guide · /unslop teach | 77 |
| `.agents/skills/unslop-prose/references/contribute.md:1` | unslop-prose guide · Contributing a New AI-ism — internals | 106 |
| `.agents/skills/unslop-prose/references/core-contract.md:1` | unslop-prose guide · UNSLOP core rewrite contract | 95 |
| `.agents/skills/unslop-prose/references/edit-library.md:1` | unslop-prose guide · Edit Library | 415 |
| `.agents/skills/unslop-prose/references/fact-preservation.md:1` | unslop-prose guide · Fact Preservation Rules | 169 |
| `.agents/skills/unslop-prose/references/harvest.md:1` | unslop-prose guide · Harvesting Voice Samples — internals | 41 |
| `.agents/skills/unslop-prose/references/maintenance.md:1` | unslop-prose guide · Maintenance Procedures | 91 |
| `.agents/skills/unslop-prose/references/mimic.md:1` | unslop-prose guide · Teach & Mimic — internals | 194 |
| `.agents/skills/unslop-prose/references/packs/manifest.json:1` | unslop-prose packs data or configuration for manifest. | 75 |
| `.agents/skills/unslop-prose/references/packs/pack-facts.md:1` | unslop-prose guide · Pack: Facts | 28 |
| `.agents/skills/unslop-prose/references/packs/pack-phrases-core.md:1` | unslop-prose guide · Pack: Phrases Core | 30 |
| `.agents/skills/unslop-prose/references/packs/pack-register-guards.md:1` | unslop-prose guide · Pack: Register Guards | 30 |
| `.agents/skills/unslop-prose/references/packs/pack-structure.md:1` | unslop-prose guide · Pack: Structure | 31 |
| `.agents/skills/unslop-prose/references/packs/pack-voice.md:1` | unslop-prose guide · Pack: Voice | 33 |
| `.agents/skills/unslop-prose/references/personality-guide.md:1` | unslop-prose guide · Personality & Voice Guide | 110 |
| `.agents/skills/unslop-prose/references/pipeline.md:1` | unslop-prose guide · Tiered Execution Pipeline | 365 |
| `.agents/skills/unslop-prose/references/refresh.md:1` | unslop-prose guide · Adversarial refresh | 90 |
| `.agents/skills/unslop-prose/references/rewrite-examples.md:1` | unslop-prose guide · Rewrite examples | 17 |
| `.agents/skills/unslop-prose/references/rubric.md:1` | unslop-prose guide · Scoring Rubric | 171 |
| `.agents/skills/unslop-prose/references/taboo-phrases.md:1` | unslop-prose guide · Taboo Phrases Reference | 1183 |
| `.agents/skills/unslop-prose/ruff.toml:1` | unslop-prose unslop-prose data or configuration for ruff. | 58 |
| `.agents/skills/unslop-prose/scripts/_lang.py:1` | Shared cheap English-detection helpers for banned_phrase_scan.py, | 106 |
| `.agents/skills/unslop-prose/scripts/banned_phrase_scan.py:1` | Scan text for AI-isms and banned phrases. | 784 |
| `.agents/skills/unslop-prose/scripts/calibrate_pairs.py:1` | Deterministic dimension-controlled pair generation for the teach calibration game. | 580 |
| `.agents/skills/unslop-prose/scripts/calibrate_score.py:1` | Aggregate a teach-calibration preferences JSONL into per-dimension confidence, | 273 |
| `.agents/skills/unslop-prose/scripts/check_packs.py:1` | Validate tiered detector pack integrity. | 80 |
| `.agents/skills/unslop-prose/scripts/check_suggestions.py:1` | Contract gates for co-writer suggestions. | 225 |
| `.agents/skills/unslop-prose/scripts/contribute.py:1` | Offline contribution scaffolder for new unslop AI-isms. | 373 |
| `.agents/skills/unslop-prose/scripts/diff_check.py:1` | Check change percentage between original and transformed text. | 139 |
| `.agents/skills/unslop-prose/scripts/extract_constraints.py:1` | Extract must-preserve constraints from input text. | 201 |
| `.agents/skills/unslop-prose/scripts/harvest_classify.py:1` | Classify harvested candidates into situation/register coverage cells. | 223 |
| `.agents/skills/unslop-prose/scripts/harvest_samples.py:1` | Harvest user-authored writing samples from transcripts and declared folders. | 534 |
| `.agents/skills/unslop-prose/scripts/readability_metrics.py:1` | Calculate readability metrics for transformed text. | 295 |
| `.agents/skills/unslop-prose/scripts/refresh_status.py:1` | Report staleness of the three inputs the adversarial-refresh promise depends | 154 |
| `.agents/skills/unslop-prose/scripts/silhouette_scan.py:1` | Scan prose for discourse-level silhouette AI-writing patterns. | 390 |
| `.agents/skills/unslop-prose/scripts/structure_scan.py:1` | Scan prose for macro-structure AI-writing patterns. | 322 |
| `.agents/skills/unslop-prose/scripts/suggest.py:1` | Co-writer suggestion mode: emit LSP-style structured edit suggestions. | 211 |
| `.agents/skills/unslop-prose/scripts/validate_preservation.py:1` | Validate that all must-preserve constraints survived transformation. | 409 |
| `.agents/skills/unslop-prose/scripts/voice_card.py:1` | Distill a voice profile + samples into a LAYERED, pack-sized style card. | 496 |
| `.agents/skills/unslop-prose/scripts/voice_profile.py:1` | Build deterministic stylometric voice profiles. | 194 |
| `.agents/skills/unslop-prose/scripts/voice_score.py:1` | Score a candidate against a voice profile. | 271 |
| `.agents/skills/unslop-prose/scripts/wiki_sync.py:1` | Sync unslop rules with Wikipedia's "Signs of AI writing" page. | 479 |
| `.agents/skills/unslop-ui/SKILL.md:1` | unslop-ui guide · Unslop | 233 |
| `.agents/skills/unslop-ui/agents/openai.yaml:1` | unslop-ui agent display metadata and defaults. | 4 |
| `.agents/skills/unslop-ui/references/effects.md:1` | unslop-ui guide · Effects | 113 |
| `.agents/skills/unslop-ui/references/refs.md:1` | unslop-ui guide · References | 17 |
| `.agents/skills/unslop-ui/references/refs/beacon-engraving.webp` | Illustration for unslop-ui / beacon engraving. | 569,124 B |
| `.agents/skills/unslop-ui/references/refs/meadow-3d.webp` | Illustration for unslop-ui / meadow 3d. | 286,608 B |
| `.agents/skills/unslop-ui/references/refs/story-dashboard-frames.webp` | Illustration for unslop-ui / story dashboard frames. | 187,334 B |
| `.agents/skills/unslop-ui/references/refs/unslop-dashboard-after.webp` | Illustration for unslop-ui / unslop dashboard after. | 74,724 B |
| `.agents/skills/unslop-ui/references/refs/unslop-hero-after.webp` | Illustration for unslop-ui / unslop hero after. | 223,664 B |
| `.agents/skills/unslop-ui/references/signs.md:1` | unslop-ui guide · Signs of slop | 103 |
| `.agents/skills/unslop-ui/references/tokens.md:1` | unslop-ui guide · Tokens | 135 |
| `.agents/skills/unslop-ui/references/visuals.md:1` | unslop-ui guide · Visuals | 84 |
| `.agents/skills/unslop-ui/scripts/snapshot.mjs:1` | unslop-ui script for snapshot · browserKit. | 150 |
| `.agents/skills/unslop-ui/scripts/story.mjs:1` | unslop-ui script for story · browserKit, letters, layer, put. | 461 |
| `.agents/skills/unslop/SKILL.md:1` | unslop guide · Unslop | 233 |
| `.agents/skills/unslop/agents/openai.yaml:1` | unslop agent display metadata and defaults. | 4 |
| `.agents/skills/unslop/references/effects.md:1` | unslop guide · Effects | 113 |
| `.agents/skills/unslop/references/refs.md:1` | unslop guide · References | 17 |
| `.agents/skills/unslop/references/refs/beacon-engraving.webp` | Illustration for unslop / beacon engraving. | 569,124 B |
| `.agents/skills/unslop/references/refs/meadow-3d.webp` | Illustration for unslop / meadow 3d. | 286,608 B |
| `.agents/skills/unslop/references/refs/story-dashboard-frames.webp` | Illustration for unslop / story dashboard frames. | 187,334 B |
| `.agents/skills/unslop/references/refs/unslop-dashboard-after.webp` | Illustration for unslop / unslop dashboard after. | 74,724 B |
| `.agents/skills/unslop/references/refs/unslop-hero-after.webp` | Illustration for unslop / unslop hero after. | 223,664 B |
| `.agents/skills/unslop/references/signs.md:1` | unslop guide · Signs of slop | 103 |
| `.agents/skills/unslop/references/tokens.md:1` | unslop guide · Tokens | 135 |
| `.agents/skills/unslop/references/visuals.md:1` | unslop guide · Visuals | 84 |
| `.agents/skills/unslop/scripts/snapshot.mjs:1` | unslop script for snapshot · browserKit. | 150 |
| `.agents/skills/unslop/scripts/story.mjs:1` | unslop script for story · browserKit, letters, layer, put. | 461 |
| `.agents/skills/using-agent-skills/SKILL.md:1` | using-agent-skills guide · Using Agent Skills | 192 |
| `.agents/skills/using-git-worktrees/SKILL.md:1` | using-git-worktrees guide · Using Git Worktrees | 167 |
| `.agents/skills/using-superpowers/SKILL.md:1` | using-superpowers guide · The Rule | 65 |
| `.agents/skills/using-superpowers/references/antigravity-tools.md:1` | using-superpowers guide · Antigravity CLI (′agy′) Tool Mapping | 23 |
| `.agents/skills/using-superpowers/references/claude-code-tools.md:1` | using-superpowers guide · Claude Code Tool Notes | 29 |
| `.agents/skills/using-superpowers/references/codex-tools.md:1` | using-superpowers guide · Subagent dispatch requires multi-agent support | 108 |
| `.agents/skills/using-superpowers/references/gemini-tools.md:1` | using-superpowers guide · Gemini CLI Tool Mapping | 63 |
| `.agents/skills/using-superpowers/references/hermes-tools.md:1` | using-superpowers guide · Hermes Agent Tool Mapping | 56 |
| `.agents/skills/using-superpowers/references/muse-tools.md:1` | using-superpowers guide · Muse Tool Mapping | 35 |
| `.agents/skills/using-superpowers/references/pi-tools.md:1` | using-superpowers guide · Pi Tool Mapping | 16 |
| `.agents/skills/verification-before-completion/SKILL.md:1` | verification-before-completion guide · Verification Before Completion | 120 |
| `.agents/skills/wait-what/SKILL.md:1` | wait-what reference · SKILL (wait-what). | 7 |
| `.agents/skills/wait-what/agents/openai.yaml:1` | wait-what agent display metadata and defaults. | 5 |
| `.agents/skills/wayfinder/SKILL.md:1` | wayfinder guide · Plan, don't do | 128 |
| `.agents/skills/wayfinder/agents/openai.yaml:1` | wayfinder agent display metadata and defaults. | 5 |
| `.agents/skills/web-artifacts-builder/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/web-artifacts-builder/SKILL.md:1` | web-artifacts-builder guide · Web Artifacts Builder | 74 |
| `.agents/skills/web-artifacts-builder/scripts/bundle-artifact.sh:1` | web-artifacts-builder script for bundle artifact. | 54 |
| `.agents/skills/web-artifacts-builder/scripts/init-artifact.sh:1` | web-artifacts-builder script for init artifact. | 322 |
| `.agents/skills/web-artifacts-builder/scripts/shadcn-components.tar.gz` | Compressed data for web-artifacts-builder / shadcn components.tar. | 19,967 B |
| `.agents/skills/webapp-testing/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 202 |
| `.agents/skills/webapp-testing/SKILL.md:1` | webapp-testing guide · Web Application Testing | 96 |
| `.agents/skills/webapp-testing/examples/console_logging.py:1` | webapp-testing script for console logging · handle_console_message. | 35 |
| `.agents/skills/webapp-testing/examples/element_discovery.py:1` | webapp-testing script for element discovery. | 40 |
| `.agents/skills/webapp-testing/examples/static_html_automation.py:1` | webapp-testing script for static html automation. | 33 |
| `.agents/skills/webapp-testing/scripts/with_server.py:1` | Start one or more servers, wait for them to be ready, run a command, then clean up. | 106 |
| `.agents/skills/wizard/SKILL.md:1` | wizard guide · Wizard | 44 |
| `.agents/skills/wizard/agents/openai.yaml:1` | wizard agent display metadata and defaults. | 3 |
| `.agents/skills/wizard/template.sh:1` | wizard script for template. | 223 |
| `.agents/skills/writing-beats/SKILL.md:1` | writing-beats guide · Grounding | 67 |
| `.agents/skills/writing-beats/agents/openai.yaml:1` | writing-beats agent display metadata and defaults. | 5 |
| `.agents/skills/writing-for-agents/SKILL-MECHANICS.md:1` | writing-for-agents guide · Skill mechanics | 22 |
| `.agents/skills/writing-for-agents/SKILL.md:1` | writing-for-agents guide · Context pointers | 81 |
| `.agents/skills/writing-for-agents/agents/openai.yaml:1` | writing-for-agents agent display metadata and defaults. | 3 |
| `.agents/skills/writing-fragments/SKILL.md:1` | writing-fragments guide · What is a fragment | 79 |
| `.agents/skills/writing-fragments/agents/openai.yaml:1` | writing-fragments agent display metadata and defaults. | 5 |
| `.agents/skills/writing-plans/SKILL.md:1` | writing-plans guide · Writing Plans | 204 |
| `.agents/skills/writing-shape/SKILL.md:1` | writing-shape guide · The loop | 79 |
| `.agents/skills/writing-shape/agents/openai.yaml:1` | writing-shape agent display metadata and defaults. | 5 |
| `.agents/skills/writing-skills/SKILL.md:1` | writing-skills guide · Writing Skills | 681 |
| `.agents/skills/writing-skills/anthropic-best-practices.md:1` | writing-skills guide · Skill authoring best practices | 1150 |
| `.agents/skills/writing-skills/examples/CLAUDE_MD_TESTING.md:1` | writing-skills guide · Testing CLAUDE.md / AGENTS.md Graphify Documentation | 199 |
| `.agents/skills/writing-skills/graphviz-conventions.dot:1` | writing-skills writing-skills supporting .dot file for graphviz conventions. | 172 |
| `.agents/skills/writing-skills/persuasion-principles.md:1` | writing-skills guide · Persuasion Principles for Skill Design | 187 |
| `.agents/skills/writing-skills/render-graphs.js:1` | writing-skills script for render graphs · extractDotBlocks, extractGraphBody, combineGraphs, renderToSvg. | 169 |
| `.agents/skills/writing-skills/testing-skills-with-subagents.md:1` | writing-skills guide · Testing Skills With Subagents | 384 |
| `.agents/skills/xlsx/LICENSE.txt:1` | Usage and redistribution terms for LICENSE. | 30 |
| `.agents/skills/xlsx/SKILL.md:1` | xlsx guide · XLSX creation, editing, and analysis | 99 |
| `.agents/skills/xlsx/scripts/office/helpers/__init__.py:1` | xlsx utility implementing opc_target, rels_source_part, part_text, rendered_text, safe_extract. | 111 |
| `.agents/skills/xlsx/scripts/office/helpers/pptx_chart.py:1` | Find chart XML that PowerPoint refuses but the schema accepts. | 170 |
| `.agents/skills/xlsx/scripts/office/helpers/pptx_slide.py:1` | Pick the slide-XML schema errors PowerPoint refuses the file over. | 60 |
| `.agents/skills/xlsx/scripts/office/helpers/pptx_theme.py:1` | Find masters sharing a theme part in the way PowerPoint refuses to open. | 114 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-chart.xsd:1` | XML schema for dml chart in ISO-IEC29500-4_2016. | 1499 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-chartDrawing.xsd:1` | XML schema for dml chartDrawing in ISO-IEC29500-4_2016. | 146 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-diagram.xsd:1` | XML schema for dml diagram in ISO-IEC29500-4_2016. | 1085 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-lockedCanvas.xsd:1` | XML schema for dml lockedCanvas in ISO-IEC29500-4_2016. | 11 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-main.xsd:1` | XML schema for dml main in ISO-IEC29500-4_2016. | 3081 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-picture.xsd:1` | XML schema for dml picture in ISO-IEC29500-4_2016. | 23 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-spreadsheetDrawing.xsd:1` | XML schema for dml spreadsheetDrawing in ISO-IEC29500-4_2016. | 185 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-wordprocessingDrawing.xsd:1` | XML schema for dml wordprocessingDrawing in ISO-IEC29500-4_2016. | 287 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/pml.xsd:1` | XML schema for pml in ISO-IEC29500-4_2016. | 1676 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-additionalCharacteristics.xsd:1` | XML schema for shared additionalCharacteristics in ISO-IEC29500-4_2016. | 28 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-bibliography.xsd:1` | XML schema for shared bibliography in ISO-IEC29500-4_2016. | 144 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-commonSimpleTypes.xsd:1` | XML schema for shared commonSimpleTypes in ISO-IEC29500-4_2016. | 174 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlDataProperties.xsd:1` | XML schema for shared customXmlDataProperties in ISO-IEC29500-4_2016. | 25 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlSchemaProperties.xsd:1` | XML schema for shared customXmlSchemaProperties in ISO-IEC29500-4_2016. | 18 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesCustom.xsd:1` | XML schema for shared documentPropertiesCustom in ISO-IEC29500-4_2016. | 59 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesExtended.xsd:1` | XML schema for shared documentPropertiesExtended in ISO-IEC29500-4_2016. | 56 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-documentPropertiesVariantTypes.xsd:1` | XML schema for shared documentPropertiesVariantTypes in ISO-IEC29500-4_2016. | 195 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-math.xsd:1` | XML schema for shared math in ISO-IEC29500-4_2016. | 582 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-relationshipReference.xsd:1` | XML schema for shared relationshipReference in ISO-IEC29500-4_2016. | 25 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/sml.xsd:1` | XML schema for sml in ISO-IEC29500-4_2016. | 4439 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-main.xsd:1` | XML schema for vml main in ISO-IEC29500-4_2016. | 570 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-officeDrawing.xsd:1` | XML schema for vml officeDrawing in ISO-IEC29500-4_2016. | 509 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-presentationDrawing.xsd:1` | XML schema for vml presentationDrawing in ISO-IEC29500-4_2016. | 12 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-spreadsheetDrawing.xsd:1` | XML schema for vml spreadsheetDrawing in ISO-IEC29500-4_2016. | 108 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-wordprocessingDrawing.xsd:1` | XML schema for vml wordprocessingDrawing in ISO-IEC29500-4_2016. | 96 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/wml.xsd:1` | XML schema for wml in ISO-IEC29500-4_2016. | 3646 |
| `.agents/skills/xlsx/scripts/office/schemas/ISO-IEC29500-4_2016/xml.xsd:1` | XML schema for xml in ISO-IEC29500-4_2016. | 116 |
| `.agents/skills/xlsx/scripts/office/schemas/ecma/fouth-edition/opc-contentTypes.xsd:1` | XML schema for opc contentTypes in fouth-edition. | 42 |
| `.agents/skills/xlsx/scripts/office/schemas/ecma/fouth-edition/opc-coreProperties.xsd:1` | XML schema for opc coreProperties in fouth-edition. | 50 |
| `.agents/skills/xlsx/scripts/office/schemas/ecma/fouth-edition/opc-digSig.xsd:1` | XML schema for opc digSig in fouth-edition. | 49 |
| `.agents/skills/xlsx/scripts/office/schemas/ecma/fouth-edition/opc-relationships.xsd:1` | XML schema for opc relationships in fouth-edition. | 33 |
| `.agents/skills/xlsx/scripts/office/schemas/mce/mc.xsd:1` | XML schema for mc in mce. | 75 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-2010.xsd:1` | XML schema for wml 2010 in microsoft. | 560 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-2012.xsd:1` | XML schema for wml 2012 in microsoft. | 67 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-2018.xsd:1` | XML schema for wml 2018 in microsoft. | 14 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-cex-2018.xsd:1` | XML schema for wml cex 2018 in microsoft. | 20 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-cid-2016.xsd:1` | XML schema for wml cid 2016 in microsoft. | 13 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-sdtdatahash-2020.xsd:1` | XML schema for wml sdtdatahash 2020 in microsoft. | 4 |
| `.agents/skills/xlsx/scripts/office/schemas/microsoft/wml-symex-2015.xsd:1` | XML schema for wml symex 2015 in microsoft. | 8 |
| `.agents/skills/xlsx/scripts/office/soffice.py:1` | Helper for running LibreOffice (soffice) in environments where AF_UNIX | 192 |
| `.agents/skills/xlsx/scripts/office/validate.py:1` | Command line tool to validate Office document XML files against XSD schemas and tracked changes. | 173 |
| `.agents/skills/xlsx/scripts/office/validators/__init__.py:1` | Validation modules for Word document processing. | 15 |
| `.agents/skills/xlsx/scripts/office/validators/base.py:1` | Base validator with common validation logic for document files. | 875 |
| `.agents/skills/xlsx/scripts/office/validators/docx.py:1` | Validator for Word document XML files against XSD schemas. | 466 |
| `.agents/skills/xlsx/scripts/office/validators/pptx.py:1` | Validator for PowerPoint presentation XML files against XSD schemas. | 441 |
| `.agents/skills/xlsx/scripts/office/validators/redlining.py:1` | Validator for tracked changes in Word documents. | 299 |
| `.agents/skills/xlsx/scripts/recalc.py:1` | Excel Formula Recalculation Script | 308 |

</details>

### Core modules, inputs, outputs and dependencies

| Contract | Input → result and coupling |
|---|---|
| Domain | `src/context/AppContext.tsx:58` defines Chapter, syllabus, habits, metrics, goals, todos, practice, history and notifications. `src/context/AppContext.tsx:1269` exposes values and mutations through `src/context/AppContext.tsx:4057`. `src/lib/backlog/types.ts:28` and `src/lib/coach/types.ts:184` are distinct planning and diagnostic schemas. |
| Persistence | UID → scoped keys (`src/context/AppContext.tsx:696`). Snapshot pair → merged state, upload decision and recency flag (`src/lib/sync/reconciliation.ts:715`). Untrusted JSON → sanitized data or validation failure (`src/lib/sync/backupSchema.ts:146`). UID and snapshot → queued boolean result (`src/lib/firebase.ts:267`). |
| Work | Toggle plus todo list and syllabus → revised tasks, chapter progress and first-completion reward (`src/lib/taskContract.ts:45`, `src/lib/taskContract.ts:164`). Schedule window, day, duration and occupied slots → local start/end (`src/lib/studyBlock.ts:264`). |
| Planning | Subjects and settings → metrics, plan → dated roadmap → Todo list (`src/lib/backlog/engine.ts:68`, `src/lib/backlog/engine.ts:226`, `src/lib/backlog/engine.ts:522`). Plan and live lists → replacement candidates, remote operations, counts and abort flag (`src/lib/backlog/syncRoadmap.ts:466`). |
| Coaching | Activity → adapter → history normalization, day baselines, trajectory, sleep tier, chapter evidence, intervention selection and report validation (`src/lib/coach/adapters/appContextAdapter.ts:109`, `src/lib/coach/engine.ts:41`, `src/lib/coach/engine.ts:164`). The older compatibility report also computes a separate explanation (`src/lib/coach/engine.ts:199`). |
| AI | App context → sanitized prompt plus summaries → cached briefing or conversation reply (`src/hooks/useAiMentor.ts:20`, `src/lib/ai/studentContextBuilder.ts:213`, `src/lib/ai/aiMentorClient.ts:183`). Chat history caps at 35 threads and 100 messages per thread (`src/lib/ai/chatHistoryStore.ts:26`). |

#### HTTP contract matrix

Paths in the Google group below share `/api/auth/google`. Each route has two implementations. Express installs the group at `server.ts:515`. Express and Vercel use 512 KiB body limits and nominal 100 general / 60 AI requests per 15 minutes (`server.ts:402`, `server.ts:503`, `api/index.ts:466`, `api/index.ts:583`). The Vercel map is instance-local.

| Method and route | Inputs → output | Express / Vercel | Caller |
|---|---|---|---|
| GET /api/health | none → status and mode | `server.ts:612` / `api/index.ts:1037` | host probe |
| GET Google /config | origin, optional client → availability, client and redirect | `server.ts:211` / `api/index.ts:1340` | `src/lib/firebase.ts:440` |
| GET Google /callback or /api/auth/callback | code, state, error → callback HTML | `server.ts:380`, `server.ts:516` / `api/index.ts:1362` | provider return, `src/lib/server/authSecurity.ts:163` |
| POST Google /exchange | code, client, redirect and verifier → access result and refresh handling | `server.ts:243` / `api/index.ts:1374` | `src/lib/firebase.ts:988` |
| POST Google /refresh | cookie or native refresh data → refreshed access | `server.ts:304` / `api/index.ts:1441` | `src/lib/firebase.ts:926` |
| POST Google /logout | session → expired cookie | `server.ts:357` / `api/index.ts:1493` | `src/lib/firebase.ts:584` |
| POST /api/ai/test | supplied key → model test result or classified error | `server.ts:530` / `api/index.ts:1063` | `src/lib/ai/aiMentorClient.ts:148` |
| POST /api/ai/mentor | key, context, optional focus and model → daily briefing | `server.ts:548` / `api/index.ts:1118` | `src/lib/ai/aiMentorClient.ts:211` |
| POST /api/ai/chat | key, messages, context, optional model → reply | `server.ts:575` / `api/index.ts:1238` | `src/lib/ai/aiMentorClient.ts:347` |

**Outbound services.** Calendar list and creation use `src/lib/calendar.ts:201` and `src/lib/calendar.ts:231`. Event collection and member URLs use `src/lib/calendar.ts:263` for list, insert, patch and delete. Tasks use the default list at `src/lib/calendar.ts:683`, `src/lib/calendar.ts:704` and `src/lib/calendar.ts:727`. Firebase uses document get, cache read, set, snapshot subscription and deletion (`src/lib/firebase.ts:223`, `src/lib/firebase.ts:302`, `src/lib/firebase.ts:318`, `src/lib/firebase.ts:366`, `src/lib/firebase.ts:1283`). Vercel exchanges and refreshes at `api/index.ts:1410` and `api/index.ts:1464`. Model listing and generation use `src/lib/server/aiMentorServer.ts:294`, `src/lib/server/aiMentorServer.ts:401`, `src/lib/server/aiMentorServer.ts:488` and `src/lib/server/aiMentorServer.ts:628`, with separate Vercel code at `api/index.ts:887` and `api/index.ts:963`. Candidate model availability [UNVERIFIED]. The Worker offers GET / and /api/health, GET config and POST refresh and exchange (`scripts/cloudflare-worker/worker.js:24`, `scripts/cloudflare-worker/worker.js:34`, `scripts/cloudflare-worker/worker.js:47`, `scripts/cloudflare-worker/worker.js:85`). Its body-based refresh contract lacks the web cookie path.

### Source-level reference

Numbers below are one-based lines in each named path. The compiler walk includes nested named functions, hook callbacks, inferred returns, schemas, imports, local component tags, state bindings, effect sites, I/O calls and controls. Anonymous object returns use compiler-inferred field types. Repeated rows in JSX represent one declaration per template. Calls inside tests are test doubles or assertions. An import path alone cannot prove a component mounts.

<details><summary>Global CSS · src/index.css</summary>

Source order of imports, tokens, selectors, keyframes and motion overrides. Nested rules retain the source line of their enclosing block.

| Line | Selector or directive |
|---|---|
| 1 | `@import "tailwindcss";` |
| 2 | `@import "tw-animate-css";` |
| 3 | `@import "@fontsource-variable/geist";` |
| 4 | `@import "@fontsource-variable/outfit";` |
| 5 | `@import "@fontsource-variable/space-grotesk";` |
| 7 | `@custom-variant dark (&:is(.dark *));` |
| 9 | `@theme` |
| 10 | `--animate-shimmer: shimmer 2s infinite;` |
| 11 | `--animate-shimmer-bg: shimmer-bg 1s linear infinite;` |
| 12 | `@keyframes shimmer` |
| 16 | `@keyframes shimmer-bg` |
| 22 | `@theme inline` |
| 23 | `--font-heading: 'Space Grotesk Variable', 'Space Grotesk', var(--font-sans);` |
| 24 | `--font-sans: 'Outfit Variable', 'Outfit', 'Geist Variable', sans-serif;` |
| 25 | `--color-sidebar-ring: var(--sidebar-ring);` |
| 26 | `--color-sidebar-border: var(--sidebar-border);` |
| 27 | `--color-sidebar-accent-foreground: var(--sidebar-accent-foreground);` |
| 28 | `--color-sidebar-accent: var(--sidebar-accent);` |
| 29 | `--color-sidebar-primary-foreground: var(--sidebar-primary-foreground);` |
| 30 | `--color-sidebar-primary: var(--sidebar-primary);` |
| 31 | `--color-sidebar-foreground: var(--sidebar-foreground);` |
| 32 | `--color-sidebar: var(--sidebar);` |
| 33 | `--color-chart-5: var(--chart-5);` |
| 34 | `--color-chart-4: var(--chart-4);` |
| 35 | `--color-chart-3: var(--chart-3);` |
| 36 | `--color-chart-2: var(--chart-2);` |
| 37 | `--color-chart-1: var(--chart-1);` |
| 38 | `--color-ring: var(--ring);` |
| 39 | `--color-input: var(--input);` |
| 40 | `--color-border: var(--border);` |
| 41 | `--color-destructive: var(--destructive);` |
| 42 | `--color-accent-foreground: var(--accent-foreground);` |
| 43 | `--color-accent: var(--accent);` |
| 44 | `--color-muted-foreground: var(--muted-foreground);` |
| 45 | `--color-muted: var(--muted);` |
| 46 | `--color-secondary-foreground: var(--secondary-foreground);` |
| 47 | `--color-secondary: var(--secondary);` |
| 48 | `--color-primary-foreground: var(--primary-foreground);` |
| 49 | `--color-primary: var(--primary);` |
| 50 | `--color-popover-foreground: var(--popover-foreground);` |
| 51 | `--color-popover: var(--popover);` |
| 52 | `--color-card-foreground: var(--card-foreground);` |
| 53 | `--color-card: var(--card);` |
| 54 | `--color-foreground: var(--foreground);` |
| 55 | `--color-background: var(--background);` |
| 56 | `--radius-sm: calc(var(--radius) * 0.6);` |
| 57 | `--radius-md: calc(var(--radius) * 0.8);` |
| 58 | `--radius-lg: var(--radius);` |
| 59 | `--radius-xl: calc(var(--radius) * 1.4);` |
| 60 | `--radius-2xl: calc(var(--radius) * 1.8);` |
| 61 | `--radius-3xl: calc(var(--radius) * 2.2);` |
| 62 | `--radius-4xl: calc(var(--radius) * 2.6);` |
| 65 | `:root` |
| 66 | `--background: oklch(1 0 0);` |
| 67 | `--foreground: oklch(0.145 0 0);` |
| 68 | `--card: oklch(1 0 0);` |
| 69 | `--card-foreground: oklch(0.145 0 0);` |
| 70 | `--popover: oklch(1 0 0);` |
| 71 | `--popover-foreground: oklch(0.145 0 0);` |
| 72 | `--primary: oklch(0.205 0 0);` |
| 73 | `--primary-foreground: oklch(0.985 0 0);` |
| 74 | `--secondary: oklch(0.97 0 0);` |
| 75 | `--secondary-foreground: oklch(0.205 0 0);` |
| 76 | `--muted: oklch(0.97 0 0);` |
| 77 | `--muted-foreground: oklch(0.556 0 0);` |
| 78 | `--accent: oklch(0.97 0 0);` |
| 79 | `--accent-foreground: oklch(0.205 0 0);` |
| 80 | `--destructive: oklch(0.577 0.245 27.325);` |
| 81 | `--border: oklch(0.922 0 0);` |
| 82 | `--input: oklch(0.922 0 0);` |
| 83 | `--ring: oklch(0.708 0 0);` |
| 84 | `--chart-1: oklch(0.87 0 0);` |
| 85 | `--chart-2: oklch(0.556 0 0);` |
| 86 | `--chart-3: oklch(0.439 0 0);` |
| 87 | `--chart-4: oklch(0.371 0 0);` |
| 88 | `--chart-5: oklch(0.269 0 0);` |
| 89 | `--radius: 0.625rem;` |
| 90 | `--sidebar: oklch(0.985 0 0);` |
| 91 | `--sidebar-foreground: oklch(0.145 0 0);` |
| 92 | `--sidebar-primary: oklch(0.205 0 0);` |
| 93 | `--sidebar-primary-foreground: oklch(0.985 0 0);` |
| 94 | `--sidebar-accent: oklch(0.97 0 0);` |
| 95 | `--sidebar-accent-foreground: oklch(0.205 0 0);` |
| 96 | `--sidebar-border: oklch(0.922 0 0);` |
| 97 | `--sidebar-ring: oklch(0.708 0 0);` |
| 98 | `--grid-dot-color: rgba(0, 0, 0, 0.02);` |
| 99 | `--grid-line-color: rgba(0, 0, 0, 0.008);` |
| 102 | `.dark` |
| 103 | `--background: oklch(0 0 0);` |
| 104 | `--foreground: oklch(0.985 0 0);` |
| 105 | `--card: oklch(0.205 0 0);` |
| 106 | `--card-foreground: oklch(0.985 0 0);` |
| 107 | `--popover: oklch(0.205 0 0);` |
| 108 | `--popover-foreground: oklch(0.985 0 0);` |
| 109 | `--primary: oklch(0.922 0 0);` |
| 110 | `--primary-foreground: oklch(0.205 0 0);` |
| 111 | `--secondary: oklch(0.269 0 0);` |
| 112 | `--secondary-foreground: oklch(0.985 0 0);` |
| 113 | `--muted: oklch(0.269 0 0);` |
| 114 | `--muted-foreground: oklch(0.708 0 0);` |
| 115 | `--accent: oklch(0.269 0 0);` |
| 116 | `--accent-foreground: oklch(0.985 0 0);` |
| 117 | `--destructive: oklch(0.704 0.191 22.216);` |
| 118 | `--border: oklch(1 0 0 / 10%);` |
| 119 | `--input: oklch(1 0 0 / 15%);` |
| 120 | `--ring: oklch(0.556 0 0);` |
| 121 | `--chart-1: oklch(0.87 0 0);` |
| 122 | `--chart-2: oklch(0.556 0 0);` |
| 123 | `--chart-3: oklch(0.439 0 0);` |
| 124 | `--chart-4: oklch(0.371 0 0);` |
| 125 | `--chart-5: oklch(0.269 0 0);` |
| 126 | `--sidebar: oklch(0.205 0 0);` |
| 127 | `--sidebar-foreground: oklch(0.985 0 0);` |
| 128 | `--sidebar-primary: oklch(0.488 0.243 264.376);` |
| 129 | `--sidebar-primary-foreground: oklch(0.985 0 0);` |
| 130 | `--sidebar-accent: oklch(0.269 0 0);` |
| 131 | `--sidebar-accent-foreground: oklch(0.985 0 0);` |
| 132 | `--sidebar-border: oklch(1 0 0 / 10%);` |
| 133 | `--sidebar-ring: oklch(0.556 0 0);` |
| 134 | `--grid-dot-color: rgba(255, 255, 255, 0.02);` |
| 135 | `--grid-line-color: rgba(255, 255, 255, 0.006);` |
| 138 | `@layer base` |
| 139 | `*` |
| 140 | `@apply border-border outline-ring/50;` |
| 142 | `body` |
| 143 | `@apply bg-background text-foreground;` |
| 145 | `html` |
| 146 | `@apply font-sans;` |
| 150 | `input[type=range]` |
| 151 | `@apply appearance-none bg-slate-800 h-2 rounded-full outline-none;` |
| 154 | `input[type=range]::-webkit-slider-thumb` |
| 155 | `@apply appearance-none w-5 h-5 rounded-full bg-cyan-400 cursor-pointer shadow-[0_0_15px_rgba(34,211,238,0.6)] transition-transform hover:scale-110 active:scale-95;` |
| 158 | `input[type=range]::-moz-range-thumb` |
| 159 | `@apply appearance-none w-5 h-5 rounded-full bg-cyan-400 border-none cursor-pointer shadow-[0_0_15px_rgba(34,211,238,0.6)] transition-transform hover:scale-110 active:scale-95;` |
| 163 | `@layer utilities` |
| 164 | `.custom-scrollbar` |
| 170 | `.custom-scrollbar::-webkit-scrollbar` |
| 174 | `.custom-scrollbar::-webkit-scrollbar-track` |
| 178 | `.custom-scrollbar::-webkit-scrollbar-thumb` |
| 184 | `.custom-scrollbar::-webkit-scrollbar-thumb:hover` |
| 189 | `.custom-calendar-scrollbar` |
| 195 | `.dark .custom-calendar-scrollbar` |
| 198 | `.custom-calendar-scrollbar::-webkit-scrollbar` |
| 202 | `.custom-calendar-scrollbar::-webkit-scrollbar-track` |
| 206 | `.dark .custom-calendar-scrollbar::-webkit-scrollbar-track` |
| 210 | `.custom-calendar-scrollbar::-webkit-scrollbar-thumb` |
| 217 | `.dark .custom-calendar-scrollbar::-webkit-scrollbar-thumb` |
| 221 | `.custom-calendar-scrollbar::-webkit-scrollbar-thumb:hover` |
| 224 | `.dark .custom-calendar-scrollbar::-webkit-scrollbar-thumb:hover` |
| 227 | `.custom-calendar-scrollbar::-webkit-scrollbar-thumb:active` |
| 231 | `.dark .custom-calendar-scrollbar::-webkit-scrollbar-thumb:active` |
| 236 | `.custom-calendar-scrollbar::-webkit-scrollbar-button:single-button:vertical:decrement` |
| 244 | `.dark .custom-calendar-scrollbar::-webkit-scrollbar-button:single-button:vertical:decrement` |
| 248 | `.custom-calendar-scrollbar::-webkit-scrollbar-button:single-button:vertical:increment` |
| 256 | `.dark .custom-calendar-scrollbar::-webkit-scrollbar-button:single-button:vertical:increment` |
| 262 | `.scrollbar-hide::-webkit-scrollbar` |
| 267 | `.scrollbar-hide` |
| 273 | `.no-scrollbar::-webkit-scrollbar` |
| 278 | `.no-scrollbar` |
| 284 | `.icon-glow-cyan` |
| 288 | `.icon-glow-purple` |
| 292 | `.icon-glow-yellow` |
| 296 | `.icon-glow-amber` |
| 300 | `.icon-glow-blue` |
| 304 | `.icon-glow-rose` |
| 308 | `.icon-glow-emerald` |
| 314 | `.dark .icon-glow-cyan` |
| 317 | `.dark .icon-glow-purple` |
| 320 | `.dark .icon-glow-yellow` |
| 323 | `.dark .icon-glow-amber` |
| 326 | `.dark .icon-glow-blue` |
| 329 | `.dark .icon-glow-rose` |
| 332 | `.dark .icon-glow-emerald` |
| 340 | `button:hover .icon-glow-cyan` |
| 346 | `button:hover .icon-glow-purple` |
| 352 | `button:hover .icon-glow-yellow` |
| 358 | `button:hover .icon-glow-amber` |
| 364 | `button:hover .icon-glow-blue` |
| 370 | `button:hover .icon-glow-rose` |
| 376 | `button:hover .icon-glow-emerald` |
| 381 | `.glow-card-cyan` |
| 384 | `.glow-card-purple` |
| 387 | `.glow-card-amber` |
| 390 | `.glow-card-red` |
| 393 | `.glow-card-emerald` |
| 397 | `.is-dragging` |
| 402 | `.is-dragging *` |
| 408 | `@media (prefers-reduced-motion: reduce)` |
| 409 | `*, *::before, *::after` |
| 420 | `.neon-checkbox-container` |
| 421 | `--neon-color: #22d3ee;` |
| 422 | `--neon-shadow: rgba(34, 211, 238, 0.35);` |
| 423 | `--neon-border: rgba(34, 211, 238, 0.6);` |
| 432 | `.neon-checkbox-container.neon-cyan` |
| 433 | `--neon-color: #22d3ee;` |
| 434 | `--neon-shadow: rgba(34, 211, 238, 0.35);` |
| 435 | `--neon-border: rgba(34, 211, 238, 0.6);` |
| 438 | `.neon-checkbox-container.neon-green` |
| 439 | `--neon-color: #10b981;` |
| 440 | `--neon-shadow: rgba(16, 185, 129, 0.35);` |
| 441 | `--neon-border: rgba(16, 185, 129, 0.6);` |
| 444 | `.neon-checkbox-container.neon-rose` |
| 445 | `--neon-color: #f43f5e;` |
| 446 | `--neon-shadow: rgba(244, 63, 94, 0.35);` |
| 447 | `--neon-border: rgba(244, 63, 94, 0.6);` |
| 450 | `.neon-checkbox-container.neon-amber` |
| 451 | `--neon-color: #f59e0b;` |
| 452 | `--neon-shadow: rgba(245, 158, 11, 0.35);` |
| 453 | `--neon-border: rgba(245, 158, 11, 0.6);` |
| 456 | `.neon-checkbox-container.neon-purple` |
| 457 | `--neon-color: #a855f7;` |
| 458 | `--neon-shadow: rgba(168, 85, 247, 0.35);` |
| 459 | `--neon-border: rgba(168, 85, 247, 0.6);` |
| 464 | `.neon-checkbox-container::after` |
| 478 | `.neon-checkbox-container::before` |
| 482 | `.neon-checkbox-container::after` |
| 487 | `.group:hover .neon-checkbox-container::before` |
| 494 | `.group:hover .neon-checkbox-container::after` |
| 501 | `.neon-checkmark` |
| 518 | `.group:hover .neon-checkmark` |
| 527 | `.neon-checkmark::before` |
| 538 | `.neon-checkbox-container.checked .neon-checkmark::before` |
| 544 | `.neon-checkbox-container.checked .neon-checkmark` |
| 548 | `@keyframes neon-pulse` |
| 549 | `0%` |
| 553 | `50%` |
| 559 | `100%` |
| 566 | `.neon-checkmark svg` |
| 575 | `.neon-checkbox-container.checked .neon-checkmark svg` |
| 582 | `.neon-checkbox-label` |
| 586 | `.neon-checkbox-container:hover .neon-checkbox-label` |
| 591 | `.subtle-bg-grid` |
| 603 | `.liquid-glass` |
| 615 | `.dark .liquid-glass` |
| 626 | `.liquid-glass-accent` |
| 636 | `.dark .liquid-glass-accent` |
| 646 | `.liquid-glass-pill` |
| 654 | `.dark .liquid-glass-pill` |
| 662 | `.liquid-glass-card` |
| 666 | `.liquid-glass-card:hover` |
| 674 | `.dark .liquid-glass-card:hover` |
| 683 | `.liquid-glass-modal` |
| 693 | `.dark .liquid-glass-modal` |

</details>

<details><summary>API client and domain call sites</summary>

Production references to imported domain and provider helpers, including calls wrapped in page handlers. Numbers are caller lines. The signature tables below give the target contracts.

| Caller | Function and lines |
|---|---|
| `api/index.ts` | `deriveCookieKey 60, 86` · `escapeHtml 151` · `safeJsonForScript 167, 168, 169, 170` · `isSecureCookieContext 1012` · `buildOAuthCallbackHtml 1370` · `sealRefreshToken 1426` · `buildRefreshCookieHeader 1427` · `parseCookies 1454` · `openRefreshToken 1456` · `buildClearRefreshCookieHeader 1479, 1494` |
| `server.ts` | `isSecureCookieContext 240` · `sealRefreshToken 280` · `buildRefreshCookieHeader 281` · `parseCookies 316` · `openRefreshToken 318` · `buildClearRefreshCookieHeader 347, 358` · `buildOAuthCallbackHtml 368` · `extractApiKey 531, 549, 576` · `testGeminiConnection 536` · `classifyGeminiError 539, 566, 602` · `generateDailyAiBriefing 558` · `generateMentorChatReply 594` |
| `src/App.tsx` | `sendNotification 215, 1097, 1107, 1121, 1163` · `getLogicalDate 350, 420, 545, 553, 696, 795, 883, 929, 1949` · `computeDaysRemaining 369` · `vibrate 390, 656, 729, 875, 881, 940` · `googleSignIn 400` · `getAccessToken 403` · `formatAuthError 408` · `getLocalDateString 509, 513, 560, 798, 1116, 1136` · `isCurrentDayTask 522, 808, 809, 816, 819, 1118, 1138` · `getActiveStudyBlock 559` · `calculateNextAvailableStudySlot 561` · `generateDeterministicCoachReport 827, 1972` · `getXpForLevel 2301, 2436` |
| `src/components/CoachAnalysisModal.tsx` | `vibrate 121, 395` · `adaptAppContextToCoachInput 140` · `runCoach 151, 366, 367, 368, 369, 370, 371, 372, 373, 374` |
| `src/components/GoalPaceSelector.tsx` | `buildAchievableGoalCards 120` · `computeRequiredDailyHours 125, 200` · `findActiveGoalCardId 130` · `calculateGoalXpForDailyHours 153, 170, 184` |
| `src/components/ImmersiveTimer.tsx` | `vibrate 101` |
| `src/components/JeeSessionLogger.tsx` | `predictNextLecture 147` · `getLocalDateString 395` |
| `src/components/LiveDayOverlay.tsx` | `getLocalDateString 81` · `isCurrentDayTask 90, 134` · `generateDeterministicCoachReport 156` · `canOfferStudyTask 353` |
| `src/components/NotificationToastContainer.tsx` | `subscribeInAppNotifications 22` |
| `src/components/SortableTodoItem.tsx` | `getTaskScheduledDate 50` · `getLocalDateString 51` |
| `src/components/StudyCalendar.tsx` | `getAccessTokenSync 200, 3828` · `fetchGoogleCalendarEventsDetailed 279, 909` · `formatLocalISO 363, 364, 1400, 1401, 2171, 2172, 2696, 3519, 3520` · `getLocalDateString 373, 854, 1296, 2173, 3521` · `normalizeCalendarTitle 380, 384, 1157, 1162` · `getAccessToken 721, 738` · `refreshGoogleToken 724` · `googleSignIn 735` · `formatAuthError 753` · `syncScheduleWithRoadmap 787` · `mergeSyncedTodosWithLatest 794, 800, 1116, 1232, 1240, 1475, 1483` · `getGoogleEventDateBounds 825` · `addDaysToDate 870, 877` · `deleteCalendarEvent 1095, 2288` · `rescheduleCalendarEvents 1136` · `createCalendarEventDirect 1180, 1337, 1421, 1451` · `getActiveStudyBlock 1300, 1364` · `calculateNextAvailableStudySlot 1304, 1385` · `updateCalendarEventTime 2184, 2709` · `createCalendarEvent 2205, 2729` · `markCalendarEventCompleted 2341, 2431` · `predictNextLecture 3360, 3420, 3498` |
| `src/components/TourGuide.tsx` | `getActiveTourCompletedKey 180, 197, 254` · `hasMeaningfulUserData 263` |
| `src/components/ai/AiMentorSettingsCard.tsx` | `getStoredGeminiApiKey 29, 30, 41` · `getAiMentorConfig 32, 33, 34, 42` · `cleanClientApiKey 56, 93` · `testGeminiApiKey 66` · `saveGeminiApiKey 67, 99` · `updateAiMentorConfig 68, 100, 112` · `clearGeminiApiKey 123` · `clearCachedDailyBriefing 135` · `maskApiKey 211` |
| `src/components/ai/FloatingAIMentor.tsx` | `loadChatThreads 119` · `createNewThread 127, 415, 520, 546, 558` · `saveChatThreads 156` · `sendMentorChatMessage 326` · `generateChatId 329, 384` · `appendReplyIfThreadExistsPure 335` · `appendMessagePure 394` · `deleteThreadPure 530` · `clearAllChatThreads 553` · `truncateAfterLastUserPure 584` · `buildOfflineFallbackBriefing 602` |
| `src/components/backlog/BacklogMissedModal.tsx` | `getLocalDateString 54, 62` · `recalculateRoadmap 55, 63` · `getActiveBacklogPlanKey 68` |
| `src/components/backlog/BacklogProgressJourney.tsx` | `getLocalDateString 40` · `exportRoadmapToPdf 282` |
| `src/components/backlog/BacklogSimulator.tsx` | `calculateMetrics 39` · `calculateDateDiffDays 47` · `addDaysToDate 148` · `generateRoadmap 188` · `generateTodosFromRoadmap 191` · `getTaskSignaturesWithLegacy 208, 213` · `getActiveBacklogPlanKey 226` |
| `src/components/backlog/BacklogWizard.tsx` | `getLocalDateString 202, 206, 492` · `calculateMetrics 273` · `calculateDateDiffDays 278` · `addDaysToDate 395, 1251, 1253` · `generateRoadmap 413, 484` · `generateTodosFromRoadmap 487` · `batchDeleteCalendarEvents 512` · `getActiveBacklogPlanKey 520` · `getTaskSignaturesWithLegacy 560, 564` · `formatTime12h 1467, 1467` |
| `src/components/coach/AnalyticsCoachSection.tsx` | `generateDeterministicCoachReport 82` · `getLocalDateString 121` · `computeTrends 205` |
| `src/components/coach/ScheduleProfileEditor.tsx` | `computeLightsOutTime 61` |
| `src/components/coach/SpacedMemoryWidget.tsx` | `getLocalDateString 32` · `updateChapter 44` · `onRetrieval 56` · `reviewQueue 92` · `retrievability 157` |
| `src/components/coach/WeeklyReview.tsx` | `getExpectedCapacityHours 86` · `checkPlanningFeasibility 90` · `getLocalDateString 121` |
| `src/components/onboarding/NewUserOnboardingWizard.tsx` | `computeDaysRemaining 196, 208` · `calculateGoalXpForDailyHours 200, 215` |
| `src/context/AppContext.tsx` | `hasMeaningfulUserData 743, 758, 843, 864, 911, 1244, 1430, 1656, 1660, 1913, 2006, 2030, 2030, 2042, 2126, 2166, 2168, 2207, 2268, 2268, 2294, 2314, 2314, 2353, 2397, 3240, 3706` · `getLogicalDate 945, 1153, 1223, 1290, 1372, 1385, 1443, 1510, 2078, 2212, 2334, 2515, 2521, 2539, 2730, 2860, 2911, 2985, 3510, 3533` · `getActiveBacklogPlanKey 1022, 3442` · `sanitizeAndHealTodos 1029, 1038, 1043, 1728, 1729, 1730` · `reconstructPlanFromTodos 1035, 1720` · `getTimestampMs 1128, 1753, 3639` · `createDefaultLifeMetrics 1191` · `getActiveAppStartDateKey 1329, 1541, 3482` · `shouldRunOnboarding 1457, 2228` · `initAuth 1789` · `resetStudyCalendarCache 1791, 3250` · `saveUserDataToCloud 1915, 2009, 2043, 2177, 2208, 2295, 2355, 2399, 3708` · `loadUserDataFromCloud 2026, 2155` · `reconcileState 2033, 2188, 2277, 3385, 3643` · `subscribeToCloudUserData 2257` · `getLocalDateString 2421, 2594, 2613, 2649, 2892, 3610, 3752` · `deleteCalendarEvent 2447` · `deleteGoogleTask 2452` · `isCurrentDayTask 2596, 2894` · `getLevelFromXp 2965, 3012` · `deleteUserAccountAndCloudData 3203` · `logout 3209, 3252` · `fetchUserDataDirectlyFromFirestore 3375` · `getActiveExtendedSettingsKey 3455` · `getActiveTourCompletedKey 3478` · `isSensitiveStorageKey 3490, 3686` · `validateAndSanitizeBackupPayload 3632` · `stripSensitiveStorageKeys 3684` · `getActiveStudyBlock 3755` · `calculateNextAvailableStudySlot 3756` |
| `src/hooks/useAiMentor.ts` | `buildStudentContextSnapshot 52` · `getStoredGeminiApiKey 123` · `getAiMentorConfig 124` · `isAiMentorConfiguredAndEnabled 128` · `getAiConfigTriggerSignature 131` · `buildOfflineFallbackBriefing 151` · `fetchDailyAiMentorBriefing 189, 208` |
| `src/hooks/useAuthToken.ts` | `getAccessToken 16` · `refreshGoogleToken 18` |
| `src/hooks/useCapacitorSetup.ts` | `vibrate 53` |
| `src/hooks/useHaptic.ts` | `vibrate 6` |
| `src/hooks/useNotificationScheduler.ts` | `triggerMotivationNotification 58` · `getLocalDateString 64, 79` · `isCurrentDayTask 66, 81` · `triggerTaskReminder 73` · `triggerStudyBlockNotification 108, 116` · `triggerStreakProtectionAlert 129` |
| `src/lib/ai/aiConfigStore.ts` | `getActiveStorageNamespace 12` · `getScopedAiStorageKey 18, 30, 35` · `removeScopedItem 41, 42, 43, 44, 134, 137, 149, 150, 247` · `dispatchConfigChanged 56, 142, 160, 185, 251` · `cleanClientApiKey 121, 128` · `readScopedItem 121, 165, 208` · `writeScopedItem 132, 152, 181, 238` · `getAiMentorConfig 151, 179, 191, 202` · `getStoredGeminiApiKey 190, 201` · `fnv1aHash 203` |
| `src/lib/ai/aiMentorClient.ts` | `cleanClientApiKey 140` · `fetchWithTimeout 147, 210, 346` · `getApiBaseUrl 148, 211, 347` · `updateAiMentorConfig 175, 301, 408` · `getStoredGeminiApiKey 187, 321` · `isAiMentorConfiguredAndEnabled 189, 329` · `buildOfflineFallbackBriefing 190, 194, 247, 262, 312` · `getCachedDailyBriefing 201` · `getAiMentorConfig 208, 344` · `callMentor 229, 231, 235` · `saveCachedDailyBriefing 299` · `callChat 366, 368, 376` |
| `src/lib/ai/chatHistoryStore.ts` | `getActiveStorageNamespace 6` · `getScopedChatThreadsKey 57, 84, 94, 234` · `pruneThreadsToByteCap 89, 180` · `generateChatId 109` · `deriveThreadTitle 160, 173` · `appendMessagePure 188, 205` · `saveChatThreads 189, 227` · `deleteThreadPure 226` |
| `src/lib/ai/studentContextBuilder.ts` | `isChapterComplete 109, 166, 172, 183` · `isChapterInProgress 166, 175` · `sanitizePromptField 178, 181, 184, 397, 413, 422, 423, 424, 424, 425, 425, 426, 426, 431, 432, 456, 464, 477, 477, 485, 493, 506, 518, 522, 522, 530, 533` · `getLocalDateString 214` · `isMetric 227, 229, 231, 233, 235, 239, 241, 243, 245, 247` · `isCurrentDayTask 252` · `generateDeterministicCoachReport 269` · `computeDaysRemaining 309` · `computeRequiredDailyHours 316` · `summarizeSyllabus 342` · `getRankInfo 388` · `fmtPct 414, 415, 415, 415, 415` |
| `src/lib/backlog/adaptive.ts` | `getLocalDateString 19, 41` · `detectMissedBacklogTasks 42` · `addDaysToDate 59` · `calculateDateDiffDays 63` · `getTaskSignaturesWithLegacy 82, 146` · `calculateMetrics 125` · `generateRoadmap 135` · `generateTodosFromRoadmap 139` · `getTaskSignature 155, 160, 184` |
| `src/lib/backlog/engine.ts` | `finiteOr 83, 85, 90, 93, 94, 101, 102, 109, 118, 123, 126, 129, 246, 252, 255, 258, 260, 266, 267, 268` · `calculateDateDiffDays 117, 737` · `addDaysToDate 134, 177, 190, 377, 552, 561, 632` · `getLocalDateString 372, 505, 631` · `calculateMetrics 611, 755` · `generateRoadmap 765` |
| `src/lib/backlog/exportPdf.ts` | `sanitizePdfText 52, 120, 132, 173, 238, 246, 328, 334` · `getLocalDateString 53` · `renderMiniPageHeader 90, 285` · `checkPageBreak 263` · `renderDayHeaderBar 266, 286` |
| `src/lib/backlog/signature.ts` | `classifyPracticeSubtype 100` · `classifyRevisionSubtype 106` · `getTaskSignature 136` |
| `src/lib/backlog/syncRoadmap.ts` | `getLocalYMD 38, 41` · `addDaysToDate 49, 203, 210` · `getLocalDateString 83, 511` · `score 99, 99` · `getTaskSignature 108, 157` · `getTaskSignaturesWithLegacy 109, 164` · `classifyPracticeSubtype 111, 117, 228` · `classifyRevisionSubtype 113, 126, 231` · `hasSubtypeConflict 157, 163, 171` · `findMatchingExistingTodo 248` · `buildTodosFromRoadmapPreservingProgress 523` · `prunePendingTasksForRoadmap 528` · `fetchGoogleCalendarEventsDetailed 590` · `normalizeCalendarTitle 626, 637, 652` · `getGoogleEventDateBounds 685` · `tryCreateSingle 774, 795` |
| `src/lib/calendar.ts` | `getAccessToken 34` · `refreshGoogleToken 36, 139` · `getValidToken 110, 181, 277, 423, 504, 533, 554, 583, 624, 671, 699, 722, 746, 787` · `acquireWriteSlot 118` · `resetStudyCalendarCache 144, 206, 239, 397, 402, 486, 491, 566, 656, 818` · `invalidateOAuthToken 145, 207, 240, 398, 487, 567, 657` · `isRateLimitOrTransientResponse 149` · `getRetryDelayMs 151, 162` · `fetchGoogleApi 200, 231, 393, 482, 519, 539, 559, 648, 683, 703, 726, 757, 815` · `getActiveStudyBlock 295` · `calculateNextAvailableStudySlot 298` · `checkCalendarConflicts 315` · `formatLocalISO 321, 322, 387, 387, 408, 408, 498, 499` · `getOrCreateStudyCalendarId 367, 481, 514, 537, 558, 587, 629, 756, 794` · `fetchGoogleCalendarEvents 373` · `updateCalendarEventTime 386` · `buildStudyCalendarEventsUrl 393, 482, 515, 540, 560, 649, 758, 811` · `createCalendarEvent 403` · `deleteCalendarEvent 595, 612` · `fetchGoogleCalendarEventsDetailed 856` |
| `src/lib/coach/adapters/appContextAdapter.ts` | `toSafeDateStr 114, 120, 136` · `inferDayTypeFromDate 116, 121` |
| `src/lib/coach/baseline.ts` | `getExpectedCapacityHours 46` · `medianOf 54` · `pickNum 90, 91, 92, 99, 100, 101` |
| `src/lib/coach/engine.ts` | `normalizeCoachInput 49` · `computeCoverage 52` · `normalizeInput 55, 203` · `computeMetrics 61, 204` · `computeDayTypeBaselines 64` · `expectedForDayType 66` · `computeResidualSeries 69` · `classifyTrajectory 74` · `calculateSleepTier 88` · `updateChapter 101` · `onRetrieval 117` · `evaluateCalibration 127` · `computeBaseline 130, 205` · `computeTrends 131, 206` · `evaluateHypotheses 138` · `selectPrimaryMission 151` · `composeReport 164` · `enforceFirewall 178` · `classifyMultiState 212` · `computeSeverity 213` · `resolvePriority 214` · `buildCoachReport 215` · `adaptAppContextToCoachInput 226` · `runCoach 241` |
| `src/lib/coach/interventions/missionPlanner.ts` | `computeLightsOutTime 45` · `buildMission 49, 75, 109, 172, 217, 250` · `reviewQueue 106` · `strategyWeight 183` · `daysBetween 187, 214` |
| `src/lib/coach/interventions/outcomeTracker.ts` | `daysBetween 56` |
| `src/lib/coach/missions.ts` | `deterministicHash 23` · `selectItem 68, 103, 112, 123` · `sanitizeText 79, 80` |
| `src/lib/coach/normalize.ts` | `inferDayTypeFromDate 67` · `sanitizeNum 141, 142, 143` · `sanitizeGenericNum 177, 178, 179, 180, 181` |
| `src/lib/coach/persistence/migrate.ts` | `createDefaultMentorState 29` · `validateSanityBounds 103` |
| `src/lib/coach/reporting/composeReport.ts` | `computeCognitiveYield 48` · `formatMindsetAnchor 64` |
| `src/lib/coach/reporting/tone.ts` | `simpleHash 62, 84` |
| `src/lib/coach/reporting/validateReport.ts` | `computeLightsOutTime 33` · `createRecoveryMission 54` · `composeRecoveryReport 149` · `applyAmberCaps 156` |
| `src/lib/coach/safety/sleepTier.ts` | `runBelow 45, 52` |
| `src/lib/coach/student-model/knowledgeTracing.ts` | `clamp 67, 71, 138, 146, 153, 154` · `wrongWeight 143` · `buildSequence 148` · `posterior 149` |
| `src/lib/coach/student-model/retentionModel.ts` | `daysBetween 27, 62` · `clamp 45, 46, 68` · `retrievability 47, 82, 86, 86` |
| `src/lib/coach/trends.ts` | `median 42, 43, 112, 166, 167, 211, 229` · `daysBetween 62` · `theilSen 108, 109` · `pickNum 281, 282, 283, 286, 287, 288` · `calcSlope 321, 322, 323` |
| `src/lib/firebase.ts` | `sanitizeForFirestore 160, 178, 222` · `isSensitiveStorageKey 166` · `handleFirestoreError 254, 340, 381` · `processSaveQueue 278, 288` · `prefetchGoogleAuthConfig 464, 702, 1089` · `purgeLegacyWebTokenStorage 482, 533, 571, 596` · `bytesToBase64Url 502, 510` · `persistOAuthToken 579, 712, 743, 783, 822, 912, 940, 1019` · `persistRefreshToken 580, 952, 1021, 1047` · `connectGoogleCalendarOffline 684, 1190` · `processRedirectAuthCodeIfPresent 703` · `hydratePersistedToken 727, 881` · `getRefreshToken 733, 922` · `refreshGoogleToken 735, 796` · `getAccessTokenSync 791, 879` · `getEffectiveOfflineOAuthConfig 804, 1084` · `startGoogleOfflineAuthFlow 806` · `getProvider 817, 1260` · `invalidateOAuthToken 1045, 1239` · `generateCryptoRandomToken 1107, 1108` · `generatePkceChallenge 1109` · `cleanup 1181, 1222` · `handlePayload 1207, 1214` · `clearUserAiStorage 1241, 1286` · `clearAllChatThreads 1242, 1287` · `reauthenticateCurrentUser 1276` · `logout 1290` |
| `src/lib/goalPresets.ts` | `computeDaysRemaining 161` · `calculateGoalXpForDailyHours 168` · `computeRequiredDailyHours 221` |
| `src/lib/haptics.ts` | `patternsEqual 37, 37, 40, 43, 46, 49, 52` · `resolveNativeHapticAction 70` |
| `src/lib/lifeMetrics.ts` | `normalizeMetricDateKey 35, 48` |
| `src/lib/notifications.ts` | `getSharedAudioContext 77` · `initializeNotificationChannels 141, 147, 161, 212` · `notifyInAppSubscribers 195` · `playNotificationChime 199` · `vibrate 201, 203, 205` · `showWebNotification 261, 266` · `getRandomMotivation 324` · `sendNotification 325, 333, 338, 347, 352, 357, 366, 371` |
| `src/lib/offlineCoach.ts` | `generateDeterministicCoachReport 27, 87` · `generateDeterministicDynamicInsight 56, 83` |
| `src/lib/server/aiMentorServer.ts` | `sanitizeApiKey 57, 57` · `isDefinitiveInvalidApiKeyError 94, 149, 345, 412, 546, 644` · `isTimeoutError 95, 184` · `redactKeyFromMessage 138` · `isAllowedGeminiModel 281, 321` · `createAbortSignal 299, 405, 495, 633` · `discoverAvailableGeminiModels 387` · `createClient 393, 431, 565` · `buildFastThinkingConfig 400, 487, 627` · `shouldTryNextModel 415, 549, 647` · `sanitizePromptDelimiterTags 432, 433, 566, 586` · `buildModelOrder 477, 617` |
| `src/lib/server/authSecurity.ts` | `deriveCookieKey 61, 100` · `escapeHtml 171` · `safeJsonForScript 187, 188, 189, 190` |
| `src/lib/studyBlock.ts` | `formatLocalISO 85, 89, 92, 99, 368, 369, 444, 445` · `repairDecimalMinuteISO 101` · `coerceValidTimeString 116, 117` · `getActiveScheduleProfileKey 194` · `getActiveBacklogPlanKey 202` · `parseTimeHHMM 213, 214, 271, 272, 383, 384` · `parseDateKeySafely 284, 417` · `getLocalDateString 287, 391` |
| `src/lib/sync/backupSchema.ts` | `isSensitiveStorageKey 82, 127, 175, 303, 340, 399, 425, 450, 486, 510, 546, 601, 609, 632, 637, 665, 680` · `hasPrototypePollutionKey 96, 103, 151` · `clampFiniteNumber 132, 134, 181, 184, 187, 190, 193, 196, 199, 202, 205, 208, 211, 214, 350, 353, 356, 359, 362, 411, 413, 415, 427, 517, 520, 523, 550, 551, 552, 553, 554, 556, 614, 617, 620, 623, 642` · `sanitizeTodoEntry 370, 381` · `stripSensitiveStorageKeys 696` |
| `src/lib/sync/reconciliation.ts` | `normalize 64, 71, 87` · `isEmptyValue 74, 77` · `isEmptySyllabus 81` · `hasMeaningfulUserData 153, 764, 765` · `getTimestampMs 160, 243, 244, 245, 246, 280, 281, 282, 283, 432, 433, 434, 435, 484, 485, 557, 558, 559, 560, 619, 620, 621, 622, 756, 757, 760, 761, 893, 894, 900, 901, 920, 920, 987, 988` · `sanitizeTimeValue 188, 189, 357` · `sanitizeTodoTimestamps 220, 227, 289` · `finiteNum 274, 275, 386, 386, 387, 387, 398, 398, 399, 399, 693, 694, 699, 700, 817, 817, 818, 818, 820, 820, 821, 821, 824, 824, 825, 825, 827, 828, 837, 837, 838, 838, 840, 841, 849, 850, 851, 855, 856, 859, 860, 863, 864, 867, 868, 869, 975, 975, 976, 976, 978, 978, 979, 979` · `normalizeEntryDate 363, 372, 378` · `getKey 371, 377` · `mergeTaskArrays 388, 393, 770, 787, 792, 797` · `getMetricKey 674, 684` · `normalizeDateField 677, 689, 706` · `stripSensitiveStorageKeys 729, 939` · `sanitizeBranchState 735, 742, 773` · `mergeHistoryEntries 771, 803` · `mergePracticeSessions 807` · `mergeSyllabusData 812` · `mergeHabits 813` · `mergeMonthlyGoals 814` · `mergeLifeMetrics 815` · `canonicalizeForSyncDiff 1063, 1063` |
| `src/lib/taskContract.ts` | `getLocalDateString 53, 236` · `getAwardedLecturesSet 208` · `matchesExactLectureText 253` |
| `src/lib/utils.ts` | `sanitizeXpGoal 16, 28, 45` · `getXpForLevel 32, 35, 46, 47` · `getActiveExtendedSettingsKey 160` · `getRolloverOffsetHours 210, 247, 322` · `getLocalDateString 216, 251, 260, 281, 325, 344` · `getLogicalDate 216, 223` · `addCalendarDays 217` · `getTaskScheduledDate 287` · `isCurrentDayTask 346` · `getActiveStorageNamespace 364, 368, 372, 376, 383` |
| `src/main.tsx` | `isSensitiveStorageKey 68, 82, 89` |
| `src/pages/Analytics.tsx` | `getLocalDateString 73, 112, 146, 167, 186, 214, 280` · `getTaskScheduledDate 76` · `getLogicalDate 83, 112, 146, 165, 183, 212, 278` · `isCurrentDayTask 86` |
| `src/pages/BacklogHQ.tsx` | `getLocalDateString 100, 145, 242, 486` · `exportRoadmapToPdf 104` · `getAccessToken 149` · `refreshGoogleToken 152` · `calculateMetrics 162, 466, 677` · `generateRoadmap 163, 476, 685` · `syncScheduleWithRoadmap 177` · `mergeSyncedTodosWithLatest 185, 191, 348` · `addDaysToDate 257, 264, 413, 430, 438, 443, 1064` · `createCalendarEventDirect 297` · `generateTodosFromRoadmap 479` · `batchDeleteCalendarEvents 498, 620, 716` · `prunePendingTasksForRoadmap 514, 704` · `getActiveBacklogPlanKey 525, 634, 692` · `buildTodosFromRoadmapPreservingProgress 698` · `getTaskSignature 1638, 1653` |
| `src/pages/Dashboard.tsx` | `getLocalDateString 309, 364, 384, 436, 1056, 1211` · `isCurrentDayTask 368, 1453` · `getTaskScheduledDate 377` · `getLogicalDate 430, 446, 469, 490, 508, 2123` · `getDynamicInsight 565` · `vibrate 832, 840, 1294, 1298` · `getActiveExtendedSettingsKey 846` · `getActiveStudyBlock 1055, 1210` · `calculateNextAvailableStudySlot 1057, 1223` · `formatTime12h 1119, 1119, 1130, 1130, 1178, 1178, 1280, 1280` · `getAccessTokenSync 1127, 1244` · `getAccessToken 1127` · `createCalendarEventDirect 1136` · `createGoogleTask 1148, 1247` · `formatLocalISO 1219, 1220` · `createCalendarEvent 1231` · `updateGoogleTaskStatus 1332` · `markCalendarEventCompleted 1338` · `deleteCalendarEvent 1362` · `deleteGoogleTask 1365` · `computeDaysRemaining 1384, 1397` · `calculateGoalXpForDailyHours 1385` · `getRankInfo 2204, 2204, 2412, 2412, 2419, 2423, 2427, 2431, 2526, 2526, 2532` · `predictNextLecture 3455, 3483` |
| `src/pages/History.tsx` | `getLogicalDate 47` · `getXpForLevel 77, 78` · `getLevelProgress 81` · `getLocalDateString 139` · `generateDeterministicCoachReport 140` |
| `src/pages/Missions.tsx` | `getLocalDateString 35` · `isCurrentDayTask 45` · `processCanonicalTaskToggle 61` · `markCalendarEventCompleted 66` · `updateGoogleTaskStatus 69` |
| `src/pages/Profile.tsx` | `googleSignIn 240` · `getAccessToken 243, 359` · `formatAuthError 249` · `vibrate 256, 328, 354, 629` · `getLocalDateString 283, 289, 296, 419, 478, 513` · `parseDateKeySafely 304` · `refreshGoogleToken 362` · `syncScheduleWithRoadmap 370` · `mergeSyncedTodosWithLatest 376, 382, 605` · `formatLocalISO 417, 418, 476, 477, 511, 512` · `rescheduleCalendarEvents 449` · `createCalendarEventDirect 461, 496` · `batchDeleteCalendarEvents 576` · `getRankInfo 636` |
| `src/pages/Protocols.tsx` | `getLogicalDate 30` |
| `src/pages/Settings.tsx` | `isSensitiveStorageKey 185` · `requestNotificationPermissions 377` · `sendNotification 380` · `getActiveExtendedSettingsKey 411, 431` · `setCachedRolloverTime 419` · `buildAchievableGoalCards 605` · `findActiveGoalCardId 606` · `computeDaysRemaining 615` · `calculateGoalXpForDailyHours 618, 624` · `computeRequiredDailyHours 621` · `getChromeNotificationPermissionState 825, 829` · `isInIframe 842, 850` · `triggerMotivationNotification 1032` · `getLocalDateString 1041` · `isCurrentDayTask 1043` · `triggerTaskReminder 1049` · `triggerStudyBlockNotification 1061` · `triggerStreakProtectionAlert 1069` |
| `src/pages/Store.tsx` | `getActiveStorageNamespace 20` · `getLocalDateString 105` · `vibrate 238, 258, 267, 305, 558, 620` · `getStoreItemCost 299, 423` |
| `src/pages/Syllabus.tsx` | `getLocalDateString 138, 152` · `getRolloverOffsetHours 139` · `getTaskScheduledDate 145` |

</details>

<details><summary>api/index.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 node:crypto` · `2 node:fs` · `3 node:path` · `4 node:http` · `5 @google/genai`

**Types and fields**

`211 OAuthClientRecord (clientId, clientSecret, redirectUris)` · `468 PayloadTooLargeError (statusCode, )` · `476 BadRequestError (statusCode, code, )`

| Line | Callable and input | Return |
|---|---|---|
| 33 | `escapeHtml(input: string)` | `string` |
| 42 | `safeJsonForScript(value: unknown)` | `string` |
| 51 | `deriveCookieKey(secretMaterial: string)` | `Buffer` |
| 59 | `sealRefreshToken(refreshToken: string, secretMaterial: string)` | `string` |
| 74 | `openRefreshToken(cookieValue: string, secretMaterial: string)` | `string \| null` |
| 100 | `parseCookies(cookieHeader: string \| undefined)` | `Record<string, string>` |
| 118 | `isSecureCookieContext(protoHeader?: string, hostHeader?: string)` | `boolean` |
| 127 | `buildRefreshCookieHeader(sealedValue: string, isSecure: boolean)` | `string` |
| 135 | `buildClearRefreshCookieHeader(isSecure: boolean)` | `string` |
| 143 | `buildOAuthCallbackHtml(params: { authCode: string; authError: string; authState: string; callbackPath: string; })` | `string` |
| 228 | `getCachedOAuthClientsState()` | `ReturnType<typeof loadOAuthClients>` |
| 235 | `loadOAuthClients()` | `{ targetClientId: string; clients: Map<string, OAuthClientRecord>; envClientId: string }` |
| 253 | `registerOAuthJson(rawJson: string)` | `boolean` |
| 344 | `getActiveOAuthClient(state: ReturnType<typeof loadOAuthClients>, preferredClientId?: string)` | `OAuthClientRecord \| null` |
| 365 | `resolveRedirectUriForOrigin(client: OAuthClientRecord \| null, targetClientId: string, origin: string)` | `{ redirectUri: string \| null; offlineSupported: boolean }` |
| 412 | `isAllowedOrigin(originUrl: string)` | `boolean` |
| 460 | `sendJson(res: ServerResponse, statusCode: number, data: unknown)` | `void` |
| 487 | `assertPlainJsonObject(parsed: unknown)` | `Record<string, any>` |
| 494 | `assertJsonContentType(req: IncomingMessage)` | `void` |
| 503 | `readJsonBody(req: IncomingMessage & { body?: any })` | `Promise<Record<string, any>>` |
| 589 | `getClientIp(req: IncomingMessage)` | `string` |
| 621 | `checkRateLimit(req: IncomingMessage, scope: 'api' \| 'ai', maxRequests: number)` | `{ allowed: boolean; retryAfterSec: number }` |
| 659 | `getCookieSecretMaterial(activeClient: OAuthClientRecord)` | `string` |
| 680 | `sanitizeAiApiKey(rawKey: unknown)` | `string` |
| 694 | `extractAiApiKey(bodyKey: unknown, headerKey: unknown)` | `string` |
| 698 | `isDefinitiveInvalidAiKey(err: any)` | `boolean` |
| 714 | `isAiTimeoutError(err: any)` | `boolean` |
| 731 | `shouldTryNextAiModel(err: any)` | `boolean` |
| 755 | `redactAiKey(msg: string, apiKey?: string)` | `string` |
| 763 | `classifyAiError(err: any, apiKey?: string)` | `{ status: number; code: string; message: string; details?: string }` |
| 824 | `createVercelAbortSignal(timeoutMs: number)` | `AbortSignal \| undefined` |
| 831 | `buildVercelFastThinkingConfig(model: string, mode: 'ping' \| 'standard' = 'standard')` | `Record<string, unknown> \| undefined` |
| 851 | `isAllowedVercelGeminiModel(name: unknown)` | `boolean` |
| 870 | `sanitizeVercelPromptTags(text: string)` | `string` |
| 877 | `buildVercelModelOrder(defaults: readonly string[], preferredModel?: unknown)` | `string[]` |
| 885 | `discoverVercelGeminiModels(apiKey: string)` | `Promise<string[]>` |
| 913 | `usable(name)` | `boolean` |
| 962 | `createVercelAiClient(apiKey: string, timeoutMs = 24000)` | `GoogleGenAI` |
| 972 | `handler(req: IncomingMessage & { body?: any }, res: ServerResponse)` | `Promise<void>` |

**Environment reads**

`315 process.env.GOOGLE_CLIENT_ID` · `315 process.env.VITE_GOOGLE_CLIENT_ID` · `317 process.env.GOOGLE_CLIENT_SECRET` · `318 process.env.GOOGLE_OAUTH_SECRET` · `319 process.env.CLIENT_SECRET` · `375 process.env.GOOGLE_REDIRECT_URI` · `376 process.env.GOOGLE_REDIRECT_URI` · `413 process.env.ALLOWED_ORIGINS` · `414 process.env.ALLOWED_ORIGINS` · `434 process.env.VERCEL_URL` · `435 process.env.VERCEL_BRANCH_URL` · `436 process.env.VERCEL_PROJECT_PRODUCTION_URL` · `448 process.env.APP_URL` · `449 process.env.APP_URL` · `592 process.env.VERCEL` · `660 process.env.SESSION_SECRET` · `1381 process.env.NATIVE_CLIENT_SECRET`

**I/O, listeners and route registration with first argument**

`887 fetch('https://generativelanguage.googleapis.com/v1beta/models')` · `1088 ai.models.generateContent({ model, contents: 'Reply with exactly: READY', config: { abortSignal: createVercelAbortSignal(8500), ...(thinkingConfig ? { thinkingConfig } : {}), }, })` · `1168 ai.models.generateContent(ObjectLiteralExpression)` · `1307 ai.models.generateContent(ObjectLiteralExpression)` · `1410 fetch('https://oauth2.googleapis.com/token')` · `1464 fetch('https://oauth2.googleapis.com/token')`

</details>

<details><summary>capacitor.config.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 @capacitor/cli`

</details>

<details><summary>eslint.config.mjs · outside the main web import tree</summary>

**Imports and re-exports**

`1 @firebase/eslint-plugin-security-rules`

</details>

<details><summary>scripts/_probe.mjs · outside the main web import tree</summary>

**Imports and re-exports**

`1 playwright-core`

</details>

<details><summary>scripts/cloudflare-worker/worker.js · outside the main web import tree</summary>

| Line | Callable and input | Return |
|---|---|---|
| 10 | `fetch(request, env)` | `Promise<Response>` |

**I/O, listeners and route registration with first argument**

`59 fetch('https://oauth2.googleapis.com/token')` · `97 fetch('https://oauth2.googleapis.com/token')`

</details>

<details><summary>server.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 express-rate-limit` · `2 express` · `3 path` · `4 fs` · `5 google-auth-library` · `6 ./src/lib/server/authSecurity` · `18 ./src/lib/server/aiMentorServer` · `644 vite`

**Types and fields**

`29 OAuthClientRecord (clientId, clientSecret, redirectUris)`

| Line | Callable and input | Return |
|---|---|---|
| 59 | `registerOAuthJson(rawJson: string)` | `boolean` |
| 150 | `getActiveOAuthClient(preferredClientId?: string)` | `OAuthClientRecord \| null` |
| 167 | `resolveRedirectUriForOrigin(client: OAuthClientRecord \| null, origin: string)` | `{ redirectUri: string \| null; offlineSupported: boolean }` |
| 229 | `getCookieSecretMaterial(activeClient: OAuthClientRecord)` | `string` |
| 233 | `getIsSecureRequest(req: express.Request)` | `boolean` |
| 362 | `googleAuthCallbackHandler(req: express.Request, res: express.Response)` | `void` |
| 437 | `isAllowedOrigin(originUrl: string)` | `boolean` |
| 641 | `startServer()` | `Promise<void>` |

**Environment reads**

`124 process.env.GOOGLE_CLIENT_ID` · `124 process.env.VITE_GOOGLE_CLIENT_ID` · `126 process.env.GOOGLE_CLIENT_SECRET` · `127 process.env.GOOGLE_OAUTH_SECRET` · `128 process.env.CLIENT_SECRET` · `173 process.env.GOOGLE_REDIRECT_URI` · `174 process.env.GOOGLE_REDIRECT_URI` · `230 process.env.SESSION_SECRET` · `271 process.env.NATIVE_CLIENT_SECRET` · `385 process.env.PORT` · `385 process.env.PORT` · `419 process.env.NODE_ENV` · `425 process.env.ALLOWED_ORIGINS` · `426 process.env.ALLOWED_ORIGINS` · `448 process.env.VERCEL_URL` · `449 process.env.VERCEL_BRANCH_URL` · `450 process.env.VERCEL_PROJECT_PRODUCTION_URL` · `462 process.env.APP_URL` · `463 process.env.APP_URL` · `643 process.env.NODE_ENV` · `643 process.env.VERCEL` · `650 process.env.VERCEL` · `658 process.env.VERCEL`

**I/O, listeners and route registration with first argument**

`211 googleAuthRouter.get('/config')` · `243 googleAuthRouter.post('/exchange')` · `304 googleAuthRouter.post('/refresh')` · `357 googleAuthRouter.post('/logout')` · `380 googleAuthRouter.get('/callback')` · `384 app.set('trust proxy')` · `388 app.use('/api')` · `402 app.use(express.json({ limit: '512kb' }))` · `403 app.use('/api')` · `415 app.use(callback)` · `512 app.use('/api/')` · `515 app.use('/api/auth/google')` · `516 app.get('/api/auth/callback')` · `528 app.use('/api/ai/')` · `530 app.post('/api/ai/test')` · `548 app.post('/api/ai/mentor')` · `575 app.post('/api/ai/chat')` · `612 app.get('/api/health')` · `616 app.use('/api')` · `620 app.use(callback)` · `649 app.use(vite.middlewares)` · `652 app.use(express.static(distPath))` · `653 app.get('*')` · `659 app.listen(PORT)`

</details>

<details><summary>src/App.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `10 react-dom` · `11 motion/react` · `12 lucide-react` · `40 @/components/ui/button` · `41 ./context/AppContext` · `51 ./lib/utils` · `52 ./lib/studyBlock` · `53 ./hooks/useHaptic` · `54 ./hooks/useAuthToken` · `55 ./hooks/useCapacitorSetup` · `56 ./lib/gemini` · `57 ./lib/coach/engine` · `58 canvas-confetti` · `59 ./components/backlog/Tracker360GoalBox` · `60 ./components/TimeBar` · `62 ./pages/Dashboard` · `63 ./pages/Missions` · `64 ./pages/Store` · `65 ./pages/Settings` · `66 ./pages/Analytics` · `67 ./pages/Syllabus` · `68 ./lib/haptics` · `69 ./lib/notifications` · `70 ./lib/sync/syncTestRunner` · `71 ./hooks/useNotificationScheduler` · `72 ./components/NotificationToastContainer` · `73 ./components/OfflineIndicator` · `74 ./components/ai/FloatingAIMentor` · `75 ./components/onboarding/NewUserOnboardingWizard` · `76 ./lib/goalPresets` · `77 ./lib/firebase` · `80 ./components/ui/liquid-glass-button` · `85 ./components/ui/web-gl-shader` · `89 ./components/ui/text-reveal` · `90 ./components/PageSkeleton` · `92 ./pages/Protocols` · `93 ./pages/Rivals` · `94 ./pages/BacklogHQ` · `95 ./pages/Profile` · `96 ./pages/History` · `108 @capacitor/core` · `109 @capacitor/app` · `320 ./pages/Missions` · `321 ./pages/Store` · `322 ./pages/Settings` · `323 ./pages/Analytics` · `324 ./pages/Syllabus` · `325 ./pages/Protocols` · `326 ./pages/Rivals` · `327 ./pages/BacklogHQ` · `328 ./pages/Profile` · `329 ./pages/History` · `3035 ./components/TourGuide` · `3037 ./components/ErrorBoundary`

**Types and fields**

`345 MorningRoadmapStep ("welcome" \| "days_left" \| "metrics" \| "absence" \| "analysis")`

| Line | Callable and input | Return |
|---|---|---|
| 63 | `Missions()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Missions")>` |
| 64 | `Store()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Store")>` |
| 65 | `SettingsPage()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Settings")>` |
| 66 | `Analytics()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Analytics")>` |
| 67 | `Syllabus()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Syllabus")>` |
| 79 | `LiquidButton()` | `Promise<{ default: never; } \| { default: ({ className, variant, size, asChild, children, ...props }: React.ComponentProps<"button"> & import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/class-variance-authority/dist/index").VariantProps<(props?: { variant?: "default" \| "link" \| "destructive" \| "outline" \| "secondary" \| "ghost"; size?: "default" \| "sm" \| "lg" \| "xl" \| "xxl" \| "icon"; } & import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/class-variance-authority/dist/types").ClassProp) => string> & { asChild?: boolean; }) => React.JSX.Element; }>` |
| 84 | `WebGLShader()` | `Promise<{ default: never; } \| { default: () => React.JSX.Element; }>` |
| 92 | `Protocols()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Protocols")>` |
| 93 | `Rivals()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Rivals")>` |
| 94 | `BacklogHQ()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/BacklogHQ")>` |
| 95 | `Profile()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/Profile")>` |
| 96 | `History()` | `Promise<typeof import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/pages/History")>` |
| 111 | `AppContent()` | `React.JSX.Element` |
| 192 | `listener()` | `void` |
| 237 | `updateBattery()` | `void` |
| 262 | `handleScroll()` | `void` |
| 296 | `timer()` | `void` |
| 319 | `preloadRoutes()` | `void` |
| 382 | `handleEnterApp()` | `void` |
| 396 | `handleStartSignIn()` | `Promise<void>` |
| 419 | `checkRollover()` | `void` |
| 488 | `toggleTheme()` | `void` |
| 512 | `updateDate()` | `void` |
| 520 | `todayBacklogTasks()` | `Todo[]` |
| 537 | `handleOpen()` | `void` |
| 542 | `handleDismissTracker360GoalBox()` | `void` |
| 550 | `handleStartTask(task: Todo)` | `void` |
| 587 | `handleRemoteStartFocus()` | `void` |
| 650 | `showToast(msg: string)` | `void` |
| 655 | `handleTabChange(tabId: string)` | `void` |
| 702 | `yesterdayEntry(h)` | `boolean` |
| 705 | `yesterdayMetric(m)` | `boolean` |
| 723 | `handleGlobalClick(e: Event)` | `void` |
| 767 | `handleNameSubmit(e: React.FormEvent)` | `void` |
| 775 | `handleRolloverSubmit(e: React.FormEvent)` | `Promise<void>` |
| 816 | `filteredTodos(t)` | `boolean` |
| 819 | `filteredPlanned(t)` | `boolean` |
| 864 | `handleAbsenceContinue(e?: React.FormEvent)` | `void` |
| 867 | `reasons(dateStr)` | `{ date: string; reason: string; }` |
| 879 | `handleDaysLeftAcknowledge()` | `void` |
| 889 | `yesterdayEntry(h)` | `boolean` |
| 892 | `yesterdayMetric(m)` | `boolean` |
| 928 | `handleCompleteMorningFlow()` | `void` |
| 943 | `closeRollover()` | `void` |
| 952 | `handleMissedDaysSubmit(e: React.FormEvent)` | `void` |
| 954 | `reasons(dateStr)` | `{ date: string; reason: string; }` |
| 974 | `playLevelUpSound()` | `void` |
| 981 | `playTone(freq: number, startTime: number, duration: number, type: OscillatorType = "sine", vol: number = 0.2)` | `void` |
| 1082 | `heartbeatInterval()` | `void` |
| 1138 | `upcomingTodos(t)` | `string` |
| 1178 | `handleKeyDown(e: KeyboardEvent)` | `void` |
| 1221 | `tabObj(t)` | `boolean` |
| 1295 | `tabIndex(t)` | `boolean` |
| 1298 | `handleSwipeLeft()` | `void` |
| 1305 | `handleSwipeRight()` | `void` |
| 1312 | `handleNavigationKeyDown(e: React.KeyboardEvent<HTMLDivElement>)` | `void` |
| 1315 | `currentIdx(tab)` | `boolean` |
| 1354 | `handleTouchStart(e: React.TouchEvent)` | `void` |
| 1370 | `handleTouchMove(e: React.TouchEvent)` | `void` |
| 1376 | `handleTouchEnd()` | `void` |
| 1538 | `renderContent()` | `React.JSX.Element` |
| 1955 | `targetEntry(h)` | `boolean` |
| 2054 | `incompletePlanned(t: any)` | `boolean` |
| 3039 | `App()` | `React.JSX.Element` |

**State and refs**

`114 [isPowerSaver, setIsPowerSaver] useState` · `115 [activeTab, setActiveTab] useState` · `116 [showShortcutsModal, setShowShortcutsModal] useState` · `117 showShortcutsModalRef useRef` · `122 levelRef useRef` · `188 lastBackPressRef useRef` · `248 processedHistoryRef useRef` · `254 [scrollDirection, setScrollDirection] useState` · `255 [isAtTop, setIsAtTop] useState` · `256 lastScrollYRef useRef` · `257 scrollTickingRef useRef` · `258 isAtTopRef useRef` · `259 scrollDirectionRef useRef` · `293 [forceLoaded, setForceLoaded] useState` · `347 [morningStep, setMorningStep] useState` · `363 isMorningRoadmapActiveRef useRef` · `371 [onboardingModalActive, setOnboardingModalActive] useState` · `393 [isSigningInStart, setIsSigningInStart] useState` · `394 [startAuthError, setStartAuthError] useState` · `468 [showLevelUp, setShowLevelUp] useState` · `469 [prevLevel, setPrevLevel] useState` · `470 [showNameModal, setShowNameModal] useState` · `471 [tempName, setTempName] useState` · `472 [quote, setQuote] useState` · `474 [isDarkMode, setIsDarkMode] useState` · `490 [missedDayInputs, setMissedDayInputs] useState` · `501 [toastMessage, setToastMessage] useState` · `502 [proTip, setProTip] useState` · `508 [showTracker360GoalBox, setShowTracker360GoalBox] useState` · `509 [todayDateStr, setTodayDateStr] useState` · `596 [visitedTabs, setVisitedTabs] useState` · `679 [sleepInput, setSleepInput] useState` · `682 [sleepMinsInput, setSleepMinsInput] useState` · `685 [screenInput, setScreenInput] useState` · `688 [screenMinsInput, setScreenMinsInput] useState` · `691 [rolloverStep, setRolloverStep] useState` · `1042 lastHourNotified useRef` · `1043 stateRef useRef` · `1073 notifiedTasksRef useRef` · `1296 [direction, setDirection] useState` · `1349 touchStartX useRef` · `1350 touchEndX useRef` · `1351 touchStartY useRef` · `1352 touchEndY useRef`

**Effect lines**

`118` · `184` · `190` · `230` · `261` · `295` · `318` · `364` · `373` · `415` · `478` · `511` · `532` · `536` · `586` · `671` · `694` · `722` · `746` · `754` · `962` · `1053` · `1075` · `1177`

**Rendered uppercase tags**

`1408 Suspense` · `1409 WebGLShader` · `1454 User` · `1479 RefreshCw` · `1516 Suspense` · `1523 LiquidButton` · `1541 Dashboard` · `1543 Syllabus` · `1545 Protocols` · `1547 Missions` · `1549 Store` · `1551 SettingsPage` · `1553 History` · `1555 Analytics` · `1557 BacklogHQ` · `1559 Rivals` · `1561 Profile` · `1563 Dashboard` · `1569 NotificationToastContainer` · `1587 AnimatePresence` · `1603 Trophy` · `1639 AnimatePresence` · `1656 TimeBar` · `1673 Button` · `1689 AnimatePresence` · `1708 Skull` · `1771 AnimatePresence` · `1807 Skull` · `1846 AnimatePresence` · `1868 RefreshCw` · `2101 BrainCircuit` · `2151 AnimatePresence` · `2169 AlertCircle` · `2228 AnimatePresence` · `2239 Trophy` · `2266 Tracker360GoalBox` · `2341 Icon` · `2351 LockIcon` · `2353 Icon` · `2408 Moon` · `2409 Sun` · `2425 Moon` · `2426 Sun` · `2475 Icon` · `2485 LockIcon` · `2487 Icon` · `2552 Trophy` · `2571 Zap` · `2599 AnimatePresence` · `2633 ErrorBoundary` · `2634 Suspense` · `2634 PageSkeleton` · `2667 AnimatePresence` · `2678 BrainCircuit` · `2702 AnimatePresence` · `2713 LockIcon` · `2735 AnimatePresence` · `2759 Keyboard` · `2775 X` · `2867 Icon` · `2949 Icon` · `2961 React.Fragment` · `3007 NewUserOnboardingWizard` · `3020 FloatingAIMentor` · `3030 OfflineIndicator` · `3041 AppProvider` · `3042 TourProvider` · `3043 ErrorBoundary` · `3044 AppContent`

**Environment reads**

`301 process.env.NODE_ENV`

**I/O, listeners and route registration with first argument**

`191 Capacitor.isNativePlatform()` · `241 battery.addEventListener("levelchange")` · `242 battery.addEventListener("chargingchange")` · `264 window.requestAnimationFrame(callback)` · `289 window.addEventListener("scroll")` · `290 window.removeEventListener("scroll")` · `303 (window as any).requestIdleCallback(callback)` · `334 (window as any).requestIdleCallback(preloadRoutes)` · `353 localStorage.getItem(′morning_roadmap_completed_${todayKey}′)` · `354 sessionStorage.getItem(′morning_roadmap_completed_${todayKey}′)` · `475 localStorage.getItem("theme")` · `481 localStorage.setItem("theme")` · `484 localStorage.setItem("theme")` · `494 sessionStorage.getItem("missedDayInputs")` · `538 window.addEventListener("open-tracker360-goalbox")` · `539 window.removeEventListener("open-tracker360-goalbox")` · `546 sessionStorage.setItem(′tracker360_briefing_seen_${todayKey}′)` · `554 sessionStorage.setItem(′tracker360_briefing_seen_${todayKey}′)` · `582 window.dispatchEvent(new CustomEvent("start-focus-task", { detail: { task: targetTask } }))` · `590 window.addEventListener("start-focus-task")` · `591 window.removeEventListener("start-focus-task")` · `599 localStorage.getItem("visited_tabs")` · `663 localStorage.setItem("visited_tabs")` · `680 sessionStorage.getItem("rollover_sleepInput")` · `683 sessionStorage.getItem("rollover_sleepMinsInput")` · `686 sessionStorage.getItem("rollover_screenInput")` · `689 sessionStorage.getItem("rollover_screenMinsInput")` · `734 document.addEventListener("pointerdown")` · `740 document.removeEventListener("pointerdown")` · `931 localStorage.setItem(′morning_roadmap_completed_${todayKey}′)` · `932 sessionStorage.setItem(′morning_roadmap_completed_${todayKey}′)` · `933 localStorage.setItem(′rollover_completed_${todayKey}′)` · `934 sessionStorage.setItem(′rollover_completed_${todayKey}′)` · `1078 Notification.requestPermission()` · `1089 localStorage.getItem("focusModeActive")` · `1244 window.dispatchEvent(new CustomEvent("shortcut:pomodoro"))` · `1255 window.dispatchEvent(new CustomEvent("shortcut:new-task"))` · `1267 window.dispatchEvent(new CustomEvent("shortcut:calendar-profile"))` · `1273 window.addEventListener("keydown")` · `1274 window.removeEventListener("keydown")`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 1472 | `button "button"` | `{handleStartSignIn}` | `{isSigningInStart}` |
| 1518 | `button Let's Go` | See element and parent form | — |
| 1523 | `LiquidButton ` | `{handleEnterApp}` | — |
| 1611 | `form ` | `{handleNameSubmit}` | — |
| 1612 | `input "Your Name"` | `{(e) => setTempName(e.target.value)}` | — |
| 1622 | `button START ADVENTURE` | See element and parent form | — |
| 1673 | `Button Continue →` | `{handleDaysLeftAcknowledge}` | — |
| 1725 | `form ` | `{handleAbsenceContinue}` | — |
| 1735 | `input "Reason for missing study..."` | `{(e) => setMissedDayInputs((prev) => ({ ...prev, [dateStr]: e.target.value }))}` | — |
| 1746 | `button Submit Debrief & View Yesterday's Analysis` | See element and parent form | — |
| 1754 | `button Acknowledge & View Yesterday's Analysis` | `{handleAbsenceContinue}` | — |
| 1830 | `button Forgive & Restart` | `{() => setConsistencyBroken(false)}` | — |
| 1876 | `form ` | `{handleRolloverSubmit}` | — |
| 1886 | `input "Hrs"` | `{(e) => setSleepInput(e.target.value)}` | — |
| 1896 | `input "Mins"` | `{(e) => setSleepMinsInput(e.target.value) }` | — |
| 1914 | `input "Hrs"` | `{(e) => setScreenInput(e.target.value)}` | — |
| 1924 | `input "Mins"` | `{(e) => setScreenMinsInput(e.target.value) }` | — |
| 1938 | `button Calculate Yesterday's Report` | See element and parent form | — |
| 2130 | `button Init Day Protocol & Enter Command Center` | `{morningStep ? handleCompleteMorningFlow : closeRollover}` | — |
| 2178 | `form ` | `{handleMissedDaysSubmit}` | — |
| 2197 | `textarea "I failed to execute because..."` | `{(e) => setMissedDayInputs((prev) => ({ ...prev, [dateStr]: e.target.value, })) }` | — |
| 2212 | `button SUBMIT & ACCEPT PENALTY` | See element and parent form | — |
| 2255 | `button ×` | `{() => setShowLevelUp(false)}` | — |
| 2305 | `motion.button {tab.label}` | `showToast, handleTabChange` | — |
| 2401 | `motion.button ` | `{toggleTheme}` | — |
| 2419 | `motion.button "Toggle theme"` | `{toggleTheme}` | — |
| 2440 | `motion.button {tab.label}` | `showToast, handleTabChange` | — |
| 2644 | `a About &amp; Google Data Usage` | See element and parent form | — |
| 2648 | `a Privacy Policy` | See element and parent form | — |
| 2652 | `a Terms of Service` | See element and parent form | — |
| 2656 | `a Contact` | See element and parent form | — |
| 2691 | `button ×` | `{() => setProTip(null)}` | — |
| 2724 | `button ×` | `{() => setToastMessage("")}` | — |
| 2737 | `motion.div ` | `{() => setShowShortcutsModal(false)}` | — |
| 2744 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 2770 | `button "Close shortcuts overlay"` | `{() => setShowShortcutsModal(false)}` | — |

</details>

<details><summary>src/__tests__/scenarios/01_xp_level100_and_store.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/utils` · `8 @/lib/goalPresets` · `14 @/lib/sync/backupSchema` · `15 @/lib/sync/reconciliation` · `16 @/lib/ai/studentContextBuilder` · `17 @/lib/storePricing` · `18 @/lib/rivals` · `19 ./testEnv`

| Line | Callable and input | Return |
|---|---|---|
| 22 | `storeDisplayCost(baseCost: number, uses: number)` | `number` |
| 23 | `storeChargedCost(baseCost: number, uses: number)` | `number` |

**Test groups**

`25 "Suite 01: XP Curve, Level 100 & Post-Level-100, and Store Economy (S001–S040)"`

</details>

<details><summary>src/__tests__/scenarios/02_auth_onboarding_settings.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/utils` · `11 @/context/AppContext` · `16 @/lib/sync/reconciliation` · `21 @/lib/sync/backupSchema` · `26 @/lib/goalPresets` · `33 ./testEnv`

**I/O, listeners and route registration with first argument**

`148 env.localStorage.setItem("levelup_active_uid")` · `153 env.localStorage.setItem("levelup_active_uid")` · `158 env.localStorage.setItem("levelup_active_uid")` · `163 env.localStorage.setItem("levelup_active_uid")` · `168 env.localStorage.setItem("levelup_active_uid")` · `180 env.localStorage.setItem("jee_tracker_state")` · `183 env.localStorage.getItem("jee_tracker_state_user_alice_111")` · `184 env.localStorage.getItem("jee_tracker_state")` · `188 env.localStorage.getItem("jee_tracker_state_user_bob_222")` · `192 env.localStorage.setItem("jee_tracker_state_user_alice_111")` · `193 env.localStorage.setItem("jee_tracker_state")` · `195 env.localStorage.getItem("jee_tracker_state_user_alice_111")`

**Test groups**

`35 "Suite 02: Auth, Namespace Isolation, Onboarding & Settings (S041–S075)"`

</details>

<details><summary>src/__tests__/scenarios/03_dashboard_tasks_and_rollover.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/taskContract` · `6 @/context/AppContext` · `13 @/lib/utils` · `23 ./testEnv`

**I/O, listeners and route registration with first argument**

`342 env.localStorage.setItem("rollover_completed_2026-12-23")`

**Test groups**

`25 "Suite 03: Dashboard Task Ripples, Syllabus Toggles, Logical Day & Rollover (S076–S115)"`

</details>

<details><summary>src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/sync/reconciliation` · `3 @/lib/sync/syncTestRunner` · `4 @/lib/utils` · `10 @/lib/sync/backupSchema` · `11 @/lib/lifeMetrics` · `12 ./testEnv`

| Line | Callable and input | Return |
|---|---|---|
| 14 | `simulateFullYearStudent(startDate = "2026-01-01", days = 365)` | `{ playerName: string; xp: number; level: number; level100Day: number; streakDays: number; bestStreak: number; totalXpGoal: number; history: any[]; practiceSessions: any[]; todos: any[]; lifeMetrics: any[]; syllabus: { Physics: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; Chemistry: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; Mathematics: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; }; lastSyncTimestamp: number; }` |
| 23 | `lifeMetrics(_, i)` | `{ day: number; sleep: number; screenTime: number; }` |
| 163 | `hasJan(m)` | `boolean` |
| 164 | `hasDec(m)` | `boolean` |

**Test groups**

`104 "Suite 04: Continuous 365-Day Tracking, History Integrity & Multi-Device Sync (S116–S145)"`

</details>

<details><summary>src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/backlog/engine` · `9 @/lib/backlog/adaptive` · `13 @/lib/backlog/signature` · `19 @/lib/backlog/syncRoadmap` · `24 @/lib/backlog/exportPdf` · `25 @/lib/backlog/types` · `26 @/context/AppContext` · `27 ./testEnv`

| Line | Callable and input | Return |
|---|---|---|
| 31 | `makeSettings(overrides: Partial<BacklogPlanSettings> = {})` | `BacklogPlanSettings` |
| 47 | `makeSubject(chapters: Array<Omit<BacklogSubject["chapters"][number], "practice"> & { practice?: BacklogSubject["chapters"][number]["practice"] }>, id = "physics", name = "Physics")` | `BacklogSubject` |
| 58 | `makePlan(subjects: BacklogSubject[], settingsOverrides: Partial<BacklogPlanSettings> = {}, id = "plan_1")` | `BacklogPlan` |
| 106 | `tasks(d)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").RoadmapTask[]` |
| 159 | `weekendWithWork(d)` | `boolean` |
| 194 | `roadmapPracticeMins(s, t)` | `number` |
| 199 | `bigChapters(_, i)` | `{ id: string; name: string; subject: string; lecturesRemaining: number; lectureDurationMinutes: number; order: number; practice: { enabled: boolean; questionCount: number; estimatedMinutesPerQuestion: number; }; }` |
| 331 | `overlap(s)` | `boolean` |
| 338 | `overlap(s)` | `boolean` |
| 360 | `updatedTodos(t)` | `Todo` |
| 365 | `activeFinal(t)` | `boolean` |
| 376 | `completedPhy(t)` | `Todo` |
| 391 | `withDone(t)` | `Todo` |
| 398 | `activeLecNums(a, b)` | `number` |
| 495 | `chemTodo(t)` | `boolean` |

**Test groups**

`72 "Suite 05: Tracker 360 / BacklogHQ Engine, Adaptive Recovery, Sync & PDF (S146–S185)"`

</details>

<details><summary>src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/coach/testRunner` · `3 @/lib/coach/engine` · `4 @/lib/coach/adapters/appContextAdapter` · `5 @/lib/coach/safety/sleepTier` · `6 @/lib/coach/student-model/knowledgeTracing` · `7 @/lib/coach/student-model/retentionModel` · `8 @/lib/coach/student-model/srlModel` · `9 @/lib/coach/metrics` · `10 @/lib/coach/baseline` · `11 @/lib/coach/trends` · `12 @/lib/coach/reporting/tone` · `13 @/lib/coach/reporting/validateReport` · `14 @/lib/coach/persistence/migrate` · `15 @/lib/coach/interventions/missionPlanner` · `16 @/lib/coach/normalize` · `17 ./testEnv`

| Line | Callable and input | Return |
|---|---|---|
| 38 | `history(_, i)` | `{ date: string; hoursStudied: number; xpEarned: number; completedTasks: any[]; screenTime: number; sleepTime: number; isMissed: boolean; missedReason: string; }` |
| 397 | `r3()` | `number` |
| 536 | `archived(_, i)` | `{ hours: number; day: number; }` |
| 537 | `lastWeek(s, d)` | `number` |
| 538 | `currentWeekWithoutToday(s, d)` | `number` |
| 562 | `calc(minsPerQ: number)` | `number` |

**Test groups**

`19 "Suite 06: Analytics Math & Deterministic Offline Coach Engine (S186–S230)"`

</details>

<details><summary>src/__tests__/scenarios/07_ai_mentor_and_backend_security.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/ai/studentContextBuilder` · `3 @/lib/ai/aiConfigStore` · `13 @/lib/ai/chatHistoryStore` · `21 @/lib/server/authSecurity` · `30 @/lib/server/aiMentorServer` · `37 ./testEnv` · `329 ../../../api/index`

| Line | Callable and input | Return |
|---|---|---|
| 39 | `makeTelemetry(overrides: Record<string, any> = {})` | `{ playerName: string; xp: number; level: number; streakDays: number; dailyTarget: number; totalXpGoal: number; class11EndDate: string; studentClass: string; targetExam: string; hoursStudiedToday: number; xpGainedToday: number; questionsSolved: number; accuracy: number; todos: { id: string; text: string; completed: boolean; xpReward: number; type: string; subject: string; chapter: string; dateScheduled: string; }[]; history: { date: string; hoursStudied: number; xpEarned: number; completedTasks: any[]; screenTime: number; sleepTime: number; }[]; practiceSessions: { id: string; date: string; subject: string; chapter: string; attempted: number; correct: number; timeSpent: number; mistakes: string[]; }[]; syllabus: { Physics: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; Chemistry: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; Mathematics: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; }; todayDateStr: string; }` |
| 93 | `lifeMetrics(_, i)` | `{ date?: string; day: number; sleep: number; screenTime: number; }` |
| 150 | `hugeTodos(_, i)` | `{ id: string; text: string; completed: boolean; xpReward: number; type: string; dateScheduled: string; }` |
| 328 | `invokeApi(method: string, url: string, opts: { headers?: Record<string, string>; body?: any } = {})` | `Promise<{ statusCode: number; headers: Record<string, string>; bodyText: string; json: any; }>` |
| 342 | `on(ev: string, cb: any)` | `void` |
| 358 | `status(code: number)` | `any` |
| 362 | `json(obj: any)` | `any` |
| 367 | `send(text: any)` | `any` |
| 371 | `end(text?: any)` | `any` |

**I/O, listeners and route registration with first argument**

`207 env.localStorage.setItem("levelup_active_uid")` · `212 env.localStorage.setItem("levelup_active_uid")` · `229 env.localStorage.setItem(AI_CHAT_THREADS_STORAGE)`

**Test groups**

`69 "Suite 07: AI Mentor Context, Config/Chat Stores, Prompt Safety & Backend Security (S231–S265)"`

</details>

<details><summary>src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/studyBlock` · `11 @/lib/calendar` · `19 @/lib/utils` · `20 @/context/AppContext` · `21 ./testEnv`

**I/O, listeners and route registration with first argument**

`74 env.localStorage.setItem("LEVELUP_SCHEDULE_PROFILE")` · `75 env.localStorage.setItem("levelup_active_uid")` · `184 env.localStorage.setItem("google_access_token")` · `185 env.localStorage.setItem("google_token_expires_at")` · `207 env.localStorage.setItem("google_access_token")` · `208 env.localStorage.setItem("google_token_expires_at")` · `234 env.localStorage.setItem("google_access_token")` · `235 env.localStorage.setItem("google_token_expires_at")` · `251 env.localStorage.setItem("google_access_token")` · `252 env.localStorage.setItem("google_token_expires_at")`

**Test groups**

`23 "Suite 08: StudyBlock Scheduling, Overnight Blocks & Google Calendar API Edge Cases (S266–S290)"`

</details>

<details><summary>src/__tests__/scenarios/testEnv.ts · verification</summary>

**Imports and re-exports**

`1 vitest`

**Types and fields**

`3 MemoryStorage (getItem, setItem, removeItem, clear, key, length, dump)`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `createMemoryStorage(initial: Record<string, string> = {})` | `MemoryStorage` |
| 27 | `length()` | `number` |
| 34 | `installBrowserGlobals(options?: { localStorage?: MemoryStorage; sessionStorage?: MemoryStorage; })` | `{ localStorage: MemoryStorage; sessionStorage: MemoryStorage; window: { localStorage: MemoryStorage; sessionStorage: MemoryStorage; location: { origin: string; href: string; }; dispatchEvent: import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/vitest/dist/index").Mock<import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/vitest/dist/chunks/config.d.BpJq6tRA").w>; addEventListener: import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/vitest/dist/index").Mock<import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/vitest/dist/chunks/config.d.BpJq6tRA").w>; removeEventListener: import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/vitest/dist/index").Mock<import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/vitest/dist/chunks/config.d.BpJq6tRA").w>; crypto: Crypto; }; restore: () => void; }` |
| 73 | `createBaseSyllabus()` | `{ Physics: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; Chemistry: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; Mathematics: { name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }[]; }` |
| 74 | `mk(name: string, tier: string)` | `{ name: string; tier: string; accuracy: number; pyq: number; confidence: string; status: string; lectures: number; backlog: number; mastery: number; lastLectureNumber: number; }` |

**I/O, listeners and route registration with first argument**

`24 store.clear()`

</details>

<details><summary>src/components/AnimatedNumber.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react`

| Line | Callable and input | Return |
|---|---|---|
| 4 | `AnimatedNumber({ value }: { value: number })` | `React.JSX.Element` |
| 11 | `display(current)` | `string` |

**Effect lines**

`7`

</details>

<details><summary>src/components/CoachAnalysisModal.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `29 @/context/AppContext` · `30 @/lib/coach/engine` · `31 @/lib/coach/adapters/appContextAdapter` · `32 @/lib/haptics` · `33 @/lib/coach/types` · `34 @/hooks/useAiMentor`

**Types and fields**

`36 CoachAnalysisModalProps (isOpen, onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 41 | `CoachAnalysisModal({ isOpen, onClose }: CoachAnalysisModalProps)` | `any` |
| 85 | `handleSaveSleepAndScreen(e: React.FormEvent)` | `void` |
| 98 | `idx(h)` | `boolean` |
| 126 | `parseMetric(raw: string, fallback: number)` | `number` |
| 134 | `personalReport()` | `CoachReport` |
| 173 | `scenariosList()` | `{ id: string; name: string; desc: string; report: CoachReport; }[]` |
| 381 | `handleAcceptMission()` | `void` |

**State and refs**

`58 [activeTab, setActiveTab] useState` · `59 [selectedScenarioId, setSelectedScenarioId] useState` · `60 [missionAdded, setMissionAdded] useState` · `67 [step, setStep] useState` · `68 [sleepHrs, setSleepHrs] useState` · `71 [sleepMins, setSleepMins] useState` · `76 [screenHrs, setScreenHrs] useState` · `79 [screenMins, setScreenMins] useState`

**Rendered uppercase tags**

`402 AnimatePresence` · `426 X` · `433 Moon` · `447 Clock` · `476 Smartphone` · `517 BrainCircuit` · `548 Moon` · `558 FlaskConical` · `627 Flame` · `642 RefreshCw` · `660 MessageSquare` · `685 Activity` · `704 Award` · `753 Target` · `785 Plus` · `789 ShieldCheck` · `799 BookOpen` · `816 Flame` · `831 Zap` · `838 ArrowRight`

**I/O, listeners and route registration with first argument**

`649 window.dispatchEvent(new CustomEvent("open-ai-mentor-chat", { detail: { prompt: "Walk me through my latest Cognitive Mentor report and build an exact step-by-step recovery & study schedule.", }, }))`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 421 | `button "Close Analysis"` | `{onClose}` | — |
| 442 | `form ` | `{handleSaveSleepAndScreen}` | — |
| 450 | `input "Hrs"` | `{(e) => setSleepHrs(e.target.value)}` | — |
| 461 | `input "Mins"` | `{(e) => setSleepMins(e.target.value)}` | — |
| 479 | `input "Hrs"` | `{(e) => setScreenHrs(e.target.value)}` | — |
| 490 | `input "Mins"` | `{(e) => setScreenMins(e.target.value)}` | — |
| 503 | `button Confirm & View Cognitive Evaluation →` | See element and parent form | — |
| 544 | `button Edit Sleep & Screen` | `{() => setStep(1)}` | — |
| 566 | `button ` | `{() => { setSelectedScenarioId(sc.id); setMissionAdded(false); }}` | — |
| 636 | `button Refresh` | `{() => refreshAiBriefing()}` | `{isAiLoading}` |
| 645 | `button Open Mentor Chat` | `onClose` | — |
| 781 | `button Accept Mission Into Daily Objectives (+ XP)` | `{handleAcceptMission}` | — |
| 834 | `button Enter Command Center` | `{onClose}` | — |

</details>

<details><summary>src/components/DeepFocusOverlay.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react`

**Types and fields**

`5 DeepFocusOverlayProps (sessionStartTime, onStop)`

| Line | Callable and input | Return |
|---|---|---|
| 10 | `DeepFocusOverlay({ sessionStartTime, onStop, }: DeepFocusOverlayProps)` | `any` |
| 17 | `interval()` | `void` |
| 22 | `formatTimeBig(seconds: number)` | `string` |

**State and refs**

`14 [elapsedTime, setElapsedTime] useState`

**Effect lines**

`16`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 65 | `button Disengage` | `{onStop}` | — |

</details>

<details><summary>src/components/ErrorBoundary.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 lucide-react`

**Types and fields**

`4 Props (children)` · `8 State (hasError, error)` · `13 ErrorBoundary (props, state, , getDerivedStateFromError, componentDidCatch, render)`

| Line | Callable and input | Return |
|---|---|---|
| 24 | `getDerivedStateFromError(error: Error)` | `State` |
| 28 | `componentDidCatch(error: Error, errorInfo: ErrorInfo)` | `void` |
| 32 | `render()` | `string \| number \| bigint \| boolean \| Iterable<React.ReactNode> \| Promise<string \| number \| bigint \| boolean \| React.ReactPortal \| React.ReactElement<unknown, string \| React.JSXElementConstructor<any>> \| Iterable<React.ReactNode>> \| React.JSX.Element` |
| 54 | `key(k)` | `boolean` |
| 101 | `key(k)` | `boolean` |

**Rendered uppercase tags**

`36 AlertTriangle` · `85 RefreshCw` · `92 RefreshCw`

**I/O, listeners and route registration with first argument**

`52 localStorage.getItem("levelup_active_uid")` · `52 localStorage.getItem("levelup_active_namespace")` · `54 localStorage.getItem(k)` · `56 localStorage.getItem(key)` · `73 localStorage.setItem(key)` · `80 sessionStorage.clear()` · `98 sessionStorage.clear()` · `99 localStorage.getItem("levelup_active_uid")` · `99 localStorage.getItem("levelup_active_namespace")` · `101 localStorage.getItem(k)` · `103 localStorage.getItem(key)` · `108 localStorage.setItem(key)`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 49 | `button AUTO-REPAIR & RESTORE` | `Boolean, String, isNaN` | — |
| 88 | `button RELOAD APP` | `{() => window.location.reload()}` | — |
| 95 | `button CLEAR SESSION & RESTART` | `Boolean, String` | — |

</details>

<details><summary>src/components/GoalPaceSelector.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 lucide-react` · `12 @/lib/goalPresets` · `21 @/lib/sync/reconciliation`

**Types and fields**

`23 GoalPaceSelection (goalXp, dailyGoalHours, goalMode)` · `29 GoalPaceSelectorProps (endDate, currentXp, totalXpGoal, dailyGoalHours, goalMode, compact, onSelect)`

| Line | Callable and input | Return |
|---|---|---|
| 92 | `formatTargetDateLabel(endDate: string \| null \| undefined)` | `string` |
| 110 | `GoalPaceSelector({ endDate, currentXp, totalXpGoal, dailyGoalHours, goalMode = "preset", compact = false, onSelect, }: GoalPaceSelectorProps)` | `React.JSX.Element` |
| 120 | `{ daysRemaining, cards, recommendedCard, otherCards }()` | `{ daysRemaining: number; cards: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/goalPresets").ComputedGoalPaceCard[]; recommendedCard: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/goalPresets").ComputedGoalPaceCard; otherCards: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/goalPresets").ComputedGoalPaceCard[]; }` |
| 125 | `currentRequiredDaily()` | `number` |
| 130 | `activePresetId()` | `string` |
| 157 | `handlePresetClick(hoursPerDay: number, goalXp: number)` | `void` |
| 168 | `handleCustomToggle()` | `void` |
| 179 | `handleCustomHoursChange(value: number)` | `void` |
| 193 | `handleRawXpChange(text: string)` | `void` |

**State and refs**

`134 [customOpen, setCustomOpen] useState` · `135 [showRawXp, setShowRawXp] useState` · `136 [customHours, setCustomHours] useState` · `145 [rawXpDraft, setRawXpDraft] useState`

**Rendered uppercase tags**

`215 AlertTriangle` · `256 Zap` · `280 CheckCircle2` · `375 Check` · `434 SlidersHorizontal` · `453 Check` · `498 Minus` · `520 Plus` · `551 ChevronDown`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 225 | `button Switch to 8h/Day` | `{() => handlePresetClick(recommendedCard.hoursPerDay, recommendedCard.goalXp)}` | — |
| 236 | `button "button"` | `{() => handlePresetClick(recommendedCard.hoursPerDay, recommendedCard.goalXp)}` | — |
| 351 | `button "button"` | `{() => handlePresetClick(card.hoursPerDay, card.goalXp)}` | — |
| 412 | `button "button"` | `{handleCustomToggle}` | — |
| 491 | `button "Decrease daily study hours"` | `{() => handleCustomHoursChange(clampedCustomHours - 0.5)}` | `{clampedCustomHours <= 1}` |
| 513 | `button "Increase daily study hours"` | `{() => handleCustomHoursChange(clampedCustomHours + 0.5)}` | `{clampedCustomHours >= MAX_ACHIEVABLE_DAILY_HOURS}` |
| 528 | `input {clampedCustomHours}` | `{(e) => handleCustomHoursChange(Number(e.target.value))}` | — |
| 546 | `button Optional: Enter exact total XP goal` | `{() => setShowRawXp((prev) => !prev)}` | — |
| 558 | `input "Exact total XP goal"` | `{(e) => handleRawXpChange(e.target.value)}` | — |

</details>

<details><summary>src/components/ImmersiveTimer.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `5 @/lib/haptics` · `6 @capacitor/core`

**Types and fields**

`8 ImmersiveTimerProps (initialSeconds, taskId, taskName, isStrictMode, onComplete, onExitEarly)`

| Line | Callable and input | Return |
|---|---|---|
| 17 | `ImmersiveTimer({ initialSeconds, taskId, taskName, isStrictMode, onComplete, onExitEarly, }: ImmersiveTimerProps)` | `any` |
| 119 | `requestFS()` | `void` |
| 128 | `handleVisibilityChange()` | `void` |
| 134 | `handleFullscreenChange()` | `void` |
| 140 | `handleBlur()` | `void` |
| 157 | `triggerBreach(reason: string)` | `void` |
| 167 | `handleResumeFromBreach()` | `void` |
| 175 | `handleStop()` | `void` |
| 186 | `togglePause()` | `void` |
| 201 | `handleHoldStart()` | `void` |
| 209 | `handleHoldEnd()` | `void` |
| 219 | `formatTime(seconds: number)` | `string` |

**State and refs**

`31 [timeLeft, setTimeLeft] useState` · `44 [isActive, setIsActive] useState` · `45 [isPaused, setIsPaused] useState` · `46 [breaches, setBreaches] useState` · `47 [isBreached, setIsBreached] useState` · `48 [breachReason, setBreachReason] useState` · `50 endTimeRef useRef` · `51 completedRef useRef` · `52 onCompleteRef useRef` · `53 breachesRef useRef` · `54 isBreachedRef useRef` · `60 [holdProgress, setHoldProgress] useState` · `61 holdTimerRef useRef` · `63 containerRef useRef`

**Effect lines**

`70` · `79` · `115` · `190`

**Rendered uppercase tags**

`248 AnimatePresence` · `259 ShieldAlert` · `268 Play` · `285 AnimatePresence` · `293 CheckCircle2` · `304 Zap` · `315 AlertTriangle` · `349 Play` · `349 Pause` · `357 Square` · `376 XSquare`

**I/O, listeners and route registration with first argument**

`33 sessionStorage.getItem(′active_immersive_timer_${taskId \|\| 'general'}′)` · `85 sessionStorage.setItem(timerStorageKey)` · `99 sessionStorage.removeItem(timerStorageKey)` · `117 Capacitor.isNativePlatform()` · `121 containerRef.current.requestFullscreen()` · `126 requestFS()` · `146 document.addEventListener("visibilitychange")` · `147 document.addEventListener("fullscreenchange")` · `148 window.addEventListener("blur")` · `151 document.removeEventListener("visibilitychange")` · `152 document.removeEventListener("fullscreenchange")` · `153 window.removeEventListener("blur")` · `171 containerRef.current.requestFullscreen()` · `177 sessionStorage.removeItem(timerStorageKey)`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 264 | `button Resume Focus & Enter Fullscreen` | `{handleResumeFromBreach}` | — |
| 340 | `button {isPaused ? "Resume Session" : "Pause Session"}` | `{togglePause}` | — |
| 352 | `button "End Session"` | `{handleStop}` | — |
| 362 | `button ` | See element and parent form | — |

</details>

<details><summary>src/components/JeeSessionLogger.tsx · web dependency</summary>

**Imports and re-exports**

`1 ../lib/utils` · `2 react` · `3 react-dom` · `4 motion/react` · `5 @/components/ui/card` · `6 @/components/ui/button` · `7 lucide-react` · `8 @/context/AppContext` · `9 @/hooks/useHaptic`

**Types and fields**

`46 Subject (keyof typeof XP_RATES)` · `47 SessionType ("Lecture" \| "Theory" \| "Practice" \| "PYQs" \| "Revision" \| "DPP")` · `50 JeeSessionLoggerProps (pendingSessionLog, clearPendingSessionLog)`

| Line | Callable and input | Return |
|---|---|---|
| 60 | `JeeSessionLogger({ pendingSessionLog, clearPendingSessionLog, }: JeeSessionLoggerProps)` | `React.JSX.Element` |
| 144 | `stat(c)` | `boolean` |
| 196 | `matchedTodo(t)` | `boolean` |
| 226 | `handlePreLogCheck()` | `void` |
| 235 | `handleLogSession()` | `void` |
| 291 | `currentStats(c)` | `boolean` |
| 400 | `isDuplicate(t)` | `boolean` |

**State and refs**

`84 [isExpanded, setIsExpanded] useState` · `85 [pendingTaskId, setPendingTaskId] useState` · `86 [subject, setSubject] useState` · `87 [chapter, setChapter] useState` · `88 [isChapterModalOpen, setIsChapterModalOpen] useState` · `89 [sessionType, setSessionType] useState` · `90 [hours, setHours] useState` · `91 [minutes, setMinutes] useState` · `92 [lectureNumber, setLectureNumber] useState` · `93 [questions, setQuestions] useState` · `94 [difficulty, setDifficulty] useState` · `97 [accuracy, setAccuracy] useState` · `98 [isLectureComplete, setIsLectureComplete] useState` · `101 [questionType, setQuestionType] useState` · `102 [difficultyTier, setDifficultyTier] useState` · `103 [confidencePre, setConfidencePre] useState` · `104 [perceivedDifficulty, setPerceivedDifficulty] useState` · `105 [isTimed, setIsTimed] useState` · `106 [errorCounts, setErrorCounts] useState` · `117 [isErrorBreakdownOpen, setIsErrorBreakdownOpen] useState` · `120 [showDppModal, setShowDppModal] useState` · `121 [dppStatus, setDppStatus] useState` · `124 [dppMarksScored, setDppMarksScored] useState` · `125 [dppTotalMarks, setDppTotalMarks] useState`

**Effect lines**

`136` · `160`

**Rendered uppercase tags**

`492 Card` · `504 Activity` · `515 ChevronDown` · `520 AnimatePresence` · `529 CardContent` · `606 BookOpen` · `624 Button` · `1159 Button` · `1177 Activity` · `1188 AnimatePresence` · `1203 Button` · `1208 BookOpen` · `1210 Button` · `1218 X` · `1222 Button` · `1230 Activity` · `1234 Button` · `1241 BookOpen` · `1247 AnimatePresence` · `1324 Button` · `1331 Button` · `1356 AnimatePresence` · `1378 Button` · `1385 X`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 495 | `div ` | `{() => setIsExpanded(!isExpanded)}` | — |
| 544 | `button ` | `{() => { setSubject(s); setChapter(suggested); }}` | — |
| 579 | `button ` | `{() => setSessionType(t)}` | — |
| 600 | `div ` | `{() => setIsChapterModalOpen(true)}` | — |
| 642 | `input "e.g. 1.5"` | `setHours, parseFloat` | — |
| 703 | `input "e.g. 4"` | `{(e) => setLectureNumber(e.target.value)}` | — |
| 719 | `button ` | `{() => setDifficulty(d)}` | — |
| 735 | `input "e.g. 15"` | `setDppMarksScored, parseFloat, String` | — |
| 756 | `input "e.g. 20"` | `setDppTotalMarks, parseFloat` | — |
| 785 | `input "e.g. 45"` | `setQuestions, parseInt, String` | — |
| 821 | `input {accuracy}` | `{(e) => setAccuracy(parseInt(e.target.value))}` | — |
| 843 | `button "button"` | `{() => setQuestionType(qt)}` | — |
| 870 | `button "button"` | `{() => setDifficultyTier(t.tier as 1 \| 2 \| 3)}` | — |
| 891 | `button "button"` | `{() => setIsTimed(!isTimed)}` | — |
| 912 | `input "Forecast predicted score %"` | `setConfidencePre, parseInt, String` | — |
| 943 | `button ·` | `{() => setPerceivedDifficulty(item.val as any)}` | — |
| 964 | `button "button"` | `{() => setIsErrorBreakdownOpen((prev) => !prev)}` | — |
| 1079 | `button -` | `setErrorCounts` | `{count === 0}` |
| 1095 | `button +` | `setErrorCounts` | `{currentSum >= totalWrong}` |
| 1124 | `button ` | `{() => setIsLectureComplete(!isLectureComplete)}` | — |
| 1159 | `Button Inject Mission Data` | `{handlePreLogCheck}` | `{ !subject \|\| !chapter \|\| (sessionType !== "DPP" && !hours) \|\| (sessionType === "DPP" && (dppMarksScored === "" \|\| dppTotalMarks === "" \|\| parsedScored > parsedTotal \|\| parsedTotal <= 0)) }` |
| 1203 | `Button DPP Solved` | `{() => setDppStatus("solved")}` | — |
| 1210 | `Button Did Not Solve DPP` | `{() => setDppStatus("not_solved")}` | — |
| 1222 | `Button DPP Not Provided For Lecture` | `{() => setDppStatus("not_provided")}` | — |
| 1234 | `Button Schedule for Later` | `{() => setDppStatus("scheduled")}` | — |
| 1296 | `input "e.g. 15"` | `{(e) => setDppMarksScored(e.target.value)}` | — |
| 1309 | `input "e.g. 20"` | `{(e) => setDppTotalMarks(e.target.value)}` | — |
| 1324 | `Button Back` | `{() => setShowDppModal(false)}` | — |
| 1331 | `Button Confirm Logs` | `{() => { handleLogSession(); setShowDppModal(false); }}` | `{ dppStatus === "solved" && (parsedTotal <= 0 \|\| parsedScored > parsedTotal \|\| dppMarksScored === "" \|\| dppTotalMarks === "") }` |
| 1358 | `div ` | `{() => setIsChapterModalOpen(false)}` | — |
| 1362 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 1378 | `Button ` | `{() => setIsChapterModalOpen(false)}` | — |
| 1396 | `button ` | `{() => { setChapter(c.name); setIsChapterModalOpen(false); }}` | — |

</details>

<details><summary>src/components/LiveDayOverlay.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `15 @/context/AppContext` · `16 @/lib/coach/engine` · `17 @/lib/coach/reporting/validateReport` · `18 @/lib/utils`

**Types and fields**

`42 LiveDayOverlayProps (onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 20 | `parseTaskDate(id: string \| number, fallbackDate?: string)` | `Date` |
| 46 | `LiveDayOverlay({ onClose }: LiveDayOverlayProps)` | `any` |
| 81 | `todayStr()` | `string` |
| 84 | `timelineEvents()` | `any[]` |
| 133 | `todayTasks()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 137 | `pendingToday()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 141 | `completedTodayTasks()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 153 | `coachReport()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/coach/types").DeterministicCoachReport` |

**Rendered uppercase tags**

`224 X` · `236 Zap` · `260 Target` · `277 Clock` · `295 CheckCircle2` · `317 BrainCircuit` · `347 Target` · `389 Plus` · `443 Play` · `462 Icon`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 204 | `motion.div ` | `{onClose}` | — |
| 212 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 220 | `button ` | `{onClose}` | — |
| 362 | `button ` | `setTodos, onClose` | `{isLocked}` |
| 495 | `button Back to Dashboard` | `{onClose}` | — |

</details>

<details><summary>src/components/NotificationToastContainer.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `13 ../lib/notifications`

| Line | Callable and input | Return |
|---|---|---|
| 18 | `NotificationToastContainer()` | `any` |
| 22 | `unsubscribe(toast)` | `void` |
| 36 | `removeToast(id: string)` | `void` |
| 40 | `getToastIcon(type: InAppToast["type"])` | `React.JSX.Element` |
| 55 | `getToastBorder(type: InAppToast["type"])` | `"border-amber-500/50 bg-amber-950/90 text-amber-100 shadow-[0_0_25px_rgba(245,158,11,0.3)]" \| "border-yellow-500/40 bg-slate-900/95 text-yellow-100 shadow-[0_0_25px_rgba(234,179,8,0.25)]" \| "border-emerald-500/40 bg-slate-900/95 text-emerald-100 shadow-[0_0_25px_rgba(16,185,129,0.25)]" \| "border-cyan-500/40 bg-slate-900/95 text-cyan-100 shadow-[0_0_25px_rgba(6,182,212,0.25)]" \| "border-purple-500/40 bg-slate-900/95 text-purple-100 shadow-[0_0_25px_rgba(168,85,247,0.25)]"` |

**State and refs**

`19 [toasts, setToasts] useState`

**Effect lines**

`21`

**Rendered uppercase tags**

`43 Flame` · `45 Zap` · `47 CheckCircle2` · `49 Clock` · `51 Bell` · `79 AnimatePresence` · `108 X`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 103 | `button "Dismiss notification"` | `{() => removeToast(toast.id)}` | — |

</details>

<details><summary>src/components/OfflineIndicator.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 lucide-react` · `3 motion/react`

| Line | Callable and input | Return |
|---|---|---|
| 5 | `OfflineIndicator()` | `React.JSX.Element` |
| 12 | `handleOnline()` | `() => void` |
| 15 | `timer()` | `void` |
| 19 | `handleOffline()` | `void` |

**State and refs**

`6 [isOnline, setIsOnline] useState` · `9 [showReconnected, setShowReconnected] useState`

**Effect lines**

`11`

**Rendered uppercase tags**

`34 AnimatePresence` · `43 WifiOff` · `55 Wifi`

**I/O, listeners and route registration with first argument**

`24 window.addEventListener('online')` · `25 window.addEventListener('offline')` · `28 window.removeEventListener('online')` · `29 window.removeEventListener('offline')`

</details>

<details><summary>src/components/PageSkeleton.tsx · web dependency</summary>

**Imports and re-exports**

`1 react`

| Line | Callable and input | Return |
|---|---|---|
| 3 | `PageSkeleton()` | `React.JSX.Element` |

</details>

<details><summary>src/components/SortableTodoItem.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 @dnd-kit/sortable` · `3 @dnd-kit/utilities` · `4 motion/react` · `5 lucide-react` · `6 ./ui/neon-checkbox` · `7 ../context/AppContext` · `8 @/lib/utils`

**Types and fields**

`10 SortableTodoItemProps (todo, toggleTodo, deleteTodo, onMoveToToday, todayStr, key)`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `SortableTodoItem({ todo, toggleTodo, deleteTodo, onMoveToToday, todayStr: todayStrProp, }: SortableTodoItemProps)` | `React.JSX.Element` |

**Rendered uppercase tags**

`76 AnimatePresence` · `98 GripVertical` · `106 NeonCheckbox` · `190 Clock` · `197 Target` · `214 Calendar` · `246 ArrowUpRight` · `262 Play` · `275 Trash2`

**I/O, listeners and route registration with first argument**

`255 window.dispatchEvent(new CustomEvent("start-focus-task", { detail: { task: todo } }))`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 102 | `button ` | `{() => toggleTodo(todo.id)}` | — |
| 106 | `NeonCheckbox ` | `{() => {}}` | — |
| 237 | `button "Move this task into today's active study plan"` | `{(e) => { e.stopPropagation(); onMoveToToday(todo); }}` | — |
| 251 | `button "Start Deep Focus on this task"` | `inline handler` | — |
| 266 | `button "Delete task"` | `{() => deleteTodo(todo.id)}` | — |

</details>

<details><summary>src/components/StudyCalendar.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 lucide-react` · `24 ./coach/SpacedMemoryWidget` · `25 ../lib/firebase` · `35 ../context/AppContext` · `36 ../lib/calendar` · `45 date-fns` · `57 ../lib/utils` · `58 ../lib/studyBlock` · `59 ../lib/backlog/syncRoadmap` · `65 ../lib/backlog/engine`

| Line | Callable and input | Return |
|---|---|---|
| 82 | `safeParseDate(val: any)` | `Date \| null` |
| 108 | `safeFormat(val: any, fmt: string, fallback = "")` | `string` |
| 120 | `StudyCalendar({ onClose, dailyXpRequired = 100, onToggleTodo, }: { onClose?: () => void; dailyXpRequired?: number; onToggleTodo?: (id: any) => void; })` | `React.JSX.Element` |
| 163 | `setCalendarTodos(action)` | `void` |
| 185 | `handleOnline()` | `void` |
| 186 | `handleOffline()` | `void` |
| 210 | `timer()` | `void` |
| 217 | `showToast(msg: string, type: "success" \| "info" \| "error" = "info")` | `void` |
| 253 | `sync()` | `Promise<void>` |
| 353 | `next(t)` | `Todo \| { calendarEventId: any; calendarSynced: boolean; id: number \| string; text: string; completed: boolean; xpReward: number; type: string; priority?: "Low" \| "Medium" \| "High"; subject?: string; chapter?: string; lectureNumber?: number; lectureHours?: number; homeworkDone?: boolean; dppDone?: boolean; calendarTaskId?: string; startTime?: string; endTime?: string; durationMinutes?: number; isDeleted?: boolean; deletedAt?: number; backlogPlanId?: string; backlogChapterId?: string; backlogDayIndex?: number; backlogTaskType?: "lecture" \| "practice" \| "revision" \| "test"; backlogTaskSubtype?: string; isBacklogTask?: boolean; dateScheduled?: string; completedDate?: string; completedAt?: number; xpAwarded?: boolean; updatedAt?: number; }` |
| 358 | `match(e: any)` | `boolean` |
| 381 | `match(e: any)` | `boolean` |
| 407 | `handleFocus()` | `void` |
| 418 | `visibleDays()` | `Date[]` |
| 432 | `scheduledEvents()` | `{ id: string \| number; title: string; subject: string; calendarEventId?: string; start: Date; end: Date; completed: boolean; todo: any; isExternalGoogleEvent?: boolean; htmlLink?: string; }[]` |
| 477 | `deduplicatedCombined(ev)` | `boolean` |
| 485 | `isLecItem(ev: (typeof combined)[0])` | `boolean` |
| 504 | `hasConflict(lec)` | `boolean` |
| 510 | `unscheduledTasks()` | `Todo[]` |
| 519 | `handlePrev()` | `void` |
| 526 | `handleNext()` | `void` |
| 538 | `handleTimelineScroll(e: React.UIEvent<HTMLDivElement>)` | `void` |
| 574 | `timer()` | `void` |
| 654 | `lastTask(t)` | `string` |
| 684 | `scrollToTime()` | `void` |
| 703 | `currentSubjectChapters()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Chapter[]` |
| 720 | `ensureCalendarAuth()` | `Promise<boolean>` |
| 732 | `handleConnectGoogle()` | `Promise<void>` |
| 758 | `handleCalendarSync()` | `Promise<void>` |
| 804 | `mergedPendingTasks(pt)` | `boolean` |
| 824 | `outside(ge)` | `boolean` |
| 884 | `idx(item)` | `boolean` |
| 929 | `isLecture(item: { text?: string; type?: string; backlogTaskType?: string; lectureNumber?: number; summary?: string })` | `boolean` |
| 942 | `scheduledLectures(t)` | `boolean` |
| 968 | `alreadyMapped(li)` | `boolean` |
| 1110 | `cleanTodos(t)` | `Todo` |
| 1130 | `eventsToUpdate(t)` | `{ eventId: string; startTime: Date; endTime: Date; }` |
| 1141 | `eventsToCreate(t)` | `boolean` |
| 1152 | `createSingleFallbackEvent(t: (typeof eventsToCreate)[number])` | `Promise<boolean>` |
| 1158 | `existingMatch(ge: any)` | `boolean` |
| 1168 | `idx(ct)` | `boolean` |
| 1188 | `idx(ct)` | `boolean` |
| 1275 | `resolveIntendedDateForTask(task: Todo)` | `string` |
| 1285 | `found(rt)` | `boolean` |
| 1299 | `handleScheduleSingle(task: Todo)` | `Promise<void>` |
| 1315 | `updatedTodos(t)` | `Todo` |
| 1358 | `handleAutoSchedule()` | `Promise<void>` |
| 1379 | `dayExistingEnds(ms)` | `boolean` |
| 1396 | `tIndex(t)` | `boolean` |
| 1418 | `item(t)` | `boolean` |
| 1431 | `idx(t)` | `boolean` |
| 1448 | `item(t)` | `boolean` |
| 1461 | `idx(t)` | `boolean` |
| 1499 | `hours(_, i)` | `number` |
| 1501 | `renderTimeline()` | `React.JSX.Element` |
| 1670 | `updateGridDrag(currentClientY: number)` | `void` |
| 1696 | `handlePointerMove(moveEvent: React.PointerEvent \| PointerEvent)` | `void` |
| 1765 | `handlePointerUp()` | `void` |
| 1802 | `formatTimeInput(hour: number)` | `string` |
| 1845 | `formatTimeInput(hour: number)` | `string` |
| 1883 | `dayIndex(vd)` | `boolean` |
| 1967 | `renderDragFrame()` | `void` |
| 2028 | `scheduleUpdate(clientX: number, clientY: number)` | `void` |
| 2036 | `handlePointerMove(moveEvent: PointerEvent)` | `void` |
| 2107 | `handlePointerUp()` | `void` |
| 2543 | `renderResizeFrame()` | `void` |
| 2606 | `scheduleResize(clientY: number)` | `void` |
| 2613 | `handlePointerMove(moveEvent: PointerEvent \| React.PointerEvent)` | `void` |
| 2643 | `handlePointerUp(upEvent: PointerEvent \| React.PointerEvent)` | `void` |
| 2844 | `renderMonthGrid()` | `React.JSX.Element` |
| 2872 | `dayEvents(ev)` | `boolean` |
| 2908 | `renderSidebarContents(prefix: string)` | `React.JSX.Element` |
| 3529 | `isDuplicate(t)` | `boolean` |
| 3607 | `idx(c)` | `boolean` |

**State and refs**

`169 todosRef useRef` · `171 pendingTasksRef useRef` · `174 [googleEvents, setGoogleEvents] useState` · `175 [isOnline, setIsOnline] useState` · `178 [calendarSyncHealth, setCalendarSyncHealth] useState` · `181 [lastSyncErrorMsg, setLastSyncErrorMsg] useState` · `206 [toastMessage, setToastMessage] useState` · `208 [currentLocalTime, setCurrentLocalTime] useState` · `213 [toastType, setToastType] useState` · `226 [activeCalendars, setActiveCalendars] useState` · `234 [selectedSubject, setSelectedSubject] useState` · `235 [view, setView] useState` · `236 [currentDate, setCurrentDate] useState` · `237 [now, setNow] useState` · `238 [showMobileSidebar, setShowMobileSidebar] useState` · `239 [showSpacedMemory, setShowSpacedMemory] useState` · `241 dragInitialScroll useRef` · `242 autoScrollRef useRef` · `243 hasMovedRef useRef` · `244 justDraggedRef useRef` · `245 visualSelectionRef useRef` · `246 isSyncingRef useRef` · `247 autoSyncTimerRef useRef` · `248 inFlightTaskIdsRef useRef` · `534 [isScrollingTimeline, setIsScrollingTimeline] useState` · `535 [timelinePreviewText, setTimelinePreviewText] useState` · `536 scrollTimeoutRef useRef` · `587 [dragSelection, setDragSelection] useState` · `593 [liveDragOffsetMins, setLiveDragOffsetMins] useState` · `594 [liveResizeDeltaMins, setLiveResizeDeltaMins] useState` · `595 [showTaskModal, setShowTaskModal] useState` · `596 [taskSubject, setTaskSubject] useState` · `597 [taskName, setTaskName] useState` · `599 [modalStartTime, setModalStartTime] useState` · `600 [modalEndTime, setModalEndTime] useState` · `628 [resizingEventId, setResizingEventId] useState` · `631 [hoveredHandleId, setHoveredHandleId] useState` · `632 [, setResizingDeltaMins] useState` · `633 [resizeStartHeight, setResizeStartHeight] useState` · `634 [resizeStartY, setResizeStartY] useState` · `636 [taskPriority, setTaskPriority] useState` · `639 [taskChapter, setTaskChapter] useState` · `640 [taskType, setTaskType] useState` · `641 [lectureNumberInput, setLectureNumberInput] useState` · `642 [hasEditedLecture, setHasEditedLecture] useState` · `643 [autoSelected, setAutoSelected] useState` · `715 [dragEventId, setDragEventId] useState` · `716 [isDraggingEvent, setIsDraggingEvent] useState` · `717 [isSyncing, setIsSyncing] useState` · `718 [unsyncedChanges, setUnsyncedChanges] useState`

**Effect lines**

`155` · `183` · `199` · `209` · `251` · `572` · `602` · `645` · `666` · `683`

**Rendered uppercase tags**

`2302 X` · `2360 Check` · `2384 Atom` · `2387 Beaker` · `2390 Sigma` · `2452 Check` · `2470 ArrowRight` · `2477 Clock` · `2801 Clock` · `2921 ChevronLeft` · `2927 ChevronRight` · `3059 CheckCircle2` · `3178 AnimatePresence` · `3193 X` · `3198 CalendarIcon` · `3283 AnimatePresence` · `3567 Zap` · `3691 AnimatePresence` · `3712 CalendarIcon` · `3719 X` · `3733 CalendarIcon` · `3752 Menu` · `3765 ChevronLeft` · `3771 ChevronRight` · `3789 BrainCircuit` · `3807 AlertCircle` · `3817 AlertCircle` · `3843 CalendarIcon` · `3875 X` · `3884 AnimatePresence` · `3906 X` · `3908 SpacedMemoryWidget`

**I/O, listeners and route registration with first argument**

`190 window.addEventListener("online")` · `191 window.addEventListener("offline")` · `193 window.removeEventListener("online")` · `194 window.removeEventListener("offline")` · `410 window.addEventListener("focus")` · `414 window.removeEventListener("focus")` · `1777 window.removeEventListener("pointermove")` · `1781 window.removeEventListener("pointerup")` · `1785 window.removeEventListener("pointercancel")` · `1815 window.addEventListener("pointermove")` · `1820 window.addEventListener("pointerup")` · `1824 window.addEventListener("pointercancel")` · `2032 requestAnimationFrame(renderDragFrame)` · `2132 window.removeEventListener("pointermove")` · `2136 window.removeEventListener("pointerup")` · `2140 window.removeEventListener("pointercancel")` · `2239 window.addEventListener("pointermove")` · `2244 window.addEventListener("pointerup")` · `2248 window.addEventListener("pointercancel")` · `2609 requestAnimationFrame(renderResizeFrame)` · `2668 window.removeEventListener("pointermove")` · `2672 window.removeEventListener("pointerup")` · `2676 window.removeEventListener("pointercancel")` · `2762 window.addEventListener("pointermove")` · `2767 window.addEventListener("pointerup")` · `2771 window.addEventListener("pointercancel")`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 1636 | `div ` | `setDragSelection, setModalStartTime, formatTimeInput, setModalEndTime, setShowTaskModal` | — |
| 1921 | `div ` | `{(e) => { e.stopPropagation(); e.preventDefault(); }}` | — |
| 2268 | `button "Delete task"` | `setCalendarTodos, setUnsyncedChanges, showToast, deleteCalendarEvent` | — |
| 2309 | `button { ev.completed ? "Mark incomplete" : "Mark complete" }` | `notifyCalendarMutation, onToggleTodo, setCalendarTodos, showToast, markCalendarEventCompleted` | — |
| 2399 | `button { ev.completed ? "Mark incomplete" : "Mark complete" }` | `notifyCalendarMutation, onToggleTodo, setCalendarTodos, showToast, markCalendarEventCompleted` | — |
| 2790 | `button "Scroll to current time"` | `inline handler` | — |
| 2804 | `button 12 AM` | `inline handler` | — |
| 2813 | `button 9 AM` | `inline handler` | — |
| 2822 | `button 2 PM` | `inline handler` | — |
| 2831 | `button 7 PM` | `inline handler` | — |
| 2917 | `button ` | `{() => setCurrentDate(addMonths(currentDate, -1))}` | — |
| 2923 | `button ` | `{() => setCurrentDate(addMonths(currentDate, 1))}` | — |
| 2960 | `button ` | `{() => setCurrentDate(dayDate)}` | — |
| 3035 | `div ` | `setSelectedSubject` | — |
| 3051 | `label ` | `{(e) => e.stopPropagation()}` | — |
| 3065 | `input "checkbox"` | `setActiveCalendars` | — |
| 3189 | `button ` | `{() => setShowTaskModal(false)}` | — |
| 3209 | `input {modalStartTime \|\| ""}` | `{(e) => setModalStartTime(e.target.value)}` | — |
| 3221 | `input {modalEndTime \|\| ""}` | `{(e) => setModalEndTime(e.target.value)}` | — |
| 3238 | `button ` | `{() => setTaskPriority(p)}` | — |
| 3269 | `button ` | `{() => { setTaskSubject(s); setTaskChapter(""); }}` | — |
| 3295 | `button No Chapter` | `{() => { setTaskChapter(""); setHasEditedLecture(false); }}` | — |
| 3305 | `button ` | `{() => { setTaskChapter(ch.name); setHasEditedLecture(false); }}` | — |
| 3335 | `button ` | `{() => setTaskType(t)}` | — |
| 3354 | `input "e.g. 4"` | `{(e) => { setLectureNumberInput(e.target.value); setHasEditedLecture(true); }}` | — |
| 3384 | `input "Enter task name..."` | `{(e) => setTaskName(e.target.value)}` | — |
| 3397 | `button Cancel` | `{() => setShowTaskModal(false)}` | — |
| 3403 | `button Create Session` | `showToast, predictNextLecture, parseInt, generateUniqueTaskId, formatLocalISO, getLocalDateString, setCalendarTodos, setShowTaskModal, setDragSelection, setTaskName, setUnsyncedChanges` | — |
| 3582 | `button No Chapter (General Session)` | `{() => { setTaskChapter(""); setHasEditedLecture(false); }}` | — |
| 3628 | `button ` | `{() => { setTaskChapter(ch.name); setHasEditedLecture(false); }}` | — |
| 3695 | `motion.div ` | `{() => setShowMobileSidebar(false)}` | — |
| 3715 | `button ` | `{() => setShowMobileSidebar(false)}` | — |
| 3747 | `button "Open Schedule Sidebar"` | `{() => setShowMobileSidebar(true)}` | — |
| 3754 | `button Today` | `{() => setCurrentDate(new Date())}` | — |
| 3761 | `button ` | `{handlePrev}` | — |
| 3767 | `button ` | `{handleNext}` | — |
| 3784 | `button "Spaced Memory Consolidation Queue"` | `{() => setShowSpacedMemory(true)}` | — |
| 3801 | `button {lastSyncErrorMsg \|\| "Google Calendar session expired — click to reconnect"}` | `{handleConnectGoogle}` | — |
| 3811 | `button {lastSyncErrorMsg \|\| "Calendar sync encountered an error — click to retry"}` | `{() => handleCalendarSync()}` | — |
| 3837 | `button "Connect Google Calendar once to sync your dedicated LevelUp Study timeline"` | `{handleConnectGoogle}` | — |
| 3847 | `button ` | `{() => handleCalendarSync()}` | `{isSyncing}` |
| 3860 | `button ` | `{() => setView(v)}` | — |
| 3870 | `button "Close Fullscreen Calendar"` | `{onClose}` | — |
| 3902 | `button ` | `{() => setShowSpacedMemory(false)}` | — |

</details>

<details><summary>src/components/TiltWrapper.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react`

**Types and fields**

`4 TiltWrapperProps (children, className, tiltAmount)`

| Line | Callable and input | Return |
|---|---|---|
| 10 | `TiltWrapper({ children, className = '', tiltAmount = 6 })` | `React.JSX.Element` |
| 35 | `handleMouseEnter()` | `void` |
| 41 | `handleMouseMove(e: React.MouseEvent<HTMLDivElement>)` | `void` |
| 59 | `handleMouseLeave()` | `void` |

**State and refs**

`11 ref useRef` · `12 [canTilt, setCanTilt] useState` · `13 [isHovered, setIsHovered] useState`

**Effect lines**

`27`

</details>

<details><summary>src/components/TimeBar.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 @/components/ui/card` · `4 lucide-react` · `5 @/context/AppContext`

**Types and fields**

`7 TimeBarProps (endDateStr, requiredHours, onStartDeepFocus)`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `TimeBar({ endDateStr, requiredHours, onStartDeepFocus })` | `React.JSX.Element` |
| 19 | `interval()` | `void` |
| 25 | `{ startDate, endDate, fillPercentage, daysLeft }()` | `{ startDate: Date; endDate: Date; fillPercentage: number; daysLeft: number; }` |

**State and refs**

`14 [now, setNow] useState`

**Effect lines**

`17`

**Rendered uppercase tags**

`42 Card` · `55 Clock` · `62 CardContent` · `111 Clock` · `126 Clock`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 47 | `motion.button "Start Deep Focus"` | `{onStartDeepFocus}` | — |

</details>

<details><summary>src/components/TourGuide.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `11 react-dom` · `12 motion/react` · `13 lucide-react` · `21 @/context/AppContext` · `22 @/lib/utils` · `23 @/lib/sync/reconciliation`

**Types and fields**

`25 GuidedTourStepDef (id, tab, targetStepId, targetSelector, title, description, unlockLevel, lockedTitle, lockedDescription, position)` · `157 TourNavigator ((tab: string) => void)` · `159 TourContextType (activeStep, setActiveStep, markCompleted, hasCompleted, stepData, setStepData, activeRef, setActiveRef, isGuidedTourActive, startFullTour, skipFullTour, markAllTourCompleted, registerNavigator)` · `773 TourStepProps (id, title, description, children, position, className, nextStep, onNext)`

| Line | Callable and input | Return |
|---|---|---|
| 177 | `readCompletedMap(uid?: string \| null)` | `Record<string, boolean>` |
| 194 | `writeCompletedMap(map: Record<string, boolean>, uid?: string \| null)` | `void` |
| 201 | `scrollElementForTour(el: HTMLElement)` | `void` |
| 215 | `TourProvider({ children }: { children: ReactNode })` | `React.JSX.Element` |
| 287 | `onResize()` | `void` |
| 302 | `registerNavigator(nav: TourNavigator \| null)` | `void` |
| 307 | `markCompleted(step: string)` | `void` |
| 318 | `markAllTourCompleted()` | `void` |
| 332 | `hasCompleted(step: string)` | `boolean` |
| 345 | `goToGuidedIndex(index: number)` | `void` |
| 386 | `startFullTour()` | `void` |
| 390 | `skipFullTour()` | `void` |
| 397 | `onKeyDown(e: KeyboardEvent)` | `void` |
| 437 | `measure()` | `void` |
| 470 | `contextValue()` | `{ activeStep: string; setActiveStep: React.Dispatch<React.SetStateAction<string>>; markCompleted: (step: string) => void; hasCompleted: (step: string) => boolean; stepData: any; setStepData: React.Dispatch<any>; activeRef: React.RefObject<HTMLDivElement>; setActiveRef: React.Dispatch<React.SetStateAction<React.RefObject<HTMLDivElement>>>; isGuidedTourActive: boolean; startFullTour: () => void; skipFullTour: () => void; markAllTourCompleted: () => void; registerNavigator: (nav: TourNavigator \| null) => void; }` |
| 500 | `desktopCardStyle()` | `{ position: "fixed"; left: string; top: string; width: string; }` |
| 767 | `useTour()` | `TourContextType` |
| 784 | `TourStep({ id, title, description, children, position = "bottom", className = "", nextStep, onNext, }: TourStepProps)` | `React.JSX.Element` |
| 818 | `handleGotIt()` | `void` |

**State and refs**

`175 TourContext createContext` · `230 navigatorRef useRef` · `231 stepNavTimerRef useRef` · `233 [activeStep, setActiveStep] useState` · `234 [stepData, setStepData] useState` · `235 [activeRef, setActiveRef] useState` · `236 [guidedIndex, setGuidedIndex] useState` · `237 [targetRect, setTargetRect] useState` · `238 [isMobile, setIsMobile] useState` · `242 [completedSteps, setCompletedSteps] useState` · `768 context useContext` · `796 containerRef useRef` · `797 timerRef useRef`

**Effect lines**

`247` · `252` · `285` · `293` · `395` · `431` · `801` · `809` · `826`

**Rendered uppercase tags**

`568 AnimatePresence` · `583 AnimatePresence` · `603 AnimatePresence` · `619 AnimatePresence` · `653 Lock` · `655 Compass` · `657 Sparkles` · `676 X` · `718 ChevronLeft` · `732 ChevronRight` · `760 TourContext.Provider`

**I/O, listeners and route registration with first argument**

`182 localStorage.getItem(scopedKey)` · `183 localStorage.getItem("app_tour_completed")` · `197 localStorage.setItem(getActiveTourCompletedKey(uid))` · `257 localStorage.getItem(key)` · `288 window.addEventListener("resize")` · `289 window.removeEventListener("resize")` · `418 window.addEventListener("keydown")` · `419 window.removeEventListener("keydown")` · `456 requestAnimationFrame(measure)` · `458 window.addEventListener("resize")` · `459 window.addEventListener("scroll")` · `464 window.removeEventListener("resize")` · `465 window.removeEventListener("scroll")`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 666 | `button "Close tour"` | `{ isGuidedTourActive ? skipFullTour : () => activeStep && markCompleted(activeStep) }` | — |
| 703 | `button Skip` | `{skipFullTour}` | — |
| 713 | `button Back` | `{() => goToGuidedIndex(guidedIndex - 1)}` | — |
| 722 | `button "button"` | `{() => isLastStep ? markAllTourCompleted() : goToGuidedIndex((guidedIndex ?? 0) + 1) }` | — |
| 738 | `button Got it` | `{() => stepData?.handleGotIt?.()}` | — |

</details>

<details><summary>src/components/ai/AiMentorSettingsCard.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 ../ui/card` · `3 lucide-react` · `15 ../../lib/ai/aiConfigStore` · `26 ../../lib/ai/aiMentorClient`

| Line | Callable and input | Return |
|---|---|---|
| 28 | `AiMentorSettingsCard()` | `React.JSX.Element` |
| 40 | `syncState()` | `void` |
| 54 | `handleSaveAndTest(e: React.FormEvent)` | `Promise<void>` |
| 92 | `handleSaveWithoutTest()` | `void` |
| 110 | `handleToggleEnabled()` | `void` |
| 122 | `handleClearKey()` | `void` |
| 134 | `handleResetDailyCache()` | `void` |

**State and refs**

`29 [savedKey, setSavedKey] useState` · `30 [keyInput, setKeyInput] useState` · `31 [showKey, setShowKey] useState` · `32 [enabled, setEnabled] useState` · `33 [lastModelUsed, setLastModelUsed] useState` · `34 [lastVerifiedAt, setLastVerifiedAt] useState` · `36 [isTesting, setIsTesting] useState` · `37 [feedback, setFeedback] useState`

**Effect lines**

`39`

**Rendered uppercase tags**

`151 Card` · `155 BrainCircuit` · `206 KeyRound` · `234 EyeOff` · `234 Eye` · `245 Loader2` · `250 CheckCircle2` · `274 RefreshCw` · `282 Trash2` · `310 CheckCircle2` · `311 AlertTriangle` · `312 ShieldCheck` · `318 ShieldCheck`

**I/O, listeners and route registration with first argument**

`48 window.addEventListener(AI_CONFIG_CHANGED_EVENT)` · `49 window.removeEventListener(AI_CONFIG_CHANGED_EVENT)` · `136 window.dispatchEvent(new CustomEvent(AI_CONFIG_CHANGED_EVENT))`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 185 | `button "button"` | `{handleToggleEnabled}` | — |
| 199 | `form ` | `{handleSaveAndTest}` | — |
| 218 | `input "Gemini key input"` | `{(e) => setKeyInput(e.target.value)}` | — |
| 228 | `button {showKey ? 'Hide API key' : 'Show API key'}` | `{() => setShowKey((s) => !s)}` | — |
| 238 | `button "submit"` | See element and parent form | `{isTesting}` |
| 260 | `button Save Offline` | `{handleSaveWithoutTest}` | — |
| 269 | `button Refresh Today&apos;s Briefing` | `{handleResetDailyCache}` | — |
| 277 | `button Remove Key` | `{handleClearKey}` | — |
| 289 | `a Get a Gemini API key` | See element and parent form | — |

</details>

<details><summary>src/components/ai/FloatingAIMentor.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 lucide-react` · `21 ../../lib/ai/aiConfigStore` · `22 ../../lib/ai/chatHistoryStore` · `35 ../../lib/ai/aiMentorClient` · `39 ../../hooks/useAiMentor` · `40 ./MentorMarkdown`

**Types and fields**

`42 FloatingAIMentorProps (onOpenSettings, hidden)` · `51 FabPosition (x, y)`

| Line | Callable and input | Return |
|---|---|---|
| 56 | `clampPosition(pos: FabPosition)` | `FabPosition` |
| 66 | `getDefaultFabPosition()` | `FabPosition` |
| 75 | `loadSavedFabPosition()` | `FabPosition` |
| 92 | `FloatingAIMentor({ onOpenSettings, hidden = false }: FloatingAIMentorProps)` | `any` |
| 164 | `closeAndOpenSettings()` | `void` |
| 173 | `onResize()` | `void` |
| 255 | `timer()` | `void` |
| 265 | `onKeyDown(e: KeyboardEvent)` | `void` |
| 283 | `focusables(el)` | `boolean` |
| 309 | `runCompletionForThread(threadId: string, turns: Array<{ role: 'user' \| 'model'; content: string }>)` | `Promise<void>` |
| 358 | `sendPrompt(rawPrompt: string, targetThreadId?: string, baseMessagesOverride?: AiChatMessage[])` | `Promise<void>` |
| 408 | `handleOpenEvent(evt: Event)` | `void` |
| 435 | `handlePointerDown(e: React.PointerEvent<HTMLButtonElement>)` | `void` |
| 449 | `handlePointerMove(e: React.PointerEvent<HTMLButtonElement>)` | `void` |
| 471 | `handlePointerUp(e: React.PointerEvent<HTMLButtonElement>)` | `void` |
| 496 | `handlePointerCancel(e: React.PointerEvent<HTMLButtonElement>)` | `void` |
| 509 | `handleFabClick()` | `void` |
| 519 | `handleNewThread()` | `void` |
| 526 | `handleDeleteThread(threadId: string, e: React.MouseEvent)` | `void` |
| 550 | `handleClearAllThreads()` | `void` |
| 562 | `handleCopyMessage(msg: AiChatMessage)` | `Promise<void>` |
| 572 | `handleRegenerateLast()` | `void` |
| 585 | `turns(m)` | `{ role: "user" \| "model"; content: string; }` |
| 589 | `handleFormSubmit(e: React.FormEvent)` | `void` |
| 594 | `handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>)` | `void` |
| 602 | `offlineSnapshotSummary()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/ai/aiConfigStore").DailyAiBriefing` |
| 609 | `renderSidebarContent()` | `React.JSX.Element` |

**State and refs**

`96 [isOpen, setIsOpen] useState` · `97 [mobileSidebarOpen, setMobileSidebarOpen] useState` · `100 [fabPos, setFabPos] useState` · `101 [isDragging, setIsDragging] useState` · `102 dragStateRef useRef` · `119 [threads, setThreads] useState` · `120 threadsRef useRef` · `124 didMountThreadsRef useRef` · `126 [activeThreadId, setActiveThreadId] useState` · `130 [inputText, setInputText] useState` · `131 [sendingThreadIds, setSendingThreadIds] useState` · `132 sendingThreadIdsRef useRef` · `133 [threadErrors, setThreadErrors] useState` · `134 [copiedMsgId, setCopiedMsgId] useState` · `136 messagesEndRef useRef` · `137 textareaRef useRef` · `138 fabRef useRef` · `139 openedFromFabRef useRef` · `140 abortControllersRef useRef` · `141 dialogRef useRef` · `142 mobileDrawerRef useRef` · `143 mobileMenuButtonRef useRef` · `144 previousFocusRef useRef` · `145 restoreFocusOnCloseRef useRef` · `146 wasOpenRef useRef` · `147 wasMobileDrawerOpenRef useRef` · `148 suppressNextClickRef useRef` · `149 lastDraggedPosRef useRef`

**Effect lines**

`121` · `151` · `172` · `181` · `190` · `222` · `245` · `253` · `263` · `407`

**Rendered uppercase tags**

`617 Plus` · `626 X` · `648 MessageSquare` · `685 Trash2` · `700 SettingsIcon` · `740 BrainCircuit` · `741 GripHorizontal` · `790 ArrowLeft` · `801 Menu` · `808 BrainCircuit` · `831 Plus` · `840 X` · `885 KeyRound` · `969 BrainCircuit` · `972 MentorMarkdown` · `997 Check` · `1002 Copy` · `1013 RotateCcw` · `1029 Loader2` · `1038 AlertTriangle` · `1060 RotateCcw` · `1098 Loader2` · `1100 ArrowUp`

**I/O, listeners and route registration with first argument**

`80 window.localStorage.getItem(AI_FAB_POSITION_STORAGE)` · `176 window.addEventListener('resize')` · `177 window.removeEventListener('resize')` · `185 controllers.clear()` · `304 window.addEventListener('keydown')` · `305 window.removeEventListener('keydown')` · `430 window.addEventListener('open-ai-mentor-chat')` · `431 window.removeEventListener('open-ai-mentor-chat')` · `489 window.localStorage.setItem(AI_FAB_POSITION_STORAGE)` · `552 abortControllersRef.current.clear()`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 612 | `button New Session` | `{handleNewThread}` | — |
| 620 | `button "Close history drawer"` | `{() => setMobileSidebarOpen(false)}` | — |
| 636 | `button Clear all` | `{handleClearAllThreads}` | — |
| 665 | `button "button"` | `{() => { setActiveThreadId(thread.id); setMobileSidebarOpen(false); }}` | — |
| 679 | `button {′Delete conversation ${thread.title}′}` | `{(e) => handleDeleteThread(thread.id, e)}` | — |
| 694 | `button "button"` | `{closeAndOpenSettings}` | — |
| 718 | `button "Open AI Mentor (drag to reposition)"` | `{handleFabClick}` | — |
| 763 | `div ` | `{() => setMobileSidebarOpen(false)}` | — |
| 785 | `button Back` | `{() => setIsOpen(false)}` | — |
| 794 | `button "Open chat history"` | `{() => setMobileSidebarOpen(true)}` | — |
| 826 | `button New` | `{handleNewThread}` | — |
| 834 | `button "Close AI Mentor"` | `{() => setIsOpen(false)}` | — |
| 858 | `button API Settings` | `{closeAndOpenSettings}` | — |
| 880 | `button Open Settings` | `{closeAndOpenSettings}` | — |
| 922 | `button "button"` | `sendPrompt` | — |
| 940 | `button "button"` | `{() => sendPrompt(prompt)}` | — |
| 990 | `button "button"` | `{() => handleCopyMessage(msg)}` | — |
| 1008 | `button Retry` | `{handleRegenerateLast}` | — |
| 1042 | `button Go to Settings` | `{closeAndOpenSettings}` | — |
| 1055 | `button Retry` | `{handleRegenerateLast}` | — |
| 1073 | `form ` | `{handleFormSubmit}` | — |
| 1077 | `textarea { aiStatus.isActive ? 'Ask about your performance, plan, or any JEE syllabus question...' : 'Connect your Gemini API key in Settings to start chatting...' }` | `{(e) => setInputText(e.target.value)}` | `{isActiveSending}` |
| 1091 | `button "Send message"` | See element and parent form | `{isActiveSending \|\| !inputText.trim()}` |

</details>

<details><summary>src/components/ai/MentorMarkdown.tsx · web dependency</summary>

**Imports and re-exports**

`1 react`

**Types and fields**

`3 MentorMarkdownProps (content, compact)`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `renderInline(text: string)` | `React.ReactNode[]` |
| 57 | `MentorMarkdown({ content, compact = false })` | `React.JSX.Element` |
| 99 | `parseRow(row: string)` | `string[]` |

</details>

<details><summary>src/components/backlog/BacklogMissedModal.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `5 @/context/AppContext` · `6 @/lib/backlog/adaptive` · `7 @/lib/backlog/types` · `8 @/lib/utils`

**Types and fields**

`10 BacklogMissedModalProps (missedTasks, onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 15 | `BacklogMissedModal({ missedTasks, onClose })` | `any` |
| 22 | `toggleSelect(id: string \| number)` | `void` |
| 34 | `handleMarkSelectedCompleted()` | `void` |
| 38 | `task(t)` | `boolean` |
| 51 | `handlePreviewRecalculate(strategyToPreview?: 'SMOOTH' \| 'WEEKEND_CATCHUP' \| 'EXTEND_DEADLINE')` | `void` |
| 59 | `handleConfirmRecalculate()` | `void` |
| 77 | `totalMissedMins(acc, t)` | `number` |

**State and refs**

`17 [selectedIds, setSelectedIds] useState` · `18 [selectedStrategy, setSelectedStrategy] useState` · `19 [diffPreview, setDiffPreview] useState` · `20 [isApplying, setIsApplying] useState`

**Rendered uppercase tags**

`80 AnimatePresence` · `92 AlertTriangle` · `110 X` · `152 CheckCircle2` · `175 Sliders` · `189 Sparkles` · `207 Calendar` · `225 Clock` · `245 CheckCircle2` · `254 RefreshCw` · `265 ShieldCheck`

**I/O, listeners and route registration with first argument**

`68 localStorage.setItem(getActiveBacklogPlanKey())`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 106 | `button ` | `{onClose}` | — |
| 121 | `button ` | `setSelectedIds` | — |
| 139 | `div ` | `{() => toggleSelect(task.id)}` | — |
| 179 | `button "button"` | `{() => setSelectedStrategy('SMOOTH')}` | — |
| 197 | `button "button"` | `{() => setSelectedStrategy('WEEKEND_CATCHUP')}` | — |
| 215 | `button "button"` | `{() => setSelectedStrategy('EXTEND_DEADLINE')}` | — |
| 236 | `button ` | `{handleMarkSelectedCompleted}` | `{selectedIds.size === 0}` |
| 250 | `button ` | `{() => handlePreviewRecalculate()}` | — |
| 314 | `button Adjust Strategy` | `{() => setDiffPreview(null)}` | — |
| 320 | `button ` | `{handleConfirmRecalculate}` | `{isApplying}` |

</details>

<details><summary>src/components/backlog/BacklogProgressJourney.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 lucide-react` · `20 @/lib/backlog/types` · `21 @/context/AppContext` · `22 @/lib/utils` · `23 @/lib/backlog/exportPdf`

**Types and fields**

`25 BacklogProgressJourneyProps (plan, todos, onSelectTab, onOpenSimulator)` · `32 PaceStatus ('AHEAD' \| 'ON_TRACK' \| 'BEHIND' \| 'CRITICAL')`

| Line | Callable and input | Return |
|---|---|---|
| 34 | `BacklogProgressJourney({ plan, todos, onSelectTab, onOpenSimulator })` | `React.JSX.Element` |
| 40 | `todayStr()` | `string` |
| 43 | `planTasks()` | `Todo[]` |
| 49 | `completedTasks()` | `Todo[]` |
| 54 | `expectedTasksToDate()` | `Todo[]` |
| 59 | `trajectory()` | `{ totalCount: number; completedCount: number; expectedCount: number; taskVariance: number; completedLecs: number; completedHours: number; expectedHours: number; totalPlannedHours: number; progressPct: number; status: PaceStatus; statusTitle: string; statusDesc: string; velocityTasksPerDay: number; }` |
| 73 | `completedMins(acc, t)` | `number` |
| 77 | `expectedMins(acc, t)` | `number` |
| 132 | `subjectProgress()` | `{ id: string; name: string; color: string; totalTasks: number; completedTasks: number; totalLecs: number; completedLecs: number; pct: number; chapterStatuses: { id: string; name: string; order: number; isDone: boolean; hasStarted: boolean; totalLecs: number; doneLecs: number; totalTasks: number; completedTasks: number; pct: number; }[]; }[]` |
| 134 | `subjectTasks(t)` | `boolean` |
| 135 | `subjectCompletedTasks(t)` | `boolean` |
| 137 | `subjectLecs(acc, c)` | `number` |
| 149 | `chapterStatuses(chap)` | `{ id: string; name: string; order: number; isDone: boolean; hasStarted: boolean; totalLecs: number; doneLecs: number; totalTasks: number; completedTasks: number; pct: number; }` |
| 151 | `chapTasks(t)` | `boolean` |
| 153 | `chapCompletedTasks(t)` | `boolean` |
| 190 | `milestones()` | `{ pct: number; title: string; desc: string; unlocked: boolean; }[]` |
| 220 | `nextActiveTask()` | `Todo` |

**Rendered uppercase tags**

`243 TrendingUp` · `244 Target` · `245 Clock` · `246 AlertTriangle` · `286 Download` · `295 Zap` · `306 ChevronRight` · `430 BookOpen` · `535 Check` · `577 Sparkles` · `604 CheckCircle2`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 280 | `button "Download full day-wise roadmap with checkboxes in PDF format"` | `{() => exportRoadmapToPdf(plan, playerName \|\| "Student", todos)}` | — |
| 290 | `button "button"` | `{onOpenSimulator}` | — |
| 300 | `button "button"` | `{() => onSelectTab('today')}` | — |

</details>

<details><summary>src/components/backlog/BacklogSimulator.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `5 @/context/AppContext` · `6 @/lib/backlog/engine` · `14 @/lib/backlog/types` · `15 @/lib/utils`

**Types and fields**

`17 BacklogSimulatorProps (onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 21 | `BacklogSimulator({ onClose })` | `any` |
| 32 | `simMetrics()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").BacklogPlanMetrics` |
| 45 | `daysDiffFromStart()` | `number` |
| 51 | `pacePresets()` | `{ dailyReqMins: number; dailyHrs: number; dailyRemMins: number; dailyLecs: number; totalDailyHoursNum: number; feasibilityLabel: string; feasibilityClass: string; isRecommended: boolean; isSelected: boolean; days: number; badge: string; desc: string; }[]` |
| 147 | `handleSelectPacePreset(days: number, dailyReqMins: number)` | `void` |
| 158 | `getStatusColor(status: FeasibilityStatus)` | `"text-emerald-400 bg-emerald-500/10 border-emerald-500/30" \| "text-cyan-400 bg-cyan-500/10 border-cyan-500/30" \| "text-amber-400 bg-amber-500/10 border-amber-500/30" \| "text-rose-400 bg-rose-500/10 border-rose-500/30" \| "text-red-500 bg-red-500/20 border-red-500/40" \| "text-slate-400 bg-slate-800 border-slate-700"` |
| 175 | `handleApplyChanges()` | `void` |
| 200 | `nonBacklog(t)` | `boolean` |
| 201 | `completedBacklog(t)` | `boolean` |
| 204 | `replacedTombstones(t)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo` |
| 212 | `deduplicatedFresh(t)` | `boolean` |

**State and refs**

`24 [simDailyHours, setSimDailyHours] useState` · `27 [simDeadline, setSimDeadline] useState`

**Rendered uppercase tags**

`235 AnimatePresence` · `247 Sliders` · `262 X` · `271 Sparkles` · `287 CheckCircle2` · `323 Layers` · `394 Clock` · `424 Calendar` · `458 Sparkles` · `513 ArrowRight`

**I/O, listeners and route registration with first argument**

`226 localStorage.setItem(getActiveBacklogPlanKey())`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 258 | `button ` | `{onClose}` | — |
| 333 | `div ` | `{() => handleSelectPacePreset(preset.days, preset.dailyReqMins)}` | — |
| 404 | `input {simDailyHours}` | `{e => setSimDailyHours(parseFloat(e.target.value))}` | — |
| 427 | `input {simDeadline}` | `{e => setSimDeadline(e.target.value)}` | — |
| 502 | `button Cancel` | `{onClose}` | — |
| 508 | `button ` | `{handleApplyChanges}` | — |

</details>

<details><summary>src/components/backlog/BacklogWizard.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 lucide-react` · `23 @/context/AppContext` · `24 @/lib/backlog/types` · `31 @/lib/backlog/engine` · `38 ./ChapterLectureModal` · `39 @/lib/backlog/signature` · `40 @/lib/utils` · `41 @/lib/studyBlock` · `42 @/lib/calendar`

**Types and fields**

`44 BacklogWizardProps (onComplete, onCancel, initialPlan)`

| Line | Callable and input | Return |
|---|---|---|
| 164 | `BacklogWizard({ onComplete, onCancel, initialPlan })` | `React.JSX.Element` |
| 182 | `handleAddSubject()` | `void` |
| 202 | `todayStr()` | `string` |
| 203 | `defaultDeadline()` | `string` |
| 244 | `handleDailyHoursChange(val: number)` | `void` |
| 249 | `handleDailyLecturesChange(val: number)` | `void` |
| 255 | `currentSettings()` | `{ startDate: string; deadlineDate: string; capacityMode: "hours" \| "lectures"; targetDailyMinutes: number; targetDailyLectures: number; revisionEnabled: boolean; revisionAfterEveryNLectures: number; revisionDurationMinutes: number; testEnabled: boolean; testAfterChapterCompletion: true; testDurationMinutes: number; bufferDays: number; studyBlockStart: string; studyBlockEnd: string; }` |
| 272 | `metrics()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").BacklogPlanMetrics` |
| 277 | `daysDiffFromStart()` | `number` |
| 282 | `pacePresets()` | `{ studyDays: number; dailyReqMins: number; dailyHrs: number; dailyRemMins: number; dailyLecs: number; totalDailyHoursNum: number; feasibilityLabel: string; feasibilityClass: string; isRecommended: boolean; isSelected: boolean; days: number; badge: string; desc: string; }[]` |
| 394 | `handleSelectPacePreset(days: number, dailyReqMins: number)` | `void` |
| 403 | `previewRoadmap()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").RoadmapDay[]` |
| 420 | `handleSaveChapterFromModal(chapterInput: BacklogChapterInput)` | `void` |
| 425 | `exists(c)` | `boolean` |
| 442 | `handleRemoveChapter(subjectId: string, chapterId: string)` | `void` |
| 446 | `filtered(c)` | `boolean` |
| 447 | `reordered(c, idx)` | `{ order: number; id: string; name: string; subject: string; lecturesRemaining: number; lectureDurationMinutes: number; selectedLectures?: number[]; totalLecturesInChapter?: number; practice: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").BacklogPracticeConfig; status?: "NOT_STARTED" \| "IN_PROGRESS" \| "LECTURES_COMPLETE" \| "PRACTICE_PENDING" \| "COMPLETED"; }` |
| 453 | `handleMoveChapter(subjectId: string, chapterIndex: number, direction: 'up' \| 'down')` | `void` |
| 465 | `reordered(c, idx)` | `{ order: number; id: string; name: string; subject: string; lecturesRemaining: number; lectureDurationMinutes: number; selectedLectures?: number[]; totalLecturesInChapter?: number; practice: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").BacklogPracticeConfig; status?: "NOT_STARTED" \| "IN_PROGRESS" \| "LECTURES_COMPLETE" \| "PRACTICE_PENDING" \| "COMPLETED"; }` |
| 472 | `handleCommitPlan()` | `void` |
| 497 | `tasksToClear(t)` | `boolean` |
| 509 | `calendarEventIdsToDelete(t)` | `string` |
| 555 | `completedBacklog(t)` | `boolean` |
| 563 | `deduplicatedNew(t)` | `boolean` |
| 585 | `getStatusBadge(status: FeasibilityStatus)` | `React.JSX.Element` |
| 686 | `count(acc, c)` | `number` |
| 937 | `subLecs(acc, c)` | `number` |

**State and refs**

`168 [step, setStep] useState` · `171 [subjects, setSubjects] useState` · `174 [activeSubjectId, setActiveSubjectId] useState` · `179 [isChapterModalOpen, setIsChapterModalOpen] useState` · `180 [editingChapter, setEditingChapter] useState` · `209 [startDate, setStartDate] useState` · `212 [deadlineDate, setDeadlineDate] useState` · `215 [capacityMode, setCapacityMode] useState` · `216 [dailyHours, setDailyHours] useState` · `219 [dailyLectures, setDailyLectures] useState` · `224 [revisionEnabled, setRevisionEnabled] useState` · `227 [revisionAfterEvery, setRevisionAfterEvery] useState` · `230 [testEnabled, setTestEnabled] useState` · `233 [bufferDays, setBufferDays] useState` · `236 [studyBlockStart, setStudyBlockStart] useState` · `239 [studyBlockEnd, setStudyBlockEnd] useState`

**Rendered uppercase tags**

`626 Target` · `718 Plus` · `748 Plus` · `757 BookOpen` · `822 Edit3` · `834 ArrowUp` · `843 ArrowDown` · `853 Trash2` · `866 AlertTriangle` · `884 ChevronRight` · `1025 ChevronRight` · `1042 Sparkles` · `1046 Repeat` · `1078 Sparkles` · `1095 CheckCircle2` · `1168 Layers` · `1244 Calendar` · `1289 Clock` · `1370 Clock` · `1521 ChevronRight` · `1563 Zap` · `1571 Repeat` · `1665 CheckCircle2` · `1674 ChapterLectureModal`

**I/O, listeners and route registration with first argument**

`520 localStorage.setItem(getActiveBacklogPlanKey())`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 654 | `button "button"` | `{() => { if (s.num <= step) setStep(s.num); }}` | — |
| 691 | `button "button"` | `{() => setActiveSubjectId(s.id)}` | — |
| 712 | `button "Add a custom subject (e.g. Biology, English)"` | `{handleAddSubject}` | — |
| 740 | `button "button"` | `{() => { setEditingChapter(null); setIsChapterModalOpen(true); }}` | — |
| 814 | `button "button"` | `{() => { setEditingChapter(chap); setIsChapterModalOpen(true); }}` | — |
| 827 | `button "Move Up"` | `{() => handleMoveChapter(activeSubject.id, idx, 'up')}` | `{idx === 0}` |
| 836 | `button "Move Down"` | `{() => handleMoveChapter(activeSubject.id, idx, 'down')}` | `{idx === activeSubject.chapters.length - 1}` |
| 847 | `button "Remove Chapter"` | `{() => handleRemoveChapter(activeSubject.id, chap.id)}` | — |
| 871 | `button "button"` | `{() => { if (metrics.totalLectures > 0) setStep(2); }}` | `{metrics.totalLectures === 0}` |
| 1012 | `button Back to Chapters` | `{() => setStep(1)}` | — |
| 1019 | `button "button"` | `{() => setStep(3)}` | — |
| 1179 | `div ` | `{() => handleSelectPacePreset(preset.days, preset.dailyReqMins)}` | — |
| 1247 | `input {deadlineDate}` | `addDaysToDate, setDeadlineDate` | — |
| 1270 | `input {bufferDays}` | `{e => setBufferDays(parseInt(e.target.value))}` | — |
| 1293 | `button Hours` | `{() => setCapacityMode('hours')}` | — |
| 1302 | `button Lectures` | `{() => setCapacityMode('lectures')}` | — |
| 1322 | `input {dailyHours}` | `{e => handleDailyHoursChange(parseFloat(e.target.value))}` | — |
| 1346 | `input {dailyLectures}` | `{e => handleDailyLecturesChange(parseInt(e.target.value))}` | — |
| 1394 | `button "button"` | `{() => { setStudyBlockStart(p.start); setStudyBlockEnd(p.end); }}` | — |
| 1425 | `input {studyBlockStart}` | `{(e) => setStudyBlockStart(e.target.value)}` | — |
| 1437 | `input {studyBlockEnd}` | `{(e) => setStudyBlockEnd(e.target.value)}` | — |
| 1481 | `input "checkbox"` | `{e => setRevisionEnabled(e.target.checked)}` | — |
| 1491 | `input "checkbox"` | `{e => setTestEnabled(e.target.checked)}` | — |
| 1508 | `button Back to Summary` | `{() => setStep(2)}` | — |
| 1515 | `button "button"` | `{() => setStep(4)}` | — |
| 1558 | `button "button"` | `{handleCommitPlan}` | — |
| 1653 | `button Back` | `{() => setStep(3)}` | — |
| 1660 | `button "button"` | `{handleCommitPlan}` | — |

</details>

<details><summary>src/components/backlog/ChapterLectureModal.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `19 @/context/AppContext` · `20 @/lib/backlog/types`

**Types and fields**

`22 ChapterLectureModalProps (isOpen, onClose, subjectName, subjectColor, onSaveChapter, existingChapter, existingChapterIds)`

| Line | Callable and input | Return |
|---|---|---|
| 32 | `ChapterLectureModal({ isOpen, onClose, subjectName, subjectColor, onSaveChapter, existingChapter, existingChapterIds = [] })` | `any` |
| 111 | `syllabusChapters()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Chapter[]` |
| 116 | `filteredChapters()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Chapter[]` |
| 124 | `handleSelectSyllabusChapter(chap: { name: string; tier: string; totalLectures?: number })` | `void` |
| 138 | `handleStartCustomChapter()` | `void` |
| 151 | `toggleLecture(lecNum: number)` | `void` |
| 166 | `updated(a, b)` | `number` |
| 179 | `selectRange(start: number, end: number)` | `void` |
| 191 | `handleSelectAll()` | `void` |
| 197 | `handleClearAll()` | `void` |
| 203 | `handleSave()` | `void` |

**State and refs**

`55 [modalStep, setModalStep] useState` · `56 [searchQuery, setSearchQuery] useState` · `57 [selectedTier, setSelectedTier] useState` · `60 [chapterName, setChapterName] useState` · `61 [chapterId, setChapterId] useState` · `64 [chapterTier, setChapterTier] useState` · `67 [totalLecturesCount, setTotalLecturesCount] useState` · `75 [selectedLectures, setSelectedLectures] useState` · `87 [lectureDurationMinutes, setLectureDurationMinutes] useState` · `92 [lastSelectedLec, setLastSelectedLec] useState` · `93 [hoveredLec, setHoveredLec] useState` · `94 [autoFillMessage, setAutoFillMessage] useState` · `95 [customRangeFrom, setCustomRangeFrom] useState` · `96 [customRangeTo, setCustomRangeTo] useState` · `99 [practiceEnabled, setPracticeEnabled] useState` · `102 [questionCount, setQuestionCount] useState` · `107 [customChapterName, setCustomChapterName] useState` · `108 [isCustomMode, setIsCustomMode] useState`

**Effect lines**

`44`

**Rendered uppercase tags**

`230 AnimatePresence` · `253 ChevronLeft` · `279 X` · `291 Search` · `376 Plus` · `454 CheckCircle2` · `464 Sparkles` · `643 Clock` · `745 Check`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 231 | `div ` | `{onClose}` | — |
| 235 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 247 | `button "Back to Chapters"` | `{() => setModalStep(1)}` | — |
| 274 | `button "button"` | `{onClose}` | — |
| 292 | `input {′Search ${subjectName} chapters...′}` | `{e => setSearchQuery(e.target.value)}` | — |
| 304 | `button "button"` | `{() => setSelectedTier(tier)}` | — |
| 334 | `button "button"` | `{() => handleSelectSyllabusChapter(chap)}` | — |
| 371 | `button Or add a custom chapter not in syllabus` | `{() => setIsCustomMode(true)}` | — |
| 382 | `input "e.g. Center of Mass Advanced"` | `{e => setCustomChapterName(e.target.value)}` | — |
| 389 | `button Next` | `{handleStartCustomChapter}` | `{!customChapterName.trim()}` |
| 468 | `button Clear anchor` | `{() => { setLastSelectedLec(null); setAutoFillMessage(null); }}` | — |
| 488 | `input {customRangeFrom}` | `{e => setCustomRangeFrom(Math.max(1, parseInt(e.target.value) \|\| 1))}` | — |
| 497 | `input {customRangeTo}` | `setCustomRangeTo, parseInt` | — |
| 506 | `button Apply Range` | `{() => selectRange(customRangeFrom, customRangeTo)}` | — |
| 516 | `button All ( )` | `{handleSelectAll}` | — |
| 523 | `button Clear` | `{handleClearAll}` | — |
| 530 | `button 1..5` | `{() => selectRange(1, 5)}` | — |
| 538 | `button 6..10` | `{() => selectRange(6, Math.min(10, totalLecturesCount))}` | — |
| 547 | `button 6..20` | `{() => selectRange(6, 20)}` | — |
| 574 | `button { lastSelectedLec !== null && lastSelectedLec !== lecNum ? ′Click to auto-select from #${Math.min(lastSelectedLec, lecNum)} to #${Math.max(lastSelectedLec, lecNum)}′ : isSelected ? ′Lecture #${lecNum} is selected. Click to deselect.′ : ′Click to select Lecture #${lecNum}′ }` | `{() => toggleLecture(lecNum)}` | — |
| 610 | `button -` | `setTotalLecturesCount, setCustomRangeTo` | — |
| 624 | `button +` | `setTotalLecturesCount, setCustomRangeTo` | — |
| 661 | `button "button"` | `{() => setLectureDurationMinutes(preset.mins)}` | — |
| 681 | `input "checkbox"` | `{e => setPracticeEnabled(e.target.checked)}` | — |
| 700 | `button Qs` | `{() => setQuestionCount(cnt)}` | — |
| 732 | `button Cancel` | `{onClose}` | — |
| 739 | `button "button"` | `{handleSave}` | `{selectedLectures.length === 0}` |

</details>

<details><summary>src/components/backlog/Tracker360GoalBox.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 lucide-react` · `18 @/context/AppContext` · `19 @/lib/backlog/types`

**Types and fields**

`21 Tracker360GoalBoxProps (isOpen, onClose, tasks, backlogPlan, onStartTask)`

| Line | Callable and input | Return |
|---|---|---|
| 29 | `Tracker360GoalBox({ isOpen, onClose, tasks, backlogPlan, onStartTask, })` | `any` |
| 39 | `totalMinutes(sum, t)` | `number` |
| 45 | `totalXp(sum, t)` | `number` |
| 52 | `getSubjectColor(subject?: string)` | `{ bg: string; text: string; border: string; dot: string; }` |

**Rendered uppercase tags**

`87 AnimatePresence` · `120 Layers` · `139 X` · `147 Clock` · `156 Target` · `165 Zap` · `180 ShieldCheck` · `239 Clock` · `254 CheckCircle2` · `264 Play` · `292 ArrowRight`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 91 | `motion.div ` | `{onClose}` | — |
| 134 | `button "Close Roadmap"` | `{onClose}` | — |
| 257 | `button Focus Now` | `{() => { onStartTask(task); onClose(); }}` | — |
| 287 | `button ` | `{onClose}` | — |

</details>

<details><summary>src/components/coach/AnalyticsCoachSection.tsx · web dependency</summary>

**Imports and re-exports**

`10 react` · `11 react-dom` · `12 motion/react` · `13 lucide-react` · `32 @/components/ui/card` · `33 @/components/TiltWrapper` · `34 @/context/AppContext` · `35 @/lib/coach/engine` · `36 @/lib/coach/trends` · `37 @/lib/utils`

**Types and fields**

`39 DayAssessmentData (entry, dateStr, relativeLabel, hours, sleep, screenTime, xpEarned, questionsSolved, completedTasksCount, totalPlannedCount, feedbackText)`

| Line | Callable and input | Return |
|---|---|---|
| 53 | `AnalyticsCoachSection()` | `React.JSX.Element` |
| 69 | `resolveDayFeedback(entry: PlayHistoryEntry, dateKey: string)` | `string` |
| 80 | `dayPractice(ps)` | `boolean` |
| 101 | `{ yesterdayData, companionDays }()` | `{ yesterdayData: DayAssessmentData; companionDays: DayAssessmentData[]; }` |
| 106 | `validHistory(h)` | `boolean` |
| 109 | `parsedDays(entry, idx)` | `{ entry: PlayHistoryEntry; dateStr: string; relativeLabel: string; hours: number; sleep: number; screenTime: number; xpEarned: number; questionsSolved: number; completedTasksCount: number; totalPlannedCount: number; feedbackText: string; }` |
| 123 | `dayPractice(ps)` | `boolean` |
| 125 | `questionsSolved(sum, ps)` | `number` |
| 154 | `matrixInsights()` | `{ title: string; metric: string; description: string; type: "positive" \| "warning" \| "danger" \| "neutral"; }[]` |
| 174 | `daysUnder6hSleep(d)` | `boolean` |

**State and refs**

`55 [selectedCompanionDay, setSelectedCompanionDay] useState`

**Effect lines**

`58`

**Rendered uppercase tags**

`411 TiltWrapper` · `412 Card` · `414 Cpu` · `417 CardHeader` · `419 CardTitle` · `420 Sparkles` · `432 CardContent` · `438 Clock` · `448 Zap` · `458 Moon` · `473 Smartphone` · `483 CheckCircle2` · `494 BrainCircuit` · `584 Eye` · `586 ChevronRight` · `596 Calendar` · `612 TiltWrapper` · `613 Card` · `614 CardHeader` · `615 CardTitle` · `617 Monitor` · `623 CardContent` · `681 AnimatePresence` · `698 X` · `703 BrainCircuit`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 545 | `div ` | `{() => setSelectedCompanionDay(cDay)}` | — |
| 683 | `div ` | `{() => setSelectedCompanionDay(null)}` | — |
| 687 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 694 | `button ` | `{() => setSelectedCompanionDay(null)}` | — |
| 766 | `button Close Inspection` | `{() => setSelectedCompanionDay(null)}` | — |

</details>

<details><summary>src/components/coach/OnboardingIntake.tsx · web dependency</summary>

**Imports and re-exports**

`8 react` · `9 react-dom` · `10 motion/react` · `11 lucide-react` · `12 @/context/AppContext`

**Types and fields**

`14 OnboardingIntakeProps (isOpen, onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `OnboardingIntake({ isOpen, onClose }: OnboardingIntakeProps)` | `any` |
| 35 | `handleSubmit(e: React.FormEvent)` | `void` |

**State and refs**

`22 [revisionStyle, setRevisionStyle] useState` · `25 [predictionAccuracy, setPredictionAccuracy] useState` · `28 [longestFocusBlock, setLongestFocusBlock] useState` · `31 [initiationFriction, setInitiationFriction] useState`

**Rendered uppercase tags**

`61 Compass`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 73 | `form ` | `{handleSubmit}` | — |
| 85 | `button "button"` | `{() => setRevisionStyle(opt.id)}` | — |
| 113 | `button "button"` | `{() => setPredictionAccuracy(opt.id)}` | — |
| 142 | `button "button"` | `{() => setLongestFocusBlock(opt.id)}` | — |
| 170 | `button "button"` | `{() => setInitiationFriction(opt.id)}` | — |
| 188 | `button Skip / Later` | `{onClose}` | — |
| 195 | `button Confirm SRL Calibration` | See element and parent form | — |

</details>

<details><summary>src/components/coach/ScheduleProfileEditor.tsx · web dependency</summary>

**Imports and re-exports**

`9 react` · `10 react-dom` · `11 motion/react` · `12 lucide-react` · `13 @/context/AppContext` · `14 @/lib/coach/types` · `15 @/lib/coach/safety/sleepTier`

**Types and fields**

`27 ScheduleProfileEditorProps (isOpen, onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 32 | `ScheduleProfileEditor({ isOpen, onClose }: ScheduleProfileEditorProps)` | `any` |
| 63 | `handleSave(e: React.FormEvent)` | `void` |

**State and refs**

`40 [weeklyDayTypes, setWeeklyDayTypes] useState` · `52 [targetSleepHours, setTargetSleepHours] useState` · `55 [usualWakeTime, setUsualWakeTime] useState` · `58 [examDate, setExamDate] useState` · `59 [savedSuccess, setSavedSuccess] useState`

**Rendered uppercase tags**

`97 X` · `102 Calendar` · `118 Calendar` · `154 Moon` · `171 Sun` · `187 Shield` · `213 CheckCircle2` · `217 Save`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 93 | `button ` | `{onClose}` | — |
| 114 | `form ` | `{handleSave}` | — |
| 128 | `select {currentType}` | `{(e) => setWeeklyDayTypes((prev) => ({ ...prev, [day]: e.target.value as DayType, })) }` | — |
| 156 | `input {targetSleepHours}` | `{(e) => setTargetSleepHours(parseFloat(e.target.value) \|\| 7.5)}` | — |
| 173 | `input {usualWakeTime}` | `{(e) => setUsualWakeTime(e.target.value)}` | — |
| 189 | `input {examDate}` | `{(e) => setExamDate(e.target.value)}` | — |
| 200 | `button Cancel` | `{onClose}` | — |
| 207 | `button "submit"` | See element and parent form | — |

</details>

<details><summary>src/components/coach/SpacedMemoryWidget.tsx · web dependency</summary>

**Imports and re-exports**

`8 react` · `9 lucide-react` · `10 @/context/AppContext` · `11 @/lib/coach/student-model/knowledgeTracing` · `12 @/lib/coach/student-model/retentionModel` · `13 @/lib/coach/types` · `14 @/lib/utils`

**Types and fields**

`16 SpacedMemoryWidgetProps (onStartPracticeSession, className)`

| Line | Callable and input | Return |
|---|---|---|
| 21 | `SpacedMemoryWidget({ onStartPracticeSession, className = "" }: SpacedMemoryWidgetProps)` | `React.JSX.Element` |
| 32 | `todayStr()` | `string` |
| 35 | `activeMasteries()` | `Record<string, ChapterMastery>` |
| 90 | `decayingChapters()` | `ChapterMastery[]` |
| 95 | `handleAddRetrievalTask(mastery: ChapterMastery)` | `void` |

**State and refs**

`30 [queuedTasks, setQueuedTasks] useState`

**Rendered uppercase tags**

`120 BrainCircuit` · `145 CheckCircle2` · `180 AlertCircle` · `222 CheckCircle2` · `226 Zap`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 211 | `button ` | `{() => handleAddRetrievalTask(m)}` | `{isTaskAdded}` |

</details>

<details><summary>src/components/coach/WeeklyReview.tsx · web dependency</summary>

**Imports and re-exports**

`14 react` · `15 react-dom` · `16 motion/react` · `17 lucide-react` · `33 @/context/AppContext` · `34 @/lib/coach/student-model/srlModel` · `35 @/lib/coach/student-model/profile` · `36 @/lib/utils`

**Types and fields**

`38 WeeklyReviewProps (isOpen, onClose)`

| Line | Callable and input | Return |
|---|---|---|
| 43 | `WeeklyReview({ isOpen, onClose }: WeeklyReviewProps)` | `any` |
| 53 | `last7Days()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").PlayHistoryEntry[]` |
| 57 | `totalHours7d()` | `number` |
| 61 | `avgSleepHours7d()` | `number` |
| 62 | `logged(h)` | `boolean` |
| 67 | `totalXp7d()` | `number` |
| 71 | `completedTasks7dCount()` | `number` |
| 76 | `strongSessions()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").PracticeSession[]` |
| 84 | `medianCapacity()` | `number` |
| 89 | `feasibilityAudit()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/coach/student-model/srlModel").PlanningFeasibilityCheck` |
| 100 | `handleAddCommitment()` | `void` |
| 115 | `handleRemoveCommitment(index: number)` | `void` |
| 119 | `handleConfirmWeeklyRitual()` | `void` |
| 123 | `newTasks(c, i)` | `{ id: number; text: string; completed: boolean; xpReward: number; type: "Practice"; priority: "High"; dateScheduled: string; updatedAt: number; }` |

**State and refs**

`83 [plannedDailyHours, setPlannedDailyHours] useState` · `94 [commitments, setCommitments] useState` · `98 [newCommitment, setNewCommitment] useState`

**Rendered uppercase tags**

`152 X` · `157 Sparkles` · `178 Calendar` · `204 Brain` · `230 ShieldAlert` · `235 CheckCircle2` · `247 Target` · `265 Trash2` · `285 Plus`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 148 | `button ` | `{onClose}` | — |
| 216 | `input {plannedDailyHours}` | `{(e) => setPlannedDailyHours(parseFloat(e.target.value) \|\| 0)}` | — |
| 261 | `button ` | `{() => handleRemoveCommitment(idx)}` | — |
| 273 | `input "e.g. If it is 16:00, then I will complete 15 problems on Chemistry..."` | `{(e) => setNewCommitment(e.target.value)}` | — |
| 280 | `button Add` | `{handleAddCommitment}` | — |
| 292 | `button Cancel` | `{onClose}` | — |
| 299 | `button Lock Weekly Intentions (+150 XP)` | `{handleConfirmWeeklyRitual}` | — |

</details>

<details><summary>src/components/onboarding/NewUserOnboardingWizard.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 lucide-react` · `20 @/context/AppContext` · `21 @/components/GoalPaceSelector` · `22 @/lib/goalPresets` · `26 @/lib/sync/reconciliation`

**Types and fields**

`32 NewUserOnboardingWizardProps (onCompleteWithTour, onCompleteSkipTour)`

| Line | Callable and input | Return |
|---|---|---|
| 121 | `buildQuickDatePresets()` | `{ label: string; iso: string }[]` |
| 129 | `fmt(d: Date)` | `string` |
| 143 | `formatReadableDate(iso: string)` | `string` |
| 154 | `NewUserOnboardingWizard({ onCompleteWithTour, onCompleteSkipTour, }: NewUserOnboardingWizardProps)` | `React.JSX.Element` |
| 206 | `quickPresets()` | `{ label: string; iso: string; }[]` |
| 208 | `effectiveDaysLeft()` | `number` |
| 228 | `id()` | `void` |
| 246 | `handleFinishSetup()` | `void` |
| 260 | `handleNext()` | `void` |
| 270 | `handleBack()` | `void` |
| 277 | `handleKeyDown(e: React.KeyboardEvent)` | `void` |

**State and refs**

`170 [step, setStep] useState` · `171 [direction, setDirection] useState` · `172 [finished, setFinished] useState` · `184 [nameInput, setNameInput] useState` · `185 [selectedClass, setSelectedClass] useState` · `188 [selectedExam, setSelectedExam] useState` · `191 [endDateInput, setEndDateInput] useState` · `194 [goalSelection, setGoalSelection] useState` · `204 headingRef useRef` · `205 scrollBodyRef useRef`

**Effect lines**

`213` · `224`

**Rendered uppercase tags**

`376 AnimatePresence` · `390 Sparkles` · `441 Compass` · `467 User` · `526 ShieldCheck` · `558 Icon` · `579 GraduationCap` · `626 Check` · `647 Target` · `699 Check` · `722 Calendar` · `805 Flame` · `821 GoalPaceSelector` · `846 ArrowLeft` · `871 ArrowRight`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 436 | `button Start 12-Step Tour` | `{onCompleteWithTour}` | — |
| 444 | `button Go to Dashboard` | `{onCompleteSkipTour}` | — |
| 491 | `input "e.g. Aarav"` | `{(e) => setNameInput(e.target.value)}` | — |
| 603 | `button "button"` | `{() => setSelectedClass(opt.value)}` | — |
| 671 | `button "button"` | `{() => setSelectedExam(opt.value)}` | — |
| 739 | `input "Syllabus end date"` | `{(e) => setEndDateInput(e.target.value)}` | — |
| 752 | `button "button"` | `{() => setEndDateInput(preset.iso)}` | — |
| 767 | `button Clear` | `{() => setEndDateInput("")}` | — |
| 821 | `GoalPaceSelector ` | `{setGoalSelection}` | — |
| 840 | `button "button"` | `{handleBack}` | `{step === 1}` |
| 852 | `button Skip` | `{() => { setEndDateInput(""); setDirection(1); setStep(6); }}` | — |
| 864 | `button "button"` | `{handleNext}` | `{!canAdvance}` |

</details>

<details><summary>src/components/ui/button.tsx · web dependency</summary>

**Imports and re-exports**

`1 @base-ui/react/button` · `2 class-variance-authority` · `4 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 43 | `Button({ className, variant = "default", size = "default", ...props }: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>)` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@types/react/index").JSX.Element` |

**Rendered uppercase tags**

`50 ButtonPrimitive`

</details>

<details><summary>src/components/ui/card.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 5 | `Card({ className, ...props }, ref)` | `React.JSX.Element` |
| 19 | `CardHeader({ className, ...props }, ref)` | `React.JSX.Element` |
| 30 | `CardTitle({ className, ...props }, ref)` | `React.JSX.Element` |
| 41 | `CardDescription({ className, ...props }, ref)` | `React.JSX.Element` |
| 52 | `CardContent({ className, ...props }, ref)` | `React.JSX.Element` |
| 59 | `CardFooter({ className, ...props }, ref)` | `React.JSX.Element` |

</details>

<details><summary>src/components/ui/contribution-skyline.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react`

**Types and fields**

`10 ContributionDay ({ date: string; count: number })` · `11 Cell ({ date: string; count: number; level: number; week: number; day: number })` · `12 Streak ({ days: number; start: string \| null; end: string \| null })` · `13 ContributionStats ({ total: number first: string \| null last: string \| null busiest: { count: number; date: string \| null } longest: Streak current: Streak })` · `21 RGB ([number, number, number])` · `196 Cam ({ cs: number; sn: number; se: number; ce: number })` · `214 PaletteName ("github" \| "halloween" \| "ocean" \| "ember" \| "grape" \| "mono")` · `215 PaletteInput (PaletteName \| string[] \| { light: string[]; dark: string[] })` · `233 View ("2d" \| "3d")` · `235 ContributionSkylineProps (data, endDate, view, defaultView, onViewChange, palette, title, unit, unitPlural, heightScale, duration, weekStart, orbit, showStats, showLegend, showToggle, footer, locale, seed, onCellClick, className)`

| Line | Callable and input | Return |
|---|---|---|
| 25 | `clamp01(v: number)` | `number` |
| 26 | `lerp(a: number, b: number, t: number)` | `number` |
| 27 | `easeInOutCubic(x: number)` | `number` |
| 31 | `easeOutCubic(x: number)` | `number` |
| 32 | `smoothstep(a: number, b: number, x: number)` | `number` |
| 38 | `toKey(ms: number)` | `string` |
| 49 | `dayMs(v: string \| number \| Date)` | `number` |
| 67 | `rng(seed: number)` | `() => number` |
| 82 | `generateContributions(endMs: number, seed = 7, days = 371)` | `ContributionDay[]` |
| 84 | `bursts()` | `{ at: number; width: number; gain: number; }` |
| 105 | `levelOf(count: number, busy: number)` | `number` |
| 108 | `buildGrid(data: ContributionDay[], endMs: number, weekStart = 0)` | `{ cells: Cell[]; weeks: number; max: number; }` |
| 125 | `nz(a, b)` | `number` |
| 131 | `computeStats(cells: Cell[])` | `ContributionStats` |
| 166 | `monthLabels(cells: Cell[], weeks: number, locale = "en-US")` | `{ week: number; label: string; }[]` |
| 181 | `barHeight(count: number, max: number, scale = 1)` | `number` |
| 186 | `riseAt(t: number, week: number, weeks: number, day: number)` | `number` |
| 198 | `camera(e: number, dYaw = 0, dElev = 0)` | `Cam` |
| 204 | `project(c: Cam, x: number, y: number, z: number)` | `[number, number]` |
| 209 | `depthOf(c: Cam, x: number, y: number)` | `number` |
| 211 | `mixRGB(a: RGB, b: RGB, t: number)` | `RGB` |
| 212 | `luminance(c: RGB)` | `number` |
| 226 | `resolvePalette(p: PaletteInput \| undefined, dark: boolean)` | `string[]` |
| 277 | `toRGB(color: string, fallback: RGB \| null)` | `RGB \| null` |
| 293 | `rgbString(r: number, g: number, b: number)` | `string` |
| 295 | `pointInQuad(p: Float32Array, o: number, x: number, y: number)` | `boolean` |
| 311 | `quadPath(ctx: CanvasRenderingContext2D, p: Float32Array, o: number, r: number)` | `void` |
| 328 | `GridIcon()` | `React.JSX.Element` |
| 337 | `CubeIcon()` | `React.JSX.Element` |
| 346 | `Stat({ label, value, unit, sub, accent, size, align, }: { label: string value: string unit: string sub: string accent: string size: number align: "start" \| "end" \| "stack" })` | `React.JSX.Element` |
| 414 | `ContributionSkyline({ data, endDate, view: viewProp, defaultView = "2d", onViewChange, palette = "github", title, unit = "hour", unitPlural, heightScale = 1, duration = 1300, weekStart = 0, orbit = true, showStats = true, showLegend = true, showToggle = true, footer, locale = "en-US", seed = 7, onCellClick, className = "", }: ContributionSkylineProps)` | `React.JSX.Element` |
| 438 | `model()` | `{ stats: ContributionStats; months: { week: number; label: string; }[]; cells: Cell[]; weeks: number; max: number; }` |
| 439 | `safeData(d)` | `d is NonNullable<typeof d>` |
| 450 | `setView(v: View)` | `void` |
| 471 | `nf()` | `Intl.NumberFormat` |
| 472 | `df()` | `Intl.DateTimeFormat` |
| 473 | `dfy()` | `Intl.DateTimeFormat` |
| 474 | `dfl()` | `Intl.DateTimeFormat` |
| 475 | `noun(n: number)` | `string` |
| 476 | `describe(i: number)` | `string` |
| 541 | `load()` | `void` |
| 575 | `retheme()` | `void` |
| 592 | `sw(c)` | `string` |
| 599 | `extent(cam: Cam, e: number, full: boolean)` | `{ minx: number; maxx: number; miny: number; maxy: number; }` |
| 606 | `add(x: number, y: number, z: number)` | `void` |
| 629 | `relayout()` | `void` |
| 650 | `draw()` | `void` |
| 672 | `px(x: number, y: number)` | `number` |
| 673 | `py(x: number, y: number, z: number)` | `number` |
| 806 | `tick(now: number)` | `void` |
| 858 | `kick()` | `void` |
| 864 | `refreshActive()` | `void` |
| 872 | `hit(x: number, y: number)` | `number` |
| 883 | `local(ev: PointerEvent \| MouseEvent)` | `readonly [number, number]` |
| 890 | `onDown(ev: PointerEvent)` | `void` |
| 903 | `onMove(ev: PointerEvent)` | `void` |
| 928 | `onUp(ev: PointerEvent)` | `void` |
| 946 | `onCancel()` | `void` |
| 950 | `onLeave()` | `void` |
| 956 | `onDbl()` | `void` |
| 962 | `onKey(ev: KeyboardEvent)` | `void` |
| 993 | `onBlur()` | `void` |
| 998 | `setTarget()` | `void` |
| 1016 | `enter()` | `void` |
| 1043 | `onReduce()` | `void` |
| 1113 | `range(a: string \| null, b: string \| null, withYear = false)` | `string` |

**State and refs**

`448 [innerView, setInnerView] useState` · `455 [theme, setTheme] useState` · `459 [width, setWidth] useState` · `460 [active, setActive] useState` · `461 [legendLevel, setLegendLevel] useState` · `462 [announce, setAnnounce] useState` · `464 rootRef useRef` · `465 stageRef useRef` · `466 canvasRef useRef` · `467 tipRef useRef` · `468 engine useRef` · `482 cfg useRef`

**Effect lines**

`485` · `1095` · `1099` · `1103` · `1107`

**Rendered uppercase tags**

`1188 GridIcon` · `1188 CubeIcon` · `1240 Stat` · `1241 Stat` · `1254 Stat` · `1255 Stat` · `1310 Stat`

**I/O, listeners and route registration with first argument**

`855 requestAnimationFrame(tick)` · `861 requestAnimationFrame(tick)` · `1047 reduceMq.addEventListener("change")` · `1048 darkMq.addEventListener("change")` · `1050 canvas.addEventListener("pointerdown")` · `1051 canvas.addEventListener("pointermove")` · `1052 canvas.addEventListener("pointerup")` · `1053 canvas.addEventListener("pointercancel")` · `1054 canvas.addEventListener("pointerleave")` · `1055 canvas.addEventListener("dblclick")` · `1056 canvas.addEventListener("keydown")` · `1057 canvas.addEventListener("blur")` · `1081 reduceMq.removeEventListener("change")` · `1082 darkMq.removeEventListener("change")` · `1083 canvas.removeEventListener("pointerdown")` · `1084 canvas.removeEventListener("pointermove")` · `1085 canvas.removeEventListener("pointerup")` · `1086 canvas.removeEventListener("pointercancel")` · `1087 canvas.removeEventListener("pointerleave")` · `1088 canvas.removeEventListener("dblclick")` · `1089 canvas.removeEventListener("keydown")` · `1090 canvas.removeEventListener("blur")`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 1177 | `button {v === "2d" ? "Flat heat map" : "3D skyline"}` | `{() => setView(v)}` | — |
| 1338 | `button {"Highlight " + levelNames[i].toLowerCase() + " days"}` | `{() => setLegendLevel((l) => (l === i ? -1 : i))}` | — |

</details>

<details><summary>src/components/ui/demo.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`3 @/components/ui/web-gl-shader` · `4 @/components/ui/liquid-glass-button`

| Line | Callable and input | Return |
|---|---|---|
| 6 | `DemoOne()` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@types/react/index").JSX.Element` |

**Rendered uppercase tags**

`9 WebGLShader` · `27 LiquidButton`

</details>

<details><summary>src/components/ui/input.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 @base-ui/react/input` · `4 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 6 | `Input({ className, type, ...props }: React.ComponentProps<"input">)` | `React.JSX.Element` |

**Rendered uppercase tags**

`8 InputPrimitive`

</details>

<details><summary>src/components/ui/liquid-glass-button.tsx · web dependency</summary>

**Imports and re-exports**

`3 react` · `4 @radix-ui/react-slot` · `5 class-variance-authority` · `7 @/lib/utils`

**Types and fields**

`39 ButtonProps (asChild)` · `187 ColorVariant (\| "default" \| "primary" \| "success" \| "error" \| "gold" \| "bronze")` · `195 MetalButtonProps (variant)`

| Line | Callable and input | Return |
|---|---|---|
| 46 | `Button({ className, variant, size, asChild = false, ...props }, ref)` | `React.JSX.Element` |
| 90 | `LiquidButton({ className, variant, size, asChild = false, children, ...props }: React.ComponentProps<"button"> & VariantProps<typeof liquidbuttonVariants> & { asChild?: boolean })` | `React.JSX.Element` |
| 142 | `GlassFilter()` | `React.JSX.Element` |
| 254 | `metalButtonVariants(variant: ColorVariant = "default", isPressed: boolean, isHovered: boolean, isTouchDevice: boolean)` | `{ wrapper: string; wrapperStyle: { transform: string; boxShadow: string; transition: string; transformOrigin: string; }; inner: string; innerStyle: { transition: string; transformOrigin: string; filter: string; }; button: string; buttonStyle: { transform: string; transition: string; transformOrigin: string; filter: string; }; }` |
| 306 | `ShineEffect({ isPressed }: { isPressed: boolean })` | `React.JSX.Element` |
| 322 | `MetalButton({ children, className, variant = "default", ...props }, ref)` | `React.JSX.Element` |
| 339 | `handleInternalMouseDown()` | `void` |
| 342 | `handleInternalMouseUp()` | `void` |
| 345 | `handleInternalMouseLeave()` | `void` |
| 349 | `handleInternalMouseEnter()` | `void` |
| 354 | `handleInternalTouchStart()` | `void` |
| 357 | `handleInternalTouchEnd()` | `void` |
| 360 | `handleInternalTouchCancel()` | `void` |

**State and refs**

`323 [isPressed, setIsPressed] useState` · `324 [isHovered, setIsHovered] useState` · `325 [isTouchDevice, setIsTouchDevice] useState`

**Effect lines**

`327`

**Rendered uppercase tags**

`49 Comp` · `105 Comp` · `136 GlassFilter` · `380 ShineEffect`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 116 | `button ` | See element and parent form | — |
| 367 | `button ` | See element and parent form | — |

</details>

<details><summary>src/components/ui/lunar-gravity-card.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`3 react` · `4 react` · `5 @react-three/fiber` · `6 @react-three/drei` · `7 three` · `8 ../../lib/utils`

**Types and fields**

`399 LunarGravityCardProps (className, title, description, onMoonClick)`

| Line | Callable and input | Return |
|---|---|---|
| 12 | `createFallbackMoonTexture()` | `THREE.CanvasTexture<HTMLCanvasElement>` |
| 43 | `RealisticMoon({ onClick }: { onClick?: () => void })` | `React.JSX.Element` |
| 45 | `fallbackMap()` | `THREE.CanvasTexture<HTMLCanvasElement>` |
| 128 | `ParticleRing({ ringState, massiveAsteroidsRef }: { ringState: 'hidden' \| 'animating' \| 'visible', massiveAsteroidsRef: React.MutableRefObject<Float32Array> })` | `React.JSX.Element` |
| 177 | `onBeforeCompile(shader: any)` | `void` |
| 290 | `generateAsteroids(count: number)` | `any[]` |
| 320 | `AsteroidBelt({ ringState, massiveAsteroidsRef }: { ringState: 'hidden' \| 'animating' \| 'visible', massiveAsteroidsRef: React.MutableRefObject<Float32Array> })` | `React.JSX.Element` |
| 329 | `dummy()` | `THREE.Object3D<THREE.Object3DEventMap>` |
| 406 | `LunarGravityCard({ className, title = ( <> <span className="text-zinc-50 drop-shadow-sm">Lunar</span> <br /> <span className="text-transparent bg-clip-text bg-gradient-to-b from-white via-zinc-400 to-zinc-800 drop-shadow-md"> Gravity. </span> </> ), description = "Embed highly realistic astrophysics directly into your Next.js project. Zero configuration, fully interactive, and flawlessly smooth.", onMoonClick }: LunarGravityCardProps)` | `React.JSX.Element` |
| 423 | `handleMoonClick()` | `void` |
| 473 | `LunarGravityCanvas({ onMoonClick }: { onMoonClick?: () => void })` | `React.JSX.Element` |
| 477 | `handleMoonClick()` | `void` |

**State and refs**

`44 meshRef useRef` · `129 pointsRef useRef` · `132 invMatRef useRef` · `133 astVecRef useRef` · `134 localAsteroidsRef useRef` · `136 uniforms useRef` · `321 meshRef useRef` · `331 [asteroids] useState` · `333 scaleRef useRef` · `420 [ringState, setRingState] useState` · `421 massiveAsteroidsRef useRef` · `474 [ringState, setRingState] useState` · `475 massiveAsteroidsRef useRef`

**Rendered uppercase tags**

`448 Canvas` · `449 Environment` · `455 OrbitControls` · `458 Suspense` · `459 RealisticMoon` · `460 ParticleRing` · `461 AsteroidBelt` · `462 Environment` · `487 Canvas` · `488 Environment` · `494 OrbitControls` · `497 Suspense` · `498 RealisticMoon` · `499 ParticleRing` · `500 AsteroidBelt` · `501 Environment`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 61 | `mesh ` | `{onClick}` | — |
| 459 | `RealisticMoon ` | `{handleMoonClick}` | — |
| 498 | `RealisticMoon ` | `{handleMoonClick}` | — |

</details>

<details><summary>src/components/ui/neon-checkbox.tsx · web dependency</summary>

**Imports and re-exports**

`1 react`

**Types and fields**

`3 NeonCheckboxProps (id, checked, onChange, color, className, children)`

| Line | Callable and input | Return |
|---|---|---|
| 12 | `NeonCheckbox({ id, checked, onChange, color = "cyan", className = "", children, }: NeonCheckboxProps)` | `React.JSX.Element` |
| 20 | `handleKeyDown(e: React.KeyboardEvent)` | `void` |

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 30 | `div ` | `{(e) => { e.stopPropagation(); onChange(!checked); }}` | — |

</details>

<details><summary>src/components/ui/shader-animation.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`3 react` · `4 three`

| Line | Callable and input | Return |
|---|---|---|
| 6 | `ShaderAnimation()` | `React.JSX.Element` |
| 120 | `onWindowResize()` | `void` |
| 134 | `animate()` | `void` |

**State and refs**

`7 containerRef useRef` · `8 sceneRef useRef`

**Effect lines**

`16`

**I/O, listeners and route registration with first argument**

`131 window.addEventListener("resize")` · `135 requestAnimationFrame(animate)` · `158 window.removeEventListener("resize")`

</details>

<details><summary>src/components/ui/slider.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`1 @base-ui/react/slider` · `3 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 5 | `Slider({ className, defaultValue, value, min = 0, max = 100, ...props }: SliderPrimitive.Root.Props)` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@types/react/index").JSX.Element` |

**Rendered uppercase tags**

`20 SliderPrimitive.Root` · `30 SliderPrimitive.Control` · `31 SliderPrimitive.Track` · `35 SliderPrimitive.Indicator` · `41 SliderPrimitive.Thumb`

</details>

<details><summary>src/components/ui/text-reveal.tsx · web dependency</summary>

**Imports and re-exports**

`3 motion/react` · `9 react` · `10 ../../lib/utils`

**Types and fields**

`12 TextRevealPreset (\| "blur" \| "fade-in-blur" \| "scale" \| "fade" \| "slide")` · `18 TextRevealPer ("word" \| "char" \| "line")` · `20 TextRevealProps ({ children: string; per?: TextRevealPer; as?: keyof React.JSX.IntrinsicElements; variants?: { container?: Variants; item?: Variants }; className?: string; preset?: TextRevealPreset; delay?: number; speedReveal?: number; speedSegment?: number; trigger?: boolean; onAnimationComplete?: () => void; onAnimationStart?: () => void; segmentWrapperClassName?: string; containerTransition?: Transition; segmentTransition?: Transition; style?: React.CSSProperties; })`

| Line | Callable and input | Return |
|---|---|---|
| 108 | `splitText(text: string, per: TextRevealPer)` | `string[]` |
| 113 | `SegmentItem({ segment, variants, per, wrapperClassName, }: { segment: string; variants: Variants; per: TextRevealPer; wrapperClassName?: string; key?: string; })` | `React.JSX.Element` |
| 166 | `TextReveal({ children, per = "word", as = "p", variants, className, preset = "fade", delay = 0, speedReveal = 1, speedSegment = 1, trigger = true, onAnimationComplete, onAnimationStart, segmentWrapperClassName, containerTransition, segmentTransition, style, }: TextRevealProps)` | `React.JSX.Element` |

**Rendered uppercase tags**

`221 AnimatePresence` · `223 MotionTag` · `235 SegmentItem`

</details>

<details><summary>src/components/ui/web-gl-shader.tsx · web dependency</summary>

**Imports and re-exports**

`3 react` · `4 three`

| Line | Callable and input | Return |
|---|---|---|
| 6 | `WebGLShader()` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@types/react/index").JSX.Element` |
| 77 | `handleResize()` | `void` |
| 102 | `initScene()` | `boolean` |
| 158 | `animate()` | `void` |

**State and refs**

`7 canvasRef useRef` · `8 sceneRef useRef`

**Effect lines**

`24`

**I/O, listeners and route registration with first argument**

`168 requestAnimationFrame(animate)` · `174 window.addEventListener("resize")` · `179 window.removeEventListener("resize")`

</details>

<details><summary>src/context/AppContext.tsx · web dependency</summary>

**Imports and re-exports**

`1 @/lib/firebase` · `10 @/lib/sync/reconciliation` · `19 @/lib/sync/backupSchema` · `24 react` · `34 @/lib/firebase` · `35 @/lib/backlog/types` · `37 @/lib/backlog/engine` · `38 @/lib/utils` · `50 @/lib/studyBlock` · `51 @/lib/calendar` · `52 @/lib/coach/student-model/profile` · `54 @capacitor/preferences` · `55 @capacitor/core` · `56 @capacitor/app`

**Types and fields**

`58 Chapter (name, tier, accuracy, pyq, confidence, status, lectures, backlog, mastery, lastLectureNumber, awardedLectureNumbers)` · `72 SyllabusData (Physics, Chemistry, Mathematics, Biology)` · `166 Habit (id, name, completedDays, monthKey)` · `173 LifeMetric (day, sleep, screenTime, date)` · `180 MonthlyGoal (id, text, completed)` · `186 Todo (id, text, completed, xpReward, type, priority, subject, chapter, lectureNumber, lectureHours, homeworkDone, dppDone, calendarSynced, calendarEventId, calendarTaskId, startTime, endTime, durationMinutes, isDeleted, deletedAt, backlogPlanId, backlogChapterId, backlogDayIndex, backlogTaskType, backlogTaskSubtype, isBacklogTask, dateScheduled, completedDate, completedAt, xpAwarded, updatedAt)` · `224 PracticeSession (id, date, subject, chapter, attempted, correct, timeSpent, mistakes, errorCounts, confidencePre, perceivedDifficulty, questionType, difficultyTier, timed)` · `241 PlayHistoryEntry (date, hoursStudied, xpEarned, completedTasks, plannedTasks, screenTime, sleepTime, isMissed, missedReason, aiFeedback)` · `254 NotificationSettings (taskReminders, motivationalAlerts, studyBlockReminders, streakProtectionAlerts, soundEnabled, frequency, rolloverTime)` · `264 AppState (notificationSettings, setNotificationSettings, xp, setXp, xpGainedToday, setXpGainedToday, spentXpToday, setSpentXpToday, totalSpentXp, setTotalSpentXp, hoursStudiedToday, setHoursStudiedToday, level, setLevel, questionsSolved, setQuestionsSolved, practiceSessions, setPracticeSessions, dailyTarget, setDailyTarget, accuracy, speedScore, streakDays, setStreakDays, lastStudyDate, setLastStudyDate, focusBadges, setFocusBadges, syllabus, setSyllabus, activeBoost, appStartDate, setAppStartDate, class11EndDate, totalXpGoal, setTotalXpGoal, setClass11EndDate, scheduleProfile, setScheduleProfile, isClass11SetupDone, setIsClass11SetupDone, backlogPriorities, setBacklogPriorities, hasSeenReminder, setHasSeenReminder, hasSeenRules, setHasSeenRules, studentClass, setStudentClass, targetExam, setTargetExam, dailyGoalHours, setDailyGoalHours, goalMode, setGoalMode, onboardingCompleted, setOnboardingCompleted, onboardingCompletedAt, isNewUser, completeOnboarding, notifyCalendarMutation, todos, setTodos, backlogPlan, setBacklogPlan, updateTask, loggedTasksToday, setLoggedTasksToday, pendingTasks, setPendingTasks, history, setHistory, playerName, setPlayerName, habits, setHabits, lifeMetrics, setLifeMetrics, monthlyGoals, setMonthlyGoals, isLoaded, needsRollover, setNeedsRollover, lastSyncTimestamp, setLastSyncTimestamp, consistencyBroken, setConsistencyBroken, completeRollover, pendingMissedDays, setPendingMissedDays, submitMissedDayReasons, lastBossDayDate, setLastBossDayDate, bossDayTargetXp, setBossDayTargetXp, bossDayCompleted, setBossDayCompleted, addXp, getStreakMultiplier, logSession, logFocusSession, updateChapterStats, resetApp, logoutUser, firebaseUser, setFirebaseUser, hasToken, setHasToken, isCloudSyncComplete, equippedTitle, setEquippedTitle, equippedAura, setEquippedAura, unlockedItems, setUnlockedItems, ongoingChapters, setOngoingChapters, getCurrentChapterForSubject, saveStateToCloudNow, scheduleBacklogTask, notifyCalendarPreviewOpened, notifyCalendarPreviewClosed, forceFetchAndRestoreFromCloud, exportLocalBackup, importLocalBackup, showWelcomeHero, setShowWelcomeHero, triggerWelcomeScreen, dismissWelcomeHero, markReminderSeen)` · `685 ScopedStorageKeys (namespace, primary, backup, vault, backlogPlan, scheduleProfile, extendedSettings, appStartDate)`

| Line | Callable and input | Return |
|---|---|---|
| 79 | `defaultChapter(name: string, tier: string)` | `Chapter` |
| 220 | `generateUniqueTaskId(prefix = "task")` | `string` |
| 437 | `getStandardDateKey(dateInput?: string \| Date \| number \| null)` | `string` |
| 470 | `isSameLogicalDay(dateA?: string \| Date \| number \| null, dateB?: string \| Date \| number \| null)` | `boolean` |
| 486 | `hasTodayProtocolRecord(history: PlayHistoryEntry[] = [], lifeMetrics: LifeMetric[] = [], todayLogicalDate: Date)` | `boolean` |
| 509 | `yesterdayEntry(entry)` | `boolean` |
| 516 | `yesterdayMetric(m)` | `boolean` |
| 525 | `parseDateKeyToLocalNoon(dateKey: string)` | `Date \| null` |
| 537 | `calculateAbsenceGap(lastStudyDateStr: string \| null, logicalToday: Date)` | `string[]` |
| 577 | `reconcilePerDayHistory(existingHistory: PlayHistoryEntry[] = [], lastStudyDateStr: string \| null, todayKey: string, xpGainedOnLastDate: number = 0, hoursStudiedOnLastDate: number = 0)` | `{ updatedHistory: PlayHistoryEntry[]; isNewDay: boolean }` |
| 595 | `lastDateIndex(h)` | `boolean` |
| 649 | `calculate8HourGoalXp(endDateStr: string \| null \| undefined, currentXp: number = 0, todayKeyOverride?: string \| null)` | `{ goalXp: number; daysRemaining: number; totalHours: number }` |
| 696 | `getScopedStorageKeys(uid?: string \| null)` | `ScopedStorageKeys` |
| 710 | `getPersistedActiveNamespace()` | `string` |
| 722 | `setPersistedActiveNamespace(ns: string)` | `void` |
| 734 | `migrateLegacyUnscopedDataToNamespace(targetUid: string)` | `boolean` |
| 758 | `legacyBest(c)` | `boolean` |
| 797 | `createDefaultLifeMetrics()` | `LifeMetric[]` |
| 804 | `safeParseLocalKey(key: string)` | `any \| null` |
| 816 | `readBestLocalSnapshot(uid?: string \| null)` | `any \| null` |
| 859 | `hasExistingLocalUserDataOnDisk(uid?: string \| null)` | `boolean` |
| 872 | `cancelPendingIdleBackupWrite()` | `void` |
| 883 | `scheduleIdleBackupWrite(jsonString: string, updateVault: boolean, keys: ScopedStorageKeys)` | `void` |
| 885 | `writeBackups()` | `void` |
| 904 | `safePersistLocalState(stateObj: any, preSerializedJson?: string, options?: { forceAllowEmpty?: boolean; immediateBackup?: boolean; uid?: string \| null })` | `string \| null` |
| 944 | `normalizeParsedLocalState(parsed: any)` | `{ appStartDate: any; xp: any; xpGainedToday: any; spentXpToday: any; totalSpentXp: any; hoursStudiedToday: any; level: any; questionsSolved: any; dailyTarget: any; accuracy: any; speedScore: any; streakDays: any; lastStudyDate: any; focusBadges: any; syllabus: SyllabusData; activeBoost: any; class11EndDate: any; totalXpGoal: any; isClass11SetupDone: any; scheduleProfile: StudentScheduleProfile; backlogPriorities: any; backlogPlan: BacklogPlan; hasSeenRules: any; studentClass: StudentClassOption \| null; targetExam: TargetExamOption \| null; dailyGoalHours: number; goalMode: GoalMode; onboardingCompleted: boolean; onboardingCompletedAt: number; todos: Todo[]; loggedTasksToday: Todo[]; pendingTasks: Todo[]; history: any; practiceSessions: any; playerName: any; habits: any; lifeMetrics: LifeMetric[]; monthlyGoals: any; lastBossDayDate: any; bossDayTargetXp: any; bossDayCompleted: any; equippedTitle: any; equippedAura: any; unlockedItems: any; ongoingChapters: any; notificationSettings: any; lastSyncTimestamp: any; needsRollover: boolean; pendingMissedDays: string[]; }` |
| 1051 | `ext(m: any)` | `boolean` |
| 1152 | `buildBlankDefaultState(appStartDateOverride?: string)` | `{ appStartDate: string; xp: number; xpGainedToday: number; spentXpToday: number; totalSpentXp: number; hoursStudiedToday: number; level: number; questionsSolved: number; dailyTarget: number; accuracy: number; speedScore: number; streakDays: number; lastStudyDate: string \| null; focusBadges: number; syllabus: SyllabusData; activeBoost: { multiplier: number; expiresAt: number; } \| null; class11EndDate: string \| null; totalXpGoal: number; isClass11SetupDone: boolean; scheduleProfile: StudentScheduleProfile; backlogPriorities: Record<string, "Must-Do" \| "Review">; backlogPlan: BacklogPlan \| null; hasSeenRules: boolean; studentClass: StudentClassOption \| null; targetExam: TargetExamOption \| null; dailyGoalHours: number \| null; goalMode: GoalMode; onboardingCompleted: boolean; onboardingCompletedAt: number \| null; todos: Todo[]; loggedTasksToday: Todo[]; pendingTasks: Todo[]; history: PlayHistoryEntry[]; practiceSessions: PracticeSession[]; playerName: string; habits: Habit[]; lifeMetrics: LifeMetric[]; monthlyGoals: MonthlyGoal[]; lastBossDayDate: string \| null; bossDayTargetXp: number \| null; bossDayCompleted: boolean; equippedTitle: string; equippedAura: string; unlockedItems: string[]; ongoingChapters: Record<string, string>; notificationSettings: NotificationSettings; lastSyncTimestamp: number; needsRollover: boolean; pendingMissedDays: string[]; }` |
| 1207 | `buildInitialBootstrap()` | `{ isLoadedImmediately: boolean; hadSavedData: boolean; state: { appStartDate: any; xp: any; xpGainedToday: any; spentXpToday: any; totalSpentXp: any; hoursStudiedToday: any; level: any; questionsSolved: any; dailyTarget: any; accuracy: any; speedScore: any; streakDays: any; lastStudyDate: any; focusBadges: any; syllabus: SyllabusData; activeBoost: any; class11EndDate: any; totalXpGoal: any; isClass11SetupDone: any; scheduleProfile: StudentScheduleProfile; backlogPriorities: any; backlogPlan: BacklogPlan; hasSeenRules: any; studentClass: StudentClassOption \| null; targetExam: TargetExamOption \| null; dailyGoalHours: number; goalMode: GoalMode; onboardingCompleted: boolean; onboardingCompletedAt: number; todos: Todo[]; loggedTasksToday: Todo[]; pendingTasks: Todo[]; history: any; practiceSessions: any; playerName: any; habits: any; lifeMetrics: LifeMetric[]; monthlyGoals: any; lastBossDayDate: any; bossDayTargetXp: any; bossDayCompleted: any; equippedTitle: any; equippedAura: any; unlockedItems: any; ongoingChapters: any; notificationSettings: any; lastSyncTimestamp: any; needsRollover: boolean; pendingMissedDays: string[]; }; }` |
| 1269 | `AppProvider({ children }: { children: ReactNode })` | `React.JSX.Element` |
| 1281 | `setLastSyncTimestamp(val: number \| ((prev: number) => number))` | `void` |
| 1289 | `setNeedsRollover(val: boolean, reason?: string)` | `void` |
| 1314 | `setLastStudyDate(val)` | `void` |
| 1323 | `setAppStartDate(val: string \| ((prev: string) => string))` | `void` |
| 1381 | `markReminderSeen()` | `void` |
| 1441 | `dismissWelcomeHero()` | `void` |
| 1452 | `triggerWelcomeScreen()` | `void` |
| 1456 | `isNewUser()` | `boolean` |
| 1499 | `completeOnboarding(payload: { playerName: string; studentClass: StudentClassOption; targetExam: TargetExamOption; class11EndDate: string \| null; dailyGoalHours: number; goalMode: GoalMode; totalXpGoal: number; dailyTarget?: number; })` | `void` |
| 1569 | `notifyCalendarPreviewOpened()` | `void` |
| 1653 | `getReliableLocalState(explicitUid?: string \| null)` | `any` |
| 1667 | `beginRemoteSyncApply()` | `void` |
| 1676 | `applyStateSnapshot(mergedState: any)` | `void` |
| 1783 | `notifyCalendarMutation()` | `void` |
| 1789 | `unsubscribe(user, token)` | `void` |
| 1815 | `safetyTimeout()` | `void` |
| 1821 | `loadNativeState()` | `Promise<void>` |
| 1880 | `saveTimeoutId()` | `void` |
| 1988 | `flushCurrentState()` | `void` |
| 2019 | `pullLatestCloudState()` | `Promise<void>` |
| 2050 | `handleBeforeUnload()` | `void` |
| 2054 | `handleVisibilityChange()` | `void` |
| 2062 | `handleWindowFocus()` | `void` |
| 2120 | `syncCloudOnLogin()` | `Promise<void>` |
| 2148 | `timeoutId()` | `void` |
| 2257 | `unsubscribe(cloudData, metadata)` | `void` |
| 2308 | `handleStorageChange(e: StorageEvent)` | `void` |
| 2381 | `saveStateToCloudNow(overrides?: Partial<Record<string, any>>)` | `Promise<boolean>` |
| 2411 | `updateTask(id: number \| string, updates: Partial<Todo>)` | `void` |
| 2416 | `updatedTodosList(t: Todo)` | `Todo` |
| 2445 | `targetTask(t: Todo)` | `boolean` |
| 2461 | `targetTask(t)` | `boolean` |
| 2474 | `chapIndex(c: any)` | `any` |
| 2514 | `updateStreak(overrideSleep?: number, overrideScreen?: number)` | `void` |
| 2596 | `lastDayTodos(t: Todo)` | `boolean` |
| 2598 | `completedTasks(t: Todo)` | `boolean` |
| 2599 | `uncompletedTasks(t: Todo)` | `boolean` |
| 2617 | `updated(m)` | `LifeMetric` |
| 2651 | `existingLastDateIndex(h)` | `boolean` |
| 2776 | `backlogCandidates(t: Todo)` | `boolean` |
| 2788 | `newPendings(u)` | `any` |
| 2818 | `last7DaysEntries(h: PlayHistoryEntry)` | `boolean` |
| 2827 | `weeklyXp(acc: number, h: PlayHistoryEntry)` | `number` |
| 2857 | `completeRollover(sleepInput: number, screenTimeInput: number, feedback?: string)` | `void` |
| 2867 | `exists(m)` | `boolean` |
| 2881 | `idx(h)` | `boolean` |
| 2894 | `dayTodos(t: Todo)` | `boolean` |
| 2896 | `completedTasks(t: Todo)` | `boolean` |
| 2925 | `getStreakMultiplier()` | `1 \| 1.1 \| 1.5 \| 1.2` |
| 2933 | `addXp(amount: number)` | `number` |
| 3027 | `updateChapterStats(subject: string, chapterName: string, updates: Partial<Chapter>)` | `void` |
| 3036 | `newSubjectData(chap)` | `Chapter` |
| 3047 | `logSession(subject: string, chapters: string[], attempted: number, correct: number, timeSpent: number, mistakes: string[], errorCounts?: Partial<Record<"KNOWLEDGE_DEFICIT" \| "PROCEDURAL_FLAW" \| "ATTENTIONAL_SLIP" \| "TRANSFER_FAILURE", number>>, confidencePre?: number, perceivedDifficulty?: 1 \| 2 \| 3 \| 4 \| 5, questionType?: "MCQ" \| "MULTI" \| "NUMERIC" \| "UNKNOWN", difficultyTier?: 1 \| 2 \| 3, timed?: boolean)` | `void` |
| 3069 | `validChapters(c)` | `boolean` |
| 3107 | `allocatedAttempted(_, i)` | `number` |
| 3108 | `allocatedTime(_, i)` | `number` |
| 3112 | `allocatedCorrect(att, i)` | `number` |
| 3141 | `newSessions(s)` | `boolean` |
| 3152 | `existingChap(c)` | `boolean` |
| 3173 | `logFocusSession(durationMins: number, isDeepFocus: boolean)` | `void` |
| 3200 | `resetApp()` | `Promise<boolean>` |
| 3234 | `logoutUser()` | `Promise<void>` |
| 3272 | `submitMissedDayReasons(reasons: { date: string; reason: string }[])` | `void` |
| 3281 | `existingIdx(h)` | `boolean` |
| 3308 | `getCurrentChapterForSubject(subj: string)` | `any` |
| 3321 | `matchingTodos(a, b)` | `number` |
| 3330 | `sortedHistory(a, b)` | `number` |
| 3335 | `matched(t)` | `string` |
| 3352 | `notifyCalendarPreviewClosed()` | `void` |
| 3361 | `forceFetchAndRestoreFromCloud()` | `Promise<{ success: boolean; message: string; stats?: { xp: number; level: number; tasks: number; historyDays: number }; }>` |
| 3423 | `exportLocalBackup()` | `void` |
| 3622 | `importLocalBackup(jsonContent: string)` | `{ success: boolean; message: string }` |
| 3734 | `scheduleBacklogTask(task: Todo)` | `Promise<void>` |
| 3744 | `updatedPending(pt)` | `boolean` |
| 3796 | `contextValue()` | `{ xp: number; setXp: React.Dispatch<React.SetStateAction<number>>; xpGainedToday: number; setXpGainedToday: React.Dispatch<React.SetStateAction<number>>; spentXpToday: number; setSpentXpToday: React.Dispatch<React.SetStateAction<number>>; totalSpentXp: number; setTotalSpentXp: React.Dispatch<React.SetStateAction<number>>; level: number; setLevel: React.Dispatch<React.SetStateAction<number>>; questionsSolved: number; setQuestionsSolved: React.Dispatch<React.SetStateAction<number>>; dailyTarget: number; setDailyTarget: React.Dispatch<React.SetStateAction<number>>; accuracy: number; speedScore: number; streakDays: number; setStreakDays: React.Dispatch<React.SetStateAction<number>>; lastStudyDate: string; setLastStudyDate: (val: any) => void; focusBadges: number; setFocusBadges: React.Dispatch<React.SetStateAction<number>>; syllabus: SyllabusData; setSyllabus: React.Dispatch<React.SetStateAction<SyllabusData>>; activeBoost: { multiplier: number; expiresAt: number; }; appStartDate: string; setAppStartDate: (val: string \| ((prev: string) => string)) => void; class11EndDate: string; setClass11EndDate: React.Dispatch<React.SetStateAction<string>>; totalXpGoal: number; setTotalXpGoal: React.Dispatch<React.SetStateAction<number>>; isClass11SetupDone: boolean; setIsClass11SetupDone: React.Dispatch<React.SetStateAction<boolean>>; scheduleProfile: StudentScheduleProfile; setScheduleProfile: React.Dispatch<React.SetStateAction<StudentScheduleProfile>>; backlogPriorities: Record<string, "Must-Do" \| "Review">; setBacklogPriorities: React.Dispatch<React.SetStateAction<Record<string, "Must-Do" \| "Review">>>; hasSeenReminder: boolean; setHasSeenReminder: React.Dispatch<React.SetStateAction<boolean>>; hasSeenRules: boolean; setHasSeenRules: React.Dispatch<React.SetStateAction<boolean>>; studentClass: StudentClassOption; setStudentClass: React.Dispatch<React.SetStateAction<StudentClassOption>>; targetExam: TargetExamOption; setTargetExam: React.Dispatch<React.SetStateAction<TargetExamOption>>; dailyGoalHours: number; setDailyGoalHours: React.Dispatch<React.SetStateAction<number>>; goalMode: GoalMode; setGoalMode: React.Dispatch<React.SetStateAction<GoalMode>>; onboardingCompleted: boolean; setOnboardingCompleted: React.Dispatch<React.SetStateAction<boolean>>; onboardingCompletedAt: number; isNewUser: boolean; completeOnboarding: (payload: { playerName: string; studentClass: StudentClassOption; targetExam: TargetExamOption; class11EndDate: string \| null; dailyGoalHours: number; goalMode: GoalMode; totalXpGoal: number; dailyTarget?: number; }) => void; notifyCalendarMutation: () => void; todos: Todo[]; setTodos: React.Dispatch<React.SetStateAction<Todo[]>>; backlogPlan: BacklogPlan; setBacklogPlan: React.Dispatch<React.SetStateAction<BacklogPlan>>; updateTask: (id: number \| string, updates: Partial<Todo>) => void; loggedTasksToday: Todo[]; setLoggedTasksToday: React.Dispatch<React.SetStateAction<Todo[]>>; pendingTasks: Todo[]; setPendingTasks: React.Dispatch<React.SetStateAction<Todo[]>>; history: PlayHistoryEntry[]; setHistory: React.Dispatch<React.SetStateAction<PlayHistoryEntry[]>>; practiceSessions: PracticeSession[]; setPracticeSessions: React.Dispatch<React.SetStateAction<PracticeSession[]>>; playerName: string; setPlayerName: React.Dispatch<React.SetStateAction<string>>; habits: Habit[]; setHabits: React.Dispatch<React.SetStateAction<Habit[]>>; lifeMetrics: LifeMetric[]; setLifeMetrics: React.Dispatch<React.SetStateAction<LifeMetric[]>>; monthlyGoals: MonthlyGoal[]; setMonthlyGoals: React.Dispatch<React.SetStateAction<MonthlyGoal[]>>; addXp: (amount: number) => number; getStreakMultiplier: () => 1 \| 1.1 \| 1.5 \| 1.2; logSession: (subject: string, chapters: string[], attempted: number, correct: number, timeSpent: number, mistakes: string[], errorCounts?: Partial<Record<"KNOWLEDGE_DEFICIT" \| "PROCEDURAL_FLAW" \| "ATTENTIONAL_SLIP" \| "TRANSFER_FAILURE", number>>, confidencePre?: number, perceivedDifficulty?: 1 \| 2 \| 3 \| 4 \| 5, questionType?: "MCQ" \| "MULTI" \| "NUMERIC" \| "UNKNOWN", difficultyTier?: 1 \| 2 \| 3, timed?: boolean) => void; logFocusSession: (durationMins: number, isDeepFocus: boolean) => void; updateChapterStats: (subject: string, chapterName: string, updates: Partial<Chapter>) => void; resetApp: () => Promise<boolean>; logoutUser: () => Promise<void>; isLoaded: boolean; needsRollover: boolean; setNeedsRollover: (val: boolean, reason?: string) => void; consistencyBroken: boolean; setConsistencyBroken: React.Dispatch<React.SetStateAction<boolean>>; completeRollover: (sleepInput: number, screenTimeInput: number, feedback?: string) => void; pendingMissedDays: string[]; setPendingMissedDays: React.Dispatch<React.SetStateAction<string[]>>; submitMissedDayReasons: (reasons: { date: string; reason: string; }[]) => void; lastBossDayDate: string; setLastBossDayDate: React.Dispatch<React.SetStateAction<string>>; bossDayTargetXp: number; setBossDayTargetXp: React.Dispatch<React.SetStateAction<number>>; bossDayCompleted: boolean; setBossDayCompleted: React.Dispatch<React.SetStateAction<boolean>>; firebaseUser: import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@firebase/auth/dist/auth-public").User; setFirebaseUser: React.Dispatch<React.SetStateAction<import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@firebase/auth/dist/auth-public").User>>; hasToken: boolean; setHasToken: React.Dispatch<React.SetStateAction<boolean>>; isCloudSyncComplete: boolean; equippedTitle: string; setEquippedTitle: React.Dispatch<React.SetStateAction<string>>; equippedAura: string; setEquippedAura: React.Dispatch<React.SetStateAction<string>>; unlockedItems: string[]; setUnlockedItems: React.Dispatch<React.SetStateAction<string[]>>; hoursStudiedToday: number; setHoursStudiedToday: React.Dispatch<React.SetStateAction<number>>; notificationSettings: NotificationSettings; setNotificationSettings: React.Dispatch<React.SetStateAction<NotificationSettings>>; ongoingChapters: Record<string, string>; setOngoingChapters: React.Dispatch<React.SetStateAction<Record<string, string>>>; getCurrentChapterForSubject: (subj: string) => any; saveStateToCloudNow: (overrides?: Partial<Record<string, any>>) => Promise<boolean>; scheduleBacklogTask: (task: Todo) => Promise<void>; notifyCalendarPreviewOpened: () => void; notifyCalendarPreviewClosed: () => void; forceFetchAndRestoreFromCloud: () => Promise<{ success: boolean; message: string; stats?: { xp: number; level: number; tasks: number; historyDays: number; }; }>; exportLocalBackup: () => void; importLocalBackup: (jsonContent: string) => { success: boolean; message: string; }; lastSyncTimestamp: number; setLastSyncTimestamp: (val: number \| ((prev: number) => number)) => void; showWelcomeHero: boolean; setShowWelcomeHero: React.Dispatch<React.SetStateAction<boolean>>; triggerWelcomeScreen: () => void; dismissWelcomeHero: () => void; markReminderSeen: () => void; }` |
| 4057 | `useAppContext()` | `AppState` |

**State and refs**

`435 AppContext createContext` · `1270 bootstrapRef useRef` · `1276 [isLoaded, setIsLoaded] useState` · `1277 [needsRolloverState, setNeedsRolloverState] useState` · `1278 [lastSyncTimestamp, setLastSyncTimestampState] useState` · `1279 lastSyncTimestampRef useRef` · `1298 [consistencyBroken, setConsistencyBroken] useState` · `1299 saveStateToCloudNowRef useRef` · `1300 [xp, setXp] useState` · `1301 [xpGainedToday, setXpGainedToday] useState` · `1302 [spentXpToday, setSpentXpToday] useState` · `1303 [totalSpentXp, setTotalSpentXp] useState` · `1304 [hoursStudiedToday, setHoursStudiedToday] useState` · `1305 [level, setLevel] useState` · `1306 [questionsSolved, setQuestionsSolved] useState` · `1307 [dailyTarget, setDailyTarget] useState` · `1308 [accuracy, setAccuracy] useState` · `1309 [speedScore, setSpeedScore] useState` · `1311 [streakDays, setStreakDays] useState` · `1312 [lastStudyDate, setLastStudyDateState] useState` · `1313 lastStudyDateRef useRef` · `1319 [focusBadges, setFocusBadges] useState` · `1320 [syllabus, setSyllabus] useState` · `1321 [appStartDate, setAppStartDateState] useState` · `1346 [activeBoost, setActiveBoost] useState` · `1350 [class11EndDate, setClass11EndDate] useState` · `1351 [totalXpGoal, setTotalXpGoal] useState` · `1352 [isClass11SetupDone, setIsClass11SetupDone] useState` · `1353 [scheduleProfile, setScheduleProfile] useState` · `1363 [backlogPriorities, setBacklogPriorities] useState` · `1366 [hasSeenReminder, setHasSeenReminder] useState` · `1391 [hasSeenRules, setHasSeenRules] useState` · `1392 [studentClass, setStudentClass] useState` · `1393 [targetExam, setTargetExam] useState` · `1394 [dailyGoalHours, setDailyGoalHours] useState` · `1395 [goalMode, setGoalMode] useState` · `1396 [onboardingCompleted, setOnboardingCompleted] useState` · `1397 [onboardingCompletedAt, setOnboardingCompletedAt] useState` · `1398 [todos, setTodos] useState` · `1399 [backlogPlan, setBacklogPlan] useState` · `1400 [loggedTasksToday, setLoggedTasksToday] useState` · `1401 [pendingTasks, setPendingTasks] useState` · `1402 [history, setHistory] useState` · `1403 [practiceSessions, setPracticeSessions] useState` · `1406 [pendingMissedDays, setPendingMissedDays] useState` · `1408 [playerName, setPlayerName] useState` · `1409 [habits, setHabits] useState` · `1410 [lifeMetrics, setLifeMetrics] useState` · `1411 [monthlyGoals, setMonthlyGoals] useState` · `1412 [lastBossDayDate, setLastBossDayDate] useState` · `1413 [bossDayTargetXp, setBossDayTargetXp] useState` · `1414 [bossDayCompleted, setBossDayCompleted] useState` · `1416 [pendingBossDayBonus, setPendingBossDayBonus] useState` · `1417 [equippedTitle, setEquippedTitle] useState` · `1418 [equippedAura, setEquippedAura] useState` · `1419 [unlockedItems, setUnlockedItems] useState` · `1420 [ongoingChapters, setOngoingChapters] useState` · `1421 isCalendarPreviewOpenRef useRef` · `1422 calendarSyncTimerRef useRef` · `1424 [showWelcomeHero, setShowWelcomeHero] useState` · `1577 [notificationSettings, setNotificationSettings] useState` · `1578 [firebaseUser, setFirebaseUser] useState` · `1581 [hasToken, setHasToken] useState` · `1582 [isCloudSyncComplete, setIsCloudSyncComplete] useState` · `1583 activeUidRef useRef` · `1589 isResettingRef useRef` · `1590 saveTimeoutRef useRef` · `1591 lastSavedCloudJsonRef useRef` · `1592 lastSavedLocalJsonRef useRef` · `1593 isRemoteSyncingRef useRef` · `1594 lastLocalMutationTimeRef useRef` · `1595 lastCalendarMutationTimeRef useRef` · `1596 hasUnsavedLocalChangesRef useRef` · `1597 latestStateRef useRef` · `1598 pendingRolloverSaveRef useRef` · `1666 remoteSyncResetTimerRef useRef` · `1807 isStorageCorruptedRef useRef` · `4058 context useContext`

**Effect lines**

`1355` · `1788` · `1809` · `1862` · `1987` · `2107` · `2252` · `2307` · `2331` · `2364` · `3003`

**Rendered uppercase tags**

`4053 AppContext.Provider`

**I/O, listeners and route registration with first argument**

`496 sessionStorage.getItem(′rollover_completed_${todayKey}′)` · `500 localStorage.getItem(′rollover_completed_${todayKey}′)` · `713 localStorage.getItem(ACTIVE_NAMESPACE_KEY)` · `725 localStorage.setItem(ACTIVE_NAMESPACE_KEY)` · `747 localStorage.getItem(LEGACY_OWNER_UID_KEY)` · `762 localStorage.setItem(keys.primary)` · `763 localStorage.setItem(keys.backup)` · `764 localStorage.setItem(keys.vault)` · `766 localStorage.getItem("jee_tracker_backlog_plan")` · `767 localStorage.setItem(keys.backlogPlan)` · `768 localStorage.getItem("LEVELUP_SCHEDULE_PROFILE")` · `769 localStorage.setItem(keys.scheduleProfile)` · `770 localStorage.getItem("app_settings_extended")` · `771 localStorage.setItem(keys.extendedSettings)` · `772 localStorage.getItem("levelup_app_start_date")` · `773 localStorage.setItem(keys.appStartDate)` · `777 localStorage.setItem(LEGACY_OWNER_UID_KEY)` · `778 localStorage.removeItem(LOCAL_STORAGE_KEY)` · `779 localStorage.removeItem(′${LOCAL_STORAGE_KEY}_backup′)` · `780 localStorage.removeItem(′${LOCAL_STORAGE_KEY}_vault′)` · `807 localStorage.getItem(key)` · `826 localStorage.getItem(LEGACY_OWNER_UID_KEY)` · `848 localStorage.getItem(keys.backlogPlan)` · `849 localStorage.getItem(LEGACY_OWNER_UID_KEY)` · `849 localStorage.getItem("jee_tracker_backlog_plan")` · `888 localStorage.setItem(keys.backup)` · `890 localStorage.setItem(keys.vault)` · `898 (window as any).requestIdleCallback(writeBackups)` · `912 Capacitor.isNativePlatform()` · `923 Capacitor.isNativePlatform()` · `924 Preferences.set({ key: keys.primary, value: jsonString }).catch(callback)` · `924 Preferences.set({ key: keys.primary, value: jsonString })` · `927 localStorage.setItem(keys.primary)` · `929 localStorage.setItem(keys.backup)` · `931 localStorage.setItem(keys.vault)` · `947 localStorage.getItem(ACTIVE_NAMESPACE_KEY)` · `950 localStorage.getItem(scopedAppStartKey)` · `950 localStorage.getItem("levelup_app_start_date")` · `954 localStorage.setItem(scopedAppStartKey)` · `1022 localStorage.getItem(getActiveBacklogPlanKey())` · `1062 localStorage.setItem(activeScopedForNorm.scheduleProfile)` · `1072 localStorage.getItem(activeScopedForNorm.scheduleProfile)` · `1073 localStorage.getItem(LEGACY_OWNER_UID_KEY)` · `1073 localStorage.getItem("LEVELUP_SCHEDULE_PROFILE")` · `1082 localStorage.setItem(activeScopedForNorm.extendedSettings)` · `1208 Capacitor.isNativePlatform()` · `1216 localStorage.getItem(LEGACY_OWNER_UID_KEY)` · `1218 localStorage.getItem(scopedKeys.appStartDate)` · `1219 localStorage.getItem("levelup_app_start_date")` · `1229 localStorage.getItem(LEGACY_OWNER_UID_KEY)` · `1231 localStorage.getItem(scopedKeys.scheduleProfile)` · `1232 localStorage.getItem("LEVELUP_SCHEDULE_PROFILE")` · `1246 localStorage.getItem(scopedKeys.vault)` · `1247 localStorage.setItem(scopedKeys.vault)` · `1329 localStorage.setItem(getActiveAppStartDateKey())` · `1330 localStorage.getItem(getScopedStorageKeys(activeUidRef.current).primary)` · `1359 localStorage.setItem(scoped.scheduleProfile)` · `1369 sessionStorage.getItem("has_seen_countdown_reminder_session")` · `1373 localStorage.getItem("has_seen_countdown_reminder_date")` · `1386 sessionStorage.setItem("has_seen_countdown_reminder_session")` · `1387 localStorage.setItem("has_seen_countdown_reminder_date")` · `1427 localStorage.getItem("welcome_hero_dismissed_forever")` · `1434 localStorage.getItem("levelup_last_welcome_hero_date")` · `1444 localStorage.setItem("levelup_last_welcome_hero_date")` · `1445 localStorage.setItem("welcome_hero_dismissed_forever")` · `1537 localStorage.setItem(′morning_roadmap_completed_${todayKey}′)` · `1538 localStorage.setItem(′rollover_completed_${todayKey}′)` · `1539 localStorage.setItem("levelup_last_welcome_hero_date")` · `1540 localStorage.setItem("welcome_hero_dismissed_forever")` · `1541 localStorage.setItem(getActiveAppStartDateKey())` · `1709 localStorage.setItem(scopedApplyKeys.backlogPlan)` · `1714 localStorage.getItem(scopedApplyKeys.backlogPlan)` · `1770 localStorage.setItem(scopedApplyKeys.scheduleProfile)` · `1777 localStorage.setItem(scopedApplyKeys.extendedSettings)` · `1810 Capacitor.isNativePlatform()` · `1824 Preferences.get({ key: scopedKeys.primary })` · `1826 Preferences.get({ key: LOCAL_STORAGE_KEY })` · `1891 localStorage.getItem(scopedKeys.extendedSettings)` · `1891 localStorage.getItem("app_settings_extended")` · `2066 window.addEventListener("beforeunload")` · `2067 window.addEventListener("focus")` · `2068 document.addEventListener("visibilitychange")` · `2072 Capacitor.isNativePlatform()` · `2097 window.removeEventListener("beforeunload")` · `2098 window.removeEventListener("focus")` · `2099 document.removeEventListener("visibilitychange")` · `2326 window.addEventListener("storage")` · `2327 window.removeEventListener("storage")` · `2370 localStorage.setItem(scopedKey)` · `2372 localStorage.removeItem(scopedKey)` · `2438 window.dispatchEvent(new CustomEvent("task-updated", { detail: { id, updates, updatedTodos: updatedTodosList }, }))` · `2913 sessionStorage.setItem(′rollover_completed_${todayKey}′)` · `2916 localStorage.setItem(′rollover_completed_${todayKey}′)` · `3222 Capacitor.isNativePlatform()` · `3223 Preferences.clear()` · `3227 localStorage.clear()` · `3228 sessionStorage.clear()` · `3442 localStorage.getItem(getActiveBacklogPlanKey())` · `3448 localStorage.getItem(activeScoped.scheduleProfile)` · `3449 localStorage.getItem("LEVELUP_SCHEDULE_PROFILE")` · `3455 localStorage.getItem(getActiveExtendedSettingsKey())` · `3456 localStorage.getItem("app_settings_extended")` · `3461 localStorage.getItem("store_items")` · `3466 localStorage.getItem("arcade_purchased_keys")` · `3471 localStorage.getItem("arcade_issued_codes")` · `3476 localStorage.getItem("theme")` · `3478 localStorage.getItem(getActiveTourCompletedKey(activeUidRef.current))` · `3479 localStorage.getItem("app_tour_completed")` · `3480 localStorage.getItem("visited_tabs")` · `3482 localStorage.getItem(getActiveAppStartDateKey())` · `3483 localStorage.getItem("levelup_app_start_date")` · `3500 localStorage.getItem(k)` · `3650 localStorage.setItem(scopedKeys.backlogPlan)` · `3653 localStorage.setItem(scopedKeys.scheduleProfile)` · `3657 localStorage.setItem(scopedKeys.extendedSettings)` · `3660 localStorage.setItem(scopedKeys.appStartDate)` · `3663 localStorage.setItem("store_items")` · `3666 localStorage.setItem("arcade_purchased_keys")` · `3669 localStorage.setItem("arcade_issued_codes")` · `3672 localStorage.setItem("theme")` · `3677 localStorage.setItem("app_tour_completed")` · `3680 localStorage.setItem("visited_tabs")` · `3686 localStorage.getItem(k)` · `3687 localStorage.setItem(k)`

</details>

<details><summary>src/hooks/useAiMentor.ts · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 ../context/AppContext` · `3 ../lib/ai/aiConfigStore` · `11 ../lib/ai/aiMentorClient` · `15 ../lib/ai/studentContextBuilder`

| Line | Callable and input | Return |
|---|---|---|
| 20 | `useStudentContextSnapshot(overrides?: { sleepOverride?: number \| null; screenOverride?: number \| null; })` | `StudentContextSnapshot` |
| 109 | `useAiMentorStatus()` | `{ hasKey: boolean; enabled: boolean; isActive: boolean; lastVerifiedAt: number; lastModelUsed: string; triggerSignature: string; tick: number; }` |
| 113 | `onChange()` | `void` |
| 137 | `useDailyAiMentor(options?: { autoFetch?: boolean; sleepOverride?: number \| null; screenOverride?: number \| null; })` | `{ snapshot: StudentContextSnapshot; status: { hasKey: boolean; enabled: boolean; isActive: boolean; lastVerifiedAt: number; lastModelUsed: string; triggerSignature: string; tick: number; }; briefing: DailyAiBriefing; offlineFallback: DailyAiBriefing; isLoading: boolean; refreshBriefing: (focusPrompt?: string) => Promise<DailyAiBriefing>; }` |
| 150 | `offlineFallback()` | `DailyAiBriefing` |
| 180 | `loadBriefing(forceRefresh = false, focusPrompt?: string)` | `Promise<DailyAiBriefing>` |
| 234 | `refreshBriefing(focusPrompt?: string)` | `Promise<DailyAiBriefing>` |

**State and refs**

`110 [tick, setTick] useState` · `158 [briefing, setBriefing] useState` · `159 [isLoading, setIsLoading] useState` · `160 requestIdRef useRef`

**Effect lines**

`112` · `164` · `203`

**I/O, listeners and route registration with first argument**

`114 window.addEventListener(AI_CONFIG_CHANGED_EVENT)` · `115 window.addEventListener('storage')` · `117 window.removeEventListener(AI_CONFIG_CHANGED_EVENT)` · `118 window.removeEventListener('storage')`

</details>

<details><summary>src/hooks/useAuthToken.ts · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 ../lib/firebase` · `3 firebase/auth`

| Line | Callable and input | Return |
|---|---|---|
| 8 | `useAuthToken()` | `{ token: string; isRefreshing: boolean; }` |
| 12 | `unsubscribe(user)` | `Promise<void>` |

**State and refs**

`9 [token, setToken] useState`

**Effect lines**

`11`

**I/O, listeners and route registration with first argument**

`12 onAuthStateChanged(getAuth())`

</details>

<details><summary>src/hooks/useCapacitorSetup.ts · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 @capacitor/core` · `3 @capacitor/status-bar` · `4 @capacitor/splash-screen` · `5 @capacitor/push-notifications` · `6 ../lib/haptics`

| Line | Callable and input | Return |
|---|---|---|
| 8 | `useCapacitorSetup()` | `void` |
| 17 | `splashTimer()` | `void` |
| 24 | `registerListener(eventName: 'registration' \| 'registrationError' \| 'pushNotificationReceived' \| 'pushNotificationActionPerformed', callback: (payload: T) => void)` | `Promise<void>` |
| 40 | `setupPush()` | `Promise<void>` |

**Effect lines**

`9`

**I/O, listeners and route registration with first argument**

`10 Capacitor.isNativePlatform()` · `13 StatusBar.setStyle({ style: Style.Dark }).catch(callback)` · `13 StatusBar.setStyle({ style: Style.Dark })` · `14 StatusBar.setBackgroundColor({ color: '#0a0f16' }).catch(callback)` · `14 StatusBar.setBackgroundColor({ color: '#0a0f16' })` · `18 SplashScreen.hide().catch(callback)` · `18 SplashScreen.hide()` · `44 window.dispatchEvent(new CustomEvent('levelup-push-registered', { detail: { registered: true } }))` · `61 PushNotifications.requestPermissions()`

</details>

<details><summary>src/hooks/useHaptic.ts · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 ../lib/haptics`

| Line | Callable and input | Return |
|---|---|---|
| 4 | `useHaptic()` | `{ triggerHaptic: (pattern?: number \| readonly number[]) => void; hapticLight: () => void; hapticMedium: () => void; hapticHeavy: () => void; hapticSuccess: () => void; hapticLevelUp: () => void; }` |
| 5 | `triggerHaptic(pattern: number \| readonly number[] = HAPTIC_PATTERNS.TAP)` | `void` |
| 9 | `hapticLight()` | `void` |
| 10 | `hapticMedium()` | `void` |
| 11 | `hapticHeavy()` | `void` |
| 12 | `hapticSuccess()` | `void` |
| 13 | `hapticLevelUp()` | `void` |

</details>

<details><summary>src/hooks/useNotificationScheduler.ts · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 ../context/AppContext` · `3 ../lib/notifications` · `9 ../lib/utils`

**Types and fields**

`11 UseNotificationSchedulerProps (notificationSettings, todos, streakDays, hoursStudiedToday, dailyTarget, isLoaded)`

| Line | Callable and input | Return |
|---|---|---|
| 20 | `useNotificationScheduler({ notificationSettings, todos, streakDays, hoursStudiedToday, dailyTarget, isLoaded }: UseNotificationSchedulerProps)` | `void` |
| 41 | `checkAndTrigger()` | `void` |
| 66 | `pending(t)` | `boolean` |
| 81 | `todayScheduled(task)` | `string` |

**State and refs**

`28 lastMotivationRef useRef` · `29 lastTaskReminderRef useRef` · `30 lastStreakAlertRef useRef` · `31 notifiedBlocksRef useRef` · `33 stateRef useRef`

**Effect lines**

`34` · `38`

</details>

<details><summary>src/lib/__tests__/masterAudit290Verify.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ../utils` · `20 ../taskContract` · `24 ../goalPresets` · `30 ../sync/backupSchema` · `35 ../sync/reconciliation` · `43 ../ai/aiConfigStore` · `48 ../ai/chatHistoryStore` · `58 ../server/aiMentorServer` · `64 ../server/authSecurity` · `73 ../ai/studentContextBuilder` · `74 ../backlog/engine` · `81 ../backlog/signature` · `87 ../backlog/syncRoadmap` · `88 ../backlog/exportPdf` · `89 ../studyBlock` · `96 ../calendar` · `101 ../coach/adapters/appContextAdapter` · `102 ../coach/student-model/knowledgeTracing` · `103 ../coach/student-model/retentionModel` · `104 ../coach/interventions/missionPlanner` · `105 ../coach/persistence/migrate` · `106 ../coach/reporting/tone` · `107 ../coach/states` · `108 ../coach/safety/sleepTier` · `109 ../coach/baseline` · `110 ../coach/trends` · `111 ../coach/engine` · `112 ../../context/AppContext` · `113 ../backlog/types`

| Line | Callable and input | Return |
|---|---|---|
| 129 | `length()` | `number` |
| 139 | `makeSyllabus(includeBio = false)` | `SyllabusData` |
| 220 | `makeSettings(overrides?: Partial<BacklogPlanSettings>)` | `BacklogPlanSettings` |
| 240 | `makePlan(subjects: BacklogSubject[], overrides?: Partial<BacklogPlanSettings>)` | `BacklogPlan` |
| 821 | `chemTask(t)` | `boolean` |
| 837 | `subjects(name, i)` | `{ id: string; name: string; color: string; chapters: { id: string; name: string; subject: string; order: number; lecturesRemaining: number; selectedLectures: number[]; lectureDurationMinutes: number; practice: { enabled: false; questionCount: number; estimatedMinutesPerQuestion: number; }; }[]; }` |
| 889 | `history(_, i)` | `{ date: string; hoursStudied: number; xpEarned: number; sleepTime: number; screenTime: number; completedTasks: any[]; }` |
| 1112 | `sum(a, b)` | `number` |
| 1286 | `hist(_, i)` | `{ date: string; hoursStudied: number; xpEarned: number; sleepTime: number; screenTime: number; }` |

**I/O, listeners and route registration with first argument**

`126 memoryStore.clear()` · `254 memoryStore.clear()` · `260 localStorage.setItem("levelup_active_uid")` · `265 localStorage.setItem("levelup_active_uid")` · `270 localStorage.setItem("levelup_active_uid")` · `275 localStorage.setItem("levelup_active_uid")` · `280 localStorage.setItem("levelup_active_uid")` · `285 localStorage.setItem("levelup_active_uid")` · `1255 localStorage.setItem(key)`

**Test groups**

`258 "Suite A: Auth, Namespace Isolation, Logout & Backup Security (25 scenarios)"` · `338 "Suite B: Onboarding, NEET Support, Rollover & Backup Schema (25 scenarios)"` · `440 "Suite C: Dashboard Task Ripple Effects & Anti-XP-Farm Ledger (30 scenarios)"` · `597 "Suite D: Level 100 Dynamic-Goal Progression, Post-Level-100 & Store (30 scenarios)"` · `683 "Suite E: Tracker 360 / BacklogHQ, Signatures & PDF Unicode (35 scenarios)"` · `887 "Suite F: 365-Day Continuous Tracking, Sync Tombstones & History Normalization (35 scenarios)"` · `981 "Suite G: AI Mentor, Coach Engine Fixes & Backend Security (40 scenarios)"` · `1338 "Suite H: StudyBlock, Calendar Safety & Impossible Dates (35 scenarios)"`

</details>

<details><summary>src/lib/__tests__/onboarding.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ../sync/reconciliation` · `3 ../sync/backupSchema` · `4 ../goalPresets` · `5 ../utils`

**Test groups**

`7 "onboarding & schema reconciliation"`

</details>

<details><summary>src/lib/__tests__/realStudentScenarios.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ../utils` · `38 ../taskContract` · `42 ../ai/chatHistoryStore` · `51 ../ai/aiConfigStore` · `57 ../server/aiMentorServer` · `62 ../sync/backupSchema` · `68 ../sync/reconciliation` · `76 ../studyBlock` · `83 ../backlog/signature` · `87 ../backlog/engine` · `96 ../backlog/exportPdf` · `97 ../backlog/syncRoadmap` · `98 ../ai/studentContextBuilder` · `99 ../coach/adapters/appContextAdapter` · `100 ../coach/engine` · `101 ../coach/baseline` · `102 ../coach/trends` · `103 ../coach/student-model/retentionModel` · `104 ../goalPresets` · `111 ../../pages/Store` · `112 ../../context/AppContext` · `113 ../backlog/types` · `114 ../coach/types`

| Line | Callable and input | Return |
|---|---|---|
| 28 | `length()` | `number` |
| 116 | `makeEmptySyllabus(includeBiology = false)` | `SyllabusData` |
| 204 | `makePlanSettings(overrides?: Partial<BacklogPlanSettings>)` | `BacklogPlanSettings` |
| 224 | `makePlan(subjects: BacklogSubject[], settings?: Partial<BacklogPlanSettings>)` | `BacklogPlan` |
| 885 | `updatedChap(c)` | `boolean` |
| 1028 | `overlap(s)` | `boolean` |
| 1093 | `lecTasks(t)` | `boolean` |
| 1185 | `chemTask(t)` | `boolean` |
| 1380 | `missed(d)` | `boolean` |
| 1407 | `hist(_, i)` | `{ date: string; hoursStudied: number; xpEarned: number; sleepTime: number; screenTime: number; }` |
| 1420 | `hist(_, i)` | `{ date: string; hoursStudied: number; xpEarned: number; sleepTime: number; screenTime: number; }` |
| 1640 | `computeScore(xp: number, goal: number)` | `number` |

**I/O, listeners and route registration with first argument**

`25 store.clear()` · `329 localStorage.clear()` · `333 localStorage.setItem("levelup_active_namespace")` · `334 localStorage.setItem("levelup_active_uid")` · `339 localStorage.setItem("levelup_active_namespace")`

**Test groups**

`239 "Suite 1: Dynamic-Goal Level 100 Cap & Post-Level-100 Lifecycle (30 scenarios)"` · `327 "Suite 2: Auth Namespace Isolation, AI Storage & Prompt Safety (25 scenarios)"` · `472 "Suite 3: Backup Schema Security & Cross-Device Reconciliation (30 scenarios)"` · `710 "Suite 4: Dashboard Task Ripple Effects, Anti-XP-Farm Ledger & Store Economy (25 scenarios)"` · `901 "Suite 5: StudyBlock Scheduling & Rollover Date Hygiene (20 scenarios)"` · `996 "Suite 6: Tracker 360 / BacklogHQ, Signatures & PDF Export (25 scenarios)"` · `1233 "Suite 7: AI Mentor Telemetry, Sleep Firewall & 14-Stage Coach Engine (30 scenarios)"` · `1499 "Suite 8: 365-Day Continuous Real-Student Simulation & Post-Level-100 Lifecycle (35 scenarios)"`

</details>

<details><summary>src/lib/__tests__/remainingAuditFixes.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @/lib/sync/reconciliation` · `3 @/lib/sync/backupSchema` · `4 @/lib/ai/chatHistoryStore` · `5 @/lib/coach/reporting/validateReport` · `6 @/lib/coach/engine` · `7 @/lib/backlog/engine` · `8 @/lib/backlog/adaptive` · `9 @/lib/studyBlock` · `10 @/lib/calendar` · `11 @/context/AppContext` · `16 @/lib/coach/adapters/appContextAdapter` · `17 @/lib/backlog/types` · `18 @/context/AppContext`

| Line | Callable and input | Return |
|---|---|---|
| 236 | `tasks(d)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").RoadmapTask[]` |
| 237 | `revMins(s, t)` | `number` |
| 238 | `testMins(s, t)` | `number` |
| 239 | `pracMins(s, t)` | `number` |
| 251 | `ids(s)` | `string[]` |

**Test groups**

`20 "Remaining Audit Fixes Regression Suite"` · `21 "Sync Reconciliation & Key Denylist"` · `121 "AI, Coach & Chat History"` · `172 "Date Utils & Hiatus Tracking"` · `191 "Tracker 360 Backlog Parity & Subject Isolation"` · `313 "StudyBlock & Calendar"`

</details>

<details><summary>src/lib/ai/aiConfigStore.ts · web dependency</summary>

**Imports and re-exports**

`1 @capacitor/core` · `2 ../utils`

**Types and fields**

`59 AiMentorConfig (enabled, lastVerifiedAt, lastModelUsed)` · `65 DailyAiBriefing (headline, racePosition, priorityDiagnosis, actionPlan, mindsetLock, fullBriefing, modelUsed, generatedAt, dateKey, sleepTier, source, fallbackReason)`

| Line | Callable and input | Return |
|---|---|---|
| 10 | `getScopedAiStorageKey(baseKey: string, uid?: string \| null)` | `string` |
| 16 | `readScopedItem(baseKey: string)` | `string \| null` |
| 28 | `writeScopedItem(baseKey: string, value: string)` | `void` |
| 33 | `removeScopedItem(baseKey: string, uid?: string \| null)` | `void` |
| 38 | `clearUserAiStorage(uid?: string \| null)` | `void` |
| 88 | `fnv1aHash(value: string)` | `string` |
| 97 | `dispatchConfigChanged()` | `void` |
| 103 | `getApiBaseUrl()` | `string` |
| 111 | `cleanClientApiKey(rawKey: string)` | `string` |
| 119 | `getStoredGeminiApiKey()` | `string` |
| 127 | `saveGeminiApiKey(rawKey: string)` | `string` |
| 146 | `clearGeminiApiKey()` | `void` |
| 163 | `getAiMentorConfig()` | `AiMentorConfig` |
| 178 | `updateAiMentorConfig(patch: Partial<AiMentorConfig>)` | `AiMentorConfig` |
| 189 | `isAiMentorConfiguredAndEnabled()` | `boolean` |
| 200 | `getAiConfigTriggerSignature()` | `string` |
| 206 | `getCachedDailyBriefing(dateKey: string, sleepTier?: string)` | `DailyAiBriefing \| null` |
| 236 | `saveCachedDailyBriefing(briefing: DailyAiBriefing)` | `void` |
| 244 | `clearCachedDailyBriefing()` | `void` |
| 254 | `maskApiKey(key: string)` | `string` |

**I/O, listeners and route registration with first argument**

`19 window.localStorage.getItem(scopedKey)` · `23 window.localStorage.getItem(baseKey)` · `30 window.localStorage.setItem(getScopedAiStorageKey(baseKey))` · `35 window.localStorage.removeItem(getScopedAiStorageKey(baseKey, uid))` · `47 window.localStorage.removeItem(GEMINI_KEY_STORAGE)` · `48 window.localStorage.removeItem(AI_BRIEFING_CACHE_STORAGE)` · `49 window.localStorage.removeItem(AI_CONFIG_STORAGE)` · `50 window.localStorage.removeItem(AI_FAB_POSITION_STORAGE)` · `99 window.dispatchEvent(new CustomEvent(AI_CONFIG_CHANGED_EVENT))` · `105 Capacitor.isNativePlatform()`

</details>

<details><summary>src/lib/ai/aiMentor.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ../sync/backupSchema` · `6 ./studentContextBuilder` · `7 ./aiMentorClient` · `13 ./chatHistoryStore` · `24 ./aiConfigStore` · `38 ../server/aiMentorServer`

| Line | Callable and input | Return |
|---|---|---|
| 52 | `installLocalStorageMock()` | `{ getItem: (k: string) => string; setItem: (k: string, v: string) => void; removeItem: (k: string) => void; clear: () => void; readonly length: number; key: (idx: number) => string; }` |
| 65 | `length()` | `number` |

**I/O, listeners and route registration with first argument**

`63 store.clear()` · `440 init?.signal?.addEventListener('abort')` · `448 fetchWithTimeout('/api/ai/test')`

**Test groups**

`77 'AI Mentor privacy & sensitive storage isolation'` · `106 'Server API key sanitization and Gemini error classification'` · `166 'Student telemetry context builder & offline mentor fallback'` · `349 'Local-only multi-thread chat history store'` · `414 'AI client timeout, sleepTier cache invalidation, and malformed response guard'`

</details>

<details><summary>src/lib/ai/aiMentorClient.ts · web dependency</summary>

**Imports and re-exports**

`1 ./aiConfigStore` · `12 ./studentContextBuilder`

**Types and fields**

`14 MentorChatTurn (role, content)` · `19 AiMentorError (code, status, )`

| Line | Callable and input | Return |
|---|---|---|
| 30 | `buildOfflineFallbackBriefing(snapshot: StudentContextSnapshot, fallbackReason?: string)` | `DailyAiBriefing` |
| 70 | `weakSub(s)` | `boolean` |
| 111 | `fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number)` | `Promise<Response>` |
| 118 | `onExternalAbort()` | `void` |
| 128 | `timerId()` | `void` |
| 139 | `testGeminiApiKey(apiKey: string)` | `Promise<{ ok: true; modelUsed: string }>` |
| 183 | `fetchDailyAiMentorBriefing(snapshot: StudentContextSnapshot, options?: { forceRefresh?: boolean; focusPrompt?: string })` | `Promise<DailyAiBriefing>` |
| 209 | `callMentor(modelOverride: string \| undefined, timeoutMs: number)` | `Promise<Response>` |
| 316 | `sendMentorChatMessage(snapshot: StudentContextSnapshot, messages: MentorChatTurn[], options?: { signal?: AbortSignal })` | `Promise<{ reply: string; modelUsed: string }>` |
| 345 | `callChat(modelOverride: string \| undefined, timeoutMs: number)` | `Promise<Response>` |

**I/O, listeners and route registration with first argument**

`124 externalSignal.addEventListener('abort')` · `130 fetch(url)` · `134 externalSignal.removeEventListener('abort')` · `147 fetchWithTimeout(′${getApiBaseUrl()}/api/ai/test′)` · `210 fetchWithTimeout(′${getApiBaseUrl()}/api/ai/mentor′)` · `346 fetchWithTimeout(′${getApiBaseUrl()}/api/ai/chat′)`

</details>

<details><summary>src/lib/ai/chatHistoryStore.ts · web dependency</summary>

**Imports and re-exports**

`1 @/lib/utils`

**Types and fields**

`10 AiChatMessage (id, role, content, createdAt, modelUsed)` · `18 AiChatThread (id, title, createdAt, updatedAt, messages)`

| Line | Callable and input | Return |
|---|---|---|
| 5 | `getScopedChatThreadsKey(uid?: string \| null)` | `string` |
| 29 | `generateChatId(prefix = 'msg')` | `string` |
| 33 | `deriveThreadTitle(firstPrompt: string)` | `string` |
| 39 | `isValidChatMessage(m: any)` | `m is AiChatMessage` |
| 54 | `loadChatThreads(uid?: string \| null)` | `AiChatThread[]` |
| 81 | `saveChatThreads(threads: AiChatThread[], uid?: string \| null)` | `void` |
| 85 | `validThreads(t)` | `{ messages: AiChatMessage[]; id: string; title: string; createdAt: number; updatedAt: number; }` |
| 95 | `pruned(t)` | `{ messages: AiChatMessage[]; id: string; title: string; createdAt: number; updatedAt: number; }` |
| 106 | `createNewThread(initialTitle = 'New Mentor Session')` | `AiChatThread` |
| 117 | `pruneThreadsToByteCap(threads: AiChatThread[])` | `AiChatThread[]` |
| 120 | `bounded(t)` | `{ messages: AiChatMessage[]; id: string; title: string; createdAt: number; updatedAt: number; }` |
| 127 | `largestIdx(best, t, idx)` | `number` |
| 148 | `appendMessagePure(threads: AiChatThread[], threadId: string, message: AiChatMessage)` | `AiChatThread[]` |
| 154 | `exists(t)` | `boolean` |
| 168 | `updated(t)` | `AiChatThread` |
| 183 | `appendMessageToThread(threads: AiChatThread[], threadId: string, message: AiChatMessage)` | `AiChatThread[]` |
| 193 | `deleteThreadPure(threads: AiChatThread[], threadId: string)` | `AiChatThread[]` |
| 197 | `appendReplyIfThreadExistsPure(threads: AiChatThread[], threadId: string, message: AiChatMessage)` | `AiChatThread[]` |
| 208 | `truncateAfterLastUserPure(threads: AiChatThread[], threadId: string)` | `AiChatThread[]` |
| 225 | `deleteChatThread(threads: AiChatThread[], threadId: string)` | `AiChatThread[]` |
| 231 | `clearAllChatThreads(uid?: string \| null)` | `AiChatThread[]` |

**I/O, listeners and route registration with first argument**

`58 window.localStorage.getItem(scopedKey)` · `90 window.localStorage.setItem(scopedKey)` · `99 window.localStorage.setItem(scopedKey)` · `234 window.localStorage.removeItem(getScopedChatThreadsKey(uid))` · `236 window.localStorage.removeItem(AI_CHAT_THREADS_STORAGE)`

</details>

<details><summary>src/lib/ai/studentContextBuilder.ts · web dependency</summary>

**Imports and re-exports**

`1 ../coach/engine` · `2 ../coach/types` · `3 ../goalPresets` · `8 ../utils` · `9 ../../context/AppContext`

**Types and fields**

`21 StudentTelemetryInput (playerName, xp, level, streakDays, dailyTarget, totalXpGoal, class11EndDate, appStartDate, studentClass, targetExam, hoursStudiedToday, xpGainedToday, questionsSolved, accuracy, todos, history, practiceSessions, syllabus, backlogPlan, lifeMetrics, habits, monthlyGoals, loggedTasksToday, todayDateStr, sleepOverride, screenOverride)` · `50 SubjectSyllabusSummary (subject, totalChapters, completedChapters, inProgressChapters, notStartedChapters, avgMastery, avgAccuracy, weakChapters, highPriorityUnfinished)` · `62 StudentContextSnapshot (dateKey, raceMetrics, syllabusSummary, tasksSummary, backlogSummary, deterministicReport, canonicalReport, promptText, quickPrompts)`

| Line | Callable and input | Return |
|---|---|---|
| 103 | `isChapterComplete(ch: Chapter)` | `boolean` |
| 108 | `isChapterInProgress(ch: Chapter)` | `boolean` |
| 122 | `sanitizePromptField(value: unknown, maxLen = 140)` | `string` |
| 131 | `fmtPct(value: unknown)` | `string` |
| 137 | `summarizeSyllabus(syllabus?: SyllabusData, targetExam?: string \| null)` | `StudentContextSnapshot['syllabusSummary']` |
| 151 | `subjectSummaries(subject)` | `{ subject: "Physics" \| "Chemistry" \| "Mathematics" \| "Biology"; totalChapters: number; completedChapters: number; inProgressChapters: number; notStartedChapters: number; avgMastery: number; avgAccuracy: number; weakChapters: string[]; highPriorityUnfinished: string[]; }` |
| 213 | `buildStudentContextSnapshot(input: StudentTelemetryInput)` | `StudentContextSnapshot` |
| 215 | `activeTodos(t)` | `boolean` |
| 224 | `isMetric(v: unknown, min = 0, max = 24)` | `v is number` |
| 252 | `todayTodos(t)` | `boolean` |
| 253 | `pendingToday(t)` | `boolean` |
| 254 | `completedToday(t)` | `boolean` |
| 257 | `overdue(t)` | `boolean` |
| 321 | `recentHoursList(h)` | `number` |
| 345 | `backlogTasks(t)` | `boolean` |
| 468 | `rolledOverOverdue(t)` | `boolean` |
| 546 | `firstWeakSubject(s)` | `boolean` |

</details>

<details><summary>src/lib/backlog/adaptive.ts · web dependency</summary>

**Imports and re-exports**

`1 @/context/AppContext` · `2 ./types` · `3 ./engine` · `10 ./signature` · `11 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `detectMissedBacklogTasks(todos: Todo[], planId: string, todayDateStr?: string)` | `Todo[]` |
| 31 | `recalculateRoadmap(plan: BacklogPlan, currentTodos: Todo[], todayDateStr?: string, preferredStrategy?: 'SMOOTH' \| 'WEEKEND_CATCHUP' \| 'EXTEND_DEADLINE')` | `{ updatedPlan: BacklogPlan; newTodos: Todo[]; diff: RecalculationDiff; }` |
| 43 | `missedMinutes(acc, t)` | `number` |
| 77 | `completedBacklogTasks(t)` | `boolean` |
| 86 | `updatedSubjects(sub)` | `{ chapters: { selectedLectures: number[]; lecturesRemaining: number; id: string; name: string; subject: string; order: number; lectureDurationMinutes: number; totalLecturesInChapter?: number; practice: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").BacklogPracticeConfig; status?: "NOT_STARTED" \| "IN_PROGRESS" \| "LECTURES_COMPLETE" \| "PRACTICE_PENDING" \| "COMPLETED"; }[]; id: string; name: string; color: string; }` |
| 145 | `freshTasks(t)` | `boolean` |
| 159 | `reconciledFreshTasks(fresh)` | `Todo` |
| 176 | `preservedTodos(t)` | `boolean` |
| 180 | `tombstonedOldBacklog(t)` | `Todo` |
| 183 | `deduplicatedFresh(fresh)` | `boolean` |

</details>

<details><summary>src/lib/backlog/engine.ts · web dependency</summary>

**Imports and re-exports**

`1 ./types` · `11 @/context/AppContext` · `12 @/lib/utils` · `13 ./signature`

**Types and fields**

`214 InternalTaskItem (id, type, title, subject, chapter, chapterId, lectureNumber, questionCount, durationMinutes)`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `finiteOr(val: unknown, fallback: number)` | `number` |
| 24 | `calculateDateDiffDays(startDateStr: string, endDateStr: string)` | `number` |
| 46 | `addDaysToDate(dateStr: string, daysToAdd: number)` | `string` |
| 68 | `calculateMetrics(subjects: BacklogSubject[], settings: BacklogPlanSettings)` | `BacklogPlanMetrics` |
| 226 | `generateRoadmap(plan: BacklogPlan)` | `RoadmapDay[]` |
| 237 | `sortedChapters(a, b)` | `number` |
| 436 | `smallerIdx(t, idx)` | `boolean` |
| 439 | `hasUnscheduledPrereqsInChapter(prev)` | `boolean` |
| 495 | `dayTotalMinutes(sum, t)` | `number` |
| 522 | `generateTodosFromRoadmap(roadmap: RoadmapDay[], planId: string, studyBlockStart?: string, _studyBlockEnd?: string)` | `Todo[]` |
| 599 | `simulatePlan(plan: BacklogPlan, overrides: { targetDailyMinutes?: number; deadlineDate?: string; })` | `{ metrics: BacklogPlanMetrics; daysSaved: number; hoursDiff: number; }` |
| 619 | `reconstructPlanFromTodos(todos: Todo[])` | `BacklogPlan \| null` |
| 620 | `backlogTasks(t)` | `boolean` |
| 701 | `subjects(subName, sIdx)` | `{ id: string; name: string; color: string; chapters: BacklogChapterInput[]; }` |
| 704 | `chapters(c)` | `{ id: any; name: any; subject: string; lecturesRemaining: any; selectedLectures: any; lectureDurationMinutes: number; difficulty: "Medium"; priority: "Medium"; order: any; practice: { enabled: boolean; questionCount: any; estimatedMinutesPerQuestion: number; }; }` |
| 736 | `totalMinutes(sum, t)` | `number` |

</details>

<details><summary>src/lib/backlog/exportPdf.ts · web dependency</summary>

**Imports and re-exports**

`1 jspdf` · `2 @/lib/backlog/types` · `3 @/context/AppContext` · `4 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 10 | `sanitizePdfText(input: string)` | `string` |
| 47 | `exportRoadmapToPdf(plan: BacklogPlan, playerName: string = "Student", todos: Todo[] = [])` | `void` |
| 70 | `renderMiniPageHeader()` | `void` |
| 87 | `checkPageBreak(neededHeight: number)` | `boolean` |
| 155 | `totalLecs(acc, c)` | `number` |
| 217 | `renderDayHeaderBar(dayIndex: number, date: string, dayType: string, totalMinutes: number, isToday: boolean, continued: boolean)` | `void` |
| 296 | `matchingTodo(todo)` | `boolean` |

</details>

<details><summary>src/lib/backlog/signature.ts · web dependency</summary>

| Line | Callable and input | Return |
|---|---|---|
| 7 | `classifyPracticeSubtype(task: { backlogTaskSubtype?: string; text?: string; title?: string; id?: string \| number; })` | `'final' \| 'mid' \| 'standard'` |
| 39 | `classifyRevisionSubtype(task: { backlogTaskSubtype?: string; text?: string; title?: string; id?: string \| number; lectureNumber?: number; chapter?: string; })` | `string` |
| 80 | `getTaskSignature(task: { backlogChapterId?: string; chapter?: string; subject?: string; backlogTaskType?: string; backlogTaskSubtype?: string; type?: string; lectureNumber?: number; text?: string; title?: string; id?: string \| number; })` | `string` |
| 124 | `getTaskSignaturesWithLegacy(task: { backlogChapterId?: string; chapter?: string; subject?: string; backlogTaskType?: string; backlogTaskSubtype?: string; type?: string; lectureNumber?: number; text?: string; title?: string; id?: string \| number; })` | `string[]` |

</details>

<details><summary>src/lib/backlog/syncRoadmap.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ./syncRoadmap` · `8 ./signature` · `9 ./engine` · `10 ./types` · `11 @/context/AppContext` · `12 @/lib/utils`

| Line | Callable and input | Return |
|---|---|---|
| 14 | `makeRoadmap()` | `RoadmapDay[]` |
| 112 | `makePlan(roadmap: RoadmapDay[])` | `BacklogPlan` |
| 317 | `batchDeleteSpy(ids)` | `Promise<any>` |
| 319 | `createSpy(_title, startTime, endTime)` | `Promise<{ id: string; startTime: any; endTime: any; }>` |
| 365 | `activeSynced(t)` | `boolean` |
| 421 | `makeDayTasks(dayIdx: number, dateStr: string, offset: number)` | `{ id: string; type: "lecture" \| "practice"; subject: string; chapter: string; chapterId: string; lectureNumber: number; title: string; durationMinutes: number; plannedDate: string; dayIndex: number; }[]` |
| 457 | `flakyCreateSpy(title: string, startTime: Date, endTime: Date)` | `Promise<{ id: string; startTime: string; endTime: string; }>` |
| 494 | `active(t)` | `boolean` |
| 499 | `day1Tasks(t)` | `boolean` |
| 500 | `day2Tasks(t)` | `boolean` |
| 513 | `failingCreateSpy(title: string, startTime: Date, endTime: Date)` | `Promise<{ id: string; startTime: string; endTime: string; }>` |
| 545 | `failedTask(t)` | `boolean` |
| 657 | `active(t)` | `boolean` |
| 737 | `totalTasks(sum, d)` | `number` |
| 875 | `midTask(t)` | `boolean` |
| 878 | `masteryTask(t)` | `boolean` |
| 881 | `partRevTask(t)` | `boolean` |
| 884 | `fullRevTask(t)` | `boolean` |
| 954 | `tNew(t)` | `boolean` |
| 1029 | `masteryTask(t)` | `boolean` |
| 1124 | `masteryTask(t)` | `boolean` |

**Test groups**

`153 'syncRoadmap'`

</details>

<details><summary>src/lib/backlog/syncRoadmap.ts · web dependency</summary>

**Imports and re-exports**

`1 @/context/AppContext` · `2 @/lib/utils` · `3 ./types` · `4 ./engine` · `5 ./signature` · `11 @/lib/calendar`

**Types and fields**

`57 BuildRoadmapSyncResult (syncedTodos, activeRoadmapTodos, deletedTodos, preservedOutsideTodos, planStartDate, planEndDate)` · `452 RoadmapCalendarOps (fetchEvents, fetchEventsDetailed, batchDeleteEvents, createEventDirect)` · `466 SyncScheduleWithRoadmapResult (finalTodos, finalPendingTasks, planStartDate, planEndDate, roadmapTaskCount, deletedLocalCount, deletedPendingCount, deletedGoogleCount, createdGoogleCount, failedGoogleCount, keptGoogleCount, remainingGoogleEvents, abortedDueToFetchError, fetchError)` · `483 SyncScheduleOptions (batchSize, batchDelayMs, retryDelayMs, waveSize, waveCooldownMs)`

| Line | Callable and input | Return |
|---|---|---|
| 18 | `normalizeCalendarTitle(title?: string \| null)` | `string` |
| 26 | `getLocalYMD(d: Date)` | `string` |
| 33 | `getGoogleEventDateBounds(ge: any)` | `{ startDate: string \| null; endDate: string \| null }` |
| 73 | `buildTodosFromRoadmapPreservingProgress(roadmap: RoadmapDay[], planId: string, existingTodos: Todo[], options?: { todayStr?: string; nowMs?: number; })` | `BuildRoadmapSyncResult` |
| 97 | `sortedCandidates(a, b)` | `number` |
| 98 | `score(t: Todo)` | `number` |
| 104 | `findMatchingExistingTodo(task: RoadmapDay['tasks'][number], synthesizedCandidate: Partial<Todo>)` | `Todo \| undefined` |
| 115 | `hasSubtypeConflict(cand: Todo)` | `boolean` |
| 150 | `byId(t)` | `boolean` |
| 155 | `byCanonical(t)` | `boolean` |
| 162 | `byLegacySig(t)` | `boolean` |
| 343 | `prunePendingTasksForRoadmap(pendingTasks: Todo[] \| undefined, planStartDate: string, planEndDate: string, todayStr: string, nowMs: number)` | `{ finalPendingTasks: Todo[]; newlyTombstonedPending: Todo[]; }` |
| 396 | `mergeSyncedTodosWithLatest(latestTodos: Todo[], syncedTodos: Todo[], syncStartedAtMs: number)` | `Todo[]` |
| 409 | `merged(st)` | `Todo` |
| 499 | `syncScheduleWithRoadmap(params: { backlogPlan: BacklogPlan; todos: Todo[]; pendingTasks?: Todo[]; hasGoogleAuth: boolean; todayStr?: string; calendarOps?: RoadmapCalendarOps; syncOptions?: SyncScheduleOptions; })` | `Promise<SyncScheduleWithRoadmapResult>` |
| 623 | `updatedRoadmapTodos(rt)` | `{ calendarEventId: any; calendarSynced: boolean; id: number \| string; text: string; completed: boolean; xpReward: number; type: string; priority?: "Low" \| "Medium" \| "High"; subject?: string; chapter?: string; lectureNumber?: number; lectureHours?: number; homeworkDone?: boolean; dppDone?: boolean; calendarTaskId?: string; startTime?: string; endTime?: string; durationMinutes?: number; isDeleted?: boolean; deletedAt?: number; backlogPlanId?: string; backlogChapterId?: string; backlogDayIndex?: number; backlogTaskType?: "lecture" \| "practice" \| "revision" \| "test"; backlogTaskSubtype?: string; isBacklogTask?: boolean; dateScheduled?: string; completedDate?: string; completedAt?: number; xpAwarded?: boolean; updatedAt?: number; }` |
| 738 | `tryCreateSingle(idx: number)` | `Promise<boolean>` |

</details>

<details><summary>src/lib/backlog/types.ts · web dependency</summary>

**Types and fields**

`1 BacklogPracticeConfig (enabled, questionCount, estimatedMinutesPerQuestion, customDurationMinutes)` · `8 BacklogChapterInput (id, name, subject, order, lecturesRemaining, lectureDurationMinutes, selectedLectures, totalLecturesInChapter, practice, status)` · `21 BacklogSubject (id, name, color, chapters)` · `28 BacklogPlanSettings (startDate, deadlineDate, capacityMode, targetDailyMinutes, targetDailyLectures, weekdayDailyMinutes, weekendDailyMinutes, maxDailySurgeMinutes, recoveryStrategy, revisionEnabled, revisionAfterEveryNLectures, revisionDurationMinutes, testEnabled, testAfterChapterCompletion, testDurationMinutes, bufferDays, studyBlockStart, studyBlockEnd)` · `49 FeasibilityStatus ("COMFORTABLE" \| "ON_TRACK" \| "TIGHT" \| "AT_RISK" \| "IMPOSSIBLE")` · `51 BacklogPlanMetrics (totalLectures, totalLectureMinutes, totalPracticeQuestions, totalPracticeMinutes, totalRevisionMinutes, totalTestMinutes, totalWorkloadMinutes, totalWorkloadHours, calendarDays, availableStudyDays, requiredDailyMinutes, requiredDailyLectures, feasibilityStatus, feasibilityRatio, projectedCompletionDate, bufferDaysRemaining, healthScore)` · `71 RoadmapTask (id, type, title, subject, chapter, chapterId, lectureNumber, questionCount, durationMinutes, plannedDate, dayIndex, completed)` · `86 RoadmapDay (dayIndex, date, dayType, tasks, totalMinutes, isToday)` · `95 BacklogPlan (id, createdAt, updatedAt, subjects, originalSubjects, settings, metrics, roadmap)` · `106 RecalculationDiff (missedTaskCount, missedMinutes, daysAdjusted, changesSummary, newProjectedCompletion, deadlinePreserved, feasibilityStatus, currentAvgDailyMinutes, newAvgDailyMinutes, dailySurgeMinutes, recommendedStrategy, overflowWarning)`

</details>

<details><summary>src/lib/calendar.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `9 ./calendar`

| Line | Callable and input | Return |
|---|---|---|
| 44 | `fetchSpy(input, init)` | `Promise<Response>` |
| 98 | `fetchSpy()` | `Promise<Response>` |

**Test groups**

`18 'calendar API rate-limit, date validation & secondary calendar isolation'`

</details>

<details><summary>src/lib/calendar.ts · web dependency</summary>

**Imports and re-exports**

`1 ./firebase` · `2 ./studyBlock`

**Types and fields**

`769 CalendarEventsFetchResult (events, complete, error, calendarId)`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `resetStudyCalendarCache()` | `void` |
| 19 | `setStudyCalendarIdForTesting(calendarId: string \| null)` | `void` |
| 25 | `isLevelUpManagedEvent(ev: any)` | `boolean` |
| 33 | `getValidToken()` | `Promise<string \| null>` |
| 47 | `acquireWriteSlot()` | `Promise<void>` |
| 48 | `next()` | `Promise<void>` |
| 60 | `isRateLimitOrTransientResponse(res: Response)` | `Promise<boolean>` |
| 74 | `getRetryDelayMs(res: Response \| null, attempt: number, initialDelayMs: number)` | `number` |
| 103 | `fetchGoogleApi(url: string, method: string = 'GET', body?: any, maxRetries: number = 5, initialDelayMs: number = 800)` | `Promise<Response>` |
| 180 | `getOrCreateStudyCalendarId()` | `Promise<string>` |
| 216 | `existing(cal)` | `boolean` |
| 263 | `buildStudyCalendarEventsUrl(calendarId: string, suffix: string = '')` | `string` |
| 267 | `createCalendarEvent(title: string, durationMinutes: number = 105, type: string = 'Lecture', isRetry = false, todos: any[] = [], specificStartTime?: Date, specificEndTime?: Date, taskId?: string \| number)` | `Promise<any>` |
| 375 | `duplicate(e: any)` | `boolean` |
| 415 | `createCalendarEventDirect(title: string, startTime: Date, endTime: Date, type: string = 'Lecture', isCompleted: boolean = false, taskId?: string \| number)` | `Promise<{ id: string; startTime: string; endTime: string } \| null>` |
| 503 | `checkCalendarConflicts(startTime: Date, endTime: Date)` | `Promise<boolean>` |
| 531 | `markCalendarEventCompleted(eventId: string, isCompleted: boolean, title: string)` | `Promise<boolean>` |
| 552 | `deleteCalendarEvent(eventId: string)` | `Promise<boolean>` |
| 579 | `batchDeleteCalendarEvents(eventIds: (string \| undefined \| null)[])` | `Promise<number>` |
| 621 | `rescheduleCalendarEvents(eventsToReschedule: { eventId: string; startTime: Date; endTime: Date }[])` | `Promise<boolean>` |
| 670 | `createGoogleTask(title: string, dueDate?: Date, _isRetry = false)` | `Promise<any>` |
| 697 | `updateGoogleTaskStatus(taskId: string, status: 'completed' \| 'needsAction', _isRetry = false)` | `Promise<boolean>` |
| 720 | `deleteGoogleTask(taskId: string, _isRetry = false)` | `Promise<boolean>` |
| 738 | `updateCalendarEventTime(eventId: string, startTime?: Date, endTime?: Date, summary?: string, colorId?: string)` | `Promise<boolean>` |
| 780 | `fetchGoogleCalendarEventsDetailed(timeMin: Date, timeMax: Date)` | `Promise<CalendarEventsFetchResult>` |
| 855 | `fetchGoogleCalendarEvents(timeMin: Date, timeMax: Date)` | `Promise<any[]>` |

**I/O, listeners and route registration with first argument**

`134 fetch(url)`

</details>

<details><summary>src/lib/coach/adapters/appContextAdapter.ts · web dependency</summary>

**Imports and re-exports**

`7 ../types`

**Types and fields**

`17 AppContextDataPayload (today, hoursStudiedToday, sleepLastNight, screenToday, targetSleepHours, examDate, history, practiceSessions, scheduleProfile, distressSignalLogged)`

| Line | Callable and input | Return |
|---|---|---|
| 55 | `inferDayTypeFromDate(dateStr: string, profile?: Record<string, DayType>)` | `DayType` |
| 88 | `toSafeDateStr(raw: unknown, fallback: string)` | `string` |
| 109 | `adaptAppContextToCoachInput(payload: AppContextDataPayload, nowDateStr?: ISODate)` | `CoachInput` |
| 119 | `dailyHistory(h)` | `{ date: string; dayType: DayType; hours: number; sleep: number; screen: number; xp: number; completedTasksCount: number; plannedTasksCount: number; }` |
| 135 | `practiceSessions(p)` | `{ id: string; date: string; subject: any; chapter: string; attempted: number; correct: number; timeSpent: number; mistakes: string[]; errorCounts: Partial<ErrorCounts>; confidencePre: number; perceivedDifficulty: 1 \| 2 \| 3 \| 4 \| 5; questionType: QuestionType; difficultyTier: 1 \| 2 \| 3; timed: boolean; }` |

</details>

<details><summary>src/lib/coach/baseline.ts · web dependency</summary>

**Imports and re-exports**

`8 ./types` · `9 ./student-model/profile`

**Types and fields**

`11 DayTypeBaselineMap (expectedHours, sampleCounts, robustMedians)`

| Line | Callable and input | Return |
|---|---|---|
| 17 | `medianOf(values: number[])` | `number` |
| 19 | `sorted(a, b)` | `number` |
| 26 | `computeDayTypeBaselines(dailyHistory: DayRecord[])` | `DayTypeBaselineMap` |
| 49 | `validHours(d)` | `number` |
| 67 | `computeBaseline(history: any[])` | `StudentBaseline` |
| 69 | `valid(h)` | `boolean` |
| 88 | `pickNum(v: unknown, fallback: number)` | `number` |

</details>

<details><summary>src/lib/coach/coach.test.ts · verification</summary>

**Imports and re-exports**

`2 vitest` · `3 ./testRunner` · `4 ../sync/syncTestRunner`

**Test groups**

`6 "Cognitive Mentor Engine - Audit & Verification Suite"` · `21 "Cloud State Sync & Offline Reconciliation"`

</details>

<details><summary>src/lib/coach/diagnostics/hypotheses.ts · web dependency</summary>

**Imports and re-exports**

`8 ../types`

**Types and fields**

`21 DiagnosticInput (input, metrics, baseline, trends, sleepTier, trajectory, chapterMasteries, coverageRatio, disengaged)`

| Line | Callable and input | Return |
|---|---|---|
| 33 | `evaluateHypotheses(ctx: DiagnosticInput)` | `Hypothesis[]` |

</details>

<details><summary>src/lib/coach/engine.ts · web dependency</summary>

**Imports and re-exports**

`8 ./types` · `16 ./normalize` · `17 ./metrics` · `18 ./baseline` · `19 ./trends` · `24 ./safety/sleepTier` · `25 ./student-model/knowledgeTracing` · `26 ./student-model/retentionModel` · `27 ./student-model/srlModel` · `28 ./diagnostics/hypotheses` · `29 ./interventions/missionPlanner` · `30 ./reporting/composeReport` · `31 ./reporting/validateReport` · `32 ./states` · `33 ./severity` · `34 ./priority` · `35 ./missions` · `36 ./adapters/appContextAdapter`

| Line | Callable and input | Return |
|---|---|---|
| 41 | `runCoach(input: CoachInput, now?: ISODate, outcomeHistory: MissionRecord[] = [])` | `CoachReport` |
| 65 | `expectedForDayType(dt: any)` | `any` |
| 80 | `nights(d)` | `{ date: string; hours: number; }` |
| 199 | `generateDeterministicCoachReport(input: RawCoachInput)` | `DeterministicCoachReport` |
| 270 | `generateDeterministicDynamicInsight(data: { hoursToday?: number; streak?: number; questionsSolved?: number; target?: number; targetXp?: number; dailyTarget?: number; totalXpGoal?: number; accuracy?: number; pendingTasksCount?: number; recentTaskTypes?: string; sleep?: number; screenTime?: number; history?: any[]; yesterdayStats?: { hours?: number; sleep?: number; screenTime?: number; completedTasksCount?: number; totalPlannedCount?: number; questions?: number; accuracy?: number; dateStr?: string; feedbackText?: string; xpEarned?: number; }; })` | `string` |
| 311 | `validPast(h: any)` | `boolean` |

</details>

<details><summary>src/lib/coach/evidence/evidenceRegistry.ts · web dependency</summary>

**Imports and re-exports**

`12 ../types`

</details>

<details><summary>src/lib/coach/interventions/missionPlanner.ts · web dependency</summary>

**Imports and re-exports**

`12 ../types` · `21 ./strategyCatalog` · `22 ../student-model/retentionModel` · `23 ./outcomeTracker` · `24 ../safety/sleepTier`

**Types and fields**

`26 PlannerContext (input, sleepTier, hypotheses, chapterMasteries, baselineHours, outcomeHistory, disengaged, accuracyOverall, totalAttempts)`

| Line | Callable and input | Return |
|---|---|---|
| 38 | `selectPrimaryMission(ctx: PlannerContext)` | `{ mission: Mission; primaryHypothesis: Hypothesis; rationale: string; }` |
| 159 | `masteryEntries(m)` | `boolean` |
| 187 | `recentOffer(r)` | `boolean` |
| 203 | `masteryValues(m)` | `boolean` |
| 241 | `filteredCandidates(c)` | `boolean` |

</details>

<details><summary>src/lib/coach/interventions/outcomeTracker.ts · web dependency</summary>

**Imports and re-exports**

`8 ../types`

| Line | Callable and input | Return |
|---|---|---|
| 12 | `daysBetween(a: ISODate, b: ISODate)` | `number` |
| 25 | `recordOffer(history: MissionRecord[], record: MissionRecord)` | `MissionRecord[]` |
| 32 | `strategyWeight(id: MissionId, history: MissionRecord[], today: ISODate)` | `{ weight: number; adherence: number \| null; efficacy: number \| null; n: number; }` |
| 44 | `h(a, b)` | `number` |
| 64 | `judged(r)` | `boolean` |

</details>

<details><summary>src/lib/coach/interventions/strategyCatalog.ts · web dependency</summary>

**Imports and re-exports**

`9 ../types`

**Types and fields**

`11 MissionParams (today, subject, chapter, chapters, startTime, wakeTime, lightsOutTime, questionCount, availableHours, repairAction, targetSleepHours)`

| Line | Callable and input | Return |
|---|---|---|
| 39 | `buildMission(id: MissionId, p: MissionParams)` | `Mission` |

</details>

<details><summary>src/lib/coach/metrics.ts · web dependency</summary>

**Imports and re-exports**

`9 ./types`

| Line | Callable and input | Return |
|---|---|---|
| 11 | `computeCognitiveYield(lectureHours: number, practiceHours: number, totalHours: number)` | `number` |
| 28 | `computeMetrics(data: NormalizedStudentData)` | `DerivedMetrics` |
| 117 | `highPriorityTasks(t)` | `boolean` |
| 128 | `uncompletedTasks(t)` | `boolean` |

</details>

<details><summary>src/lib/coach/missions.ts · web dependency</summary>

**Imports and re-exports**

`1 ./types` · `11 ./templates`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `deterministicHash(str: string)` | `number` |
| 21 | `selectItem(pool: string[], seedKey: string, fallback: string)` | `string` |
| 27 | `buildCoachReport(data: NormalizedStudentData, metrics: DerivedMetrics, baseline: StudentBaseline, trends: TemporalTrends, state: StudentMultiState, severity: SeverityAnalysis, priority: PriorityResolution)` | `DeterministicCoachReport` |
| 70 | `sanitizeText(val: unknown, maxLen = 120)` | `string` |

</details>

<details><summary>src/lib/coach/normalize.ts · web dependency</summary>

**Imports and re-exports**

`8 ./types` · `15 ./adapters/appContextAdapter`

**Types and fields**

`17 NormalizedCoverage (totalCalendarDays, usableDays, coverageRatio7d, consecutiveNoDataDays, disengaged)`

| Line | Callable and input | Return |
|---|---|---|
| 25 | `computeCoverage(dailyHistory: DayRecord[], today: ISODate)` | `NormalizedCoverage` |
| 59 | `normalizeCoachInput(input: CoachInput)` | `CoachInput` |
| 65 | `sanitizedHistory(d)` | `{ date: string; dayType: import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/coach/types").DayType; hours: number; sleep: number; screen: number; xp: number; completedTasksCount: number; plannedTasksCount: number; questionsSolved: number; correctQuestions: number; }` |
| 107 | `normalizeInput(input: RawCoachInput)` | `NormalizedStudentData` |
| 108 | `sanitizeNum(val: any, fallback: number = 0, min: number = 0, max: number = 24)` | `number` |
| 128 | `sanitizeGenericNum(val: any, fallback: number = 0)` | `number` |
| 157 | `plannedTasks(t: any)` | `boolean` |

</details>

<details><summary>src/lib/coach/persistence/migrate.ts · outside the main web import tree</summary>

**Imports and re-exports**

`6 ./schema`

| Line | Callable and input | Return |
|---|---|---|
| 8 | `createDefaultMentorState()` | `VersionedMentorState` |
| 27 | `migrateMentorState(rawState: any)` | `VersionedMentorState` |
| 90 | `sanitizeHistoryArray(history: any[])` | `{ clean: any[]; quarantined: any[] }` |

</details>

<details><summary>src/lib/coach/persistence/schema.ts · outside the main web import tree</summary>

**Types and fields**

`8 VersionedMentorState (schemaVersion, lastUpdated, chapterMasteries, outcomeHistory, scheduleProfile, quarantinedRecords)`

| Line | Callable and input | Return |
|---|---|---|
| 29 | `validateSanityBounds(record: { hours?: number \| null; sleep?: number \| null; screen?: number \| null; attempted?: number; correct?: number; })` | `{ valid: boolean; reason?: string }` |

</details>

<details><summary>src/lib/coach/priority.ts · web dependency</summary>

**Imports and re-exports**

`1 ./types`

| Line | Callable and input | Return |
|---|---|---|
| 3 | `resolvePriority(severity: SeverityAnalysis)` | `PriorityResolution` |
| 19 | `scored(a, b)` | `number` |

</details>

<details><summary>src/lib/coach/reporting/composeReport.ts · web dependency</summary>

**Imports and re-exports**

`7 ../types` · `16 ../trends` · `17 ../safety/sleepTier` · `18 ../normalize` · `19 ../evidence/evidenceRegistry` · `20 ./tone` · `21 ../metrics`

**Types and fields**

`23 CompositionContext (input, metrics, baseline, trends, trajectoryClass, sleepEval, coverage, hypothesis, mission, priorityRationale)`

| Line | Callable and input | Return |
|---|---|---|
| 36 | `composeReport(ctx: CompositionContext)` | `CoachReport` |

</details>

<details><summary>src/lib/coach/reporting/tone.ts · web dependency</summary>

**Imports and re-exports**

`11 ../types`

| Line | Callable and input | Return |
|---|---|---|
| 25 | `containsBannedPhrase(text: string)` | `boolean` |
| 35 | `simpleHash(str: string)` | `number` |
| 43 | `formatMindsetAnchor(today: ISODate, missionId: MissionId, sleepTier: SleepTier, confidence: "HIGH" \| "MEDIUM" \| "LOW", distressSignal?: boolean)` | `string` |

</details>

<details><summary>src/lib/coach/reporting/validateReport.ts · web dependency</summary>

**Imports and re-exports**

`8 ../types` · `9 ../safety/sleepTier`

**Types and fields**

`11 RecoveryContext (today, targetSleepHours, wakeTime, baselineHours)`

| Line | Callable and input | Return |
|---|---|---|
| 18 | `canOfferStudyTask(hours: number, baseline: number, tier: SleepTier)` | `boolean` |
| 32 | `createRecoveryMission(ctx: RecoveryContext)` | `Mission` |
| 50 | `composeRecoveryReport(ctx: RecoveryContext, telemetry: CoachReport["telemetry"])` | `CoachReport` |
| 106 | `applyAmberCaps(report: CoachReport, ctx: RecoveryContext)` | `CoachReport` |
| 136 | `enforceFirewall(report: CoachReport, tier: SleepTier, ctx: RecoveryContext)` | `{ report: CoachReport; remedy?: "RECOVERY_REGENERATED" \| "AMBER_CAPPED" }` |

</details>

<details><summary>src/lib/coach/safety/sleepTier.ts · web dependency</summary>

**Imports and re-exports**

`7 ../types`

**Types and fields**

`9 Night (date, hours)` · `14 SleepEvaluation (tier, debt, loggedNights, partial)`

| Line | Callable and input | Return |
|---|---|---|
| 21 | `calculateSleepTier(nights: Night[], target = 7.25)` | `SleepEvaluation` |
| 23 | `logged(n)` | `n is { date: ISODate; hours: number }` |
| 37 | `runBelow(x: number, k: number)` | `boolean` |
| 60 | `computeLightsOutTime(wakeTime = "06:00", targetHours = 6.0)` | `string` |

</details>

<details><summary>src/lib/coach/severity.ts · web dependency</summary>

**Imports and re-exports**

`1 ./types`

| Line | Callable and input | Return |
|---|---|---|
| 3 | `computeSeverity(state: StudentMultiState, metrics: DerivedMetrics)` | `SeverityAnalysis` |

</details>

<details><summary>src/lib/coach/states.ts · web dependency</summary>

**Imports and re-exports**

`1 ./types`

| Line | Callable and input | Return |
|---|---|---|
| 15 | `classifyMultiState(data: NormalizedStudentData, metrics: DerivedMetrics, baseline: StudentBaseline, trends: TemporalTrends)` | `StudentMultiState` |

</details>

<details><summary>src/lib/coach/student-model/knowledgeTracing.ts · web dependency</summary>

**Imports and re-exports**

`11 ../types`

**Types and fields**

`13 BKTParams (pS, pT, guess)`

| Line | Callable and input | Return |
|---|---|---|
| 46 | `clamp(v: number, lo: number, hi: number)` | `number` |
| 49 | `posterior(p: number, correct: boolean, pS: number, pG: number)` | `number` |
| 61 | `buildSequence(attempted: number, correct: number)` | `boolean[]` |
| 82 | `wrongWeight(tags: Partial<ErrorCounts> \| undefined, wrongTotal: number)` | `number` |
| 102 | `updateChapter(prev: ChapterMastery \| null, key: string, s: { date: ISODate; attempted: number; correct: number; questionType?: QuestionType; tier?: 1 \| 2 \| 3; errorCounts?: Partial<ErrorCounts>; }, params: BKTParams = PRIORS)` | `ChapterMastery` |

</details>

<details><summary>src/lib/coach/student-model/profile.ts · web dependency</summary>

**Imports and re-exports**

`6 ../types`

**Types and fields**

`8 StudentScheduleProfile (weeklyDayTypes, targetSleepHours, usualWakeTime, maxConsecutiveStudyHours, studyBlockStart, studyBlockEnd, intakeAnswers)`

| Line | Callable and input | Return |
|---|---|---|
| 40 | `getExpectedCapacityHours(dayType: DayType)` | `number` |

</details>

<details><summary>src/lib/coach/student-model/retentionModel.ts · web dependency</summary>

**Imports and re-exports**

`11 ../types` · `12 ../interventions/outcomeTracker`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `clamp(v: number, lo: number, hi: number)` | `number` |
| 22 | `retrievability(s: ChapterMastery, today: ISODate)` | `number \| null` |
| 37 | `onRetrieval(s: ChapterMastery, today: ISODate, effectiveAccuracy: number, attempts: number, examDate?: ISODate)` | `ChapterMastery` |
| 73 | `reviewQueue(all: ChapterMastery[], today: ISODate)` | `ChapterMastery[]` |

</details>

<details><summary>src/lib/coach/student-model/srlModel.ts · web dependency</summary>

**Imports and re-exports**

`9 ../types`

**Types and fields**

`11 CalibrationEvaluation (rollingSignedGap, status, sessionCount, totalAttempts, message)` · `82 PlanningFeasibilityCheck (feasible, plannedHours, capacityLimit, ratio, warning)`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `evaluateCalibration(sessions: PracticeSessionExt[])` | `CalibrationEvaluation` |
| 24 | `jolSessions(s)` | `boolean` |
| 30 | `totalAttempts(sum, s)` | `number` |
| 90 | `checkPlanningFeasibility(plannedHours: number, medianCapacityForDayType: number)` | `PlanningFeasibilityCheck` |

</details>

<details><summary>src/lib/coach/templates.ts · web dependency</summary>

**Types and fields**

`1 TemplatePool (diagnoses, verdicts, missions, closings)`

</details>

<details><summary>src/lib/coach/testRunner.ts · verification</summary>

**Imports and re-exports**

`7 ./engine` · `8 ./types` · `9 ./safety/sleepTier` · `10 ./reporting/validateReport` · `11 ./student-model/knowledgeTracing` · `12 ./student-model/retentionModel` · `13 ./trends` · `14 ./interventions/outcomeTracker` · `15 ./baseline` · `16 ./reporting/tone` · `17 ./persistence/migrate`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `runCoachTests()` | `{ passed: boolean; testResults: { name: string; success: boolean; detail: string }[]; }` |
| 115 | `genDays(count: number, start = "2026-09-01")` | `string[]` |
| 135 | `residuals01()` | `number` |
| 154 | `residuals02()` | `number` |
| 161 | `series03(d, idx)` | `{ date: string; dayType: "FULL_STUDY_DAY"; hours: number; sleep: number; screen: number; xp: number; completedTasksCount: number; plannedTasksCount: number; }` |
| 171 | `residuals03()` | `number` |
| 178 | `series04(d, idx)` | `{ date: string; dayType: "SCHOOL_DAY" \| "FULL_STUDY_DAY"; hours: number; sleep: number; screen: number; xp: number; completedTasksCount: number; plannedTasksCount: number; }` |
| 192 | `residuals04(dt)` | `number` |
| 199 | `residuals05()` | `number` |
| 407 | `allPassed(r)` | `boolean` |

</details>

<details><summary>src/lib/coach/trends.ts · web dependency</summary>

**Imports and re-exports**

`8 ./types` · `15 ./interventions/outcomeTracker`

**Types and fields**

`46 ResidualPoint (date, x, rho, hours)` · `74 TrajectoryClassification (trajectory, slope7d, slope14d, medianRho14d, confidence, summary)`

| Line | Callable and input | Return |
|---|---|---|
| 18 | `theilSen(pts: { x: number; y: number }[])` | `number` |
| 33 | `median(v: number[])` | `number` |
| 35 | `a(x, y)` | `number` |
| 40 | `mad(v: number[])` | `number` |
| 53 | `computeResidualSeries(days: DayRecord[], expectedHoursForDayType: (dt: DayType) => number, baseDate: ISODate)` | `ResidualPoint[]` |
| 83 | `classifyTrajectory(residualSeries: ResidualPoint[], totalHistoryLength: number)` | `TrajectoryClassification` |
| 105 | `ptsFor7Slope(p)` | `{ x: number; y: number; }` |
| 106 | `ptsFor14Slope(p)` | `{ x: number; y: number; }` |
| 111 | `last14Rhos(p)` | `number` |
| 228 | `last7Rhos(p)` | `number` |
| 270 | `computeTrends(history: any[], currentHours: number, currentSleep: number, currentScreen: number)` | `TemporalTrends` |
| 276 | `recent(h)` | `boolean` |
| 277 | `pickNum(v: unknown, fallback: number)` | `number` |
| 305 | `calcSlope(vals: number[])` | `number` |
| 307 | `xs(_, i)` | `number` |
| 308 | `sumX(a, b)` | `number` |
| 309 | `sumY(a, b)` | `number` |
| 310 | `sumXY(acc, x, i)` | `number` |
| 311 | `sumX2(acc, x)` | `number` |
| 317 | `hoursVals(d)` | `number` |
| 318 | `sleepVals(d)` | `number` |
| 319 | `screenVals(d)` | `number` |

</details>

<details><summary>src/lib/coach/types.ts · web dependency</summary>

**Types and fields**

`7 ISODate (string)` · `9 Subject ('Physics' \| 'Chemistry' \| 'Mathematics')` · `11 DayType (\| 'SCHOOL_DAY' \| 'COACHING_DAY' \| 'FULL_STUDY_DAY' \| 'REST_DAY' \| 'EXAM_DAY')` · `18 QuestionType ('MCQ' \| 'MULTI' \| 'NUMERIC' \| 'UNKNOWN')` · `20 ErrorTag (\| 'KNOWLEDGE_DEFICIT' \| 'PROCEDURAL_FLAW' \| 'ATTENTIONAL_SLIP' \| 'TRANSFER_FAILURE')` · `26 ErrorCounts (Record<ErrorTag, number>)` · `28 PracticeSessionExt (id, date, subject, chapter, attempted, correct, timeSpent, mistakes, errorCounts, confidencePre, perceivedDifficulty, questionType, difficultyTier, timed)` · `45 ChapterMastery (key, subject, chapter, pL, evidenceCount, distinctDays, halfLifeDays, lastRetrievalDate, errorTotals)` · `57 SleepTier ('GREEN' \| 'AMBER' \| 'RED')` · `59 Trajectory (\| 'SUSTAINED_IMPROVEMENT' \| 'STRUCTURAL_EXPANSION' \| 'STABLE' \| 'TEMPORARY_DIP' \| 'SUSTAINED_DECLINE' \| 'RECOVERY_REBOUND' \| 'CHRONIC_PLATEAU' \| 'CYCLICAL_VOLATILITY' \| 'DATA_INSUFFICIENT')` · `70 HypothesisId (\| 'PHYSIOLOGICAL_OVERLOAD' \| 'PASSIVE_INTAKE_NO_RETRIEVAL' \| 'NOVICE_NEEDS_SCAFFOLD' \| 'SCHEDULE_COLLISION' \| 'ACUTE_DISRUPTION' \| 'CONCEPTUAL_BOTTLENECK' \| 'ATTENTION_LEAK' \| 'DISENGAGEMENT')` · `80 Evidence (label, value, refs)` · `86 Hypothesis (id, claim, supporting, contradicting, confidence, severity, missionId)` · `96 MissionId (\| 'M0_RECOVERY_SLEEP' \| 'M1_RETRIEVAL_FIRST' \| 'M2_WORKED_EXAMPLE_LADDER' \| 'M3_SPACED_REVIEW' \| 'M4_INTERLEAVED_MIX' \| 'M5_ERROR_REPAIR' \| 'M6_SCHEDULE_FIT' \| 'M7_MOMENTUM_REANCHOR' \| 'M8_CALIBRATION_PREDICT' \| 'M9_DEVICE_QUARANTINE' \| 'M10_STRETCH_SET')` · `109 VerifyPredicate (\| { type: 'SESSION_LOGGED'; subject?: Subject \| string; chapter?: string; minAttempts: number; timed?: boolean; minTier?: 1 \| 2 \| 3; } \| { type: 'SLEEP_AT_LEAST'; hours: number } \| { type: 'TASKS_WITHIN_CAPACITY'; maxTasks: number } \| { type: 'SELF_CONFIRM' })` · `122 Mission (id, kind, title, ifThen, window, durationMin, targetSleepHours, verify, xp, evidenceId, metric)` · `136 MissionRecord (key, hypothesisId, missionId, offeredOn, accepted, completed, frictionRating, pre, post, expectedPost)` · `149 EvidenceRegistryItem (id, shortCitation, claim, grade, provenance, verified, studentExplanation)` · `159 DayRecord (date, dayType, hours, sleep, screen, xp, completedTasksCount, plannedTasksCount, questionsSolved, correctQuestions)` · `172 CoachInput (today, dayType, hoursToday, sleepLastNight, screenToday, targetSleepHours, examDate, dailyHistory, practiceSessions, activeMasteries, outcomeHistory, scheduleProfile, distressSignalLogged)` · `188 CoachReport (telemetry, pattern, hypothesis, priority, mission, evidence, mindsetAnchor, meta, updatedMasteries)` · `243 RawCoachInput (date, hours, sleep, screenTime, completedTasks, plannedTasks, practiceSessions, xpEarned, targetXp, level, streakDays, history, syllabus, accuracy, loggedTasksToday, today, dayType, examDate)` · `264 NormalizedStudentData (dateStr, hours, sleep, screenTime, completedTasks, plannedTasks, practiceSessions, xpEarned, targetXp, level, streakDays, history, syllabus, accuracy, loggedTasksToday)` · `282 DerivedMetrics (totalQuestions, totalCorrect, accuracyOverall, outputPerHour, lectureHours, practiceHours, lectureRatio, practiceRatio, plannedTaskCount, completedTaskCount, taskCompletionRate, highPriorityCompletionRate, uncompletedTasks, uncompletedTaskNames, subjectDistribution, neglectedSubjects, weakestSubject, sleepDebtToday, screenDeviation)` · `304 StudentBaseline (avgHours, avgSleep, avgScreen, avgQuestions, avgCompletionRate, dataPoints, confidence)` · `314 TemporalTrends (hoursSlope, hoursDirection, consecutiveTrendDays, sleepSlope, sleepDebt7d, screenSlope, screenEscalating, hoursVolatility)` · `325 PerformanceState (\| "BREAKTHROUGH" \| "STRONG_DAY" \| "STABLE" \| "MILD_DECLINE" \| "SEVERE_DECLINE" \| "TOTAL_COLLAPSE")` · `333 TrendState (\| "BUILDING_MOMENTUM" \| "STABLE_TREND" \| "DECLINING" \| "OSCILLATING" \| "RECOVERY_REBOUND" \| "POST_PEAK_DROP")` · `341 PlanningState (\| "REALISTIC_PLANNING" \| "OVERPLANNING" \| "UNDERPLANNING" \| "CHRONIC_INCOMPLETE")` · `347 PracticeState (\| "BALANCED" \| "THEORY_HEAVY" \| "PRACTICE_HEAVY" \| "LOW_ACCURACY_WARNING" \| "SUBJECT_AVOIDANCE")` · `354 RecoveryState (\| "WELL_RECOVERED" \| "MILD_SLEEP_DEFICIT" \| "SEVERE_SLEEP_DEFICIT" \| "ACCUMULATED_DEBT" \| "BURNOUT_RISK" \| "RECOVERY_TREND")` · `362 ScreenState (\| "CONTROLLED" \| "MODERATE" \| "HIGH" \| "ESCALATING")` · `368 StudentMultiState (performance, trend, planning, practice, recovery, screen, streakContext)` · `378 SeverityAnalysis (axes, overall, primaryConcern, isHealthCritical)` · `392 PriorityResolution (primaryFocus, secondaryFocus, reason)` · `398 ExplanationPayload (facts, derivedMetrics, baseline, trends, states, severity, priority, confidence)` · `418 DeterministicCoachReport (rawReport, diagnosis, verdict, todayMission, closing, fullFormattedText, explanation, coachReport)`

</details>

<details><summary>src/lib/firebase.ts · web dependency</summary>

**Imports and re-exports**

`1 firebase/app` · `2 firebase/auth` · `13 firebase/firestore` · `28 @capacitor/core` · `29 @capacitor/preferences` · `30 @capacitor-firebase/authentication` · `31 ./firebaseConfig` · `32 ./sync/backupSchema` · `33 ./ai/aiConfigStore` · `34 ./ai/chatHistoryStore`

**Types and fields**

`98 OperationType (CREATE, UPDATE, DELETE, LIST, GET, WRITE)` · `107 FirestoreErrorInfo (error, operationType, path, authInfo)` · `389 BackendOAuthConfig (configured, clientId, redirectUri, offlineSupported)`

| Line | Callable and input | Return |
|---|---|---|
| 82 | `testFirestoreConnection()` | `Promise<boolean>` |
| 122 | `handleFirestoreError(error: unknown, operationType: OperationType, path: string \| null)` | `FirestoreErrorInfo` |
| 142 | `sanitizeForFirestore(val: any)` | `any` |
| 191 | `processSaveQueue(userId: string)` | `Promise<boolean>` |
| 267 | `saveUserDataToCloud(userId: string, data: any, immediate: boolean = false)` | `Promise<boolean>` |
| 286 | `timer()` | `Promise<void>` |
| 296 | `loadUserDataFromCloud(userId: string)` | `Promise<import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@firebase/firestore/dist/index").DocumentData>` |
| 346 | `fetchUserDataDirectlyFromFirestore(userId: string)` | `Promise<{ success: boolean; exists: boolean; data?: any; error?: string }>` |
| 362 | `subscribeToCloudUserData(userId: string, callback: (data: any, metadata?: { hasPendingWrites: boolean }) => void)` | `() => void` |
| 409 | `getEffectiveOfflineOAuthConfig()` | `BackendOAuthConfig \| null` |
| 433 | `prefetchGoogleAuthConfig()` | `Promise<BackendOAuthConfig \| null>` |
| 468 | `purgeLegacyWebTokenStorage()` | `void` |
| 485 | `bytesToBase64Url(bytes: Uint8Array)` | `string` |
| 493 | `generateCryptoRandomToken(byteLength = 32)` | `string` |
| 505 | `generatePkceChallenge(verifier: string)` | `Promise<string \| null>` |
| 518 | `persistRefreshToken(token: string \| null)` | `Promise<void>` |
| 540 | `getRefreshToken()` | `Promise<string \| null>` |
| 557 | `persistOAuthToken(token: string \| null, expiresAt: number)` | `Promise<void>` |
| 578 | `invalidateOAuthToken()` | `Promise<void>` |
| 600 | `hydratePersistedToken()` | `Promise<string \| null>` |
| 628 | `processRedirectAuthCodeIfPresent(onAuthChange?: (user: User \| null, token: string \| null) => void)` | `Promise<void>` |
| 699 | `initAuth(onAuthChange?: (user: User \| null, token: string \| null) => void)` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@firebase/util/dist/util-public").Unsubscribe` |
| 749 | `getProvider(includeCalendarScopes: boolean = true)` | `GoogleAuthProvider` |
| 761 | `googleSignIn(_useRedirectIfBlocked: boolean = false)` | `Promise<{ user: User; accessToken: string } \| null>` |
| 839 | `formatAuthError(err: any)` | `string` |
| 866 | `getAccessTokenSync()` | `string \| null` |
| 878 | `getAccessToken()` | `Promise<string \| null>` |
| 886 | `refreshGoogleToken(options?: { forceRefresh?: boolean })` | `Promise<string \| null>` |
| 980 | `connectGoogleCalendarOffline(code: string, redirectUri?: string, clientId?: string, codeVerifier?: string)` | `Promise<{ user: User \| null; accessToken: string } \| null>` |
| 1078 | `startGoogleOfflineAuthFlow(customClientId?: string, customRedirectUri?: string)` | `Promise<{ user: User \| null; accessToken: string } \| null>` |
| 1159 | `cleanup()` | `void` |
| 1171 | `handlePayload(data: any)` | `Promise<void>` |
| 1204 | `messageHandler(event: MessageEvent)` | `void` |
| 1217 | `checkTimer()` | `void` |
| 1231 | `logout()` | `Promise<void>` |
| 1249 | `reauthenticateCurrentUser()` | `Promise<boolean>` |
| 1269 | `deleteUserAccountAndCloudData(options: { requireReauth?: boolean } = { requireReauth: true })` | `Promise<boolean>` |

**I/O, listeners and route registration with first argument**

`54 initializeApp(mergedFirebaseConfig)` · `68 initializeFirestore(app)` · `87 getDocFromServer(doc(db, 'users', uid))` · `87 doc(db)` · `221 doc(db)` · `223 setDoc(userRef)` · `300 doc(db)` · `302 getDoc(userRef)` · `318 getDocFromCache(userRef)` · `348 doc(db)` · `349 getDoc(userRef)` · `365 doc(db)` · `366 onSnapshot(userRef)` · `418 Capacitor.isNativePlatform()` · `434 Capacitor.isNativePlatform()` · `441 fetch(url)` · `463 Capacitor.isNativePlatform()` · `469 Capacitor.isNativePlatform()` · `471 localStorage.removeItem('google_refresh_token')` · `472 localStorage.removeItem('google_access_token')` · `473 localStorage.removeItem('google_token_expires_at')` · `474 sessionStorage.removeItem('google_access_token')` · `475 sessionStorage.removeItem('google_token_expires_at')` · `481 Capacitor.isNativePlatform()` · `519 Capacitor.isNativePlatform()` · `523 Preferences.set({ key: 'google_refresh_token', value: token })` · `525 Preferences.remove({ key: 'google_refresh_token' })` · `541 Capacitor.isNativePlatform()` · `547 Preferences.get({ key: 'google_refresh_token' })` · `561 Capacitor.isNativePlatform()` · `563 Preferences.set({ key: 'google_access_token', value: token })` · `564 Preferences.set({ key: 'google_token_expires_at', value: String(expiresAt) })` · `566 Preferences.remove({ key: 'google_access_token' })` · `567 Preferences.remove({ key: 'google_token_expires_at' })` · `582 Capacitor.isNativePlatform()` · `584 fetch('/api/auth/google/logout')` · `593 localStorage.removeItem('google_oauth_client_id')` · `594 sessionStorage.removeItem('google_oauth_state')` · `595 sessionStorage.removeItem('google_oauth_code_verifier')` · `601 Capacitor.isNativePlatform()` · `607 Preferences.get({ key: 'google_access_token' })` · `608 Preferences.get({ key: 'google_token_expires_at' })` · `631 Capacitor.isNativePlatform()` · `665 sessionStorage.getItem('google_oauth_state')` · `666 sessionStorage.getItem('google_oauth_code_verifier')` · `667 sessionStorage.removeItem('google_oauth_state')` · `668 sessionStorage.removeItem('google_oauth_code_verifier')` · `678 sessionStorage.getItem('google_offline_redirect_uri')` · `680 sessionStorage.getItem('google_offline_client_id')` · `681 sessionStorage.removeItem('google_offline_redirect_uri')` · `682 sessionStorage.removeItem('google_offline_client_id')` · `705 Capacitor.isNativePlatform()` · `705 sessionStorage.getItem('auth_redirect_in_progress')` · `706 getRedirectResult(auth)` · `707 sessionStorage.removeItem('auth_redirect_in_progress')` · `719 sessionStorage.removeItem('auth_redirect_in_progress')` · `724 onAuthStateChanged(auth)` · `733 Capacitor.isNativePlatform()` · `769 Capacitor.isNativePlatform()` · `770 FirebaseAuthentication.signInWithGoogle({ scopes: ['https://www.googleapis.com/auth/calendar', 'https://www.googleapis.com/auth/tasks'], })` · `779 signInWithCredential(auth)` · `817 signInWithPopup(auth)` · `905 Capacitor.isNativePlatform()` · `907 FirebaseAuthentication.signInWithGoogle({ scopes: ['https://www.googleapis.com/auth/calendar', 'https://www.googleapis.com/auth/tasks'], })` · `921 Capacitor.isNativePlatform()` · `925 localStorage.getItem('google_oauth_client_id')` · `926 fetch('/api/auth/google/refresh')` · `987 Capacitor.isNativePlatform()` · `988 fetch('/api/auth/google/exchange')` · `1027 localStorage.setItem('google_oauth_client_id')` · `1036 signInWithCredential(auth)` · `1041 signInWithCredential(auth)` · `1112 sessionStorage.setItem('google_offline_redirect_uri')` · `1113 sessionStorage.setItem('google_offline_client_id')` · `1114 sessionStorage.setItem('google_oauth_state')` · `1116 sessionStorage.setItem('google_oauth_code_verifier')` · `1118 sessionStorage.removeItem('google_oauth_code_verifier')` · `1144 window.open(authUrl)` · `1160 window.removeEventListener('message')` · `1166 sessionStorage.removeItem('google_oauth_state')` · `1167 sessionStorage.removeItem('google_oauth_code_verifier')` · `1210 window.addEventListener('message')` · `1233 Capacitor.isNativePlatform()` · `1235 FirebaseAuthentication.signOut()` · `1238 auth.signOut()` · `1253 Capacitor.isNativePlatform()` · `1254 FirebaseAuthentication.signInWithGoogle()` · `1257 reauthenticateWithCredential(user)` · `1261 reauthenticateWithPopup(user)` · `1276 reauthenticateCurrentUser()` · `1283 deleteDoc(doc(db, 'users', uid))` · `1283 doc(db)`

</details>

<details><summary>src/lib/firebaseConfig.ts · web dependency</summary>

**Imports and re-exports**

`1 virtual:firebase-config`

**Types and fields**

`3 FirebaseAppletConfig (projectId, appId, apiKey, authDomain, firestoreDatabaseId, storageBucket, messagingSenderId, measurementId, oAuthClientId, recaptchaSiteKey)`

</details>

<details><summary>src/lib/fortressSecurity.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 @capacitor/haptics` · `3 ./server/authSecurity` · `12 ./sync/backupSchema` · `18 ./goalPresets` · `19 ./sync/reconciliation` · `20 ./backlog/syncRoadmap` · `21 ./backlog/engine` · `22 ./backlog/exportPdf` · `23 ./haptics` · `24 ./utils` · `25 ./coach/engine` · `26 ./coach/persistence/migrate` · `27 ./coach/persistence/schema` · `290 ../../api/index` · `384 ../../api/index` · `490 ../../api/index` · `667 ../../api/index`

| Line | Callable and input | Return |
|---|---|---|
| 84 | `batchDeleteSpy()` | `Promise<number>` |
| 85 | `createSpy()` | `Promise<{ id: string; startTime: string; endTime: string; }>` |
| 292 | `invoke(method: string, url: string, headers: Record<string, string> = {})` | `Promise<{ status: number; headers: Record<string, string>; body: string; }>` |
| 298 | `statusCode()` | `number` |
| 300 | `setHeader(k: string, v: string)` | `void` |
| 301 | `end(chunk?: string)` | `void` |
| 398 | `statusCode()` | `number` |
| 400 | `setHeader()` | `void` |
| 401 | `end(chunk?: string)` | `void` |
| 417 | `statusCode()` | `number` |
| 419 | `setHeader()` | `void` |
| 420 | `end(chunk?: string)` | `void` |
| 442 | `statusCode()` | `number` |
| 444 | `setHeader()` | `void` |
| 445 | `end(chunk?: string)` | `void` |
| 492 | `invokePost(url: string, headers: Record<string, string> = {}, body = '{}')` | `Promise<{ status: number; body: string; }>` |
| 506 | `statusCode()` | `number` |
| 508 | `setHeader()` | `void` |
| 509 | `end(chunk?: string)` | `void` |
| 524 | `invokeGet(url: string, headers: Record<string, string> = {})` | `Promise<{ status: number; body: string; }>` |
| 533 | `statusCode()` | `number` |
| 535 | `setHeader()` | `void` |
| 536 | `end(chunk?: string)` | `void` |
| 668 | `makeRes()` | `{ state: { status: number; body: string; }; res: { setHeader: (k: string, v: string) => void; statusCode: number; end: (chunk?: string) => void; }; }` |
| 676 | `statusCode()` | `number` |

**Environment reads**

`699 process.env.VERCEL_URL` · `700 process.env.VERCEL_URL` · `710 process.env.VERCEL_URL` · `711 process.env.VERCEL_URL`

**Test groups**

`29 'Operation Fortress security & reliability regressions'`

</details>

<details><summary>src/lib/gemini.ts · web dependency</summary>

**Imports and re-exports**

`5 ./offlineCoach`

</details>

<details><summary>src/lib/goalPresets.ts · web dependency</summary>

**Types and fields**

`5 GoalTierTone (\| "sky" \| "cyan" \| "emerald" \| "indigo" \| "amber" \| "orange" \| "rose")` · `14 GoalPaceTierDefinition (id, hoursPerDay, title, difficultyLabel, motivationTag, subtitle, tone, recommended)` · `25 ComputedGoalPaceCard (daysRemaining, dailyXp, totalHoursRemaining, goalXp)`

| Line | Callable and input | Return |
|---|---|---|
| 108 | `computeDaysRemaining(endDateStr: string \| null \| undefined, nowMs: number = Date.now())` | `number` |
| 134 | `calculateGoalXpForDailyHours(hoursPerDay: number, daysRemaining: number, currentXp: number = 0)` | `number` |
| 151 | `buildAchievableGoalCards(endDateStr: string \| null \| undefined, currentXp: number = 0, nowMs: number = Date.now())` | `{ daysRemaining: number; cards: ComputedGoalPaceCard[]; recommendedCard: ComputedGoalPaceCard; otherCards: ComputedGoalPaceCard[]; }` |
| 164 | `cards(tier)` | `{ hoursPerDay: number; daysRemaining: number; dailyXp: number; totalHoursRemaining: number; goalXp: number; id: string; title: string; difficultyLabel: string; motivationTag: string; subtitle: string; tone: GoalTierTone; recommended?: boolean; }` |
| 181 | `otherCards(c)` | `boolean` |
| 194 | `computeRequiredDailyHours(totalXpGoal: number, currentXp: number, daysRemaining: number)` | `number` |
| 212 | `findActiveGoalCardId(cards: ComputedGoalPaceCard[], totalXpGoal: number, currentXp: number, daysRemaining: number)` | `string \| null` |
| 218 | `exact(c)` | `boolean` |

</details>

<details><summary>src/lib/haptics.ts · web dependency</summary>

**Imports and re-exports**

`1 @capacitor/haptics` · `2 @capacitor/core`

**Types and fields**

`31 NativeHapticAction (\| { kind: 'impact'; style: ImpactStyle } \| { kind: 'notification'; type: NotificationType } \| { kind: 'vibrate'; duration: number })`

| Line | Callable and input | Return |
|---|---|---|
| 21 | `patternsEqual(a: number \| readonly number[], b: number \| readonly number[])` | `boolean` |
| 36 | `resolveNativeHapticAction(pattern: number \| readonly number[])` | `NativeHapticAction` |
| 61 | `total(acc, v)` | `number` |
| 67 | `vibrate(pattern: number \| readonly number[], intensityMultiplier: number = 1.0)` | `Promise<void>` |

**I/O, listeners and route registration with first argument**

`68 Capacitor.isNativePlatform()` · `72 Haptics.impact({ style: action.style })` · `74 Haptics.notification({ type: action.type })` · `76 Haptics.vibrate({ duration: action.duration })`

</details>

<details><summary>src/lib/lifeMetrics.ts · outside the main web import tree</summary>

**Types and fields**

`1 LifeMetricLike (day, sleep, screenTime, date)`

| Line | Callable and input | Return |
|---|---|---|
| 8 | `normalizeMetricDateKey(raw: unknown)` | `string` |
| 17 | `createDefaultLifeMetrics()` | `LifeMetricLike[]` |
| 30 | `upsertLifeMetric(metrics: T[], dateKey: string, patch: { sleep?: number; screenTime?: number })` | `T[]` |
| 48 | `exactIdx(m)` | `boolean` |
| 65 | `legacyIdx(m)` | `boolean` |

</details>

<details><summary>src/lib/mathAndWorkflows.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ./utils` · `3 ./taskContract` · `4 ./studyBlock` · `9 ./backlog/engine` · `10 ./coach/metrics` · `11 ./coach/student-model/knowledgeTracing` · `12 ../context/AppContext` · `13 ./backlog/types` · `14 ./goalPresets` · `21 ./backlog/syncRoadmap`

| Line | Callable and input | Return |
|---|---|---|
| 252 | `allTasks(d)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").RoadmapTask[]` |
| 253 | `practiceTasks(t)` | `boolean` |
| 254 | `totalQ(s, t)` | `number` |
| 257 | `midRevs(t)` | `boolean` |
| 423 | `activePending(t)` | `boolean` |
| 482 | `mid(t)` | `boolean` |
| 483 | `final(t)` | `boolean` |

**Test groups**

`27 "XP & Level Curve Mathematical Bijection"` · `51 "Canonical Task Toggle & XP Idempotency"` · `146 "Study Block Scheduling Math"` · `183 "Backlog Engine Conservation & Edge Cases"` · `265 "Cognitive Yield & BKT Safety"` · `283 "Settings Achievable Goal Cards (16h/day Max Cap)"` · `322 "Tracker 360 Full Roadmap Sync Integrity"`

</details>

<details><summary>src/lib/notifications.ts · web dependency</summary>

**Imports and re-exports**

`1 @capacitor/core` · `2 @capacitor/local-notifications` · `3 ./haptics`

**Types and fields**

`5 InAppToast (id, title, body, type, timestamp)` · `13 ToastListener ((toast: InAppToast) => void)` · `181 NotificationOptions (body, type, sound, tag, data, icon, silent)`

| Line | Callable and input | Return |
|---|---|---|
| 16 | `subscribeInAppNotifications(listener: ToastListener)` | `() => void` |
| 23 | `notifyInAppSubscribers(title: string, body: string, type: InAppToast['type'] = 'general')` | `void` |
| 40 | `getChromeNotificationPermissionState()` | `'granted' \| 'denied' \| 'default' \| 'unsupported'` |
| 47 | `isInIframe()` | `boolean` |
| 58 | `getSharedAudioContext()` | `AudioContext \| null` |
| 75 | `playNotificationChime(type: InAppToast['type'] = 'general')` | `void` |
| 120 | `initializeNotificationChannels()` | `Promise<void>` |
| 144 | `checkNotificationPermissions()` | `Promise<boolean>` |
| 158 | `requestNotificationPermissions()` | `Promise<boolean>` |
| 191 | `sendNotification(title: string, options: NotificationOptions = {})` | `Promise<void>` |
| 242 | `showWebNotification()` | `void` |
| 318 | `getRandomMotivation()` | `{ title: string; body: string; }` |
| 323 | `triggerMotivationNotification()` | `void` |
| 331 | `triggerTaskReminder(taskName: string, pendingCount?: number)` | `void` |
| 345 | `triggerStudyBlockNotification(subject: string, phase: 'start' \| 'midway' \| 'end')` | `void` |
| 364 | `triggerStreakProtectionAlert(streakDays: number, hoursStudied: number)` | `void` |

**I/O, listeners and route registration with first argument**

`121 Capacitor.isNativePlatform()` · `123 LocalNotifications.createChannel(ObjectLiteralExpression)` · `140 Capacitor.isNativePlatform()` · `141 initializeNotificationChannels()` · `145 Capacitor.isNativePlatform()` · `147 initializeNotificationChannels()` · `148 LocalNotifications.checkPermissions()` · `159 Capacitor.isNativePlatform()` · `161 initializeNotificationChannels()` · `162 LocalNotifications.requestPermissions()` · `172 Notification.requestPermission()` · `210 Capacitor.isNativePlatform()` · `212 initializeNotificationChannels()` · `213 LocalNotifications.checkPermissions()` · `216 LocalNotifications.requestPermissions()` · `222 LocalNotifications.schedule(ObjectLiteralExpression)` · `264 Notification.requestPermission().then(callback)` · `264 Notification.requestPermission()`

</details>

<details><summary>src/lib/offlineCoach.ts · web dependency</summary>

**Imports and re-exports**

`1 ./coach/engine`

| Line | Callable and input | Return |
|---|---|---|
| 8 | `getAICoachFeedback(metrics: { hours: number; sleep: number; screenTime: number; completedTasksCount?: number; plannedTasksCount?: number; completedTasks?: any[]; plannedTasks?: any[]; practiceSessions?: any[]; xpEarned: number; targetXp: number; level: number; streakDays: number; history?: any[]; syllabus?: any; accuracy?: number; loggedTasksToday?: any[]; })` | `Promise<string>` |
| 31 | `getDynamicInsight(metrics: { hoursToday?: number; streak?: number; questionsSolved?: number; target?: number; accuracy?: number; pendingTasksCount?: number; recentTaskTypes?: string; sleep?: number; screenTime?: number; history?: any[]; yesterdayStats?: { hours?: number; sleep?: number; screenTime?: number; completedTasksCount?: number; totalPlannedCount?: number; questions?: number; accuracy?: number; dateStr?: string; feedbackText?: string; xpEarned?: number; }; })` | `Promise<string>` |
| 59 | `getStaticDynamicInsight(metrics: { hoursToday?: number; streak?: number; questionsSolved?: number; target?: number; accuracy?: number; pendingTasksCount?: number; recentTaskTypes?: string; sleep?: number; screenTime?: number; history?: any[]; yesterdayStats?: { hours?: number; sleep?: number; screenTime?: number; completedTasksCount?: number; totalPlannedCount?: number; questions?: number; accuracy?: number; dateStr?: string; feedbackText?: string; xpEarned?: number; }; })` | `string` |
| 86 | `generateStaticFeedback(data: any)` | `string` |

</details>

<details><summary>src/lib/rivals.ts · outside the main web import tree</summary>

| Line | Callable and input | Return |
|---|---|---|
| 11 | `calculateRivalUserScore(xp: number)` | `number` |
| 19 | `calculatePeerGap(userScore: number, peerScore: number)` | `number` |

</details>

<details><summary>src/lib/server/aiMentorServer.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 @google/genai`

**Types and fields**

`3 AiChatMessagePayload (role, content)` · `8 DailyBriefingResponse (headline, racePosition, priorityDiagnosis, actionPlan, mindsetLock, fullBriefing, modelUsed)`

| Line | Callable and input | Return |
|---|---|---|
| 37 | `sanitizeApiKey(rawKey: unknown)` | `string` |
| 56 | `extractApiKey(bodyKey: unknown, headerKey: unknown)` | `string` |
| 60 | `isDefinitiveInvalidApiKeyError(err: any)` | `boolean` |
| 76 | `isTimeoutError(err: any)` | `boolean` |
| 93 | `shouldTryNextModel(err: any)` | `boolean` |
| 124 | `redactKeyFromMessage(msg: string, apiKey?: string)` | `string` |
| 132 | `classifyGeminiError(err: any, apiKey?: string)` | `{ status: number; code: string; message: string; details?: string }` |
| 210 | `createClient(apiKey: string, timeoutMs = 22000)` | `GoogleGenAI` |
| 222 | `createAbortSignal(timeoutMs: number)` | `AbortSignal \| undefined` |
| 233 | `buildFastThinkingConfig(model: string, mode: 'ping' \| 'standard' = 'standard')` | `Record<string, unknown> \| undefined` |
| 253 | `isAllowedGeminiModel(name: unknown)` | `boolean` |
| 272 | `sanitizePromptDelimiterTags(text: string)` | `string` |
| 279 | `buildModelOrder(defaults: readonly string[], preferredModel?: string)` | `string[]` |
| 292 | `discoverAvailableGeminiModels(apiKey: string)` | `Promise<string[]>` |
| 321 | `usable(name)` | `boolean` |
| 385 | `testGeminiConnection(apiKey: string)` | `Promise<{ ok: true; modelUsed: string }>` |
| 425 | `generateDailyAiBriefing(apiKey: string, studentContextText: string, focusPrompt?: string, preferredModel?: string)` | `Promise<DailyBriefingResponse>` |
| 559 | `generateMentorChatReply(apiKey: string, studentContextText: string, messages: AiChatMessagePayload[], preferredModel?: string)` | `Promise<{ reply: string; modelUsed: string }>` |

**I/O, listeners and route registration with first argument**

`294 fetch('https://generativelanguage.googleapis.com/v1beta/models')` · `401 ai.models.generateContent({ model, contents: 'Reply with exactly: READY', config: { abortSignal: createAbortSignal(8500), ...(thinkingConfig ? { thinkingConfig } : {}), }, })` · `488 ai.models.generateContent(ObjectLiteralExpression)` · `628 ai.models.generateContent(ObjectLiteralExpression)`

</details>

<details><summary>src/lib/server/authSecurity.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 node:crypto`

| Line | Callable and input | Return |
|---|---|---|
| 27 | `escapeHtml(input: string)` | `string` |
| 40 | `safeJsonForScript(value: unknown)` | `string` |
| 49 | `deriveCookieKey(secretMaterial: string)` | `Buffer` |
| 60 | `sealRefreshToken(refreshToken: string, secretMaterial: string)` | `string` |
| 79 | `openRefreshToken(cookieValue: string, secretMaterial: string)` | `string \| null` |
| 114 | `parseCookies(cookieHeader: string \| undefined)` | `Record<string, string>` |
| 132 | `isSecureCookieContext(protoHeader?: string, hostHeader?: string)` | `boolean` |
| 141 | `buildRefreshCookieHeader(sealedValue: string, isSecure: boolean)` | `string` |
| 149 | `buildClearRefreshCookieHeader(isSecure: boolean)` | `string` |
| 163 | `buildOAuthCallbackHtml(params: { authCode: string; authError: string; authState: string; callbackPath: string; })` | `string` |

</details>

<details><summary>src/lib/storePricing.ts · outside the main web import tree</summary>

| Line | Callable and input | Return |
|---|---|---|
| 9 | `getStoreItemCost(baseCost: number, uses: number)` | `number` |

</details>

<details><summary>src/lib/studyBlock.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ./studyBlock` · `3 ./backlog/engine`

**Test groups**

`5 "Study Block Realignment & Cross-Midnight 30-Day Robustness Suite"`

</details>

<details><summary>src/lib/studyBlock.ts · web dependency</summary>

**Imports and re-exports**

`9 ../context/AppContext` · `10 ./coach/student-model/profile` · `11 ./backlog/types` · `12 ./utils`

**Types and fields**

`14 StudyBlockWindow (start, end, startHour, endHour, startMinute, endMinute, totalDurationMinutes, isCrossDay)`

| Line | Callable and input | Return |
|---|---|---|
| 29 | `formatLocalISO(date: Date)` | `string` |
| 44 | `parseDateKeySafely(rawKey?: string \| null)` | `Date` |
| 68 | `repairDecimalMinuteISO(val: string)` | `string` |
| 80 | `coerceValidTimeString(val: any)` | `string \| undefined` |
| 110 | `sanitizeAndHealTodos(rawList: T[])` | `T[]` |
| 160 | `parseTimeHHMM(raw: string \| undefined, fallbackH: number, fallbackM: number)` | `{ h: number; m: number; formatted: string }` |
| 176 | `getActiveStudyBlock(scheduleProfile?: StudentScheduleProfile \| null, backlogPlan?: BacklogPlan \| null)` | `StudyBlockWindow` |
| 246 | `formatTime12h(timeStr?: string)` | `string` |
| 264 | `calculateNextAvailableStudySlot(targetDateStr: string, durationMinutes: number = 90, existingTasks: Todo[] = [], blockStartStr: string = "06:00", blockEndStr: string = "22:00")` | `{ startTime: string; endTime: string; dateScheduled: string }` |
| 378 | `realignTasksToStudyBlock(tasks: Todo[], studyBlockStart: string = "06:00", studyBlockEnd: string = "22:00")` | `Todo[]` |

**I/O, listeners and route registration with first argument**

`194 localStorage.getItem(getActiveScheduleProfileKey())` · `195 localStorage.getItem("LEVELUP_SCHEDULE_PROFILE")` · `202 localStorage.getItem(getActiveBacklogPlanKey())`

</details>

<details><summary>src/lib/sync/backupSchema.ts · web dependency</summary>

**Types and fields**

`139 BackupValidationResult (\| { valid: true; data: Record<string, any> } \| { valid: false; error: string })`

| Line | Callable and input | Return |
|---|---|---|
| 50 | `isSensitiveStorageKey(key: string)` | `boolean` |
| 73 | `stripSensitiveStorageKeys(dump: Record<string, unknown> \| null \| undefined)` | `Record<string, string>` |
| 91 | `hasPrototypePollutionKey(value: unknown, depth = 0)` | `boolean` |
| 108 | `clampFiniteNumber(val: unknown, min: number, max: number, fallback: number)` | `number` |
| 113 | `sanitizeTodoEntry(raw: unknown)` | `Record<string, any> \| null` |
| 146 | `validateAndSanitizeBackupPayload(raw: unknown)` | `BackupValidationResult` |

</details>

<details><summary>src/lib/sync/reconciliation.test.ts · verification</summary>

**Imports and re-exports**

`1 vitest` · `2 ./reconciliation`

**Test groups**

`9 "Local-First Data Safety & Reconciliation"`

</details>

<details><summary>src/lib/sync/reconciliation.ts · web dependency</summary>

**Imports and re-exports**

`1 @/context/AppContext` · `2 ./backupSchema`

**Types and fields**

`101 StudentClassOption ('10th' \| '11th' \| '12th' \| 'Dropper')` · `102 TargetExamOption ('JEE' \| 'NEET')` · `103 GoalMode ('preset' \| 'custom')` · `715 ReconcileResult (mergedState, needsCloudUpload, localWasNewer)`

| Line | Callable and input | Return |
|---|---|---|
| 4 | `finiteNum(val: unknown, fallback = 0)` | `number` |
| 7 | `canonicalizeForSyncDiff(state: any)` | `string` |
| 51 | `isEmptyValue(v: any)` | `boolean` |
| 57 | `isEmptySyllabus(v: any)` | `boolean` |
| 61 | `normalize(val: any, isRoot = false)` | `any` |
| 90 | `getTimestampMs(val: any)` | `number` |
| 105 | `hasMeaningfulUserData(state: any)` | `boolean` |
| 149 | `shouldRunOnboarding(state: any)` | `boolean` |
| 157 | `sanitizeTimeValue(val: any)` | `string \| undefined` |
| 186 | `sanitizeTodoTimestamps(t: Todo)` | `Todo` |
| 210 | `mergeTaskArrays(localTasks: Todo[] = [], cloudTasks: Todo[] = [], _localIsNewer: boolean = false)` | `Todo[]` |
| 350 | `mergeHistoryEntries(localHistory: PlayHistoryEntry[] = [], cloudHistory: PlayHistoryEntry[] = [])` | `PlayHistoryEntry[]` |
| 356 | `normalizeEntryDate(rawDate: any)` | `string` |
| 361 | `getKey(h: PlayHistoryEntry)` | `string` |
| 411 | `mergePracticeSessions(localSessions: PracticeSession[] = [], cloudSessions: PracticeSession[] = [])` | `PracticeSession[]` |
| 459 | `mergeSyllabusData(localSyllabus?: SyllabusData, cloudSyllabus?: SyllabusData, localIsNewer: boolean = false)` | `SyllabusData \| undefined` |
| 527 | `mergeHabits(localHabits: Habit[] = [], cloudHabits: Habit[] = [])` | `Habit[]` |
| 599 | `mergeMonthlyGoals(localGoals: MonthlyGoal[] = [], cloudGoals: MonthlyGoal[] = [])` | `MonthlyGoal[]` |
| 653 | `mergeLifeMetrics(localMetrics: LifeMetric[] = [], cloudMetrics: LifeMetric[] = [])` | `LifeMetric[]` |
| 659 | `getMetricKey(m: LifeMetric)` | `string` |
| 669 | `normalizeDateField(key: string, fallback: unknown)` | `string` |
| 721 | `reconcileState(localState: any, cloudState: any)` | `ReconcileResult` |
| 725 | `sanitizeBranchState(state: any)` | `any` |

</details>

<details><summary>src/lib/sync/syncTestRunner.ts · web dependency</summary>

**Imports and re-exports**

`1 ./reconciliation` · `2 @/context/AppContext`

**Types and fields**

`4 SyncTestResult (name, passed, detail)`

| Line | Callable and input | Return |
|---|---|---|
| 10 | `runSyncSimulations()` | `{ passed: boolean; results: SyncTestResult[] }` |
| 179 | `allPassed(r)` | `boolean` |

</details>

<details><summary>src/lib/taskContract.ts · web dependency</summary>

**Imports and re-exports**

`1 @/context/AppContext` · `2 @/lib/utils`

**Types and fields**

`4 TaskCompletionEvent (taskId, chapterName, subjectName, lectureNumber, taskType, questionsCompleted, xpAwarded, completedAt, idempotencyKey, source)` · `17 TaskCompletionResult (updatedTodos, updatedSyllabus, xpToGrant, isFirstCompletion)`

| Line | Callable and input | Return |
|---|---|---|
| 24 | `getAwardedLecturesSet(chap: any)` | `Set<number>` |
| 34 | `matchesExactLectureText(text: string \| undefined, lecNum: number)` | `boolean` |
| 45 | `processCanonicalTaskToggle(todos: Todo[], syllabus: SyllabusData, toggledId: string \| number, targetCompleted?: boolean, xpAwardedDefault: number = 50)` | `TaskCompletionResult` |
| 64 | `updatedTodos(todo)` | `Todo` |
| 113 | `chapIndex(c)` | `boolean` |
| 164 | `processSyllabusLectureToggle(todos: Todo[], syllabus: SyllabusData, subject: string, chapterName: string, lectureNumber: number, xpAwardAmount: number = 50)` | `{ updatedTodos: Todo[]; updatedSyllabus: SyllabusData; xpToGrant: number; }` |
| 179 | `chapIndex(c)` | `boolean` |
| 239 | `updatedTodos(todo)` | `Todo` |

</details>

<details><summary>src/lib/utils.ts · web dependency</summary>

**Imports and re-exports**

`1 clsx` · `2 tailwind-merge`

**Types and fields**

`100 RetryOptions (maxRetries, initialDelayMs, maxDelayMs, backoffFactor, shouldRetry)`

| Line | Callable and input | Return |
|---|---|---|
| 4 | `cn(...inputs: ClassValue[])` | `string` |
| 8 | `sanitizeXpGoal(totalXpGoal: number)` | `number` |
| 13 | `getXpForLevel(level: number, totalXpGoal: number = 800000)` | `number` |
| 24 | `getLevelFromXp(xp: number, totalXpGoal: number = 800000)` | `number` |
| 41 | `getLevelProgress(xp: number, level: number, totalXpGoal: number = 800000)` | `number` |
| 53 | `getRankInfo(level: number)` | `{ rank: string; title: string; color: string; bg: string; border: string; }` |
| 64 | `predictNextLecture(subject: string, chapter: string, todos: any[], history: any[], syllabus: any)` | `string` |
| 67 | `stat(c: any)` | `boolean` |
| 69 | `pendingLecTasks(t: any)` | `boolean` |
| 78 | `completedLecTasks(t: any)` | `boolean` |
| 108 | `withExponentialBackoff(fn: () => Promise<T>, options: RetryOptions = {})` | `Promise<T>` |
| 140 | `setCachedRolloverTime(time: string \| null)` | `void` |
| 145 | `getRolloverOffsetHours(customRolloverTime?: string \| number)` | `number` |
| 196 | `addCalendarDays(dateStr: string, days: number)` | `string` |
| 209 | `getLogicalDate(customRolloverTime?: string \| number)` | `Date` |
| 215 | `getLogicalYesterdayDate(customRolloverTime?: string \| number)` | `Date` |
| 222 | `getLocalDateString(d?: Date)` | `string` |
| 230 | `getTaskScheduledDate(task: { dateScheduled?: string; startTime?: string; id?: number \| string; })` | `string \| null` |
| 267 | `isCurrentDayTask(task: { id?: number \| string; completed?: boolean; dateScheduled?: string; startTime?: string; endTime?: string; isBacklogTask?: boolean; backlogDayIndex?: number; completedDate?: string; completedAt?: number; }, todayStr?: string)` | `boolean` |
| 332 | `filterTodayTasks(tasks: T[], todayStr: string = getLocalDateString())` | `T[]` |
| 349 | `getActiveStorageNamespace()` | `string` |
| 363 | `getActiveBacklogPlanKey()` | `string` |
| 367 | `getActiveScheduleProfileKey()` | `string` |
| 371 | `getActiveExtendedSettingsKey()` | `string` |
| 375 | `getActiveAppStartDateKey()` | `string` |
| 379 | `getActiveTourCompletedKey(uid?: string \| null)` | `string` |

**I/O, listeners and route registration with first argument**

`160 localStorage.getItem(getActiveExtendedSettingsKey())` · `161 localStorage.getItem("app_settings_extended")` · `353 localStorage.getItem("levelup_active_uid")` · `354 localStorage.getItem("levelup_active_namespace")`

</details>

<details><summary>src/main.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom/client` · `3 @capacitor/core` · `4 @capacitor/preferences` · `5 virtual:pwa-register` · `6 ./App.tsx` · `7 ./index.css` · `8 ./lib/sync/backupSchema`

| Line | Callable and input | Return |
|---|---|---|
| 50 | `onNeedRefresh()` | `void` |
| 53 | `onOfflineReady()` | `void` |
| 62 | `initStorage()` | `Promise<void>` |
| 104 | `renderApp()` | `void` |

**Rendered uppercase tags**

`106 StrictMode` · `107 App`

**Environment reads**

`46 import.meta.env.PROD`

**I/O, listeners and route registration with first argument**

`11 Capacitor.isNativePlatform()` · `26 window.opener.postMessage(payload)` · `32 bc.postMessage(payload)` · `46 Capacitor.isNativePlatform()` · `48 registerSW({ immediate: true, onNeedRefresh() { console.log('LevelUp PWA update available'); }, onOfflineReady() { console.log('LevelUp PWA cached for complete offline support'); }, })` · `63 Capacitor.isNativePlatform()` · `65 Preferences.keys()` · `69 Preferences.get({ key })` · `71 localStorage.setItem(key)` · `83 Preferences.set({ key, value })` · `90 Preferences.remove({ key })` · `96 Preferences.clear()` · `112 Capacitor.isNativePlatform()`

</details>

<details><summary>src/pages/Analytics.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 ../components/ui/card` · `5 ../components/ui/button` · `6 ../components/TiltWrapper` · `7 recharts` · `8 lucide-react` · `9 ../context/AppContext` · `10 ../components/TourGuide` · `11 ../lib/utils` · `12 ../components/coach/AnalyticsCoachSection` · `13 ../components/ui/contribution-skyline`

| Line | Callable and input | Return |
|---|---|---|
| 25 | `Analytics()` | `React.JSX.Element` |
| 55 | `availableSubjects()` | `("Physics" \| "Chemistry" \| "Biology")[] \| ("Physics" \| "Chemistry" \| "Mathematics")[]` |
| 60 | `{ totalChapters, completedChapters, activeBacklogs, consistencyYield }()` | `{ totalChapters: number; completedChapters: number; activeBacklogs: number; consistencyYield: number; }` |
| 86 | `todayTodos(t)` | `boolean` |
| 103 | `skylineData()` | `{ date: string; count: number; }[]` |
| 121 | `historyByDateKey()` | `Map<string, { hoursStudied: number; xpEarned: number; isMissed: boolean; missedReason?: string; }>` |
| 162 | `xpTrendData()` | `any[]` |
| 180 | `heatmapData()` | `any[]` |
| 209 | `trackerData()` | `any[]` |
| 228 | `{ currentWeekXP, lastWeekXP, currentWeekHours, lastWeekHours }()` | `{ currentWeekXP: number; lastWeekXP: number; currentWeekHours: number; lastWeekHours: number; }` |
| 240 | `filteredPracticeSessions()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").PracticeSession[]` |
| 246 | `chapterTrends()` | `{ name: string; accuracy: number; subject: string; totalAtt: number; speed: number; }[]` |
| 273 | `performanceData()` | `{ day: string; accuracy: number; speedScore: number; questions: number; }[]` |
| 314 | `mistakeData()` | `{ name: string; value: number; color: string; }[]` |
| 335 | `groupedRecentLogs()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").PracticeSession[][]` |
| 346 | `handleLogSession(e: React.FormEvent)` | `void` |
| 377 | `toggleMistake(m: string)` | `void` |
| 382 | `generateInsights()` | `{ dominantMistake: string; mistakeInsight: string; speedAlert: string; speedInsight: string; adaptiveAction: string; consistencyAlert: string; consistencyInsight: string; }` |
| 413 | `totalM(a, b)` | `number` |
| 416 | `badChaps(p)` | `string` |
| 439 | `weakChaps(c)` | `boolean` |
| 440 | `strongChaps(c)` | `boolean` |
| 808 | `totalAtt(sum, ps)` | `number` |
| 809 | `totalCorr(sum, ps)` | `number` |
| 810 | `totalTime(sum, ps)` | `number` |

**State and refs**

`32 [subject, setSubject] useState` · `33 [selectedChapters, setSelectedChapters] useState` · `34 [attempted, setAttempted] useState` · `35 [correct, setCorrect] useState` · `36 [timeSpent, setTimeSpent] useState` · `37 [selectedMistakes, setSelectedMistakes] useState` · `38 [isChapterModalOpen, setIsChapterModalOpen] useState` · `51 [activeTab, setActiveTab] useState` · `52 [chartSubject, setChartSubject] useState` · `53 [chapterSearch, setChapterSearch] useState`

**Effect lines**

`41`

**Rendered uppercase tags**

`464 Activity` · `470 TiltWrapper` · `471 Card` · `472 CardContent` · `475 ResponsiveContainer` · `476 LineChart` · `477 Tooltip` · `478 Line` · `485 TiltWrapper` · `486 Card` · `487 CardContent` · `488 Target` · `494 TiltWrapper` · `495 Card` · `496 CardContent` · `497 Zap` · `503 TiltWrapper` · `504 Card` · `505 CardContent` · `506 TrendingUp` · `512 TiltWrapper` · `513 Card` · `514 CardContent` · `515 BookOpen` · `521 TiltWrapper` · `522 Card` · `523 CardContent` · `524 AlertCircle` · `533 AnalyticsCoachSection` · `554 AnimatePresence` · `558 Card` · `559 CardHeader` · `560 CardTitle` · `561 Plus` · `564 CardDescription` · `566 CardContent` · `586 Button` · `639 Button` · `646 Card` · `647 CardHeader` · `648 CardTitle` · `650 Brain` · `655 CardContent` · `659 AlertCircle` · `669 Target` · `678 Clock` · `687 TrendingUp` · `701 TrendingUp` · `721 Card` · `722 CardHeader` · `723 CardTitle` · `725 CardContent` · `727 ResponsiveContainer` · `728 LineChart` · `729 CartesianGrid` · `730 XAxis` · `731 YAxis` · `732 YAxis` · `733 Tooltip` · `734 Legend` · `735 Line` · `736 Line` · `746 Card` · `747 CardHeader` · `748 CardTitle` · `750 CardContent` · `752 ResponsiveContainer` · `753 PieChart` · `754 Pie` · `756 Cell` · `759 Tooltip` · `760 Legend` · `769 Card` · `770 CardHeader` · `771 CardTitle` · `773 CardContent` · `775 ResponsiveContainer` · `776 BarChart` · `777 CartesianGrid` · `778 XAxis` · `779 YAxis` · `781 Tooltip` · `782 Legend` · `783 Bar` · `784 Bar` · `797 Card` · `798 CardHeader` · `799 CardTitle` · `800 Clock` · `804 CardContent` · `850 TourStep` · `857 Card` · `859 CardHeader` · `860 CardTitle` · `861 Activity` · `864 CardDescription` · `866 CardContent` · `896 Activity` · `900 ResponsiveContainer` · `901 BarChart` · `902 CartesianGrid` · `903 XAxis` · `904 YAxis` · `905 YAxis` · `906 Tooltip` · `907 Legend` · `908 Bar` · `909 Line` · `921 TrendingUp` · `965 ContributionSkyline` · `973 Activity` · `984 AnimatePresence` · `1002 BookOpen` · `1006 X` · `1038 Button`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 540 | `button ` | `{() => setActiveTab(tab.id as any)}` | — |
| 567 | `form ` | `{handleLogSession}` | — |
| 571 | `select {subject}` | `{(e) => { setSubject(e.target.value as keyof SyllabusData); setSelectedChapters([]); }}` | — |
| 586 | `Button "button"` | `{() => setIsChapterModalOpen(true)}` | — |
| 595 | `input "e.g. 30"` | `{(e) => setAttempted(e.target.value)}` | — |
| 603 | `input "e.g. 24"` | `{(e) => setCorrect(e.target.value)}` | — |
| 611 | `input "45"` | `{(e) => setTimeSpent(e.target.value)}` | — |
| 623 | `button "button"` | `{() => toggleMistake(m)}` | — |
| 706 | `button ` | `{() => setChartSubject(sub as any)}` | — |
| 986 | `motion.div ` | `{() => setIsChapterModalOpen(false)}` | — |
| 993 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 1005 | `button ` | `{() => setIsChapterModalOpen(false)}` | — |
| 1010 | `input "Search chapter..."` | `{(e) => setChapterSearch(e.target.value)}` | — |
| 1025 | `div ` | `setSelectedChapters` | — |
| 1038 | `Button Done` | `{() => setIsChapterModalOpen(false)}` | — |

</details>

<details><summary>src/pages/BacklogHQ.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 lucide-react` · `34 @/lib/backlog/exportPdf` · `35 @/context/AppContext` · `36 @/components/backlog/BacklogWizard` · `37 @/components/backlog/BacklogSimulator` · `38 @/components/backlog/BacklogMissedModal` · `39 @/components/backlog/ChapterLectureModal` · `40 @/components/backlog/BacklogProgressJourney` · `41 @/components/coach/SpacedMemoryWidget` · `42 @/lib/backlog/types` · `49 @/lib/backlog/engine` · `55 @/lib/backlog/syncRoadmap` · `61 @/lib/backlog/signature` · `62 @/lib/utils` · `63 @/lib/calendar` · `70 @/lib/firebase`

| Line | Callable and input | Return |
|---|---|---|
| 80 | `BacklogHQ()` | `React.JSX.Element` |
| 100 | `todayStr()` | `string` |
| 102 | `handleExportPdf()` | `void` |
| 116 | `showSyncStatus(msg: string, tone: 'info' \| 'success' \| 'warning' \| 'error' = 'info', durationMs: number = 6500)` | `void` |
| 141 | `handleApplyAllToCalendar()` | `Promise<void>` |
| 160 | `hasChapters(s)` | `boolean` |
| 195 | `mergedPending(pt)` | `boolean` |
| 271 | `idx(item)` | `boolean` |
| 290 | `unsynced(t)` | `boolean` |
| 293 | `tryCreateTaskEvent(t: (typeof unsynced)[number])` | `Promise<boolean>` |
| 307 | `idx(ct)` | `boolean` |
| 394 | `toggleChapterExpand(id: string)` | `void` |
| 401 | `handleToggleExpandAllChapters(expand: boolean)` | `void` |
| 416 | `handleQuickCreatePlan(preset: '60day' \| '90day' \| 'custom', customDeadlineDate?: string)` | `void` |
| 491 | `tasksToClear(t)` | `boolean` |
| 495 | `calendarEventIdsToDelete(t)` | `string` |
| 505 | `preserved(t)` | `boolean` |
| 506 | `existingTombstones(t)` | `boolean` |
| 507 | `newTombstones(t)` | `{ isDeleted: boolean; deletedAt: number; updatedAt: number; id: number \| string; text: string; completed: boolean; xpReward: number; type: string; priority?: "Low" \| "Medium" \| "High"; subject?: string; chapter?: string; lectureNumber?: number; lectureHours?: number; homeworkDone?: boolean; dppDone?: boolean; calendarSynced?: boolean; calendarEventId?: string; calendarTaskId?: string; startTime?: string; endTime?: string; durationMinutes?: number; backlogPlanId?: string; backlogChapterId?: string; backlogDayIndex?: number; backlogTaskType?: "lecture" \| "practice" \| "revision" \| "test"; backlogTaskSubtype?: string; isBacklogTask?: boolean; dateScheduled?: string; completedDate?: string; completedAt?: number; xpAwarded?: boolean; }` |
| 532 | `todaysBacklogTasks()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 543 | `missedTasks()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 556 | `planStats()` | `{ totalTasks: number; completedCount: number; completedLecs: number; completedHours: number; progressPct: number; variance: number; paceLabel: string; paceTone: string; }` |
| 559 | `allBacklogTasks(t)` | `boolean` |
| 561 | `completedTasks(t)` | `boolean` |
| 568 | `expectedTasks(t)` | `boolean` |
| 600 | `handleToggleTask(task: typeof todos[0])` | `void` |
| 611 | `handleDeletePlan()` | `void` |
| 617 | `oldCalendarEventIds(t)` | `string` |
| 625 | `updatedTodos(t)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo` |
| 628 | `updatedPending(t)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo` |
| 641 | `handleOpenAddChapter(subjectName: string, subjectColor: string)` | `void` |
| 649 | `handleOpenEditChapter(chap: BacklogChapterInput, subjectColor: string)` | `void` |
| 657 | `handleSaveChapterToPlan(chapterInput: BacklogChapterInput)` | `void` |
| 660 | `updatedSubjects(s)` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/lib/backlog/types").BacklogSubject` |
| 663 | `exists(c)` | `boolean` |
| 714 | `gcalToDelete(t)` | `string` |
| 726 | `getHealthBadge(status: FeasibilityStatus)` | `React.JSX.Element` |
| 1410 | `totalSubjectLecs(acc, c)` | `number` |
| 1579 | `dayTasks(t)` | `boolean` |
| 1648 | `matchingTodo(todo)` | `boolean` |

**State and refs**

`95 todosRef useRef` · `97 pendingTasksRef useRef` · `108 [showWizard, setShowWizard] useState` · `109 [showSimulator, setShowSimulator] useState` · `110 [showMissedModal, setShowMissedModal] useState` · `111 [isSyncingCalendar, setIsSyncingCalendar] useState` · `112 [syncMessage, setSyncMessage] useState` · `113 [syncMessageTone, setSyncMessageTone] useState` · `114 syncToastTimerRef useRef` · `379 [activeTab, setActiveTab] useState` · `382 [isChapterModalOpen, setIsChapterModalOpen] useState` · `383 [modalSubjectName, setModalSubjectName] useState` · `384 [modalSubjectColor, setModalSubjectColor] useState` · `385 [editingChapter, setEditingChapter] useState` · `388 [activeDayFilter, setActiveDayFilter] useState` · `391 [curriculumSubjectFilter, setCurriculumSubjectFilter] useState` · `392 [expandedChapterIds, setExpandedChapterIds] useState` · `412 [customTargetDate, setCustomTargetDate] useState`

**Effect lines**

`135`

**Rendered uppercase tags**

`767 Target` · `805 Download` · `814 Download` · `824 Calendar` · `832 Sliders` · `840 Edit3` · `849 Trash2` · `869 AlertTriangle` · `871 Check` · `886 AlertTriangle` · `910 BacklogWizard` · `994 Zap` · `1008 ArrowRight` · `1024 Sparkles` · `1038 ArrowRight` · `1057 Calendar` · `1077 ArrowRight` · `1093 Sliders` · `1107 ChevronRight` · `1113 SpacedMemoryWidget` · `1126 BookOpen` · `1148 Clock` · `1164 Calendar` · `1180 Zap` · `1239 Icon` · `1249 BacklogProgressJourney` · `1255 SpacedMemoryWidget` · `1261 SpacedMemoryWidget` · `1315 CheckCircle2` · `1343 SpacedMemoryWidget` · `1355 BookOpen` · `1435 Plus` · `1489 Edit3` · `1494 ChevronUp` · `1496 ChevronDown` · `1537 Calendar` · `1552 Download` · `1674 CheckCircle2` · `1718 ChapterLectureModal` · `1737 BacklogSimulator` · `1741 BacklogMissedModal`

**I/O, listeners and route registration with first argument**

`525 localStorage.setItem(getActiveBacklogPlanKey())` · `634 localStorage.removeItem(getActiveBacklogPlanKey())` · `692 localStorage.setItem(getActiveBacklogPlanKey())`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 799 | `button "Export complete day-wise roadmap with checkboxes as a printable PDF"` | `{handleExportPdf}` | — |
| 808 | `button "Export complete 100% data snapshot (Tracker 360, day-wise tasks, syllabus masteries, study profile & sleep hours) for cloning onto another device"` | `{exportLocalBackup}` | — |
| 817 | `button "Sync entire app schedule, Today's Mission, pending tasks, and Google Calendar strictly to this roadmap"` | `{handleApplyAllToCalendar}` | `{isSyncingCalendar}` |
| 827 | `button "button"` | `{() => setShowSimulator(true)}` | — |
| 835 | `button "button"` | `{() => setShowWizard(true)}` | — |
| 843 | `button "Reset and clear active backlog plan"` | `{handleDeletePlan}` | — |
| 898 | `button Resolve Missed Work` | `{() => setShowMissedModal(true)}` | — |
| 1002 | `button "button"` | `{() => handleQuickCreatePlan('60day')}` | — |
| 1032 | `button "button"` | `{() => handleQuickCreatePlan('90day')}` | — |
| 1061 | `input {customTargetDate}` | `{(e) => setCustomTargetDate(e.target.value)}` | — |
| 1071 | `button "button"` | `{() => handleQuickCreatePlan('custom')}` | — |
| 1101 | `button "button"` | `{() => setShowWizard(true)}` | — |
| 1229 | `button "button"` | `{() => setActiveTab(tab.id as any)}` | — |
| 1298 | `div ` | `{() => handleToggleTask(task)}` | — |
| 1364 | `button Expand All` | `{() => handleToggleExpandAllChapters(true)}` | — |
| 1371 | `button Collapse All` | `{() => handleToggleExpandAllChapters(false)}` | — |
| 1389 | `button "button"` | `{() => setCurriculumSubjectFilter(f.id as any)}` | — |
| 1430 | `button "button"` | `{() => handleOpenAddChapter(sub.name, sub.color)}` | — |
| 1460 | `div ` | `{() => toggleChapterExpand(chap.id)}` | — |
| 1480 | `button "Edit selected lectures and practice count"` | `{(e) => { e.stopPropagation(); handleOpenEditChapter(chap, sub.color); }}` | — |
| 1546 | `button "Generate and download complete printable day-wise checklist PDF"` | `{handleExportPdf}` | — |
| 1559 | `button "button"` | `{() => setActiveDayFilter(f)}` | — |
| 1661 | `div "Click to toggle completed"` | `{() => { if (matchingTodo) handleToggleTask(matchingTodo); }}` | — |

</details>

<details><summary>src/pages/Dashboard.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 @/components/StudyCalendar` · `4 react-dom` · `5 motion/react` · `6 @/components/ui/card` · `7 @/components/ui/button` · `8 @/components/TiltWrapper` · `9 lucide-react` · `45 @/context/AppContext` · `46 @/components/TimeBar` · `47 @/components/JeeSessionLogger` · `48 @/lib/utils` · `49 @/components/DeepFocusOverlay` · `50 @/lib/studyBlock` · `51 @/components/ImmersiveTimer` · `52 @/components/AnimatedNumber` · `53 @/lib/utils` · `54 @/lib/goalPresets` · `55 @/lib/calendar` · `64 @/lib/firebase` · `69 @/lib/gemini` · `70 @/hooks/useAiMentor` · `71 @/components/TourGuide` · `72 @/components/LiveDayOverlay` · `73 @/components/coach/WeeklyReview` · `74 @/components/coach/ScheduleProfileEditor` · `75 @/components/coach/OnboardingIntake` · `76 @/lib/haptics` · `77 @/hooks/useHaptic` · `78 canvas-confetti` · `79 @dnd-kit/core` · `88 @dnd-kit/sortable` · `94 @/components/SortableTodoItem`

| Line | Callable and input | Return |
|---|---|---|
| 96 | `SessionActiveButton({ sessionStartTime, onStop, }: { sessionStartTime: number; onStop: () => void; })` | `React.JSX.Element` |
| 106 | `interval()` | `void` |
| 112 | `formatTime(seconds: number)` | `string` |
| 146 | `UncontrolledInput({ placeholder, type = "text", autoFocus = false, onSubmit, buttonText, className, }: any)` | `React.JSX.Element` |
| 185 | `getGlowClass(color?: string)` | `"" \| "icon-glow-amber" \| "icon-glow-cyan" \| "icon-glow-purple" \| "icon-glow-blue" \| "icon-glow-rose" \| "icon-glow-emerald"` |
| 197 | `CalendarCheckbox({ checked, onChange, }: { checked: boolean; onChange: (c: boolean) => void; })` | `React.JSX.Element` |
| 225 | `Dashboard()` | `React.JSX.Element` |
| 286 | `timer()` | `void` |
| 311 | `handleDragEnd(event: DragEndEvent)` | `void` |
| 316 | `oldIndex(item)` | `boolean` |
| 317 | `newIndex(item)` | `boolean` |
| 337 | `showToast(msg: string, type: "success" \| "error" = "error")` | `void` |
| 364 | `todayStr()` | `string` |
| 366 | `todayPendingTodosCount()` | `number` |
| 372 | `allBacklogTasks()` | `any[]` |
| 397 | `filteredDashboardBacklogs()` | `any[]` |
| 415 | `recentTaskTypesStr()` | `string` |
| 424 | `completedTodosCount()` | `number` |
| 429 | `yesterdayObj()` | `Date` |
| 435 | `yesterdayDateKey()` | `string` |
| 436 | `yesterdayDateStr()` | `string` |
| 438 | `yesterdayEntry()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").PlayHistoryEntry` |
| 441 | `match(h)` | `boolean` |
| 444 | `past(h)` | `boolean` |
| 451 | `yesterdayMetric()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").LifeMetric` |
| 459 | `yesterdaySleep()` | `number` |
| 467 | `past(h)` | `boolean` |
| 474 | `valid(m)` | `boolean` |
| 480 | `yesterdayScreen()` | `number` |
| 488 | `past(h)` | `boolean` |
| 495 | `valid(m)` | `boolean` |
| 501 | `yesterdayHours()` | `number` |
| 506 | `past(h)` | `boolean` |
| 515 | `yesterdayPracticeSessions()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").PracticeSession[]` |
| 522 | `yesterdayQuestionsAttempted()` | `number` |
| 526 | `yesterdayAccuracy()` | `number` |
| 528 | `correct(acc, s)` | `number` |
| 532 | `yesterdayStatsPayload()` | `{ hours: number; sleep: number; screenTime: number; questions: number; accuracy: number; completedTasksCount: number; totalPlannedCount: number; dateStr: string; feedbackText: string; xpEarned: number; }` |
| 563 | `fetchInsight()` | `Promise<void>` |
| 635 | `getContinueTarget()` | `{ subject: string; chapter: string; }` |
| 643 | `sortedTodos(a, b)` | `number` |
| 645 | `lastTodoWithChapter(t)` | `string` |
| 662 | `sortedHistory(a, b)` | `number` |
| 668 | `lastCompleted(t)` | `string` |
| 750 | `handleStartFocusTask(e: any)` | `void` |
| 771 | `handlePomodoroShortcut()` | `void` |
| 778 | `handleNewTaskShortcut()` | `void` |
| 783 | `tryScroll(attempts = 0)` | `void` |
| 816 | `handleOpenCalendarShortcut()` | `void` |
| 831 | `handleStartStudyClick()` | `void` |
| 839 | `handleStartImmersiveTimer()` | `void` |
| 868 | `handleImmersiveComplete(elapsedSeconds: number, taskId: number \| null, breaches: number)` | `void` |
| 895 | `t(t)` | `boolean` |
| 902 | `handleImmersiveExitEarly(elapsedSeconds: number, breaches: number)` | `void` |
| 927 | `handleStopSession()` | `void` |
| 944 | `handleConfirmLogSession()` | `void` |
| 969 | `formatTime(seconds: number)` | `string` |
| 977 | `resetTaskAdder()` | `void` |
| 989 | `handleAddTask(xpReward: number, taskName: string, type: string, overrideLectureNumber?: string, addToCalendar: boolean = true, durationInput?: number)` | `Promise<void>` |
| 1093 | `isDuplicate(t)` | `boolean` |
| 1155 | `updated(t)` | `Todo \| { calendarSynced: boolean; calendarEventId: string; calendarTaskId: any; startTime: string; endTime: string; id: number \| string; text: string; completed: boolean; xpReward: number; type: string; priority?: "Low" \| "Medium" \| "High"; subject?: string; chapter?: string; lectureNumber?: number; lectureHours?: number; homeworkDone?: boolean; dppDone?: boolean; durationMinutes?: number; isDeleted?: boolean; deletedAt?: number; backlogPlanId?: string; backlogChapterId?: string; backlogDayIndex?: number; backlogTaskType?: "lecture" \| "practice" \| "revision" \| "test"; backlogTaskSubtype?: string; isBacklogTask?: boolean; dateScheduled?: string; completedDate?: string; completedAt?: number; xpAwarded?: boolean; updatedAt?: number; }` |
| 1191 | `handleStartBacklog(task: any)` | `Promise<void>` |
| 1255 | `updated(t)` | `Todo \| { calendarSynced: boolean; calendarEventId: any; calendarTaskId: any; startTime: string; endTime: string; dateScheduled: any; id: number \| string; text: string; completed: boolean; xpReward: number; type: string; priority?: "Low" \| "Medium" \| "High"; subject?: string; chapter?: string; lectureNumber?: number; lectureHours?: number; homeworkDone?: boolean; dppDone?: boolean; durationMinutes?: number; isDeleted?: boolean; deletedAt?: number; backlogPlanId?: string; backlogChapterId?: string; backlogDayIndex?: number; backlogTaskType?: "lecture" \| "practice" \| "revision" \| "test"; backlogTaskSubtype?: string; isBacklogTask?: boolean; completedDate?: string; completedAt?: number; xpAwarded?: boolean; updatedAt?: number; }` |
| 1289 | `toggleTodo(id: number \| string)` | `void` |
| 1290 | `task(t)` | `boolean` |
| 1346 | `deleteTodo(id: number \| string)` | `void` |
| 1347 | `todoToDelete(t)` | `boolean` |
| 1380 | `handleSetDate(e: React.FormEvent)` | `void` |
| 1392 | `handleSkipSetup()` | `void` |
| 1447 | `{ todayTodos, allTodos }()` | `{ todayTodos: any[]; allTodos: any[]; }` |
| 1448 | `sourceTodos(t)` | `boolean` |
| 1453 | `todayList(t)` | `boolean` |
| 1457 | `displayedTodos()` | `any[]` |

**State and refs**

`103 [elapsedTime, setElapsedTime] useState` · `154 [val, setVal] useState` · `226 [pulseStreak, setPulseStreak] useState` · `280 studyPlanRef useRef` · `307 todosRef useRef` · `332 [tempDate, setTempDate] useState` · `333 [toastMessage, setToastMessage] useState` · `334 [toastType, setToastType] useState` · `336 toastTimerRef useRef` · `345 [isSessionActive, setIsSessionActive] useState` · `346 [sessionStartTime, setSessionStartTime] useState` · `348 [showLogSessionModal, setShowLogSessionModal] useState` · `349 [logSessionDeepFocus, setLogSessionDeepFocus] useState` · `350 [logSessionHours, setLogSessionHours] useState` · `351 [logSessionMins, setLogSessionMins] useState` · `352 [maxSessionDuration, setMaxSessionDuration] useState` · `353 [sortByPriority, setSortByPriority] useState` · `354 [currentProTip, setCurrentProTip] useState` · `358 [dynamicInsight, setDynamicInsight] useState` · `359 [showLiveDay, setShowLiveDay] useState` · `360 [showWeeklyReview, setShowWeeklyReview] useState` · `361 [showScheduleEditor, setShowScheduleEditor] useState` · `362 [showIntakeModal, setShowIntakeModal] useState` · `395 [backlogFilter, setBacklogFilter] useState` · `628 [isAddingTask, setIsAddingTask] useState` · `629 [showCalendar, setShowCalendar] useState` · `630 [taskStep, setTaskStep] useState` · `631 [selectedSubject, setSelectedSubject] useState` · `632 [selectedChapter, setSelectedChapter] useState` · `695 [customTaskName, setCustomTaskName] useState` · `696 [lectureNumberInput, setLectureNumberInput] useState` · `697 [hasEditedLecture, setHasEditedLecture] useState` · `698 [taskPriority, setTaskPriority] useState` · `701 [addToCalendarOption, setAddToCalendarOption] useState` · `703 [customDuration, setCustomDuration] useState` · `705 [showConfigTimer, setShowConfigTimer] useState` · `708 [timerMode, setTimerMode] useState` · `711 [customMins, setCustomMins] useState` · `712 [timerTaskId, setTimerTaskId] useState` · `713 [isStrictMode, setIsStrictMode] useState` · `715 [isImmersiveTimerActive, setIsImmersiveTimerActive] useState` · `716 [immersiveInitialSeconds, setImmersiveInitialSeconds] useState` · `731 [pendingSessionLog, setPendingSessionLog] useState` · `739 [completingTask, setCompletingTask] useState` · `740 [lectureNotes, setLectureNotes] useState` · `741 [lectureQuestions, setLectureQuestions] useState` · `742 [lectureHomework, setLectureHomework] useState` · `744 [practiceQuestions, setPracticeQuestions] useState` · `745 [practiceCorrect, setPracticeCorrect] useState` · `1445 [studyPlanFilter, setStudyPlanFilter] useState`

**Effect lines**

`105` · `282` · `561` · `605` · `718` · `749` · `770`

**Rendered uppercase tags**

`128 Button` · `138 Square` · `172 Button` · `211 CheckSquare` · `215 Calendar` · `1479 AnimatePresence` · `1481 LiveDayOverlay` · `1484 WeeklyReview` · `1488 ScheduleProfileEditor` · `1492 OnboardingIntake` · `1496 AnimatePresence` · `1518 CheckCircle2` · `1520 AlertTriangle` · `1555 AnimatePresence` · `1594 Button` · `1602 Button` · `1620 AnimatePresence` · `1622 DeepFocusOverlay` · `1630 AnimatePresence` · `1632 ImmersiveTimer` · `1649 AnimatePresence` · `1756 Button` · `1764 Button` · `1781 AnimatePresence` · `1812 Timer` · `1886 Target` · `1904 Shield` · `1936 Target` · `1959 AnimatePresence` · `1988 ShieldAlert` · `2005 Maximize` · `2024 EyeOff` · `2043 LockIcon` · `2062 MousePointerClick` · `2086 Shield` · `2121 AnimatePresence` · `2137 Flame` · `2203 Shield` · `2219 Zap` · `2226 SessionActiveButton` · `2232 Button` · `2242 Play` · `2262 TourStep` · `2269 TimeBar` · `2280 Card` · `2285 BrainCircuit` · `2314 RefreshCw` · `2331 MessageSquare` · `2362 Zap` · `2384 TourStep` · `2392 TiltWrapper` · `2393 Card` · `2396 CardHeader` · `2403 Target` · `2405 CardTitle` · `2418 Shield` · `2452 CardContent` · `2525 Trophy` · `2540 AnimatedNumber` · `2552 Zap` · `2560 AnimatedNumber` · `2580 AnimatedNumber` · `2614 TiltWrapper` · `2615 Card` · `2617 CardContent` · `2624 Flame` · `2647 TiltWrapper` · `2648 Card` · `2660 Flame` · `2674 Zap` · `2688 Trophy` · `2692 CardContent` · `2699 Flame` · `2737 TiltWrapper` · `2738 Card` · `2745 CardHeader` · `2746 CardTitle` · `2751 Target` · `2756 CardContent` · `2763 Target` · `2768 Button` · `2810 AnimatedNumber` · `2821 AnimatedNumber` · `2836 JeeSessionLogger` · `2855 Zap` · `2953 TourStep` · `2975 CheckSquare` · `3027 Button` · `3035 Button` · `3041 Calendar` · `3046 Card` · `3051 CardContent` · `3085 Button` · `3108 Button` · `3129 Button` · `3138 Plus` · `3140 Button` · `3155 Button` · `3171 Button` · `3202 Button` · `3212 Button` · `3221 Play` · `3225 Button` · `3243 CheckSquare` · `3247 Button` · `3265 CheckSquare` · `3269 Button` · `3287 CheckSquare` · `3291 Button` · `3309 RefreshCw` · `3313 Button` · `3331 Target` · `3335 Button` · `3344 Plus` · `3349 Button` · `3364 Button` · `3402 Button` · `3410 CalendarCheckbox` · `3436 Button` · `3498 Button` · `3506 CalendarCheckbox` · `3532 Button` · `3570 Button` · `3578 CalendarCheckbox` · `3612 MousePointerClick` · `3618 Button` · `3634 Plus` · `3678 AnimatePresence` · `3704 DndContext` · `3709 SortableContext` · `3715 SortableTodoItem` · `3756 AlertTriangle` · `3782 Card` · `3783 CardContent` · `3785 AnimatePresence` · `3810 AlertTriangle` · `3835 Button` · `3844 RefreshCw` · `3857 AnimatePresence` · `3872 Shield` · `3930 Button` · `3944 AnimatePresence` · `3946 StudyCalendar`

**I/O, listeners and route registration with first argument**

`720 localStorage.setItem("focusModeActive")` · `722 localStorage.removeItem("focusModeActive")` · `726 localStorage.removeItem("focusModeActive")` · `766 window.addEventListener("start-focus-task")` · `767 window.removeEventListener("start-focus-task")` · `820 window.addEventListener("shortcut:pomodoro")` · `821 window.addEventListener("shortcut:new-task")` · `822 window.addEventListener("shortcut:open-calendar")` · `825 window.removeEventListener("shortcut:pomodoro")` · `826 window.removeEventListener("shortcut:new-task")` · `827 window.removeEventListener("shortcut:open-calendar")` · `833 window.open("https://pw.live")` · `846 localStorage.getItem(getActiveExtendedSettingsKey())` · `847 localStorage.getItem("app_settings_extended")` · `2320 window.dispatchEvent(NewExpression)`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 128 | `Button END` | `{onStop}` | — |
| 157 | `input {placeholder}` | `{(e) => setVal(e.target.value)}` | — |
| 172 | `Button ` | `{() => { if ((val \|\| "").trim()) onSubmit((val \|\| "").trim()); }}` | — |
| 204 | `div ` | `{() => onChange(!checked)}` | — |
| 1544 | `button ×` | `{() => setToastMessage("")}` | — |
| 1576 | `form ` | `{handleSetDate}` | — |
| 1584 | `input {tempDate}` | `{(e) => setTempDate(e.target.value)}` | — |
| 1594 | `Button SKIP` | `{handleSkipSetup}` | — |
| 1692 | `input {logSessionHours}` | `setLogSessionHours, parseInt` | — |
| 1716 | `input {logSessionMins}` | `parseInt, setLogSessionMins` | — |
| 1756 | `Button CANCEL` | `{() => setShowLogSessionModal(false)}` | — |
| 1764 | `Button CLAIM XP` | `{handleConfirmLogSession}` | — |
| 1798 | `button ✕` | `{() => setShowConfigTimer(false)}` | — |
| 1825 | `button POMODORO` | `{() => setTimerMode("pomodoro")}` | — |
| 1833 | `button DEEP WORK` | `{() => setTimerMode("deepwork")}` | — |
| 1841 | `button CUSTOM` | `{() => setTimerMode("custom")}` | — |
| 1857 | `input {customMins}` | `setCustomMins, parseInt` | — |
| 1893 | `button ` | `{() => setTimerTaskId(null)}` | — |
| 1924 | `button ` | `{() => setTimerTaskId(task.id)}` | — |
| 2096 | `button ` | `{() => setIsStrictMode(!isStrictMode)}` | — |
| 2106 | `button ENTER FOCUS` | `{handleStartImmersiveTimer}` | — |
| 2232 | `Button START STUDY` | `{handleStartStudyClick}` | — |
| 2307 | `button "Refresh insight"` | `{() => refreshAiBriefing()}` | `{isAiBriefingLoading}` |
| 2317 | `button Mentor` | `inline handler` | — |
| 2738 | `Card ` | `{() => setShowLiveDay(true)}` | — |
| 2768 | `Button Calibrate Now` | `{() => setIsClass11SetupDone(false)}` | — |
| 2860 | `button ` | `{() => { setLectureNotes(true); addXp(30); hapticSuccess(); }}` | `{lectureNotes}` |
| 2890 | `button ` | `{() => { setLectureQuestions(true); addXp(70); hapticSuccess(); }}` | `{lectureQuestions}` |
| 2920 | `button ` | `{() => { setLectureHomework(true); addXp(20); hapticSuccess(); }}` | `{lectureHomework}` |
| 2982 | `button "Show only tasks scheduled for today"` | `{() => setStudyPlanFilter("today")}` | — |
| 3003 | `button "Show full study plan roadmap across all days"` | `{() => setStudyPlanFilter("all")}` | — |
| 3027 | `Button Sort by Urgency` | `{() => setSortByPriority(!sortByPriority)}` | — |
| 3035 | `Button Calendar` | `{() => setShowCalendar(true)}` | — |
| 3060 | `button ` | `{() => setTaskPriority(p)}` | — |
| 3085 | `Button Continue:  -   &rarr;` | `setSelectedSubject, setSelectedChapter, setTaskStep` | — |
| 3108 | `Button ` | `{() => { setSelectedSubject(sub); setSelectedChapter(null); setTaskStep(2); }}` | — |
| 3129 | `Button Quick Custom Task` | `{() => { setSelectedSubject(null); setSelectedChapter(null); setTaskStep(6 as any); }}` | — |
| 3140 | `Button Cancel` | `{resetTaskAdder}` | — |
| 3155 | `Button Back` | `{() => setTaskStep(1)}` | — |
| 3171 | `Button ` | `setSelectedChapter, setTaskStep, setHasEditedLecture, setLectureNumberInput` | — |
| 3202 | `Button Back` | `{() => setTaskStep(2)}` | — |
| 3212 | `Button ` | `{() => setTaskStep(5)}` | — |
| 3225 | `Button ` | `handleAddTask` | — |
| 3247 | `Button ` | `handleAddTask` | — |
| 3269 | `Button ` | `handleAddTask` | — |
| 3291 | `Button ` | `handleAddTask` | — |
| 3313 | `Button ` | `handleAddTask` | — |
| 3335 | `Button ` | `{() => setTaskStep(4)}` | — |
| 3349 | `Button Skip / Cancel` | `{resetTaskAdder}` | — |
| 3364 | `Button Back` | `{() => setTaskStep(3)}` | — |
| 3373 | `form ` | `handleAddTask` | — |
| 3410 | `CalendarCheckbox ` | `{setAddToCalendarOption}` | — |
| 3416 | `input Add this task to Google Calendar` | `{(e) => setAddToCalendarOption(e.target.checked) }` | — |
| 3436 | `Button Back` | `{() => setTaskStep(3)}` | — |
| 3445 | `form ` | `predictNextLecture, handleAddTask` | — |
| 3476 | `input "e.g. 4"` | `{(e) => { setLectureNumberInput(e.target.value); setHasEditedLecture(true); }}` | — |
| 3506 | `CalendarCheckbox ` | `{setAddToCalendarOption}` | — |
| 3512 | `input Add this task to Google Calendar` | `{(e) => setAddToCalendarOption(e.target.checked) }` | — |
| 3532 | `Button Back` | `{() => setTaskStep(1)}` | — |
| 3541 | `form ` | `handleAddTask` | — |
| 3578 | `CalendarCheckbox ` | `{setAddToCalendarOption}` | — |
| 3584 | `input Add this task to Google Calendar` | `{(e) => setAddToCalendarOption(e.target.checked) }` | — |
| 3618 | `Button ` | `{() => { setIsAddingTask(true); setTaskStep(1); }}` | — |
| 3652 | `button View All &rarr;` | `{() => setStudyPlanFilter("all")}` | — |
| 3667 | `button Switch to Today Only &rarr;` | `{() => setStudyPlanFilter("today")}` | — |
| 3693 | `button You have  upcoming tasks in your roadmap. Click here to view all &rarr;` | `{() => setStudyPlanFilter("all")}` | — |
| 3769 | `button ` | `{() => setBacklogFilter(f)}` | — |
| 3835 | `Button Start` | `{() => handleStartBacklog(task)}` | — |
| 3930 | `Button Assemble study squad &gt;&gt;` | `{() => setHasSeenRules(true)}` | — |

</details>

<details><summary>src/pages/HallOfFame.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 @/components/ui/card` · `4 lucide-react` · `5 @/context/AppContext`

**Types and fields**

`7 BenchmarkPeer (id, name, level, xp, streak, deepWork, isCurrentUser)`

| Line | Callable and input | Return |
|---|---|---|
| 35 | `HallOfFame()` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@types/react/index").JSX.Element` |
| 54 | `totalDeepWorkHours()` | `number` |
| 56 | `historyHours(sum, entry)` | `number` |
| 62 | `leaderboardData()` | `{ rank: number; id: string; name: string; level: number; xp: number; streak: number; deepWork: number; isCurrentUser: boolean; }[]` |
| 78 | `userStanding(u)` | `boolean` |

**State and refs**

`45 [activeTab, setActiveTab] useState`

**Rendered uppercase tags**

`103 Trophy` · `108 Info` · `140 Card` · `141 CardContent` · `159 Medal` · `161 Medal` · `163 Medal` · `178 Flame` · `179 Brain` · `204 Card` · `205 CardHeader` · `206 CardTitle` · `207 Trophy` · `210 CardDescription` · `216 CardContent` · `233 Card` · `234 CardHeader` · `235 CardTitle` · `236 Medal` · `240 CardContent`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 117 | `button ` | `{() => setActiveTab(tab.id)}` | — |

</details>

<details><summary>src/pages/History.tsx · web dependency</summary>

**Imports and re-exports**

`1 motion/react` · `2 ../components/ui/card` · `3 ../components/TiltWrapper` · `4 ../context/AppContext` · `5 @/lib/utils` · `6 @/lib/coach/engine` · `7 lucide-react` · `8 ../components/TourGuide` · `9 react`

| Line | Callable and input | Return |
|---|---|---|
| 12 | `getDailyRating(hoursStudied: number)` | `{ rank: string; label: string; color: string; bg: string; border: string; }` |
| 19 | `History()` | `React.JSX.Element` |
| 29 | `getEntrySleep(entry: PlayHistoryEntry)` | `number` |
| 32 | `exactMatch(m)` | `boolean` |
| 34 | `fallbackMatch(m)` | `boolean` |
| 38 | `getEntryScreen(entry: PlayHistoryEntry)` | `number` |
| 41 | `exactMatch(m)` | `boolean` |
| 43 | `fallbackMatch(m)` | `boolean` |
| 58 | `isRecentEntry(entry: PlayHistoryEntry)` | `boolean` |
| 65 | `archivedHistory(entry)` | `boolean` |
| 72 | `toggleArchive(dateStr: string)` | `void` |
| 120 | `totalCompleted(acc, curr)` | `number` |
| 127 | `getResolvedCoachFeedback(entry: PlayHistoryEntry \| null)` | `string` |
| 159 | `isBossDay()` | `boolean` |

**State and refs**

`24 [selectedTask, setSelectedTask] useState` · `25 [expandedArchiveDates, setExpandedArchiveDates] useState`

**Rendered uppercase tags**

`183 TourStep` · `193 Calendar` · `206 TiltWrapper` · `207 Card` · `208 TrendingUp` · `211 Activity` · `242 TiltWrapper` · `243 Card` · `245 Target` · `248 Target` · `276 Clock` · `291 TiltWrapper` · `292 Card` · `293 CardHeader` · `295 CardTitle` · `297 Calendar` · `306 CardContent` · `319 TiltWrapper` · `320 Card` · `321 CardHeader` · `323 CardTitle` · `325 Calendar` · `337 CardContent` · `363 CheckCircle2` · `370 AnimatePresence` · `419 BrainCircuit` · `469 TiltWrapper` · `470 Card` · `471 CardHeader` · `473 CardTitle` · `475 Calendar` · `484 CardContent` · `499 TiltWrapper` · `500 Card` · `501 CardHeader` · `503 CardTitle` · `505 Calendar` · `514 CardContent` · `532 ChevronRight` · `533 Calendar` · `546 AnimatePresence` · `589 BrainCircuit` · `620 TiltWrapper` · `621 Card` · `622 Cpu` · `623 CardHeader` · `624 CardTitle` · `625 Sparkles` · `628 CardContent` · `662 ShieldAlert` · `677 TiltWrapper` · `678 Card` · `679 CardHeader` · `680 CardTitle` · `682 Award` · `686 CardContent` · `690 Award` · `695 Flame` · `700 Activity` · `714 TiltWrapper` · `715 Card` · `716 Activity` · `717 CardHeader` · `718 CardTitle` · `720 CheckCircle2` · `725 CardContent`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 356 | `div ` | `{() => setSelectedTask(task === selectedTask ? null : task)}` | — |
| 527 | `button ` | `{() => toggleArchive(entry.date)}` | — |

</details>

<details><summary>src/pages/Missions.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 ../components/ui/card` · `4 ../components/ui/button` · `5 ../components/TiltWrapper` · `6 lucide-react` · `7 ../components/ui/neon-checkbox` · `8 ../context/AppContext` · `9 ../components/TourGuide` · `11 ../lib/calendar` · `12 ../lib/utils` · `13 ../lib/taskContract`

| Line | Callable and input | Return |
|---|---|---|
| 15 | `Missions()` | `React.JSX.Element` |
| 40 | `activePending()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 45 | `todayTodos()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 50 | `completedTodayCount()` | `number` |
| 57 | `toggleQuest(id: number \| string)` | `void` |
| 58 | `target(t)` | `boolean` |
| 62 | `updatedTarget(t)` | `boolean` |
| 79 | `handleStartReviewSession()` | `void` |
| 82 | `existingReview(t)` | `boolean` |

**State and refs**

`33 [reviewNotice, setReviewNotice] useState`

**Rendered uppercase tags**

`136 BrainCircuit` · `142 Flame` · `145 Trophy` · `153 AlertTriangle` · `158 Card` · `159 CardContent` · `160 AlertTriangle` · `177 TourStep` · `187 Target` · `195 Card` · `196 CardContent` · `207 Card` · `213 AnimatePresence` · `225 CardContent` · `227 NeonCheckbox` · `255 TiltWrapper` · `256 Card` · `258 CardHeader` · `259 CardTitle` · `260 Activity` · `264 CardContent` · `293 CheckCircle2` · `298 Button`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 207 | `Card ` | `{() => toggleQuest(quest.id)}` | — |
| 227 | `NeonCheckbox ` | `{() => {}}` | — |
| 298 | `Button "button"` | `{handleStartReviewSession}` | — |

</details>

<details><summary>src/pages/Profile.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 @/components/ui/card` · `4 @/components/ui/input` · `5 @/components/ui/button` · `6 @/context/AppContext` · `7 lucide-react` · `8 @/lib/haptics` · `9 recharts` · `10 @/lib/utils` · `11 @/lib/firebase` · `12 firebase/auth` · `13 @/lib/calendar` · `14 @/lib/studyBlock` · `15 @/lib/backlog/syncRoadmap` · `16 @/context/AppContext` · `17 date-fns`

| Line | Callable and input | Return |
|---|---|---|
| 19 | `safeParseDate(val: any)` | `Date \| undefined` |
| 29 | `safeFormatDate(val: any, formatStr: string, fallback: string = 'Not scheduled')` | `string` |
| 39 | `Profile()` | `React.JSX.Element` |
| 67 | `stats()` | `{ totalCompleted: number; hasEarlyBird: boolean; }` |
| 95 | `badges()` | `{ id: string; name: string; requirementTxt: string; description: string; icon: string; unlocked: boolean; currentCount: number; targetCount: number; percent: number; rewardTitle: string; auraId: string; color: string; }[]` |
| 175 | `startResetTimer()` | `void` |
| 193 | `cancelResetTimer()` | `void` |
| 211 | `timer()` | `void` |
| 213 | `handleCalendarScroll()` | `void` |
| 214 | `tryScroll(attempts = 0)` | `void` |
| 237 | `handleLogin()` | `Promise<void>` |
| 255 | `handleLogout()` | `Promise<void>` |
| 276 | `showToast(msg: string, type: 'success'\|'error')` | `void` |
| 282 | `resequencePreviewTimes(tasks: (Todo & { previewStart?: Date, previewEnd?: Date })[])` | `{ dateScheduled: string; previewStart: Date; previewEnd: Date; id: number \| string; text: string; completed: boolean; xpReward: number; type: string; priority?: "Low" \| "Medium" \| "High"; subject?: string; chapter?: string; lectureNumber?: number; lectureHours?: number; homeworkDone?: boolean; dppDone?: boolean; calendarSynced?: boolean; calendarEventId?: string; calendarTaskId?: string; startTime?: string; endTime?: string; durationMinutes?: number; isDeleted?: boolean; deletedAt?: number; backlogPlanId?: string; backlogChapterId?: string; backlogDayIndex?: number; backlogTaskType?: "lecture" \| "practice" \| "revision" \| "test"; backlogTaskSubtype?: string; isBacklogTask?: boolean; completedDate?: string; completedAt?: number; xpAwarded?: boolean; updatedAt?: number; }[]` |
| 326 | `moveTask(fromIndex: number, toIndex: number)` | `void` |
| 336 | `onDragStart(e: React.DragEvent, index: number)` | `void` |
| 342 | `onDragOver(e: React.DragEvent, index: number)` | `void` |
| 349 | `onDragEnd()` | `void` |
| 353 | `handleSaveSchedule()` | `Promise<void>` |
| 386 | `mergedPendingTasks(pt)` | `boolean` |
| 420 | `index(td)` | `boolean` |
| 443 | `eventsToUpdate(t)` | `{ eventId: string; startTime: Date; endTime: Date; }` |
| 454 | `eventsToCreate(t)` | `Date` |
| 470 | `index(td)` | `boolean` |
| 505 | `index(td)` | `boolean` |
| 540 | `isLecture(t: any)` | `boolean` |
| 552 | `scheduledLectures(t)` | `boolean` |
| 628 | `handleSaveName()` | `void` |
| 639 | `activeSubjects()` | `string[]` |
| 644 | `performanceData()` | `{ subject: string; chapter: string; score: number; }[]` |
| 653 | `activeChapters(c)` | `boolean` |
| 680 | `toggleExpand(id: string, e: React.MouseEvent)` | `void` |
| 685 | `handleDurationChange(id: string, newDurationMin: number)` | `void` |

**State and refs**

`49 todosRef useRef` · `51 pendingTasksRef useRef` · `53 [isEditing, setIsEditing] useState` · `54 [tempName, setTempName] useState` · `55 [isLoggingIn, setIsLoggingIn] useState` · `56 [isRestoringData, setIsRestoringData] useState` · `57 [isPushingData, setIsPushingData] useState` · `58 [currentTimeDate, setCurrentTimeDate] useState` · `170 [resetProgress, setResetProgress] useState` · `171 [resetConfirmText, setResetConfirmText] useState` · `172 resetIntervalRef useRef` · `260 [syncedTasks, setSyncedTasks] useState` · `271 [draggedItemIndex, setDraggedItemIndex] useState` · `272 [isRescheduling, setIsRescheduling] useState` · `273 [toastMessage, setToastMessage] useState` · `274 [toastType, setToastType] useState` · `678 [expandedIds, setExpandedIds] useState`

**Effect lines**

`201` · `210` · `262`

**Rendered uppercase tags**

`706 User` · `714 Card` · `716 CardContent` · `725 User` · `728 Trophy` · `735 Input` · `742 Button` · `743 Check` · `750 Edit2` · `765 Shield` · `786 Zap` · `794 Card` · `796 CardHeader` · `797 CardTitle` · `798 Target` · `803 CardContent` · `805 ResponsiveContainer` · `806 BarChart` · `807 XAxis` · `815 YAxis` · `820 Tooltip` · `825 Bar` · `827 Cell` · `851 Card` · `853 CardHeader` · `855 CardTitle` · `856 Calendar` · `875 CardContent` · `902 Button` · `926 Loader2` · `928 CloudUpload` · `932 Button` · `956 Loader2` · `958 CloudDownload` · `962 Button` · `967 LogOut` · `972 Button` · `978 RefreshCw` · `980 Calendar` · `992 Clock` · `995 Button` · `1001 RefreshCw` · `1001 RefreshCw` · `1024 GripVertical` · `1047 ChevronUp` · `1059 ChevronDown` · `1078 Card` · `1080 CardHeader` · `1081 CardTitle` · `1082 Trophy` · `1087 CardContent` · `1105 LockIcon` · `1141 Button` · `1162 Button` · `1196 Card` · `1197 CardHeader` · `1198 CardTitle` · `1199 Shield` · `1204 CardContent` · `1209 Input` · `1235 Shield` · `1243 AnimatePresence` · `1261 CheckCircle2` · `1263 AlertTriangle`

**I/O, listeners and route registration with first argument**

`230 window.addEventListener('shortcut:calendar-profile')` · `233 window.removeEventListener('shortcut:calendar-profile')`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 735 | `Input {tempName \|\| ""}` | `{(e) => setTempName(e.target.value)}` | — |
| 742 | `Button ` | `{handleSaveName}` | — |
| 748 | `div ` | `{() => setIsEditing(true)}` | — |
| 902 | `Button ` | `setIsPushingData, saveStateToCloudNow, setToastType, setToastMessage` | `{isPushingData}` |
| 932 | `Button ` | `setIsRestoringData, forceFetchAndRestoreFromCloud, setToastType, setToastMessage` | `{isRestoringData}` |
| 962 | `Button Disconnect` | `{handleLogout}` | — |
| 972 | `Button ` | `{handleLogin}` | `{isLoggingIn}` |
| 995 | `Button Sync Schedule Now` | `{handleSaveSchedule}` | `{isRescheduling}` |
| 1037 | `button "Move up"` | `{(e) => { e.stopPropagation(); moveTask(index, index - 1); }}` | `{index === 0}` |
| 1049 | `button "Move down"` | `{(e) => { e.stopPropagation(); moveTask(index, index + 1); }}` | `{index === syncedTasks.length - 1}` |
| 1141 | `Button ` | `setEquippedTitle` | — |
| 1162 | `Button ` | `setEquippedAura` | — |
| 1209 | `Input "Type DELETE to confirm factory reset"` | `{(e) => setResetConfirmText(e.target.value)}` | — |
| 1217 | `button ` | See element and parent form | `{!canTriggerReset}` |
| 1283 | `button ×` | `{() => setToastMessage("")}` | — |

</details>

<details><summary>src/pages/Protocols.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 lucide-react` · `4 ../context/AppContext` · `5 ../components/ui/card` · `6 ../components/ui/button` · `7 recharts` · `8 @/components/TourGuide`

| Line | Callable and input | Return |
|---|---|---|
| 10 | `Protocols()` | `React.JSX.Element` |
| 30 | `currentLogicalDate()` | `Date` |
| 31 | `todayDateKey()` | `string` |
| 33 | `currentMonthKey()` | `string` |
| 38 | `daysInMonth()` | `number` |
| 43 | `daysLeft()` | `number` |
| 73 | `autoTargetDailyHours()` | `number` |
| 84 | `handleApplyAutoGoal()` | `void` |
| 98 | `handleAddGoal(e: React.FormEvent)` | `void` |
| 111 | `toggleGoal(id: string)` | `void` |
| 117 | `deleteGoal(id: string)` | `void` |
| 122 | `handleAddHabit(e: React.FormEvent)` | `void` |
| 136 | `toggleHabitDay(habitId: string, day: number)` | `void` |
| 153 | `deleteHabit(id: string)` | `void` |
| 159 | `todayMetric()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").LifeMetric` |
| 181 | `updateMetric(day: number, field: 'sleep' \| 'screenTime', rawValue: number)` | `void` |
| 186 | `matchesToday(m: any)` | `boolean` |
| 202 | `idx(h)` | `boolean` |

**State and refs**

`27 [newGoalText, setNewGoalText] useState` · `28 [newHabitName, setNewHabitName] useState` · `163 [sleepInputVal, setSleepInputVal] useState` · `164 [screenInputVal, setScreenInputVal] useState`

**Effect lines**

`166`

**Rendered uppercase tags**

`231 Shield` · `241 Card` · `243 CardHeader` · `245 CardTitle` · `247 Target` · `253 Clock` · `259 CardContent` · `263 Sparkles` · `274 Button` · `292 Button` · `294 Plus` · `318 CheckSquare` · `325 Trash2` · `335 TourStep` · `341 Card` · `343 CardHeader` · `344 CardTitle` · `346 CheckSquare` · `351 CardContent` · `360 Button` · `389 Trash2` · `423 Card` · `425 CardHeader` · `426 CardTitle` · `428 Activity` · `433 CardContent` · `441 Moon` · `464 Smartphone` · `490 ResponsiveContainer` · `491 LineChart` · `492 CartesianGrid` · `493 XAxis` · `500 YAxis` · `507 Tooltip` · `511 Legend` · `512 Line` · `521 Line`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 274 | `Button Adopt Auto-Goal` | `{handleApplyAutoGoal}` | — |
| 284 | `form ` | `{handleAddGoal}` | — |
| 285 | `input "Enter a new goal for this month..."` | `{(e) => setNewGoalText(e.target.value)}` | — |
| 314 | `div ` | `{() => toggleGoal(goal.id)}` | — |
| 324 | `button ` | `{() => deleteGoal(goal.id)}` | — |
| 352 | `form ` | `{handleAddHabit}` | — |
| 353 | `input "New Habit (e.g., Workout, Read)"` | `{(e) => setNewHabitName(e.target.value)}` | — |
| 388 | `button ` | `{() => deleteHabit(habit.id)}` | — |
| 397 | `button ` | `{() => toggleHabitDay(habit.id, day)}` | — |
| 442 | `input "Sleep (hrs)"` | `setSleepInputVal, parseFloat, String, updateMetric` | — |
| 465 | `input "Screen (hrs)"` | `setScreenInputVal, parseFloat, String, updateMetric` | — |

</details>

<details><summary>src/pages/Rivals.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 motion/react` · `3 ../components/ui/card` · `4 ../components/TiltWrapper` · `5 lucide-react` · `6 ../context/AppContext`

**Types and fields**

`8 RivalEntry (id, name, score, rank, trend, isPeer, isCurrentUser)`

| Line | Callable and input | Return |
|---|---|---|
| 26 | `Rivals({ onNavigate }: { onNavigate?: (tab: string) => void } = {})` | `React.JSX.Element` |
| 42 | `userScore()` | `number` |
| 51 | `interval()` | `void` |
| 63 | `leaderboard()` | `{ rank: number; id: number; name: string; score: number; trend: "up" \| "down" \| "same"; isPeer: boolean; isCurrentUser?: boolean; }[]` |
| 78 | `buddy(u)` | `boolean` |

**State and refs**

`47 [peers, setPeers] useState`

**Effect lines**

`50`

**Rendered uppercase tags**

`103 Swords` · `108 Info` · `122 Flame` · `143 Card` · `144 CardHeader` · `145 CardTitle` · `146 Trophy` · `150 CardContent` · `186 ChevronUp` · `187 ChevronDown` · `199 TiltWrapper` · `200 Card` · `201 CardHeader` · `202 CardTitle` · `203 Swords` · `207 CardContent`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 131 | `button START STUDYING` | `{() => onNavigate?.('dashboard')}` | — |

</details>

<details><summary>src/pages/Settings.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 ../components/ui/card` · `3 lucide-react` · `52 ../context/AppContext` · `53 ../lib/utils` · `63 ../lib/notifications` · `73 ../lib/sync/backupSchema` · `74 ../lib/goalPresets` · `83 ../components/ai/AiMentorSettingsCard` · `84 ../components/GoalPaceSelector` · `85 ../components/TourGuide` · `86 ../lib/sync/reconciliation`

| Line | Callable and input | Return |
|---|---|---|
| 88 | `Settings()` | `React.JSX.Element` |
| 159 | `storageStats()` | `{ totalBytes: number; totalKb: string; totalMb: string; percentQuota: string; keyCount: number; items: { key: string; bytes: number; kb: string; count?: number; label: string; }[]; }` |
| 215 | `refreshStorageStats()` | `void` |
| 219 | `handleDeepSync()` | `Promise<void>` |
| 264 | `startNukeTimer()` | `void` |
| 288 | `cancelNukeTimer()` | `void` |
| 305 | `handleForceRestore()` | `Promise<void>` |
| 331 | `handlePushToCloud()` | `Promise<void>` |
| 357 | `handleFileImport(e: React.ChangeEvent<HTMLInputElement>)` | `void` |
| 376 | `handleRequestPermissions()` | `Promise<void>` |
| 395 | `clampPomo(v: unknown)` | `number` |
| 399 | `clampDeepWork(v: unknown)` | `number` |
| 404 | `handleSave()` | `void` |
| 612 | `prevActiveCard(c)` | `boolean` |
| 1043 | `todayPending(t)` | `boolean` |

**State and refs**

`135 [permStatus, setPermStatus] useState` · `136 [isRestoringCloud, setIsRestoringCloud] useState` · `137 [cloudStatusMsg, setCloudStatusMsg] useState` · `138 [isSavingCloud, setIsSavingCloud] useState` · `139 [saveSuccessMsg, setSaveSuccessMsg] useState` · `140 [nukeProgress, setNukeProgress] useState` · `141 [wipeConfirmText, setWipeConfirmText] useState` · `142 [wipeFeedback, setWipeFeedback] useState` · `143 nukeTimerRef useRef` · `144 fileInputRef useRef` · `147 [storageStatsTick, setStorageStatsTick] useState` · `148 [deepSyncLog, setDeepSyncLog] useState` · `390 [rolloverTime, setRolloverTime] useState` · `391 [pomoTime, setPomoTime] useState` · `392 [deepWorkTime, setDeepWorkTime] useState` · `393 [mainGoal, setMainGoal] useState`

**Effect lines**

`296` · `429`

**Rendered uppercase tags**

`452 SettingsIcon` · `473 HardDrive` · `489 Card` · `493 User` · `660 Card` · `664 Clock` · `742 Card` · `746 Target` · `763 GoalPaceSelector` · `780 AiMentorSettingsCard` · `790 Card` · `795 Bell` · `811 Bell` · `819 Globe` · `856 ExternalLink` · `873 CheckCircle2` · `897 Zap` · `921 Clock` · `945 Flame` · `969 Volume2` · `1035 Zap` · `1056 CheckCircle2` · `1064 Clock` · `1072 Flame` · `1092 Card` · `1097 Database` · `1133 CheckCircle2` · `1135 AlertTriangle` · `1147 CloudDownload` · `1162 Loader2` · `1162 CloudDownload` · `1171 Loader2` · `1171 CloudUpload` · `1181 FileText` · `1201 Download` · `1206 Upload` · `1224 CheckCircle2` · `1233 Save` · `1243 RefreshCw` · `1254 Compass` · `1261 Card` · `1266 HardDrive` · `1285 RefreshCw` · `1294 Loader2` · `1294 CloudUpload` · `1376 Loader2` · `1377 CheckCircle2` · `1378 AlertTriangle` · `1379 Activity` · `1398 Layers` · `1437 Lock`

**I/O, listeners and route registration with first argument**

`186 localStorage.getItem(key)` · `377 requestNotificationPermissions()` · `410 localStorage.setItem(getActiveExtendedSettingsKey())` · `431 localStorage.getItem(getActiveExtendedSettingsKey())` · `432 localStorage.getItem("app_settings_extended")` · `853 window.open(window.location.href)`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 510 | `input {playerName \|\| ""}` | `{(e) => setPlayerName(e.target.value)}` | — |
| 527 | `input {mainGoal \|\| ""}` | `{(e) => setMainGoal(e.target.value)}` | — |
| 544 | `button "button"` | `{() => setStudentClass(cls)}` | — |
| 570 | `button "button"` | `{() => setTargetExam(exam)}` | — |
| 599 | `input {class11EndDate ? class11EndDate.split("T")[0] : ""}` | `buildAchievableGoalCards, findActiveGoalCardId, setClass11EndDate, computeDaysRemaining, setTotalXpGoal, calculateGoalXpForDailyHours, computeRequiredDailyHours` | — |
| 641 | `input {appStartDate ? appStartDate.split("T")[0] : ""}` | `{(e) => { if (e.target.value) { setAppStartDate(e.target.value); } }}` | — |
| 681 | `input {rolloverTime \|\| ""}` | `{(e) => setRolloverTime(e.target.value)}` | — |
| 697 | `input {pomoTime}` | `{(e) => { const n = Number(e.target.value); setPomoTime(Number.isFinite(n) ? n : 25); }}` | — |
| 714 | `input {deepWorkTime}` | `Number, setDeepWorkTime` | — |
| 763 | `GoalPaceSelector ` | `setTotalXpGoal, setDailyGoalHours, setGoalMode, setDailyTarget` | — |
| 807 | `button ` | `{handleRequestPermissions}` | — |
| 851 | `button Open in Tab` | `{() => window.open(window.location.href, "_blank")}` | — |
| 879 | `div ` | `setNotificationSettings` | — |
| 903 | `div ` | `setNotificationSettings` | — |
| 927 | `div ` | `setNotificationSettings` | — |
| 951 | `div ` | `setNotificationSettings` | — |
| 975 | `div ` | `setNotificationSettings` | — |
| 1003 | `button "button"` | `{() => setNotificationSettings((prev) => ({ ...prev, frequency: item.id as any, })) }` | — |
| 1030 | `button Motivation` | `{() => triggerMotivationNotification()}` | — |
| 1038 | `button Task Alert` | `getLocalDateString, isCurrentDayTask, triggerTaskReminder` | — |
| 1059 | `button Study Block` | `{() => triggerStudyBlockNotification("Mathematics", "start")}` | — |
| 1067 | `button Streak Shield` | `{() => triggerStreakProtectionAlert(streakDays \|\| 5, hoursStudiedToday \|\| 0)}` | — |
| 1157 | `button ` | `{handleForceRestore}` | `{isRestoringCloud \|\| !firebaseUser}` |
| 1166 | `button ` | `{handlePushToCloud}` | `{isSavingCloud \|\| !firebaseUser}` |
| 1196 | `button "Download 100% complete data bundle as JSON"` | `{exportLocalBackup}` | — |
| 1208 | `input "file"` | `{handleFileImport}` | — |
| 1229 | `button Save Configuration` | `{handleSave}` | — |
| 1237 | `button Return to Welcome Screen` | `{() => { triggerWelcomeScreen(); }}` | — |
| 1247 | `button Replay App Tour (12 Steps)` | `{() => { startFullTour(); }}` | — |
| 1279 | `button "Refresh Storage Footprint"` | `{refreshStorageStats}` | — |
| 1288 | `button "button"` | `{handleDeepSync}` | `{isSavingCloud}` |
| 1446 | `input "Type DELETE to unlock data wipe"` | `{(e) => { setWipeConfirmText(e.target.value); setWipeFeedback(null); }}` | — |
| 1469 | `button "button"` | See element and parent form | `{!isWipeConfirmed}` |

</details>

<details><summary>src/pages/Store.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 @/components/ui/card` · `5 @/components/ui/button` · `6 @/components/TiltWrapper` · `7 lucide-react` · `8 @/lib/haptics` · `9 @/context/AppContext` · `10 @/components/TourGuide` · `11 @/lib/utils`

**Types and fields**

`24 StoreItem (id, title, icon, baseCost, type, desc, uses, cooldownUntil)` · `59 ArcadeKey (code, duration, purchasedAt)`

| Line | Callable and input | Return |
|---|---|---|
| 13 | `getStoreItemCost(baseCost: number, uses: number)` | `number` |
| 19 | `getStoreKey(base: string)` | `string` |
| 65 | `generateArcadeCode(duration: number)` | `string` |
| 67 | `getPart()` | `string` |
| 97 | `Store()` | `React.JSX.Element` |
| 117 | `savedItem(s)` | `boolean` |
| 140 | `hasActiveCooldown(item)` | `boolean` |
| 145 | `timer()` | `void` |
| 181 | `filteredPrev(k)` | `boolean` |
| 183 | `toAdd(k)` | `boolean` |
| 209 | `showToast(message: string, type: 'success' \| 'info' = 'success')` | `void` |
| 216 | `timer()` | `void` |
| 235 | `handleCopyCode(code: string)` | `void` |
| 245 | `handleDisposeKey(code: string)` | `void` |
| 248 | `cleaned(item)` | `boolean` |
| 262 | `handlePurchaseArcadePass(pass: typeof ARCADE_PASSES[0])` | `void` |
| 293 | `handlePurchase(id: number)` | `void` |
| 296 | `targetItem(item)` | `boolean` |
| 326 | `handleEpicPurchase(item: any)` | `void` |
| 339 | `handleEquip(item: any)` | `void` |
| 347 | `formatTimeLeft(targetTime: number)` | `string` |

**State and refs**

`103 [currentTime, setCurrentTime] useState` · `104 spendingLockRef useRef` · `107 [items, setItems] useState` · `149 [arcadeKeys, setArcadeKeys] useState` · `192 [issuedCodes, setIssuedCodes] useState` · `201 [copiedCode, setCopiedCode] useState` · `202 [newPurchase, setNewPurchase] useState` · `203 [latestCodeCard, setLatestCodeCard] useState` · `204 [activeArcadeSection, setActiveArcadeSection] useState` · `206 [toastMessage, setToastMessage] useState` · `207 [toastType, setToastType] useState`

**Effect lines**

`130` · `143` · `159` · `214` · `223` · `229`

**Rendered uppercase tags**

`377 BrainCircuit` · `382 Card` · `383 CardContent` · `384 ShoppingCart` · `391 Card` · `392 CardContent` · `393 Coins` · `403 TourStep` · `410 AlertTriangle` · `433 TiltWrapper` · `434 Card` · `440 Clock` · `445 CardHeader` · `450 Icon` · `458 CardTitle` · `459 CardDescription` · `461 CardContent` · `468 Button` · `489 Gamepad2` · `507 Ticket` · `518 Key` · `536 Card` · `538 CardHeader` · `541 Gamepad2` · `544 CardTitle` · `550 CardDescription` · `566 CardContent` · `574 Button` · `584 Check` · `589 Copy` · `605 Button` · `610 Trash2` · `625 ExternalLink` · `654 TiltWrapper` · `655 Card` · `659 CardHeader` · `662 Gamepad2` · `668 CardTitle` · `669 CardDescription` · `673 CardContent` · `680 Button` · `712 Card` · `713 CardHeader` · `714 CardTitle` · `715 Key` · `718 CardDescription` · `722 CardContent` · `725 Ticket` · `730 Button` · `764 Button` · `776 Check` · `781 Copy` · `787 Button` · `794 Trash2` · `824 Key` · `848 Button` · `854 Check` · `859 Copy` · `864 Button` · `897 TiltWrapper` · `898 Card` · `904 CardHeader` · `906 Icon` · `908 CardTitle` · `909 CardDescription` · `911 CardContent` · `919 Button` · `927 Button` · `973 TiltWrapper` · `974 Card` · `980 CardHeader` · `982 Icon` · `984 CardTitle` · `985 CardDescription` · `987 CardContent` · `995 Button` · `1003 Button` · `1033 Check`

**I/O, listeners and route registration with first argument**

`111 localStorage.getItem(resetKey)` · `112 localStorage.getItem(storeKey)` · `132 localStorage.setItem(getStoreKey('store_items'))` · `133 localStorage.setItem(getStoreKey('store_items_last_reset'))` · `151 localStorage.getItem(getStoreKey('arcade_purchased_keys'))` · `194 localStorage.getItem(getStoreKey('arcade_issued_codes'))` · `225 localStorage.setItem(getStoreKey('arcade_purchased_keys'))` · `231 localStorage.setItem(getStoreKey('arcade_issued_codes'))`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 468 | `Button ` | `{() => handlePurchase(item.id)}` | `{!isAffordable \|\| isOnCooldown}` |
| 499 | `button Buy Passes` | `{() => setActiveArcadeSection('passes')}` | — |
| 510 | `button My Keys` | `{() => setActiveArcadeSection('my-keys')}` | — |
| 555 | `button "Dismiss"` | `{() => { setLatestCodeCard(null); vibrate(HAPTIC_PATTERNS.TAP); }}` | — |
| 574 | `Button ` | `{() => handleCopyCode(latestCodeCard.code)}` | — |
| 605 | `Button ` | `{() => handleDisposeKey(latestCodeCard.code)}` | — |
| 614 | `a "https://runner-gem.vercel.app"` | `vibrate, showToast` | — |
| 680 | `Button ` | `{() => handlePurchaseArcadePass(pass)}` | `{!isAffordable}` |
| 730 | `Button View Available Passes` | `{() => setActiveArcadeSection('passes')}` | — |
| 764 | `Button ` | `{() => handleCopyCode(key.code)}` | — |
| 787 | `Button "Mark as used and permanently dispose of code"` | `{() => handleDisposeKey(key.code)}` | — |
| 815 | `button ✕` | `{() => setNewPurchase(null)}` | — |
| 848 | `Button ` | `{() => handleCopyCode(newPurchase.code)}` | — |
| 864 | `Button DONE` | `{() => setNewPurchase(null)}` | — |
| 919 | `Button ` | `{() => handleEquip(item)}` | — |
| 927 | `Button ` | `{() => handleEpicPurchase(item)}` | `{!isAffordable}` |
| 995 | `Button ` | `{() => handleEquip(item)}` | — |
| 1003 | `Button ` | `{() => handleEpicPurchase(item)}` | `{!isAffordable}` |

</details>

<details><summary>src/pages/Strategy.tsx · outside the main web import tree</summary>

**Imports and re-exports**

`1 @/components/ui/card` · `2 lucide-react` · `3 motion/react`

| Line | Callable and input | Return |
|---|---|---|
| 5 | `Strategy()` | `import("C:/Users/pc/Downloads/levelup-study (5)/node_modules/@types/react/index").JSX.Element` |

**Rendered uppercase tags**

`13 BrainCircuit` · `20 Card` · `21 CardHeader` · `22 CardTitle` · `24 Code` · `29 CardContent` · `46 Card` · `47 CardHeader` · `48 CardTitle` · `49 BrainCircuit` · `53 CardContent` · `67 Card` · `68 CardHeader` · `69 CardTitle` · `71 Rocket` · `76 CardContent` · `86 Card` · `87 CardHeader` · `88 CardTitle` · `89 TrendingUp` · `93 CardContent` · `100 Users` · `108 Card` · `109 CardHeader` · `110 CardTitle` · `112 BrainCircuit` · `117 CardContent`

</details>

<details><summary>src/pages/Syllabus.tsx · web dependency</summary>

**Imports and re-exports**

`1 react` · `2 react-dom` · `3 motion/react` · `4 @/components/ui/card` · `5 @/components/TiltWrapper` · `6 lucide-react` · `19 @/context/AppContext` · `20 @/lib/utils` · `21 @/components/TourGuide` · `22 recharts`

| Line | Callable and input | Return |
|---|---|---|
| 31 | `Syllabus()` | `React.JSX.Element` |
| 50 | `availableSubjects()` | `("Physics" \| "Chemistry" \| "Biology")[] \| ("Physics" \| "Chemistry" \| "Mathematics")[]` |
| 70 | `getStatusColor(status: string)` | `"bg-emerald-500/20 border-emerald-500/50 dark:text-emerald-400 text-emerald-700" \| "bg-amber-500/20 border-amber-500/50 dark:text-amber-400 text-amber-700" \| "bg-red-500/20 border-red-500/50 dark:text-red-400 text-red-700" \| "dark:bg-slate-800 bg-slate-100 dark:border-slate-700 border-slate-300 dark:text-slate-400 text-slate-600"` |
| 83 | `getProgressColor(status: string)` | `"bg-emerald-500" \| "bg-amber-500" \| "bg-red-500" \| "bg-slate-500"` |
| 97 | `allChapters()` | `any[]` |
| 104 | `getLectureStats(chapter: any)` | `{ display: string; percentage: number; }` |
| 137 | `allBacklogs()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 166 | `forecastData()` | `any[]` |
| 187 | `weakChapters()` | `any[]` |
| 197 | `filteredBacklogs()` | `import("C:/Users/pc/AppData/Local/Temp/LU-audit-01a2a791/project/src/context/AppContext").Todo[]` |
| 599 | `allTasksForChapter(t)` | `boolean` |
| 604 | `lectureTasks(t)` | `boolean` |
| 621 | `dppTodos(t)` | `boolean` |
| 631 | `dppCompleted(t)` | `boolean` |
| 653 | `chapterSessions(ps)` | `boolean` |
| 658 | `completedPYQs(sum, ps)` | `number` |
| 662 | `totalCorrect(sum, ps)` | `number` |
| 871 | `nextAwarded(a, b)` | `number` |
| 1095 | `chapter(c)` | `boolean` |

**State and refs**

`56 [activeSubject, setActiveSubject] useState` · `59 [selectedChapterDetail, setSelectedChapterDetail] useState` · `60 [showBacklogs, setShowBacklogs] useState` · `61 [priorityFilter, setPriorityFilter] useState` · `64 [categoryFilter, setCategoryFilter] useState` · `65 [isPriorityFocusExpanded, setIsPriorityFocusExpanded] useState`

**Rendered uppercase tags**

`236 BrainCircuit` · `248 TiltWrapper` · `249 Card` · `250 CardContent` · `258 AlertTriangle` · `284 ChevronUp` · `286 ChevronDown` · `319 ChevronUp` · `321 ChevronDown` · `330 Card` · `334 CardContent` · `337 Clock` · `386 TourStep` · `406 Card` · `413 CardContent` · `454 Target` · `471 BookOpen` · `488 PlayCircle` · `513 AnimatePresence` · `533 X` · `765 PlayCircle` · `911 Check` · `931 AnimatePresence` · `951 X` · `956 AlertTriangle` · `971 TrendingDown` · `975 ResponsiveContainer` · `976 LineChart` · `980 XAxis` · `987 YAxis` · `994 Tooltip` · `1002 Line` · `1074 Target` · `1127 BookOpen` · `1133 Target`

| Line | Control or binding | Action or link | Disabled expression |
|---|---|---|---|
| 252 | `div ` | `{() => setIsPriorityFocusExpanded(prev => !prev)}` | — |
| 270 | `button {isPriorityFocusExpanded ? "Contract focus details" : "Expand full focus details"}` | `{(e) => { e.stopPropagation(); setIsPriorityFocusExpanded(prev => !prev); }}` | — |
| 292 | `div ` | `{() => setIsPriorityFocusExpanded(prev => !prev)}` | — |
| 330 | `Card ` | `{() => setShowBacklogs(true)}` | — |
| 371 | `button ` | `{() => setActiveSubject(subject)}` | — |
| 406 | `Card ` | `{() => setSelectedChapterDetail(chapter)}` | — |
| 515 | `motion.div ` | `{() => setSelectedChapterDetail(null)}` | — |
| 522 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 529 | `button ` | `{() => setSelectedChapterDetail(null)}` | — |
| 563 | `button ` | `setOngoingChapters` | — |
| 770 | `button "Decrease lecture count"` | `updateChapterStats, setSelectedChapterDetail` | — |
| 802 | `button "Increase lecture count"` | `updateChapterStats, setSelectedChapterDetail` | — |
| 837 | `button "button"` | `addXp, updateChapterStats, setTodos, setSelectedChapterDetail` | — |
| 933 | `motion.div ` | `{() => setShowBacklogs(false)}` | — |
| 940 | `motion.div ` | `{(e) => e.stopPropagation()}` | — |
| 947 | `button ` | `{() => setShowBacklogs(false)}` | — |
| 1037 | `button ` | `{() => setCategoryFilter(filter)}` | — |
| 1052 | `button ` | `{() => setPriorityFilter( filter as "All" \| "Must-Do" \| "Review", ) }` | — |
| 1139 | `button ` | `setBacklogPriorities, String` | — |

</details>

<details><summary>src/server/googleAuth.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 ../../server`

</details>

<details><summary>src/vite-env.d.ts · outside the main web import tree</summary>

Defines .

</details>

<details><summary>vite.config.ts · outside the main web import tree</summary>

**Imports and re-exports**

`1 @tailwindcss/vite` · `2 @vitejs/plugin-react` · `3 path` · `4 fs` · `5 vite` · `6 vite-plugin-pwa`

| Line | Callable and input | Return |
|---|---|---|
| 8 | `virtualFirebasePlugin()` | `Plugin` |
| 14 | `resolveId(id: string)` | `string` |
| 20 | `load(id: string)` | `string` |
| 38 | `disableViteHmrPlugin()` | `Plugin` |
| 44 | `handler()` | `{ tag: string; attrs: { type: string; }; children: string; injectTo: "head-prepend"; }[]` |
| 80 | `transform(code: string, id: string)` | `string` |

</details>

<details><summary>vitest.config.ts · outside the main web import tree</summary>

**Imports and re-exports**

`2 vitest/config` · `3 path`

</details>

## 3. Exhaustive Feature Inventory (Miss Nothing)

The 190 rows count distinct capabilities and inactive implementations. Section 2 indexes individual controls, components and calls within those capabilities. Working means a connected implementation or a passing check for the stated behavior. Partial includes external dependencies [UNVERIFIED], incomplete coverage or narrow defects. Broken denotes a demonstrated mismatch or unsafe result. Dead Code means unreachable through the current entry flow. No live provider success is implied.

| Feature Name | Status (Working / Partial / Broken / Dead Code) | Location (File:Line) | How It Works | Dependencies |
|---|---|---|---|---|
| Production shell | Working | `src/main.tsx:104` | Mount StrictMode after native hydration | React DOM |
| Android preferences bridge | Partial | `src/main.tsx:62` | Copy eligible values before boot and attempt write-through | Capacitor Preferences |
| Android startup and push | Partial | `src/hooks/useCapacitorSetup.ts:8` | Splash, native event listeners and permission registration | Capacitor |
| Web install and offline assets | Working | `src/main.tsx:46` | Register production worker outside native | VitePWA |
| Clean public URLs | Partial | `vercel.json:67` | Rewrite home, privacy and terms per hosting target | host, Workbox |
| Guest launch | Working | `src/App.tsx:382` | Open local workspace without a provider | AppProvider |
| Google login | Partial | `src/lib/firebase.ts:761` | Native credential or web provider flow | Firebase Auth |
| Login observer and redirect completion | Partial | `src/lib/firebase.ts:699` | Rehydrate current user and deliver changes | Auth |
| Google offline consent | Partial | `src/lib/firebase.ts:1078` | Build scopes, state and code challenge for browser | OAuth config |
| Popup and root callback | Partial | `src/main.tsx:13` | Pass OAuth result through opener and broadcast | firebase.ts |
| Access renewal and disconnect | Partial | `src/lib/firebase.ts:886` | Refresh, cache or invalidate access | Google, cookie or native |
| Account namespace and migration | Working | `src/context/AppContext.tsx:696` | Choose scoped primary, vault and backup keys | localStorage |
| Cold restore | Partial | `src/context/AppContext.tsx:1207` | Parse available data and default absent fields | readBestLocalSnapshot |
| New or returning decision | Partial | `src/lib/sync/reconciliation.ts:149` | Use onboarding flags and meaningful activity | stored schema |
| Six-step initial setup | Working | `src/components/onboarding/NewUserOnboardingWizard.tsx:463` | Name, study rules, class, exam, date and pace | completeOnboarding |
| Class and exam choice | Working | `src/components/onboarding/NewUserOnboardingWizard.tsx:608` | Select profile metadata and exam target | AppContext |
| Preset date or skip | Partial | `src/components/onboarding/NewUserOnboardingWizard.tsx:755` | Choose target and derive daily budget | goalPresets |
| Guided tour and direct entry | Working | `src/components/onboarding/NewUserOnboardingWizard.tsx:438` | Offer tour or dashboard after setup | TourGuide |
| Guided highlights | Working | `src/components/TourGuide.tsx:345` | Navigate, measure targets, track steps and skip | TourProvider |
| Navigation and progression gates | Working | `src/App.tsx:1282` | Tabs with level requirements 1, 3, 4 and 8 | level |
| XP left on locked tabs | Partial | `src/App.tsx:2301` | Compute remaining threshold with default goal | utils |
| Keyboard navigation and help | Working | `src/App.tsx:1178` | Escape, help and mapped shortcuts | document listeners |
| Arrow navigation and swipe | Working | `src/App.tsx:1298` | Move among tabs and handle touch gestures | activeTab |
| Rivals shortcut | Broken | `src/App.tsx:1213` | Shortcut requires a missing tab entry | tabs |
| Simulated rivals | Dead Code | `src/pages/Rivals.tsx:42` | Generate peer scores and a buddy locally | XP, interval |
| Hall of Fame | Dead Code | `src/pages/HallOfFame.tsx:62` | Build standings from local performance | unmounted page |
| Strategy panel | Dead Code | `src/pages/Strategy.tsx:5` | Render separate strategy view | unmounted page |
| Theme switch | Working | `src/App.tsx:488` | Toggle light and dark tokens | index.css |
| Tab tips | Partial | `src/App.tsx:655` | Persist seen tabs and time out tip | shared visited_tabs |
| Route fallback and recovery | Working | `src/App.tsx:2633` | Show skeleton and catch render failures | Suspense, ErrorBoundary |
| Session recovery actions | Working | `src/components/ErrorBoundary.tsx:52` | Attempt stored snapshot repair or reload | sessionStorage |
| Connectivity banner | Working | `src/components/OfflineIndicator.tsx:12` | Listen for network transitions | navigator |
| Landing animation | Working | `src/App.tsx:1409` | Lazy WebGL background and glass launch control | Three, Suspense |
| Level celebration | Working | `src/App.tsx:2227` | Show rank transition and trigger feedback | XP, haptics |
| Morning checklist | Partial | `src/App.tsx:419` | Detect day change and prompt on resume | logical date |
| Missed-day account | Partial | `src/App.tsx:952` | Collect absence reasons for history | submitMissedDayReasons |
| Daily rollover | Partial | `src/context/AppContext.tsx:2514` | Archive day, update streak, compute rewards and carry work | history, todos |
| Morning review and remaining days | Working | `src/App.tsx:1637` | Show progress and previous-day outcomes | TimeBar, goals |
| Tracker daily briefing | Working | `src/App.tsx:2266` | Present planned lectures and dismiss or start | Tracker360GoalBox |
| Dashboard clock and streak | Working | `src/pages/Dashboard.tsx:2269` | Render time, study summary and streak | TimeBar |
| XP ring and daily goal | Partial | `src/pages/Dashboard.tsx:1399` | Compute level fraction and target breakdown | totalXpGoal |
| Rank curve | Working | `src/lib/utils.ts:13` | Quadratic thresholds, capped progress and rank | XP, goal |
| XP awards and multiplier | Working | `src/context/AppContext.tsx:2933` | Apply streak and active rewards to progression | provider |
| Boss day | Working | `src/pages/Dashboard.tsx:2120` | Surface challenge and deferred bonus | AppContext |
| Live day timeline | Working | `src/components/LiveDayOverlay.tsx:84` | Combine current events, pending work and coach | todos, history |
| Schedule intake | Working | `src/pages/Dashboard.tsx:1492` | Open coach-specific onboarding | OnboardingIntake |
| Routine editor | Working | `src/pages/Dashboard.tsx:1488` | Edit availability and day patterns | ScheduleProfileEditor |
| Weekly review | Partial | `src/components/coach/WeeklyReview.tsx:90` | Compare intended workload to median capacity | srlModel |
| Quick habits | Working | `src/pages/Dashboard.tsx:2841` | Award shortcuts for daily study actions | addXp |
| Session start and stop | Working | `src/pages/Dashboard.tsx:831` | Open focused study or manual logging | timer state |
| Deep-focus display | Working | `src/pages/Dashboard.tsx:1622` | Render overlay and elapsed clock | DeepFocusOverlay |
| Immersive timer | Partial | `src/components/ImmersiveTimer.tsx:119` | Request fullscreen, detect blur, pause or hold to stop | browser lifecycle |
| Focus completion | Working | `src/pages/Dashboard.tsx:868` | Record focus minutes or handle early exit | logFocusSession |
| Practice and lecture logging | Working | `src/components/JeeSessionLogger.tsx:235` | Capture subject, chapter, attempts and outcome | logSession |
| Log duplicate checks | Working | `src/components/JeeSessionLogger.tsx:400` | Compare lecture or task identity | practice data |
| Chapter aggregates | Working | `src/context/AppContext.tsx:3027` | Update chapter statistics and session history | syllabus |
| New tasks | Working | `src/pages/Dashboard.tsx:989` | Build typed task and check duplicates | Todo |
| Today and all tasks | Working | `src/pages/Dashboard.tsx:1447` | Filter visible work by logical day | utils |
| Drag ordering | Working | `src/pages/Dashboard.tsx:311` | Reorder rows after drop | dnd-kit |
| Task row actions | Working | `src/pages/Dashboard.tsx:3715` | Expose priority, toggle, drag and deletion | SortableTodoItem |
| Completion and undo | Partial | `src/pages/Dashboard.tsx:1289` | Apply canonical toggle then propagate changes | taskContract, Google |
| Task deletion | Partial | `src/pages/Dashboard.tsx:1346` | Remove linked event or task and mark local deletion | Google, provider |
| Add-to-calendar option | Working | `src/pages/Dashboard.tsx:3410` | Use shared checkbox across forms | CalendarCheckbox |
| Legacy duplicate checkboxes | Dead Code | `src/pages/Dashboard.tsx:3414` | Constant false blocks also at 3510 and 3582 | replaced by shared checkbox |
| Dashboard backlog list | Working | `src/pages/Dashboard.tsx:3741` | Show actionable backlog and start work | BacklogPlan |
| Calendar preview | Partial | `src/components/StudyCalendar.tsx:253` | Fetch and merge cloud events or show local work | calendar |
| Day navigation and timeline | Working | `src/components/StudyCalendar.tsx:418` | Compute visible days and step dates | date-fns |
| Time scrubber and jump | Working | `src/components/StudyCalendar.tsx:684` | Scroll timeline to requested time | DOM refs |
| Month view | Working | `src/components/StudyCalendar.tsx:2844` | Group events by visible date | calendar model |
| Mobile drawer and desktop sidebar | Working | `src/components/StudyCalendar.tsx:3690` | Mini calendar, progress, filters and upcoming list | responsive CSS |
| Grid selection | Working | `src/components/StudyCalendar.tsx:1670` | Drag to preview a new block | pointer events |
| Move and resize | Partial | `src/components/StudyCalendar.tsx:2028` | Preview geometry, then persist times | pointer events, calendar |
| Calendar task composer | Working | `src/components/StudyCalendar.tsx:3177` | Select subject, chapter and date for a new todo | provider |
| Manual and automatic placement | Partial | `src/components/StudyCalendar.tsx:1299` | Place a selected task or pack unscheduled items | studyBlock |
| Overnight block handling | Partial | `src/lib/studyBlock.ts:264` | Find open intervals and round to slots | local date |
| Corrupt time repair | Broken | `src/lib/studyBlock.ts:110` | Normalize persisted dates and durations | stored tasks |
| Study calendar discovery | Partial | `src/lib/calendar.ts:180` | Match a writable non-primary calendar by name or create | Google API |
| Create and check conflicts | Partial | `src/lib/calendar.ts:267` | Derive missing endpoints, check conflicts, fall back locally | access token |
| Calendar write queue and retry | Partial | `src/lib/calendar.ts:47` | Throttle writes and back off on transient errors | fetch |
| Calendar completion and reschedule | Partial | `src/lib/calendar.ts:531` | Patch event status or start and end | calendarId |
| Calendar deletion and batching | Partial | `src/lib/calendar.ts:552` | Skip local IDs and delete remote events | Google |
| Paged cloud read | Partial | `src/lib/calendar.ts:780` | Accumulate event pages and flag incomplete reads | access token |
| Google Tasks integration | Partial | `src/lib/calendar.ts:670` | Create, patch and delete default-list tasks | Tasks scope |
| Profile schedule preview | Partial | `src/pages/Profile.tsx:282` | Reorder and save proposed schedule | calendar, roadmap |
| Subject navigation | Working | `src/pages/Syllabus.tsx:368` | Select subject and inspect chapters | SyllabusData |
| Chapter heatmap | Working | `src/pages/Syllabus.tsx:385` | Show chapter completion visually | lecture totals |
| Syllabus backlog and forecast | Working | `src/pages/Syllabus.tsx:137` | Derive pending content, weak chapters and pace | practice sessions |
| Lecture and mastery toggles | Partial | `src/pages/Syllabus.tsx:761` | Connect lecture states, homework, DPP and awarded numbers | taskContract |
| Practice and PYQ detail | Working | `src/pages/Syllabus.tsx:653` | Aggregate chapter attempts and correct answers | practiceSessions |
| Missions | Working | `src/pages/Missions.tsx:40` | List eligible work and toggle a quest | level 3 |
| Review session launch | Partial | `src/pages/Missions.tsx:79` | Find or schedule review work | todos |
| Monthly goals | Partial | `src/pages/Protocols.tsx:98` | Create, finish or remove goals | level 4, monthlyGoals |
| Habit calendar | Partial | `src/pages/Protocols.tsx:122` | Edit habits and toggle completed days | habits |
| Daily life metrics | Working | `src/pages/Protocols.tsx:181` | Record sleep and screen time for chart | lifeMetrics |
| Automatic daily target | Working | `src/pages/Protocols.tsx:73` | Compute and apply a daily hours target | goals |
| Spendable XP and repricing | Partial | `src/pages/Store.tsx:102` | Deduct lifetime spend and load dated inventory | level 8 |
| Consumables and cooldown | Working | `src/pages/Store.tsx:293` | Charge cost and apply item effects | XP ledger |
| Permanent rewards | Working | `src/pages/Store.tsx:326` | Buy and equip titles or auras | unlockedItems |
| Timed break passes | Partial | `src/pages/Store.tsx:262` | Create local codes, keep receipts and show external link | Runner Gem |
| Pass copy and disposal | Partial | `src/pages/Store.tsx:235` | Use clipboard and disposed-key records | scoped storage |
| History archive | Working | `src/pages/History.tsx:65` | Group past days and expand details | PlayHistoryEntry |
| Momentum, rewards and ten-day progress | Working | `src/pages/History.tsx:203` | Summarize boss days, rewards and prior results | history |
| History coaching | Partial | `src/pages/History.tsx:618` | Show feedback beside past entries | offline coach |
| Analytics filters | Working | `src/pages/Analytics.tsx:55` | Derive subjects, selected sessions and trends | practiceSessions |
| XP trend and consistency | Working | `src/pages/Analytics.tsx:162` | Build date series and daily intensity data | history, Recharts |
| Contribution skyline | Working | `src/pages/Analytics.tsx:965` | Render interactive canvas columns, labels and themes | ContributionSkyline |
| Mistake and chapter analysis | Working | `src/pages/Analytics.tsx:246` | Group accuracy, mistakes and weak chapters | practiceSessions |
| Recent logs and insights | Working | `src/pages/Analytics.tsx:335` | Group sessions and derive recommendations | history |
| Coach panel | Partial | `src/pages/Analytics.tsx:533` | Render diagnostic summaries and recommendations | AnalyticsCoachSection |
| Plan presets | Working | `src/pages/BacklogHQ.tsx:972` | Choose 60 days, 90 days or target date | quick plan |
| Custom plan wizard | Working | `src/components/backlog/BacklogWizard.tsx:182` | Manage subjects, ordered chapters and workload | BacklogPlan |
| Lecture selection | Working | `src/pages/BacklogHQ.tsx:1718` | Edit chapter content and practice settings | ChapterLectureModal |
| Feasibility and buffer | Partial | `src/lib/backlog/engine.ts:68` | Estimate workload, available days and pressure | settings |
| Daily queue generation | Partial | `src/lib/backlog/engine.ts:226` | Pack subjects and practice into days up to horizon | chapter inputs |
| Roadmap commit | Partial | `src/components/backlog/BacklogWizard.tsx:472` | Turn proposed work into scheduled todos | provider |
| Plan reconstruction | Partial | `src/lib/backlog/engine.ts:619` | Infer chapters and settings from existing work | backlog metadata |
| Progress journey | Working | `src/components/backlog/BacklogProgressJourney.tsx:59` | Compare expected and actual trajectory | completed tasks |
| Daily mission and chapter groups | Working | `src/pages/BacklogHQ.tsx:1264` | Filter plan work by day and subject | roadmap |
| Missed-task recovery | Partial | `src/components/backlog/BacklogMissedModal.tsx:34` | Mark selected work done or preview recalculation | adaptive |
| What-if simulator | Partial | `src/components/backlog/BacklogSimulator.tsx:175` | Project changes and regenerate on apply | simulatePlan |
| Automatic replanning | Broken | `src/lib/backlog/adaptive.ts:31` | Recompute work, dates and replacement tasks | completed lecture numbers |
| Local schedule replacement | Broken | `src/lib/backlog/syncRoadmap.ts:314` | Tombstone unmatched records by date or backlog flag | active and pending lists |
| Google schedule replacement | Broken | `src/lib/backlog/syncRoadmap.ts:680` | Build unmatched deletion set before creation | Calendar |
| Edits during sync | Partial | `src/lib/backlog/syncRoadmap.ts:396` | Merge live edits into returned schedule | timestamps |
| Delete plan | Partial | `src/pages/BacklogHQ.tsx:611` | Remove plan, associated work and calendar links | provider |
| PDF export | Working | `src/lib/backlog/exportPdf.ts:47` | Paginate plan and annotate progress | jsPDF |
| Deterministic coach | Working | `src/lib/coach/engine.ts:41` | Normalize activity, compare baselines and assemble report | coach modules |
| Capacity and trend baselines | Working | `src/lib/coach/baseline.ts:26` | Calculate day-specific median history | normalized days |
| Screen and performance trends | Partial | `src/lib/coach/trends.ts:270` | Calculate temporal trends and alerts | day series |
| Practice classification | Partial | `src/lib/coach/metrics.ts:28` | Compute yield, accuracy and practice distribution | sessions |
| Multiaxis coaching | Working | `src/lib/coach/states.ts:15` | Separate performance, planning, recovery and practice | priority, severity |
| Hypotheses and evidence | Working | `src/lib/coach/diagnostics/hypotheses.ts:33` | Evaluate diagnostic candidates against observed data | evidenceRegistry |
| Sleep tier and recovery overrides | Partial | `src/lib/coach/safety/sleepTier.ts:21` | Classify logged nights and restrict output | validateReport |
| Knowledge tracing | Working | `src/lib/coach/student-model/knowledgeTracing.ts:102` | Update chapter mastery from session evidence | error categories |
| Spaced memory | Partial | `src/components/coach/SpacedMemoryWidget.tsx:56` | Rank chapter recall and plan reviews | retentionModel |
| Mission selection | Working | `src/lib/coach/interventions/missionPlanner.ts:38` | Choose an intervention with evidence and history | strategyCatalog |
| Outcome weighting | Working | `src/lib/coach/interventions/outcomeTracker.ts:32` | Weight previously offered interventions | offer history |
| Report composition and tone | Working | `src/lib/coach/reporting/composeReport.ts:36` | Combine guidance, evidence and actionable mission | tone, validateReport |
| Legacy coaching interface | Working | `src/lib/offlineCoach.ts:8` | Provide feedback and static fallback | offline calculations |
| Coach persistence migration | Dead Code | `src/lib/coach/persistence/migrate.ts:27` | Define migration of stored mentor state | unlinked schema |
| Analysis modal | Dead Code | `src/components/CoachAnalysisModal.tsx:41` | Compare scenarios and offer a mission | unmounted component |
| User-supplied AI key | Partial | `src/components/ai/AiMentorSettingsCard.tsx:54` | Test, save, pause or clear key and cache | aiConfigStore |
| Context snapshot | Partial | `src/lib/ai/studentContextBuilder.ts:213` | Summarize tasks, history, syllabus and coaching | provider |
| Daily AI briefing | Partial | `src/lib/ai/aiMentorClient.ts:183` | Check cache, request report and fall back locally | Gemini |
| Floating mentor | Partial | `src/components/ai/FloatingAIMentor.tsx:435` | Move launcher, open chat and handle focus | useAiMentor |
| Chat and regeneration | Partial | `src/components/ai/FloatingAIMentor.tsx:309` | Submit context and recent turns, retry or copy | AI proxy |
| Bounded conversation history | Working | `src/lib/ai/chatHistoryStore.ts:117` | Prune stored threads and messages by namespace | localStorage |
| Markdown chat display | Working | `src/components/ai/MentorMarkdown.tsx:57` | Render formatted lines, blocks and tables | React |
| AI proxy and model fallback | Partial | `src/lib/server/aiMentorServer.ts:385` | Test models, generate reports, classify provider errors | Google GenAI |
| Identity and achievements | Working | `src/pages/Profile.tsx:713` | Edit name, inspect charts and unlock badges | AppContext |
| Pace configuration | Working | `src/components/GoalPaceSelector.tsx:157` | Choose preset, custom hours or XP | goalPresets |
| Timer preferences | Working | `src/pages/Settings.tsx:395` | Clamp durations and save extended settings | localStorage |
| Notification controls | Partial | `src/pages/Settings.tsx:808` | Request permission and select alert categories | browser or native |
| Reminder scheduling | Partial | `src/hooks/useNotificationScheduler.ts:41` | Poll for motivation, task, block and streak alerts | active app |
| Toast delivery | Working | `src/components/NotificationToastContainer.tsx:22` | Subscribe and dismiss local messages | notifications |
| Device feedback | Partial | `src/hooks/useHaptic.ts:5` | Trigger vibration or platform feedback | haptics |
| Storage inspection | Working | `src/pages/Settings.tsx:159` | Estimate key usage excluding sensitive entries | localStorage |
| Push, deep sync and restore | Partial | `src/pages/Settings.tsx:219` | Request manual cloud reconciliation or restore | Firebase |
| Local persistence | Partial | `src/context/AppContext.tsx:904` | Write active state and queue backups | storage quota |
| Cloud save queue | Partial | `src/lib/firebase.ts:191` | Serialize per-user snapshots and retry on later saves | Firestore |
| Live cloud subscription | Partial | `src/context/AppContext.tsx:2252` | Apply snapshots after login and suppress pending echoes | onSnapshot |
| Cross-tab, resume and network recovery | Partial | `src/context/AppContext.tsx:1987` | Flush, pull and process storage events | browser events |
| Merge and deduplication | Partial | `src/lib/sync/reconciliation.ts:210` | Resolve IDs, timestamps, tombstones and calendar slots | snapshot pair |
| Backup export | Partial | `src/context/AppContext.tsx:3423` | Serialize state and storage values | JSON, Blob |
| Import and validation | Partial | `src/context/AppContext.tsx:3622` | Validate, merge, hydrate and push restored state | backupSchema |
| Account logout | Partial | `src/context/AppContext.tsx:3234` | Persist outgoing data, clear session and restore guest | Firebase |
| Protected reset and deletion | Broken | `src/context/AppContext.tsx:3200` | Reauthenticate where applicable and clear storage | Auth, Firestore |
| Owner-scoped cloud rules | Partial | `firestore.rules:53` | Restrict user documents and bound selected fields | Firebase rules |
| Node health probe | Working | `server.ts:612` | Return service mode without checking providers | Express |
| Serverless API | Partial | `api/index.ts:972` | Dispatch auth, AI and health requests | Vercel |
| Alternate token worker | Partial | `scripts/cloudflare-worker/worker.js:34` | Provide separate exchange and refresh protocol | Wrangler |
| Visual prototypes | Dead Code | `src/components/ui/demo.tsx:6` | Demo plus unlinked lunar, shader and slider modules | UI kit |
| Android back action | Partial | `src/App.tsx:192` | Close help, guard morning review or return to dashboard | Capacitor App |
| Low battery polling | Partial | `src/App.tsx:237` | Change day-boundary poll interval based on charging and battery level | Battery API |
| Scroll-aware navigation | Working | `src/App.tsx:277` | Track direction and hide upper bar when moving down | scroll state |
| Development sync guard | Working | `src/App.tsx:304` | Run idle sync simulations in development | syncTestRunner |
| Idle route warm-up | Working | `src/App.tsx:319` | Import lazy pages on idle or timeout | dynamic import |
| Timer modes | Working | `src/pages/Dashboard.tsx:708` | Choose Pomodoro, deep work or custom duration | extended settings |
| Timer recovery | Partial | `src/components/ImmersiveTimer.tsx:33` | Restore remaining time from session deadline | sessionStorage |
| Strict focus rule | Working | `src/pages/Dashboard.tsx:880` | Reject sessions shorter than 15 minutes in strict mode | elapsed seconds |
| Urgency ordering | Working | `src/pages/Dashboard.tsx:353` | Switch priority sorting off on drag | task order |
| Day, three-day, week and month selection | Working | `src/components/StudyCalendar.tsx:235` | Select calendar viewport and visible dates | view state |
| Return to welcome | Working | `src/pages/Settings.tsx:1239` | Reopen start screen from settings | triggerWelcomeScreen |
| Replay guided tour | Working | `src/pages/Settings.tsx:1250` | Start the complete tour after onboarding | TourProvider |
| Notification frequency and live tests | Partial | `src/pages/Settings.tsx:1013` | Choose delivery pacing and fire test alerts | notifications |
| Scheduled reminders and checkpoints | Partial | `src/App.tsx:1082` | Check daily thresholds and upcoming tasks every minute | Notification permission |
| Audio and haptic preferences | Partial | `src/pages/Settings.tsx:966` | Change feedback settings for reminder delivery | notificationSettings |
| Midway study reminder | Dead Code | `src/lib/notifications.ts:351` | Defines halfway message while scheduler calls only start and end | triggerStudyBlockNotification |
| Push action handling | Partial | `src/hooks/useCapacitorSetup.ts:56` | Register tap listener with no destination action | PushNotifications |
| Pass inventory recovery | Partial | `src/pages/Store.tsx:158` | Rehydrate cloud keys while excluding disposal codes | unlockedItems |

### End-to-end flow and edge states

- **First use.** A guest enters the wizard, sets a name, selects class, target and pace, then chooses dashboard or the guided tour (`src/components/onboarding/NewUserOnboardingWizard.tsx:244`, `src/components/onboarding/NewUserOnboardingWizard.tsx:438`). Returning users go through the meaningful-data check and may see a rollover prompt (`src/lib/sync/reconciliation.ts:105`, `src/App.tsx:1844`). The coach intake is a separate editor, not a second account (`src/pages/Dashboard.tsx:1492`).
- **Daily loop.** Start a timer or create a task, place it on the calendar if desired, complete or undo it, log questions and review the chapter. Today and All filter the same data. Empty lists offer task creation, while late days feed the archive and streak calculation (`src/pages/Dashboard.tsx:989`, `src/pages/Dashboard.tsx:2952`, `src/components/JeeSessionLogger.tsx:235`, `src/context/AppContext.tsx:2857`). The three disabled checkbox fragments are duplicates beside live controls. Restoring them would double the inputs (`src/pages/Dashboard.tsx:3410`).
- **Backlog.** With no plan, choose a preset or wizard. With a plan, inspect daily and chapter views, simulate changes, handle misses, then apply or export. Local-only sync returns early when disconnected. A failed remote listing currently still returns the proposed local replacements (`src/pages/BacklogHQ.tsx:908`, `src/pages/BacklogHQ.tsx:1117`, `src/lib/backlog/syncRoadmap.ts:540`, `src/lib/backlog/syncRoadmap.ts:593`).
- **Progression.** XP unlocks Missions, Protocols and Store. History, Analytics and Profile remain available at level one. Store spend is separate from lifetime XP. The listed rivals are simulated and the shortcut has no matching tab (`src/App.tsx:1284`, `src/pages/Store.tsx:102`, `src/pages/Rivals.tsx:55`).
- **Advice.** Limited data goes through normalization and coverage checks. An absent key or provider failure leaves local guidance available. Chat instead surfaces configuration or network failure. Thread management stays local (`src/lib/coach/normalize.ts:25`, `src/lib/ai/aiMentorClient.ts:189`, `src/lib/ai/aiMentorClient.ts:321`, `src/components/ai/FloatingAIMentor.tsx:519`).
- **Recovery.** Suspense handles lazy pages, ErrorBoundary offers repair or reload, and the offline indicator follows browser connectivity. A null Firestore read can mean denied access or offline state. A missing document has a different sentinel. Settings lets users export, import, restore or reset (`src/App.tsx:2633`, `src/lib/firebase.ts:306`, `src/lib/firebase.ts:329`, `src/pages/Settings.tsx:1144`). Backup isolation and reset scope require the fixes below.

## 4. Errors, Bugs & Restorable Features (With Exact Solutions)

### Diagnostics and limits

Checks ran from a disposable copy using the existing installed dependency tree on Windows, Node 24.15.0, npm 11.12.1, India Standard Time. They did not overwrite the working tree's dist directories. No installation, deployment, account deletion, remote calendar mutation, or Capacitor sync was performed.

| Check | Observed outcome |
|---|---|
| `npm run lint` | Exit 0. This is `tsc --noEmit`, not general ESLint (`package.json:15`). |
| `npm exec --offline -- eslint firestore.rules` | Exit 0, no findings. This preset does not test deployed rules or authorization behavior (`eslint.config.mjs:7`). |
| `npm test` | Exit 1. Vitest 5.1.2, 20 files, 12 passed and 8 failed, 868 passed and 44 failed out of 912 tests, 16.68 s. All failing suites were initially untracked. S180 intentionally logged a network-down warning from `src/lib/backlog/syncRoadmap.ts:594`. The separate history-suite run passed 21 and failed 9 of 30. S145 passed there, so its 122 ms full-run result is load-sensitive. |
| `npm run build` | Exit 0. Vite 6.4.6, 3,505 modules, 41.52 s client build. One empty vendor-react chunk warning (`vite.config.ts:174`). Entry 1,005.91 kB / 289.39 kB gzip, Firebase 715.70 / 175.94, BacklogHQ 555.08 / 165.74, Three 502.37 / 126.25, charts 397.53 / 116.44. Precache 52 entries / 4,658.21 KiB. Server CJS 51.5 kB plus map. Two manifest links appeared in generated HTML. |
| Production HTTP and Chrome | Health returned 200. Clean public paths served the SPA on Express. The .html privacy document worked. Fresh contexts at 390×844 and 1440×900 completed guest setup, chose Go to Dashboard, clicked Syllabus, Analytics, History, Tracker 360, Profile, Settings, Dashboard and Add New Task, then reloaded. No uncaught page error was recorded in that run. External requests and service workers were blocked in this UI smoke. No claim of full visual coverage. |
| Android and binaries | `gradlew.bat --offline --no-daemon :app:testDebugUnitTest :app:assembleDebug` stopped at the corrupt wrapper. A ZIP directory check failed independently. Direct cached Gradle 8.14.3 failed at script compilation on Java 25, unsupported class major 69. 28 of 29 PNGs failed signature validation, including all 26 native PNGs. The reference PNG in public/assets/aistudio passed signature and CRC checks. See H1. |
| Outstanding [UNVERIFIED] | Clean dependency install, real OAuth, Firestore emulator and deployed rules, provider quotas, AI results, external arcade redemption, live push, service-worker upgrade on an installed browser, native compile after repairs, device tests and release signing. |

The failure register preserves Vitest’s own abbreviated value descriptions where applicable. The assertion location leads to the complete fixture. One failed assertion is not necessarily one product defect. Some new tests contradict an existing contract.

#### Full failing assertion register

| Case and expectation | Assertion | Actual comparison from Vitest | Disposition and remedy |
|---|---|---|---|
| S011 Post-Level-100: getXpForLevel(101) should exceed getXpForLevel(100) so Next Rank bar never divides by 1 | `src/__tests__/scenarios/01_xp_level100_and_store.scenarios.test.ts:131` | expected 800000 to be greater than 800000 | Fixture conflict. Keep `src/lib/utils.ts:17` capped and assert `expect(lvl101).toBe(lvl100)` plus 100% at `src/lib/utils.ts:44`. Dashboard already handles max level at `src/pages/Dashboard.tsx:1406`. |
| S038 Store disposing an Arcade Key removes it from unlockedItems permanently across sync | `src/__tests__/scenarios/01_xp_level100_and_store.scenarios.test.ts:355` | expected [ Array(1) ] to not include 'key:XM10-AAAA-BBBB-CCCC:10:1766480000…' | Fixture omits the disposal record written at `src/pages/Store.tsx:249`. Supply `unlockedItems: ["disposed_key:XM10-AAAA-BBBB-CCCC"]` and test filtering at `src/lib/sync/reconciliation.ts:1022`. |
| S046 Returning student whose only task was soft-deleted still shows non-meaningful vs tombstone safety | `src/__tests__/scenarios/02_auth_onboarding_settings.scenarios.test.ts:92` | expected undefined to be true // Object.is equality | H4. Use a fresh deletion and preserve deletion-only snapshots in both merge directions. |
| S064 calculate8HourGoalXp uses same local end-of-day calculation for YYYY-MM-DD as computeDaysRemaining | `src/__tests__/scenarios/02_auth_onboarding_settings.scenarios.test.ts:237` | expected 98 to be 99 // Object.is equality | M1. Use the same end-of-day policy in both calculations. |
| S097 getStandardDateKey converts UTC ISO string for 01:00 AM IST to local calendar day | `src/__tests__/scenarios/03_dashboard_tasks_and_rollover.scenarios.test.ts:228` | expected '2026-12-22' to be '2026-12-23' // Object.is equality | Q1. Preserve literal dates, convert ISO instants to local dates. |
| S127 Multi-device sync — unchecking a task locally with newer updatedAt must NOT revert to completed | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:260` | expected true to be false // Object.is equality | H5. A generic edit timestamp cannot prove intentional undo. Include `uncheckedAt: 5000` in this fixture after adding explicit writers. |
| S128 Multi-device sync — task deduplication prefers completed copy over incomplete duplicate | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:267` | expected [ Array(2) ] to have a length of 1 but got 2 | H6. Preserve completion and event identity when coalescing different IDs. |
| S131 Multi-device sync — deleted habit on phone stays deleted when laptop syncs | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:309` | expected [ { id: 'h_old', …(2) } ] to have a length of +0 but got 1 | H7. Empty arrays cannot encode which entity was removed. Include dated tombstones, then assert zero visible items and one retained deletion. A session deletion UI was not established. |
| S132 Multi-device sync — deleted monthly goal on phone stays deleted when laptop syncs | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:316` | expected [ Array(1) ] to have a length of +0 but got 1 | H7. Empty arrays cannot encode which entity was removed. Include dated tombstones, then assert zero visible items and one retained deletion. A session deletion UI was not established. |
| S133 Multi-device sync — deleted practice session on phone stays deleted | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:323` | expected [ { id: 'ps1', …(7) } ] to have a length of +0 but got 1 | H7. Empty arrays cannot encode which entity was removed. Include dated tombstones, then assert zero visible items and one retained deletion. A session deletion UI was not established. |
| S134 Multi-device sync — unchecking a monthly goal locally stays unchecked on newer sync | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:330` | expected true to be false // Object.is equality | H7. Use `updatedAt: 5000` on the local goal and 1000 on the remote one, and stamp real edits. |
| S135 Multi-device sync — tombstone blocks resurrection even after offline reconnect | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:337` | expected undefined to be true // Object.is equality | The 4000 and 5000 timestamps are milliseconds after the epoch. The retention branch at `src/lib/sync/reconciliation.ts:258` intentionally expires these markers. Use `deletedAt: Date.now() - 1000` for fresh deletion, plus a stale-device resync test under H4. |
| S136 Multi-device sync — tombstone blocks resurrection even when older cloud marked completed | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:344` | expected undefined to be true // Object.is equality | The 4000 and 5000 timestamps are milliseconds after the epoch. The retention branch at `src/lib/sync/reconciliation.ts:258` intentionally expires these markers. Use `deletedAt: Date.now() - 1000` for fresh deletion, plus a stale-device resync test under H4. |
| S144 Multi-device sync — reconciling identical snapshots produces no unexpected cloud upload churn | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:421` | expected true to be false // Object.is equality | A separate replay returned true for the sparse pair and false after one normalization. Assert `const first = reconcileState(snap, snap).mergedState` then `expect(reconcileState(first, first).needsCloudUpload).toBe(false)`. Test sparse migration separately (`src/lib/sync/reconciliation.ts:944`, `src/lib/sync/reconciliation.ts:1062`). |
| S145 Multi-device sync — 500-day continuous history merges quickly (&lt;100ms) | `src/__tests__/scenarios/04_continuous_tracking_365d_and_history.scenarios.test.ts:428` | expected 122 to be less than 100 | Load-sensitive performance assertion. Keep the 500-entry correctness check and measure repeated isolated samples under P2 in Section 5. |
| S146 Empty 0-chapter plan should NOT be graded 98/100 COMFORTABLE as if backlog is solved | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:88` | expected 'COMFORTABLE' not to be 'COMFORTABLE' // Object.is equality | H8. Distinguish empty, truncated and overdue plans and calculate projection from real packing. |
| S149 targetDailyMinutes=0 behaves identically between calculateMetrics and generateRoadmap | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:133` | expected '2026-12-01' to be '2026-12-08' // Object.is equality | H8. Distinguish empty, truncated and overdue plans and calculate projection from real packing. |
| S150 targetDailyMinutes=1440 (24h/day) caps roadmap day load to 16h/day matching calculateMetrics | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:143` | expected 1440 to be less than or equal to 1080 | H8. Distinguish empty, truncated and overdue plans and calculate projection from real packing. |
| S154 Massive 100-chapter plan (1500+ lectures) must NOT silently drop chapters past day 730 | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:216` | expected 730 to be 1500 // Object.is equality | H8. Distinguish empty, truncated and overdue plans and calculate projection from real packing. |
| S157 When projectedCompletionDate &gt; deadlineDate, bufferDaysRemaining or overdue days should report &gt;0 overdue | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:245` | expected 0 to be greater than 0 | H8. Distinguish empty, truncated and overdue plans and calculate projection from real packing. |
| S162 reconstructPlanFromTodos recovers plan metadata without fabricating fake Lecture 1 for practice-only chapter | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:299` | expected 1 to be +0 // Object.is equality | Q2. Preserve an empty lecture set. |
| S171 Chapter with lecturesRemaining=10 (no selectedLectures) retains Lecs 8-10 after completing 1-3 and recalculating | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:399` | expected [ 4, 5, 6, 7 ] to deeply equal [ 4, 5, 6, 7, 8, 9, 10 ] | H3. Carry remaining identities through recalculation. |
| S172 Returning 60 days past a 30-day deadline with EXTEND_DEADLINE extends from today, not past deadline | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:409` | expected false to be true // Object.is equality | Q3. Start the extension from the later of deadline and today. |
| S173 detectMissedBacklogTasks detects legacy backlog tasks missing backlogPlanId | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:422` | expected [] to have a length of 1 but got +0 | M2. Bind a legacy item only if ownership is unambiguous. |
| S174 Recalculating Plan A must NOT tombstone incomplete tasks belonging to Plan B | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:439` | expected true not to be true // Object.is equality | C1. Keep personal and foreign-plan work. |
| S177 buildTodosFromRoadmapPreservingProgress must NOT tombstone non-backlog personal tasks in window | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:475` | expected true not to be true // Object.is equality | C1. Keep personal and foreign-plan work. |
| S179 Unchecking a task while Google Calendar sync is in flight must stay unchecked after merge | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:503` | expected true to be false // Object.is equality | H5. Explicit post-start undo wins over stale completion. |
| S180 syncScheduleWithRoadmap fails closed without deleting todos when calendar fetch errors | `src/__tests__/scenarios/05_tracker360_backlog.scenarios.test.ts:529` | expected false to be true // Object.is equality | C1. Cloud abort currently still returns locally replaced items. |
| S193 Same-day sleep entry in history + sleepLastNight must NOT double-count today as 2 nights (2x 5.8h != RED) | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:116` | expected 'RED' to be 'AMBER' // Object.is equality | Q4. Deduplicate the current date before evaluating nights. |
| S204 retentionModel with past examDate should NOT force mastered chapter half-life down to 1.0d | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:242` | expected 1 to be greater than 1 | Q5. Apply a cap only when the exam is still ahead. |
| S206 First-ever retrieval on a brand-new chapter (lastRetrievalDate=null) expands gently, not 3.8x | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:271` | expected 6.5920000000000005 to be less than 3 | M3. Unknown recall is treated as a failed retrieval. |
| S209 checkPlanningFeasibility warns cleanly on unrealistic 12h plan for 4h student without NaN | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:300` | expected 'Planned load (NaNh) exceeds 1.2x medi…' not to contain 'NaN' | Q6. Check finite inputs before interpolation. |
| S210 Mock Test task (3h) must NOT be misclassified as 80% passive lectures | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:320` | expected 0.8 to be less than 0.5 | Q7. Classify test hours explicitly. |
| S215 computeTrends screenEscalating is false when screen time drops from 8h down to 5.1h | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:382` | expected true to be false // Object.is equality | Q8. Separate absolute duration from slope. |
| S229 2-subject deep study day (5h Physics+Math) at 20% accuracy should surface LOW_ACCURACY_WARNING | `src/__tests__/scenarios/06_analytics_and_coach_engine.scenarios.test.ts:584` | expected 'STABLE' to be 'LOW_ACCURACY_WARNING' // Object.is equality | Assertion addresses the wrong axis. Use `expect(rep.explanation.states.practice).toBe("LOW_ACCURACY_WARNING")`. See `src/lib/coach/states.ts:69` and `src/lib/coach/types.ts:347`. |
| S236 AI telemetry recognizes overdue non-backlog tasks from last week | `src/__tests__/scenarios/07_ai_mentor_and_backend_security.scenarios.test.ts:136` | expected +0 to be 1 // Object.is equality | Q9. The prompt already includes the rolled-over tasks, the structured summary omits them. |
| S260 POST /api/ai/mentor rejects body without Content-Type header (should be 415) | `src/__tests__/scenarios/07_ai_mentor_and_backend_security.scenarios.test.ts:420` | expected 400 to be 415 // Object.is equality | M4. The mock supplies a parsed body without framing headers. Enforce the same contract for parsed input and real HTTP. |
| S270 getActiveStudyBlock prioritizes backlogPlan block over scheduleProfile | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:69` | expected '06:00' to be '16:00' // Object.is equality | M2. Existing implementation prioritizes profile. Make the plan override explicit for plan scheduling only. |
| S271 getActiveStudyBlock ignores legacy unscoped LEVELUP_SCHEDULE_PROFILE when UID-scoped exists | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:78` | expected '23:00' not to be '23:00' // Object.is equality | H2. Ignore unowned legacy profiles after namespace selection. |
| S272 sanitizeAndHealTodos fixes NaN durationMinutes without leaving NaN in task | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:85` | expected false to be true // Object.is equality | M5. Normalize invalid duration and recompute invalid end from valid start. |
| S273 sanitizeAndHealTodos preserves valid startTime even when endTime is corrupt | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:93` | expected undefined to be '2026-12-23T10:00:00' // Object.is equality | M5. Normalize invalid duration and recompute invalid end from valid start. |
| S274 sanitizeAndHealTodos removes inverted endTime &lt; startTime cleanly | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:101` | expected 1798007400000 to be greater than 1798014600000 | M5. Normalize invalid duration and recompute invalid end from valid start. |
| S276 calculateNextAvailableStudySlot at 02:00 AM (3AM rollover) respects logical day for overnight block | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:115` | expected 1797960600000 to be greater than or equal to 1797971340000 | M5. Use the actual overnight interval across midnight. |
| S286 createCalendarEvent with specificStartTime and no specificEndTime preserves startTime | `src/__tests__/scenarios/08_calendar_and_studyblock.scenarios.test.ts:228` | expected '' to contain '2026-12-28T15:30:00' | Fixture uses purged web localStorage credentials (`src/lib/firebase.ts:468`). Start-only input is already handled at `src/lib/calendar.ts:290`. Assert `result.startTime` on the local fallback at `src/lib/calendar.ts:317` or mock getAccessToken and compare parsed epoch milliseconds of the POST body. |

### 4A. Effortless Quick Wins & Restorable Features (Fixable in Under 5 Minutes)

These 21 small edits are estimated at under five minutes each, excluding checks. Minus lines show current code and plus lines supply replacements. The solutions in this report have not been applied to the app.

**Q1 · Local date keys.** `src/context/AppContext.tsx:457` matches the UTC prefix of timestamp strings, bypassing the local conversion below it. Test S097 in a positive-offset timezone.

```diff
- const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
+ const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
```

**Q2 · Invented first lecture.** `src/lib/backlog/engine.ts:705` turns practice-only recovery into one lecture. Preserve the empty list.

```diff
- const lecs = c.lectures.length > 0 ? c.lectures.sort((a, b) => a - b) : [1];
+ const lecs = [...c.lectures].sort((a, b) => a - b);
```

**Q3 · Expired deadline extension.** `src/lib/backlog/adaptive.ts:59` adds days to a long-past date. For normalized YYYY-MM-DD inputs use the current planning boundary.

```diff
- effectiveDeadline = addDaysToDate(plan.settings.deadlineDate, extraDaysNeeded);
+ const base = plan.settings.deadlineDate > referenceDate
+   ? plan.settings.deadlineDate : referenceDate;
+ effectiveDeadline = addDaysToDate(base, extraDaysNeeded);
```

**Q4 · Duplicate current night.** `src/lib/coach/engine.ts:80` appends today's observation after taking seven records. S193 counts two dates as three samples, triggering `src/lib/coach/safety/sleepTier.ts:45`.

```diff
- const nights = normalized.dailyHistory.slice(-7).map((d) => ({
+ const nights = normalized.dailyHistory
+   .filter(d => normalized.sleepLastNight === null || d.date !== currentDate)
+   .slice(normalized.sleepLastNight === null ? -7 : -6).map((d) => ({
```

**Q5 · Old exam suppresses memory interval.** `src/lib/coach/student-model/retentionModel.ts:61` clamps all past dates to one day. Skip expired horizons.

```diff
- if (examDate) {
+ if (examDate && examDate > today) {
```

**Q6 · NaN in weekly feedback.** `src/lib/coach/student-model/srlModel.ts:94` formats unchecked numeric inputs. Return a distinct invalid-input state first.

```diff
- const capacityLimit = Math.round(1.2 * medianCapacityForDayType * 10) / 10;
+ if (![plannedHours, medianCapacityForDayType].every(n => Number.isFinite(n) && n >= 0)) {
+   return { feasible: false, plannedHours: 0, capacityLimit: 0, ratio: 0,
+     warning: "Enter valid study hours and capacity." };
+ }
+ const capacityLimit = Math.round(1.2 * medianCapacityForDayType * 10) / 10;
```

**Q7 · Mock tests classified as mostly passive.** `src/lib/coach/metrics.ts:86` leaves tests uncategorized so the 0.8 fallback at line 103 wins.

```diff
- typeLower.includes("practice") ||
+ typeLower.includes("practice") || typeLower === "test" ||
+ typeLower === "mock test" ||
```

**Q8 · High screen time mislabeled as rising.** `src/lib/coach/trends.ts:300` and `src/lib/coach/trends.ts:342` combine distinct signals. Keep a rising flag strictly slope-based.

```diff
- screenEscalating: currentScreen > 5,
+ screenEscalating: false,
@@
- const screenEscalating = screenSlope > 0.4 || currentScreen > 5;
+ const screenEscalating = screenSlope > 0.4;
```

**Q9 · Summary and AI prompt disagree.** `src/lib/ai/studentContextBuilder.ts:258` excludes rolled tasks, then line 468 recovers them for the prompt only. Reuse that disjoint set at `src/lib/ai/studentContextBuilder.ts:576`.

```diff
- overdue,
+ overdue: [...overdue, ...rolledOverOverdue],
```

**Q10 · Wrong XP remaining.** `src/App.tsx:2301` and `src/App.tsx:2436` use the default goal even after a custom setup. Apply to both occurrences.

```diff
- xpReq = getXpForLevel(tab.requiredLevel);
+ xpReq = getXpForLevel(tab.requiredLevel, totalXpGoal);
```

**Q11 · Swipes ignore locked tabs.** `src/App.tsx:1298` and `src/App.tsx:1305` call the unguarded navigator at line 655. Guard that shared entry. Check the tour at low levels too.

```diff
  const handleTabChange = (tabId: string) => {
+   const target = tabs.find(t => t.id === tabId);
+   if (!target) return;
+   if (levelRef.current < target.requiredLevel) {
+     showToast(target.label + " unlocks at Level " + target.requiredLevel);
+     return;
+   }
    vibrate(HAPTIC_PATTERNS.TAP);
```

**Q12 · Inert Rivals shortcut.** `src/App.tsx:1213` requests an ID absent at `src/App.tsx:1292`. The existing page uses synthetic scores (`src/pages/Rivals.tsx:55`). If restoring it, label the simulation and use the already imported Target icon. Level 1 is a proposed product choice.

```diff
+ { id: "rivals", label: "Rivals (simulated)", icon: Target, requiredLevel: 1 },
  { id: "settings", label: "Settings", icon: SettingsIcon, requiredLevel: 1 },
```

**Q13 · Duplicate install manifests.** `index.html:24` competes with `vite.config.ts:118`. Remove the manual link and retain the generated manifest. Verify one link after build.

```diff
- <link rel="manifest" href="/manifest.json" />
  <meta name="theme-color" content="#000000" />
```

**Q14 · Empty vendor output.** `vite.config.ts:174` forces a React chunk with no payload in this build. Let Rollup group those modules, then compare entry sizes.

```diff
- 'vendor-react': ['react', 'react-dom'],
  'vendor-motion': ['motion'],
```

**Q15 · Android fixture package.** `android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java:24` still expects the template ID. Use `android/app/build.gradle:7`.

```diff
- assertEquals("com.getcapacitor.app", appContext.getPackageName());
+ assertEquals("com.levelupstudy.app", appContext.getPackageName());
```

**Q16 · First paint theme mismatch.** `index.html:17` respects the OS, while `src/App.tsx:474` defaults to dark and reads storage without a guard. Reuse the early theme decision.

```diff
- const [isDarkMode, setIsDarkMode] = useState(() =>
-   localStorage.getItem("theme") === "light" ? false : true,
- );
+ const [isDarkMode, setIsDarkMode] = useState(() =>
+   typeof document !== "undefined" && document.documentElement.classList.contains("dark"),
+ );
```

**Q17 · Public documents resolve to the app.** `server.ts:652` falls into the wildcard. `vite.config.ts:149` also allows the worker to route clean URLs to the shell. Mirror `vercel.json:71`. Keep .html links available offline.

```diff
  app.use(express.static(distPath));
+ for (const page of ['home', 'privacy', 'terms']) {
+   app.get('/' + page, (_req, res) => res.sendFile(path.join(distPath, page + '.html')));
+ }
  app.get('*', (req, res) => {
```

```diff
  navigateFallbackDenylist: [
+   /^\/(?:home|privacy|terms)\/?(?:\?|$)/,
```

**Q18 · Missing notification icons.** `src/App.tsx:1099`, lines 1109, 1123 and 1165 request /icon.png. `src/lib/notifications.ts:246` defaults to another absent asset. Use the included `public/favicon.svg:1` in both paths.

```diff
- icon: "/icon.png",
+ icon: "/favicon.svg",
@@
- icon: options.icon || '/favicon.ico',
+ icon: options.icon || '/favicon.svg',
```

**Q19 · Battery listener leak.** `src/App.tsx:230` attaches two listeners without disposal. A delayed battery promise can finish after an unmount. Replace the whole effect at lines 230–246 with the added block below.

```diff
- useEffect(() => {
-   const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
+ useEffect(() => {
+   const nav = navigator as Navigator & { getBattery?: () => Promise<EventTarget &
+     { charging: boolean, level: number }> };
+   if (!/iPhone|iPad|iPod|Android/i.test(nav.userAgent) || !nav.getBattery) return;
+   let disposed = false;
+   let detach = () => {};
+   void nav.getBattery().then(b => {
+     if (disposed) return;
+     const update = () => setIsPowerSaver(!b.charging && b.level <= 0.2);
+     update();
+     b.addEventListener("levelchange", update);
+     b.addEventListener("chargingchange", update);
+     detach = () => {
+       b.removeEventListener("levelchange", update);
+       b.removeEventListener("chargingchange", update);
+     };
+   }).catch(() => {});
+   return () => { disposed = true; detach(); };
+ }, []);
```

**Q20 · Timer identity collisions.** `src/components/ImmersiveTimer.tsx:29` and line 33 share one key across accounts and turn task zero into a general timer. Import the namespace helper and reuse one key. At `src/pages/Dashboard.tsx:870` match the callback's string-or-number contract from `src/components/ImmersiveTimer.tsx:13` and accept zero at line 893.

```diff
+ import { getActiveStorageNamespace } from "@/lib/utils";
@@
- const timerStorageKey = `active_immersive_timer_${taskId || 'general'}`;
+ const timerStorageKey = JSON.stringify(["active_immersive_timer", getActiveStorageNamespace(), taskId ?? null]);
@@
- const saved = sessionStorage.getItem(`active_immersive_timer_${taskId || 'general'}`);
+ const saved = sessionStorage.getItem(timerStorageKey);
```

```diff
- taskId: number | null,
+ taskId: number | string | null,
@@
- if (taskId) {
+ if (taskId != null) {
```

**Q21 · Late reminder conflicts with recovery.** `src/App.tsx:1122` urges students to delay sleep despite the recovery path at `src/lib/coach/engine.ts:247`. Replace that body with a rescheduling option.

```diff
- body: `You still have ${uncompletedToday} task${uncompletedToday === 1 ? "" : "s"} remaining today. Don't go to sleep until you finish them.`,
+ body: `Remaining tasks today — ${uncompletedToday}. Move unfinished work to your next study block and keep your planned bedtime.`,
```

**Restoration boundaries.** `src/pages/Strategy.tsx:5` and `src/pages/HallOfFame.tsx:35` lack routing. To expose them intentionally, add the following beside `src/App.tsx:96`, add entries beside `src/App.tsx:1292` and add matching cases before the default at `src/App.tsx:1562`. Keep them out of production until product content and simulated standings are reviewed. The three constant-false forms on Dashboard already have replacements. The coach analysis modal, UI prototypes and persistence migration are listed in Section 3 and should not be mounted indiscriminately.

```tsx
const Strategy = lazy(() => import("./pages/Strategy"));
const HallOfFame = lazy(() => import("./pages/HallOfFame"));
```

```tsx
{ id: "strategy", label: "Strategy", icon: Target, requiredLevel: 1 },
{ id: "hall", label: "Local standings", icon: Target, requiredLevel: 1 },
```

```tsx
case "strategy": return <Strategy />;
case "hall": return <HallOfFame />;
```

### 4B. Critical, High & Medium Bugs

Severity reflects potential loss, reach and recovery cost. Reproductions involving sync below use fake providers or disposable fixtures only. There are **2 critical, 8 high and 12 medium** findings in this section. Counts group related causes and do not count every failing assertion as a separate defect.

#### C1 · Critical · Unrelated local work can be removed

**Evidence and reproduction.** `src/lib/backlog/syncRoadmap.ts:97` includes all matches. Lines 314 and 375 tombstone by date, undated visibility or any backlog marker. Place one personal task in a plan window, then preview the result of rebuilding the same day. S177 finds it deleted. Even an incomplete Calendar read returns changed lists at `src/lib/backlog/syncRoadmap.ts:593`. Consumers commit before checking the abort flag (`src/pages/BacklogHQ.tsx:185`, `src/pages/Profile.tsx:376`, `src/components/StudyCalendar.tsx:794`). Existing tests explicitly expect broad replacement (`src/lib/backlog/syncRoadmap.test.ts:154`).

**Repair.** Make non-destructive merge the default. Put this shared predicate next to `src/lib/backlog/syncRoadmap.ts:73`.

```ts
export function ownedByPlan(t: Todo, planId: string): boolean {
  return Boolean(planId && t.isBacklogTask && t.backlogPlanId === planId);
}
```

1. At line 97 filter candidates with `.filter(t => ownedByPlan(t, planId) && !t.isDeleted)` before sorting. Retain completed unmatched records. Replace both deletion conditions with `if (ownedByPlan(t, planId) && !t.completed)`. Pass `planId: string` as the last parameter at line 343 and `backlogPlan.id` at line 528. Update direct test callers.
2. For the incomplete branch at line 598 return `finalTodos: todos, finalPendingTasks: pendingTasks ?? [], deletedLocalCount: 0, deletedPendingCount: 0` in place of the corresponding properties. In each caller handle `result.abortedDueToFetchError` before setters or saves. Show the fetch error and return. Keep explicitly chosen local-only edits separate.
3. Audit plan replacement outside the helper. Use the same ownership test in `src/components/backlog/BacklogWizard.tsx:497`, `src/pages/BacklogHQ.tsx:491`, `src/pages/BacklogHQ.tsx:617` and `src/components/backlog/BacklogSimulator.tsx:200` using the previous plan's ID. Require confirmation for replacement of that plan. Validate personal, foreign, completed, pending and undated cases plus S174, S177 and S180.

#### C2 · Critical · Unowned Calendar events enter the deletion queue

**Evidence and reproduction.** Discovery selects a writable non-primary calendar by display name (`src/lib/calendar.ts:216`). A successful listing includes unfiltered events (`src/lib/calendar.ts:829`). Sync adds unmatched in-window events and linked IDs (`src/lib/backlog/syncRoadmap.ts:680`, `src/lib/backlog/syncRoadmap.ts:692`, `src/lib/backlog/syncRoadmap.ts:702`) and calls batch delete at line 714 before creating replacements. In a fake listing add a personal appointment in the study calendar. Its ID is eligible. This does not imply deletion from the primary calendar. See the existing expectation at `src/lib/backlog/syncRoadmap.test.ts:263`.

**Repair.** Immediately replace the entire deletion-candidate collection at lines 678–709 with `const googleIdsToDelete = new Set<string>()` until positive ownership exists. Disable the parallel plan-delete paths identified in C1. For the permanent fix:

1. Persist the newly created calendar ID per Google account. Ask the user to select a calendar for legacy links. Never adopt a namesake silently.
2. Extend both event factories at `src/lib/calendar.ts:348` and `src/lib/calendar.ts:463` to write private `levelupPlanId` and `levelupTaskId` alongside `levelupManaged` for roadmap events. Pass the identifiers from `src/lib/backlog/syncRoadmap.ts:738`. Never infer ownership from title, date, or a client-supplied event ID alone.
3. After successful listing and successful creation of replacements, intersect confirmed removals with fetched ownership. Import `isLevelUpManagedEvent` from `../calendar`. Use the following inside the sync function after C1. If the preview changes, cancel and show the new diff.

```ts
const removed = new Set([...deletedTodos, ...newlyTombstonedPending]
  .filter(t => ownedByPlan(t, backlogPlan.id) && t.deletedAt === syncNowMs)
  .map(t => String(t.id)));
const candidates = gcalEvents.filter(ev =>
  ev.id && !keptGoogleIds.has(ev.id) && ev.status !== 'cancelled' &&
  ev.eventType !== 'birthday' && isLevelUpManagedEvent(ev) &&
  ev.extendedProperties?.private?.levelupPlanId === backlogPlan.id &&
  removed.has(ev.extendedProperties.private.levelupTaskId)
);
```

4. Require an explicit confirm step for those candidates only. Mock incomplete paging, failed creation, unrelated events, duplicates, cancellations and retries. Assert zero delete calls on every failure or missing marker.

#### H1 · High · Native release input is corrupt

**Evidence and reproduction.** `android/gradlew.bat:77` and `android/gradlew:216` invoke the broken `android/gradle/wrapper/gradle-wrapper.jar`. ZIP parsing reports bad central-directory magic. All 26 native PNGs identified in Section 2 plus `public/app-icon.png` and `public/logo.png` have invalid signatures. The two public files begin with the UTF-8 replacement bytes EF BF BD before PNG. The web manifest currently uses SVG (`public/manifest.json:13`). Binary files have byte offsets instead of source lines.

**Repair.** Use a verified JDK 21 installation consistent with `android/app/capacitor.build.gradle:5`. In a scratch Gradle project with an empty settings.gradle use a trusted Gradle 8.14.3 distribution to run `gradle wrapper --gradle-version 8.14.3 --distribution-type all`. Compare against `android/gradle/wrapper/gradle-wrapper.properties:3` and replace the damaged JAR from verified output. Restore the 28 images from known-good binary originals or regenerate each density from approved source artwork. Replacing only the signature cannot restore lost bytes. Add `*.png binary` and `*.jar binary` to .gitattributes, verify PNG decode and JAR listing, then run `npm run build:android` and `.\android\gradlew.bat -p android :app:testDebugUnitTest :app:assembleDebug`. After Q15 run instrumentation on a test device. Source artwork and signing [UNVERIFIED].

#### H2 · High · Backup and reset cross account boundaries

**Evidence and reproduction.** In a disposable browser store two scoped schedule profiles, export the first, and inspect keys only. `src/context/AppContext.tsx:3488` excludes other primary snapshot prefixes but still includes other namespaces' settings, plans and store data. Lines 3449–3472 also read legacy unscoped keys where Store uses `src/pages/Store.tsx:19`. Import reinstalls arbitrary missing non-denied keys (`src/context/AppContext.tsx:3684`). Reset clears every user's storage and native preferences (`src/context/AppContext.tsx:3223`). The same unscoped fallback can affect task placement (`src/lib/studyBlock.ts:194`).

**Repair.** Remove the storage enumeration at lines 3487–3505, the free-form dump property at line 3602 and the hydration loop at lines 3684–3689. Keep explicit validated fields and remap them to the current UID. Ignore legacy dumps during import and reconciliation (`src/lib/sync/backupSchema.ts:696`, `src/lib/sync/reconciliation.ts:939`). Use only `localStorage.getItem(getActiveScheduleProfileKey())` at `src/lib/studyBlock.ts:193`. Remove unscoped extended-settings fallbacks at `src/lib/utils.ts:161`, `src/context/AppContext.tsx:1891`, `src/pages/Dashboard.tsx:847` and `src/pages/Settings.tsx:432`. Run the owner-aware migration once at `src/context/AppContext.tsx:734`. Read store keys using the same exported helper as Store. Before signing out, capture the outgoing UID and key list. Replace global clear with per-key removal.

```ts
const keys = getScopedStorageKeys(activeUidRef.current);
const owned = [keys.primary, keys.backup, keys.vault, keys.backlogPlan,
  keys.scheduleProfile, keys.extendedSettings, keys.appStartDate,
  getActiveTourCompletedKey(keys.namespace),
  ...["store_items", "store_items_last_reset", "arcade_purchased_keys",
      "arcade_issued_codes"].map(k => k + "_" + keys.namespace)];
```

After successful account action, remove each key from localStorage and, on native, await `Preferences.remove({ key })`. Use the existing AI and chat clear helpers with the captured namespace, including guests. Remove their unconditional legacy-key cleanup when a different namespace owns legacy data (`src/lib/ai/aiConfigStore.ts:38`, `src/lib/ai/chatHistoryStore.ts:231`). Clear only this session's auth markers and reset the active pointer to guest. Test A → B → export → reset B → return A on both platforms, comparing the retained account byte for byte.

#### H3 · High · Recalculation loses lecture IDs and other plans

**Evidence and reproduction.** `src/lib/backlog/adaptive.ts:110` subtracts completed count and `src/lib/backlog/engine.ts:246` regenerates from 1. After completing 1–3 of 10, deduplication at `src/lib/backlog/adaptive.ts:145` leaves 4–7. Lines 176–180 also tombstone incomplete tasks from another plan.

**Repair.** Replace line 113 with the first two statements below, then replace the partition at lines 175–180 with the second block. Keep the explicit selection branch. Validate repeated recalculation with non-contiguous completions.

```ts
remainingSelectedLectures = Array.from({ length: totalEnrolled }, (_, i) => i + 1)
  .filter(n => !completedLectureNumbers.has(n));
remainingLecs = remainingSelectedLectures.length;
```

```ts
const replace = (t: Todo) => !t.isDeleted && !t.completed &&
  t.isBacklogTask === true && t.backlogPlanId === plan.id;
const preservedTodos = currentTodos.filter(t => !t.isDeleted && !replace(t));
const tombstonedOldBacklog = currentTodos.filter(t => t.isDeleted || replace(t))
  .map(t => t.isDeleted ? t : { ...t, isDeleted: true, deletedAt: nowMs, updatedAt: nowMs });
```

#### H4 · High · Deletion-only snapshots can be overwritten

**Evidence and reproduction.** `src/lib/sync/reconciliation.ts:113` intentionally ignores deleted todos for onboarding. Lines 769–779 reuse this decision to skip cloud merging, and `src/context/AppContext.tsx:2170` can upload the live local copy immediately. A stale laptop can therefore revive the phone's only removed task. Independently, the 30-day expiry at `src/lib/sync/reconciliation.ts:258` makes a retained offline copy unsafe after compaction.

**Repair.** Separate “has study activity” from “has synchronization evidence.” Export this predicate from reconciliation and import it in AppContext.

```ts
export function hasSyncEvidence(s: any): boolean {
  return hasMeaningfulUserData(s) || Boolean(s?.backlogPlanDeletedAt) ||
    ["todos", "pendingTasks", "loggedTasksToday", "habits", "monthlyGoals", "practiceSessions"]
      .some(k => Array.isArray(s?.[k]) && s[k].some((v: any) => v?.isDeleted || v?.deletedAt));
}
```

Use it for both sides of the merge at `src/lib/sync/reconciliation.ts:764` and cloud write/read gates at `src/context/AppContext.tsx:1913`, `src/context/AppContext.tsx:2006`, `src/context/AppContext.tsx:2030`, `src/context/AppContext.tsx:2166`, `src/context/AppContext.tsx:2268`, `src/context/AppContext.tsx:2294` and `src/context/AppContext.tsx:3706`. Apply the same rule to local candidate selection and vault persistence at `src/context/AppContext.tsx:843`, `src/context/AppContext.tsx:911` and `src/context/AppContext.tsx:1656`. Keep the onboarding heuristic unchanged. Persist compact ID/deletedAt records before removing full tombstones. Check those records before accepting older live IDs. Test deletion-only state in both directions at one hour and 31 days and preserve explicit later recreation under a new ID.

#### H5 · High · An intentional undo disappears after sync

**Evidence and reproduction.** `src/lib/sync/reconciliation.ts:280` reads uncheckedAt. The writers at `src/lib/taskContract.ts:95`, `src/lib/taskContract.ts:259` and `src/context/AppContext.tsx:2422` clear completion dates without setting that evidence. `src/lib/backlog/syncRoadmap.ts:417` ORs a stale completion into a newer local undo.

**Repair.** Add `uncheckedAt?: number` to `src/context/AppContext.tsx:186` and preserve a validated finite value in backups. At the first writer add `uncheckedAt: nextCompleted ? undefined : now,` and at the second use `uncheckedAt: markCompleted ? undefined : now,`. In updateTask clear uncheckedAt on completion and assign now on undo. Keep xpAwarded sticky. In the live merge, immediately after line 412 insert:

```ts
if (live && !live.completed && (live.uncheckedAt ?? 0) > syncStartedAtMs &&
    (live.uncheckedAt ?? 0) > (st.completedAt ?? 0)) {
  return { ...st, ...live, completed: false, completedAt: undefined,
    completedDate: undefined, xpAwarded: Boolean(live.xpAwarded || st.xpAwarded),
    calendarEventId: live.calendarEventId || st.calendarEventId };
}
```

Preserve the existing completion preference when there is no explicit undo. Add the same dated undo evidence to S179. Exercise both update orders and a second completion without duplicate XP.

#### H6 · High · Deduplication drops progress or leaves duplicates

**Evidence and reproduction.** `src/lib/sync/reconciliation.ts:325` groups remote event IDs separately from the slot path at line 332. S128 produces two copies when only one has an event. Within one bucket, the first insertion wins even if the later one has completion evidence. A 20-minute rounded slot is insufficient proof of identity.

**Repair.** Index event ID and normalized subject, title, exact start and plan identity for every active task. Store indices rather than a seen flag. First match equal real event IDs. Otherwise allow an exact slot match only if at most one side has a remote ID and both represent the same logical task. Preserve distinct real IDs and ambiguous tasks. Merge the winning pair using the completion and undo resolver at `src/lib/sync/reconciliation.ts:280`, keep any valid event link, OR the award flags and replace the array entry. Retain the losing ID as a deduplication alias without deleting its linked event. Test reversed input order, separate same-title tasks, different plans and two providers.

#### H7 · High · Habit and goal deletions return from another device

**Evidence and reproduction.** `src/pages/Protocols.tsx:118` and `src/pages/Protocols.tsx:154` filter out records while `src/lib/sync/reconciliation.ts:527` and `src/lib/sync/reconciliation.ts:599` merge by union. A goal toggle at `src/pages/Protocols.tsx:113` lacks the per-item timestamp compared at line 619. Delete locally, then merge the old record from a second device.

**Repair.** Add optional `updatedAt`, `deletedAt` and `isDeleted` to Habit and MonthlyGoal (`src/context/AppContext.tsx:166`, `src/context/AppContext.tsx:180`). Use the helper below for both delete setters. Capture `const now = Date.now()` outside the setter. Stamp goal toggles with updatedAt and retain deletion markers in validated backups and cloud data.

```ts
function markRemoved<T extends { id: string }>(rows: T[], id: string, now: number) {
  return rows.map(row => row.id === id
    ? { ...row, isDeleted: true, deletedAt: now, updatedAt: now } : row);
}
```

Use `setMonthlyGoals(prev => markRemoved(prev, id, now))` and its setHabits equivalent. Filter deleted rows for display, totals and coach inputs only. Test both merge orders with real IDs and timestamps. Use the same contract for any future practice-session delete action (`src/lib/sync/reconciliation.ts:411`).

#### H8 · High · Incomplete plans look feasible

**Evidence and reproduction.** Metrics clamp minutes at `src/lib/backlog/engine.ts:129` while generation uses truthiness at lines 228 and 385. The estimator counts pooled minutes at line 176, but the packer respects indivisible tasks at line 420. Empty workload can score comfortable, overdue buffer is clamped at line 191, and line 516 stops at 730 days then returns partial work. S154 schedules only 730 of 1,500 lectures.

**Repair.** Retain the safety ceiling. Use one capacity rule at lines 125, 129, 181, 228 and 385 for every configured day.

```ts
const capacityMinutes = (raw: unknown, fallback = 240) =>
  Math.min(960, Math.max(30, Math.round(finiteOr(raw, fallback))));
```

1. Use the normalized target as the fallback for absent weekday/weekend overrides. Clamp surge separately. If a task cannot fit a day, explicitly split it by supported type or surface an unscheduled reason.
2. Extract queue packing into a pure function of subjects and settings. Return days, leftover task IDs and reason. Derive dates and signed slack from its final day instead of a second pooled-minute simulation. Add an empty status to `src/lib/backlog/types.ts:49`, render it at `src/pages/BacklogHQ.tsx:726` and disable apply for empty or partial plans.
3. At `src/components/backlog/BacklogWizard.tsx:472` and `src/pages/BacklogHQ.tsx:177` require every input item to be accounted for before replacing any plan. Update S154 to assert scheduled plus unscheduled equals 1,500 and a partial plan cannot commit. Test zero minutes, 24 hours, overrides, deadline exceeded and all-empty inputs.

#### M1 · Medium · Different goal deadlines

**Impact.** An identical date gives different goals from `src/context/AppContext.tsx:663` and `src/lib/goalPresets.ts:118`. One excludes the last date, the other counts time to its end. S064 observed 98 versus 99 days.

**Repair.** Adopt inclusive local calendar days as the product rule for date-only deadlines. Extract a single date-only helper using the two UTC-noon calculations at `src/context/AppContext.tsx:661` and `return Math.max(1, Math.round((endUtcNoon - todayUtcNoon) / 86400000) + 1)`. Call it from both functions, using the supplied override when present and the same logical date otherwise. Keep timestamp inputs on their precise-time path. Freeze the clock for same-day, next-day, expired and rollover tests and update conflicting exclusive-day expectations together.

#### M2 · Medium · Ambiguous scheduling precedence

**Impact.** `src/lib/studyBlock.ts:180` chooses the profile first while S270 expects the plan. `src/lib/backlog/adaptive.ts:22` rejects legacy tasks with no plan ID. A user may see a different schedule from the active plan or miss older work.

**Repair.** When a plan is explicitly being scheduled and supplies both endpoints, use that pair. Otherwise choose a complete profile window, then scoped storage, then defaults. Do not mix endpoints. Replace lines 180–188 with:

```ts
const settings = backlogPlan?.settings;
const windowSource = settings?.studyBlockStart && settings?.studyBlockEnd
  ? settings : scheduleProfile;
let startStr = windowSource?.studyBlockStart || undefined;
let endStr = windowSource?.studyBlockEnd || undefined;
```

During plan reconstruction (`src/lib/backlog/engine.ts:619`), attach a missing plan ID only when a unique chapter and task signature match (`src/lib/backlog/signature.ts:80`). List ambiguous records for manual assignment. Change S173 to test migrated and ambiguous cases separately. Blind assignment would reintroduce C1.

#### M3 · Medium · First retrieval is over-weighted

**Impact.** At `src/lib/coach/student-model/retentionModel.ts:47`, unavailable recall is replaced by zero. S206 expands a new 1.6-day interval to 6.592 days after one session.

**Repair.** Keep `const R = retrievability(s, today)`. At line 53 use `h = R === null ? h : h * (1 + ALPHA * M * (1 - R))`. Preserve lastRetrievalDate assignment at line 69. This proposes no expansion before a second dated observation. Verify first, same-day and delayed review separately.

#### M4 · Medium · API media type discrepancy

**Impact.** `api/index.ts:495` recognizes request bodies by transport headers even after the runtime has parsed a body. In S260 the handler proceeds to validation and returns 400 instead of 415. Express accepts +json in the gate but parses only its configured default at `server.ts:402`. Live proxy framing [UNVERIFIED].

**Repair.** In assertJsonContentType type the argument as `IncomingMessage & { body?: unknown }` and replace the body calculation. At `server.ts:402` match the accepted media types in the parser. Test empty logout separately from nonempty raw, parsed and vendor JSON requests.

```ts
const hasBody = Number(req.headers['content-length'] || 0) > 0 ||
  Boolean(req.headers['transfer-encoding']) ||
  (req.body !== undefined && req.body !== null && req.body !== '');
```

```ts
app.use(express.json({ limit: '512kb', type: ['application/json', 'application/*+json'] }));
```

#### M5 · Medium · Invalid, overlapping or past study slots

**Impact.** `src/lib/studyBlock.ts:121` rounds NaN, lines 147–153 clear both endpoints if one is bad and never compare order, line 307 ignores the prior logical date after midnight, and line 356 can force an occupied slot when a day is full.

**Repair.** Before the normalization guard compute these values, include `badDuration || badEnd` in the guard and use the new endpoints instead of bothValid.

```ts
const badDuration = t.durationMinutes != null &&
  (!Number.isFinite(t.durationMinutes) || t.durationMinutes <= 0);
const duration = Number.isFinite(t.durationMinutes) && t.durationMinutes > 0
  ? Math.max(15, Math.round(t.durationMinutes)) : 60;
const startMs = cleanStart ? Date.parse(cleanStart) : NaN;
const badEnd = Number.isFinite(startMs) &&
  (!cleanEnd || !Number.isFinite(Date.parse(cleanEnd)) || Date.parse(cleanEnd) <= startMs);
const repairedEnd = badEnd ? formatLocalISO(new Date(startMs + duration * 60000)) : cleanEnd;
```

Return `startTime: cleanStart || undefined, endTime: cleanStart ? repairedEnd : undefined, durationMinutes: duration` on repair. At line 307 remove `isTargetToday &&` from the offset check so yesterday's 23:00–08:00 interval includes 02:00. Replace lines 348–360 with a typed no-space result if `candidateStart + taskDuration > windowEndMins`, otherwise use `const finalStartMins = candidateStart`. Narrow that result before every caller uses startTime (`src/App.tsx:561`, `src/pages/Dashboard.tsx:1057`, `src/pages/Dashboard.tsx:1223`, `src/components/StudyCalendar.tsx:1304`, `src/components/StudyCalendar.tsx:1385`, `src/context/AppContext.tsx:3756`, `src/lib/calendar.ts:298`). Offer the next day or leave unscheduled. Assert no overlap and no silent backdating.

#### M6 · Medium · Superseded cloud promises never settle

**Impact.** `src/lib/firebase.ts:273` and `src/lib/firebase.ts:281` cancel the only timer holding a previous resolver. Two saves within 400 ms leave the first promise pending. `src/context/AppContext.tsx:1915` also clears dirty state without checking whether another local edit followed the request.

**Repair.** Add this map at module scope, then replace the immediate/debounce branches after line 271 with the second snippet. Keep one processSaveQueue worker per UID. Drain pending waiters with false on logout. Only clear a dirty flag for a matching save generation and UID, using a per-user sequence incremented on mutation at `src/context/AppContext.tsx:1875`.

```ts
const saveWaiters = new Map<string, Array<(ok: boolean) => void>>();
```

```ts
const previous = userSaveTimers.get(userId);
if (previous) clearTimeout(previous);
return new Promise<boolean>(resolve => {
  const waiting = saveWaiters.get(userId) ?? [];
  waiting.push(resolve);
  saveWaiters.set(userId, waiting);
  const flush = async () => {
    userSaveTimers.delete(userId);
    const batch = saveWaiters.get(userId) ?? [];
    saveWaiters.delete(userId);
    let ok = false;
    try { ok = await processSaveQueue(userId); }
    finally { for (const finish of batch) finish(ok); }
  };
  if (immediate) void flush().catch(() => {});
  else userSaveTimers.set(userId, setTimeout(() => void flush().catch(() => {}), 400));
});
```

At `src/lib/firebase.ts:199` return a failed result on account change instead of breaking with success still true. Test immediate-after-delayed, cancellation, rejection and account switching with fake timers.

#### M7 · Medium · Cloud growth and deletion lifecycle

**Impact.** `src/lib/firebase.ts:223` writes a merged user document containing growing history and task data. The count limits in `firestore.rules:48` cannot ensure a document fits the [Firestore 1 MiB limit](https://firebase.google.com/docs/firestore/quotas). `firestore.rules:64` also allows arbitrary first-level owner subcollections while deletion at `src/lib/firebase.ts:1283` removes the parent only. [Firestore documents that subcollections survive parent deletion](https://firebase.google.com/docs/firestore/manage-data/delete-data). Actual document sizes and existing subcollections [UNVERIFIED].

**Repair.** Measure serialized bytes before queueing, show a persistent local-only state on size rejection and retain export access. Treat JSON bytes as an estimate. Remove raw dumps under H2. For the current single-document design replace the wildcard grants at `firestore.rules:64` with `allow read, write: if false;` inside the match, after inventorying deployed consumers. Before splitting storage, introduce explicit owner-only paths for versioned daily history and sessions with bounded fields, paging and a tested privileged recursive cleanup job. Copy and compare counts and daily totals before switching reads. Keep an idempotent deletion status so failed auth deletion can resume safely (`src/lib/firebase.ts:1284`). Test owner, other user, malformed input and partial deletion in the emulator.

#### M8 · Medium · AI key retention and disclosure

**Impact.** `src/lib/ai/aiConfigStore.ts:132` persists a user-supplied API key in origin-readable storage. Lines 139–143 swallow storage failure and return the cleaned value. Settings may report success (`src/components/ai/AiMentorSettingsCard.tsx:67`). The proxy receives the key and study context (`src/lib/ai/aiMentorClient.ts:218`, `src/lib/ai/aiMentorClient.ts:355`). The provider disclosure at `public/privacy.html:151` does not explain this Gemini workflow. No live secret compromise or script injection was demonstrated. See [OWASP browser storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html).

**Repair.** Default to a session-memory key indexed by active namespace. Replace persistent reads and writes at `src/lib/ai/aiConfigStore.ts:119` and line 127 with a module map, drop old scoped key values on migration, clear the map on account change and remove at line 146. Keep only opt-in settings and nonsecret cache on disk. Before activation, disclose the provider, fields, key handling and how to disable and erase chat. Make the two save handlers at `src/components/ai/AiMentorSettingsCard.tsx:54` and line 92 report actual availability. Test reload, blocked storage, switch, clear, import/export and disabled mode. Preserve credential exclusions at `src/lib/sync/backupSchema.ts:7`.

#### M9 · Medium · Deployment-dependent API routing

**Impact.** `firebase.json:32` falls through to HTML for API URLs. The web client at `src/lib/ai/aiConfigStore.ts:108` uses same-origin requests. Native AI chooses Vercel, while OAuth fallback at `src/lib/firebase.ts:926` uses a relative path. A static-only host or native local origin may therefore return HTML or fail during a JSON request. Live destination [UNVERIFIED].

**Repair.** Pick a single supported web deployment. For Vercel keep `vercel.json:71` and run both route contract suites against it. For Firebase Hosting add an actual deployed HTTPS function rewrite for `/api/**` before the SPA and export shared handlers without starting a listener. If no backend is configured, explicitly disable offline consent and cloud AI on that host. On native provide one validated HTTPS API base to all four auth requests (`src/lib/firebase.ts:440`, lines 584, 926 and 988) and the AI client. Keep the native sign-in path. Verify callback origin, native registration, cookie behavior and token refresh with test accounts. Do not embed a server secret in the app.

#### M10 · Medium · Coach receives incompatible data shapes

**Impact.** `src/lib/coach/adapters/appContextAdapter.ts:126` outputs hours, sleep and screen. `src/lib/coach/engine.ts:131` passes these into `src/lib/coach/trends.ts:280` which reads hoursStudied, sleepTime and screenTime. Historical inputs silently fall back to default values. The profile stores usualWakeTime (`src/lib/coach/student-model/profile.ts:11`), but the engine reads wakeTime from a weekday map (`src/lib/coach/engine.ts:184`). Saved wake time may be ignored.

**Repair.** Replace the history argument at line 132 with:

```ts
normalized.dailyHistory.filter(d => d.date !== currentDate).map(d => ({
  date: d.date, hoursStudied: d.hours, sleepTime: d.sleep,
  screenTime: d.screen, isMissed: d.hours === null
})),
```

Add a separate optional `usualWakeTime?: string` to the input and adapter at `src/lib/coach/types.ts:184` and `src/lib/coach/adapters/appContextAdapter.ts:51`. Pass it through at line 169. Send the profile's weeklyDayTypes as scheduleProfile and its usualWakeTime as the separate field at `src/lib/coach/engine.ts:234`. Use `normalized.usualWakeTime ?? "06:00"` at line 184. Test a non-default schedule, two different historical slopes and a duplicate current date.

#### M11 · Medium · Reminder controls diverge across delivery paths

**Impact.** The shell runs a minute heartbeat (`src/App.tsx:1082`) alongside the 30-second scheduler (`src/hooks/useNotificationScheduler.ts:139`). Both can notify near the same task. A silent request suppresses the in-app chime at `src/lib/notifications.ts:198`, but lines 229 and 248 consult sound alone. The scheduler helpers at line 323 omit sound preferences entirely. Push opens have an empty callback (`src/hooks/useCapacitorSetup.ts:56`).

**Repair.** At `src/lib/notifications.ts:192` replace the destructuring with `const { body = '', type = 'general' } = options` and `const sound = options.sound !== false && !options.silent`. Pass `sound: settings.soundEnabled` through the trigger functions and apply the same value to device notification delivery. On Android select a separate low-importance, vibration-off channel for muted alerts at `src/lib/notifications.ts:123`. Move the heartbeat rules into the scheduler. Deduplicate by account, task, start and phase before dispatch. Move permission requests from automatic startup (`src/App.tsx:1077`, `src/hooks/useCapacitorSetup.ts:61`) to the permission control at `src/pages/Settings.tsx:808`. For a push tap, navigate only to a validated local task belonging to the active account, otherwise show Dashboard. Test two intervals, silent mode, focus mode, denied access and login switching.

#### M12 · Medium · Chat storage cap measures characters

**Impact.** `src/lib/ai/chatHistoryStore.ts:52` defines a byte budget. At line 125 the code compares serialized string length. Multi-byte text may exceed the intended limit. A lone oversized message escapes the pruning loop at line 141.

**Repair.** Use `const encoder = new TextEncoder()` before the loop and `while (encoder.encode(serialized).byteLength > MAX_THREAD_JSON_BYTES && bounded.length > 0)` as its condition. At line 141 return an explicit storage-limit error for a single remaining oversize message. Catch it at the save boundary (`src/lib/ai/chatHistoryStore.ts:81`), keep the unsaved text available in memory and offer copy/export in `src/components/ai/FloatingAIMentor.tsx:562`. Run the fallback at line 99 through the same byte check and propagate failure instead of silently accepting the second write. Test Hindi text, emoji, one oversized turn and quota failures.

**Other review boundaries.** The two time-label DOM writes and duration markup at `src/components/StudyCalendar.tsx:2023`, `src/components/StudyCalendar.tsx:2577` and `src/components/StudyCalendar.tsx:2597` interpolate formatting results. The review did not establish an executable user-controlled HTML path. Public Firebase client configuration alone is not evidence of a leaked server credential. `src/lib/server/authSecurity.ts:40` escapes callback data and `firestore.rules:74` denies unmatched paths. These observations do not certify deployed controls.

## 5. Best Changes & High-Impact Positive Upgrades

### 1. UI/UX & Responsiveness Polish

- **U1 · Make replacement explicit.** In the shared sync preview at `src/pages/Profile.tsx:353`, `src/pages/BacklogHQ.tsx:141` and `src/components/StudyCalendar.tsx:758` show three independently counted lists for additions, changes and removals. Default removal to off. On mobile place confirmation above the safe-area inset and restore focus to the original control after dismissal. Test at 320, 390, 768 and 1440 px with keyboard and touch.
- **U2 · Unify navigation.** Route taps, swipes, help shortcuts and tour jumps through Q11. Give the active panel an accessible name and test the two tab lists at `src/App.tsx:2305` and `src/App.tsx:2440`. Add an alternative to pointer resizing using start/end fields at `src/components/StudyCalendar.tsx:2543`. Check reduced motion against `src/index.css:408`.
- **U3 · Surface durable save status.** At `src/components/OfflineIndicator.tsx:12` show “saved on device”, “waiting for cloud”, “saved to cloud” or “action required” from queue outcomes, with a last-confirmed time. Keep a retry action available after network recovery (`src/context/AppContext.tsx:2355`).

### 2. Performance & Speed

- **P1 · Reduce startup work.** The entry imports Dashboard and the generated HTML preloads charts and Firebase. Move StudyCalendar, the full logger and weekly review behind lazy boundaries at `src/pages/Dashboard.tsx:3946`, `src/pages/Dashboard.tsx:2836` and `src/pages/Dashboard.tsx:1484`. Gate the actual component mount on open state. Preserve draft data across closing. Replace unconditional route warming at `src/App.tsx:319` with intent-based imports. Require a smaller measured entry than 289.39 kB gzip and compare first-interaction time on throttled mobile. Revisit broad precaching at `vite.config.ts:147` only with an offline smoke test.
- **P2 · Budget reconciliation.** `src/lib/sync/reconciliation.ts:61` sorts and normalizes objects recursively and line 1063 serializes both sides. Normalize immutable slices once per revision. Keep timestamp evidence for conflict resolution. Run five warm-ups then 30 isolated 500-day merges, recording median and p95 separately from correctness. The current S145 timing alone cannot establish a production regression.
- **P3 · Isolate high-frequency state.** Profile consumers of `src/context/AppContext.tsx:4057` during a timer tick and task toggle. Split stable actions, auth/sync status and large analytical data into separately memoized contexts. Verify a timer update does not redraw the skyline (`src/components/ui/contribution-skyline.tsx:650`).

### 3. Architecture & Maintainability

- **A1 · One API implementation.** Extract body validation, model selection, application errors and OAuth configuration from `api/index.ts:494` and `server.ts:388` into side-effect-free modules under src/lib/server. Keep Express and Vercel as adapters. Run the same fixture matrix on both. Move startup out of the import path used by `src/server/googleAuth.ts:1`.
- **A2 · One source of domain rules.** Keep task mutation in `src/lib/taskContract.ts:45` and replace separate update paths at `src/context/AppContext.tsx:2411`. Bring `src/lib/storePricing.ts:9` and `src/pages/Store.tsx:13` under one tested implementation. Check the differing rival score scale at `src/lib/rivals.ts:11` and `src/pages/Rivals.tsx:42` before adopting either. Introduce a typed persisted snapshot and versioned migration at `src/context/AppContext.tsx:944`.
- **A3 · Make release checks reproducible.** Review and track the currently untracked scenario sources with their support modules. Add explicit rule lint and a clean-install smoke job at `package.json:9`. Replace the hardcoded screenshot and browser paths at `scripts/_probe.mjs:3` and `scripts/_probe.mjs:16` with environment or test-runner output settings. The probe imports playwright-core, which is absent from the declared direct dependencies.

### 4. Security & Reliability

- **R1 · Narrow data boundaries.** Implement H2 and M7–M9. Remove the catch-all environment scans at `server.ts:117` and `api/index.ts:309` after mapping active credentials to explicit names. Require a stable independent session secret in production at `server.ts:230` and `api/index.ts:660`. Keep origin checks and error redaction in both handlers.
- **R2 · Release packaging.** Vite copies planning material from `public/assets/aistudio/implementation_plan__2__02140834.md:1` and the other three documents in the register. Move these four out of public after confirming no inbound links are required. Assert none ship in dist. Scope the optional Worker's wildcard configuration at `scripts/cloudflare-worker/wrangler.toml:6` to the intended host or leave it undeployed. Confirm the configured origin is also checked by the handler.
- **R3 · Recovery and observability.** Replace silent success assumptions with typed results for permission, offline, missing and validation failures at `src/lib/firebase.ts:329`. Retain the dirty snapshot after failure. Record operation, duration and category without identifiers, request bodies or credentials. A production console-only signal is removed at `vite.config.ts:160`.

### 5. High-Value Missing Features

| Addition | Starting point and acceptance test |
|---|---|
| Undoable plan changes | Before `src/lib/backlog/syncRoadmap.ts:499` save the previous local revision and a diff. Roll back without touching unrelated tasks. Remote changes require a separate preview. |
| Conflict and recovery center | Combine `src/pages/Settings.tsx:219` with merge diagnostics from `src/lib/sync/reconciliation.ts:715`. Show unresolved edits and let users export both versions before deciding. |
| Realistic capacity planner | Extend `src/components/backlog/BacklogSimulator.tsx:32` with a list of unscheduled work, spare minutes and first feasible finish date. No item disappears when changing capacity. |
| Explainable study advice | Link a recommendation to dated evidence and a later result using `src/lib/coach/evidence/evidenceRegistry.ts:1` and `src/lib/coach/interventions/outcomeTracker.ts:25`. Let students dismiss or correct inputs before the next review. |

### Impact vs. Effort Matrix

| Priority | Impact and effort | Work |
|---|---|---|
| **Do Immediately** | High impact, low effort | Pause C1/C2 destructive operations, block broad reset until H2 is scoped, fix Q1–Q11 and Q17, isolate H1 release assets and stop distribution of broken native builds. |
| **Plan Next** | High impact, medium/high effort | Complete C1/C2 ownership and preview, H1–H8 integrity repairs, M1–M12, U1/U3, P1/P2, A1–A3 and R1–R3. Deliver rollback and conflict recovery before expanding automatic sync. |
| **Polish Later** | Nice-to-have after the release gates | Optional Q12 prototype, U2 interaction refinements, P3 render isolation, capacity and coaching explanations. Q13–Q16 and Q18–Q21 are small release hygiene edits. |

## 6. Honest App Rating Scorecard (1–10)

The score is a product judgment on this working tree. A passing build cannot override a reproducible data-loss path. Weights favor dependable study records and release safety.

| Dimension | Weight | Score / 10 | Evidence |
|---|---:|---:|---|
| Core Functionality & Stability | 20% | 6 | Guest flow and 868 tests pass. Replanning loses work (`src/lib/backlog/adaptive.ts:113`). |
| Code Quality & Architecture | 15% | 5 | Useful pure engines, but 4,063 lines in the provider and duplicated HTTP behavior (`src/context/AppContext.tsx:1269`, `api/index.ts:972`). |
| UI/UX & Cross-Device Responsiveness | 15% | 7 | Both browser widths completed the smoke. Navigation and timeline gestures need consistent alternatives (`src/App.tsx:1298`, `src/components/StudyCalendar.tsx:2543`). Native UX [UNVERIFIED]. |
| Performance & Optimization | 10% | 6 | Route splitting and caching are present. Large entry and repeated serialization remain (`vite.config.ts:169`, `src/lib/sync/reconciliation.ts:1062`). |
| Security & Data Integrity | 20% | 4 | Owner checks and sensitive-key filters help, but plan replacement and backup scope remain unsafe (`firestore.rules:53`, `src/context/AppContext.tsx:3488`). |
| Error Handling & Edge Cases | 10% | 6 | Render recovery and AI fallback exist. Save promises and partial fetches have unresolved paths (`src/lib/firebase.ts:281`, `src/lib/backlog/syncRoadmap.ts:593`). |
| Polish & Production Readiness | 10% | 4 | Native wrapper cannot start, test suite is red and public routes vary by host (`android/gradlew.bat:77`, `server.ts:653`). |
| **OVERALL APP RATING (Weighted Average / 10)** | **100%** | **5.4** | **(120 + 75 + 105 + 60 + 80 + 60 + 40) / 100** |

## 7. Publish Readiness Verdict

**NOT READY TO PUBLISH**

- Plan application can delete personal tasks and unrelated appointments in the selected study calendar (C1, C2).
- Backup export and account reset are broader than the active user (H2).
- Synchronization can reverse deletions and deliberate edits. Large plans can silently omit work (H3–H8).
- The web build passes but the scenario run has 44 failures and the native wrapper cannot launch (Section 4, H1).
- Live identity, storage, AI and native delivery remain [UNVERIFIED] (M7–M9).

### Pre-Launch Blocker Checklist

- [ ] Disable unsafe replacement until C1/C2 pass the fake-calendar matrix, including abort, retry and no unowned deletes. Verify all three entry points.
- [ ] Pass cross-user backup, restore, logout and reset tests on guest plus two accounts (H2). Verify active account deletion and recovery after partial failure (M7).
- [ ] Prove no missing lectures, accidental duplicates, deleted-record resurrection or double XP on offline reconnect (H3–H8). Settle every queued promise (M6).
- [ ] Resolve all 44 assertions through fixes or documented contract changes. Run all 20 suites on a fresh checkout with the scenario files included. Require lint, rules checks and build to pass.
- [ ] Verify both widths, keyboard and touch gating, rollover, full study blocks, timezones, clean public URLs and installed-worker navigation (Q1–Q11, Q17, M1–M5).
- [ ] Confirm the deployed API target, exact OAuth redirects, origin policy and cookie renewal. Run owner/other-user emulator checks. Verify key handling, privacy disclosures and opt-out before enabling AI (M7–M9).
- [ ] Verify coaching with distinct dates, saved wake time, invalid metrics and non-default schedules (Q4–Q9, M10).
- [ ] Restore and verify release binaries, regenerate web assets from the reviewed revision and pass debug, instrumentation and signed release smoke checks before Android distribution (H1, Q15).
- [ ] Inspect the built public directory for unintended documents. Verify the chosen manifest, incident logging and an export-based recovery drill (Q13, R2, R3).

### Post-Launch Roadmap Checklist

- [ ] Add undo history and per-record conflict review beyond the minimum safe sync preview (U1, U3).
- [ ] Measure and reduce initial transfer, merge time and provider re-renders (P1–P3).
- [ ] Consolidate HTTP adapters and duplicated policies under shared tests (A1, A2).
- [ ] Add feasible-date simulations and evidence-linked coach feedback (Section 5).
- [ ] Decide whether to publish clearly labeled simulated rivals or retire that route (Q12).
