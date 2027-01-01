import { getApiBaseUrl } from './apiBase';
import { formatPayloadOverLimitMessage, measureFirestorePayload } from './sync/payloadBudget';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  reauthenticateWithPopup,
  reauthenticateWithCredential,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signInWithCredential,
  getRedirectResult,
} from 'firebase/auth';
import { 
  getFirestore, 
  initializeFirestore, 
  memoryLocalCache, 
  memoryLruGarbageCollector,
  setLogLevel,
  doc, 
  setDoc, 
  getDoc, 
  deleteDoc, 
  getDocFromCache, 
  getDocFromServer,
  onSnapshot, 
  serverTimestamp 
} from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { firebaseAppletConfig } from './firebaseConfig';
import { isSensitiveStorageKey } from './sync/backupSchema';
import { clearUserAiStorage, resetAiMentorSession } from './ai/aiConfigStore';
import { clearAllChatThreads } from './ai/chatHistoryStore';

const metaEnv = (import.meta as any).env || {};

const mergedFirebaseConfig = {
  apiKey: metaEnv.VITE_FIREBASE_API_KEY || firebaseAppletConfig.apiKey || "",
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || firebaseAppletConfig.authDomain || "",
  databaseURL: metaEnv.VITE_FIREBASE_DATABASE_URL || (firebaseAppletConfig.projectId ? `https://${firebaseAppletConfig.projectId}-default-rtdb.firebaseio.com` : ""),
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || firebaseAppletConfig.projectId || "",
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || firebaseAppletConfig.storageBucket || "",
  messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseAppletConfig.messagingSenderId || "",
  appId: metaEnv.VITE_FIREBASE_APP_ID || firebaseAppletConfig.appId || "",
  measurementId: metaEnv.VITE_FIREBASE_MEASUREMENT_ID || firebaseAppletConfig.measurementId || "",
};

export const firestoreDatabaseId: string =
  metaEnv.VITE_FIREBASE_DATABASE_ID ||
  firebaseAppletConfig.firestoreDatabaseId ||
  "(default)";

const app = getApps().length > 0 ? getApp() : initializeApp(mergedFirebaseConfig);
export const auth = getAuth(app);

// Suppress internal lease warnings
if (typeof window !== 'undefined') {
  try {
    setLogLevel('error');
  } catch (e) {}
}

let dbInstance;
if (typeof window !== 'undefined') {
  try {
    // Robust in-memory caching to eliminate multi-tab lease contentions and IndexedDB batchId desyncs
    dbInstance = initializeFirestore(app, {
      localCache: memoryLocalCache({
        garbageCollector: memoryLruGarbageCollector(),
      }),
    }, firestoreDatabaseId);
  } catch (e) {
    dbInstance = getFirestore(app, firestoreDatabaseId);
  }
} else {
  dbInstance = getFirestore(app, firestoreDatabaseId);
}
export const db = dbInstance;

// Verify Firestore connection only when authenticated (removes public /test/connection probe, FORT-010)
export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  const uid = auth.currentUser?.uid;
  if (!uid) return true;
  try {
    await getDocFromServer(doc(db, 'users', uid));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[Firestore] Client is offline or waiting for network connection.');
    }
    return false;
  }
}

// Save user data to Firestore
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  // Redact PII (raw email addresses) from client error logs (FORT-024)
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ? `${auth.currentUser.uid.slice(0, 6)}…` : null,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export function sanitizeForFirestore(val: any): any {
  if (val === undefined || typeof val === 'function' || typeof val === 'symbol') {
    return null;
  }
  if (typeof val === 'number') {
    // Guard against NaN, Infinity, and -Infinity (FORT-014)
    return Number.isFinite(val) ? val : 0;
  }
  if (val === null || typeof val !== 'object') {
    return val;
  }

  // Preserve Special objects like Firestore FieldValue (e.g. serverTimestamp) or Date objects
  if (val.constructor && val.constructor.name !== 'Object' && val.constructor.name !== 'Array') {
    return val;
  }

  if (Array.isArray(val)) {
    return val.map((item) => (item === undefined ? null : sanitizeForFirestore(item)));
  }

  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(val)) {
    // Never persist OAuth tokens or sensitive credentials to Firestore (FORT-006)
    if (isSensitiveStorageKey(key)) continue;
    if (value !== undefined && typeof value !== 'function' && typeof value !== 'symbol') {
      if (key === 'xp') {
        const n = Number(value);
        cleaned[key] = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
      } else if (key === 'level') {
        const n = Number(value);
        cleaned[key] = Number.isFinite(n) ? Math.max(1, Math.round(n)) : 1;
      } else if (key === 'streakDays' || key === 'questionsSolved') {
        const n = Number(value);
        cleaned[key] = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
      } else {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
  }
  return cleaned;
}

type SaveQueue = {
  data?: Record<string, unknown>;
  waiting: Array<(ok: boolean) => void>;
  timer?: ReturnType<typeof setTimeout>;
  running?: Promise<void>;
  failures: number;
};
const queues = new Map<string, SaveQueue>();
const deleting = new Set<string>();
const deletionKey = (uid: string) => 'levelup:' + uid + ':pending-deletion';
function pendingDeletion(uid: string) {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(deletionKey(uid)) === 'true'; }
  catch { return false; }
}

function reportSync(uid: string, message: string) {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined' && auth.currentUser?.uid === uid)
    window.dispatchEvent(new CustomEvent('levelup-sync', { detail: message }));
}

function cancelWrites(uid: string) {
  const queue = queues.get(uid);
  if (!queue) return;
  clearTimeout(queue.timer);
  queues.delete(uid);
  queue.waiting.splice(0).forEach(resolve => resolve(false));
  return queue.running;
}

