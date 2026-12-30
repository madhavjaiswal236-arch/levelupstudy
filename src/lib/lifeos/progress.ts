import { addCalendarDays } from '@/lib/utils';
import type {
  LifeOsAlignmentSummary,
  LifeOsAreaScore,
  LifeOsProgressSnapshot,
} from './types';

function clampPct(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function safeArea(raw: any): LifeOsAreaScore {
  const total = Math.max(0, Math.round(Number(raw?.total) || 0));
  const done = Math.max(0, Math.min(total, Math.round(Number(raw?.done) || 0)));
  const percent = clampPct(raw?.percent);
  return { percent: total > 0 ? percent : null, done, total };
}

export function getLifeOsStorageKey(namespace: string): string {
  const clean =
    namespace && (namespace === 'guest' || /^[A-Za-z0-9_-]{3,128}$/.test(namespace))
      ? namespace
      : 'guest';
  return `lifeOS.v1:${clean}`;
}

export function getLifeOsSummaryKey(namespace: string): string {
  return `${getLifeOsStorageKey(namespace)}.summary`;
}

export function parseLifeOsProgressSnapshot(
  raw: string | null,
  expectedDate: string,
): LifeOsProgressSnapshot | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return null;
    if (d.date !== expectedDate) return null;
    return {
      date: String(d.date),
      updatedAt: Number(d.updatedAt) || 0,
      overallPercent: clampPct(d.overallPercent) ?? 0,
      areas: {
        body: safeArea(d.areas?.body),
        mind: safeArea(d.areas?.mind),
        work: safeArea(d.areas?.work),
        people: safeArea(d.areas?.people),
      },
      tasksDone: Math.max(0, Math.round(Number(d.tasksDone) || 0)),
      tasksTotal: Math.max(0, Math.round(Number(d.tasksTotal) || 0)),
      habitsDone: Math.max(0, Math.round(Number(d.habitsDone) || 0)),
      habitsTotal: Math.max(0, Math.round(Number(d.habitsTotal) || 0)),
      focusMinutesToday: Math.max(0, Math.round(Number(d.focusMinutesToday) || 0)),
      sleepMinutesToday:
        typeof d.sleepMinutesToday === 'number' && d.sleepMinutesToday > 0
          ? Math.round(d.sleepMinutesToday)
          : null,
      sleepGoalMinutes: Math.max(60, Math.round(Number(d.sleepGoalMinutes) || 420)),
      waterLabel: typeof d.waterLabel === 'string' && d.waterLabel ? d.waterLabel : undefined,
      workoutLabel: typeof d.workoutLabel === 'string' && d.workoutLabel ? d.workoutLabel : undefined,
      suppsLabel: typeof d.suppsLabel === 'string' && d.suppsLabel ? d.suppsLabel : undefined,
      readingLabel: typeof d.readingLabel === 'string' && d.readingLabel ? d.readingLabel : undefined,
      journalDone: Boolean(d.journalDone),
      peopleLabel: typeof d.peopleLabel === 'string' && d.peopleLabel ? d.peopleLabel : undefined,
      personalEntriesCount: Math.max(0, Math.round(Number(d.personalEntriesCount) || 0)),
    };
  } catch {
    return null;
  }
}

function avgPctFromVals(vals: number[]): number | null {
  if (!vals.length) return null;
  const sum = vals.reduce((acc, v) => acc + Math.max(0, Math.min(1, v)), 0);
  return Math.round((sum / vals.length) * 100);
}

/**
 * Fallback direct reader for lifeOS.v1:<ns> when the iframe hasn't emitted a fresh
 * LIFEOS_PROGRESS_SNAPSHOT for today yet (e.g. first load after midnight or standalone edits).
 */
