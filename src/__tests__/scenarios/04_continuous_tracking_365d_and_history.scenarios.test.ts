import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { reconcileState, mergeTaskArrays } from "@/lib/sync/reconciliation";
import { runSyncSimulations } from "@/lib/sync/syncTestRunner";
import {
  addCalendarDays,
  getLevelFromXp,
  getXpForLevel,
  getRankInfo,
} from "@/lib/utils";
import { validateAndSanitizeBackupPayload } from "@/lib/sync/backupSchema";
import { installBrowserGlobals, createBaseSyllabus } from "./testEnv";

type LifeMetricEntry = { day: number; sleep: number; screenTime: number; date?: string };
const createDefaultLifeMetrics = (): LifeMetricEntry[] =>
  Array.from({ length: 31 }, (_, i) => ({ day: i + 1, sleep: 0, screenTime: 0 }));
const upsertLifeMetric = (
  metrics: LifeMetricEntry[],
  dateKey: string,
  patch: Partial<Pick<LifeMetricEntry, "sleep" | "screenTime">>,
): LifeMetricEntry[] => {
  const day = Number(dateKey.slice(8, 10)) || 1;
  const match = (m: LifeMetricEntry) => (m.date ? m.date === dateKey : m.day === day);
  if (metrics.some(match)) {
    return metrics.map((m) =>
      match(m)
        ? {
            ...m,
            date: dateKey,
            ...(patch.sleep !== undefined ? { sleep: patch.sleep } : {}),
            ...(patch.screenTime !== undefined ? { screenTime: patch.screenTime } : {}),
          }
        : m,
    );
  }
  const next = [
    ...metrics,
    { day, date: dateKey, sleep: patch.sleep ?? 0, screenTime: patch.screenTime ?? 0 },
  ];
  return next.length > 366 ? next.slice(-366) : next;
};

function simulateFullYearStudent(startDate = "2026-01-01", days = 365) {
  let xp = 0;
  let streak = 0;
  let bestStreak = 0;
  let level = 1;
  let level100Day: number | null = null;
  const history: any[] = [];
  const practiceSessions: any[] = [];
  const todos: any[] = [];
  const lifeMetrics: any[] = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, sleep: 0, screenTime: 0 }));

  for (let d = 0; d < days; d++) {
    const dateStr = addCalendarDays(startDate, d);
    const dayOfMonth = Number(dateStr.slice(8, 10));

    // Real raw student rhythm: illness week days 90..96, burnout dip 180..183, comeback & mock sprint 300..364
    const isIll = d >= 90 && d <= 96;
    const isBurnout = d >= 180 && d <= 183;
    const isSprint = d >= 300;
    const hours = isIll ? 0 : isBurnout ? 2 : isSprint ? 10 : d % 7 === 6 ? 9 : 6.5;
    const sleep = isIll ? 10 : isBurnout ? 4.2 : isSprint ? 6.5 : 7.5;
    const screen = isBurnout ? 6.5 : isSprint ? 1.0 : 2.0;

    if (hours > 0) {
      streak++;
      if (streak > bestStreak) bestStreak = streak;
    } else {
      streak = 0;
    }

    const mult = streak >= 14 ? 1.5 : streak >= 7 ? 1.2 : streak >= 3 ? 1.1 : 1.0;
    const dayXp = Math.round(hours * 300 * mult);
    xp += dayXp;
    level = getLevelFromXp(xp, 800_000);
    if (level === 100 && level100Day === null) level100Day = d + 1;

    const completedTasks = hours > 0
      ? [
          { id: `lec_${d}`, text: `Lecture Day ${d + 1}`, completed: true, xpAwarded: true, xpReward: 150, type: "Lecture", subject: "Physics", chapter: "Laws of Motion", dateScheduled: dateStr },
          { id: `dpp_${d}`, text: `DPP Day ${d + 1}`, completed: true, xpAwarded: true, xpReward: 100, type: "DPP", subject: "Chemistry", chapter: "Equilibrium", dateScheduled: dateStr },
          { id: `rev_${d}`, text: `Revision Day ${d + 1}`, completed: true, xpAwarded: true, xpReward: 80, type: "Revision", subject: "Mathematics", chapter: "Probability", dateScheduled: dateStr },
        ]
      : [];
    todos.push(...completedTasks);

    if (hours > 0) {
      practiceSessions.push({
        id: `ps_${d}`,
        date: `${dateStr}T18:00:00.000Z`,
        subject: ["Physics", "Chemistry", "Mathematics"][d % 3],
        chapter: ["Laws of Motion", "Equilibrium", "Probability"][d % 3],
        attempted: isSprint ? 60 : 30,
        correct: isSprint ? 52 : 22,
        timeSpent: isSprint ? 120 : 75,
        mistakes: ["Conceptual"],
      });
    }

    history.push({
      date: dateStr,
      hoursStudied: hours,
      xpEarned: dayXp,
      completedTasks,
      plannedTasks: completedTasks,
      sleepTime: sleep,
      screenTime: screen,
      isMissed: hours === 0,
      missedReason: isIll ? "Viral fever" : undefined,
    });

    lifeMetrics[dayOfMonth - 1] = { day: dayOfMonth, sleep, screenTime: screen, date: dateStr };
  }

  return {
    playerName: "Persistent Aspirant",
    xp,
    level,
    level100Day,
    streakDays: streak,
    bestStreak,
    totalXpGoal: 800_000,
    history,
    practiceSessions,
    todos,
    lifeMetrics,
    syllabus: createBaseSyllabus(),
    lastSyncTimestamp: Date.now(),
  };
}

