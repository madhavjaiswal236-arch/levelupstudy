import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  BrainCircuit,
  Check,
  Copy,
  GripHorizontal,
  KeyRound,
  Loader2,
  Menu,
  MessageSquare,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react';
import { getScopedAiStorageKey, AI_FAB_POSITION_STORAGE } from '../../lib/ai/aiConfigStore';
import {
  AiChatMessage,
  AiChatThread,
  appendMessagePure,
  appendReplyIfThreadExistsPure,
  clearAllChatThreads,
  createNewThread,
  deleteThreadPure,
  generateChatId,
  loadChatThreads,
  saveChatThreads,
  truncateAfterLastUserPure,
} from '../../lib/ai/chatHistoryStore';
import {
  buildOfflineFallbackBriefing,
  sendMentorChatMessage,
} from '../../lib/ai/aiMentorClient';
import { useAiMentorStatus, useStudentContextSnapshot } from '../../hooks/useAiMentor';
import { MentorMarkdown } from './MentorMarkdown';

interface FloatingAIMentorProps {
  onOpenSettings: () => void;
  hidden?: boolean;
}

const FAB_SIZE = 54;
const EDGE_MARGIN = 14;
const DRAG_THRESHOLD_PX = 6;

interface FabPosition {
  x: number;
  y: number;
}

function clampPosition(pos: FabPosition): FabPosition {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - FAB_SIZE - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - FAB_SIZE - EDGE_MARGIN);
  return {
    x: Math.min(maxX, Math.max(EDGE_MARGIN, pos.x)),
    y: Math.min(maxY, Math.max(EDGE_MARGIN, pos.y)),
  };
}

function getDefaultFabPosition(): FabPosition {
  if (typeof window === 'undefined') return { x: 20, y: 20 };
  const bottomOffset = window.innerWidth < 768 ? 92 : 28;
  return clampPosition({
    x: window.innerWidth - FAB_SIZE - 20,
    y: window.innerHeight - FAB_SIZE - bottomOffset,
  });
}

function loadSavedFabPosition(): FabPosition {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return getDefaultFabPosition();
    }
    const raw = window.localStorage.getItem(getScopedAiStorageKey(AI_FAB_POSITION_STORAGE));
    if (!raw) return getDefaultFabPosition();
    const parsed = JSON.parse(raw);
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
      return clampPosition({ x: parsed.x, y: parsed.y });
    }
  } catch {
    // ignore
  }
  return getDefaultFabPosition();
}

