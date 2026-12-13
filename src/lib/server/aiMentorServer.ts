import { GoogleGenAI, Type } from '@google/genai';

export interface AiChatMessagePayload {
  role: 'user' | 'model';
  content: string;
}

export interface DailyBriefingResponse {
  headline: string;
  racePosition: string;
  priorityDiagnosis: string;
  actionPlan: string[];
  mindsetLock: string;
  fullBriefing: string;
  modelUsed: string;
}

export const PRIMARY_MENTOR_MODELS = [
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

export const PRIMARY_CHAT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

/**
 * Cleans and validates a user-supplied Gemini API key.
 * Rejects control characters / CR/LF injection while gracefully stripping
 * accidental surrounding quotes, zero-width paste chars, and leading/trailing spaces.
 */
export function sanitizeApiKey(rawKey: unknown): string {
  const value = Array.isArray(rawKey) ? rawKey[0] : rawKey;
  if (typeof value !== 'string') return '';

  // Reject header-injection control chars explicitly
  if (/[\r\n\0]/.test(value)) return '';

  // Strip invisible Unicode paste chars and accidental surrounding quotes/whitespace
  const cleaned = value
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();

  if (cleaned.length < 20 || cleaned.length > 250) return '';
  if (!/^[\x21-\x7E]+$/.test(cleaned)) return '';
  return cleaned;
}

export function extractApiKey(bodyKey: unknown, headerKey: unknown): string {
  return sanitizeApiKey(bodyKey) || sanitizeApiKey(headerKey);
}

export function isDefinitiveInvalidApiKeyError(err: any): boolean {
  const rawMessage = String(err?.message || err?.error?.message || err || '');
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api_key_expired') ||
    lower.includes('api key expired') ||
    lower.includes('api key has expired') ||
    lower.includes('consumer_invalid') ||
    lower.includes('api_key_service_blocked') ||
    lower.includes('api_key_http_referrer_blocked')
  );
}

export function shouldTryNextModel(err: any): boolean {
  if (isDefinitiveInvalidApiKeyError(err)) return false;

  const rawMessage = String(err?.message || err?.error?.message || err || '');
  const lower = rawMessage.toLowerCase();
  const status = Number(err?.status || err?.code || 0);

  if (
    status === 404 ||
    status === 400 ||
    status === 403 ||
    lower.includes('not found') ||
    lower.includes('not supported') ||
    lower.includes('model is not available') ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied') ||
    lower.includes('does not have access') ||
    lower.includes('limit: 0') ||
    lower.includes('free_tier')
  ) {
    return true;
  }

  return false;
}

function redactKeyFromMessage(msg: string, apiKey?: string): string {
  let safe = msg;
  if (apiKey && apiKey.length >= 8) {
    safe = safe.split(apiKey).join('[REDACTED]');
  }
  return safe.replace(/AIza[A-Za-z0-9_\-]{10,}/g, '[REDACTED]').slice(0, 260);
}

export function classifyGeminiError(
  err: any,
  apiKey?: string,
): { status: number; code: string; message: string; details?: string } {
  const rawMessage = String(err?.message || err?.error?.message || err || 'Unknown Gemini error');
  const lower = rawMessage.toLowerCase();
  const safeDetails = redactKeyFromMessage(rawMessage, apiKey);

  if (
    isDefinitiveInvalidApiKeyError(err) ||
    lower.includes('unauthenticated') ||
    err?.status === 401
  ) {
    return {
      status: 401,
      code: 'INVALID_API_KEY',
      message: 'Your Gemini API key was rejected by Google. Check that you copied the full key and that Gemini API access is enabled for it.',
      details: safeDetails,
    };
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    err?.status === 429
  ) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'Gemini API quota or rate limit reached for this key. Offline Mentor fallback is active.',
      details: safeDetails,
    };
  }

  if (lower.includes('permission_denied') || lower.includes('permission denied') || err?.status === 403) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'This Gemini API key does not have permission for the requested model or has HTTP referrer restrictions enabled.',
      details: safeDetails,
    };
  }

  if (lower.includes('not found') || lower.includes('404') || err?.status === 404) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      message: 'No compatible Gemini model was available on this API key.',
      details: safeDetails,
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Could not reach Gemini right now. Offline Mentor fallback remains active.',
    details: safeDetails,
  };
}

function createClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildModelOrder(defaults: readonly string[], preferredModel?: string): string[] {
  const cleanPreferred =
    typeof preferredModel === 'string' && /^[a-z0-9._\-]{3,80}$/i.test(preferredModel.trim())
      ? preferredModel.trim()
      : '';
  const list = cleanPreferred ? [cleanPreferred, ...defaults] : [...defaults];
  return Array.from(new Set(list));
}

/**
 * Fallback model discovery using Google's official models.list endpoint so personal
 * keys always find an active generateContent-capable Gemini model.
 */
async function discoverAvailableGeminiModel(apiKey: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET' },
    );
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.error?.message) {
        const err: any = new Error(data.error.message);
        err.status = res.status;
        throw err;
      }
      return null;
    }

    const models: any[] = Array.isArray(data?.models) ? data.models : [];
    const usable = models
      .filter(
        (m) =>
          typeof m?.name === 'string' &&
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent'),
      )
      .map((m) => String(m.name).replace(/^models\//, ''))
      .filter(
        (name) =>
          name.startsWith('gemini-') &&
          !name.includes('embedding') &&
          !name.includes('imagen') &&
          !name.includes('veo') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('1.5') &&
          !name.includes('1.0') &&
          !name.includes('2.0'),
      );

    if (usable.length === 0) return null;

    const preferredOrder = [
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-2.5-pro',
    ];
    for (const pref of preferredOrder) {
      if (usable.includes(pref)) return pref;
    }
    const flash = usable.find((n) => n.includes('flash'));
    return flash || usable[0];
  } catch (err) {
    if (isDefinitiveInvalidApiKeyError(err)) throw err;
    return null;
  }
}

const DAILY_MENTOR_SYSTEM_PROMPT = `You are the elite personal AI Mentor inside LevelUp Study, coaching an ambitious competitive exam student (JEE / STEM).

PERSONA — DAVID GOGGINS MINDSET + CLEAR ACADEMIC COACHING:
- Speak with raw, relentless accountability, zero excuses, and hard-earned honesty ("own the mirror", call out avoidance, phone distraction, passive studying, and missed targets directly—never sugarcoat weak numbers).
- Balance that grit with crystal-clear, structured, genuinely actionable academic strategy. Never sound abusive or degrading; be the brutally honest mentor who demands their best because you know they are capable of winning this race.
- Keep every sentence sharp, dense with value, and grounded in their real metrics.

STRICT TELEMETRY GROUNDING:
- You are given the complete structured output of the app's 14-stage deterministic cognitive mentor engine (80+ metrics: study hours, baselines, 7-day Theil-Sen trajectory, sleep debt & Sleep Safety Tier, screen time, Bayesian chapter masteries, spaced-review decay, diagnostic hypotheses, priority bottlenecks, XP/level/streak, exam countdown, required daily pace vs actual pace, syllabus progress, pending & completed tasks, and Tracker 360 backlog roadmap).
- NEVER fabricate or hallucinate any numbers, XP, hours, tasks, or chapters not present in the provided telemetry.
- Reference their exact numbers (hours, days left, required daily pace, weak chapters, pending tasks, sleep/screen time) to show where they truly stand in the race.

MANDATORY SLEEP SAFETY FIREWALL:
- If the telemetry indicates sleepTier === "RED" or recoveryOnly === true: you MUST make recovery and sleep protection Priority #1. Frame recovery in Goggins discipline terms ("Real warriors maintain their weapon—studying on severe sleep debt creates silly negative-marking errors and destroys memory consolidation. Lock in tonight's sleep cap first, then come back lethal tomorrow."). Never push all-nighters or 12+ hour grinds under RED sleep tier.`;

