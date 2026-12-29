import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const DEFAULT_SOURCE = 'C:/Users/pc/Downloads/Life OS 2027/Life OS 2027.html';
const sourcePath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_SOURCE;
const outDir = path.join(ROOT, 'public', 'life-os');
const assetsDir = path.join(outDir, 'assets');
const stylesDir = path.join(outDir, 'styles');
const jsDir = path.join(outDir, 'js');

if (!fs.existsSync(sourcePath)) {
  console.error(`Source HTML not found: ${sourcePath}`);
  process.exit(1);
}

fs.mkdirSync(assetsDir, { recursive: true });
fs.mkdirSync(stylesDir, { recursive: true });
fs.mkdirSync(jsDir, { recursive: true });

const html = fs.readFileSync(sourcePath, 'utf8');

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'font/woff2': 'woff2',
  'font/woff': 'woff',
  'image/svg+xml': 'svg',
};

const assetByHash = new Map();
const usedNames = new Set();
let seq = 0;

function extractBase64(text, relativePrefix) {
  return text.replace(/data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=]+)/g, (match, mime, b64) => {
    const ext = MIME_TO_EXT[mime.toLowerCase()];
    if (!ext) return match;
    const buf = Buffer.from(b64, 'base64');
    // Keep tiny inline assets (< 512 bytes) intact to avoid needless HTTP requests
    if (buf.length < 512) return match;
    const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
    let filename = assetByHash.get(hash);
    if (!filename) {
      seq += 1;
      if (ext === 'jpg' && buf.length > 400000) {
        filename = 'photo-desktop.jpg';
      } else if (ext === 'jpg' && buf.length > 80000) {
        filename = 'photo-mobile.jpg';
      } else if (ext === 'woff2') {
        filename = `font-${String(seq).padStart(2, '0')}-${hash}.woff2`;
      } else {
        filename = `asset-${String(seq).padStart(2, '0')}-${hash}.${ext}`;
      }
      if (usedNames.has(filename)) {
        filename = `asset-${String(seq).padStart(2, '0')}-${hash}.${ext}`;
      }
      usedNames.add(filename);
      assetByHash.set(hash, filename);
      fs.writeFileSync(path.join(assetsDir, filename), buf);
    }
    return `${relativePrefix}${filename}`;
  });
}

function mustReplace(src, target, replacement, label) {
  if (!src.includes(target)) {
    throw new Error(`Patch anchor missing for [${label}]: ${target.slice(0, 120)}`);
  }
  return src.replace(target, () => replacement);
}

// 1. Extract and patch CSS
const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
if (!styleMatch) throw new Error('No <style> block found in source HTML.');
let css = extractBase64(styleMatch[1], '../assets/');

// Append subtle styles for the embedded LevelUp return button & synced badge
css += `

/* ---------- LevelUp Study integration ---------- */
.rail-back {
  color: var(--ac) !important;
  opacity: .92;
  margin-bottom: .35rem;
  border: 1px solid rgba(var(--rgb), .26) !important;
  background: rgba(var(--rgb), .08) !important;
}
.rail-back:hover {
  opacity: 1;
  background: rgba(var(--rgb), .18) !important;
  border-color: rgba(var(--rgb), .48) !important;
}
.lu-tag {
  display: inline-flex;
  align-items: center;
  gap: .28rem;
  margin-left: .45rem;
  padding: .1rem .42rem;
  border-radius: 999px;
  font-size: .68rem;
  font-weight: 600;
  letter-spacing: .02em;
  color: var(--second);
  background: rgba(var(--rgb), .16);
  border: 1px solid rgba(var(--rgb), .28);
  vertical-align: middle;
}
`;
fs.writeFileSync(path.join(stylesDir, 'life-os.css'), css, 'utf8');

// 2. Extract and patch JS scripts
const scriptNames = [
  '00_dates.js',
  '01_slip.js',
  '02_parse.js',
  '03_change.js',
  '04_ics.js',
  '05_train.js',
  '06_fuel.js',
  '07_kit.js',
  '08_store.js',
  '09_glass.js',
  '10_water.js',
  '11_shell.js',
  '12_body_paths.js',
  '13_body_fig.js',
  '14_sparks.js',
  '15_edit.js',
  '16_training_home.js',
  '17_covers.js',
  '18_life_home.js',
  '19_supps.js',
  '20_reading.js',
  '21_streaks_people.js',
  '22_today.js',
  '23_workout.js',
  '24_week.js',
  '25_more.js',
  '26_food_progress.js',
  '28_boot.js',
];

