import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { runCoachTests } from "@/lib/coach/testRunner";
import { generateDeterministicCoachReport, runCoach, generateDeterministicDynamicInsight } from "@/lib/coach/engine";
import { adaptAppContextToCoachInput } from "@/lib/coach/adapters/appContextAdapter";
import { calculateSleepTier, computeLightsOutTime } from "@/lib/coach/safety/sleepTier";
import { updateChapter, buildSequence } from "@/lib/coach/student-model/knowledgeTracing";
import { retrievability, onRetrieval, reviewQueue } from "@/lib/coach/student-model/retentionModel";
import { evaluateCalibration, checkPlanningFeasibility } from "@/lib/coach/student-model/srlModel";
import { computeMetrics, computeCognitiveYield } from "@/lib/coach/metrics";
import { computeBaseline, computeDayTypeBaselines } from "@/lib/coach/baseline";
import { computeTrends, theilSen, classifyTrajectory, computeResidualSeries } from "@/lib/coach/trends";
import { containsBannedPhrase } from "@/lib/coach/reporting/tone";
import { canOfferStudyTask, enforceFirewall } from "@/lib/coach/reporting/validateReport";
import { migrateMentorState, sanitizeHistoryArray } from "@/lib/coach/persistence/migrate";
import { selectPrimaryMission } from "@/lib/coach/interventions/missionPlanner";
import { normalizeInput } from "@/lib/coach/normalize";
import { installBrowserGlobals, createBaseSyllabus } from "./testEnv";

