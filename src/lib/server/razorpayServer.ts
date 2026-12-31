import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import Razorpay from 'razorpay';

export type ServerPassPlanId = 'pass_30d' | 'lifetime';

export const SERVER_PLAN_CONFIG: Record<
  ServerPassPlanId,
  { amountPaise: number; durationMs: number | null; currency: 'INR' }
> = {
  pass_30d: { amountPaise: 900, durationMs: 30 * 24 * 60 * 60 * 1000, currency: 'INR' },
  lifetime: { amountPaise: 9900, durationMs: null, currency: 'INR' },
};

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

let cachedFallbackProjectId: string | null = null;
let cachedFallbackDatabaseId: string | null = null;
let jwksCache: { keys: Array<Record<string, any>>; expiresAt: number } = { keys: [], expiresAt: 0 };
let serviceTokenCache: { key: string; token: string; expiresAt: number } = { key: '', token: '', expiresAt: 0 };

export function isValidFirebaseUid(uid: unknown): uid is string {
  return typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

export function isValidRazorpayOrderId(id: unknown): id is string {
  return typeof id === 'string' && /^(?:order|ord)_[A-Za-z0-9]{1,64}$/.test(id);
}

export function isValidRazorpayPaymentId(id: unknown): id is string {
  return typeof id === 'string' && /^pay_[A-Za-z0-9]{1,64}$/.test(id);
}

function withTimeout(ms = 10_000): AbortSignal {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : new AbortController().signal;
}

function loadFirebaseAppletDefaults(): { projectId: string; databaseId: string } {
  if (cachedFallbackProjectId !== null && cachedFallbackDatabaseId !== null) {
    return { projectId: cachedFallbackProjectId, databaseId: cachedFallbackDatabaseId };
  }
  cachedFallbackProjectId = '';
  cachedFallbackDatabaseId = '(default)';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (typeof parsed?.projectId === 'string') cachedFallbackProjectId = parsed.projectId.trim();
      if (typeof parsed?.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()) {
        cachedFallbackDatabaseId = parsed.firestoreDatabaseId.trim();
      }
    }
  } catch {
    // ignore
  }
  return { projectId: cachedFallbackProjectId, databaseId: cachedFallbackDatabaseId };
}

