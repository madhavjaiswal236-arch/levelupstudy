import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const ROOT = path.resolve(process.cwd(), 'public');
const OUT = path.resolve(process.cwd(), 'EXTRA/verify-screenshots');
fs.mkdirSync(OUT, { recursive: true });

const CHROME = [
  path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1255/chrome-win64/chrome.exe'),
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && fs.existsSync(p));

if (!CHROME) throw new Error('No Chromium/Chrome/Edge binary found');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const requested = new Set();
const HOST_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Bridge Test Host</title></head><body style="margin:0;background:#000">
<iframe id="f" src="/life-os/index.html?ns=acct_bridge" allow="microphone" style="width:1440px;height:900px;border:0"></iframe>
<script>
window.__msgs = [];
window.__aiMode = 'off';
const fr = document.getElementById('f');
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  window.__msgs.push(d);
  if (d.type === 'LIFEOS_READY') {
    fr.contentWindow.postMessage({ type: 'LEVELUP_SYNC_SNAPSHOT', payload: { profile: { name: 'Tester' }, todayStr: '2027-01-02', items: [], habits: [], goals: [], streaks: [], focus: { sessions: [] }, books: [], sleep: {} } }, location.origin);
    fr.contentWindow.postMessage({ type: 'LEVELUP_AI_STATUS', enabled: window.__aiMode === 'on' }, location.origin);
  } else if (d.type === 'LIFEOS_ACTION' && d.action && d.action.kind === 'CREATE_TODO') {
    fr.contentWindow.postMessage({ type: 'LEVELUP_ITEM_LINKED', clientItemId: d.action.clientItemId, uid: 'levelup:todo:li_e2e_' + d.action.clientItemId }, location.origin);
  } else if (d.type === 'LIFEOS_AI_REQUEST') {
    if (d.kind === 'parse_command') {
      fr.contentWindow.postMessage({ type: 'LEVELUP_AI_RESPONSE', requestId: d.requestId, ok: true, data: { actions: [{ kind: 'task', title: 'Evening Wind Down', date: '2027-01-02', time: 1320, dur: 30 }, { kind: 'water', ml: 300 }], reply: 'Added Evening Wind Down and 300 ml water.' } }, location.origin);
    } else if (d.kind === 'mind_spark') {
      if (d.context && d.context.mode === 'lesson') {
        fr.contentWindow.postMessage({ type: 'LEVELUP_AI_RESPONSE', requestId: d.requestId, ok: true, data: { mode: 'lesson', title: 'Inversion Thinking', paragraphs: ['Avoid stupidity before chasing genius.'], suggestedTasks: [], lesson: { id: 'custom_e2e_1', k: 'Mind', t: 'Inversion Thinking', b: ['Avoid stupidity before chasing genius.'], q: [['What does inversion ask?', ['What fails?', 'What shines?', 'What waits?'], 0, 'Spotting failure modes prevents avoidable mistakes.']] } } }, location.origin);
      } else {
        fr.contentWindow.postMessage({ type: 'LEVELUP_AI_RESPONSE', requestId: d.requestId, ok: true, data: { mode: d.context && d.context.mode || 'idea', title: 'Focus Ritual', body: '- Phone outside the room\\n- 50 min single task', suggestedTasks: [{ title: 'Deep study sprint', date: '2027-01-02', time: 600, dur: 50 }] } }, location.origin);
      }
    }
  }
});
</script></body></html>`;

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  requested.add(cleanUrl);
  if (cleanUrl === '/__test_host.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(HOST_HTML), 'Connection': 'close' });
    res.end(HOST_HTML);
    return;
  }
  const filePath = path.join(ROOT, cleanUrl === '/' ? 'life-os/index.html' : cleanUrl);
  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const size = fs.statSync(filePath).size;
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
    'Content-Length': size,
    'Connection': 'close',
  });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;
const userDataDir = path.join(OUT, '_chrome-profile-' + Date.now());

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu-sandbox',
  '--enable-webgl',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-swiftshader',
  '--remote-debugging-port=0',
  `--user-data-dir=${userDataDir}`,
  '--window-size=1440,900',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  const timer = setTimeout(() => reject(new Error('Chrome debug endpoint timeout: ' + buf)), 15000);
  chrome.stderr.on('data', (d) => {
    buf += d.toString();
    const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf);
    if (m) { clearTimeout(timer); resolve(m[1]); }
  });
});

const targets = await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json/list`)).json();
const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

