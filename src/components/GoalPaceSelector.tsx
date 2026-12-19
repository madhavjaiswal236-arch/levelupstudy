import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Minus,
  Plus,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import {
  buildAchievableGoalCards,
  calculateGoalXpForDailyHours,
  computeRequiredDailyHours,
  findActiveGoalCardId,
  MAX_ACHIEVABLE_DAILY_HOURS,
  XP_PER_STUDY_HOUR,
  type GoalTierTone,
} from "@/lib/goalPresets";
import type { GoalMode } from "@/lib/sync/reconciliation";

export interface GoalPaceSelection {
  goalXp: number;
  dailyGoalHours: number;
  goalMode: GoalMode;
}

interface GoalPaceSelectorProps {
  endDate: string | null | undefined;
  currentXp: number;
  totalXpGoal: number;
  dailyGoalHours?: number | null;
  goalMode?: GoalMode;
  compact?: boolean;
  onSelect: (selection: GoalPaceSelection) => void;
}

const TONE_STYLES: Record<
  GoalTierTone,
  {
    selectedCard: string;
    hoverBorder: string;
    accentText: string;
    checkRing: string;
  }
> = {
  sky: {
    selectedCard: "bg-sky-500/10 border-sky-500 ring-1 ring-sky-500/30",
    hoverBorder: "hover:border-sky-500/50",
    accentText: "text-sky-600 dark:text-sky-400",
    checkRing: "border-sky-500 bg-sky-500 text-white",
  },
  cyan: {
    selectedCard: "bg-cyan-500/10 border-cyan-500 ring-1 ring-cyan-500/30",
    hoverBorder: "hover:border-cyan-500/50",
    accentText: "text-cyan-600 dark:text-cyan-400",
    checkRing: "border-cyan-500 bg-cyan-500 text-white",
  },
  emerald: {
    selectedCard: "bg-emerald-500/10 border-emerald-500 ring-1 ring-emerald-500/30",
    hoverBorder: "hover:border-emerald-500/50",
    accentText: "text-emerald-600 dark:text-emerald-400",
    checkRing: "border-emerald-500 bg-emerald-500 text-white",
  },
  indigo: {
    selectedCard: "bg-indigo-500/10 border-indigo-500 ring-1 ring-indigo-500/30",
    hoverBorder: "hover:border-indigo-500/50",
    accentText: "text-indigo-600 dark:text-indigo-400",
    checkRing: "border-indigo-500 bg-indigo-500 text-white",
  },
  amber: {
    selectedCard: "bg-amber-500/10 border-amber-500 ring-1 ring-amber-500/30",
    hoverBorder: "hover:border-amber-500/50",
    accentText: "text-amber-600 dark:text-amber-400",
    checkRing: "border-amber-500 bg-amber-500 text-white",
  },
  orange: {
    selectedCard: "bg-orange-500/10 border-orange-500 ring-1 ring-orange-500/30",
    hoverBorder: "hover:border-orange-500/50",
    accentText: "text-orange-600 dark:text-orange-400",
    checkRing: "border-orange-500 bg-orange-500 text-white",
  },
  rose: {
    selectedCard: "bg-rose-500/10 border-rose-500 ring-1 ring-rose-500/30",
    hoverBorder: "hover:border-rose-500/50",
    accentText: "text-rose-600 dark:text-rose-400",
    checkRing: "border-rose-500 bg-rose-500 text-white",
  },
};

