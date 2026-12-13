import { describe, it, expect, beforeEach } from 'vitest';
import {
  isSensitiveStorageKey,
  stripSensitiveStorageKeys,
} from '../sync/backupSchema';
import { buildStudentContextSnapshot } from './studentContextBuilder';
import {
  buildOfflineFallbackBriefing,
  fetchDailyAiMentorBriefing,
} from './aiMentorClient';
import {
  AI_CHAT_THREADS_STORAGE,
  appendMessageToThread,
  clearAllChatThreads,
  createNewThread,
  deleteChatThread,
  deriveThreadTitle,
  loadChatThreads,
} from './chatHistoryStore';
import {
  GEMINI_KEY_STORAGE,
  AI_CONFIG_STORAGE,
  AI_BRIEFING_CACHE_STORAGE,
  AI_FAB_POSITION_STORAGE,
  maskApiKey,
} from './aiConfigStore';
import {
  sanitizeApiKey,
  extractApiKey,
  classifyGeminiError,
  shouldTryNextModel,
  isDefinitiveInvalidApiKeyError,
  isTimeoutError,
  buildFastThinkingConfig,
} from '../server/aiMentorServer';

// Lightweight in-memory localStorage mock for Node Vitest environment
function installLocalStorageMock() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    get length() {
      return store.size;
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
  };
  (globalThis as any).window = {
    localStorage: mockStorage,
    dispatchEvent: () => true,
  };
  return mockStorage;
}

describe('AI Mentor privacy & sensitive storage isolation', () => {
  it('excludes Gemini API key, AI config, chat threads, and FAB position from cloud sync & JSON backups', () => {
    expect(isSensitiveStorageKey(GEMINI_KEY_STORAGE)).toBe(true);
    expect(isSensitiveStorageKey(AI_CONFIG_STORAGE)).toBe(true);
    expect(isSensitiveStorageKey(AI_CHAT_THREADS_STORAGE)).toBe(true);
    expect(isSensitiveStorageKey(AI_BRIEFING_CACHE_STORAGE)).toBe(true);
    expect(isSensitiveStorageKey(AI_FAB_POSITION_STORAGE)).toBe(true);
    expect(isSensitiveStorageKey('custom_user_api_key')).toBe(true);

    const stripped = stripSensitiveStorageKeys({
      [GEMINI_KEY_STORAGE]: 'AIzaSySecretKeyValue1234567890',
      [AI_CHAT_THREADS_STORAGE]: '[{"id":"t1"}]',
      [AI_CONFIG_STORAGE]: '{"enabled":true}',
      levelup_xp_v2: '15000',
    });

    expect(stripped[GEMINI_KEY_STORAGE]).toBeUndefined();
    expect(stripped[AI_CHAT_THREADS_STORAGE]).toBeUndefined();
    expect(stripped[AI_CONFIG_STORAGE]).toBeUndefined();
    expect(stripped.levelup_xp_v2).toBe('15000');
  });

  it('masks saved API keys safely for UI display', () => {
    expect(maskApiKey('AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ1234')).toBe('AIzaSy••••••••1234');
    expect(maskApiKey('short')).toBe('••••••••');
    expect(maskApiKey('')).toBe('');
  });
});

