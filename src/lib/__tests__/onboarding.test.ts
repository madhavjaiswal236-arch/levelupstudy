import { describe, expect, it } from "vitest";
import { reconcileState, shouldRunOnboarding } from "../sync/reconciliation";
import { validateAndSanitizeBackupPayload } from "../sync/backupSchema";
import { calculateGoalXpForDailyHours, computeDaysRemaining } from "../goalPresets";
import { getActiveTourCompletedKey } from "../utils";

describe("onboarding & schema reconciliation", () => {
  it("runs onboarding only for genuinely blank new accounts", () => {
    expect(shouldRunOnboarding({})).toBe(true);
    expect(shouldRunOnboarding({ playerName: "Player 1", xp: 0, level: 1 })).toBe(true);
    expect(shouldRunOnboarding({ onboardingCompleted: true })).toBe(false);
    expect(shouldRunOnboarding({ hasSeenRules: true, isClass11SetupDone: true })).toBe(false);
    expect(shouldRunOnboarding({ xp: 250 })).toBe(false);
    expect(shouldRunOnboarding({ playerName: "Aarav" })).toBe(false);
  });

  it("reconciles hasSeenRules and onboarding profile fields safely", () => {
    const { mergedState } = reconcileState(
      {
        playerName: "Aarav",
        studentClass: "11th",
        targetExam: "JEE",
        dailyGoalHours: 8.5,
        goalMode: "custom",
        onboardingCompleted: true,
        onboardingCompletedAt: 2000,
        hasSeenRules: true,
        lastSyncTimestamp: 5000,
      },
      {
        playerName: "Player 1",
        studentClass: "10th",
        targetExam: "NEET",
        dailyGoalHours: 6,
        goalMode: "preset",
        onboardingCompleted: false,
        onboardingCompletedAt: 3000,
        hasSeenRules: false,
        lastSyncTimestamp: 4000,
      }
    );

    expect(mergedState.hasSeenRules).toBe(true);
    expect(mergedState.onboardingCompleted).toBe(true);
    expect(mergedState.onboardingCompletedAt).toBe(2000);
    expect(mergedState.studentClass).toBe("11th");
    expect(mergedState.targetExam).toBe("JEE");
    expect(mergedState.dailyGoalHours).toBe(8.5);
    expect(mergedState.goalMode).toBe("custom");
  });

  it("clamps dailyGoalHours in reconcileState and backupSchema", () => {
    const { mergedState } = reconcileState(
      { dailyGoalHours: 24, lastSyncTimestamp: 2000 },
      { dailyGoalHours: 6, lastSyncTimestamp: 1000 }
    );
    expect(mergedState.dailyGoalHours).toBe(16);

    const backupRes = validateAndSanitizeBackupPayload({
      playerName: "Aarav",
      xp: 0,
      studentClass: "dropper",
      targetExam: "NEET",
      dailyGoalHours: 0.5,
      goalMode: "custom",
      onboardingCompleted: true,
      onboardingCompletedAt: 1700000000000,
      hasSeenRules: true,
    });
    expect(backupRes.valid).toBe(true);
    if (backupRes.valid && "data" in backupRes) {
      expect(backupRes.data.studentClass).toBe("Dropper");
      expect(backupRes.data.targetExam).toBe("NEET");
      expect(backupRes.data.dailyGoalHours).toBe(1);
      expect(backupRes.data.goalMode).toBe("custom");
      expect(backupRes.data.onboardingCompleted).toBe(true);
      expect(backupRes.data.hasSeenRules).toBe(true);
    }
  });

  it("rejects invalid class/exam enums in backup payload sanitization", () => {
    const backupRes = validateAndSanitizeBackupPayload({
      playerName: "Aarav",
      studentClass: "InvalidClass",
      targetExam: "UPSCS",
      goalMode: "weird",
    });
    expect(backupRes.valid).toBe(true);
    if (backupRes.valid && "data" in backupRes) {
      expect(backupRes.data.studentClass).toBeNull();
      expect(backupRes.data.targetExam).toBeNull();
      expect(backupRes.data.goalMode).toBe("preset");
    }
  });

  it("supports decimal daily hours clamped between 1 and 16 and deterministic date math", () => {
    expect(calculateGoalXpForDailyHours(0.2, 100, 0)).toBe(30000);
    expect(calculateGoalXpForDailyHours(20, 100, 0)).toBe(480000);
    expect(calculateGoalXpForDailyHours(7.5, 100, 500)).toBe(225500);
    const refMs = new Date(2026, 0, 1, 12, 0, 0).getTime();
    expect(computeDaysRemaining("2026-01-11", refMs)).toBe(11);
  });

  it("scopes tour completion key by uid or guest namespace", () => {
    expect(getActiveTourCompletedKey("user123")).toBe("app_tour_completed_user123");
    expect(getActiveTourCompletedKey(null)).toContain("app_tour_completed_");
  });
});
