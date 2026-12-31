import 'dotenv/config';
import rateLimit from 'express-rate-limit';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { OAuth2Client } from 'google-auth-library';
import {
  REFRESH_COOKIE_NAME,
  PERMISSIONS_POLICY_HEADER,
  PRODUCTION_CSP_HEADER,
  buildCspHeader,
  sealRefreshToken,
  openRefreshToken,
  parseCookies,
  isSecureCookieContext,
  buildRefreshCookieHeader,
  buildClearRefreshCookieHeader,
  buildOAuthCallbackHtml,
} from './src/lib/server/authSecurity';
import {
  extractApiKey,
  classifyGeminiError,
  testGeminiConnection,
  generateDailyAiBriefing,
  generateMentorChatReply,
} from './src/lib/server/aiMentorServer';
import {
  SERVER_PLAN_CONFIG,
  createPassOrder,
  createRazorpayClient,
  getRazorpayEnvConfig,
  grantEntitlementIdempotent,
  isValidFirebaseUid,
  isValidRazorpayOrderId,
  isValidRazorpayPaymentId,
  readEntitlementFromFirestore,
  revokeEntitlementForRefund,
  stripInternalEntitlementFields,
  verifyAndGrantPassPayment,
  verifyFirebaseIdTokenFromHeader,
  verifyHmacSignature,
  type ServerPassPlanId,
} from './src/lib/server/razorpayServer';

function constantTimeStringEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

// Embedded Google OAuth Router for resilient serverless & Node deployment
export const googleAuthRouter = express.Router();

interface OAuthClientRecord {
  clientId: string;
  clientSecret: string;
  redirectUris: string[];
}

const oauthClientsMap = new Map<string, OAuthClientRecord>();
let firebaseOAuthClientId = '';

try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (config.oAuthClientId) {
      firebaseOAuthClientId = String(config.oAuthClientId).trim();
    }
  }
} catch (e) {
  // ignore
}

const TARGET_CLIENT_ID =
  firebaseOAuthClientId || '807015900608-gagaqm29c2ol637rvqp0a0p14ovft8po.apps.googleusercontent.com';

const KNOWN_TARGET_REDIRECT_URIS = [
  'https://ais-dev-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app/api/auth/callback',
  'https://levelupstudy.vercel.app',
  'https://levelupstudy.vercel.app/__/auth/handler',
];

const registerOAuthJson = (rawJson: string): boolean => {
  const trimmed = rawJson.trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    const webCfg = parsed.web || parsed.installed || parsed;
    const secret = typeof webCfg?.client_secret === 'string' ? webCfg.client_secret.trim() : '';
    const clientId = typeof webCfg?.client_id === 'string' ? webCfg.client_id.trim() : TARGET_CLIENT_ID;
    if (!secret) return false;
    const existing = oauthClientsMap.get(clientId);
    const parsedRedirects = Array.isArray(webCfg?.redirect_uris) ? webCfg.redirect_uris : [];
    oauthClientsMap.set(clientId, {
      clientId,
      clientSecret: secret,
      redirectUris: parsedRedirects.length > 0 ? parsedRedirects : (existing?.redirectUris || []),
    });
    return true;
  } catch (e) {
    return false;
  }
};

// 1. Load from local gitignored client_secret*.json files at project root only (never public/)
for (const dirPath of [process.cwd()]) {
  try {
    if (fs.existsSync(dirPath)) {
      const files = fs.readdirSync(dirPath);
      for (const file of files) {
        if (file.startsWith('client_secret') && file.endsWith('.json')) {
          try {
            registerOAuthJson(fs.readFileSync(path.join(dirPath, file), 'utf8'));
          } catch (e) {
            // ignore malformed file
          }
        }
      }
    }
  } catch (e) {
    // ignore
  }
}

// 2. Load raw OAuth JSON if pasted directly into Vercel / server environment variables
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

// 3. Load plain secret / client ID environment variables (preferring TARGET_CLIENT_ID)
const envClientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
const rawEnvSecret = (
  process.env.GOOGLE_CLIENT_SECRET ||
  process.env.GOOGLE_OAUTH_SECRET ||
  process.env.CLIENT_SECRET ||
  ''
).trim();
const envClientSecret = rawEnvSecret.startsWith('{') ? '' : rawEnvSecret;

