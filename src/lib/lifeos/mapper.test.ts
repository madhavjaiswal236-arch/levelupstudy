import { describe, it, expect } from 'vitest';
import {
  buildLifeOsSyncPayload,
  extractDateStr,
  parseTimeMinutes,
} from './mapper';
import type { LifeOsSourceState } from './types';
import { processCanonicalTaskToggle } from '@/lib/taskContract';

function createBaseSource(): LifeOsSourceState {
  return {
    playerName: 'Aarav',
    todos: [
      {
        id: 't1',
        text: 'Electrostatics Lecture 3',
        completed: false,
        xpReward: 120,
        type: 'study',
        priority: 'High',
        subject: 'Physics',
        chapter: 'Electrostatics',
        lectureNumber: 3,
        dateScheduled: '2026-12-30',
        startTime: '2026-12-30T16:30:00',
        durationMinutes: 90,
        isBacklogTask: true,
      },
      {
        id: 't2',
        text: 'Organic Chemistry Revision',
        completed: true,
        xpReward: 80,
        type: 'revision',
        subject: 'Chemistry',
        chapter: 'Aldehydes',
        dateScheduled: '2026-12-30',
        completedDate: '2026-12-30',
        startTime: '09:15',
        endTime: '10:00',
      },
      {
        id: 't-deleted',
        text: 'Deleted Task',
        completed: false,
        xpReward: 50,
        type: 'study',
        isDeleted: true,
        dateScheduled: '2026-12-30',
      },
    ],
    loggedTasksToday: [
      {
        id: 't2',
        text: 'Organic Chemistry Revision (stale logged copy)',
        completed: true,
        xpReward: 80,
        type: 'revision',
        dateScheduled: '2026-12-30',
      },
    ],
    pendingTasks: [
      {
        id: 'p1',
        text: 'Solve 20 Limits PYQs',
        completed: false,
        xpReward: 100,
        type: 'practice',
        subject: 'Maths',
        chapter: 'Limits',
      },
    ],
    history: [
      {
        date: '2026-12-29',
        hoursStudied: 5.5,
        xpEarned: 900,
        completedTasks: [
          {
            id: 'h1',
            text: 'Thermodynamics DPP 4',
            completed: true,
            xpReward: 90,
            type: 'practice',
          },
        ],
        sleepTime: 6.5,
        screenTime: 3.2,
      },
    ],
    habits: [
      {
        id: 'hab1',
        name: 'Morning Revision',
        completedDays: [28, 29, 30, 99],
        monthKey: '2026-12',
      },
      {
        id: 'hab-del',
        name: 'Old Deleted Habit',
        completedDays: [1],
        monthKey: '2026-12',
        isDeleted: true,
      },
    ],
    monthlyGoals: [
      { id: 'g1', text: 'Finish Mechanics', completed: false },
      { id: 'g2', text: 'Complete NCERT Bio Ch 4', completed: true },
    ],
    lifeMetrics: [
      { day: 30, sleep: 7.5, screenTime: 2.0, date: '2026-12-30' },
      { day: 29, sleep: 8.0, screenTime: 2.5, date: '2026-12-29' },
      { day: 28, sleep: 35, screenTime: 1, date: '2026-12-28' }, // invalid >24h guarded
    ],
    practiceSessions: [
      {
        id: 'ps1',
        date: '2026-12-30',
        subject: 'Physics',
        chapter: 'Electrostatics',
        attempted: 30,
        correct: 24,
        timeSpent: 75,
        mistakes: [],
      },
    ],
    hoursStudiedToday: 3.0, // Should NOT double-count today because practiceSessions exists for 2026-12-30
    streakDays: 14,
    lastStudyDate: '2026-12-30',
    syllabus: {
      Physics: [
        {
          name: 'Electrostatics',
          tier: 'S',
          accuracy: 80,
          pyq: 40,
          confidence: 'Good',
          status: 'yellow',
          lectures: 4,
          backlog: 8,
          mastery: 35,
        },
      ],
      Chemistry: [],
      Mathematics: [],
    },
    ongoingChapters: { Physics: 'Electrostatics' },
    backlogPlan: {
      id: 'plan-1',
      createdAt: '2026-12-20',
      updatedAt: '2026-12-30',
      subjects: [
        {
          id: 'subj-phy',
          name: 'Physics',
          color: '#38bdf8',
          chapters: [
            {
              id: 'ch1',
              name: 'Magnetism',
              subject: 'Physics',
              order: 1,
              lecturesRemaining: 0,
              lectureDurationMinutes: 90,
              practice: { enabled: false, questionCount: 0, estimatedMinutesPerQuestion: 3 },
              status: 'COMPLETED',
            },
          ],
        },
        {
          id: 'subj-math',
          name: 'Mathematics',
          color: '#a855f7',
          chapters: [
            {
              id: 'ch2',
              name: 'Integration',
              subject: 'Mathematics',
              order: 1,
              lecturesRemaining: 7,
              lectureDurationMinutes: 90,
              practice: { enabled: true, questionCount: 30, estimatedMinutesPerQuestion: 4 },
              status: 'IN_PROGRESS',
            },
          ],
        },
      ],
      settings: {
        startDate: '2026-12-20',
        deadlineDate: '2027-01-15',
        capacityMode: 'hours',
        targetDailyMinutes: 240,
        targetDailyLectures: 2,
        revisionEnabled: true,
        revisionAfterEveryNLectures: 3,
        revisionDurationMinutes: 45,
        testEnabled: true,
        testAfterChapterCompletion: true,
        testDurationMinutes: 60,
        bufferDays: 2,
      },
      metrics: {
        totalLectures: 7,
        totalLectureMinutes: 630,
        totalPracticeQuestions: 30,
        totalPracticeMinutes: 120,
        totalRevisionMinutes: 90,
        totalTestMinutes: 60,
        totalWorkloadMinutes: 900,
        totalWorkloadHours: 15,
        calendarDays: 26,
        availableStudyDays: 24,
        requiredDailyMinutes: 38,
        requiredDailyLectures: 0.3,
        feasibilityStatus: 'COMFORTABLE',
        feasibilityRatio: 0.2,
        projectedCompletionDate: '2027-01-10',
        bufferDaysRemaining: 5,
        healthScore: 95,
      },
    },
    scheduleProfile: {
      weeklyDayTypes: {},
      targetSleepHours: 7,
      usualWakeTime: '06:00',
      maxConsecutiveStudyHours: 2,
    },
    notificationSettings: { rolloverTime: '04:00' },
    class11EndDate: '2027-01-20',
    targetExam: 'JEE_MAIN' as any,
    dailyGoalHours: 4,
    appStartDate: '2026-12-01',
  };
}

