import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  calculateMetrics,
  canApplyRoadmap,
  packRoadmap,
  generateRoadmap,
  generateTodosFromRoadmap,
  reconstructPlanFromTodos,
  addDaysToDate,
} from "@/lib/backlog/engine";
import {
  detectMissedBacklogTasks,
  recalculateRoadmap,
} from "@/lib/backlog/adaptive";
import {
  getTaskSignature,
  getTaskSignaturesWithLegacy,
  classifyPracticeSubtype,
  classifyRevisionSubtype,
} from "@/lib/backlog/signature";
import {
  buildTodosFromRoadmapPreservingProgress,
  mergeSyncedTodosWithLatest,
  syncScheduleWithRoadmap,
} from "@/lib/backlog/syncRoadmap";
import { bindLegacyTasks } from "@/lib/backlog/ownership";
import { sanitizePdfText } from "@/lib/backlog/exportPdf";
import type { BacklogPlan, BacklogPlanSettings, BacklogSubject, RoadmapDay } from "@/lib/backlog/types";
import type { Todo } from "@/context/AppContext";
import { installBrowserGlobals } from "./testEnv";

const noPractice = { enabled: false, questionCount: 0, estimatedMinutesPerQuestion: 2 };

const makeSettings = (overrides: Partial<BacklogPlanSettings> = {}): BacklogPlanSettings => ({
  startDate: "2026-12-01",
  deadlineDate: "2026-12-30",
  capacityMode: "hours",
  targetDailyMinutes: 240,
  targetDailyLectures: 2,
  revisionEnabled: true,
  revisionAfterEveryNLectures: 3,
  revisionDurationMinutes: 45,
  testEnabled: true,
  testAfterChapterCompletion: true,
  testDurationMinutes: 90,
  bufferDays: 2,
  ...overrides,
});

const makeSubject = (
  chapters: Array<Omit<BacklogSubject["chapters"][number], "practice"> & { practice?: BacklogSubject["chapters"][number]["practice"] }>,
  id = "physics",
  name = "Physics"
): BacklogSubject => ({
  id,
  name,
  color: "#06b6d4",
  chapters: chapters.map((c) => ({ ...c, practice: c.practice ?? noPractice })),
});

const makePlan = (subjects: BacklogSubject[], settingsOverrides: Partial<BacklogPlanSettings> = {}, id = "plan_1"): BacklogPlan => {
  const settings = makeSettings(settingsOverrides);
  const metrics = calculateMetrics(subjects, settings);
  return {
    id,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    subjects,
    originalSubjects: JSON.parse(JSON.stringify(subjects)),
    settings,
    metrics,
  };
};

