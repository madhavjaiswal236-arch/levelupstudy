/**
 * LevelUp Study (Tracker 360) — Production Cloudflare Worker API
 * 100% Free Tier Friendly (100,000 req/day, 0 ms cold start, commercial use allowed).
 *
 * Handles:
 *   - Google OAuth offline exchange / refresh / logout
 *   - Razorpay one-time pass checkout (Rs 9 30-Day Trial, Rs 99 Lifetime Founding Pass)
 *   - Signed Razorpay webhook + instant payment verification
 *   - Firestore Spark REST API entitlement writes via Service Account JWT (no Blaze required)
 *   - Optional BYOK Gemini AI Mentor proxy (/api/ai/test, /api/ai/mentor, /api/ai/chat)
 */

export const PLAN_CONFIG = {
  pass_30d: { amountPaise: 900, durationMs: 30 * 24 * 60 * 60 * 1000, currency: 'INR' },
  lifetime: { amountPaise: 9900, durationMs: null, currency: 'INR' },
};

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

let jwksCache = { keys: null, expiresAt: 0 };
let serviceTokenCache = { token: null, expiresAt: 0 };

function base64UrlEncodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeJson(obj) {
  return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function base64UrlDecodeToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pemToArrayBuffer(pem) {
  const cleaned = String(pem || '')
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const max = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < max; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export async function verifyHmacSha256Hex(secret, message, providedHex) {
  if (!secret || typeof providedHex !== 'string' || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }
  const expected = await hmacSha256Hex(secret, message);
  return constantTimeEqual(expected.toLowerCase(), providedHex.toLowerCase());
}

export function computeNextEntitlement(existing, purchasedPlan, nowMs) {
  const safePlan = purchasedPlan === 'lifetime' ? 'lifetime' : 'pass_30d';
  if (existing && existing.plan === 'lifetime' && existing.active !== false) {
    return { plan: 'lifetime', expiresAt: null, active: true };
  }
  if (safePlan === 'lifetime') {
    return { plan: 'lifetime', expiresAt: null, active: true };
  }
  const currentExpiry =
    existing && existing.plan === 'pass_30d' && existing.active !== false && typeof existing.expiresAt === 'number'
      ? existing.expiresAt
      : 0;
  const baseMs = Math.max(nowMs, currentExpiry);
  return {
    plan: 'pass_30d',
    expiresAt: baseMs + PLAN_CONFIG.pass_30d.durationMs,
    active: true,
  };
}

function getCorsHeaders(request, env) {
  const reqOrigin = request.headers.get('Origin') || '';
  const rawAllowed = String(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || '').trim();
  const list = rawAllowed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let allowOrigin = '';
  if (reqOrigin && list.includes(reqOrigin)) {
    allowOrigin = reqOrigin;
  } else if (list.length === 1 && list[0] === '*') {
    allowOrigin = '*';
  } else if (reqOrigin && /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(reqOrigin) && env.ALLOW_PAGES_PREVIEWS === 'true') {
    allowOrigin = reqOrigin;
  } else if (reqOrigin && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(reqOrigin)) {
    allowOrigin = reqOrigin;
  } else if (list.length > 0 && list[0] !== '*') {
    allowOrigin = list[0];
  }

  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Gemini-Api-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (allowOrigin) headers['Access-Control-Allow-Origin'] = allowOrigin;
  return headers;
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders,
    },
  });
}

