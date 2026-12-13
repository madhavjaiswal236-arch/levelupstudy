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

export const PRIMARY_MENTOR_MODELS = ['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-2.5-flash'] as const;
export const PRIMARY_CHAT_MODELS = ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-2.5-flash'] as const;

export function sanitizeApiKey(rawKey: unknown): string {
  if (typeof rawKey !== 'string') return '';
  const trimmed = rawKey.trim();
  if (trimmed.length < 20 || trimmed.length > 200) return '';
  if (!/^[A-Za-z0-9_\-]+$/.test(trimmed)) return '';
  return trimmed;
}

export function classifyGeminiError(err: any): { status: number; code: string; message: string } {
  const rawMessage = String(err?.message || err?.error?.message || err || 'Unknown Gemini error');
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    err?.status === 401 ||
    err?.status === 403
  ) {
    return {
      status: 401,
      code: 'INVALID_API_KEY',
      message: 'Your Gemini API key was rejected. Please verify the key in Settings.',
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
    };
  }

  if (lower.includes('not found') || lower.includes('404') || err?.status === 404) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      message: 'Requested Gemini model is not available on this API key.',
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Could not reach Gemini right now. Offline Mentor fallback remains active.',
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

function isModelNotFoundError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.status === 404 ||
    msg.includes('404') ||
    msg.includes('not found') ||
    msg.includes('not supported for generatecontent') ||
    msg.includes('model is not available')
  );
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
      const response = await ai.models.generateContent({
        model,
        contents: 'Reply with exactly: READY',
      });
      if (response && typeof response.text === 'string' && response.text.trim().length > 0) {
        return { ok: true, modelUsed: model };
      }
      return { ok: true, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      if (isModelNotFoundError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('No Gemini models available for this key.');
}

export async function generateDailyAiBriefing(
  apiKey: string,
  studentContextText: string,
  focusPrompt?: string,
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

  let lastError: any = null;
  for (const model of PRIMARY_MENTOR_MODELS) {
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
      if (isModelNotFoundError(err)) {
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
): Promise<{ reply: string; modelUsed: string }> {
  const ai = createClient(apiKey);
  const safeContext = studentContextText.slice(0, 32000);

  // Sanitize & bound conversation history (latest 20 turns)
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

  let lastError: any = null;
  for (const model of PRIMARY_CHAT_MODELS) {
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
      if (isModelNotFoundError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Failed to generate mentor chat response.');
}
