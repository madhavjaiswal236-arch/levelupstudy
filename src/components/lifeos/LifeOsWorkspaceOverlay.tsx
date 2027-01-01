import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';
import type {
  LifeOsSyncPayload,
  LifeOsMessageFromIframe,
  LifeOsAction,
  LifeOsProgressSnapshot,
} from '@/lib/lifeos/types';
import { isLifeOsAiAvailable, runLifeOsAiRequest } from '@/lib/lifeos/lifeOsAiBridge';
import { AI_CONFIG_CHANGED_EVENT } from '@/lib/ai/aiConfigStore';

interface LifeOsWorkspaceOverlayProps {
  isOpen: boolean;
  namespace: string;
  payload: LifeOsSyncPayload;
  initialView?: string;
  playIntro?: boolean;
  onClose: () => void;
  onAction: (action: LifeOsAction) => string | null | void;
  onProgress?: (progress: LifeOsProgressSnapshot) => void;
}

export const LifeOsWorkspaceOverlay = React.memo(function LifeOsWorkspaceOverlay({
  isOpen,
  namespace,
  payload,
  initialView,
  playIntro = true,
  onClose,
  onAction,
  onProgress,
}: LifeOsWorkspaceOverlayProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const latestPayloadRef = useRef<LifeOsSyncPayload>(payload);
  const onActionRef = useRef(onAction);
  const onCloseRef = useRef(onClose);
  const onProgressRef = useRef(onProgress);
  const initialViewRef = useRef(initialView);
  const isReadyRef = useRef(false);
  const lastPostedSigRef = useRef<string>('');

  const [isReady, setIsReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  latestPayloadRef.current = payload;
  onActionRef.current = onAction;
  onCloseRef.current = onClose;
  onProgressRef.current = onProgress;
  initialViewRef.current = initialView;

  const postSnapshot = useCallback((targetPayload: LifeOsSyncPayload, force = false) => {
    const win = iframeRef.current?.contentWindow;
    if (!win || typeof window === 'undefined') return;
    let sig = '';
    try {
      sig = JSON.stringify({
        p: targetPayload.profile,
        t: targetPayload.todayStr,
        i: targetPayload.items,
        h: targetPayload.habits,
        g: targetPayload.goals,
        st: targetPayload.streaks,
        f: targetPayload.focus,
        b: targetPayload.books,
        sl: targetPayload.sleep,
      });
    } catch {
      sig = '';
    }
    if (!force && sig && sig === lastPostedSigRef.current) return;
    lastPostedSigRef.current = sig;
    try {
      win.postMessage(
        {
          type: 'LEVELUP_SYNC_SNAPSHOT',
          payload: targetPayload,
        },
        window.location.origin,
      );
    } catch {
      // Ignore transient iframe detachment
    }
  }, []);

  // Reset ready/error flags on open or namespace change
  useEffect(() => {
    if (!isOpen) {
      isReadyRef.current = false;
      setIsReady(false);
      setLoadFailed(false);
      return;
    }
    isReadyRef.current = false;
    setIsReady(false);
    setLoadFailed(false);

    const failTimer = window.setTimeout(() => {
      if (!isReadyRef.current) {
        setLoadFailed(true);
      }
    }, 8000);

    return () => window.clearTimeout(failTimer);
  }, [isOpen, namespace, reloadNonce]);

  // Lock body scroll while full-screen Life OS portal is open
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Strict same-origin postMessage listener
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const postToIframe = (msg: unknown) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(msg, window.location.origin);
      } catch {
        // Ignore detached window
      }
    };

    const pushAiStatus = () => {
      postToIframe({ type: 'LEVELUP_AI_STATUS', enabled: isLifeOsAiAvailable() });
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;

      const data = event.data as LifeOsMessageFromIframe | null;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;

      if (data.type === 'LIFEOS_READY') {
        isReadyRef.current = true;
        lastPostedSigRef.current = '';
        setIsReady(true);
        setLoadFailed(false);
        postSnapshot(latestPayloadRef.current, true);
        pushAiStatus();
        if (initialViewRef.current) {
          postToIframe({ type: 'LEVELUP_NAVIGATE', view: initialViewRef.current });
        }
      } else if (data.type === 'LIFEOS_PROGRESS_SNAPSHOT' && data.progress) {
        onProgressRef.current?.(data.progress);
      } else if (data.type === 'LIFEOS_CLOSE') {
        onCloseRef.current();
      } else if (data.type === 'LIFEOS_ACTION' && data.action) {
        const linkedUid = onActionRef.current(data.action);
        if (data.action.kind === 'CREATE_TODO' && typeof linkedUid === 'string' && linkedUid) {
          // Stamp the Life OS item synchronously before the debounced snapshot arrives so zero duplicates occur
          postToIframe({
            type: 'LEVELUP_ITEM_LINKED',
            clientItemId: data.action.clientItemId,
            uid: linkedUid,
          });
        }
      } else if (data.type === 'LIFEOS_AI_REQUEST') {
        const expectedNs = namespace;
        void runLifeOsAiRequest(data).then((result) => {
          if (isReadyRef.current && expectedNs === namespace) {
            postToIframe({
              type: 'LEVELUP_AI_RESPONSE',
              ...result,
            });
          }
        });
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, pushAiStatus);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener(AI_CONFIG_CHANGED_EVENT, pushAiStatus);
    };
  }, [isOpen, namespace, postSnapshot]);

  // Push debounced live updates from AppContext into Life OS whenever payload updates
  useEffect(() => {
    if (!isOpen || !isReady) return;
    const timer = window.setTimeout(() => {
      postSnapshot(payload);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [isOpen, isReady, payload, postSnapshot]);

  if (typeof document === 'undefined') return null;

  const iframeSrc = `/life-os/index.html?ns=${encodeURIComponent(namespace || 'guest')}${playIntro ? '&intro=1' : ''}&v=${reloadNonce}`;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Life OS 2027 Workspace"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[9990] bg-[#0a0706]"
        >
          {/* Loading veil until LIFEOS_READY fires */}
          {!isReady && !loadFailed && (
            <div
              className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#0a0706] text-white"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 60%, rgba(255,106,34,0.18), transparent 55%)',
              }}
            >
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#ff9a52]/25 border-t-[#ff7a2f]" />
              <div className="text-center">
                <p className="text-lg font-semibold tracking-[-0.02em] text-white">
                  Opening Life OS 2027
                </p>
                <p className="mt-1 text-xs text-[#fff2e8]/60">
                  Syncing your LevelUp calendar, habits, goals &amp; focus…
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Habits
              </button>
            </div>
          )}

          {/* Timeout / load failure fallback */}
          {loadFailed && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#0a0706] p-6 text-center text-white">
              <AlertCircle className="h-10 w-10 text-[#ff7a2f]" />
              <div className="max-w-md space-y-1.5">
                <h3 className="text-xl font-semibold">Life OS couldn&apos;t finish loading</h3>
                <p className="text-sm text-white/70">
                  Check that the app assets are available and try again. Your LevelUp Study data is
                  completely safe.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#ff7a2f] px-4 py-2 text-sm font-semibold text-[#190a04] hover:bg-[#ff8f4d] transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Return to Habits
                </button>
              </div>
            </div>
          )}

          <iframe
            key={`${namespace}-${reloadNonce}`}
            ref={iframeRef}
            src={iframeSrc}
            title="Life OS 2027 Workspace"
            referrerPolicy="no-referrer"
            allow="microphone"
            sandbox="allow-scripts allow-same-origin allow-downloads allow-modals allow-forms"
            className="h-full w-full border-0 block bg-[#0a0706]"
          />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
});