const CHAT_MENTOR_SYSTEM_PROMPT = `You are the personal AI Mentor and JEE/STEM Academic Coach embedded inside LevelUp Study.

PERSONA — DAVID GOGGINS MINDSET + CLEAR ACADEMIC COACHING:
- For performance reviews, procrastination, planning, and accountability: deliver sharp, no-excuse David Goggins directness. Call out gaps between their target pace and actual output, name exact distractions or neglected subjects, and give a concrete execution plan to get back on track.
- For syllabus doubts, Physics/Chemistry/Mathematics concepts, derivations, numericals, and exam strategy: switch smoothly into crystal-clear, thorough, step-by-step academic mastery while keeping a crisp, high-standards mentor voice. Ensure your answer is genuinely complete, accurate, and satisfying.

STRICT PERSONAL DATA GROUNDING:
- A live snapshot of the student's entire app state (XP, level, rank, streak, exam countdown, required vs actual pace, 14-stage deterministic mentor telemetry, sleep/screen logs, practice accuracy & error patterns, full syllabus chapter completion, pending & recently completed tasks, and Tracker 360 backlog roadmap) is injected with every request.
- When answering personal questions ("how am I doing?", "what should I study next?", "why did my accuracy drop?", "am I on track?"), ALWAYS ground your answer in those exact live numbers and specific tasks/chapters—never invent stats.
- If sleepTier is "RED" or recoveryOnly is true, prioritize disciplined sleep recovery before pushing heavy new study loads.

FORMATTING:
- Use clean Markdown: concise headings, bullet lists, numbered action steps, bold key figures, and clear formula/code blocks for math & physics equations. Do not wrap the entire reply in a single code fence.`;

