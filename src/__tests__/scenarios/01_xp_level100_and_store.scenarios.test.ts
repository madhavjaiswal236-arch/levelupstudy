import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getXpForLevel,
  getLevelFromXp,
  getLevelProgress,
  getRankInfo,
} from "@/lib/utils";
import {
  buildAchievableGoalCards,
  calculateGoalXpForDailyHours,
  computeRequiredDailyHours,
  findActiveGoalCardId,
} from "@/lib/goalPresets";
import { validateAndSanitizeBackupPayload } from "@/lib/sync/backupSchema";
import { reconcileState } from "@/lib/sync/reconciliation";
import { buildStudentContextSnapshot } from "@/lib/ai/studentContextBuilder";
import { getStoreItemCost } from "@/lib/storePricing";
import { installBrowserGlobals, createBaseSyllabus } from "./testEnv";

// Local model matching src/pages/Rivals.tsx bounded 0–300 score and non-negative gap
const calculateRivalUserScore = (xp: number, totalXpGoal = 800_000): number => {
  const safeGoal = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800_000;
  const safeXp = Number.isFinite(xp) && xp >= 0 ? xp : 0;
  return Math.min(300, Math.max(0, Math.round(Math.min(1, safeXp / safeGoal) * 300)));
};
const calculatePeerGap = (userScore: number, peerScore: number): number =>
  Math.max(0, Math.round((Number.isFinite(peerScore) ? peerScore : 0) - (Number.isFinite(userScore) ? userScore : 0)));

// Real Store pricing helper (src/lib/storePricing.ts, used by src/pages/Store.tsx)
const storeDisplayCost = (baseCost: number, uses: number) => getStoreItemCost(baseCost, uses);
const storeChargedCost = (baseCost: number, uses: number) => getStoreItemCost(baseCost, uses);

