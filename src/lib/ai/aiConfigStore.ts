import { getActiveStorageNamespace } from '../utils';
export { getApiBaseUrl } from '../apiBase';

export const GEMINI_KEY_STORAGE = 'levelup_gemini_api_key';
export const AI_CONFIG_STORAGE = 'levelup_ai_mentor_config_v1';
export const AI_BRIEFING_CACHE_STORAGE = 'levelup_ai_daily_briefing_v1';
export const AI_FAB_POSITION_STORAGE = 'levelup_ai_fab_pos_v1';
export const AI_CONFIG_CHANGED_EVENT = 'levelup:ai-config-changed';

export function getScopedAiStorageKey(baseKey: string, uid?: string | null): string {
  const trimmed = typeof uid === 'string' ? uid.trim() : '';
  const safeUid = trimmed && /^[A-Za-z0-9_-]{3,128}$/.test(trimmed) ? trimmed : getActiveStorageNamespace();
  return safeUid && safeUid !== 'local' ? `${baseKey}_${safeUid}` : baseKey;
}

function readScopedItem(baseKey: string): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  const scopedKey = getScopedAiStorageKey(baseKey);
  const scopedVal = window.localStorage.getItem(scopedKey);
  if (scopedVal !== null) return scopedVal;
  // Fall back to legacy unscoped key only when running in local namespace
  if (scopedKey === baseKey) {
    return window.localStorage.getItem(baseKey);
  }
  return null;
}

function writeScopedItem(baseKey: string, value: string): void {
  if (typeof window === 'undefined' || !window.localStorage) throw new Error('Storage unavailable');
  window.localStorage.setItem(getScopedAiStorageKey(baseKey), value);
}

function removeScopedItem(baseKey: string, uid?: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(getScopedAiStorageKey(baseKey, uid));
}

export function clearUserAiStorage(uid?: string | null): void {
  const owner = uid ?? getActiveStorageNamespace();
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(owner)) return;
  for (const key of [GEMINI_KEY_STORAGE, AI_BRIEFING_CACHE_STORAGE, AI_CONFIG_STORAGE, AI_FAB_POSITION_STORAGE]) {
    try {
      removeScopedItem(key, owner);
    } catch {
      // A blocked storage entry must not prevent revoking the in-memory key.
    }
  }
  if (owner === sessionOwner || owner === getActiveStorageNamespace()) resetAiMentorSession();
}

export interface AiMentorConfig {
  enabled: boolean;
  lastVerifiedAt: number | null;
  lastModelUsed: string | null;
}

export interface DailyAiBriefing {
  headline: string;
  racePosition: string;
  priorityDiagnosis: string;
  actionPlan: string[];
  mindsetLock: string;
  fullBriefing: string;
  modelUsed: string;
  generatedAt: number;
  dateKey: string;
  sleepTier?: string;
  source: 'ai' | 'offline';
  fallbackReason?: string;
}

const DEFAULT_CONFIG: AiMentorConfig = {
  enabled: true,
  lastVerifiedAt: null,
  lastModelUsed: null,
};

let briefingResetVersion = 0;
let sessionVersion = 0;
let sessionOwner: string | undefined;
let sessionKey: string | undefined;
let sessionConfig: AiMentorConfig | undefined;
let requestController: AbortController | undefined;

function invalidateRequests() {
  requestController?.abort();
  requestController = undefined;
  briefingResetVersion++;
}

// Each account keeps its own isolated local key; switching accounts clears in-memory cache and aborts in-flight requests.
function startSession(owner?: string) {
  sessionOwner = owner;
  sessionKey = undefined;
  sessionConfig = undefined;
  sessionVersion++;
  invalidateRequests();
}

export function resetAiMentorSession(): void {
  startSession();
  dispatchConfigChanged();
}

export function getAiSessionId(): number {
  const owner = getActiveStorageNamespace();
  if (sessionOwner !== owner) startSession(owner);
  return sessionVersion;
}

export function getAiRequestSignal(): AbortSignal {
  getAiSessionId();
  requestController ??= new AbortController();
  return requestController.signal;
}

function dispatchConfigChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_CONFIG_CHANGED_EVENT));
  }
}