async function drain(uid: string, queue: SaveQueue) {
  while (queue.data && queue.waiting.length) {
    if (queue.failures) await new Promise(r => setTimeout(r, Math.min(10000, 500 * 2 ** queue.failures)));
    if (queues.get(uid) !== queue) return;
    if (auth.currentUser?.uid !== uid || deleting.has(uid)) {
      cancelWrites(uid);
      return;
    }
    const data = queue.data;
    delete queue.data;
    const waiting = queue.waiting.splice(0);
    let ok = false;
    try {
      const payload = sanitizeForFirestore(data);
      delete payload.localStorageDump;
      const budget = measureFirestorePayload(payload);
      if (budget.isOverLimit) {
        reportSync(uid, formatPayloadOverLimitMessage(budget));
      } else {
        await setDoc(doc(db, 'users', uid), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        ok = auth.currentUser?.uid === uid && queues.get(uid) === queue;
        queue.failures = 0;
        if (ok) reportSync(uid, '');
      }
    } catch (error: any) {
      queue.failures++;
      reportSync(uid, error?.code === 'permission-denied'
        ? 'Cloud write denied. Export a backup and check sign-in.'
        : 'Cloud save failed. Reconnect or retry before switching devices.');
    } finally {
      if (!ok) queue.data = Object.assign({}, data, queue.data);
      waiting.forEach(resolve => resolve(ok));
    }
  }
}

function startWrites(uid: string, queue: SaveQueue) {
  if (queue.running) return;
  queue.running = Promise.resolve().then(() => drain(uid, queue)).finally(() => {
    queue.running = undefined;
    if (queue.waiting.length && queues.get(uid) === queue) startWrites(uid, queue);
  });
}

export function saveUserDataToCloud(uid: string, data: any, immediate = false): Promise<boolean> {
  if (uid && pendingDeletion(uid)) {
    reportSync(uid, 'Deletion incomplete. Retry account deletion from Profile.');
    return Promise.resolve(false);
  }
  if (!uid || !data || auth.currentUser?.uid !== uid || deleting.has(uid)) return Promise.resolve(false);
  const queue: SaveQueue = queues.get(uid) || { failures: 0, waiting: [] };
  queues.set(uid, queue);
  queue.data = { ...queue.data, ...data };
  clearTimeout(queue.timer);
  return new Promise(resolve => {
    queue.waiting.push(resolve);
    if (immediate) startWrites(uid, queue);
    else queue.timer = setTimeout(() => startWrites(uid, queue), 400);
  });
}

export function retryPendingCloudSave() {
  const uid = auth.currentUser?.uid;
  if (uid && queues.get(uid)?.data) void saveUserDataToCloud(uid, {}, true);
}

export const loadUserDataFromCloud = async (userId: string) => {
  if (!auth.currentUser || auth.currentUser.uid !== userId) return null;
  const path = `users/${userId}`;
  try {
    const userRef = doc(db, 'users', userId);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        return snap.data();
      } else {
        return { __docExists: false };
      }
    } catch (readErr: any) {
      const isOfflineErr =
        readErr?.code === 'unavailable' ||
        readErr?.message?.includes('offline') ||
        readErr?.message?.includes('backend') ||
        readErr?.message?.includes('Could not reach');

      if (isOfflineErr) {
        console.warn('Firestore client is offline or backend unreachable. Attempting cache read.');
        try {
          const cacheSnap = await getDocFromCache(userRef);
          if (cacheSnap.exists()) {
            return cacheSnap.data();
          }
        } catch (cacheErr) {
          console.warn('No cached data found for user doc in offline mode.');
        }
        return null;
      }
      throw readErr;
    }
  } catch (err: any) {
    if (
      err?.code === 'permission-denied' ||
      err?.message?.includes('permission') ||
      err?.code === 'unavailable' ||
      err?.message?.includes('offline') ||
      err?.message?.includes('backend')
    ) {
      console.warn('Firestore read operating in offline mode or waiting for auth.');
      return null;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
  return null;
};

// Force fetch directly from Firestore for manual restore
export const fetchUserDataDirectlyFromFirestore = async (userId: string): Promise<{ success: boolean; exists: boolean; data?: any; error?: string }> => {
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return { success: true, exists: true, data: snap.data() };
    } else {
      return { success: true, exists: false, error: "No document found for this user in Firestore." };
    }
  } catch (err: any) {
    console.error("fetchUserDataDirectlyFromFirestore error:", err);
    return { success: false, exists: false, error: err?.message || String(err) };
  }
};

// Listen to real-time changes from Firestore across devices
export const subscribeToCloudUserData = (userId: string, callback: (data: any, metadata?: { hasPendingWrites: boolean }) => void) => {
  if (!auth.currentUser || auth.currentUser.uid !== userId) return () => {};
  const path = `users/${userId}`;
  const userRef = doc(db, 'users', userId);
  return onSnapshot(userRef, (snap) => {
    if (snap.exists()) {
      callback(snap.data(), { hasPendingWrites: snap.metadata.hasPendingWrites });
    }
  }, (err: any) => {
    if (
      err?.code === 'permission-denied' ||
      err?.code === 'unavailable' ||
      err?.message?.includes('permission') ||
      err?.message?.includes('offline') ||
      err?.message?.includes('backend')
    ) {
      console.warn('Firestore listener operating in offline mode or waiting for auth context.');
      return;
    }
    handleFirestoreError(err, OperationType.GET, path);
  });
};

let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt: number = 0;
let cachedRefreshToken: string | null = null;

interface BackendOAuthConfig {
  configured: boolean;
  clientId: string | null;
  redirectUri: string | null;
  offlineSupported: boolean;
}

