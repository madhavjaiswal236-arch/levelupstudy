import {
  addCalendarDays,
  getLocalDateString,
  getLogicalDate,
  getRolloverOffsetHours,
} from '@/lib/utils';
import type { Todo, Habit, MonthlyGoal } from '@/context/AppContext';
import type {
  LifeOsSyncPayload,
  LifeOsAlignmentSummary,
  LifeOsSourceState,
  LifeOsItem,
  LifeOsHabit,
  LifeOsGoal,
  LifeOsStreak,
  LifeOsFocusSession,
  LifeOsBook,
  LifeOsSleepRecord,
} from './types';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const HHMM_RE = /^(\d{1,2}):(\d{2})/;
const ISO_DATETIME_LOCAL_RE = /^\d{4}-\d{2}-\d{2}[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const ISO_WITH_TZ_RE = /(?:Z|[+-]\d{2}:\d{2})$/i;

function clip(value: string | undefined | null, maxLen: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLen);
}

export function extractDateStr(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(DATE_RE);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function parseTimeMinutes(raw: string | undefined | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();

  // Wall-clock ISO datetime without explicit timezone suffix: read HH:MM directly
  const localIso = trimmed.match(ISO_DATETIME_LOCAL_RE);
  if (localIso) {
    const h = Number(localIso[1]);
    const m = Number(localIso[2]);
    if (h >= 0 && h < 24 && m >= 0 && m < 60) return h * 60 + m;
  }

  // Full ISO datetime with explicit timezone offset / Z: convert to local wall clock
  if (trimmed.includes('T') && ISO_WITH_TZ_RE.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.getHours() * 60 + parsed.getMinutes();
    }
  }

  // Plain HH:MM string (e.g., "14:30")
  const hhmm = trimmed.match(HHMM_RE);
  if (hhmm) {
    const h = Number(hhmm[1]);
    const m = Number(hhmm[2]);
    if (h >= 0 && h < 24 && m >= 0 && m < 60) return h * 60 + m;
  }

  return null;
}

function resolveDurationMinutes(task: Todo): number | null {
  if (typeof task.durationMinutes === 'number' && Number.isFinite(task.durationMinutes) && task.durationMinutes > 0) {
    return Math.min(1440, Math.max(5, Math.round(task.durationMinutes)));
  }
  const startMin = parseTimeMinutes(task.startTime);
  const endMin = parseTimeMinutes(task.endTime);
  if (startMin != null && endMin != null && endMin > startMin) {
    return Math.min(1440, Math.max(5, endMin - startMin));
  }
  if (typeof task.lectureHours === 'number' && Number.isFinite(task.lectureHours) && task.lectureHours > 0) {
    return Math.min(1440, Math.max(5, Math.round(task.lectureHours * 60)));
  }
  return null;
}

function buildTodoNote(task: Todo): string | undefined {
  const parts: string[] = [];
  if (task.subject) parts.push(task.subject);
  if (task.chapter) parts.push(task.chapter);
  if (typeof task.lectureNumber === 'number' && Number.isFinite(task.lectureNumber) && task.lectureNumber > 0) {
    parts.push(`Lecture ${task.lectureNumber}`);
  }
  if (typeof task.xpReward === 'number' && Number.isFinite(task.xpReward) && task.xpReward > 0) {
    parts.push(`${Math.round(task.xpReward)} XP`);
  }
  if (task.isBacklogTask) parts.push('Tracker 360');
  if (task.priority) parts.push(`Priority: ${task.priority}`);
  return parts.length ? clip(parts.join(' · '), 4000) : undefined;
}

function buildTodoTitle(task: Todo): string {
  const base = clip(task.text, 440);
  if (base) return base;
  if (task.subject && task.chapter) return clip(`${task.subject}: ${task.chapter}`, 440);
  return 'Study Task';
}

