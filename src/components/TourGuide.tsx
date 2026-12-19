import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Lock,
  Sparkles,
  X,
} from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { getActiveTourCompletedKey } from "@/lib/utils";
import { hasMeaningfulUserData } from "@/lib/sync/reconciliation";

export interface GuidedTourStepDef {
  id: string;
  tab: string;
  targetStepId?: string;
  targetSelector?: string;
  title: string;
  description: string;
  unlockLevel?: number;
  lockedTitle?: string;
  lockedDescription?: string;
  position?: "top" | "bottom" | "left" | "right";
}

export const GUIDED_TOUR_STEPS: readonly GuidedTourStepDef[] = [
  {
    id: "tour-dashboard-timer",
    tab: "dashboard",
    targetStepId: "dashboard-log",
    title: "Countdown & Pace Bar",
    description:
      "Tracks days left to your target date and compares daily output against the pace needed to finish on time.",
    position: "bottom",
  },
  {
    id: "tour-dashboard-player",
    tab: "dashboard",
    targetStepId: "dashboard-player",
    title: "XP, Level & Streak Hub",
    description:
      "Every logged hour, completed task, and solved question builds your XP, rank, and daily streak consistency.",
    position: "bottom",
  },
  {
    id: "tour-dashboard-tasks",
    tab: "dashboard",
    targetStepId: "dashboard-tasks",
    title: "Daily Study Console",
    description:
      "Log study sessions, manage today's tasks, and check off high-priority goals right from your command center.",
    position: "top",
  },
  {
    id: "tour-syllabus",
    tab: "syllabus",
    targetStepId: "syllabus-tracker",
    title: "Syllabus Mastery Tracker",
    description:
      "Update lectures, PYQs, accuracy, and chapter status across subjects to spot weak areas immediately.",
    position: "bottom",
  },
  {
    id: "tour-tracker360",
    tab: "backlog",
    title: "Tracker 360 & Backlog Roadmap",
    description:
      "Build a deadline-driven catch-up plan that turns pending chapters into manageable daily tasks.",
  },
  {
    id: "tour-analytics",
    tab: "analytics",
    targetStepId: "analytics-tracker",
    title: "Analytics & Coach Insights",
    description:
      "Spot accuracy trends, subject balance, sleep vs output patterns, and your optional coach intake survey.",
    position: "bottom",
  },
  {
    id: "tour-history",
    tab: "history",
    targetStepId: "history-intro",
    title: "History & Consistency Archive",
    description:
      "Revisit every logged day, verdict, and streak milestone to see how your discipline compounds over time.",
    position: "bottom",
  },
  {
    id: "tour-locked-quests",
    tab: "quests",
    targetStepId: "missions-intro",
    unlockLevel: 3,
    title: "Missions & Side Quests",
    description:
      "Complete focused daily and weekly challenges for bonus XP bursts when you want extra momentum.",
    lockedTitle: "Missions · Unlocks at Level 3",
    lockedDescription:
      "Reach Level 3 to unlock bonus daily challenges and side quests that reward extra XP during long study blocks.",
    position: "bottom",
  },
  {
    id: "tour-locked-protocols",
    tab: "protocols",
    targetStepId: "protocols-intro",
    unlockLevel: 4,
    title: "Daily Protocols & Habits",
    description:
      "Track core routines like sleep, screen limits, and revision habits so energy stays high through exam season.",
    lockedTitle: "Protocols · Unlocks at Level 4",
    lockedDescription:
      "Reach Level 4 to unlock habit chains, sleep & screen-time guardrails, and daily discipline checklists.",
    position: "bottom",
  },
  {
    id: "tour-locked-store",
    tab: "store",
    targetStepId: "store-intro",
    unlockLevel: 8,
    title: "XP Store & Rewards",
    description:
      "Redeem earned XP for profile titles, visual auras, and intentional rest rewards without hurting progression.",
    lockedTitle: "Reward Store · Unlocks at Level 8",
    lockedDescription:
      "Reach Level 8 to redeem study effort for custom rewards, profile titles, and visual upgrades.",
    position: "bottom",
  },
  {
    id: "tour-ai-mentor",
    tab: "dashboard",
    targetSelector: "#floating-ai-mentor-btn",
    title: "AI Study Mentor",
    description:
      "Tap this floating button anytime for guidance grounded in your real study hours, backlog, accuracy, and sleep.",
    position: "top",
  },
  {
    id: "tour-settings",
    tab: "settings",
    title: "Settings, Goals & Backups",
    description:
      "Update your class, exam, daily pace (including Custom hours), cloud backups, or replay this tour anytime.",
  },
] as const;

