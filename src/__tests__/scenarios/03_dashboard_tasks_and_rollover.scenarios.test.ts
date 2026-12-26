import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  processCanonicalTaskToggle,
  processSyllabusLectureToggle,
} from "@/lib/taskContract";
import {
  getStandardDateKey,
  isSameLogicalDay,
  hasTodayProtocolRecord,
  calculateAbsenceGap,
  reconcilePerDayHistory,
} from "@/context/AppContext";
import {
  addCalendarDays,
  getLogicalDate,
  getLocalDateString,
  getTaskScheduledDate,
  isCurrentDayTask,
  filterTodayTasks,
  predictNextLecture,
  setCachedRolloverTime,
} from "@/lib/utils";
import { installBrowserGlobals, createBaseSyllabus } from "./testEnv";

describe("Suite 03: Dashboard Task Ripples, Syllabus Toggles, Logical Day & Rollover (S076–S115)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;

  beforeEach(() => {
    env = installBrowserGlobals();
    setCachedRolloverTime("03:00");
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    env.restore();
  });

  // --- Canonical Task Toggling & Ripples ---
  it("S076: Completing a Lecture task awards XP, marks xpAwarded, advances Syllabus lecture & status", () => {
    const syl = createBaseSyllabus();
    const res = processCanonicalTaskToggle(
      [{ id: "t1", text: "Laws of Motion - Lecture 1", completed: false, xpReward: 120, type: "Lecture", subject: "Physics", chapter: "Laws of Motion", lectureNumber: 1 }],
      syl,
      "t1"
    );
    expect(res.xpToGrant).toBe(120);
    expect(res.isFirstCompletion).toBe(true);
    expect(res.updatedTodos[0].xpAwarded).toBe(true);
    expect(res.updatedSyllabus.Physics[0].lastLectureNumber).toBe(1);
    expect(res.updatedSyllabus.Physics[0].mastery).toBe(13); // 1/8 = 12.5 -> 13%
    expect(res.updatedSyllabus.Physics[0].status).toBe("yellow");
  });

  it("S077: Completing Lecture 8/8 flips Syllabus chapter to 100% mastery & green status", () => {
    const syl = createBaseSyllabus();
    const res = processCanonicalTaskToggle(
      [{ id: "t8", text: "Laws of Motion - Lecture 8", completed: false, xpReward: 150, type: "Lecture", subject: "Physics", chapter: "Laws of Motion", lectureNumber: 8 }],
      syl,
      "t8"
    );
    expect(res.updatedSyllabus.Physics[0].mastery).toBe(100);
    expect(res.updatedSyllabus.Physics[0].status).toBe("green");
  });

  it("S078: Unchecking and re-checking a canonical task grants ZERO duplicate XP", () => {
    const syl = createBaseSyllabus();
    const t = [{ id: "t1", text: "Laws of Motion Lec 1", completed: false, xpReward: 120, type: "Lecture", subject: "Physics", chapter: "Laws of Motion", lectureNumber: 1 }];
    const r1 = processCanonicalTaskToggle(t, syl, "t1");
    const r2 = processCanonicalTaskToggle(r1.updatedTodos, r1.updatedSyllabus, "t1", false);
    const r3 = processCanonicalTaskToggle(r2.updatedTodos, r2.updatedSyllabus, "t1", true);
    expect(r1.xpToGrant).toBe(120);
    expect(r2.xpToGrant).toBe(0);
    expect(r3.xpToGrant).toBe(0);
  });

  it("S079: Intentional 0-XP reminder task grants 0 XP (must not silently replace 0 with 50)", () => {
    const res = processCanonicalTaskToggle(
      [{ id: "r0", text: "Drink water / Stretch", completed: false, xpReward: 0, type: "Personal" }],
      createBaseSyllabus(),
      "r0"
    );
    expect(res.xpToGrant).toBe(0);
  });

  it("S080: Checking task with numeric vs string id mismatch ('42' vs 42) still matches cleanly", () => {
    const res = processCanonicalTaskToggle(
      [{ id: 42, text: "DPP 1", completed: false, xpReward: 80, type: "DPP" }],
      createBaseSyllabus(),
      "42"
    );
    expect(res.updatedTodos[0].completed).toBe(true);
    expect(res.xpToGrant).toBe(80);
  });

  it("S081: Checking a non-existent task ID is a safe no-op returning 0 XP", () => {
    const syl = createBaseSyllabus();
    const res = processCanonicalTaskToggle([], syl, "ghost_id");
    expect(res.xpToGrant).toBe(0);
    expect(res.isFirstCompletion).toBe(false);
  });

  it("S082: Unchecking Lecture 1 from lastLectureNumber=1 sets consistent status ('gray', matching toggle contract)", () => {
    const syl = createBaseSyllabus();
    const t = [{ id: "t1", text: "Laws of Motion Lec 1", completed: false, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Laws of Motion", lectureNumber: 1 }];
    const checked = processCanonicalTaskToggle(t, syl, "t1", true);
    const unchecked = processCanonicalTaskToggle(checked.updatedTodos, checked.updatedSyllabus, "t1", false);
    const viaSyllabus = processSyllabusLectureToggle(checked.updatedTodos, checked.updatedSyllabus, "Physics", "Laws of Motion", 1);
    expect(unchecked.updatedSyllabus.Physics[0].status).toBe("gray");
    expect(viaSyllabus.updatedSyllabus.Physics[0].status).toBe("gray");
  });

  it("S083: Syllabus toggle Lec 5 -> uncheck Lec 5 -> re-check Lec 5 must NOT farm infinite XP", () => {
    const syl = createBaseSyllabus();
    const r1 = processSyllabusLectureToggle([], syl, "Physics", "Laws of Motion", 5, 50);
    const r2 = processSyllabusLectureToggle(r1.updatedTodos, r1.updatedSyllabus, "Physics", "Laws of Motion", 5, 50);
    const r3 = processSyllabusLectureToggle(r2.updatedTodos, r2.updatedSyllabus, "Physics", "Laws of Motion", 5, 50);
    expect(r1.xpToGrant).toBe(250);
    expect(r2.xpToGrant).toBe(0);
    expect(r3.xpToGrant).toBe(0);
  });

  it("S084: Syllabus toggle Lecture 1 must NOT falsely complete 'Lecture 10' or 'Lecture 11'", () => {
    const todos = [
      { id: "l1", text: "Laws of Motion - Lecture 1", completed: false, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Laws of Motion" },
      { id: "l10", text: "Laws of Motion - Lecture 10", completed: false, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Laws of Motion" },
      { id: "l11", text: "Laws of Motion - Lecture 11", completed: false, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Laws of Motion" },
    ];
    const res = processSyllabusLectureToggle(todos, createBaseSyllabus(), "Physics", "Laws of Motion", 1);
    expect(res.updatedTodos.find((t) => t.id === "l1")?.completed).toBe(true);
    expect(res.updatedTodos.find((t) => t.id === "l10")?.completed).toBe(false);
    expect(res.updatedTodos.find((t) => t.id === "l11")?.completed).toBe(false);
  });

  it("S085: Syllabus toggle Lecture 1 must NOT mark a DPP/Practice with lectureNumber: null as completed", () => {
    const todos = [
      { id: "dpp1", text: "Laws of Motion DPP", completed: false, xpReward: 80, type: "DPP", subject: "Physics", chapter: "Laws of Motion", lectureNumber: null as any },
    ];
    const res = processSyllabusLectureToggle(todos, createBaseSyllabus(), "Physics", "Laws of Motion", 1);
    expect(res.updatedTodos[0].completed).toBe(false);
  });

  it("S086: Syllabus toggle on Physics Thermodynamics must NOT touch Chemistry Thermodynamics todos", () => {
    const todos = [
      { id: "phy_th", text: "Thermodynamics Lecture 1", completed: false, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Thermodynamics", lectureNumber: 1 },
      { id: "chem_th", text: "Thermodynamics Lecture 1", completed: false, xpReward: 100, type: "Lecture", subject: "Chemistry", chapter: "Thermodynamics", lectureNumber: 1 },
    ];
    const res = processSyllabusLectureToggle(todos, createBaseSyllabus(), "Physics", "Thermodynamics", 1);
    expect(res.updatedTodos.find((t) => t.id === "phy_th")?.completed).toBe(true);
    expect(res.updatedTodos.find((t) => t.id === "chem_th")?.completed).toBe(false);
  });

  it("S087: Syllabus toggle handles case-insensitive chapter lookup identically to canonical toggle", () => {
    const res = processSyllabusLectureToggle([], createBaseSyllabus(), "Physics", "laws of motion", 2);
    expect(res.updatedSyllabus.Physics[0].lastLectureNumber).toBe(2);
  });

  it("S088: Task toggle on Chemistry Equilibrium updates ONLY Chemistry, leaving Physics & Math untouched", () => {
    const syl = createBaseSyllabus();
    const res = processCanonicalTaskToggle(
      [{ id: "c1", text: "Equilibrium Lec 3", completed: false, xpReward: 100, type: "Lecture", subject: "Chemistry", chapter: "Equilibrium", lectureNumber: 3 }],
      syl,
      "c1"
    );
    expect(res.updatedSyllabus.Chemistry[2].lastLectureNumber).toBe(3);
    expect(res.updatedSyllabus.Physics.every((c) => c.lastLectureNumber === 0)).toBe(true);
    expect(res.updatedSyllabus.Mathematics.every((c) => c.lastLectureNumber === 0)).toBe(true);
  });

  it("S089: Multiple rapid toggles across different tasks preserve all syllabus updates", () => {
    const syl = createBaseSyllabus();
    const todos = [
      { id: "a", text: "Optics Lec 2", completed: false, xpReward: 100, type: "Lecture", subject: "Physics", chapter: "Optics", lectureNumber: 2 },
      { id: "b", text: "Probability Lec 4", completed: false, xpReward: 100, type: "Lecture", subject: "Mathematics", chapter: "Probability", lectureNumber: 4 },
    ];
    const r1 = processCanonicalTaskToggle(todos, syl, "a");
    const r2 = processCanonicalTaskToggle(r1.updatedTodos, r1.updatedSyllabus, "b");
    expect(r2.xpToGrant + r1.xpToGrant).toBe(200);
    expect(r2.updatedSyllabus.Physics[3].lastLectureNumber).toBe(2);
    expect(r2.updatedSyllabus.Mathematics[2].lastLectureNumber).toBe(4);
  });

  it("S090: predictNextLecture returns max(scheduled, completed, syllabus) + 1", () => {
    const todos = [{ id: "1", subject: "Physics", chapter: "Optics", type: "Lecture", completed: false, isDeleted: false, lectureNumber: 5 }];
    const history = [{ completedTasks: [{ subject: "Physics", chapter: "Optics", type: "Theory", lectureNumber: 7 }] }];
    const syl = createBaseSyllabus();
    syl.Physics[3].lastLectureNumber = 4;
    expect(predictNextLecture("Physics", "Optics", todos, history, syl)).toBe("8");
  });

  it("S091: predictNextLecture ignores soft-deleted scheduled lectures", () => {
    const todos = [{ id: "1", subject: "Physics", chapter: "Optics", type: "Lecture", completed: false, isDeleted: true, lectureNumber: 99 }];
    expect(predictNextLecture("Physics", "Optics", todos, [], createBaseSyllabus())).toBe("1");
  });

  // --- Logical Day, 3AM/4AM Rollover & DST Boundaries ---
  it("S092: Student studying at 02:59 AM local (3AM rollover) stays on previous logical day", () => {
    vi.setSystemTime(new Date(2026, 11, 23, 2, 59, 0));
    expect(getLocalDateString(getLogicalDate("03:00"))).toBe("2026-12-22");
  });

  it("S093: Student opening app at 03:00 AM local rolls over to new logical day", () => {
    vi.setSystemTime(new Date(2026, 11, 23, 3, 0, 0));
    expect(getLocalDateString(getLogicalDate("03:00"))).toBe("2026-12-23");
  });

  it("S094: Night owl with 04:00 AM rollover stays on Dec 22 at 03:45 AM and rolls over at 04:00 AM", () => {
    vi.setSystemTime(new Date(2026, 11, 23, 3, 45, 0));
    expect(getLocalDateString(getLogicalDate("04:00"))).toBe("2026-12-22");
    vi.setSystemTime(new Date(2026, 11, 23, 4, 0, 0));
    expect(getLocalDateString(getLogicalDate("04:00"))).toBe("2026-12-23");
  });

  it("S095: Year rollover boundary (Dec 31 23:30 -> Jan 1 03:30) produces exact YYYY-MM-DD keys", () => {
    expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addCalendarDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("S096: Leap year boundary (2024-02-28 -> 2024-02-29 -> 2024-03-01) handled cleanly", () => {
    expect(addCalendarDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addCalendarDays("2024-02-29", 1)).toBe("2024-03-01");
    expect(addCalendarDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("S097: getStandardDateKey converts UTC ISO string for 01:00 AM IST to local calendar day", () => {
    // Note: in IST (+05:30), 2026-12-22T19:30:00Z is 2026-12-23 01:00 AM local.
    const iso = new Date(2026, 11, 23, 1, 0, 0).toISOString();
    expect(getStandardDateKey(iso)).toBe("2026-12-23");
  });

  it("S098: isSameLogicalDay handles mixed Date, epoch, and YYYY-MM-DD formats", () => {
    const d = new Date(2026, 11, 23, 15, 30, 0);
    expect(isSameLogicalDay("2026-12-23", d)).toBe(true);
    expect(isSameLogicalDay("2026-12-23", d.getTime())).toBe(true);
    expect(isSameLogicalDay("2026-12-22", d)).toBe(false);
  });

  it("S099: getStandardDateKey gracefully handles null, undefined, empty, and invalid dates", () => {
    expect(getStandardDateKey(null)).toBe("");
    expect(getStandardDateKey(undefined)).toBe("");
    expect(getStandardDateKey("")).toBe("");
    expect(getStandardDateKey(new Date("invalid"))).toBe("");
  });

  it("S100: Overnight task spanning Dec 22 23:00 -> Dec 23 02:00 appears on both days in isCurrentDayTask", () => {
    const overnight = {
      id: "ov1",
      completed: false,
      startTime: "2026-12-22T23:00:00",
      endTime: "2026-12-23T02:00:00",
      dateScheduled: "2026-12-22",
    };
    expect(isCurrentDayTask(overnight, "2026-12-22")).toBe(true);
    expect(isCurrentDayTask(overnight, "2026-12-23")).toBe(true);
    expect(isCurrentDayTask(overnight, "2026-12-24")).toBe(true); // unfinished non-backlog rolls forward
  });

  it("S101: Overdue incomplete backlog task stays excluded from today's active non-backlog plan", () => {
    const bl = { id: "bl1", completed: false, isBacklogTask: true, dateScheduled: "2026-12-10" };
    expect(isCurrentDayTask(bl, "2026-12-23")).toBe(false);
  });

  it("S102: Future scheduled task is strictly excluded from today's task list", () => {
    const future = { id: "f1", completed: false, dateScheduled: "2027-01-15" };
    expect(isCurrentDayTask(future, "2026-12-23")).toBe(false);
  });

  it("S103: filterTodayTasks hides soft-deleted tasks scheduled for today", () => {
    const res = filterTodayTasks([
      { id: "alive", completed: false, dateScheduled: "2026-12-23" },
      { id: "dead", completed: false, isDeleted: true, dateScheduled: "2026-12-23" },
    ], "2026-12-23");
    expect(res.map((t) => t.id)).toEqual(["alive"]);
  });

  it("S104: getTaskScheduledDate extracts timestamp from task_<epoch>_rand IDs respecting rollover", () => {
    const ts = new Date(2026, 11, 23, 1, 30, 0).getTime(); // 01:30 AM -> logical Dec 22
    expect(getTaskScheduledDate({ id: `task_${ts}_abc123` })).toBe("2026-12-22");
  });

  it("S105: Completed undated task from yesterday does not pollute today's completed list", () => {
    const yTs = new Date(2026, 11, 22, 14, 0, 0).getTime();
    expect(isCurrentDayTask({ id: yTs, completed: true }, "2026-12-23")).toBe(false);
  });

  // --- Absence Gap & Per-Day History Reconciliation ---
  it("S106: Returning next day (consecutive streak) produces 0 missed absence days", () => {
    expect(calculateAbsenceGap("2026-12-22", new Date(2026, 11, 23, 12, 0, 0))).toEqual([]);
  });

  it("S107: Returning after skipping 2 days flags the 1 intermediate day prior to yesterday", () => {
    const gap = calculateAbsenceGap("2026-12-20", new Date(2026, 11, 23, 12, 0, 0));
    expect(gap).toEqual(["2026-12-21"]); // Dec 22 handled by rollover modal
  });

  it("S108: Returning after a 1-week break flags all 6 unaccounted days before yesterday", () => {
    const gap = calculateAbsenceGap("2026-12-15", new Date(2026, 11, 23, 12, 0, 0));
    expect(gap).toHaveLength(6);
    expect(gap[0]).toBe("2026-12-16");
    expect(gap[5]).toBe("2026-12-21");
  });

  it("S109: Returning after a 90-day hiatus must NOT silently truncate days 61..88", () => {
    // AppContext.tsx:531 caps safetyCounter < 60!
    const gap = calculateAbsenceGap("2026-09-23", new Date(2026, 11, 23, 12, 0, 0));
    expect(gap.length).toBe(89);
  });

  it("S110: reconcilePerDayHistory archives last active day XP/hours and fills gap days", () => {
    const { updatedHistory, isNewDay } = reconcilePerDayHistory([], "2026-12-20", "2026-12-23", 1200, 5.5);
    expect(isNewDay).toBe(true);
    expect(updatedHistory).toHaveLength(3); // Dec 20 active, Dec 21 & 22 missed
    expect(updatedHistory[0].xpEarned).toBe(1200);
    expect(updatedHistory[0].hoursStudied).toBe(5.5);
    expect(updatedHistory[1].isMissed).toBe(true);
    expect(updatedHistory[2].isMissed).toBe(true);
  });

  it("S111: reconcilePerDayHistory preserves monotonic max when archiving existing date", () => {
    const existing = [{ date: "2026-12-22T00:00:00.000Z", hoursStudied: 6, xpEarned: 2000, completedTasks: [], sleepTime: 7, screenTime: 2 }];
    const { updatedHistory } = reconcilePerDayHistory(existing, "2026-12-22", "2026-12-23", 1000, 3);
    expect(updatedHistory[0].hoursStudied).toBe(6);
    expect(updatedHistory[0].xpEarned).toBe(2000);
  });

  it("S112: reconcilePerDayHistory handles 90-day gap without dropping days 61..89", () => {
    // AppContext.tsx:588 caps safety < 60!
    const { updatedHistory } = reconcilePerDayHistory([], "2026-09-24", "2026-12-23", 500, 2);
    expect(updatedHistory.length).toBe(90);
  });

  it("S113: hasTodayProtocolRecord returns true when rollover flag or yesterday sleep exists", () => {
    const today = new Date(2026, 11, 23, 12, 0, 0);
    expect(hasTodayProtocolRecord([], [], today)).toBe(false);
    expect(
      hasTodayProtocolRecord(
        [{ date: "2026-12-22", hoursStudied: 4, xpEarned: 900, completedTasks: [], sleepTime: 7.5, screenTime: 2 }],
        [],
        today
      )
    ).toBe(true);
    env.localStorage.setItem("levelup:guest:rollover_completed_2026-12-23", "true");
    expect(hasTodayProtocolRecord([], [], today)).toBe(true);
  });

  it("S114: hasTodayProtocolRecord ignores yesterday sleep if sleepTime is 0 (missed/all-nighter)", () => {
    const today = new Date(2026, 11, 23, 12, 0, 0);
    expect(
      hasTodayProtocolRecord(
        [{ date: "2026-12-22", hoursStudied: 0, xpEarned: 0, completedTasks: [], sleepTime: 0, screenTime: 0 }],
        [],
        today
      )
    ).toBe(false);
  });

  it("S115: reconcilePerDayHistory same-day check is a clean no-op", () => {
    const { isNewDay, updatedHistory } = reconcilePerDayHistory([], "2026-12-23", "2026-12-23", 400, 2);
    expect(isNewDay).toBe(false);
    expect(updatedHistory).toEqual([]);
  });
});