describe("Suite 04: Continuous 365-Day Tracking, History Integrity & Multi-Device Sync (S116–S145)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;

  beforeEach(() => {
    env = installBrowserGlobals();
  });

  afterEach(() => {
    env.restore();
  });

  it("S116: Built-in syncTestRunner (11 simulations) passes all baseline checks", () => {
    const res = runSyncSimulations();
    expect(res.passed).toBe(true);
    expect(res.results.every((r) => r.passed)).toBe(true);
  });

  it("S117: Full 365-day student reaches Level 100 mid-year and keeps progressing cleanly through Day 365", () => {
    const year = simulateFullYearStudent("2026-01-01", 365);
    expect(year.history).toHaveLength(365);
    expect(year.level100Day).not.toBeNull();
    expect(year.level100Day!).toBeLessThan(365);
    expect(year.level).toBe(100);
    expect(year.xp).toBeGreaterThan(800_000);
    expect(getRankInfo(year.level).rank).toBe("God Tier");
  });

  it("S118: Full 365-day student JSON state fits inside Firestore 1 MiB single-document limit", () => {
    const year = simulateFullYearStudent("2026-01-01", 365);
    const bytes = new TextEncoder().encode(JSON.stringify(year)).length;
    // Flagged architectural risk: embedded completedTasks + plannedTasks + todos + practiceSessions exceed 1 MiB!
    expect(bytes).toBeLessThan(1_048_576);
  });

  it("S119: Full 365-day student state passes backup schema validation cleanly without data loss", () => {
    const year = simulateFullYearStudent("2026-01-01", 365);
    const res = validateAndSanitizeBackupPayload(year);
    expect(res.valid).toBe(true);
    if (res.valid && "data" in res) {
      expect(res.data.history?.length).toBe(365);
      expect(res.data.todos?.length).toBe(year.todos.length);
      expect(res.data.practiceSessions?.length).toBe(year.practiceSessions.length);
    }
  });

  it("S120: 365-day student illness break resets streak, then sprint rebuilds 1.5x streak (165+ days)", () => {
    const year = simulateFullYearStudent("2026-01-01", 365);
    expect(year.streakDays).toBeGreaterThan(150);
    expect(year.bestStreak).toBeGreaterThanOrEqual(year.streakDays);
    expect(year.history.filter((h) => h.isMissed).length).toBe(7);
  });

  it("S121: 31-slot lifeMetrics ring must NOT lose January sleep when December is logged", () => {
    // Model the date-keyed upsert behavior used in Protocols.tsx across a full year.
    let metrics = createDefaultLifeMetrics();
    for (let d = 0; d < 365; d++) {
      const dateKey = addCalendarDays("2026-01-01", d);
      metrics = upsertLifeMetric(metrics, dateKey, { sleep: 7.5, screenTime: 2 });
    }
    const hasJan = metrics.some((m) => m.date === "2026-01-15" && m.sleep === 7.5);
    const hasDec = metrics.some((m) => m.date === "2026-12-15" && m.sleep === 7.5);
    expect(hasJan).toBe(true);
    expect(hasDec).toBe(true);
    expect(metrics.filter((m) => m.date && m.date.startsWith("2026-01-")).length).toBe(31);
    expect(metrics.filter((m) => m.date && m.date.startsWith("2026-12-")).length).toBe(31);
    // Updating the same date must update in place, not append duplicates
    const updated = upsertLifeMetric(metrics, "2026-01-15", { sleep: 8.5 });
    expect(updated.filter((m) => m.date === "2026-01-15")).toHaveLength(1);
    expect(updated.find((m) => m.date === "2026-01-15")?.sleep).toBe(8.5);
  });

  it("S122: Syncing 365-day student across Phone and Laptop preserves all 365 history days", () => {
    const year = simulateFullYearStudent("2026-01-01", 365);
    const phone = { ...year, history: year.history.slice(0, 360), xp: year.xp - 5000, lastSyncTimestamp: 1000 };
    const laptop = { ...year, history: year.history.slice(10), xp: year.xp, lastSyncTimestamp: 2000 };
    const { mergedState } = reconcileState(phone, laptop);
    expect(mergedState.history.length).toBe(365);
    expect(mergedState.xp).toBe(year.xp);
  });

  it("S123: Multi-device sync — empty-subjects local backlogPlan must NOT wipe cloud roadmap", () => {
    const local = {
      xp: 1000,
      lastSyncTimestamp: 2000,
      backlogPlan: { id: "empty", subjects: [], settings: { startDate: "2026-12-01", deadlineDate: "2026-12-30" } },
    };
    const cloud = {
      xp: 1000,
      lastSyncTimestamp: 1000,
      backlogPlan: {
        id: "real_plan",
        subjects: [{ id: "phy", name: "Physics", color: "#06b6d4", chapters: [{ id: "c1", name: "Optics", subject: "Physics", lecturesRemaining: 5, lectureDurationMinutes: 90, order: 1 }] }],
        settings: { startDate: "2026-12-01", deadlineDate: "2026-12-30" },
      },
    };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.backlogPlan?.subjects?.length).toBe(1);
  });

  it("S124: Multi-device sync — newer cloud totalXpGoal/dailyTarget/scheduleProfile must NOT be reverted by stale laptop", () => {
    const staleLaptop = {
      xp: 5000,
      totalXpGoal: 800_000,
      dailyTarget: 100,
      equippedTitle: "Old Title",
      scheduleProfile: { usualWakeTime: "06:00" },
      lastSyncTimestamp: 1000,
    };
    const newerCloud = {
      xp: 6000,
      totalXpGoal: 1_200_000,
      dailyTarget: 450,
      equippedTitle: "The Grindset",
      scheduleProfile: { usualWakeTime: "07:30" },
      lastSyncTimestamp: 5000,
    };
    const { mergedState } = reconcileState(staleLaptop, newerCloud);
    expect(mergedState.totalXpGoal).toBe(1_200_000);
    expect(mergedState.dailyTarget).toBe(450);
    expect(mergedState.equippedTitle).toBe("The Grindset");
    expect(mergedState.scheduleProfile.usualWakeTime).toBe("07:30");
  });

  it("S125: Multi-device sync — newer lastLocalMutationTime must beat stale lastSyncTimestamp", () => {
    const localOffline = {
      xp: 5000,
      streakDays: 15,
      lastSyncTimestamp: 1000,
      lastLocalMutationTime: 5000,
    };
    const cloud = {
      xp: 5000,
      streakDays: 10,
      lastSyncTimestamp: 2000,
    };
    const { mergedState } = reconcileState(localOffline, cloud);
    expect(mergedState.streakDays).toBe(15);
  });

  it("S126: Multi-device sync — legacy string entries in history.completedTasks must survive merge", () => {
    const local = {
      lastSyncTimestamp: 2000,
      history: [{ date: "2026-12-20", hoursStudied: 3, xpEarned: 500, completedTasks: ["HC Verma Ch 3"], sleepTime: 7, screenTime: 2 }],
    };
    const cloud = {
      lastSyncTimestamp: 1000,
      history: [],
    };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.history[0].completedTasks.length).toBe(1);
  });

  it("S127: Multi-device sync — unchecking a task locally with newer updatedAt must NOT revert to completed", () => {
    const local = [{ id: "t1", text: "Kinematics", completed: false, updatedAt: 5000, uncheckedAt: 5000, xpReward: 100, type: "Lecture" }];
    const cloud = [{ id: "t1", text: "Kinematics", completed: true, updatedAt: 1000, xpReward: 100, type: "Lecture" }];
    const merged = mergeTaskArrays(local, cloud, true);
    expect(merged[0].completed).toBe(false);
  });

  it("S128: Multi-device sync — task deduplication prefers completed copy over incomplete duplicate", () => {
    const local = [{ id: "a", text: "Revise Electrostatics", completed: false, startTime: "2026-12-23T09:00:00", xpReward: 100, type: "Revision" }];
    const cloud = [{ id: "b", text: "Revise Electrostatics", completed: true, startTime: "2026-12-23T09:00:00", calendarEventId: "evt_1", xpReward: 100, type: "Revision" }];
    const merged = mergeTaskArrays(local, cloud, false);
    expect(merged).toHaveLength(1);
    expect(merged[0].completed).toBe(true);
  });

  it("S129: Multi-device sync — reducing syllabus backlog locally (5 -> 1) must NOT revert to cloud's 5", () => {
    const local = {
      lastSyncTimestamp: 5000,
      syllabus: {
        Physics: [{ name: "Laws of Motion", tier: "S", accuracy: 60, pyq: 20, confidence: "Average", status: "yellow", lectures: 8, backlog: 1, mastery: 50 }],
        Chemistry: [],
        Mathematics: [],
      },
    };
    const cloud = {
      lastSyncTimestamp: 1000,
      syllabus: {
        Physics: [{ name: "Laws of Motion", tier: "S", accuracy: 60, pyq: 20, confidence: "Average", status: "yellow", lectures: 8, backlog: 5, mastery: 50 }],
        Chemistry: [],
        Mathematics: [],
      },
    };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.syllabus.Physics[0].backlog).toBe(1);
  });

  it("S130: Multi-device sync — unlogged 0h sleep on laptop must NOT wipe phone's 7.5h sleep", () => {
    const laptop = {
      lastSyncTimestamp: 1000,
      lifeMetrics: [{ day: 23, sleep: 0, screenTime: 0, date: "2026-12-23" }],
    };
    const phone = {
      lastSyncTimestamp: 5000,
      lifeMetrics: [{ day: 23, sleep: 7.5, screenTime: 2.0, date: "2026-12-23" }],
    };
    const { mergedState } = reconcileState(laptop, phone);
    expect(mergedState.lifeMetrics.find((m: any) => m.day === 23)?.sleep).toBe(7.5);
  });

  it("S131: Multi-device sync — deleted habit on phone stays deleted when laptop syncs", () => {
    const phone = { lastSyncTimestamp: 5000, habits: [{ id: "h_old", isDeleted: true, deletedAt: 5000, updatedAt: 5000 }] };
    const laptop = { lastSyncTimestamp: 1000, habits: [{ id: "h_old", name: "Old Habit", completedDays: [1, 2] }] };
    const { mergedState } = reconcileState(phone, laptop);
    expect(mergedState.habits).toMatchObject([{ id: "h_old", isDeleted: true }]);
  });

  it("S132: Multi-device sync — deleted monthly goal on phone stays deleted when laptop syncs", () => {
    const phone = { lastSyncTimestamp: 5000, monthlyGoals: [{ id: "g1", isDeleted: true, deletedAt: 5000, updatedAt: 5000 }] };
    const laptop = { lastSyncTimestamp: 1000, monthlyGoals: [{ id: "g1", text: "Old Goal", completed: false }] };
    const { mergedState } = reconcileState(phone, laptop);
    expect(mergedState.monthlyGoals).toMatchObject([{ id: "g1", isDeleted: true }]);
  });

  it("S133: Multi-device sync — deleted practice session on phone stays deleted", () => {
    const phone = { lastSyncTimestamp: 5000, practiceSessions: [{ id: "ps1", isDeleted: true, deletedAt: 5000, updatedAt: 5000 }] };
    const laptop = { lastSyncTimestamp: 1000, practiceSessions: [{ id: "ps1", date: "2026-12-22", subject: "Physics", chapter: "Optics", attempted: 10, correct: 8, timeSpent: 20, mistakes: [] }] };
    const { mergedState } = reconcileState(phone, laptop);
    expect(mergedState.practiceSessions).toMatchObject([{ id: "ps1", isDeleted: true }]);
  });

  it("S134: Multi-device sync — unchecking a monthly goal locally stays unchecked on newer sync", () => {
    const local = { lastSyncTimestamp: 5000, monthlyGoals: [{ id: "g1", text: "Finish Optics", updatedAt: 5000, completed: false }] };
    const cloud = { lastSyncTimestamp: 1000, monthlyGoals: [{ id: "g1", text: "Finish Optics", updatedAt: 1000, completed: true }] };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.monthlyGoals[0].completed).toBe(false);
  });

  it("S135: Multi-device sync — tombstone blocks resurrection even after offline reconnect", () => {
    const local = { lastSyncTimestamp: 5000, todos: [{ id: "t_del", text: "Drop me", isDeleted: true, deletedAt: 4000, completed: false, xpReward: 50, type: "Practice" }] };
    const cloud = { lastSyncTimestamp: 2000, todos: [{ id: "t_del", text: "Drop me", completed: false, xpReward: 50, type: "Practice" }] };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.todos.find((t: any) => t.id === "t_del")?.isDeleted).toBe(true);
  });

  it("S136: Multi-device sync — tombstone blocks resurrection even when older cloud marked completed", () => {
    const local = { lastSyncTimestamp: 5000, todos: [{ id: "t1", text: "X", isDeleted: true, deletedAt: 5000, completed: false, xpReward: 50, type: "Practice" }] };
    const cloud = { lastSyncTimestamp: 1000, todos: [{ id: "t1", text: "X", completed: true, xpReward: 50, type: "Practice" }] };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.todos.find((t: any) => t.id === "t1")?.isDeleted).toBe(true);
  });

  it("S137: Multi-device sync — renaming playerName back to 'Player 1' persists", () => {
    const local = { lastSyncTimestamp: 5000, playerName: "Player 1", xp: 500 };
    const cloud = { lastSyncTimestamp: 1000, playerName: "OldNick", xp: 500 };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.playerName).toBe("Player 1");
  });

  it("S138: Multi-device sync — numeric task ID 0 is preserved without being dropped as falsy", () => {
    const merged = mergeTaskArrays(
      [{ id: 0, text: "First task ever", completed: false, xpReward: 50, type: "Practice" }],
      [],
      true
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe(0);
  });

  it("S139: Multi-device sync — numeric habit ID 0 is preserved without being dropped as falsy", () => {
    const { mergedState } = reconcileState(
      { lastSyncTimestamp: 2000, habits: [{ id: 0 as any, name: "Read NCERT", completedDays: [1] }] },
      { lastSyncTimestamp: 1000, habits: [] }
    );
    expect(mergedState.habits.length).toBe(1);
  });

  it("S140: Multi-device sync — history keeps maximum hours & XP when two devices study same day", () => {
    const phone = { lastSyncTimestamp: 2000, history: [{ date: "2026-12-22", hoursStudied: 4, xpEarned: 1200, completedTasks: [], sleepTime: 7, screenTime: 2 }] };
    const laptop = { lastSyncTimestamp: 1000, history: [{ date: "2026-12-22", hoursStudied: 6, xpEarned: 1800, completedTasks: [], sleepTime: 0, screenTime: 0 }] };
    const { mergedState } = reconcileState(phone, laptop);
    expect(mergedState.history).toHaveLength(1);
    expect(mergedState.history[0].hoursStudied).toBe(6);
    expect(mergedState.history[0].xpEarned).toBe(1800);
    expect(mergedState.history[0].sleepTime).toBe(7);
  });

  it("S141: Multi-device sync — brand-new device (null local) gets full cloud state cleanly", () => {
    const cloud = { xp: 45_000, level: 24, playerName: "Aarav", streakDays: 18, lastSyncTimestamp: 9999 };
    const { mergedState } = reconcileState(null, cloud);
    expect(mergedState.xp).toBe(45_000);
    expect(mergedState.playerName).toBe("Aarav");
    expect(mergedState.streakDays).toBe(18);
  });

  it("S142: Multi-device sync — empty cloud doc never wipes rich local progress", () => {
    const local = { xp: 120_000, level: 40, playerName: "Aarav", streakDays: 50, lastSyncTimestamp: 5000 };
    const { mergedState, needsCloudUpload } = reconcileState(local, {});
    expect(mergedState.xp).toBe(120_000);
    expect(needsCloudUpload).toBe(true);
  });

  it("S143: Multi-device sync — localStorageDump in reconcileState strips sensitive keys even on local-only branch", () => {
    const local = {
      xp: 5000,
      lastSyncTimestamp: 5000,
      localStorageDump: {
        theme: "dark",
        levelup_gemini_api_key: "AIzaFakeSecret12345678901234",
      },
    };
    const { mergedState } = reconcileState(local, {});
    expect(mergedState.localStorageDump?.levelup_gemini_api_key).toBeUndefined();
  });

  it("S144: Multi-device sync — reconciling identical snapshots produces no unexpected cloud upload churn", () => {
    const snap = {
      playerName: "Aarav",
      xp: 1200,
      level: 5,
      streakDays: 3,
      todos: [{ id: "1", text: "Test", completed: false, xpReward: 50, type: "Practice" }],
      history: [{ date: "2026-12-22", hoursStudied: 2, xpEarned: 600, completedTasks: [], sleepTime: 7, screenTime: 2 }],
      lastSyncTimestamp: 5000,
    };
    const { needsCloudUpload } = reconcileState(snap, snap);
    expect(needsCloudUpload).toBe(false);
  });

  it("S145: Multi-device sync — 500-day continuous history merges quickly (<100ms)", () => {
    const longYear = simulateFullYearStudent("2025-08-01", 500);
    const cloud = { ...longYear, lastSyncTimestamp: longYear.lastSyncTimestamp - 100 };
    const { mergedState } = reconcileState(longYear, cloud);
    const samples = Array.from({ length: 5 }, () => {
      const start = performance.now();
      const result = reconcileState(longYear, cloud);
      const elapsed = performance.now() - start;
      expect(result.mergedState.history.length).toBe(500);
      return elapsed;
    });
    expect(samples.sort((a, b) => a - b)[2]).toBeLessThan(100);
    expect(mergedState.history.length).toBe(500);
  });
});
