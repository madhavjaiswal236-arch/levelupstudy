import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

// ============================================================================
// Self-contained security helpers (zero relative imports so Vercel Node ESM
// serverless runtime never fails with ERR_MODULE_NOT_FOUND / FUNCTION_INVOCATION_FAILED)
// ============================================================================

const REFRESH_COOKIE_NAME = 'levelup_g_rt';
const REFRESH_COOKIE_PATH = '/api/auth/google';
const REFRESH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

const PERMISSIONS_POLICY_HEADER =
  'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

const PRODUCTION_CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://www.gstatic.com https://www.googleapis.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://www.gstatic.com https://lh3.googleusercontent.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://levelupstudy.vercel.app wss://*.firebaseio.com",
  "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://*.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
].join('; ');

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function deriveCookieKey(secretMaterial: string): Buffer {
  const trimmed = secretMaterial.trim();
  if (!trimmed) {
    throw new Error('Missing cookie encryption key material');
  }
  return crypto.createHash('sha256').update(`levelup-g-rt-aes256gcm-v1:${trimmed}`).digest();
}

function sealRefreshToken(refreshToken: string, secretMaterial: string): string {
  const key = deriveCookieKey(secretMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify({ rt: refreshToken, v: 1 }), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

function openRefreshToken(cookieValue: string, secretMaterial: string): string | null {
  if (!cookieValue || typeof cookieValue !== 'string' || !secretMaterial.trim()) {
    return null;
  }
  try {
    const parts = cookieValue.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const authTag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) return null;

    const key = deriveCookieKey(secretMaterial);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plaintext);
    if (parsed && parsed.v === 1 && typeof parsed.rt === 'string' && parsed.rt.length > 0) {
      return parsed.rt;
    }
    return null;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isSecureCookieContext(protoHeader?: string, hostHeader?: string): boolean {
  const proto = (protoHeader || '').split(',')[0].trim().toLowerCase();
  const host = (hostHeader || '').split(',')[0].split(':')[0].trim().toLowerCase();
  if (proto === 'http' && (host === 'localhost' || host === '127.0.0.1')) {
    return false;
  }
  return true;
}

function buildRefreshCookieHeader(sealedValue: string, isSecure: boolean): string {
  const base = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(sealedValue)}; HttpOnly; Path=${REFRESH_COOKIE_PATH}; Max-Age=${REFRESH_COOKIE_MAX_AGE_SECONDS}`;
  if (isSecure) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function buildClearRefreshCookieHeader(isSecure: boolean): string {
  const base = `${REFRESH_COOKIE_NAME}=; HttpOnly; Path=${REFRESH_COOKIE_PATH}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  if (isSecure) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function buildOAuthCallbackHtml(params: {
  authCode: string;
  authError: string;
  authState: string;
  callbackPath: string;
}): string {
  const { authCode, authError, authState, callbackPath } = params;
  const safeErrorDisplay = authError
    ? `Authentication error: ${escapeHtml(authError)}`
    : 'Authentication successful! Closing window...';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Connecting Google Account...</title>
</head>
<body style="font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #09090b; color: #f4f4f5;">
  <div style="text-align: center; max-width: 400px; padding: 20px;">
    <h3 style="margin-bottom: 8px;">LevelUp Study</h3>
    <p style="color: #a1a1aa; font-size: 14px;">${safeErrorDisplay}</p>
  </div>
  <script>
    (function() {
      var callbackRedirectUri = window.location.origin + ${safeJsonForScript(callbackPath)};
      var authCode = ${safeJsonForScript(authCode)};
      var authError = ${safeJsonForScript(authError)};
      var authState = ${safeJsonForScript(authState)};
      var payload = {
        type: 'GOOGLE_AUTH_CALLBACK',
        code: authCode,
        error: authError,
        state: authState,
        redirectUri: callbackRedirectUri
      };
      var sentToOpener = false;
      if (window.opener && window.opener !== window) {
        try {
          window.opener.postMessage(payload, window.location.origin);
          sentToOpener = true;
        } catch(e) {}
      }
      try {
        var bc = new BroadcastChannel('levelup_google_auth');
        bc.postMessage(payload);
        bc.close();
      } catch(e) {}
      if (sentToOpener) {
        setTimeout(function() { window.close(); }, 200);
      } else {
        var qs = authError
          ? 'google_auth_error=' + encodeURIComponent(authError)
          : 'google_auth_code=' + encodeURIComponent(authCode);
        if (authState) {
          qs += '&google_auth_state=' + encodeURIComponent(authState);
        }
        window.location.href = '/?' + qs;
      }
    })();
  </script>
</body>
</html>`;
}

// ============================================================================
// OAuth Client Discovery & Request Handler
// ============================================================================

interface OAuthClientRecord {
  clientId: string;
  clientSecret: string;
  redirectUris: string[];
}

const DEFAULT_CLIENT_ID =
  '807015900608-gagaqm29c2ol637rvqp0a0p14ovft8po.apps.googleusercontent.com';

const KNOWN_TARGET_REDIRECT_URIS = [
  'https://ais-dev-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app/api/auth/callback',
  'https://levelupstudy.vercel.app',
  'https://levelupstudy.vercel.app/__/auth/handler',
];

function loadOAuthClients(): { targetClientId: string; clients: Map<string, OAuthClientRecord>; envClientId: string } {
  const clients = new Map<string, OAuthClientRecord>();
  let firebaseOAuthClientId = '';

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (config.oAuthClientId) {
        firebaseOAuthClientId = String(config.oAuthClientId).trim();
      }
    }
  } catch {
    // ignore
  }

  const targetClientId = firebaseOAuthClientId || DEFAULT_CLIENT_ID;

  const registerOAuthJson = (rawJson: string): boolean => {
    const trimmed = rawJson.trim();
    if (!trimmed.startsWith('{')) return false;
    try {
      const parsed = JSON.parse(trimmed);
      const webCfg = parsed.web || parsed.installed || parsed;
      const secret = typeof webCfg?.client_secret === 'string' ? webCfg.client_secret.trim() : '';
      const clientId = typeof webCfg?.client_id === 'string' ? webCfg.client_id.trim() : targetClientId;
      if (!secret) return false;
      const existing = clients.get(clientId);
      const parsedRedirects = Array.isArray(webCfg?.redirect_uris) ? webCfg.redirect_uris : [];
      clients.set(clientId, {
        clientId,
        clientSecret: secret,
        redirectUris: parsedRedirects.length > 0 ? parsedRedirects : existing?.redirectUris || [],
      });
      return true;
    } catch {
      return false;
    }
  };

  for (const dirPath of [process.cwd()]) {
    try {
      if (fs.existsSync(dirPath)) {
        const files = fs.readdirSync(dirPath);
        for (const file of files) {
          if (file.startsWith('client_secret') && file.endsWith('.json')) {
            try {
              registerOAuthJson(fs.readFileSync(path.join(dirPath, file), 'utf8'));
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  const jsonCandidateEnvKeys = [
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_CLIENT_SECRET_JSON',
    'GOOGLE_OAUTH_JSON',
    'GOOGLE_OAUTH_SECRET',
    'GOOGLE_CREDENTIALS',
    'GOOGLE_AUTH_JSON',
    'CLIENT_SECRET_JSON',
  ];
  for (const key of jsonCandidateEnvKeys) {
    const val = process.env[key];
    if (typeof val === 'string') {
      registerOAuthJson(val);
    }
  }
  for (const val of Object.values(process.env)) {
    if (typeof val === 'string' && val.trim().startsWith('{') && val.includes('client_secret')) {
      registerOAuthJson(val);
    }
  }

  const envClientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const rawEnvSecret = (
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.GOOGLE_OAUTH_SECRET ||
    process.env.CLIENT_SECRET ||
    ''
  ).trim();
  const envClientSecret = rawEnvSecret.startsWith('{') ? '' : rawEnvSecret;

  if (envClientSecret) {
    if (!clients.has(targetClientId)) {
      clients.set(targetClientId, {
        clientId: targetClientId,
        clientSecret: envClientSecret,
        redirectUris: KNOWN_TARGET_REDIRECT_URIS,
      });
    }
    if (envClientId && envClientId !== targetClientId && !clients.has(envClientId)) {
      clients.set(envClientId, {
        clientId: envClientId,
        clientSecret: envClientSecret,
        redirectUris: [],
      });
    }
  }

  return { targetClientId, clients, envClientId };
}

function getActiveOAuthClient(
  state: ReturnType<typeof loadOAuthClients>,
  preferredClientId?: string
): OAuthClientRecord | null {
  const { targetClientId, clients, envClientId } = state;
  if (clients.has(targetClientId) && (!preferredClientId || preferredClientId === targetClientId)) {
    return clients.get(targetClientId)!;
  }
  if (preferredClientId && clients.has(preferredClientId)) {
    return clients.get(preferredClientId)!;
  }
  if (clients.has(targetClientId)) {
    return clients.get(targetClientId)!;
  }
  if (envClientId && clients.has(envClientId)) {
    return clients.get(envClientId)!;
  }
  const first = clients.values().next();
  return first.done ? null : first.value;
}

function resolveRedirectUriForOrigin(
  client: OAuthClientRecord | null,
  targetClientId: string,
  origin: string
): { redirectUri: string | null; offlineSupported: boolean } {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!client || !cleanOrigin) {
    return { redirectUri: null, offlineSupported: false };
  }

  if (process.env.GOOGLE_REDIRECT_URI) {
    return { redirectUri: process.env.GOOGLE_REDIRECT_URI.trim(), offlineSupported: true };
  }

  const effectiveRedirects =
    client.redirectUris.length > 0
      ? client.redirectUris
      : client.clientId === targetClientId
        ? KNOWN_TARGET_REDIRECT_URIS
        : [];

  if (effectiveRedirects.length > 0) {
    const candidates = [
      `${cleanOrigin}/api/auth/google/callback`,
      `${cleanOrigin}/api/auth/callback`,
      cleanOrigin,
      `${cleanOrigin}/`,
    ];
    for (const candidate of candidates) {
      if (effectiveRedirects.includes(candidate)) {
        return { redirectUri: candidate, offlineSupported: true };
      }
    }
    return { redirectUri: null, offlineSupported: false };
  }

  try {
    const parsed = new URL(cleanOrigin);
    if (parsed.hostname === 'levelupstudy.vercel.app') {
      return { redirectUri: cleanOrigin, offlineSupported: true };
    }
  } catch {
    // ignore
  }
  return { redirectUri: `${cleanOrigin}/api/auth/google/callback`, offlineSupported: true };
}

function isAllowedOrigin(originUrl: string): boolean {
  const configuredOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const allowedOrigins = new Set([
    'http://localhost:3000',
    'http://localhost:5173',
    'capacitor://localhost',
    'http://localhost',
    'https://localhost',
    ...configuredOrigins,
  ]);
  if (allowedOrigins.has(originUrl)) return true;

  try {
    const parsed = new URL(originUrl);
    const hostname = parsed.hostname;
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    const allowedHosts = new Set([
      'levelup-study.vercel.app',
      'levelupstudy.vercel.app',
      'ais-pre-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app',
      'ais-dev-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app',
    ]);
    if (allowedHosts.has(hostname)) return true;
    if (process.env.APP_URL && new URL(process.env.APP_URL).hostname === hostname) return true;
  } catch {
    return false;
  }
  return process.env.NODE_ENV !== 'production';
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: IncomingMessage & { body?: any }): Promise<Record<string, any>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1024 * 1024) break;
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function getCookieSecretMaterial(activeClient: OAuthClientRecord): string {
  return (process.env.SESSION_SECRET || activeClient.clientSecret).trim();
}

export default async function handler(
  req: IncomingMessage & { body?: any },
  res: ServerResponse
) {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', PERMISSIONS_POLICY_HEADER);
    res.setHeader('Content-Security-Policy', PRODUCTION_CSP_HEADER);

    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (originHeader) {
      if (isAllowedOrigin(originHeader)) {
        res.setHeader('Access-Control-Allow-Origin', originHeader);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      } else {
        return sendJson(res, 403, { error: 'CORS policy: Origin forbidden' });
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');

    if (req.method === 'OPTIONS') {
      res.statusCode = 200;
      res.end();
      return;
    }

    const rawHost =
      (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
      (typeof req.headers.host === 'string' && req.headers.host) ||
      'levelupstudy.vercel.app';
    const host = rawHost.split(',')[0].trim() || 'levelupstudy.vercel.app';

    const rawProto =
      (typeof req.headers['x-forwarded-proto'] === 'string' && req.headers['x-forwarded-proto']) ||
      'https';
    const proto = rawProto.split(',')[0].trim() === 'http' ? 'http' : 'https';

    const isSecure = isSecureCookieContext(proto, host);
    const parsedUrl = new URL(req.url || '/', `${proto}://${host}`);
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

    if (!originHeader && req.method === 'POST' && pathname.startsWith('/api/auth/google/') && typeof req.headers.referer === 'string') {
      try {
        const refererOrigin = new URL(req.headers.referer).origin;
        if (!isAllowedOrigin(refererOrigin)) {
          return sendJson(res, 403, { error: 'CSRF policy: Referer origin forbidden' });
        }
      } catch {
        return sendJson(res, 403, { error: 'CSRF policy: Invalid referer' });
      }
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { status: 'ok', mode: 'offline-coach' });
    }

    const oauthState = loadOAuthClients();

    if (req.method === 'GET' && pathname === '/api/auth/google/config') {
      const preferredClientId = parsedUrl.searchParams.get('clientId')?.trim() || undefined;
      const activeClient = getActiveOAuthClient(oauthState, preferredClientId);
      const rawOrigin =
        parsedUrl.searchParams.get('origin')?.trim() ||
        originHeader ||
        `${proto}://${host}`;
      const { redirectUri, offlineSupported } = resolveRedirectUriForOrigin(
        activeClient,
        oauthState.targetClientId,
        rawOrigin
      );
      return sendJson(res, 200, {
        configured: Boolean(activeClient),
        clientId: activeClient?.clientId || oauthState.targetClientId,
        redirectUri,
        offlineSupported: Boolean(activeClient && offlineSupported),
      });
    }

    if (
      req.method === 'GET' &&
      (pathname === '/api/auth/google/callback' || pathname === '/api/auth/callback')
    ) {
      const authCode = parsedUrl.searchParams.get('code') || '';
      const authError = parsedUrl.searchParams.get('error') || '';
      const authState = parsedUrl.searchParams.get('state') || '';
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(buildOAuthCallbackHtml({ authCode, authError, authState, callbackPath: pathname }));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/google/exchange') {
      const body = await readJsonBody(req);
      const code = typeof body.code === 'string' ? body.code : '';
      const redirectUri = typeof body.redirect_uri === 'string' && body.redirect_uri ? body.redirect_uri : 'postmessage';
      const clientId = typeof body.client_id === 'string' ? body.client_id.trim() : undefined;
      const codeVerifier = typeof body.code_verifier === 'string' ? body.code_verifier.trim() : '';
      const isNativeCapacitor = body.client_platform === 'capacitor';

      if (!code) {
        return sendJson(res, 400, { error: 'Missing or invalid authorization code' });
      }

      const activeClient = getActiveOAuthClient(oauthState, clientId);
      if (!activeClient) {
        return sendJson(res, 500, {
          error: 'Google OAuth backend is not configured. Please set GOOGLE_CLIENT_SECRET in environment variables.',
        });
      }

      const params = new URLSearchParams({
        code,
        client_id: activeClient.clientId,
        client_secret: activeClient.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });
      if (codeVerifier) {
        params.set('code_verifier', codeVerifier);
      }

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });

      const tokenData: any = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        return sendJson(res, 400, {
          error: 'Failed to exchange authorization code with Google',
          details: tokenData.error_description || tokenData.error || `Google token endpoint HTTP ${tokenRes.status}`,
        });
      }

      if (tokenData.refresh_token) {
        const sealed = sealRefreshToken(tokenData.refresh_token, getCookieSecretMaterial(activeClient));
        res.setHeader('Set-Cookie', buildRefreshCookieHeader(sealed, isSecure));
      }

      return sendJson(res, 200, {
        access_token: tokenData.access_token,
        ...(isNativeCapacitor && tokenData.refresh_token ? { refresh_token: tokenData.refresh_token } : {}),
        has_refresh_cookie: Boolean(tokenData.refresh_token),
        id_token: tokenData.id_token || null,
        expires_in: typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3599,
        scope: tokenData.scope,
        client_id: activeClient.clientId,
      });
    }

    if (req.method === 'POST' && pathname === '/api/auth/google/refresh') {
      const body = await readJsonBody(req);
      const bodyRefreshToken = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
      const clientId = typeof body.client_id === 'string' ? body.client_id.trim() : undefined;

      const activeClient = getActiveOAuthClient(oauthState, clientId);
      if (!activeClient) {
        return sendJson(res, 500, {
          error: 'Google OAuth backend is not configured. Please set GOOGLE_CLIENT_SECRET in environment variables.',
        });
      }

      const cookieHeader = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
      const cookies = parseCookies(cookieHeader);
      const cookieRefreshToken = cookies[REFRESH_COOKIE_NAME]
        ? openRefreshToken(cookies[REFRESH_COOKIE_NAME], getCookieSecretMaterial(activeClient))
        : null;
      const effectiveRefreshToken = cookieRefreshToken || bodyRefreshToken;

      if (!effectiveRefreshToken) {
        return sendJson(res, 401, { error: 'Missing or expired Google session cookie' });
      }

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          refresh_token: effectiveRefreshToken,
          client_id: activeClient.clientId,
          client_secret: activeClient.clientSecret,
          grant_type: 'refresh_token',
        }).toString(),
      });

      const tokenData: any = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        if (tokenData.error === 'invalid_grant') {
          res.setHeader('Set-Cookie', buildClearRefreshCookieHeader(isSecure));
        }
        return sendJson(res, 401, {
          error: 'Failed to refresh token with Google',
          details: tokenData.error_description || tokenData.error || `Google token endpoint HTTP ${tokenRes.status}`,
        });
      }

      return sendJson(res, 200, {
        access_token: tokenData.access_token,
        expires_in: typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3599,
      });
    }

    if (req.method === 'POST' && pathname === '/api/auth/google/logout') {
      res.setHeader('Set-Cookie', buildClearRefreshCookieHeader(isSecure));
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'API route not found' });
  } catch (error: any) {
    console.error('Vercel API handler error:', error?.message || 'internal_error');
    return sendJson(res, 500, {
      error: 'Internal server error',
      details: error?.message || String(error),
    });
  }
}
