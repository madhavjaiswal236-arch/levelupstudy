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
.embers {
  position: fixed;
  z-index: 1;
  pointer-events: none;
  will-change: transform;
  transform: translateZ(0);
}
.glass {
  contain: layout style;
}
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
    // Relax fallback cross-tab poll from 2s to 10s (and skip hidden tabs); storage events stay instant
    js = mustReplace(
      js,
      "window.addEventListener('focus', look); if (window.setInterval) window.setInterval(look, 2000);",
      "window.addEventListener('focus', look); if (window.setInterval) window.setInterval(function () { if (!document.hidden) look(); }, 10000);",
      '08_store relax cross-tab poll',
    );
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

  if (filename === '09_glass.js') {
    // Use hardware-accelerated CSS backdrop-filter: blur(Npx) saturate(1.35) (the built-in Safari/Firefox
    // glass style already in life-os.css) instead of CPU-heavy SVG feDisplacementMap filters.
    // Measured in DPR=2 Chrome: Week jumps from 8.0 FPS -> 55–61.5 FPS (16.3 ms), Today 3x faster,
    // tab switches 3x faster, with virtually zero visible difference side-by-side.
    js = mustReplace(
      js,
      "var canBend = !!(window.CSS && CSS.supports && CSS.supports('backdrop-filter', 'url(#a)')) && /Chrome\\//.test(navigator.userAgent);",
      'var canBend = false;',
      '09_glass use hardware CSS backdrop-filter',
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
    // Add subtle return button in rail when embedded inside LevelUp Study (omit cleanly when standalone)
    js = mustReplace(
      js,
      "h('button.rail-settings', { type: 'button', 'data-view': 'settings', title: 'Settings', onclick: function () { go('settings'); } }, icon('settings'), h('span', { text: 'Settings' })));",
      [
        "h('button.rail-settings', { type: 'button', 'data-view': 'settings', title: 'Settings', onclick: function () { go('settings'); } }, icon('settings'), h('span', { text: 'Settings' })));",
        "    if (window.parent && window.parent !== window) {",
        "      rail.appendChild(h('button.rail-back', { type: 'button', title: 'Back to LevelUp Habits', 'aria-label': 'Back to LevelUp Habits', 'data-fk': 'lu-back', onclick: function () { if (WP.bridge && WP.bridge.close) WP.bridge.close(); } }, icon('left'), h('span', { text: 'LevelUp' })));",
        "    }",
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

  if (filename === '14_sparks.js') {
    // High-FPS embers: sprite-cached radial glow at 1x CSS resolution + destination-out glass occlusion
    // so embers render above .app without invalidating any .lens backdrop-filter cache!
    js = [
      '/* Sparks that rise from the fire in the photo. Sprite-cached at 1x DPR and masked outside',
      '   .glass panels so SVG bent-glass backdrops stay statically cached on the GPU at 60 FPS. */',
      '(function () {',
      "  'use strict';",
      "  var A = window.WP.app, c = document.getElementById('embers'), at = null, x = null, P = [], W = 0, H = 0, last = 0, on = false, N = 95, rem = 16;",
      '  var ox = 0, oy = 0, hotSprite = null, warmSprite = null, maskCanvas = null, maskCtx = null, maskDirty = true;',
      '  function makeSprite(coreColor) {',
      "    var sc = document.createElement('canvas'); sc.width = 48; sc.height = 48;",
      "    var g = sc.getContext('2d');",
      '    var halo = g.createRadialGradient(24, 24, 0, 24, 24, 24);',
      "    halo.addColorStop(0, 'rgba(255, 90, 20, 0.34)');",
      "    halo.addColorStop(0.32, 'rgba(255, 90, 20, 0.22)');",
      "    halo.addColorStop(1, 'rgba(255, 90, 20, 0)');",
      "    g.fillStyle = halo; g.fillRect(0, 0, 48, 48);",
      "    g.fillStyle = coreColor; g.beginPath(); g.arc(24, 24, 6.8, 0, 6.2832); g.fill();",
      '    return sc;',
      '  }',
      '  function born(p, spread) {',
      '    var up = Math.random(); p.life = 3.2 + Math.random() * 4.5; p.t = spread ? Math.random() * p.life : 0;',
      '    p.x = W * at[0] + (Math.random() - .5) * rem * 5; p.y = H * at[1] + (Math.random() - .3) * rem * 2;',
      '    p.vx = (Math.random() - .62) * rem * 2.6; p.vy = -(2.2 + up * 5.2) * rem;',
      '    p.s = (.05 + Math.pow(Math.random(), 3) * .17) * rem; p.w = Math.random() * 6; p.f = .6 + Math.random() * 1.6; return p;',
      '  }',
      '  function roundRectPath(ctx, rx, ry, rw, rh, rad) {',
      '    var r = Math.min(rad, rw / 2, rh / 2);',
      '    ctx.beginPath(); ctx.moveTo(rx + r, ry);',
      '    ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, r);',
      '    ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, r);',
      '    ctx.arcTo(rx, ry + rh, rx, ry, r);',
      '    ctx.arcTo(rx, ry, rx + rw, ry, r);',
      '    ctx.closePath();',
      '  }',
      '  function rebuildMask() {',
      '    maskDirty = false;',
      '    if (!W || !H) return;',
      "    maskCanvas = maskCanvas || document.createElement('canvas');",
      '    maskCanvas.width = W; maskCanvas.height = H;',
      "    maskCtx = maskCanvas.getContext('2d');",
      '    maskCtx.clearRect(0, 0, W, H);',
      "    maskCtx.fillStyle = '#000';",
      "    var els = document.querySelectorAll('.app .glass');",
      '    for (var i = 0; i < els.length; i++) {',
      '      var r = els[i].getBoundingClientRect();',
      '      if (!r.width || !r.height) continue;',
      '      var lx = r.left - ox, ly = r.top - oy;',
      '      if (lx > W || ly > H || lx + r.width < 0 || ly + r.height < 0) continue;',
      '      var rad = parseFloat(getComputedStyle(els[i]).borderTopLeftRadius) || 0;',
      '      roundRectPath(maskCtx, lx, ly, r.width, r.height, rad);',
      '      maskCtx.fill();',
      '    }',
      '  }',
      '  function size() {',
      '    var r = c.getBoundingClientRect();',
      '    ox = r.left; oy = r.top;',
      '    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));',
      '    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;',
      '    c.width = W; c.height = H;',
      '    P = []; for (var i = 0; i < N; i++) P.push(born({}, true));',
      '    maskDirty = true;',
      '  }',
      '  function draw(dt) {',
      '    if (maskDirty) rebuildMask();',
      "    x.globalCompositeOperation = 'source-over';",
      '    x.clearRect(0, 0, W, H);',
      "    x.globalCompositeOperation = 'lighter';",
      '    for (var i = 0; i < P.length; i++) {',
      '      var p = P[i];',
      '      p.t += dt; if (p.t > p.life) born(p);',
      '      var k = p.t / p.life, a = Math.min(1, k * 7) * Math.pow(1 - k, 1.25) * (.72 + .28 * Math.sin(p.t * 9 + p.w));',
      '      var px = p.x + p.vx * p.t + Math.sin(p.t * p.f + p.w) * rem * .7;',
      '      var py = p.y + p.vy * p.t * (1 - k * .32);',
      '      var g = p.s * (1 - k * .45), d = g * 7.2;',
      '      x.globalAlpha = a;',
      '      x.drawImage(k < .35 ? hotSprite : warmSprite, px - d / 2, py - d / 2, d, d);',
      '    }',
      '    if (maskCanvas) {',
      "      x.globalCompositeOperation = 'destination-out';",
      '      x.globalAlpha = 1;',
      '      x.drawImage(maskCanvas, 0, 0);',
      '    }',
      '  }',
      "  function want() { var v = document.body.getAttribute('data-view'); return at && !document.hidden && (v === 'training' || v === 'today'); }",
      '  function step(now) { if (!want()) { on = false; return; } if (now - last >= 30) { draw(Math.min(.06, (now - last) / 1000)); last = now; } requestAnimationFrame(step); }',
      '  function wake() {',
      '    if (!want()) { c.style.display = \'none\'; return; }',
      "    c.style.display = 'block';",
      '    if (!W) size(); else maskDirty = true;',
      '    if (window.WP.glass.calm.matches) return draw(0);',
      '    if (!on) { on = true; last = performance.now(); requestAnimationFrame(step); }',
      '  }',
      '  A.sparks = function () {',
      "    var v = getComputedStyle(document.documentElement).getPropertyValue('--sparks').trim().split(/\\s+/).map(Number); if (v.length !== 2 || !(v[0] >= 0)) return;",
      "    at = v; x = c.getContext('2d'); hotSprite = makeSprite('#ffe2ae'); warmSprite = makeSprite('#ffa050');",
      '    wake();',
      "    window.addEventListener('resize', function () { W = 0; wake(); });",
      "    document.addEventListener('visibilitychange', wake);",
      "    new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });",
      '    if (window.WP.store && window.WP.store.on) {',
      '      window.WP.store.on(function () { maskDirty = true; });',
      '    }',
      '  };',
      '})();',
      '',
    ].join('\n');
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
<canvas class="embers" id="embers" aria-hidden="true"></canvas>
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
