import {
  cleanClientApiKey,
  DailyAiBriefing,
  getAiMentorConfig,
  getAiRequestSignal,
  getApiBaseUrl,
  getCachedDailyBriefing,
  getStoredGeminiApiKey,
  isAiMentorConfiguredAndEnabled,
  saveCachedDailyBriefing,
  updateAiMentorConfig,
} from './aiConfigStore';
import type { StudentContextSnapshot } from './studentContextBuilder';

export interface MentorChatTurn {
  role: 'user' | 'model';
  content: string;
}

export class AiMentorError extends Error {
  code: string;
  status: number;
  constructor(message: string, code = 'AI_ERROR', status = 500) {
    super(message);
    this.name = 'AiMentorError';
    this.code = code;
    this.status = status;
  }
}

export function buildOfflineFallbackBriefing(
  snapshot: StudentContextSnapshot,
  fallbackReason?: string,
): DailyAiBriefing {
  const det = snapshot.deterministicReport;
  const can = snapshot.canonicalReport;
  const rm = snapshot.raceMetrics;

  const paceLabel =
    rm.paceStatus === 'AHEAD'
      ? `ahead of pace (+${rm.paceGapHoursPerDay}h/d)`
      : rm.paceStatus === 'ON_TRACK'
        ? 'holding pace'
        : `behind pace by ${Math.abs(rm.paceGapHoursPerDay)}h/d`;

  const headline = can?.meta.recoveryOnly
    ? 'Recovery Firewall Active — Protect Your Brain First'
    : rm.paceStatus === 'CRITICAL_DEFICIT'
      ? `${rm.daysRemaining} Days Left — Stop Drifting and Reclaim Today`
      : rm.paceStatus === 'AHEAD'
        ? `${rm.daysRemaining} Days Left — Press Your Advantage`
        : `${rm.daysRemaining} Days Left — Lock In Your Daily Output`;

  const racePosition = `You have ${rm.daysRemaining} days left until ${rm.targetDate} at ${rm.goalCompletionPct}% of your XP goal (${rm.totalXp.toLocaleString()} / ${rm.totalXpGoal.toLocaleString()} XP). Your 7-day average is ${rm.avgDailyHours7d}h/day against a required ${rm.requiredDailyHours}h/day (${paceLabel}), with ${snapshot.syllabusSummary.completedChapters}/${snapshot.syllabusSummary.totalChapters} syllabus chapters mastered.`;

  const priorityDiagnosis = [det.diagnosis, det.verdict].filter(Boolean).join(' ');

  const actionPlan: string[] = [];
  if (can?.mission) {
    actionPlan.push(`${can.mission.title}: ${can.mission.ifThen}`);
  } else if (det.todayMission) {
    actionPlan.push(det.todayMission);
  }
  const pending = [...snapshot.tasksSummary.pendingToday, ...snapshot.tasksSummary.overdue];
  if (!can?.meta.recoveryOnly && pending.length > 0) {
    const topTasks = pending
      .slice(0, 2)
      .map((t) => t.text)
      .join(' & ');
    actionPlan.push(`Finish your priority pending work today: ${topTasks}.`);
  }
  const weakSub = snapshot.syllabusSummary.subjects.find((s) => s.weakChapters.length > 0);
  if (!can?.meta.recoveryOnly && weakSub) {
    actionPlan.push(`Repair weak ${weakSub.subject} concepts before taking new lectures: ${weakSub.weakChapters[0]}.`);
  }
  if (actionPlan.length === 0) {
    actionPlan.push('Dock distractions away and complete one focused 50-minute timed problem-solving block.');
  }

  const mindsetLock =
    can?.mindsetAnchor ||
    det.closing ||
    'Nobody is coming to save your rank. Own the mirror, eliminate excuses, and earn your numbers today.';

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
    modelUsed: 'offline-deterministic-engine',
    generatedAt: Date.now(),
    dateKey: snapshot.dateKey,
    source: 'offline',
    fallbackReason,
  };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  sessionSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const signals = [init.signal, sessionSignal];
  const onExternalAbort = () => controller.abort();

  for (const signal of signals) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  }
  for (const signal of signals) {
    signal?.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timerId);
    for (const signal of signals) {
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function testGeminiApiKey(apiKey: string, signal?: AbortSignal): Promise<{ ok: true; modelUsed: string }> {
  const session = getAiRequestSignal();
  const cleaned = cleanClientApiKey(apiKey);
  if (cleaned.length < 20) {
    throw new AiMentorError('Gemini API key looks too short. Paste your full key from Google AI Studio.', 'MISSING_KEY', 400);
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${getApiBaseUrl()}/api/ai/test`,
      {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ apiKey: cleaned }),
      },
      15000,
      session,
    );
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new AiMentorError('Connection check timed out. Please check your network and retry.', 'TIMEOUT', 504);
    }
    throw new AiMentorError('Could not reach the validation endpoint. Check your internet connection.', 'NETWORK_ERROR', 502);
  }

  const data = await res.json().catch(() => ({}));
  if (signal?.aborted || session !== getAiRequestSignal()) {
    throw new AiMentorError('Request cancelled', 'ABORTED', 499);
  }
  if (!res.ok || !data.ok) {
    const detailSuffix = data.details ? ` (${data.details})` : '';
    throw new AiMentorError(
      `${data.error || `Could not validate Gemini API key (HTTP ${res.status}).`}${detailSuffix}`,
      data.code || 'VALIDATION_FAILED',
      res.status,
    );
  }

  return { ok: true, modelUsed: data.modelUsed || 'gemini-2.5-flash' };
}

export async function fetchDailyAiMentorBriefing(
  snapshot: StudentContextSnapshot,
  options?: { forceRefresh?: boolean; focusPrompt?: string; signal?: AbortSignal },
): Promise<DailyAiBriefing> {
  const apiKey = getStoredGeminiApiKey();
  const session = getAiRequestSignal();
  const cancelled = () => options?.signal?.aborted || session !== getAiRequestSignal() || !isAiMentorConfiguredAndEnabled();

  if (!isAiMentorConfiguredAndEnabled() || !apiKey) {
    return buildOfflineFallbackBriefing(snapshot, 'AI Mentor key not connected — running Offline Mentor');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return buildOfflineFallbackBriefing(snapshot, 'Offline — running deterministic Offline Mentor');
  }

  const trimmedFocus =
    typeof options?.focusPrompt === 'string' ? options.focusPrompt.trim() : '';
  const sleepTier = snapshot.canonicalReport?.telemetry.sleepTier;
  if (!options?.forceRefresh && !trimmedFocus) {
    const cached = getCachedDailyBriefing(snapshot.dateKey, sleepTier);
    if (cached) {
      return cached;
    }
  }

  try {
    const preferredModel = getAiMentorConfig().lastModelUsed || undefined;
    const callMentor = (modelOverride: string | undefined, timeoutMs: number) =>
      fetchWithTimeout(
        `${getApiBaseUrl()}/api/ai/mentor`,
        {
          method: 'POST',
          signal: options?.signal,
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            apiKey,
            preferredModel: modelOverride ?? preferredModel,
            studentContext: snapshot.promptText,
            focusPrompt: trimmedFocus || undefined,
          }),
        },
        timeoutMs,
        session,
      );

    let res: Response;
    try {
      res = await callMentor(undefined, 26000);
      if (!cancelled() && (res.status === 502 || res.status === 503)) {
        res = await callMentor('gemini-2.5-flash-lite', 16000);
      }
    } catch (firstErr: any) {
      if (!cancelled() && firstErr?.name === 'AbortError') {
        res = await callMentor('gemini-2.5-flash-lite', 16000);
      } else {
        throw firstErr;
      }
    }

    const data = await res.json().catch(() => ({}));
    if (cancelled()) return buildOfflineFallbackBriefing(snapshot);
    if (!res.ok) {
      const reason =
        res.status === 504
          ? 'Gemini timed out (HTTP 504) — Offline Mentor fallback active'
          : data.error || `Gemini unavailable (HTTP ${res.status}) — Offline Mentor fallback active`;
      return buildOfflineFallbackBriefing(snapshot, reason);
    }

    const headline = typeof data.headline === 'string' ? data.headline.trim() : '';
    const racePosition = typeof data.racePosition === 'string' ? data.racePosition.trim() : '';
    const priorityDiagnosis = typeof data.priorityDiagnosis === 'string' ? data.priorityDiagnosis.trim() : '';
    const actionPlan = Array.isArray(data.actionPlan)
      ? data.actionPlan
          .filter((step: unknown): step is string => typeof step === 'string')
          .map((step) => step.trim())
          .filter(Boolean)
      : [];
    const mindsetLock = typeof data.mindsetLock === 'string' ? data.mindsetLock.trim() : '';

    if (!headline || !racePosition || !priorityDiagnosis || actionPlan.length === 0 || !mindsetLock) {
      return buildOfflineFallbackBriefing(
        snapshot,
        'AI Mentor returned an incomplete briefing — Offline Mentor fallback active',
      );
    }

    const fullBriefing =
      typeof data.fullBriefing === 'string' && data.fullBriefing.trim()
        ? data.fullBriefing
        : [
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

    const briefing: DailyAiBriefing = {
      headline,
      racePosition,
      priorityDiagnosis,
      actionPlan,
      mindsetLock,
      fullBriefing,
      modelUsed: String(data.modelUsed || preferredModel || 'gemini-2.5-flash'),
      generatedAt: Date.now(),
      dateKey: snapshot.dateKey,
      sleepTier,
      source: 'ai',
    };

    if (!trimmedFocus) {
      saveCachedDailyBriefing(briefing);
    }
    updateAiMentorConfig({
      lastVerifiedAt: Date.now(),
      lastModelUsed: briefing.modelUsed,
    });

    return briefing;
  } catch (err: any) {
    const reason =
      err?.name === 'AbortError'
        ? 'Gemini timed out — Offline Mentor fallback active'
        : 'Network unreachable — Offline Mentor fallback active';
    return buildOfflineFallbackBriefing(snapshot, reason);
  }
}

export const YESTERDAY_GOGGINS_FOCUS_PROMPT =
  "YESTERDAY'S AUTOPSY: Act as a brutal, harsh, zero-excuse David Goggins mentor. Cross-examine EVERY telemetry metric, incomplete task, sleep/screen leak, syllabus gap, backlog, practice errors, habits, and ALL reported absent/missed-day reasons. Tear apart weak excuses with a ruthless reality check on their exam race, and assign one razor-sharp, exact mission for today. No sugarcoating.";

export function formatYesterdayAnalysisFromBriefing(
  briefing: DailyAiBriefing,
  rawReport: string,
): string {
  const missionText = briefing.actionPlan
    .map((step, idx) => `${idx + 1}. ${step}`)
    .join(' ');
  const verdictText = briefing.headline
    ? `${briefing.headline} — ${briefing.racePosition}`
    : briefing.racePosition;
  return [
    `Raw Report: ${rawReport}`,
    `Diagnosis: ${briefing.priorityDiagnosis}`,
    `Verdict: ${verdictText}`,
    `Today's Mission: ${missionText}`,
    `Closing: ${briefing.mindsetLock}`,
  ].join('\n\n');
}

export async function fetchYesterdayAiAnalysis(
  snapshot: StudentContextSnapshot,
  rawReport: string,
): Promise<{
  feedback: string;
  source: 'ai' | 'offline';
  modelUsed: string;
  fallbackReason?: string;
}> {
  const briefing = await fetchDailyAiMentorBriefing(snapshot, {
    forceRefresh: true,
    focusPrompt: YESTERDAY_GOGGINS_FOCUS_PROMPT,
  });
  return {
    feedback: formatYesterdayAnalysisFromBriefing(briefing, rawReport),
    source: briefing.source,
    modelUsed: briefing.modelUsed,
    fallbackReason: briefing.fallbackReason,
  };
}

export async function sendMentorChatMessage(
  snapshot: StudentContextSnapshot,
  messages: MentorChatTurn[],
  options?: { signal?: AbortSignal },
): Promise<{ reply: string; modelUsed: string }> {
  const apiKey = getStoredGeminiApiKey();
  const session = getAiRequestSignal();
  const cancelled = () => options?.signal?.aborted || session !== getAiRequestSignal() || !isAiMentorConfiguredAndEnabled();
  if (!apiKey) {
    throw new AiMentorError(
      'No Gemini API key configured. Add your key in Settings to activate AI Mentor chat.',
      'MISSING_KEY',
      400,
    );
  }
  if (!isAiMentorConfiguredAndEnabled()) {
    throw new AiMentorError(
      'AI Mentor is currently paused in Settings. Re-enable it to continue chatting.',
      'AI_DISABLED',
      400,
    );
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new AiMentorError(
      'You are currently offline. Reconnect to chat with the AI Mentor — your Offline Mentor telemetry remains active on the Dashboard.',
      'OFFLINE',
      503,
    );
  }

  const preferredModel = getAiMentorConfig().lastModelUsed || undefined;
  const callChat = (modelOverride: string | undefined, timeoutMs: number) =>
    fetchWithTimeout(
      `${getApiBaseUrl()}/api/ai/chat`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: options?.signal,
        body: JSON.stringify({
          apiKey,
          preferredModel: modelOverride ?? preferredModel,
          studentContext: snapshot.promptText,
          messages,
        }),
      },
      timeoutMs,
      session,
    );

  let res: Response;
  try {
    res = await callChat(undefined, 26000);
    if ((res.status === 502 || res.status === 503) && !cancelled()) {
      res = await callChat('gemini-2.5-flash-lite', 16000);
    }
  } catch (firstErr: any) {
    if (cancelled()) {
      throw new AiMentorError('Request cancelled', 'ABORTED', 499);
    }
    if (firstErr?.name === 'AbortError') {
      try {
        res = await callChat('gemini-2.5-flash-lite', 16000);
      } catch (retryErr: any) {
        if (cancelled()) {
          throw new AiMentorError('Request cancelled', 'ABORTED', 499);
        }
        if (retryErr?.name === 'AbortError') {
          throw new AiMentorError(
            'Gemini took too long to respond. Please retry — shorter prompts respond fastest.',
            'TIMEOUT',
            504,
          );
        }
        throw new AiMentorError('Could not reach Gemini right now. Please try again.', 'NETWORK_ERROR', 502);
      }
    } else {
      throw new AiMentorError('Could not reach Gemini right now. Please try again.', 'NETWORK_ERROR', 502);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (cancelled()) throw new AiMentorError('Request cancelled', 'ABORTED', 499);
  if (!res.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
    const fallbackMsg =
      res.status === 504
        ? 'Gemini took too long to respond (HTTP 504). Please retry — shorter prompts respond fastest.'
        : `AI Mentor request failed (HTTP ${res.status}).`;
    throw new AiMentorError(
      data.error || fallbackMsg,
      data.code || (res.status === 504 ? 'TIMEOUT' : 'CHAT_FAILED'),
      res.status,
    );
  }

  updateAiMentorConfig({
    lastVerifiedAt: Date.now(),
    lastModelUsed: data.modelUsed || preferredModel || 'gemini-2.5-flash',
  });

  return {
    reply: data.reply,
    modelUsed: data.modelUsed || preferredModel || 'gemini-2.5-flash',
  };
}