if (envClientSecret) {
  if (!oauthClientsMap.has(TARGET_CLIENT_ID)) {
    oauthClientsMap.set(TARGET_CLIENT_ID, {
      clientId: TARGET_CLIENT_ID,
      clientSecret: envClientSecret,
      redirectUris: KNOWN_TARGET_REDIRECT_URIS,
    });
  }
  if (envClientId && envClientId !== TARGET_CLIENT_ID && !oauthClientsMap.has(envClientId)) {
    oauthClientsMap.set(envClientId, {
      clientId: envClientId,
      clientSecret: envClientSecret,
      redirectUris: [],
    });
  }
}

function getActiveOAuthClient(preferredClientId?: string): OAuthClientRecord | null {
  if (oauthClientsMap.has(TARGET_CLIENT_ID) && (!preferredClientId || preferredClientId === TARGET_CLIENT_ID)) {
    return oauthClientsMap.get(TARGET_CLIENT_ID)!;
  }
  if (preferredClientId && oauthClientsMap.has(preferredClientId)) {
    return oauthClientsMap.get(preferredClientId)!;
  }
  if (oauthClientsMap.has(TARGET_CLIENT_ID)) {
    return oauthClientsMap.get(TARGET_CLIENT_ID)!;
  }
  if (envClientId && oauthClientsMap.has(envClientId)) {
    return oauthClientsMap.get(envClientId)!;
  }
  const first = oauthClientsMap.values().next();
  return first.done ? null : first.value;
}

function resolveRedirectUriForOrigin(client: OAuthClientRecord | null, origin: string): { redirectUri: string | null; offlineSupported: boolean } {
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
      : client.clientId === TARGET_CLIENT_ID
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

  // Env-var only deployment fallback
  try {
    const parsed = new URL(cleanOrigin);
    if (parsed.hostname === 'levelupstudy.vercel.app') {
      return { redirectUri: cleanOrigin, offlineSupported: true };
    }
  } catch (e) {
    // ignore
  }
  return { redirectUri: `${cleanOrigin}/api/auth/google/callback`, offlineSupported: true };
}

googleAuthRouter.get('/config', (req: express.Request, res: express.Response) => {
  const preferredClientId = typeof req.query.clientId === 'string' ? req.query.clientId.trim() : undefined;
  const activeClient = getActiveOAuthClient(preferredClientId);
  const rawOrigin =
    (typeof req.query.origin === 'string' && req.query.origin.trim()) ||
    req.headers.origin ||
    (req.get('host') ? `${req.protocol}://${req.get('host')}` : '');

  const { redirectUri, offlineSupported } = resolveRedirectUriForOrigin(activeClient, rawOrigin);

  res.json({
    configured: Boolean(activeClient),
    clientId: activeClient?.clientId || TARGET_CLIENT_ID,
    redirectUri,
    offlineSupported: Boolean(activeClient && offlineSupported),
  });
});

function getCookieSecretMaterial(activeClient: OAuthClientRecord): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32 || secret === activeClient.clientSecret)) {
    throw new Error("Configure an independent SESSION_SECRET (at least 32 characters).");
  }
  return secret || activeClient.clientSecret.trim();
}

function getIsSecureRequest(req: express.Request): boolean {
  const proto =
    (typeof req.headers['x-forwarded-proto'] === 'string' && req.headers['x-forwarded-proto']) ||
    req.protocol;
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
    req.get('host');
  return isSecureCookieContext(proto, host);
}