describe('Server API key sanitization and Gemini error classification', () => {
  it('accepts valid Gemini keys (including quoted or zero-width-space paste) and rejects malformed or injected values', () => {
    const validKey = 'AIzaSyA1B2C3D4E5F6G7H8I9J0_KLMN-OPQR';
    expect(sanitizeApiKey(validKey)).toBe(validKey);
    expect(sanitizeApiKey(`  "${validKey}"  `)).toBe(validKey);
    expect(sanitizeApiKey(`\u200B${validKey}\uFEFF\u00A0`)).toBe(validKey);
    expect(sanitizeApiKey('short')).toBe('');
    expect(sanitizeApiKey('AIzaSyInvalid\nHeaderInjection123456')).toBe('');
    expect(sanitizeApiKey('AIzaSyInvalid Space 12345678901234')).toBe('');
    expect(sanitizeApiKey(null)).toBe('');
  });

  it('extracts API key from POST body when custom headers are stripped, or falls back to header', () => {
    const validKey = 'AIzaSyA1B2C3D4E5F6G7H8I9J0_KLMN-OPQR';
    expect(extractApiKey(validKey, undefined)).toBe(validKey);
    expect(extractApiKey(undefined, validKey)).toBe(validKey);
    expect(extractApiKey('', [validKey])).toBe(validKey);
    expect(extractApiKey('short', 'also-short')).toBe('');
  });

  it('distinguishes definitive invalid API keys from model-level access/unavailability errors', () => {
    expect(isDefinitiveInvalidApiKeyError({ message: 'API_KEY_INVALID: API key not valid' })).toBe(true);
    expect(isDefinitiveInvalidApiKeyError({ status: 403, message: 'PERMISSION_DENIED for model gemini-4-neon' })).toBe(false);

    expect(shouldTryNextModel({ message: 'API_KEY_INVALID' })).toBe(false);
    expect(shouldTryNextModel({ status: 404, message: 'models/gemini-4-neon is not found' })).toBe(true);
    expect(shouldTryNextModel({ status: 403, message: 'PERMISSION_DENIED: model does not have access' })).toBe(true);
    expect(shouldTryNextModel({ status: 429, message: 'Quota exceeded for metric free_tier_requests, limit: 0' })).toBe(true);
    expect(shouldTryNextModel({ name: 'TimeoutError', message: 'The operation was aborted due to timeout' })).toBe(true);
    expect(shouldTryNextModel({ status: 503, message: 'The model is overloaded' })).toBe(true);
  });

  it('builds low-latency thinkingConfig safely per model family without invalid cross-family fields', () => {
    expect(buildFastThinkingConfig('gemini-4-hydrogen', 'standard')).toEqual({ thinkingLevel: 'LOW' });
    expect(buildFastThinkingConfig('gemini-3.5-flash-lite', 'ping')).toEqual({ thinkingLevel: 'MINIMAL' });
    expect(buildFastThinkingConfig('gemini-2.5-flash', 'ping')).toEqual({ thinkingBudget: 0 });
    expect(buildFastThinkingConfig('gemini-2.5-flash', 'standard')).toEqual({ thinkingBudget: 256 });
    expect(buildFastThinkingConfig('gemini-2.5-pro', 'standard')).toBeUndefined();
  });

  it('classifies invalid key, timeout, permission, quota, and unavailable model errors accurately and redacts keys from details', () => {
    const fakeKey = 'AIzaSySecretLeakTest1234567890ABCDE';
    const invalidErr = classifyGeminiError({ message: `API_KEY_INVALID for key ${fakeKey}` }, fakeKey);
    expect(invalidErr.status).toBe(401);
    expect(invalidErr.code).toBe('INVALID_API_KEY');
    expect(invalidErr.details).not.toContain(fakeKey);
    expect(invalidErr.details).toContain('[REDACTED]');

    const timeoutErr = classifyGeminiError({ name: 'TimeoutError', message: 'The operation timed out' });
    expect(isTimeoutError({ name: 'TimeoutError' })).toBe(true);
    expect(timeoutErr.status).toBe(504);
    expect(timeoutErr.code).toBe('TIMEOUT');

    expect(classifyGeminiError({ status: 403, message: 'PERMISSION_DENIED' }).status).toBe(403);
    expect(classifyGeminiError({ message: 'RESOURCE_EXHAUSTED: quota limit' }).status).toBe(429);
    expect(classifyGeminiError({ status: 404, message: 'model not found' }).status).toBe(404);
    expect(classifyGeminiError({ message: 'ECONNRESET' }).status).toBe(502);
  });
});