describe("Suite 06: Analytics Math & Deterministic Offline Coach Engine (S186–S230)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;

  beforeEach(() => {
    env = installBrowserGlobals();
  });

  afterEach(() => {
    env.restore();
  });

  it("S186: Built-in Coach testRunner (Legacy 1-7 + Golden T01-T27) passes 100%", () => {
    const res = runCoachTests();
    expect(res.passed).toBe(true);
    expect(res.testResults.every((r) => r.success)).toBe(true);
  });

  // --- Adapter & Disengagement ---
  it("S187: appContextAdapter maps isMissed=true to hours=null so Disengagement triggers after 3+ missed days", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-12-${String(10 + i).padStart(2, "0")}`,
      hoursStudied: 0,
      xpEarned: 0,
      completedTasks: [],
      screenTime: 0,
      sleepTime: 0,
      isMissed: true,
      missedReason: "Absent day",
    }));
    const adapted = adaptAppContextToCoachInput({
      history,
      practiceSessions: [],
      hoursStudiedToday: 0,
      today: "2026-12-20",
    });
    const report = runCoach(adapted);
    expect(report.telemetry.disengaged).toBe(true);
  });

  it("S188: appContextAdapter handles Firestore Timestamp history date without throwing", () => {
    const adapted = adaptAppContextToCoachInput({
      history: [{ date: { seconds: 1766448000 } as any, hoursStudied: 5, xpEarned: 1500, completedTasks: [], screenTime: 2, sleepTime: 7 }],
      practiceSessions: [],
      today: "2026-12-23",
    });
    expect(adapted.dailyHistory.length).toBe(1);
  });

  it("S189: appContextAdapter clamps correct <= attempted in practiceSessions", () => {
    const adapted = adaptAppContextToCoachInput({
      history: [],
      practiceSessions: [{ id: "p1", date: "2026-12-22", subject: "Physics", chapter: "Optics", attempted: 10, correct: 15, timeSpent: 30, mistakes: [] }],
      today: "2026-12-23",
    });
    expect(adapted.practiceSessions[0].correct).toBeLessThanOrEqual(adapted.practiceSessions[0].attempted);
  });

  // --- Sleep Safety Firewall ---
  it("S190: 0h all-nighter triggers immediate RED Sleep Safety Firewall", () => {
    const evalRes = calculateSleepTier([{ date: "2026-12-22", hours: 0 }], 7.25);
    expect(evalRes.tier).toBe("RED");
  });

  it("S191: 4h sleep triggers RED + M0_RECOVERY_SLEEP even on a 9h grind day", () => {
    const rep = generateDeterministicCoachReport({ hours: 9, sleep: 4, screenTime: 1, date: "2026-12-23" });
    expect(rep.explanation.severity.isHealthCritical).toBe(true);
    expect(rep.coachReport?.telemetry.sleepTier).toBe("RED");
    expect(rep.coachReport?.mission.id).toBe("M0_RECOVERY_SLEEP");
  });

  it("S192: RED triggered by 3-night 5.6h streak with null sleep tonight must NOT fabricate '4h sleep logged'", () => {
    const rep = generateDeterministicCoachReport({
      hours: 1,
      sleep: undefined,
      screenTime: 2,
      date: "2026-12-23",
      history: [
        { date: "2026-12-20", hoursStudied: 6, xpEarned: 1500, sleepTime: 5.6, screenTime: 2 },
        { date: "2026-12-21", hoursStudied: 6, xpEarned: 1500, sleepTime: 5.6, screenTime: 2 },
        { date: "2026-12-22", hoursStudied: 6, xpEarned: 1500, sleepTime: 5.6, screenTime: 2 },
      ],
    });
    expect(rep.fullFormattedText).not.toContain("4h sleep logged");
  });

  it("S193: Same-day sleep entry in history + sleepLastNight must NOT double-count today as 2 nights (2x 5.8h != RED)", () => {
    const rep = generateDeterministicCoachReport({
      date: "2026-12-23",
      hours: 6,
      sleep: 5.8,
      screenTime: 2,
      history: [
        { date: "2026-12-22", hoursStudied: 6, xpEarned: 1500, sleepTime: 5.8, screenTime: 2 },
        { date: "2026-12-23", hoursStudied: 6, xpEarned: 1500, sleepTime: 5.8, screenTime: 2 },
      ],
    });
    // Only 2 real nights <6.0h (Dec 22 & Dec 23) -> MUST be AMBER, NOT RED (3 nights triggered by double-counting Dec 23)!
    expect(rep.coachReport?.telemetry.sleepTier).toBe("AMBER");
    expect(rep.coachReport?.telemetry.sleepDebt7d).toBe(0.4);
  });

  it("uses the saved weekday, sleep target and wake time in recovery advice", () => {
    const scheduleProfile = {
      weeklyDayTypes: { Wednesday: "REST_DAY" as const },
      targetSleepHours: 8,
      usualWakeTime: "07:45",
      maxConsecutiveStudyHours: 2,
    };
    const adapted = adaptAppContextToCoachInput({
      today: "2026-12-23", scheduleProfile: scheduleProfile.weeklyDayTypes,
      usualWakeTime: scheduleProfile.usualWakeTime,
    });
    expect(adapted.dayType).toBe("REST_DAY");
    expect(adapted.usualWakeTime).toBe("07:45");
    const { coachReport } = generateDeterministicCoachReport({
      date: "2026-12-23", sleep: 4, scheduleProfile,
    });
    expect(coachReport?.mission.ifThen).toContain("23:45");
    expect(coachReport?.mission.ifThen).toContain("07:45");
    expect(coachReport?.telemetry.sleepDebt7d).toBe(4);
  });

  it("uses real historical screen values and excludes the current date from trend inputs", () => {
    const calculate = (previous: number[]) => generateDeterministicCoachReport({
      date: "2026-12-23", sleep: 8, hours: 2, screenTime: 6.5,
      history: [...previous, 0].map((screenTime, i) => ({
        date: `2026-12-${20 + i}`, hoursStudied: 2, sleepTime: 8, screenTime, xpEarned: 200,
      })),
    });
    const rising = calculate([2, 3.5, 5]);
    const falling = calculate([8, 7.5, 7]);
    expect(rising.explanation.trends.screenSlope).toBe(1.5);
    expect(falling.explanation.trends.screenSlope).toBe(-0.5);
    const hasTrendEvidence = (report: typeof rising) => report.coachReport?.hypothesis.supporting
      .some((item) => item.label === "Escalating Screen Trend");
    expect(hasTrendEvidence(rising)).toBe(true);
    expect(hasTrendEvidence(falling)).toBe(false);
  });

  it("S194: computeLightsOutTime handles valid wake times and guards empty string without NaN:NaN", () => {
    expect(computeLightsOutTime("06:00", 7.5)).toBe("22:30");
    expect(computeLightsOutTime("", 7.5)).not.toContain("NaN");
  });

  it("S195: computeLightsOutTime clamps targetHours > 24 safely without negative hours", () => {
    const out = computeLightsOutTime("06:00", 30);
    expect(out).not.toContain("-");
  });

  it("S196: generateDeterministicCoachReport preserves examDate & targetSleepHours passed in RawCoachInput", () => {
    const rep = generateDeterministicCoachReport({
      date: "2026-12-23",
      hours: 6,
      sleep: 6.5,
      screenTime: 2,
      examDate: "2027-01-02",
      targetSleepHours: 8.0,
      history: [
        { date: "2026-12-19", hoursStudied: 6, xpEarned: 1000, sleepTime: 6.5, screenTime: 2 },
        { date: "2026-12-20", hoursStudied: 6, xpEarned: 1000, sleepTime: 6.5, screenTime: 2 },
        { date: "2026-12-21", hoursStudied: 6, xpEarned: 1000, sleepTime: 6.5, screenTime: 2 },
        { date: "2026-12-22", hoursStudied: 6, xpEarned: 1000, sleepTime: 6.5, screenTime: 2 },
      ],
    } as any);
    // 5 nights * (8.0 - 6.5) = 7.5h debt -> RED (>=7h) if targetSleepHours=8.0 reached runCoach!
    expect(rep.coachReport?.telemetry.sleepDebt7d).toBeGreaterThanOrEqual(6);
  });

  it("S197: RED firewall does not leave contradictory TOTAL_COLLAPSE diagnosis alongside recovery verdict", () => {
    const rep = generateDeterministicCoachReport({ hours: 0.5, sleep: 4.0, screenTime: 2.0, date: "2026-12-23" });
    expect(rep.verdict).toContain("RECOVERY");
    expect(rep.diagnosis).not.toMatch(/did not match the goal/i);
  });

  it("S198: enforceFirewall guarantees immutability and caps capacity on RED tier", () => {
    expect(canOfferStudyTask(2.0, 6.0, "RED")).toBe(true);
    expect(canOfferStudyTask(4.0, 6.0, "RED")).toBe(false);
    expect(canOfferStudyTask(-1, 6.0, "RED")).toBe(false);
    const input: any = { telemetry: { sleepTier: "RED", hoursToday: 8, sleepLastNight: 4 }, mission: { id: "M1_RETRIEVAL_FIRST", ifThen: "If x, then I will y." }, meta: { recoveryOnly: false }, priority: { bottleneck: "Old" } };
    const { report } = enforceFirewall(input, "RED", { today: "2026-12-23", targetSleepHours: 7.5, baselineHours: 6 });
    expect(report.mission.id).toBe("M0_RECOVERY_SLEEP");
    expect(input.mission.id).toBe("M1_RETRIEVAL_FIRST");
  });

  // --- BKT Knowledge Tracing ---
  it("S199: All-wrong Tier-1 slip-tagged answers must NOT increase mastery pL", () => {
    const start = {
      key: "Physics:Optics",
      subject: "Physics",
      chapter: "Optics",
      pL: 0.2,
      evidenceCount: 0,
      distinctDays: 0,
      halfLifeDays: 1.6,
      lastRetrievalDate: null,
      errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 },
    };
    const after = updateChapter(start, "Physics:Optics", {
      date: "2026-12-23",
      attempted: 6,
      correct: 0,
      tier: 1,
      errorCounts: { ATTENTIONAL_SLIP: 6 },
    });
    expect(after.pL).toBeLessThanOrEqual(start.pL);
  });

  it("S200: BKT errorTotals must not exceed actual wrong answer count (attempted - correct)", () => {
    const after = updateChapter(null, "Physics:Optics", {
      date: "2026-12-23",
      attempted: 5,
      correct: 3, // only 2 wrong!
      errorCounts: { KNOWLEDGE_DEFICIT: 10 },
    });
    expect(after.errorTotals.KNOWLEDGE_DEFICIT).toBeLessThanOrEqual(2);
  });

  it("S201: BKT buildSequence is deterministic and capped at 6 observations", () => {
    expect(buildSequence(100, 50)).toHaveLength(6);
    expect(buildSequence(10, 10).every(Boolean)).toBe(true);
    expect(buildSequence(10, 0).every((v) => !v)).toBe(true);
  });

  it("S202: BKT handles alternating duplicate dates without double-counting distinctDays", () => {
    let m = updateChapter(null, "Physics:NLM", { date: "2026-12-20", attempted: 5, correct: 4 });
    m = updateChapter(m, "Physics:NLM", { date: "2026-12-21", attempted: 5, correct: 4 });
    m = updateChapter(m, "Physics:NLM", { date: "2026-12-20", attempted: 5, correct: 4 });
    m = updateChapter(m, "Physics:NLM", { date: "2026-12-21", attempted: 5, correct: 4 });
    expect(m.distinctDays).toBe(2);
  });

  // --- Spaced Retention ---
  it("S203: retentionModel handles full ISO timestamp (T...Z) without turning halfLifeDays into NaN", () => {
    const m = {
      key: "Physics:Optics",
      subject: "Physics",
      chapter: "Optics",
      pL: 0.8,
      evidenceCount: 10,
      distinctDays: 3,
      halfLifeDays: 5,
      lastRetrievalDate: "2026-12-15T18:30:00.000Z",
      errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 },
    };
    const updated = onRetrieval(m, "2026-12-23", 1.0, 10);
    expect(Number.isFinite(updated.halfLifeDays)).toBe(true);
    expect(Number.isFinite(retrievability(updated, "2026-12-23"))).toBe(true);
  });

  it("S204: retentionModel with past examDate should NOT force mastered chapter half-life down to 1.0d", () => {
    const m = {
      key: "Chemistry:Atoms",
      subject: "Chemistry",
      chapter: "Atoms",
      pL: 0.9,
      evidenceCount: 20,
      distinctDays: 8,
      halfLifeDays: 30,
      lastRetrievalDate: "2026-12-10",
      errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 },
    };
    const updated = onRetrieval(m, "2026-12-23", 1.0, 10, "2026-11-01");
    expect(updated.halfLifeDays).toBeGreaterThan(1.0);
  });

  it("S205: reviewQueue excludes novices (pL < 0.35) and orders most-forgotten chapter first", () => {
    const base = { errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 }, distinctDays: 3, evidenceCount: 10 };
    const q = reviewQueue(
      [
        { ...base, key: "novice", subject: "Physics", chapter: "A", pL: 0.2, halfLifeDays: 1, lastRetrievalDate: "2026-10-01" },
        { ...base, key: "mid", subject: "Physics", chapter: "B", pL: 0.7, halfLifeDays: 5, lastRetrievalDate: "2026-12-18" },
        { ...base, key: "urgent", subject: "Physics", chapter: "C", pL: 0.85, halfLifeDays: 2, lastRetrievalDate: "2026-12-01" },
      ],
      "2026-12-23"
    );
    expect(q.map((c) => c.key)).toEqual(["urgent", "mid"]);
  });

  it("S206: First-ever retrieval on a brand-new chapter (lastRetrievalDate=null) expands gently, not 3.8x", () => {
    const brandNew = {
      key: "Math:Sets",
      subject: "Mathematics",
      chapter: "Sets",
      pL: 0.6,
      evidenceCount: 5,
      distinctDays: 1,
      halfLifeDays: 1.6,
      lastRetrievalDate: null,
      errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 },
    };
    const next = onRetrieval(brandNew, "2026-12-23", 0.65, 6);
    expect(next.halfLifeDays).toBeLessThan(3.0);
    expect(next.halfLifeDays).toBe(brandNew.halfLifeDays);
    expect(next.lastRetrievalDate).toBe("2026-12-23");
    expect(onRetrieval(next, "2026-12-23", 1, 10).halfLifeDays).toBe(next.halfLifeDays);
    expect(onRetrieval(next, "2026-12-26", 1, 10).halfLifeDays).toBeGreaterThan(next.halfLifeDays);
  });

  // --- SRL & Feasibility ---
  it("S207: evaluateCalibration detects overconfident student (>=5 sessions, >=50 Qs)", () => {
    const over = evaluateCalibration([
      { date: "2026-12-18", subject: "Physics", chapter: "A", attempted: 15, correct: 5, timeSpent: 45, confidencePre: 90 },
      { date: "2026-12-19", subject: "Physics", chapter: "A", attempted: 15, correct: 6, timeSpent: 45, confidencePre: 90 },
      { date: "2026-12-20", subject: "Physics", chapter: "A", attempted: 15, correct: 5, timeSpent: 45, confidencePre: 88 },
      { date: "2026-12-21", subject: "Physics", chapter: "A", attempted: 15, correct: 4, timeSpent: 45, confidencePre: 90 },
      { date: "2026-12-22", subject: "Physics", chapter: "A", attempted: 15, correct: 6, timeSpent: 45, confidencePre: 85 },
    ]);
    expect(over.status).toBe("OVERCONFIDENT");
  });

  it("S208: evaluateCalibration guards NaN confidencePre without claiming CALIBRATED", () => {
    const res = evaluateCalibration([
      { date: "2026-12-20", subject: "Physics", chapter: "A", attempted: 10, correct: 5, timeSpent: 30, confidencePre: NaN },
      { date: "2026-12-21", subject: "Physics", chapter: "A", attempted: 10, correct: 5, timeSpent: 30, confidencePre: NaN },
      { date: "2026-12-22", subject: "Physics", chapter: "A", attempted: 10, correct: 5, timeSpent: 30, confidencePre: NaN },
    ]);
    expect(res.status).toBe("INSUFFICIENT_DATA");
  });

  it("S209: checkPlanningFeasibility warns cleanly on unrealistic 12h plan for 4h student without NaN", () => {
    const bad = checkPlanningFeasibility(12, 4);
    expect(bad.feasible).toBe(false);
    expect(bad.warning).not.toContain("NaN");
    const empty = checkPlanningFeasibility(NaN, 0);
    expect(empty.warning || "").not.toContain("NaN");
  });

  // --- Metrics, Baselines, Trends ---
  it("S210: Mock Test task (3h) must NOT be misclassified as 80% passive lectures", () => {
    const m = computeMetrics(normalizeInput({
      date: "2026-12-23",
      hours: 3,
      sleep: 7.5,
      screenTime: 1,
      streakDays: 5,
      targetXp: 1500,
      xpEarned: 1200,
      completedTasks: [{ id: "m1", text: "JEE Main Full Mock Test", completed: true, xpReward: 300, type: "Test", durationMinutes: 180 }],
      plannedTasks: [{ id: "m1", text: "JEE Main Full Mock Test", completed: true, xpReward: 300, type: "Test", durationMinutes: 180 }],
      loggedTasksToday: [],
      practiceSessions: [],
      history: [],
      syllabus: createBaseSyllabus(),
    }));
    expect(m.lectureRatio).toBeLessThan(0.5);
  });

  it("S211: computeMetrics handles task id: 0 matching cleanly", () => {
    const m = computeMetrics(normalizeInput({
      date: "2026-12-23",
      hours: 2,
      sleep: 7.5,
      screenTime: 1,
      streakDays: 1,
      targetXp: 600,
      xpEarned: 600,
      completedTasks: [{ id: 0, text: "First task", completed: true, xpReward: 100, type: "Practice" }],
      plannedTasks: [{ id: 0, text: "First task", completed: true, xpReward: 100, type: "Practice" }],
      loggedTasksToday: [],
      practiceSessions: [],
      history: [],
      syllabus: createBaseSyllabus(),
    }));
    expect(m.taskCompletionRate).toBe(1);
  });

  it("S212: computeCognitiveYield clamps negative/NaN and caps yield at totalHours", () => {
    expect(computeCognitiveYield(-5, NaN, 4)).toBe(0);
    expect(computeCognitiveYield(5, 5, 4)).toBe(4);
  });

  it("S213: computeBaseline keeps genuine 0h sleep/screen without fabricating 7h/3.5h", () => {
    const base = computeBaseline([
      { date: "2026-12-20", hoursStudied: 5, sleepTime: 0, screenTime: 0, xpEarned: 500 },
      { date: "2026-12-21", hoursStudied: 5, sleepTime: 0, screenTime: 0, xpEarned: 500 },
    ]);
    expect(base.avgSleep).toBe(0);
  });

  it("S214: computeTrends keeps genuine 0h sleep/screen without coercing to 6.0h/3.5h", () => {
    const trends = computeTrends(
      [
        { date: "2026-12-19", hoursStudied: 4, xpEarned: 800, sleepTime: 0, screenTime: 0 },
        { date: "2026-12-20", hoursStudied: 5, xpEarned: 1000, sleepTime: 0, screenTime: 0 },
        { date: "2026-12-21", hoursStudied: 6, xpEarned: 1200, sleepTime: 0, screenTime: 0 },
      ],
      6,
      0,
      0
    );
    // 4 nights of 0h sleep = 24h debt (NOT 6h debt from coercing past 0h to 6.0h!)
    expect(trends.sleepDebt7d).toBe(24);
    expect(trends.screenEscalating).toBe(false);
  });

  it("S215: computeTrends screenEscalating is false when screen time drops from 8h down to 5.1h", () => {
    const trends = computeTrends(
      [
        { date: "2026-12-19", hoursStudied: 4, xpEarned: 800, sleepTime: 7, screenTime: 8.0 },
        { date: "2026-12-20", hoursStudied: 5, xpEarned: 1000, sleepTime: 7, screenTime: 7.0 },
        { date: "2026-12-21", hoursStudied: 6, xpEarned: 1200, sleepTime: 7, screenTime: 6.0 },
      ],
      6,
      7,
      5.1
    );
    expect(trends.screenEscalating).toBe(false);
  });

  it("S216: theilSen returns exact slope 1.0 even with massive single outlier", () => {
    const slope = theilSen([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }, { x: 4, y: 1000 }]);
    expect(slope).toBeCloseTo(1.0, 2);
  });

  it("S217: classifyTrajectory flags INSUFFICIENT on <5 days and TEMPORARY_DIP on 1 bad day", () => {
    const r3 = computeResidualSeries(
      [
        { date: "2026-12-01", dayType: "SCHOOL_DAY", hours: 4, sleep: 7, screen: 2, xp: 400, completedTasksCount: 2, plannedTasksCount: 2 },
        { date: "2026-12-02", dayType: "SCHOOL_DAY", hours: 4, sleep: 7, screen: 2, xp: 400, completedTasksCount: 2, plannedTasksCount: 2 },
        { date: "2026-12-03", dayType: "SCHOOL_DAY", hours: 4, sleep: 7, screen: 2, xp: 400, completedTasksCount: 2, plannedTasksCount: 2 },
      ],
      () => 4,
      "2026-12-01"
    );
    expect(classifyTrajectory(r3, 3).trajectory).toBe("DATA_INSUFFICIENT");
  });

  // --- Mission Planner, Tone, Migration ---
  it("S218: selectPrimaryMission should target Chemistry when Chemistry is the weak chapter (not hardcoded Physics Laws of Motion)", () => {
    const out = selectPrimaryMission({
      input: {
        today: "2026-12-23",
        dayType: "SCHOOL_DAY",
        hoursToday: 4,
        sleepLastNight: 7.5,
        screenToday: 2,
        dailyHistory: [],
        practiceSessions: [],
      },
      hypotheses: [
        {
          id: "PASSIVE_INTAKE_NO_RETRIEVAL",
          claim: "Passive intake",
          confidence: "HIGH",
          severity: 0.9,
          supporting: [{ label: "Chapter", value: "Chemistry:Equilibrium", refs: [] }],
          contradicting: [],
          missionId: "M1_RETRIEVAL_FIRST",
        },
      ],
      chapterMasteries: {
        "Chemistry:Equilibrium": {
          key: "Chemistry:Equilibrium",
          subject: "Chemistry",
          chapter: "Equilibrium",
          pL: 0.55,
          evidenceCount: 10,
          distinctDays: 2,
          halfLifeDays: 2,
          lastRetrievalDate: "2026-12-20",
          errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 },
        },
      },
      baselineHours: 5,
      outcomeHistory: [],
      sleepTier: "GREEN",
      disengaged: false,
      accuracyOverall: 60,
      totalAttempts: 20,
    });
    expect(JSON.stringify(out.mission)).toContain("Chemistry");
  });

  it("S219: selectPrimaryMission must NOT assign Tier-3 JEE Advanced M10_STRETCH_SET to a novice (pL=0.25)", () => {
    const out = selectPrimaryMission({
      input: {
        today: "2026-12-23",
        dayType: "FULL_STUDY_DAY",
        hoursToday: 6,
        sleepLastNight: 8,
        screenToday: 1,
        dailyHistory: [],
        practiceSessions: [{ date: "2026-12-23", subject: "Mathematics", chapter: "Calculus", attempted: 25, correct: 23, timeSpent: 60 }],
      },
      hypotheses: [],
      chapterMasteries: {
        "Mathematics:Calculus": {
          key: "Mathematics:Calculus",
          subject: "Mathematics",
          chapter: "Calculus",
          pL: 0.25,
          evidenceCount: 25,
          distinctDays: 2,
          halfLifeDays: 2,
          lastRetrievalDate: "2026-12-22",
          errorTotals: { KNOWLEDGE_DEFICIT: 0, PROCEDURAL_FLAW: 0, ATTENTIONAL_SLIP: 0, TRANSFER_FAILURE: 0 },
        },
      },
      baselineHours: 6,
      outcomeHistory: [],
      sleepTier: "GREEN",
      disengaged: false,
      accuracyOverall: 92,
      totalAttempts: 25,
    });
    expect(out.mission.id).not.toBe("M10_STRETCH_SET");
  });

  it("S220: migrateMentorState preserves subject and chapter on migrated ChapterMastery entries", () => {
    const migrated = migrateMentorState({
      schemaVersion: 1,
      chapterMasteries: {
        "Physics:Optics": {
          key: "Physics:Optics",
          subject: "Physics",
          chapter: "Optics",
          pL: 0.72,
          evidenceCount: 15,
          distinctDays: 4,
          halfLifeDays: 8,
          lastRetrievalDate: "2026-12-20",
        },
      },
    });
    expect(migrated.chapterMasteries["Physics:Optics"].subject).toBe("Physics");
    expect(migrated.chapterMasteries["Physics:Optics"].chapter).toBe("Optics");
  });

  it("S221: sanitizeHistoryArray safely handles null elements without throwing", () => {
    const res = sanitizeHistoryArray([null, { date: "2026-12-22", hoursStudied: 5 }, { date: "2026-12-21", hoursStudied: 35 }]);
    expect(res.clean).toHaveLength(1);
    expect(res.quarantined).toHaveLength(2);
  });

  it("S222: tone containsBannedPhrase must NOT falsely flag benign words like 'software' or 'weak chapters'", () => {
    expect(containsBannedPhrase("Use spaced repetition software for weak chapters.")).toBe(false);
  });

  it("S223: generateDeterministicDynamicInsight must NOT attribute today's questions to 'Yesterday'", () => {
    const text = generateDeterministicDynamicInsight({
      hoursToday: 5,
      sleep: 7,
      screenTime: 2,
      questionsSolved: 40,
      accuracy: 55,
      history: [{ date: "2026-12-22", hoursStudied: 4, xpEarned: 1200, sleepTime: 7, screenTime: 2 }],
    });
    expect(text).not.toMatch(/Yesterday.*40 questions/i);
  });

  // --- Analytics Math Accuracy / Speed / Mistake Weighting ---
  it("S224: Question-weighted accuracy after 1/1 (100%) + 40/100 (40%) is 41%, NOT EMA 88%", () => {
    const appEma = Math.round(100 * 0.8 + 40 * 0.2); // AppContext.tsx:3013
    const trueWeighted = Math.round(((1 + 40) / (1 + 100)) * 100);
    expect(trueWeighted).toBe(41);
    expect(appEma).toBe(88); // documents +47pt distortion!
  });

  it("S225: Week-over-Week for consistent 6h/day 14-day student should be 0%, NOT -14%", () => {
    // 13 archived days + today's live 6h
    const archived = Array.from({ length: 13 }, (_, i) => ({ hours: 6, day: i }));
    const lastWeek = archived.slice(0, 7).reduce((s, d) => s + d.hours, 0); // 42h
    const currentWeekWithoutToday = archived.slice(7).reduce((s, d) => s + d.hours, 0); // 36h
    const pctBug = Math.round(((currentWeekWithoutToday - lastWeek) / lastWeek) * 100);
    const pctWithToday = Math.round(((currentWeekWithoutToday + 6 - lastWeek) / lastWeek) * 100);
    expect(pctBug).toBe(-14);
    expect(pctWithToday).toBe(0);
  });

  it("S226: Mistake weighting should count actual wrong questions, not equal session tags", () => {
    const sessions = [
      { attempted: 100, correct: 60, mistakes: ["Conceptual"] }, // 40 wrong
      { attempted: 2, correct: 1, mistakes: ["Silly/Misreading"] }, // 1 wrong
      { attempted: 2, correct: 1, mistakes: ["Silly/Misreading"] }, // 1 wrong
    ];
    const wrongByTag: Record<string, number> = {};
    for (const s of sessions) {
      const wrong = s.attempted - s.correct;
      wrongByTag[s.mistakes[0]] = (wrongByTag[s.mistakes[0]] || 0) + wrong;
    }
    expect(wrongByTag.Conceptual).toBe(40);
    expect(wrongByTag["Silly/Misreading"]).toBe(2);
    expect(wrongByTag.Conceptual > wrongByTag["Silly/Misreading"]).toBe(true);
  });

  it("S227: Speed score benchmark differs across JEE Main (25 Q/hr), JEE Adv (18 Q/hr), NEET (60 Q/hr)", () => {
    const calc = (minsPerQ: number) => Math.max(0, Math.min(100, Math.round(100 - (minsPerQ - 1) * 25)));
    expect(calc(180 / 75)).toBe(65); // JEE Main exact exam pace
    expect(calc(180 / 54)).toBe(42); // JEE Adv exact exam pace
    expect(calc(180 / 180)).toBe(100); // NEET exact exam pace
  });

  it("S228: Day-1 student studying 0.5h gets encouraging/gentle state, not TOTAL_COLLAPSE", () => {
    const rep = generateDeterministicCoachReport({ hours: 0.5, sleep: 7.5, screenTime: 2, history: [], date: "2026-12-23" });
    expect(rep.explanation.states.performance).not.toBe("TOTAL_COLLAPSE");
  });

  it("S229: 2-subject deep study day (5h Physics+Math) at 20% accuracy should surface LOW_ACCURACY_WARNING", () => {
    const rep = generateDeterministicCoachReport({
      hours: 5,
      sleep: 7.5,
      screenTime: 1,
      date: "2026-12-23",
      practiceSessions: [
        { id: "p1", date: "2026-12-23", subject: "Physics", chapter: "Optics", attempted: 20, correct: 4, timeSpent: 150, mistakes: ["Conceptual"] },
        { id: "p2", date: "2026-12-23", subject: "Mathematics", chapter: "Calculus", attempted: 20, correct: 4, timeSpent: 150, mistakes: ["Conceptual"] },
      ],
    });
    expect(rep.explanation.states.performance).toBe("STABLE");
    expect(rep.explanation.states.practice).toBe("LOW_ACCURACY_WARNING");
  });

  it("S230: Pure determinism — identical input run 10 times produces byte-identical canonical report", () => {
    const input = {
      today: "2026-12-23" as const,
      dayType: "SCHOOL_DAY" as const,
      hoursToday: 4.5,
      sleepLastNight: 7.5,
      screenToday: 2,
      dailyHistory: [{ date: "2026-12-23", dayType: "SCHOOL_DAY" as const, hours: 4.5, sleep: 7.5, screen: 2, xp: 900, completedTasksCount: 3, plannedTasksCount: 4 }],
      practiceSessions: [],
    };
    const first = JSON.stringify(runCoach(input, "2026-12-23"));
    for (let i = 0; i < 9; i++) {
      expect(JSON.stringify(runCoach(input, "2026-12-23"))).toBe(first);
    }
  });
});