function mapTodoToItem(task: Todo, fallbackDate: string | null, forceDone?: boolean): LifeOsItem {
  const idStr = String(task.id);
  const uid = `levelup:todo:${idStr}`;
  const isDone = forceDone !== undefined ? forceDone : Boolean(task.completed);
  const dateStr =
    extractDateStr(task.dateScheduled) ||
    extractDateStr(task.startTime) ||
    (isDone ? extractDateStr(task.completedDate) : null) ||
    fallbackDate;
  const timeMin = parseTimeMinutes(task.startTime);
  const durMin = resolveDurationMinutes(task);
  const doneAt = isDone ? extractDateStr(task.completedDate) || dateStr : null;

  return {
    id: uid,
    uid,
    title: buildTodoTitle(task),
    date: dateStr,
    time: dateStr ? timeMin : null,
    dur: durMin,
    done: isDone,
    doneAt,
    cal: 1,
    area: 'work',
    note: buildTodoNote(task),
  };
}

function dayDiffUtc(fromDateStr: string, toDateStr: string): number | null {
  const a = extractDateStr(fromDateStr);
  const b = extractDateStr(toDateStr);
  if (!a || !b) return null;
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const aMs = Date.UTC(ay, am - 1, ad, 12, 0, 0);
  const bMs = Date.UTC(by, bm - 1, bd, 12, 0, 0);
  return Math.round((bMs - aMs) / 86400000);
}

function mapHabits(habits: Habit[], todayStr: string): LifeOsHabit[] {
  const defaultMonthKey = todayStr.slice(0, 7);
  const result: LifeOsHabit[] = [];
  const seen = new Set<string>();

  for (const h of Array.isArray(habits) ? habits : []) {
    if (!h || h.isDeleted) continue;
    const rawId = String(h.id ?? '').trim();
    const name = clip(h.name, 200);
    if (!rawId || !name || seen.has(rawId)) continue;
    seen.add(rawId);

    const monthKey =
      typeof h.monthKey === 'string' && /^\d{4}-\d{2}$/.test(h.monthKey.trim())
        ? h.monthKey.trim()
        : defaultMonthKey;
    const [yy, mm] = monthKey.split('-').map(Number);
    const maxDaysInMonth = new Date(yy, mm, 0).getDate();

    const log: Record<string, 1> = {};
    for (const rawDay of Array.isArray(h.completedDays) ? h.completedDays : []) {
      const day = Math.floor(Number(rawDay));
      if (Number.isFinite(day) && day >= 1 && day <= maxDaysInMonth) {
        log[`${monthKey}-${String(day).padStart(2, '0')}`] = 1;
      }
    }

    const id = `levelup:habit:${rawId}`;
    result.push({
      id,
      name,
      area: 'work',
      days: [0, 1, 2, 3, 4, 5, 6],
      created: `${monthKey}-01`,
      activeMonthKey: monthKey,
      log,
    });
  }

  return result;
}

function mapMonthlyGoals(goals: MonthlyGoal[], todayStr: string): LifeOsGoal[] {
  const monthNum = Number(todayStr.slice(5, 7));
  const out: LifeOsGoal[] = [];
  const seen = new Set<string>();

  for (const g of Array.isArray(goals) ? goals : []) {
    if (!g || g.isDeleted) continue;
    const rawId = String(g.id ?? '').trim();
    const text = clip(g.text, 300);
    if (!rawId || !text || seen.has(rawId)) continue;
    seen.add(rawId);

    const id = `levelup:goal:${rawId}`;
    out.push({
      id,
      title: text,
      why: 'Synced from LevelUp Study Habits',
      month: monthNum >= 1 && monthNum <= 12 ? monthNum : null,
      habitId: null,
      done: Boolean(g.completed),
      created: todayStr,
      steps: [],
      target: null,
      marks: {},
    });
  }

  return out;
}