export function FloatingAIMentor({ onOpenSettings, hidden = false }: FloatingAIMentorProps) {
  const snapshot = useStudentContextSnapshot();
  const aiStatus = useAiMentorStatus();

  const [isOpen, setIsOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Draggable floating icon coordinates
  const [fabPos, setFabPos] = useState<FabPosition>(() => loadSavedFabPosition());
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number | null;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  // Local-only multi-thread chat history
  const [threads, setThreads] = useState<AiChatThread[]>(() => loadChatThreads());
  const threadsRef = useRef<AiChatThread[]>(threads);
  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);
  const didMountThreadsRef = useRef(false);

  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => threads[0]?.id || createNewThread().id,
  );

  const [inputText, setInputText] = useState('');
  const [sendingThreadIds, setSendingThreadIds] = useState<Record<string, boolean>>({});
  const sendingThreadIdsRef = useRef<Record<string, boolean>>({});
  const [threadErrors, setThreadErrors] = useState<Record<string, string>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const openedFromFabRef = useRef(false);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const mobileDrawerRef = useRef<HTMLElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const restoreFocusOnCloseRef = useRef(true);
  const wasOpenRef = useRef(false);
  const wasMobileDrawerOpenRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const lastDraggedPosRef = useRef<FabPosition>(fabPos);

  useEffect(() => {
    if (!didMountThreadsRef.current) {
      didMountThreadsRef.current = true;
      return;
    }
    saveChatThreads(threads);
  }, [threads]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;
  const activeMessages = activeThread?.messages || [];
  const isActiveSending = Boolean(sendingThreadIds[activeThreadId]);
  const activeChatError = threadErrors[activeThreadId] || null;

  const closeAndOpenSettings = useCallback(() => {
    restoreFocusOnCloseRef.current = false;
    setIsOpen(false);
    setMobileSidebarOpen(false);
    onOpenSettings();
  }, [onOpenSettings]);

  // Re-clamp floating icon on viewport resize
  useEffect(() => {
    const onResize = () => {
      setFabPos((prev) => clampPosition(prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Abort any in-flight chat requests on unmount
  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      controllers.forEach((ctrl) => ctrl.abort());
      controllers.clear();
    };
  }, []);

  // Lock background page scroll and manage focus capture/restoration for the full-page modal
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      restoreFocusOnCloseRef.current = true;
      if (!openedFromFabRef.current && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      setTimeout(() => textareaRef.current?.focus(), 60);
    } else if (!isOpen && wasOpenRef.current) {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      const returnToFab = openedFromFabRef.current;
      openedFromFabRef.current = false;
      if (restoreFocusOnCloseRef.current) {
        if (returnToFab) {
          setTimeout(() => fabRef.current?.focus(), 0);
        } else if (target && target.isConnected) {
          setTimeout(() => target.focus(), 0);
        }
      }
      restoreFocusOnCloseRef.current = true;
    }
    wasOpenRef.current = isOpen;

    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Manage focus entry/restoration for mobile history drawer
  useEffect(() => {
    if (mobileSidebarOpen && !wasMobileDrawerOpenRef.current) {
      setTimeout(() => {
        const container = mobileDrawerRef.current;
        if (!container) return;
        const firstFocusable = container.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        firstFocusable?.focus();
      }, 20);
    } else if (!mobileSidebarOpen && wasMobileDrawerOpenRef.current && isOpen) {
      setTimeout(() => {
        if (mobileMenuButtonRef.current?.isConnected && mobileMenuButtonRef.current.offsetParent !== null) {
          mobileMenuButtonRef.current.focus();
        } else {
          textareaRef.current?.focus();
        }
      }, 0);
    }
    wasMobileDrawerOpenRef.current = mobileSidebarOpen;
  }, [mobileSidebarOpen, isOpen]);

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [inputText, isOpen]);

  // Scroll to bottom when messages update or chat opens
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen, activeMessages.length, isActiveSending]);

  // Close on Escape and trap Tab/Shift+Tab focus within active modal or mobile drawer
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileSidebarOpen) {
          setMobileSidebarOpen(false);
        } else {
          setIsOpen(false);
        }
        return;
      }

      if (e.key === 'Tab') {
        const container =
          mobileSidebarOpen && mobileDrawerRef.current ? mobileDrawerRef.current : dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.getClientRects().length > 0);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement as HTMLElement | null;

        if (!activeEl || !container.contains(activeEl)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (e.shiftKey && activeEl === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && activeEl === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, mobileSidebarOpen]);

  const runCompletionForThread = useCallback(
    async (
      threadId: string,
      turns: Array<{ role: 'user' | 'model'; content: string }>,
    ) => {
      if (sendingThreadIdsRef.current[threadId]) return;
      sendingThreadIdsRef.current[threadId] = true;
      const controller = new AbortController();
      abortControllersRef.current.get(threadId)?.abort();
      abortControllersRef.current.set(threadId, controller);
      setSendingThreadIds((prev) => ({ ...prev, [threadId]: true }));
      setThreadErrors((prev) => {
        if (!(threadId in prev)) return prev;
        const next = { ...prev };
        delete next[threadId];
        return next;
      });
      try {
        const result = await sendMentorChatMessage(snapshot, turns, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const aiMessage: AiChatMessage = {
          id: generateChatId('ai'),
          role: 'model',
          content: result.reply,
          createdAt: Date.now(),
          modelUsed: result.modelUsed,
        };
        setThreads((prev) => appendReplyIfThreadExistsPure(prev, threadId, aiMessage));
      } catch (err: any) {
        if (!controller.signal.aborted && err?.code !== 'ABORTED' && threadsRef.current.some((t) => t.id === threadId)) {
          const msg = err?.message || 'Could not reach Gemini right now. Please try again.';
          setThreadErrors((prev) => ({ ...prev, [threadId]: msg }));
        }
      } finally {
        if (abortControllersRef.current.get(threadId) === controller) {
          abortControllersRef.current.delete(threadId);
        }
        delete sendingThreadIdsRef.current[threadId];
        setSendingThreadIds((prev) => {
          if (!(threadId in prev)) return prev;
          const next = { ...prev };
          delete next[threadId];
          return next;
        });
      }
    },
    [snapshot],
  );

  const sendPrompt = useCallback(
    async (
      rawPrompt: string,
      targetThreadId?: string,
      baseMessagesOverride?: AiChatMessage[],
    ) => {
      const trimmed = rawPrompt.trim();
      const threadId = targetThreadId || activeThreadId;
      if (!trimmed || sendingThreadIdsRef.current[threadId]) return;

      setThreadErrors((prev) => {
        if (!(threadId in prev)) return prev;
        const next = { ...prev };
        delete next[threadId];
        return next;
      });
      setInputText('');

      if (!aiStatus.isActive) {
        const msg = aiStatus.hasKey
          ? 'AI Mentor is paused in Settings. Resume AI Mode in Settings to send messages.'
          : 'Add your Gemini API key in Settings to activate live AI Mentor chat.';
        setThreadErrors((prev) => ({ ...prev, [threadId]: msg }));
        return;
      }

      const userMessage: AiChatMessage = {
        id: generateChatId('user'),
        role: 'user',
        content: trimmed,
        createdAt: Date.now(),
      };

      const existingMessages =
        baseMessagesOverride ??
        threadsRef.current.find((t) => t.id === threadId)?.messages ??
        [];
      setThreads((prev) => appendMessagePure(prev, threadId, userMessage));
      setActiveThreadId(threadId);

      const turns = [
        ...existingMessages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: trimmed },
      ];
      await runCompletionForThread(threadId, turns);
    },
    [activeThreadId, aiStatus.hasKey, aiStatus.isActive, runCompletionForThread],
  );

  // Listen to global deep-link event from Dashboard / CoachAnalysisModal
  useEffect(() => {
    const handleOpenEvent = (evt: Event) => {
      const custom = evt as CustomEvent<{ prompt?: string; autoSend?: boolean }>;
      setIsOpen(true);
      setMobileSidebarOpen(false);
      const prompt = custom.detail?.prompt;
      if (prompt) {
        if (aiStatus.isActive && custom.detail?.autoSend !== false) {
          const fresh = createNewThread();
          setActiveThreadId(fresh.id);
          setTimeout(() => {
            if (!sendingThreadIdsRef.current[fresh.id]) {
              sendPrompt(prompt, fresh.id, []);
            } else {
              setInputText(prompt);
            }
          }, 80);
        } else {
          setInputText(prompt);
        }
      }
    };

    window.addEventListener('open-ai-mentor-chat', handleOpenEvent);
    return () => window.removeEventListener('open-ai-mentor-chat', handleOpenEvent);
  }, [aiStatus.isActive, sendPrompt]);

  // Pointer drag handlers for the floating launcher icon
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lastDraggedPosRef.current = fabPos;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: fabPos.x,
      originY: fabPos.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setIsDragging(true);
    }

    if (drag.moved) {
      const next = clampPosition({
        x: drag.originX + dx,
        y: drag.originY + dy,
      });
      lastDraggedPosRef.current = next;
      setFabPos(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (drag.pointerId !== e.pointerId) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const wasDragged = drag.moved;
    dragStateRef.current.pointerId = null;
    dragStateRef.current.moved = false;
    setIsDragging(false);

    if (wasDragged) {
      suppressNextClickRef.current = true;
      try {
        window.localStorage.setItem(getScopedAiStorageKey(AI_FAB_POSITION_STORAGE), JSON.stringify(lastDraggedPosRef.current));
      } catch {
        // ignore
      }
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (drag.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragStateRef.current.pointerId = null;
    dragStateRef.current.moved = false;
    setIsDragging(false);
  };

  const handleFabClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    openedFromFabRef.current = true;
    setIsOpen(true);
    setTimeout(() => textareaRef.current?.focus(), 120);
  };

  const handleNewThread = () => {
    const fresh = createNewThread();
    setActiveThreadId(fresh.id);
    setMobileSidebarOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const handleDeleteThread = (threadId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    abortControllersRef.current.get(threadId)?.abort();
    abortControllersRef.current.delete(threadId);
    const next = deleteThreadPure(threadsRef.current, threadId);
    setThreads(next);
    delete sendingThreadIdsRef.current[threadId];
    setSendingThreadIds((prev) => {
      if (!(threadId in prev)) return prev;
      const copy = { ...prev };
      delete copy[threadId];
      return copy;
    });
    setThreadErrors((prev) => {
      if (!(threadId in prev)) return prev;
      const copy = { ...prev };
      delete copy[threadId];
      return copy;
    });
    if (activeThreadId === threadId) {
      setActiveThreadId(next[0]?.id || createNewThread().id);
    }
  };

  const handleClearAllThreads = () => {
    abortControllersRef.current.forEach((ctrl) => ctrl.abort());
    abortControllersRef.current.clear();
    const next = clearAllChatThreads();
    setThreads(next);
    sendingThreadIdsRef.current = {};
    setSendingThreadIds({});
    setThreadErrors({});
    setActiveThreadId(createNewThread().id);
    setMobileSidebarOpen(false);
  };

  const handleCopyMessage = async (msg: AiChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId((curr) => (curr === msg.id ? null : curr)), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const handleRegenerateLast = () => {
    if (!activeThread || sendingThreadIdsRef.current[activeThread.id] || activeMessages.length === 0) return;
    if (!aiStatus.isActive) {
      const msg = aiStatus.hasKey
        ? 'AI Mentor is paused in Settings. Resume AI Mode in Settings to send messages.'
        : 'Add your Gemini API key in Settings to activate live AI Mentor chat.';
      setThreadErrors((prev) => ({ ...prev, [activeThread.id]: msg }));
      return;
    }
    const lastUserIdx = [...activeMessages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const truncatedMsgs = activeMessages.slice(0, lastUserIdx + 1);
    setThreads((prev) => truncateAfterLastUserPure(prev, activeThread.id));
    const turns = truncatedMsgs.map((m) => ({ role: m.role, content: m.content }));
    void runCompletionForThread(activeThread.id, turns);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(inputText);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt(inputText);
    }
  };

  const offlineSnapshotSummary = useMemo(
    () => buildOfflineFallbackBriefing(snapshot),
    [snapshot],
  );
  const rm = snapshot.raceMetrics;

  if (hidden || typeof document === 'undefined') return null;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleNewThread}
          className="flex-1 h-10 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          New Session
        </button>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close history drawer"
          className="md:hidden h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        <div className="px-2 py-1.5 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Conversations ({threads.length})
          </span>
          {threads.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllThreads}
              className="text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>

        {threads.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="w-5 h-5 text-slate-400 mx-auto mb-2" />
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Your coaching chats will appear here automatically.
            </p>
          </div>
        ) : (
          threads.map((thread) => {
            const isCurrent = thread.id === activeThreadId;
            return (
              <div
                key={thread.id}
                className={`group rounded-xl flex items-center justify-between gap-1 pr-1.5 transition-colors ${
                  isCurrent
                    ? 'bg-slate-200/80 dark:bg-slate-800/90 text-slate-950 dark:text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900/90'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveThreadId(thread.id);
                    setMobileSidebarOpen(false);
                  }}
                  aria-current={isCurrent ? 'page' : undefined}
                  className="flex-1 min-w-0 px-3 py-2.5 text-left rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60"
                >
                  <p className="text-xs font-medium truncate leading-snug">{thread.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {thread.messages.length} msgs · {new Date(thread.updatedAt).toLocaleDateString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={(e) => handleDeleteThread(thread.id, e)}
                  aria-label={`Delete conversation ${thread.title}`}
                  className="p-1.5 rounded-lg text-slate-400 opacity-70 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800/90 space-y-2.5">
        <button
          type="button"
          onClick={closeAndOpenSettings}
          className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-between transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <SettingsIcon className="w-3.5 h-3.5 text-slate-500" />
            Gemini API Key
          </span>
          <span className={aiStatus.isActive ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
            {aiStatus.isActive ? 'Active' : 'Setup'}
          </span>
        </button>
        <p className="text-[11px] text-slate-500 dark:text-slate-500 leading-relaxed">
          Chats stay in local history. AI requests send your messages and study context through our server to Google Gemini.
        </p>
      </div>
    </div>
  );

  return createPortal(
    <>
      {/* Draggable Floating AI Mentor Icon (hidden while full-page chat is open) */}
      {!isOpen && (
        <button
          id="floating-ai-mentor-btn"
          ref={fabRef}
          type="button"
          data-no-swipe="true"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onClick={handleFabClick}
          aria-label="Open AI Mentor (drag to reposition)"
          title="AI Mentor — Click to open full-page chat, drag to move anywhere"
          style={{
            transform: `translate3d(${fabPos.x}px, ${fabPos.y}px, 0)`,
            touchAction: 'none',
          }}
          className={`fixed top-0 left-0 z-[9980] w-[54px] h-[54px] rounded-2xl flex flex-col items-center justify-center border shadow-lg select-none transition-shadow bg-slate-950 dark:bg-slate-900 text-cyan-400 border-slate-800 dark:border-cyan-500/35 hover:border-cyan-400/70 ${
            isDragging
              ? 'cursor-grabbing scale-105 shadow-2xl ring-2 ring-cyan-500/40'
              : 'cursor-grab hover:shadow-xl'
          }`}
        >
          <BrainCircuit className="w-5 h-5" />
          <GripHorizontal className="w-3.5 h-2.5 opacity-50 mt-0.5" />
        </button>
      )}

      {/* Full-Page AI Mentor Workspace */}
      {isOpen && (
        <div
          ref={dialogRef}
          data-no-swipe="true"
          role="dialog"
          aria-modal="true"
          aria-label="AI Mentor Full-Page Workspace"
          className="fixed inset-0 z-[9985] flex w-screen h-[100dvh] bg-white dark:bg-black text-slate-900 dark:text-slate-100 overflow-hidden"
        >
          {/* Desktop Left History Sidebar */}
          <aside className="hidden md:flex w-[272px] shrink-0 flex-col bg-slate-50/90 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800/90">
            {renderSidebarContent()}
          </aside>

          {/* Mobile History Drawer */}
          {mobileSidebarOpen && (
            <div className="fixed inset-0 z-30 md:hidden flex">
              <div
                aria-hidden="true"
                onClick={() => setMobileSidebarOpen(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              />
              <aside
                ref={mobileDrawerRef}
                role="dialog"
                aria-modal="true"
                aria-label="Chat history drawer"
                className="relative z-10 w-[280px] max-w-[85vw] h-full bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col"
              >
                {renderSidebarContent()}
              </aside>
            </div>
          )}

          {/* Main Full-Page Chat Column */}
          <div className="flex-1 flex flex-col min-w-0 h-full bg-white dark:bg-black">
            {/* Clean Single-Row Top Bar */}
            <header className="h-14 px-4 md:px-6 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4 shrink-0 bg-white/95 dark:bg-black/95">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>

                <button
                  ref={mobileMenuButtonRef}
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="Open chat history"
                  className="md:hidden h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Menu className="w-4 h-4" />
                </button>

                <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-800 shrink-0" />

                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <BrainCircuit className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                      AI Mentor
                    </h1>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <span className={aiStatus.isActive ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                        {aiStatus.isActive ? 'Gemini Connected' : 'Setup Needed'}
                      </span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>Private Local History</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleNewThread}
                  className="md:hidden h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close AI Mentor"
                  className="h-9 w-9 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Quiet Unboxed Live Telemetry Bar */}
            <div className="px-4 md:px-6 py-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/70 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums overflow-x-auto shrink-0">
              <div className="flex items-center gap-2.5 whitespace-nowrap">
                <span className="text-slate-700 dark:text-slate-300 font-medium">{rm.daysRemaining}d left</span>
                <span aria-hidden="true">·</span>
                <span>Pace {rm.avgDailyHours7d}h / {rm.requiredDailyHours}h</span>
                <span aria-hidden="true">·</span>
                <span>Syllabus {snapshot.syllabusSummary.overallCompletionPct}%</span>
                <span aria-hidden="true">·</span>
                <span>{snapshot.tasksSummary.pendingToday.length} pending today</span>
                <span aria-hidden="true">·</span>
                <span>{snapshot.backlogSummary.backlogTasksPending} backlog</span>
              </div>
              <button
                type="button"
                onClick={closeAndOpenSettings}
                className="font-sans text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                API Settings
              </button>
            </div>

            {/* Spacious Centered Conversation Canvas */}
            <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              <div className="max-w-3xl mx-auto px-4 md:px-8 py-6 md:py-10 space-y-6">
                {!aiStatus.isActive && activeMessages.length === 0 ? (
                  <div className="space-y-6 pt-4">
                    <div className="space-y-2">
                      <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                        {aiStatus.hasKey ? 'AI Mentor is currently paused' : 'Connect your Gemini API key'}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                        Add your own Gemini API key in Settings to unlock full-page David Goggins performance coaching, live telemetry analysis across all 80+ metrics, and interactive JEE syllabus Q&amp;A.
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={closeAndOpenSettings}
                          className="h-10 px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <KeyRound className="w-4 h-4" />
                          Open Settings
                        </button>
                      </div>
                    </div>

                    <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Offline Mentor Snapshot
                      </p>
                      <p className="text-base font-semibold text-slate-900 dark:text-white">
                        {offlineSnapshotSummary.headline}
                      </p>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {offlineSnapshotSummary.racePosition}
                      </p>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {offlineSnapshotSummary.priorityDiagnosis}
                      </p>
                    </div>
                  </div>
                ) : activeMessages.length === 0 ? (
                  <div className="space-y-8 pt-6 md:pt-12">
                    <div className="space-y-2.5">
                      <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                        Own the mirror. Ask anything.
                      </h2>
                      <p className="text-sm md:text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                        Connected live to your XP, study history, 80+ offline cognitive telemetry signals, syllabus mastery, pending tasks, and Tracker 360 backlog. Ask for an honest audit of your race position or drill into any JEE topic.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Suggested from your live performance
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            sendPrompt(
                              'Give me my complete daily briefing: where I stand in my exam race, my #1 mistake right now, and a concrete step-by-step battle plan for today.',
                            )
                          }
                          className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 hover:border-slate-400 dark:hover:border-slate-600 text-sm text-slate-800 dark:text-slate-200 leading-snug transition-colors cursor-pointer sm:col-span-2"
                        >
                          <span className="font-semibold text-slate-950 dark:text-white block mb-1">
                            Full Daily Performance Briefing
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Analyze my race position, call out my #1 bottleneck, and build today&apos;s execution plan.
                          </span>
                        </button>

                        {snapshot.quickPrompts.map((prompt, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => sendPrompt(prompt)}
                            className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-400 dark:hover:border-slate-600 text-xs md:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed transition-colors cursor-pointer"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {activeMessages.map((msg, idx) => {
                      const isUser = msg.role === 'user';
                      const isLastModel = !isUser && idx === activeMessages.length - 1;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          {isUser ? (
                            <div className="max-w-[85%] md:max-w-[75%] rounded-2xl px-4 py-3 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-sm leading-relaxed">
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            </div>
                          ) : (
                            <div className="w-full flex items-start gap-3.5">
                              <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                                <BrainCircuit className="w-4 h-4" />
                              </div>
                              <div className="flex-1 min-w-0 pt-0.5">
                                <MentorMarkdown content={msg.content} />
                              </div>
                            </div>
                          )}

                          <div
                            className={`flex items-center gap-3 mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums ${
                              isUser ? 'px-1' : 'pl-11'
                            }`}
                          >
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {!isUser && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="hover:text-slate-700 dark:hover:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-500" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      Copy
                                    </>
                                  )}
                                </button>
                                {isLastModel && !isActiveSending && (
                                  <button
                                    type="button"
                                    onClick={handleRegenerateLast}
                                    className="hover:text-slate-700 dark:hover:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    Retry
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {isActiveSending && (
                  <div className="flex items-center gap-3 pl-0.5 py-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                    </div>
                    <span>Analyzing your live telemetry and preparing response...</span>
                  </div>
                )}

                {activeChatError && (
                  <div className="p-4 rounded-2xl bg-rose-500/5 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <p className="leading-relaxed">{activeChatError}</p>
                        {!aiStatus.isActive && (
                          <button
                            type="button"
                            onClick={closeAndOpenSettings}
                            className="font-semibold underline cursor-pointer"
                          >
                            Go to Settings
                          </button>
                        )}
                      </div>
                    </div>
                    {aiStatus.isActive &&
                      !isActiveSending &&
                      activeMessages.some((m) => m.role === 'user') && (
                        <button
                          type="button"
                          onClick={handleRegenerateLast}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </main>

            {/* Clean Pinned Full-Width Composer */}
            <div className="px-4 md:px-8 py-3.5 md:py-4 border-t border-slate-200 dark:border-slate-800/90 bg-white dark:bg-black shrink-0">
              <form
                onSubmit={handleFormSubmit}
                className="max-w-3xl mx-auto flex items-end gap-2.5 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950 focus-within:border-slate-400 dark:focus-within:border-slate-600 transition-colors"
              >
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={
                    aiStatus.isActive
                      ? 'Ask about your performance, plan, or any JEE syllabus question...'
                      : 'Connect your Gemini API key in Settings to start chatting...'
                  }
                  disabled={isActiveSending}
                  className="flex-1 resize-none max-h-40 bg-transparent px-2.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isActiveSending || !inputText.trim()}
                  aria-label="Send message"
                  className="h-9 w-9 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-30 text-white dark:text-slate-950 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  {isActiveSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUp className="w-4 h-4" />
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
