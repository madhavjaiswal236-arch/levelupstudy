import { describe, it, expect } from "vitest";
import { getXpForLevel, getLevelFromXp, getLevelProgress } from "./utils";
import { processCanonicalTaskToggle, processSyllabusLectureToggle } from "./taskContract";
import {
  formatTime12h,
  calculateNextAvailableStudySlot,
  realignTasksToStudyBlock,
} from "./studyBlock";
import { calculateMetrics, generateRoadmap } from "./backlog/engine";
import { computeCognitiveYield } from "./coach/metrics";
import { buildSequence, updateChapter } from "./coach/student-model/knowledgeTracing";
import type { SyllabusData, Todo } from "../context/AppContext";
import type { BacklogPlan, RoadmapDay } from "./backlog/types";
import {
  buildAchievableGoalCards,
  calculateGoalXpForDailyHours,
  computeRequiredDailyHours,
  findActiveGoalCardId,
  MAX_ACHIEVABLE_DAILY_HOURS,
} from "./goalPresets";
import {
  buildTodosFromRoadmapPreservingProgress,
  mergeSyncedTodosWithLatest,
  syncScheduleWithRoadmap,
} from "./backlog/syncRoadmap";

describe("XP & Level Curve Mathematical Bijection", () => {
  it("maintains strict bijection across levels 1..100 for standard and custom goals", () => {
    for (const goal of [800000, 100000, 500000, 1200000]) {
      for (let lvl = 1; lvl <= 100; lvl++) {
        const thresholdXp = getXpForLevel(lvl, goal);
        expect(getLevelFromXp(thresholdXp, goal)).toBe(lvl);
        if (lvl > 1 && thresholdXp > 0) {
          expect(getLevelFromXp(thresholdXp - 1, goal)).toBeLessThan(lvl);
        }
      }
    }
  });

  it("handles zero, negative, NaN, and Infinity inputs without returning NaN", () => {
    expect(getXpForLevel(NaN, 0)).toBe(0);
    expect(getXpForLevel(5, -100)).toBeGreaterThan(0);
    expect(getLevelFromXp(NaN, 0)).toBe(1);
    expect(getLevelFromXp(-500, 800000)).toBe(1);
    expect(getLevelFromXp(Infinity, 800000)).toBe(100);
    expect(getLevelProgress(NaN, NaN, 0)).toBe(0);
    expect(getLevelProgress(999999999, 100, 800000)).toBe(100);
  });
});