const TARGET_GOOGLE_OAUTH_CLIENT_ID =
  firebaseAppletConfig.oAuthClientId ||
  '807015900608-gagaqm29c2ol637rvqp0a0p14ovft8po.apps.googleusercontent.com';

const KNOWN_OFFLINE_REDIRECT_URIS: Record<string, string> = {
  'https://levelupstudy.vercel.app': 'https://levelupstudy.vercel.app/api/auth/google/callback',
  'https://ais-dev-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app':
    'https://ais-dev-2euhcrau4rvk3hkgfjrppb-413884331750.asia-southeast1.run.app/api/auth/callback',
};

let cachedBackendOAuthConfig: BackendOAuthConfig | null = null;
let configFetchPromise: Promise<BackendOAuthConfig | null> | null = null;

const getEffectiveOfflineOAuthConfig = (): BackendOAuthConfig | null => {
  if (
    cachedBackendOAuthConfig?.configured &&
    cachedBackendOAuthConfig?.offlineSupported &&
    cachedBackendOAuthConfig?.clientId &&
    cachedBackendOAuthConfig?.redirectUri
  ) {
    return cachedBackendOAuthConfig;
  }
  if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
    const cleanOrigin = window.location.origin.replace(/\/+$/, '');
    const knownRedirect = KNOWN_OFFLINE_REDIRECT_URIS[cleanOrigin];
    if (knownRedirect) {
      return {
        configured: true,
        clientId: TARGET_GOOGLE_OAUTH_CLIENT_ID,
        redirectUri: knownRedirect,
        offlineSupported: true,
      };
    }
  }
  return cachedBackendOAuthConfig;
};

export const prefetchGoogleAuthConfig = async (): Promise<BackendOAuthConfig | null> => {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return null;
  if (cachedBackendOAuthConfig) return cachedBackendOAuthConfig;
  if (configFetchPromise) return configFetchPromise;

  configFetchPromise = (async () => {
    try {
      const url = getApiBaseUrl() + `/api/auth/google/config?origin=${encodeURIComponent(window.location.origin)}`;
      const res = await fetch(url);
      if (res.ok) {
        const cfg = await res.json();
        cachedBackendOAuthConfig = {
          configured: Boolean(cfg?.configured),
          clientId: cfg?.clientId || TARGET_GOOGLE_OAUTH_CLIENT_ID,
          redirectUri: cfg?.redirectUri || null,
          offlineSupported: Boolean(cfg?.offlineSupported),
        };
        return cachedBackendOAuthConfig;
      }
    } catch (e) {
      // Backend OAuth endpoint unavailable; Firebase popup will be used
    } finally {
      configFetchPromise = null;
    }
    return null;
  })();

  return configFetchPromise;
};

if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
  prefetchGoogleAuthConfig();
}

// Purge any legacy plaintext OAuth tokens from browser storage on web (FORT-006)
function purgeLegacyWebTokenStorage() {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
  try {
    localStorage.removeItem('google_refresh_token');
    localStorage.removeItem('google_access_token');
    localStorage.removeItem('google_token_expires_at');
    sessionStorage.removeItem('google_access_token');
    sessionStorage.removeItem('google_token_expires_at');
  } catch {
    // ignore storage errors
  }
}

if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
  purgeLegacyWebTokenStorage();
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateCryptoRandomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToBase64Url(bytes);
}

export async function generatePkceChallenge(verifier: string): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null;
    const data = new TextEncoder().encode(verifier);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bytesToBase64Url(new Uint8Array(digest));
  } catch {
    return null;
  }
}

const WEB_OFFLINE_LINKED_HINT_KEY = 'google_calendar_offline_linked';
let hasWebRefreshCookieHint =
  typeof window !== 'undefined' && !Capacitor.isNativePlatform()
    ? (() => {
        try {
          return localStorage.getItem(WEB_OFFLINE_LINKED_HINT_KEY) === '1';
        } catch {
          return false;
        }
      })()
    : false;

const setWebRefreshCookieHint = (linked: boolean) => {
  hasWebRefreshCookieHint = linked;
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
  try {
    if (linked) localStorage.setItem(WEB_OFFLINE_LINKED_HINT_KEY, '1');
    else localStorage.removeItem(WEB_OFFLINE_LINKED_HINT_KEY);
  } catch {
    // ignore storage errors
  }
};

export type RefreshFailureKind =
  | 'none'
  | 'network'
  | 'transient'
  | 'revoked'
  | 'missing_cookie'
  | 'missing_session_secret';

let lastOfflineLinkWarning: string | null = null;
let lastRefreshFailureKind: RefreshFailureKind = 'none';
const accessTokenListeners = new Set<(token: string | null, expiresAt: number) => void>();

const notifyAccessTokenListeners = (token: string | null, expiresAt: number) => {
  accessTokenListeners.forEach((listener) => {
    try {
      listener(token, expiresAt);
    } catch {
      // ignore subscriber errors
    }
  });
};

export const subscribeAccessToken = (
  listener: (token: string | null, expiresAt: number) => void
): (() => void) => {
  accessTokenListeners.add(listener);
  return () => {
    accessTokenListeners.delete(listener);
  };
};

export const getLastOfflineLinkWarning = (): string | null => lastOfflineLinkWarning;

export const getLastRefreshFailureKind = (): RefreshFailureKind => lastRefreshFailureKind;

export const getAccessTokenExpiresAt = (): number => cachedTokenExpiresAt;

export const hasOfflineSessionCandidate = async (): Promise<boolean> => {
  if (Capacitor.isNativePlatform()) {
    return Boolean(await getRefreshToken());
  }
  return hasWebRefreshCookieHint;
};

