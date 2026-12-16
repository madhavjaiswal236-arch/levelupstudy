import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import {
  AI_CONFIG_CHANGED_EVENT,
  DailyAiBriefing,
  getAiMentorConfig,
  getStoredGeminiApiKey,
  isAiMentorConfiguredAndEnabled,
} from '../lib/ai/aiConfigStore';
import {
  buildOfflineFallbackBriefing,
  fetchDailyAiMentorBriefing,
} from '../lib/ai/aiMentorClient';
import {
  buildStudentContextSnapshot,
  StudentContextSnapshot,
} from '../lib/ai/studentContextBuilder';

export function useStudentContextSnapshot(overrides?: {
  sleepOverride?: number | null;
  screenOverride?: number | null;
}): StudentContextSnapshot {
  const {
    playerName,
    xp,
    level,
    streakDays,
    dailyTarget,
    totalXpGoal,
    class11EndDate,
    appStartDate,
    hoursStudiedToday,
    xpGainedToday,
    questionsSolved,
    accuracy,
    todos,
    history,
    practiceSessions,
    syllabus,
    backlogPlan,
    lifeMetrics,
    habits,
    monthlyGoals,
    loggedTasksToday,
  } = useAppContext();

  return useMemo(
    () =>
      buildStudentContextSnapshot({
        playerName,
        xp,
        level,
        streakDays,
        dailyTarget,
        totalXpGoal,
        class11EndDate,
        appStartDate,
        hoursStudiedToday,
        xpGainedToday,
        questionsSolved,
        accuracy,
        todos,
        history,
        practiceSessions,
        syllabus,
        backlogPlan,
        lifeMetrics,
        habits,
        monthlyGoals,
        loggedTasksToday,
        sleepOverride: overrides?.sleepOverride,
        screenOverride: overrides?.screenOverride,
      }),
    [
      playerName,
      xp,
      level,
      streakDays,
      dailyTarget,
      totalXpGoal,
      class11EndDate,
      appStartDate,
      hoursStudiedToday,
      xpGainedToday,
      questionsSolved,
      accuracy,
      todos,
      history,
      practiceSessions,
      syllabus,
      backlogPlan,
      lifeMetrics,
      habits,
      monthlyGoals,
      loggedTasksToday,
      overrides?.sleepOverride,
      overrides?.screenOverride,
    ],
  );
}

export function useAiMentorStatus() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1);
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(AI_CONFIG_CHANGED_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  return useMemo(() => {
    const hasKey = getStoredGeminiApiKey().length >= 20;
    const config = getAiMentorConfig();
    return {
      hasKey,
      enabled: config.enabled,
      isActive: isAiMentorConfiguredAndEnabled(),
      lastVerifiedAt: config.lastVerifiedAt,
      lastModelUsed: config.lastModelUsed,
      tick,
    };
  }, [tick]);
}

export function useDailyAiMentor(options?: {
  autoFetch?: boolean;
  sleepOverride?: number | null;
  screenOverride?: number | null;
}) {
  const autoFetch = options?.autoFetch ?? true;
  const snapshot = useStudentContextSnapshot({
    sleepOverride: options?.sleepOverride,
    screenOverride: options?.screenOverride,
  });
  const status = useAiMentorStatus();

  const offlineFallback = useMemo(
    () =>
      buildOfflineFallbackBriefing(
        snapshot,
        status.isActive ? undefined : 'Offline Mentor active — add a Gemini API key in Settings for AI coaching',
      ),
    [snapshot, status.isActive],
  );

  const [briefing, setBriefing] = useState<DailyAiBriefing>(offlineFallback);
  const [isLoading, setIsLoading] = useState(false);
  const sleepTier = snapshot.canonicalReport?.telemetry.sleepTier;

  // Keep offline fallback immediately updated whenever snapshot changes while not using an active AI briefing
  useEffect(() => {
    setBriefing((prev) =>
      prev.source === 'ai' &&
      status.isActive &&
      prev.dateKey === snapshot.dateKey &&
      (!sleepTier || !prev.sleepTier || prev.sleepTier === sleepTier)
        ? prev
        : offlineFallback,
    );
  }, [offlineFallback, status.isActive, snapshot.dateKey, sleepTier]);

  const loadBriefing = useCallback(
    async (forceRefresh = false, focusPrompt?: string) => {
      if (!status.isActive) {
        setBriefing(offlineFallback);
        return offlineFallback;
      }
      setIsLoading(true);
      try {
        const result = await fetchDailyAiMentorBriefing(snapshot, { forceRefresh, focusPrompt });
        setBriefing(result);
        return result;
      } finally {
        setIsLoading(false);
      }
    },
    [snapshot, status.isActive, offlineFallback],
  );

  useEffect(() => {
    if (!autoFetch || !status.isActive) return;
    let cancelled = false;
    setIsLoading(true);
    fetchDailyAiMentorBriefing(snapshot)
      .then((res) => {
        if (!cancelled) setBriefing(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
      setIsLoading(false);
    };
    // Trigger daily fetch when day changes, sleep tier shifts, or AI config toggles/updates
  }, [autoFetch, status.isActive, status.tick, snapshot.dateKey, sleepTier]);

  return {
    snapshot,
    status,
    briefing,
    offlineFallback,
    isLoading,
    refreshBriefing: (focusPrompt?: string) => loadBriefing(true, focusPrompt),
  };
}