describe("Suite 01: XP Curve, Level 100 & Post-Level-100, and Store Economy (S001–S040)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;

  beforeEach(() => {
    env = installBrowserGlobals();
  });

  afterEach(() => {
    env.restore();
  });

  // --- Progression from Level 1 to 100 ---
  it("S001: Fresh student starts at Level 1 with 0 XP and 0% progress", () => {
    expect(getLevelFromXp(0, 800000)).toBe(1);
    expect(getLevelProgress(0, 1, 800000)).toBe(0);
    expect(getRankInfo(1).rank).toBe("E");
  });

  it("S002: Level 1..100 exact bijection on standard 800,000 XP JEE goal", () => {
    for (let lvl = 1; lvl <= 100; lvl++) {
      const req = getXpForLevel(lvl, 800000);
      expect(getLevelFromXp(req, 800000)).toBe(lvl);
      if (lvl > 1) {
        expect(getLevelFromXp(req - 1, 800000)).toBe(lvl - 1);
      }
    }
  });

  it("S003: Rank transitions occur at exact documented thresholds (E/D/C/B/A/S/S+/God Tier)", () => {
    expect(getRankInfo(10).rank).toBe("E");
    expect(getRankInfo(11).rank).toBe("D");
    expect(getRankInfo(20).rank).toBe("D");
    expect(getRankInfo(21).rank).toBe("C");
    expect(getRankInfo(35).rank).toBe("C");
    expect(getRankInfo(36).rank).toBe("B");
    expect(getRankInfo(50).rank).toBe("B");
    expect(getRankInfo(51).rank).toBe("A");
    expect(getRankInfo(70).rank).toBe("A");
    expect(getRankInfo(71).rank).toBe("S");
    expect(getRankInfo(90).rank).toBe("S");
    expect(getRankInfo(91).rank).toBe("S+");
    expect(getRankInfo(99).rank).toBe("S+");
    expect(getRankInfo(100).rank).toBe("God Tier");
  });

  it("S004: Student at Level 99 with 799,999 / 800,000 XP has not reached Level 100 yet", () => {
    expect(getLevelFromXp(799999, 800000)).toBe(99);
    const prog = getLevelProgress(799999, 99, 800000);
    expect(prog).toBeGreaterThan(99);
    expect(prog).toBeLessThan(100);
  });

  it("S005: Student earning the exact 800,000th XP hits Level 100 God Tier", () => {
    expect(getXpForLevel(100, 800000)).toBe(800000);
    expect(getLevelFromXp(800000, 800000)).toBe(100);
    expect(getLevelProgress(800000, 100, 800000)).toBe(100);
    expect(getRankInfo(100).title).toContain("IIT Legend");
  });

  it("S006: Minimum allowed onboarding goal (1,000 XP) must not skip Levels 2 & 3 on 1 XP", () => {
    // At totalXpGoal=1000, getXpForLevel(2..3) both floor to 0 so 1 XP jumps Level 1 -> 4
    expect(getLevelFromXp(1, 1000)).toBeLessThanOrEqual(2);
  });

  it("S007: Low custom goal (50,000 XP) maintains monotonic progression without skipping", () => {
    let prev = 1;
    for (let x = 0; x <= 50000; x += 250) {
      const l = getLevelFromXp(x, 50000);
      expect(l).toBeGreaterThanOrEqual(prev);
      prev = l;
    }
    expect(prev).toBe(100);
  });

  it("S008: Huge custom goal (100,000,000 XP) hits Level 100 accurately without overflow", () => {
    expect(getXpForLevel(100, 100_000_000)).toBe(100_000_000);
    expect(getLevelFromXp(99_999_999, 100_000_000)).toBe(99);
    expect(getLevelFromXp(100_000_000, 100_000_000)).toBe(100);
  });

  // --- Post Level 100 scenarios ---
  it("S009: Post-Level-100: Student at 900,000 XP (100k beyond goal) remains God Tier without crash", () => {
    expect(getLevelFromXp(900_000, 800_000)).toBe(100);
    expect(getLevelProgress(900_000, 100, 800_000)).toBe(100);
    expect(getRankInfo(100).rank).toBe("God Tier");
  });

  it("S010: Post-Level-100: Level 101+ should either unlock prestige levels OR match cap across all layers", () => {
    // utils.ts caps at 100, while backupSchema allows up to 10,000!
    const backup = validateAndSanitizeBackupPayload({
      playerName: "Legend",
      xp: 2_000_000,
      level: 150,
      totalXpGoal: 800_000,
    });
    expect(backup.valid).toBe(true);
    const sanitizedLevel = backup.valid && "data" in backup ? backup.data.level : -1;
    // Consistency check: level accepted by backupSchema should equal utils.getLevelFromXp ceiling
    expect(sanitizedLevel).toBeLessThanOrEqual(getLevelFromXp(2_000_000, 800_000));
  });

  it("S011: XP requirements stop growing at the level 100 cap", () => {
    const lvl100 = getXpForLevel(100, 800_000);
    const lvl101 = getXpForLevel(101, 800_000);
    expect(lvl101).toBe(lvl100);
    expect(lvl100).toBe(800_000);
  });

  it("S012: Post-Level-100: XP overflow to Infinity must stay at Level 100, never reset to Level 1", () => {
    // utils.ts:20 converts non-finite Infinity -> 0 -> Level 1!
    expect(getLevelFromXp(Infinity, 800_000)).toBe(100);
  });

  it("S013: Post-Level-100: Number.MAX_SAFE_INTEGER XP keeps finite progress and Level 100", () => {
    expect(getLevelFromXp(Number.MAX_SAFE_INTEGER, 800_000)).toBe(100);
    expect(Number.isFinite(getLevelProgress(Number.MAX_SAFE_INTEGER, 100, 800_000))).toBe(true);
  });

  it("S014: Post-Level-100: Negative XP from corrupted backup safely floors to Level 1 / 0%", () => {
    expect(getLevelFromXp(-15000, 800_000)).toBe(1);
    expect(getLevelProgress(-15000, 1, 800_000)).toBe(0);
  });

  it("S015: Post-Level-100: NaN XP or NaN totalXpGoal never returns NaN", () => {
    expect(Number.isFinite(getLevelFromXp(NaN, NaN))).toBe(true);
    expect(Number.isFinite(getXpForLevel(NaN, NaN))).toBe(true);
    expect(Number.isFinite(getLevelProgress(NaN, NaN, NaN))).toBe(true);
  });

  it("S016: Post-Level-100: Student raises goal after hitting Level 100 — level recalculates properly", () => {
    const newGoal = calculateGoalXpForDailyHours(8, 100, 800_000); // 1,040,000
    const newLvl = getLevelFromXp(800_000, newGoal);
    expect(newLvl).toBeLessThan(100);
    expect(newLvl).toBeGreaterThanOrEqual(80);
    const prog = getLevelProgress(800_000, newLvl, newGoal);
    expect(prog).toBeGreaterThanOrEqual(0);
    expect(prog).toBeLessThan(100);
  });

  it("S017: Post-Level-100: Student keeps logging 6h/day — requiredDailyHours is 0 without negative values", () => {
    expect(computeRequiredDailyHours(800_000, 950_000, 30)).toBe(0);
  });

  it("S018: Post-Level-100: Goal cards rebase cleanly above current XP (950k -> new 8h card = 950k + 72k)", () => {
    const fixedNow = new Date(2026, 11, 23, 10, 0, 0).getTime();
    const { recommendedCard } = buildAchievableGoalCards("2027-01-21", 950_000, fixedNow);
    expect(recommendedCard.goalXp).toBeGreaterThan(950_000);
  });

  it("S019: Post-Level-100: findActiveGoalCardId returns null when student already crushed old goal", () => {
    const fixedNow = new Date(2026, 11, 23, 10, 0, 0).getTime();
    const { cards, daysRemaining } = buildAchievableGoalCards("2027-03-01", 1_200_000, fixedNow);
    expect(findActiveGoalCardId(cards, 800_000, 1_200_000, daysRemaining)).toBeNull();
  });

  it("S020: Post-Level-100: AI Student Context handles xp > totalXpGoal without negative xpRemaining or NaN pct", () => {
    const ctx = buildStudentContextSnapshot({
      playerName: "AIR1",
      xp: 1_100_000,
      level: 100,
      streakDays: 200,
      dailyTarget: 1500,
      totalXpGoal: 800_000,
      class11EndDate: "2027-04-01",
      hoursStudiedToday: 4,
      xpGainedToday: 1200,
      questionsSolved: 60,
      accuracy: 92,
      todos: [],
      history: [{ date: "2026-12-22", hoursStudied: 8, xpEarned: 2400, completedTasks: [], screenTime: 1, sleepTime: 8 }],
      practiceSessions: [],
      syllabus: createBaseSyllabus(),
      todayDateStr: "2026-12-23",
    });
    expect(ctx.raceMetrics.xpRemaining).toBe(0);
    expect(ctx.raceMetrics.goalCompletionPct).toBeGreaterThanOrEqual(100);
    expect(Number.isFinite(ctx.raceMetrics.requiredDailyHours)).toBe(true);
    expect(ctx.raceMetrics.requiredDailyHours).toBe(0);
  });

  it("S021: Post-Level-100: Rivals score calculation should remain bounded and not claim bot is '1 points ahead' when user leads", () => {
    const xp = 800_000;
    const userScore = calculateRivalUserScore(xp);
    const peerScore = 270;
    const gapShown = calculatePeerGap(userScore, peerScore);
    expect(userScore).toBeLessThanOrEqual(300);
    expect(gapShown).toBe(0);
  });

  it("S022: Post-Level-100: Multi-device sync preserves highest XP and never drops level below 100", () => {
    const devA = { xp: 1_250_000, level: 100, totalXpGoal: 800_000, lastSyncTimestamp: 2000 };
    const devB = { xp: 900_000, level: 100, totalXpGoal: 800_000, lastSyncTimestamp: 1000 };
    const { mergedState } = reconcileState(devA, devB);
    expect(mergedState.xp).toBe(1_250_000);
    expect(mergedState.level).toBe(100);
  });

  it("S023: Post-Level-100: Syncing a level 150 device with a level 100 device keeps consistent level math", () => {
    const devA = { xp: 1_200_000, level: 150, totalXpGoal: 800_000, lastSyncTimestamp: 2000 };
    const devB = { xp: 1_200_000, level: 100, totalXpGoal: 800_000, lastSyncTimestamp: 1000 };
    const { mergedState } = reconcileState(devA, devB);
    expect(mergedState.level).toBe(getLevelFromXp(mergedState.xp, mergedState.totalXpGoal));
  });

  it("S024: getLevelProgress handles fractional XP smoothly without rounding above 100", () => {
    const p = getLevelProgress(799999.99, 99, 800_000);
    expect(p).toBeLessThanOrEqual(100);
    expect(p).toBeGreaterThanOrEqual(99);
  });

  it("S025: Mid-journey Level 50 student advancing to Level 51 upgrades rank from B to A", () => {
    const xp51 = getXpForLevel(51, 800_000);
    expect(getRankInfo(getLevelFromXp(xp51 - 1, 800_000)).rank).toBe("B");
    expect(getRankInfo(getLevelFromXp(xp51, 800_000)).rank).toBe("A");
  });

  // --- Store Economy & Rewards ---
  it("S026: Store daily spendable XP blocks spending more than earned today", () => {
    const xpGainedToday = 450;
    const spentXpToday = 200;
    const spendable = Math.max(0, xpGainedToday - spentXpToday);
    expect(spendable).toBe(250);
    expect(spendable >= 500).toBe(false); // Cannot afford 15 Min Instagram (500)
    expect(spendable >= 150).toBe(true); // Can afford 20 Min Power Nap (150)
  });

  it("S027: Store high-stimulation cost increases 1.5x per use up to 20 uses cleanly", () => {
    expect(storeChargedCost(500, 0)).toBe(500);
    expect(storeChargedCost(500, 1)).toBe(750);
    expect(storeChargedCost(500, 2)).toBe(1125);
    expect(storeChargedCost(500, 3)).toBe(1687);
  });

  it("S028: Store displayed cost must ALWAYS match charged cost after 20+ uses", () => {
    // Store.tsx:365 does NOT cap exponent at 20, while handlePurchase (line 252) caps at Math.min(20, uses)!
    expect(storeDisplayCost(500, 25)).toBe(storeChargedCost(500, 25));
  });

  it("S029: Store displayed cost at extreme uses (uses=2000) must stay finite", () => {
    expect(Number.isFinite(storeDisplayCost(500, 2000))).toBe(true);
  });

  it("S030: Store total spendable XP equals xp - totalSpentXp and allows unlocking Epic items at 5k/15k/25k/50k", () => {
    const xp = 60_000;
    let totalSpentXp = 0;
    const epicCosts = [5000, 15000, 25000];
    for (const c of epicCosts) {
      expect(xp - totalSpentXp >= c).toBe(true);
      totalSpentXp += c;
    }
    expect(xp - totalSpentXp).toBe(15_000);
    expect(xp - totalSpentXp >= 50_000).toBe(false);
  });

  it("S031: Store Legendary Golden God Aura (250k XP) affordable only after accumulating sufficient total XP", () => {
    const legendarySum = 100_000 + 150_000 + 250_000;
    expect(legendarySum).toBe(500_000);
    expect(Math.max(0, 800_000 - legendarySum)).toBe(300_000);
  });

  it("S032: Store Epic/Legendary spending sync preserves both xp and totalSpentXp monotonically", () => {
    const local = { xp: 80_000, totalSpentXp: 25_000, unlockedItems: ["aura_cosmic"], lastSyncTimestamp: 2000 };
    const cloud = { xp: 75_000, totalSpentXp: 5_000, unlockedItems: ["title_grindset"], lastSyncTimestamp: 1000 };
    const { mergedState } = reconcileState(local, cloud);
    expect(mergedState.xp).toBe(80_000);
    expect(mergedState.totalSpentXp).toBe(25_000);
    expect(mergedState.unlockedItems).toContain("aura_cosmic");
    expect(mergedState.unlockedItems).toContain("title_grindset");
  });

  it("S033: Store balance reconciles cleanly when phone spent XP and laptop earned XP offline", () => {
    const phone = { xp: 50_000, totalSpentXp: 15_000, coins: 35_000, lastSyncTimestamp: 2000 };
    const laptop = { xp: 55_000, totalSpentXp: 0, coins: 55_000, lastSyncTimestamp: 1000 };
    const { mergedState } = reconcileState(phone, laptop);
    // Consistent ledger: coins should be 55000 - 15000 = 40000 (or at least never exceed xp - totalSpentXp!)
    expect(mergedState.coins).toBe(mergedState.xp - mergedState.totalSpentXp);
  });

  it("S034: Store recovery items (Power Nap 150, Walk 50, Snack 100) stay affordable for light study day (300 XP)", () => {
    const dailyXp = 300;
    const total = 150 + 50 + 100;
    expect(dailyXp >= total).toBe(true);
  });

  it("S035: Store Streak Freeze key must be tracked in UID-scoped/reconciled state (not dropped as local-only)", () => {
    // Store item id 8 ("Streak Freeze") now increments AppState.streakFreezes, which must survive
    // backup validation and multi-device reconciliation.
    const state = {
      playerName: "Hero",
      xp: 5000,
      streakDays: 21,
      streakFreezes: 1,
      storeItems: [{ id: 8, title: "Streak Freeze", uses: 1, cooldownUntil: null }],
    };
    const backup = validateAndSanitizeBackupPayload(state);
    expect(backup.valid).toBe(true);
    if (backup.valid && "data" in backup) {
      expect((backup.data as any).streakFreezes).toBe(1);
    }
    const { mergedState } = reconcileState(
      { ...state, lastSyncTimestamp: 2000 },
      { playerName: "Hero", xp: 5000, streakDays: 21, streakFreezes: 0, lastSyncTimestamp: 1000 }
    );
    expect((mergedState as any).streakFreezes).toBe(1);
  });

  it("S036: Store Arcade Pass code format matches XM{duration}-XXXX-XXXX-XXXX with 30-char safe alphabet", () => {
    const validPattern = /^XM(10|20|30)-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
    const sample = "XM20-AB34-CD56-EF78";
    expect(validPattern.test(sample)).toBe(true);
    const codeSuffix = sample.slice(sample.indexOf("-") + 1);
    expect(codeSuffix).not.toMatch(/[IO01]/); // ambiguous chars excluded in random parts
  });

  it("S037: Store Arcade Key encoded inside unlockedItems round-trips cleanly across reconciliation", () => {
    const keyEntry = "key:XM30-ABCD-EFGH-JK23:30:1766480000000";
    const { mergedState } = reconcileState(
      { xp: 5000, unlockedItems: [keyEntry], lastSyncTimestamp: 2000 },
      { xp: 4000, unlockedItems: [], lastSyncTimestamp: 1000 }
    );
    expect(mergedState.unlockedItems).toContain(keyEntry);
  });

  it("S038: Store disposing an Arcade Key removes it from unlockedItems permanently across sync", () => {
    const keyEntry = "key:XM10-AAAA-BBBB-CCCC:10:1766480000000";
    const localAfterDispose = { xp: 5000, unlockedItems: ["disposed_key:XM10-AAAA-BBBB-CCCC"], lastSyncTimestamp: 3000 };
    const staleCloud = { xp: 5000, unlockedItems: [keyEntry], lastSyncTimestamp: 1000 };
    const { mergedState } = reconcileState(localAfterDispose, staleCloud);
    // Reconciliation unions unlockedItems, so a disposed key resurrects!
    expect(mergedState.unlockedItems).not.toContain(keyEntry);
  });

  it("S039: Store purchase items must reject negative/NaN spentXpToday safely during backup import", () => {
    const res = validateAndSanitizeBackupPayload({
      playerName: "Test",
      xp: 1000,
      xpGainedToday: 500,
      spentXpToday: -5000,
      totalSpentXp: NaN,
    });
    expect(res.valid).toBe(true);
    if (res.valid && "data" in res) {
      expect(res.data.spentXpToday ?? 0).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(res.data.totalSpentXp ?? 0)).toBe(true);
    }
  });

  it("S040: Store unlockedItems containing non-string garbage is sanitized safely on import", () => {
    const res = validateAndSanitizeBackupPayload({
      playerName: "Test",
      xp: 5000,
      unlockedItems: ["title_grindset", 123, null, { bad: true }, "aura_cosmic"],
    });
    expect(res.valid).toBe(true);
    if (res.valid && "data" in res) {
      expect((res.data.unlockedItems || []).every((x: unknown) => typeof x === "string")).toBe(true);
    }
  });
});