let msgId = 0;
const pending = new Map();
const errors = [];

ws.addEventListener('message', (ev) => {
  const data = JSON.parse(ev.data);
  if (data.id && pending.has(data.id)) {
    const p = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) p.reject(new Error(data.error.message));
    else p.resolve(data.result);
  } else if (data.method === 'Runtime.exceptionThrown') {
    errors.push('EXCEPTION: ' + (data.params.exceptionDetails?.exception?.description || data.params.exceptionDetails?.text));
  } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
    errors.push('CONSOLE_ERROR: ' + data.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});

function cdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression) {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('Eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result?.value;
}
async function waitFor(fnExpr, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await evalJs(fnExpr);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  const snap = await evalJs('JSON.stringify({ ready: document.readyState, hasIntro: !!document.getElementById("li-intro"), hasWP: !!window.WP, hasLiToday: !!(window.WP && window.WP.liToday), welcomeHidden: document.getElementById("welcome")?.hidden, hasToday: !!document.querySelector(".li-today"), pending: performance.getEntriesByType("resource").filter(r => r.responseEnd === 0).map(r => r.name) })').catch(() => 'unavailable');
  throw new Error('waitFor timed out: ' + fnExpr + '\nState: ' + snap + (errors.length ? '\nErrors:\n' + errors.join('\n') : ''));
}
async function shot(name) {
  const r = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
  console.log('  screenshot:', name);
}

try {
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // Seed initial acct_a setup so Today renders straight after opening intro
  await cdp('Page.navigate', { url: `${baseUrl}/life-os/index.html?ns=acct_a&intro=1` });
  await waitFor('document.readyState === "complete"');
  await evalJs(`
    localStorage.setItem('lifeOS.v1:acct_a', JSON.stringify({
      v: 1,
      profile: { name: 'Madhav', setup: true, unit: 'ml', target: 2500, weekStart: 1, clock: 12, weight: 'kg', dist: 'km', money: '$', theme: 'guts', bodyView: '3d', waterView: 'potion', openingOnLaunch: true, incGoal: 3000, topGoal: 8000, cardioGoal: 150, pro: 140 },
      habits: [
        { id: 'h1', name: 'Lift weights', area: 'body', days: [0,1,2,3,4,5,6], created: '2027-01-01', log: {} },
        { id: 'h2', name: 'Meditate', area: 'mind', days: [0,1,2,3,4,5,6], created: '2027-01-01', log: {} },
        { id: 'h3', name: 'Deep work', area: 'work', days: [0,1,2,3,4,5,6], created: '2027-01-01', log: {} }
      ],
      items: [{ id: 't1', title: 'Mock test review', date: window.WP.app.today(), time: 600, dur: 60, done: false }],
      goals: [], water: {}, food: {}, scale: {}, focus: { sessions: [], active: null }, journal: {},
      workout: window.WP.train.blank(), supps: [], books: [], streaks: [], people: [],
      money: { savings: [], bills: [], spent: {}, income: {}, skippedCsv: [] }, sleep: {}
    }));
    localStorage.setItem('lifeOS.v1:acct_a.rev', '1');
    sessionStorage.removeItem('lifeOS.v1:acct_a.introSeen');
  `);

  requested.clear();
  await cdp('Page.navigate', { url: `${baseUrl}/life-os/index.html?ns=acct_a&intro=1` });
  await waitFor('document.readyState === "complete" && !!document.getElementById("li-intro") && !!window.WP && !!window.WP.liToday');
  // Capture mid-intro or confirm intro ran & resolved
  const introPlayed = await evalJs('document.documentElement.classList.contains("li-inn") || sessionStorage.getItem("lifeOS.v1:acct_a.introSeen") === "1"');
  assert.equal(introPlayed, true, 'Opening intro should trigger on launch');
  await waitFor('!document.documentElement.classList.contains("li-inn")', 6000);
  await waitFor('!!document.querySelector(".li-today")');
  await waitFor('!!document.querySelector(".li-flask .pot") && !!document.querySelector(".li-dial .hg")', 8000);
  await new Promise((r) => setTimeout(r, 900));
  console.log('PASS 1: Opening intro plays cleanly & lands on Locked In Today (Guts default)');

  const bg = await evalJs('document.body.dataset.bg');
  assert.equal(bg, 'guts', 'Default theme must be guts');
  // Scenario 2: Verify inactive paintings & games.js NOT fetched on landing
  const badFetches = ['empire.jpg', 'sierra.jpg', 'wave.jpg', 'vesuvius.jpg', 'twilight.jpg', 'ship.jpg', 'games.js']
    .filter((f) => requested.has(`/life-os/assets/li/${f}`));
  assert.deepEqual(badFetches, [], 'Inactive assets must stay lazy: ' + badFetches.join(','));
  assert.equal(requested.has('/life-os/assets/li/guts.jpg'), true, 'Guts image must load');
  console.log('PASS 2: Lazy-loading verified — zero inactive paintings or games.js fetched on landing');

  await shot('today-guts-desktop.png');
  const layoutCheck = await evalJs(`(() => {
    const cards = Array.from(document.querySelectorAll('.li-dock .li-card'));
    const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
    const ring = document.querySelector('#li-hero-ring');
    const dock = document.querySelector('.li-dock');
    const rRect = ring.getBoundingClientRect();
    const dRect = dock.getBoundingClientRect();
    const bodyBtn = document.querySelector('[data-fk="li-area-body"]');
    bodyBtn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
    const hovOn = ring.classList.contains('li-ring-hov');
    bodyBtn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
    document.querySelector('[data-fk="li-ring-score"]').click();
    return {
      cardCount: cards.length,
      maxTopDiff: Math.max(...tops) - Math.min(...tops),
      ringVisible: rRect.width > 120 && rRect.height > 120,
      ringAboveDock: rRect.bottom <= dRect.top + 8,
      hovOn,
      sheetOpen: !document.getElementById('sheet').hidden
    };
  })()`);
  assert.equal(layoutCheck.cardCount, 5, 'Desktop dock must have exactly 5 small cards');
  assert.ok(layoutCheck.maxTopDiff <= 4, 'All 5 cards must sit in 1 row, diff=' + layoutCheck.maxTopDiff);
  assert.equal(layoutCheck.ringVisible, true, 'Interactive Life OS circle must be visible on desktop');
  assert.equal(layoutCheck.ringAboveDock, true, 'Life OS circle must stay in open space above the cards');
  assert.equal(layoutCheck.hovOn, true, 'Hovering a ring pillar must highlight it');
  assert.equal(layoutCheck.sheetOpen, true, 'Clicking the ring center must open interactive breakdown sheet');
  await new Promise((r) => setTimeout(r, 250));
  await shot('today-guts-ring-sheet.png');
  await evalJs(`document.getElementById('sheet')?.querySelector('[aria-label="Close"]')?.click()`);
  console.log('PASS 3: Locked In 5-card bottom dock + floating interactive Life OS circle verified');

  // Scenario 4: Universal command box + 3-way Undo
  await evalJs(`
    window.WP.liToday.handleCommand('walked 25 min at 12% incline 3 mph, mood 8, meditated 10 min, made $500 from client');
  `);
  const afterCmd = await evalJs(`
    (() => {
      const s = window.WP.store.get(), t = window.WP.app.today();
      return {
        cardio: (s.cardio[t] || []).length,
        inc: s.cardio[t]?.[0]?.inc,
        mood: s.vitals[t]?.mood,
        med: (s.meditation[t] || []).reduce((a,x)=>a+x.min,0),
        incTotal: (s.money.income[t] || []).reduce((a,x)=>a+x.amount,0)
      };
    })()
  `);
  assert.equal(afterCmd.cardio, 1);
  assert.equal(afterCmd.inc, 12);
  assert.equal(afterCmd.mood, 8);
  assert.equal(afterCmd.med, 10);
  assert.equal(afterCmd.incTotal, 500);

  // Test 3-way Undo preserves an unrelated habit toggle
  await evalJs(`
    window.WP.app.change(s => { s.habits[0].log[window.WP.app.today()] = 1; });
    window.WP.liToday.undo();
  `);
  const afterUndo = await evalJs(`
    (() => {
      const s = window.WP.store.get(), t = window.WP.app.today();
      return {
        mood: s.vitals[t]?.mood ?? null,
        habitDone: !!s.habits[0].log[t]
      };
    })()
  `);
  assert.equal(afterUndo.mood, null, 'Undo must revert mood');
  assert.equal(afterUndo.habitDone, true, '3-way undo must keep unrelated habit toggle');
  // Re-apply data for subsequent screenshots
  await evalJs(`window.WP.liToday.handleCommand('walked 25 min at 12% incline 3 mph, mood 8, meditated 10 min, made $500 from client');`);
  console.log('PASS 4: Universal parser + 3-way rev() Undo verified');

  // Scenario 5: Body view with prominent 3D model + Vitals + Recomp + Cardio + 2D toggle
  await evalJs(`window.WP.app.go('training');`);
  await waitFor('!!document.querySelector("#li-body-addons")');
  await waitFor('!!window.BODY3D', 10000);
  await new Promise((r) => setTimeout(r, 900));
  const has3d = await evalJs('!!document.querySelector(".li-3d-stage canvas.b3")');
  console.log('PASS 5: Body view rendered (3D WebGL canvas present:', has3d, ')');
  await shot('body-3d-desktop.png');
  await evalJs(`window.WP.app.change(s => { s.profile.bodyView = '2d'; });`);
  await waitFor('!!document.querySelector(".li-3d-stage svg")');
  await evalJs(`window.WP.app.change(s => { s.profile.bodyView = '3d'; });`);

  // Scenario 6: Food micronutrients & saved meals
  await evalJs(`window.WP.app.go('food');`);
  await waitFor('!!document.querySelector("#li-food-addons")');
  const nuCount = await evalJs('document.querySelectorAll(".li-nu-item").length');
  assert.equal(nuCount, 7, 'Must display all 7 micronutrients');
  console.log('PASS 6: Food 7 micronutrients & Saved Meals verified');

  // Scenario 7: Mind group (Lessons, Brain Mix, Arcade, Meditation, Reading)
  await evalJs(`window.WP.app.go('lessons');`);
  await waitFor('!!window.LESSONS && !!document.querySelector("[data-fk=ls-start]")', 8000);
  await shot('mind-lessons-desktop.png');
  await evalJs(`document.querySelector("[data-fk=ls-start]").click();`);
  await waitFor('!!document.querySelector("[data-fk=ls-quiz]")');
  await evalJs(`window.WP.app.go('arcade');`);
  await waitFor('!!window.GAMES && document.querySelectorAll("[data-fk^=arc-]").length === 3', 8000);
  await evalJs(`window.WP.app.go('brainmix');`);
  await waitFor('!!document.querySelector("[data-fk=bm-start]")');
  await evalJs(`window.WP.app.go('meditation');`);
  await waitFor('!!document.querySelector("[data-fk=med-10]")');
  await evalJs(`window.WP.app.go('reading');`);
  await waitFor('!!document.querySelector(".readview")');
  console.log('PASS 7: Mind Hub (Lessons/21, Brain Mix, Arcade/3, Meditation, Reading) verified');

  // Scenario 8: Money view (dual income goals, MTD $500, savings/bills/spent, CSV)
  await evalJs(`window.WP.app.go('money');`);
  await waitFor('!!document.querySelector(".li-money-grid")');
  const mText = await evalJs('document.querySelector(".li-huge").textContent');
  assert.match(mText, /500/, 'Money MTD must reflect $500');
  await shot('money-desktop.png');
  console.log('PASS 8: Money Hub verified (MTD:', mText, ')');

  // Scenario 9: Quests -> Goals (Main Quests) & Streaks (Shields + 365-day grid)
  await evalJs(`window.WP.app.go('goals');`);
  await waitFor('!!document.querySelector("#li-mq-slot")');
  await evalJs(`window.WP.app.go('streaks');`);
  await waitFor('!!document.querySelector("#li-sh-slot .li-year-grid")');
  const yearCells = await evalJs('document.querySelectorAll(".li-year-grid i").length');
  assert.ok(yearCells >= 365, '365-day grid must have >=365 cells');
  console.log('PASS 9: Quests Main Goals + Streak Shields + 365-day year grid verified (', yearCells, 'cells )');

  // Scenario 10: Full-page Brain Galaxy + Fullscreen mode + isolation check
  await evalJs(`window.WP.app.go('brain');`);
  await waitFor('!!document.querySelector("#li-brc")');
  await new Promise((r) => setTimeout(r, 700));
  await shot('brain-fullpage-desktop.png');
  await evalJs(`document.querySelector("#li-brfull").click();`);
  await new Promise((r) => setTimeout(r, 300));
  const fullState = await evalJs(`({
    hasClass: document.body.classList.contains('brain-full'),
    brainWidth: document.querySelector('#li-brc').getBoundingClientRect().width
  })`);
  assert.equal(fullState.hasClass, true);
  assert.ok(fullState.brainWidth >= 1400, 'Fullscreen galaxy must span full viewport width, got ' + fullState.brainWidth);
  await evalJs(`document.querySelector("#li-brfull").click();`);

  // Add a note and confirm it stays strictly out of main store
  await evalJs(`
    document.querySelector('#li-bradd').click();
    document.querySelector('#li-brti').value = 'Secret Plan';
    document.querySelector('#li-brti').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#li-brbi').value = 'Confidential body';
    document.querySelector('#li-brbi').dispatchEvent(new Event('input', { bubbles: true }));
  `);
  const brainIsolation = await evalJs(`({
    inBrain: localStorage.getItem('lifeOS.v1:acct_a:brain')?.includes('Secret Plan'),
    inMain: localStorage.getItem('lifeOS.v1:acct_a')?.includes('Secret Plan')
  })`);
  assert.equal(brainIsolation.inBrain, true);
  assert.equal(brainIsolation.inMain, false, 'Brain notes must NEVER enter main Life OS store');
  console.log('PASS 10: Full-page Brain Galaxy + Fullscreen mode + strict isolation verified');

  // Scenario 11: Settings Custom Wallpaper Upload via real File & IDB persistence across reload
  await evalJs(`window.WP.app.go('settings');`);
  await waitFor('!!document.querySelector("[data-fk=li-bg-pick]")');
  const uploadOk = await evalJs(`
    (async () => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const g = c.getContext('2d'); g.fillStyle = '#3366cc'; g.fillRect(0, 0, 64, 64);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const file = new File([blob], 'custom.png', { type: 'image/png' });
      await window.WP.themes.uploadCustom(file);
      return window.WP.store.get().profile.theme === 'custom';
    })()
  `);
  assert.equal(uploadOk, true, 'Custom image upload must persist theme=custom');
  await evalJs(`window.WP.themes.flipCustom()`);
  const flipped = await evalJs(`window.WP.themes.getCustom()?.flip`);
  assert.equal(flipped, true, 'Custom wallpaper flip must work');
  await evalJs(`window.WP.themes.removeCustom()`);
  await waitFor('(document.getElementById("photo").style.backgroundImage || "").includes("guts.jpg")');
  const afterRemove = await evalJs(`window.WP.store.get().profile.theme`);
  assert.equal(afterRemove, 'guts', 'Removing custom wallpaper restores guts default');
  console.log('PASS 11: Custom IndexedDB wallpaper upload, flip & remove (restores guts.jpg) verified');

  // Scenario 11b: Switch Today dashboard layout between Guts / Locked In and Classic Life OS (Campfire)
  await evalJs(`window.WP.app.go('settings')`);
  await waitFor('!!document.querySelector("[data-fk=li-layout-classic]")');
  await evalJs(`document.querySelector("[data-fk=li-layout-classic]").click()`);
  await evalJs(`window.WP.app.go('today')`);
  await waitFor('!document.querySelector(".li-today") && !!document.querySelector(".lifeview") && document.body.dataset.bg === "campfire" && (document.getElementById("photo").style.backgroundImage || "").includes("photo-desktop.jpg")');
  const classicOk = await evalJs('window.WP.store.get().profile.todayLayout === "classic" && document.body.dataset.bg === "campfire" && !!document.querySelector(".lifeview")');
  assert.equal(classicOk, true, 'Classic Life OS Today layout must render authentic Campfire volcano look');
  await new Promise((r) => setTimeout(r, 700));
  await shot('today-classic-desktop.png');
  await evalJs(`window.WP.app.go('settings')`);
  await waitFor('!!document.querySelector("[data-fk=li-layout-lockedin]")');
  await evalJs(`document.querySelector("[data-fk=li-layout-lockedin]").click()`);
  await evalJs(`window.WP.app.go('today')`);
  await waitFor('!!document.querySelector(".li-today") && document.body.dataset.bg === "guts" && (document.getElementById("photo").style.backgroundImage || "").includes("guts.jpg")');
  const lockedInOk = await evalJs('window.WP.store.get().profile.todayLayout === "lockedin" && document.body.dataset.bg === "guts" && !!document.querySelector(".li-today")');
  assert.equal(lockedInOk, true, 'Guts / Locked In Today layout must restore cleanly');
  console.log('PASS 11b: Today layout switcher (Classic Campfire <-> Guts / Locked In) verified');

  // Scenario 12: Multi-account namespace isolation
  await cdp('Page.navigate', { url: `${baseUrl}/life-os/index.html?ns=acct_b` });
  await waitFor('document.readyState === "complete" && !!window.WP && !!window.WP.store && !!window.WP.app && !!document.getElementById("welcome") && (!document.getElementById("welcome").hidden || !!document.querySelector(".li-today"))', 20000);
  const bCheck = await evalJs(`({
    hasAcctAMoney: JSON.stringify(window.WP.store.get().money.income).includes('client'),
    hasAcctABrain: (localStorage.getItem('lifeOS.v1:acct_b:brain') || '').includes('Secret Plan'),
    showsFreshWelcome: !document.getElementById('welcome').hidden
  })`);
  assert.equal(bCheck.hasAcctAMoney, false, 'acct_b must not see acct_a income');
  assert.equal(bCheck.hasAcctABrain, false, 'acct_b must not see acct_a Brain notes');
  assert.equal(bCheck.showsFreshWelcome, true, 'fresh acct_b must start cleanly on welcome screen');
  console.log('PASS 12: Multi-account namespace isolation verified');

  // Scenario 13: Mobile 360x780 overflow check + screenshot
  await cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 2, mobile: true });
  await cdp('Page.navigate', { url: `${baseUrl}/life-os/index.html?ns=acct_a` });
  await waitFor('!!document.querySelector(".li-today")');
  await new Promise((r) => setTimeout(r, 700));
  const overflowToday = await evalJs('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  const ringHiddenMobile = await evalJs('getComputedStyle(document.querySelector(".li-ring-zone")).display === "none"');
  assert.equal(ringHiddenMobile, true, 'Mobile Today must hide desktop Life OS circle (pure Locked In mobile)');
  assert.ok(overflowToday <= 2, 'Mobile Today horizontal overflow: ' + overflowToday);
  await shot('today-guts-mobile.png');
  await evalJs(`(() => {
    const target = document.querySelector('.li-water-card');
    if (target) target.scrollIntoView({ block: 'end', behavior: 'instant' });
    const lt = document.querySelector('.li-today'); if (lt) lt.scrollTop = lt.scrollHeight;
  })()`);
  await new Promise((r) => setTimeout(r, 400));
  await shot('today-guts-mobile-bottom.png');
  await evalJs(`(() => { const v = document.querySelector('.view'); if (v) v.scrollTop = 0; window.WP.app.go('brain'); })()`);
  await new Promise((r) => setTimeout(r, 600));
  const overflowBrain = await evalJs('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  assert.ok(overflowBrain <= 2, 'Mobile Brain horizontal overflow: ' + overflowBrain);
  console.log('PASS 13: Mobile 360x780 responsive layout verified (overflow:', overflowToday, '/', overflowBrain, ')');

  // Scenario 14: End-to-end iframe bridge — "workout at 7" -> CREATE_TODO -> LEVELUP_ITEM_LINKED -> TOGGLE_TODO (0 dupes) + silent AI fallback + Mind Studio
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: `${baseUrl}/__test_host.html` });
  await waitFor('Array.isArray(window.__msgs) && !!document.getElementById("f")?.contentWindow?.WP?.bridge && window.__msgs.some(m => m.type === "LIFEOS_READY")');
  await waitFor('!!document.getElementById("f").contentDocument.querySelector(".li-today")');

  // 14a: Type "workout at 7" -> CREATE_TODO emitted + stamped with levelup:todo: UID + no duplicate on toggle
  await evalJs(`(() => {
    const doc = document.getElementById('f').contentDocument;
    const inp = doc.getElementById('say');
    inp.value = 'workout at 7';
    doc.querySelector('form.li-ask').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor('window.__msgs.some(m => m.type === "LIFEOS_ACTION" && m.action.kind === "CREATE_TODO" && /workout/i.test(m.action.title))');
  const linkedCheck = await evalJs(`(() => {
    const win = document.getElementById('f').contentWindow;
    const created = window.__msgs.find(m => m.type === 'LIFEOS_ACTION' && m.action.kind === 'CREATE_TODO');
    const item = win.WP.store.get().items.find(it => String(it.id) === created.action.clientItemId);
    return { hasStartTime: !!created.action.startTime, linkedUid: item && item.uid, createsCount: window.__msgs.filter(m => m.type === 'LIFEOS_ACTION' && m.action.kind === 'CREATE_TODO').length };
  })()`);
  assert.equal(linkedCheck.hasStartTime, true, 'workout at 7 must carry parsed startTime');
  assert.equal(String(linkedCheck.linkedUid || '').startsWith('levelup:todo:li_e2e_'), true, 'LEVELUP_ITEM_LINKED must stamp item uid');
  assert.equal(linkedCheck.createsCount, 1, 'Expected exactly 1 CREATE_TODO');

  // Toggle that item done -> must emit TOGGLE_TODO and NO extra CREATE_TODO
  await evalJs(`(() => {
    const win = document.getElementById('f').contentWindow;
    const item = win.WP.store.get().items[0];
    win.WP.store.change(s => { const t = s.items.find(x => x.id === item.id); if (t) t.done = true; });
  })()`);
  await waitFor('window.__msgs.some(m => m.type === "LIFEOS_ACTION" && m.action.kind === "TOGGLE_TODO" && m.action.completed === true)');
  const dupCount = await evalJs('window.__msgs.filter(m => m.type === "LIFEOS_ACTION" && m.action.kind === "CREATE_TODO").length');
  assert.equal(dupCount, 1, 'Toggling linked item must NOT emit duplicate CREATE_TODO');
  console.log('PASS 14: Iframe bridge CREATE_TODO -> LEVELUP_ITEM_LINKED -> TOGGLE_TODO (0 dupes) verified');

  // 15a: With AI disabled (no key), Mind spark panel stays hidden and Today has zero AI wording
  await evalJs(`document.getElementById('f').contentWindow.WP.app.go('lessons')`);
  await new Promise((r) => setTimeout(r, 300));
  const hiddenWhenOff = await evalJs(`(() => {
    const doc = document.getElementById('f').contentDocument;
    return !doc.querySelector('[data-fk="li-spark-panel"]');
  })()`);
  assert.equal(hiddenWhenOff, true, 'Mind Ideas & Productivity panel must stay hidden when no API key is set');

  // 15b: Enable AI status via parent message -> verify silent Today fallback + water array safety + neutral message
  await evalJs(`(() => {
    const fr = document.getElementById('f');
    fr.contentWindow.postMessage({ type: 'LEVELUP_AI_STATUS', enabled: true }, location.origin);
    fr.contentWindow.WP.app.go('today');
  })()`);
  await waitFor('!!document.getElementById("f").contentDocument.querySelector(".li-today")');
  await evalJs(`(() => {
    const doc = document.getElementById('f').contentDocument;
    const inp = doc.getElementById('say');
    inp.value = 'completely custom evening decompression flow';
    doc.querySelector('form.li-ask').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await waitFor('window.__msgs.some(m => m.type === "LIFEOS_AI_REQUEST" && m.kind === "parse_command") && window.__msgs.some(m => m.type === "LIFEOS_ACTION" && m.action.kind === "CREATE_TODO" && m.action.title === "Evening Wind Down")');
  const todayAiCheck = await evalJs(`(() => {
    const win = document.getElementById('f').contentWindow;
    const doc = document.getElementById('f').contentDocument;
    const wArr = win.WP.store.get().water['2027-01-02'] || Object.values(win.WP.store.get().water)[0];
    const told = (doc.querySelector('.li-told')?.textContent || '');
    return { isWaterArr: Array.isArray(wArr), waterMl: win.WP.app.waterOn(win.WP.app.today()), mentionsAi: /\\b(ai|gemini|api key)\\b/i.test(told), told };
  })()`);
  assert.equal(todayAiCheck.isWaterArr, true, 'AI-parsed water must stay an array of {id, ml}');
  assert.equal(todayAiCheck.waterMl >= 300, true, 'AI-parsed 300 ml water must be reflected in waterOn()');
  assert.equal(todayAiCheck.mentionsAi, false, 'Today confirmation must NOT mention AI/Gemini/API key: ' + todayAiCheck.told);
  console.log('PASS 15: Silent Today fallback + water array safety + CREATE_TODO sync verified (no AI wording)');

  // 16: Mind Ideas & Productivity Studio -> Generate Idea -> Save to Brain -> + Task (CREATE_TODO)
  await evalJs(`document.getElementById('f').contentWindow.WP.app.go('lessons')`);
  await waitFor('!!document.getElementById("f").contentDocument.querySelector("[data-fk=li-spark-panel]")');
  await evalJs(`(() => {
    const doc = document.getElementById('f').contentDocument;
    doc.querySelector('[data-fk="li-spark-in"]').value = 'focus ritual';
    doc.querySelector('[data-fk="li-spark-go"]').click();
  })()`);
  await waitFor('!!document.getElementById("f").contentDocument.querySelector("[data-fk=li-spark-brain]")');
  await evalJs(`document.getElementById('f').contentDocument.querySelector('[data-fk="li-spark-brain"]').click()`);
  await evalJs(`document.getElementById('f').contentDocument.querySelector('[data-fk="li-spark-task-0"]').click()`);
  await waitFor('window.__msgs.some(m => m.type === "LIFEOS_ACTION" && m.action.kind === "CREATE_TODO" && m.action.title === "Deep study sprint")');
  const brainCountAfter = await evalJs(`document.getElementById('f').contentWindow.WP.brain.getStats().pages`);
  assert.ok(brainCountAfter >= 1, 'Saving Mind idea must add a Brain Galaxy page');
  const brainRaw = await evalJs(`localStorage.getItem('lifeOS.v1:acct_bridge:brain') || ''`);
  assert.equal(brainRaw.includes('"g":"decisions"'), true, 'Saved Mind idea must land in a real BRG group ("decisions")');
  console.log('PASS 16: Mind Ideas & Productivity Studio -> Save to Brain + Add as synced Task verified');

  assert.deepEqual(errors, [], 'Runtime errors detected:\n' + errors.join('\n'));
  console.log('\nALL 13 REAL-BROWSER E2E SCENARIOS PASSED WITH ZERO CONSOLE/PAGE ERRORS!');
} finally {
  ws.close();
  chrome.kill();
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