googleAuthRouter.post('/exchange', async (req: express.Request, res: express.Response) => {
  try {
    const { code, redirect_uri, client_id, code_verifier } = req.body || {};
    if (!code || typeof code !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid authorization code' });
    }

    const activeClient = getActiveOAuthClient(typeof client_id === 'string' ? client_id.trim() : undefined);

    if (!activeClient) {
      return res.status(500).json({
        error: 'Google OAuth backend is not configured. Please set GOOGLE_CLIENT_SECRET in environment variables.',
      });
    }

    const redirectUri = typeof redirect_uri === 'string' && redirect_uri ? redirect_uri : 'postmessage';
    const oauth2Client = new OAuth2Client(activeClient.clientId, activeClient.clientSecret, redirectUri);

    const tokenRequest: { code: string; redirect_uri: string; codeVerifier?: string } = {
      code,
      redirect_uri: redirectUri,
    };
    if (typeof code_verifier === 'string' && code_verifier.trim()) {
      tokenRequest.codeVerifier = code_verifier.trim();
    }

    const { tokens } = await oauth2Client.getToken(tokenRequest);
    const hasBrowserOriginHeaders = Boolean(req.headers.origin || req.headers.referer);
    const configuredNativeSecret = String(process.env.NATIVE_CLIENT_SECRET || '').trim();
    const providedNativeSecret = String(req.headers['x-native-client-secret'] || '').trim();
    const isNativeCapacitor =
      Boolean(configuredNativeSecret) &&
      !hasBrowserOriginHeaders &&
      constantTimeStringEqual(providedNativeSecret, configuredNativeSecret);

    // Seal refresh token into an AES-256-GCM encrypted HttpOnly cookie for web sessions (FORT-006)
    if (tokens.refresh_token) {
      const sealed = sealRefreshToken(tokens.refresh_token, getCookieSecretMaterial(activeClient));
      res.setHeader('Set-Cookie', buildRefreshCookieHeader(sealed, getIsSecureRequest(req)));
    }

    return res.json({
      access_token: tokens.access_token,
      // Never expose refresh_token to browser JavaScript on web (FORT-006)
      ...(isNativeCapacitor && tokens.refresh_token ? { refresh_token: tokens.refresh_token } : {}),
      has_refresh_cookie: Boolean(tokens.refresh_token),
      id_token: tokens.id_token || null,
      expires_in: tokens.expiry_date ? Math.max(60, Math.floor((tokens.expiry_date - Date.now()) / 1000)) : 3599,
      scope: tokens.scope,
      client_id: activeClient.clientId,
    });
  } catch (error: any) {
    const safeOAuthCode = typeof error?.response?.data?.error === 'string' ? error.response.data.error : 'oauth_exchange_failed';
    console.error('Google token exchange error:', safeOAuthCode);
    return res.status(400).json({
      error: 'Failed to exchange authorization code with Google',
      details: safeOAuthCode,
    });
  }
});

googleAuthRouter.post('/refresh', async (req: express.Request, res: express.Response) => {
  try {
    const { refresh_token: bodyRefreshToken, client_id } = req.body || {};
    const activeClient = getActiveOAuthClient(typeof client_id === 'string' ? client_id.trim() : undefined);

    if (!activeClient) {
      return res.status(500).json({
        error: 'Google OAuth backend is not configured. Please set GOOGLE_CLIENT_SECRET in environment variables.',
      });
    }

    // Prefer HttpOnly encrypted cookie on web; allow body token only when no browser Origin/Referer (native Capacitor)
    const hasBrowserOriginHeaders = Boolean(req.headers.origin || req.headers.referer);
    const cookies = parseCookies(req.headers.cookie);
    const cookieRefreshToken = cookies[REFRESH_COOKIE_NAME]
      ? openRefreshToken(cookies[REFRESH_COOKIE_NAME], getCookieSecretMaterial(activeClient))
      : null;
    const effectiveRefreshToken =
      cookieRefreshToken ||
      (!hasBrowserOriginHeaders && typeof bodyRefreshToken === 'string' && bodyRefreshToken.trim()
        ? bodyRefreshToken.trim()
        : '');

    if (!effectiveRefreshToken) {
      return res.status(401).json({ error: 'Missing or expired Google session cookie' });
    }

    const oauth2Client = new OAuth2Client(activeClient.clientId, activeClient.clientSecret);
    oauth2Client.setCredentials({ refresh_token: effectiveRefreshToken });

    const tokenResponse = await oauth2Client.getAccessToken();
    const token = tokenResponse.token;

    if (!token) {
      return res.status(401).json({ error: 'Failed to obtain access token from Google' });
    }

    const expiryDate = oauth2Client.credentials?.expiry_date;
    const expiresIn = expiryDate ? Math.max(60, Math.floor((expiryDate - Date.now()) / 1000)) : 3599;

    return res.json({
      access_token: token,
      expires_in: expiresIn,
    });
  } catch (error: any) {
    const errCode = typeof error?.response?.data?.error === 'string' ? error.response.data.error : '';
    if (errCode === 'invalid_grant' || String(error?.message || '').includes('invalid_grant')) {
      res.setHeader('Set-Cookie', buildClearRefreshCookieHeader(getIsSecureRequest(req)));
    }
    console.error('Google token refresh error:', errCode || 'oauth_refresh_failed');
    return res.status(401).json({
      error: 'Failed to refresh token with Google',
      details: errCode || 'oauth_refresh_failed',
    });
  }
});