export function cleanClientApiKey(rawKey: string): string {
  return String(rawKey || '')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

export function getStoredGeminiApiKey(): string {
  getAiSessionId();
  if (sessionKey !== undefined) return sessionKey;
  try {
    const raw = readScopedItem(GEMINI_KEY_STORAGE);
    sessionKey = raw ? cleanClientApiKey(raw) : '';
  } catch {
    sessionKey = '';
  }
  return sessionKey;
}

export function saveGeminiApiKey(rawKey: string): string {
  getAiSessionId();
  const cleaned = cleanClientApiKey(rawKey);
  sessionKey = cleaned;
  invalidateRequests();
  try {
    if (cleaned) {
      writeScopedItem(GEMINI_KEY_STORAGE, cleaned);
    } else {
      removeScopedItem(GEMINI_KEY_STORAGE);
    }
    removeScopedItem(AI_BRIEFING_CACHE_STORAGE);
  } catch {
    // Key changes still take effect in memory when disk storage is blocked.
  }
  updateAiMentorConfig({ lastVerifiedAt: null, lastModelUsed: null });
  return getStoredGeminiApiKey();
}

export function clearGeminiApiKey(): void {
  saveGeminiApiKey('');
}

export function getAiMentorConfig(): AiMentorConfig {
  getAiSessionId();
  if (sessionConfig) return sessionConfig;
  try {
    const raw = readScopedItem(AI_CONFIG_STORAGE);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lastVerifiedAt: typeof parsed.lastVerifiedAt === 'number' ? parsed.lastVerifiedAt : null,
      lastModelUsed: typeof parsed.lastModelUsed === 'string' ? parsed.lastModelUsed : null,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function updateAiMentorConfig(patch: Partial<AiMentorConfig>): AiMentorConfig {
  const previous = getAiMentorConfig();
  const next: AiMentorConfig = { ...previous, ...patch };
  if (previous.enabled !== next.enabled) invalidateRequests();
  try {
    writeScopedItem(AI_CONFIG_STORAGE, JSON.stringify(next));
    sessionConfig = undefined;
  } catch {
    // Keep pause effective even when the browser rejects the write.
    sessionConfig = next;
  }
  dispatchConfigChanged();
  return next;
}

export function isAiMentorConfiguredAndEnabled(): boolean {
  const key = getStoredGeminiApiKey();
  const cfg = getAiMentorConfig();
  return Boolean(key.length >= 20 && cfg.enabled);
}

/**
 * Changes only when key material, enabled toggle, or explicit briefing cache reset changes.
 * Ignores metadata-only updates (lastVerifiedAt, lastModelUsed) so completion of a focused
 * briefing or chat turn does not trigger an unintended daily auto-fetch.
 */
export function getAiConfigTriggerSignature(): string {
  const cfg = getAiMentorConfig();
  return `${sessionVersion}:${cfg.enabled ? 1 : 0}:${briefingResetVersion}`;
}

export function getCachedDailyBriefing(dateKey: string, sleepTier?: string): DailyAiBriefing | null {
  try {
    const raw = readScopedItem(AI_BRIEFING_CACHE_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyAiBriefing;
    if (!parsed || parsed.dateKey !== dateKey || parsed.source !== 'ai') return null;
    if (
      typeof parsed.headline !== 'string' ||
      !parsed.headline.trim() ||
      typeof parsed.racePosition !== 'string' ||
      !parsed.racePosition.trim() ||
      typeof parsed.priorityDiagnosis !== 'string' ||
      !parsed.priorityDiagnosis.trim() ||
      typeof parsed.mindsetLock !== 'string' ||
      !parsed.mindsetLock.trim() ||
      !Array.isArray(parsed.actionPlan) ||
      parsed.actionPlan.length === 0 ||
      !parsed.actionPlan.every((step) => typeof step === 'string' && step.trim().length > 0)
    ) {
      return null;
    }
    if (sleepTier && parsed.sleepTier !== sleepTier) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedDailyBriefing(briefing: DailyAiBriefing): void {
  try {
    writeScopedItem(AI_BRIEFING_CACHE_STORAGE, JSON.stringify(briefing));
  } catch {
    // ignore
  }
}

export function clearCachedDailyBriefing(): void {
  invalidateRequests();
  try {
    removeScopedItem(AI_BRIEFING_CACHE_STORAGE);
  } catch {
    // ignore
  }
  dispatchConfigChanged();
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}••••••••${trimmed.slice(-4)}`;
}