export const persistRefreshToken = async (token: string | null) => {
  if (Capacitor.isNativePlatform()) {
    cachedRefreshToken = token;
    try {
      if (token) {
        await Preferences.set({ key: 'google_refresh_token', value: token });
      } else {
        await Preferences.remove({ key: 'google_refresh_token' });
      }
    } catch (e) {
      console.warn('Refresh token persistence error:', e);
    }
  } else {
    // On web, refresh tokens live exclusively inside server HttpOnly cookies (FORT-006)
    cachedRefreshToken = null;
    purgeLegacyWebTokenStorage();
    if (!token) {
      setWebRefreshCookieHint(false);
    }
  }
};

export const getRefreshToken = async (): Promise<string | null> => {
  if (!Capacitor.isNativePlatform()) {
    // Web refresh tokens are managed server-side via HttpOnly cookies
    return null;
  }
  if (cachedRefreshToken) return cachedRefreshToken;
  try {
    const res = await Preferences.get({ key: 'google_refresh_token' });
    cachedRefreshToken = res.value;
  } catch (e) {
    console.warn('Failed to hydrate refresh token:', e);
  }
  return cachedRefreshToken;
};

let pendingSignInPromise: Promise<{ user: User; accessToken: string } | null> | null = null;

const persistOAuthToken = async (token: string | null, expiresAt: number) => {
  cachedAccessToken = token;
  cachedTokenExpiresAt = expiresAt;
  notifyAccessTokenListeners(token, expiresAt);
  try {
    if (Capacitor.isNativePlatform()) {
      if (token) {
        await Preferences.set({ key: 'google_access_token', value: token });
        await Preferences.set({ key: 'google_token_expires_at', value: String(expiresAt) });
      } else {
        await Preferences.remove({ key: 'google_access_token' });
        await Preferences.remove({ key: 'google_token_expires_at' });
      }
    } else {
      // Keep short-lived web access token in JS memory ONLY; never write to localStorage/sessionStorage (FORT-006)
      purgeLegacyWebTokenStorage();
    }
  } catch (e) {
    console.warn('Token persistence error:', e);
  }
};

export const invalidateOAuthToken = async () => {
  await persistOAuthToken(null, 0);
  await persistRefreshToken(null);
  setWebRefreshCookieHint(false);
  if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
    try {
      await fetch(getApiBaseUrl() + '/api/auth/google/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore network error on logout
    }
  }
  try {
    localStorage.removeItem('google_oauth_client_id');
    sessionStorage.removeItem('google_oauth_state');
    sessionStorage.removeItem('google_oauth_code_verifier');
    purgeLegacyWebTokenStorage();
  } catch (e) {}
};

const hydratePersistedToken = async (): Promise<string | null> => {
  if (!Capacitor.isNativePlatform()) {
    // Web keeps access tokens in memory only; refresh occurs via HttpOnly server cookie
    return cachedAccessToken && cachedTokenExpiresAt > Date.now() + 60 * 1000 ? cachedAccessToken : null;
  }
  try {
    const [tokenRes, expRes] = await Promise.all([
      Preferences.get({ key: 'google_access_token' }),
      Preferences.get({ key: 'google_token_expires_at' }),
    ]);
    const tokenVal = tokenRes.value;
    const expVal = expRes.value;
    if (tokenVal) {
      const exp = expVal ? parseInt(expVal, 10) : 0;
      if (exp > Date.now() + 60 * 1000) {
        cachedAccessToken = tokenVal;
        cachedTokenExpiresAt = exp;
        return cachedAccessToken;
      }
    }
  } catch (e) {
    console.warn('Failed to hydrate persisted OAuth token:', e);
  }
  return null;
};

let urlCallbackHandled = false;

