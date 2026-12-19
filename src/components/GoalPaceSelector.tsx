import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, SlidersHorizontal, Zap } from "lucide-react";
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
        className={`w-full text-left rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 active:scale-[0.99] ${
          compact ? "p-3.5" : "p-4 md:p-5"
        } ${
          isEightHourSelected
            ? "bg-emerald-500/10 border-emerald-500 text-slate-900 dark:text-white ring-1 ring-emerald-500/30"
            : "bg-slate-50/75 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.09] hover:border-emerald-500/50 text-slate-700 dark:text-slate-300"
        }`}
      >
        <div className="flex items-start sm:items-center gap-3">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              isEightHourSelected
                ? "bg-emerald-500 text-white"
                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            <Zap className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
                {recommendedCard.title} Target
              </span>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {recommendedCard.difficultyLabel} · Recommended
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
              {daysRemaining} days until {formattedExamDate} · {recommendedCard.dailyXp.toLocaleString()} XP/day
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-10 sm:pl-0">
          <div className="sm:text-right tabular-nums">
            <div className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
              {(recommendedCard.goalXp / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k XP
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {recommendedCard.totalHoursRemaining.toLocaleString()}h total
            </div>
          </div>
          <div
            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
              isEightHourSelected
                ? "border-emerald-500 bg-emerald-500 text-white"
                : "border-slate-300 dark:border-slate-700"
            }`}
          >
            {isEightHourSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
          </div>
        </div>
      </button>

      {/* Achievable Pace Grid + Custom Card */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Other daily paces ({daysRemaining} days left)
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Active:{" "}
            <strong
              className={
                exceedsMaxLimit
                  ? "text-rose-500"
                  : "text-emerald-600 dark:text-emerald-400"
              }
            >
              {isCustomSelected ? clampedCustomHours.toFixed(1) : currentRequiredDaily.toFixed(1)} h/d
            </strong>{" "}
            · Max {MAX_ACHIEVABLE_DAILY_HOURS} h/d
          </span>
        </div>

        <div
          className={`grid gap-2.5 ${
            compact
              ? "grid-cols-2 sm:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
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
                className={`text-left rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-h-[44px] active:scale-[0.99] ${
                  compact ? "p-2.5 sm:p-3" : "p-4"
                } ${
                  isSelected
                    ? style.selectedCard
                    : `bg-slate-50/75 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.09] ${style.hoverBorder} text-slate-700 dark:text-slate-300`
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {card.difficultyLabel}
                    </span>
                    <div
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        isSelected
                          ? style.checkRing
                          : "border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white">
                      {card.hoursPerDay} h/d
                    </span>
                    <span className={`text-xs sm:text-sm font-bold font-mono ${style.accentText}`}>
                      {(card.goalXp / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                    </span>
                  </div>
                  {!compact && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {card.subtitle}
                    </p>
                  )}
                </div>
                {!compact && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800/80 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{card.totalHoursRemaining.toLocaleString()}h total</span>
                    <span>{card.dailyXp.toLocaleString()} XP/d</span>
                  </div>
                )}
              </button>
            );
          })}

          {/* Custom Pace Card */}
          <button
            type="button"
            role="radio"
            aria-checked={isCustomSelected}
            onClick={handleCustomToggle}
            className={`text-left rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 min-h-[44px] active:scale-[0.99] ${
              compact ? "p-3 col-span-2 sm:col-span-3" : "p-4"
            } ${
              isCustomSelected
                ? "bg-indigo-500/10 border-indigo-500 ring-1 ring-indigo-500/25"
                : "bg-slate-50/75 dark:bg-white/[0.03] border-dashed border-slate-300 dark:border-white/15 hover:border-indigo-500/55 text-slate-700 dark:text-slate-300"
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                  <SlidersHorizontal className="w-3 h-3" />
                  Custom Pace
                </span>
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    isCustomSelected
                      ? "border-indigo-500 bg-indigo-500 text-white"
                      : "border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {isCustomSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </div>
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white">
                  {clampedCustomHours.toFixed(1)} h/d
                </span>
                <span className="text-xs sm:text-sm font-bold font-mono text-indigo-600 dark:text-indigo-400">
                  {(customGoalXp / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k XP
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Pick any daily target from 1 to {MAX_ACHIEVABLE_DAILY_HOURS} hours (0.5h steps).
              </p>
            </div>
          </button>
        </div>

        {/* Custom Editor Panel */}
        {isCustomSelected && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50/85 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.09] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="custom-daily-hours-slider"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Daily study hours target
              </label>
              <div className="flex items-center gap-2 tabular-nums">
                <input
                  type="number"
                  aria-label="Custom daily study hours"
                  min={1}
                  max={MAX_ACHIEVABLE_DAILY_HOURS}
                  step={0.5}
                  value={clampedCustomHours}
                  onChange={(e) => handleCustomHoursChange(Number(e.target.value))}
                  className="w-20 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white text-right focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">h/day</span>
              </div>
            </div>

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

            <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
              <span>{customDailyXp.toLocaleString()} XP/day</span>
              <span>{customTotalHours.toLocaleString()}h total over {daysRemaining}d</span>
              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                Goal: {customGoalXp.toLocaleString()} XP
              </span>
            </div>

            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => setShowRawXp((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer transition"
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
                    className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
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
