import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getActiveStorageNamespace,
  getActiveBacklogPlanKey,
  getActiveExtendedSettingsKey,
  getActiveAppStartDateKey,
  getActiveTourCompletedKey,
  getRolloverOffsetHours,
  setCachedRolloverTime,
} from "@/lib/utils";
import {
  getScopedStorageKeys,
  migrateLegacyUnscopedDataToNamespace,
  calculate8HourGoalXp,
} from "@/context/AppContext";
import {
  shouldRunOnboarding,
  hasMeaningfulUserData,
  reconcileState,
} from "@/lib/sync/reconciliation";
import {
  isSensitiveStorageKey,
  stripSensitiveStorageKeys,
  validateAndSanitizeBackupPayload,
} from "@/lib/sync/backupSchema";
import {
  computeDaysRemaining,
  buildAchievableGoalCards,
  calculateGoalXpForDailyHours,
  computeRequiredDailyHours,
  findActiveGoalCardId,
} from "@/lib/goalPresets";
import { installBrowserGlobals } from "./testEnv";

describe("Suite 02: Auth, Namespace Isolation, Onboarding & Settings (S041–S075)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;

  beforeEach(() => {
    env = installBrowserGlobals();
    setCachedRolloverTime(null);
  });

  afterEach(() => {
    env.restore();
  });

  // --- Brand-new User & Onboarding ---
  it("S041: Completely blank visitor triggers New User Onboarding", () => {
    expect(shouldRunOnboarding({})).toBe(true);
    expect(hasMeaningfulUserData({})).toBe(false);
  });

  it("S042: Guest with default Player 1, level 1, 0 XP, 0 tasks triggers onboarding", () => {
    expect(
      shouldRunOnboarding({
        playerName: "Player 1",
        xp: 0,
        level: 1,
        todos: [],
        history: [],
        practiceSessions: [],
      })
    ).toBe(true);
  });

  it("S043: Returning student who completed onboarding skips onboarding even with 0 XP", () => {
    expect(shouldRunOnboarding({ onboardingCompleted: true, xp: 0 })).toBe(false);
  });

  it("S044: Returning student with real XP (500) skips onboarding even if flag missing", () => {
    expect(shouldRunOnboarding({ xp: 500, onboardingCompleted: false })).toBe(false);
  });

  it("S045: Returning student with 1 active task or 1 habit skips onboarding", () => {
    expect(shouldRunOnboarding({ todos: [{ id: 1, text: "Read NLM", completed: false }] })).toBe(false);
    expect(shouldRunOnboarding({ habits: [{ id: "h1", name: "Wake 6AM", completedDays: [] }] })).toBe(false);
  });

  it("S046: Returning student whose only task was soft-deleted still shows non-meaningful vs tombstone safety", () => {
    const cloudWithTombstone = {
      xp: 0,
      todos: [{ id: 1, text: "Deleted", completed: false, isDeleted: true, deletedAt: 5000 }],
      lastSyncTimestamp: 5000,
    };
    const laptopWithAlive = {
      xp: 0,
      todos: [{ id: 1, text: "Deleted", completed: false }],
      lastSyncTimestamp: 1000,
    };
    const { mergedState } = reconcileState(laptopWithAlive, cloudWithTombstone);
    // Deleted task must NOT be resurrected!
    expect(mergedState.todos.find((t: any) => t.id === 1)?.isDeleted).toBe(true);
  });

  it("S047: Onboarding supports all 4 student classes (10th, 11th, 12th, Dropper) case-insensitively in backup", () => {
    for (const [raw, expected] of [
      ["10th", "10th"],
      ["11th", "11th"],
      ["12th", "12th"],
      ["dropper", "Dropper"],
    ] as const) {
      const res = validateAndSanitizeBackupPayload({ playerName: "Aarav", studentClass: raw });
      expect(res.valid && "data" in res && res.data.studentClass).toBe(expected);
    }
  });

  it("S048: Onboarding supports both JEE and NEET targetExam enums", () => {
    const jee = validateAndSanitizeBackupPayload({ playerName: "Aarav", targetExam: "JEE" });
    const neet = validateAndSanitizeBackupPayload({ playerName: "Priya", targetExam: "NEET" });
    expect(jee.valid && "data" in jee && jee.data.targetExam).toBe("JEE");
    expect(neet.valid && "data" in neet && neet.data.targetExam).toBe("NEET");
  });

  it("S049: NEET student's Biology syllabus chapters are recognized as meaningful user data", () => {
    const neetState = {
      playerName: "Player 1",
      xp: 0,
      targetExam: "NEET",
      syllabus: {
        Physics: [],
        Chemistry: [],
        Mathematics: [],
        Biology: [{ name: "Cell Biology", mastery: 80, status: "green", pyq: 50, accuracy: 90, lectures: 8, backlog: 0, tier: "S", confidence: "Strong" }],
      },
    };
    expect(hasMeaningfulUserData(neetState)).toBe(true);
  });

  it("S050: NEET student's Biology chapter mastery survives cross-device syllabus merge", () => {
    const local = {
      lastSyncTimestamp: 2000,
      syllabus: {
        Physics: [], Chemistry: [], Mathematics: [],
        Biology: [{ name: "Genetics", tier: "S", accuracy: 85, pyq: 40, confidence: "Strong", status: "green", lectures: 10, backlog: 0, mastery: 88 }],
      },
    };
    const cloud = {
      lastSyncTimestamp: 1000,
      syllabus: { Physics: [], Chemistry: [], Mathematics: [], Biology: [] },
    };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.syllabus.Biology?.length).toBe(1);
  });

  // --- Namespace & Multi-Account Isolation ---
  it("S051: CRITICAL: Signed-in user UID namespace in utils.ts must match AppContext levelup_active_uid", () => {
    // AppContext.tsx:636 sets "levelup_active_uid"; utils.ts:343 reads "levelup_active_namespace"!
    env.localStorage.setItem("levelup_active_uid", "studentA_uid_123");
    expect(getActiveStorageNamespace()).toBe("studentA_uid_123");
  });

  it("S052: CRITICAL: getActiveExtendedSettingsKey isolates Student A settings from Guest", () => {
    env.localStorage.setItem("levelup_active_uid", "studentA_uid_123");
    expect(getActiveExtendedSettingsKey()).toBe("app_settings_extended_studentA_uid_123");
  });

  it("S053: CRITICAL: getActiveBacklogPlanKey isolates Student A roadmap from Guest", () => {
    env.localStorage.setItem("levelup_active_uid", "studentA_uid_123");
    expect(getActiveBacklogPlanKey()).toBe("jee_tracker_backlog_plan_studentA_uid_123");
  });

  it("S054: CRITICAL: getActiveAppStartDateKey isolates Student A start date from Guest", () => {
    env.localStorage.setItem("levelup_active_uid", "studentA_uid_123");
    expect(getActiveAppStartDateKey()).toBe("levelup_app_start_date_studentA_uid_123");
  });

  it("S055: CRITICAL: getActiveTourCompletedKey without explicit uid matches active uid", () => {
    env.localStorage.setItem("levelup_active_uid", "studentA_uid_123");
    expect(getActiveTourCompletedKey()).toBe("app_tour_completed_studentA_uid_123");
  });

  it("S056: getScopedStorageKeys rejects malformed/traversal UIDs and falls back to guest", () => {
    expect(getScopedStorageKeys("../evil").namespace).toBe("guest");
    expect(getScopedStorageKeys("ab").namespace).toBe("guest");
    expect(getScopedStorageKeys(null).namespace).toBe("guest");
    expect(getScopedStorageKeys("valid_user-123").namespace).toBe("valid_user-123");
  });

  it("S057: Legacy unscoped migration claims once for Student A and never leaks to Student B", () => {
    env.localStorage.setItem("jee_tracker_state", JSON.stringify({ xp: 12345, playerName: "StudentA" }));
    const migratedA = migrateLegacyUnscopedDataToNamespace("user_alice_111");
    expect(migratedA).toBe(true);
    expect(env.localStorage.getItem("jee_tracker_state_user_alice_111")).toContain("12345");
    expect(env.localStorage.getItem("jee_tracker_state")).toBeNull();

    const migratedB = migrateLegacyUnscopedDataToNamespace("user_bob_222");
    expect(migratedB).toBe(false);
    expect(env.localStorage.getItem("jee_tracker_state_user_bob_222")).toBeNull();
  });

  it("S058: Legacy migration does not overwrite Student A's existing non-empty scoped vault", () => {
    env.localStorage.setItem("jee_tracker_state_user_alice_111", JSON.stringify({ xp: 99999, playerName: "RealAlice" }));
    env.localStorage.setItem("jee_tracker_state", JSON.stringify({ xp: 100, playerName: "OldLegacy" }));
    expect(migrateLegacyUnscopedDataToNamespace("user_alice_111")).toBe(false);
    expect(env.localStorage.getItem("jee_tracker_state_user_alice_111")).toContain("99999");
  });

  // --- Goal Presets & Exam Date Calibration ---
  it("S059: computeDaysRemaining gives 300 days when unset or invalid", () => {
    expect(computeDaysRemaining(null)).toBe(300);
    expect(computeDaysRemaining("")).toBe(300);
    expect(computeDaysRemaining("not-a-date")).toBe(300);
  });

  it("S060: computeDaysRemaining clamps elapsed past exam date to 1 day", () => {
    const now = new Date(2026, 11, 23, 12, 0, 0).getTime();
    expect(computeDaysRemaining("2020-01-01", now)).toBe(1);
    expect(computeDaysRemaining("2026-12-22", now)).toBe(1);
  });

  it("S061: All 7 achievable goal cards strictly enforce 16h/day ceiling leaving 8h sleep", () => {
    const now = new Date(2026, 11, 23, 10, 0, 0).getTime();
    const { cards, daysRemaining } = buildAchievableGoalCards("2027-01-31", 5000, now);
    expect(cards).toHaveLength(7);
    expect(Math.max(...cards.map((c) => c.hoursPerDay))).toBe(16);
    for (const c of cards) {
      expect(computeRequiredDailyHours(c.goalXp, 5000, daysRemaining)).toBe(c.hoursPerDay);
    }
  });

  it("S062: GoalPaceSelector custom hours clamped to [1, 16] even for 0.1h or 24h", () => {
    expect(calculateGoalXpForDailyHours(0.1, 100, 0)).toBe(30000);
    expect(calculateGoalXpForDailyHours(24, 100, 0)).toBe(480000);
    expect(calculateGoalXpForDailyHours(NaN, 100, 0)).toBe(240000);
  });

  it("S063: Legacy 1,000,000 XP goal with 30 days left flags null (impossible >16h/day)", () => {
    const now = new Date(2026, 11, 23, 10, 0, 0).getTime();
    const { cards, daysRemaining } = buildAchievableGoalCards("2027-01-22", 0, now);
    expect(findActiveGoalCardId(cards, 1_000_000, 0, daysRemaining)).toBeNull();
  });

  it("S064: calculate8HourGoalXp uses same local end-of-day calculation for YYYY-MM-DD as computeDaysRemaining", () => {
    const target = "2027-04-01";
    const expectedDays = computeDaysRemaining(target);
    const calc = calculate8HourGoalXp(target, 10_000);
    expect(calc.daysRemaining).toBe(expectedDays);
    expect(calc.goalXp).toBe(expectedDays * 8 * 300 + 10_000);
  });

  // --- Settings & Rollover Time ---
  it("S065: getRolloverOffsetHours defaults to 3 when unset and honors setCachedRolloverTime", () => {
    expect(getRolloverOffsetHours()).toBe(3);
    setCachedRolloverTime("05:00");
    expect(getRolloverOffsetHours()).toBe(5);
  });

  it("S066: getRolloverOffsetHours preserves fractional minutes (e.g. 05:30 -> 5.5h)", () => {
    // utils.ts:174 parses only integer hours and silently drops :30!
    expect(getRolloverOffsetHours("05:30")).toBeCloseTo(5.5, 2);
  });

  it("S067: getRolloverOffsetHours caps rollover safely at 12 and floors at 0", () => {
    expect(getRolloverOffsetHours("22:00")).toBe(12);
    expect(getRolloverOffsetHours("00:00")).toBe(0);
    expect(getRolloverOffsetHours(-5)).toBe(0);
  });

  // --- Backup Schema & Security Hygiene ---
  it("S068: Backup import rejects prototype pollution payloads (__proto__)", () => {
    const payload = JSON.parse('{"__proto__":{"polluted":true},"playerName":"Hacker","xp":100}');
    const res = validateAndSanitizeBackupPayload(payload);
    expect(res.valid).toBe(false);
    expect(({} as any).polluted).toBeUndefined();
  });

  it("S069: Backup import rejects constructor/prototype keys in nested objects", () => {
    const payload = JSON.parse('{"playerName":"Test","syllabus":{"constructor":{"evil":1}}}');
    const res = validateAndSanitizeBackupPayload(payload);
    expect(res.valid).toBe(false);
  });

  it("S070: isSensitiveStorageKey blocks Gemini key, OAuth tokens, and AI chat threads", () => {
    expect(isSensitiveStorageKey("levelup_gemini_api_key")).toBe(true);
    expect(isSensitiveStorageKey("levelup_ai_mentor_config_v1")).toBe(true);
    expect(isSensitiveStorageKey("levelup_ai_chat_threads_v1")).toBe(true);
    expect(isSensitiveStorageKey("levelup_ai_daily_briefing_v1")).toBe(true);
    expect(isSensitiveStorageKey("google_access_token")).toBe(true);
    expect(isSensitiveStorageKey("levelup_active_uid")).toBe(true);
  });

  it("S071: isSensitiveStorageKey MUST also block levelup_active_namespace and *_id_token / legacy owner keys", () => {
    expect(isSensitiveStorageKey("levelup_active_namespace")).toBe(true);
    expect(isSensitiveStorageKey("levelup_legacy_migrated_uid")).toBe(true);
    expect(isSensitiveStorageKey("google_id_token")).toBe(true);
    expect(isSensitiveStorageKey("firebase_id_token")).toBe(true);
  });

  it("S072: stripSensitiveStorageKeys strips credentials and preserves safe settings", () => {
    const cleaned = stripSensitiveStorageKeys({
      theme: "dark",
      levelup_gemini_api_key: "AIzaSecretKey123456789012345",
      my_custom_note: "revise electrostatics",
    });
    expect(cleaned.theme).toBe("dark");
    expect(cleaned.my_custom_note).toBe("revise electrostatics");
    expect(cleaned.levelup_gemini_api_key).toBeUndefined();
  });

  it("S073: Backup rejects todos with NaN/Infinity/empty IDs to prevent merge collisions", () => {
    const res = validateAndSanitizeBackupPayload({
      playerName: "Test",
      todos: [
        { id: NaN, text: "Task A", completed: false, xpReward: 50, type: "Practice" },
        { id: Infinity, text: "Task B", completed: false, xpReward: 50, type: "Practice" },
        { id: "", text: "Task C", completed: false, xpReward: 50, type: "Practice" },
      ],
    });
    expect(res.valid).toBe(true);
    if (res.valid && "data" in res) {
      expect(res.data.todos || []).toHaveLength(0);
    }
  });

  it("S074: Backup clamps dailyGoalHours to [1, 16] and drops invalid enums", () => {
    const res = validateAndSanitizeBackupPayload({
      playerName: "Aarav",
      dailyGoalHours: 48,
      studentClass: "PhD",
      targetExam: "GATE",
      goalMode: "yolo",
    });
    expect(res.valid).toBe(true);
    if (res.valid && "data" in res) {
      expect(res.data.dailyGoalHours).toBe(16);
      expect(res.data.studentClass).toBeNull();
      expect(res.data.targetExam).toBeNull();
      expect(res.data.goalMode).toBe("preset");
    }
  });

  it("S075: Backup accepts legacy non-string history dates (numeric epoch) without dropping entries", () => {
    const res = validateAndSanitizeBackupPayload({
      playerName: "Aarav",
      history: [{ date: Date.UTC(2026, 11, 10), hoursStudied: 5, xpEarned: 1500, completedTasks: [], sleepTime: 7, screenTime: 2 }],
    });
    expect(res.valid).toBe(true);
    if (res.valid && "data" in res) {
      expect((res.data.history || []).length).toBe(1);
    }
  });
});
