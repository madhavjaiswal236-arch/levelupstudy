import { useEffect, useRef, useState } from 'react';
import {
  auth,
  getAccessToken,
  getAccessTokenExpiresAt,
  getLastRefreshFailureKind,
  refreshGoogleToken,
  subscribeAccessToken,
} from '../lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';

const REFRESH_LEAD_MS = 6 * 60 * 1000; // Refresh 6 min before 1h expiry (getAccessTokenSync invalidates at -5 min)
const MIN_TIMER_MS = 10 * 1000;
const RESUME_DEBOUNCE_MS = 3 * 1000;
const RETRY_BACKOFF_MS = [3_000, 8_000, 20_000, 60_000] as const;

function isDefinitiveStopReason(): boolean {
  const kind = getLastRefreshFailureKind();
  return kind === 'revoked' || kind === 'missing_cookie' || kind === 'missing_session_secret';
}

/**
 * Keeps the Google OAuth access token warm in memory across long study sessions
 * and hours spent offline:
 * - Refreshes proactively before the 1-hour expiry.
 * - Retries with bounded exponential backoff on wake / reconnect (Wi-Fi/DNS settling or HTTP 503).
 * - Never gates web refresh on a localStorage hint so existing HttpOnly cookie holders keep working.
 * - Stops auto-retrying only when the server explicitly confirms no valid session/secret exists.
 */
export function useAuthToken() {
  const [token, setToken] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef(0);
  const stopAutoRefreshRef = useRef(false);
  const lastAttemptRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let activeUid: string | null = null;

    const clearRefreshTimer = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const clearRetryTimer = () => {
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };

    const clearAllTimers = () => {
      clearRefreshTimer();
      clearRetryTimer();
    };

    const scheduleProactiveRefresh = () => {
      clearRefreshTimer();
      if (cancelled || !activeUid) return;
      const expiresAt = getAccessTokenExpiresAt();
      if (!expiresAt) return;
      const delay = Math.max(MIN_TIMER_MS, expiresAt - Date.now() - REFRESH_LEAD_MS);
      timerRef.current = setTimeout(() => {
        void attemptRefresh({ forceRefresh: true, fromWake: false });
      }, delay);
    };

    const scheduleTransientRetry = () => {
      clearRetryTimer();
      if (cancelled || !activeUid || stopAutoRefreshRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (retryAttemptRef.current >= RETRY_BACKOFF_MS.length) return;
      const delay = RETRY_BACKOFF_MS[retryAttemptRef.current];
      retryAttemptRef.current += 1;
      retryTimerRef.current = setTimeout(() => {
        void attemptRefresh({ forceRefresh: false, fromWake: true });
      }, delay);
    };

    const attemptRefresh = async (opts: { forceRefresh: boolean; fromWake: boolean }) => {
      if (cancelled || !activeUid || auth.currentUser?.uid !== activeUid) return;
      if (stopAutoRefreshRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (opts.fromWake && Date.now() - lastAttemptRef.current < RESUME_DEBOUNCE_MS) return;

      lastAttemptRef.current = Date.now();
      const refreshed = await refreshGoogleToken({ forceRefresh: opts.forceRefresh });
      if (cancelled || auth.currentUser?.uid !== activeUid) return;

      if (refreshed) {
        retryAttemptRef.current = 0;
        clearRetryTimer();
        stopAutoRefreshRef.current = false;
        setToken(refreshed);
        scheduleProactiveRefresh();
        return;
      }

      if (isDefinitiveStopReason()) {
        stopAutoRefreshRef.current = true;
        clearRetryTimer();
      } else {
        scheduleTransientRetry();
      }
    };

    const refreshIfStale = (resetBackoff: boolean) => {
      if (cancelled || !activeUid || auth.currentUser?.uid !== activeUid) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (stopAutoRefreshRef.current) return;
      const expiresAt = getAccessTokenExpiresAt();
      if (expiresAt && Date.now() < expiresAt - REFRESH_LEAD_MS) return;
      if (resetBackoff) {
        retryAttemptRef.current = 0;
        clearRetryTimer();
      }
      void attemptRefresh({ forceRefresh: false, fromWake: true });
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshIfStale(true);
      }
    };

    const handleOnline = () => {
      refreshIfStale(true);
    };

    const unsubscribeToken = subscribeAccessToken((nextToken) => {
      if (cancelled) return;
      setToken(nextToken);
      if (nextToken) {
        stopAutoRefreshRef.current = false;
        retryAttemptRef.current = 0;
        clearRetryTimer();
        scheduleProactiveRefresh();
      }
    });

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      clearAllTimers();
      retryAttemptRef.current = 0;
      stopAutoRefreshRef.current = false;
      activeUid = user?.uid || null;
      if (!user) {
        setToken(null);
        return;
      }
      const currentToken = await getAccessToken();
      if (cancelled || auth.currentUser?.uid !== user.uid) return;
      if (currentToken) {
        setToken(currentToken);
        scheduleProactiveRefresh();
        return;
      }
      setToken(null);
      await attemptRefresh({ forceRefresh: false, fromWake: false });
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    return () => {
      cancelled = true;
      clearAllTimers();
      unsubscribeToken();
      unsubscribeAuth();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
    };
  }, []);

  return { token, isRefreshing: false };
}
