import { generateDeterministicCoachReport } from '../coach/engine';
import type { DeterministicCoachReport, CoachReport } from '../coach/types';
import type { StudentScheduleProfile } from '../coach/student-model/profile';
import {
  computeDaysRemaining,
  computeRequiredDailyHours,
  MAX_ACHIEVABLE_DAILY_HOURS,
} from '../goalPresets';
import { getLocalDateString, getRankInfo, isCurrentDayTask } from '../utils';
import type {
  Chapter,
  Habit,
  LifeMetric,
  MonthlyGoal,
  PlayHistoryEntry,
  PracticeSession,
  SyllabusData,
  Todo,
  BacklogPlan,
} from '../../context/AppContext';

export interface StudentTelemetryInput {
  playerName: string;
  xp: number;
  level: number;
  streakDays: number;
  dailyTarget: number;
  totalXpGoal: number;
  class11EndDate?: string;
  appStartDate?: string;
  studentClass?: string | null;
  targetExam?: string | null;
  hoursStudiedToday: number;
  xpGainedToday: number;
  questionsSolved: number;
  accuracy: number;
  todos: Todo[];
  history: PlayHistoryEntry[];
  practiceSessions: PracticeSession[];
  syllabus: SyllabusData;
  backlogPlan?: BacklogPlan | null;
  scheduleProfile?: StudentScheduleProfile;
  lifeMetrics?: LifeMetric[];
  habits?: Habit[];
  monthlyGoals?: MonthlyGoal[];
  loggedTasksToday?: any[];
  todayDateStr?: string;
  sleepOverride?: number | null;
  screenOverride?: number | null;
  yesterdayRecap?: {
    dateKey: string;
    hoursStudied: number;
    xpEarned: number;
    sleepTime: number;
    screenTime: number;
    completedTasks: string[];
    incompleteTasks: string[];
    absentReasons: Array<{ date: string; reason: string }>;
  };
}

export interface SubjectSyllabusSummary {
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'Biology';
  totalChapters: number;
  completedChapters: number;
  inProgressChapters: number;
  notStartedChapters: number;
  avgMastery: number;
  avgAccuracy: number;
  weakChapters: string[];
  highPriorityUnfinished: string[];
}

export interface StudentContextSnapshot {
  dateKey: string;
  raceMetrics: {
    daysRemaining: number;
    targetDate: string;
    totalXp: number;
    totalXpGoal: number;
    xpRemaining: number;
    goalCompletionPct: number;
    requiredDailyHours: number;
    avgDailyHours7d: number;
    paceGapHoursPerDay: number;
    paceStatus: 'AHEAD' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL_DEFICIT';
  };
  syllabusSummary: {
    overallCompletionPct: number;
    totalChapters: number;
    completedChapters: number;
    subjects: SubjectSyllabusSummary[];
  };
  tasksSummary: {
    pendingToday: Todo[];
    completedToday: Todo[];
    overdue: Todo[];
    recentlyCompleted: Todo[];
  };
  backlogSummary: {
    active: boolean;
    title: string;
    remainingChapters: number;
    totalChapters: number;
    dailyHoursTarget: number;
    backlogTasksPending: number;
    backlogTasksCompleted: number;
  };
  deterministicReport: DeterministicCoachReport;
  canonicalReport: CoachReport | undefined;
  promptText: string;
  quickPrompts: string[];
}

function isChapterComplete(ch: Chapter): boolean {
  const s = (ch.status || '').toLowerCase();
  return s === 'green' || s === 'mastered' || s === 'completed' || (ch.mastery ?? 0) >= 80;
}

function isChapterInProgress(ch: Chapter): boolean {
  if (isChapterComplete(ch)) return false;
  const s = (ch.status || '').toLowerCase();
  return (
    s === 'yellow' ||
    s === 'amber' ||
    s === 'orange' ||
    s === 'in_progress' ||
    (ch.mastery ?? 0) > 0 ||
    (ch.lectures ?? 0) > 0 ||
    (ch.pyq ?? 0) > 0
  );
}

function sanitizePromptField(value: unknown, maxLen = 140): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/---+/g, '—')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function fmtPct(value: unknown): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const pct = n >= 0 && n <= 1 ? n * 100 : n;
  return `${Math.round(Math.min(100, Math.max(0, pct)))}%`;
}

