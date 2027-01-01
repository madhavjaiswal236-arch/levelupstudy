import {
  getAiMentorConfig,
  getAiRequestSignal,
  getApiBaseUrl,
  getStoredGeminiApiKey,
  isAiMentorConfiguredAndEnabled,
} from '@/lib/ai/aiConfigStore';
import { fetchWithTimeout } from '@/lib/ai/aiMentorClient';
import type { LifeOsAiRequest } from './types';

export type LifeOsAiActionItem =
  | { kind: 'task'; title: string; date: string; time: number | null; dur: number }
  | { kind: 'water'; ml: number }
  | { kind: 'mood'; value: number }
  | { kind: 'meditation'; min: number }
  | { kind: 'cardio'; name: string; min: number }
  | { kind: 'income'; name: string; amount: number };

export interface MindSparkLesson {
  id: string;
  k: 'Mind' | 'AI' | 'Biz';
  t: string;
  b: string[];
  q: Array<[string, [string, string, string], number, string]>;
}

export interface MindSparkResult {
  mode: 'idea' | 'plan' | 'lesson' | 'ask';
  title: string;
  body: string;
  suggestedTasks: Array<{ title: string; date: string; time: number | null; dur: number }>;
  lesson?: MindSparkLesson;
}

export interface LifeOsAiBridgeResult {
  requestId: string;
  ok: boolean;
  reason?: 'no_key' | 'offline' | 'invalid_request' | 'timeout' | 'parse_failed' | 'api_error' | 'aborted';
  data?: unknown;
  error?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TRACK_SET = new Set(['Mind', 'AI', 'Biz']);

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeMultilineText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

function safeToday(raw?: string): string {
  if (raw && DATE_RE.test(raw)) return raw;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function parseJsonSafe(str: string): unknown | null {
  try {
    const parsed = JSON.parse(str, (k, v) => {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
      return v;
    });
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Extracts the first valid JSON object from raw LLM text or fenced ```json blocks.
 */
export function extractJsonObject(raw: string): unknown | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = parseJsonSafe(trimmed);
  if (direct && typeof direct === 'object') return direct;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced && fenced[1]) {
    const fromFence = parseJsonSafe(fenced[1].trim());
    if (fromFence && typeof fromFence === 'object') return fromFence;
  }

  // Balanced-brace scan honoring strings and escapes
  const start = trimmed.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let escape = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inStr) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const candidate = parseJsonSafe(trimmed.slice(start, i + 1));
        if (candidate && typeof candidate === 'object') return candidate;
        break;
      }
    }
  }
  return null;
}

function sanitizeTaskFields(
  obj: Record<string, unknown>,
  fallbackDate: string,
): { title: string; date: string; time: number | null; dur: number } | null {
  const title = sanitizeText(obj.title ?? obj.name, 120);
  if (!title) return null;
  const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
  const date = DATE_RE.test(rawDate) ? rawDate : fallbackDate;

  let time: number | null = null;
  if (typeof obj.time === 'number' && Number.isFinite(obj.time)) {
    const rounded = Math.round(obj.time);
    if (rounded >= 0 && rounded <= 1439) time = rounded;
  } else if (typeof obj.time === 'string' && /^\d{1,2}:\d{2}$/.test(obj.time.trim())) {
    const [hh, mm] = obj.time.trim().split(':').map(Number);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) time = hh * 60 + mm;
  }

  const rawDur = Number(obj.dur ?? obj.durationMinutes);
  const dur = Number.isFinite(rawDur) && rawDur >= 15 ? Math.min(720, Math.round(rawDur)) : 60;
  return { title, date, time, dur };
}

export function sanitizeLifeOsAiActions(
  raw: unknown,
  today: string,
): { actions: LifeOsAiActionItem[]; reply: string } {
  const baseDate = safeToday(today);
  if (!isPlainRecord(raw)) return { actions: [], reply: '' };
  const list = Array.isArray(raw.actions) ? raw.actions.slice(0, 8) : [];
  const actions: LifeOsAiActionItem[] = [];

  for (const entry of list) {
    if (!isPlainRecord(entry)) continue;
    const kind = typeof entry.kind === 'string' ? entry.kind.trim().toLowerCase() : '';
    if (kind === 'task') {
      const task = sanitizeTaskFields(entry, baseDate);
      if (task) actions.push({ kind: 'task', ...task });
    } else if (kind === 'water') {
      const ml = Math.round(Number(entry.ml));
      if (Number.isFinite(ml) && ml >= 1 && ml <= 10000) actions.push({ kind: 'water', ml });
    } else if (kind === 'mood') {
      const value = Math.round(Number(entry.value ?? entry.mood));
      if (Number.isFinite(value) && value >= 1 && value <= 10) actions.push({ kind: 'mood', value });
    } else if (kind === 'meditation') {
      const min = Math.round(Number(entry.min ?? entry.minutes));
      if (Number.isFinite(min) && min >= 1 && min <= 600) actions.push({ kind: 'meditation', min });
    } else if (kind === 'cardio') {
      const name = sanitizeText(entry.name ?? entry.title, 80) || 'Cardio';
      const min = Math.round(Number(entry.min ?? entry.minutes));
      if (Number.isFinite(min) && min >= 1 && min <= 600) actions.push({ kind: 'cardio', name, min });
    } else if (kind === 'income') {
      const name = sanitizeText(entry.name ?? entry.label, 80) || 'Income';
      const amount = Number(entry.amount);
      if (Number.isFinite(amount) && amount > 0 && amount <= 1e7) {
        actions.push({ kind: 'income', name, amount: Math.round(amount * 100) / 100 });
      }
    }
  }

  const reply = sanitizeText(raw.reply, 220);
  return { actions, reply };
}

export function sanitizeMindSparkResult(
  raw: unknown,
  mode: 'idea' | 'plan' | 'lesson' | 'ask',
  track: string,
  today: string,
): MindSparkResult | null {
  const safeTrack = (TRACK_SET.has(track) ? track : 'Mind') as 'Mind' | 'AI' | 'Biz';
  const baseDate = safeToday(today);
  if (!isPlainRecord(raw)) return null;

  if (mode === 'lesson') {
    const title = sanitizeText(raw.title ?? raw.t, 110);
    const rawParas = Array.isArray(raw.paragraphs ?? raw.b) ? (raw.paragraphs ?? raw.b) as unknown[] : [];
    const paras = rawParas
      .map((p) => sanitizeMultilineText(p, 700))
      .filter(Boolean)
      .slice(0, 5);
    const rawQuiz = Array.isArray(raw.quiz ?? raw.q) ? (raw.quiz ?? raw.q) as unknown[] : [];
    const quiz: MindSparkLesson['q'] = [];
    for (const qItem of rawQuiz.slice(0, 4)) {
      if (Array.isArray(qItem) && qItem.length >= 4) {
        const prompt = sanitizeText(qItem[0], 240);
        const opts = Array.isArray(qItem[1]) ? qItem[1].slice(0, 3).map((o) => sanitizeText(o, 120)) : [];
        const ans = Math.round(Number(qItem[2]));
        const why = sanitizeText(qItem[3], 260);
        if (prompt && opts.length === 3 && opts.every(Boolean) && ans >= 0 && ans <= 2 && why) {
          quiz.push([prompt, [opts[0], opts[1], opts[2]], ans, why]);
        }
      } else if (isPlainRecord(qItem)) {
        const prompt = sanitizeText(qItem.question ?? qItem.q, 240);
        const opts = Array.isArray(qItem.options) ? qItem.options.slice(0, 3).map((o) => sanitizeText(o, 120)) : [];
        const ans = Math.round(Number(qItem.answerIndex ?? qItem.correct ?? 0));
        const why = sanitizeText(qItem.explanation ?? qItem.why, 260) || 'Review the lesson above.';
        if (prompt && opts.length === 3 && opts.every(Boolean) && ans >= 0 && ans <= 2) {
          quiz.push([prompt, [opts[0], opts[1], opts[2]], ans, why]);
        }
      }
    }
    if (!title || paras.length === 0 || quiz.length === 0) return null;
    const lesson: MindSparkLesson = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      k: safeTrack,
      t: title,
      b: paras,
      q: quiz,
    };
    return {
      mode: 'lesson',
      title,
      body: paras.join('\n\n'),
      suggestedTasks: [],
      lesson,
    };
  }

  const title = sanitizeText(raw.title, 120) || (mode === 'plan' ? 'Action Plan' : 'Fresh Idea');
  const body = sanitizeMultilineText(raw.body ?? raw.answer ?? raw.content, 2400);
  if (!body) return null;

  const rawTasks = Array.isArray(raw.tasks ?? raw.suggestedTasks) ? (raw.tasks ?? raw.suggestedTasks) as unknown[] : [];
  const suggestedTasks = rawTasks
    .filter(isPlainRecord)
    .map((t) => sanitizeTaskFields(t, baseDate))
    .filter((t): t is { title: string; date: string; time: number | null; dur: number } => Boolean(t))
    .slice(0, 5);

  return {
    mode,
    title,
    body,
    suggestedTasks,
  };
}

export function isLifeOsAiAvailable(): boolean {
  try {
    return isAiMentorConfiguredAndEnabled() && Boolean(getStoredGeminiApiKey());
  } catch {
    return false;
  }
}

export async function runLifeOsAiRequest(req: LifeOsAiRequest): Promise<LifeOsAiBridgeResult> {
  const requestId = typeof req?.requestId === 'string' ? req.requestId.slice(0, 80) : '';
  const text = sanitizeText(req?.text, 600);
  if (!requestId || !text) {
    return { requestId, ok: false, reason: 'invalid_request' };
  }

  const apiKey = getStoredGeminiApiKey();
  if (!apiKey || !isAiMentorConfiguredAndEnabled()) {
    return { requestId, ok: false, reason: 'no_key' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { requestId, ok: false, reason: 'offline' };
  }

  const today = safeToday(req.context?.today);
  const track = TRACK_SET.has(req.context?.track || '') ? String(req.context?.track) : 'Mind';
  const mode = req.context?.mode && ['idea', 'plan', 'lesson', 'ask'].includes(req.context.mode)
    ? req.context.mode
    : 'idea';

  let promptText = '';
  let contextText = '';

  if (req.kind === 'parse_command') {
    contextText = `Life OS command parser. Today is ${today}. Respond strictly with JSON only.`;
    promptText = [
      'Convert the user note below into a SINGLE raw JSON object (no markdown fences, no commentary, no extra persona).',
      `Today's date is ${today}. Use 24-hour minutes from midnight for "time" (e.g. 7:00 PM = 1140, 7:00 AM = 420, null if unspecified).`,
      'Allowed action shapes inside "actions" array (max 6 items):',
      '- {"kind":"task","title":"short title","date":"YYYY-MM-DD","time":number|null,"dur":minutes}',
      '- {"kind":"water","ml":number}',
      '- {"kind":"mood","value":1..10}',
      '- {"kind":"meditation","min":number}',
      '- {"kind":"cardio","name":"short label","min":number}',
      '- {"kind":"income","name":"short label","amount":number}',
      'Include a concise neutral "reply" string describing what was added (never mention AI or Gemini).',
      'Return {"actions":[],"reply":""} if nothing actionable is requested.',
      `User note: ${JSON.stringify(text)}`,
    ].join('\n');
  } else if (req.kind === 'mind_spark') {
    contextText = `Life OS Mind Hub. Track: ${track}. Mode: ${mode}. Today: ${today}. Respond strictly with JSON only.`;
    if (mode === 'lesson') {
      promptText = [
        'Create one concise, high-signal micro-lesson as a SINGLE raw JSON object (no markdown fences, no extra persona).',
        `Track: ${track}. Topic request: ${JSON.stringify(text)}.`,
        'Schema:',
        '{"title":"short title","paragraphs":["para 1","para 2","para 3"],"quiz":[{"question":"...","options":["opt A","opt B","opt C"],"answerIndex":0,"explanation":"one sentence"}]}',
        'Include 2-3 clear paragraphs and 2-3 sharp multiple-choice questions.',
      ].join('\n');
    } else {
      promptText = [
        'Provide a practical, original productivity idea or step-by-step plan as a SINGLE raw JSON object (no markdown fences, no extra persona).',
        `Track: ${track}. Mode: ${mode}. Today: ${today}. Prompt: ${JSON.stringify(text)}.`,
        'Schema:',
        '{"title":"short punchy title","body":"clear concise guidance (plain text, bullet points with - allowed)","tasks":[{"title":"concrete action","date":"YYYY-MM-DD","time":number|null,"dur":minutes}]}',
        'Keep "tasks" to 1-3 immediately actionable steps.',
      ].join('\n');
    }
  } else {
    return { requestId, ok: false, reason: 'invalid_request' };
  }

  const session = getAiRequestSignal();
  const preferredModel = getAiMentorConfig().lastModelUsed || undefined;

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${getApiBaseUrl()}/api/ai/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey,
          preferredModel,
          studentContext: contextText,
          messages: [{ role: 'user', content: promptText }],
        }),
      },
      24000,
      session,
    );
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { requestId, ok: false, reason: session.aborted ? 'aborted' : 'timeout' };
    }
    return { requestId, ok: false, reason: 'api_error', error: 'Could not reach service.' };
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || typeof payload?.reply !== 'string') {
    return {
      requestId,
      ok: false,
      reason: 'api_error',
      error: typeof payload?.error === 'string' ? payload.error : `Request failed (HTTP ${res.status})`,
    };
  }

  const json = extractJsonObject(payload.reply);
  if (!json) {
    if (req.kind === 'mind_spark' && mode !== 'lesson') {
      const plain = sanitizeMultilineText(payload.reply, 2000);
      if (plain) {
        return {
          requestId,
          ok: true,
          data: {
            mode,
            title: sanitizeText(text, 80) || 'Mind Note',
            body: plain,
            suggestedTasks: [],
          } satisfies MindSparkResult,
        };
      }
    }
    return { requestId, ok: false, reason: 'parse_failed' };
  }

  if (req.kind === 'parse_command') {
    const parsed = sanitizeLifeOsAiActions(json, today);
    if (!parsed.actions.length) {
      return { requestId, ok: false, reason: 'parse_failed' };
    }
    return { requestId, ok: true, data: parsed };
  }

  const spark = sanitizeMindSparkResult(json, mode, track, today);
  if (!spark) {
    return { requestId, ok: false, reason: 'parse_failed' };
  }
  return { requestId, ok: true, data: spark };
}