type TourNavigator = (tab: string) => void;

interface TourContextType {
  activeStep: string | null;
  setActiveStep: (step: string | null) => void;
  markCompleted: (step: string) => void;
  hasCompleted: (step: string) => boolean;
  stepData: any;
  setStepData: (data: any) => void;
  activeRef: React.RefObject<HTMLDivElement | null> | null;
  setActiveRef: (ref: React.RefObject<HTMLDivElement | null> | null) => void;
  isGuidedTourActive: boolean;
  startFullTour: () => void;
  skipFullTour: () => void;
  markAllTourCompleted: () => void;
  registerNavigator: (nav: TourNavigator | null) => void;
}

const TourContext = createContext<TourContextType | undefined>(undefined);

function readCompletedMap(uid?: string | null): Record<string, boolean> {
  try {
    if (typeof window === "undefined") return {};
    const scopedKey = getActiveTourCompletedKey(uid);
    const saved =
      localStorage.getItem(scopedKey) ||
      (!uid ? localStorage.getItem("app_tour_completed") : null);
    if (!saved) return {};
    const parsed = JSON.parse(saved);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function writeCompletedMap(map: Record<string, boolean>, uid?: string | null) {
  try {
    if (typeof window === "undefined") return;
    localStorage.setItem(getActiveTourCompletedKey(uid), JSON.stringify(map));
  } catch {}
}

function scrollElementForTour(el: HTMLElement) {
  if (typeof window === "undefined") return;
  const mobile = window.innerWidth < 640;
  if (!mobile) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  // On mobile, anchor the spotlighted card near the upper viewport so it stays clearly visible above the compact bottom sheet.
  const rect = el.getBoundingClientRect();
  const topOffset = 68;
  const targetY = Math.max(0, window.scrollY + rect.top - topOffset);
  window.scrollTo({ top: targetY, behavior: "smooth" });
}

export function TourProvider({ children }: { children: ReactNode }) {
  const {
    firebaseUser,
    isLoaded,
    level,
    xp,
    history,
    todos,
    questionsSolved,
    streakDays,
    practiceSessions,
    onboardingCompleted,
  } = useAppContext();

  const uid = firebaseUser?.uid || null;
  const navigatorRef = useRef<TourNavigator | null>(null);
  const stepNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [stepData, setStepData] = useState<any>(null);
  const [activeRef, setActiveRef] = useState<React.RefObject<HTMLDivElement | null> | null>(null);
  const [guidedIndex, setGuidedIndex] = useState<number | null>(null);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );

  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(() =>
    readCompletedMap(uid)
  );

  // Sync completed steps whenever signed-in UID changes
  useEffect(() => {
    setCompletedSteps(readCompletedMap(uid));
  }, [uid]);

  // Never show the legacy tour to returning users who already have meaningful data
  useEffect(() => {
    if (!isLoaded) return;
    const key = getActiveTourCompletedKey(uid);
    let existingRaw: string | null = null;
    try {
      existingRaw = localStorage.getItem(key);
    } catch {}
    if (existingRaw) return;

    const isReturningUser =
      onboardingCompleted ||
      hasMeaningfulUserData({
        xp,
        level,
        history,
        todos,
        questionsSolved,
        streakDays,
        practiceSessions,
      });

    if (isReturningUser) {
      const done: Record<string, boolean> = { __full_tour_done__: true };
      for (const s of GUIDED_TOUR_STEPS) {
        done[s.id] = true;
        if (s.targetStepId) done[s.targetStepId] = true;
      }
      setCompletedSteps(done);
      writeCompletedMap(done, uid);
    }
  }, [isLoaded, uid, onboardingCompleted, xp, level, history, todos, questionsSolved, streakDays, practiceSessions]);

  // Track responsive mobile breakpoint for bottom-sheet layout
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Cleanup any pending navigation timer on unmount
  useEffect(() => {
    return () => {
      if (stepNavTimerRef.current) {
        clearTimeout(stepNavTimerRef.current);
        stepNavTimerRef.current = null;
      }
    };
  }, []);

  const registerNavigator = useCallback((nav: TourNavigator | null) => {
    navigatorRef.current = nav;
  }, []);

  const markCompleted = useCallback(
    (step: string) => {
      setCompletedSteps((prev) => {
        const next = { ...prev, [step]: true };
        writeCompletedMap(next, uid);
        return next;
      });
      setActiveStep((curr) => (curr === step ? null : curr));
    },
    [uid]
  );

  const markAllTourCompleted = useCallback(() => {
    const done: Record<string, boolean> = { ...completedSteps, __full_tour_done__: true };
    for (const s of GUIDED_TOUR_STEPS) {
      done[s.id] = true;
      if (s.targetStepId) done[s.targetStepId] = true;
    }
    setCompletedSteps(done);
    writeCompletedMap(done, uid);
    setGuidedIndex(null);
    setActiveStep(null);
    setTargetRect(null);
  }, [completedSteps, uid]);

  const hasCompleted = useCallback(
    (step: string) => !!completedSteps[step],
    [completedSteps]
  );

  const isGuidedTourActive = guidedIndex !== null;
  const currentGuidedDef =
    guidedIndex !== null ? GUIDED_TOUR_STEPS[guidedIndex] || null : null;

  const isCurrentStepLockedPreview = Boolean(
    currentGuidedDef?.unlockLevel && (level || 1) < currentGuidedDef.unlockLevel
  );

  const goToGuidedIndex = useCallback(
    (index: number) => {
      if (stepNavTimerRef.current) {
        clearTimeout(stepNavTimerRef.current);
        stepNavTimerRef.current = null;
      }

      if (index < 0 || index >= GUIDED_TOUR_STEPS.length) {
        markAllTourCompleted();
        return;
      }

      const def = GUIDED_TOUR_STEPS[index];
      const lockedPreview = Boolean(def.unlockLevel && (level || 1) < def.unlockLevel);

      setGuidedIndex(index);
      setTargetRect(null);

      if (lockedPreview) {
        setActiveStep(null);
        return;
      }

      navigatorRef.current?.(def.tab);

      stepNavTimerRef.current = setTimeout(() => {
        if (def.targetStepId) {
          setActiveStep(def.targetStepId);
        } else {
          setActiveStep(null);
        }
        if (def.targetSelector && typeof document !== "undefined") {
          const el = document.querySelector(def.targetSelector) as HTMLElement | null;
          if (el) {
            setTargetRect(el.getBoundingClientRect());
          }
        }
      }, 220);
    },
    [level, markAllTourCompleted]
  );

  const startFullTour = useCallback(() => {
    goToGuidedIndex(0);
  }, [goToGuidedIndex]);

  const skipFullTour = useCallback(() => {
    markAllTourCompleted();
  }, [markAllTourCompleted]);

  // Keyboard navigation: Escape closes, Left/Right step during guided tour
  useEffect(() => {
    if (!isGuidedTourActive && !activeStep) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isGuidedTourActive) {
          skipFullTour();
        } else if (activeStep) {
          markCompleted(activeStep);
        }
      } else if (isGuidedTourActive && guidedIndex !== null) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          if (guidedIndex >= GUIDED_TOUR_STEPS.length - 1) {
            markAllTourCompleted();
          } else {
            goToGuidedIndex(guidedIndex + 1);
          }
        } else if (e.key === "ArrowLeft" && guidedIndex > 0) {
          e.preventDefault();
          goToGuidedIndex(guidedIndex - 1);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isGuidedTourActive,
    guidedIndex,
    activeStep,
    skipFullTour,
    markCompleted,
    markAllTourCompleted,
    goToGuidedIndex,
  ]);

  // Measure target rect for spotlighted element (TourStep ref OR CSS selector)
  useEffect(() => {
    if (!isGuidedTourActive && !activeStep) {
      setTargetRect(null);
      return;
    }

    const measure = () => {
      if (currentGuidedDef && isCurrentStepLockedPreview) {
        setTargetRect(null);
        return;
      }
      if (activeRef?.current) {
        setTargetRect(activeRef.current.getBoundingClientRect());
        return;
      }
      if (currentGuidedDef?.targetSelector && typeof document !== "undefined") {
        const el = document.querySelector(currentGuidedDef.targetSelector) as HTMLElement | null;
        if (el) {
          setTargetRect(el.getBoundingClientRect());
          return;
        }
      }
      setTargetRect(null);
    };

    const rafId = requestAnimationFrame(measure);
    const settleTimer = setTimeout(measure, 360);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(settleTimer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [isGuidedTourActive, activeStep, activeRef, currentGuidedDef, isCurrentStepLockedPreview]);

  const contextValue = useMemo<TourContextType>(
    () => ({
      activeStep,
      setActiveStep,
      markCompleted,
      hasCompleted,
      stepData,
      setStepData,
      activeRef,
      setActiveRef,
      isGuidedTourActive,
      startFullTour,
      skipFullTour,
      markAllTourCompleted,
      registerNavigator,
    }),
    [
      activeStep,
      markCompleted,
      hasCompleted,
      stepData,
      activeRef,
      isGuidedTourActive,
      startFullTour,
      skipFullTour,
      markAllTourCompleted,
      registerNavigator,
    ]
  );

  // Compute safe desktop tooltip position clamped inside viewport
  const desktopCardStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (isMobile || !targetRect || typeof window === "undefined") {
      return undefined;
    }

    const cardWidth = Math.min(368, window.innerWidth - 32);
    const cardHeight = 224;
    const gap = 16;
    const margin = 16;

    const preferredPos =
      currentGuidedDef?.position || stepData?.position || "bottom";

    let left = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    let top = targetRect.bottom + gap;

    if (preferredPos === "top") {
      top = targetRect.top - cardHeight - gap;
      if (top < margin) top = targetRect.bottom + gap;
    } else if (preferredPos === "bottom") {
      if (top + cardHeight > window.innerHeight - margin) {
        top = targetRect.top - cardHeight - gap;
      }
    } else if (preferredPos === "left") {
      left = targetRect.left - cardWidth - gap;
      top = targetRect.top + targetRect.height / 2 - cardHeight / 2;
    } else if (preferredPos === "right") {
      left = targetRect.right + gap;
      top = targetRect.top + targetRect.height / 2 - cardHeight / 2;
    }

    left = Math.max(margin, Math.min(window.innerWidth - cardWidth - margin, left));
    top = Math.max(margin, Math.min(window.innerHeight - cardHeight - margin, top));

    return {
      position: "fixed",
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
      width: `${Math.round(cardWidth)}px`,
    };
  }, [isMobile, targetRect, currentGuidedDef, stepData]);

  const showOverlay = isGuidedTourActive || Boolean(activeStep && stepData);

  const displayTitle = isGuidedTourActive
    ? isCurrentStepLockedPreview
      ? currentGuidedDef?.lockedTitle || currentGuidedDef?.title
      : currentGuidedDef?.title
    : stepData?.title;

  const displayDescription = isGuidedTourActive
    ? isCurrentStepLockedPreview
      ? currentGuidedDef?.lockedDescription || currentGuidedDef?.description
      : currentGuidedDef?.description
    : stepData?.description;

  const stepNumber = guidedIndex !== null ? guidedIndex + 1 : 1;
  const totalSteps = GUIDED_TOUR_STEPS.length;
  const isLastStep = guidedIndex === totalSteps - 1;
  const progressPct = Math.round((stepNumber / totalSteps) * 100);

  // Render backdrop, selector ring, and tooltip card as SIBLING portals in document.body
  // so the tooltip card (z-[10005]) can NEVER be trapped behind a spotlighted TourStep (z-[9992]).
  const overlayPortals =
    typeof document !== "undefined"
      ? createPortal(
          <>
            {/* Layer 1 (z-[9990]): Darkened scrim backdrop */}
            <AnimatePresence>
              {showOverlay && (
                <motion.div
                  key="guided-tour-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="fixed inset-0 z-[9990] bg-slate-950/65 backdrop-blur-[2px]"
                  aria-hidden="true"
                />
              )}
            </AnimatePresence>

            {/* Layer 2 (z-[9991]): Optional CSS-selector spotlight ring (e.g. AI Mentor FAB) */}
            <AnimatePresence>
              {showOverlay && targetRect && !activeRef?.current && (
                <motion.div
                  key="guided-tour-selector-ring"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="fixed z-[9991] pointer-events-none rounded-2xl ring-[1.5px] ring-emerald-400/95 shadow-[0_0_0_4px_rgba(16,185,129,0.18),0_0_24px_rgba(16,185,129,0.22)] transition-all duration-200"
                  style={{
                    left: Math.max(4, targetRect.left - 5),
                    top: Math.max(4, targetRect.top - 5),
                    width: targetRect.width + 10,
                    height: targetRect.height + 10,
                  }}
                />
              )}
            </AnimatePresence>

            {/* Layer 3 (z-[10005]): Floating tour card — always above spotlighted TourStep (z-[9992]) */}
            <AnimatePresence>
              {showOverlay && (
                <div
                  key="guided-tour-card-layer"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="guided-tour-title"
                  className={
                    isMobile
                      ? "fixed inset-x-2.5 bottom-2.5 z-[10005] pb-[env(safe-area-inset-bottom)] pointer-events-none"
                      : desktopCardStyle
                        ? "z-[10005] pointer-events-none"
                        : "fixed inset-0 z-[10005] flex items-center justify-center p-4 pointer-events-none"
                  }
                  style={!isMobile && desktopCardStyle ? desktopCardStyle : undefined}
                >
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={isGuidedTourActive ? currentGuidedDef?.id : activeStep}
                      initial={{ opacity: 0, y: 12, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.985 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className={`pointer-events-auto relative overflow-hidden ${
                        !isMobile && !desktopCardStyle ? "w-full max-w-md" : "w-full"
                      } rounded-2xl bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xl border border-slate-200/85 dark:border-white/12 shadow-[0_24px_60px_-12px_rgba(2,6,23,0.58)]`}
                    >
                      {/* Slim top progress hairline integrated into card edge */}
                      {isGuidedTourActive && (
                        <div className="w-full h-[3px] bg-slate-200/70 dark:bg-white/[0.07]">
                          <motion.div
                            className="h-full bg-gradient-to-r from-emerald-500 to-teal-400"
                            initial={false}
                            animate={{ width: `${progressPct}%` }}
                            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          />
                        </div>
                      )}

                      <div className={isMobile ? "px-3.5 pt-2.5 pb-3 space-y-2" : "p-5 space-y-3.5"}>
                        {/* Header row */}
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] tabular-nums ${
                              isCurrentStepLockedPreview
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {isCurrentStepLockedPreview ? (
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                            ) : isGuidedTourActive ? (
                              <Compass className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            )}
                            {isGuidedTourActive
                              ? `${stepNumber} of ${totalSteps}${
                                  isCurrentStepLockedPreview ? " · Preview" : ""
                                }`
                              : "Quick Tip"}
                          </span>

                          <button
                            type="button"
                            onClick={
                              isGuidedTourActive
                                ? skipFullTour
                                : () => activeStep && markCompleted(activeStep)
                            }
                            aria-label="Close tour"
                            className="w-8 h-8 -mr-1 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Content */}
                        <div className="space-y-1">
                          <h3
                            id="guided-tour-title"
                            className="text-[15px] sm:text-[17px] font-bold tracking-tight text-slate-900 dark:text-white leading-snug text-balance"
                          >
                            {displayTitle}
                          </h3>
                          <p className="text-[12.5px] sm:text-[13.5px] text-slate-600 dark:text-slate-300/90 leading-snug sm:leading-relaxed">
                            {displayDescription}
                          </p>
                          {isCurrentStepLockedPreview && currentGuidedDef?.unlockLevel && (
                            <p className="text-[11px] font-mono text-amber-600 dark:text-amber-400 pt-0.5 tabular-nums">
                              Current level {level || 1} · Unlocks at Level{" "}
                              {currentGuidedDef.unlockLevel}
                            </p>
                          )}
                        </div>

                        {/* Compact footer actions */}
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-white/[0.07]">
                          {isGuidedTourActive ? (
                            <>
                              <button
                                type="button"
                                onClick={skipFullTour}
                                className="text-[12px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 min-h-[38px] rounded-lg cursor-pointer transition"
                              >
                                Skip
                              </button>

                              <div className="flex items-center gap-1.5 sm:gap-2">
                                {guidedIndex !== null && guidedIndex > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => goToGuidedIndex(guidedIndex - 1)}
                                    className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl border border-slate-200 dark:border-white/12 text-[12px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer transition"
                                  >
                                    <ChevronLeft className="w-3.5 h-3.5" />
                                    Back
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    isLastStep
                                      ? markAllTourCompleted()
                                      : goToGuidedIndex((guidedIndex ?? 0) + 1)
                                  }
                                  className="inline-flex items-center gap-1 px-4 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-[12px] font-semibold shadow-sm shadow-emerald-900/20 cursor-pointer transition"
                                >
                                  {isLastStep ? "Finish" : "Next"}
                                  {!isLastStep && <ChevronRight className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </>
                          ) : (
                            <div className="w-full flex justify-end">
                              <button
                                type="button"
                                onClick={() => stepData?.handleGotIt?.()}
                                className="inline-flex items-center gap-1 px-4 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-[12px] font-semibold cursor-pointer transition"
                              >
                                Got it
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>
              )}
            </AnimatePresence>
          </>,
          document.body
        )
      : null;

  return (
    <TourContext.Provider value={contextValue}>
      {children}
      {overlayPortals}
    </TourContext.Provider>
  );
}

export function useTour() {
  const context = useContext(TourContext);
  if (!context) throw new Error("useTour must be within TourProvider");
  return context;
}

interface TourStepProps {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
  position?: "top" | "bottom" | "left" | "right";
  className?: string;
  nextStep?: string;
  onNext?: () => void;
}

export function TourStep({
  id,
  title,
  description,
  children,
  position = "bottom",
  className = "",
  nextStep,
  onNext,
}: TourStepProps) {
  const { activeStep, markCompleted, setActiveStep, setActiveRef, setStepData } =
    useTour();
  const containerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isActive = activeStep === id;

  useEffect(() => {
    if (isActive && containerRef.current) {
      setActiveRef(containerRef);
      scrollElementForTour(containerRef.current);
      return () => setActiveRef(null);
    }
  }, [isActive, id, setActiveRef]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const handleGotIt = useCallback(() => {
    markCompleted(id);
    if (onNext) onNext();
    if (nextStep) {
      timerRef.current = setTimeout(() => setActiveStep(nextStep), 240);
    }
  }, [id, markCompleted, nextStep, onNext, setActiveStep]);

  useEffect(() => {
    if (isActive) {
      setStepData({
        title,
        description,
        position,
        handleGotIt,
      });
    }
  }, [isActive, title, description, position, handleGotIt, setStepData]);

  return (
    <div
      ref={containerRef}
      className={`relative ${className} ${isActive ? "z-[9992]" : ""}`}
    >
      {children}
      {isActive && (
        <motion.div
          layoutId="tour-spotlight"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="absolute -inset-1 sm:-inset-1.5 rounded-2xl ring-[1.5px] ring-emerald-400/90 shadow-[0_0_0_4px_rgba(16,185,129,0.12)] pointer-events-none"
        />
      )}
    </div>
  );
}
