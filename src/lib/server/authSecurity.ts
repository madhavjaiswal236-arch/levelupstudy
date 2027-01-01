import * as crypto from 'node:crypto';

export const REFRESH_COOKIE_NAME = 'levelup_g_rt';
const REFRESH_COOKIE_PATH = '/api/auth/google';
const REFRESH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

export const PERMISSIONS_POLICY_HEADER =
  'camera=(), microphone=(self), geolocation=(), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com"), usb=()';

export function buildCspHeader(scriptNonce?: string): string {
  const scriptSrc = scriptNonce
    ? `script-src 'nonce-${scriptNonce}'`
    : "script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com https://www.googleapis.com https://checkout.razorpay.com";
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https://*.googleusercontent.com https://www.gstatic.com https://lh3.googleusercontent.com https://cdn.razorpay.com",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://levelupstudy.vercel.app https://levelup-study-api.madhavjaiswal236.workers.dev https://api.razorpay.com https://lumberjack.razorpay.com wss://*.firebaseio.com",
    "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://*.google.com https://api.razorpay.com https://checkout.razorpay.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "form-action 'self' https://accounts.google.com https://api.razorpay.com",
  ].join('; ');
}

export const PRODUCTION_CSP_HEADER = buildCspHeader();

/**
 * Escapes all HTML special characters to neutralize reflected XSS (FORT-003).
 */
export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Serializes a value safely for embedding inside an inline <script> tag,
 * escaping '<', '>', '&', and Unicode line separators so </script> breakout is impossible.
 */
export function safeJsonForScript(value: unknown): string {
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

/**
 * Encrypts a Google OAuth refresh token into a tamper-proof AES-256-GCM cookie payload (FORT-006).
 */
export function sealRefreshToken(refreshToken: string, secretMaterial: string): string {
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

/**
 * Decrypts and verifies an AES-256-GCM sealed refresh token cookie payload.
 * Returns null if tampered, expired format, or wrong key.
 */
export function openRefreshToken(cookieValue: string, secretMaterial: string): string | null {
  if (!cookieValue || typeof cookieValue !== 'string' || !secretMaterial.trim()) {
    return null;
  }
  try {
    const parts = cookieValue.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const authTag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (
      iv.length !== 12 ||
      authTag.length !== 16 ||
      ciphertext.length === 0 ||
      iv.toString('base64url') !== parts[1] ||
      authTag.toString('base64url') !== parts[2] ||
      ciphertext.toString('base64url') !== parts[3]
    ) {
      return null;
    }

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

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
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

export function isSecureCookieContext(protoHeader?: string, hostHeader?: string): boolean {
  const proto = (protoHeader || '').split(',')[0].trim().toLowerCase();
  const rawHost = (hostHeader || '').trim();
  // Reject multi-value X-Forwarded-Host headers (e.g. "localhost, evil.example") — fail closed to Secure.
  if (rawHost.includes(',')) {
    return true;
  }
  const host = rawHost.split(':')[0].trim().toLowerCase();
  if (proto === 'http' && (host === 'localhost' || host === '127.0.0.1')) {
    return false;
  }
  return true;
}

export function buildRefreshCookieHeader(sealedValue: string, isSecure: boolean): string {
  const base = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(sealedValue)}; HttpOnly; Path=${REFRESH_COOKIE_PATH}; Max-Age=${REFRESH_COOKIE_MAX_AGE_SECONDS}`;
  if (isSecure) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

export function buildClearRefreshCookieHeader(isSecure: boolean): string {
  const base = `${REFRESH_COOKIE_NAME}=; HttpOnly; Path=${REFRESH_COOKIE_PATH}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  if (isSecure) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

/**
 * Builds hardened OAuth popup callback HTML:
 * - HTML-escapes any error query param (prevents reflected XSS, FORT-003)
 * - Uses strict window.location.origin as postMessage targetOrigin (never '*')
 * - Forwards OAuth `state` nonce for CSRF verification
 */
export function buildOAuthCallbackHtml(params: {
  authCode: string;
  authError: string;
  authState: string;
  callbackPath: string;
  nonce?: string;
}): string {
  const { authCode, authError, authState, callbackPath, nonce } = params;
  const safeErrorDisplay = authError
    ? `Authentication error: ${escapeHtml(authError)}`
    : 'Authentication successful! Closing window...';
  const scriptTag = nonce ? `<script nonce="${escapeHtml(nonce)}">` : '<script>';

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
  ${scriptTag}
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