describe("Suite 05: Tracker 360 / BacklogHQ Engine, Adaptive Recovery, Sync & PDF (S146–S185)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;

  beforeEach(() => {
    env = installBrowserGlobals();
  });

  afterEach(() => {
    env.restore();
  });

  // --- Engine & Metrics ---
  it("S146: Empty 0-chapter plan should NOT be graded 98/100 COMFORTABLE as if backlog is solved", () => {
    const metrics = calculateMetrics([], makeSettings());
    expect(metrics.totalLectures).toBe(0);
    // Real UX expectation: empty plan isn't COMFORTABLE / 98
    expect(metrics.feasibilityStatus).not.toBe("COMFORTABLE");
  });

  it("S147: Single chapter with 6 lectures generates 6 lectures, 2 revisions, practice & test", () => {
    const plan = makePlan([
      makeSubject([
        {
          id: "ch_nlm",
          name: "Laws of Motion",
          subject: "Physics",
          lecturesRemaining: 6,
          lectureDurationMinutes: 90,
          order: 1,
          practice: { enabled: true, questionCount: 40, estimatedMinutesPerQuestion: 2 },
        },
      ]),
    ]);
    const roadmap = generateRoadmap(plan);
    const tasks = roadmap.flatMap((d) => d.tasks);
    expect(tasks.filter((t) => t.type === "lecture")).toHaveLength(6);
    expect(tasks.filter((t) => t.type === "practice").reduce((s, t) => s + (t.questionCount || 0), 0)).toBe(40);
    expect(tasks.filter((t) => t.type === "test")).toHaveLength(1);
    expect(tasks.filter((t) => t.type === "revision").length).toBeGreaterThanOrEqual(2);
  });

  it("S148: calculateMetrics revision count MUST match generateRoadmap revision count for 7 lectures / revEvery 6", () => {
    const subjects = [
      makeSubject([
        { id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 7, lectureDurationMinutes: 60, order: 1 },
      ]),
    ];
    const settings = makeSettings({ revisionAfterEveryNLectures: 6, revisionDurationMinutes: 45, testEnabled: false });
    const metrics = calculateMetrics(subjects, settings);
    const roadmap = generateRoadmap(makePlan(subjects, settings));
    const roadmapRevs = roadmap.flatMap((d) => d.tasks).filter((t) => t.type === "revision").length;
    expect(metrics.totalRevisionMinutes).toBe(roadmapRevs * 45);
  });

  it("S149: targetDailyMinutes=0 behaves identically between calculateMetrics and generateRoadmap", () => {
    const subjects = [
      makeSubject([{ id: "c1", name: "NLM", subject: "Physics", lecturesRemaining: 4, lectureDurationMinutes: 60, order: 1 }]),
    ];
    const settings = makeSettings({ targetDailyMinutes: 0, revisionEnabled: false, testEnabled: false });
    const metrics = calculateMetrics(subjects, settings);
    const roadmap = generateRoadmap(makePlan(subjects, settings));
    expect(roadmap).toEqual([]);
    expect(metrics.feasibilityStatus).toBe("INCOMPLETE");
    expect(metrics.unscheduledReason).toBe("CAPACITY");
    expect(metrics.unscheduledTaskIds).toHaveLength(4);
  });

  it("S150: targetDailyMinutes=1440 (24h/day) caps roadmap day load to 16h/day matching calculateMetrics", () => {
    const subjects = [
      makeSubject([{ id: "c1", name: "NLM", subject: "Physics", lecturesRemaining: 20, lectureDurationMinutes: 90, order: 1 }]),
    ];
    const settings = makeSettings({ targetDailyMinutes: 1440, revisionEnabled: false, testEnabled: false });
    const roadmap = generateRoadmap(makePlan(subjects, settings));
    const maxDayMins = Math.max(...roadmap.map((d) => d.totalMinutes));
    expect(maxDayMins).toBeLessThanOrEqual(16 * 60);
  });

  it("S151: weekendDailyMinutes=0 (Sundays completely off) schedules 0 tasks on weekends", () => {
    const subjects = [
      makeSubject([{ id: "c1", name: "NLM", subject: "Physics", lecturesRemaining: 12, lectureDurationMinutes: 90, order: 1 }]),
    ];
    const plan = makePlan(subjects, {
      startDate: "2026-12-01",
      deadlineDate: "2026-12-30",
      weekdayDailyMinutes: 240,
      weekendDailyMinutes: 0,
      revisionEnabled: false,
      testEnabled: false,
    });
    const roadmap = generateRoadmap(plan);
    const weekendWithWork = roadmap.filter((d) => {
      const [y, m, day] = d.date.split("-").map(Number);
      const dow = new Date(y, m - 1, day).getDay();
      return (dow === 0 || dow === 6) && d.totalMinutes > 0;
    });
    expect(weekendWithWork).toHaveLength(0);
  });

  it("S152: Duplicate selectedLectures [1, 1, 2] are deduplicated to 2 lectures, not 3", () => {
    const subjects = [
      makeSubject([
        { id: "c1", name: "NLM", subject: "Physics", lecturesRemaining: 3, selectedLectures: [1, 1, 2], lectureDurationMinutes: 60, order: 1 },
      ]),
    ];
    const metrics = calculateMetrics(subjects, makeSettings({ revisionEnabled: false, testEnabled: false }));
    expect(metrics.totalLectures).toBe(2);
  });

  it("S153: qCount=0 with customDurationMinutes>0 must agree between metrics and roadmap", () => {
    const subjects = [
      makeSubject([
        {
          id: "c1",
          name: "NLM",
          subject: "Physics",
          lecturesRemaining: 2,
          lectureDurationMinutes: 60,
          order: 1,
          practice: { enabled: true, questionCount: 0, estimatedMinutesPerQuestion: 2, customDurationMinutes: 60 },
        },
      ]),
    ];
    const settings = makeSettings({ revisionEnabled: false, testEnabled: false });
    const metrics = calculateMetrics(subjects, settings);
    const roadmap = generateRoadmap(makePlan(subjects, settings));
    const roadmapPracticeMins = roadmap.flatMap((d) => d.tasks).filter((t) => t.type === "practice").reduce((s, t) => s + t.durationMinutes, 0);
    expect(metrics.totalPracticeMinutes).toBe(roadmapPracticeMins);
  });

  it("S154: Massive 100-chapter plan (1500+ lectures) must NOT silently drop chapters past day 730", () => {
    const bigChapters = Array.from({ length: 100 }, (_, i) => ({
      id: `ch_${i}`,
      name: `Chapter ${i + 1}`,
      subject: "Physics",
      lecturesRemaining: 15,
      lectureDurationMinutes: 120,
      order: i + 1,
      practice: noPractice,
    }));
    const plan = makePlan([makeSubject(bigChapters)], {
      targetDailyMinutes: 180,
      deadlineDate: "2030-01-01",
      revisionEnabled: false,
      testEnabled: false,
    });
    const roadmap = generateRoadmap(plan);
    const scheduledLecs = roadmap.flatMap((d) => d.tasks).filter((t) => t.type === "lecture").length;
    const packed = packRoadmap(plan.subjects, plan.settings);
    expect(roadmap).toHaveLength(730);
    expect(packed.reason).toBe("HORIZON");
    expect(scheduledLecs + packed.unscheduled.length).toBe(1500);
    expect(new Set([...roadmap.flatMap(d => d.tasks), ...packed.unscheduled].map(t => t.id)).size).toBe(1500);
    expect(canApplyRoadmap({ ...plan, roadmap })).toBe(false);
  });

  it("S155: generateTodosFromRoadmap honors Night Owl studyBlockStart (23:00–08:00), not hardcoded 09:00", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 2, lectureDurationMinutes: 90, order: 1 }])],
      { revisionEnabled: false, testEnabled: false }
    );
    const roadmap = generateRoadmap(plan);
    const todos = generateTodosFromRoadmap(roadmap, plan.id, "23:00", "08:00");
    expect(todos[0].startTime).toContain("T23:00:00");
  });

  it("S156: Past deadline clamps required days cleanly without Infinity or NaN", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 10, lectureDurationMinutes: 90, order: 1 }])],
      { startDate: "2026-12-23", deadlineDate: "2026-12-01" }
    );
    expect(Number.isFinite(plan.metrics.requiredDailyMinutes)).toBe(true);
    expect(plan.metrics.bufferDaysRemaining).toBeLessThan(0);
  });

  it("S157: When projectedCompletionDate > deadlineDate, bufferDaysRemaining or overdue days should report >0 overdue", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 20, lectureDurationMinutes: 120, order: 1 }])],
      { startDate: "2026-12-01", deadlineDate: "2026-12-05", targetDailyMinutes: 120 }
    );
    expect(plan.metrics.projectedCompletionDate > plan.settings.deadlineDate).toBe(true);
    // BacklogWizard.tsx:1546 prints 'Past deadline by Math.abs(bufferDaysRemaining) days' -> ALWAYS 0!
    expect(plan.metrics.bufferDaysRemaining).toBeLessThan(0);
  });

  it("S158: Zero-workload chapter with test enabled does not crash roadmap generation", () => {
    const plan = makePlan([
      makeSubject([{ id: "empty_ch", name: "Zero Lec", subject: "Physics", lecturesRemaining: 0, selectedLectures: [], lectureDurationMinutes: 90, order: 1 }]),
    ]);
    const roadmap = generateRoadmap(plan);
    expect(Array.isArray(roadmap)).toBe(true);
  });

  it("S159: Fractional lectureDurationMinutes (45.5m) keeps finite totals and valid timestamps", () => {
    const plan = makePlan([
      makeSubject([{ id: "c1", name: "Waves", subject: "Physics", lecturesRemaining: 3, lectureDurationMinutes: 45.5, order: 1 }]),
    ]);
    const roadmap = generateRoadmap(plan);
    const todos = generateTodosFromRoadmap(roadmap, plan.id);
    for (const t of todos) {
      expect(Number.isFinite(t.durationMinutes)).toBe(true);
      expect(isNaN(new Date(t.startTime!).getTime())).toBe(false);
    }
  });

  it("S160: 4-subject custom plan (Physics, Chemistry, Math, Biology) generates tasks for all 4 subjects", () => {
    const plan = makePlan([
      makeSubject([{ id: "p1", name: "NLM", subject: "Physics", lecturesRemaining: 2, lectureDurationMinutes: 60, order: 1 }], "phy", "Physics"),
      makeSubject([{ id: "c1", name: "Atoms", subject: "Chemistry", lecturesRemaining: 2, lectureDurationMinutes: 60, order: 1 }], "chem", "Chemistry"),
      makeSubject([{ id: "m1", name: "Sets", subject: "Mathematics", lecturesRemaining: 2, lectureDurationMinutes: 60, order: 1 }], "math", "Mathematics"),
      makeSubject([{ id: "b1", name: "Genetics", subject: "Biology", lecturesRemaining: 2, lectureDurationMinutes: 60, order: 1 }], "bio", "Biology"),
    ]);
    const roadmap = generateRoadmap(plan);
    const subjects = new Set(roadmap.flatMap((d) => d.tasks).map((t) => t.subject));
    expect(subjects.size).toBe(4);
  });

  it("S161: Negative/NaN revisionDurationMinutes and testDurationMinutes clamped safely", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 4, lectureDurationMinutes: 60, order: 1 }])],
      { revisionDurationMinutes: -30, testDurationMinutes: NaN as any }
    );
    const roadmap = generateRoadmap(plan);
    for (const d of roadmap) {
      expect(Number.isFinite(d.totalMinutes)).toBe(true);
      expect(d.totalMinutes).toBeGreaterThanOrEqual(0);
    }
  });

  it("S162: reconstructPlanFromTodos recovers plan metadata without fabricating fake Lecture 1 for practice-only chapter", () => {
    const todos: Todo[] = [
      { id: "p1", text: "Optics Practice", completed: false, xpReward: 80, type: "Practice", subject: "Physics", chapter: "Optics", isBacklogTask: true, backlogPlanId: "rec_1", backlogChapterId: "ch_opt", backlogTaskType: "practice", dateScheduled: "2026-12-10", durationMinutes: 60 },
    ];
    const reconstructed = reconstructPlanFromTodos(todos);
    expect(reconstructed).not.toBeNull();
    const chap = reconstructed!.subjects[0].chapters[0];
    expect(chap.lecturesRemaining).toBe(0);
  });

  it("S163: addDaysToDate handles year and leap-day rollovers accurately", () => {
    expect(addDaysToDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDate("2024-02-28", 1)).toBe("2024-02-29");
  });

  // --- Signature Classification & Collisions ---
  it("S164: Mid-Chapter Practice and Final Mastery Practice have distinct canonical signatures", () => {
    const mid = getTaskSignature({ backlogChapterId: "c1", chapter: "Kinematics", type: "Practice", text: "Kinematics Mid-Chapter Practice (20 Questions)" });
    const fin = getTaskSignature({ backlogChapterId: "c1", chapter: "Kinematics", type: "Practice", text: "Kinematics Mastery Practice (30 Questions)" });
    expect(mid).not.toBe(fin);
  });

  it("S165: Chapter named 'Mastery of Calculus' keeps Mid-Chapter Practice distinct from Mastery Practice", () => {
    const mid = classifyPracticeSubtype({ text: "Mastery of Calculus Mid-Chapter Practice (20 Questions)" });
    const fin = classifyPracticeSubtype({ text: "Mastery of Calculus Mastery Practice (30 Questions)" });
    expect(mid).toBe("mid");
    expect(fin).toBe("final");
  });

  it("S166: Chapter named 'Electrostatics Part 2' keeps Part 1 Revision, Part 2 Revision, and Full Revision distinct", () => {
    const r1 = classifyRevisionSubtype({ text: "Revision — Electrostatics Part 2 (Part 1)" });
    const r2 = classifyRevisionSubtype({ text: "Revision — Electrostatics Part 2 (Part 2)" });
    const rf = classifyRevisionSubtype({ text: "Full Chapter Revision — Electrostatics Part 2" });
    expect(new Set([r1, r2, rf]).size).toBe(3);
  });

  it("S167: getTaskSignaturesWithLegacy for mid-practice must NOT collide with final mastery practice legacy1", () => {
    const midSigs = getTaskSignaturesWithLegacy({ backlogChapterId: "c1", chapter: "Optics", backlogTaskType: "practice", text: "Optics Mid-Chapter Practice (20 Questions)" });
    const finSigs = getTaskSignaturesWithLegacy({ backlogChapterId: "c1", chapter: "Optics", backlogTaskType: "practice", text: "Optics Mastery Practice (30 Questions)" });
    const overlap = midSigs.filter((s) => finSigs.includes(s));
    expect(overlap).toHaveLength(0);
  });

  it("S168: getTaskSignaturesWithLegacy for Revision Part 1 must NOT collide with Full Chapter Revision", () => {
    const r1Sigs = getTaskSignaturesWithLegacy({ backlogChapterId: "c1", chapter: "Optics", backlogTaskType: "revision", text: "Revision — Optics (Part 1)" });
    const rfSigs = getTaskSignaturesWithLegacy({ backlogChapterId: "c1", chapter: "Optics", backlogTaskType: "revision", text: "Full Chapter Revision — Optics" });
    const overlap = r1Sigs.filter((s) => rfSigs.includes(s));
    expect(overlap).toHaveLength(0);
  });

  // --- Adaptive Recovery ---
  it("S169: Completing Mid-Chapter Practice and recalculating MUST keep Final Mastery Practice alive", () => {
    const plan = makePlan([
      makeSubject([
        {
          id: "ch_kin",
          name: "Kinematics",
          subject: "Physics",
          lecturesRemaining: 8,
          selectedLectures: [1, 2, 3, 4, 5, 6, 7, 8],
          lectureDurationMinutes: 60,
          order: 1,
          practice: { enabled: true, questionCount: 50, estimatedMinutesPerQuestion: 2 },
        },
      ]),
    ], { revisionEnabled: false, testEnabled: false });

    const initialTodos = generateTodosFromRoadmap(generateRoadmap(plan), plan.id);
    const updatedTodos = initialTodos.map((t) =>
      t.text.includes("Mid-Chapter") ? { ...t, completed: true, xpAwarded: true } : t
    );

    const { newTodos } = recalculateRoadmap(plan, updatedTodos, "2026-12-05", "SMOOTH");
    const activeFinal = newTodos.find((t) => !t.isDeleted && t.text.includes("Mastery"));
    expect(activeFinal).toBeDefined();
  });

  it("S170: Completing Physics Thermodynamics Lecs 1-3 must NOT erase Chemistry Thermodynamics Lecs 1-3", () => {
    const plan = makePlan([
      makeSubject([{ id: "phy_th", name: "Thermodynamics", subject: "Physics", lecturesRemaining: 5, selectedLectures: [1, 2, 3, 4, 5], lectureDurationMinutes: 60, order: 1 }], "phy", "Physics"),
      makeSubject([{ id: "chem_th", name: "Thermodynamics", subject: "Chemistry", lecturesRemaining: 5, selectedLectures: [1, 2, 3, 4, 5], lectureDurationMinutes: 60, order: 1 }], "chem", "Chemistry"),
    ], { revisionEnabled: false, testEnabled: false });

    const initialTodos = generateTodosFromRoadmap(generateRoadmap(plan), plan.id);
    const completedPhy = initialTodos.map((t) =>
      t.subject === "Physics" && (t.lectureNumber || 0) <= 3 ? { ...t, completed: true, xpAwarded: true } : t
    );

    const { updatedPlan } = recalculateRoadmap(plan, completedPhy, "2026-12-05", "SMOOTH");
    const chemChap = updatedPlan.subjects.find((s) => s.name === "Chemistry")!.chapters[0];
    expect(chemChap.lecturesRemaining).toBe(5);
  });

  it("S171: Chapter with lecturesRemaining=10 (no selectedLectures) retains Lecs 8-10 after completing 1-3 and recalculating", () => {
    const plan = makePlan([
      makeSubject([{ id: "c1", name: "Waves", subject: "Physics", lecturesRemaining: 10, lectureDurationMinutes: 60, order: 1 }]),
    ], { revisionEnabled: false, testEnabled: false });

    const initialTodos = generateTodosFromRoadmap(generateRoadmap(plan), plan.id);
    const withDone = initialTodos.map((t) =>
      (t.lectureNumber || 0) <= 3 ? { ...t, completed: true, xpAwarded: true } : t
    );
    const { newTodos } = recalculateRoadmap(plan, withDone, "2026-12-05", "SMOOTH");
    const activeLecNums = newTodos
      .filter((t) => !t.isDeleted && !t.completed && t.backlogTaskType === "lecture")
      .map((t) => t.lectureNumber)
      .sort((a, b) => (a || 0) - (b || 0));
    expect(activeLecNums).toEqual([4, 5, 6, 7, 8, 9, 10]);
  });

  it("S172: Returning 60 days past a 30-day deadline with EXTEND_DEADLINE extends from today, not past deadline", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 10, lectureDurationMinutes: 60, order: 1 }])],
      { startDate: "2026-09-01", deadlineDate: "2026-09-30", targetDailyMinutes: 120, revisionEnabled: false, testEnabled: false }
    );
    const todos = generateTodosFromRoadmap(generateRoadmap(plan), plan.id);
    const { updatedPlan } = recalculateRoadmap(plan, todos, "2026-12-01", "EXTEND_DEADLINE");
    expect(updatedPlan.settings.deadlineDate >= "2026-12-01").toBe(true);
  });

  it("S173: detectMissedBacklogTasks detects legacy backlog tasks missing backlogPlanId", () => {
    const legacyTask: Todo = {
      id: "legacy_1",
      text: "Old Lec 1",
      completed: false,
      xpReward: 100,
      type: "Lecture",
      isBacklogTask: true,
      dateScheduled: "2026-12-01",
    };
    const plan = makePlan([makeSubject([{ id: "ch", name: "Old", subject: "Physics", lecturesRemaining: 1, lectureDurationMinutes: 60, order: 1 }])]);
    const roadmap = generateRoadmap(plan);
    const defined = { ...legacyTask, backlogChapterId: "ch", lectureNumber: 1, subject: "Physics" };
    const migrated = bindLegacyTasks([defined, legacyTask], plan.id, roadmap);
    expect(detectMissedBacklogTasks(migrated, plan.id, "2026-12-10")).toEqual([migrated[0]]);
    expect(migrated[1].backlogPlanId).toBeUndefined();
    const ambiguous = bindLegacyTasks([defined, { ...defined, id: "legacy_2" }], plan.id, roadmap);
    expect(detectMissedBacklogTasks(ambiguous, plan.id, "2026-12-10")).toEqual([]);
  });

  it("S174: Recalculating Plan A must NOT tombstone incomplete tasks belonging to Plan B", () => {
    const planA = makePlan([makeSubject([{ id: "a1", name: "NLM", subject: "Physics", lecturesRemaining: 2, selectedLectures: [1, 2], lectureDurationMinutes: 60, order: 1 }])], { revisionEnabled: false, testEnabled: false }, "plan_A");
    const planBTask: Todo = {
      id: "other_plan_task",
      text: "Plan B Lecture",
      completed: false,
      xpReward: 100,
      type: "Lecture",
      isBacklogTask: true,
      backlogPlanId: "plan_B",
      backlogChapterId: "b1",
      dateScheduled: "2026-12-15",
    };
    const { newTodos } = recalculateRoadmap(planA, [planBTask], "2026-12-05", "SMOOTH");
    expect(newTodos.find((t) => t.id === "other_plan_task")?.isDeleted).not.toBe(true);
  });

  it("S175: Missed day detection ignores completed tasks and deleted tasks", () => {
    const todos: Todo[] = [
      { id: "done", text: "Done", completed: true, xpReward: 100, type: "Lecture", isBacklogTask: true, backlogPlanId: "p1", dateScheduled: "2026-12-01" },
      { id: "del", text: "Del", completed: false, isDeleted: true, xpReward: 100, type: "Lecture", isBacklogTask: true, backlogPlanId: "p1", dateScheduled: "2026-12-01" },
      { id: "miss", text: "Miss", completed: false, xpReward: 100, type: "Lecture", isBacklogTask: true, backlogPlanId: "p1", dateScheduled: "2026-12-01" },
    ];
    expect(detectMissedBacklogTasks(todos, "p1", "2026-12-10").map((t) => t.id)).toEqual(["miss"]);
  });

  it("S176: WEEKEND_CATCHUP strategy produces a valid non-empty schedule with finite metrics", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 6, selectedLectures: [1, 2, 3, 4, 5, 6], lectureDurationMinutes: 60, order: 1 }])],
      { revisionEnabled: false, testEnabled: false }
    );
    const todos = generateTodosFromRoadmap(generateRoadmap(plan), plan.id);
    const { updatedPlan, newTodos } = recalculateRoadmap(plan, todos, "2026-12-05", "WEEKEND_CATCHUP");
    expect(updatedPlan.settings.recoveryStrategy).toBe("WEEKEND_CATCHUP");
    expect(newTodos.filter((t) => !t.isDeleted).length).toBeGreaterThan(0);
  });

  // --- SyncRoadmap ---
  it("S177: buildTodosFromRoadmapPreservingProgress must NOT tombstone non-backlog personal tasks in window", () => {
    const roadmap: RoadmapDay[] = [
      {
        dayIndex: 1,
        date: "2026-12-10",
        dayType: "LEARNING",
        totalMinutes: 60,
        tasks: [{ id: "r1", type: "lecture", subject: "Physics", chapter: "NLM", chapterId: "c1", lectureNumber: 1, title: "NLM Lec 1", durationMinutes: 60, plannedDate: "2026-12-10", dayIndex: 1 }],
      },
    ];
    const personal: Todo = { id: "pers_1", text: "Physics practical viva", completed: false, xpReward: 50, type: "Personal", dateScheduled: "2026-12-10" };
    const built = buildTodosFromRoadmapPreservingProgress(roadmap, "plan_1", [personal], { todayStr: "2026-12-10", nowMs: 1000 });
    expect(built.syncedTodos.find((t) => t.id === "pers_1")?.isDeleted).not.toBe(true);
  });

  it("S178: Cross-subject Thermodynamics in syncRoadmap must NOT transfer Physics completion to Chemistry", () => {
    const roadmap: RoadmapDay[] = [
      {
        dayIndex: 1,
        date: "2026-12-10",
        dayType: "LEARNING",
        totalMinutes: 120,
        tasks: [
          { id: "r_phy", type: "lecture", subject: "Physics", chapter: "Thermodynamics", chapterId: "phy_th", lectureNumber: 1, title: "Thermodynamics Lec 1", durationMinutes: 60, plannedDate: "2026-12-10", dayIndex: 1 },
          { id: "r_chem", type: "lecture", subject: "Chemistry", chapter: "Thermodynamics", chapterId: "chem_th", lectureNumber: 1, title: "Thermodynamics Lec 1", durationMinutes: 60, plannedDate: "2026-12-10", dayIndex: 1 },
        ],
      },
    ];
    const existing: Todo[] = [
      { id: "done_phy", text: "Thermodynamics Lec 1", completed: true, xpAwarded: true, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Thermodynamics", backlogChapterId: "phy_th", lectureNumber: 1, isBacklogTask: true, dateScheduled: "2026-12-10" },
    ];
    const built = buildTodosFromRoadmapPreservingProgress(roadmap, "p1", existing, { todayStr: "2026-12-10", nowMs: 1000 });
    const chemTodo = built.activeRoadmapTodos.find((t) => t.subject === "Chemistry");
    expect(chemTodo?.completed).toBe(false);
  });

  it("S179: Unchecking a task while Google Calendar sync is in flight must stay unchecked after merge", () => {
    const synced: Todo = { id: "t1", text: "NLM Lec 1", completed: true, xpAwarded: true, xpReward: 100, type: "Lecture", updatedAt: 1000 };
    const liveUnchecked: Todo = { id: "t1", text: "NLM Lec 1", completed: false, xpAwarded: true, xpReward: 100, type: "Lecture", updatedAt: 2000, uncheckedAt: 2000 };
    const merged = mergeSyncedTodosWithLatest([liveUnchecked], [synced], 1500);
    expect(merged.find((t) => t.id === "t1")?.completed).toBe(false);
  });

  it("S180: syncScheduleWithRoadmap fails closed without deleting todos when calendar fetch errors", async () => {
    const plan = makePlan([makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 1, selectedLectures: [1], lectureDurationMinutes: 60, order: 1 }])], { revisionEnabled: false, testEnabled: false });
    plan.roadmap = generateRoadmap(plan);
    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [{ id: "keep_me", text: "Keep Me", completed: false, xpReward: 50, type: "Practice", dateScheduled: "2026-12-01" }],
      pendingTasks: [],
      hasGoogleAuth: true,
      todayStr: "2026-12-01",
      calendarOps: {
        fetchEvents: async () => {
          throw new Error("Network down");
        },
        batchDeleteEvents: async () => {
          throw new Error("Should never be called!");
        },
        createEventDirect: async () => {
          throw new Error("Should never be called!");
        },
      },
      syncOptions: { batchSize: 1, batchDelayMs: 0, retryDelayMs: 0 },
    });
    expect(res.abortedDueToFetchError).toBe(true);
    expect(res.finalTodos.some((t) => t.id === "keep_me" && !t.isDeleted)).toBe(true);
  });

  it("S181: syncScheduleWithRoadmap handles offline mode (hasGoogleAuth=false) creating local todos cleanly", async () => {
    const plan = makePlan([makeSubject([{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 2, selectedLectures: [1, 2], lectureDurationMinutes: 60, order: 1 }])], { revisionEnabled: false, testEnabled: false });
    plan.roadmap = generateRoadmap(plan);
    const res = await syncScheduleWithRoadmap({
      backlogPlan: plan,
      todos: [],
      pendingTasks: [],
      hasGoogleAuth: false,
      todayStr: "2026-12-01",
    });
    expect(res.finalTodos.filter((t) => !t.isDeleted && t.isBacklogTask)).toHaveLength(2);
    expect(res.failedGoogleCount).toBe(0);
  });

  // --- PDF Export Sanitization ---
  it("S182: sanitizePdfText transliterates Unicode minus (−) and arrows (→) instead of erasing them", () => {
    // exportPdf.ts strips all chars outside Latin-1, turning 'x − 5' into 'x  5' and 'A → B' into 'A  B'!
    const out = sanitizePdfText("x − 5 → y");
    expect(out).toMatch(/x.*[-].*5/);
    expect(out).toMatch(/->|to/);
  });

  it("S183: sanitizePdfText preserves plain ASCII math & punctuation verbatim", () => {
    expect(sanitizePdfText("Physics: NLM (60 min) [S-Tier]")).toBe("Physics: NLM (60 min) [S-Tier]");
  });

  it("S184: sanitizePdfText safely handles empty string and undefined/null coercion", () => {
    expect(sanitizePdfText("")).toBe("");
    expect(typeof sanitizePdfText(null as any)).toBe("string");
  });

  it("S185: Adaptive surge never schedules more than 15% above targetDailyMinutes (anti-burnout contract)", () => {
    const plan = makePlan(
      [makeSubject([{ id: "c1", name: "NLM", subject: "Physics", lecturesRemaining: 10, selectedLectures: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], lectureDurationMinutes: 90, order: 1 }])],
      { startDate: "2026-12-01", deadlineDate: "2026-12-08", targetDailyMinutes: 240, maxDailySurgeMinutes: 36, revisionEnabled: false, testEnabled: false }
    );
    const roadmap = generateRoadmap(plan);
    const maxMins = Math.max(...roadmap.map((d) => d.totalMinutes));
    // 240 + 36 = 276 mins max advertised; engine stacks surge + overflowAllowance!
    expect(maxMins).toBeLessThanOrEqual(276);
  });
});
