import { describe, it, expect, vi } from 'vitest';
import {
  buildTodosFromRoadmapPreservingProgress,
  filterCompletedBacklogDuplicates,
  syncScheduleWithRoadmap,
  normalizeCalendarTitle,
  mergeSyncedTodosWithLatest,
} from './syncRoadmap';
import { classifyPracticeSubtype, classifyRevisionSubtype, getTaskSignature } from './signature';
import { generateRoadmap } from './engine';
import type { BacklogPlan, RoadmapDay } from './types';
import type { Todo } from '@/context/AppContext';
import { filterTodayTasks } from '@/lib/utils';

const makeRoadmap = (): RoadmapDay[] => [
  {
    dayIndex: 14,
    date: '2026-11-14',
    dayType: 'LEARNING',
    totalMinutes: 180,
    tasks: [
      {
        id: 't_d14_1',
        type: 'lecture',
        subject: 'Physics',
        chapter: 'friction',
        chapterId: 'ch_fric',
        lectureNumber: 1,
        title: 'friction — Lecture 1',
        durationMinutes: 180,
        plannedDate: '2026-11-14',
        dayIndex: 14,
      },
    ],
  },
  {
    dayIndex: 15,
    date: '2026-11-15',
    dayType: 'LEARNING',
    totalMinutes: 720,
    tasks: [
      {
        id: 't_d15_1',
        type: 'lecture',
        subject: 'Physics',
        chapter: 'friction',
        chapterId: 'ch_fric',
        lectureNumber: 2,
        title: 'friction — Lecture 2',
        durationMinutes: 180,
        plannedDate: '2026-11-15',
        dayIndex: 15,
      },
      {
        id: 't_d15_2',
        type: 'lecture',
        subject: 'Chemistry',
        chapter: 'Classification of Elements and Periodicity',
        chapterId: 'ch_class',
        lectureNumber: 4,
        title: 'Classification of Elements and Periodicity — Lecture 4',
        durationMinutes: 180,
        plannedDate: '2026-11-15',
        dayIndex: 15,
      },
      {
        id: 't_d15_3',
        type: 'lecture',
        subject: 'Mathematics',
        chapter: 'Trigonometric Functions',
        chapterId: 'ch_trig',
        lectureNumber: 1,
        title: 'Trigonometric Functions — Lecture 1',
        durationMinutes: 180,
        plannedDate: '2026-11-15',
        dayIndex: 15,
      },
      {
        id: 't_d15_4',
        type: 'lecture',
        subject: 'Physics',
        chapter: 'friction',
        chapterId: 'ch_fric',
        lectureNumber: 3,
        title: 'friction — Lecture 3',
        durationMinutes: 180,
        plannedDate: '2026-11-15',
        dayIndex: 15,
      },
    ],
  },
  {
    dayIndex: 16,
    date: '2026-11-16',
    dayType: 'REVISION',
    totalMinutes: 120,
    tasks: [
      {
        id: 't_d16_1',
        type: 'revision',
        subject: 'Physics',
        chapter: 'friction',
        chapterId: 'ch_fric',
        title: 'friction — Revision',
        durationMinutes: 120,
        plannedDate: '2026-11-16',
        dayIndex: 16,
      },
    ],
  },
];

const makePlan = (roadmap: RoadmapDay[]): BacklogPlan => ({
  id: 'plan_1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-15T00:00:00.000Z',
  subjects: [],
  settings: {
    startDate: '2026-11-14',
    deadlineDate: '2026-11-16',
    capacityMode: 'hours',
    targetDailyMinutes: 240,
    targetDailyLectures: 2,
    revisionEnabled: true,
    revisionAfterEveryNLectures: 6,
    revisionDurationMinutes: 60,
    testEnabled: true,
    testAfterChapterCompletion: true,
    testDurationMinutes: 90,
    bufferDays: 1,
  },
  metrics: {
    totalLectures: 6,
    totalLectureMinutes: 900,
    totalPracticeQuestions: 0,
    totalPracticeMinutes: 0,
    totalRevisionMinutes: 120,
    totalTestMinutes: 0,
    totalWorkloadMinutes: 1020,
    totalWorkloadHours: 17,
    calendarDays: 3,
    availableStudyDays: 2,
    requiredDailyMinutes: 420,
    requiredDailyLectures: 2,
    feasibilityStatus: 'ON_TRACK',
    feasibilityRatio: 1,
    projectedCompletionDate: '2026-11-16',
    bufferDaysRemaining: 1,
    healthScore: 85,
  },
  roadmap,
});

