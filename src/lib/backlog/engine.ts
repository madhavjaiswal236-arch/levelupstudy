import {
  BacklogPlan,
  BacklogPlanMetrics,
  BacklogPlanSettings,
  BacklogSubject,
  BacklogChapterInput,
  FeasibilityStatus,
  RoadmapDay,
  RoadmapTask
} from './types';
import { Todo, generateUniqueTaskId } from '@/context/AppContext';
import { getLocalDateString } from '@/lib/utils';
import { getTaskSignature } from './signature';
export { getTaskSignature, getTaskSignaturesWithLegacy } from './signature';

export const MAX_PLAN_HORIZON_DAYS = 730;
export const MAX_LECTURES_PER_CHAPTER = 200;
export const MAX_QUESTIONS_PER_CHAPTER = 5000;

function finiteOr(val: unknown, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function calculateDateDiffDays(startDateStr: string, endDateStr: string): number {
  if (!startDateStr || !endDateStr) return 1;
  const sClean = startDateStr.includes('T') ? startDateStr.split('T')[0] : startDateStr;
  const eClean = endDateStr.includes('T') ? endDateStr.split('T')[0] : endDateStr;
  const [sy, sm, sd] = sClean.split('-').map(Number);
  const [ey, em, ed] = eClean.split('-').map(Number);
  if (isNaN(sy) || isNaN(sm) || isNaN(sd) || isNaN(ey) || isNaN(em) || isNaN(ed)) {
    const s = new Date(startDateStr);
    const e = new Date(endDateStr);
    if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
      const diff = e.getTime() - s.getTime();
      return Math.min(MAX_PLAN_HORIZON_DAYS, Math.max(1, Math.round(diff / (1000 * 60 * 60 * 24)) + 1));
    }
    return 1;
  }
  // Use UTC noon timestamps so DST transitions never shift calendar day differences (FORT-022)
  const startUtc = Date.UTC(sy, sm - 1, sd, 12, 0, 0);
  const endUtc = Date.UTC(ey, em - 1, ed, 12, 0, 0);
  const diffDays = Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24)) + 1;
  return Math.min(MAX_PLAN_HORIZON_DAYS, Math.max(1, diffDays));
}

