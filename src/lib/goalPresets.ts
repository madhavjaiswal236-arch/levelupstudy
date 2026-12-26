export const XP_PER_STUDY_HOUR = 300;
export const MAX_ACHIEVABLE_DAILY_HOURS = 16;
export const DEFAULT_DAYS_REMAINING = 300;

export type GoalTierTone =
  | "sky"
  | "cyan"
  | "emerald"
  | "indigo"
  | "amber"
  | "orange"
  | "rose";

export interface GoalPaceTierDefinition {
  id: string;
  hoursPerDay: number;
  title: string;
  difficultyLabel: string;
  motivationTag: string;
  subtitle: string;
  tone: GoalTierTone;
  recommended?: boolean;
}

export interface ComputedGoalPaceCard extends GoalPaceTierDefinition {
  daysRemaining: number;
  dailyXp: number;
  totalHoursRemaining: number;
  goalXp: number;
}

/**
 * Dynamically calibrated daily study pace tiers.
 * Strictly capped at 16h/day max so every option remains humanly achievable
 * regardless of how many days remain until the target exam date.
 */
export const GOAL_PACE_TIERS: readonly GoalPaceTierDefinition[] = [
  {
    id: "pace-4h",
    hoursPerDay: 4,
    title: "4 Hours / Day",
    difficultyLabel: "Starter",
    motivationTag: "Build Momentum",
    subtitle: "Light daily consistency alongside school or coaching.",
    tone: "sky",
  },
  {
    id: "pace-6h",
    hoursPerDay: 6,
    title: "6 Hours / Day",
    difficultyLabel: "Steady",
    motivationTag: "Daily Discipline",
    subtitle: "Reliable rhythm with plenty of recovery time.",
    tone: "cyan",
  },
  {
    id: "pace-8h",
    hoursPerDay: 8,
    title: "8 Hours / Day",
    difficultyLabel: "Balanced Pro",
    motivationTag: "Recommended Sweet Spot",
    subtitle: "Sustainable high-retention pace for long-term mastery.",
    tone: "emerald",
    recommended: true,
  },
  {
    id: "pace-10h",
    hoursPerDay: 10,
    title: "10 Hours / Day",
    difficultyLabel: "Focused",
    motivationTag: "Rank Climber",
    subtitle: "Strong daily output for serious syllabus acceleration.",
    tone: "indigo",
  },
  {
    id: "pace-12h",
    hoursPerDay: 12,
    title: "12 Hours / Day",
    difficultyLabel: "Intense",
    motivationTag: "Top 1% Push",
    subtitle: "High-focus exam grind with structured breaks.",
    tone: "amber",
  },
  {
    id: "pace-14h",
    hoursPerDay: 14,
    title: "14 Hours / Day",
    difficultyLabel: "Elite Sprint",
    motivationTag: "Lock-In Mode",
    subtitle: "Deep sprint for final stretch — protect your sleep.",
    tone: "orange",
  },
  {
    id: "pace-16h",
    hoursPerDay: 16,
    title: "16 Hours / Day",
    difficultyLabel: "Max Achievable",
    motivationTag: "Peak Limit · 8h Sleep",
    subtitle: "Hard human ceiling — leaves 8h/day for sleep & recovery.",
    tone: "rose",
  },
] as const;

/**
 * Computes remaining days until `endDateStr` (matching TimeBar / AppContext semantics).
 * Returns `1` if the date is valid and already elapsed, or `DEFAULT_DAYS_REMAINING` (300) when unset/invalid.
 */
export function computeDaysRemaining(
  endDateStr: string | null | undefined,
  nowMs: number = Date.now()
): number {
  if (endDateStr) {
    // Parse YYYY-MM-DD at local end-of-day if date-only, or direct timestamp otherwise
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(endDateStr.trim());
    let endMs: number;
    if (isDateOnly) {
      const [y, m, d] = endDateStr.trim().split("-").map(Number);
      const now = new Date(nowMs);
      // Inclusive civil days are independent of DST and the time of day.
      if (!Number.isFinite(nowMs)) return DEFAULT_DAYS_REMAINING;
      const first = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      return Math.max(1, 1 + Math.round((Date.UTC(y, m - 1, d) - first) / 86400000));
    } else {
      endMs = new Date(endDateStr).getTime();
    }
    if (Number.isFinite(endMs)) {
      if (endMs <= nowMs) return 1;
      return Math.max(1, Math.ceil((endMs - nowMs) / (1000 * 3600 * 24)));
    }
  }
  return DEFAULT_DAYS_REMAINING;
}