function formatTargetDateLabel(endDate: string | null | undefined): string {
  if (!endDate) return "target exam date (300d estimate)";
  const trimmed = endDate.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = isDateOnly
    ? (() => {
        const [y, m, d] = trimmed.split("-").map(Number);
        return new Date(y, m - 1, d);
      })()
    : new Date(trimmed);
  if (isNaN(parsed.getTime())) return "target exam date";
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function GoalPaceSelector({
  endDate,
  currentXp,
  totalXpGoal,
  dailyGoalHours,
  goalMode = "preset",
  compact = false,
  onSelect,
}: GoalPaceSelectorProps) {
  const { daysRemaining, cards, recommendedCard, otherCards } = useMemo(
    () => buildAchievableGoalCards(endDate, currentXp),
    [endDate, currentXp]
  );

  const currentRequiredDaily = useMemo(
    () => computeRequiredDailyHours(totalXpGoal, currentXp, daysRemaining),
    [totalXpGoal, currentXp, daysRemaining]
  );

  const activePresetId = useMemo(
    () => findActiveGoalCardId(cards, totalXpGoal, currentXp, daysRemaining),
    [cards, totalXpGoal, currentXp, daysRemaining]
  );

  const [customOpen, setCustomOpen] = useState<boolean>(goalMode === "custom");
  const [showRawXp, setShowRawXp] = useState<boolean>(false);
  const [customHours, setCustomHours] = useState<number>(() => {
    if (typeof dailyGoalHours === "number" && Number.isFinite(dailyGoalHours)) {
      return Math.min(MAX_ACHIEVABLE_DAILY_HOURS, Math.max(1, dailyGoalHours));
    }
    if (Number.isFinite(currentRequiredDaily) && currentRequiredDaily >= 1) {
      return Math.min(MAX_ACHIEVABLE_DAILY_HOURS, Math.round(currentRequiredDaily * 2) / 2);
    }
    return 8;
  });
  const [rawXpDraft, setRawXpDraft] = useState<string>(String(Math.max(1000, Math.round(totalXpGoal || recommendedCard.goalXp))));

  const isCustomSelected = goalMode === "custom" || customOpen;
  const isEightHourSelected = !isCustomSelected && activePresetId === recommendedCard.id;
  const exceedsMaxLimit = currentRequiredDaily > MAX_ACHIEVABLE_DAILY_HOURS;
  const formattedExamDate = formatTargetDateLabel(endDate);

  const clampedCustomHours = Math.min(MAX_ACHIEVABLE_DAILY_HOURS, Math.max(1, customHours));
  const customGoalXp = calculateGoalXpForDailyHours(clampedCustomHours, daysRemaining, currentXp);
  const customDailyXp = Math.round(clampedCustomHours * XP_PER_STUDY_HOUR);
  const customTotalHours = Math.round(daysRemaining * clampedCustomHours);

  const handlePresetClick = (hoursPerDay: number, goalXp: number) => {
    setCustomOpen(false);
    setCustomHours(hoursPerDay);
    setRawXpDraft(String(goalXp));
    onSelect({
      goalXp,
      dailyGoalHours: hoursPerDay,
      goalMode: "preset",
    });
  };

  const handleCustomToggle = () => {
    setCustomOpen(true);
    const nextGoal = calculateGoalXpForDailyHours(clampedCustomHours, daysRemaining, currentXp);
    setRawXpDraft(String(nextGoal));
    onSelect({
      goalXp: nextGoal,
      dailyGoalHours: clampedCustomHours,
      goalMode: "custom",
    });
  };

  const handleCustomHoursChange = (value: number) => {
    const safe = Number.isFinite(value)
      ? Math.min(MAX_ACHIEVABLE_DAILY_HOURS, Math.max(1, Math.round(value * 2) / 2))
      : 8;
    setCustomHours(safe);
    const nextGoal = calculateGoalXpForDailyHours(safe, daysRemaining, currentXp);
    setRawXpDraft(String(nextGoal));
    onSelect({
      goalXp: nextGoal,
      dailyGoalHours: safe,
      goalMode: "custom",
    });
  };

  const handleRawXpChange = (text: string) => {
    setRawXpDraft(text);
    const numeric = Number(text.replace(/[^0-9]/g, ""));
    if (!Number.isFinite(numeric) || numeric < 1000) return;
    const cappedGoal = Math.min(100000000, Math.round(numeric));
    const derivedHours = Math.min(
      MAX_ACHIEVABLE_DAILY_HOURS,
      Math.max(1, Math.round(computeRequiredDailyHours(cappedGoal, currentXp, daysRemaining) * 2) / 2)
    );
    setCustomHours(derivedHours);
    onSelect({
      goalXp: cappedGoal,
      dailyGoalHours: derivedHours,
      goalMode: "custom",
    });
  };

  return (
    <div className={compact ? "space-y-3" : "space-y-4"} role="radiogroup" aria-label="Daily study pace goal">
      {exceedsMaxLimit && !compact && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-rose-700 dark:text-rose-300">
                Current goal requires {currentRequiredDaily.toFixed(1)} h/day ({Math.round(totalXpGoal / 1000).toLocaleString()}k XP)
              </span>
              <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                That exceeds the practical {MAX_ACHIEVABLE_DAILY_HOURS}h/day human limit. Choose any realistic pace below to recalibrate.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handlePresetClick(recommendedCard.hoursPerDay, recommendedCard.goalXp)}
            className="px-3 py-2 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 transition"
          >
            Switch to 8h/Day
          </button>
        </div>
      )}

      {/* Recommended 8-Hour Goal Card */}
      <button
        type="button"
        role="radio"
        aria-checked={isEightHourSelected}
        onClick={() => handlePresetClick(recommendedCard.hoursPerDay, recommendedCard.goalXp)}
        className={`w-full text-left rounded-2xl border transition-all cursor-pointer overflow-hidden active:scale-[0.99] ${
          isEightHourSelected
            ? "bg-emerald-500/10 border-emerald-500 text-slate-900 dark:text-white ring-1 ring-emerald-500/30"
            : "bg-slate-50/75 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.09] hover:border-emerald-500/50 text-slate-700 dark:text-slate-300"
        }`}
      >
        <div className={`flex items-center justify-between gap-3 ${compact ? "px-3.5 py-3" : "px-4 py-3.5 md:px-5 md:py-4"}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isEightHourSelected
                  ? "bg-emerald-500 text-white"
                  : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
              }`}
            >
              <Zap className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[15px] sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  {recommendedCard.title} Target
                </span>
                <span className="text-[10.5px] font-mono uppercase tracking-[0.06em] font-semibold text-emerald-600 dark:text-emerald-400">
                  · Best Pace
                </span>
              </div>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {daysRemaining}d left · until {formattedExamDate}
              </p>
            </div>
          </div>

          <div
            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
              isEightHourSelected
                ? "border-emerald-500 bg-emerald-500 text-white"
                : "border-slate-300 dark:border-slate-600"
            }`}
          >
            {isEightHourSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
          </div>
        </div>

        {/* Clean centered 3-column data strip */}
        <div
          className={`grid grid-cols-3 divide-x text-center border-t tabular-nums ${
            isEightHourSelected
              ? "divide-emerald-500/20 border-emerald-500/20 bg-emerald-500/[0.06]"
              : "divide-slate-200/80 dark:divide-white/[0.07] border-slate-200/80 dark:border-white/[0.07] bg-white/40 dark:bg-white/[0.015]"
          } ${compact ? "py-2" : "py-2.5"}`}
        >
          <div className="px-2">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
              Total XP
            </div>
            <div className="text-xs sm:text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
              {(recommendedCard.goalXp / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k
            </div>
          </div>
          <div className="px-2">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
              XP / Day
            </div>
            <div className="text-xs sm:text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">
              {recommendedCard.dailyXp.toLocaleString()}
            </div>
          </div>
          <div className="px-2">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
              Total Hrs
            </div>
            <div className="text-xs sm:text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">
              {recommendedCard.totalHoursRemaining.toLocaleString()}h
            </div>
          </div>
        </div>
      </button>

      {/* Achievable Pace Grid + Custom Card */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-1.5 px-0.5">
          <span className="text-[10.5px] font-mono font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
            All paces · {daysRemaining}d horizon
          </span>
          <span className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Active:{" "}
            <strong
              className={
                exceedsMaxLimit
                  ? "text-rose-500"
                  : "text-emerald-600 dark:text-emerald-400"
              }
            >
              {isCustomSelected ? clampedCustomHours.toFixed(1) : currentRequiredDaily.toFixed(1)} h/d
            </strong>
          </span>
        </div>

        <div
          className={`grid gap-2 sm:gap-2.5 ${
            compact
              ? "grid-cols-2 sm:grid-cols-3"
              : "grid-cols-2 lg:grid-cols-3"
          }`}
        >
          {otherCards.map((card) => {
            const isSelected = !isCustomSelected && activePresetId === card.id;
            const style = TONE_STYLES[card.tone];

            return (
              <button
                key={card.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handlePresetClick(card.hoursPerDay, card.goalXp)}
                className={`text-left rounded-2xl border transition-all cursor-pointer flex flex-col justify-between overflow-hidden min-h-[44px] active:scale-[0.99] ${
                  isSelected
                    ? style.selectedCard
                    : `bg-slate-50/75 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.09] ${style.hoverBorder} text-slate-700 dark:text-slate-300`
                }`}
              >
                <div className={compact ? "px-3 pt-2.5 pb-2 space-y-1.5" : "p-3.5 pb-2.5 space-y-1.5"}>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[9.5px] sm:text-[10px] font-mono font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 truncate">
                      {card.difficultyLabel}
                    </span>
                    <div
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                        isSelected
                          ? style.checkRing
                          : "border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between gap-1.5 tabular-nums">
                    <span className="text-base sm:text-lg font-bold font-mono text-slate-900 dark:text-white leading-none">
                      {card.hoursPerDay}
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 ml-0.5">
                        h/d
                      </span>
                    </span>
                    <span className={`text-xs sm:text-[13px] font-bold font-mono ${style.accentText}`}>
                      {(card.goalXp / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                    </span>
                  </div>

                  {!compact && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {card.subtitle}
                    </p>
                  )}
                </div>

                {/* Compact hairline data footer visible on both mobile and desktop */}
                <div
                  className={`flex items-center justify-between gap-1 border-t border-slate-200/70 dark:border-white/[0.06] bg-white/40 dark:bg-white/[0.015] text-[10px] sm:text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ${
                    compact ? "px-3 py-1.5" : "px-3.5 py-2"
                  }`}
                >
                  <span>{card.dailyXp.toLocaleString()} XP/d</span>
                  <span>{card.totalHoursRemaining.toLocaleString()}h</span>
                </div>
              </button>
            );
          })}

          {/* Custom Pace Card */}
          <button
            type="button"
            role="radio"
            aria-checked={isCustomSelected}
            onClick={handleCustomToggle}
            className={`text-left rounded-2xl border transition-all cursor-pointer flex flex-col justify-between overflow-hidden min-h-[44px] active:scale-[0.99] ${
              compact ? "col-span-2 sm:col-span-3" : "col-span-2 lg:col-span-3"
            } ${
              isCustomSelected
                ? "bg-indigo-500/10 border-indigo-500 ring-1 ring-indigo-500/25"
                : "bg-slate-50/75 dark:bg-white/[0.03] border-dashed border-slate-300 dark:border-white/15 hover:border-indigo-500/55 text-slate-700 dark:text-slate-300"
            }`}
          >
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isCustomSelected
                      ? "bg-indigo-500 text-white"
                      : "bg-indigo-500/12 text-indigo-600 dark:text-indigo-400"
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    Custom Pace
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Dial in 1–{MAX_ACHIEVABLE_DAILY_HOURS} h/day in 0.5h steps
                  </div>
                </div>
              </div>

              <div
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                  isCustomSelected
                    ? "border-indigo-500 bg-indigo-500 text-white"
                    : "border-slate-300 dark:border-slate-600"
                }`}
              >
                {isCustomSelected && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-200/70 dark:divide-white/[0.06] border-t border-slate-200/70 dark:border-white/[0.06] bg-white/40 dark:bg-white/[0.015] py-1.5 text-center tabular-nums font-mono">
              <div className="px-2">
                <div className="text-[9.5px] uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                  Daily
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {clampedCustomHours.toFixed(1)} h/d
                </div>
              </div>
              <div className="px-2">
                <div className="text-[9.5px] uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                  XP / Day
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {customDailyXp.toLocaleString()}
                </div>
              </div>
              <div className="px-2">
                <div className="text-[9.5px] uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                  Total XP
                </div>
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  {(customGoalXp / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                </div>
              </div>
            </div>
          </button>
        </div>

        {/* Custom Editor Panel */}
        {isCustomSelected && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50/85 dark:bg-white/[0.03] border border-indigo-500/30 space-y-3.5">
            {/* Centered tactile stepper readout */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                aria-label="Decrease daily study hours"
                onClick={() => handleCustomHoursChange(clampedCustomHours - 0.5)}
                disabled={clampedCustomHours <= 1}
                className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.05] text-slate-700 dark:text-white flex items-center justify-center hover:border-indigo-500/50 active:scale-95 disabled:opacity-35 cursor-pointer transition shrink-0"
              >
                <Minus className="w-4 h-4" />
              </button>

              <div className="text-center tabular-nums">
                <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white leading-none">
                  {clampedCustomHours.toFixed(1)}
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                    h/day
                  </span>
                </div>
                <div className="text-[10.5px] font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                  {customTotalHours.toLocaleString()}h over {daysRemaining} days
                </div>
              </div>

              <button
                type="button"
                aria-label="Increase daily study hours"
                onClick={() => handleCustomHoursChange(clampedCustomHours + 0.5)}
                disabled={clampedCustomHours >= MAX_ACHIEVABLE_DAILY_HOURS}
                className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.05] text-slate-700 dark:text-white flex items-center justify-center hover:border-indigo-500/50 active:scale-95 disabled:opacity-35 cursor-pointer transition shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="custom-daily-hours-slider" className="sr-only">
                Daily study hours slider
              </label>
              <input
                id="custom-daily-hours-slider"
                type="range"
                min={1}
                max={MAX_ACHIEVABLE_DAILY_HOURS}
                step={0.5}
                value={clampedCustomHours}
                onChange={(e) => handleCustomHoursChange(Number(e.target.value))}
                className="w-full accent-indigo-500 cursor-pointer h-2"
              />
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                <span>1 h/d</span>
                <span>8 h/d</span>
                <span>{MAX_ACHIEVABLE_DAILY_HOURS} h/d</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => setShowRawXp((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer transition"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showRawXp ? "rotate-180" : ""}`}
                />
                Optional: Enter exact total XP goal
              </button>
              {showRawXp && (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Exact total XP goal"
                    value={rawXpDraft}
                    onChange={(e) => handleRawXpChange(e.target.value)}
                    placeholder="e.g. 720000"
                    className="flex-1 px-3 py-2.5 min-h-[44px] rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/[0.12] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">XP</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
