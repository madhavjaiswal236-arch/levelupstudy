import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import {
  AI_CONFIG_CHANGED_EVENT,
  DailyAiBriefing,
  getAiConfigTriggerSignature,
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
    scheduleProfile,
    lifeMetrics,
    habits,
    monthlyGoals,
    loggedTasksToday,
    studentClass,
    targetExam,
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
        studentClass,
        targetExam,
        hoursStudiedToday,
        xpGainedToday,
        questionsSolved,
        accuracy,
        todos,
        history,
        practiceSessions,
        syllabus,
        backlogPlan,
        scheduleProfile,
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
      studentClass,
      targetExam,
      hoursStudiedToday,
      xpGainedToday,
      questionsSolved,
      accuracy,
      todos,
      history,
      practiceSessions,
      syllabus,
      backlogPlan,
      scheduleProfile,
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
      triggerSignature: getAiConfigTriggerSignature(),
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
  const requestIdRef = useRef(0);
  const sleepTier = snapshot.canonicalReport?.telemetry.sleepTier;

  // Keep offline fallback immediately updated whenever snapshot or Sleep Safety Firewall tier changes
  useEffect(() => {
    if (!status.isActive) {
      requestIdRef.current += 1;
      setIsLoading(false);
    }
    setBriefing((prev) =>
      prev.source === 'ai' &&
      status.isActive &&
      prev.dateKey === snapshot.dateKey &&
      (!sleepTier || prev.sleepTier === sleepTier)
        ? prev
        : offlineFallback,
    );
  }, [offlineFallback, status.isActive, snapshot.dateKey, sleepTier]);

  const loadBriefing = useCallback(
    async (forceRefresh = false, focusPrompt?: string) => {
      const reqId = ++requestIdRef.current;
      if (!status.isActive) {
        setIsLoading(false);
        setBriefing(offlineFallback);
        return offlineFallback;
      }
      setIsLoading(true);
      try {
        const result = await fetchDailyAiMentorBriefing(snapshot, { forceRefresh, focusPrompt });
        if (requestIdRef.current === reqId) {
          setBriefing(result);
        }
        return result;
      } finally {
        if (requestIdRef.current === reqId) {
          setIsLoading(false);
        }
      }
    },
    [snapshot, status.isActive, offlineFallback],
  );

  useEffect(() => {
    if (!autoFetch || !status.isActive) return;
    let cancelled = false;
    const reqId = ++requestIdRef.current;
    setIsLoading(true);
    fetchDailyAiMentorBriefing(snapshot)
      .then((res) => {
        if (!cancelled && requestIdRef.current === reqId) {
          setBriefing(res);
        }
      })
      .catch(() => {
        if (!cancelled && requestIdRef.current === reqId) {
          setBriefing(offlineFallback);
        }
      })
      .finally(() => {
        if (!cancelled && requestIdRef.current === reqId) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
      if (requestIdRef.current === reqId) {
        setIsLoading(false);
      }
    };
    // Trigger daily fetch only on key/enabled/cache-reset changes, day rollover, or sleep tier shifts (never metadata-only tick)
  }, [autoFetch, status.isActive, status.triggerSignature, snapshot.dateKey, sleepTier]);

  const refreshBriefing = useCallback(
    (focusPrompt?: string) => loadBriefing(true, focusPrompt),
    [loadBriefing],
  );

  return {
    snapshot,
    status,
    briefing,
    offlineFallback,
    isLoading,
    refreshBriefing,
  };
}