export function deriveProgressFromRawLifeOsStore(
  rawStore: string | null,
  todayStr: string,
): LifeOsProgressSnapshot | null {
  if (!rawStore) return null;
  try {
    const s = JSON.parse(rawStore);
    if (!s || typeof s !== 'object') return null;
    const p = s.profile || {};
    const from = addCalendarDays(todayStr, -7);
    const hasLately = (map: any, fn?: (val: any) => boolean) =>
      map &&
      typeof map === 'object' &&
      Object.keys(map).some((d) => d >= from && d <= todayStr && (!fn || fn(map[d])));

    const bodyLines: number[] = [];
    const mindLines: number[] = [];
    const workLines: number[] = [];
    const peopleLines: number[] = [];

    // Body: workout, supps, water, sleep, food
    let workoutLabel: string | undefined;
    const wSessions = Array.isArray(s.workout?.sessions) ? s.workout.sessions : [];
    const todayWo = wSessions.find((x: any) => x && x.date === todayStr);
    if (todayWo && Array.isArray(todayWo.sets) && todayWo.sets.length > 0) {
      bodyLines.push(1);
      workoutLabel = `${todayWo.sets.length} sets`;
    }

    const supps = Array.isArray(s.supps) ? s.supps : [];
    const wd = new Date(`${todayStr}T12:00:00`).getDay();
    const dueSupps = supps.filter(
      (q: any) => q && (!Array.isArray(q.days) || q.days.length === 0 || q.days.includes(wd)),
    );
    let suppsLabel: string | undefined;
    if (dueSupps.length > 0) {
      const taken = dueSupps.filter((q: any) => q.log && q.log[todayStr]).length;
      bodyLines.push(taken / dueSupps.length);
      suppsLabel = `${taken}/${dueSupps.length} supps`;
    }

    let waterLabel: string | undefined;
    const waterList = Array.isArray(s.water?.[todayStr]) ? s.water[todayStr] : [];
    const waterMl = waterList.reduce((acc: number, e: any) => acc + (Number(e?.ml) || 0), 0);
    const waterTarget = Number(p.target) > 0 ? Number(p.target) : 2000;
    if (hasLately(s.water)) {
      bodyLines.push(Math.min(1, waterMl / waterTarget));
      if (waterMl > 0) {
        waterLabel =
          p.unit === 'oz'
            ? `${Math.round(waterMl / 29.5735)} oz water`
            : `${(waterMl / 1000).toFixed(1).replace(/\.0$/, '')}L water`;
      }
    }

    const sleepGoalMinutes = Number(p.sleepGoal) >= 60 ? Math.round(Number(p.sleepGoal)) : 420;
    const sleepMin = Number(s.sleep?.[todayStr]?.min) || 0;
    if (sleepMin > 0 || hasLately(s.sleep)) {
      bodyLines.push(sleepMin > 0 ? Math.min(1, sleepMin / sleepGoalMinutes) : 0);
    }

    // Mind: reading & journal
    const books = Array.isArray(s.books) ? s.books : [];
    const pagesToday = books.reduce((sum: number, bk: any) => {
      const logs = Array.isArray(bk?.log) ? bk.log : [];
      return (
        sum +
        logs
          .filter((l: any) => l && l.date === todayStr)
          .reduce((a: number, l: any) => a + (Number(l.n) || 0), 0)
      );
    }, 0);
    const readGoal = Number(p.readGoal) || 0;
    let readingLabel: string | undefined;
    if (readGoal > 0 && books.length > 0) {
      mindLines.push(Math.min(1, pagesToday / readGoal));
      if (pagesToday > 0) readingLabel = `${pagesToday}/${readGoal}p read`;
    } else if (pagesToday > 0) {
      mindLines.push(1);
      readingLabel = `${pagesToday}p read`;
    }

    const journalEntry = s.journal?.[todayStr];
    const journalDone = Boolean(journalEntry && (journalEntry.text || journalEntry.mood));
    if (hasLately(s.journal, (e: any) => Boolean(e && (e.text || e.mood)))) {
      mindLines.push(journalDone ? 1 : 0);
    }

    // Habits & Items (both LevelUp + personal)
    let habitsTotal = 0;
    let habitsDone = 0;
    for (const q of Array.isArray(s.habits) ? s.habits : []) {
      if (!q) continue;
      const scheduled = !Array.isArray(q.days) || q.days.length === 0 || q.days.includes(wd);
      if (!scheduled) continue;
      const done = Boolean(q.log && q.log[todayStr]);
      habitsTotal += 1;
      if (done) habitsDone += 1;
      const bucket =
        q.area === 'body' ? bodyLines : q.area === 'mind' ? mindLines : q.area === 'people' ? peopleLines : workLines;
      bucket.push(done ? 1 : 0);
    }

    let tasksTotal = 0;
    let tasksDone = 0;
    for (const it of Array.isArray(s.items) ? s.items : []) {
      if (!it || it.date !== todayStr || it.wk) continue;
      const done = Boolean(it.done);
      tasksTotal += 1;
      if (done) tasksDone += 1;
      const bucket =
        it.area === 'body'
          ? bodyLines
          : it.area === 'mind'
            ? mindLines
            : it.area === 'people'
              ? peopleLines
              : workLines;
      bucket.push(done ? 1 : 0);
    }

    const focusSessions = Array.isArray(s.focus?.sessions) ? s.focus.sessions : [];
    const focusMinutesToday = focusSessions
      .filter((f: any) => f && f.date === todayStr)
      .reduce((acc: number, f: any) => acc + Math.max(0, Number(f.minutes) || 0), 0);
    if (focusMinutesToday > 0) workLines.push(1);

    const people = Array.isArray(s.people) ? s.people : [];
    const talkedToday = people.filter((q: any) => q?.log?.[todayStr]).length;
    if (talkedToday > 0) {
      for (let i = 0; i < talkedToday; i += 1) peopleLines.push(1);
    }

    const bodyPct = avgPctFromVals(bodyLines);
    const mindPct = avgPctFromVals(mindLines);
    const workPct = avgPctFromVals(workLines);
    const peoplePct = avgPctFromVals(peopleLines);
    const active = [bodyPct, mindPct, workPct, peoplePct].filter((v): v is number => v !== null);
    const overallPercent = active.length > 0 ? Math.round(active.reduce((a, b) => a + b, 0) / active.length) : 0;

    const isPersonal = (id: unknown) => typeof id === 'string' && !id.startsWith('levelup:');
    const personalEntriesCount =
      (Array.isArray(s.items) ? s.items.filter((x: any) => isPersonal(x?.uid)).length : 0) +
      (Array.isArray(s.habits) ? s.habits.filter((x: any) => isPersonal(x?.id)).length : 0) +
      (Array.isArray(s.goals) ? s.goals.filter((x: any) => isPersonal(x?.id)).length : 0) +
      books.filter((x: any) => isPersonal(x?.id)).length +
      dueSupps.length +
      wSessions.length +
      people.length +
      (waterMl > 0 ? 1 : 0) +
      (journalDone ? 1 : 0);

    return {
      date: todayStr,
      updatedAt: 0,
      overallPercent,
      areas: {
        body: { percent: bodyPct, done: bodyLines.filter((v) => v >= 0.999).length, total: bodyLines.length },
        mind: { percent: mindPct, done: mindLines.filter((v) => v >= 0.999).length, total: mindLines.length },
        work: { percent: workPct, done: workLines.filter((v) => v >= 0.999).length, total: workLines.length },
        people: { percent: peoplePct, done: peopleLines.filter((v) => v >= 0.999).length, total: peopleLines.length },
      },
      tasksDone,
      tasksTotal,
      habitsDone,
      habitsTotal,
      focusMinutesToday,
      sleepMinutesToday: sleepMin > 0 ? sleepMin : null,
      sleepGoalMinutes,
      waterLabel,
      workoutLabel,
      suppsLabel,
      readingLabel,
      journalDone,
      peopleLabel: talkedToday > 0 ? `${talkedToday} connected` : undefined,
      personalEntriesCount,
    };
  } catch {
    return null;
  }
}

