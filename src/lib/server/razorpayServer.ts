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
let serviceTokenCache: { token: string; expiresAt: number } = { token: '', expiresAt: 0 };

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

async function fetchJwks(fetchImpl: typeof fetch) {
  if (jwksCache.keys.length > 0 && Date.now() < jwksCache.expiresAt) {
    return jwksCache.keys;
  }
  const res = await fetchImpl(FIREBASE_JWKS_URL);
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
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.googleapis.com/${projectId}`) return null;
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) return null;

  const keys = await fetchJwks(fetchImpl);
  const jwk = keys.find((k) => k.kid === header.kid);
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
  if (serviceTokenCache.token && Date.now() < serviceTokenCache.expiresAt) {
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
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Service account OAuth failed (${res.status})`);
  }
  const data = await res.json();
  serviceTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, (Number(data.expires_in) || 3600) - 120) * 1000,
  };
  return data.access_token;
}

function entitlementDocUrl(cfg: ReturnType<typeof getRazorpayEnvConfig>, uid: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/entitlements/${encodeURIComponent(uid)}`;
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

export async function readEntitlementFromFirestore(
  uid: string,
  cfg = getRazorpayEnvConfig(),
  fetchImpl: typeof fetch = fetch,
) {
  const token = await getServiceAccountAccessToken(cfg, fetchImpl);
  const res = await fetchImpl(entitlementDocUrl(cfg, uid), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read failed (${res.status})`);
  return parseFirestoreEntitlement(await res.json());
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
  if (!cfg.firebaseAdminConfigured) {
    if (cfg.isTestMode) {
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

  const existing = await readEntitlementFromFirestore(uid, cfg, fetchImpl);
  const processed = Array.isArray(existing?.processedPaymentIds) ? [...existing.processedPaymentIds] : [];
  if (paymentId && (existing?.lastPaymentId === paymentId || processed.includes(paymentId))) {
    return { entitlement: existing, alreadyProcessed: true, persisted: true };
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
    paymentId,
    orderId,
    source,
    processedPaymentIds: processed.slice(-50),
  };

  const token = await getServiceAccountAccessToken(cfg, fetchImpl);
  const res = await fetchImpl(entitlementDocUrl(cfg, uid), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(record) }),
  });
  if (!res.ok) throw new Error(`Firestore write failed (${res.status})`);
  return { entitlement: record, alreadyProcessed: false, persisted: true };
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
  if (payment?.currency !== 'INR' || Number(payment?.amount) !== planCfg.amountPaise) {
    return { status: 400, body: { error: 'Payment amount mismatch.' } };
  }
  if (payment?.status !== 'captured' && payment?.status !== 'authorized') {
    return { status: 400, body: { error: `Payment not completed (status: ${payment?.status}).` } };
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