googleAuthRouter.post('/logout', (req: express.Request, res: express.Response) => {
  res.setHeader('Set-Cookie', buildClearRefreshCookieHeader(getIsSecureRequest(req)));
  return res.json({ ok: true });
});

const googleAuthCallbackHandler = (req: express.Request, res: express.Response) => {
  const authCode = req.query.code ? String(req.query.code) : '';
  const authError = req.query.error ? String(req.query.error) : '';
  const authState = req.query.state ? String(req.query.state) : '';
  const callbackPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '');
  const nonce = crypto.randomBytes(16).toString('base64');

  const html = buildOAuthCallbackHtml({
    authCode,
    authError,
    authState,
    callbackPath,
    nonce,
  });

  res.setHeader('Content-Security-Policy', buildCspHeader(nonce));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(html);
};

googleAuthRouter.get('/callback', googleAuthCallbackHandler);


const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Middleware to parse requests & enforce JSON Content-Type on non-empty POST bodies
app.use('/api', (req, res, next) => {
  if (req.method === 'POST') {
    const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
    const rawCt = String(req.headers['content-type'] || '');
    const mediaType = rawCt.split(';')[0].trim().toLowerCase();
    if (hasBody && (!mediaType || (mediaType !== 'application/json' && !mediaType.endsWith('+json')))) {
      return res.status(415).json({ code: 'UNSUPPORTED_CONTENT_TYPE', error: 'Unsupported Content-Type; expected application/json.' });
    }
    if (mediaType && mediaType !== 'application/json' && !mediaType.endsWith('+json')) {
      return res.status(415).json({ code: 'UNSUPPORTED_CONTENT_TYPE', error: 'Unsupported Content-Type; expected application/json.' });
    }
  }
  return next();
});
app.use(
  express.json({
    limit: '512kb',
    type: ['application/json', 'application/*+json'],
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  }),
);
app.use('/api', (req, res, next) => {
  if (
    req.method === 'POST' &&
    req.body !== undefined &&
    (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body))
  ) {
    return res.status(400).json({ code: 'INVALID_JSON', error: 'JSON request body must be a plain object.' });
  }
  return next();
});
    
// Security headers & CORS (FORT-006, FORT-029)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY_HEADER);
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('Content-Security-Policy', PRODUCTION_CSP_HEADER);
  }

  const origin = req.headers.origin;
  const configuredOrigins = process.env.ALLOWED_ORIGINS 
    ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
    : [];
  const defaultAllowedOrigins = [
    'http://localhost:3000', 
    'http://localhost:5173',
    'capacitor://localhost', 
    'http://localhost',
    'https://localhost'
  ];
  const allowedOrigins = new Set([...defaultAllowedOrigins, ...configuredOrigins]);

  const isAllowedOrigin = (originUrl: string) => {
    if (allowedOrigins.has(originUrl)) return true;
    try {
      const parsed = new URL(originUrl);
      const { protocol, hostname, port } = parsed;
      if (hostname === 'localhost' || hostname === '127.0.0.1') {
        if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCALHOST_ORIGINS !== 'true') {
          return false;
        }
        return protocol === 'http:' || protocol === 'https:' || protocol === 'capacitor:';
      }
      if (protocol !== 'https:') return false;
      // Whitelist exact trusted app domains instead of open wildcard suffix matching
      const vercelHosts = [
        process.env.VERCEL_URL,
        process.env.VERCEL_BRANCH_URL,
        process.env.VERCEL_PROJECT_PRODUCTION_URL,
      ]
        .map((v) => (typeof v === 'string' ? v.trim().replace(/^https?:\/\//i, '').split('/')[0].toLowerCase() : ''))
        .filter(Boolean);
      const allowedHosts = new Set([
        'levelup-study.vercel.app',
        'levelupstudy.vercel.app',
        'ais-pre-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app',
        'ais-dev-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app',
        ...vercelHosts,
      ]);
      if (allowedHosts.has(hostname.toLowerCase())) return true;
      if (process.env.APP_URL) {
        const appUrl = new URL(process.env.APP_URL);
        if (appUrl.protocol === protocol && appUrl.hostname === hostname && (!appUrl.port || appUrl.port === port)) {
          return true;
        }
      }
    } catch (e) {
      return false;
    }
    return false;
  };

  if (origin) {
    if (isAllowedOrigin(origin)) {
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Access-Control-Allow-Credentials', 'true');
      res.header('Vary', 'Origin');
    } else {
      return res.status(403).json({ error: 'CORS policy: Origin forbidden' });
    }
  } else if (req.method === 'POST' && req.path.toLowerCase().startsWith('/api/auth/google/')) {
    const refererHeader = req.headers.referer;
    if (typeof refererHeader !== 'string' || !refererHeader.trim()) {
      return res.status(403).json({ error: 'CSRF policy: Missing Origin or Referer header' });
    }
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!isAllowedOrigin(refererOrigin)) {
        return res.status(403).json({ error: 'CSRF policy: Referer origin forbidden' });
      }
    } catch {
      return res.status(403).json({ error: 'CSRF policy: Invalid referer' });
    }
  }

  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Gemini-Api-Key');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
  skip: (req) => req.path.toLowerCase() === '/payments/webhook',
  validate: { ip: false, xForwardedForHeader: false }
});