async function fetchJwks(fetchImpl) {
  if (jwksCache.keys && Date.now() < jwksCache.expiresAt) return jwksCache.keys;
  const res = await fetchImpl(FIREBASE_JWKS_URL);
  if (!res.ok) throw new Error('Unable to fetch Firebase JWKS');
  const data = await res.json();
  const cc = res.headers.get('Cache-Control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const ttlMs = match ? Math.max(300, Number(match[1])) * 1000 : 3600 * 1000;
  jwksCache = { keys: data.keys || [], expiresAt: Date.now() + ttlMs };
  return jwksCache.keys;
}

export async function verifyFirebaseIdToken(request, env, fetchImpl = fetch) {
  const projectId = String(env.FIREBASE_PROJECT_ID || '').trim();
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is not configured');

  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(parts[1])));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.googleapis.com/${projectId}`) return null;
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) return null;

  const keys = await fetchJwks(fetchImpl);
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    base64UrlDecodeToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

async function getServiceAccountAccessToken(env, fetchImpl = fetch) {
  if (serviceTokenCache.token && Date.now() < serviceTokenCache.expiresAt) {
    return serviceTokenCache.token;
  }
  const clientEmail = String(env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyPem = String(env.FIREBASE_PRIVATE_KEY || '').trim();
  if (!clientEmail || !privateKeyPem) {
    throw new Error('Firebase Service Account secrets are missing');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncodeJson({ alg: 'RS256', typ: 'JWT' });
  const claimB64 = base64UrlEncodeJson({
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: GOOGLE_TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  });
  const signingInput = `${headerB64}.${claimB64}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput));
  const assertion = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(sig))}`;

  const tokenRes = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Service account OAuth failed (${tokenRes.status})`);
  }
  const data = await tokenRes.json();
  serviceTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, (data.expires_in || 3600) - 120) * 1000,
  };
  return data.access_token;
}

function entitlementDocUrl(env, uid) {
  const projectId = String(env.FIREBASE_PROJECT_ID || '').trim();
  const dbId = String(env.FIREBASE_DATABASE_ID || '(default)').trim() || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/entitlements/${encodeURIComponent(uid)}`;
}

function parseFirestoreEntitlement(docJson) {
  const f = docJson && docJson.fields;
  if (!f) return null;
  const processedRaw = f.processedPaymentIds && f.processedPaymentIds.arrayValue && f.processedPaymentIds.arrayValue.values;
  const processedPaymentIds = Array.isArray(processedRaw)
    ? processedRaw.map((v) => v && v.stringValue).filter(Boolean)
    : [];
  return {
    plan: f.plan ? f.plan.stringValue : 'none',
    active: f.active ? f.active.booleanValue : true,
    expiresAt: f.expiresAt && f.expiresAt.integerValue != null
      ? Number(f.expiresAt.integerValue)
      : f.expiresAt && f.expiresAt.doubleValue != null
      ? Number(f.expiresAt.doubleValue)
      : null,
    paidAt: f.paidAt && f.paidAt.integerValue != null
      ? Number(f.paidAt.integerValue)
      : null,
    paymentId: f.paymentId ? f.paymentId.stringValue : null,
    orderId: f.orderId ? f.orderId.stringValue : null,
    lastPaymentId: f.lastPaymentId ? f.lastPaymentId.stringValue : null,
    processedPaymentIds,
  };
}

function toFirestoreFields(record) {
  const fields = {
    uid: { stringValue: record.uid },
    plan: { stringValue: record.plan },
    active: { booleanValue: record.active === true },
    paidAt: { integerValue: String(Math.round(record.paidAt)) },
    updatedAt: { integerValue: String(Math.round(record.updatedAt)) },
    paymentId: { stringValue: String(record.paymentId || '') },
    orderId: { stringValue: String(record.orderId || '') },
    lastPaymentId: { stringValue: String(record.paymentId || '') },
    source: { stringValue: String(record.source || 'razorpay') },
    processedPaymentIds: {
      arrayValue: {
        values: (record.processedPaymentIds || []).slice(-50).map((id) => ({ stringValue: String(id) })),
      },
    },
  };
  if (record.expiresAt == null) {
    fields.expiresAt = { nullValue: null };
  } else {
    fields.expiresAt = { integerValue: String(Math.round(record.expiresAt)) };
  }
  return fields;
}

export async function readEntitlement(env, uid, fetchImpl = fetch) {
  const token = await getServiceAccountAccessToken(env, fetchImpl);
  const res = await fetchImpl(entitlementDocUrl(env, uid), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read failed (${res.status})`);
  const json = await res.json();
  return parseFirestoreEntitlement(json);
}

