import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Compass,
  Flame,
  GraduationCap,
  Layers,
  ListChecks,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Target,
  User,
} from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { GoalPaceSelector, type GoalPaceSelection } from "@/components/GoalPaceSelector";
import {
  calculateGoalXpForDailyHours,
  computeDaysRemaining,
} from "@/lib/goalPresets";
import type {
  GoalMode,
  StudentClassOption,
  TargetExamOption,
} from "@/lib/sync/reconciliation";

interface NewUserOnboardingWizardProps {
  onCompleteWithTour: () => void;
  onCompleteSkipTour: () => void;
}

const TOTAL_STEPS = 6;

const STEP_LABELS = [
  "Profile",
  "Rules",
  "Class",
  "Exam",
  "Timeline",
  "Daily Pace",
] as const;

const CLASS_OPTIONS: { value: StudentClassOption; title: string; subtitle: string }[] = [
  { value: "10th", title: "Class 10th", subtitle: "Foundation & boards" },
  { value: "11th", title: "Class 11th", subtitle: "Full core track" },
  { value: "12th", title: "Class 12th", subtitle: "Boards & sprint" },
  { value: "Dropper", title: "Dropper", subtitle: "Dedicated year" },
];

const EXAM_OPTIONS: {
  value: TargetExamOption;
  title: string;
  tag: string;
  subtitle: string;
}[] = [
  {
    value: "JEE",
    title: "JEE",
    tag: "Main & Advanced",
    subtitle: "Physics · Chemistry · Mathematics",
  },
  {
    value: "NEET",
    title: "NEET",
    tag: "UG Entrance",
    subtitle: "Physics · Chemistry · Biology",
  },
];

const HOUSE_RULES = [
  {
    id: "honest",
    icon: ShieldCheck,
    accent: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
    title: "Log honestly",
    body: "XP and diagnostics only help when they reflect real focused hours and questions solved.",
  },
  {
    id: "consistency",
    icon: Flame,
    accent: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
    title: "Protect daily consistency",
    body: "Show up every day. Even a short 1–2 hour revision protects your streak and builds lasting momentum.",
  },
  {
    id: "tasks",
    icon: ListChecks,
    accent: "text-sky-600 dark:text-sky-400 bg-sky-500/10",
    title: "Log every task & session cleanly",
    body: "Check off tasks, lectures, and PYQs as you finish them so Tracker 360 and your pace bar stay exact.",
  },
  {
    id: "sleep",
    icon: Moon,
    accent: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10",
    title: "Log sleep & recovery honestly",
    body: "Record sleep and screen time during rollover — rest protects memory retention and exam accuracy.",
  },
  {
    id: "backlog",
    icon: Layers,
    accent: "text-teal-600 dark:text-teal-400 bg-teal-500/10",
    title: "Clear backlogs steadily",
    body: "Tackle pending chapters in scheduled daily blocks instead of piling on new work and burning out.",
  },
  {
    id: "privacy",
    icon: Lock,
    accent: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/15",
    title: "Auto-saved & used only for your analysis",
    body: "Everything you log is saved automatically and used solely to analyze your own performance — no worries, your data stays private to you.",
    highlight: true,
  },
] as const;

function buildQuickDatePresets(): { label: string; iso: string }[] {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const nextJan = new Date(year + 1, 0, 31);
  const nextApr = new Date(month >= 3 ? year + 1 : year, 3, 1);
  const plus6Months = new Date(year, month + 6, Math.min(now.getDate(), 28));

  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  return [
    { label: "In 6 months", iso: fmt(plus6Months) },
    { label: `Jan ${nextJan.getFullYear()}`, iso: fmt(nextJan) },
    { label: `Apr ${nextApr.getFullYear()}`, iso: fmt(nextApr) },
  ];
}

function formatReadableDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function NewUserOnboardingWizard({
  onCompleteWithTour,
  onCompleteSkipTour,
}: NewUserOnboardingWizardProps) {
  const {
    firebaseUser,
    playerName,
    xp,
    studentClass: existingClass,
    targetExam: existingExam,
    class11EndDate: existingEndDate,
    dailyGoalHours: existingDailyHours,
    goalMode: existingGoalMode,
    completeOnboarding,
  } = useAppContext();

  const [step, setStep] = useState<number>(1);
  const [direction, setDirection] = useState<number>(1);
  const [finished, setFinished] = useState<boolean>(false);

  const initialName = (() => {
    if (playerName && playerName !== "Player 1" && playerName !== "Student") {
      return playerName;
    }
    if (firebaseUser?.displayName?.trim()) {
      return firebaseUser.displayName.trim().slice(0, 40);
    }
    return "";
  })();

  const [nameInput, setNameInput] = useState<string>(initialName);
  const [selectedClass, setSelectedClass] = useState<StudentClassOption>(
    existingClass || "11th"
  );
  const [selectedExam, setSelectedExam] = useState<TargetExamOption>(
    existingExam || "JEE"
  );
  const [endDateInput, setEndDateInput] = useState<string>(
    existingEndDate ? existingEndDate.split("T")[0] : ""
  );
  const [goalSelection, setGoalSelection] = useState<GoalPaceSelection>(() => {
    const hrs = existingDailyHours && existingDailyHours >= 1 ? existingDailyHours : 8;
    const days = computeDaysRemaining(existingEndDate || null);
    return {
      dailyGoalHours: hrs,
      goalMode: (existingGoalMode === "custom" ? "custom" : "preset") as GoalMode,
      goalXp: calculateGoalXpForDailyHours(hrs, days, xp || 0),
    };
  });

  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const quickPresets = useMemo(() => buildQuickDatePresets(), []);
  const effectiveDaysLeft = useMemo(
    () => computeDaysRemaining(endDateInput || null),
    [endDateInput]
  );

  // Keep default XP goal aligned if user changes end date while on preset mode
  useEffect(() => {
    setGoalSelection((prev) => {
      const nextXp = calculateGoalXpForDailyHours(prev.dailyGoalHours, effectiveDaysLeft, xp || 0);
      if (prev.goalMode === "preset" && prev.goalXp !== nextXp) {
        return { ...prev, goalXp: nextXp };
      }
      return prev;
    });
  }, [effectiveDaysLeft, xp]);

  // Reset scroll to top and focus active step heading for smooth step changes
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
    const id = setTimeout(() => {
      headingRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(id);
  }, [step, finished]);

  const trimmedName = nameInput.trim();
  const isNameValid = trimmedName.length >= 2 && trimmedName.length <= 40;
  const initials = trimmedName
    ? trimmedName
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || "")
        .join("")
    : "";

  const canAdvance = step === 1 ? isNameValid : true;

  const handleFinishSetup = () => {
    completeOnboarding({
      playerName: trimmedName || "Aspirant",
      studentClass: selectedClass,
      targetExam: selectedExam,
      class11EndDate: endDateInput ? endDateInput : null,
      dailyGoalHours: goalSelection.dailyGoalHours,
      goalMode: goalSelection.goalMode,
      totalXpGoal: goalSelection.goalXp,
    });
    setDirection(1);
    setFinished(true);
  };

  const handleNext = () => {
    if (!canAdvance) return;
    if (step < TOTAL_STEPS) {
      setDirection(1);
      setStep((s) => s + 1);
    } else {
      handleFinishSetup();
    }
  };

  const handleBack = () => {
    if (step > 1 && !finished) {
      setDirection(-1);
      setStep((s) => s - 1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (finished) return;
    if (e.key === "Enter") {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "TEXTAREA" || tag === "BUTTON") return;
      if (canAdvance) {
        e.preventDefault();
        handleNext();
      }
    }
  };

  const stepVariants = {
    enter: (dir: number) => ({
      opacity: 0,
      x: dir > 0 ? 18 : -18,
    }),
    center: {
      opacity: 1,
      x: 0,
    },
    exit: (dir: number) => ({
      opacity: 0,
      x: dir > 0 ? -14 : 14,
    }),
  };

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-wizard-title"
      onKeyDown={handleKeyDown}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-[600px] my-auto rounded-3xl bg-white dark:bg-[#0B1120] border border-slate-200/90 dark:border-white/[0.1] shadow-[0_32px_90px_-16px_rgba(2,6,23,0.65)] overflow-hidden flex flex-col max-h-[88dvh]"
      >
        {/* Subtle ambient top sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(ellipse_75%_65%_at_50%_-15%,rgba(16,185,129,0.14),transparent)] dark:bg-[radial-gradient(ellipse_75%_65%_at_50%_-15%,rgba(16,185,129,0.16),transparent)]"
        />

        {/* Top Progress Header */}
        <header className="relative px-4 sm:px-7 pt-4 sm:pt-5 pb-3.5 sm:pb-4 border-b border-slate-200/70 dark:border-white/[0.07] shrink-0">
          <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
                {finished ? "Ready" : `Step ${step} / ${TOTAL_STEPS}`}
              </span>
              {!finished && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {STEP_LABELS[step - 1]}
                  </span>
                </>
              )}
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              {finished ? "100%" : `${Math.round((step / TOTAL_STEPS) * 100)}%`}
            </span>
          </div>

          {/* Segmented progress rail */}
          <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
            {STEP_LABELS.map((label, idx) => {
              const sNum = idx + 1;
              const filled = finished || sNum <= step;
              const current = !finished && sNum === step;
              return (
                <div
                  key={label}
                  className="h-1 rounded-full bg-slate-200/80 dark:bg-white/[0.08] overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ease-out ${
                      filled
                        ? current
                          ? "w-full bg-emerald-500"
                          : "w-full bg-emerald-500/75"
                        : "w-0 bg-emerald-500"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </header>

        {/* Scrollable Step Content */}
        <div
          ref={scrollBodyRef}
          className="relative px-4 sm:px-7 py-4 sm:py-6 overflow-y-auto overscroll-contain flex-1"
        >
          <AnimatePresence mode="wait" custom={direction}>
            {finished ? (
              <motion.div
                key="onboarding-complete"
                custom={direction}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="text-center py-2 sm:py-4 space-y-6"
              >
                <div className="space-y-3">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 mx-auto rounded-2xl bg-emerald-500/12 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Sparkles className="w-6 h-6 sm:w-7 sm:h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h2
                      id="onboarding-wizard-title"
                      ref={headingRef}
                      tabIndex={-1}
                      className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance"
                    >
                      Welcome in, {trimmedName || "Aspirant"}
                    </h2>
                    <p className="text-[13px] sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                      Your study command center is calibrated and saving automatically. Take a quick 12-step tour to explore every tab — including previews of locked features.
                    </p>
                  </div>
                </div>

                {/* Single clean summary strip */}
                <div className="grid grid-cols-3 divide-x divide-slate-200/80 dark:divide-white/[0.08] rounded-2xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] py-3.5 px-2">
                  <div className="px-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                      Track
                    </div>
                    <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                      {selectedExam}
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                      Class
                    </div>
                    <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                      {selectedClass}
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                      Daily Pace
                    </div>
                    <div className="text-sm sm:text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                      {goalSelection.dailyGoalHours.toFixed(1)} h/d
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1 pb-[env(safe-area-inset-bottom)]">
                  <button
                    type="button"
                    onClick={onCompleteWithTour}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.985] text-white text-sm font-semibold shadow-sm shadow-emerald-900/20 transition cursor-pointer"
                  >
                    <Compass className="w-4 h-4" />
                    Start 12-Step Tour
                  </button>
                  <button
                    type="button"
                    onClick={onCompleteSkipTour}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-200 text-sm font-semibold transition cursor-pointer"
                  >
                    Go to Dashboard
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={`step-${step}`}
                custom={direction}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {step === 1 && (
                  <div className="space-y-5 sm:space-y-6">
                    <div className="space-y-1.5 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
                        <User className="w-3.5 h-3.5" />
                        Welcome to LevelUp
                      </div>
                      <h2
                        id="onboarding-wizard-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance leading-tight"
                      >
                        What should we call you?
                      </h2>
                      <p className="text-[13px] sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto sm:mx-0">
                        Used on your dashboard greeting, daily study logs, and personal performance briefings.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <label
                        htmlFor="onboarding-player-name"
                        className="block text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400"
                      >
                        Display Name
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="onboarding-player-name"
                          type="text"
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          maxLength={40}
                          autoFocus
                          placeholder="e.g. Aarav"
                          className="w-full pl-4 pr-14 py-3.5 min-h-[52px] rounded-2xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.12] text-base font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition"
                        />
                        {initials && (
                          <span
                            aria-hidden="true"
                            className="absolute right-2.5 w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center"
                          >
                            {initials}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 px-0.5">
                        <span className={nameInput.length > 0 && !isNameValid ? "text-amber-600 dark:text-amber-400" : ""}>
                          {nameInput.length > 0 && !isNameValid
                            ? "Enter at least 2 characters."
                            : "Press Enter or tap Continue when ready."}
                        </span>
                        <span className="tabular-nums">{trimmedName.length}/40</span>
                      </div>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-4 sm:space-y-5">
                    <div className="space-y-1.5 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-amber-600 dark:text-amber-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Ground rules
                      </div>
                      <h2
                        id="onboarding-wizard-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance leading-tight"
                      >
                        Six habits that make this work
                      </h2>
                      <p className="text-[13px] sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto sm:mx-0">
                        A quick promise between you and your future exam score.
                      </p>
                    </div>

                    <div className="divide-y divide-slate-200/70 dark:divide-white/[0.07] rounded-2xl border border-slate-200/80 dark:border-white/[0.09] overflow-hidden bg-slate-50/40 dark:bg-white/[0.02]">
                      {HOUSE_RULES.map((rule) => {
                        const Icon = rule.icon;
                        const isHighlight = "highlight" in rule && rule.highlight;
                        return (
                          <div
                            key={rule.id}
                            className={`px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-start gap-3 ${
                              isHighlight
                                ? "bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08]"
                                : ""
                            }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${rule.accent}`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="space-y-0.5 min-w-0">
                              <h3 className="text-[13.5px] sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                                {rule.title}
                              </h3>
                              <p className="text-[12px] sm:text-[12.5px] text-slate-600 dark:text-slate-400 leading-relaxed">
                                {rule.body}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-5">
                    <div className="space-y-1.5 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-indigo-600 dark:text-indigo-400">
                        <GraduationCap className="w-3.5 h-3.5" />
                        Academic stage
                      </div>
                      <h2
                        id="onboarding-wizard-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance leading-tight"
                      >
                        Which class are you in?
                      </h2>
                      <p className="text-[13px] sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto sm:mx-0">
                        Personalizes your dashboard labels, pace benchmarks, and mentor briefings.
                      </p>
                    </div>

                    <div
                      className="grid grid-cols-2 gap-2.5 sm:gap-3"
                      role="radiogroup"
                      aria-label="Current class"
                    >
                      {CLASS_OPTIONS.map((opt) => {
                        const active = selectedClass === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setSelectedClass(opt.value)}
                            className={`p-3.5 sm:p-4 min-h-[84px] rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 active:scale-[0.99] ${
                              active
                                ? "bg-indigo-500/10 border-indigo-500 ring-1 ring-indigo-500/25"
                                : "bg-slate-50/70 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.09] hover:border-indigo-500/45"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 w-full">
                              <span className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
                                {opt.title}
                              </span>
                              <span
                                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition ${
                                  active
                                    ? "border-indigo-500 bg-indigo-500 text-white"
                                    : "border-slate-300 dark:border-slate-600"
                                }`}
                              >
                                {active && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                            </div>
                            <span className="text-[11.5px] sm:text-xs text-slate-500 dark:text-slate-400">
                              {opt.subtitle}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[12px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1 border-t border-slate-200/60 dark:border-white/[0.06]">
                      The built-in chapter checklist starts with Class 11 core chapters — you can add custom chapters and tasks for any class anytime.
                    </p>
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-5">
                    <div className="space-y-1.5 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
                        <Target className="w-3.5 h-3.5" />
                        Target exam
                      </div>
                      <h2
                        id="onboarding-wizard-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance leading-tight"
                      >
                        What exam are you preparing for?
                      </h2>
                      <p className="text-[13px] sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto sm:mx-0">
                        Tailors countdown reminders, guidance tone, and subject balance analysis.
                      </p>
                    </div>

                    <div
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3"
                      role="radiogroup"
                      aria-label="Target exam"
                    >
                      {EXAM_OPTIONS.map((opt) => {
                        const active = selectedExam === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setSelectedExam(opt.value)}
                            className={`p-4 sm:p-5 min-h-[104px] rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-3 active:scale-[0.99] ${
                              active
                                ? "bg-emerald-500/10 border-emerald-500 ring-1 ring-emerald-500/25"
                                : "bg-slate-50/70 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/[0.09] hover:border-emerald-500/45"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 w-full">
                              <div>
                                <div className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                                  {opt.title}
                                </div>
                                <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-emerald-600 dark:text-emerald-400 mt-0.5">
                                  {opt.tag}
                                </div>
                              </div>
                              <span
                                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition ${
                                  active
                                    ? "border-emerald-500 bg-emerald-500 text-white"
                                    : "border-slate-300 dark:border-slate-600"
                                }`}
                              >
                                {active && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {opt.subtitle}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {selectedExam === "NEET" && (
                      <p className="text-[12px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5 leading-relaxed">
                        Biology syllabus chapters are coming soon — Physics and Chemistry are ready now, and you can log Biology tasks manually.
                      </p>
                    )}
                  </div>
                )}

                {step === 5 && (
                  <div className="space-y-5">
                    <div className="space-y-1.5 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-cyan-600 dark:text-cyan-400">
                        <Calendar className="w-3.5 h-3.5" />
                        Timeline
                      </div>
                      <h2
                        id="onboarding-wizard-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance leading-tight"
                      >
                        Target syllabus completion date
                      </h2>
                      <p className="text-[13px] sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto sm:mx-0">
                        Drives your countdown bar and daily pace calculation. You can edit or skip this anytime.
                      </p>
                    </div>

                    <div className="space-y-3.5">
                      <input
                        id="onboarding-end-date"
                        type="date"
                        aria-label="Syllabus end date"
                        value={endDateInput}
                        onChange={(e) => setEndDateInput(e.target.value)}
                        className="w-full px-4 py-3.5 min-h-[52px] rounded-2xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.12] text-base font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 transition"
                      />

                      <div className="flex flex-wrap gap-2">
                        {quickPresets.map((preset) => {
                          const active = endDateInput === preset.iso;
                          return (
                            <button
                              key={preset.iso}
                              type="button"
                              onClick={() => setEndDateInput(preset.iso)}
                              className={`px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-semibold transition cursor-pointer ${
                                active
                                  ? "bg-cyan-500/12 border-cyan-500 text-cyan-700 dark:text-cyan-300"
                                  : "bg-slate-50/80 dark:bg-white/[0.03] border-slate-200 dark:border-white/[0.09] text-slate-700 dark:text-slate-300 hover:border-cyan-500/45"
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                        {endDateInput && (
                          <button
                            type="button"
                            onClick={() => setEndDateInput("")}
                            className="px-3 py-2 min-h-[40px] rounded-xl text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer transition"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      <div className="rounded-2xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] px-4 py-3 flex items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                            {endDateInput ? "Countdown preview" : "Default horizon"}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                            {endDateInput
                              ? `Until ${formatReadableDate(endDateInput)}`
                              : "Pick a date anytime in Settings"}
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <span className="text-xl sm:text-2xl font-bold font-mono text-cyan-600 dark:text-cyan-400">
                            {effectiveDaysLeft}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 ml-1">
                            days
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {step === 6 && (
                  <div className="space-y-3.5 sm:space-y-4">
                    <div className="space-y-1 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
                        <Flame className="w-3.5 h-3.5" />
                        Daily commitment
                      </div>
                      <h2
                        id="onboarding-wizard-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white focus:outline-none text-balance leading-tight"
                      >
                        Pick your daily study pace
                      </h2>
                      <p className="text-[12.5px] sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto sm:mx-0">
                        Choose a realistic preset or customize 1–16 hours/day.
                      </p>
                    </div>

                    <GoalPaceSelector
                      endDate={endDateInput || null}
                      currentXp={xp || 0}
                      totalXpGoal={goalSelection.goalXp}
                      dailyGoalHours={goalSelection.dailyGoalHours}
                      goalMode={goalSelection.goalMode}
                      compact
                      onSelect={setGoalSelection}
                    />
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Navigation */}
        {!finished && (
          <footer className="relative px-4 sm:px-7 py-3.5 border-t border-slate-200/70 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBack}
              disabled={step === 1}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 min-h-[44px] rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {step === 5 && (
                <button
                  type="button"
                  onClick={() => {
                    setEndDateInput("");
                    setDirection(1);
                    setStep(6);
                  }}
                  className="px-3 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                >
                  Skip
                </button>
              )}
              <button
                type="button"
                onClick={handleNext}
                disabled={!canAdvance}
                className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.985] disabled:opacity-40 disabled:pointer-events-none text-white text-sm font-semibold shadow-sm shadow-emerald-900/20 transition cursor-pointer"
              >
                <span>{step === TOTAL_STEPS ? "Finish Setup" : "Continue"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </footer>
        )}
      </motion.div>
    </div>
  );
}