export function readStoredLifeOsProgress(
  namespace: string,
  expectedTodayStr: string,
): LifeOsProgressSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const snap = parseLifeOsProgressSnapshot(
      window.localStorage.getItem(getLifeOsSummaryKey(namespace)),
      expectedTodayStr,
    );
    if (snap) return snap;
    return deriveProgressFromRawLifeOsStore(
      window.localStorage.getItem(getLifeOsStorageKey(namespace)),
      expectedTodayStr,
    );
  } catch {
    return null;
  }
}

export function mergeLifeOsProgressIntoSummary(
  base: LifeOsAlignmentSummary,
  live: LifeOsProgressSnapshot | null,
): LifeOsAlignmentSummary {
  if (!live || live.date !== base.todayStr) {
    return base;
  }

  const sleepHours =
    live.sleepMinutesToday != null && live.sleepMinutesToday > 0
      ? Math.round((live.sleepMinutesToday / 60) * 10) / 10
      : base.sleepHoursToday;

  const tasksTotal = Math.max(base.tasksTotal, live.tasksTotal);
  const tasksDone = live.tasksTotal >= base.tasksTotal ? live.tasksDone : base.tasksDone;
  const habitsTotal = Math.max(base.habitsTotal, live.habitsTotal);
  const habitsDone = live.habitsTotal >= base.habitsTotal ? live.habitsDone : base.habitsDone;
  const focusMinutesToday = Math.max(base.focusMinutesToday, live.focusMinutesToday);

  return {
    ...base,
    overallPercent: live.overallPercent,
    areas: live.areas,
    tasksDone,
    tasksTotal,
    tasksRatio: tasksTotal > 0 ? tasksDone / tasksTotal : 0,
    habitsDone,
    habitsTotal,
    habitsRatio: habitsTotal > 0 ? habitsDone / habitsTotal : 0,
    focusMinutesToday,
    focusRatio: Math.min(1, focusMinutesToday / Math.max(1, base.focusTargetMinutes)),
    sleepHoursToday: sleepHours,
    waterLabel: live.waterLabel,
    workoutLabel: live.workoutLabel,
    suppsLabel: live.suppsLabel,
    readingLabel: live.readingLabel,
    journalDone: live.journalDone,
    peopleLabel: live.peopleLabel,
    personalEntriesCount: live.personalEntriesCount,
    hasLiveLifeOsData: true,
  };
}
