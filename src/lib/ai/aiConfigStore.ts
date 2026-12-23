import { Capacitor } from '@capacitor/core';
import { getActiveStorageNamespace } from '../utils';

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
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.setItem(getScopedAiStorageKey(baseKey), value);
}

function removeScopedItem(baseKey: string, uid?: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(getScopedAiStorageKey(baseKey, uid));
}

export function clearUserAiStorage(uid?: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    removeScopedItem(GEMINI_KEY_STORAGE, uid);
    removeScopedItem(AI_BRIEFING_CACHE_STORAGE, uid);
    removeScopedItem(AI_CONFIG_STORAGE, uid);
    removeScopedItem(AI_FAB_POSITION_STORAGE, uid);
    // Also remove unscoped legacy briefing/key caches when signing out cleanly
    if (!uid || uid === 'local') {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
      window.localStorage.removeItem(AI_BRIEFING_CACHE_STORAGE);
      window.localStorage.removeItem(AI_CONFIG_STORAGE);
      window.localStorage.removeItem(AI_FAB_POSITION_STORAGE);
    }
  } catch {
    // ignore
  }
  briefingResetVersion += 1;
  dispatchConfigChanged();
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

function fnv1aHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function dispatchConfigChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_CONFIG_CHANGED_EVENT));
  }
}

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  if (Capacitor.isNativePlatform()) {
    return 'https://levelupstudy.vercel.app';
  }
  return '';
}

export function cleanClientApiKey(rawKey: string): string {
  return String(rawKey || '')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

export function getStoredGeminiApiKey(): string {
  try {
    return cleanClientApiKey(readScopedItem(GEMINI_KEY_STORAGE) || '');
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(rawKey: string): string {
  const cleaned = cleanClientApiKey(rawKey);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (cleaned) {
        writeScopedItem(GEMINI_KEY_STORAGE, cleaned);
      } else {
        removeScopedItem(GEMINI_KEY_STORAGE);
      }
      // Clear cached daily briefing whenever key changes so fresh AI evaluation can run
      removeScopedItem(AI_BRIEFING_CACHE_STORAGE);
    }
  } catch {
    // ignore storage quota errors
  }
  dispatchConfigChanged();
  return cleaned;
}

export function clearGeminiApiKey(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      removeScopedItem(GEMINI_KEY_STORAGE);
      removeScopedItem(AI_BRIEFING_CACHE_STORAGE);
      const cfg = getAiMentorConfig();
      writeScopedItem(
        AI_CONFIG_STORAGE,
        JSON.stringify({ ...cfg, lastVerifiedAt: null, lastModelUsed: null }),
      );
    }
  } catch {
    // ignore
  }
  dispatchConfigChanged();
}

export function getAiMentorConfig(): AiMentorConfig {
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
  const next: AiMentorConfig = { ...getAiMentorConfig(), ...patch };
  try {
    writeScopedItem(AI_CONFIG_STORAGE, JSON.stringify(next));
  } catch {
    // ignore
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
  const key = getStoredGeminiApiKey();
  const cfg = getAiMentorConfig();
  return `${cfg.enabled ? 1 : 0}:${key.length >= 20 ? fnv1aHash(key) : 'none'}:${briefingResetVersion}`;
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
  briefingResetVersion += 1;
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