const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
if (scripts.length !== scriptNames.length) {
  throw new Error(`Expected ${scriptNames.length} scripts, found ${scripts.length}.`);
}

scripts.forEach((rawJs, idx) => {
  const filename = scriptNames[idx];
  let js = extractBase64(rawJs, './assets/');

  if (filename === '08_store.js') {
    // Account-scoped storage namespace from query string ?ns=<namespace>
    js = mustReplace(
      js,
      "var KEY = 'lifeOS.v1', REV = 'lifeOS.v1.rev', BAD = 'lifeOS.v1.damaged', VERSION = 1;",
      [
        "var NS = (function () {",
        "    try {",
        "      var q = new URLSearchParams(window.location.search).get('ns') || '';",
        "      if (q === 'guest' || /^[A-Za-z0-9_-]{3,128}$/.test(q)) return q;",
        "    } catch (e) {}",
        "    return '';",
        "  })();",
        "  var BASE_KEY = NS ? ('lifeOS.v1:' + NS) : 'lifeOS.v1';",
        "  var KEY = BASE_KEY, REV = BASE_KEY + '.rev', BAD = BASE_KEY + '.damaged', VERSION = 1;",
      ].join('\n'),
      '08_store namespace keys',
    );
    // Allow INR rupee symbol alongside existing currencies
    js = mustReplace(
      js,
      "b.profile.money = ['$', '\\u20ac', '\\u00a3', ''].indexOf(p.money) >= 0 ? p.money : null;",
      "b.profile.money = ['$', '\\u20ac', '\\u00a3', '\\u20b9', ''].indexOf(p.money) >= 0 ? p.money : null;",
      '08_store INR currency',
    );
    // Preserve custom emit reason (e.g. 'levelup-sync') to prevent echo loops
    js = mustReplace(
      js,
      "if (!opts || !opts.silent) emit('change');",
      "if (!opts || !opts.silent) emit(opts && opts.why ? opts.why : 'change');",
      '08_store emit why',
    );
    // Expose namespace on WP.store for shell & bridge
    js = mustReplace(
      js,
      '    normalize: normalize',
      '    ns: NS,\n    baseKey: BASE_KEY,\n    normalize: normalize',
      '08_store expose ns',
    );
    // Fix storage event clear check when namespaced
    js = mustReplace(
      js,
      "if (e.key === KEY || e.key === REV || e.key === null) { if (e.key === null) { state = blank(); rev = 0; emit('remote'); } else if (sync()) emit('remote'); }",
      "if (e.key === KEY || e.key === REV || e.key === null) { if (e.key === null) { state = blank(); rev = 0; emit('remote'); } else if (sync()) emit('remote'); }",
      '08_store storage event',
    );
  }

  if (filename === '11_shell.js') {
    // Namespace sessionStorage typing drafts and reminder keys
    js = mustReplace(
      js,
      "var TYPING = 'lifeOS.v1.typing', words = {};",
      "var TYPING = ((WP.store && WP.store.baseKey) || 'lifeOS.v1') + '.typing', words = {};",
      '11_shell typing key',
    );
    js = mustReplace(
      js,
      "localStorage.getItem('lifeOS.v1.reminded')",
      "localStorage.getItem(((WP.store && WP.store.baseKey) || 'lifeOS.v1') + '.reminded')",
      '11_shell reminded get',
    );
    js = mustReplace(
      js,
      "localStorage.setItem('lifeOS.v1.reminded', JSON.stringify(seen));",
      "localStorage.setItem(((WP.store && WP.store.baseKey) || 'lifeOS.v1') + '.reminded', JSON.stringify(seen));",
      '11_shell reminded set',
    );
    // Add subtle return button in rail when embedded inside LevelUp Study
    js = mustReplace(
      js,
      "h('button.rail-settings', { type: 'button', 'data-view': 'settings', title: 'Settings', onclick: function () { go('settings'); } }, icon('settings'), h('span', { text: 'Settings' })));",
      [
        "h('button.rail-settings', { type: 'button', 'data-view': 'settings', title: 'Settings', onclick: function () { go('settings'); } }, icon('settings'), h('span', { text: 'Settings' })),",
        "      (window.parent && window.parent !== window) ? h('button.rail-back', { type: 'button', title: 'Back to LevelUp Habits', 'aria-label': 'Back to LevelUp Habits', 'data-fk': 'lu-back', onclick: function () { if (WP.bridge && WP.bridge.close) WP.bridge.close(); } }, icon('left'), h('span', { text: 'LevelUp' })) : null);",
      ].join('\n'),
      '11_shell return button',
    );
    // Guard against reload loop when embedded under bridge control
    js = mustReplace(
      js,
      "if (why === 'remote' && !S.get().profile.setup && !S.get().items.length) { location.reload(); return; }",
      "if (why === 'remote' && !S.get().profile.setup && !S.get().items.length && !(window.parent && window.parent !== window)) { location.reload(); return; }",
      '11_shell remote reload guard',
    );
    // Skip onboarding when opened embedded in LevelUp Study (bridge immediately hydrates profile)
    js = mustReplace(
      js,
      'if (!s.profile.setup && !s.items.length && !s.goals.length && !s.habits.length) WP.welcome();',
      'if (!(window.parent && window.parent !== window) && !s.profile.setup && !s.items.length && !s.goals.length && !s.habits.length) WP.welcome();',
      '11_shell skip welcome when embedded',
    );
    // Align Life OS logical day with LevelUp Study rolloverTime when synced via bridge
    js = mustReplace(
      js,
      'function today() { return D.fromDate(new Date()); }',
      'function today() { return (WP.bridge && WP.bridge.getToday) ? WP.bridge.getToday() : D.fromDate(new Date()); }',
      '11_shell rollover-aligned today()',
    );
  }

  if (filename === '18_life_home.js') {
    // Wire existing sleep map + sleepGoal into Body arc on the daily Life Ring
    js = mustReplace(
      js,
      '/* mind */',
      [
        "if (s.sleep && (s.sleep[date] || lately(s.sleep))) { var slp = s.sleep[date], slpGoal = p.sleepGoal || 420; if (slp && slp.min > 0) add('body', 'Sleep', slp.min / slpGoal, (Math.round(slp.min / 6) / 10) + ' of ' + (Math.round(slpGoal / 6) / 10) + ' h', { go: 'today' }); else add('body', 'Sleep', 0, 'not logged', { go: 'today' }); }",
        '    /* mind */',
      ].join('\n'),
      '18_life_home sleep ring feed',
    );
  }

  if (filename === '28_boot.js') {
    js = [
      'if (window.WP && window.WP.bridge && window.WP.bridge.initBeforeStart) {',
      '  window.WP.bridge.initBeforeStart();',
      '}',
      'WP.app.start();',
      'if (window.WP && window.WP.bridge && window.WP.bridge.afterStart) {',
      '  window.WP.bridge.afterStart();',
      '}',
      '',
    ].join('\n');
  }

  fs.writeFileSync(path.join(jsDir, filename), js, 'utf8');
});