export function getRazorpayEnvConfig(env: NodeJS.ProcessEnv = process.env) {
  const defaults = loadFirebaseAppletDefaults();
  const keyId = String(env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const projectId = String(env.FIREBASE_PROJECT_ID || defaults.projectId || '').trim();
  const databaseId = String(env.FIREBASE_DATABASE_ID || defaults.databaseId || '(default)').trim() || '(default)';
  const clientEmail = String(env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = String(env.FIREBASE_PRIVATE_KEY || '').trim();
  return {
    keyId,
    keySecret,
    webhookSecret,
    projectId,
    databaseId,
    clientEmail,
    privateKey,
    paymentsConfigured: Boolean(keyId && keySecret),
    firebaseAdminConfigured: Boolean(projectId && clientEmail && privateKey),
    isTestMode: keyId.startsWith('rzp_test_'),
  };
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0) return false;
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function computeHmacSha256Hex(secret: string, message: string): string {
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifyHmacSignature(secret: string, message: string, providedHex: string): boolean {
  if (!secret || typeof providedHex !== 'string' || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }
  const expected = computeHmacSha256Hex(secret, message);
  return constantTimeEqualHex(expected, providedHex);
}

export function computeNextEntitlement(
  existing: { plan?: string; active?: boolean; expiresAt?: number | null } | null | undefined,
  purchasedPlan: ServerPassPlanId,
  nowMs: number,
): { plan: ServerPassPlanId; expiresAt: number | null; active: true } {
  if (existing?.plan === 'lifetime' && existing.active !== false) {
    return { plan: 'lifetime', expiresAt: null, active: true };
  }
  if (purchasedPlan === 'lifetime') {
    return { plan: 'lifetime', expiresAt: null, active: true };
  }
  const currentExpiry =
    existing?.plan === 'pass_30d' && existing.active !== false && typeof existing.expiresAt === 'number'
      ? existing.expiresAt
      : 0;
  return {
    plan: 'pass_30d',
    expiresAt: Math.max(nowMs, currentExpiry) + SERVER_PLAN_CONFIG.pass_30d.durationMs!,
    active: true,
  };
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function fetchJwks(fetchImpl: typeof fetch, forceRefresh = false) {
  if (!forceRefresh && jwksCache.keys.length > 0 && Date.now() < jwksCache.expiresAt) {
    return jwksCache.keys;
  }
  const res = await fetchImpl(FIREBASE_JWKS_URL, { signal: withTimeout(8_000) });
  if (!res.ok) throw new Error('Unable to fetch Firebase JWKS');
  const data = await res.json();
  const cc = res.headers.get('Cache-Control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const ttlMs = match ? Math.max(300, Number(match[1])) * 1000 : 3600 * 1000;
  jwksCache = { keys: Array.isArray(data?.keys) ? data.keys : [], expiresAt: Date.now() + ttlMs };
  return jwksCache.keys;
}

export async function verifyFirebaseIdTokenFromHeader(
  authHeader: string | undefined,
  projectId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ uid: string; email: string } | null> {
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is not configured');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header: Record<string, any>;
  let payload: Record<string, any>;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.googleapis.com/${projectId}`) return null;
  if (!isValidFirebaseUid(payload.sub)) return null;

  let keys = await fetchJwks(fetchImpl);
  let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) {
    keys = await fetchJwks(fetchImpl, true);
    jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  }
  if (!jwk) return null;

  const pubKey = crypto.createPublicKey({ key: jwk as any, format: 'jwk' });
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  if (!verifier.verify(pubKey, base64UrlDecode(parts[2]))) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

async function getServiceAccountAccessToken(
  cfg: ReturnType<typeof getRazorpayEnvConfig>,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const cacheKey = `${cfg.clientEmail}::${cfg.projectId}`;
  if (serviceTokenCache.key === cacheKey && serviceTokenCache.token && Date.now() < serviceTokenCache.expiresAt) {
    return serviceTokenCache.token;
  }
  if (!cfg.clientEmail || !cfg.privateKey) {
    throw new Error('Firebase Service Account credentials are not configured');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const signingInput = `${base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64UrlEncode(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  )}`;

  const normalizedKey = cfg.privateKey.replace(/\\n/g, '\n');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(normalizedKey));

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: withTimeout(8_000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Service account OAuth failed (${res.status})`);
  }
  const data = await res.json();
  if (typeof data?.access_token !== 'string' || !data.access_token) {
    throw new Error('Service account OAuth returned an empty access token');
  }
  serviceTokenCache = {
    key: cacheKey,
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, (Number(data.expires_in) || 3600) - 120) * 1000,
  };
  return data.access_token;
}

function firestoreDocumentsBase(cfg: ReturnType<typeof getRazorpayEnvConfig>): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
}

function entitlementDocPath(cfg: ReturnType<typeof getRazorpayEnvConfig>, uid: string): string {
  return `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents/entitlements/${uid}`;
}

function processedPaymentDocPath(cfg: ReturnType<typeof getRazorpayEnvConfig>, paymentId: string): string {
  return `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents/processedPayments/${paymentId}`;
}

function entitlementDocUrl(cfg: ReturnType<typeof getRazorpayEnvConfig>, uid: string): string {
  return `${firestoreDocumentsBase(cfg)}/entitlements/${encodeURIComponent(uid)}`;
}

function processedPaymentDocUrl(cfg: ReturnType<typeof getRazorpayEnvConfig>, paymentId: string): string {
  return `${firestoreDocumentsBase(cfg)}/processedPayments/${encodeURIComponent(paymentId)}`;
}

function parseFirestoreEntitlement(docJson: any) {
  const f = docJson?.fields;
  if (!f) return null;
  const processedRaw = f.processedPaymentIds?.arrayValue?.values;
  const processedPaymentIds = Array.isArray(processedRaw)
    ? processedRaw.map((v: any) => v?.stringValue).filter(Boolean)
    : [];
  return {
    uid: f.uid?.stringValue || undefined,
    plan: f.plan?.stringValue || 'none',
    active: f.active ? Boolean(f.active.booleanValue) : true,
    expiresAt:
      f.expiresAt?.integerValue != null
        ? Number(f.expiresAt.integerValue)
        : f.expiresAt?.doubleValue != null
          ? Number(f.expiresAt.doubleValue)
          : null,
    paidAt: f.paidAt?.integerValue != null ? Number(f.paidAt.integerValue) : null,
    paymentId: f.paymentId?.stringValue || null,
    orderId: f.orderId?.stringValue || null,
    lastPaymentId: f.lastPaymentId?.stringValue || null,
    source: f.source?.stringValue || null,
    processedPaymentIds,
  };
}

function toFirestoreFields(record: Record<string, any>) {
  const fields: Record<string, any> = {
    uid: { stringValue: String(record.uid) },
    plan: { stringValue: String(record.plan) },
    active: { booleanValue: record.active === true },
    paidAt: { integerValue: String(Math.round(record.paidAt)) },
    updatedAt: { integerValue: String(Math.round(record.updatedAt)) },
    paymentId: { stringValue: String(record.paymentId || '') },
    orderId: { stringValue: String(record.orderId || '') },
    lastPaymentId: { stringValue: String(record.paymentId || '') },
    source: { stringValue: String(record.source || 'razorpay') },
    processedPaymentIds: {
      arrayValue: {
        values: (record.processedPaymentIds || []).slice(-50).map((id: string) => ({ stringValue: String(id) })),
      },
    },
  };
  fields.expiresAt =
    record.expiresAt == null
      ? { nullValue: null }
      : { integerValue: String(Math.round(record.expiresAt)) };
  return fields;
}

export function stripInternalEntitlementFields(record: Record<string, any> | null | undefined) {
  if (!record) return { plan: 'none', active: false };
  const { processedPaymentIds: _ignored, ...safe } = record;
  return safe;
}

async function readEntitlementWithMeta(
  uid: string,
  cfg = getRazorpayEnvConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<{ record: ReturnType<typeof parseFirestoreEntitlement>; updateTime: string | null }> {
  const token = await getServiceAccountAccessToken(cfg, fetchImpl);
  const res = await fetchImpl(entitlementDocUrl(cfg, uid), {
    headers: { Authorization: `Bearer ${token}` },
    signal: withTimeout(8_000),
  });
  if (res.status === 404) return { record: null, updateTime: null };
  if (!res.ok) throw new Error(`Firestore read failed (${res.status})`);
  const json: any = await res.json();
  return {
    record: parseFirestoreEntitlement(json),
    updateTime: typeof json?.updateTime === 'string' ? json.updateTime : null,
  };
}

export async function readEntitlementFromFirestore(
  uid: string,
  cfg = getRazorpayEnvConfig(),
  fetchImpl: typeof fetch = fetch,
) {
  if (!isValidFirebaseUid(uid)) {
    throw new Error('Invalid UID');
  }
  const { record } = await readEntitlementWithMeta(uid, cfg, fetchImpl);
  return record;
}

export async function grantEntitlementIdempotent(
  params: {
    uid: string;
    plan: ServerPassPlanId;
    paymentId: string;
    orderId: string;
    source: string;
    nowMs?: number;
  },
  cfg = getRazorpayEnvConfig(),
  fetchImpl: typeof fetch = fetch,
) {
  const { uid, plan, paymentId, orderId, source, nowMs = Date.now() } = params;
  if (!isValidFirebaseUid(uid)) {
    throw new Error('Invalid UID for entitlement grant.');
  }
  if (!SERVER_PLAN_CONFIG[plan]) {
    throw new Error('Invalid plan for entitlement grant.');
  }
  if (!isValidRazorpayPaymentId(paymentId)) {
    throw new Error('Invalid payment ID for entitlement grant.');
  }
  if (!cfg.firebaseAdminConfigured) {
    if (cfg.isTestMode && process.env.NODE_ENV !== 'production') {
      const next = computeNextEntitlement(null, plan, nowMs);
      return {
        entitlement: {
          uid,
          plan: next.plan,
          active: true,
          expiresAt: next.expiresAt,
          paidAt: nowMs,
          updatedAt: nowMs,
          paymentId,
          orderId,
          source: `${source}_test_only`,
        },
        alreadyProcessed: false,
        persisted: false,
      };
    }
    const err: any = new Error('Firebase Service Account credentials are required in live mode.');
    err.statusCode = 503;
    throw err;
  }

  const token = await getServiceAccountAccessToken(cfg, fetchImpl);
  for (let attempt = 0; attempt < 3; attempt++) {
    // 1. Check immutable processedPayments marker (no 50-item truncation replay)
    const markerRes = await fetchImpl(processedPaymentDocUrl(cfg, paymentId), {
      headers: { Authorization: `Bearer ${token}` },
      signal: withTimeout(8_000),
    });
    if (markerRes.ok) {
      const { record: existing } = await readEntitlementWithMeta(uid, cfg, fetchImpl);
      return { entitlement: stripInternalEntitlementFields(existing), alreadyProcessed: true, persisted: true };
    }
    if (markerRes.status !== 404) {
      throw new Error(`Firestore payment marker read failed (${markerRes.status})`);
    }

    const { record: existing, updateTime } = await readEntitlementWithMeta(uid, cfg, fetchImpl);
    const processed = Array.isArray(existing?.processedPaymentIds) ? [...existing.processedPaymentIds] : [];
    if (existing?.lastPaymentId === paymentId || processed.includes(paymentId)) {
      return { entitlement: stripInternalEntitlementFields(existing), alreadyProcessed: true, persisted: true };
    }

    const next = computeNextEntitlement(existing, plan, nowMs);
    const preservedLifetimeIds =
      existing?.plan === 'lifetime' && existing.active !== false && plan !== 'lifetime';
    processed.push(paymentId);

    const record = {
      uid,
      plan: next.plan,
      active: true,
      expiresAt: next.expiresAt,
      paidAt: preservedLifetimeIds ? (existing?.paidAt ?? nowMs) : nowMs,
      updatedAt: nowMs,
      paymentId: preservedLifetimeIds ? (existing?.paymentId || paymentId) : paymentId,
      orderId: preservedLifetimeIds ? (existing?.orderId || orderId) : orderId,
      source: preservedLifetimeIds ? (existing?.source || source) : source,
      processedPaymentIds: processed.slice(-50),
    };

    // 2. Atomic Firestore commit with exists:false on processedPayments/{paymentId}
    //    and updateTime/exists:false precondition on entitlements/{uid}
    const commitRes = await fetchImpl(`${firestoreDocumentsBase(cfg)}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      signal: withTimeout(10_000),
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: processedPaymentDocPath(cfg, paymentId),
              fields: {
                uid: { stringValue: uid },
                orderId: { stringValue: String(orderId || '') },
                plan: { stringValue: plan },
                source: { stringValue: source },
                processedAt: { integerValue: String(Math.round(nowMs)) },
              },
            },
            currentDocument: { exists: false },
          },
          {
            update: {
              name: entitlementDocPath(cfg, uid),
              fields: toFirestoreFields(record),
            },
            currentDocument: updateTime ? { updateTime } : { exists: false },
          },
        ],
      }),
    });
    if (commitRes.ok) {
      return { entitlement: stripInternalEntitlementFields(record), alreadyProcessed: false, persisted: true };
    }
    if (commitRes.status === 409 || commitRes.status === 412 || commitRes.status === 400) {
      // Check whether the other concurrent writer already committed this paymentId
      const checkRes = await fetchImpl(processedPaymentDocUrl(cfg, paymentId), {
        headers: { Authorization: `Bearer ${token}` },
        signal: withTimeout(8_000),
      });
      if (checkRes.ok) {
        const { record: fresh } = await readEntitlementWithMeta(uid, cfg, fetchImpl);
        return { entitlement: stripInternalEntitlementFields(fresh), alreadyProcessed: true, persisted: true };
      }
      if (attempt < 2) continue;
    }
    throw new Error(`Firestore atomic commit failed (${commitRes.status})`);
  }
  throw new Error('Concurrent entitlement update conflict; please retry.');
}

export async function revokeEntitlementForRefund(
  params: { uid: string; paymentId: string; reason: string; nowMs?: number },
  cfg = getRazorpayEnvConfig(),
  fetchImpl: typeof fetch = fetch,
) {
  const { uid, paymentId, reason, nowMs = Date.now() } = params;
  if (!isValidFirebaseUid(uid) || !isValidRazorpayPaymentId(paymentId)) {
    throw new Error('Invalid UID or paymentId for refund revocation.');
  }
  if (!cfg.firebaseAdminConfigured) {
    const err: any = new Error('Firebase Service Account credentials are required to process refund revocation.');
    err.statusCode = 503;
    throw err;
  }
  const token = await getServiceAccountAccessToken(cfg, fetchImpl);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { record: existing, updateTime } = await readEntitlementWithMeta(uid, cfg, fetchImpl);
    if (!existing) return { revoked: false, reason: 'not_found' };
    if (existing.active === false) return { revoked: false, reason: 'already_revoked' };
    // Only revoke if this refunded payment is the active payment granting the entitlement
    if (existing.paymentId !== paymentId && existing.lastPaymentId !== paymentId) {
      return { revoked: false, reason: 'not_active_payment' };
    }
    const updatedFields = {
      ...toFirestoreFields({ ...existing, uid, active: false, updatedAt: nowMs, source: reason }),
      revokedAt: { integerValue: String(Math.round(nowMs)) },
    };
    const commitRes = await fetchImpl(`${firestoreDocumentsBase(cfg)}:commit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: withTimeout(10_000),
      body: JSON.stringify({
        writes: [
          {
            update: { name: entitlementDocPath(cfg, uid), fields: updatedFields },
            currentDocument: updateTime ? { updateTime } : { exists: true },
          },
        ],
      }),
    });
    if (commitRes.ok) return { revoked: true, uid, paymentId };
    if ((commitRes.status === 409 || commitRes.status === 412) && attempt < 2) continue;
    throw new Error(`Firestore refund revocation failed (${commitRes.status})`);
  }
  throw new Error('Concurrent refund revocation conflict.');
}

export function createRazorpayClient(cfg = getRazorpayEnvConfig()) {
  if (!cfg.paymentsConfigured) {
    const err: any = new Error('Razorpay credentials are not configured on the server.');
    err.statusCode = 503;
    throw err;
  }
  return new Razorpay({ key_id: cfg.keyId, key_secret: cfg.keySecret });
}

export async function createPassOrder(params: {
  user: { uid: string; email: string };
  plan: ServerPassPlanId;
  cfg?: ReturnType<typeof getRazorpayEnvConfig>;
  razorpayClient?: Pick<Razorpay, 'orders'>;
}) {
  const cfg = params.cfg || getRazorpayEnvConfig();
  const planCfg = SERVER_PLAN_CONFIG[params.plan];
  if (!planCfg) {
    const err: any = new Error('Invalid pass plan. Choose pass_30d or lifetime.');
    err.statusCode = 400;
    throw err;
  }
  if (planCfg.amountPaise < 100) {
    const err: any = new Error('Minimum order amount is 100 paise.');
    err.statusCode = 400;
    throw err;
  }

  const client = params.razorpayClient || createRazorpayClient(cfg);
  const receipt = `lu_${params.user.uid.slice(0, 12)}_${Date.now().toString(36)}`.slice(0, 40);
  const order = await client.orders.create({
    amount: planCfg.amountPaise,
    currency: planCfg.currency,
    receipt,
    notes: {
      uid: params.user.uid,
      plan: params.plan,
      email: params.user.email || '',
    },
  });

  return {
    order_id: order.id,
    orderId: order.id,
    amount: Number(order.amount),
    currency: order.currency,
    plan: params.plan,
    keyId: cfg.keyId,
  };
}

export async function verifyAndGrantPassPayment(params: {
  user: { uid: string; email: string };
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  cfg?: ReturnType<typeof getRazorpayEnvConfig>;
  razorpayClient?: { orders: Pick<Razorpay['orders'], 'fetch'>; payments: Pick<Razorpay['payments'], 'fetch'> };
  grantImpl?: typeof grantEntitlementIdempotent;
}) {
  const cfg = params.cfg || getRazorpayEnvConfig();
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = params;
  if (!orderId || !paymentId || !signature) {
    return { status: 400, body: { error: 'Missing payment verification fields.' } };
  }
  if (!isValidRazorpayOrderId(orderId) || !isValidRazorpayPaymentId(paymentId)) {
    return { status: 400, body: { error: 'Invalid payment or order identifier.' } };
  }
  if (!cfg.paymentsConfigured) {
    return { status: 503, body: { error: 'Razorpay credentials are not configured on the server.' } };
  }

  const validSig = verifyHmacSignature(cfg.keySecret, `${orderId}|${paymentId}`, signature);
  if (!validSig) {
    return { status: 400, body: { error: 'Invalid payment signature.' } };
  }

  const client = params.razorpayClient || createRazorpayClient(cfg);
  const [order, payment]: any[] = await Promise.all([
    client.orders.fetch(orderId),
    client.payments.fetch(paymentId),
  ]);

  const notes = order?.notes || {};
  const plan = notes.plan as ServerPassPlanId;
  const planCfg = SERVER_PLAN_CONFIG[plan];
  if (!planCfg) {
    return { status: 400, body: { error: 'Order is missing a valid pass plan.' } };
  }
  if (notes.uid !== params.user.uid) {
    return { status: 403, body: { error: 'This payment belongs to a different account.' } };
  }
  if (payment?.order_id !== orderId) {
    return { status: 400, body: { error: 'Payment does not match order.' } };
  }
  if (
    (order?.currency != null && order.currency !== 'INR') ||
    (order?.amount != null && Number(order.amount) !== planCfg.amountPaise)
  ) {
    return { status: 400, body: { error: 'Order amount mismatch.' } };
  }
  if (payment?.currency !== 'INR' || Number(payment?.amount) !== planCfg.amountPaise) {
    return { status: 400, body: { error: 'Payment amount mismatch.' } };
  }
  if (payment?.status !== 'captured') {
    return { status: 400, body: { error: `Payment not captured yet (status: ${payment?.status || 'unknown'}).` } };
  }

  const grantFn = params.grantImpl || grantEntitlementIdempotent;
  const result = await grantFn(
    {
      uid: params.user.uid,
      plan,
      paymentId,
      orderId,
      source: 'razorpay_verify',
    },
    cfg,
  );
  return { status: 200, body: { ok: true, ...result } };
}

export type RefundWebhookDecision =
  | { action: 'ignore'; status: 200; reason: 'refund_not_processed' | 'partial_refund' | 'missing_metadata' }
  | { action: 'retry'; status: 502; error: string }
  | { action: 'revoke'; uid: string; paymentId: string; reason: string };

export async function resolveRefundWebhookEvent(params: {
  eventName: 'payment.refunded' | 'refund.processed';
  event: any;
  razorpayClient: { orders: Pick<Razorpay['orders'], 'fetch'>; payments: Pick<Razorpay['payments'], 'fetch'> } | null;
}): Promise<RefundWebhookDecision> {
  const { eventName, event, razorpayClient } = params;
  const paymentEntity = event?.payload?.payment?.entity || null;
  const refundEntity = event?.payload?.refund?.entity || null;

  if (eventName === 'refund.processed' && refundEntity?.status && refundEntity.status !== 'processed') {
    return { action: 'ignore', status: 200, reason: 'refund_not_processed' };
  }

  const paymentId =
    typeof refundEntity?.payment_id === 'string' && refundEntity.payment_id
      ? refundEntity.payment_id
      : typeof paymentEntity?.id === 'string' && paymentEntity.id
        ? paymentEntity.id
        : typeof refundEntity?.id === 'string' && refundEntity.id.startsWith('pay_')
          ? refundEntity.id
          : '';
  let orderId =
    typeof paymentEntity?.order_id === 'string' && paymentEntity.order_id
      ? paymentEntity.order_id
      : typeof refundEntity?.order_id === 'string' && refundEntity.order_id
        ? refundEntity.order_id
        : '';

  let fetchedPayment: any = null;
  const needsPaymentFetch =
    !isValidRazorpayOrderId(orderId) ||
    paymentEntity?.amount == null ||
    paymentEntity?.amount_refunded == null;
  if (needsPaymentFetch && isValidRazorpayPaymentId(paymentId) && razorpayClient) {
    try {
      fetchedPayment = await razorpayClient.payments.fetch(paymentId);
      if (!isValidRazorpayOrderId(orderId) && typeof fetchedPayment?.order_id === 'string') {
        orderId = fetchedPayment.order_id;
      }
    } catch (fetchErr: any) {
      console.error('Failed to fetch Razorpay payment for refund webhook:', fetchErr?.message || fetchErr);
      return { action: 'retry', status: 502, error: 'Failed to fetch payment details for refund verification.' };
    }
  }

  const paymentRecord = fetchedPayment || paymentEntity || {};
  const totalAmount = Number(paymentRecord?.amount);
  const amountRefunded = Number(paymentRecord?.amount_refunded);
  const refundAmount = Number(refundEntity?.amount);
  const paymentStatus = typeof paymentRecord?.status === 'string' ? paymentRecord.status : '';
  const isExplicitFullRefund =
    paymentStatus === 'refunded' ||
    (Number.isFinite(totalAmount) && totalAmount > 0 && Number.isFinite(amountRefunded) && amountRefunded >= totalAmount) ||
    (Number.isFinite(totalAmount) && totalAmount > 0 && Number.isFinite(refundAmount) && refundAmount >= totalAmount);
  const isKnownPartialRefund =
    !isExplicitFullRefund &&
    Number.isFinite(totalAmount) &&
    totalAmount > 0 &&
    ((Number.isFinite(amountRefunded) && amountRefunded > 0 && amountRefunded < totalAmount) ||
      (Number.isFinite(refundAmount) && refundAmount > 0 && refundAmount < totalAmount));

  if (isKnownPartialRefund) {
    return { action: 'ignore', status: 200, reason: 'partial_refund' };
  }

  let uid = '';
  if (isValidRazorpayOrderId(orderId) && razorpayClient) {
    try {
      const order: any = await razorpayClient.orders.fetch(orderId);
      uid = typeof order?.notes?.uid === 'string' ? order.notes.uid.trim() : '';
    } catch (orderErr: any) {
      console.error('Failed to fetch Razorpay order for refund webhook:', orderErr?.message || orderErr);
      return { action: 'retry', status: 502, error: 'Failed to fetch order details for refund verification.' };
    }
  }

  if (!isValidFirebaseUid(uid) || !isValidRazorpayPaymentId(paymentId)) {
    return { action: 'ignore', status: 200, reason: 'missing_metadata' };
  }

  return { action: 'revoke', uid, paymentId, reason: `razorpay_${eventName}` };
}
