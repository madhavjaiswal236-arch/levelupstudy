import { getActiveStorageNamespace } from '@/lib/utils';

export const AI_CHAT_THREADS_STORAGE = 'levelup_ai_chat_threads_v1';

export function getScopedChatThreadsKey(uid?: string | null): string {
  const ns = uid && /^[A-Za-z0-9_-]{3,128}$/.test(uid) ? uid : getActiveStorageNamespace();
  return ns && ns !== 'guest' ? `${AI_CHAT_THREADS_STORAGE}_${ns}` : AI_CHAT_THREADS_STORAGE;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  createdAt: number;
  modelUsed?: string;
}

export interface AiChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: AiChatMessage[];
}

const MAX_THREADS = 35;
const MAX_MESSAGES_PER_THREAD = 100;

export function generateChatId(prefix = 'msg'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function deriveThreadTitle(firstPrompt: string): string {
  const cleaned = firstPrompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Mentor Session';
  return cleaned.length > 44 ? `${cleaned.slice(0, 44).trim()}…` : cleaned;
}

function isValidChatMessage(m: any): m is AiChatMessage {
  return Boolean(
    m &&
      typeof m === 'object' &&
      typeof m.id === 'string' &&
      (m.role === 'user' || m.role === 'model') &&
      typeof m.content === 'string' &&
      m.content.trim().length > 0 &&
      typeof m.createdAt === 'number' &&
      Number.isFinite(m.createdAt),
  );
}

const MAX_THREAD_JSON_BYTES = 460 * 1024;

export function loadChatThreads(uid?: string | null): AiChatThread[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const scopedKey = getScopedChatThreadsKey(uid);
    const raw = window.localStorage.getItem(scopedKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t: any) =>
          t &&
          typeof t.id === 'string' &&
          typeof t.title === 'string' &&
          Array.isArray(t.messages),
      )
      .map((t: any) => ({
        ...t,
        messages: t.messages.filter(isValidChatMessage).slice(-MAX_MESSAGES_PER_THREAD),
      }))
      .sort((a: AiChatThread, b: AiChatThread) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_THREADS);
  } catch {
    return [];
  }
}

export function saveChatThreads(threads: AiChatThread[], uid?: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const scopedKey = getScopedChatThreadsKey(uid);
    const validThreads = threads.map((t) => ({
      ...t,
      messages: t.messages.filter(isValidChatMessage),
    }));
    const bounded = pruneThreadsToByteCap(validThreads);
    window.localStorage.setItem(scopedKey, JSON.stringify(bounded));
  } catch {
    // If localStorage is tight, prune oldest threads and retry once
    try {
      const scopedKey = getScopedChatThreadsKey(uid);
      const pruned = threads.slice(0, 10).map((t) => ({
        ...t,
        messages: t.messages.filter(isValidChatMessage).slice(-40),
      }));
      window.localStorage.setItem(scopedKey, JSON.stringify(pruned));
    } catch {
      // ignore
    }
  }
}

export function createNewThread(initialTitle = 'New Mentor Session'): AiChatThread {
  const now = Date.now();
  return {
    id: generateChatId('thread'),
    title: initialTitle,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function pruneThreadsToByteCap(threads: AiChatThread[]): AiChatThread[] {
  let bounded = threads
    .slice(0, MAX_THREADS)
    .map((t) => ({
      ...t,
      messages: t.messages.slice(-MAX_MESSAGES_PER_THREAD),
    }));
  let serialized = JSON.stringify(bounded);
  while (new TextEncoder().encode(serialized).length > MAX_THREAD_JSON_BYTES && bounded.length > 0) {
    const largestIdx = bounded.reduce(
      (best, t, idx) => (t.messages.length > bounded[best].messages.length ? idx : best),
      0,
    );
    if (bounded[largestIdx].messages.length > 10) {
      bounded = bounded.map((t, idx) =>
        idx === largestIdx
          ? { ...t, messages: t.messages.slice(-Math.max(10, t.messages.length - 10)) }
          : t,
      );
    } else if (bounded.length > 1) {
      bounded = bounded.slice(0, -1);
    } else if (bounded[0].messages.length > 1) {
      bounded = [{ ...bounded[0], messages: bounded[0].messages.slice(1) }];
    } else {
      return [];
    }
    serialized = JSON.stringify(bounded);
  }
  return bounded;
}

export function appendMessagePure(
  threads: AiChatThread[],
  threadId: string,
  message: AiChatMessage,
): AiChatThread[] {
  const now = Date.now();
  const exists = threads.some((t) => t.id === threadId);
  const base = exists
    ? threads
    : [
        {
          id: threadId,
          title: message.role === 'user' ? deriveThreadTitle(message.content) : 'Mentor Session',
          createdAt: now,
          updatedAt: now,
          messages: [],
        },
        ...threads,
      ];

  const updated = base.map((t) => {
    if (t.id !== threadId) return t;
    const isFirstUserMsg = t.messages.length === 0 && message.role === 'user';
    return {
      ...t,
      title: isFirstUserMsg ? deriveThreadTitle(message.content) : t.title,
      updatedAt: now,
      messages: [...t.messages, message].slice(-MAX_MESSAGES_PER_THREAD),
    };
  });

  updated.sort((a, b) => b.updatedAt - a.updatedAt);
  return pruneThreadsToByteCap(updated);
}

export function appendMessageToThread(
  threads: AiChatThread[],
  threadId: string,
  message: AiChatMessage,
): AiChatThread[] {
  const updated = appendMessagePure(threads, threadId, message);
  saveChatThreads(updated);
  return updated;
}

export function deleteThreadPure(threads: AiChatThread[], threadId: string): AiChatThread[] {
  return threads.filter((t) => t.id !== threadId);
}

export function appendReplyIfThreadExistsPure(
  threads: AiChatThread[],
  threadId: string,
  message: AiChatMessage,
): AiChatThread[] {
  if (!threads.some((t) => t.id === threadId)) {
    return threads;
  }
  return appendMessagePure(threads, threadId, message);
}

export function truncateAfterLastUserPure(
  threads: AiChatThread[],
  threadId: string,
): AiChatThread[] {
  const now = Date.now();
  return threads.map((t) => {
    if (t.id !== threadId) return t;
    const lastUserIdx = [...t.messages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return t;
    return {
      ...t,
      updatedAt: now,
      messages: t.messages.slice(0, lastUserIdx + 1),
    };
  });
}

export function deleteChatThread(threads: AiChatThread[], threadId: string): AiChatThread[] {
  const next = deleteThreadPure(threads, threadId);
  saveChatThreads(next);
  return next;
}

export function clearAllChatThreads(uid?: string | null): AiChatThread[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(getScopedChatThreadsKey(uid));
      if (!uid) {
        window.localStorage.removeItem(AI_CHAT_THREADS_STORAGE);
      }
    }
  } catch {
    // ignore
  }
  return [];
}