// 3. Generate CSP-clean index.html (ZERO inline scripts)
const orderedScripts = [...scriptNames.slice(0, 27), '27_bridge.js', '28_boot.js'];
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="theme-color" content="#0a0706">
<meta name="color-scheme" content="dark">
<meta name="referrer" content="no-referrer">
<title>Life OS 2027</title>
<link rel="stylesheet" href="./styles/life-os.css">
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs id="defs"></defs></svg>
<div class="scene" aria-hidden="true">
  <div class="photo" id="photo"></div>
  <div class="light"></div>
  <canvas class="embers" id="embers"></canvas>
  <div class="shade"></div>
  <div class="grain"></div>
</div>

<div class="app" id="app" hidden>
  <nav class="rail glass lens" id="rail" aria-label="Menus"></nav>
  <main class="main" id="main">
    <div class="notice" id="notice" hidden></div>
    <div class="tabs" id="tabs" role="tablist" hidden></div>
    <div class="view" id="view"></div>
  </main>
</div>
<div class="welcome" id="welcome" hidden></div>

<div class="toast" id="toast" role="status" aria-live="polite"></div>
<dialog class="sheet" id="sheet" aria-label="Details"></dialog>
<noscript><p style="padding:2rem;color:#eef4fb;font-family:sans-serif">This planner needs JavaScript turned on to work.</p></noscript>

${orderedScripts.map((s) => `<script src="./js/${s}"></script>`).join('\n')}
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'index.html'), indexHtml, 'utf8');

const assetFiles = fs.readdirSync(assetsDir);
const totalAssetBytes = assetFiles.reduce((acc, f) => acc + fs.statSync(path.join(assetsDir, f)).size, 0);
console.log(
  `Unpacked Life OS 2027 -> ${outDir}\n` +
    `  assets: ${assetFiles.length} files (${(totalAssetBytes / 1024 / 1024).toFixed(2)} MiB)\n` +
    `  css: ${(Buffer.byteLength(css) / 1024).toFixed(1)} KiB\n` +
    `  scripts: ${orderedScripts.length} external files (0 inline scripts)`,
);
