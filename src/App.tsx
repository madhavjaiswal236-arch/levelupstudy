import { profileSessionKey } from "@/lib/utils";
import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  Suspense,
  lazy,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  LayoutDashboard,
  Target,
  ShoppingBag,
  LineChart,
  BrainCircuit,
  Zap,
  Shield,
  Trophy,
  Swords,
  BookOpen,
  Crosshair,
  Flame,
  RefreshCw,
  User,
  Skull,
  AlertCircle,
  Lock as LockIcon,
  Moon,
  Sun,
  Settings as SettingsIcon,
  Calendar,
  Keyboard,
  X,
  HelpCircle,
  Layers,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AppProvider,
  useAppContext,
  getLogicalDate,
  getStandardDateKey,
  isSameLogicalDay,
  hasTodayProtocolRecord,
  calculateAbsenceGap,
  Todo,
} from "./context/AppContext";
import { getXpForLevel, getLocalDateString, isCurrentDayTask } from "./lib/utils";
import { getActiveStudyBlock, calculateNextAvailableStudySlot } from "./lib/studyBlock";
import { useHaptic } from "./hooks/useHaptic";
import { useAuthToken } from "./hooks/useAuthToken";
import { useCapacitorSetup } from "./hooks/useCapacitorSetup";
import { getAICoachFeedback } from "./lib/gemini";
import { generateDeterministicCoachReport } from "./lib/coach/engine";
import { buildStudentContextSnapshot } from "./lib/ai/studentContextBuilder";
import { fetchYesterdayAiAnalysis } from "./lib/ai/aiMentorClient";
import { isAiMentorConfiguredAndEnabled } from "./lib/ai/aiConfigStore";
import confetti from "canvas-confetti";
import { Tracker360GoalBox } from "./components/backlog/Tracker360GoalBox";
import { TimeBar } from "./components/TimeBar";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Missions = lazy(() => import("./pages/Missions"));
const Store = lazy(() => import("./pages/Store"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Syllabus = lazy(() => import("./pages/Syllabus"));
import { HAPTIC_PATTERNS, vibrate } from "./lib/haptics";
import { sendNotification } from "./lib/notifications";
import { canUseHistoryRouting, getPathForTab, getTabFromPathname } from "./lib/routes";
import { useNotificationScheduler } from "./hooks/useNotificationScheduler";
import { NotificationToastContainer } from "./components/NotificationToastContainer";
import { OfflineIndicator } from "./components/OfflineIndicator";
const FloatingAIMentor = lazy(() =>
  import("./components/ai/FloatingAIMentor").then((m) => ({
    default: m.FloatingAIMentor,
  })),
);
const NewUserOnboardingWizard = lazy(() =>
  import("./components/onboarding/NewUserOnboardingWizard").then((m) => ({
    default: m.NewUserOnboardingWizard,
  })),
);
import { computeDaysRemaining } from "./lib/goalPresets";
import { googleSignIn, getAccessToken, formatAuthError } from "./lib/firebase";

const LiquidButton = lazy(() =>
  import("./components/ui/liquid-glass-button").then((m) => ({
    default: m.LiquidButton,
  })),
);
import { WebGLShader } from "./components/ui/web-gl-shader";
import { TextReveal } from "./components/ui/text-reveal";
import { PageSkeleton } from "./components/PageSkeleton";

const Protocols = lazy(() => import("./pages/Protocols"));
const BacklogHQ = lazy(() => import("./pages/BacklogHQ"));
const Profile = lazy(() => import("./pages/Profile"));
const History = lazy(() => import("./pages/History"));

const MOTIVATIONAL_QUOTES = [
  "Discipline equals freedom.",
  "The pain of discipline is far less than the pain of regret.",
  "Success is the sum of small efforts, repeated day in and day out.",
  "Don't stop when you're tired. Stop when you're done.",
  "Your future is created by what you do today, not tomorrow.",
  "It's not about perfect. It's about effort.",
  "Focus on the step in front of you, not the whole staircase.",
];

import { EntitlementProvider, useEntitlement } from "./context/EntitlementContext";
import { PassModal } from "./components/billing/PassModal";
import { ProLockedPanel } from "./components/billing/ProLockedPanel";
import { PASS_PLANS } from "./lib/billing/entitlement";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";

function AppContent() {
  useCapacitorSetup();
  // Power Saver Mode for Mobile
  const [isPowerSaver, setIsPowerSaver] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (canUseHistoryRouting()) {
      return getTabFromPathname(window.location.pathname) ?? "dashboard";
    }
    return "dashboard";
  });
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const showShortcutsModalRef = useRef(false);
  useEffect(() => {
    showShortcutsModalRef.current = showShortcutsModal;
  }, [showShortcutsModal]);

  const {
    canAccess,
    hasProAccess,
    openPassModal,
    closePassModal,
    passModalOpen,
    entitlement,
  } = useEntitlement();
  const passModalOpenRef = useRef(false);
  useEffect(() => {
    passModalOpenRef.current = passModalOpen;
  }, [passModalOpen]);
  const activeTabRef = useRef("dashboard");
  const toastTimerRef = useRef<number | null>(null);
  const handleTabChangeRef = useRef<(tabId: string) => void>(() => {});
  const canAnalytics = canAccess("analytics");
  const canTracker360 = canAccess("tracker_360");
  const canAiMentor = canAccess("ai_mentor");
  const levelRef = useRef(1);
  const {
    xp,
    level,
    streakDays,
    dailyTarget,
    playerName,
    setPlayerName,
    isLoaded,
    needsRollover,
    setNeedsRollover,
    consistencyBroken,
    setConsistencyBroken,
    completeRollover,
    history,
    lifeMetrics,
    setHistory,
    pendingMissedDays,
    setPendingMissedDays,
    submitMissedDayReasons,
    lastStudyDate,
    practiceSessions,
    pendingTasks,
    todos,
    setTodos,
    xpGainedToday,
    hoursStudiedToday,
    notificationSettings,
    firebaseUser,
    setHasToken,
    isCloudSyncComplete,
    scheduleProfile,
    syllabus,
    accuracy,
    loggedTasksToday,
    showWelcomeHero,
    dismissWelcomeHero,
    backlogPlan,
    class11EndDate,
    totalXpGoal,
    hasSeenReminder,
    markReminderSeen,
    isNewUser,
    targetExam,
    studentClass,
    appStartDate,
    questionsSolved,
    habits,
    monthlyGoals,
  } = useAppContext();

  const {
    registerNavigator,
    startFullTour,
    skipFullTour,
    isGuidedTourActive,
  } = useTour();

  useNotificationScheduler({
    notificationSettings,
    todos,
    streakDays,
    hoursStudiedToday,
    dailyTarget,
    isLoaded,
  });

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  const lastBackPressRef = useRef<number>(0);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const listener = CapApp.addListener("backButton", () => {
        // 1. Close open modals first
        if (passModalOpenRef.current) {
          closePassModal();
          return;
        }
        if (showShortcutsModalRef.current) {
          setShowShortcutsModal(false);
          return;
        }

        if (isMorningRoadmapActiveRef.current) {
          // In morning roadmap flow: do not exit app
          return;
        }

        // 2. If on secondary tab, return to dashboard first (no side effects inside state updater)
        if (activeTabRef.current !== "dashboard") {
          setActiveTab("dashboard");
          return;
        }

        // 3. Graceful exit on dashboard with double-tap check
        const now = Date.now();
        if (now - lastBackPressRef.current < 2000) {
          CapApp.exitApp();
        } else {
          lastBackPressRef.current = now;
          sendNotification("Press Back Again to Exit", {
            body: "Tap back once more within 2 seconds to close LevelUp Study.",
            silent: true,
            type: "general"
          });
        }
      });
      return () => {
        listener.then((l) => l.remove());
      };
    }
  }, []);
  useEffect(() => {
    if (!/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || !("getBattery" in navigator)) return;
    let disposed = false;
    let detach = () => {};
    (navigator as any).getBattery().then((battery: any) => {
      if (disposed) return;
      const update = () => setIsPowerSaver(!battery.charging && battery.level <= 0.2);
      update();
      battery.addEventListener("levelchange", update);
      battery.addEventListener("chargingchange", update);
      detach = () => {
        battery.removeEventListener("levelchange", update);
        battery.removeEventListener("chargingchange", update);
      };
    }).catch(() => {});
    return () => { disposed = true; detach(); };
  }, []);
  useAuthToken();
  const processedHistoryRef = useRef(new Set<string>());

  // Mobile Scroll-driven Header & Navbar Transitions:
  // - Downward scroll: LevelUp Study and Navbar vanish upwards smoothly
  // - Upward scroll at any position: Navbar re-emerges
  // - Reaching the top of the page: LevelUp Study header re-emerges alongside the Navbar
  const [scrollDirection, setScrollDirection] = useState<"up" | "down">("up");
  const [isAtTop, setIsAtTop] = useState(true);
  const lastScrollYRef = useRef(0);
  const scrollTickingRef = useRef(false);
  const isAtTopRef = useRef(true);
  const scrollDirectionRef = useRef<"up" | "down">("up");

  useEffect(() => {
    const handleScroll = () => {
      if (!scrollTickingRef.current) {
        window.requestAnimationFrame(() => {
          const currentY = window.scrollY || document.documentElement.scrollTop;
          const diff = currentY - lastScrollYRef.current;

          const atTop = currentY <= 24;
          if (atTop !== isAtTopRef.current) {
            isAtTopRef.current = atTop;
            setIsAtTop(atTop);
          }

          // Use delta threshold of 6px to avoid micro-jitter on mobile touches
          if (Math.abs(diff) > 6) {
            const nextDir: "up" | "down" = diff > 0 ? "down" : "up";
            if (nextDir !== scrollDirectionRef.current) {
              scrollDirectionRef.current = nextDir;
              setScrollDirection(nextDir);
            }
            lastScrollYRef.current = currentY;
          }
          scrollTickingRef.current = false;
        });
        scrollTickingRef.current = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const [forceLoaded, setForceLoaded] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setForceLoaded(true);
    }, 1200);

    // Run Forensic Data-Safety Simulations in dev mode only (tree-shaken from prod)
    if (import.meta.env.DEV) {
      if (typeof window !== "undefined" && "requestIdleCallback" in window) {
        (window as any).requestIdleCallback(() => {
          void import("./lib/sync/syncTestRunner").then(({ runSyncSimulations }) => {
            const syncTest = runSyncSimulations();
            if (!syncTest.passed) {
              console.warn("[Data Safety Guard] Sync simulations failed:", syncTest.results);
            } else {
              console.log("[Data Safety Guard] 11 Synchronization Simulations Passed.");
            }
          });
        });
      }
    }

    // Prefetch high-traffic chunks (Dashboard, Syllabus, Habits) during idle time so switching tabs feels instantaneous
    if (typeof window !== "undefined") {
      const prefetchCoreTabs = () => {
        void import("./pages/Dashboard");
        void import("./pages/Syllabus");
        void import("./pages/Protocols");
      };
      if ("requestIdleCallback" in window) {
        (window as any).requestIdleCallback(prefetchCoreTabs);
      } else {
        setTimeout(prefetchCoreTabs, 300);
      }
    }

    return () => clearTimeout(timer);
  }, []);


  const effectiveLoaded = isLoaded || forceLoaded;

  type MorningRoadmapStep = "welcome" | "days_left" | "metrics" | "absence" | "analysis";

  const [morningStep, setMorningStep] = useState<MorningRoadmapStep | null>(() => {
    try {
      if (typeof window === "undefined") return null;
      const currentLogicalDate = getLogicalDate();
      const todayKey = getStandardDateKey(currentLogicalDate);
      const completedToday =
        localStorage.getItem(profileSessionKey(`morning_roadmap_completed_${todayKey}`)) === "true" ||
        sessionStorage.getItem(profileSessionKey(`morning_roadmap_completed_${todayKey}`)) === "true";
      if (completedToday) return null;

      return "welcome";
    } catch (e) {
      return null;
    }
  });

  const isMorningRoadmapActiveRef = useRef(false);
  useEffect(() => {
    isMorningRoadmapActiveRef.current = morningStep !== null;
  }, [morningStep]);

  const targetDateStr = class11EndDate || `${new Date().getFullYear() + 1}-04-01`;
  const morningDaysLeft = computeDaysRemaining(targetDateStr);

  const [onboardingModalActive, setOnboardingModalActive] = useState(false);

  useEffect(() => {
    if (!effectiveLoaded || showWelcomeHero) return;
    if (firebaseUser && !isCloudSyncComplete) return;
    if (isNewUser && !onboardingModalActive) {
      setOnboardingModalActive(true);
      setMorningStep(null);
    }
  }, [effectiveLoaded, showWelcomeHero, firebaseUser, isCloudSyncComplete, isNewUser, onboardingModalActive]);

  const handleEnterApp = () => {
    dismissWelcomeHero();
    if (isNewUser) {
      setMorningStep(null);
      setOnboardingModalActive(true);
    } else if (morningStep === "welcome") {
      setMorningStep("days_left");
    }
    vibrate(HAPTIC_PATTERNS.SUCCESS);
  };

  const [isSigningInStart, setIsSigningInStart] = useState(false);
  const [startAuthError, setStartAuthError] = useState<string | null>(null);

  const handleStartSignIn = async () => {
    setIsSigningInStart(true);
    setStartAuthError(null);
    try {
      const res = await googleSignIn();
      if (res) {
        const activeToken = res.accessToken || (await getAccessToken());
        setHasToken(Boolean(activeToken));
      }
    } catch (err: any) {
      console.error(err);
      setStartAuthError(formatAuthError(err));
    } finally {
      setIsSigningInStart(false);
    }
  };

  // Rollover & Missed Days Check past 3:00 AM (Immediate on enter + periodic)
  useEffect(() => {
    if (!isLoaded) return;
    if (firebaseUser && !isCloudSyncComplete) return;

    const checkRollover = () => {
      const currentLogicalDate = getLogicalDate();
      const effectiveLastDate = lastStudyDate || (history && history.length > 0 ? getStandardDateKey(history[history.length - 1].date) : null);
      if (!effectiveLastDate) return;

      const isToday = isSameLogicalDay(effectiveLastDate, currentLogicalDate);
      const protocolExists = hasTodayProtocolRecord(history, lifeMetrics, currentLogicalDate);

      console.log(
        `[Rollover Monitor] effectiveLastDate: "${effectiveLastDate}", logicalToday: "${getStandardDateKey(currentLogicalDate)}", isToday: ${isToday}, protocolExists: ${protocolExists}, needsRollover: ${needsRollover}`
      );

      if (!isToday && !protocolExists && !needsRollover) {
        console.log(`[Rollover Monitor] Day boundary shift detected! Triggering rollover ASAP.`);
        setNeedsRollover(true, "Monitor detected day boundary shift");
        const gaps = calculateAbsenceGap(effectiveLastDate, currentLogicalDate);
        if (gaps.length > 0) {
          setPendingMissedDays(gaps);
        }
      } else if ((isToday || protocolExists) && needsRollover) {
        if (!isMorningRoadmapActiveRef.current) {
          console.log(`[Rollover Monitor] Today protocol already completed. Clearing needsRollover.`);
          setNeedsRollover(false, "Today protocol already completed");
        }
      }
    };

    // Run immediately when user enters the app!
    checkRollover();

    const interval = setInterval(
      checkRollover,
      isPowerSaver ? 300000 : 60000,
    ); // Check every minute or 5 minutes in power saver

    return () => clearInterval(interval);
  }, [
    isLoaded,
    lastStudyDate,
    needsRollover,
    setNeedsRollover,
    setPendingMissedDays,
    isPowerSaver,
    firebaseUser,
    isCloudSyncComplete,
    history,
    lifeMetrics,
  ]);

  const [showLevelUp, setShowLevelUp] = useState(false);
  const [prevLevel, setPrevLevel] = useState<number | null>(null);
  const [showNameModal, setShowNameModal] = useState(false);
  const [tempName, setTempName] = useState("");
  const [quote, setQuote] = useState("");

  const [isDarkMode, setIsDarkMode] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDarkMode);
    try { localStorage.setItem("theme", isDarkMode ? "dark" : "light"); } catch {}
  }, [isDarkMode]);

  const toggleTheme = () => setIsDarkMode((prev) => !prev);

  const [missedDayInputs, setMissedDayInputs] = useState<{
    [date: string]: string;
  }>(() => {
    try {
      const saved = sessionStorage.getItem("missedDayInputs");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [toastMessage, setToastMessage] = useState("");
  const [proTip, setProTip] = useState<{
    title: string;
    message: string;
  } | null>(null);

  // Tracker 360 Goal Box state and auto-open logic
  const [showTracker360GoalBox, setShowTracker360GoalBox] = useState<boolean>(false);
  const [todayDateStr, setTodayDateStr] = useState<string>(() => getLocalDateString());

  useEffect(() => {
    const updateDate = () => {
      const fresh = getLocalDateString();
      setTodayDateStr((prev) => (prev !== fresh ? fresh : prev));
    };
    const interval = setInterval(updateDate, 60000);
    return () => clearInterval(interval);
  }, []);

  const todayBacklogTasks = useMemo(() => {
    return todos.filter(
      (t) => t.isBacklogTask && !t.isDeleted && isCurrentDayTask(t, todayDateStr)
    );
  }, [todos, todayDateStr]);

  // Orchestrated single-active-modal flow:
  // Priority 1: Name Setup
  // Priority 2: Daily Rollover
  // Priority 3: Missed Days
  // Tracker 360 Daily Goal Box is saved for future activation and does not auto-popup on app entry.
  // It can still be opened manually or via custom event when needed.
  useEffect(() => {
    // Preserved for future live rollout
  }, [isLoaded, firebaseUser, isCloudSyncComplete, needsRollover, showNameModal, pendingMissedDays.length, todayBacklogTasks.length]);

  useEffect(() => {
    const handleOpen = () => setShowTracker360GoalBox(true);
    window.addEventListener("open-tracker360-goalbox", handleOpen);
    return () => window.removeEventListener("open-tracker360-goalbox", handleOpen);
  }, []);

  const handleDismissTracker360GoalBox = useCallback(() => {
    setShowTracker360GoalBox(false);
    try {
      const todayKey = getStandardDateKey(getLogicalDate());
      sessionStorage.setItem(profileSessionKey(`tracker360_briefing_seen_${todayKey}`), "true");
    } catch {}
  }, []);

  const handleStartTask = useCallback((task: Todo) => {
    setShowTracker360GoalBox(false);
    try {
      const todayKey = getStandardDateKey(getLogicalDate());
      sessionStorage.setItem(profileSessionKey(`tracker360_briefing_seen_${todayKey}`), "true");
    } catch {}

    let targetTask = task;
    if (!task.startTime || !task.endTime) {
      const block = getActiveStudyBlock(scheduleProfile, backlogPlan);
      const todayStr = getLocalDateString();
      const slot = calculateNextAvailableStudySlot(
        todayStr,
        task.durationMinutes || 90,
        todos,
        block.start,
        block.end
      );
      if (!slot) {
        showToast("No open study slot. Choose another day in Calendar.");
        return;
      }
      targetTask = {
        ...task,
        startTime: slot.startTime,
        endTime: slot.endTime,
        dateScheduled: slot.dateScheduled,
        updatedAt: Date.now(),
      };
      setTodos((prev) =>
        prev.map((t) => (t.id === task.id ? targetTask : t))
      );
    }

    setActiveTab("dashboard");
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("start-focus-task", { detail: { task: targetTask } }));
    }, 150);
  }, [todos, setTodos, scheduleProfile, backlogPlan]);

  useEffect(() => {
    const handleRemoteStartFocus = () => {
      setActiveTab("dashboard");
    };
    window.addEventListener("start-focus-task", handleRemoteStartFocus);
    return () => window.removeEventListener("start-focus-task", handleRemoteStartFocus);
  }, []);

  const { hapticLevelUp, hapticSuccess } = useHaptic();

  const [visitedTabs, setVisitedTabs] = useState<Record<string, boolean>>(
    () => {
      try {
        const saved = localStorage.getItem(profileSessionKey("visited_tabs"));
        return saved ? JSON.parse(saved) : { dashboard: true };
      } catch {
        return { dashboard: true };
      }
    },
  );

  const tabTips: Record<string, { title: string; message: string }> = {
    syllabus: {
      title: "Command Center",
      message:
        "Track your command over topics. Focus on weaknesses before they become liabilities.",
    },
    habits: {
      title: "Daily Habits",
      message:
        "Small daily reps compound into unbreakable momentum. Keep the chain alive.",
    },
    quests: {
      title: "Side Missions",
      message:
        "Complete missions for extra XP and rewards to accelerate your growth.",
    },
    store: {
      title: "Black Market",
      message:
        "Spend your hard-earned XP on temporary focus boosts and aesthetics.",
    },
    history: {
      title: "Archives",
      message:
        "Analyze past performance. Those who ignore history are doomed to repeat it.",
    },
    analytics: {
      title: "Metrics Hub",
      message:
        "Data doesn't lie. Use these charts to optimize your study grind.",
    },
    profile: {
      title: "Identity",
      message:
        "Manage your player identity, stats, and critical system settings.",
    },
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage("");
      toastTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const formatDateKeyLocal = (dateStr: string) => {
    const clean = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? `${dateStr}T12:00:00` : dateStr;
    const d = new Date(clean);
    return Number.isNaN(d.getTime())
      ? dateStr
      : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  };

  const handleTabChange = (tabId: string) => {
    const tab = tabs.find(item => item.id === tabId);
    if (!tab) return;
    if (levelRef.current < tab.requiredLevel) {
      showToast(tab.label + " unlocks at Level " + tab.requiredLevel);
      return;
    }
    vibrate(HAPTIC_PATTERNS.TAP);
    setActiveTab(tabId);
    setVisitedTabs((prev) => {
      if (prev[tabId] || !tabTips[tabId]) {
        setProTip(null);
        return prev;
      }
      setProTip(tabTips[tabId]);
      const newVisited = { ...prev, [tabId]: true };
      try {
        localStorage.setItem(profileSessionKey("visited_tabs"), JSON.stringify(newVisited));
      } catch {}
      setTimeout(() => setProTip(null), 6000);
      return newVisited;
    });
  };
  handleTabChangeRef.current = handleTabChange;
  activeTabRef.current = activeTab;

  useEffect(() => {
    registerNavigator((tabId: string) => {
      handleTabChange(tabId);
    });
    return () => registerNavigator(null);
  });

  // Rollover state
  const [sleepInput, setSleepInput] = useState<string>(
    () => sessionStorage.getItem("rollover_sleepInput") || "",
  );
  const [sleepMinsInput, setSleepMinsInput] = useState<string>(
    () => sessionStorage.getItem("rollover_sleepMinsInput") || "",
  );
  const [screenInput, setScreenInput] = useState<string>(
    () => sessionStorage.getItem("rollover_screenInput") || "",
  );
  const [screenMinsInput, setScreenMinsInput] = useState<string>(
    () => sessionStorage.getItem("rollover_screenMinsInput") || "",
  );
  const [rolloverStep, setRolloverStep] = useState<number>(1);
  const [isGeneratingYesterdayAi, setIsGeneratingYesterdayAi] = useState<boolean>(false);
  const [yesterdayAiSource, setYesterdayAiSource] = useState<"ai" | "offline" | null>(null);
  const [yesterdayAiModel, setYesterdayAiModel] = useState<string | null>(null);
  const [yesterdayAiFallbackReason, setYesterdayAiFallbackReason] = useState<string | null>(null);
  const [yesterdayAiFeedback, setYesterdayAiFeedback] = useState<string | null>(null);
  const yesterdayAiRequestIdRef = useRef<number>(0);
  const pendingYesterdayAnalysisRef = useRef<{
    finalSleep: number;
    finalScreen: number;
    yesterdayEntry: any;
    planned: any[];
    yesterdayKey: string;
    yesterdayDateStr: string;
    rawReport: string;
    offlineFeedback: string;
  } | null>(null);

  // Prefill sleep and screen inputs with existing yesterday records if available
  useEffect(() => {
    if (!sleepInput && !screenInput) {
      const yesterdayObj = getLogicalDate();
      yesterdayObj.setDate(yesterdayObj.getDate() - 1);
      const yesterdayKey = getStandardDateKey(yesterdayObj);
      const yesterdayStr = yesterdayObj.toDateString();

      const yesterdayEntry = history.find(
        (h) => isSameLogicalDay(h.date, yesterdayKey) || new Date(h.date).toDateString() === yesterdayStr,
      );
      const yesterdayMetric = lifeMetrics.find(
        (m) => (m.date ? isSameLogicalDay(m.date, yesterdayKey) : m.day === yesterdayObj.getDate()),
      );

      const existingSleep = yesterdayEntry?.sleepTime ?? yesterdayMetric?.sleep;
      const existingScreen = yesterdayEntry?.screenTime ?? yesterdayMetric?.screenTime;

      if (typeof existingSleep === "number" && existingSleep > 0) {
        setSleepInput(Math.floor(existingSleep).toString());
        setSleepMinsInput(Math.round(((existingSleep % 1) * 60)).toString());
      }
      if (typeof existingScreen === "number" && existingScreen > 0) {
        setScreenInput(Math.floor(existingScreen).toString());
        setScreenMinsInput(Math.round(((existingScreen % 1) * 60)).toString());
      }
    }
  }, [history, lifeMetrics]);

  useEffect(() => {
    const handleGlobalClick = (e: Event) => {
      const target = e.target as HTMLElement;
      const isInteractive = target.closest(
        'button, a, [role="button"], input[type="checkbox"], input[type="radio"], .cursor-pointer, .hover\\:scale-105',
      );
      if (isInteractive) {
        vibrate(HAPTIC_PATTERNS.TAP);
      }
    };

    // Use pointerdown/touchstart for lower latency haptics on mobile
    document.addEventListener("pointerdown", handleGlobalClick, {
      capture: true,
      passive: true,
    });

    return () => {
      document.removeEventListener("pointerdown", handleGlobalClick, {
        capture: true,
      });
    };
  }, []);

  useEffect(() => {
    setQuote(
      MOTIVATIONAL_QUOTES[
        Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length)
      ],
    );
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (isNewUser || onboardingModalActive) {
      setShowNameModal(false);
      return;
    }
    if (playerName === "Player 1" || !playerName) {
      setShowNameModal(true);
    } else {
      setShowNameModal(false);
    }
  }, [playerName, isLoaded, isNewUser, onboardingModalActive]);

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((tempName || "").trim()) {
      setPlayerName((tempName || "").trim());
      setShowNameModal(false);
    }
  };

  const handleRolloverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedSleepHrs = parseFloat(sleepInput) || 0;
    let parsedSleepMins = parseFloat(sleepMinsInput) || 0;
    if (parsedSleepHrs > 24) parsedSleepHrs = 24;
    if (parsedSleepHrs === 24) parsedSleepMins = 0;
    if (parsedSleepMins > 59) parsedSleepMins = 59;
    const finalSleep = Number(
      (parsedSleepHrs + parsedSleepMins / 60).toFixed(2),
    );

    let parsedScreenHrs = parseFloat(screenInput) || 0;
    let parsedScreenMins = parseFloat(screenMinsInput) || 0;
    if (parsedScreenHrs > 24) parsedScreenHrs = 24;
    if (parsedScreenHrs === 24) parsedScreenMins = 0;
    if (parsedScreenMins > 59) parsedScreenMins = 59;
    const finalScreen = Number(
      (parsedScreenHrs + parsedScreenMins / 60).toFixed(2),
    );

    const yesterdayObj = getLogicalDate();
    yesterdayObj.setDate(yesterdayObj.getDate() - 1);
    const yesterdayKey = getStandardDateKey(yesterdayObj);
    const yesterdayDateStr = getLocalDateString(yesterdayObj);

    processedHistoryRef.current.delete(yesterdayObj.toISOString());

    const yesterdayEntry = history.find(
      (h) => isSameLogicalDay(h.date, yesterdayKey) || new Date(h.date).toDateString() === yesterdayObj.toDateString(),
    ) || {
      date: yesterdayObj.toISOString(),
      hoursStudied: hoursStudiedToday || 0,
      xpEarned: xpGainedToday || 0,
      completedTasks: todos.filter((t) => t.completed && isCurrentDayTask(t, yesterdayDateStr)),
      plannedTasks: todos.filter((t) => isCurrentDayTask(t, yesterdayDateStr)),
      sleepTime: finalSleep,
      screenTime: finalScreen,
    };

    let planned = yesterdayEntry.plannedTasks;
    if (!planned || planned.length === 0) {
      const filteredTodos = todos.filter((t) => isCurrentDayTask(t, yesterdayDateStr));
      planned = filteredTodos.length > 0 ? filteredTodos : (yesterdayEntry.completedTasks || []).map((t) => ({ ...t }));
    } else {
      const filteredPlanned = planned.filter((t) => isCurrentDayTask(t, yesterdayDateStr));
      if (filteredPlanned.length > 0) {
        planned = filteredPlanned;
      }
    }

    let feedback = "";
    let rawReport = "";
    try {
      const canonicalReport = generateDeterministicCoachReport({
          date: yesterdayDateStr, scheduleProfile,
        hours: yesterdayEntry.hoursStudied || 0,
        sleep: finalSleep,
        screenTime: finalScreen,
        completedTasks: yesterdayEntry.completedTasks || [],
        plannedTasks: planned || [],
        practiceSessions: practiceSessions || [],
        xpEarned: yesterdayEntry.xpEarned || 0,
        targetXp: dailyTarget || 1000,
        level: level || 1,
        streakDays: streakDays || 0,
        history: history.slice(Math.max(0, history.length - 7)),
        syllabus,
        accuracy,
        loggedTasksToday,
      });
      rawReport = canonicalReport.rawReport;
      feedback = `Raw Report: ${canonicalReport.rawReport}\n\nDiagnosis: ${canonicalReport.diagnosis}\n\nVerdict: ${canonicalReport.verdict}\n\nToday's Mission: ${canonicalReport.todayMission}\n\n${canonicalReport.closing}`;
    } catch (err) {
      console.error("Error generating deterministic Coach report on rollover submit:", err);
    }

    completeRollover(finalSleep, finalScreen, feedback);
    setRolloverStep(2);

    pendingYesterdayAnalysisRef.current = {
      finalSleep,
      finalScreen,
      yesterdayEntry,
      planned: planned || [],
      yesterdayKey,
      yesterdayDateStr,
      rawReport:
        rawReport ||
        `Study ${(yesterdayEntry.hoursStudied || 0).toFixed(1)}h | XP +${yesterdayEntry.xpEarned || 0} | Sleep ${finalSleep}h | Screen ${finalScreen}h`,
      offlineFeedback: feedback,
    };

    const yesterdayHours = yesterdayEntry.hoursStudied || 0;
    const isUnderperformed = yesterdayHours < 2 || (streakDays <= 1 && yesterdayHours < 3);
    const isBroken = consistencyBroken || pendingMissedDays.length > 0 || isUnderperformed;

    if (morningStep === "metrics") {
      if (isBroken) {
        setMorningStep("absence");
      } else {
        setMorningStep("analysis");
        void runYesterdayAiAnalysis([]);
      }
    } else if (!isBroken) {
      void runYesterdayAiAnalysis([]);
    }
  };

  const runYesterdayAiAnalysis = async (
    freshAbsentReasons: Array<{ date: string; reason: string }> = [],
  ) => {
    const reqId = ++yesterdayAiRequestIdRef.current;
    const ctx = pendingYesterdayAnalysisRef.current;

    const yesterdayObj = getLogicalDate();
    yesterdayObj.setDate(yesterdayObj.getDate() - 1);
    const yesterdayKey = ctx?.yesterdayKey || getStandardDateKey(yesterdayObj);
    const yesterdayDateStr = ctx?.yesterdayDateStr || getLocalDateString(yesterdayObj);
    const targetEntry =
      ctx?.yesterdayEntry ||
      history.find(
        (h) => isSameLogicalDay(h.date, yesterdayKey) || new Date(h.date).toDateString() === yesterdayObj.toDateString(),
      ) || {
        date: yesterdayObj.toISOString(),
        hoursStudied: 0,
        xpEarned: 0,
        completedTasks: todos.filter((t) => t.completed && isCurrentDayTask(t, yesterdayDateStr)),
        plannedTasks: todos.filter((t) => isCurrentDayTask(t, yesterdayDateStr)),
        sleepTime: parseFloat(sleepInput) || 7,
        screenTime: parseFloat(screenInput) || 2,
      };

    const finalSleep = ctx?.finalSleep ?? targetEntry.sleepTime ?? 7;
    const finalScreen = ctx?.finalScreen ?? targetEntry.screenTime ?? 2;
    const completedArr = Array.isArray(targetEntry.completedTasks) ? targetEntry.completedTasks : [];
    const plannedArr = Array.isArray(ctx?.planned) && ctx!.planned.length > 0
      ? ctx!.planned
      : Array.isArray(targetEntry.plannedTasks)
        ? targetEntry.plannedTasks
        : completedArr;
    const completedIds = new Set(completedArr.map((t: any) => String(t?.id || t?.text || "")));
    const completedNames = completedArr
      .map((t: any) => String(t?.text || "").trim())
      .filter(Boolean);
    const incompleteNames = plannedArr
      .filter((t: any) => !completedIds.has(String(t?.id || t?.text || "")) && !t?.completed)
      .map((t: any) => String(t?.text || "").trim())
      .filter(Boolean);

    const rawReport =
      ctx?.rawReport ||
      `Study ${(targetEntry.hoursStudied || 0).toFixed(1)}h | XP +${targetEntry.xpEarned || 0} | Tasks ${completedArr.length}/${Math.max(completedArr.length, plannedArr.length)} | Sleep ${finalSleep}h | Screen ${finalScreen}h`;

    if (!canAiMentor || !isAiMentorConfiguredAndEnabled()) {
      setIsGeneratingYesterdayAi(false);
      setYesterdayAiSource("offline");
      setYesterdayAiModel(null);
      setYesterdayAiFallbackReason(null);
      return;
    }

    const historyAbsentReasons = history
      .filter((h) => h && (h.isMissed || (typeof h.missedReason === "string" && h.missedReason.trim().length > 0)))
      .map((h) => ({
        date: String(h.date || "").split("T")[0],
        reason: h.missedReason || "Unaccounted absence",
      }));

    setIsGeneratingYesterdayAi(true);
    setYesterdayAiFallbackReason(null);

    try {
      const snapshot = buildStudentContextSnapshot({
        playerName: playerName || "Aspirant",
        xp: xp || 0,
        level: level || 1,
        streakDays: streakDays || 0,
        dailyTarget: dailyTarget || 1000,
        totalXpGoal: totalXpGoal || 800000,
        class11EndDate: class11EndDate || undefined,
        appStartDate: appStartDate || undefined,
        studentClass: studentClass || null,
        targetExam: targetExam || null,
        hoursStudiedToday: hoursStudiedToday || 0,
        xpGainedToday: xpGainedToday || 0,
        questionsSolved: questionsSolved || 0,
        accuracy: accuracy || 0,
        todos: todos || [],
        history: history || [],
        practiceSessions: practiceSessions || [],
        syllabus,
        backlogPlan,
        lifeMetrics,
        habits,
        monthlyGoals,
        loggedTasksToday,
        sleepOverride: finalSleep,
        screenOverride: finalScreen,
        yesterdayRecap: {
          dateKey: yesterdayKey,
          hoursStudied: targetEntry.hoursStudied || 0,
          xpEarned: targetEntry.xpEarned || 0,
          sleepTime: finalSleep,
          screenTime: finalScreen,
          completedTasks: completedNames,
          incompleteTasks: incompleteNames,
          absentReasons: [...historyAbsentReasons, ...freshAbsentReasons],
        },
      });

      const result = await fetchYesterdayAiAnalysis(snapshot, rawReport);
      if (yesterdayAiRequestIdRef.current !== reqId) return;

      if (result.source === "ai") {
        setYesterdayAiFeedback(result.feedback);
        setYesterdayAiSource("ai");
        setYesterdayAiModel(result.modelUsed);
        setYesterdayAiFallbackReason(null);

        setHistory((prevHistory) =>
          prevHistory.map((entry) =>
            isSameLogicalDay(entry.date, yesterdayKey) ||
            new Date(entry.date).toDateString() === yesterdayObj.toDateString()
              ? { ...entry, aiFeedback: result.feedback }
              : entry,
          ),
        );
      } else {
        setYesterdayAiSource("offline");
        setYesterdayAiModel(null);
        setYesterdayAiFallbackReason(result.fallbackReason || null);
      }
    } catch (err) {
      if (yesterdayAiRequestIdRef.current !== reqId) return;
      console.warn("Yesterday AI analysis fell back to offline report:", err);
      setYesterdayAiSource("offline");
      setYesterdayAiModel(null);
      setYesterdayAiFallbackReason("AI request failed — showing Offline Mentor assessment");
    } finally {
      if (yesterdayAiRequestIdRef.current === reqId) {
        setIsGeneratingYesterdayAi(false);
      }
    }
  };

  const handleAbsenceContinue = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const reasons = pendingMissedDays.map((dateStr) => ({
      date: dateStr,
      reason: missedDayInputs[dateStr] || "Unaccounted absence",
    }));
    if (reasons.length > 0) {
      submitMissedDayReasons(reasons);
      setMissedDayInputs({});
    }
    setConsistencyBroken(false);
    vibrate(HAPTIC_PATTERNS.SUCCESS);
    setMorningStep("analysis");
    void runYesterdayAiAnalysis(reasons);
  };

  const handleDaysLeftAcknowledge = () => {
    markReminderSeen();
    vibrate(HAPTIC_PATTERNS.SUCCESS);

    const yesterdayObj = getLogicalDate();
    yesterdayObj.setDate(yesterdayObj.getDate() - 1);
    const yesterdayKey = getStandardDateKey(yesterdayObj);
    const yesterdayStr = yesterdayObj.toDateString();

    const yesterdayEntry = history.find(
      (h) => isSameLogicalDay(h.date, yesterdayKey) || new Date(h.date).toDateString() === yesterdayStr,
    );
    const yesterdayMetric = lifeMetrics.find(
      (m) => (m.date ? isSameLogicalDay(m.date, yesterdayKey) : m.day === yesterdayObj.getDate()),
    );

    const existingSleep = yesterdayEntry?.sleepTime ?? yesterdayMetric?.sleep;
    const existingScreen = yesterdayEntry?.screenTime ?? yesterdayMetric?.screenTime;

    if (typeof existingSleep === "number" && existingSleep > 0) {
      setSleepInput(Math.floor(existingSleep).toString());
      setSleepMinsInput(Math.round(((existingSleep % 1) * 60)).toString());
    }
    if (typeof existingScreen === "number" && existingScreen > 0) {
      setScreenInput(Math.floor(existingScreen).toString());
      setScreenMinsInput(Math.round(((existingScreen % 1) * 60)).toString());
    }

    const hasEnteredYesterdayMetrics = Boolean(
      (typeof existingSleep === "number" && existingSleep > 0)
    );

    const yesterdayHours = yesterdayEntry?.hoursStudied || 0;
    const isUnderperformed = yesterdayHours < 2 || (streakDays <= 1 && yesterdayHours < 3);
    const isBroken = consistencyBroken || pendingMissedDays.length > 0 || isUnderperformed;

    if (hasEnteredYesterdayMetrics) {
      // User has ALREADY entered sleep and screen! Don't prompt again!
      if (isBroken) {
        setMorningStep("absence");
      } else {
        setMorningStep("analysis");
      }
    } else {
      // Prompt for metrics
      setMorningStep("metrics");
    }
  };

  const handleCompleteMorningFlow = () => {
    const todayKey = getStandardDateKey(getLogicalDate());
    try {
      localStorage.setItem(profileSessionKey(`morning_roadmap_completed_${todayKey}`), "true");
      sessionStorage.setItem(profileSessionKey(`morning_roadmap_completed_${todayKey}`), "true");
      localStorage.setItem(profileSessionKey(`rollover_completed_${todayKey}`), "true");
      sessionStorage.setItem(profileSessionKey(`rollover_completed_${todayKey}`), "true");
    } catch (e) {}
    setNeedsRollover(false, "Morning roadmap completed");
    closeRollover();
    markReminderSeen();
    setMorningStep(null);
    vibrate(HAPTIC_PATTERNS.SUCCESS);
  };

  const closeRollover = () => {
    yesterdayAiRequestIdRef.current += 1;
    pendingYesterdayAnalysisRef.current = null;
    setIsGeneratingYesterdayAi(false);
    setYesterdayAiSource(null);
    setYesterdayAiModel(null);
    setYesterdayAiFallbackReason(null);
    setYesterdayAiFeedback(null);
    setNeedsRollover(false);
    setRolloverStep(1);
    setSleepInput("");
    setSleepMinsInput("");
    setScreenInput("");
    setScreenMinsInput("");
  };

  const handleMissedDaysSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const reasons = pendingMissedDays.map((dateStr) => ({
      date: dateStr,
      reason: missedDayInputs[dateStr] || "Unaccounted absence",
    }));
    submitMissedDayReasons(reasons);
    setMissedDayInputs({});
  };

  useEffect(() => {
    if (!isLoaded) return;

    if (prevLevel === null) {
      // First initialized load
      setPrevLevel(level);
    } else if (level > prevLevel) {
      // Real level up during session
      setShowLevelUp(true);
      setPrevLevel(level);
      hapticLevelUp();

      const playLevelUpSound = () => {
        try {
          const AudioContext =
            window.AudioContext || (window as any).webkitAudioContext;
          if (!AudioContext) return;
          const ctx = new AudioContext();

          const playTone = (
            freq: number,
            startTime: number,
            duration: number,
            type: OscillatorType = "sine",
            vol: number = 0.2,
          ) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, ctx.currentTime + startTime);

            gain.gain.setValueAtTime(0, ctx.currentTime + startTime);
            gain.gain.linearRampToValueAtTime(
              vol,
              ctx.currentTime + startTime + 0.1,
            );
            gain.gain.exponentialRampToValueAtTime(
              0.001,
              ctx.currentTime + startTime + duration,
            );

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(ctx.currentTime + startTime);
            osc.stop(ctx.currentTime + startTime + duration);
          };

          // Ethereal / Ambient Lydian chord swell
          playTone(440.0, 0.0, 3.0, "sine", 0.15); // A4
          playTone(554.37, 0.1, 3.0, "sine", 0.15); // C#5
          playTone(659.25, 0.2, 3.0, "sine", 0.15); // E5
          playTone(830.61, 0.3, 3.5, "sine", 0.15); // G#5
          playTone(987.77, 0.4, 4.0, "sine", 0.15); // B5

          // Shimmering overtones
          playTone(1318.51, 0.3, 2.5, "triangle", 0.05); // E6
          playTone(1661.22, 0.5, 3.0, "triangle", 0.05); // G#6
          playTone(2489.02, 0.7, 3.5, "triangle", 0.03); // D#7
          setTimeout(() => ctx.close(), 5000);
        } catch (e) {
          console.error("Audio play failed", e);
        }
      };

      if (notificationSettings?.soundEnabled !== false) {
        playLevelUpSound();
      }

      confetti({
        particleCount: 300,
        spread: 160,
        origin: { y: 0.6 },
        colors: ["#fbcfe8", "#a7f3d0", "#bae6fd", "#fef08a", "#e9d5ff"],
        disableForReducedMotion: true,
      });

      setTimeout(() => setShowLevelUp(false), 5000);
    }
  }, [level, prevLevel, isLoaded]);

  useEffect(() => {
    const open = () => setActiveTab("dashboard");
    window.addEventListener("levelup-push-open", open);
    return () => window.removeEventListener("levelup-push-open", open);
  }, []);

  // Keep browser URL in sync with activeTab (HTTP/HTTPS only; skipped on Capacitor file:// / capacitor://)
  const isPopStateNavRef = useRef(false);
  useEffect(() => {
    if (!canUseHistoryRouting()) return;
    const handlePopState = () => {
      const target = getTabFromPathname(window.location.pathname) ?? "dashboard";
      const targetMeta = tabs.find((t) => t.id === target);
      if (targetMeta && levelRef.current < targetMeta.requiredLevel) {
        isPopStateNavRef.current = false;
        showToast(`${targetMeta.label} unlocks at Level ${targetMeta.requiredLevel}`);
        window.history.replaceState(null, "", "/");
        setActiveTab("dashboard");
        return;
      }
      isPopStateNavRef.current = true;
      setActiveTab(target);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    const activeMeta = tabs.find((t) => t.id === activeTab);
    if (activeMeta && level < activeMeta.requiredLevel) {
      if (canUseHistoryRouting()) {
        window.history.replaceState(null, "", "/");
      }
      setActiveTab("dashboard");
      return;
    }
    if (!canUseHistoryRouting()) return;
    const nextPath = getPathForTab(activeTab);
    if (isPopStateNavRef.current) {
      isPopStateNavRef.current = false;
      return;
    }
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ tab: activeTab }, "", nextPath);
    }
  }, [activeTab, isLoaded, level]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not hijack browser shortcuts (Ctrl/Cmd/Alt)
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      // Ignore if user is typing in an input/textarea/contentEditable
      if (
        target &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }

      // Escape key to close shortcuts overlay
      if (e.key === "Escape") {
        if (showShortcutsModalRef.current) {
          e.preventDefault();
          setShowShortcutsModal(false);
        }
        return;
      }

      if (passModalOpenRef.current || isMorningRoadmapActiveRef.current) return;

      // Shift + ? = Open Shortcuts Overlay
      if (e.shiftKey && (e.key === "?" || e.key === "Help")) {
        e.preventDefault();
        setShowShortcutsModal((prev) => !prev);
        return;
      }

      // Tab Navigation Shortcuts (Shift + Key)
      if (e.shiftKey && !["S", "N", "C"].includes(e.key.toUpperCase())) {
        const tabShortcuts: Record<string, string> = {
          d: "dashboard",
          y: "syllabus",
          h: "history",
          a: "analytics",
          m: "quests",
          p: "habits",
          b: "backlog",
          t: "backlog",
          i: "profile",
          g: "settings",
        };
        const targetTab = tabShortcuts[e.key.toLowerCase()];
        if (targetTab) {
          const tabObj = tabs.find((t) => t.id === targetTab);
          if (tabObj) {
            if (levelRef.current >= tabObj.requiredLevel) {
              e.preventDefault();
              handleTabChangeRef.current(targetTab);
              showToast(`Switched to ${tabObj.label}`);
            } else {
              showToast(
                `${tabObj.label} unlocks at Level ${tabObj.requiredLevel}`,
              );
            }
            return;
          }
        }
      }

      // Shift + S = Pomodoro
      if (e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        showToast("Launching Pomodoro...");
        setActiveTab("dashboard");
        // Wait for tab to mount and render
        setTimeout(
          () => window.dispatchEvent(new CustomEvent("shortcut:pomodoro")),
          200,
        );
      }

      // Shift + N = New Task
      if (e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        showToast("Create new task");
        setActiveTab("dashboard");
        setTimeout(
          () => window.dispatchEvent(new CustomEvent("shortcut:new-task")),
          200,
        );
      }

      // Shift + C to go to Profile Calendar interface
      if (e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        showToast("View Calendar Settings");
        setActiveTab("profile");
        setTimeout(
          () =>
            window.dispatchEvent(new CustomEvent("shortcut:calendar-profile")),
          200,
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const tabs = [
    {
      id: "dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      requiredLevel: 1,
    },
    { id: "syllabus", label: "Syllabus", icon: BookOpen, requiredLevel: 1 },
    { id: "habits", label: "Habits", icon: Shield, requiredLevel: 4 },
    { id: "analytics", label: "Analytics", icon: LineChart, requiredLevel: 1 },
    { id: "history", label: "History", icon: RefreshCw, requiredLevel: 1 },
    { id: "quests", label: "Missions", icon: Target, requiredLevel: 3 },
    { id: "store", label: "Store", icon: ShoppingBag, requiredLevel: 8 },
    { id: "backlog", label: "Tracker 360", icon: Layers, requiredLevel: 1 },
    { id: "profile", label: "Profile", icon: User, requiredLevel: 1 },
    { id: "settings", label: "Settings", icon: SettingsIcon, requiredLevel: 1 },
  ];

  const tabIndex = tabs.findIndex((t) => t.id === activeTab);
  const [direction, setDirection] = useState(0);

  const handleSwipeLeft = () => {
    if (tabIndex < tabs.length - 1) {
      setDirection(1);
      handleTabChange(tabs[tabIndex + 1].id);
    }
  };

  const handleSwipeRight = () => {
    if (tabIndex > 0) {
      setDirection(-1);
      handleTabChange(tabs[tabIndex - 1].id);
    }
  };

  const handleNavigationKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const currentIdx = tabs.findIndex((tab) => tab.id === activeTab);
      let nextIdx = currentIdx;
      if (e.key === "ArrowRight") {
        nextIdx = (currentIdx + 1) % tabs.length;
      } else {
        nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      }

      // Find the first unlocked tab
      let foundTab = tabs[nextIdx];
      let attempts = 0;
      while (level < foundTab.requiredLevel && attempts < tabs.length) {
        if (e.key === "ArrowRight") {
          nextIdx = (nextIdx + 1) % tabs.length;
        } else {
          nextIdx = (nextIdx - 1 + tabs.length) % tabs.length;
        }
        foundTab = tabs[nextIdx];
        attempts++;
      }

      if (level >= foundTab.requiredLevel) {
        handleTabChange(foundTab.id);
        // Also focus the newly selected tab button
        setTimeout(() => {
          const button = document.getElementById("tab-btn-" + foundTab.id);
          if (button) {
            button.focus();
          }
        }, 10);
      }
    }
  };

  const touchStartX = React.useRef(0);
  const touchEndX = React.useRef(0);
  const touchStartY = React.useRef(0);
  const touchEndY = React.useRef(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      target.closest(
        '[data-no-swipe="true"], .study-calendar-container, .no-swipe, [draggable="true"], [data-calendar-event="true"], input, textarea, select, button, canvas, .cursor-grab, .cursor-grabbing',
      )
    ) {
      touchStartX.current = 0;
      touchStartY.current = 0;
      return;
    }
    touchStartX.current = e.targetTouches[0].clientX;
    touchStartY.current = e.targetTouches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartX.current) return;
    touchEndX.current = e.targetTouches[0].clientX;
    touchEndY.current = e.targetTouches[0].clientY;
  };

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const distanceX = touchStartX.current - touchEndX.current;
    const distanceY = touchStartY.current - touchEndY.current;
    const isHorizontalSwipe = Math.abs(distanceX) > Math.abs(distanceY);
    const isValidSwipe = Math.abs(distanceX) > 60;

    if (isHorizontalSwipe && isValidSwipe) {
      if (distanceX > 0) handleSwipeLeft();
      else handleSwipeRight();
    }
    touchStartX.current = 0;
    touchEndX.current = 0;
  };

  if (!effectiveLoaded) {
    return (
      <div className="min-h-[100dvh] dark:bg-black bg-slate-50 flex flex-col items-center justify-center relative overflow-hidden dark:text-slate-200 text-slate-900 font-sans p-4">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(6,182,212,0.15)_0%,transparent_70%)]" />
        <div className="w-12 h-12 border-4 border-cyan-500/20 border-t-cyan-400 rounded-full animate-spin z-10" />
        <p className="mt-4 dark:text-cyan-400 text-cyan-700/50 font-mono text-sm tracking-[0.3em] uppercase animate-pulse z-10">
          Initializing System...
        </p>
      </div>
    );
  }

  if (effectiveLoaded && (showWelcomeHero || morningStep === "welcome")) {
    return (
      <div className="relative min-h-screen w-full flex flex-col items-center justify-center overflow-hidden bg-black text-white font-sans select-none z-[10000]">
        {/* Background WebGL Shader Animation */}
        {!isPowerSaver && (
          <div className="absolute inset-0 z-0 opacity-100 pointer-events-none overflow-hidden">
            <WebGLShader />
          </div>
        )}

        {/* Ambient Overlay to darken background edges slightly while leaving center glowing bright */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/60 z-10 pointer-events-none" />

        {/* Foreground Content container */}
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-20 w-full max-w-xl px-4 sm:px-6 py-8 sm:py-12 flex flex-col items-center justify-center min-h-[100dvh]"
        >
          <main className="relative w-full rounded-[28px] border border-white/[0.12] bg-black/55 backdrop-blur-xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.85)] py-9 sm:py-12 px-5 sm:px-10 overflow-hidden flex flex-col items-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(ellipse_75%_65%_at_50%_-15%,rgba(16,185,129,0.2),transparent)]"
            />
            <span className="relative text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.28em] text-emerald-400 font-semibold mb-4 text-center block">
              Your Study Command Center
            </span>

            <h1 className="relative mb-0.5 text-white text-center text-5xl sm:text-6xl md:text-7xl font-bold tracking-tight leading-none">
              LevelUp
            </h1>
            <h2 className="relative mb-5 text-white/95 text-center text-5xl sm:text-6xl md:text-7xl font-black tracking-tight leading-none">
              Study
            </h2>

            <p className="relative text-white/65 px-1 sm:px-4 text-center text-[13px] sm:text-[15px] max-w-md leading-relaxed mb-7">
              Plan daily blocks, track syllabus mastery, protect your streak, and turn consistent study into real exam confidence.
            </p>

              {/* Start-screen Google Auth options */}
              {firebaseUser ? (
                <div className="mb-8 flex flex-col items-center gap-2 px-5 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 backdrop-blur-md">
                  <div className="flex items-center gap-3">
                    {firebaseUser.photoURL ? (
                      <img
                        src={firebaseUser.photoURL}
                        className="w-8 h-8 rounded-full border border-cyan-400"
                        alt="User"
                      />
                    ) : (
                      <User className="w-5 h-5 text-cyan-400" />
                    )}
                    <div className="text-left">
                      <p className="text-xs font-bold text-white">
                        {firebaseUser.displayName || "Google Account"}
                      </p>
                      <p className="text-[10px] text-cyan-300 font-mono">
                        {firebaseUser.email}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-medium">
                    <span className={`w-2 h-2 rounded-full ${hasProAccess ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
                    <span className={hasProAccess ? "text-emerald-400" : "text-amber-300"}>
                      {hasProAccess
                        ? entitlement.plan === "lifetime"
                          ? "Lifetime Founding Pass · Cloud Sync Active"
                          : `30-Day Trial (${entitlement.daysRemaining ?? 30}d left) · Cloud Sync Active`
                        : "Local-Only Mode · Cloud Sync & Pro Locked"}
                    </span>
                  </div>
                  {!hasProAccess && (
                    <button
                      type="button"
                      onClick={() => openPassModal("Unlock Cloud Sync, Life OS 2027, Tracker 360, and Analytics.")}
                      className="mt-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-3.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-950 cursor-pointer"
                    >
                      Unlock · ₹{PASS_PLANS.pass_30d.amountInr} Trial / ₹{PASS_PLANS.lifetime.amountInr} Lifetime
                    </button>
                  )}
                </div>
              ) : (
                <div className="mb-8 flex flex-col items-center gap-2.5 w-full max-w-xs">
                  <button
                    type="button"
                    onClick={handleStartSignIn}
                    disabled={isSigningInStart}
                    className="w-full flex items-center justify-center gap-3 px-6 py-3.5 rounded-2xl bg-white text-slate-900 font-bold text-sm hover:bg-slate-100 transition-all shadow-[0_0_20px_rgba(255,255,255,0.25)] hover:scale-[1.02] active:scale-[0.98] cursor-pointer disabled:opacity-50"
                  >
                    {isSigningInStart ? (
                      <RefreshCw className="w-5 h-5 animate-spin text-slate-900" />
                    ) : (
                      <svg className="w-5 h-5" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                    )}
                    <span>
                      {isSigningInStart ? "Signing in..." : "Sign In with Google"}
                    </span>
                  </button>
                  {startAuthError && (
                    <div className="w-full mt-1 px-3 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px] text-center leading-relaxed break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                      {startAuthError}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-center w-full">
                <Suspense
                  fallback={
                    <button className="h-14 px-10 rounded-full border border-white/20 text-white bg-white/5 animate-pulse">
                      Let's Go
                    </button>
                  }
                >
                  <LiquidButton
                    className="text-white border border-white/20 rounded-full hover:scale-105 duration-300 transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:shadow-[0_0_40px_rgba(6,182,212,0.5)] cursor-pointer"
                    size="xl"
                    onClick={handleEnterApp}
                  >
                    {firebaseUser ? "Launch Command Center" : "Continue as Guest"}
                  </LiquidButton>
                </Suspense>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-white/60">
                <a href="/home" className="hover:text-white/90 transition">Overview</a>
                <a href="/pricing" className="hover:text-white/90 transition">Pricing</a>
                <a href="/refund" className="hover:text-white/90 transition">Refund Policy</a>
                <a href="/privacy" className="hover:text-white/90 transition">Privacy</a>
                <a href="/terms" className="hover:text-white/90 transition">Terms</a>
              </div>
              <p className="mt-3 text-[11px] text-white/55 tracking-wide">
                Built with ❤️ by Madhav
              </p>
          </main>
        </motion.div>
        <NotificationToastContainer />
        <PassModal />
      </div>
    );
  }

  const renderContent = () => {
    switch (activeTab) {
      case "dashboard":
        return <Dashboard />;
      case "syllabus":
        return <Syllabus />;
      case "habits":
      case "protocols":
        return <Protocols />;
      case "quests":
        return <Missions />;
      case "store":
        return <Store />;
      case "settings":
        return <SettingsPage />;
      case "history":
        return <History />;
      case "analytics":
        if (!canAnalytics) {
          return (
            <ProLockedPanel
              title="Analytics & Study Coach"
              description="Unlock smart chapter mastery tracking, timely revision reminders, mistake-type analysis, and weekly study reviews."
              features={[
                "Chapter mastery across MCQ, Multi & Numeric practice",
                "Mistake breakdown (concept gaps vs silly slips)",
                "Smart revision reminders before you forget",
                "Growth tracker & weekly study review",
              ]}
              reason="Analytics, Chapter Mastery, and Weekly Coach unlock with a ₹9 30-Day Trial or ₹99 Lifetime Pass."
            />
          );
        }
        return <Analytics />;
      case "backlog":
        if (!canTracker360) {
          return (
            <ProLockedPanel
              title="Tracker 360 Backlog Engine"
              description="Generate adaptive day-wise recovery roadmaps, simulate workload before committing, sync non-destructively to Google Calendar, and export printable checklist PDFs."
              features={[
                "₹9 Trial: up to 30-day adaptive roadmap",
                "₹99 Lifetime: full unlimited roadmap (up to 2 yrs)",
                "Workload simulator & missed-day replanning",
                "Printable checkbox PDF & Calendar sync",
              ]}
              reason="Tracker 360 unlocks with a ₹9 30-Day Trial (30-day roadmap cap) or ₹99 Lifetime Pass (full unlimited roadmap)."
            />
          );
        }
        return <BacklogHQ />;
      case "profile":
        return <Profile />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <div className="min-h-[100dvh] dark:bg-black bg-white dark:text-slate-200 text-slate-900 font-sans selection:bg-cyan-400 flex flex-col relative w-full overflow-x-hidden">
      <NotificationToastContainer />
      {/* Immersive Grid Background */}
      <div className="fixed -inset-10 pointer-events-none z-0 subtle-bg-grid" />

      {/* Background Glows */}
      <div className="hidden fixed -inset-10 pointer-events-none z-0 overflow-hidden">
        {/* Top left cyan glow */}
        <div className="absolute top-[-10%] left-[-10%] w-[60vw] h-[60vw] max-w-[600px] max-h-[600px] rounded-full bg-cyan-400/20 dark:bg-cyan-500/12 blur-[100px] md:blur-[150px]  pointer-events-none" />
        {/* Bottom right purple glow */}
        <div className="absolute bottom-[-10%] right-[-10%] w-[60vw] h-[60vw] max-w-[600px] max-h-[600px] rounded-full bg-purple-400/20 dark:bg-purple-500/12 blur-[100px] md:blur-[150px]  pointer-events-none" />
        {/* Middle left amber/yellow warm glow */}
        <div className="absolute top-[30%] left-[5%] w-[40vw] h-[40vw] max-w-[400px] max-h-[400px] rounded-full bg-amber-400/15 dark:bg-amber-500/8 blur-[100px] md:blur-[140px] pointer-events-none" />
        {/* Middle right pink glow */}
        <div className="absolute top-[50%] right-[5%] w-[45vw] h-[45vw] max-w-[450px] max-h-[450px] rounded-full bg-pink-400/15 dark:bg-pink-500/8 blur-[110px] md:blur-[150px] pointer-events-none" />
      </div>

      {/* Enter Name Modal */}
      {createPortal(
        <AnimatePresence>
          {showNameModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] dark:bg-black bg-slate-50 overflow-y-auto custom-scrollbar flex flex-col"
            >
              <div className="w-full flex justify-center p-4 py-12 m-auto">
                <motion.div
                  initial={{ scale: 0.8, y: 50, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ type: "spring", bounce: 0.5, duration: 0.8 }}
                  className="dark:bg-slate-900 bg-white border border-cyan-500/30 p-8 md:p-12 rounded-3xl max-w-lg w-full text-center shadow-md relative overflow-hidden"
                >
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-cyan-500 to-transparent opacity-50" />
                  <Trophy className="w-16 h-16 dark:text-yellow-400 text-yellow-700 mx-auto mb-6 drop-shadow-md" />
                  <h2 className="text-3xl font-black dark:text-white text-slate-900 mb-2 uppercase tracking-widest">
                    Welcome, Challenger
                  </h2>
                  <p className="dark:text-cyan-400 text-cyan-700/80 mb-8 font-mono text-sm">
                    Enter your name to begin your journey.
                  </p>

                  <form onSubmit={handleNameSubmit} className="space-y-6">
                    <input
                      type="text"
                      value={tempName || ""}
                      onChange={(e) => setTempName(e.target.value)}
                      placeholder="Your Name"
                      id="nameInput"
                      className="w-full dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-xl p-4 dark:text-white text-slate-900 text-center text-xl focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none transition-colors"
                      autoFocus
                      required
                    />
                    <button
                      type="submit"
                      className="w-full bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-lg py-4 rounded-xl shadow-md hover:shadow-md transition-all hover:scale-[1.02]"
                    >
                      START ADVENTURE
                    </button>
                  </form>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* Morning Roadmap Stage 2: Number of Days Left Page */}
      {createPortal(
        <AnimatePresence>
          {morningStep === "days_left" && (
            <motion.div
              key="morningDaysLeftPortal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] flex items-center justify-center dark:bg-black/95 bg-slate-900/95 backdrop-blur-md p-4 overflow-y-auto"
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                transition={{ type: "spring", bounce: 0.3 }}
                className="w-full max-w-2xl my-auto flex flex-col items-center"
              >
                <div className="w-full shadow-2xl rounded-3xl overflow-hidden">
                  <TimeBar
                    endDateStr={targetDateStr}
                    requiredHours={(() => {
                      const XP_PER_HOUR = 300;
                      const DEEP_FOCUS_BONUS = 500;
                      const remainingXpAtStartOfDay = Math.max(
                        0,
                        (totalXpGoal || 800000) - ((xp || 0) - (xpGainedToday || 0)),
                      );
                      const remainingDaysForCalc = Math.max(1, morningDaysLeft);
                      const dailyXpRequired = remainingXpAtStartOfDay / remainingDaysForCalc;
                      const adjustedDailyXp = Math.max(0, dailyXpRequired - DEEP_FOCUS_BONUS);
                      return adjustedDailyXp / XP_PER_HOUR;
                    })()}
                  />
                </div>

                <Button
                  size="lg"
                  onClick={handleDaysLeftAcknowledge}
                  className="bg-[#c53737] hover:bg-[#b02f2f] text-white text-base md:text-lg px-10 md:px-14 py-5 md:py-6 h-auto rounded-2xl font-black tracking-widest shadow-lg hover:shadow-xl transition-all hover:scale-105 cursor-pointer uppercase mt-6 border border-[#f87171]/40"
                >
                  Continue →
                </Button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* Morning Roadmap Stage 4A: Consistency Broken & Absence Reason Modal */}
      {createPortal(
        <AnimatePresence>
          {morningStep === "absence" && (
            <motion.div
              key="morningAbsencePortal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] dark:bg-black/95 bg-slate-900/95 backdrop-blur-md overflow-y-auto custom-scrollbar flex flex-col p-4"
            >
              <div className="w-full flex justify-center p-4 py-8 m-auto relative">
                <motion.div
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.85, opacity: 0 }}
                  transition={{ type: "spring", bounce: 0.4 }}
                  className="relative z-10 max-w-2xl w-full text-center flex flex-col items-center bg-slate-950 border border-rose-500/50 p-6 sm:p-10 rounded-3xl shadow-2xl"
                >
                  <div className="mb-6 relative">
                    <div className="absolute inset-0 bg-rose-500/20 rounded-full blur-xl" />
                    <Skull className="w-20 h-20 sm:w-28 sm:h-28 text-rose-500 drop-shadow-md relative z-10 animate-pulse" />
                  </div>

                  <h1 className="text-3xl sm:text-5xl font-black text-white mb-3 uppercase tracking-widest drop-shadow-md">
                    Consistency Broken
                  </h1>

                  <div className="space-y-3 mb-6 max-w-xl mx-auto text-left">
                    <p className="text-base sm:text-lg text-rose-400 font-mono uppercase tracking-wider text-center font-bold">
                      Momentum lapsed or minimum target missed.
                    </p>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed text-center">
                      Guilt is temporary, but lost time is permanent. The {targetExam || "exam"} competition does not pause, but true discipline is built on how fast you bounce back. Own yesterday honestly, then move forward.
                    </p>
                  </div>

                  {pendingMissedDays.length > 0 ? (
                    <form onSubmit={handleAbsenceContinue} className="w-full space-y-3 mb-6 text-left">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                        Unrecorded Days Debrief ({pendingMissedDays.length} day{pendingMissedDays.length > 1 ? "s" : ""})
                      </label>
                      <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                        {pendingMissedDays.map((dateStr) => (
                          <div key={dateStr} className="bg-slate-900 border border-rose-900/40 rounded-xl p-3">
                            <span className="text-[11px] font-mono font-bold text-rose-400 block mb-1">
                              {formatDateKeyLocal(dateStr)}
                            </span>
                            <input
                              type="text"
                              value={missedDayInputs[dateStr] || ""}
                              onChange={(e) => setMissedDayInputs((prev) => ({ ...prev, [dateStr]: e.target.value }))}
                              placeholder="Reason for missing study..."
                              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white text-xs outline-none focus:border-rose-500"
                              required
                            />
                          </div>
                        ))}
                      </div>
                      <button
                        type="submit"
                        className="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold py-3.5 rounded-xl uppercase tracking-wider text-sm transition-all cursor-pointer shadow-md"
                      >
                        Submit Debrief & View Yesterday's Analysis
                      </button>
                    </form>
                  ) : (
                    <button
                      onClick={handleAbsenceContinue}
                      className="bg-transparent border-2 border-rose-500 text-rose-400 hover:bg-rose-500 hover:text-white px-8 py-3.5 rounded-xl font-bold text-sm tracking-widest uppercase transition-all duration-200 cursor-pointer shadow-md"
                    >
                      Acknowledge & View Yesterday's Analysis
                    </button>
                  )}
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* Consistency Broken Modal (Standalone fallback when not in morning flow) */}
      {createPortal(
        <AnimatePresence>
          {consistencyBroken && morningStep === null && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] dark:bg-black bg-slate-50 overflow-y-auto custom-scrollbar flex flex-col"
            >
              <div className="w-full flex justify-center p-4 py-12 m-auto relative">
                {/* Background breathing effect */}
                <motion.div
                  animate={{ scale: [1, 1.05, 1], opacity: [0.3, 0.5, 0.3] }}
                  transition={{
                    duration: 4,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                  className="absolute inset-0 bg-red-950/30"
                />

                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", bounce: 0.4, duration: 1 }}
                  className="relative z-10 max-w-4xl w-full text-center flex flex-col items-center"
                >
                  <motion.div
                    animate={{ scale: [1, 1.1, 1] }}
                    transition={{
                      duration: 2,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                    className="mb-8 relative"
                  >
                    <div className="absolute inset-0 bg-red-500/20  rounded-full" />
                    <Skull className="w-32 h-32 md:w-48 md:h-48 dark:text-red-400 text-red-700 drop-shadow-md relative z-10" />
                  </motion.div>

                  <h1 className="text-5xl md:text-7xl font-black dark:text-white text-slate-900 mb-6 uppercase tracking-widest drop-shadow-md">
                    Consistency Broken
                  </h1>

                  <div className="space-y-4 mb-12 max-w-2xl mx-auto">
                    <p className="text-xl md:text-3xl dark:text-red-400 text-red-700 font-mono uppercase tracking-widest">
                      You let your guard down.
                    </p>
                    <p className="text-lg md:text-xl dark:text-slate-300 text-slate-900 leading-relaxed">
                      The momentum has stopped. The streak is gone. Guilt is
                      temporary, but the lost time is permanent.
                      <br />
                      <br />
                      <span className="dark:text-white text-slate-900 font-bold">
                        Acknowledge the failure. But the war isn't over.
                        Rebuild.
                      </span>
                    </p>
                  </div>

                  <button
                    onClick={() => setConsistencyBroken(false)}
                    className="bg-transparent border-2 border-red-500 dark:text-red-400 text-red-700 hover:bg-red-500 hover:dark:text-white text-slate-900 px-12 py-5 rounded-none font-black text-xl md:text-2xl tracking-[0.3em] uppercase transition-all duration-300 shadow-md hover:shadow-md"
                  >
                    Forgive & Restart
                  </button>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* Rollover Modal */}
      {createPortal(
        <AnimatePresence>
          {(morningStep === "metrics" || morningStep === "analysis" || (needsRollover && morningStep === null)) && (!firebaseUser || isCloudSyncComplete) && !showNameModal && !isNewUser && !onboardingModalActive && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9998] dark:bg-black bg-slate-50 overflow-y-auto custom-scrollbar flex flex-col"
            >
              <div className="w-full flex justify-center p-4 py-12 m-auto">
                <motion.div
                  initial={{ scale: 0.8, y: 50, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ type: "spring", bounce: 0.5, duration: 0.8 }}
                  className={`dark:bg-slate-900 bg-white border border-cyan-500/30 p-4 sm:p-8 rounded-2xl sm:rounded-3xl w-full text-center shadow-md relative overflow-hidden transition-all duration-300 ${
                    (morningStep === "analysis" || (morningStep === null && rolloverStep === 2)) ? "max-w-5xl" : "max-w-2xl"
                  }`}
                >
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-cyan-500 to-transparent opacity-50" />

                  {(morningStep === "metrics" || (morningStep === null && rolloverStep === 1)) ? (
                    <>
                      <h2 className="text-xl sm:text-3xl font-black dark:text-white text-slate-900 mb-1.5 sm:mb-2 uppercase tracking-widest flex items-center justify-center gap-2 sm:gap-3">
                        <RefreshCw className="w-6 h-6 sm:w-8 sm:h-8 dark:text-cyan-400 text-cyan-700 animate-spin-slow shrink-0" />{" "}
                        New Day Protocol!
                      </h2>
                      <p className="dark:text-cyan-400 text-cyan-700/80 mb-5 sm:mb-8 font-mono text-xs sm:text-sm">
                        Initialize your systems for today. Let's record
                        yesterday's recovery stats.
                      </p>

                      <form
                        onSubmit={handleRolloverSubmit}
                        className="space-y-4 sm:space-y-6"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8">
                          <div>
                            <label className="block dark:text-slate-400 text-slate-600 font-mono text-xs sm:text-sm mb-1.5 sm:mb-2 text-left uppercase border-b dark:border-slate-700 border-slate-300 pb-1.5 sm:pb-2">
                              Sleep Time
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="number"
                                min="0"
                                max="24"
                                value={sleepInput || ""}
                                onChange={(e) => setSleepInput(e.target.value)}
                                placeholder="Hrs"
                                className="w-full dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-xl p-2.5 sm:p-3 dark:text-white text-slate-900 text-center text-base sm:text-lg focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 outline-none transition-all"
                                required
                              />
                              <input
                                type="number"
                                min="0"
                                max="59"
                                value={sleepMinsInput || ""}
                                onChange={(e) =>
                                  setSleepMinsInput(e.target.value)
                                }
                                placeholder="Mins"
                                className="w-full dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-xl p-2.5 sm:p-3 dark:text-white text-slate-900 text-center text-base sm:text-lg focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 outline-none transition-all"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block dark:text-slate-400 text-slate-600 font-mono text-xs sm:text-sm mb-1.5 sm:mb-2 text-left uppercase border-b dark:border-slate-700 border-slate-300 pb-1.5 sm:pb-2">
                              Screen Time
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="number"
                                min="0"
                                max="24"
                                value={screenInput || ""}
                                onChange={(e) => setScreenInput(e.target.value)}
                                placeholder="Hrs"
                                className="w-full dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-xl p-2.5 sm:p-3 dark:text-white text-slate-900 text-center text-base sm:text-lg focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 outline-none transition-all"
                                required
                              />
                              <input
                                type="number"
                                min="0"
                                max="59"
                                value={screenMinsInput || ""}
                                onChange={(e) =>
                                  setScreenMinsInput(e.target.value)
                                }
                                placeholder="Mins"
                                className="w-full dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-xl p-2.5 sm:p-3 dark:text-white text-slate-900 text-center text-base sm:text-lg focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 outline-none transition-all"
                              />
                            </div>
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="w-full bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-sm sm:text-base py-3 sm:py-3.5 rounded-xl shadow-md hover:shadow-md transition-all hover:scale-[1.01] uppercase tracking-wider"
                        >
                          Calculate Yesterday's Report
                        </button>
                      </form>
                    </>
                  ) : (
                    <>
                      {(() => {
                        const yesterdayObj = getLogicalDate();
                        yesterdayObj.setDate(yesterdayObj.getDate() - 1);
                        const yesterdayKey = getStandardDateKey(yesterdayObj);
                        const yesterdayStr = yesterdayObj.toDateString();

                        let targetEntry = history.find(
                          (h) => isSameLogicalDay(h.date, yesterdayKey) || new Date(h.date).toDateString() === yesterdayStr,
                        );
                        if (!targetEntry && history.length > 0) {
                          targetEntry = history[history.length - 1];
                        }

                        const effectiveSleep = targetEntry?.sleepTime ?? (parseFloat(sleepInput) || 7);
                        const effectiveScreen = targetEntry?.screenTime ?? (parseFloat(screenInput) || 2);
                        const effectiveCompleted = targetEntry?.completedTasks || (todos || []).filter((t) => t.completed);
                        const effectivePlanned = targetEntry?.plannedTasks || targetEntry?.completedTasks || todos || [];
                        const effectiveXp = targetEntry?.xpEarned || xpGainedToday || 0;
                        const effectiveHours = targetEntry?.hoursStudied || hoursStudiedToday || 0;

                        // Use live brutal AI feedback when available, otherwise persisted/deterministic report
                        let feedbackText = yesterdayAiFeedback || targetEntry?.aiFeedback;
                        if (!feedbackText || feedbackText.trim().length === 0) {
                          try {
                            const canonicalReport = generateDeterministicCoachReport({
          date: yesterdayKey, scheduleProfile,
                              hours: effectiveHours,
                              sleep: effectiveSleep,
                              screenTime: effectiveScreen,
                              completedTasks: effectiveCompleted,
                              plannedTasks: effectivePlanned,
                              practiceSessions: practiceSessions || [],
                              xpEarned: effectiveXp,
                              targetXp: dailyTarget || 1000,
                              level: level || 1,
                              streakDays: streakDays || 0,
                              history: history.slice(Math.max(0, history.length - 7)),
                              syllabus,
                              accuracy,
                              loggedTasksToday,
                            });
                            feedbackText = `Raw Report: ${canonicalReport.rawReport}\n\nDiagnosis: ${canonicalReport.diagnosis}\n\nVerdict: ${canonicalReport.verdict}\n\nToday's Mission: ${canonicalReport.todayMission}\n\n${canonicalReport.closing}`;
                          } catch (err) {
                            feedbackText = `Diagnosis: Solid foundational study logged yesterday. Focus on active numerical problem sets.\n\nVerdict: Keep consistent pace.\n\nToday's Mission: Solve 30 questions under timed exam conditions.\n\nDiscipline today determines your JEE rank tomorrow.`;
                          }
                        }

                        const displayEntry = {
                          xpEarned: effectiveXp,
                          completedTasks: effectiveCompleted,
                          plannedTasks: effectivePlanned,
                          sleepTime: effectiveSleep,
                          screenTime: effectiveScreen,
                          aiFeedback: feedbackText,
                        };

                        return (
                          <div className="text-left space-y-4 sm:space-y-6">
                            <header className="text-center mb-3 sm:mb-6">
                              <h2 className="text-xl sm:text-2xl font-black dark:text-white text-slate-900 mb-1 uppercase tracking-widest">
                                Yesterday's Analysis
                              </h2>
                              <p className="dark:text-cyan-400 text-cyan-700/80 font-mono text-xs sm:text-sm mb-3 sm:mb-4">
                                Performance Evaluation
                              </p>
                            </header>

                            {/* Stats Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4 mb-4 sm:mb-6">
                              <div className="dark:bg-black bg-white p-2.5 sm:p-4 rounded-xl border dark:border-slate-800 border-slate-200 text-center">
                                <span className="text-[10px] sm:text-xs dark:text-slate-500 text-slate-600 uppercase block mb-0.5 sm:mb-1 font-mono tracking-wider">
                                  XP Earned
                                </span>
                                <span className="text-base sm:text-xl font-bold dark:text-cyan-400 text-cyan-700">
                                  +{displayEntry.xpEarned} XP
                                </span>
                              </div>
                              <div className="dark:bg-black bg-white p-2.5 sm:p-4 rounded-xl border dark:border-slate-800 border-slate-200 text-center">
                                <span className="text-[10px] sm:text-xs dark:text-slate-500 text-slate-600 uppercase block mb-0.5 sm:mb-1 font-mono tracking-wider">
                                  Tasks Done
                                </span>
                                <span className="text-base sm:text-xl font-bold dark:text-emerald-400 text-emerald-700">
                                  {displayEntry.completedTasks.length} / {Math.max(displayEntry.completedTasks.length, (displayEntry.plannedTasks || []).length || displayEntry.completedTasks.length)}
                                </span>
                              </div>
                              <div className="dark:bg-black bg-white p-2.5 sm:p-4 rounded-xl border dark:border-slate-800 border-slate-200 text-center">
                                <span className="text-[10px] sm:text-xs dark:text-slate-500 text-slate-600 uppercase block mb-0.5 sm:mb-1 font-mono tracking-wider">
                                  Sleep
                                </span>
                                <span className="text-base sm:text-xl font-bold dark:text-blue-400 text-blue-700">
                                  {Math.floor(displayEntry.sleepTime || 0)}h {Math.round(((displayEntry.sleepTime || 0) % 1) * 60)}m
                                </span>
                              </div>
                              <div className="dark:bg-black bg-white p-2.5 sm:p-4 rounded-xl border dark:border-slate-800 border-slate-200 text-center">
                                <span className="text-[10px] sm:text-xs dark:text-slate-500 text-slate-600 uppercase block mb-0.5 sm:mb-1 font-mono tracking-wider">
                                  Screen
                                </span>
                                <span className="text-base sm:text-xl font-bold dark:text-rose-400 text-rose-700">
                                  {Math.floor(displayEntry.screenTime || 0)}h {Math.round(((displayEntry.screenTime || 0) % 1) * 60)}m
                                </span>
                              </div>
                            </div>

                            {/* Objectives Logged */}
                            {(() => {
                              const completedIds = new Set((displayEntry.completedTasks || []).map((t: any) => String(t.id || t.text)));
                              const incompletePlanned = (displayEntry.plannedTasks || []).filter(
                                (t: any) => !completedIds.has(String(t.id || t.text)) && !t.completed
                              );
                              const totalCount = (displayEntry.completedTasks || []).length + incompletePlanned.length;
                              if (totalCount === 0) return null;

                              return (
                                <div className="mb-4 sm:mb-6">
                                  <h3 className="text-[11px] sm:text-xs font-bold dark:text-slate-400 text-slate-600 uppercase tracking-widest mb-2 sm:mb-3 flex items-center justify-between">
                                    <span>OBJECTIVES LOGGED ({totalCount})</span>
                                  </h3>
                                  <div className="space-y-1.5 sm:space-y-2 max-h-[160px] overflow-y-auto pr-2 custom-scrollbar">
                                    {displayEntry.completedTasks.map((t, idx) => (
                                      <div
                                        key={t.id || `t-c-${idx}`}
                                        className="flex items-center gap-2 sm:gap-3 p-2 sm:p-3 dark:bg-black bg-white border dark:border-slate-800 border-slate-200 rounded-xl"
                                      >
                                        <div className="w-2 sm:w-2.5 h-2 sm:h-2.5 rounded-full bg-emerald-500 shrink-0" />
                                        <span className="dark:text-slate-200 text-slate-900 text-xs sm:text-sm flex-1 font-medium truncate">
                                          {t.text}
                                        </span>
                                        <span className="dark:text-cyan-400 text-cyan-700 text-xs font-mono font-bold shrink-0">
                                          +{t.xpReward} XP
                                        </span>
                                      </div>
                                    ))}
                                    {incompletePlanned.map((t: any, idx: number) => (
                                      <div
                                        key={t.id || `t-inc-${idx}`}
                                        className="flex items-center gap-2 sm:gap-3 p-2 sm:p-3 dark:bg-rose-950/20 bg-rose-50 border dark:border-rose-900/40 border-rose-200 rounded-xl"
                                      >
                                        <div className="w-2 sm:w-2.5 h-2 sm:h-2.5 rounded-full bg-rose-500 shrink-0" />
                                        <span className="dark:text-rose-200 text-rose-900 text-xs sm:text-sm flex-1 font-medium truncate">
                                          {t.text} <span className="opacity-75 text-[10px] font-mono uppercase tracking-wider ml-1">(Incomplete)</span>
                                        </span>
                                        <span className="dark:text-rose-400 text-rose-700 text-xs font-mono font-bold shrink-0">
                                          0 XP
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* AI Coach Assessment - Single Card matching screenshot */}
                            <div className="bg-cyan-950/20 border border-cyan-800/50 p-3.5 sm:p-5 rounded-xl sm:rounded-2xl mt-3 sm:mt-4 text-left">
                              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4 flex-wrap">
                                <h3 className="flex items-center gap-2 dark:text-cyan-400 text-cyan-700 font-bold uppercase text-xs sm:text-sm tracking-wider">
                                  <BrainCircuit className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                                  <span>Coach Assessment</span>
                                  {yesterdayAiSource === "ai" && (
                                    <span className="text-[10px] font-mono normal-case font-medium dark:text-emerald-400 text-emerald-700">
                                      · AI Mentor{yesterdayAiModel ? ` (${yesterdayAiModel})` : ""}
                                    </span>
                                  )}
                                  {isGeneratingYesterdayAi && (
                                    <span className="text-[10px] font-mono normal-case font-medium dark:text-cyan-300 text-cyan-700">
                                      · Analyzing all stats…
                                    </span>
                                  )}
                                </h3>
                                {canAiMentor && isAiMentorConfiguredAndEnabled() && (
                                  <button
                                    type="button"
                                    disabled={isGeneratingYesterdayAi}
                                    onClick={() => void runYesterdayAiAnalysis([])}
                                    className="px-2 py-1 rounded-lg border dark:border-cyan-800/60 border-cyan-300 dark:text-cyan-300 text-cyan-700 hover:bg-cyan-500/10 text-[10px] sm:text-xs font-mono flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <RefreshCw className={`w-3 h-3 ${isGeneratingYesterdayAi ? "animate-spin" : ""}`} />
                                    {isGeneratingYesterdayAi ? "Generating…" : "Regenerate AI"}
                                  </button>
                                )}
                              </div>
                              {yesterdayAiSource === "offline" && yesterdayAiFallbackReason && !isGeneratingYesterdayAi && (
                                <p className="text-[10px] sm:text-xs font-mono dark:text-amber-400/90 text-amber-700 mb-2">
                                  {yesterdayAiFallbackReason}
                                </p>
                              )}
                              <div className="dark:text-slate-300 text-slate-800 text-xs sm:text-sm leading-relaxed space-y-2 sm:space-y-3 font-normal">
                                {displayEntry.aiFeedback.split("\n\n").map((paragraph: string, idx: number, arr: string[]) => {
                                  const match = paragraph.match(/^(Raw Report|Diagnosis|Verdict|Today's Mission|Closing):\s*([\s\S]*)$/i);
                                  if (match) {
                                    return (
                                      <p key={`idx-${idx}`} className="leading-relaxed">
                                        <span className="font-bold dark:text-white text-slate-900">{match[1]}:</span>{" "}
                                        <span>{match[2]}</span>
                                      </p>
                                    );
                                  }
                                  const isClosing = idx === arr.length - 1;
                                  return (
                                    <p
                                      key={`idx-${idx}`}
                                      className={
                                        isClosing
                                          ? "pt-2 font-medium dark:text-slate-200 text-slate-800 italic border-t dark:border-slate-800/80 border-slate-200 mt-2"
                                          : "leading-relaxed"
                                      }
                                    >
                                      {paragraph}
                                    </p>
                                  );
                                })}
                              </div>
                            </div>
                            <button
                              onClick={morningStep ? handleCompleteMorningFlow : closeRollover}
                              className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm sm:text-base py-3 sm:py-3.5 rounded-xl shadow-md hover:shadow-md transition-all hover:scale-[1.01] uppercase tracking-widest mt-4 sm:mt-6 cursor-pointer"
                            >
                              Init Day Protocol & Enter Command Center
                            </button>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* Missed Days Modal */}
      {createPortal(
        <AnimatePresence>
          {pendingMissedDays.length > 0 && !needsRollover && morningStep === null && (!firebaseUser || isCloudSyncComplete) && !showNameModal && !isNewUser && !onboardingModalActive && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9998] dark:bg-black bg-slate-50 overflow-y-auto custom-scrollbar flex flex-col"
            >
              <div className="w-full flex justify-center p-4 py-12 m-auto">
                <motion.div
                  initial={{ scale: 0.9, y: 20, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ type: "spring", bounce: 0.4, duration: 0.6 }}
                  className="dark:bg-slate-950 bg-white border border-rose-500/50 p-6 sm:p-8 rounded-3xl max-w-xl w-full text-center shadow-md relative overflow-hidden my-8"
                >
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-rose-500 to-transparent opacity-50" />

                  <h2 className="text-2xl font-black dark:text-rose-400 text-rose-700 mb-2 uppercase tracking-widest flex items-center justify-center gap-3">
                    <AlertCircle className="w-8 h-8 dark:text-rose-400 text-rose-700 animate-pulse" />{" "}
                    MISSION DEBRIEF & RECOVERY
                  </h2>
                  <p className="dark:text-slate-400 text-slate-600 mb-6 font-mono text-sm leading-relaxed">
                    Identify friction points or obstacles for these unrecorded
                    days so Tracker 360 can calibrate your pace and adapt your
                    roadmap without guilt. Consistency is built on fast recovery.
                  </p>

                  <form
                    onSubmit={handleMissedDaysSubmit}
                    className="space-y-4 max-h-[50vh] overflow-y-auto pr-2 custom-scrollbar text-left mb-6"
                  >
                    {pendingMissedDays.map((dateStr) => {
                      return (
                        <div
                          key={dateStr}
                          className="dark:bg-black bg-slate-50 border border-rose-900/50 rounded-xl p-4"
                        >
                          <label className="block dark:text-rose-400 text-rose-700 font-black text-sm mb-2 uppercase border-b border-rose-900/50 pb-2">
                            {formatDateKeyLocal(dateStr)}{" "}
                            - TARGET MISSED
                          </label>
                          <textarea
                            value={missedDayInputs[dateStr] || ""}
                            onChange={(e) =>
                              setMissedDayInputs((prev) => ({
                                ...prev,
                                [dateStr]: e.target.value,
                              }))
                            }
                            placeholder="I failed to execute because..."
                            className="w-full dark:bg-slate-900/80 bg-white border dark:border-slate-700 border-slate-300/80 rounded-lg p-3 dark:text-white text-slate-900 text-sm focus:border-rose-500 focus:ring-1 focus:ring-rose-500 outline-none transition-all placeholder:text-slate-500 font-mono resize-none h-20"
                            required
                          />
                        </div>
                      );
                    })}
                    <button
                      type="submit"
                      className="w-full bg-gradient-to-r from-rose-700 to-rose-900 hover:from-rose-600 hover:to-rose-800 text-white font-black text-lg py-4 rounded-xl shadow-md hover:shadow-md transition-all hover:scale-[1.02] mt-4 uppercase tracking-widest sticky bottom-0 border border-rose-500/30"
                    >
                      SUBMIT & ACCEPT PENALTY
                    </button>
                  </form>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* Level Up Notification */}
      <AnimatePresence>
        {showLevelUp && (
          <motion.div
            initial={{ opacity: 0, y: 50, x: 20 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: 50, x: 20, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed bottom-4 md:bottom-10 right-4 md:right-10 z-[9999] max-w-sm dark:bg-slate-900/90 bg-white border border-pink-500/50 shadow-md rounded-xl p-4 flex gap-4 pr-10"
          >
            <div className="flex-shrink-0">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-pink-500/20 to-emerald-500/20 flex items-center justify-center relative">
                <Trophy className="w-5 h-5 text-pink-400" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full animate-ping" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full border-2 border-slate-900" />
              </div>
            </div>
            <div>
              <h4 className="text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-emerald-400 font-black uppercase tracking-widest text-xs mb-1 flex items-center gap-2">
                LEVEL UP ACHIEVED
              </h4>
              <p className="dark:text-slate-300 text-slate-900 text-sm leading-relaxed font-bold">
                You are now Level {level}!
              </p>
              <p className="dark:text-slate-400 text-slate-600 text-xs mt-1">
                Keep pushing towards your ultimate goal.
              </p>
            </div>
            <button
              onClick={() => setShowLevelUp(false)}
              className="absolute top-2 right-2 p-1 dark:text-slate-500 text-slate-600 hover:dark:text-white text-slate-900 transition-colors"
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tracker 360 Daily Goal Box Briefing Modal */}
      <Tracker360GoalBox
        isOpen={showTracker360GoalBox}
        onClose={handleDismissTracker360GoalBox}
        tasks={todayBacklogTasks}
        backlogPlan={backlogPlan}
        onStartTask={handleStartTask}
      />

      {/* Top Navigation Bar with Mobile Scroll-Vanishing & Dynamic Re-emergence */}
      <nav
        className={`sticky top-0 z-40 w-full border-b dark:border-white/5 border-black/5 dark:bg-[#0a0f16]/90 bg-white/90 backdrop-blur-xl flex items-center justify-between px-3 py-2 md:px-6 md:py-3 transition-all duration-300 ease-out ${
          !isAtTop && scrollDirection === "down"
            ? "-translate-y-full opacity-0 pointer-events-none md:translate-y-0 md:opacity-100 md:pointer-events-auto"
            : "translate-y-0 opacity-100 pointer-events-auto shadow-sm dark:shadow-[0_4px_20px_rgba(0,0,0,0.5)]"
        }`}
        style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
      >
        {/* Empty div for flex balance if needed, or theme toggle placeholder */}
        <div className="hidden md:block w-10"></div>

        {/* Navigation Links */}
        <div
          role="tablist"
          aria-label="Main Navigation"
          onKeyDown={handleNavigationKeyDown}
          className="hidden md:flex items-center justify-center gap-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isLocked = level < tab.requiredLevel;
            const isProfile = tab.id === "profile";
            let progressPercent = 0;
            let xpReq = 0;
            if (isLocked) {
              xpReq = getXpForLevel(tab.requiredLevel, totalXpGoal);
              progressPercent = Math.min(100, Math.max(0, (xp / xpReq) * 100));
            }
            return (
              <motion.button
                key={tab.id}
                id={`tab-btn-${tab.id}`}
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-label={tab.label}
                onClick={() => {
                  if (isLocked) {
                    showToast(
                      `Unlock ${tab.label} at Level ${tab.requiredLevel} (${Math.ceil(xpReq - xp)} XP left)`,
                    );
                  } else {
                    handleTabChange(tab.id);
                  }
                }}
                whileHover={!isLocked ? { scale: 1.05 } : {}}
                whileTap={!isLocked ? { scale: 0.95 } : {}}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-300 relative group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0a0f16] ${
                  isActive
                    ? "text-cyan-900 dark:text-white bg-cyan-500/15 dark:bg-cyan-950/60 border border-cyan-500/30 shadow-md"
                    : isLocked
                      ? "text-slate-500 dark:text-slate-600 cursor-not-allowed opacity-50"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-cyan-500/10 dark:hover:bg-cyan-950/30 border border-transparent hover:border-cyan-500/10"
                } ${isProfile ? "ml-2 border border-purple-500/20 bg-purple-500/10 dark:bg-purple-950/20 shadow-md hover:border-purple-500/40" : ""}`}
              >
                {isActive && (
                  <div
                    className={`absolute inset-0 rounded-lg animate-pulse pointer-events-none ${isProfile ? "bg-purple-500/10" : "bg-cyan-500/10"}`}
                  />
                )}

                {isProfile ? (
                  <div className="relative flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border border-purple-400/50 animate-[spin_4s_linear_infinite]" />
                    <div className="absolute inset-0 rounded-full border border-purple-500/30 animate-[spin_3s_linear_infinite_reverse]" />
                    <Icon
                      className={`w-4 h-4 transition-all duration-300 ${isActive ? "dark:text-purple-400 text-purple-700 drop-shadow-md icon-glow-purple" : "dark:text-purple-300 dark:text-purple-400 text-purple-700 group-hover:text-purple-200 icon-glow-purple"}`}
                    />
                  </div>
                ) : (
                  <motion.div
                    whileHover={!isLocked ? { scale: 1.2, rotate: 10 } : {}}
                    transition={{ duration: 0.5 }}
                  >
                    {isLocked ? (
                      <LockIcon className="w-4 h-4" />
                    ) : ((tab.id === "analytics" && !canAnalytics) || (tab.id === "backlog" && !canTracker360)) ? (
                      <div className="relative">
                        <Icon
                          className={`w-4 h-4 transition-all duration-300 ${isActive ? "dark:text-cyan-400 text-cyan-700 drop-shadow-md" : "group-hover:dark:text-cyan-300 dark:text-cyan-400 text-cyan-700 group-hover:drop-shadow-md"}`}
                        />
                        <LockIcon className="w-2.5 h-2.5 text-amber-400 absolute -top-1 -right-1.5" />
                      </div>
                    ) : (
                      <Icon
                        className={`w-4 h-4 transition-all duration-300 ${isActive ? "dark:text-cyan-400 text-cyan-700 drop-shadow-md" : "group-hover:dark:text-cyan-300 dark:text-cyan-400 text-cyan-700 group-hover:drop-shadow-md"}`}
                      />
                    )}
                  </motion.div>
                )}

                <div className="flex items-center gap-1.5 relative z-10 mr-0.5">
                  <span
                    className={`font-bold tracking-wider text-[13px] ${isProfile ? (isActive ? "text-purple-900 dark:text-purple-100" : "text-purple-800 dark:text-purple-200") : ""} ${tab.id === "settings" ? "hidden" : ""}`}
                  >
                    {tab.label}
                  </span>
                  {isProfile && (
                    <span className="bg-purple-600/30 dark:text-purple-300 dark:text-purple-400 text-purple-700 border border-purple-500/30 text-[10px] font-black px-1.5 py-0.5 rounded">
                      Lv{level}
                    </span>
                  )}
                </div>
                {tab.id === "settings" && (
                  <div className="hidden md:block absolute top-full mt-2 left-1/2 -translate-x-1/2 dark:bg-slate-800 bg-white border dark:border-slate-700 border-slate-200 shadow-xl rounded-lg px-3 py-1.5 opacity-0 group-hover:opacity-100 transition-all duration-300 pointer-events-none z-50 whitespace-nowrap transform translate-y-1 group-hover:translate-y-0">
                    <span className="text-xs font-bold dark:text-slate-300 text-slate-700">
                      {tab.label}
                    </span>
                  </div>
                )}

                {isLocked && !isProfile && (
                  <div className="absolute top-1 right-1 flex flex-col items-end gap-0.5 pointer-events-none">
                    <span className="px-1.5 py-[2px] dark:bg-slate-800 bg-slate-100 text-[8px] dark:text-slate-400 text-slate-600 rounded border dark:border-slate-700 border-slate-300 leading-none shadow-md">
                      Lvl {tab.requiredLevel}
                    </span>
                  </div>
                )}
                {isActive && (
                  <motion.div
                    layoutId="activeTabIndicatorDesktop"
                    className={`absolute -bottom-px left-2 right-2 h-0.5 shadow-md rounded-full ${isProfile ? "bg-purple-400 shadow-md" : "bg-cyan-400"}`}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Theme Toggle (Right aligned) */}
        <div className="hidden md:flex justify-end w-10">
          <motion.button
            whileHover={{ scale: 1.1, rotate: 15 }}
            whileTap={{ scale: 0.9 }}
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="w-8 h-8 rounded-full border dark:border-white/10 border-black/10 dark:bg-white/5 bg-black/5 flex items-center justify-center text-slate-600 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400 hover:border-cyan-500/50 dark:hover:bg-cyan-950/30 hover:bg-cyan-50 hover:shadow-md transition-all relative group cursor-pointer"
          >
            <div className="absolute inset-0 bg-cyan-400/20 opacity-0 group-hover:opacity-100 transition-opacity " />
            <Moon size={14} className="relative z-10 hidden dark:block" />
            <Sun size={14} className="relative z-10 block dark:hidden" />
          </motion.button>
        </div>

        {/* Mobile Navigation Bar */}
        <div
          role="tablist"
          aria-label="Mobile Navigation"
          onKeyDown={handleNavigationKeyDown}
          className="md:hidden flex items-center w-full justify-start overflow-x-auto no-scrollbar gap-1 px-1"
        >
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="flex flex-col items-center justify-center gap-1 p-1.5 rounded-lg flex-shrink-0 transition-all duration-300 dark:text-slate-400 text-slate-600 hover:dark:text-slate-200 text-slate-900 border border-transparent hover:bg-cyan-950/30"
          >
            <Moon size={18} className="hidden dark:block" />
            <Sun size={18} className="block dark:hidden" />
          </motion.button>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isLocked = level < tab.requiredLevel;
            const isProfile = tab.id === "profile";
            let progressPercent = 0;
            let xpReq = 0;
            if (isLocked) {
              xpReq = getXpForLevel(tab.requiredLevel, totalXpGoal);
              progressPercent = Math.min(100, Math.max(0, (xp / xpReq) * 100));
            }
            return (
              <motion.button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-label={tab.label}
                id={`mobile-tab-btn-${tab.id}`}
                onClick={() => {
                  if (isLocked) {
                    showToast(
                      `Unlock ${tab.label} at Level ${tab.requiredLevel} (${Math.ceil(xpReq - xp)} XP left)`,
                    );
                  } else {
                    handleTabChange(tab.id);
                  }
                }}
                whileTap={!isLocked ? { scale: 0.9 } : {}}
                className={`flex flex-col items-center gap-1 p-1.5 rounded-lg transition-all duration-300 flex-shrink-0 relative group ${
                  isActive
                    ? "text-cyan-900 dark:text-white bg-cyan-500/15 dark:bg-cyan-950/60 border border-cyan-500/30"
                    : isLocked
                      ? "text-slate-500 dark:text-slate-600 cursor-not-allowed opacity-50"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-cyan-500/10 dark:hover:bg-cyan-950/30 border border-transparent"
                } ${isProfile ? "border border-purple-500/20 bg-purple-500/10 dark:bg-purple-950/20 shadow-md" : ""}`}
              >
                {isActive && (
                  <div
                    className={`absolute inset-0 rounded-lg animate-pulse pointer-events-none ${isProfile ? "bg-purple-500/10" : "bg-cyan-500/10"}`}
                  />
                )}

                {isProfile ? (
                  <div className="relative flex items-center justify-center p-0.5 mt-0.5">
                    <div className="absolute inset-0 rounded-full border border-purple-400/50 animate-[spin_4s_linear_infinite]" />
                    <div className="absolute inset-0 rounded-full border border-purple-500/30 animate-[spin_3s_linear_infinite_reverse]" />
                    <Icon
                      className={`w-4 h-4 transition-all duration-300 ${isActive ? "dark:text-purple-400 text-purple-700 drop-shadow-md icon-glow-purple" : "dark:text-purple-300 dark:text-purple-400 text-purple-700 icon-glow-purple"}`}
                    />
                  </div>
                ) : (
                  <motion.div
                    whileTap={!isLocked ? { rotate: -10 } : {}}
                    transition={{ duration: 0.3 }}
                  >
                    {isLocked ? (
                      <LockIcon className="w-4 h-4" />
                    ) : ((tab.id === "analytics" && !canAnalytics) || (tab.id === "backlog" && !canTracker360)) ? (
                      <div className="relative">
                        <Icon
                          className={`w-4 h-4 transition-all duration-300 ${isActive ? "dark:text-cyan-400 text-cyan-700 drop-shadow-md" : "group-hover:dark:text-cyan-300 dark:text-cyan-400 text-cyan-700 group-hover:drop-shadow-md"}`}
                        />
                        <LockIcon className="w-2.5 h-2.5 text-amber-400 absolute -top-1 -right-1.5" />
                      </div>
                    ) : (
                      <Icon
                        className={`w-4 h-4 transition-all duration-300 ${isActive ? "dark:text-cyan-400 text-cyan-700 drop-shadow-md" : "group-hover:dark:text-cyan-300 dark:text-cyan-400 text-cyan-700 group-hover:drop-shadow-md"}`}
                      />
                    )}
                  </motion.div>
                )}

                <div className="flex items-center gap-1 relative z-10 mb-0.5 mt-0.5">
                  <span
                    className={`font-bold tracking-widest text-[9px] ${isProfile ? (isActive ? "text-purple-900 dark:text-purple-100" : "text-purple-800 dark:text-purple-200") : ""} ${tab.id === "settings" ? "hidden" : ""}`}
                  >
                    {tab.label}
                  </span>
                  {isProfile && (
                    <span className="bg-purple-600/30 dark:text-purple-300 dark:text-purple-400 text-purple-700 border border-purple-500/30 text-[8px] font-black px-1 rounded-sm leading-none flex items-center">
                      Lv{level}
                    </span>
                  )}
                </div>

                {isLocked && !isProfile && (
                  <div className="absolute top-1 right-1 flex flex-col items-end gap-0.5 pointer-events-none">
                    <span className="px-1 py-[1px] dark:bg-slate-800 bg-slate-100 text-[6px] dark:text-slate-400 text-slate-600 rounded border dark:border-slate-700 border-slate-300 leading-none shadow-md whitespace-nowrap">
                      {Math.ceil(xpReq - xp)} XP left
                    </span>
                    <div className="w-6 h-0.5 dark:bg-slate-800 bg-slate-100 rounded-full overflow-hidden border dark:border-slate-700 border-slate-300">
                      <div
                        className="h-full bg-cyan-600 transition-all duration-500"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                )}
                {isActive && (
                  <div
                    className={`absolute -bottom-px left-1 right-1 h-0.5 shadow-md rounded-full ${isProfile ? "bg-purple-400 shadow-md" : "bg-cyan-400"}`}
                  />
                )}
              </motion.button>
            );
          })}
        </div>
      </nav>

      {/* Main Brand Header - Smoothly vanishes on mobile when scrolling down, only re-emerges when reaching the top */}
      <header
        className={`relative text-center shrink-0 transition-all duration-400 ease-out overflow-hidden md:overflow-visible ${
          isAtTop
            ? "opacity-100 translate-y-0 max-h-[300px] pt-4 pb-2 px-2 md:pt-12 md:pb-6 md:px-6 pointer-events-auto"
            : "opacity-0 -translate-y-6 max-h-0 pt-0 pb-0 px-2 pointer-events-none md:opacity-100 md:translate-y-0 md:max-h-none md:pt-12 md:pb-6 md:px-6 md:pointer-events-auto md:overflow-visible"
        }`}
      >
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="inline-flex items-center justify-center gap-2 md:gap-4 mb-2 md:mb-4"
        >
          <motion.div
            animate={{ y: [0, -10, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            whileHover={{ scale: 1.2, rotate: 12 }}
            whileTap={{ scale: 0.9 }}
            className="group cursor-pointer relative hidden sm:block"
          >
            <Trophy className="w-8 h-8 md:w-12 md:h-12 text-yellow-500 dark:text-yellow-400 icon-glow-yellow transition-all duration-300 drop-shadow-[0_0_15px_rgba(234,179,8,0.5)]" />
          </motion.div>

          <h1 className="text-4xl sm:text-5xl md:text-7xl lg:text-8xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 dark:from-[#9effff] dark:via-[#4ba8ff] dark:to-[#d8b4fe] drop-shadow-[0_0_35px_rgba(59,130,246,0.35)]">
            LevelUp Study
          </h1>

          <motion.div
            animate={{ y: [0, -10, 0] }}
            transition={{
              duration: 3.5,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 0.5,
            }}
            whileHover={{ scale: 1.2, rotate: -12 }}
            whileTap={{ scale: 0.9 }}
            className="group cursor-pointer relative hidden sm:block"
          >
            <Zap className="w-8 h-8 md:w-12 md:h-12 text-cyan-500 dark:text-cyan-400 icon-glow-cyan transition-all duration-300 drop-shadow-[0_0_15px_rgba(6,182,212,0.5)]" />
          </motion.div>
        </motion.div>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.4 }}
          className="text-sm md:text-lg dark:text-cyan-200 text-cyan-700/80 font-medium flex items-center justify-center gap-1 md:gap-2 leading-tight"
        >
          <span className="text-base md:text-xl hidden sm:inline">🎮</span>
          <span className="hidden sm:inline">
            Transform your study journey into an epic RPG adventure
          </span>
          <span className="sm:hidden text-xs">RPG-style study adventure</span>
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.4 }}
          className="mt-2 md:mt-4 inline-block dark:bg-black bg-white border dark:border-white/10 border-black/10 px-4 py-1 md:px-6 md:py-2 rounded-full mx-auto max-w-full overflow-hidden"
        >
          <p className="text-[10px] md:text-sm font-mono dark:text-amber-300/90 dark:text-amber-400 text-amber-700 font-bold italic truncate">
            "{quote}"
          </p>
        </motion.div>
      </header>

      {/* Top Loading Progress Bar */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab + "-loader"}
          className="fixed top-0 left-0 right-0 h-1 z-[9999] pointer-events-none"
        >
          <motion.div
            initial={{ width: "0%", opacity: 1 }}
            animate={{ width: "100%", opacity: 0 }}
            transition={{
              width: { duration: 0.4, ease: "easeInOut" },
              opacity: { duration: 0.2, delay: 0.3 },
            }}
            className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 shadow-md"
          />
        </motion.div>
      </AnimatePresence>

      <main
        className="flex-1 relative p-2 sm:p-4 md:p-6 lg:p-10 pb-2 flex flex-col"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="flex-1 overflow-visible relative">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: direction * 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              duration: 0.12,
              ease: "easeOut",
            }}
            className="max-w-7xl mx-auto w-full relative"
          >
            <ErrorBoundary key={activeTab} inline>
              <Suspense fallback={<PageSkeleton />}>
                {renderContent()}
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </div>

        {/* Footer with Compliance Links */}
        <footer className="mt-12 py-6 text-center border-t dark:border-white/5 border-black/5 space-y-2 px-4">
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium dark:text-slate-400 text-slate-600">
            <a href="/home" className="hover:text-cyan-500 transition-colors">
              About &amp; Google Data Usage
            </a>
            <span className="opacity-40">•</span>
            <a href="/pricing" className="hover:text-cyan-500 transition-colors">
              Pricing
            </a>
            <span className="opacity-40">•</span>
            <a href="/refund" className="hover:text-cyan-500 transition-colors">
              Refund Policy
            </a>
            <span className="opacity-40">•</span>
            <a href="/privacy" className="hover:text-cyan-500 transition-colors">
              Privacy Policy
            </a>
            <span className="opacity-40">•</span>
            <a href="/terms" className="hover:text-cyan-500 transition-colors">
              Terms of Service
            </a>
            <span className="opacity-40">•</span>
            <a href="mailto:madhavjaiswal236@gmail.com" className="hover:text-cyan-500 transition-colors">
              Contact
            </a>
          </div>
          <p className="dark:text-slate-400 text-slate-600 text-xs tracking-wide">
            LevelUp Study (Tracker 360) • Hosted on verified domain <span className="font-mono">levelupstudy.vercel.app</span>
          </p>
          <p className="dark:text-slate-400 text-slate-600 text-xs font-medium tracking-wide">
            Built with ❤️ by Madhav
          </p>
        </footer>
      </main>

      {/* Pro Tip Indicator */}
      <AnimatePresence>
        {proTip && (
          <motion.div
            initial={{ opacity: 0, y: 50, x: 20 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: 50, x: 20, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed bottom-4 md:bottom-10 right-4 md:right-10 z-[9998] max-w-sm dark:bg-slate-900/90 bg-white border border-amber-500/50 shadow-md rounded-xl p-4 flex gap-4 pr-10"
          >
            <div className="flex-shrink-0">
              <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center relative">
                <BrainCircuit className="w-5 h-5 dark:text-amber-400 text-amber-700" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full animate-ping" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full border-2 border-slate-900" />
              </div>
            </div>
            <div>
              <h4 className="dark:text-amber-400 text-amber-700 font-bold uppercase tracking-widest text-xs mb-1 flex items-center gap-2">
                Pro Tip: {proTip.title}
              </h4>
              <p className="dark:text-slate-300 text-slate-900 text-sm leading-relaxed">
                {proTip.message}
              </p>
            </div>
            <button
              onClick={() => setProTip(null)}
              className="absolute top-2 right-2 p-1 dark:text-slate-500 text-slate-600 hover:dark:text-white text-slate-900 transition-colors"
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Toast Message */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 50, x: 20 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: 50, x: 20, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed bottom-4 md:bottom-10 right-4 md:right-10 z-[9999] max-w-sm dark:bg-slate-900/90 bg-white border border-cyan-500/50 shadow-md rounded-xl p-4 flex gap-4 pr-10"
          >
            <div className="flex-shrink-0">
              <div className="w-10 h-10 rounded-full bg-cyan-500/20 flex items-center justify-center relative">
                <LockIcon className="w-5 h-5 dark:text-cyan-400 text-cyan-700" />
              </div>
            </div>
            <div className="flex flex-col justify-center">
              <h4 className="dark:text-cyan-400 text-cyan-700 font-bold uppercase tracking-widest text-xs mb-1 flex items-center gap-2">
                {/\b(unlock|locked)\b/i.test(toastMessage) ? "Locked" : "Notice"}
              </h4>
              <p className="dark:text-slate-300 text-slate-900 text-sm leading-relaxed font-medium">
                {toastMessage}
              </p>
            </div>
            <button
              onClick={() => setToastMessage("")}
              className="absolute top-2 right-2 p-1 dark:text-slate-500 text-slate-600 hover:dark:text-white text-slate-900 transition-colors"
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {createPortal(
        <AnimatePresence>
          {showShortcutsModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[10001] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setShowShortcutsModal(false)}
            >
              <motion.div
                initial={{ scale: 0.95, y: 15 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 15 }}
                transition={{ type: "spring", duration: 0.3 }}
                className="dark:bg-slate-900 bg-white border dark:border-cyan-500/30 border-slate-200 p-6 md:p-8 rounded-2xl max-w-2xl w-full text-left shadow-2xl relative overflow-hidden dark:text-white text-slate-900"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header decor */}
                <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-50" />

                {/* Header */}
                <div className="flex items-center justify-between mb-6 border-b dark:border-slate-800 border-slate-200 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg dark:bg-cyan-500/10 bg-cyan-50 border dark:border-cyan-500/30 border-cyan-200 flex items-center justify-center">
                      <Keyboard className="w-5 h-5 dark:text-cyan-400 text-cyan-700 animate-pulse" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold tracking-wider uppercase dark:text-white text-slate-900">
                        System Commands
                      </h2>
                      <p className="text-xs dark:text-slate-400 text-slate-600 font-mono">
                        Global Keyboard Shortcuts Help
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowShortcutsModal(false)}
                    className="p-1.5 rounded-lg border dark:border-slate-800 border-slate-200 dark:hover:border-slate-700 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 dark:text-slate-400 text-slate-600 hover:text-slate-900 dark:hover:text-white transition-all"
                    aria-label="Close shortcuts overlay"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Body */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Tab Shortcuts */}
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-widest dark:text-cyan-400 text-cyan-700 border-b dark:border-slate-800/60 border-slate-200 pb-1.5 mb-3">
                      Jump to Section
                    </h3>
                    <div className="space-y-2.5">
                      {[
                        {
                          key: "D",
                          label: "Dashboard",
                          desc: "Main station & timers",
                          icon: LayoutDashboard,
                          req: 1,
                        },
                        {
                          key: "Y",
                          label: "Syllabus",
                          desc: "Subjects & masteries",
                          icon: BookOpen,
                          req: 1,
                        },
                        {
                          key: "A",
                          label: "Analytics",
                          desc: "XP charts & reports",
                          icon: LineChart,
                          req: 1,
                        },
                        {
                          key: "H",
                          label: "History",
                          desc: "Study archives & logs",
                          icon: RefreshCw,
                          req: 1,
                        },
                        {
                          key: "M",
                          label: "Missions",
                          desc: "XP quests & tasks",
                          icon: Target,
                          req: 3,
                        },
                        {
                          key: "P",
                          label: "Habits",
                          desc: "Daily habits, goals & Life OS",
                          icon: Shield,
                          req: 4,
                        },
                        {
                          key: "B",
                          label: "Tracker 360",
                          desc: "Multi-subject study & rotation",
                          icon: Layers,
                          req: 1,
                        },
                        {
                          key: "I",
                          label: "Profile",
                          desc: "Identity & profile settings",
                          icon: User,
                          req: 1,
                        },
                        {
                          key: "G",
                          label: "Settings",
                          desc: "General preferences",
                          icon: SettingsIcon,
                          req: 1,
                        },
                      ].map((item) => {
                        const isLocked = level < item.req;
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.key}
                            className="flex items-center justify-between group p-1.5 rounded-lg dark:hover:bg-slate-800/30 hover:bg-slate-100/70 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`w-4 h-4 flex-shrink-0 ${isLocked ? "dark:text-slate-600 text-slate-400" : "dark:text-slate-300 text-slate-700"}`}
                              />
                              <div className="min-w-0">
                                <span
                                  className={`text-xs font-semibold block leading-none truncate ${isLocked ? "dark:text-slate-600 text-slate-400 line-through" : "dark:text-slate-200 text-slate-800"}`}
                                >
                                  {item.label}
                                </span>
                                <span className="text-[10px] dark:text-slate-400 text-slate-500 block truncate mt-0.5">
                                  {item.desc}
                                </span>
                              </div>
                              {isLocked && (
                                <span className="text-[9px] font-mono text-amber-600 border border-amber-500/20 bg-amber-500/5 px-1 rounded-sm leading-none flex-shrink-0">
                                  Lvl {item.req}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <kbd className="px-1.5 py-0.5 text-[9px] font-mono font-bold dark:bg-slate-950 bg-slate-100 border dark:border-slate-700/80 border-slate-300 rounded shadow dark:text-slate-300 text-slate-600">
                                Shift
                              </kbd>
                              <span className="dark:text-slate-500 text-slate-400 text-[10px] font-mono">
                                +
                              </span>
                              <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-bold dark:bg-slate-950 bg-slate-100 border dark:border-slate-700/80 border-slate-300 rounded shadow dark:text-cyan-400 text-cyan-700 uppercase">
                                {item.key}
                              </kbd>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Action Shortcuts */}
                  <div className="flex flex-col justify-between">
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-widest dark:text-cyan-400 text-cyan-700 border-b dark:border-slate-800/60 border-slate-200 pb-1.5 mb-3">
                        Action Shortcuts
                      </h3>
                      <div className="space-y-3">
                        {[
                          {
                            keys: ["Shift", "S"],
                            label: "Pomodoro Timer",
                            desc: "Launch focus mode immediately",
                            icon: Zap,
                          },
                          {
                            keys: ["Shift", "N"],
                            label: "Create Task",
                            desc: "Quick-add task modal",
                            icon: Zap,
                          },
                          {
                            keys: ["Shift", "C"],
                            label: "Calendar Setup",
                            desc: "Connect/configure Google Calendar",
                            icon: Calendar,
                          },
                          {
                            keys: ["Shift", "?"],
                            label: "Keyboard Help",
                            desc: "Toggle this command helper overlay",
                            icon: HelpCircle,
                          },
                          {
                            keys: ["Esc"],
                            label: "Close Modal",
                            desc: "Close any active overlay helper",
                            icon: X,
                          },
                        ].map((item, idx) => {
                          const Icon = item.icon;
                          return (
                            <div
                              key={idx}
                              className="flex items-center justify-between p-1.5 rounded-lg dark:hover:bg-slate-800/30 hover:bg-slate-100/70 transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon className="w-4 h-4 dark:text-cyan-400 text-cyan-700 flex-shrink-0" />
                                <div className="min-w-0">
                                  <span className="text-xs font-semibold dark:text-slate-200 text-slate-800 block leading-none truncate">
                                    {item.label}
                                  </span>
                                  <span className="text-[10px] dark:text-slate-400 text-slate-500 block truncate mt-0.5">
                                    {item.desc}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                {item.keys.map((k, kIdx) => (
                                  <React.Fragment key={kIdx}>
                                    {kIdx > 0 && (
                                      <span className="dark:text-slate-500 text-slate-400 text-[10px] font-mono">
                                        +
                                      </span>
                                    )}
                                    <kbd
                                      className={`px-1.5 py-0.5 text-[10px] font-mono font-bold dark:bg-slate-950 bg-slate-100 border dark:border-slate-700/80 border-slate-300 rounded shadow ${k === "Shift" ? "dark:text-slate-300 text-slate-600" : "dark:text-cyan-400 text-cyan-700"}`}
                                    >
                                      {k}
                                    </kbd>
                                  </React.Fragment>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-6 md:mt-0 p-3 dark:bg-slate-950/40 bg-slate-50 rounded-xl border dark:border-slate-800/60 border-slate-200">
                      <p className="text-[11px] dark:text-slate-400 text-slate-600 leading-relaxed font-mono">
                        💡{" "}
                        <span className="dark:text-cyan-400 text-cyan-700 font-semibold">
                          Protip:
                        </span>{" "}
                        You can also use{" "}
                        <kbd className="px-1 py-0.5 dark:bg-slate-800 bg-slate-200 border dark:border-slate-700 border-slate-300 rounded dark:text-slate-300 text-slate-700 text-[9px]">
                          ←
                        </kbd>{" "}
                        and{" "}
                        <kbd className="px-1 py-0.5 dark:bg-slate-800 bg-slate-200 border dark:border-slate-700 border-slate-300 rounded dark:text-slate-300 text-slate-700 text-[9px]">
                          →
                        </kbd>{" "}
                        arrow keys to slide between unlocked system modules!
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      {effectiveLoaded && !showWelcomeHero && (isNewUser || onboardingModalActive) && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 text-sm text-slate-200">Loading setup…</div>}>
          <NewUserOnboardingWizard
            onCompleteWithTour={() => {
              setOnboardingModalActive(false);
              setMorningStep(null);
              startFullTour();
            }}
            onCompleteSkipTour={() => {
              setOnboardingModalActive(false);
              setMorningStep(null);
              skipFullTour();
            }}
          />
        </Suspense>
      )}
      {canAiMentor && !(
        showWelcomeHero ||
        morningStep !== null ||
        isNewUser ||
        onboardingModalActive ||
        isGuidedTourActive
      ) && (
        <Suspense fallback={null}>
          <FloatingAIMentor
            onOpenSettings={() => handleTabChange("settings")}
            hidden={false}
          />
        </Suspense>
      )}
      <PassModal />
      <OfflineIndicator />
    </div>
  );
}

import { TourProvider, useTour } from "./components/TourGuide";

import { ErrorBoundary } from "./components/ErrorBoundary";

export default function App() {
  return (
    <EntitlementProvider>
      <AppProvider>
        <TourProvider>
          <ErrorBoundary>
            <AppContent />
          </ErrorBoundary>
        </TourProvider>
      </AppProvider>
    </EntitlementProvider>
  );
}