describe("Canonical Task Toggle & XP Idempotency", () => {
  const baseSyllabus: SyllabusData = {
    Physics: [
      {
        name: "Laws of Motion",
        tier: "S",
        accuracy: 0,
        pyq: 0,
        confidence: "Not Started",
        status: "gray",
        lectures: 8,
        backlog: 0,
        mastery: 0,
        lastLectureNumber: 0,
      },
    ],
    Chemistry: [],
    Mathematics: [],
  };

  it("prevents XP farming when checking, unchecking, and re-checking a task", () => {
    const todo: Todo = {
      id: "task_1",
      text: "Laws of Motion - Lecture 1",
      completed: false,
      xpReward: 120,
      type: "Lecture",
      subject: "Physics",
      chapter: "Laws of Motion",
      lectureNumber: 1,
    };

    // First completion awards XP and advances syllabus
    const first = processCanonicalTaskToggle([todo], baseSyllabus, "task_1");
    expect(first.xpToGrant).toBe(120);
    expect(first.isFirstCompletion).toBe(true);
    expect(first.updatedTodos[0].completed).toBe(true);
    expect(first.updatedTodos[0].xpAwarded).toBe(true);
    expect(first.updatedSyllabus.Physics[0].lastLectureNumber).toBe(1);

    // Unchecking via toggle (omitting targetCompleted) decrements syllabus and preserves xpAwarded
    const unchecked = processCanonicalTaskToggle(first.updatedTodos, first.updatedSyllabus, "task_1");
    expect(unchecked.xpToGrant).toBe(0);
    expect(unchecked.updatedTodos[0].completed).toBe(false);
    expect(unchecked.updatedTodos[0].xpAwarded).toBe(true);
    expect(unchecked.updatedSyllabus.Physics[0].lastLectureNumber).toBe(0);

    // Re-checking awards ZERO XP (farming eliminated!)
    const rechecked = processCanonicalTaskToggle(unchecked.updatedTodos, unchecked.updatedSyllabus, "task_1");
    expect(rechecked.xpToGrant).toBe(0);
    expect(rechecked.isFirstCompletion).toBe(false);
    expect(rechecked.updatedTodos[0].completed).toBe(true);
    expect(rechecked.updatedSyllabus.Physics[0].lastLectureNumber).toBe(1);
  });

  it("syncs unchecked lectures cleanly back to matching todos in processSyllabusLectureToggle", () => {
    const todos: Todo[] = [
      {
        id: "t1",
        text: "Lecture 1",
        completed: true,
        completedAt: 1000,
        xpAwarded: true,
        xpReward: 100,
        type: "Lecture",
        subject: "Physics",
        chapter: "Laws of Motion",
        lectureNumber: 1,
      },
      {
        id: "t2",
        text: "Lecture 2",
        completed: true,
        completedAt: 2000,
        xpAwarded: true,
        xpReward: 100,
        type: "Lecture",
        subject: "Physics",
        chapter: "Laws of Motion",
        lectureNumber: 2,
      },
    ];
    const syl: SyllabusData = {
      ...baseSyllabus,
      Physics: [{ ...baseSyllabus.Physics[0], lastLectureNumber: 2 }],
    };

    const res = processSyllabusLectureToggle(todos, syl, "Physics", "Laws of Motion", 2);
    expect(res.updatedSyllabus.Physics[0].lastLectureNumber).toBe(1);
    expect(res.updatedTodos.find((t) => t.id === "t1")?.completed).toBe(true);
    expect(res.updatedTodos.find((t) => t.id === "t2")?.completed).toBe(false);
    expect(res.updatedTodos.find((t) => t.id === "t2")?.xpAwarded).toBe(true);
  });
});

describe("Study Block Scheduling Math", () => {
  it("guards formatTime12h against malformed or out-of-range times", () => {
    expect(formatTime12h("00:05")).toBe("12:05 AM");
    expect(formatTime12h("23:59")).toBe("11:59 PM");
    expect(formatTime12h("bad:input")).toBe("06:00 AM");
    expect(formatTime12h("99:99")).toBe("11:59 PM");
  });

  it("handles NaN durationMinutes cleanly in calculateNextAvailableStudySlot", () => {
    const slot = calculateNextAvailableStudySlot("2026-12-10", NaN, [], "08:00", "20:00");
    expect(slot.startTime).toMatch(/^2026-12-10T\d{2}:\d{2}:00$/);
    expect(slot.endTime).toMatch(/^2026-12-10T\d{2}:\d{2}:00$/);
    expect(new Date(slot.endTime).getTime()).toBeGreaterThan(new Date(slot.startTime).getTime());
  });

  it("never schedules before studyBlockStart and avoids overlapping sequential tasks in realignTasksToStudyBlock", () => {
    const tasks: Todo[] = [
      { id: "1", text: "A", completed: false, xpReward: 100, type: "Lecture", durationMinutes: 120, dateScheduled: "2026-12-10" },
      { id: "2", text: "B", completed: false, xpReward: 100, type: "Lecture", durationMinutes: 90, dateScheduled: "2026-12-10" },
    ];
    const aligned = realignTasksToStudyBlock(tasks, "09:00", "17:00");
    const t1Start = new Date(aligned[0].startTime!).getTime();
    const t1End = new Date(aligned[0].endTime!).getTime();
    const t2Start = new Date(aligned[1].startTime!).getTime();
    expect(aligned[0].startTime).toBe("2026-12-10T09:00:00");
    expect(t2Start).toBeGreaterThanOrEqual(t1End);
    expect(t1End - t1Start).toBe(120 * 60_000);

    // Oversized single task in narrow 1h block must NOT go earlier than block start
    const oversized: Todo[] = [
      { id: "3", text: "Big", completed: false, xpReward: 100, type: "Lecture", durationMinutes: 180, dateScheduled: "2026-12-10" },
    ];
    const alignedOversized = realignTasksToStudyBlock(oversized, "09:00", "10:00");
    expect(alignedOversized[0].startTime).toBe("2026-12-10T09:00:00");
  });
});