const processRedirectAuthCodeIfPresent = async (
  onAuthChange?: (user: User | null, token: string | null) => void
) => {
  if (urlCallbackHandled || typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
  urlCallbackHandled = true;

  try {
    const params = new URLSearchParams(window.location.search);
    const returnedState = params.get('google_auth_state') || params.get('state') || '';
    const isLevelUpDirectOAuth = returnedState.startsWith('lu_oauth_');
    const googleAuthCode = params.get('google_auth_code');
    const oauthDirectCode = isLevelUpDirectOAuth ? params.get('code') : null;
    const code = googleAuthCode || oauthDirectCode;
    const authError = params.get('google_auth_error') || (isLevelUpDirectOAuth ? params.get('error') : null);

    if (!code && !authError) return;

    // Clean URL immediately so reloads don't re-submit a single-use code
    const cleanUrl = new URL(window.location.href);
    [
      'google_auth_code',
      'google_auth_error',
      'google_auth_state',
      'code',
      'scope',
      'authuser',
      'prompt',
      'state',
      'error',
    ].forEach((k) => cleanUrl.searchParams.delete(k));
    window.history.replaceState({}, document.title, cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);

    if (authError) {
      console.warn('Google OAuth redirect returned error:', authError);
      return;
    }

    const expectedState = sessionStorage.getItem('google_oauth_state');
    const storedCodeVerifier = sessionStorage.getItem('google_oauth_code_verifier') || undefined;
    sessionStorage.removeItem('google_oauth_state');
    sessionStorage.removeItem('google_oauth_code_verifier');

    // Enforce strict CSRF state verification (FORT-003)
    if (!expectedState || !returnedState || returnedState !== expectedState) {
      console.warn('Rejected OAuth redirect due to missing or mismatched CSRF state.');
      return;
    }

    if (code) {
      const storedRedirectUri =
        sessionStorage.getItem('google_offline_redirect_uri') ||
        (oauthDirectCode ? window.location.origin : `${window.location.origin}/api/auth/google/callback`);
      const storedClientId = sessionStorage.getItem('google_offline_client_id') || undefined;
      sessionStorage.removeItem('google_offline_redirect_uri');
      sessionStorage.removeItem('google_offline_client_id');

      const result = await connectGoogleCalendarOffline(
        code,
        storedRedirectUri,
        storedClientId,
        storedCodeVerifier
      );
      if (result && onAuthChange) {
        onAuthChange(result.user || auth.currentUser, result.accessToken || cachedAccessToken);
      }
    }
  } catch (err) {
    console.warn('Failed to complete redirect OAuth code exchange:', err);
  }
};

export const initAuth = (
  onAuthChange?: (user: User | null, token: string | null) => void
) => {
  prefetchGoogleAuthConfig();
  processRedirectAuthCodeIfPresent(onAuthChange);

  if (!Capacitor.isNativePlatform() && sessionStorage.getItem('auth_redirect_in_progress') === 'true') {
    getRedirectResult(auth).then((result) => {
      sessionStorage.removeItem('auth_redirect_in_progress');
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          const exp = Date.now() + 3500 * 1000;
          persistOAuthToken(credential.accessToken, exp);
          if (onAuthChange) onAuthChange(result.user, credential.accessToken);
        } else if (onAuthChange) {
          onAuthChange(result.user, cachedAccessToken);
        }
      }
    }).catch((err) => {
      sessionStorage.removeItem('auth_redirect_in_progress');
      console.error(err);
    });
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (!cachedAccessToken) {
        await hydratePersistedToken();
      }
      if (onAuthChange) onAuthChange(user, cachedAccessToken);

      // Silently refresh Google Calendar access token using HttpOnly server cookie (web) or native storage
      if (!cachedAccessToken) {
        const shouldAttemptRefresh = !Capacitor.isNativePlatform() || Boolean(await getRefreshToken());
        if (shouldAttemptRefresh) {
          refreshGoogleToken().then((refreshed) => {
            if (refreshed && onAuthChange && auth.currentUser?.uid === user.uid) {
              onAuthChange(auth.currentUser, refreshed);
            }
          }).catch(() => {});
        }
      }
    } else {
      await persistOAuthToken(null, 0);
      if (onAuthChange) onAuthChange(null, null);
    }
  });
};

const getProvider = (includeCalendarScopes: boolean = true) => {
  const provider = new GoogleAuthProvider();
  if (includeCalendarScopes) {
    provider.addScope('https://www.googleapis.com/auth/calendar');
    provider.addScope('https://www.googleapis.com/auth/tasks');
  }
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
};

export const googleSignIn = async (_useRedirectIfBlocked: boolean = false): Promise<{ user: User; accessToken: string } | null> => {
  if (pendingSignInPromise) {
    console.log('Sign-in already in progress, returning existing promise...');
    return pendingSignInPromise;
  }

  pendingSignInPromise = (async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        const result = await FirebaseAuthentication.signInWithGoogle({
          scopes: ['https://www.googleapis.com/auth/calendar', 'https://www.googleapis.com/auth/tasks'],
        });

        if (!result.credential) {
          throw new Error('No credential returned from native sign in');
        }

        const credential = GoogleAuthProvider.credential(result.credential.idToken, result.credential.accessToken);
        const fbResult = await signInWithCredential(auth, credential);

        if (result.credential.accessToken) {
          const exp = Date.now() + 3500 * 1000;
          await persistOAuthToken(result.credential.accessToken, exp);
        }

        return { user: fbResult.user, accessToken: cachedAccessToken || '' };
      }

      // Synchronous check first so browser user-gesture is preserved if interactive login is needed
      if (auth.currentUser) {
        const syncToken = getAccessTokenSync();
        if (syncToken) {
          return { user: auth.currentUser, accessToken: syncToken };
        }
        if (hasWebRefreshCookieHint) {
          const refreshed = await refreshGoogleToken();
          if (refreshed) {
            return { user: auth.currentUser, accessToken: refreshed };
          }
        }
      }

      // Path 1: Unified 1-Popup Offline OAuth + Firebase Auth (gives Firebase user + access_token + permanent refresh_token)
      const backendCfg = getEffectiveOfflineOAuthConfig();
      if (backendCfg?.configured && backendCfg?.offlineSupported && backendCfg?.clientId && backendCfg?.redirectUri) {
        const offlineResult = await startGoogleOfflineAuthFlow(backendCfg.clientId, backendCfg.redirectUri);
        if (offlineResult?.user) {
          return { user: offlineResult.user, accessToken: offlineResult.accessToken || cachedAccessToken || '' };
        }
        if (auth.currentUser) {
          return { user: auth.currentUser, accessToken: offlineResult?.accessToken || cachedAccessToken || '' };
        }
        return null;
      }

      // Path 2: Firebase Auth signInWithPopup (uses firebaseapp.com/__/auth/handler — never calls broken signInWithRedirect)
      const result = await signInWithPopup(auth, getProvider(true));
      const credential = GoogleAuthProvider.credentialFromResult(result);

      if (credential?.accessToken) {
        const exp = Date.now() + 3500 * 1000;
        await persistOAuthToken(credential.accessToken, exp);
      }

      return { user: result.user, accessToken: credential?.accessToken || cachedAccessToken || '' };
    } catch (error: any) {
      console.error('Sign in error details:', error);
      throw error;
    }
  })();

  try {
    return await pendingSignInPromise;
  } finally {
    pendingSignInPromise = null;
  }
};