/**
 * Computes target total XP for a specific achievable daily study pace
 * (strictly clamped to `[1, MAX_ACHIEVABLE_DAILY_HOURS]`).
 */
export function calculateGoalXpForDailyHours(
  hoursPerDay: number,
  daysRemaining: number,
  currentXp: number = 0
): number {
  const safeHours = Number.isFinite(hoursPerDay)
    ? Math.min(MAX_ACHIEVABLE_DAILY_HOURS, Math.max(1, hoursPerDay))
    : 8;
  const safeDays = Number.isFinite(daysRemaining) && daysRemaining > 0 ? Math.max(1, Math.round(daysRemaining)) : DEFAULT_DAYS_REMAINING;
  const safeXp = Number.isFinite(currentXp) && currentXp > 0 ? currentXp : 0;
  return Math.round(safeDays * safeHours * XP_PER_STUDY_HOUR + safeXp);
}

/**
 * Builds the full set of dynamically calibrated, achievable goal cards
 * for the Settings Target Calibrator.
 */
export function buildAchievableGoalCards(
  endDateStr: string | null | undefined,
  currentXp: number = 0,
  nowMs: number = Date.now()
): {
  daysRemaining: number;
  cards: ComputedGoalPaceCard[];
  recommendedCard: ComputedGoalPaceCard;
  otherCards: ComputedGoalPaceCard[];
} {
  const daysRemaining = computeDaysRemaining(endDateStr, nowMs);
  const safeXp = Number.isFinite(currentXp) && currentXp > 0 ? currentXp : 0;

  const cards: ComputedGoalPaceCard[] = GOAL_PACE_TIERS.map((tier) => {
    const safeHours = Math.min(MAX_ACHIEVABLE_DAILY_HOURS, tier.hoursPerDay);
    const totalHoursRemaining = Math.round(daysRemaining * safeHours);
    const dailyXp = Math.round(safeHours * XP_PER_STUDY_HOUR);
    const goalXp = calculateGoalXpForDailyHours(safeHours, daysRemaining, safeXp);

    return {
      ...tier,
      hoursPerDay: safeHours,
      daysRemaining,
      dailyXp,
      totalHoursRemaining,
      goalXp,
    };
  });

  const recommendedCard = cards.find((c) => c.recommended) || cards[2];
  const otherCards = cards.filter((c) => c.id !== recommendedCard.id);

  return {
    daysRemaining,
    cards,
    recommendedCard,
    otherCards,
  };
}

/**
 * Computes required daily hours for any saved `totalXpGoal`.
 */
export function computeRequiredDailyHours(
  totalXpGoal: number,
  currentXp: number,
  daysRemaining: number
): number {
  const safeGoal = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 0;
  const safeXp = Number.isFinite(currentXp) && currentXp > 0 ? currentXp : 0;
  const safeDays = Number.isFinite(daysRemaining) && daysRemaining > 0 ? daysRemaining : DEFAULT_DAYS_REMAINING;
  const remainingXp = Math.max(0, safeGoal - safeXp);
  const totalHours = remainingXp / XP_PER_STUDY_HOUR;
  return +(totalHours / safeDays).toFixed(1);
}

/**
 * Finds which pace card matches the user's current `totalXpGoal`
 * (exact XP match first, then within +/-0.25 h/day tolerance so earning XP
 * during the day keeps the active difficulty card cleanly highlighted).
 */
export function findActiveGoalCardId(
  cards: ComputedGoalPaceCard[],
  totalXpGoal: number,
  currentXp: number,
  daysRemaining: number
): string | null {
  const exact = cards.find((c) => c.goalXp === totalXpGoal);
  if (exact) return exact.id;

  const requiredDaily = computeRequiredDailyHours(totalXpGoal, currentXp, daysRemaining);
  if (!Number.isFinite(requiredDaily) || requiredDaily <= 0 || requiredDaily > MAX_ACHIEVABLE_DAILY_HOURS + 0.25) {
    return null;
  }

  let bestId: string | null = null;
  let bestDiff = 0.26;
  for (const card of cards) {
    const diff = Math.abs(card.hoursPerDay - requiredDaily);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestId = card.id;
    }
  }
  return bestId;
}