describe('Student telemetry context builder & offline mentor fallback', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  const sampleInput = {
    playerName: 'Madhav',
    xp: 45000,
    level: 14,
    streakDays: 6,
    dailyTarget: 1500,
    totalXpGoal: 250000,
    class11EndDate: '2027-04-01',
    appStartDate: '2026-06-01',
    hoursStudiedToday: 4.5,
    xpGainedToday: 1200,
    questionsSolved: 640,
    accuracy: 74,
    todayDateStr: '2026-12-13',
    todos: [
      {
        id: 't1',
        text: 'Rotational Motion DPP Set 3',
        completed: false,
        xpReward: 120,
        type: 'dpp',
        priority: 'High' as const,
        subject: 'Physics',
        chapter: 'System of Particles and Rotational Motion',
        dateScheduled: '2026-12-13',
      },
      {
        id: 't2',
        text: 'Chemical Bonding PYQ Revision',
        completed: true,
        xpReward: 150,
        type: 'revision',
        subject: 'Chemistry',
        dateScheduled: '2026-12-13',
        completedDate: '2026-12-13',
        completedAt: Date.now(),
      },
      {
        id: 't3',
        text: 'Backlog Lecture: Conic Sections L2',
        completed: false,
        xpReward: 100,
        type: 'lecture',
        isBacklogTask: true,
        dateScheduled: '2026-12-11',
      },
    ],
    history: [
      {
        date: '2026-12-10',
        hoursStudied: 6.0,
        xpEarned: 1800,
        completedTasks: [],
        screenTime: 2.0,
        sleepTime: 7.0,
      },
      {
        date: '2026-12-11',
        hoursStudied: 5.5,
        xpEarned: 1650,
        completedTasks: [],
        screenTime: 2.5,
        sleepTime: 6.5,
      },
      {
        date: '2026-12-12',
        hoursStudied: 3.0,
        xpEarned: 900,
        completedTasks: [],
        screenTime: 4.0,
        sleepTime: 4.0,
      },
    ],
    practiceSessions: [
      {
        id: 'p1',
        date: '2026-12-12',
        subject: 'Physics',
        chapter: 'System of Particles and Rotational Motion',
        attempted: 20,
        correct: 11,
        timeSpent: 60,
        mistakes: ['Sign error in torque'],
      },
    ],
    syllabus: {
      Physics: [
        {
          name: 'Laws of Motion',
          tier: 'S',
          accuracy: 88,
          pyq: 40,
          confidence: 'High',
          status: 'green',
          lectures: 10,
          backlog: 0,
          mastery: 90,
        },
        {
          name: 'System of Particles and Rotational Motion',
          tier: 'S',
          accuracy: 52,
          pyq: 10,
          confidence: 'Low',
          status: 'yellow',
          lectures: 6,
          backlog: 3,
          mastery: 35,
        },
      ],
      Chemistry: [
        {
          name: 'Chemical Bonding and Molecular Structure',
          tier: 'S',
          accuracy: 82,
          pyq: 30,
          confidence: 'High',
          status: 'green',
          lectures: 8,
          backlog: 0,
          mastery: 85,
        },
      ],
      Mathematics: [
        {
          name: 'Conic Sections',
          tier: 'S',
          accuracy: 0,
          pyq: 0,
          confidence: 'Not Started',
          status: 'gray',
          lectures: 0,
          backlog: 4,
          mastery: 0,
        },
      ],
    },
  };

  it('packs 14-stage deterministic telemetry, race position, syllabus, tasks, and backlog into prompt dossier', () => {
    const snapshot = buildStudentContextSnapshot(sampleInput);

    expect(snapshot.dateKey).toBe('2026-12-13');
    expect(snapshot.syllabusSummary.completedChapters).toBe(2);
    expect(snapshot.syllabusSummary.totalChapters).toBe(4);
    expect(snapshot.syllabusSummary.overallCompletionPct).toBe(50);
    expect(snapshot.tasksSummary.pendingToday.length).toBe(1);
    expect(snapshot.tasksSummary.completedToday.length).toBe(1);
    expect(snapshot.tasksSummary.overdue.length).toBe(1);
    expect(snapshot.backlogSummary.backlogTasksPending).toBe(1);
    expect(snapshot.canonicalReport).toBeDefined();

    expect(snapshot.promptText).toContain('STUDENT: Madhav');
    expect(snapshot.promptText).toContain('14-STAGE DETERMINISTIC COGNITIVE ENGINE TELEMETRY');
    expect(snapshot.promptText).toContain('Rotational Motion DPP Set 3');
    expect(snapshot.promptText).toContain('System of Particles and Rotational Motion');
    expect(snapshot.promptText).toContain('Conic Sections');
    expect(snapshot.quickPrompts.length).toBe(4);
  });

  it('returns structured offline mentor fallback briefing when no Gemini API key is saved', async () => {
    const snapshot = buildStudentContextSnapshot({
      ...sampleInput,
      sleepOverride: 4.0,
    });

    const briefing = await fetchDailyAiMentorBriefing(snapshot);
    expect(briefing.source).toBe('offline');
    expect(briefing.headline.length).toBeGreaterThan(5);
    expect(briefing.racePosition).toContain('days left');
    expect(briefing.actionPlan.length).toBeGreaterThan(0);

    // Verify Sleep Safety Firewall propagates into fallback headline under severe 4h sleep
    const directFallback = buildOfflineFallbackBriefing(snapshot);
    expect(directFallback.headline.toLowerCase()).toContain('recovery');
  });
});

describe('Local-only multi-thread chat history store', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('creates, appends, auto-titles, deletes, and clears threads privately in localStorage', () => {
    const t1 = createNewThread();
    let threads = appendMessageToThread([], t1.id, {
      id: 'm1',
      role: 'user',
      content: 'Why did my Physics accuracy drop in Rotational Motion?',
      createdAt: 1000,
    });
    threads = appendMessageToThread(threads, t1.id, {
      id: 'm2',
      role: 'model',
      content: 'Your Rotational Motion accuracy is 52% with 3 lectures in backlog.',
      createdAt: 2000,
      modelUsed: 'gemini-4-hydrogen',
    });

    const loaded = loadChatThreads();
    expect(loaded.length).toBe(1);
    expect(loaded[0].title).toBe(deriveThreadTitle('Why did my Physics accuracy drop in Rotational Motion?'));
    expect(loaded[0].messages.length).toBe(2);

    const afterDelete = deleteChatThread(loaded, t1.id);
    expect(afterDelete.length).toBe(0);
    expect(loadChatThreads().length).toBe(0);

    const t2 = createNewThread();
    appendMessageToThread([], t2.id, {
      id: 'm3',
      role: 'user',
      content: 'Audit my week',
      createdAt: 3000,
    });
    expect(loadChatThreads().length).toBe(1);

    clearAllChatThreads();
    expect(loadChatThreads().length).toBe(0);
  });
});