describe("Backlog Engine Conservation & Edge Cases", () => {
  it("handles zero workload and invalid weekday/weekend capacities cleanly", () => {
    const metrics = calculateMetrics([], {
      startDate: "2026-12-01",
      deadlineDate: "2026-12-20",
      capacityMode: "hours",
      targetDailyMinutes: 240,
      weekdayDailyMinutes: 0,
      weekendDailyMinutes: NaN as unknown as number,
      targetDailyLectures: 2,
      revisionEnabled: true,
      revisionAfterEveryNLectures: 3,
      revisionDurationMinutes: 45,
      testEnabled: true,
      testAfterChapterCompletion: true,
      testDurationMinutes: 90,
      bufferDays: 2,
    });
    expect(metrics.totalWorkloadMinutes).toBe(0);
    expect(metrics.feasibilityStatus).toBe("COMFORTABLE");
    expect(metrics.feasibilityRatio).toBe(0);
    expect(metrics.projectedCompletionDate).toBe("2026-12-01");
  });

  it("conserves exact question count and numbers revisions using revEvery", () => {
    const plan: BacklogPlan = {
      id: "p1",
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      subjects: [
        {
          id: "physics",
          name: "Physics",
          color: "#06b6d4",
          chapters: [
            {
              id: "c1",
              name: "Rotational Motion",
              subject: "Physics",
              lecturesRemaining: 9,
              lectureDurationMinutes: 90,
              order: 1,
              practice: {
                enabled: true,
                questionCount: 55,
                estimatedMinutesPerQuestion: 2,
              },
            },
          ],
        },
      ],
      settings: {
        startDate: "2026-12-01",
        deadlineDate: "2026-12-30",
        capacityMode: "hours",
        targetDailyMinutes: 300,
        targetDailyLectures: 3,
        revisionEnabled: true,
        revisionAfterEveryNLectures: 3,
        revisionDurationMinutes: 45,
        testEnabled: false,
        testAfterChapterCompletion: false,
        testDurationMinutes: 90,
        bufferDays: 0,
      },
      metrics: {} as any,
    };

    const days = generateRoadmap(plan);
    const allTasks = days.flatMap((d) => d.tasks);
    const practiceTasks = allTasks.filter((t) => t.type === "practice");
    const totalQ = practiceTasks.reduce((s, t) => s + (t.questionCount || 0), 0);
    expect(totalQ).toBe(55);

    const midRevs = allTasks.filter((t) => t.type === "revision" && t.title.includes("Part "));
    expect(midRevs.map((r) => r.title)).toEqual([
      "Revision — Rotational Motion (Part 1)",
      "Revision — Rotational Motion (Part 2)",
    ]);
  });
});

describe("Cognitive Yield & BKT Safety", () => {
  it("guards computeCognitiveYield and BKT updateChapter against NaN and out-of-range inputs", () => {
    expect(computeCognitiveYield(-5, NaN, 4)).toBe(0);
    expect(computeCognitiveYield(2, 3, 4)).toBe(3.7);
    expect(buildSequence(5, 999)).toEqual([true, true, true, true, true]);
    const updated = updateChapter(null, "Physics:Optics", {
      date: "2026-12-01",
      attempted: 10,
      correct: 15,
      errorCounts: { KNOWLEDGE_DEFICIT: -5, ATTENTIONAL_SLIP: NaN },
    });
    expect(Number.isFinite(updated.pL)).toBe(true);
    expect(updated.pL).toBeGreaterThanOrEqual(0.01);
    expect(updated.pL).toBeLessThanOrEqual(0.99);
    expect(updated.errorTotals.KNOWLEDGE_DEFICIT).toBe(0);
  });
});