export async function grantEntitlementIdempotent(env, params, fetchImpl = fetch) {
  const { uid, plan, paymentId, orderId, source = 'razorpay', nowMs = Date.now() } = params;
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Invalid UID for entitlement grant');
  }
  if (!PLAN_CONFIG[plan]) {
    throw new Error('Invalid plan for entitlement grant');
  }

  const existing = await readEntitlement(env, uid, fetchImpl);
  const processed = Array.isArray(existing?.processedPaymentIds) ? [...existing.processedPaymentIds] : [];
  if (paymentId && (existing?.lastPaymentId === paymentId || processed.includes(paymentId))) {
    return { entitlement: existing, alreadyProcessed: true };
  }

  const next = computeNextEntitlement(existing, plan, nowMs);
  if (paymentId) processed.push(paymentId);

  const record = {
    uid,
    plan: next.plan,
    active: true,
    expiresAt: next.expiresAt,
    paidAt: nowMs,
    updatedAt: nowMs,
    paymentId: paymentId || '',
    orderId: orderId || '',
    source,
    processedPaymentIds: processed.slice(-50),
  };

  const token = await getServiceAccountAccessToken(env, fetchImpl);
  const res = await fetchImpl(entitlementDocUrl(env, uid), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(record) }),
  });
  if (!res.ok) {
    throw new Error(`Firestore write failed (${res.status})`);
  }
  return { entitlement: record, alreadyProcessed: false };
}

function razorpayAuthHeader(env) {
  const keyId = String(env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) throw new Error('Razorpay credentials are not configured');
  return 'Basic ' + btoa(`${keyId}:${keySecret}`);
}