function mapFocusSessions(source: LifeOsSourceState, todayStr: string): LifeOsFocusSession[] {
  const sessions: LifeOsFocusSession[] = [];
  const datesWithPracticeSessions = new Set<string>();
  const seenIds = new Set<string>();

  for (const ps of Array.isArray(source.practiceSessions) ? source.practiceSessions : []) {
    if (!ps || ps.isDeleted) continue;
    const date = extractDateStr(ps.date) || todayStr;
    const rawMinutes = Number(ps.timeSpent);
    if (!Number.isFinite(rawMinutes) || rawMinutes <= 0) continue;
    const minutes = Math.min(720, Math.max(1, Math.round(rawMinutes)));
    const id = `levelup:focus:ps:${String(ps.id)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    datesWithPracticeSessions.add(date);

    const labelParts = [clip(ps.subject, 80), clip(ps.chapter, 120)].filter(Boolean);
    if (Number.isFinite(ps.attempted) && ps.attempted > 0) {
      labelParts.push(`${ps.correct}/${ps.attempted} Qs`);
    }
    const [y, m, d] = date.split('-').map(Number);
    sessions.push({
      id,
      date,
      minutes,
      label: clip(labelParts.join(' · ') || 'Practice Session', 300),
      at: Date.UTC(y, m - 1, d, 12, 0, 0),
    });
  }

  // Fallback to aggregate hoursStudiedToday if no practiceSessions exist for today
  if (!datesWithPracticeSessions.has(todayStr)) {
    const hours = Number(source.hoursStudiedToday);
    if (Number.isFinite(hours) && hours > 0) {
      const minutes = Math.min(1440, Math.max(1, Math.round(hours * 60)));
      const [y, m, d] = todayStr.split('-').map(Number);
      sessions.push({
        id: `levelup:focus:day:${todayStr}`,
        date: todayStr,
        minutes,
        label: 'Study Time (LevelUp)',
        at: Date.UTC(y, m - 1, d, 12, 0, 0),
      });
    }
  }

  // Fallback for historical days without granular practiceSessions
  for (const entry of Array.isArray(source.history) ? source.history : []) {
    const date = extractDateStr(entry?.date);
    if (!date || date === todayStr || datesWithPracticeSessions.has(date)) continue;
    const hours = Number(entry?.hoursStudied);
    if (!Number.isFinite(hours) || hours <= 0) continue;
    const id = `levelup:focus:day:${date}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const [y, m, d] = date.split('-').map(Number);
    sessions.push({
      id,
      date,
      minutes: Math.min(1440, Math.max(1, Math.round(hours * 60))),
      label: 'Study Time (History)',
      at: Date.UTC(y, m - 1, d, 12, 0, 0),
    });
  }

  return sessions;
}

function mapSleepMap(source: LifeOsSourceState, todayStr: string): Record<string, LifeOsSleepRecord> {
  const sleep: Record<string, LifeOsSleepRecord> = {};

  // First load history sleep records (lower priority)
  for (const entry of Array.isArray(source.history) ? source.history : []) {
    const date = extractDateStr(entry?.date);
    const hours = Number(entry?.sleepTime);
    if (date && Number.isFinite(hours) && hours > 0 && hours <= 24) {
      sleep[date] = { min: Math.min(1440, Math.max(1, Math.round(hours * 60))) };
    }
  }

  // Then overlay live lifeMetrics (higher priority)
  const fallbackYear = todayStr.slice(0, 4);
  const fallbackMonth = todayStr.slice(5, 7);
  for (const metric of Array.isArray(source.lifeMetrics) ? source.lifeMetrics : []) {
    const hours = Number(metric?.sleep);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) continue;
    let date = extractDateStr(metric?.date);
    if (!date && Number.isFinite(metric?.day) && metric.day >= 1 && metric.day <= 31) {
      date = `${fallbackYear}-${fallbackMonth}-${String(Math.floor(metric.day)).padStart(2, '0')}`;
    }
    if (date) {
      sleep[date] = { min: Math.min(1440, Math.max(1, Math.round(hours * 60))) };
    }
  }

  return sleep;
}