describe("Settings Achievable Goal Cards (16h/day Max Cap)", () => {
  it("calculates every pace card dynamically like the 8h card and strictly caps max difficulty at 16h/day", () => {
    const fixedNow = new Date(2026, 11, 3, 10, 0, 0).getTime(); // Dec 3, 2026
    const examDate = "2027-02-03"; // ~63 days away (where static 1M XP used to show ~53 h/day!)
    const { daysRemaining, cards, recommendedCard } = buildAchievableGoalCards(examDate, 12000, fixedNow);

    expect(daysRemaining).toBeGreaterThanOrEqual(62);
    expect(daysRemaining).toBeLessThanOrEqual(64);
    expect(recommendedCard.hoursPerDay).toBe(8);
    expect(Math.max(...cards.map((c) => c.hoursPerDay))).toBe(MAX_ACHIEVABLE_DAILY_HOURS);
    expect(MAX_ACHIEVABLE_DAILY_HOURS).toBe(16);

    for (const card of cards) {
      expect(card.hoursPerDay).toBeLessThanOrEqual(16);
      expect(card.difficultyLabel.trim().length).toBeGreaterThan(0);
      expect(card.motivationTag.trim().length).toBeGreaterThan(0);
      expect(card.goalXp).toBe(Math.round(daysRemaining * card.hoursPerDay * 300 + 12000));
      expect(computeRequiredDailyHours(card.goalXp, 12000, daysRemaining)).toBe(card.hoursPerDay);
    }

    // Clamping guard rejects >16h/day requests
    expect(calculateGoalXpForDailyHours(53, 60, 0)).toBe(calculateGoalXpForDailyHours(16, 60, 0));
  });

  it("highlights active pace card cleanly as XP grows and returns null for impossible legacy goals (>16h/day)", () => {
    const fixedNow = new Date(2026, 11, 3, 10, 0, 0).getTime();
    const { daysRemaining, cards, recommendedCard } = buildAchievableGoalCards("2027-02-03", 10000, fixedNow);

    // Exact match
    expect(findActiveGoalCardId(cards, recommendedCard.goalXp, 10000, daysRemaining)).toBe(recommendedCard.id);

    // Still highlighted after earning +900 XP during the day
    expect(findActiveGoalCardId(cards, recommendedCard.goalXp, 10900, daysRemaining)).toBe(recommendedCard.id);

    // Legacy 1,000,000 XP goal (~53 h/day) is flagged as not matching any achievable card
    expect(findActiveGoalCardId(cards, 1000000, 10000, daysRemaining)).toBeNull();
  });
});

