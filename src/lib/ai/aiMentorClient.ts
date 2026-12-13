import {
  cleanClientApiKey,
  DailyAiBriefing,
  getAiMentorConfig,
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
  if (snapshot.tasksSummary.pendingToday.length > 0) {
    const topTasks = snapshot.tasksSummary.pendingToday
      .slice(0, 2)
      .map((t) => t.text)
      .join(' & ');
    actionPlan.push(`Finish your priority pending work today: ${topTasks}.`);
  }
  const weakSub = snapshot.syllabusSummary.subjects.find((s) => s.weakChapters.length > 0);
  if (weakSub) {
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

export async function testGeminiApiKey(apiKey: string): Promise<{ ok: true; modelUsed: string }> {
  const cleaned = cleanClientApiKey(apiKey);
  if (cleaned.length < 20) {
    throw new AiMentorError('Gemini API key looks too short. Paste your full key from Google AI Studio.', 'MISSING_KEY', 400);
  }

  const res = await fetch(`${getApiBaseUrl()}/api/ai/test`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Gemini-Api-Key': cleaned,
    },
    body: JSON.stringify({ apiKey: cleaned }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const detailSuffix = data.details ? ` (${data.details})` : '';
    throw new AiMentorError(
      `${data.error || `Could not validate Gemini API key (HTTP ${res.status}).`}${detailSuffix}`,
      data.code || 'VALIDATION_FAILED',
      res.status,
    );
  }

  updateAiMentorConfig({
    lastVerifiedAt: Date.now(),
    lastModelUsed: data.modelUsed || 'gemini-2.5-flash',
  });

  return { ok: true, modelUsed: data.modelUsed || 'gemini-2.5-flash' };
}

export async function fetchDailyAiMentorBriefing(
  snapshot: StudentContextSnapshot,
  options?: { forceRefresh?: boolean; focusPrompt?: string },
): Promise<DailyAiBriefing> {
  const apiKey = getStoredGeminiApiKey();

  if (!isAiMentorConfiguredAndEnabled() || !apiKey) {
    return buildOfflineFallbackBriefing(snapshot, 'AI Mentor key not connected — running Offline Mentor');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return buildOfflineFallbackBriefing(snapshot, 'Offline — running deterministic Offline Mentor');
  }

  if (!options?.forceRefresh && !options?.focusPrompt) {
    const cached = getCachedDailyBriefing(snapshot.dateKey);
    if (cached) {
      return cached;
    }
  }

  try {
    const preferredModel = getAiMentorConfig().lastModelUsed || undefined;
    const callMentor = (modelOverride?: string) =>
      fetch(`${getApiBaseUrl()}/api/ai/mentor`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gemini-Api-Key': apiKey,
        },
        body: JSON.stringify({
          apiKey,
          preferredModel: modelOverride ?? preferredModel,
          studentContext: snapshot.promptText,
          focusPrompt: options?.focusPrompt,
        }),
      });

    let res = await callMentor();
    if (res.status === 504 || res.status === 502 || res.status === 503) {
      res = await callMentor('gemini-2.5-flash-lite');
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason =
        res.status === 504
          ? 'Gemini timed out (HTTP 504) — Offline Mentor fallback active'
          : data.error || `Gemini unavailable (HTTP ${res.status}) — Offline Mentor fallback active`;
      return buildOfflineFallbackBriefing(snapshot, reason);
    }

    const briefing: DailyAiBriefing = {
      headline: String(data.headline || 'Own the Mirror. Execute Today.'),
      racePosition: String(data.racePosition || ''),
      priorityDiagnosis: String(data.priorityDiagnosis || ''),
      actionPlan: Array.isArray(data.actionPlan) ? data.actionPlan.map(String) : [],
      mindsetLock: String(data.mindsetLock || ''),
      fullBriefing: String(data.fullBriefing || ''),
      modelUsed: String(data.modelUsed || preferredModel || 'gemini-2.5-flash'),
      generatedAt: Date.now(),
      dateKey: snapshot.dateKey,
      source: 'ai',
    };

    saveCachedDailyBriefing(briefing);
    updateAiMentorConfig({
      lastVerifiedAt: Date.now(),
      lastModelUsed: briefing.modelUsed,
    });

    return briefing;
  } catch {
    return buildOfflineFallbackBriefing(snapshot, 'Network unreachable — Offline Mentor fallback active');
  }
}

export async function sendMentorChatMessage(
  snapshot: StudentContextSnapshot,
  messages: MentorChatTurn[],
): Promise<{ reply: string; modelUsed: string }> {
  const apiKey = getStoredGeminiApiKey();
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
  const callChat = (modelOverride?: string) =>
    fetch(`${getApiBaseUrl()}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gemini-Api-Key': apiKey,
      },
      body: JSON.stringify({
        apiKey,
        preferredModel: modelOverride ?? preferredModel,
        studentContext: snapshot.promptText,
        messages,
      }),
    });

  let res = await callChat();
  if (res.status === 504 || res.status === 502 || res.status === 503) {
    res = await callChat('gemini-2.5-flash-lite');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.reply !== 'string') {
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
