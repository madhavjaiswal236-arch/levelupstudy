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
  const date = new Date(y, m - 1, d + daysToAdd);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateMetrics(
  subjects: BacklogSubject[],
  settings: BacklogPlanSettings
): BacklogPlanMetrics {
  let totalLectures = 0;
  let totalLectureMinutes = 0;
  let totalPracticeQuestions = 0;
  let totalPracticeMinutes = 0;
  let totalRevisionMinutes = 0;
  let totalTestMinutes = 0;

  subjects.forEach(subject => {
    subject.chapters.forEach(chap => {
      const rawLecs = chap.selectedLectures && chap.selectedLectures.length > 0
        ? new Set(chap.selectedLectures.filter((n) => Number.isFinite(Number(n)))).size
        : Math.max(0, Math.floor(finiteOr(chap.lecturesRemaining, 0)));
      const lecs = Math.min(MAX_LECTURES_PER_CHAPTER, Math.max(0, rawLecs));
      const dur = Math.min(480, Math.max(15, finiteOr(chap.lectureDurationMinutes, 120)));
      totalLectures += lecs;
      totalLectureMinutes += lecs * dur;

      if (chap.practice?.enabled) {
        const qCount = Math.min(MAX_QUESTIONS_PER_CHAPTER, Math.max(0, Math.floor(finiteOr(chap.practice.questionCount, 0))));
        totalPracticeQuestions += qCount;
        if (qCount > 0) {
          const minsPerQ = Math.min(30, Math.max(0.25, finiteOr(chap.practice.estimatedMinutesPerQuestion, 2)));
          const customDur = chap.practice.customDurationMinutes ? Math.min(6000, Math.max(0, finiteOr(chap.practice.customDurationMinutes, 0))) : 0;
          const pMins = Math.max(15, Math.round(customDur || qCount * minsPerQ));
          totalPracticeMinutes += pMins;
        }
      }

      if (settings.revisionEnabled && lecs > 0) {
        const revEvery = Math.max(1, Math.floor(finiteOr(settings.revisionAfterEveryNLectures, 6)));
        const revDur = Math.min(240, Math.max(15, Math.round(finiteOr(settings.revisionDurationMinutes, 45))));
        const interimRevs = lecs > 1 ? Math.floor((lecs - 1) / revEvery) : 0;
        const revSessions = interimRevs + 1; // interim revisions + 1 final full-chapter revision
        totalRevisionMinutes += revSessions * revDur;
      }

      if (settings.testEnabled && settings.testAfterChapterCompletion && lecs > 0) {
        totalTestMinutes += Math.min(360, Math.max(15, Math.round(finiteOr(settings.testDurationMinutes, 90))));
      }
    });
  });

  const totalWorkloadMinutes = totalLectureMinutes + totalPracticeMinutes + totalRevisionMinutes + totalTestMinutes;
  const totalWorkloadHours = +(totalWorkloadMinutes / 60).toFixed(1);

  const calendarDays = Math.min(MAX_PLAN_HORIZON_DAYS, calculateDateDiffDays(settings.startDate, settings.deadlineDate));
  const buffer = Math.min(calendarDays - 1, Math.max(0, Math.floor(finiteOr(settings.bufferDays, 0))));
  const availableStudyDays = Math.max(1, calendarDays - buffer);

  // Compute effective daily capacity accounting for weekday vs weekend distribution
  const safeWeekdayMins = settings.weekdayDailyMinutes !== undefined
    ? Math.min(960, Math.max(30, finiteOr(settings.weekdayDailyMinutes, 240)))
    : undefined;
  const safeWeekendMins = settings.weekendDailyMinutes !== undefined
    ? Math.min(960, Math.max(30, finiteOr(settings.weekendDailyMinutes, 240)))
    : undefined;

  let effectiveTargetDailyMinutes = Math.min(960, Math.max(30, finiteOr(settings.targetDailyMinutes, 240)));
  if (safeWeekdayMins !== undefined && safeWeekendMins !== undefined) {
    let weekdayCount = 0;
    let weekendCount = 0;
    for (let i = 0; i < calendarDays; i++) {
      const dStr = addDaysToDate(settings.startDate, i);
      const [y, m, d] = dStr.split('-').map(Number);
      const dayOfWeek = new Date(y, m - 1, d).getDay();
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        weekendCount++;
      } else {
        weekdayCount++;
      }
    }
    const totalCapacity = (weekdayCount * safeWeekdayMins) + (weekendCount * safeWeekendMins);
    effectiveTargetDailyMinutes = Math.max(30, Math.round(totalCapacity / Math.max(1, calendarDays)));
  }

  const requiredDailyMinutes = totalWorkloadMinutes === 0 ? 0 : Math.round(totalWorkloadMinutes / availableStudyDays);
  const requiredDailyLectures = +(totalLectures / availableStudyDays).toFixed(1);

  const targetMins = effectiveTargetDailyMinutes;
  const ratio = totalWorkloadMinutes === 0 ? 0 : requiredDailyMinutes / targetMins;

  let feasibilityStatus: FeasibilityStatus = 'ON_TRACK';
  let healthScore = 85;

  if (ratio <= 0.80) {
    feasibilityStatus = 'COMFORTABLE';
    healthScore = 98;
  } else if (ratio <= 0.95) {
    feasibilityStatus = 'ON_TRACK';
    healthScore = 88;
  } else if (ratio <= 1.05) {
    feasibilityStatus = 'TIGHT';
    healthScore = 72;
  } else if (ratio <= 1.25) {
    feasibilityStatus = 'AT_RISK';
    healthScore = 50;
  } else {
    feasibilityStatus = 'IMPOSSIBLE';
    healthScore = 20;
  }

  // Realistic projected completion date using day-by-day capacity
  let simulatedMins = 0;
  let simulatedDayIndex = 0;
  while (simulatedMins < totalWorkloadMinutes && simulatedDayIndex < MAX_PLAN_HORIZON_DAYS) {
    const curDateStr = addDaysToDate(settings.startDate, simulatedDayIndex);
    const [y, m, d] = curDateStr.split('-').map(Number);
    const dayOfWeek = new Date(y, m - 1, d).getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const dayCap = isWeekend
      ? (safeWeekendMins ?? targetMins)
      : (safeWeekdayMins ?? targetMins);
    simulatedMins += Math.max(30, dayCap);
    simulatedDayIndex++;
  }
  const neededDays = totalWorkloadMinutes === 0 ? 0 : Math.max(1, simulatedDayIndex);
  const projectedCompletionDate = neededDays === 0
    ? settings.startDate
    : addDaysToDate(settings.startDate, neededDays - 1);
  const bufferDaysRemaining = Math.max(0, calendarDays - neededDays);

  return {
    totalLectures,
    totalLectureMinutes,
    totalPracticeQuestions,
    totalPracticeMinutes,
    totalRevisionMinutes,
    totalTestMinutes,
    totalWorkloadMinutes,
    totalWorkloadHours,
    calendarDays,
    availableStudyDays,
    requiredDailyMinutes,
    requiredDailyLectures,
    feasibilityStatus,
    feasibilityRatio: +ratio.toFixed(2),
    projectedCompletionDate,
    bufferDaysRemaining,
    healthScore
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

export function generateRoadmap(plan: BacklogPlan): RoadmapDay[] {
  const { subjects, settings } = plan;
  const targetDailyMinutes = Math.max(30, settings.targetDailyMinutes || 240);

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
        tasks: subTasks
      });
    }
  });

  const roadmap: RoadmapDay[] = [];
  let currentDayIndex = 1;
  const startDateStr = settings.startDate || getLocalDateString();
  let subjectRotationIndex = 0;

  // Distribute tasks across days with round-robin subject rotation
  while (subjectQueues.some(q => q.tasks.length > 0)) {
    const dayDate = addDaysToDate(startDateStr, currentDayIndex - 1);
    const dayTasks: RoadmapTask[] = [];

    // Weekday vs Weekend capacity
    const [y, m, d] = dayDate.split('-').map(Number);
    const dayOfWeek = new Date(y, m - 1, d).getDay(); // 0 = Sun, 6 = Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    const baseDayCapacity = isWeekend
      ? (settings.weekendDailyMinutes || targetDailyMinutes)
      : (settings.weekdayDailyMinutes || targetDailyMinutes);

    // Enforce anti-burnout surge cap: max 15% surge or max 60 mins extra per day
    const surgeLimit = settings.maxDailySurgeMinutes || Math.min(60, Math.round(baseDayCapacity * 0.15));
    let dayCapacity = baseDayCapacity;

    if (settings.recoveryStrategy === 'WEEKEND_CATCHUP') {
      dayCapacity = isWeekend ? baseDayCapacity + surgeLimit : baseDayCapacity;
    } else {
      dayCapacity = baseDayCapacity + Math.round(surgeLimit * 0.6);
    }

    let dayRemainingMins = dayCapacity;

    // Check if we should make this day a lighter test/revision day
    let hasTest = false;

    let safetyLoop = 0;
    while (dayRemainingMins > 20 && subjectQueues.some(q => q.tasks.length > 0) && safetyLoop < 20) {
      safetyLoop++;

      const numTotalQueues = subjectQueues.length;
      let chosenQueue: typeof subjectQueues[0] | null = null;
      let chosenTaskIndex = -1;

      // Subject Rotation: Attempt round-robin selection starting at subjectRotationIndex
      const overflowAllowance = Math.min(30, Math.round(dayCapacity * 0.15));
      for (let offset = 0; offset < numTotalQueues; offset++) {
        const qIdx = (subjectRotationIndex + offset) % numTotalQueues;
        const q = subjectQueues[qIdx];
        if (!q || q.tasks.length === 0) continue;

        const headTask = q.tasks[0];
        if (headTask.durationMinutes <= dayRemainingMins + overflowAllowance) {
          chosenQueue = q;
          chosenTaskIndex = 0;
          subjectRotationIndex = (qIdx + 1) % numTotalQueues;
          break;
        }
      }

      // If head task didn't fit, check if any subject in rotation has a smaller task (e.g. revision or practice)
      // BUT strictly enforce that prerequisite tasks from the same chapter are not skipped!
      if (!chosenQueue) {
        for (let offset = 0; offset < numTotalQueues; offset++) {
          const qIdx = (subjectRotationIndex + offset) % numTotalQueues;
          const q = subjectQueues[qIdx];
          if (!q || q.tasks.length === 0) continue;

          const smallerIdx = q.tasks.findIndex((t, idx) => {
            if (t.durationMinutes > dayRemainingMins) return false;
            // Prerequisite check: ensure no prior tasks belonging to the same chapter remain unscheduled
            const hasUnscheduledPrereqsInChapter = q.tasks.slice(0, idx).some(prev => prev.chapterId === t.chapterId);
            if (hasUnscheduledPrereqsInChapter) return false;
            return true;
          });

          if (smallerIdx !== -1) {
            chosenQueue = q;
            chosenTaskIndex = smallerIdx;
            subjectRotationIndex = (qIdx + 1) % numTotalQueues;
            break;
          }
        }
      }

      if (chosenQueue && chosenTaskIndex !== -1) {
        const popped = chosenQueue.tasks.splice(chosenTaskIndex, 1)[0];
        dayTasks.push({
          ...popped,
          plannedDate: dayDate,
          dayIndex: currentDayIndex
        });
        dayRemainingMins -= popped.durationMinutes;

        if (popped.type === 'test') {
          hasTest = true;
          // Don't overload test days with heavy work
          dayRemainingMins = Math.min(dayRemainingMins, 30);
        }
      } else {
        // If the day is completely empty and no task fits within dayRemainingMins,
        // force-schedule the head task from the current rotation queue to avoid an infinite 365 empty-day loop.
        if (dayTasks.length === 0) {
          for (let offset = 0; offset < numTotalQueues; offset++) {
            const qIdx = (subjectRotationIndex + offset) % numTotalQueues;
            const q = subjectQueues[qIdx];
            if (q && q.tasks.length > 0) {
              const popped = q.tasks.shift()!;
              dayTasks.push({
                ...popped,
                plannedDate: dayDate,
                dayIndex: currentDayIndex
              });
              dayRemainingMins = 0;
              subjectRotationIndex = (qIdx + 1) % numTotalQueues;
              if (popped.type === 'test') {
                hasTest = true;
              }
              break;
            }
          }
        }
        // Day complete
        break;
      }
    }

    const dayTotalMinutes = dayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    let dayType: RoadmapDay['dayType'] = 'LEARNING';
    if (hasTest) {
      dayType = 'TEST';
    } else if (dayTasks.some(t => t.type === 'revision')) {
      dayType = 'REVISION';
    } else if (dayTotalMinutes < targetDailyMinutes * 0.6) {
      dayType = 'LIGHT';
    }

    const todayDateStr = getLocalDateString();
    roadmap.push({
      dayIndex: currentDayIndex,
      date: dayDate,
      dayType,
      tasks: dayTasks,
      totalMinutes: dayTotalMinutes,
      isToday: dayDate === todayDateStr
    });

    currentDayIndex++;
    if (currentDayIndex > MAX_PLAN_HORIZON_DAYS) break; // Hard safety cap (FORT-013)
  }

  return roadmap;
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
  }
) {
  const tempSettings: BacklogPlanSettings = {
    ...plan.settings,
    ...overrides
  };

  const metrics = calculateMetrics(plan.subjects, tempSettings);
  return {
    metrics,
    daysSaved: plan.metrics.calendarDays - metrics.calendarDays,
    hoursDiff: +((tempSettings.targetDailyMinutes - plan.settings.targetDailyMinutes) / 60).toFixed(1)
  };
}

export function reconstructPlanFromTodos(todos: Todo[]): BacklogPlan | null {
  const backlogTasks = todos.filter(t => t.isBacklogTask && !t.isDeleted);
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
  }>> = {};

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
    if (!map.has(chapName)) {
      map.set(chapName, {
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

    const chapEntry = map.get(chapName)!;
    if (t.backlogTaskType === 'lecture') {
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
      const lecs = c.lectures.length > 0 ? c.lectures.sort((a, b) => a - b) : [1];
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

  const settings: BacklogPlanSettings = {
    startDate,
    deadlineDate,
    capacityMode: 'hours',
    targetDailyMinutes,
    targetDailyLectures: Math.max(1, Math.round(targetDailyMinutes / 105)),
    revisionEnabled: true,
    revisionAfterEveryNLectures: 6,
    revisionDurationMinutes: 45,
    testEnabled: true,
    testAfterChapterCompletion: true,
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