export const formatAuthError = (err: any): string => {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  const lower = `${code} ${msg}`.toLowerCase();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || lower.includes('window was closed')) {
    return 'Sign-in window was closed before completing. Click again to sign in.';
  }
  if (lower.includes('google oauth backend is not configured')) {
    return 'Server OAuth secret is missing on this deployment. Add GOOGLE_CLIENT_SECRET (or paste your Google OAuth JSON) in Vercel Environment Variables and redeploy.';
  }
  if (lower.includes('redirect_uri_mismatch')) {
    return 'OAuth redirect URI mismatch in Google Cloud Console for this URL. Ensure this domain callback URI is in Authorized redirect URIs.';
  }
  if (lower.includes('invalid_client') || lower.includes('provided client secret is invalid')) {
    return 'Google OAuth client secret mismatch. Ensure your server GOOGLE_CLIENT_SECRET (and Firebase Console → Authentication → Google → Web SDK configuration) uses your active client secret.';
  }
  if (code === 'auth/unauthorized-domain' || lower.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain not authorized in Firebase Auth: ${host}. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/popup-blocked' || lower.includes('popup')) {
    return 'Pop-up was blocked by the browser. Please allow pop-ups or open the app in a new tab.';
  }
  return msg ? `Login failed: ${msg}` : 'Login failed. Please try again.';
};

export const getAccessTokenSync = (): string | null => {
  if (cachedAccessToken) {
    if (cachedTokenExpiresAt > 0 && Date.now() >= cachedTokenExpiresAt - 5 * 60 * 1000) {
      console.log("Access token expired (or expiring soon). Returning null.");
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      return null;
    }
  }
  return cachedAccessToken;
};

export const getAccessToken = async (): Promise<string | null> => {
  const syncToken = getAccessTokenSync();
  if (syncToken) return syncToken;
  return await hydratePersistedToken();
};

let refreshPromise: Promise<string | null> | null = null;

export const refreshGoogleToken = async (options?: { forceRefresh?: boolean }): Promise<string | null> => {
  const forceRefresh = Boolean(options?.forceRefresh);
  if (forceRefresh) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
  }
  if (refreshPromise) {
    console.log("Token refresh already in progress, waiting...");
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      // 1. If in-memory token is still fresh (with 30s safety buffer), return it immediately unless forced
      if (!forceRefresh && Date.now() < cachedTokenExpiresAt - 30000 && cachedAccessToken) {
        lastRefreshFailureKind = 'none';
        return cachedAccessToken;
      }

      // Avoid disruptive native prompts or doomed requests while offline; caller retries on reconnect
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        lastRefreshFailureKind = 'network';
        return null;
      }

      // 2. Native Android / iOS platform (Capacitor)
      if (Capacitor.isNativePlatform()) {
        try {
          const result = await FirebaseAuthentication.signInWithGoogle({
            scopes: ['https://www.googleapis.com/auth/calendar', 'https://www.googleapis.com/auth/tasks'],
          });
          if (result.credential?.accessToken) {
            lastRefreshFailureKind = 'none';
            lastOfflineLinkWarning = null;
            const exp = Date.now() + 3500 * 1000;
            await persistOAuthToken(result.credential.accessToken, exp);
            return cachedAccessToken;
          }
        } catch (nativeErr) {
          console.warn('Native Google re-auth failed, attempting stored refresh_token:', nativeErr);
        }
      }

      // 3. Web (HttpOnly cookie) & Native (Preferences token) Silent Refresh (FORT-006)
      const isNative = Capacitor.isNativePlatform();
      const nativeRefreshToken = isNative ? await getRefreshToken() : null;
      if (!isNative || nativeRefreshToken) {
        try {
          const storedClientId = typeof window !== 'undefined' ? localStorage.getItem('google_oauth_client_id') : null;
          const res = await fetch(getApiBaseUrl() + '/api/auth/google/refresh', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(isNative && nativeRefreshToken ? { refresh_token: nativeRefreshToken } : {}),
              ...(storedClientId ? { client_id: storedClientId } : {}),
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.access_token) {
              lastRefreshFailureKind = 'none';
              lastOfflineLinkWarning = null;
              if (!isNative) setWebRefreshCookieHint(true);
              const exp = Date.now() + (data.expires_in || 3500) * 1000;
              await persistOAuthToken(data.access_token, exp);
              return data.access_token;
            }
            lastRefreshFailureKind = 'transient';
          } else {
            const errData = await res.json().catch(() => ({}));
            const errDetails = String(errData?.details || '').toLowerCase();
            const errText = `${errDetails} ${errData?.error || ''}`.toLowerCase();
            if (errDetails === 'missing_session_secret') {
              lastRefreshFailureKind = 'missing_session_secret';
              lastOfflineLinkWarning =
                'Server SESSION_SECRET (32+ chars) is missing or invalid in production; configure it and redeploy so Google Calendar stays signed in permanently.';
              if (res.status === 401) {
                setWebRefreshCookieHint(false);
              }
            } else if (
              res.status === 401 &&
              (errText.includes('invalid_grant') ||
                errText.includes('revoked') ||
                errText.includes('unauthorized_client'))
            ) {
              lastRefreshFailureKind = 'revoked';
              setWebRefreshCookieHint(false);
              if (isNative) {
                await persistRefreshToken(null);
              }
            } else if (
              res.status === 401 &&
              errText.includes('missing or expired google session cookie')
            ) {
              lastRefreshFailureKind = 'missing_cookie';
              setWebRefreshCookieHint(false);
            } else {
              // 503, 5xx, 429, or unknown transient failure — keep offline hint intact for automatic retry
              lastRefreshFailureKind = 'transient';
            }
          }
        } catch (fetchErr) {
          lastRefreshFailureKind = 'network';
          console.warn('Network error during background token refresh:', fetchErr);
        }
      } else {
        lastRefreshFailureKind = 'missing_cookie';
      }

      return null;
    } catch (error) {
      console.error('Failed to refresh token:', error);
      return null;
    }
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
};