app.use('/api/', apiLimiter);

// Google OAuth routes (supports both /api/auth/google/callback and /api/auth/callback)
app.use('/api/auth/google', googleAuthRouter);
app.get('/api/auth/callback', googleAuthCallbackHandler);

// AI Mentor & Chatbot proxy endpoints (user-supplied Gemini API key; never logged or stored server-side)
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI mentor requests. Please pause briefly and try again.' },
  validate: { ip: false, xForwardedForHeader: false },
});

app.use('/api/ai/', aiLimiter);

app.post('/api/ai/test', async (req: express.Request, res: express.Response) => {
  const apiKey = extractApiKey(req.body?.apiKey, req.headers['x-gemini-api-key']);
  try {
    if (!apiKey) {
      return res.status(400).json({ code: 'MISSING_KEY', error: 'Please enter a valid Gemini API key.' });
    }
    const result = await testGeminiConnection(apiKey);
    return res.json(result);
  } catch (err: any) {
    const classified = classifyGeminiError(err, apiKey);
    return res.status(classified.status).json({
      code: classified.code,
      error: classified.message,
      details: classified.details,
    });
  }
});

app.post('/api/ai/mentor', async (req: express.Request, res: express.Response) => {
  const apiKey = extractApiKey(req.body?.apiKey, req.headers['x-gemini-api-key']);
  try {
    if (!apiKey) {
      return res.status(400).json({ code: 'MISSING_KEY', error: 'Gemini API key is required for AI Mentor mode.' });
    }
    const { studentContext, focusPrompt, preferredModel } = req.body || {};
    if (typeof studentContext !== 'string' || studentContext.trim().length < 20) {
      return res.status(400).json({ code: 'INVALID_PAYLOAD', error: 'Missing student telemetry context.' });
    }
    const briefing = await generateDailyAiBriefing(
      apiKey,
      studentContext,
      typeof focusPrompt === 'string' ? focusPrompt : undefined,
      typeof preferredModel === 'string' ? preferredModel : undefined,
    );
    return res.json(briefing);
  } catch (err: any) {
    const classified = classifyGeminiError(err, apiKey);
    return res.status(classified.status).json({
      code: classified.code,
      error: classified.message,
      details: classified.details,
    });
  }
});

app.post('/api/ai/chat', async (req: express.Request, res: express.Response) => {
  const apiKey = extractApiKey(req.body?.apiKey, req.headers['x-gemini-api-key']);
  try {
    if (!apiKey) {
      return res.status(400).json({ code: 'MISSING_KEY', error: 'Gemini API key is required for AI Mentor chat.' });
    }
    const { studentContext, messages, preferredModel } = req.body || {};
    const hasValidUserMessage =
      Array.isArray(messages) &&
      messages.some(
        (m: any) =>
          m &&
          m.role === 'user' &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0,
      );
    if (typeof studentContext !== 'string' || !studentContext.trim() || !hasValidUserMessage) {
      return res.status(400).json({ code: 'INVALID_PAYLOAD', error: 'Missing chat messages or student telemetry context.' });
    }
    const result = await generateMentorChatReply(
      apiKey,
      studentContext,
      messages,
      typeof preferredModel === 'string' ? preferredModel : undefined,
    );
    return res.json(result);
  } catch (err: any) {
    const classified = classifyGeminiError(err, apiKey);
    return res.status(classified.status).json({
      code: classified.code,
      error: classified.message,
      details: classified.details,
    });
  }
});