describe('syncRoadmap', () => {
  it('rebuilds Day 15 and preserves personal tasks in the roadmap window', () => {
    const roadmap = makeRoadmap();
    const existingTodos: Todo[] = [
      // Completed Chemistry task matching Day 15 #2
      {
        id: 101,
        text: 'Classification of Elements and Periodicity — Lecture 4',
        completed: true,
        completedAt: 1700000000000,
        completedDate: '2026-11-15',
        homeworkDone: true,
        dppDone: false,
        xpReward: 270,
        type: 'Lecture',
        subject: 'Chemistry',
        chapter: 'Classification of Elements and Periodicity',
        lectureNumber: 4,
        isBacklogTask: true,
        backlogChapterId: 'ch_class',
        backlogTaskType: 'lecture',
        dateScheduled: '2026-11-15',
      },
      // Stray non-roadmap task on 2026-11-15 ("his own stories in between")
      {
        id: 202,
        text: 'Random Extra Task Inside Roadmap Window',
        completed: false,
        xpReward: 60,
        type: 'Practice',
        subject: 'Physics',
        dateScheduled: '2026-11-15',
        startTime: '2026-11-15T11:00:00',
        endTime: '2026-11-15T12:00:00',
        calendarEventId: 'gcal_stray_local',
      },
      // Old backlog task from previous plan
      {
        id: 203,
        text: 'Old Backlog Task Removed From Roadmap',
        completed: false,
        xpReward: 60,
        type: 'Lecture',
        isBacklogTask: true,
        backlogChapterId: 'ch_old',
        dateScheduled: '2026-11-25',
      },
      // Undated incomplete task while today (2026-11-15) is inside roadmap window
      {
        id: 204,
        text: 'Undated Stray Task',
        completed: false,
        xpReward: 60,
        type: 'Practice',
      },
      // Non-backlog task strictly OUTSIDE roadmap window (must be preserved)
      {
        id: 301,
        text: 'Future Mock Exam Next Month',
        completed: false,
        xpReward: 100,
        type: 'Test',
        dateScheduled: '2026-12-10',
        startTime: '2026-12-10T10:00:00',
        endTime: '2026-12-10T13:00:00',
      },
    ];

    const result = buildTodosFromRoadmapPreservingProgress(roadmap, 'plan_1', existingTodos, {
      todayStr: '2026-11-15',
      nowMs: 1700050000000,
    });

    expect(result.planStartDate).toBe('2026-11-14');
    expect(result.planEndDate).toBe('2026-11-16');
    expect(result.activeRoadmapTodos).toHaveLength(6);

    // Filter Day 15 tasks using the exact Dashboard Today's Mission filter
    const todaysTasks = filterTodayTasks(result.activeRoadmapTodos, '2026-11-15');
    expect(todaysTasks.map((t) => t.text)).toEqual([
      'friction — Lecture 2',
      'Classification of Elements and Periodicity — Lecture 4',
      'Trigonometric Functions — Lecture 1',
      'friction — Lecture 3',
    ]);

    // Check sequential 09:00 + 15m break schedule on Day 15
    expect(todaysTasks[0].startTime).toBe('2026-11-15T09:00:00');
    expect(todaysTasks[0].endTime).toBe('2026-11-15T12:00:00');
    expect(todaysTasks[1].startTime).toBe('2026-11-15T12:15:00');
    expect(todaysTasks[1].endTime).toBe('2026-11-15T15:15:00');
    expect(todaysTasks[2].startTime).toBe('2026-11-15T15:30:00');
    expect(todaysTasks[2].endTime).toBe('2026-11-15T18:30:00');
    expect(todaysTasks[3].startTime).toBe('2026-11-15T18:45:00');
    expect(todaysTasks[3].endTime).toBe('2026-11-15T21:45:00');

    // Preserved completion metadata on matched Chemistry task
    expect(todaysTasks[1].completed).toBe(true);
    expect(todaysTasks[1].homeworkDone).toBe(true);
    expect(todaysTasks[1].xpReward).toBe(270);

    expect(result.deletedTodos).toHaveLength(0);
    expect(result.preservedOutsideTodos.map(t => t.id)).toEqual([202, 203, 204, 301]);
  });

  it('keeps a verified roadmap link and never removes unowned events or tasks', async () => {
    const roadmap = makeRoadmap();
    const plan = makePlan(roadmap);

    // Exact timestamp matching local 2026-11-15T12:15:00 .. 15:15:00
    const d15Task2Start = new Date('2026-11-15T12:15:00').toISOString();
    const d15Task2End = new Date('2026-11-15T15:15:00').toISOString();

    const fetchedEvents = [
      // Exact match for Day 15 task 2 (even with [Done] prefix) -> SHOULD BE KEPT
      {
        id: 'gcal_keep_1',
        extendedProperties: { private: { levelupManaged: 'true', levelupTaskId: '100', levelupPlanId: plan.id } },
        summary: '[Done] Classification of Elements and Periodicity — Lecture 4',
        start: { dateTime: d15Task2Start },
        end: { dateTime: d15Task2End },
      },
      // Wrong time for Day 15 task 1 -> SHOULD BE DELETED & RECREATED at 09:00
      {
        id: 'gcal_wrong_time',
        summary: 'friction — Lecture 2',
        start: { dateTime: new Date('2026-11-15T06:00:00').toISOString() },
        end: { dateTime: new Date('2026-11-15T09:00:00').toISOString() },
      },
      // Stray non-roadmap event inside roadmap window -> SHOULD BE DELETED
      {
        id: 'gcal_stray_in_window',
        summary: 'Random Distraction Event',
        start: { dateTime: new Date('2026-11-15T16:00:00').toISOString() },
        end: { dateTime: new Date('2026-11-15T17:00:00').toISOString() },
      },
      // All-day event on 2026-11-16 inside window -> SHOULD BE DELETED
      {
        id: 'gcal_allday_in_window',
        summary: 'Manual All Day Note',
        start: { date: '2026-11-16' },
        end: { date: '2026-11-17' },
      },
      // Read-only birthday inside window -> SHOULD NOT BE DELETED
      {
        id: 'gcal_birthday',
        eventType: 'birthday',
        summary: 'Friend Birthday',
        start: { date: '2026-11-15' },
        end: { date: '2026-11-16' },
      },
      // Event on 2026-11-20 strictly outside [2026-11-14 .. 2026-11-16] -> SHOULD NOT BE DELETED
      {
        id: 'gcal_outside',
        summary: 'Future Event',
        start: { dateTime: new Date('2026-11-20T10:00:00').toISOString() },
        end: { dateTime: new Date('2026-11-20T12:00:00').toISOString() },
      },
    ];

    const batchDeleteSpy = vi.fn(async (ids) => ids.length);
    let createCounter = 0;
    const createSpy = vi.fn(async (_title, startTime, endTime) => {
      createCounter++;
      return {
        id: `created_${createCounter}`,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      };
    });

    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [
        { id: 100, text: "Classification of Elements and Periodicity — Lecture 4", subject: "Chemistry",
          chapter: "Classification of Elements and Periodicity", backlogChapterId: "ch_class", lectureNumber: 4,
          type: "Lecture", isBacklogTask: true, backlogPlanId: plan.id, backlogTaskType: "lecture", completed: true, xpReward: 270 },
        {
          id: 900,
          text: 'Old deleted local task',
          completed: false,
          xpReward: 50,
          type: 'Practice',
          dateScheduled: '2026-11-15',
          calendarEventId: 'gcal_stray_from_todo',
        },
      ],
      hasGoogleAuth: true,
      todayStr: '2026-11-15',
      calendarOps: {
        fetchEvents: async () => fetchedEvents,
        batchDeleteEvents: batchDeleteSpy,
        createEventDirect: createSpy,
      },
    });

    expect(res.keptGoogleCount).toBe(1);
    expect(res.createdGoogleCount).toBe(5);
    expect(res.deletedGoogleCount).toBe(0);
    expect(batchDeleteSpy).not.toHaveBeenCalled();
    expect(res.finalTodos.find(t => t.id === 900)?.isDeleted).toBeFalsy();
    const activeSynced = res.finalTodos.filter(t => !t.isDeleted && t.backlogPlanId === plan.id);
    expect(activeSynced).toHaveLength(6);
    expect(activeSynced.every((t) => t.calendarSynced && Boolean(t.calendarEventId))).toBe(true);
  });

  it('handles midnight rollover cleanly when daily workload exceeds 15 hours', () => {
    const heavyRoadmap: RoadmapDay[] = [
      {
        dayIndex: 1,
        date: '2026-11-15',
        dayType: 'LEARNING',
        totalMinutes: 960,
        tasks: [
          {
            id: 'h1',
            type: 'lecture',
            subject: 'Physics',
            chapter: 'Optics',
            chapterId: 'ch_opt',
            lectureNumber: 1,
            title: 'Optics — Lecture 1',
            durationMinutes: 600,
            plannedDate: '2026-11-15',
            dayIndex: 1,
          },
          {
            id: 'h2',
            type: 'lecture',
            subject: 'Chemistry',
            chapter: 'Bonding',
            chapterId: 'ch_bond',
            lectureNumber: 1,
            title: 'Bonding — Lecture 1',
            durationMinutes: 400,
            plannedDate: '2026-11-15',
            dayIndex: 1,
          },
        ],
      },
    ];

    const res = buildTodosFromRoadmapPreservingProgress(heavyRoadmap, 'plan_heavy', [], {
      todayStr: '2026-11-15',
    });

    const t2 = res.activeRoadmapTodos[1];
    expect(new Date(t2.endTime!).getTime()).toBeGreaterThan(new Date(t2.startTime!).getTime());
    expect(t2.endTime!.startsWith('2026-11-16T')).toBe(true);
  });

  it('normalizes [Done] prefixes and whitespace consistently', () => {
    expect(normalizeCalendarTitle('[Done]  Friction — Lecture 2 ')).toBe('friction — lecture 2');
  });

  it('schedules 12 tasks across a 12-hour timeline day and recovers all tasks via retry passes after Google rate-limit errors', async () => {
    // 6 tasks x 105m + 5 breaks x 15m = 705m (~11h45m timeline starting 09:00 -> 20:45) on Day 1 + 6 tasks on Day 2
    const makeDayTasks = (dayIdx: number, dateStr: string, offset: number) =>
      Array.from({ length: 6 }, (_, i) => ({
        id: `t_${dayIdx}_${i}`,
        type: (i % 2 === 0 ? 'lecture' : 'practice') as 'lecture' | 'practice',
        subject: i % 3 === 0 ? 'Physics' : i % 3 === 1 ? 'Chemistry' : 'Mathematics',
        chapter: `Chapter ${offset + i}`,
        chapterId: `ch_${offset + i}`,
        lectureNumber: i + 1,
        title: `Chapter ${offset + i} — Task ${i + 1}`,
        durationMinutes: 105,
        plannedDate: dateStr,
        dayIndex: dayIdx,
      }));

    const largeRoadmap: RoadmapDay[] = [
      {
        dayIndex: 1,
        date: '2026-12-01',
        dayType: 'LEARNING',
        totalMinutes: 630,
        tasks: makeDayTasks(1, '2026-12-01', 1),
      },
      {
        dayIndex: 2,
        date: '2026-12-02',
        dayType: 'LEARNING',
        totalMinutes: 630,
        tasks: makeDayTasks(2, '2026-12-02', 7),
      },
    ];

    const largePlan = makePlan(largeRoadmap);
    const attemptCounter = new Map<string, number>();

    // Simulate Google Calendar rejecting tasks #3..#12 on first pass (rate-limit after 2 writes!)
    // and recovering on sequential retry passes
    const flakyCreateSpy = vi.fn(async (title: string, startTime: Date, endTime: Date) => {
      const prevAttempts = attemptCounter.get(title) || 0;
      attemptCounter.set(title, prevAttempts + 1);

      const totalCallsSoFar = flakyCreateSpy.mock.calls.length;
      if (prevAttempts === 0 && totalCallsSoFar > 2) {
        throw new Error('Google Calendar API error: 403 rateLimitExceeded');
      }

      return {
        id: `gcal_${title.replace(/\s+/g, '_')}`,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      };
    });

    const res = await syncScheduleWithRoadmap({
      backlogPlan: largePlan,
      todos: [],
      hasGoogleAuth: true,
      todayStr: '2026-11-15',
      calendarOps: {
        fetchEvents: async () => [],
        batchDeleteEvents: async () => 0,
        createEventDirect: flakyCreateSpy,
      },
      syncOptions: {
        batchSize: 2,
        batchDelayMs: 0,
        retryDelayMs: 0,
      },
    });

    expect(res.roadmapTaskCount).toBe(12);
    expect(res.createdGoogleCount).toBe(12);
    expect(res.failedGoogleCount).toBe(0);

    const active = res.finalTodos.filter((t) => !t.isDeleted);
    expect(active).toHaveLength(12);
    expect(active.every((t) => t.calendarSynced && Boolean(t.calendarEventId))).toBe(true);

    // Every task must stay on its planned Dec 1 or Dec 2 date at exact sequential :00 second slots (never today's date/now())
    const day1Tasks = active.filter((t) => t.dateScheduled === '2026-12-01');
    const day2Tasks = active.filter((t) => t.dateScheduled === '2026-12-02');
    expect(day1Tasks).toHaveLength(6);
    expect(day2Tasks).toHaveLength(6);
    expect(day1Tasks[0].startTime).toBe('2026-12-01T09:00:00');
    expect(day1Tasks[5].startTime).toBe('2026-12-01T19:00:00');
    expect(day1Tasks[5].endTime).toBe('2026-12-01T20:45:00');
    expect(day2Tasks[0].startTime).toBe('2026-12-02T09:00:00');
  });

  it('accurately reports failedGoogleCount without marking failed events as synced', async () => {
    const roadmap = makeRoadmap();
    const plan = makePlan(roadmap);

    const failingCreateSpy = vi.fn(async (title: string, startTime: Date, endTime: Date) => {
      if (title.includes('Lecture 4')) {
        throw new Error('403 persistent quota exceeded');
      }
      return {
        id: `gcal_${title.length}`,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      };
    });

    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [],
      hasGoogleAuth: true,
      todayStr: '2026-11-15',
      calendarOps: {
        fetchEvents: async () => [],
        batchDeleteEvents: async () => 0,
        createEventDirect: failingCreateSpy,
      },
      syncOptions: {
        batchSize: 2,
        batchDelayMs: 0,
        retryDelayMs: 0,
      },
    });

    expect(res.roadmapTaskCount).toBe(6);
    expect(res.createdGoogleCount).toBe(5);
    expect(res.failedGoogleCount).toBe(1);

    const failedTask = res.finalTodos.find((t) => t.text.includes('Lecture 4'));
    expect(failedTask?.calendarSynced).toBe(false);
    expect(failedTask?.calendarEventId).toBeUndefined();
  });

  it('rounds fractional durations (e.g. 112.5m from 45 questions) so ALL 6 tasks on a day get valid integer ISO timestamps', async () => {
    const day16Roadmap: RoadmapDay[] = [
      {
        dayIndex: 16,
        date: '2026-11-16',
        dayType: 'LEARNING',
        totalMinutes: 713,
        tasks: [
          {
            id: 'd16_1',
            type: 'practice',
            subject: 'Chemistry',
            chapter: 'Classification of Elements and Periodicity',
            chapterId: 'ch_class',
            title: 'Classification of Elements and Periodicity Mastery Practice (80 Questions)',
            durationMinutes: 200,
            plannedDate: '2026-11-16',
            dayIndex: 16,
          },
          {
            id: 'd16_2',
            type: 'lecture',
            subject: 'Mathematics',
            chapter: 'Trigonometric Functions',
            chapterId: 'ch_trig',
            lectureNumber: 2,
            title: 'Trigonometric Functions — Lecture 2',
            durationMinutes: 180,
            plannedDate: '2026-11-16',
            dayIndex: 16,
          },
          {
            id: 'd16_3',
            type: 'practice',
            subject: 'Physics',
            chapter: 'friction',
            chapterId: 'ch_fric',
            title: 'friction Mastery Practice (45 Questions)',
            durationMinutes: 112.5, // 45 * 2.5m fractional duration
            plannedDate: '2026-11-16',
            dayIndex: 16,
          },
          {
            id: 'd16_4',
            type: 'revision',
            subject: 'Chemistry',
            chapter: 'Classification of Elements and Periodicity',
            chapterId: 'ch_class',
            title: 'Full Chapter Revision — Classification of Elements and Periodicity',
            durationMinutes: 45,
            plannedDate: '2026-11-16',
            dayIndex: 16,
          },
          {
            id: 'd16_5',
            type: 'lecture',
            subject: 'Mathematics',
            chapter: 'Trigonometric Functions',
            chapterId: 'ch_trig',
            lectureNumber: 3,
            title: 'Trigonometric Functions — Lecture 3',
            durationMinutes: 180,
            plannedDate: '2026-11-16',
            dayIndex: 16,
          },
          {
            id: 'd16_6',
            type: 'revision',
            subject: 'Physics',
            chapter: 'friction',
            chapterId: 'ch_fric',
            title: 'Full Chapter Revision — friction',
            durationMinutes: 45,
            plannedDate: '2026-11-16',
            dayIndex: 16,
          },
        ],
      },
    ];

    const plan = makePlan(day16Roadmap);
    const createdTitles: string[] = [];
    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [],
      hasGoogleAuth: true,
      todayStr: '2026-11-15',
      calendarOps: {
        fetchEvents: async () => [],
        batchDeleteEvents: async () => 0,
        createEventDirect: async (title, start, end) => {
          expect(isNaN(start.getTime())).toBe(false);
          expect(isNaN(end.getTime())).toBe(false);
          createdTitles.push(title);
          return {
            id: `gcal_${createdTitles.length}`,
            startTime: start.toISOString(),
            endTime: end.toISOString(),
          };
        },
      },
      syncOptions: { batchSize: 1, batchDelayMs: 0, retryDelayMs: 0 },
    });

    expect(res.createdGoogleCount).toBe(6);
    expect(res.failedGoogleCount).toBe(0);

    const active = res.finalTodos.filter((t) => !t.isDeleted);
    expect(active).toHaveLength(6);
    active.forEach((t) => {
      expect(Number.isInteger(t.durationMinutes)).toBe(true);
      expect(t.startTime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/);
      expect(t.endTime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/);
      expect(isNaN(new Date(t.startTime!).getTime())).toBe(false);
      expect(isNaN(new Date(t.endTime!).getTime())).toBe(false);
    });
    expect(active[2].durationMinutes).toBe(113);
    expect(active[2].endTime).toBe('2026-11-16T17:43:00');
    expect(active[3].startTime).toBe('2026-11-16T17:58:00');
  });

  it('generates integer-only task durations in generateRoadmap and wave-paces >45 task syncs completely', async () => {
    const planWith45Qs: BacklogPlan = {
      id: 'plan_frac',
      createdAt: '2026-11-15T00:00:00.000Z',
      updatedAt: '2026-11-15T00:00:00.000Z',
      settings: {
        startDate: '2026-11-15',
        deadlineDate: '2026-12-30',
        capacityMode: 'hours',
        targetDailyMinutes: 360,
        targetDailyLectures: 3,
        weekdayDailyMinutes: 360,
        weekendDailyMinutes: 360,
        revisionEnabled: true,
        revisionAfterEveryNLectures: 4,
        revisionDurationMinutes: 45,
        testEnabled: false,
        testAfterChapterCompletion: false,
        testDurationMinutes: 60,
        bufferDays: 2,
        studyBlockStart: '09:00',
        studyBlockEnd: '21:00',
      },
      subjects: [
        {
          id: 'sub_p',
          name: 'Physics',
          color: '#38bdf8',
          chapters: Array.from({ length: 10 }, (_, i) => ({
            id: `ch_${i}`,
            name: `Chapter ${i + 1}`,
            subject: 'Physics',
            order: i + 1,
            lecturesRemaining: 4,
            lectureDurationMinutes: 90,
            practice: {
              enabled: true,
              questionCount: 45, // 45 * 2.5 = 112.5m if unrounded!
              estimatedMinutesPerQuestion: 2.5,
            },
          })),
        },
      ],
      metrics: {
        totalLectures: 40,
        totalLectureMinutes: 3600,
        totalPracticeQuestions: 450,
        totalPracticeMinutes: 1125,
        totalRevisionMinutes: 450,
        totalTestMinutes: 0,
        totalWorkloadMinutes: 5175,
        totalWorkloadHours: 86,
        calendarDays: 46,
        availableStudyDays: 44,
        requiredDailyMinutes: 118,
        requiredDailyLectures: 1,
        feasibilityStatus: 'ON_TRACK',
        feasibilityRatio: 0.5,
        projectedCompletionDate: '2026-12-20',
        bufferDaysRemaining: 10,
        healthScore: 95,
      },
      roadmap: [],
    };

    const generated = generateRoadmap(planWith45Qs);
    const totalTasks = generated.reduce((sum, d) => sum + d.tasks.length, 0);
    expect(totalTasks).toBeGreaterThan(45);
    generated.forEach((d) =>
      d.tasks.forEach((task) => {
        expect(Number.isInteger(task.durationMinutes)).toBe(true);
      })
    );

    const wavePlan = makePlan(generated);
    let createdCount = 0;
    const res = await syncScheduleWithRoadmap({
      backlogPlan: wavePlan,
      todos: [],
      hasGoogleAuth: true,
      todayStr: '2026-11-15',
      calendarOps: {
        fetchEvents: async () => [],
        batchDeleteEvents: async () => 0,
        createEventDirect: async (_t, start, end) => {
          createdCount++;
          return {
            id: `gcal_wave_${createdCount}`,
            startTime: start.toISOString(),
            endTime: end.toISOString(),
          };
        },
      },
      syncOptions: {
        batchSize: 1,
        batchDelayMs: 0,
        retryDelayMs: 0,
        waveSize: 20,
        waveCooldownMs: 0,
      },
    });

    expect(res.roadmapTaskCount).toBe(totalTasks);
    expect(res.createdGoogleCount).toBe(totalTasks);
    expect(res.failedGoogleCount).toBe(0);
  });

  it('prevents Mid-Chapter Practice / Mastery Practice and Part Revision / Full Revision signature collisions across resyncs', () => {
    const splitPlan: BacklogPlan = {
      id: 'plan_split',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      settings: {
        startDate: '2026-12-01',
        deadlineDate: '2026-12-15',
        capacityMode: 'hours',
        targetDailyMinutes: 360,
        targetDailyLectures: 3,
        revisionEnabled: true,
        revisionAfterEveryNLectures: 3,
        revisionDurationMinutes: 45,
        testEnabled: false,
        testAfterChapterCompletion: false,
        testDurationMinutes: 60,
        bufferDays: 1,
      },
      subjects: [
        {
          id: 'sub_p',
          name: 'Physics',
          color: '#38bdf8',
          chapters: [
            {
              id: 'ch_rot',
              name: 'Rotational Motion',
              subject: 'Physics',
              order: 1,
              lecturesRemaining: 6,
              lectureDurationMinutes: 90,
              practice: {
                enabled: true,
                questionCount: 40,
                estimatedMinutesPerQuestion: 2,
              },
            },
          ],
        },
      ],
      metrics: makePlan([]).metrics,
      roadmap: [],
    };

    const roadmap = generateRoadmap(splitPlan);

    // Simulate Todos after a previous sync (IDs are bl_..., NOT task_..._practice_mid)
    // User completed ONLY Mastery Practice and Full Chapter Revision
    const existingTodos: Todo[] = [
      {
        id: 'bl_ch_rot_mid',
        text: 'Rotational Motion Practice (18 Questions)',
        completed: false,
        xpReward: 120,
        type: 'Practice',
        subject: 'Physics',
        chapter: 'Rotational Motion',
        backlogChapterId: 'ch_rot',
        backlogTaskType: 'practice',
        isBacklogTask: true,
      },
      {
        id: 'bl_ch_rot_mastery',
        text: 'Rotational Motion Mastery Practice (22 Questions)',
        completed: true,
        xpAwarded: true,
        completedAt: 1700000100000,
        xpReward: 150,
        type: 'Practice',
        subject: 'Physics',
        chapter: 'Rotational Motion',
        backlogChapterId: 'ch_rot',
        backlogTaskType: 'practice',
        isBacklogTask: true,
      },
      {
        id: 'bl_ch_rot_rev_full',
        text: 'Full Chapter Revision — Rotational Motion',
        completed: true,
        xpAwarded: true,
        completedAt: 1700000200000,
        xpReward: 80,
        type: 'Revision',
        subject: 'Physics',
        chapter: 'Rotational Motion',
        backlogChapterId: 'ch_rot',
        backlogTaskType: 'revision',
        isBacklogTask: true,
      },
    ];

    const res = buildTodosFromRoadmapPreservingProgress(roadmap, 'plan_split', existingTodos, {
      todayStr: '2026-12-01',
      nowMs: 1700050000000,
    });

    const midTask = res.activeRoadmapTodos.find((t) =>
      t.text.includes('Practice (') && !t.text.includes('Mastery')
    );
    const masteryTask = res.activeRoadmapTodos.find((t) =>
      t.text.includes('Mastery Practice')
    );
    const partRevTask = res.activeRoadmapTodos.find((t) =>
      t.text.includes('Revision — Rotational Motion (Part 1)')
    );
    const fullRevTask = res.activeRoadmapTodos.find((t) =>
      t.text.includes('Full Chapter Revision')
    );

    expect(midTask?.completed).toBe(false);
    expect(masteryTask?.completed).toBe(true);
    expect(masteryTask?.xpAwarded).toBe(true);
    expect(partRevTask?.completed).toBe(false);
    expect(fullRevTask?.completed).toBe(true);
  });

  it('mergeSyncedTodosWithLatest preserves in-flight text, calendar links, scheduling edits, xpAwarded, and newly created tasks', () => {
    const syncStartedAtMs = 1700000000000;
    const syncedTodos: Todo[] = [
      {
        id: 'task_1',
        text: 'Server Sync Text',
        completed: false,
        xpAwarded: false,
        xpReward: 120,
        type: 'Lecture',
        startTime: '2026-12-01T09:00:00',
        endTime: '2026-12-01T11:00:00',
        dateScheduled: '2026-12-01',
        durationMinutes: 120,
        calendarEventId: 'gcal_new_123',
        calendarSynced: true,
        updatedAt: syncStartedAtMs + 500,
      },
    ];

    const latestTodos: Todo[] = [
      {
        id: 'task_1',
        text: 'User Renamed Task During Sync',
        completed: true,
        xpAwarded: true,
        completedAt: syncStartedAtMs + 1000,
        xpReward: 120,
        type: 'Lecture',
        startTime: '2026-12-01T13:00:00',
        endTime: '2026-12-01T15:30:00',
        dateScheduled: '2026-12-01',
        durationMinutes: 150,
        updatedAt: syncStartedAtMs + 1000,
      },
      {
        id: 'cal_created_during_sync',
        text: 'Created While Syncing',
        completed: false,
        xpReward: 90,
        type: 'Practice',
        updatedAt: syncStartedAtMs + 2000,
      },
    ];

    const merged = mergeSyncedTodosWithLatest(latestTodos, syncedTodos, syncStartedAtMs);
    expect(merged).toHaveLength(2);

    const t1 = merged.find((t) => t.id === 'task_1')!;
    expect(t1.text).toBe('User Renamed Task During Sync');
    expect(t1.completed).toBe(true);
    expect(t1.xpAwarded).toBe(true);
    expect(t1.calendarEventId).toBe('gcal_new_123');
    expect(t1.calendarSynced).toBe(true);
    expect(t1.startTime).toBe('2026-12-01T13:00:00');
    expect(t1.endTime).toBe('2026-12-01T15:30:00');
    expect(t1.durationMinutes).toBe(150);
    expect(t1.updatedAt).toBe(syncStartedAtMs + 1000);

    const tNew = merged.find((t) => t.id === 'cal_created_during_sync');
    expect(tNew).toBeDefined();
    expect(tNew?.text).toBe('Created While Syncing');
  });

  it('does not misattribute completed Mid-Chapter Practice to Mastery Practice when chapter shrinks below 6 lectures', () => {
    const shrunkPlan: BacklogPlan = {
      id: 'plan_shrunk',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      settings: {
        startDate: '2026-12-01',
        deadlineDate: '2026-12-15',
        capacityMode: 'hours',
        targetDailyMinutes: 360,
        targetDailyLectures: 3,
        revisionEnabled: false,
        revisionAfterEveryNLectures: 3,
        revisionDurationMinutes: 45,
        testEnabled: false,
        testAfterChapterCompletion: false,
        testDurationMinutes: 60,
        bufferDays: 1,
      },
      subjects: [
        {
          id: 'sub_p',
          name: 'Physics',
          color: '#38bdf8',
          chapters: [
            {
              id: 'ch_rot',
              name: 'Rotational Motion',
              subject: 'Physics',
              order: 1,
              lecturesRemaining: 3, // Shrunk below 6 lectures -> only Mastery Practice emitted!
              lectureDurationMinutes: 90,
              practice: {
                enabled: true,
                questionCount: 30,
                estimatedMinutesPerQuestion: 2,
              },
            },
          ],
        },
      ],
      metrics: makePlan([]).metrics,
      roadmap: [],
    };

    const roadmap = generateRoadmap(shrunkPlan);

    // Existing completed mid-practice has bl_ ID and no "mid" in text, while Mastery Practice wasn't completed yet
    const existingTodos: Todo[] = [
      {
        id: 'bl_ch_rot_mid_legacy',
        text: 'Rotational Motion Practice (18 Questions)',
        completed: true,
        xpAwarded: true,
        completedAt: 1700000100000,
        xpReward: 120,
        type: 'Practice',
        subject: 'Physics',
        chapter: 'Rotational Motion',
        backlogChapterId: 'ch_rot',
        backlogTaskType: 'practice',
        isBacklogTask: true,
      },
    ];

    const res = buildTodosFromRoadmapPreservingProgress(roadmap, 'plan_shrunk', existingTodos, {
      todayStr: '2026-12-01',
      nowMs: 1700050000000,
    });

    const masteryTask = res.activeRoadmapTodos.find((t) => t.text.includes('Mastery Practice'));
    expect(masteryTask).toBeDefined();
    expect(masteryTask?.completed).toBe(false);
    expect(masteryTask?.backlogTaskSubtype).toBe('final');
  });

  it('does not misclassify chapters containing "mid" (e.g. Amides, Humidity) as mid-chapter practice or trigger subtype self-conflict', () => {
    expect(
      classifyPracticeSubtype({
        text: 'Amides Mastery Practice (30 Questions)',
      }),
    ).toBe('final');

    expect(
      classifyPracticeSubtype({
        text: 'Humidity Practice (15 Questions)',
      }),
    ).toBe('mid');

    expect(
      getTaskSignature({
        backlogChapterId: 'ch_amides',
        chapter: 'Amides',
        backlogTaskType: 'practice',
        text: 'Amides Mastery Practice (30 Questions)',
      }),
    ).toBe('ch_amides_practice_final');

    const amidesPlan: BacklogPlan = {
      id: 'plan_amides',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      settings: {
        startDate: '2026-12-01',
        deadlineDate: '2026-12-15',
        capacityMode: 'hours',
        targetDailyMinutes: 360,
        targetDailyLectures: 3,
        revisionEnabled: false,
        revisionAfterEveryNLectures: 3,
        revisionDurationMinutes: 45,
        testEnabled: false,
        testAfterChapterCompletion: false,
        testDurationMinutes: 60,
        bufferDays: 1,
      },
      subjects: [
        {
          id: 'sub_c',
          name: 'Chemistry',
          color: '#34d399',
          chapters: [
            {
              id: 'ch_amides',
              name: 'Amides',
              subject: 'Chemistry',
              order: 1,
              lecturesRemaining: 3,
              lectureDurationMinutes: 90,
              practice: {
                enabled: true,
                questionCount: 30,
                estimatedMinutesPerQuestion: 2,
              },
            },
          ],
        },
      ],
      metrics: makePlan([]).metrics,
      roadmap: [],
    };

    const roadmap = generateRoadmap(amidesPlan);
    const completedFinalTodo: Todo[] = [
      {
        id: 'bl_ch_amides_mastery',
        text: 'Amides Mastery Practice (30 Questions)',
        completed: true,
        xpAwarded: true,
        completedAt: 1700000100000,
        xpReward: 150,
        type: 'Practice',
        subject: 'Chemistry',
        chapter: 'Amides',
        backlogChapterId: 'ch_amides',
        backlogTaskType: 'practice',
        isBacklogTask: true,
      },
    ];

    const res = buildTodosFromRoadmapPreservingProgress(roadmap, 'plan_amides', completedFinalTodo, {
      todayStr: '2026-12-01',
      nowMs: 1700050000000,
    });

    const masteryTask = res.activeRoadmapTodos.find((t) => t.text.includes('Mastery Practice'));
    expect(masteryTask).toBeDefined();
    expect(masteryTask?.completed).toBe(true);
    expect(masteryTask?.backlogTaskSubtype).toBe('final');
  });

  it('classifies Part N revisions and explicit mid practice accurately even when chapter names contain Full or Final', () => {
    expect(
      classifyRevisionSubtype({
        text: 'Revision — Full Wave Rectifier (Part 1)',
      }),
    ).toBe('part_1');
    expect(
      classifyRevisionSubtype({
        text: 'Full Chapter Revision — Full Wave Rectifier',
      }),
    ).toBe('final');
    expect(
      classifyPracticeSubtype({
        id: 'task_ch_final_vel_practice_mid',
        text: 'Final Velocity Practice (15 Questions)',
        backlogTaskSubtype: 'mid',
      }),
    ).toBe('mid');
  });

  it('deduplicates rebuilt plan todos against completed tasks without cross-subject or subtype collisions', () => {
    const completed: Todo[] = [
      {
        id: 'old_phy_l1',
        text: 'Thermodynamics — Lecture 1',
        completed: true,
        xpReward: 90,
        type: 'Lecture',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'old_ch_phy_thermo',
        backlogTaskType: 'lecture',
        lectureNumber: 1,
        isBacklogTask: true,
        backlogPlanId: 'plan_old',
      },
      {
        id: 'old_phy_mid',
        text: 'Thermodynamics Practice (15 Questions)',
        completed: true,
        xpReward: 100,
        type: 'Practice',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'old_ch_phy_thermo',
        backlogTaskType: 'practice',
        backlogTaskSubtype: 'mid',
        isBacklogTask: true,
        backlogPlanId: 'plan_old',
      },
      {
        id: 'old_deleted',
        text: 'Thermodynamics — Lecture 2',
        completed: true,
        isDeleted: true,
        xpReward: 90,
        type: 'Lecture',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'old_ch_phy_thermo',
        backlogTaskType: 'lecture',
        lectureNumber: 2,
        isBacklogTask: true,
        backlogPlanId: 'plan_old',
      },
    ];
    const incoming: Todo[] = [
      {
        id: 'new_phy_l1',
        text: 'Thermodynamics — Lecture 1',
        completed: false,
        xpReward: 90,
        type: 'Lecture',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'new_ch_phy_thermo',
        backlogTaskType: 'lecture',
        lectureNumber: 1,
        isBacklogTask: true,
        backlogPlanId: 'plan_new',
      },
      {
        id: 'new_phy_l2',
        text: 'Thermodynamics — Lecture 2',
        completed: false,
        xpReward: 90,
        type: 'Lecture',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'new_ch_phy_thermo',
        backlogTaskType: 'lecture',
        lectureNumber: 2,
        isBacklogTask: true,
        backlogPlanId: 'plan_new',
      },
      {
        id: 'new_chem_l1',
        text: 'Thermodynamics — Lecture 1',
        completed: false,
        xpReward: 90,
        type: 'Lecture',
        subject: 'Chemistry',
        chapter: 'Thermodynamics',
        backlogChapterId: 'new_ch_chem_thermo',
        backlogTaskType: 'lecture',
        lectureNumber: 1,
        isBacklogTask: true,
        backlogPlanId: 'plan_new',
      },
      {
        id: 'new_phy_mid',
        text: 'Thermodynamics Practice (15 Questions)',
        completed: false,
        xpReward: 100,
        type: 'Practice',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'new_ch_phy_thermo',
        backlogTaskType: 'practice',
        backlogTaskSubtype: 'mid',
        isBacklogTask: true,
        backlogPlanId: 'plan_new',
      },
      {
        id: 'new_phy_final',
        text: 'Thermodynamics Mastery Practice (30 Questions)',
        completed: false,
        xpReward: 150,
        type: 'Practice',
        subject: 'Physics',
        chapter: 'Thermodynamics',
        backlogChapterId: 'new_ch_phy_thermo',
        backlogTaskType: 'practice',
        backlogTaskSubtype: 'final',
        isBacklogTask: true,
        backlogPlanId: 'plan_new',
      },
    ];

    const kept = filterCompletedBacklogDuplicates(incoming, completed);
    expect(kept.map((t) => t.id)).toEqual(['new_phy_l2', 'new_chem_l1', 'new_phy_final']);
  });

  it('re-checks Google Calendar before retry so post-create timeouts never duplicate events', async () => {
    const roadmap = makeRoadmap().slice(0, 1); // 1 task on 2026-11-14
    const plan = makePlan(roadmap);
    const serverEvents: any[] = [];
    const createCalls: string[] = [];

    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [],
      hasGoogleAuth: true,
      todayStr: '2026-11-14',
      calendarOps: {
        fetchEventsDetailed: async () => ({ events: [...serverEvents], complete: true }),
        createEventDirect: async (title, start, end, _type, _done, taskId, planId) => {
          createCalls.push(title);
          serverEvents.push({
            id: 'gcal_timeout_survived',
            summary: title,
            status: 'confirmed',
            start: { dateTime: start.toISOString() },
            end: { dateTime: end.toISOString() },
            extendedProperties: {
              private: {
                levelupManaged: 'true',
                levelupTaskId: String(taskId),
                levelupPlanId: planId || '',
              },
            },
          });
          // Simulate network timeout AFTER Google already stored the event
          throw new Error('Network timeout after server commit');
        },
      },
      syncOptions: {
        batchSize: 1,
        batchDelayMs: 0,
        retryDelayMs: 0,
        verifyAfterSync: true,
        verifyDelayMs: 0,
      },
    });

    expect(createCalls).toHaveLength(1);
    expect(serverEvents).toHaveLength(1);
    expect(res.failedGoogleCount).toBe(0);
    expect(res.verificationComplete).toBe(true);
    expect(res.verifiedGoogleCount).toBe(1);
    expect(res.missingGoogleCount).toBe(0);
    expect(res.remainingGoogleEvents).toHaveLength(1);
    const linked = res.finalTodos.find((t) => !t.isDeleted);
    expect(linked?.calendarEventId).toBe('gcal_timeout_survived');
    expect(linked?.calendarSynced).toBe(true);
  });

  it('retries failed updateEvent calls and verifies final start/end times on Google Calendar', async () => {
    const roadmap = makeRoadmap().slice(0, 1); // 1 task: 2026-11-14 09:00..12:00
    const plan = makePlan(roadmap);
    const serverEvents: any[] = [
      {
        id: 'gcal_drifted_1',
        summary: 'friction — Lecture 1',
        status: 'confirmed',
        start: { dateTime: new Date('2026-11-14T15:00:00').toISOString() },
        end: { dateTime: new Date('2026-11-14T18:00:00').toISOString() },
        extendedProperties: {
          private: {
            levelupManaged: 'true',
            levelupTaskId: 't_d14_1',
            levelupPlanId: plan.id,
          },
        },
      },
    ];
    let updateAttempts = 0;

    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [
        {
          id: 't_d14_1',
          text: 'friction — Lecture 1',
          completed: false,
          xpReward: 270,
          type: 'Lecture',
          subject: 'Physics',
          chapter: 'friction',
          lectureNumber: 1,
          backlogPlanId: plan.id,
          backlogChapterId: 'ch_fric',
          backlogTaskType: 'lecture',
          isBacklogTask: true,
          calendarEventId: 'gcal_drifted_1',
          calendarSynced: true,
        },
      ],
      hasGoogleAuth: true,
      todayStr: '2026-11-14',
      calendarOps: {
        fetchEventsDetailed: async () => ({ events: [...serverEvents], complete: true }),
        updateEvent: async (id, start, end) => {
          updateAttempts++;
          if (updateAttempts === 1) return false; // transient 429 on first attempt
          const ev = serverEvents.find((e) => e.id === id);
          if (ev && start && end) {
            ev.start = { dateTime: start.toISOString() };
            ev.end = { dateTime: end.toISOString() };
          }
          return true;
        },
      },
      syncOptions: {
        batchSize: 1,
        batchDelayMs: 0,
        retryDelayMs: 0,
        verifyAfterSync: true,
        verifyDelayMs: 0,
      },
    });

    expect(updateAttempts).toBe(2);
    expect(res.failedGoogleCount).toBe(0);
    expect(res.verificationComplete).toBe(true);
    expect(res.verifiedGoogleCount).toBe(1);
    expect(res.missingGoogleCount).toBe(0);
  });

  it('detects a silently dropped event during verification re-check, recovers it, and reports phased progress', async () => {
    const roadmap = makeRoadmap(); // 6 tasks
    const plan = makePlan(roadmap);
    const serverEvents: any[] = [];
    const phases: string[] = [];
    let droppedOnce = false;

    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [],
      hasGoogleAuth: true,
      todayStr: '2026-11-14',
      calendarOps: {
        fetchEventsDetailed: async () => ({ events: [...serverEvents], complete: true }),
        createEventDirect: async (title, start, end, _type, _done, taskId, planId) => {
          const id = `gcal_v_${serverEvents.length + 1}_${String(taskId)}`;
          if (!droppedOnce && title.includes('Lecture 4')) {
            // Simulate silent drop where create returned an ID but event is missing on verification read
            droppedOnce = true;
            return { id, startTime: start.toISOString(), endTime: end.toISOString() };
          }
          serverEvents.push({
            id,
            summary: title,
            status: 'confirmed',
            start: { dateTime: start.toISOString() },
            end: { dateTime: end.toISOString() },
            extendedProperties: {
              private: {
                levelupManaged: 'true',
                levelupTaskId: String(taskId),
                levelupPlanId: planId || '',
              },
            },
          });
          return { id, startTime: start.toISOString(), endTime: end.toISOString() };
        },
      },
      syncOptions: {
        batchSize: 2,
        batchDelayMs: 0,
        retryDelayMs: 0,
        verifyAfterSync: true,
        verifyDelayMs: 0,
        onProgress: (info) => phases.push(info.phase),
      },
    });

    expect(res.roadmapTaskCount).toBe(6);
    expect(res.failedGoogleCount).toBe(0);
    expect(res.verificationComplete).toBe(true);
    expect(res.verifiedGoogleCount).toBe(6);
    expect(res.missingGoogleCount).toBe(0);
    expect(res.remainingGoogleEvents).toHaveLength(6);
    expect(phases).toContain('fetching');
    expect(phases).toContain('creating');
    expect(phases).toContain('verifying');
    expect(phases).toContain('done');
  });
});