/**
 * Exchanges authorization code for access_token, HttpOnly refresh cookie, AND id_token,
 * then signs the user into Firebase Auth so one single login handles everything.
 */
export const connectGoogleCalendarOffline = async (
  code: string,
  redirectUri?: string,
  clientId?: string,
  codeVerifier?: string
): Promise<{ user: User | null; accessToken: string } | null> => {
  try {
    const isNative = Capacitor.isNativePlatform();
    const res = await fetch(getApiBaseUrl() + '/api/auth/google/exchange', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(isNative ? { 'x-capacitor-native': '1' } : {}),
      },
      body: JSON.stringify({
        code,
        redirect_uri: redirectUri,
        ...(clientId ? { client_id: clientId } : {}),
        ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
        client_platform: isNative ? 'capacitor' : 'web',
      }),
    });
    if (!res.ok) {
      const rawText = await res.text().catch(() => '');
      let errorData: any = {};
      try {
        errorData = rawText ? JSON.parse(rawText) : {};
      } catch {
        errorData = {};
      }
      const fallbackMsg = rawText
        ? `Exchange failed (HTTP ${res.status}): ${rawText.slice(0, 140)}`
        : `Failed to exchange authorization code (HTTP ${res.status})`;
      throw new Error(errorData.details || errorData.error || fallbackMsg);
    }
    const data = await res.json();
    if (data.access_token) {
      const exp = Date.now() + (data.expires_in || 3500) * 1000;
      lastRefreshFailureKind = 'none';
      lastOfflineLinkWarning = null;
      await persistOAuthToken(data.access_token, exp);
      if (isNative) {
        if (data.refresh_token) {
          await persistRefreshToken(data.refresh_token);
        } else {
          lastOfflineLinkWarning =
            'Connected for ~1 hour only: server did not issue a native offline refresh token for Android.';
        }
      } else if (data.has_refresh_cookie) {
        setWebRefreshCookieHint(true);
      } else if (data.refresh_cookie_reason === 'missing_session_secret') {
        setWebRefreshCookieHint(false);
        lastOfflineLinkWarning =
          'Connected for ~1 hour only: set an independent SESSION_SECRET (32+ chars) in your server/Vercel environment variables and redeploy to keep Google Calendar signed in permanently.';
      } else if (data.refresh_cookie_reason === 'no_google_refresh_token' && !hasWebRefreshCookieHint) {
        lastOfflineLinkWarning =
          'Connected for ~1 hour only: Google did not return an offline refresh token. Reconnect once and approve Calendar access to enable permanent login.';
      }
      if (data.client_id && typeof window !== 'undefined') {
        try {
          localStorage.setItem('google_oauth_client_id', data.client_id);
        } catch (e) {}
      }

      const previousUid = auth.currentUser?.uid || null;
      let fbUser: User | null = null;
      if (data.id_token) {
        try {
          const credential = GoogleAuthProvider.credential(data.id_token, data.access_token);
          const fbResult = await signInWithCredential(auth, credential);
          fbUser = fbResult.user;
        } catch (credErr) {
          try {
            const idOnlyCredential = GoogleAuthProvider.credential(data.id_token);
            const fbResult = await signInWithCredential(auth, idOnlyCredential);
            fbUser = fbResult.user;
          } catch (fallbackErr) {
            // Never retain Account A's Firebase session paired with Account B's OAuth tokens
            await invalidateOAuthToken();
            if (isNative) {
              await persistRefreshToken(null);
            }
            console.warn('Firebase signInWithCredential failed; cleared temporary tokens:', credErr, fallbackErr);
            throw new Error('Could not complete sign-in with your Google account. Please try again.');
          }
        }
      } else {
        fbUser = auth.currentUser;
      }

      if (previousUid && fbUser && fbUser.uid !== previousUid) {
        setWebRefreshCookieHint(Boolean(data.has_refresh_cookie));
      }

      return {
        user: fbUser,
        accessToken: data.access_token,
      };
    }
    return null;
  } catch (err) {
    console.error('Failed to connect Google offline:', err);
    throw err;
  }
};


/**
 * Opens a Google OAuth consent popup with PKCE S256 + cryptographic state nonce (FORT-003),
 * requesting OpenID + Calendar + Tasks with offline access stored in an HttpOnly cookie (FORT-006).
 */