describe("Tracker 360 Full Roadmap Sync Integrity", () => {
  it("prunes stale pendingTasks inside roadmap/backlog and deletes their linked Google Calendar events", async () => {
    const roadmap: RoadmapDay[] = [
      {
        dayIndex: 1,
        date: "2026-12-03",
        dayType: "LEARNING",
        totalMinutes: 120,
        tasks: [
          {
            id: "rm_1",
            type: "lecture",
            subject: "Physics",
            chapter: "Kinematics",
            chapterId: "ch_kin",
            lectureNumber: 1,
            title: "Kinematics — Lecture 1",
            durationMinutes: 120,
            plannedDate: "2026-12-03",
            dayIndex: 1,
          },
        ],
      },
    ];

    const plan: BacklogPlan = {
      id: "plan_sync_1",
      createdAt: "2026-12-03T00:00:00Z",
      updatedAt: "2026-12-03T00:00:00Z",
      subjects: [],
      settings: {
        startDate: "2026-12-03",
        deadlineDate: "2026-12-10",
        capacityMode: "hours",
        targetDailyMinutes: 240,
        targetDailyLectures: 2,
        revisionEnabled: false,
        revisionAfterEveryNLectures: 6,
        revisionDurationMinutes: 45,
        testEnabled: false,
        testAfterChapterCompletion: false,
        testDurationMinutes: 90,
        bufferDays: 0,
      },
      metrics: {} as any,
      roadmap,
    };

    const pendingTasks: Todo[] = [
      {
        id: "pend_old_backlog",
        text: "Old Backlog Lecture",
        completed: false,
        xpReward: 100,
        type: "Lecture",
        isBacklogTask: true,
        dateScheduled: "2026-11-28",
        calendarEventId: "gcal_old_pending",
      },
      {
        id: "pend_undated_today",
        text: "Undated Stray Pending Task",
        completed: false,
        xpReward: 50,
        type: "Practice",
      },
      {
        id: "pend_future_outside",
        text: "Future Personal Exam",
        completed: false,
        xpReward: 100,
        type: "Test",
        dateScheduled: "2027-01-15",
      },
    ];

    const deletedGoogleIds: string[] = [];
    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [],
      pendingTasks,
      hasGoogleAuth: true,
      todayStr: "2026-12-03",
      calendarOps: {
        fetchEvents: async () => [],
        batchDeleteEvents: async (ids) => {
          ids.forEach((id) => id && deletedGoogleIds.push(id));
          return ids.length;
        },
        createEventDirect: async (_t, s, e) => ({
          id: "gcal_created_1",
          startTime: s.toISOString(),
          endTime: e.toISOString(),
        }),
      },
      syncOptions: { batchSize: 1, batchDelayMs: 0, retryDelayMs: 0 },
    });

    expect(res.deletedPendingCount).toBe(2);
    expect(deletedGoogleIds).toContain("gcal_old_pending");

    const activePending = res.finalPendingTasks.filter((t) => !t.isDeleted);
    expect(activePending.map((t) => t.id)).toEqual(["pend_future_outside"]);
  });

  it("keeps Mid-Chapter Practice and Mastery Practice completion states distinct and preserves concurrent sync edits", () => {
    const roadmap: RoadmapDay[] = [
      {
        dayIndex: 1,
        date: "2026-12-03",
        dayType: "LEARNING",
        totalMinutes: 180,
        tasks: [
          {
            id: "rm_mid_p",
            type: "practice",
            subject: "Physics",
            chapter: "Kinematics",
            chapterId: "ch_kin",
            title: "Kinematics Mid-Chapter Practice (20 Questions)",
            durationMinutes: 60,
            plannedDate: "2026-12-03",
            dayIndex: 1,
          },
          {
            id: "rm_final_p",
            type: "practice",
            subject: "Physics",
            chapter: "Kinematics",
            chapterId: "ch_kin",
            title: "Kinematics Mastery Practice (30 Questions)",
            durationMinutes: 90,
            plannedDate: "2026-12-03",
            dayIndex: 1,
          },
        ],
      },
    ];

    const existing: Todo[] = [
      {
        id: "old_mid",
        text: "Kinematics Mid-Chapter Practice (20 Questions)",
        completed: true,
        xpAwarded: true,
        xpReward: 90,
        type: "Practice",
        subject: "Physics",
        chapter: "Kinematics",
        backlogChapterId: "ch_kin",
        backlogTaskType: "practice",
        isBacklogTask: true,
        dateScheduled: "2026-12-03",
      },
    ];

    const built = buildTodosFromRoadmapPreservingProgress(roadmap, "plan_p", existing, {
      todayStr: "2026-12-03",
      nowMs: 1000,
    });
    const mid = built.activeRoadmapTodos.find((t) => t.text.includes("Mid-Chapter"));
    const final = built.activeRoadmapTodos.find((t) => t.text.includes("Mastery"));
    expect(mid?.completed).toBe(true);
    expect(mid?.xpAwarded).toBe(true);
    expect(final?.completed).toBe(false);

    // Concurrent completion during async Google Calendar sync must be preserved
    const merged = mergeSyncedTodosWithLatest(
      [
        {
          ...final!,
          completed: true,
          xpAwarded: true,
          updatedAt: 2000,
        },
      ],
      built.syncedTodos,
      1500
    );
    expect(merged.find((t) => String(t.id) === String(final!.id))?.completed).toBe(true);
  });
});