function mapSyllabusBooks(source: LifeOsSourceState, todayStr: string): LifeOsBook[] {
  const books: LifeOsBook[] = [];
  const subjects = Object.keys(source.syllabus || {});

  subjects.forEach((subject, idx) => {
    const chapters = source.syllabus?.[subject as keyof typeof source.syllabus];
    if (!Array.isArray(chapters) || chapters.length === 0) return;

    const ongoingName = source.ongoingChapters?.[subject];
    const targetChapter =
      (ongoingName && chapters.find((c) => c.name === ongoingName)) ||
      chapters.find((c) => (c.lectures ?? 0) > 0 && (c.backlog ?? 0) > 0) ||
      chapters.find((c) => (c.mastery ?? 0) > 0 && (c.mastery ?? 0) < 100) ||
      null;

    if (!targetChapter) return;
    const completedLectures = Math.max(0, Math.round(Number(targetChapter.lectures) || 0));
    const backlogLectures = Math.max(0, Math.round(Number(targetChapter.backlog) || 0));
    const hasLectureCounts = completedLectures + backlogLectures > 0;
    const total = hasLectureCounts ? completedLectures + backlogLectures : 100;
    const done = hasLectureCounts
      ? completedLectures
      : Math.max(0, Math.min(100, Math.round(Number(targetChapter.mastery) || 0)));

    books.push({
      id: `levelup:book:${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title: clip(`${subject}: ${targetChapter.name}`, 300),
      author: 'LevelUp Syllabus',
      kind: 'course',
      pages: total,
      page: done,
      shelf: done >= total ? 'done' : 'now',
      rating: null,
      look: idx % 8,
      started: extractDateStr(source.appStartDate) || todayStr,
      finished: done >= total ? todayStr : null,
      created: extractDateStr(source.appStartDate) || todayStr,
      nowAt: Date.now(),
      log: done > 0 ? [{ id: `levelup:blog:${subject}`, date: todayStr, n: 0 }] : [],
      notes: [],
    });
  });

  return books;
}

function mapBacklogGoal(plan: LifeOsSourceState['backlogPlan'], todayStr: string): {
  goal: LifeOsGoal | null;
  remainingChapters: number;
} {
  if (!plan || !Array.isArray(plan.subjects) || plan.subjects.length === 0) {
    return { goal: null, remainingChapters: 0 };
  }

  const allChapters = plan.subjects.flatMap((subj) =>
    (Array.isArray(subj?.chapters) ? subj.chapters : []).map((ch) => ({
      ...ch,
      subjectLabel: ch.subject || subj.name || '',
    })),
  );
  if (allChapters.length === 0) {
    return { goal: null, remainingChapters: 0 };
  }

  const deadlineDate = extractDateStr(plan.settings?.deadlineDate);
  const monthNum = deadlineDate ? Number(deadlineDate.slice(5, 7)) : Number(todayStr.slice(5, 7));

  let completedCount = 0;
  const steps = allChapters.slice(0, 60).map((ch) => {
    const isDone = ch.status === 'COMPLETED' || (Number(ch.lecturesRemaining) === 0 && !ch.practice?.enabled);
    if (isDone) completedCount += 1;
    return {
      id: `levelup:step:${clip(ch.id || ch.name, 80)}`,
      text: clip(`${ch.subjectLabel ? ch.subjectLabel + ': ' : ''}${ch.name}`, 300),
      done: isDone,
      doneAt: isDone ? todayStr : null,
    };
  });

  const remaining = Math.max(0, allChapters.length - completedCount);

  return {
    remainingChapters: remaining,
    goal: {
      id: `levelup:plan:${clip(plan.id || 'active', 120)}`,
      title: clip(`Tracker 360: ${allChapters.length} Chapter Roadmap`, 300),
      why: deadlineDate
        ? `Target completion by ${deadlineDate}`
        : 'Active adaptive backlog roadmap',
      month: monthNum >= 1 && monthNum <= 12 ? monthNum : null,
      habitId: null,
      done: completedCount >= allChapters.length,
      created: extractDateStr(plan.createdAt) || todayStr,
      steps,
      target: { n: allChapters.length, unit: 'chapters', have: completedCount },
      marks: {},
    },
  };
}

function resolveExamLabel(exam: LifeOsSourceState['targetExam']): string {
  if (!exam) return 'Target Exam';
  return String(exam).replace(/_/g, ' ').trim() || 'Target Exam';
}

export function buildLifeOsSyncPayload(
  source: LifeOsSourceState,
  explicitTodayStr?: string,
): { payload: LifeOsSyncPayload; summary: LifeOsAlignmentSummary } {
  const rollover = source.notificationSettings?.rolloverTime;
  const todayStr =
    extractDateStr(explicitTodayStr) || getLocalDateString(getLogicalDate(rollover));

  // 1. Collect & deduplicate all tasks (live todos win over logged/history copies)
  const itemsByUid = new Map<string, LifeOsItem>();

  // Historical completed tasks (lowest priority)
  for (const h of Array.isArray(source.history) ? source.history : []) {
    const hDate = extractDateStr(h?.date);
    for (const ct of Array.isArray(h?.completedTasks) ? h.completedTasks : []) {
      if (!ct || ct.isDeleted) continue;
      const item = mapTodoToItem(ct, hDate, true);
      if (!itemsByUid.has(item.uid)) itemsByUid.set(item.uid, item);
    }
  }

  // Logged today tasks
  for (const lt of Array.isArray(source.loggedTasksToday) ? source.loggedTasksToday : []) {
    if (!lt || lt.isDeleted) continue;
    const item = mapTodoToItem(lt, todayStr, true);
    itemsByUid.set(item.uid, item);
  }

  // Pending overdue tasks -> Later list (unscheduled date: null)
  for (const pt of Array.isArray(source.pendingTasks) ? source.pendingTasks : []) {
    if (!pt || pt.isDeleted) continue;
    const item = mapTodoToItem(pt, null);
    itemsByUid.set(item.uid, item);
  }

  // Live todos (highest priority, wins on ID collision)
  for (const t of Array.isArray(source.todos) ? source.todos : []) {
    if (!t || t.isDeleted) continue;
    const item = mapTodoToItem(t, extractDateStr(t.dateScheduled) || todayStr);
    itemsByUid.set(item.uid, item);
  }

  const items = Array.from(itemsByUid.values());

  // 2. Habits
  const habits = mapHabits(source.habits, todayStr);

  // 3. Goals (monthlyGoals + active BacklogPlan + exam countdown)
  const goals = mapMonthlyGoals(source.monthlyGoals, todayStr);
  const { goal: backlogGoal, remainingChapters } = mapBacklogGoal(source.backlogPlan, todayStr);
  if (backlogGoal) goals.push(backlogGoal);

  const deadlineDate =
    extractDateStr(source.class11EndDate) ||
    extractDateStr(source.backlogPlan?.settings?.deadlineDate);
  const rawDaysToExam = deadlineDate ? dayDiffUtc(todayStr, deadlineDate) : null;
  const daysToExam = rawDaysToExam != null && rawDaysToExam >= 0 ? rawDaysToExam : null;
  const examLabel = resolveExamLabel(source.targetExam);
  if (deadlineDate && daysToExam != null) {
    goals.push({
      id: 'levelup:goal:exam-countdown',
      title: clip(`${examLabel} Deadline (${deadlineDate})`, 300),
      why: `${daysToExam} days remaining in LevelUp Study`,
      month: Number(deadlineDate.slice(5, 7)),
      habitId: null,
      done: daysToExam === 0,
      created: extractDateStr(source.appStartDate) || todayStr,
      steps: [],
      target: null,
      marks: {},
    });
  }

  // 4. Streak
  const safeStreak = Math.max(0, Math.floor(Number(source.streakDays) || 0));
  const streaks: LifeOsStreak[] = [];
  if (safeStreak > 0) {
    const anchor = extractDateStr(source.lastStudyDate) || todayStr;
    const since = addCalendarDays(anchor, -(safeStreak - 1));
    streaks.push({
      id: 'levelup:streak:study',
      name: 'Study Streak',
      since,
      best: safeStreak,
      past: [],
    });
  }

  // 5. Focus sessions
  const focusSessions = mapFocusSessions(source, todayStr);

  // 6. Sleep map & profile
  const sleep = mapSleepMap(source, todayStr);
  const targetSleepHours = Math.max(
    1,
    Math.min(16, Number(source.scheduleProfile?.targetSleepHours) || 7),
  );
  const sleepGoalMins = Math.round(targetSleepHours * 60);
  const maxBlockMins = Math.round(
    Math.max(0.5, Math.min(4, Number(source.scheduleProfile?.maxConsecutiveStudyHours) || 1.5)) * 60,
  );
  const focusLengths: [number, number, number] = [25, 50, Math.max(60, Math.min(180, maxBlockMins))];

  // 7. Active Syllabus -> Reading Shelf
  const books = mapSyllabusBooks(source, todayStr);

  const rolloverMinutes = Math.round(getRolloverOffsetHours(rollover) * 60);

  const payload: LifeOsSyncPayload = {
    version: 1,
    generatedAt: Date.now(),
    todayStr,
    profile: {
      name: clip(source.playerName || 'Scholar', 60),
      sleepGoal: sleepGoalMins,
      lengths: focusLengths,
      weekStart: 1,
      rolloverMinutes,
    },
    items,
    habits,
    goals,
    streaks,
    focus: { sessions: focusSessions },
    books,
    sleep,
  };

  // 8. Compute live Alignment Summary for Protocols Entrance Gate preview ring
  const todayItems = items.filter((it) => it.date === todayStr);
  const tasksTotal = todayItems.length;
  const tasksDone = todayItems.filter((it) => it.done).length;
  const tasksRatio = tasksTotal > 0 ? tasksDone / tasksTotal : 0;

  const habitsTotal = habits.length;
  const habitsDone = habits.filter((h) => Boolean(h.log[todayStr])).length;
  const habitsRatio = habitsTotal > 0 ? habitsDone / habitsTotal : 0;

  const focusMinutesToday = focusSessions
    .filter((f) => f.date === todayStr)
    .reduce((acc, f) => acc + f.minutes, 0);
  const focusTargetMinutes = Math.max(
    60,
    Math.round(Math.max(1, Number(source.dailyGoalHours) || 4) * 60),
  );
  const focusRatio = Math.min(1, focusMinutesToday / focusTargetMinutes);

  const sleepTodayMins = sleep[todayStr]?.min ?? 0;
  const sleepHoursToday = sleepTodayMins > 0 ? Math.round((sleepTodayMins / 60) * 10) / 10 : null;
  const sleepRatio = sleepTodayMins > 0 ? Math.min(1, sleepTodayMins / sleepGoalMins) : 0;

  // Match Life OS 2027's exact dayScore math:
  // Body = sleep (when logged), Work = tasks + habits + focus (when > 0),
  // Mind / People activate from Life OS personal data via progress.ts.
  const bodyLines: number[] = [];
  if (sleepTodayMins > 0) bodyLines.push(sleepRatio);
  const workLines: number[] = [];
  for (const it of todayItems) workLines.push(it.done ? 1 : 0);
  for (const hb of habits) workLines.push(hb.log[todayStr] ? 1 : 0);
  if (focusMinutesToday > 0) workLines.push(1);

  const avgPct = (vals: number[]) =>
    vals.length > 0
      ? Math.round((vals.reduce((s, v) => s + Math.min(1, Math.max(0, v)), 0) / vals.length) * 100)
      : null;
  const bodyPct = avgPct(bodyLines);
  const workPct = avgPct(workLines);
  const activeAreaPcts = [bodyPct, workPct].filter((p): p is number => p !== null);
  const overallPercent =
    activeAreaPcts.length > 0
      ? Math.round(activeAreaPcts.reduce((s, v) => s + v, 0) / activeAreaPcts.length)
      : 0;

  const summary: LifeOsAlignmentSummary = {
    overallPercent,
    todayStr,
    areas: {
      body: {
        percent: bodyPct,
        done: bodyLines.filter((v) => v >= 0.999).length,
        total: bodyLines.length,
      },
      mind: { percent: null, done: 0, total: 0 },
      work: {
        percent: workPct,
        done: workLines.filter((v) => v >= 0.999).length,
        total: workLines.length,
      },
      people: { percent: null, done: 0, total: 0 },
    },
    tasksDone,
    tasksTotal,
    tasksRatio,
    habitsDone,
    habitsTotal,
    habitsRatio,
    focusMinutesToday,
    focusTargetMinutes,
    focusRatio,
    sleepHoursToday,
    sleepGoalHours: targetSleepHours,
    sleepRatio,
    streakDays: safeStreak,
    syncedRecordsTotal:
      items.length + habits.length + goals.length + streaks.length + focusSessions.length + Object.keys(sleep).length,
    goalsCount: goals.length,
    backlogChaptersRemaining: remainingChapters,
    daysToExam,
    examLabel,
    hasLiveLifeOsData: false,
  };

  return { payload, summary };
}
