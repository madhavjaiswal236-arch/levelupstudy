import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const VERCEL_CONFIG_PATH = path.join(ROOT, 'vercel.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function loadSecurityHeaders() {
  const raw = JSON.parse(fs.readFileSync(VERCEL_CONFIG_PATH, 'utf8'));
  const catchAll = (raw.headers || []).find((entry) => entry.source === '/(.*)');
  const headers = {};
  for (const h of catchAll?.headers || []) {
    headers[h.key] = h.value;
  }
  return headers;
}

function resolveChromePath() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function startStaticServer(securityHeaders) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);

      for (const [key, value] of Object.entries(securityHeaders)) {
        res.setHeader(key, value);
      }

      if (pathname.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ configured: false, offline: true }));
        return;
      }

      if (pathname === '/home') pathname = '/home.html';
      if (pathname === '/privacy') pathname = '/privacy.html';
      if (pathname === '/terms') pathname = '/terms.html';

      const requestedPath = path.normalize(path.join(DIST_DIR, pathname));
      if (!requestedPath.startsWith(DIST_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let filePath = requestedPath;
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html missing. Run `npm run build` first.');
  }

  const securityHeaders = loadSecurityHeaders();
  const cspHeader = securityHeaders['Content-Security-Policy'] || '';
  const hasUnsafeInlineScript = /script-src[^;]*'unsafe-inline'/i.test(cspHeader);
  if (hasUnsafeInlineScript) {
    throw new Error("CSP script-src still contains 'unsafe-inline'!");
  }

  const executablePath = resolveChromePath();
  const { server, baseUrl } = await startStaticServer(securityHeaders);
  let browser;
  const failures = [];
  const report = {
    cspStrict: !hasUnsafeInlineScript,
    staticPages: {},
    desktopPerf: {},
    overflowChecks: {},
    routingCheck: {},
    offlineCheck: {},
    consoleErrors: [],
    pageErrors: [],
    cspViolations: [],
  };

  try {
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Expected offline/network warnings during offline reload test are ignored when flagged
        if (!text.includes('ERR_INTERNET_DISCONNECTED') && !text.includes('Failed to load resource')) {
          report.consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => report.pageErrors.push(String(err)));
    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push({
          violatedDirective: e.violatedDirective,
          blockedURI: e.blockedURI,
        });
      });
    });

    // 1. Static SEO/legal pages
    for (const staticRoute of ['/home', '/privacy', '/terms']) {
      const resp = await page.goto(`${baseUrl}${staticRoute}`, { waitUntil: 'domcontentloaded' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      report.staticPages[staticRoute] = { status: resp?.status() || 0, overflow };
      if ((resp?.status() || 0) !== 200 || overflow) {
        failures.push(`Static route ${staticRoute} failed (status=${resp?.status()}, overflow=${overflow})`);
      }
    }

    // 2. Desktop load timing + strict CSP check on /
    const t0 = Date.now();
    await page.goto(`${baseUrl}/`, { waitUntil: 'load' });
    await page.waitForTimeout(1600);
    const loadWallMs = Date.now() - t0;

    const perf = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      const jsResources = resources.filter((r) => r.name.includes('.js'));
      const totalJsBytes = jsResources.reduce((sum, r) => sum + (r.transferSize || r.encodedBodySize || 0), 0);
      return {
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
        loadEventMs: nav ? Math.round(nav.loadEventEnd) : 0,
        jsFileCount: jsResources.length,
        totalJsKb: Math.round(totalJsBytes / 1024),
        jsFiles: jsResources.map((r) => r.name.split('/').pop()),
      };
    });
    report.desktopPerf = { ...perf, wallMs: loadWallMs };

    // Overflow checks (desktop & mobile)
    report.overflowChecks.desktop1440 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    report.overflowChecks.mobile390 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    if (report.overflowChecks.desktop1440 || report.overflowChecks.mobile390) {
      failures.push(`Horizontal overflow detected: ${JSON.stringify(report.overflowChecks)}`);
    }

    // 3. Direct URL routing + History Back/Forward (skip welcome hero in localStorage to inspect main app routes)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/syllabus`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1600);
    const syllabusPath = new URL(page.url()).pathname;
    await page.goto(`${baseUrl}/backlog`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1600);
    const backlogPath = new URL(page.url()).pathname;
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    const backPath = new URL(page.url()).pathname;
    report.routingCheck = { syllabusPath, backlogPath, backPath };
    if (syllabusPath !== '/syllabus' || backlogPath !== '/backlog' || backPath !== '/syllabus') {
      failures.push(`URL routing mismatch: ${JSON.stringify(report.routingCheck)}`);
    }

    // 4. Service Worker registration & offline reload
    await page.goto(`${baseUrl}/`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const swRegistered = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const regs = await navigator.serviceWorker.getRegistrations();
      return regs.length > 0;
    });
    if (swRegistered) {
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForTimeout(500);
    }
    await context.setOffline(true);
    let offlineRendered = false;
    try {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 });
      await page.waitForTimeout(800);
      offlineRendered = await page.evaluate(() => (document.body?.innerText || '').trim().length > 20);
    } catch {
      offlineRendered = false;
    }
    await context.setOffline(false);
    report.offlineCheck = { swRegistered, offlineRendered };

    // Collect CSP violations
    report.cspViolations = await page.evaluate(() => window.__cspViolations || []);
    if (report.cspViolations.length > 0) {
      failures.push(`CSP violations detected: ${JSON.stringify(report.cspViolations)}`);
    }
    if (report.pageErrors.length > 0) {
      failures.push(`Page errors detected: ${JSON.stringify(report.pageErrors)}`);
    }
    if (report.consoleErrors.length > 0) {
      failures.push(`Console errors detected: ${JSON.stringify(report.consoleErrors)}`);
    }
    if (swRegistered && !offlineRendered) {
      failures.push('Service worker registered, but offline reload failed to render.');
    }

    console.log(JSON.stringify(report, null, 2));
    if (failures.length > 0) {
      console.error('VERIFY_WEB_FAILURES:\n- ' + failures.join('\n- '));
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
