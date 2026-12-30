import { describe, it, expect } from 'vitest';
import {
  deriveProgressFromRawLifeOsStore,
  mergeLifeOsProgressIntoSummary,
  parseLifeOsProgressSnapshot,
} from './progress';
import type { LifeOsAlignmentSummary } from './types';

function makeBaseSummary(): LifeOsAlignmentSummary {
  return {
    overallPercent: 50,
    todayStr: '2026-12-30',
    areas: {
      body: { percent: 100, done: 1, total: 1 },
      mind: { percent: null, done: 0, total: 0 },
      work: { percent: 0, done: 0, total: 1 },
      people: { percent: null, done: 0, total: 0 },
    },
    tasksDone: 0,
    tasksTotal: 1,
    tasksRatio: 0,
    habitsDone: 0,
    habitsTotal: 0,
    habitsRatio: 0,
    focusMinutesToday: 0,
    focusTargetMinutes: 240,
    focusRatio: 0,
    sleepHoursToday: 7,
    sleepGoalHours: 7,
    sleepRatio: 1,
    streakDays: 5,
    syncedRecordsTotal: 3,
    goalsCount: 1,
    backlogChaptersRemaining: 0,
    daysToExam: 30,
    examLabel: 'JEE',
    hasLiveLifeOsData: false,
  };
}

describe('Life OS 2027 real progress sync helpers', () => {
  it('parses valid progress snapshot for today and rejects stale dates', () => {
    const raw = JSON.stringify({
      date: '2026-12-30',
      updatedAt: 123,
      overallPercent: 84,
      areas: {
        body: { percent: 100, done: 2, total: 2 },
        mind: { percent: 100, done: 1, total: 1 },
        work: { percent: 52, done: 1, total: 2 },
        people: { percent: null, done: 0, total: 0 },
      },
      tasksDone: 1,
      tasksTotal: 2,
      habitsDone: 1,
      habitsTotal: 1,
      focusMinutesToday: 50,
      sleepMinutesToday: 450,
      sleepGoalMinutes: 420,
      waterLabel: '1.5L water',
      workoutLabel: '8 sets',
      suppsLabel: '2/2 supps',
      readingLabel: '15p read',
      journalDone: true,
      peopleLabel: '1 connected',
      personalEntriesCount: 6,
    });

    expect(parseLifeOsProgressSnapshot(raw, '2026-12-29')).toBeNull();
    const parsed = parseLifeOsProgressSnapshot(raw, '2026-12-30');
    expect(parsed?.overallPercent).toBe(84);
    expect(parsed?.waterLabel).toBe('1.5L water');
    expect(parsed?.areas.mind.percent).toBe(100);

    const merged = mergeLifeOsProgressIntoSummary(makeBaseSummary(), parsed);
    expect(merged.overallPercent).toBe(84);
    expect(merged.hasLiveLifeOsData).toBe(true);
    expect(merged.workoutLabel).toBe('8 sets');
    expect(merged.readingLabel).toBe('15p read');
    expect(merged.journalDone).toBe(true);
    expect(merged.personalEntriesCount).toBe(6);
    expect(merged.tasksDone).toBe(1);
    expect(merged.tasksTotal).toBe(2);
  });

  it('derives real Body/Mind/Work/People progress directly from raw lifeOS.v1 store', () => {
    const rawStore = JSON.stringify({
      profile: { unit: 'ml', target: 2000, sleepGoal: 420, readGoal: 10 },
      items: [
        { id: 'p1', uid: '', title: 'Buy groceries', date: '2026-12-30', done: true, area: 'work' },
      ],
      habits: [
        { id: 'h1', name: 'Stretch', days: [0, 1, 2, 3, 4, 5, 6], area: 'body', log: { '2026-12-30': 1 } },
      ],
      goals: [],
      water: { '2026-12-30': [{ id: 'w1', ml: 1500 }] },
      sleep: { '2026-12-30': { min: 420 } },
      supps: [{ id: 's1', name: 'Creatine', days: [], log: { '2026-12-30': 1 } }],
      books: [{ id: 'b1', title: 'Dune', log: [{ id: 'l1', date: '2026-12-30', n: 10 }] }],
      journal: { '2026-12-30': { text: 'Focused day', mood: 5 } },
      workout: { sessions: [{ id: 'wo1', date: '2026-12-30', sets: [{ reps: 10 }, { reps: 10 }] }] },
      people: [{ id: 'pe1', name: 'Mom', log: { '2026-12-30': 'called' } }],
      focus: { sessions: [{ id: 'f1', date: '2026-12-30', minutes: 45 }] },
    });

    const snap = deriveProgressFromRawLifeOsStore(rawStore, '2026-12-30');
    expect(snap).not.toBeNull();
    expect(snap?.areas.mind.percent).toBe(100);
    expect(snap?.areas.work.percent).toBe(100);
    expect(snap?.areas.people.percent).toBe(100);
    expect(snap?.waterLabel).toBe('1.5L water');
    expect(snap?.workoutLabel).toBe('2 sets');
    expect(snap?.suppsLabel).toBe('1/1 supps');
    expect(snap?.readingLabel).toBe('10/10p read');
    expect(snap?.journalDone).toBe(true);
    expect(snap?.peopleLabel).toBe('1 connected');
    expect(snap?.overallPercent).toBeGreaterThanOrEqual(90);
  });
});
