import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BrainCircuit,
  Check,
  Copy,
  History,
  KeyRound,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Send,
  Settings as SettingsIcon,
  Trash2,
  X,
  AlertTriangle,
  GripHorizontal,
} from 'lucide-react';
import {
  AI_FAB_POSITION_STORAGE,
} from '../../lib/ai/aiConfigStore';
import {
  AiChatMessage,
  AiChatThread,
  appendMessageToThread,
  clearAllChatThreads,
  createNewThread,
  deleteChatThread,
  generateChatId,
  loadChatThreads,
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

const FAB_SIZE = 56;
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
    const raw = window.localStorage.getItem(AI_FAB_POSITION_STORAGE);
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
  const [isExpanded, setIsExpanded] = useState(false);
  const [showThreads, setShowThreads] = useState(false);

  // Draggable FAB coordinates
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
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const existing = loadChatThreads();
    return existing[0]?.id || createNewThread().id;
  });

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;
  const activeMessages = activeThread?.messages || [];

  // Re-clamp FAB on viewport resize
  useEffect(() => {
    const onResize = () => {
      setFabPos((prev) => clampPosition(prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Scroll to bottom when messages update or chat opens
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen, activeMessages.length, isSending]);

  // Close with Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const sendPrompt = useCallback(
    async (rawPrompt: string, targetThreadId?: string) => {
      const trimmed = rawPrompt.trim();
      if (!trimmed || isSending) return;

      const threadId = targetThreadId || activeThreadId;
      setChatError(null);
      setInputText('');

      if (!aiStatus.isActive) {
        setChatError(
          aiStatus.hasKey
            ? 'AI Mentor is paused in Settings. Resume AI Mode in Settings to send messages.'
            : 'Add your Gemini API key in Settings to activate live AI Mentor chat.',
        );
        return;
      }

      const userMessage: AiChatMessage = {
        id: generateChatId('user'),
        role: 'user',
        content: trimmed,
        createdAt: Date.now(),
      };

      const existingMessages =
        threads.find((t) => t.id === threadId)?.messages || [];
      const updatedThreads = appendMessageToThread(threads, threadId, userMessage);
      setThreads(updatedThreads);
      setActiveThreadId(threadId);
      setIsSending(true);

      try {
        const turns = [
          ...existingMessages.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user' as const, content: trimmed },
        ];
        const result = await sendMentorChatMessage(snapshot, turns);
        const aiMessage: AiChatMessage = {
          id: generateChatId('ai'),
          role: 'model',
          content: result.reply,
          createdAt: Date.now(),
          modelUsed: result.modelUsed,
        };
        setThreads((prev) => appendMessageToThread(prev, threadId, aiMessage));
      } catch (err: any) {
        setChatError(err?.message || 'Could not reach Gemini right now. Please try again.');
      } finally {
        setIsSending(false);
      }
    },
    [activeThreadId, aiStatus.hasKey, aiStatus.isActive, isSending, snapshot, threads],
  );

  // Listen to global deep-link event ("Ask Mentor" button on Dashboard / CoachAnalysisModal)
  useEffect(() => {
    const handleOpenEvent = (evt: Event) => {
      const custom = evt as CustomEvent<{ prompt?: string; autoSend?: boolean }>;
      setIsOpen(true);
      setShowThreads(false);
      const prompt = custom.detail?.prompt;
      if (prompt) {
        if (aiStatus.isActive && custom.detail?.autoSend !== false) {
          const fresh = createNewThread();
          setActiveThreadId(fresh.id);
          // Slight defer so state settles cleanly
          setTimeout(() => {
            sendPrompt(prompt, fresh.id);
          }, 80);
        } else {
          setInputText(prompt);
        }
      }
    };

    window.addEventListener('open-ai-mentor-chat', handleOpenEvent);
    return () => window.removeEventListener('open-ai-mentor-chat', handleOpenEvent);
  }, [aiStatus.isActive, sendPrompt]);

  // Pointer drag handlers for the floating button
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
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
      try {
        window.localStorage.setItem(AI_FAB_POSITION_STORAGE, JSON.stringify(fabPos));
      } catch {
        // ignore
      }
    } else {
      setIsOpen((prev) => !prev);
      setTimeout(() => textareaRef.current?.focus(), 120);
    }
  };

  const handleNewThread = () => {
    const fresh = createNewThread();
    setActiveThreadId(fresh.id);
    setShowThreads(false);
    setChatError(null);
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const handleDeleteThread = (threadId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = deleteChatThread(threads, threadId);
    setThreads(next);
    if (activeThreadId === threadId) {
      setActiveThreadId(next[0]?.id || createNewThread().id);
    }
  };

  const handleClearAllThreads = () => {
    const next = clearAllChatThreads();
    setThreads(next);
    setActiveThreadId(createNewThread().id);
    setShowThreads(false);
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
    if (isSending || !activeThread || activeMessages.length === 0) return;
    const lastUserIdx = [...activeMessages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const lastUserPrompt = activeMessages[lastUserIdx].content;
    sendPrompt(lastUserPrompt, activeThread.id);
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

  if (hidden || typeof document === 'undefined') return null;

  const offlineSnapshotSummary = buildOfflineFallbackBriefing(snapshot);
  const rm = snapshot.raceMetrics;

  return createPortal(
    <>
      {/* Draggable Floating AI Mentor Launcher */}
      <button
        type="button"
        data-no-swipe="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label={isOpen ? 'Close AI Mentor chat' : 'Open AI Mentor chat (drag to reposition)'}
        title="AI Mentor — Click to chat, drag to move anywhere"
        style={{
          transform: `translate3d(${fabPos.x}px, ${fabPos.y}px, 0)`,
          touchAction: 'none',
        }}
        className={`fixed top-0 left-0 z-[9980] w-14 h-14 rounded-2xl flex flex-col items-center justify-center border shadow-lg select-none transition-shadow ${
          isDragging
            ? 'cursor-grabbing scale-105 shadow-2xl ring-2 ring-cyan-500/50'
            : 'cursor-grab hover:shadow-xl'
        } ${
          isOpen
            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-700 dark:border-slate-300'
            : 'bg-slate-950 dark:bg-slate-900 text-cyan-400 border-cyan-500/40 hover:border-cyan-400'
        }`}
      >
        {isOpen ? (
          <X className="w-6 h-6" />
        ) : (
          <>
            <BrainCircuit className="w-6 h-6" />
            <GripHorizontal className="w-3.5 h-2.5 opacity-55 mt-0.5" />
          </>
        )}
      </button>

      {/* AI Mentor Chat Workspace */}
      {isOpen && (
        <div
          data-no-swipe="true"
          className={`fixed z-[9985] flex flex-col overflow-hidden bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl transition-all duration-200 ${
            isExpanded
              ? 'inset-3 md:inset-auto md:right-6 md:bottom-24 md:w-[680px] md:h-[min(86dvh,780px)] rounded-2xl'
              : 'inset-x-2.5 bottom-20 top-12 md:inset-auto md:right-6 md:bottom-24 md:w-[440px] md:h-[min(80dvh,680px)] rounded-2xl'
          }`}
        >
          {/* Top Bar */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-600/10 border border-cyan-500/30 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                <BrainCircuit className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                  AI Mentor
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  <span className={aiStatus.isActive ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                    {aiStatus.isActive ? 'Gemini Connected' : 'Setup Needed'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Local Private History</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowThreads((s) => !s)}
                title="Chat history"
                className={`p-2 rounded-lg text-xs transition-colors cursor-pointer ${
                  showThreads
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <History className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNewThread}
                title="New chat"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((e) => !e)}
                title={isExpanded ? 'Compact size' : 'Expand workspace'}
                className="hidden md:flex p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close AI Mentor"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Connected Telemetry Strip */}
          <div className="px-4 py-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-950 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums overflow-x-auto shrink-0">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span>{rm.daysRemaining}d left</span>
              <span aria-hidden="true">·</span>
              <span>
                Pace {rm.avgDailyHours7d}h/{rm.requiredDailyHours}h
              </span>
              <span aria-hidden="true">·</span>
              <span>Syllabus {snapshot.syllabusSummary.overallCompletionPct}%</span>
              <span aria-hidden="true">·</span>
              <span>{snapshot.tasksSummary.pendingToday.length} pending</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenSettings();
              }}
              className="text-cyan-600 dark:text-cyan-400 hover:underline font-sans font-medium whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
            >
              <SettingsIcon className="w-3 h-3" />
              Key
            </button>
          </div>

          {/* Main Body: Threads Drawer OR Active Conversation */}
          <div className="flex-1 min-h-0 flex relative overflow-hidden">
            {showThreads ? (
              <div className="flex-1 flex flex-col p-4 overflow-y-auto bg-slate-50/50 dark:bg-slate-950">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Local Chat History ({threads.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Stored privately on this device only.
                    </p>
                  </div>
                  {threads.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllThreads}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {threads.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
                    <History className="w-8 h-8 text-slate-400 mb-2" />
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      No saved conversations yet
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Start chatting about your performance, tasks, or syllabus doubts and threads will appear here.
                    </p>
                    <button
                      type="button"
                      onClick={handleNewThread}
                      className="mt-4 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Start New Session
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {threads.map((thread) => {
                      const isCurrent = thread.id === activeThreadId;
                      return (
                        <div
                          key={thread.id}
                          onClick={() => {
                            setActiveThreadId(thread.id);
                            setShowThreads(false);
                            setChatError(null);
                          }}
                          className={`group p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                            isCurrent
                              ? 'bg-cyan-500/10 border-cyan-500/40 text-slate-900 dark:text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{thread.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {thread.messages.length} msgs · {new Date(thread.updatedAt).toLocaleDateString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteThread(thread.id, e)}
                            aria-label="Delete thread"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Scrollable Messages Area */}
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                  {!aiStatus.isActive && activeMessages.length === 0 ? (
                    <div className="space-y-4 py-2">
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-start gap-2.5">
                          <KeyRound className="w-5 h-5 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              {aiStatus.hasKey ? 'AI Mentor is Paused' : 'Connect Your Gemini API Key'}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                              Enter your own Gemini API key in Settings to unlock live David Goggins performance coaching, full telemetry diagnostics, and interactive JEE syllabus Q&amp;A.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsOpen(false);
                            onOpenSettings();
                          }}
                          className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          Open Settings to Connect Key
                        </button>
                      </div>

                      {/* Offline Mentor Snapshot Always Available */}
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Offline Mentor Snapshot (Live Fallback)
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {offlineSnapshotSummary.headline}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {offlineSnapshotSummary.racePosition}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {offlineSnapshotSummary.priorityDiagnosis}
                        </p>
                      </div>
                    </div>
                  ) : activeMessages.length === 0 ? (
                    <div className="space-y-4 py-2">
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Own the Mirror. Ask Anything.
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          I have live visibility into your XP, study history, 80+ offline telemetry signals, syllabus completion, pending &amp; completed tasks, and Tracker 360 roadmap. Ask about your performance or any JEE concept.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Suggested based on your live data
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {snapshot.quickPrompts.map((prompt, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => sendPrompt(prompt)}
                              className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 hover:border-cyan-500/60 hover:bg-cyan-500/5 text-xs text-slate-800 dark:text-slate-200 leading-snug transition-colors cursor-pointer"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    activeMessages.map((msg, idx) => {
                      const isUser = msg.role === 'user';
                      const isLastModel = !isUser && idx === activeMessages.length - 1;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 ${
                              isUser
                                ? 'bg-slate-900 dark:bg-cyan-600 text-white text-[13px] leading-relaxed'
                                : 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full'
                            }`}
                          >
                            {isUser ? (
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            ) : (
                              <MentorMarkdown content={msg.content} />
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-slate-400 tabular-nums">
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
                                  className="hover:text-slate-700 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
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
                                {isLastModel && !isSending && (
                                  <button
                                    type="button"
                                    onClick={handleRegenerateLast}
                                    className="hover:text-slate-700 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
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
                    })
                  )}

                  {isSending && (
                    <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <Loader2 className="w-4 h-4 animate-spin text-cyan-500 shrink-0" />
                      <span>Analyzing your live telemetry and crafting response...</span>
                    </div>
                  )}

                  {chatError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="leading-relaxed">{chatError}</p>
                        {!aiStatus.isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsOpen(false);
                              onOpenSettings();
                            }}
                            className="font-semibold underline cursor-pointer"
                          >
                            Go to Settings
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={handleFormSubmit}
                  className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0"
                >
                  <div className="flex items-end gap-2">
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder={
                        aiStatus.isActive
                          ? 'Ask about your stats, plan, or any syllabus doubt...'
                          : 'Connect your Gemini API key in Settings to chat...'
                      }
                      disabled={isSending}
                      className="flex-1 resize-none max-h-28 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-500 transition-colors"
                    />
                    <button
                      type="submit"
                      disabled={isSending || !inputText.trim()}
                      aria-label="Send message"
                      className="h-10 w-10 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      {isSending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