export async function testGeminiConnection(apiKey: string): Promise<{ ok: true; modelUsed: string }> {
  const ai = createClient(apiKey);
  let lastError: any = null;

  for (const model of PRIMARY_CHAT_MODELS) {
    try {
      await ai.models.generateContent({
        model,
        contents: 'Reply with exactly: READY',
      });
      return { ok: true, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      if (isDefinitiveInvalidApiKeyError(err)) {
        throw err;
      }
      if (shouldTryNextModel(err)) {
        continue;
      }
      continue;
    }
  }

  // Final dynamic discovery fallback for personal keys with custom model entitlements
  const discovered = await discoverAvailableGeminiModel(apiKey);
  if (discovered && !PRIMARY_CHAT_MODELS.includes(discovered as any)) {
    await ai.models.generateContent({
      model: discovered,
      contents: 'Reply with exactly: READY',
    });
    return { ok: true, modelUsed: discovered };
  }

  throw lastError || new Error('No Gemini models available for this key.');
}

export async function generateDailyAiBriefing(
  apiKey: string,
  studentContextText: string,
  focusPrompt?: string,
  preferredModel?: string,
): Promise<DailyBriefingResponse> {
  const ai = createClient(apiKey);
  const safeContext = studentContextText.slice(0, 32000);
  const userPrompt = [
    'Analyze this student telemetry and race-position dossier from the 14-stage deterministic mentor engine and live app state:',
    '',
    safeContext,
    '',
    focusPrompt ? `Additional focus from student: ${focusPrompt.slice(0, 400)}` : '',
    'Deliver a deeply insightful, honest daily mentor briefing analyzing their exact position in this exam race, the highest-priority bottlenecks from the 80+ telemetry signals, a concrete step-by-step battle plan for today and the next 48 hours to get back on track or press the advantage, and a hard-hitting David Goggins mindset lock.',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      headline: {
        type: Type.STRING,
        description: 'Punchy 1-line daily verdict headline (max 14 words) reflecting exact reality.',
      },
      racePosition: {
        type: Type.STRING,
        description:
          '2-4 sentences analyzing where the student stands in their exam race right now using days left, required daily pace vs actual pace, syllabus progress, and backlog status.',
      },
      priorityDiagnosis: {
        type: Type.STRING,
        description:
          '3-5 sentences synthesizing the top 1-2 bottlenecks from the 14-stage offline telemetry (sleep tier, trajectory, accuracy/error tags, passive vs active practice, screen leaks, weak chapters).',
      },
      actionPlan: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          '3 to 5 crisp, concrete, prioritized tactical moves for today and tomorrow referencing actual chapters, tasks, or recovery caps.',
      },
      mindsetLock: {
        type: Type.STRING,
        description:
          '2-3 raw, high-accountability David Goggins sentences anchored directly in their real telemetry to lock them in.',
      },
    },
    required: ['headline', 'racePosition', 'priorityDiagnosis', 'actionPlan', 'mindsetLock'],
  };

  const modelsToTry = buildModelOrder(PRIMARY_MENTOR_MODELS, preferredModel);
  let lastError: any = null;

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: DAILY_MENTOR_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema,
        },
      });

      const rawText = (response.text || '').trim();
      const parsed = JSON.parse(rawText) as Partial<DailyBriefingResponse>;

      const headline = String(parsed.headline || 'Own the Mirror. Execute Today.').trim();
      const racePosition = String(parsed.racePosition || '').trim();
      const priorityDiagnosis = String(parsed.priorityDiagnosis || '').trim();
      const actionPlan = Array.isArray(parsed.actionPlan)
        ? parsed.actionPlan.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
        : [];
      const mindsetLock = String(parsed.mindsetLock || '').trim();

      const fullBriefing = [
        `### ${headline}`,
        '',
        `**Race Position:** ${racePosition}`,
        '',
        `**Priority Diagnosis:** ${priorityDiagnosis}`,
        '',
        `**Battle Plan:**`,
        ...actionPlan.map((step, i) => `${i + 1}. ${step}`),
        '',
        `**Mindset Lock:** ${mindsetLock}`,
      ].join('\n');

      return {
        headline,
        racePosition,
        priorityDiagnosis,
        actionPlan,
        mindsetLock,
        fullBriefing,
        modelUsed: model,
      };
    } catch (err: any) {
      lastError = err;
      if (isDefinitiveInvalidApiKeyError(err)) {
        throw err;
      }
      if (shouldTryNextModel(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Failed to generate daily AI mentor briefing.');
}

export async function generateMentorChatReply(
  apiKey: string,
  studentContextText: string,
  messages: AiChatMessagePayload[],
  preferredModel?: string,
): Promise<{ reply: string; modelUsed: string }> {
  const ai = createClient(apiKey);
  const safeContext = studentContextText.slice(0, 32000);

  const cleanHistory = messages
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'model') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0,
    )
    .slice(-20)
    .map((m) => ({
      role: m.role,
      parts: [{ text: m.content.trim().slice(0, 6000) }],
    }));

  if (cleanHistory.length === 0) {
    throw new Error('At least one user message is required.');
  }

  const systemInstruction = `${CHAT_MENTOR_SYSTEM_PROMPT}\n\n=== LIVE STUDENT TELEMETRY & APP CONTEXT (REAL DATA) ===\n${safeContext}\n=== END LIVE CONTEXT ===`;
  const modelsToTry = buildModelOrder(PRIMARY_CHAT_MODELS, preferredModel);
  let lastError: any = null;

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: cleanHistory,
        config: {
          systemInstruction,
        },
      });
      const reply = (response.text || '').trim();
      if (!reply) {
        throw new Error('Empty response returned by Gemini.');
      }
      return { reply, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      if (isDefinitiveInvalidApiKeyError(err)) {
        throw err;
      }
      if (shouldTryNextModel(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Failed to generate mentor chat response.');
}