describe('Life OS 2027 mapper', () => {
  it('extracts dates and wall-clock times safely without timezone drift', () => {
    expect(extractDateStr('2026-12-30T23:45:00')).toBe('2026-12-30');
    expect(extractDateStr('invalid')).toBeNull();
    expect(parseTimeMinutes('2026-12-30T16:30:00')).toBe(16 * 60 + 30);
    expect(parseTimeMinutes('09:15')).toBe(9 * 60 + 15);
    expect(parseTimeMinutes('25:99')).toBeNull();
  });

  it('maps todos, backlog, habits, goals, streak, sleep, books, and deduplicates live records', () => {
    const source = createBaseSource();
    const { payload, summary } = buildLifeOsSyncPayload(source, '2026-12-30');

    expect(payload.profile.name).toBe('Aarav');
    expect(payload.profile.sleepGoal).toBe(420);
    expect(payload.profile.lengths).toEqual([25, 50, 120]);

    // Deleted task excluded, logged duplicate overridden by live todo t2
    const t2Items = payload.items.filter((i) => i.uid === 'levelup:todo:t2');
    expect(t2Items).toHaveLength(1);
    expect(t2Items[0].title).toBe('Organic Chemistry Revision');
    expect(t2Items[0].time).toBe(9 * 60 + 15);
    expect(t2Items[0].dur).toBe(45);
    expect(payload.items.some((i) => i.uid === 'levelup:todo:t-deleted')).toBe(false);

    // Pending task sits on Later list (date: null)
    const p1 = payload.items.find((i) => i.uid === 'levelup:todo:p1');
    expect(p1?.date).toBeNull();
    expect(p1?.time).toBeNull();

    // Historical task mapped with history date
    const h1 = payload.items.find((i) => i.uid === 'levelup:todo:h1');
    expect(h1?.date).toBe('2026-12-29');
    expect(h1?.done).toBe(true);

    // Habits omit deleted habit and invalid day 99
    expect(payload.habits).toHaveLength(1);
    expect(payload.habits[0].log).toEqual({
      '2026-12-28': 1,
      '2026-12-29': 1,
      '2026-12-30': 1,
    });

    // Goals include monthly goals + active backlog roadmap + exam countdown
    expect(payload.goals.some((g) => g.id === 'levelup:goal:g1')).toBe(true);
    const planGoal = payload.goals.find((g) => g.id === 'levelup:plan:plan-1');
    expect(planGoal?.steps).toHaveLength(2);
    expect(planGoal?.target).toEqual({ n: 2, unit: 'chapters', have: 1 });
    const examGoal = payload.goals.find((g) => g.id === 'levelup:goal:exam-countdown');
    expect(examGoal?.title).toBe('JEE MAIN Deadline (2027-01-20)');
    expect(payload.profile.rolloverMinutes).toBe(240);

    // Streak starts 13 days before 2026-12-30
    expect(payload.streaks).toEqual([
      {
        id: 'levelup:streak:study',
        name: 'Study Streak',
        since: '2026-12-17',
        best: 14,
        past: [],
      },
    ]);

    // Focus avoids double-counting today when practiceSessions exists, still maps yesterday from history
    const todayFocus = payload.focus.sessions.filter((f) => f.date === '2026-12-30');
    expect(todayFocus).toHaveLength(1);
    expect(todayFocus[0].minutes).toBe(75);
    const yesterdayFocus = payload.focus.sessions.filter((f) => f.date === '2026-12-29');
    expect(yesterdayFocus).toHaveLength(1);
    expect(yesterdayFocus[0].minutes).toBe(330);

    // Sleep prefers live lifeMetrics (8.0h = 480m) over history (6.5h), ignores invalid 35h
    expect(payload.sleep['2026-12-30']).toEqual({ min: 480 - 30 }); // 7.5h = 450m
    expect(payload.sleep['2026-12-29']).toEqual({ min: 480 });
    expect(payload.sleep['2026-12-28']).toBeUndefined();

    // Syllabus ongoing chapter mapped into Reading shelf
    expect(payload.books).toHaveLength(1);
    expect(payload.books[0].title).toBe('Physics: Electrostatics');
    expect(payload.books[0].page).toBe(4);
    expect(payload.books[0].pages).toBe(12);

    // Entrance gate alignment summary
    expect(summary.tasksDone).toBe(1);
    expect(summary.tasksTotal).toBe(2);
    expect(summary.habitsDone).toBe(1);
    expect(summary.habitsTotal).toBe(1);
    expect(summary.focusMinutesToday).toBe(75);
    expect(summary.sleepHoursToday).toBe(7.5);
    expect(summary.streakDays).toBe(14);
    expect(summary.backlogChaptersRemaining).toBe(1);
    expect(summary.daysToExam).toBe(21);
    expect(summary.overallPercent).toBeGreaterThan(0);
    expect(summary.overallPercent).toBeLessThanOrEqual(100);
  });

  it('is idempotent and handles empty state cleanly', () => {
    const empty: LifeOsSourceState = {
      playerName: '',
      todos: [],
      loggedTasksToday: [],
      pendingTasks: [],
      history: [],
      habits: [],
      monthlyGoals: [],
      lifeMetrics: [],
      practiceSessions: [],
      hoursStudiedToday: 0,
      streakDays: 0,
      lastStudyDate: null,
      syllabus: { Physics: [], Chemistry: [], Mathematics: [] },
      ongoingChapters: {},
      backlogPlan: null,
    };

    const { payload, summary } = buildLifeOsSyncPayload(empty, '2026-12-30');
    expect(payload.profile.name).toBe('Scholar');
    expect(payload.items).toEqual([]);
    expect(payload.habits).toEqual([]);
    expect(payload.goals).toEqual([]);
    expect(payload.streaks).toEqual([]);
    expect(payload.focus.sessions).toEqual([]);
    expect(payload.books).toEqual([]);
    expect(summary.overallPercent).toBe(0);
  });

  it('preserves XP idempotency when replaying TOGGLE_TODO via processCanonicalTaskToggle', () => {
    const source = createBaseSource();
    const first = processCanonicalTaskToggle(source.todos, source.syllabus, 't1', true);
    expect(first.xpToGrant).toBe(120);
    expect(first.isFirstCompletion).toBe(true);

    const unchecked = processCanonicalTaskToggle(first.updatedTodos, first.updatedSyllabus, 't1', false);
    expect(unchecked.xpToGrant).toBe(0);

    const rechecked = processCanonicalTaskToggle(unchecked.updatedTodos, unchecked.updatedSyllabus, 't1', true);
    expect(rechecked.xpToGrant).toBe(0);
    expect(rechecked.isFirstCompletion).toBe(false);
  });
});