async function handleGeminiProxy(request, pathname, corsHeaders, fetchImpl = fetch) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400, corsHeaders);
  }
  const apiKey = String(body.apiKey || request.headers.get('X-Gemini-Api-Key') || '').trim();
  if (!apiKey || apiKey.length < 20 || apiKey.length > 250 || /[\r\n\0]/.test(apiKey)) {
    return jsonResponse({ code: 'INVALID_API_KEY', error: 'Missing or invalid Gemini API key.' }, 400, corsHeaders);
  }

  let promptContents;
  if (pathname === '/api/ai/test') {
    promptContents = [{ role: 'user', parts: [{ text: 'Reply strictly with: OK' }] }];
  } else if (pathname === '/api/ai/mentor') {
    const contextText = typeof body.studentContext === 'string'
      ? body.studentContext.slice(0, 12000)
      : JSON.stringify(body.studentContext || body.summary || {}).slice(0, 12000);
    promptContents = [{
      role: 'user',
      parts: [{
        text: `You are LevelUp Study's concise JEE/NEET mentor. Return JSON with keys headline, racePosition, priorityDiagnosis, actionPlan (array of 3 strings), mindsetLock, fullBriefing.\nStudent snapshot:\n${contextText}`,
      }],
    }];
  } else {
    const messages = Array.isArray(body.messages) ? body.messages.slice(-16) : [];
    const userMsg = typeof body.message === 'string' ? body.message.trim() : '';
    promptContents = messages
      .filter((m) => m && typeof m.content === 'string')
      .map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: m.content.slice(0, 4000) }],
      }));
    if (userMsg) promptContents.push({ role: 'user', parts: [{ text: userMsg.slice(0, 4000) }] });
    if (!promptContents.length) {
      return jsonResponse({ error: 'Empty message' }, 400, corsHeaders);
    }
  }

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    const res = await fetchImpl(`${GEMINI_API_BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: promptContents,
        generationConfig: {
          temperature: pathname === '/api/ai/test' ? 0 : 0.4,
          maxOutputTokens: pathname === '/api/ai/test' ? 16 : 900,
          ...(pathname === '/api/ai/mentor' ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      lastErr = { status: res.status, message: errData?.error?.message || `Gemini HTTP ${res.status}` };
      if (res.status === 401 || res.status === 403) break;
      continue;
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (pathname === '/api/ai/test') {
      return jsonResponse({ ok: true, modelUsed: model }, 200, corsHeaders);
    }
    if (pathname === '/api/ai/mentor') {
      try {
        const parsed = JSON.parse(text);
        return jsonResponse({ ...parsed, modelUsed: model }, 200, corsHeaders);
      } catch {
        return jsonResponse({
          headline: 'Today’s Study Briefing',
          racePosition: 'Stay steady',
          priorityDiagnosis: text.slice(0, 400),
          actionPlan: ['Complete today’s top pending lecture', 'Log timed PYQs', 'Review weak chapters before sleep'],
          mindsetLock: 'One focused block beats ten scattered hours.',
          fullBriefing: text,
          modelUsed: model,
        }, 200, corsHeaders);
      }
    }
    return jsonResponse({ reply: text, modelUsed: model }, 200, corsHeaders);
  }

  const safeMsg = String(lastErr?.message || 'Gemini request failed').replace(/AIza[A-Za-z0-9_-]{10,}/g, '[REDACTED]');
  return jsonResponse({ code: 'GEMINI_ERROR', error: safeMsg }, lastErr?.status === 401 ? 401 : 502, corsHeaders);
}

export async function handleRequest(request, env, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const verifyIdTokenImpl = deps.verifyIdTokenImpl || ((req, e) => verifyFirebaseIdToken(req, e, fetchImpl));
  const grantImpl = deps.grantImpl || ((e, params) => grantEntitlementIdempotent(e, params, fetchImpl));
  const readEntitlementImpl = deps.readEntitlementImpl || ((e, uid) => readEntitlement(e, uid, fetchImpl));

  const corsHeaders = getCorsHeaders(request, env);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === '/api/health' || pathname === '/') {
    return jsonResponse({
      status: 'ok',
      service: 'levelup-study-worker',
      oauthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      paymentsConfigured: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
      firebaseAdminConfigured: Boolean(env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY),
    }, 200, corsHeaders);
  }

  // ---- Google OAuth ----
  if (pathname === '/api/auth/google/config' && request.method === 'GET') {
    return jsonResponse({
      configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      clientId: env.GOOGLE_CLIENT_ID || null,
    }, 200, corsHeaders);
  }

  if (pathname === '/api/auth/google/refresh' && request.method === 'POST') {
    try {
      const body = await request.json();
      const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
      if (!refreshToken) return jsonResponse({ error: 'Missing refresh_token parameter' }, 400, corsHeaders);
      const tokenRes = await fetchImpl(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      return jsonResponse(await tokenRes.json(), tokenRes.status, corsHeaders);
    } catch {
      return jsonResponse({ error: 'Internal worker error' }, 500, corsHeaders);
    }
  }

  if (pathname === '/api/auth/google/exchange' && request.method === 'POST') {
    try {
      const body = await request.json();
      if (!body.code) return jsonResponse({ error: 'Missing authorization code' }, 400, corsHeaders);
      const tokenRes = await fetchImpl(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          code: body.code,
          redirect_uri: body.redirect_uri || 'postmessage',
          grant_type: 'authorization_code',
        }),
      });
      return jsonResponse(await tokenRes.json(), tokenRes.status, corsHeaders);
    } catch {
      return jsonResponse({ error: 'Internal worker error' }, 500, corsHeaders);
    }
  }

  if (pathname === '/api/auth/google/logout' && request.method === 'POST') {
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  // ---- Optional BYOK Gemini AI Proxy ----
  if (
    request.method === 'POST' &&
    (pathname === '/api/ai/test' || pathname === '/api/ai/mentor' || pathname === '/api/ai/chat')
  ) {
    try {
      return await handleGeminiProxy(request, pathname, corsHeaders, fetchImpl);
    } catch {
      return jsonResponse({ error: 'AI proxy error' }, 502, corsHeaders);
    }
  }

  // ---- Razorpay Payments & Entitlements ----
  if (pathname === '/api/payments/status' && request.method === 'GET') {
    try {
      const user = await verifyIdTokenImpl(request, env);
      if (!user) return jsonResponse({ error: 'Authentication required' }, 401, corsHeaders);
      const record = await readEntitlementImpl(env, user.uid);
      return jsonResponse({ entitlement: record || { plan: 'none', active: false } }, 200, corsHeaders);
    } catch (err) {
      console.error('Status check failed:', String(err));
      return jsonResponse({ error: 'Unable to fetch pass status' }, 500, corsHeaders);
    }
  }

  if ((pathname === '/api/payments/create-order' || pathname === '/api/create-order') && request.method === 'POST') {
    try {
      const user = await verifyIdTokenImpl(request, env);
      if (!user) return jsonResponse({ error: 'Please sign in with Google first.' }, 401, corsHeaders);

      const body = await request.json().catch(() => ({}));
      const plan = body && body.plan;
      const cfg = PLAN_CONFIG[plan];
      if (!cfg) {
        return jsonResponse({ error: 'Invalid pass plan. Choose pass_30d or lifetime.' }, 400, corsHeaders);
      }

      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
        return jsonResponse({ error: 'Payments are not configured yet.' }, 503, corsHeaders);
      }

      // Amount is strictly server-determined (NEVER read from client request)
      const receipt = `lu_${user.uid.slice(0, 12)}_${Date.now().toString(36)}`.slice(0, 40);
      const rzpRes = await fetchImpl(`${RAZORPAY_API_BASE}/orders`, {
        method: 'POST',
        headers: {
          Authorization: razorpayAuthHeader(env),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: cfg.amountPaise,
          currency: cfg.currency,
          receipt,
          notes: {
            uid: user.uid,
            plan,
            email: user.email || '',
          },
        }),
      });
      const orderData = await rzpRes.json().catch(() => ({}));
      if (!rzpRes.ok || !orderData.id) {
        return jsonResponse(
          { error: orderData?.error?.description || 'Failed to create payment order' },
          502,
          corsHeaders,
        );
      }

      return jsonResponse({
        order_id: orderData.id,
        orderId: orderData.id,
        amount: cfg.amountPaise,
        currency: cfg.currency,
        plan,
        keyId: String(env.RAZORPAY_KEY_ID).trim(),
      }, 200, corsHeaders);
    } catch (err) {
      console.error('Create order failed:', String(err));
      return jsonResponse({ error: 'Unable to initiate payment' }, 500, corsHeaders);
    }
  }

  if ((pathname === '/api/payments/verify' || pathname === '/api/verify-payment') && request.method === 'POST') {
    try {
      const user = await verifyIdTokenImpl(request, env);
      if (!user) return jsonResponse({ error: 'Authentication required' }, 401, corsHeaders);

      const body = await request.json().catch(() => ({}));
      const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
      const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
      const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';
      if (!orderId || !paymentId || !signature) {
        return jsonResponse({ error: 'Missing payment verification fields' }, 400, corsHeaders);
      }

      const validSig = await verifyHmacSha256Hex(
        String(env.RAZORPAY_KEY_SECRET || '').trim(),
        `${orderId}|${paymentId}`,
        signature,
      );
      if (!validSig) {
        return jsonResponse({ error: 'Invalid payment signature' }, 400, corsHeaders);
      }

      const authHeader = razorpayAuthHeader(env);
      const [orderRes, payRes] = await Promise.all([
        fetchImpl(`${RAZORPAY_API_BASE}/orders/${encodeURIComponent(orderId)}`, {
          headers: { Authorization: authHeader },
        }),
        fetchImpl(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Authorization: authHeader },
        }),
      ]);
      if (!orderRes.ok || !payRes.ok) {
        return jsonResponse({ error: 'Could not confirm payment with Razorpay' }, 502, corsHeaders);
      }

      const order = await orderRes.json();
      const payment = await payRes.json();
      const notes = order.notes || {};
      const plan = notes.plan;
      const cfg = PLAN_CONFIG[plan];

      if (!cfg) {
        return jsonResponse({ error: 'Order is missing a valid pass plan' }, 400, corsHeaders);
      }
      if (notes.uid !== user.uid) {
        return jsonResponse({ error: 'This payment belongs to a different account' }, 403, corsHeaders);
      }
      if (payment.order_id !== orderId) {
        return jsonResponse({ error: 'Payment does not match order' }, 400, corsHeaders);
      }
      if (payment.currency !== 'INR' || Number(payment.amount) !== cfg.amountPaise) {
        return jsonResponse({ error: 'Payment amount mismatch' }, 400, corsHeaders);
      }
      if (payment.status !== 'captured' && payment.status !== 'authorized') {
        return jsonResponse({ error: `Payment not completed (status: ${payment.status})` }, 400, corsHeaders);
      }

      const result = await grantImpl(env, {
        uid: user.uid,
        plan,
        paymentId,
        orderId,
        source: 'razorpay_verify',
      });

      return jsonResponse({ ok: true, ...result }, 200, corsHeaders);
    } catch (err) {
      console.error('Verify payment failed:', String(err));
      return jsonResponse({ error: 'Payment verification failed' }, 500, corsHeaders);
    }
  }

  if (pathname === '/api/payments/webhook' && request.method === 'POST') {
    try {
      const webhookSecret = String(env.RAZORPAY_WEBHOOK_SECRET || '').trim();
      if (!webhookSecret) {
        return jsonResponse({ error: 'Webhook secret not configured' }, 503, corsHeaders);
      }
      const rawBody = await request.text();
      const signature = request.headers.get('X-Razorpay-Signature') || '';
      const valid = await verifyHmacSha256Hex(webhookSecret, rawBody, signature);
      if (!valid) {
        return jsonResponse({ error: 'Invalid webhook signature' }, 400, corsHeaders);
      }

      const event = JSON.parse(rawBody);
      const eventName = event && event.event;
      if (eventName !== 'order.paid' && eventName !== 'payment.captured') {
        return jsonResponse({ ok: true, ignored: true, event: eventName }, 200, corsHeaders);
      }

      const payment = event?.payload?.payment?.entity || {};
      let order = event?.payload?.order?.entity || null;
      const orderId = payment.order_id || (order && order.id) || '';
      const paymentId = payment.id || '';

      if (!order || !order.notes || !order.notes.uid) {
        if (orderId && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
          const orderRes = await fetchImpl(`${RAZORPAY_API_BASE}/orders/${encodeURIComponent(orderId)}`, {
            headers: { Authorization: razorpayAuthHeader(env) },
          });
          if (orderRes.ok) order = await orderRes.json();
        }
      }

      const notes = (order && order.notes) || payment.notes || {};
      const uid = typeof notes.uid === 'string' ? notes.uid.trim() : '';
      const plan = notes.plan;
      const cfg = PLAN_CONFIG[plan];

      if (!uid || !cfg) {
        return jsonResponse({ error: 'Webhook missing uid or plan metadata' }, 400, corsHeaders);
      }
      if (payment.currency !== 'INR' || Number(payment.amount) !== cfg.amountPaise) {
        return jsonResponse({ error: 'Webhook amount mismatch' }, 400, corsHeaders);
      }

      const result = await grantImpl(env, {
        uid,
        plan,
        paymentId,
        orderId,
        source: 'razorpay_webhook',
      });
      return jsonResponse({ ok: true, ...result }, 200, corsHeaders);
    } catch (err) {
      console.error('Webhook processing failed:', String(err));
      return jsonResponse({ error: 'Webhook processing error' }, 500, corsHeaders);
    }
  }

  return jsonResponse({ error: 'Not Found' }, 404, corsHeaders);
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  },
};