function summarizeSyllabus(
  syllabus?: SyllabusData,
  targetExam?: string | null,
): StudentContextSnapshot['syllabusSummary'] {
  const hasBiology = Array.isArray(syllabus?.Biology) && syllabus!.Biology!.length > 0;
  const subjects: ('Physics' | 'Chemistry' | 'Mathematics' | 'Biology')[] =
    targetExam === 'NEET' && hasBiology
      ? ['Physics', 'Chemistry', 'Biology']
      : hasBiology && targetExam === 'NEET'
        ? ['Physics', 'Chemistry', 'Biology']
        : ['Physics', 'Chemistry', 'Mathematics'];
  let totalAll = 0;
  let completedAll = 0;

  const subjectSummaries: SubjectSyllabusSummary[] = subjects.map((subject) => {
    const list: Chapter[] = Array.isArray(syllabus?.[subject]) ? syllabus[subject]! : [];
    const totalChapters = list.length;
    let completedChapters = 0;
    let inProgressChapters = 0;
    let masterySum = 0;
    let accSum = 0;
    let accCount = 0;
    const weakChapters: string[] = [];
    const highPriorityUnfinished: string[] = [];

    for (const ch of list) {
      const m = Number.isFinite(ch.mastery) ? ch.mastery : 0;
      masterySum += m;
      const attemptedOrStarted =
        isChapterInProgress(ch) || isChapterComplete(ch) || (ch.pyq ?? 0) > 0;
      if (Number.isFinite(ch.accuracy) && (ch.accuracy > 0 || (ch.accuracy === 0 && attemptedOrStarted))) {
        accSum += ch.accuracy;
        accCount++;
      }

      if (isChapterComplete(ch)) {
        completedChapters++;
      } else {
        if (isChapterInProgress(ch)) {
          inProgressChapters++;
          if ((Number.isFinite(ch.accuracy) && ch.accuracy >= 0 && ch.accuracy < 65) || (ch.backlog ?? 0) > 0 || m < 45) {
            weakChapters.push(`${sanitizePromptField(ch.name, 60)} (Tier ${ch.tier}, mastery ${Math.round(m)}%, acc ${Math.round(ch.accuracy || 0)}%)`);
          }
        } else if ((ch.backlog ?? 0) > 0) {
          weakChapters.push(`${sanitizePromptField(ch.name, 60)} (Tier ${ch.tier}, not started, backlog ${ch.backlog})`);
        }
        if ((ch.tier === 'S' || ch.tier === 'A') && !isChapterComplete(ch)) {
          highPriorityUnfinished.push(`${sanitizePromptField(ch.name, 60)} (Tier ${ch.tier}, ${Math.round(m)}%)`);
        }
      }
    }

    totalAll += totalChapters;
    completedAll += completedChapters;

    return {
      subject,
      totalChapters,
      completedChapters,
      inProgressChapters,
      notStartedChapters: Math.max(0, totalChapters - completedChapters - inProgressChapters),
      avgMastery: totalChapters > 0 ? Math.round(masterySum / totalChapters) : 0,
      avgAccuracy: accCount > 0 ? Math.round(accSum / accCount) : 0,
      weakChapters: weakChapters.slice(0, 5),
      highPriorityUnfinished: highPriorityUnfinished.slice(0, 5),
    };
  });

  return {
    overallCompletionPct: totalAll > 0 ? Math.round((completedAll / totalAll) * 100) : 0,
    totalChapters: totalAll,
    completedChapters: completedAll,
    subjects: subjectSummaries,
  };
}