export function addDaysToDate(dateStr: string, daysToAdd: number): string {
  if (!dateStr || typeof dateStr !== 'string') return dateStr;
  const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const [y, m, d] = cleanDate.split('-').map(Number);
  if (isNaN(y) || isNaN(m) || isNaN(d)) {
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) {
      parsed.setDate(parsed.getDate() + daysToAdd);
      const year = parsed.getFullYear();
      const month = String(parsed.getMonth() + 1).padStart(2, '0');
      const day = String(parsed.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    return dateStr;
  }
  const date = new Date(Date.UTC(y, m - 1, d + daysToAdd, 12, 0, 0));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const capacityMinutes = (raw: unknown, fallback = 240) =>
  Math.min(960, Math.max(30, Math.round(finiteOr(raw, fallback))));

function dayCapacity(settings: BacklogPlanSettings, date: string): number {
  const day = new Date(date + 'T12:00:00').getDay();
  const weekend = day === 0 || day === 6;
  const override = weekend ? settings.weekendDailyMinutes : settings.weekdayDailyMinutes;
  if (override === 0) return 0; // Explicit rest day.
  const base = capacityMinutes(override, capacityMinutes(settings.targetDailyMinutes));
  const limit = Math.min(60, Math.floor(base * 0.15));
  const surge = Math.min(limit, Math.max(0, Math.floor(finiteOr(settings.maxDailySurgeMinutes, limit))));
  const extra = settings.recoveryStrategy === 'WEEKEND_CATCHUP' ? (weekend ? surge : 0)
    : settings.recoveryStrategy === 'EXTEND_DEADLINE' ? 0 : Math.round(surge * 0.6);
  return Math.min(960, base + extra);
}

function blockMinutes(settings: BacklogPlanSettings): number {
  const parse = (time?: string) => {
    if (!time || !/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };
  const start = parse(settings.studyBlockStart);
  const end = parse(settings.studyBlockEnd);
  if (start === null || end === null) return 1440;
  return end > start ? end - start : end + 1440 - start;
}

export function canApplyRoadmap(plan: BacklogPlan): boolean {
  if (!plan.id || !plan.roadmap?.length || plan.metrics?.unscheduledReason ||
      ['EMPTY', 'INCOMPLETE'].includes(plan.metrics?.feasibilityStatus)) return false;
  const tasks = plan.roadmap.flatMap(day => day.tasks);
  if (!tasks.length || tasks.some(t => !(t.durationMinutes > 0 && Number.isFinite(t.durationMinutes)))) return false;
  if (plan.metrics?.taskCount !== undefined) return tasks.length === plan.metrics.taskCount;
  // A saved pre-migration plan can already be truncated at the old horizon.
  if (plan.subjects?.some(s => s.chapters?.length)) {
    const metrics = calculateMetrics(plan.subjects, plan.settings);
    return !metrics.unscheduledReason && metrics.taskCount === tasks.length;
  }
  return true;
}

export function calculateMetrics(
  subjects: BacklogSubject[],
  settings: BacklogPlanSettings,
  completed?: ReadonlySet<string>,
  maxHorizonDays: number = MAX_PLAN_HORIZON_DAYS
): BacklogPlanMetrics {
  const packed = packRoadmap(subjects, settings, completed, maxHorizonDays);
  const tasks = [...packed.days.flatMap(d => d.tasks), ...packed.unscheduled];
  const minutes = (type: RoadmapTask['type']) =>
    tasks.reduce((total, task) => total + (task.type === type ? task.durationMinutes : 0), 0);
  const totalLectures = tasks.filter(t => t.type === 'lecture').length;
  const totalWorkloadMinutes = tasks.reduce((sum, t) => sum + t.durationMinutes, 0);
  const calendarDays = calculateDateDiffDays(settings.startDate, settings.deadlineDate);
  const buffer = Math.min(calendarDays - 1, Math.max(0, Math.floor(finiteOr(settings.bufferDays, 0))));
  const availableStudyDays = Math.max(1, calendarDays - buffer);
  const projectedCompletionDate = packed.days.at(-1)?.date || settings.startDate;
  const cleanDeadline = settings.deadlineDate.includes('T') ? settings.deadlineDate.split('T')[0] : settings.deadlineDate;
  const cleanProjected = projectedCompletionDate.includes('T') ? projectedCompletionDate.split('T')[0] : projectedCompletionDate;
  const slack = (Date.parse(cleanDeadline + 'T12:00:00Z') - Date.parse(cleanProjected + 'T12:00:00Z')) / 86400000;
  const bufferDaysRemaining = finiteOr(slack, 0);
  const ratio = packed.days.length / availableStudyDays;
  let feasibilityStatus: FeasibilityStatus;
  let healthScore: number;
  if (packed.reason) {
    feasibilityStatus = 'INCOMPLETE';
    healthScore = 0;
  } else if (!tasks.length) {
    feasibilityStatus = 'EMPTY';
    healthScore = 0;
  } else if (bufferDaysRemaining < 0 || ratio > 1.25) {
    feasibilityStatus = 'IMPOSSIBLE';
    healthScore = 20;
  } else if (ratio > 1.05) {
    feasibilityStatus = 'AT_RISK';
    healthScore = 50;
  } else if (ratio > 0.95) {
    feasibilityStatus = 'TIGHT';
    healthScore = 72;
  } else if (ratio > 0.80) {
    feasibilityStatus = 'ON_TRACK';
    healthScore = 88;
  } else {
    feasibilityStatus = 'COMFORTABLE';
    healthScore = 98;
  }
  return {
    totalLectures,
    totalLectureMinutes: minutes('lecture'),
    totalPracticeQuestions: tasks.reduce((sum, t) => sum + (t.questionCount || 0), 0),
    totalPracticeMinutes: minutes('practice'),
    totalRevisionMinutes: minutes('revision'),
    totalTestMinutes: minutes('test'),
    totalWorkloadMinutes,
    totalWorkloadHours: +(totalWorkloadMinutes / 60).toFixed(1),
    calendarDays,
    availableStudyDays,
    requiredDailyMinutes: Math.round(totalWorkloadMinutes / availableStudyDays),
    requiredDailyLectures: +(totalLectures / availableStudyDays).toFixed(1),
    feasibilityStatus,
    feasibilityRatio: +ratio.toFixed(2),
    projectedCompletionDate,
    bufferDaysRemaining,
    healthScore,
    taskCount: tasks.length,
    spareMinutes: packed.spareMinutes,
    ...(packed.reason ? {
      unscheduledReason: packed.reason,
      unscheduledTaskIds: packed.unscheduled.map(t => t.id),
    } : {}),
  };
}

interface InternalTaskItem {
  id: string;
  type: 'lecture' | 'practice' | 'revision' | 'test';
  title: string;
  subject: string;
  chapter: string;
  chapterId: string;
  lectureNumber?: number;
  questionCount?: number;
  durationMinutes: number;
}

export function generateRoadmap(
  plan: BacklogPlan,
  completed?: ReadonlySet<string>,
  maxHorizonDays: number = MAX_PLAN_HORIZON_DAYS
): RoadmapDay[] {
  return packRoadmap(plan.subjects, plan.settings, completed, maxHorizonDays).days;
}

export function packRoadmap(
  subjects: BacklogSubject[],
  settings: BacklogPlanSettings,
  completed?: ReadonlySet<string>,
  maxHorizonDays: number = MAX_PLAN_HORIZON_DAYS
) {
  const effectiveHorizonDays = Math.min(
    MAX_PLAN_HORIZON_DAYS,
    Math.max(1, Math.floor(finiteOr(maxHorizonDays, MAX_PLAN_HORIZON_DAYS)))
  );
  const targetDailyMinutes = capacityMinutes(settings.targetDailyMinutes);
  let overInputLimit = false;
  // 1. Build ordered queues per subject respecting chapter order
  const subjectQueues: {
    subject: string;
    tasks: InternalTaskItem[];
  }[] = [];

  subjects.forEach(sub => {
    const sortedChapters = [...sub.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
    const subTasks: InternalTaskItem[] = [];

    sortedChapters.forEach(chap => {
      const rawLectureList: number[] = (chap.selectedLectures && chap.selectedLectures.length > 0)
        ? Array.from(new Set(chap.selectedLectures.map((n) => Number(n)).filter((n) => Number.isFinite(n)))).sort((a, b) => a - b)
        : ((chap as any).lectures && Array.isArray((chap as any).lectures) && (chap as any).lectures.length > 0)
        ? Array.from(new Set<number>((chap as any).lectures.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n)))).sort((a: number, b: number) => a - b)
        : Array.from(
            { length: Math.min(MAX_LECTURES_PER_CHAPTER, Math.max(0, Math.floor(finiteOr(chap.lecturesRemaining, 0)))) },
            (_, i) => i + 1
          );
      if (rawLectureList.length > MAX_LECTURES_PER_CHAPTER ||
          (!chap.selectedLectures?.length && chap.lecturesRemaining > MAX_LECTURES_PER_CHAPTER) ||
          (chap.practice?.enabled && chap.practice.questionCount > MAX_QUESTIONS_PER_CHAPTER)) {
        overInputLimit = true;
      }
      const lectureList: number[] = rawLectureList.slice(0, MAX_LECTURES_PER_CHAPTER);

      const lecs = lectureList.length;
      const lecDur = Math.min(480, Math.max(15, Math.round(finiteOr(chap.lectureDurationMinutes, 120))));
      const clampedQuestions = Math.min(
        MAX_QUESTIONS_PER_CHAPTER,
        Math.max(0, Math.floor(finiteOr(chap.practice?.questionCount, 0)))
      );
      const practiceEnabled = Boolean(chap.practice?.enabled && clampedQuestions > 0);
      const minsPerQ = Math.min(30, Math.max(0.25, finiteOr(chap.practice?.estimatedMinutesPerQuestion, 2)));
      const customPracticeDur = chap.practice?.customDurationMinutes
        ? Math.min(6000, Math.max(0, finiteOr(chap.practice.customDurationMinutes, 0)))
        : 0;
      const totalPracticeMins = practiceEnabled
        ? Math.max(15, Math.round(customPracticeDur || clampedQuestions * minsPerQ))
        : 0;

      const revEvery = Math.max(1, Math.floor(finiteOr(settings.revisionAfterEveryNLectures, 6)));
      const revDuration = Math.min(240, Math.max(15, Math.round(finiteOr(settings.revisionDurationMinutes, 45))));
      const testDuration = Math.min(360, Math.max(15, Math.round(finiteOr(settings.testDurationMinutes, 90))));
      const splitPractice = practiceEnabled && lecs >= 6 && clampedQuestions >= 2 && totalPracticeMins >= 30;
      const midQuestions = splitPractice ? Math.max(1, Math.round(clampedQuestions * 0.45)) : 0;
      const midPracticeMins = splitPractice ? Math.max(15, Math.min(totalPracticeMins - 15, Math.round(totalPracticeMins * 0.45))) : 0;

      // Group lectures and practice smartly
      lectureList.forEach((lecNum, idx) => {
        subTasks.push({
          id: `task_${chap.id}_lec_${lecNum}`,
          type: 'lecture',
          title: `${chap.name} — Lecture ${lecNum}`,
          subject: sub.name,
          chapter: chap.name,
          chapterId: chap.id,
          lectureNumber: lecNum,
          durationMinutes: lecDur
        });

        // Insert mid-chapter practice after halfway point if long chapter
        if (splitPractice && idx === Math.floor(lecs / 2) - 1) {
          subTasks.push({
            id: `task_${chap.id}_practice_mid`,
            type: 'practice',
            title: `${chap.name} Practice (${midQuestions} Questions)`,
            subject: sub.name,
            chapter: chap.name,
            chapterId: chap.id,
            questionCount: midQuestions,
            durationMinutes: midPracticeMins
          });
        }

        // Insert revision block if enabled
        if (settings.revisionEnabled && (idx + 1) % revEvery === 0 && idx + 1 < lecs) {
          const partNum = Math.max(1, Math.floor((idx + 1) / revEvery));
          subTasks.push({
            id: `task_${chap.id}_rev_${lecNum}`,
            type: 'revision',
            title: `Revision — ${chap.name} (Part ${partNum})`,
            subject: sub.name,
            chapter: chap.name,
            chapterId: chap.id,
            durationMinutes: revDuration
          });
        }
      });

      // End of chapter practice (conserves exact questionCount and totalPracticeMins with mid-chapter split)
      if (practiceEnabled) {
        const endQuestions = splitPractice
          ? Math.max(1, clampedQuestions - midQuestions)
          : clampedQuestions;
        const endPracticeMins = splitPractice
          ? Math.max(15, totalPracticeMins - midPracticeMins)
          : totalPracticeMins;
        subTasks.push({
          id: `task_${chap.id}_practice_final`,
          type: 'practice',
          title: `${chap.name} Mastery Practice (${endQuestions} Questions)`,
          subject: sub.name,
          chapter: chap.name,
          chapterId: chap.id,
          questionCount: endQuestions,
          durationMinutes: endPracticeMins
        });
      }

      // End of chapter full revision
      if (settings.revisionEnabled && lecs > 0) {
        subTasks.push({
          id: `task_${chap.id}_rev_final`,
          type: 'revision',
          title: `Full Chapter Revision — ${chap.name}`,
          subject: sub.name,
          chapter: chap.name,
          chapterId: chap.id,
          durationMinutes: revDuration
        });
      }

      // Chapter test if enabled
      if (settings.testEnabled && settings.testAfterChapterCompletion && lecs > 0) {
        subTasks.push({
          id: `task_${chap.id}_test`,
          type: 'test',
          title: `Chapter Test & Analysis — ${chap.name}`,
          subject: sub.name,
          chapter: chap.name,
          chapterId: chap.id,
          durationMinutes: testDuration
        });
      }
    });

    if (subTasks.length > 0) {
      subjectQueues.push({
        subject: sub.name,
        tasks: completed ? subTasks.filter(task => !completed.has(getTaskSignature({
          ...task, backlogChapterId: task.chapterId
        }))) : subTasks
      });
    }
  });

  const days: RoadmapDay[] = [];
  const windowMinutes = blockMinutes(settings);
  const hasWork = () => subjectQueues.some(queue => queue.tasks.length > 0);
  let rotation = 0;
  let emptyDays = 0;
  let spareMinutes = 0;
  for (let dayIndex = 1; dayIndex <= effectiveHorizonDays && hasWork(); dayIndex++) {
    const date = addDaysToDate(settings.startDate, dayIndex - 1);
    const tasks: RoadmapTask[] = [];
    const capacity = dayCapacity(settings, date);
    let remaining = capacity;
    let freeWindow = windowMinutes;
    // Each selection consumes an item. Never skip a prerequisite or force an oversized task.
    while (remaining >= 15 && freeWindow >= 15) {
      let selected = false;
      for (let offset = 0; offset < subjectQueues.length; offset++) {
        const index = (rotation + offset) % subjectQueues.length;
        const queue = subjectQueues[index].tasks;
        const candidate = queue[0];
        if (!candidate || candidate.durationMinutes > Math.min(remaining, freeWindow)) continue;
        queue.shift();
        tasks.push({ ...candidate, plannedDate: date, dayIndex });
        rotation = (index + 1) % subjectQueues.length;
        remaining -= candidate.durationMinutes;
        freeWindow -= candidate.durationMinutes + 15;
        if (candidate.type === 'test') remaining = Math.min(remaining, 30);
        selected = true;
        break;
      }
      if (!selected) break;
    }
    emptyDays = tasks.length ? 0 : emptyDays + 1;
    if (emptyDays === 7) break; // No head item fits any configured weekday.
    const totalMinutes = tasks.reduce((sum, task) => sum + task.durationMinutes, 0);
    spareMinutes += Math.max(0, Math.min(capacity - totalMinutes, freeWindow));
    const dayType = !tasks.length ? 'BUFFER' : tasks.some(t => t.type === 'test') ? 'TEST'
      : tasks.some(t => t.type === 'revision') ? 'REVISION'
      : totalMinutes < targetDailyMinutes * 0.6 ? 'LIGHT' : 'LEARNING';
    days.push({ dayIndex, date, dayType, tasks, totalMinutes });
  }
  while (days.length && !days.at(-1)!.tasks.length) days.pop();
  const unscheduled = subjectQueues.flatMap(queue => queue.tasks);
  // Detect if the remaining head item exceeds capacity on every day even when horizon < 7 days
  const hasOversizedHeadItem = (() => {
    const heads = subjectQueues.filter(q => q.tasks.length > 0).map(q => q.tasks[0].durationMinutes);
    if (!heads.length) return false;
    const smallestHead = Math.min(...heads);
    let maxWeeklyCap = 0;
    for (let i = 0; i < 7; i++) {
      maxWeeklyCap = Math.max(maxWeeklyCap, dayCapacity(settings, addDaysToDate(settings.startDate, i)));
    }
    return smallestHead > Math.min(maxWeeklyCap, windowMinutes);
  })();
  const reason: BacklogPlanMetrics['unscheduledReason'] = overInputLimit ? 'INPUT_LIMIT'
    : unscheduled.length ? (emptyDays === 7 || hasOversizedHeadItem ? 'CAPACITY' : 'HORIZON') : undefined;
  return { days, unscheduled, reason, spareMinutes };
}

export function generateTodosFromRoadmap(
  roadmap: RoadmapDay[],
  planId: string,
  studyBlockStart?: string,
  _studyBlockEnd?: string
): Todo[] {
  const todos: Todo[] = [];
  const BREAK_MINUTES = 15; // 15-minute break between consecutive tasks

  let defaultStartMins = 9 * 60; // Day starts at 09:00 AM by default
  if (studyBlockStart && /^\d{1,2}:\d{2}$/.test(studyBlockStart.trim())) {
    const [sh, sm] = studyBlockStart.trim().split(':').map(Number);
    if (Number.isFinite(sh) && Number.isFinite(sm) && sh >= 0 && sh <= 23 && sm >= 0 && sm <= 59) {
      defaultStartMins = sh * 60 + sm;
    }
  }

  roadmap.forEach(day => {
    let currentStartMins = defaultStartMins;

    day.tasks.forEach((task) => {
      const duration = Math.max(15, Math.round(task.durationMinutes || 120));
      const safeStartTotalMins = Math.round(currentStartMins);

      const startDayOffset = Math.floor(safeStartTotalMins / (24 * 60));
      const startMinsInDay = safeStartTotalMins % (24 * 60);
      const startH = Math.floor(startMinsInDay / 60);
      const startM = Math.floor(startMinsInDay % 60);
      const startHHStr = String(startH).padStart(2, '0');
      const startMMStr = String(startM).padStart(2, '0');
      const startDateStr = startDayOffset > 0 ? addDaysToDate(day.date, startDayOffset) : day.date;

      const endMinsTotal = safeStartTotalMins + duration;
      const endDayOffset = Math.floor(endMinsTotal / (24 * 60));
      const endMinsInDay = endMinsTotal % (24 * 60);
      const endH = Math.floor(endMinsInDay / 60);
      const endM = Math.floor(endMinsInDay % 60);
      const endHHStr = String(endH).padStart(2, '0');
      const endMMStr = String(endM).padStart(2, '0');
      const endDateStr = endDayOffset > 0 ? addDaysToDate(day.date, endDayOffset) : day.date;

      const capitalizedType =
        task.type === 'lecture' ? 'Lecture' :
        task.type === 'practice' ? 'Practice' :
        task.type === 'revision' ? 'Revision' : 'Test';

      const xp = Math.max(60, Math.round(duration * 1.5));

      todos.push({
        id: generateUniqueTaskId(`bl_${task.chapterId.slice(0, 6)}`),
        text: task.title,
        completed: false,
        xpReward: xp,
        type: capitalizedType,
        priority: task.type === 'lecture' || task.type === 'test' ? 'High' : 'Medium',
        subject: task.subject,
        chapter: task.chapter,
        lectureNumber: task.lectureNumber,
        startTime: `${startDateStr}T${startHHStr}:${startMMStr}:00`,
        endTime: `${endDateStr}T${endHHStr}:${endMMStr}:00`,
        durationMinutes: duration,
        backlogPlanId: planId,
        backlogChapterId: task.chapterId,
        backlogDayIndex: day.dayIndex,
        backlogTaskType: task.type,
        isBacklogTask: true,
        dateScheduled: day.date
      });

      // Next task on the same day starts after current task ends + 15 min break
      currentStartMins = endMinsTotal + BREAK_MINUTES;
    });
  });

  return todos;
}

export function simulatePlan(
  plan: BacklogPlan,
  overrides: {
    targetDailyMinutes?: number;
    deadlineDate?: string;
  },
  maxHorizonDays: number = MAX_PLAN_HORIZON_DAYS
) {
  const tempSettings: BacklogPlanSettings = {
    ...plan.settings,
    ...overrides
  };

  const metrics = calculateMetrics(plan.subjects, tempSettings, undefined, maxHorizonDays);
  return {
    metrics,
    daysSaved: plan.metrics.calendarDays - metrics.calendarDays,
    hoursDiff: +((tempSettings.targetDailyMinutes - plan.settings.targetDailyMinutes) / 60).toFixed(1)
  };
}

export function reconstructPlanFromTodos(todos: Todo[]): BacklogPlan | null {
  const candidates = todos.filter(t => t.isBacklogTask && !t.isDeleted);
  const owners = new Set(candidates.map(t => t.backlogPlanId).filter(Boolean));
  if (owners.size > 1) return null;
  const backlogTasks = owners.size ? candidates.filter(t => t.backlogPlanId) : candidates;
  if (backlogTasks.length === 0) return null;

  const planId = backlogTasks.find(t => t.backlogPlanId)?.backlogPlanId || `plan_${Date.now()}`;

  // Find dates
  const dates = backlogTasks
    .map(t => t.dateScheduled || (t.startTime ? t.startTime.split('T')[0] : ''))
    .filter(Boolean)
    .sort();

  const startDate = dates.length > 0 ? dates[0] : getLocalDateString();
  const deadlineDate = dates.length > 0 ? dates[dates.length - 1] : addDaysToDate(startDate, 30);

  // Group by subject and chapter dynamically
  const subjectsMap: Record<string, Map<string, {
    id: string;
    name: string;
    lectures: number[];
    lectureDurations: number[];
    practiceCount: number;
    hasRevision: boolean;
    hasTest: boolean;
    order: number;
  }>> = Object.create(null);

  backlogTasks.forEach((t) => {
    const subName = t.subject || 'General';
    if (!subjectsMap[subName]) {
      subjectsMap[subName] = new Map();
    }
    const chapName = t.chapter || 'Backlog Chapter';
    const chapId =
      t.backlogChapterId ||
      `chap_${subName.toLowerCase().replace(/\s+/g, '_')}_${chapName.toLowerCase().replace(/\s+/g, '_')}`;

    const map = subjectsMap[subName];
    if (!map.has(chapId)) {
      map.set(chapId, {
        id: chapId,
        name: chapName,
        lectures: [],
        lectureDurations: [],
        practiceCount: 0,
        hasRevision: false,
        hasTest: false,
        order: map.size + 1
      });
    }

    const chapEntry = map.get(chapId)!;
    if ((t.backlogTaskType || t.type?.toLowerCase()) === 'lecture') {
      const lecNum = t.lectureNumber || (chapEntry.lectures.length + 1);
      if (!chapEntry.lectures.includes(lecNum)) {
        chapEntry.lectures.push(lecNum);
      }
      if (t.durationMinutes) {
        chapEntry.lectureDurations.push(t.durationMinutes);
      }
    } else if (t.backlogTaskType === 'practice') {
      const qMatch = t.text ? t.text.match(/\((\d+)\s*Questions?\)/i) : null;
      const count = qMatch ? parseInt(qMatch[1], 10) : (t.durationMinutes ? Math.round(t.durationMinutes * 0.8) : 25);
      chapEntry.practiceCount += count;
    } else if (t.backlogTaskType === 'revision') {
      chapEntry.hasRevision = true;
    } else if (t.backlogTaskType === 'test') {
      chapEntry.hasTest = true;
    }
  });

  const defaultSubjectColors: Record<string, string> = {
    Physics: '#06b6d4',
    Chemistry: '#a855f7',
    Mathematics: '#f59e0b',
    Biology: '#10b981',
  };
  const colorPalette = ['#06b6d4', '#a855f7', '#f59e0b', '#10b981', '#ec4899', '#3b82f6'];

  const subjectKeys = Object.keys(subjectsMap);
  const orderedSubjectKeys = subjectKeys.length > 0 ? subjectKeys : ['Physics', 'Chemistry', 'Mathematics'];

  const subjects: BacklogSubject[] = orderedSubjectKeys.map((subName, sIdx) => {
    const color = defaultSubjectColors[subName] || colorPalette[sIdx % colorPalette.length];
    const chapterMap = subjectsMap[subName] || new Map();
    const chapters: BacklogChapterInput[] = Array.from(chapterMap.values()).map(c => {
      const lecs = c.lectures.sort((a, b) => a - b);
      const avgDur = c.lectureDurations.length > 0
        ? Math.round(c.lectureDurations.reduce((a, b) => a + b, 0) / c.lectureDurations.length)
        : 105;

      return {
        id: c.id,
        name: c.name,
        subject: subName,
        lecturesRemaining: lecs.length,
        selectedLectures: lecs,
        lectureDurationMinutes: avgDur,
        difficulty: 'Medium' as const,
        priority: 'Medium' as const,
        order: c.order,
        practice: {
          enabled: c.practiceCount > 0,
          questionCount: c.practiceCount > 0 ? c.practiceCount : 30,
          estimatedMinutesPerQuestion: 2
        }
      };
    });

    return {
      id: subName.toLowerCase(),
      name: subName,
      color,
      chapters
    };
  });

  const totalMinutes = backlogTasks.reduce((sum, t) => sum + (t.durationMinutes || 90), 0);
  const diffDays = calculateDateDiffDays(startDate, deadlineDate);
  const targetDailyMinutes = Math.min(600, Math.max(60, Math.round(totalMinutes / Math.max(1, diffDays))));

  const anyHasRevision = backlogTasks.some(t => t.backlogTaskType === 'revision' || t.type === 'Revision');
  const anyHasTest = backlogTasks.some(t => t.backlogTaskType === 'test' || t.type === 'Test');
  const settings: BacklogPlanSettings = {
    startDate,
    deadlineDate,
    capacityMode: 'hours',
    targetDailyMinutes,
    targetDailyLectures: Math.max(1, Math.round(targetDailyMinutes / 105)),
    revisionEnabled: anyHasRevision,
    revisionAfterEveryNLectures: 6,
    revisionDurationMinutes: 45,
    testEnabled: anyHasTest,
    testAfterChapterCompletion: anyHasTest,
    testDurationMinutes: 90,
    bufferDays: Math.max(1, Math.round(diffDays * 0.1))
  };

  const metrics = calculateMetrics(subjects, settings);
  const plan: BacklogPlan = {
    id: planId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    subjects,
    settings,
    metrics
  };

  plan.roadmap = generateRoadmap(plan);
  return plan;
}
