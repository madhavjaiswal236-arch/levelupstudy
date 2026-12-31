import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, formatAuthError, googleSignIn } from '@/lib/firebase';
import {
  canAccessFeature,
  evaluateEntitlement,
  getMaxRoadmapDays,
  isPaywallEnforced,
  parseEntitlementRecord,
  type EntitlementRecord,
  type EvaluatedEntitlement,
  type PaidFeatureKey,
  type PassPlanId,
} from '@/lib/billing/entitlement';
import { fetchEntitlementFromServer, startRazorpayPassCheckout } from '@/lib/billing/razorpayClient';

const ENTITLEMENT_CACHE_PREFIX = 'levelup:entitlement:';

function readCachedEntitlement(uid: string): EntitlementRecord | null {
  try {
    if (typeof localStorage === 'undefined' || !uid) return null;
    const key = `${ENTITLEMENT_CACHE_PREFIX}${uid}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.uid !== uid) {
      localStorage.removeItem(key);
      return null;
    }
    const record = parseEntitlementRecord(parsed, uid);
    if (!record) {
      localStorage.removeItem(key);
      return null;
    }
    // Evict stale/expired offline-grace entries immediately
    const graceCheck = evaluateEntitlement(record, Date.now(), { offlineGrace: true });
    if (!graceCheck.isActive) {
      localStorage.removeItem(key);
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function writeCachedEntitlement(uid: string, record: EntitlementRecord | null): void {
  try {
    if (typeof localStorage === 'undefined' || !uid) return;
    if (!record || record.plan === 'none' || record.active === false) {
      localStorage.removeItem(`${ENTITLEMENT_CACHE_PREFIX}${uid}`);
      return;
    }
    localStorage.setItem(
      `${ENTITLEMENT_CACHE_PREFIX}${uid}`,
      JSON.stringify({ ...record, uid, verifiedAt: record.verifiedAt || Date.now() }),
    );
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

const LOCKED_DEFAULT: EvaluatedEntitlement = evaluateEntitlement(null);

export interface EntitlementContextValue {
  firebaseUid: string | null;
  firebaseEmail: string | null;
  firebaseDisplayName: string | null;
  entitlement: EvaluatedEntitlement;
  paywallEnforced: boolean;
  isEntitlementResolved: boolean;
  hasCloudSync: boolean;
  hasProAccess: boolean;
  maxRoadmapDays: number;
  canAccess: (feature: PaidFeatureKey) => boolean;
  passModalOpen: boolean;
  passModalReason: string | null;
  openPassModal: (reason?: string) => void;
  closePassModal: () => void;
  isBusy: boolean;
  busyPlan: PassPlanId | null;
  error: string | null;
  successMessage: string | null;
  clearMessages: () => void;
  purchasePass: (plan: PassPlanId) => Promise<boolean>;
  refreshEntitlement: () => Promise<void>;
  signInForPass: () => Promise<boolean>;
}

const EntitlementContext = createContext<EntitlementContextValue>({
  firebaseUid: null,
  firebaseEmail: null,
  firebaseDisplayName: null,
  entitlement: LOCKED_DEFAULT,
  paywallEnforced: true,
  isEntitlementResolved: true,
  hasCloudSync: false,
  hasProAccess: false,
  maxRoadmapDays: 0,
  canAccess: () => false,
  passModalOpen: false,
  passModalReason: null,
  openPassModal: () => {},
  closePassModal: () => {},
  isBusy: false,
  busyPlan: null,
  error: null,
  successMessage: null,
  clearMessages: () => {},
  purchasePass: async () => false,
  refreshEntitlement: async () => {},
  signInForPass: async () => false,
});

export function EntitlementProvider({ children }: { children: React.ReactNode }) {
  const paywallEnforced = useMemo(() => isPaywallEnforced(), []);
  const [user, setUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [record, setRecord] = useState<EntitlementRecord | null>(null);
  const [statusOverride, setStatusOverride] = useState<'loading' | 'offline_grace' | null>(
    auth.currentUser ? 'loading' : null,
  );
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [passModalReason, setPassModalReason] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [busyPlan, setBusyPlan] = useState<PassPlanId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isUnpersistedUnlock, setIsUnpersistedUnlock] = useState(false);
  const activeUidRef = useRef<string | null>(auth.currentUser?.uid || null);
  const unpersistedUnlockUidRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      const nextUid = nextUser?.uid || null;
      const uidChanged = nextUid !== activeUidRef.current;
      activeUidRef.current = nextUid;
      setUser(nextUser);
      if (!uidChanged) return;

      setError(null);
      setSuccessMessage(null);
      setPassModalOpen(false);
      setPassModalReason(null);
      unpersistedUnlockUidRef.current = null;
      setIsUnpersistedUnlock(false);

      if (!nextUid) {
        setRecord(null);
        setStatusOverride(null);
      } else if (isBrowserOffline()) {
        const cached = readCachedEntitlement(nextUid);
        setRecord(cached);
        setStatusOverride(cached ? 'offline_grace' : 'loading');
      } else {
        setRecord(null);
        setStatusOverride('loading');
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;

    let cancelled = false;
    setNowTick(Date.now());

    const unsubscribe = onSnapshot(
      doc(db, 'entitlements', uid),
      (snap) => {
        if (cancelled || activeUidRef.current !== uid) return;
        const parsed = snap.exists()
          ? parseEntitlementRecord(snap.data() as Record<string, unknown>, uid)
          : null;
        if (!parsed && unpersistedUnlockUidRef.current === uid) {
          // Keep in-memory test-mode unlock active instead of wiping it on missing Firestore doc
          setStatusOverride(null);
          return;
        }
        const fromCache = Boolean(snap.metadata?.fromCache);
        if (fromCache && !parsed) {
          const cached = readCachedEntitlement(uid);
          if (cached) {
            setRecord(cached);
            setStatusOverride('offline_grace');
            setNowTick(Date.now());
            return;
          }
        }
        const withVerified = parsed
          ? { ...parsed, verifiedAt: fromCache ? (parsed.verifiedAt ?? 0) : Date.now() }
          : null;
        if (parsed) {
          unpersistedUnlockUidRef.current = null;
          setIsUnpersistedUnlock(false);
        }
        setRecord(withVerified);
        setStatusOverride(fromCache ? 'offline_grace' : null);
        setNowTick(Date.now());
        if (!fromCache) {
          writeCachedEntitlement(uid, withVerified);
        }
      },
      (err: any) => {
        if (cancelled || activeUidRef.current !== uid) return;
        const code = String(err?.code || '');
        if (code === 'permission-denied') {
          unpersistedUnlockUidRef.current = null;
          setIsUnpersistedUnlock(false);
          setRecord(null);
          setStatusOverride(null);
          writeCachedEntitlement(uid, null);
          return;
        }
        // Only grant offline grace when network is unavailable and we have a recent verified pass
        const allowGrace = code === 'unavailable' || isBrowserOffline();
        const cached = allowGrace ? readCachedEntitlement(uid) : null;
        if (cached) {
          setRecord(cached);
          setStatusOverride('offline_grace');
        } else {
          setRecord(null);
          setStatusOverride(null);
        }
        setNowTick(Date.now());
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user?.uid]);

  // Re-evaluate expiry every 60s only while a time-limited 30-day pass is held
  useEffect(() => {
    if (record?.plan !== 'pass_30d') return;
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [record?.plan]);

  const entitlement = useMemo<EvaluatedEntitlement>(() => {
    if (!user?.uid) return LOCKED_DEFAULT;
    if (statusOverride === 'loading') {
      return { ...LOCKED_DEFAULT, status: 'loading' };
    }
    return evaluateEntitlement(record, nowTick, {
      offlineGrace: statusOverride === 'offline_grace',
    });
  }, [user?.uid, record, statusOverride, nowTick]);

  const hasProAccess = !paywallEnforced || entitlement.isActive;
  const hasCloudSync = Boolean(user?.uid) && hasProAccess && !isUnpersistedUnlock;
  const maxRoadmapDays = getMaxRoadmapDays(entitlement, paywallEnforced);
  const isEntitlementResolved = !user?.uid || statusOverride !== 'loading';

  const canAccess = useCallback(
    (feature: PaidFeatureKey) => canAccessFeature(entitlement, feature, paywallEnforced),
    [entitlement, paywallEnforced],
  );

  const openPassModal = useCallback((reason?: string) => {
    setError(null);
    setSuccessMessage(null);
    setPassModalReason(reason || null);
    setPassModalOpen(true);
  }, []);

  const closePassModal = useCallback(() => {
    setPassModalOpen(false);
    setError(null);
  }, []);

  const clearMessages = useCallback(() => {
    setError(null);
    setSuccessMessage(null);
  }, []);

  const signInForPass = useCallback(async (): Promise<boolean> => {
    setIsBusy(true);
    setError(null);
    try {
      const res = await googleSignIn();
      return Boolean(res || auth.currentUser);
    } catch (err) {
      setError(formatAuthError(err));
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const refreshEntitlement = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setError('Sign in with Google to check your pass status.');
      return;
    }
    setIsBusy(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const fresh = await fetchEntitlementFromServer(uid);
      if (activeUidRef.current !== uid) return;
      const withVerified = fresh ? { ...fresh, verifiedAt: Date.now() } : null;
      if (fresh) {
        unpersistedUnlockUidRef.current = null;
        setIsUnpersistedUnlock(false);
      }
      setRecord(withVerified);
      setStatusOverride(null);
      setNowTick(Date.now());
      writeCachedEntitlement(uid, withVerified);
      const evaluated = evaluateEntitlement(withVerified, Date.now());
      if (evaluated.isActive) {
        setSuccessMessage(
          evaluated.plan === 'lifetime'
            ? 'Lifetime Founding Pass is active!'
            : `30-Day Trial Pass is active (${evaluated.daysRemaining}d left).`,
        );
      } else {
        setError('No active pass found on this Google account yet. If you just paid, wait 10 seconds and tap refresh again.');
      }
    } catch (err: any) {
      if (activeUidRef.current === uid) {
        setError(err?.message || 'Could not reach server to check pass status.');
      }
    } finally {
      if (activeUidRef.current === uid) {
        setIsBusy(false);
      }
    }
  }, []);

  const purchasePass = useCallback(async (plan: PassPlanId): Promise<boolean> => {
    if (!auth.currentUser) {
      const signedIn = await signInForPass();
      if (!signedIn || !auth.currentUser) return false;
    }
    const uid = auth.currentUser.uid;
    setIsBusy(true);
    setBusyPlan(plan);
    setError(null);
    setSuccessMessage(null);
    try {
      const { entitlement: granted, persisted } = await startRazorpayPassCheckout(plan);
      if (activeUidRef.current !== uid) return false;
      const withVerified = { ...granted, verifiedAt: Date.now() };
      if (persisted) {
        unpersistedUnlockUidRef.current = null;
        setIsUnpersistedUnlock(false);
        writeCachedEntitlement(uid, withVerified);
      } else {
        unpersistedUnlockUidRef.current = uid;
        setIsUnpersistedUnlock(true);
      }
      setRecord(withVerified);
      setStatusOverride(null);
      setNowTick(Date.now());
      setSuccessMessage(
        !persisted
          ? 'Test payment verified! Add Firebase Service Account keys to persist across reloads.'
          : granted.plan === 'lifetime'
            ? 'Welcome! Lifetime Founding Pass unlocked forever.'
            : 'Unlocked! Your 30-Day Trial Pass is now active.',
      );
      return true;
    } catch (err: any) {
      if (activeUidRef.current === uid) {
        const msg = String(err?.message || 'Payment could not be completed.');
        if (msg !== 'Payment cancelled.') setError(msg);
      }
      return false;
    } finally {
      if (activeUidRef.current === uid) {
        setIsBusy(false);
        setBusyPlan(null);
      }
    }
  }, [signInForPass]);

  const value = useMemo<EntitlementContextValue>(
    () => ({
      firebaseUid: user?.uid || null,
      firebaseEmail: user?.email || null,
      firebaseDisplayName: user?.displayName || null,
      entitlement,
      paywallEnforced,
      isEntitlementResolved,
      hasCloudSync,
      hasProAccess,
      maxRoadmapDays,
      canAccess,
      passModalOpen,
      passModalReason,
      openPassModal,
      closePassModal,
      isBusy,
      busyPlan,
      error,
      successMessage,
      clearMessages,
      purchasePass,
      refreshEntitlement,
      signInForPass,
    }),
    [
      user?.uid,
      user?.email,
      user?.displayName,
      entitlement,
      paywallEnforced,
      isEntitlementResolved,
      hasCloudSync,
      hasProAccess,
      maxRoadmapDays,
      canAccess,
      passModalOpen,
      passModalReason,
      openPassModal,
      closePassModal,
      isBusy,
      busyPlan,
      error,
      successMessage,
      clearMessages,
      purchasePass,
      refreshEntitlement,
      signInForPass,
    ],
  );

  return <EntitlementContext.Provider value={value}>{children}</EntitlementContext.Provider>;
}

export function useEntitlement(): EntitlementContextValue {
  return useContext(EntitlementContext);
}