export function buildStudentContextSnapshot(input: StudentTelemetryInput): StudentContextSnapshot {
  const dateKey = input.todayDateStr || getLocalDateString();
  const activeTodos = (input.todos || []).filter((t) => t && !t.isDeleted);
  const history = Array.isArray(input.history) ? input.history : [];
  const practiceSessions = Array.isArray(input.practiceSessions) ? input.practiceSessions : [];
  const latestHistory = history.length > 0 ? history[history.length - 1] : null;
  const lifeArr = Array.isArray(input.lifeMetrics) ? input.lifeMetrics : [];
  const todayLife = lifeArr.find((m) => m && m.date === dateKey) || null;
  const todayHistory = history.find((h) => h && typeof h.date === 'string' && h.date.startsWith(dateKey)) || null;
  const latestLife = todayLife || (lifeArr.length > 0 ? lifeArr[lifeArr.length - 1] : null);

  const isMetric = (v: unknown, min = 0, max = 24): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

  const effectiveSleep = isMetric(input.sleepOverride)
    ? input.sleepOverride
    : isMetric(todayLife?.sleep)
      ? todayLife!.sleep
      : isMetric(todayHistory?.sleepTime)
        ? todayHistory!.sleepTime
        : isMetric(latestHistory?.sleepTime) && latestHistory!.sleepTime > 0
          ? latestHistory!.sleepTime
          : isMetric(latestLife?.sleep) && latestLife!.sleep > 0
            ? latestLife!.sleep
            : 7.0;

  const effectiveScreen = isMetric(input.screenOverride)
    ? input.screenOverride
    : isMetric(todayLife?.screenTime)
      ? todayLife!.screenTime
      : isMetric(todayHistory?.screenTime)
        ? todayHistory!.screenTime
        : isMetric(latestHistory?.screenTime)
          ? latestHistory!.screenTime
          : isMetric(latestLife?.screenTime)
            ? latestLife!.screenTime
            : 2.0;

  // Partition tasks cleanly
  const todayTodos = activeTodos.filter((t) => isCurrentDayTask(t, dateKey));
  const completedToday = todayTodos.filter((t) => t.completed);
  // A rolled personal task is still actionable today, but list it only once in the dossier.
  const overdue = activeTodos.filter((t) => {
    if (t.completed) return false;
    const due = t.dateScheduled || t.startTime?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    return Boolean(due && due < dateKey);
  });
  const overdueIds = new Set(overdue.map((t) => String(t.id)));
  const pendingToday = todayTodos.filter((t) => !t.completed && !overdueIds.has(String(t.id)));
  const recentlyCompleted = activeTodos
    .filter((t) => t.completed)
    .sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0))
    .slice(0, 12);

  // 1. Run full 14-stage deterministic cognitive mentor engine (80+ metrics/signals)
  const deterministicReport = generateDeterministicCoachReport({
    date: dateKey,
    scheduleProfile: input.scheduleProfile,
    today: dateKey,
    hours: input.hoursStudiedToday || 0,
    sleep: effectiveSleep,
    screenTime: effectiveScreen,
    completedTasks: completedToday,
    plannedTasks: todayTodos,
    practiceSessions,
    xpEarned: input.xpGainedToday || 0,
    targetXp: input.dailyTarget || 1000,
    level: input.level || 1,
    streakDays: input.streakDays || 0,
    history,
    syllabus: input.syllabus,
    accuracy: input.accuracy || 0,
    loggedTasksToday: input.loggedTasksToday || [],
    examDate: input.class11EndDate,
  });

  const canonicalReport = deterministicReport.coachReport;

  // 2. Exam Race Position & Pace Math (anchored deterministically to logical dateKey)
  const dateKeyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  const fallbackTargetYear = dateKeyMatch
    ? (Number(dateKeyMatch[2]) <= 3 ? Number(dateKeyMatch[1]) : Number(dateKeyMatch[1]) + 1)
    : new Date().getFullYear() + 1;
  const refNowMs = dateKeyMatch
    ? new Date(
        Number(dateKeyMatch[1]),
        Number(dateKeyMatch[2]) - 1,
        Number(dateKeyMatch[3]),
        12,
        0,
        0,
        0,
      ).getTime()
    : Date.now();
  const cleanEndDate = typeof input.class11EndDate === 'string' ? input.class11EndDate.trim() : '';
  const targetDate = cleanEndDate || `${fallbackTargetYear}-04-01`;
  const daysRemaining = computeDaysRemaining(targetDate, refNowMs);
  const totalXp = Math.max(0, Math.round(input.xp || 0));
  const totalXpGoal = Math.max(1000, Math.round(input.totalXpGoal || 800000));
  const xpRemaining = Math.max(0, totalXpGoal - totalXp);
  const goalCompletionPct = Math.min(100, Math.round((totalXp / totalXpGoal) * 1000) / 10);
  const requiredDailyHours = Math.min(
    MAX_ACHIEVABLE_DAILY_HOURS,
    Number(computeRequiredDailyHours(totalXpGoal, totalXp, daysRemaining).toFixed(2)),
  );

  const recent7 = history.slice(-7);
  const recentHoursList = recent7
    .map((h) => (typeof h.hoursStudied === 'number' && Number.isFinite(h.hoursStudied) ? h.hoursStudied : 0));
  const safeHoursToday =
    typeof input.hoursStudiedToday === 'number' && Number.isFinite(input.hoursStudiedToday) && input.hoursStudiedToday >= 0
      ? input.hoursStudiedToday
      : 0;
  const avgDailyHours7d =
    recentHoursList.length > 0
      ? Number((recentHoursList.reduce((a, b) => a + b, 0) / recentHoursList.length).toFixed(2))
      : Number(safeHoursToday.toFixed(2));

  const paceGapHoursPerDay = Number((avgDailyHours7d - requiredDailyHours).toFixed(2));
  const paceStatus: StudentContextSnapshot['raceMetrics']['paceStatus'] =
    paceGapHoursPerDay >= 0.5
      ? 'AHEAD'
      : paceGapHoursPerDay >= -0.75
        ? 'ON_TRACK'
        : paceGapHoursPerDay >= -2.5
          ? 'BEHIND'
          : 'CRITICAL_DEFICIT';

  // 3. Syllabus Summary (includes Biology for NEET)
  const syllabusSummary = summarizeSyllabus(input.syllabus, input.targetExam);

  // 4. Tracker 360 Backlog Summary
  const backlogTasks = activeTodos.filter((t) => t.isBacklogTask);
  const backlogTasksPending = backlogTasks.filter((t) => !t.completed).length;
  const backlogTasksCompleted = backlogTasks.filter((t) => t.completed).length;
  const planChapters = Array.isArray((input.backlogPlan as any)?.subjects)
    ? (input.backlogPlan as any).subjects.flatMap((s: any) =>
        Array.isArray(s?.chapters) ? s.chapters : [],
      )
    : Array.isArray((input.backlogPlan as any)?.chapters)
      ? (input.backlogPlan as any).chapters
      : [];
  const remainingPlanChapters = planChapters.filter(
    (c: any) => !c?.completed && String(c?.status || '').toUpperCase() !== 'COMPLETED',
  ).length;
  const targetDailyMinutes = Number(input.backlogPlan?.settings?.targetDailyMinutes || 0);
  const dailyHoursTarget =
    targetDailyMinutes > 0
      ? Number((targetDailyMinutes / 60).toFixed(1))
      : Number((input.backlogPlan as any)?.dailyHours || 0);

  const backlogSummary = {
    active: Boolean(input.backlogPlan || backlogTasks.length > 0),
    title:
      (input.backlogPlan as any)?.name ||
      (input.backlogPlan as any)?.title ||
      (input.backlogPlan?.settings?.deadlineDate
        ? `Tracker 360 Roadmap (by ${input.backlogPlan.settings.deadlineDate})`
        : 'Tracker 360 Roadmap'),
    remainingChapters: remainingPlanChapters,
    totalChapters: planChapters.length,
    dailyHoursTarget,
    backlogTasksPending,
    backlogTasksCompleted,
  };

  // 5. Recent Practice Sessions (latest 10)
  const recentPractice = [...practiceSessions]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 10);

  // 6. Habits & Monthly Goals
  const activeHabits = (input.habits || []).slice(0, 10);
  const activeGoals = (input.monthlyGoals || []).slice(0, 10);

  const rankInfo = getRankInfo(input.level || 1, input.targetExam);
  const exp = deterministicReport.explanation;

  // Build compact, high-signal structured telemetry dossier for Gemini
  const profileParts = [
    input.studentClass ? `CLASS: ${input.studentClass}` : null,
    input.targetExam ? `TARGET EXAM: ${input.targetExam}` : null,
  ].filter(Boolean);
  const profileSuffix = profileParts.length > 0 ? ` | ${profileParts.join(' | ')}` : '';
  const safePlayerName = sanitizePromptField(input.playerName || 'Aspirant', 60) || 'Aspirant';
  const lines: string[] = [
    `DATE: ${dateKey} | STUDENT: ${safePlayerName} | RANK: ${rankInfo.title} (Level ${Math.min(100, input.level || 1)})${profileSuffix}`,
    `XP: ${totalXp.toLocaleString()} / ${totalXpGoal.toLocaleString()} (${goalCompletionPct}%) | XP TODAY: +${Math.round(input.xpGainedToday || 0)} | DAILY TARGET: ${input.dailyTarget} | STREAK: ${input.streakDays} days`,
    `TODAY: Study ${Number(input.hoursStudiedToday || 0).toFixed(2)}h | Sleep ${effectiveSleep}h | Screen ${effectiveScreen}h | Total Questions Solved: ${input.questionsSolved} | Overall Accuracy: ${Math.round(input.accuracy || 0)}%`,
  ];

  // Dedicated missed/absent day reason log (last 30 entries) so excuses and gap patterns are never hidden
  const missedHistoryEntries = history
    .slice(-30)
    .filter((h) => h && (h.isMissed || (typeof h.missedReason === 'string' && h.missedReason.trim().length > 0)))
    .map((h) => ({
      date: String(h.date || '').split('T')[0],
      reason: sanitizePromptField(h.missedReason || 'Unaccounted absence', 160),
    }));

  // Keep Yesterday's Analysis Target right after the header so server context caps (e.g. 12,000 chars) never truncate it
  if (input.yesterdayRecap) {
    const yr = input.yesterdayRecap;
    const dedupAbsent = new Map<string, string>();
    for (const entry of missedHistoryEntries) {
      if (entry.date) dedupAbsent.set(entry.date, entry.reason);
    }
    for (const entry of yr.absentReasons || []) {
      const d = String(entry?.date || '').split('T')[0];
      if (d) {
        dedupAbsent.set(d, sanitizePromptField(entry?.reason || 'Unaccounted absence', 160));
      }
    }

    lines.push('', "--- YESTERDAY'S ANALYSIS TARGET ---");
    lines.push(
      `Yesterday (${sanitizePromptField(yr.dateKey, 20)}): Study ${Number(yr.hoursStudied || 0).toFixed(1)}h | XP +${Math.round(yr.xpEarned || 0)} | Sleep ${Number(yr.sleepTime || 0).toFixed(2)}h | Screen ${Number(yr.screenTime || 0).toFixed(2)}h | Tasks ${yr.completedTasks.length}/${yr.completedTasks.length + yr.incompleteTasks.length}`,
    );
    lines.push(
      `Yesterday Completed Tasks (${yr.completedTasks.length}): ${
        yr.completedTasks.length > 0
          ? yr.completedTasks.slice(0, 12).map((t) => sanitizePromptField(t, 90)).join(' | ')
          : 'None'
      }`,
    );
    lines.push(
      `Yesterday Incomplete / Missed Tasks (${yr.incompleteTasks.length}): ${
        yr.incompleteTasks.length > 0
          ? yr.incompleteTasks.slice(0, 12).map((t) => sanitizePromptField(t, 90)).join(' | ')
          : 'None'
      }`,
    );
    if (dedupAbsent.size > 0) {
      lines.push(
        `ABSENT / MISSED DAY REASONS REPORTED (${dedupAbsent.size}): ${Array.from(dedupAbsent.entries())
          .slice(-12)
          .map(([d, r]) => `${sanitizePromptField(d, 20)}: "${r}"`)
          .join(' | ')}`,
      );
    } else {
      lines.push('ABSENT / MISSED DAY REASONS REPORTED (0): No missed-day excuses recorded.');
    }
  }

  lines.push(
    '',
    '--- RACE POSITION & EXAM COUNTDOWN ---',
    `Target Exam Date: ${targetDate} (${daysRemaining} days left) | Journey Start: ${input.appStartDate || 'Unset'}`,
    xpRemaining <= 0
      ? `Required Daily Study Pace: 0h/day (Goal Achieved / Maintenance Mode) | Actual 7-Day Avg Pace: ${avgDailyHours7d}h/day`
      : `Required Daily Study Pace: ${requiredDailyHours}h/day | Actual 7-Day Avg Pace: ${avgDailyHours7d}h/day | Pace Gap: ${paceGapHoursPerDay >= 0 ? '+' : ''}${paceGapHoursPerDay}h/day (${paceStatus})`,
    `XP Remaining to Goal: ${xpRemaining.toLocaleString()} XP`,
    '',
    '--- 14-STAGE DETERMINISTIC COGNITIVE ENGINE TELEMETRY (80+ SIGNALS) ---',
    `Multi-State Classification: Performance=${exp.states.performance}, Trend=${exp.states.trend}, Planning=${exp.states.planning}, Practice=${exp.states.practice}, Recovery=${exp.states.recovery}, Screen=${exp.states.screen}, StreakJustBroke=${exp.states.streakContext.justBroke}`,
    `Severity Axes (0-10): Overall=${exp.severity.overall}, Perf=${exp.severity.axes.performance}, Trend=${exp.severity.axes.trend}, Recovery=${exp.severity.axes.recovery}, Screen=${exp.severity.axes.screen}, Planning=${exp.severity.axes.planning}, Practice=${exp.severity.axes.practice} | HealthCritical=${exp.severity.isHealthCritical}`,
    `Priority Resolution: Primary=${exp.priority.primaryFocus}, Secondary=${exp.priority.secondaryFocus || 'none'} | Reason: ${sanitizePromptField(exp.priority.reason, 180)}`,
    `Baseline (dataPoints=${exp.baseline.dataPoints}, conf=${exp.baseline.confidence}): AvgHours=${exp.baseline.avgHours}h, AvgSleep=${exp.baseline.avgSleep}h, AvgScreen=${exp.baseline.avgScreen}h, AvgCompletion=${fmtPct(exp.baseline.avgCompletionRate)}`,
    `Derived Today: Questions=${exp.derivedMetrics.totalQuestions}, Correct=${exp.derivedMetrics.totalCorrect}, Acc=${Math.round(exp.derivedMetrics.accuracyOverall)}%, Output/hr=${exp.derivedMetrics.outputPerHour}, LectureRatio=${fmtPct(exp.derivedMetrics.lectureRatio)}, PracticeRatio=${fmtPct(exp.derivedMetrics.practiceRatio)}, TaskCompletion=${fmtPct(exp.derivedMetrics.taskCompletionRate)}, HighPriorityCompletion=${fmtPct(exp.derivedMetrics.highPriorityCompletionRate)}, WeakestSubject=${exp.derivedMetrics.weakestSubject || 'none'}, NeglectedSubjects=${exp.derivedMetrics.neglectedSubjects.join(', ') || 'none'}`,
    `Temporal Trends: HoursSlope=${exp.trends.hoursSlope} (${exp.trends.hoursDirection}, ${exp.trends.consecutiveTrendDays}d), SleepDebt7d=${exp.trends.sleepDebt7d}h, ScreenEscalating=${exp.trends.screenEscalating}, Volatility=${exp.trends.hoursVolatility}`,
  );

  if (canonicalReport) {
    lines.push(
      `Canonical Sleep Safety Firewall: Tier=${canonicalReport.telemetry.sleepTier} | RecoveryOnly=${canonicalReport.meta.recoveryOnly} | SleepDebt7d=${canonicalReport.telemetry.sleepDebt7d}h | CognitiveYieldToday=${canonicalReport.telemetry.cognitiveYieldToday}h | 7dCoverage=${Math.round(canonicalReport.telemetry.coverageRatio7d * 100)}% | Disengaged=${canonicalReport.telemetry.disengaged}`,
      `Canonical Trajectory: ${canonicalReport.pattern.trajectory} (slope=${canonicalReport.pattern.slope7d}, conf=${canonicalReport.pattern.confidence}) — ${sanitizePromptField(canonicalReport.pattern.summary, 220)}`,
      `Primary Diagnostic Hypothesis: [${canonicalReport.hypothesis.id}] (conf=${canonicalReport.hypothesis.confidence}, sev=${canonicalReport.hypothesis.severity}) — ${sanitizePromptField(canonicalReport.hypothesis.claim, 220)}`,
      `Supporting Evidence: ${canonicalReport.hypothesis.supporting.map((e) => `${sanitizePromptField(e.label, 60)}=${sanitizePromptField(e.value, 80)}`).join(' | ') || 'none'}`,
      `Contradicting Evidence: ${canonicalReport.hypothesis.contradicting.map((e) => `${sanitizePromptField(e.label, 60)}=${sanitizePromptField(e.value, 80)}`).join(' | ') || 'none'}`,
      `Deterministic Mission Assigned: [${canonicalReport.mission.id}] ${sanitizePromptField(canonicalReport.mission.title, 100)} (${canonicalReport.mission.kind}) — ${sanitizePromptField(canonicalReport.mission.ifThen, 220)}`,
    );
  }

  lines.push(
    `Offline Mentor Raw Verdict: ${sanitizePromptField(deterministicReport.verdict, 260)}`,
    `Offline Mentor Diagnosis: ${sanitizePromptField(deterministicReport.diagnosis, 360)}`,
    '',
    '--- SYLLABUS COMPLETION STATUS ---',
    `Overall Syllabus: ${syllabusSummary.completedChapters}/${syllabusSummary.totalChapters} chapters mastered (${syllabusSummary.overallCompletionPct}%)`,
  );

  for (const s of syllabusSummary.subjects) {
    lines.push(
      `${s.subject}: ${s.completedChapters}/${s.totalChapters} done, ${s.inProgressChapters} in progress, ${s.notStartedChapters} not started | Avg Mastery ${s.avgMastery}% | Avg Acc ${s.avgAccuracy}%`,
    );
    if (s.weakChapters.length > 0) {
      lines.push(`  Weak ${s.subject} chapters: ${s.weakChapters.join('; ')}`);
    }
    if (s.highPriorityUnfinished.length > 0) {
      lines.push(`  High-yield unfinished ${s.subject}: ${s.highPriorityUnfinished.join('; ')}`);
    }
  }

  lines.push('', '--- TASKS: PENDING, OVERDUE & RECENTLY COMPLETED ---');
  lines.push(
    `Pending Today (${pendingToday.length}): ${
      pendingToday.length > 0
        ? pendingToday
            .slice(0, 12)
            .map((t) => `[${t.priority || 'Med'}${t.subject ? `/${t.subject}` : ''}${t.startTime ? ` @${t.startTime}` : ''}] ${sanitizePromptField(t.text)}`)
            .join(' | ')
        : 'None'
    }`,
  );
  lines.push(
    `Completed Today (${completedToday.length}): ${
      completedToday.length > 0
        ? completedToday.slice(0, 10).map((t) => `${sanitizePromptField(t.text)} (+${t.xpReward} XP)`).join(' | ')
        : 'None yet'
    }`,
  );
  if (overdue.length > 0) {
    lines.push(
      `Overdue Tasks (${overdue.length}): ${overdue
        .slice(0, 8)
        .map((t) => `[due ${sanitizePromptField(t.dateScheduled || String(t.startTime || '').slice(0, 10), 20)}] ${sanitizePromptField(t.text)}`)
        .join(' | ')}`,
    );
  }
  if (recentlyCompleted.length > 0) {
    lines.push(
      `Recently Completed (${recentlyCompleted.length}): ${recentlyCompleted
        .slice(0, 8)
        .map((t) => `${sanitizePromptField(t.text)}${t.completedDate ? ` (${t.completedDate})` : ''}`)
        .join(' | ')}`,
    );
  }

  lines.push('', '--- TRACKER 360 BACKLOG ROADMAP ---');
  if (backlogSummary.active) {
    lines.push(
      `Roadmap "${sanitizePromptField(backlogSummary.title, 100)}": ${backlogSummary.backlogTasksCompleted} done / ${backlogSummary.backlogTasksPending} pending tasks | ${backlogSummary.remainingChapters}/${backlogSummary.totalChapters} chapters remaining | Target ${backlogSummary.dailyHoursTarget || 'unset'}h/day`,
    );
  } else {
    lines.push('No active Tracker 360 backlog roadmap configured.');
  }

  if (recent7.length > 0) {
    lines.push('', '--- RECENT 7-DAY HISTORY ---');
    for (const h of recent7) {
      const d = String(h.date || '').split('T')[0];
      const done = Array.isArray(h.completedTasks) ? h.completedTasks.length : 0;
      const planned = Array.isArray(h.plannedTasks) ? h.plannedTasks.length : done;
      lines.push(
        `${d}: ${h.hoursStudied || 0}h study, +${h.xpEarned || 0} XP, ${h.sleepTime ?? '?'}h sleep, ${h.screenTime ?? '?'}h screen, tasks ${done}/${planned}${h.isMissed ? ` [MISSED: ${sanitizePromptField(h.missedReason || 'unlogged', 60)}]` : ''}`,
      );
    }
  }

  if (recentPractice.length > 0) {
    lines.push('', '--- RECENT PRACTICE SESSIONS ---');
    for (const p of recentPractice) {
      const pct = p.attempted > 0 ? Math.round((p.correct / p.attempted) * 100) : 0;
      const errs = p.errorCounts
        ? Object.entries(p.errorCounts)
            .filter(([, v]) => (v || 0) > 0)
            .map(([k, v]) => `${sanitizePromptField(k, 30)}:${v}`)
            .join(',')
        : '';
      lines.push(
        `${String(p.date || '').split('T')[0]} ${sanitizePromptField(p.subject, 30)} - ${sanitizePromptField(p.chapter, 80)}: ${p.correct}/${p.attempted} (${pct}%) in ${p.timeSpent}m${errs ? ` [Errors: ${errs}]` : ''}`,
      );
    }
  }

  if (activeHabits.length > 0 || activeGoals.length > 0) {
    lines.push('', '--- HABITS & MONTHLY GOALS ---');
    if (activeHabits.length > 0) {
      lines.push(`Habits: ${activeHabits.map((h) => `${sanitizePromptField(h.name, 80)} (${h.completedDays?.length || 0}d)`).join(' | ')}`);
    }
    if (activeGoals.length > 0) {
      lines.push(`Monthly Goals: ${activeGoals.map((g) => `[${g.completed ? 'DONE' : 'OPEN'}] ${sanitizePromptField(g.text, 120)}`).join(' | ')}`);
    }
  }

  if (!input.yesterdayRecap && missedHistoryEntries.length > 0) {
    lines.push('', '--- MISSED / ABSENT DAY LOG ---');
    lines.push(
      missedHistoryEntries
        .slice(-12)
        .map((e) => `${sanitizePromptField(e.date, 20)}: "${e.reason}"`)
        .join(' | '),
    );
  }

  // Context-aware starter prompts for the floating chatbot
  const quickPrompts: string[] = [
    'Give me a brutal, honest audit of my race position and past 7 days.',
  ];
  if (pendingToday.length > 0 || overdue.length > 0) {
    quickPrompts.push(`Help me prioritize my ${pendingToday.length} tasks due today and ${overdue.length} overdue tasks.`);
  } else {
    quickPrompts.push('What high-yield chapter should I attack right now based on my syllabus?');
  }
  const firstWeakSubject = syllabusSummary.subjects.find((s) => s.weakChapters.length > 0 || s.highPriorityUnfinished.length > 0);
  if (firstWeakSubject) {
    quickPrompts.push(`Which ${firstWeakSubject.subject} weak chapters are hurting me most, and how do I fix them?`);
  } else {
    quickPrompts.push('Quiz me with 3 JEE-level numericals on my priority chapter.');
  }
  if (canonicalReport?.telemetry.sleepTier === 'RED' || effectiveScreen >= 3.5) {
    quickPrompts.push('How do I fix my sleep/screen leaks and get back on track tomorrow?');
  } else {
    quickPrompts.push('Review my Tracker 360 backlog & study velocity—am I on pace to hit my goal?');
  }

  return {
    dateKey,
    raceMetrics: {
      daysRemaining,
      targetDate,
      totalXp,
      totalXpGoal,
      xpRemaining,
      goalCompletionPct,
      requiredDailyHours,
      avgDailyHours7d,
      paceGapHoursPerDay,
      paceStatus,
    },
    syllabusSummary,
    tasksSummary: {
      pendingToday,
      completedToday,
      overdue,
      recentlyCompleted,
    },
    backlogSummary,
    deterministicReport,
    canonicalReport,
    promptText: lines.join('\n'),
    quickPrompts: quickPrompts.slice(0, 4),
  };
}