// Razorpay Standard Checkout routes (canonical /api/payments/* plus /api/create-order & /api/verify-payment aliases)
const handleCreateOrder = async (req: express.Request, res: express.Response) => {
  const cfg = getRazorpayEnvConfig();
  try {
    if (!cfg.paymentsConfigured) {
      return res.status(503).json({ error: 'Razorpay credentials are not configured on the server.' });
    }
    const user = await verifyFirebaseIdTokenFromHeader(req.headers.authorization, cfg.projectId);
    if (!user) {
      return res.status(401).json({ error: 'Please sign in with Google first.' });
    }
    const plan = req.body?.plan as ServerPassPlanId;
    const order = await createPassOrder({ user, plan, cfg });
    return res.json(order);
  } catch (err: any) {
    console.error('Create order failed:', err?.error?.description || err?.message || err);
    const status = err?.statusCode === 400 || err?.statusCode === 503 ? err.statusCode : err?.statusCode === 401 ? 401 : 500;
    return res.status(status).json({
      error: status === 400 || status === 503 || status === 401
        ? (err?.message || 'Unable to create payment order.')
        : 'Failed to create payment order.',
    });
  }
};

const handleVerifyPayment = async (req: express.Request, res: express.Response) => {
  const cfg = getRazorpayEnvConfig();
  try {
    const user = await verifyFirebaseIdTokenFromHeader(req.headers.authorization, cfg.projectId);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const result = await verifyAndGrantPassPayment({
      user,
      razorpay_order_id: typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : '',
      razorpay_payment_id: typeof req.body?.razorpay_payment_id === 'string' ? req.body.razorpay_payment_id.trim() : '',
      razorpay_signature: typeof req.body?.razorpay_signature === 'string' ? req.body.razorpay_signature.trim() : '',
      cfg,
    });
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('Verify payment failed:', err?.message || err);
    const status = err?.statusCode === 503 ? 503 : 500;
    return res.status(status).json({
      error: status === 503 ? 'Payment persistence is not configured on the server.' : 'Payment verification failed.',
    });
  }
};

app.post('/api/payments/create-order', handleCreateOrder);
app.post('/api/create-order', handleCreateOrder);
app.post('/api/payments/verify', handleVerifyPayment);
app.post('/api/verify-payment', handleVerifyPayment);

app.get('/api/payments/status', async (req: express.Request, res: express.Response) => {
  const cfg = getRazorpayEnvConfig();
  try {
    const user = await verifyFirebaseIdTokenFromHeader(req.headers.authorization, cfg.projectId);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    if (!cfg.firebaseAdminConfigured) {
      return res.json({ entitlement: { plan: 'none', active: false }, persisted: false });
    }
    const record = await readEntitlementFromFirestore(user.uid, cfg);
    return res.json({ entitlement: stripInternalEntitlementFields(record) });
  } catch (err: any) {
    console.error('Payment status check failed:', err?.message || err);
    return res.status(500).json({ error: 'Unable to fetch pass status.' });
  }
});