export const startGoogleOfflineAuthFlow = async (
  customClientId?: string,
  customRedirectUri?: string
): Promise<{ user: User | null; accessToken: string } | null> => {
  if (typeof window === 'undefined') return null;

  const effectiveCfg = getEffectiveOfflineOAuthConfig();
  let clientId = customClientId || effectiveCfg?.clientId || '';
  let redirectUri = customRedirectUri || effectiveCfg?.redirectUri || '';

  if (!clientId || !redirectUri) {
    const cfg = await prefetchGoogleAuthConfig();
    if (!clientId && cfg?.clientId) clientId = cfg.clientId;
    if (!redirectUri && cfg?.redirectUri) redirectUri = cfg.redirectUri;
  }

  if (!clientId) {
    clientId = TARGET_GOOGLE_OAUTH_CLIENT_ID;
  }
  if (!redirectUri) {
    const cleanOrigin = window.location.origin.replace(/\/+$/, '');
    redirectUri = KNOWN_OFFLINE_REDIRECT_URIS[cleanOrigin] || `${cleanOrigin}/api/auth/google/callback`;
  }

  if (!clientId) {
    throw new Error('Google OAuth Client ID is not configured.');
  }

  // Generate cryptographic CSRF state nonce & PKCE S256 verifier/challenge (FORT-003)
  const expectedState = `lu_oauth_${generateCryptoRandomToken(24)}`;
  const codeVerifier = generateCryptoRandomToken(48);
  const codeChallenge = await generatePkceChallenge(codeVerifier);

  try {
    sessionStorage.setItem('google_offline_redirect_uri', redirectUri);
    sessionStorage.setItem('google_offline_client_id', clientId);
    sessionStorage.setItem('google_oauth_state', expectedState);
    if (codeChallenge) {
      sessionStorage.setItem('google_oauth_code_verifier', codeVerifier);
    } else {
      sessionStorage.removeItem('google_oauth_code_verifier');
    }
  } catch (e) {}

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks',
    access_type: 'offline',
    prompt: hasWebRefreshCookieHint ? 'select_account' : 'consent select_account',
    include_granted_scopes: 'true',
    state: expectedState,
  });
  if (codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

  const width = 500;
  const height = 650;
  const left = window.screenX + (window.outerWidth - width) / 2;
  const top = window.screenY + (window.outerHeight - height) / 2;

  const popup = window.open(
    authUrl,
    'google_offline_auth',
    `width=${width},height=${height},left=${left},top=${top},status=0,toolbar=0,location=0,menubar=0`
  );

  if (!popup) {
    window.location.href = authUrl;
    return null;
  }

  return new Promise((resolve, reject) => {
    let resolved = false;
    let bc: BroadcastChannel | null = null;

    const cleanup = () => {
      window.removeEventListener('message', messageHandler);
      clearInterval(checkTimer);
      if (bc) {
        try { bc.close(); } catch (e) {}
      }
      try {
        sessionStorage.removeItem('google_oauth_state');
        sessionStorage.removeItem('google_oauth_code_verifier');
      } catch {}
    };

    const handlePayload = async (data: any) => {
      if (resolved || !data || data.type !== 'GOOGLE_AUTH_CALLBACK') return;

      // Verify cryptographic CSRF state nonce before accepting auth code (FORT-003)
      if (!data.state || data.state !== expectedState) {
        console.warn('Ignored Google OAuth callback with mismatched or missing state.');
        return;
      }

      resolved = true;
      cleanup();

      if (data.error) {
        return reject(new Error(data.error));
      }

      if (data.code) {
        try {
          const finalRedirectUri = data.redirectUri || redirectUri;
          const result = await connectGoogleCalendarOffline(
            data.code,
            finalRedirectUri,
            clientId,
            codeChallenge ? codeVerifier : undefined
          );
          return resolve(result);
        } catch (err) {
          return reject(err);
        }
      }
      reject(new Error('No authorization code received from Google.'));
    };

    const messageHandler = (event: MessageEvent) => {
      // Strictly reject cross-origin postMessage events (FORT-003)
      if (event.origin !== window.location.origin) return;
      handlePayload(event.data);
    };

    window.addEventListener('message', messageHandler);

    try {
      bc = new BroadcastChannel('levelup_google_auth');
      bc.onmessage = (event) => handlePayload(event.data);
    } catch (e) {}

    const checkTimer = setInterval(() => {
      if (popup.closed) {
        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            cleanup();
            reject(new Error('Google authentication window was closed.'));
          }
        }, 350);
      }
    }, 500);
  });
};

export const logout = async () => {
  const activeUid = auth.currentUser?.uid || null;
  if (activeUid) void cancelWrites(activeUid);
  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch (e) {}
  }
  await auth.signOut();
  await invalidateOAuthToken();
  try {
    resetAiMentorSession();
    if (!activeUid) return;
    clearAllChatThreads(activeUid);
  } catch (e) {}
};

/**
 * Forces a fresh interactive Google sign-in re-authentication before destructive cloud actions (FORT-016).
 */
export const reauthenticateCurrentUser = async (): Promise<boolean> => {
  const user = auth.currentUser;
  if (!user) return true;
  try {
    if (Capacitor.isNativePlatform()) {
      const result = await FirebaseAuthentication.signInWithGoogle();
      if (!result.credential?.idToken) return false;
      const cred = GoogleAuthProvider.credential(result.credential.idToken, result.credential.accessToken);
      await reauthenticateWithCredential(user, cred);
      return true;
    }
    const provider = getProvider(false);
    await reauthenticateWithPopup(user, provider);
    return true;
  } catch (err) {
    console.warn('Re-authentication failed or cancelled:', err);
    return false;
  }
};

export const deleteUserAccountAndCloudData = async (
  options: { requireReauth?: boolean } = { requireReauth: true }
): Promise<boolean> => {
  try {
    const user = auth.currentUser;
    if (user) {
      if (options.requireReauth !== false) {
        const reauthed = await reauthenticateCurrentUser();
        if (!reauthed) {
          return false;
        }
      }
      const uid = user.uid;
      // Fail closed: do not swallow Firestore or Auth deletion failures
      if (auth.currentUser?.uid !== uid) return false;
      deleting.add(uid);
      try {
        await cancelWrites(uid);
        await deleteDoc(doc(db, 'users', uid));
        localStorage.setItem(deletionKey(uid), 'true');
        await user.delete();
        localStorage.removeItem(deletionKey(uid));
      } finally {
        deleting.delete(uid);
      }
      try {
        clearUserAiStorage(uid);
        clearAllChatThreads(uid);
      } catch {}
    }
    await logout();
    return true;
  } catch (error) {
    console.error('Error during full account deletion:', error);
    return false;
  }
};

