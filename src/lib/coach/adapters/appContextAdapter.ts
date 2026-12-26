// src/lib/coach/adapters/appContextAdapter.ts
/**
 * Adapter Layer: Maps AppContext state shapes into pure Cognitive Mentor Engine inputs.
 * Ensures the engine has ZERO dependencies on React, hooks, or AppContext internals.
 */

import type {
  CoachInput,
  DayRecord,
  PracticeSessionExt,
  DayType,
  ISODate,
  QuestionType,
  ErrorCounts,
} from "../types";

export interface AppContextDataPayload {
  today?: ISODate;
  hoursStudiedToday?: number;
  sleepLastNight?: number | null;
  screenToday?: number | null;
  targetSleepHours?: number;
  examDate?: ISODate;
  history?: Array<{
    date: string;
    hoursStudied: number;
    xpEarned: number;
    completedTasks?: any[];
    plannedTasks?: any[];
    screenTime?: number;
    sleepTime?: number;
    isMissed?: boolean;
    aiFeedback?: string;
  }>;
  practiceSessions?: Array<{
    id?: string;
    date: string;
    subject: string;
    chapter: string;
    attempted: number;
    correct: number;
    timeSpent: number;
    mistakes?: string[];
    errorCounts?: Partial<ErrorCounts>;
    confidencePre?: number;
    perceivedDifficulty?: 1 | 2 | 3 | 4 | 5;
    questionType?: QuestionType;
    difficultyTier?: 1 | 2 | 3;
    timed?: boolean;
  }>;
  scheduleProfile?: Record<string, DayType>;
  usualWakeTime?: string;
  distressSignalLogged?: boolean;
}

export function inferDayTypeFromDate(
  dateStr: string,
  profile?: Record<string, DayType>,
): DayType {
  const ymd = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0)
    : new Date(dateStr);
  const dayIndex = isNaN(d.getTime()) ? new Date().getDay() : d.getDay();
  const dayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  const name = dayNames[dayIndex];

  if (profile && profile[name]) {
    return profile[name];
  }

  // Default baseline JEE rhythm:
  // Mon-Fri: Coaching / School
  // Sat: Full Study Day
  // Sun: Full Study Day / Review
  if (dayIndex === 0) return "FULL_STUDY_DAY";
  if (dayIndex === 6) return "FULL_STUDY_DAY";
  return "COACHING_DAY";
}

function toSafeDateStr(raw: unknown, fallback: string): string {
  if (!raw) return fallback;
  if (typeof raw === "string") {
    return raw.includes("T") ? raw.split("T")[0] : raw.slice(0, 10);
  }
  if (typeof (raw as any)?.toDate === "function") {
    try {
      return (raw as any).toDate().toISOString().split("T")[0];
    } catch {
      return fallback;
    }
  }
  if (typeof (raw as any)?.seconds === "number") {
    return new Date((raw as any).seconds * 1000).toISOString().split("T")[0];
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString().split("T")[0];
  }
  return fallback;
}

export function adaptAppContextToCoachInput(
  payload: AppContextDataPayload,
  nowDateStr?: ISODate,
): CoachInput {
  const defaultToday = new Date().toISOString().split("T")[0];
  const today = toSafeDateStr(payload.today || nowDateStr, defaultToday);

  const dayType = inferDayTypeFromDate(today, payload.scheduleProfile);

  const rawHistory = Array.isArray(payload.history) ? payload.history : [];
  const dailyHistory: DayRecord[] = rawHistory.map((h) => {
    const rawDate = toSafeDateStr(h.date, today);
    const hDayType = inferDayTypeFromDate(rawDate, payload.scheduleProfile);

    return {
      date: rawDate,
      dayType: hDayType,
      hours: h.isMissed ? null : typeof h.hoursStudied === "number" && Number.isFinite(h.hoursStudied) ? Math.max(0, h.hoursStudied) : null,
      sleep: typeof h.sleepTime === "number" && Number.isFinite(h.sleepTime) && h.sleepTime >= 0 ? h.sleepTime : null,
      screen: typeof h.screenTime === "number" && Number.isFinite(h.screenTime) && h.screenTime >= 0 ? h.screenTime : null,
      xp: Number.isFinite(h.xpEarned) ? Math.max(0, h.xpEarned) : 0,
      completedTasksCount: Array.isArray(h.completedTasks) ? h.completedTasks.length : 0,
      plannedTasksCount: Array.isArray(h.plannedTasks) ? h.plannedTasks.length : 0,
    };
  });

  const practiceSessions: PracticeSessionExt[] = (Array.isArray(payload.practiceSessions) ? payload.practiceSessions : []).map((p) => {
    const rawDate = toSafeDateStr(p.date, today);
    const safeAttempted = Number.isFinite(p.attempted) ? Math.max(0, Math.floor(p.attempted)) : 0;
    const safeCorrect = Number.isFinite(p.correct)
      ? Math.min(safeAttempted, Math.max(0, Math.floor(p.correct)))
      : 0;
    return {
      id: p.id,
      date: rawDate,
      subject: p.subject as any,
      chapter: p.chapter,
      attempted: safeAttempted,
      correct: safeCorrect,
      timeSpent: Number.isFinite(p.timeSpent) ? Math.max(0, p.timeSpent) : 0,
      mistakes: p.mistakes,
      errorCounts: p.errorCounts,
      confidencePre: p.confidencePre,
      perceivedDifficulty: p.perceivedDifficulty,
      questionType: p.questionType || "MCQ",
      difficultyTier: p.difficultyTier || 2,
      timed: p.timed,
    };
  });

  return {
    today,
    dayType,
    hoursToday: Number.isFinite(payload.hoursStudiedToday) ? Math.max(0, payload.hoursStudiedToday as number) : 0,
    sleepLastNight: typeof payload.sleepLastNight === "number" && Number.isFinite(payload.sleepLastNight) ? Math.max(0, payload.sleepLastNight) : null,
    screenToday: typeof payload.screenToday === "number" && Number.isFinite(payload.screenToday) ? Math.max(0, payload.screenToday) : null,
    targetSleepHours: typeof payload.targetSleepHours === "number" && Number.isFinite(payload.targetSleepHours) ? payload.targetSleepHours : 6.0,
    examDate: payload.examDate,
    dailyHistory,
    practiceSessions,
    scheduleProfile: payload.scheduleProfile,
    usualWakeTime: payload.usualWakeTime,
    distressSignalLogged: payload.distressSignalLogged,
  };
}