app.post('/api/payments/webhook', async (req: express.Request, res: express.Response) => {
  const cfg = getRazorpayEnvConfig();
  try {
    if (!cfg.webhookSecret) {
      return res.status(503).json({ error: 'Webhook secret not configured.' });
    }
    const rawBody = (req as any).rawBody;
    if (typeof rawBody !== 'string') {
      return res.status(400).json({ error: 'Missing raw webhook payload.' });
    }
    const signature = String(req.headers['x-razorpay-signature'] || '');
    if (!verifyHmacSignature(cfg.webhookSecret, rawBody, signature)) {
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }
    const event = req.body || {};
    const eventName = String(event.event || '');
    if (eventName === 'payment.refunded' || eventName === 'refund.processed') {
      const paymentEntity = event?.payload?.payment?.entity || null;
      const refundEntity = event?.payload?.refund?.entity || null;
      if (eventName === 'refund.processed' && refundEntity?.status && refundEntity.status !== 'processed') {
        return res.json({ ok: true, ignored: true, reason: 'refund_not_processed' });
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
      if (needsPaymentFetch && isValidRazorpayPaymentId(paymentId) && cfg.paymentsConfigured) {
        try {
          fetchedPayment = await createRazorpayClient(cfg).payments.fetch(paymentId);
          if (!isValidRazorpayOrderId(orderId) && typeof fetchedPayment?.order_id === 'string') {
            orderId = fetchedPayment.order_id;
          }
        } catch (fetchErr: any) {
          console.error('Failed to fetch Razorpay payment for refund webhook:', fetchErr?.message || fetchErr);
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
        return res.json({ ok: true, ignored: true, reason: 'partial_refund' });
      }
      let uid = '';
      if (isValidRazorpayOrderId(orderId) && cfg.paymentsConfigured) {
        const order: any = await createRazorpayClient(cfg).orders.fetch(orderId);
        uid = typeof order?.notes?.uid === 'string' ? order.notes.uid.trim() : '';
      }
      if (!isValidFirebaseUid(uid) || !isValidRazorpayPaymentId(paymentId)) {
        return res.json({ ok: true, ignored: true, reason: 'missing_metadata' });
      }
      const revoked = await revokeEntitlementForRefund({ uid, paymentId, reason: `razorpay_${eventName}` }, cfg);
      return res.json({ ok: true, ...revoked });
    }
    if (eventName !== 'order.paid' && eventName !== 'payment.captured') {
      return res.json({ ok: true, ignored: true, event: eventName });
    }
    const payment = event?.payload?.payment?.entity || {};
    const eventOrder = event?.payload?.order?.entity || null;
    const orderId = typeof payment.order_id === 'string' && payment.order_id ? payment.order_id : typeof eventOrder?.id === 'string' ? eventOrder.id : '';
    const paymentId = typeof payment.id === 'string' ? payment.id : '';
    if (!isValidRazorpayOrderId(orderId) || !isValidRazorpayPaymentId(paymentId)) {
      return res.status(400).json({ error: 'Webhook missing valid order or payment identifier.' });
    }
    if (eventOrder?.id && payment.order_id && payment.order_id !== eventOrder.id) {
      return res.status(400).json({ error: 'Webhook order/payment mismatch.' });
    }
    if (payment.status !== 'captured') {
      return res.json({ ok: true, ignored: true, reason: 'payment_not_captured' });
    }
    let order = eventOrder;
    if (cfg.paymentsConfigured) {
      order = await createRazorpayClient(cfg).orders.fetch(orderId);
    }
    if (eventName === 'order.paid' && order?.status && order.status !== 'paid') {
      return res.json({ ok: true, ignored: true, reason: 'order_not_paid' });
    }
    const notes = order?.notes || {};
    const uid = typeof notes.uid === 'string' ? notes.uid.trim() : '';
    const plan = notes.plan as ServerPassPlanId;
    const planCfg = SERVER_PLAN_CONFIG[plan];
    if (!isValidFirebaseUid(uid) || !planCfg) {
      return res.status(400).json({ error: 'Webhook missing uid or plan metadata.' });
    }
    if (payment.currency !== 'INR' || Number(payment.amount) !== planCfg.amountPaise) {
      return res.status(400).json({ error: 'Webhook amount mismatch.' });
    }
    const result = await grantEntitlementIdempotent({ uid, plan, paymentId, orderId, source: 'razorpay_webhook' }, cfg);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    console.error('Webhook processing failed:', err?.message || err);
    const status = err?.statusCode === 503 ? 503 : 500;
    return res.status(status).json({ error: status === 503 ? 'Webhook persistence unavailable.' : 'Webhook processing error.' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  const cfg = getRazorpayEnvConfig();
  res.json({
    status: 'ok',
    mode: 'ai-and-offline-coach',
    paymentsConfigured: cfg.paymentsConfigured,
    firebaseAdminConfigured: cfg.firebaseAdminConfigured,
  });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Request payload too large (max 512KB).',
    });
  }
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({
      code: 'INVALID_JSON',
      error: 'Invalid JSON request body.',
    });
  }
  if (req.path.toLowerCase().startsWith('/api')) {
    return res.status(err?.status && err.status >= 400 && err.status < 500 ? err.status : 500).json({
      error: err?.status && err.status < 500 ? (err.message || 'Bad request') : 'Internal server error',
    });
  }
  return next(err);
});

async function startServer() {
  // Vite development middleware vs Static file server
  for (const page of ["home", "pricing", "refund", "privacy", "terms"]) {
    app.get("/" + page, (_req, res) => {
      const base = process.env.NODE_ENV === "production" ? "dist" : "public";
      res.sendFile(path.join(process.cwd(), base, page + ".html"));
    });
  }
  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!process.env.VERCEL) {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (!process.env.VERCEL) {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
}

startServer();

export default app;
