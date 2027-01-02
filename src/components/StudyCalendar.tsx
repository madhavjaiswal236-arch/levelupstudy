import { isOwnedCalendarEvent } from "@/lib/calendar";
import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Calendar as CalendarIcon,
  Clock,
  Plus,
  Search,
  CheckCircle2,
  Zap,
  AlertCircle,
  Atom,
  Beaker,
  Sigma,
  Check,
  ArrowRight,
  Menu,
  BrainCircuit,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { SpacedMemoryWidget } from "./coach/SpacedMemoryWidget";
import {
  getAccessToken,
  getAccessTokenSync,
  getLastOfflineLinkWarning,
  getLastRefreshFailureKind,
  getRefreshToken,
  googleSignIn,
  refreshGoogleToken,
  startGoogleOfflineAuthFlow,
  auth,
  formatAuthError,
} from "../lib/firebase";
import { useAppContext, Todo, generateUniqueTaskId } from "../context/AppContext";
import {
  rescheduleCalendarEvents,
  createCalendarEvent,
  createCalendarEventDirect,
  updateCalendarEventTime,
  deleteCalendarEvent,
  markCalendarEventCompleted,
  fetchGoogleCalendarEventsDetailed,
} from "../lib/calendar";
import {
  format,
  addDays,
  startOfWeek,
  isSameDay,
  startOfDay,
  getDay,
  endOfMonth,
  startOfMonth,
  parseISO,
  addMonths,
} from "date-fns";
import { predictNextLecture, getLocalDateString, profileSessionKey } from "../lib/utils";
import { formatLocalISO, getActiveStudyBlock, calculateNextAvailableStudySlot } from "../lib/studyBlock";
import {
  syncScheduleWithRoadmap,
  normalizeCalendarTitle,
  getGoogleEventDateBounds,
  mergeSyncedTodosWithLatest,
} from "../lib/backlog/syncRoadmap";
import { addDaysToDate } from "../lib/backlog/engine";

const COLORS: Record<string, string> = {
  Physics:
    "bg-indigo-100 border border-indigo-300 text-indigo-900 shadow-sm dark:border-indigo-500/50 dark:text-indigo-200 dark:bg-indigo-900/60 hover:border-indigo-500 hover:shadow-lg hover:shadow-indigo-500/25 transition-colors duration-200",
  Chemistry:
    "bg-emerald-100 border border-emerald-300 text-emerald-900 shadow-sm dark:border-emerald-500/50 dark:text-emerald-200 dark:bg-emerald-900/60 hover:border-emerald-500 hover:shadow-lg hover:shadow-emerald-500/25 transition-colors duration-200",
  Mathematics:
    "bg-amber-100 border border-amber-300 text-amber-900 shadow-sm dark:border-amber-500/50 dark:text-amber-200 dark:bg-amber-900/60 hover:border-amber-500 hover:shadow-lg hover:shadow-amber-500/25 transition-colors duration-200",
  Personal:
    "bg-rose-100 border border-rose-300 text-rose-900 shadow-sm dark:border-rose-500/50 dark:text-rose-200 dark:bg-rose-900/60 hover:border-rose-500 hover:shadow-lg hover:shadow-rose-500/25 transition-colors duration-200",
  "Google Calendar":
    "bg-sky-100 border border-sky-400 text-sky-900 shadow-sm dark:border-sky-500/50 dark:text-sky-200 dark:bg-sky-900/60 hover:border-sky-500 hover:shadow-lg hover:shadow-sky-500/25 transition-colors duration-200",
  Default:
    "bg-slate-100 border border-slate-300 text-slate-900 shadow-sm dark:border-slate-500/50 dark:text-slate-200 dark:bg-slate-800/60 hover:border-slate-500 hover:shadow-lg hover:shadow-slate-500/25 transition-colors duration-200",
};

function layoutDayOverlaps<T extends { id: string | number; start: Date; end: Date }>(
  dayEvents: T[],
): Map<string | number, { col: number; totalCols: number }> {
  const result = new Map<string | number, { col: number; totalCols: number }>();
  if (!dayEvents.length) return result;
  const sorted = [...dayEvents].sort(
    (a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime(),
  );
  let cluster: T[] = [];
  let clusterEnd = -Infinity;
  let colEnds: number[] = [];

  const flush = () => {
    const total = Math.max(1, colEnds.length);
    for (const ev of cluster) {
      const existing = result.get(ev.id);
      if (existing) existing.totalCols = total;
    }
    cluster = [];
    colEnds = [];
    clusterEnd = -Infinity;
  };

  for (const ev of sorted) {
    const s = ev.start.getTime();
    const e = Math.max(s + 15 * 60000, ev.end.getTime());
    if (cluster.length > 0 && s >= clusterEnd) flush();
    let placedCol = colEnds.findIndex((endMs) => endMs <= s);
    if (placedCol === -1) {
      placedCol = colEnds.length;
      colEnds.push(e);
    } else {
      colEnds[placedCol] = e;
    }
    result.set(ev.id, { col: placedCol, totalCols: 1 });
    cluster.push(ev);
    if (e > clusterEnd) clusterEnd = e;
  }
  if (cluster.length > 0) flush();
  return result;
}

const safeParseDate = (val: any): Date | null => {
  if (!val) return null;
  try {
    if (val instanceof Date) {
      return isNaN(val.getTime()) ? null : val;
    }
    if (typeof val === "object") {
      if (typeof val.toMillis === "function") {
        const ms = val.toMillis();
        return !isNaN(ms) ? new Date(ms) : null;
      }
      if (typeof val.seconds === "number") {
        const d = new Date(val.seconds * 1000);
        return isNaN(d.getTime()) ? null : d;
      }
      return null;
    }
    const s = String(val).trim();
    if (!s || s.includes("NaN") || s.toLowerCase().includes("invalid")) return null;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

const safeFormat = (val: any, fmt: string, fallback = ""): string => {
  const d = safeParseDate(val);
  if (!d) return fallback;
  try {
    return format(d, fmt);
  } catch {
    return fallback;
  }
};



export function StudyCalendar({
  onClose,
  dailyXpRequired = 100,
  onToggleTodo,
}: {
  onClose?: () => void;
  dailyXpRequired?: number;
  onToggleTodo?: (id: any) => void;
}) {
  const {
    todos,
    setTodos,
    pendingTasks,
    setPendingTasks,
    notifyCalendarMutation,
    syllabus,
    xpGainedToday,
    dailyTarget,
    hoursStudiedToday,
    totalXpGoal,
    class11EndDate,
    xp,
    history,
    getCurrentChapterForSubject,
    notifyCalendarPreviewOpened,
    notifyCalendarPreviewClosed,
    hasToken,
    setHasToken,
    firebaseUser,
    backlogPlan,
    scheduleProfile,
    saveStateToCloudNow,
  } = useAppContext();

  useEffect(() => {
    notifyCalendarPreviewOpened?.();
    return () => {
      notifyCalendarPreviewClosed?.();
    };
  }, [notifyCalendarPreviewOpened, notifyCalendarPreviewClosed]);

  const setCalendarTodos = useCallback<typeof setTodos>(
    (action) => {
      notifyCalendarMutation?.();
      return setTodos(action);
    },
    [notifyCalendarMutation, setTodos],
  );
  const todosRef = useRef(todos);
  todosRef.current = todos;
  const pendingTasksRef = useRef(pendingTasks);
  pendingTasksRef.current = pendingTasks;

  const [googleEvents, setGoogleEvents] = useState<any[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [calendarSyncHealth, setCalendarSyncHealth] = useState<
    "synced" | "syncing" | "offline" | "error" | "reconnect" | "disconnected"
  >(hasToken ? "synced" : "disconnected");
  const [lastSyncErrorMsg, setLastSyncErrorMsg] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      setCalendarSyncHealth("offline");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Clear remote Google Calendar events immediately on logout (FORT-001).
  // Do NOT wipe events simply because the short-lived 1h access token hit its 5-min refresh buffer.
  useEffect(() => {
    if (!firebaseUser) {
      setGoogleEvents([]);
      setCalendarSyncHealth(isOnline ? "disconnected" : "offline");
    }
  }, [firebaseUser, isOnline]);

  const [toastMessage, setToastMessage] = useState("");

  const [currentLocalTime, setCurrentLocalTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentLocalTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [toastType, setToastType] = useState<"success" | "info" | "error">(
    "info",
  );

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (
    msg: string,
    type: "success" | "info" | "error" = "info",
    durationMs: number = 5000,
  ) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(msg);
    setToastType(type);
    if (durationMs > 0) {
      toastTimerRef.current = setTimeout(() => {
        setToastMessage("");
        toastTimerRef.current = null;
      }, durationMs);
    }
  };
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const [activeCalendars, setActiveCalendars] = useState<string[]>([
    "Physics",
    "Chemistry",
    "Mathematics",
    "Personal",
    "General",
    "Google Calendar",
  ]);
  const [selectedSubject, setSelectedSubject] = useState<string>("Physics");
  const [view, setView] = useState<"Day" | "3 Days" | "Week" | "Month">("Day");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [now, setNow] = useState(new Date());
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [showDesktopSidebar, setShowDesktopSidebar] = useState<boolean>(() => {
    try {
      if (typeof window === "undefined") return true;
      return localStorage.getItem(profileSessionKey("calendar_sidebar_open")) !== "0";
    } catch {
      return true;
    }
  });
  const toggleDesktopSidebar = useCallback(() => {
    setShowDesktopSidebar((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(profileSessionKey("calendar_sidebar_open"), next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);
  const [showSpacedMemory, setShowSpacedMemory] = useState(false);

  const dragInitialScroll = useRef(0);
  const autoScrollRef = useRef<NodeJS.Timeout | null>(null);
  const hasMovedRef = useRef(false);
  const justDraggedRef = useRef(false);
  const visualSelectionRef = useRef<HTMLDivElement | null>(null);
  const dragCreateLabelRef = useRef<HTMLDivElement | null>(null);
  const dragDropPreviewRef = useRef<HTMLDivElement | null>(null);
  const dragDropPreviewLabelRef = useRef<HTMLDivElement | null>(null);
  const dragOriginGhostRef = useRef<HTMLDivElement | null>(null);
  const isSyncingRef = useRef(false);
  const autoSyncTimerRef = useRef<any>(null);
  const inFlightTaskIdsRef = useRef<Set<string | number>>(new Set());

  // Computed Days & Background Sync
  useEffect(() => {
    let isMounted = true;
    const sync = async () => {
      if (isSyncingRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (isMounted) setCalendarSyncHealth("offline");
        return;
      }
      if (!firebaseUser) {
        if (isMounted) {
          setGoogleEvents([]);
          setCalendarSyncHealth("disconnected");
        }
        return;
      }
      try {
        const defaultStart = addDays(new Date(), -14);
        let fetchEnd = addDays(new Date(), 30);
        if (backlogPlan?.roadmap && backlogPlan.roadmap.length > 0) {
          const lastDateStr = backlogPlan.roadmap[backlogPlan.roadmap.length - 1]?.date;
          if (lastDateStr) {
            const roadmapEnd = safeParseDate(`${lastDateStr}T23:59:59`);
            if (roadmapEnd && roadmapEnd.getTime() > fetchEnd.getTime()) {
              fetchEnd = addDays(roadmapEnd, 1);
            }
          }
        }

        const detailed = await fetchGoogleCalendarEventsDetailed(
          defaultStart,
          fetchEnd,
        );
        if (!isMounted) return;

        if (!detailed.complete) {
          const errLower = (detailed.error || "").toLowerCase();
          const failureKind = getLastRefreshFailureKind();
          if ((typeof navigator !== "undefined" && !navigator.onLine) || failureKind === "network") {
            setCalendarSyncHealth("offline");
            setLastSyncErrorMsg("Offline — Calendar will sync automatically once connected.");
          } else if (failureKind === "transient") {
            setCalendarSyncHealth("error");
            setLastSyncErrorMsg("Temporarily unable to refresh Google session — retrying automatically.");
          } else if (failureKind === "missing_session_secret") {
            setCalendarSyncHealth("reconnect");
            setLastSyncErrorMsg(
              getLastOfflineLinkWarning() ||
                "Server SESSION_SECRET (32+ chars) is missing or invalid in production."
            );
          } else if (errLower.includes("not connected") || errLower.includes("no google access token")) {
            setCalendarSyncHealth("disconnected");
          } else if (errLower.includes("expired") || errLower.includes("401")) {
            setCalendarSyncHealth("reconnect");
            setLastSyncErrorMsg(detailed.error || "Google Calendar session expired.");
          } else {
            setCalendarSyncHealth("error");
            setLastSyncErrorMsg(detailed.error || "Calendar sync failed.");
          }
          return;
        }

        setHasToken(true);
        setCalendarSyncHealth("synced");
        setLastSyncErrorMsg("");
        const events = detailed.events;
        setGoogleEvents(events);

        const hasActiveRoadmap = Boolean(backlogPlan?.roadmap && backlogPlan.roadmap.length > 0);

        setTodos((prev) => {
          let updated = false;
          const nowMs = Date.now();
          const deduplicatedList = prev;
          const claimedGcalIds = new Set(prev.map(t => t.calendarEventId).filter(Boolean));
          const next = deduplicatedList.map((t) => {
            if (t.isDeleted || inFlightTaskIdsRef.current.has(t.id)) return t;
            if (hasActiveRoadmap && t.isBacklogTask) return t;

            if (t.calendarEventId && !t.calendarEventId.startsWith("local-")) {
              const match = events.find((e: any) => e.id === t.calendarEventId && isOwnedCalendarEvent(e, t));
              if (match && match.start?.dateTime && match.end?.dateTime) {
                const mStartDate = safeParseDate(match.start.dateTime);
                const mEndDate = safeParseDate(match.end.dateTime);
                if (mStartDate && mEndDate) {
                  const mStart = formatLocalISO(mStartDate);
                  const mEnd = formatLocalISO(mEndDate);
                  const timesChanged = t.startTime !== mStart || t.endTime !== mEnd;
                  if (timesChanged || !t.calendarSynced) {
                    updated = true;
                    return {
                      ...t,
                      startTime: mStart,
                      endTime: mEnd,
                      calendarSynced: true,
                      ...(timesChanged ? { dateScheduled: getLocalDateString(mStartDate), updatedAt: nowMs } : {}),
                    };
                  }
                }
              }
            } else if ((!t.calendarEventId || t.calendarEventId.startsWith("local-")) && t.startTime) {
              const tStartMs = new Date(t.startTime).getTime();
              const tNorm = normalizeCalendarTitle(t.text);
              const match = events.find((e: any) => {
                if (!isOwnedCalendarEvent(e, t)) return false;
                if (!e.id || claimedGcalIds.has(e.id) || !e.start?.dateTime || e.status === "cancelled") return false;
                const eStartMs = new Date(e.start.dateTime).getTime();
                return normalizeCalendarTitle(e.summary) === tNorm && Math.abs(eStartMs - tStartMs) <= 2 * 60 * 1000;
              });
              if (match && match.id) {
                claimedGcalIds.add(match.id);
                updated = true;
                return { ...t, calendarEventId: match.id, calendarSynced: true };
              }
            }
            return t;
          });
          return updated ? next : prev;
        });
      } catch (err: any) {
        console.error("Failed to background sync calendar", err);
        if (isMounted) {
          setCalendarSyncHealth("error");
          setLastSyncErrorMsg(err?.message || "Calendar sync error");
        }
      }
    };

    sync();
    const interval = setInterval(sync, 60000); // Poll every 60 seconds while calendar is open
    const handleFocus = () => {
      sync();
    };
    const handleOnline = () => {
      sync();
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, [setTodos, backlogPlan, firebaseUser, hasToken]);

  const visibleDays = useMemo(() => {
    if (view === "Day") return [startOfDay(currentDate)];
    if (view === "3 Days") {
      const today = startOfDay(currentDate);
      return [today, addDays(today, 1), addDays(today, 2)];
    }
    if (view === "Week") {
      const start = startOfWeek(currentDate, { weekStartsOn: 1 });
      return Array.from({ length: 7 }).map((_, i) => addDays(start, i));
    }
    // Month view handled separately
    return [];
  }, [view, currentDate]);

  const scheduledEvents = useMemo(() => {
    // 1. Map local events and deduplicate
    const seenLocalKeys = new Set<string>();
    const localEvents: Array<{
      id: string | number;
      title: string;
      subject: string;
      calendarEventId?: string;
      start: Date;
      end: Date;
      completed: boolean;
      todo: any;
      isExternalGoogleEvent?: boolean;
      htmlLink?: string;
    }> = [];

    todos
      .filter((t) => !t.isDeleted)
      .filter((t) => activeCalendars.includes(t.subject || "General"))
      .filter((t) => t.startTime && t.endTime)
      .forEach((t) => {
        const start = safeParseDate(t.startTime);
        const end = safeParseDate(t.endTime);
        if (!start || !end) return;
        const dedupeKey = `${t.text?.trim().toLowerCase()}_${start.getTime()}`;
        if (!seenLocalKeys.has(dedupeKey)) {
          seenLocalKeys.add(dedupeKey);
          localEvents.push({
            id: t.id,
            title: t.text,
            subject: t.subject || "Default",
            calendarEventId: t.calendarEventId,
            start,
            end,
            completed: t.completed,
            todo: t,
          });
        }
      });

    // 2. Render only active, non-deleted study tasks belonging to the student's study plan
    // In accordance with user preference, external non-study events and old orphaned Google Calendar items
    // are strictly excluded from the study timetable so they never resurrect as ghost tasks.
    const combined = [...localEvents];
    const finalSeen = new Set<string>();
    const deduplicatedCombined = combined.filter((ev) => {
      const key = `${ev.title?.trim().toLowerCase()}_${ev.start.getTime()}`;
      if (finalSeen.has(key)) return false;
      finalSeen.add(key);
      return true;
    });

    // 4. During scheduled lecture time slots, clear all other things in the calendar
    const isLecItem = (ev: (typeof combined)[0]) => {
      const title = (ev.title || "").toLowerCase();
      const type = (ev.todo?.type || "").toLowerCase();
      const backlogType = (ev.todo?.backlogTaskType || "").toLowerCase();
      return (
        type === "lecture" ||
        backlogType === "lecture" ||
        ev.todo?.lectureNumber !== undefined ||
        /lecture|lec\s*\d+|class|session/i.test(title)
      );
    };

    const scheduledLecturesInList = deduplicatedCombined.filter(isLecItem);

    return deduplicatedCombined.filter((ev) => {
      if (isLecItem(ev)) return true;
      const s = ev.start.getTime();
      const e = ev.end.getTime();
      const hasConflict = scheduledLecturesInList.some(
        (lec) => lec.id !== ev.id && s < lec.end.getTime() && e > lec.start.getTime()
      );
      return !hasConflict;
    });
  }, [todos, activeCalendars, googleEvents]);

  const unscheduledTasks = useMemo(() => {
    return todos
      .filter((t) => !t.isDeleted)
      .filter((t) => t.subject !== "Personal")
      .filter((t) => activeCalendars.includes(t.subject || "General"))
      .filter((t) => !t.startTime || !t.endTime)
      .filter((t) => !t.completed);
  }, [todos, activeCalendars]);

  const handlePrev = () => {
    if (view === "Day") setCurrentDate((prev) => addDays(prev, -1));
    else if (view === "3 Days") setCurrentDate((prev) => addDays(prev, -3));
    else if (view === "Week") setCurrentDate((prev) => addDays(prev, -7));
    else if (view === "Month") setCurrentDate((prev) => addMonths(prev, -1));
  };

  const handleNext = () => {
    if (view === "Day") setCurrentDate((prev) => addDays(prev, 1));
    else if (view === "3 Days") setCurrentDate((prev) => addDays(prev, 3));
    else if (view === "Week") setCurrentDate((prev) => addDays(prev, 7));
    else if (view === "Month") setCurrentDate((prev) => addMonths(prev, 1));
  };

  // Timeline scroll preview state for visible feedback when dragging or scrolling the right scrollbar
  const [isScrollingTimeline, setIsScrollingTimeline] = useState(false);
  const [timelinePreviewText, setTimelinePreviewText] = useState("");
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Keep calendar header scrollbar gutter pixel-aligned with the scrollable timeline body
  useEffect(() => {
    if (view === "Month" || typeof window === "undefined") return;
    const syncHeaderGutter = () => {
      const container = document.getElementById("calendar-scroll-container");
      const header = document.getElementById("calendar-header-scroll");
      if (!container || !header) return;
      const scrollbarWidth = Math.max(0, container.offsetWidth - container.clientWidth);
      header.style.paddingRight = `${scrollbarWidth}px`;
    };
    syncHeaderGutter();
    const t = window.setTimeout(syncHeaderGutter, 120);
    window.addEventListener("resize", syncHeaderGutter);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncHeaderGutter) : null;
    const containerEl = document.getElementById("calendar-scroll-container");
    if (ro && containerEl) ro.observe(containerEl);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", syncHeaderGutter);
      ro?.disconnect();
    };
  }, [view, visibleDays.length, showDesktopSidebar]);

  const handleTimelineScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const container = e.currentTarget;
    const header = document.getElementById("calendar-header-scroll");
    if (header && Math.abs(header.scrollLeft - container.scrollLeft) > 1) {
      header.scrollLeft = container.scrollLeft;
    }

    // Calculate viewing hour preview
    const approxHour = Math.min(23.9, Math.max(0, container.scrollTop / 80));
    const hInt = Math.floor(approxHour);
    const mins = Math.floor(((container.scrollTop % 80) / 80) * 60);
    const period = hInt >= 12 ? "PM" : "AM";
    const displayHour = hInt === 0 ? 12 : hInt > 12 ? hInt - 12 : hInt;
    const roundedMins = Math.round(mins / 5) * 5;
    const formattedMinutes = roundedMins >= 60 ? "00" : roundedMins.toString().padStart(2, "0");
    const formattedTime = `${displayHour}:${formattedMinutes} ${period}`;

    let timeOfDay = "Night";
    if (hInt >= 5 && hInt < 12) timeOfDay = "Morning";
    else if (hInt >= 12 && hInt < 17) timeOfDay = "Afternoon";
    else if (hInt >= 17 && hInt < 21) timeOfDay = "Evening";

    setTimelinePreviewText(`${formattedTime} • ${timeOfDay}`);
    setIsScrollingTimeline(true);

    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = setTimeout(() => {
      setIsScrollingTimeline(false);
    }, 1200);
  }, []);

  // Auto-scroll timeline container to current hour or earliest scheduled item on mount/view change
  useEffect(() => {
    if (view === "Month") return;
    const timer = setTimeout(() => {
      const container = document.getElementById("calendar-scroll-container") as HTMLDivElement | null;
      if (container) {
        const now = new Date();
        const hour = now.getHours();
        const targetScrollTop = Math.max(0, (hour - 1) * 80);
        container.scrollTo({ top: targetScrollTop, behavior: "smooth" });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [view]);

  // Drag to create
  const [dragSelection, setDragSelection] = useState<{
    day: Date;
    startHour: number;
    endHour: number;
    isDragging: boolean;
  } | null>(null);
  const [liveDragOffsetMins, setLiveDragOffsetMins] = useState<number>(0);
  const [liveResizeDeltaMins, setLiveResizeDeltaMins] = useState<number>(0);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskSubject, setTaskSubject] = useState("General");
  const [taskName, setTaskName] = useState("");

  const [modalStartTime, setModalStartTime] = useState("");
  const [modalEndTime, setModalEndTime] = useState("");

  useEffect(() => {
    if (showTaskModal && dragSelection && !dragSelection.isDragging) {
      const startMinsTotal = Math.round(dragSelection.startHour * 60);
      let sh = Math.floor(startMinsTotal / 60);
      let sm = startMinsTotal % 60;
      if (sh >= 24) {
        sh = 23;
        sm = 59;
      }
      setModalStartTime(
        `${sh.toString().padStart(2, "0")}:${sm.toString().padStart(2, "0")}`,
      );

      const endMinsTotal = Math.round(dragSelection.endHour * 60);
      let eh = Math.floor(endMinsTotal / 60);
      let em = endMinsTotal % 60;
      if (eh >= 24) {
        eh = 23;
        em = 59;
      }
      setModalEndTime(
        `${eh.toString().padStart(2, "0")}:${em.toString().padStart(2, "0")}`,
      );
    }
  }, [showTaskModal, dragSelection]);

  const [resizingEventId, setResizingEventId] = useState<
    number | string | null
  >(null);
  const [hoveredHandleId, setHoveredHandleId] = useState<string | null>(null);
  const [, setResizingDeltaMins] = useState<number>(0);
  const [resizeStartHeight, setResizeStartHeight] = useState<number>(0);
  const [resizeStartY, setResizeStartY] = useState<number>(0);

  const [taskPriority, setTaskPriority] = useState<"Low" | "Medium" | "High">(
    "Medium",
  );
  const [taskChapter, setTaskChapter] = useState("");
  const [taskType, setTaskType] = useState("Lecture");
  const [lectureNumberInput, setLectureNumberInput] = useState<string>("");
  const [hasEditedLecture, setHasEditedLecture] = useState(false);
  const [autoSelected, setAutoSelected] = useState(false);

  useEffect(() => {
    if (!autoSelected && showTaskModal) {
      let lastSubj = "Mathematics";
      let recentTasks = [...todos].reverse();
      if (recentTasks.length === 0) {
        recentTasks = [...history]
          .flatMap((h) => h.completedTasks || [])
          .reverse();
      }
      const lastTask = recentTasks.find((t) => t.subject);
      if (lastTask && lastTask.subject) {
        lastSubj = lastTask.subject;
      }
      setTaskSubject(lastSubj);
      setAutoSelected(true);
    }
    if (!showTaskModal) {
      setAutoSelected(false);
    }
  }, [showTaskModal, todos, history, autoSelected]);

  useEffect(() => {
    if (
      taskSubject &&
      taskSubject !== "General" &&
      taskSubject !== "Personal"
    ) {
      const ongoing = getCurrentChapterForSubject(taskSubject);
      if (ongoing) {
        setTaskChapter(ongoing);
      } else {
        setTaskChapter("");
      }
    } else {
      setTaskChapter("");
    }
  }, [taskSubject, getCurrentChapterForSubject]);

  useEffect(() => {
    const scrollToTime = () => {
      const container = document.getElementById("calendar-scroll-container");
      if (container && view !== "Month") {
        const nowLocal = new Date();
        const currentHour = nowLocal.getHours() + nowLocal.getMinutes() / 60;
        const targetScroll = Math.max(0, currentHour * 80 - 200);
        container.scrollTo({ top: targetScroll, behavior: "auto" });
      }
    };

    scrollToTime();
    const t1 = setTimeout(scrollToTime, 50);
    const t2 = setTimeout(scrollToTime, 300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [view, currentDate]);

  const currentSubjectChapters = useMemo(() => {
    if (
      taskSubject === "General" ||
      taskSubject === "Personal" ||
      taskSubject === "Personal"
    )
      return [];
    const subj = syllabus[taskSubject as keyof typeof syllabus];
    return subj ? subj : [];
  }, [taskSubject, syllabus]);

  // Drag and Drop State
  const [dragEventId, setDragEventId] = useState<number | string | null>(null);
  const [isDraggingEvent, setIsDraggingEvent] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [unsyncedChanges, setUnsyncedChanges] = useState(false);

  const ensureCalendarAuth = async (): Promise<boolean> => {
    let token = await getAccessToken();
    if (!token) {
      try {
        token = await refreshGoogleToken();
      } catch (e) {
        console.warn("Silent token refresh failed:", e);
      }
    }
    return Boolean(token);
  };

  const handleConnectGoogle = async () => {
    try {
      showToast("Connecting Google account (one-time setup)...", "info");
      const loginRes = await googleSignIn();
      if (loginRes) {
        const token = loginRes.accessToken || (await getAccessToken());
        setHasToken(Boolean(token));
        if (token) {
          const offlineWarning = getLastOfflineLinkWarning();
          if (offlineWarning) {
            showToast(offlineWarning, "info");
          } else {
            showToast("Google Calendar connected! Your schedule will now sync silently.", "success");
          }
          handleCalendarSync();
        } else {
          showToast("Google account signed in! Grant Calendar permission if needed to sync.", "info");
        }
      }
    } catch (err: any) {
      console.error("Failed to connect Google Calendar:", err);
      const msg = String(err?.message || "");
      if (err?.code === "auth/popup-closed-by-user" || msg.includes("closed")) {
        showToast("Google sign-in window was closed. Click Connect Google to try again.", "info");
      } else {
        showToast(formatAuthError(err), "error");
      }
    }
  };

  const handleCalendarSync = async () => {
    // Prevent duplicate concurrent sync operations
    if (isSyncingRef.current) {
      console.log("Calendar sync already active, skipping duplicate call");
      return;
    }
    isSyncingRef.current = true;
    setIsSyncing(true);
    setCalendarSyncHealth("syncing");
    const syncStartedAtMs = Date.now();

    if (autoSyncTimerRef.current) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }

    let allSuccess = true;
    let errorMessage = "";
    let hasAuth = false;
    let customSuccessMsg: string | null = null;
    try {
      try {
        hasAuth = await ensureCalendarAuth();
      } catch (authErr) {
        console.warn("Calendar auth check note:", authErr);
      }

      // Fast direct sync helper for newly created / non-roadmap calendar tasks (1-3 tasks sync immediately)
      const syncUnsyncedNonRoadmapTasks = async (candidateTodos: Todo[]): Promise<{
        synced: number;
        failed: number;
        updatedTodos: Todo[];
      }> => {
        const unsyncedOutside = candidateTodos.filter(
          (t) =>
            !t.isDeleted &&
            !t.isBacklogTask &&
            (!t.calendarEventId || t.calendarEventId.startsWith("local-")) &&
            t.startTime &&
            t.endTime &&
            !inFlightTaskIdsRef.current.has(t.id),
        );
        if (!unsyncedOutside.length) {
          return { synced: 0, failed: 0, updatedTodos: candidateTodos };
        }
        const nextTodos = [...candidateTodos];
        let synced = 0;
        let failed = 0;
        for (const t of unsyncedOutside) {
          inFlightTaskIdsRef.current.add(t.id);
          try {
            const tStart = new Date(t.startTime!);
            const tEnd = new Date(t.endTime!);
            if (isNaN(tStart.getTime()) || isNaN(tEnd.getTime())) continue;
            const created = await createCalendarEventDirect(
              t.text,
              tStart,
              tEnd,
              t.type || "Lecture",
              Boolean(t.completed),
              t.id,
              t.backlogPlanId,
            );
            if (created?.id && !String(created.id).startsWith("local-")) {
              const idx = nextTodos.findIndex((item) => String(item.id) === String(t.id));
              if (idx !== -1) {
                nextTodos[idx] = {
                  ...nextTodos[idx],
                  calendarEventId: created.id,
                  calendarSynced: true,
                  updatedAt: Date.now(),
                };
              }
              synced++;
            } else {
              failed++;
            }
          } catch (err) {
            console.warn("Fast sync for calendar task failed:", t.text, err);
            failed++;
          } finally {
            inFlightTaskIdsRef.current.delete(t.id);
          }
        }
        return { synced, failed, updatedTodos: nextTodos };
      };

      // Authoritative roadmap sync when a BacklogPlan roadmap exists
      if (backlogPlan && backlogPlan.roadmap && backlogPlan.roadmap.length > 0) {
        let lastProgressUiAt = 0;
        const result = await syncScheduleWithRoadmap({
          backlogPlan,
          todos: todosRef.current,
          pendingTasks: pendingTasksRef.current,
          hasGoogleAuth: hasAuth,
          syncOptions: {
            onProgress: (info) => {
              const nowMs = Date.now();
              if (info.phase === "done" || info.phase === "verifying" || info.phase === "retrying" || nowMs - lastProgressUiAt >= 600) {
                lastProgressUiAt = nowMs;
                setToastType("info");
                setToastMessage(info.message);
              }
            },
          },
        });
        if (result.abortedDueToFetchError) throw new Error(result.fetchError);
        let mergedFinalTodos = mergeSyncedTodosWithLatest(
          todosRef.current,
          result.finalTodos,
          syncStartedAtMs,
        );
        let extraSynced = 0;
        let extraFailed = 0;
        if (hasAuth) {
          const extra = await syncUnsyncedNonRoadmapTasks(mergedFinalTodos);
          mergedFinalTodos = extra.updatedTodos;
          extraSynced = extra.synced;
          extraFailed = extra.failed;
        }
        const mergedTodoIds = new Set(mergedFinalTodos.map((t) => String(t.id)));
        const mergedPendingTasks = mergeSyncedTodosWithLatest(
          pendingTasksRef.current,
          result.finalPendingTasks,
          syncStartedAtMs,
        ).filter((pt) => !mergedTodoIds.has(String(pt.id)));
        setCalendarTodos(mergedFinalTodos);
        setPendingTasks(mergedPendingTasks);
        await saveStateToCloudNow({
          todos: mergedFinalTodos,
          pendingTasks: mergedPendingTasks,
        });

        if (hasAuth) {
          {
            setGoogleEvents((prev) => {
              const outside = prev.filter((ge) => {
                const { startDate, endDate } = getGoogleEventDateBounds(ge);
                if (!startDate || !endDate) return false;
                return endDate < result.planStartDate || startDate > result.planEndDate;
              });
              return [...outside, ...result.remainingGoogleEvents];
            });
            const totalFailed = result.failedGoogleCount + extraFailed;
            if (totalFailed > 0) {
              allSuccess = false;
              const verifiedText = result.verificationComplete && result.verifiedGoogleCount !== undefined
                ? ` (${result.verifiedGoogleCount}/${result.roadmapTaskCount} verified)`
                : "";
              errorMessage = `Synced roadmap tasks to "LevelUp Study" calendar${verifiedText}; ${totalFailed} pending — click Apply Timeline again to finish remaining.`;
              setCalendarSyncHealth("error");
              setLastSyncErrorMsg(errorMessage);
            } else {
              setCalendarSyncHealth("synced");
              setLastSyncErrorMsg("");
              const verifiedBadge = result.verificationComplete && result.verifiedGoogleCount !== undefined
                ? `${result.verifiedGoogleCount}/${result.roadmapTaskCount} verified`
                : `${result.createdGoogleCount} created, ${result.keptGoogleCount} matched`;
              const extraBadge = extraSynced > 0 ? `, +${extraSynced} calendar task(s)` : "";
              customSuccessMsg = `Synced roadmap tasks to "LevelUp Study" calendar (${verifiedBadge}${extraBadge}, unrelated work kept).`;
            }
          }
        } else {
          setCalendarSyncHealth(isOnline ? "disconnected" : "offline");
          customSuccessMsg = `Synced ${result.roadmapTaskCount} tasks strictly to your roadmap (unrelated work kept).`;
        }
      } else {
        // Legacy fallback when user has no active BacklogPlan roadmap
        let currentTodosState = [...todosRef.current];
        let needsReschedule = false;

        const tasksByDate = new Map<string, typeof todos>();
        currentTodosState.forEach((t) => {
          if (t.isDeleted || t.completed) return;
          const dateKey = t.dateScheduled || (t.startTime ? t.startTime.split("T")[0] : getLocalDateString());
          if (!tasksByDate.has(dateKey)) {
            tasksByDate.set(dateKey, []);
          }
          tasksByDate.get(dateKey)!.push(t);
        });

        tasksByDate.forEach((dayTasks, dateKey) => {
          let currentStartMins = 9 * 60; // Start at 09:00 AM
          dayTasks.forEach((t) => {
            const durationMins = Math.max(15, Math.round(t.durationMinutes || (t.lectureHours ? t.lectureHours * 60 : 105)));

            const startDayOff = Math.floor(currentStartMins / (24 * 60));
            const startMinsInDay = Math.floor(currentStartMins % (24 * 60));
            const startH = Math.floor(startMinsInDay / 60);
            const startM = Math.floor(startMinsInDay % 60);
            const startDateStr = startDayOff > 0 ? addDaysToDate(dateKey, startDayOff) : dateKey;

            const endMinsTotal = Math.round(currentStartMins + durationMins);
            const endDayOff = Math.floor(endMinsTotal / (24 * 60));
            const endMinsInDay = Math.floor(endMinsTotal % (24 * 60));
            const endH = Math.floor(endMinsInDay / 60);
            const endM = Math.floor(endMinsInDay % 60);
            const endDateStr = endDayOff > 0 ? addDaysToDate(dateKey, endDayOff) : dateKey;

            const calcStartISO = `${startDateStr}T${String(startH).padStart(2, "0")}:${String(startM).padStart(2, "0")}:00`;
            const calcEndISO = `${endDateStr}T${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}:00`;

            if (t.startTime !== calcStartISO || t.endTime !== calcEndISO || t.durationMinutes !== durationMins) {
              needsReschedule = true;
              const idx = currentTodosState.findIndex((item) => item.id === t.id);
              if (idx !== -1) {
                currentTodosState[idx] = {
                  ...currentTodosState[idx],
                  startTime: calcStartISO,
                  endTime: calcEndISO,
                  durationMinutes: durationMins,
                  dateScheduled: dateKey,
                  updatedAt: Date.now(),
                };
              }
            }
            // 15-minute break between consecutive tasks
            currentStartMins = endMinsTotal + 15;
          });
        });

        if (needsReschedule) {
          setCalendarTodos(currentTodosState);
        }

        // Step 1: Fetch LevelUp Study Google Calendar events fail-closed if authenticated (-14 days to +30 days)
        let gcalEvents: any[] = [];
        let gcalFetchComplete = false;
        if (hasAuth) {
          const detailed = await fetchGoogleCalendarEventsDetailed(
            addDays(new Date(), -14),
            addDays(new Date(), 30)
          );
          if (detailed.complete) {
            gcalEvents = detailed.events;
            gcalFetchComplete = true;
          } else {
            allSuccess = false;
            errorMessage =
              detailed.error ||
              "Could not reach Google Calendar cleanly — skipped remote calendar edits.";
            setCalendarSyncHealth(
              errorMessage.toLowerCase().includes("expired") ? "reconnect" : "error"
            );
            setLastSyncErrorMsg(errorMessage);
          }
        }
        if (hasAuth && !gcalFetchComplete) throw new Error("Calendar read incomplete. Retry sync.");
        let cleanTodos = [...currentTodosState];
        if (hasAuth && gcalFetchComplete) {
          const eventsToUpdate = cleanTodos
            .filter(
              (t) =>
                !t.isDeleted &&
                t.calendarEventId &&
                !t.calendarEventId.startsWith("local-") &&
                t.startTime &&
                t.endTime
            )
            .map((t) => ({
              owner: t,
              eventId: t.calendarEventId!,
              startTime: new Date(t.startTime!),
              endTime: new Date(t.endTime!),
            }));
          if (eventsToUpdate.length > 0) {
            const updateSuccess = await rescheduleCalendarEvents(eventsToUpdate);
            if (!updateSuccess) allSuccess = false;
          }

          const eventsToCreate = cleanTodos.filter(
            (t) =>
              !t.isDeleted &&
              (!t.calendarEventId || t.calendarEventId.startsWith("local-")) &&
              t.startTime &&
              t.endTime &&
              !inFlightTaskIdsRef.current.has(t.id)
          );

          if (eventsToCreate.length > 0) {
            const retryCreateQueue: typeof eventsToCreate = [];

            const createSingleFallbackEvent = async (t: (typeof eventsToCreate)[number]): Promise<boolean> => {
              const tStart = new Date(t.startTime!);
              const tEnd = new Date(t.endTime!);
              if (isNaN(tStart.getTime()) || isNaN(tEnd.getTime())) return false;

              const normTitle = normalizeCalendarTitle(t.text);
              const existingMatch = gcalEvents.find((ge: any) => {
                if (!isOwnedCalendarEvent(ge, t)) return false;
                if (!ge.start?.dateTime || !ge.id) return false;
                const geStart = new Date(ge.start.dateTime).getTime();
                return (
                  normalizeCalendarTitle(ge.summary) === normTitle &&
                  Math.abs(geStart - tStart.getTime()) <= 2 * 60 * 1000
                );
              });

              if (existingMatch && existingMatch.id) {
                const idx = cleanTodos.findIndex((ct) => ct.id === t.id);
                if (idx !== -1) {
                  cleanTodos[idx] = {
                    ...cleanTodos[idx],
                    calendarEventId: existingMatch.id,
                    calendarSynced: true,
                    updatedAt: Date.now(),
                  };
                }
                return true;
              }

              const result = await createCalendarEventDirect(
                t.text,
                tStart,
                tEnd,
                t.type || "Lecture",
                Boolean(t.completed), t.id, t.backlogPlanId
              );
              if (result && result.id && !result.id.startsWith("local-")) {
                const idx = cleanTodos.findIndex((ct) => ct.id === t.id);
                if (idx !== -1) {
                  cleanTodos[idx] = {
                    ...cleanTodos[idx],
                    calendarEventId: result.id,
                    calendarSynced: true,
                    updatedAt: Date.now(),
                  };
                }
                return true;
              }
              return false;
            };

            const fastBurst = eventsToCreate.length <= 3;
            for (const t of eventsToCreate) {
              inFlightTaskIdsRef.current.add(t.id);
              try {
                const ok = await createSingleFallbackEvent(t);
                if (!ok) retryCreateQueue.push(t);
              } catch (e) {
                console.warn("Google Calendar create pass 1 error:", t.text, e);
                retryCreateQueue.push(t);
              } finally {
                inFlightTaskIdsRef.current.delete(t.id);
              }
              if (!fastBurst) {
                await new Promise((resolve) => setTimeout(resolve, 220));
              }
            }

            if (retryCreateQueue.length > 0) {
              await new Promise((resolve) => setTimeout(resolve, 1200));
              for (const t of retryCreateQueue) {
                inFlightTaskIdsRef.current.add(t.id);
                try {
                  const ok = await createSingleFallbackEvent(t);
                  if (!ok) allSuccess = false;
                } catch (e) {
                  console.error("Error creating Google Calendar event on retry:", e);
                  allSuccess = false;
                } finally {
                  inFlightTaskIdsRef.current.delete(t.id);
                }
                await new Promise((resolve) => setTimeout(resolve, 260));
              }
            }
              cleanTodos = mergeSyncedTodosWithLatest(todosRef.current, cleanTodos, syncStartedAtMs);
              setCalendarTodos(cleanTodos);
          }
          if (allSuccess) {
            setCalendarSyncHealth("synced");
            setLastSyncErrorMsg("");
          }
        }
        const mergedCleanTodos = mergeSyncedTodosWithLatest(todosRef.current, cleanTodos, syncStartedAtMs);
        setCalendarTodos(mergedCleanTodos);
        await saveStateToCloudNow({ todos: mergedCleanTodos });
      }
    } catch (e: any) {
      console.error(e);
      allSuccess = false;
      errorMessage =
        e.message || "Failed to apply all changes to Google Calendar.";
      setCalendarSyncHealth(
        errorMessage.toLowerCase().includes("expired") ? "reconnect" : "error"
      );
      setLastSyncErrorMsg(errorMessage);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }

    if (allSuccess) {
      showToast(
        customSuccessMsg ||
          (hasAuth
            ? "Timeline applied! All tasks scheduled and synced with Google Calendar."
            : "Timeline applied! All tasks scheduled on Calendar with 15-minute breaks in between."),
        "success"
      );
      setUnsyncedChanges(false);
    } else {
      showToast(
        errorMessage || "Failed to apply all changes to Google Calendar.",
        "error"
      );
    }
  };

  const resolveIntendedDateForTask = (task: Todo): string => {
    if (task.dateScheduled && /^\d{4}-\d{2}-\d{2}/.test(task.dateScheduled)) {
      return task.dateScheduled.slice(0, 10);
    }
    if (task.startTime && /^\d{4}-\d{2}-\d{2}/.test(task.startTime) && !isNaN(new Date(task.startTime).getTime())) {
      return task.startTime.slice(0, 10);
    }
    if (backlogPlan?.roadmap) {
      for (const day of backlogPlan.roadmap) {
        const found = day.tasks.find(
          (rt) =>
            String(rt.id) === String(task.id) ||
            (rt.chapterId === task.backlogChapterId &&
              rt.type === task.backlogTaskType &&
              rt.lectureNumber === task.lectureNumber)
        );
        if (found?.plannedDate || day.date) {
          return (found?.plannedDate || day.date).slice(0, 10);
        }
      }
    }
    return getLocalDateString();
  };

  const syncSingleCalendarTaskInstant = useCallback(async (task: Todo) => {
    if (!task.startTime || !task.endTime) return;
    if (inFlightTaskIdsRef.current.has(task.id)) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setCalendarSyncHealth("offline");
      setUnsyncedChanges(true);
      return;
    }
    inFlightTaskIdsRef.current.add(task.id);
    setCalendarSyncHealth("syncing");
    try {
      const authed = await ensureCalendarAuth();
      if (!authed) {
        setCalendarSyncHealth("disconnected");
        setUnsyncedChanges(true);
        return;
      }
      const startDt = new Date(task.startTime);
      const endDt = new Date(task.endTime);
      if (isNaN(startDt.getTime()) || isNaN(endDt.getTime())) return;

      const res = await createCalendarEventDirect(
        task.text,
        startDt,
        endDt,
        task.type || "Lecture",
        Boolean(task.completed),
        task.id,
        task.backlogPlanId,
      );
      if (res?.id && !String(res.id).startsWith("local-")) {
        const linkedAt = Date.now();
        setCalendarTodos((prev) =>
          prev.map((t) =>
            String(t.id) === String(task.id)
              ? { ...t, calendarEventId: res.id, calendarSynced: true, updatedAt: linkedAt }
              : t,
          ),
        );
        setGoogleEvents((prev) => [
          ...prev.filter((ge) => ge?.id !== res.id),
          {
            id: res.id,
            summary: task.completed ? `[Done] ${task.text}` : task.text,
            status: "confirmed",
            start: { dateTime: startDt.toISOString() },
            end: { dateTime: endDt.toISOString() },
            extendedProperties: {
              private: {
                levelupManaged: "true",
                ...(task.backlogPlanId ? { levelupPlanId: task.backlogPlanId } : {}),
                levelupTaskId: String(task.id),
              },
            },
          },
        ]);
        setCalendarSyncHealth("synced");
        setLastSyncErrorMsg("");
        const remainingUnsynced = todosRef.current.some(
          (t) =>
            !t.isDeleted &&
            String(t.id) !== String(task.id) &&
            t.startTime &&
            t.endTime &&
            (!t.calendarEventId || t.calendarEventId.startsWith("local-")),
        );
        if (!remainingUnsynced) setUnsyncedChanges(false);
        showToast(`"${task.text}" synced to Google Calendar!`, "success");
      } else {
        setUnsyncedChanges(true);
        setCalendarSyncHealth("error");
      }
    } catch (err: any) {
      console.warn("Instant calendar sync failed; queued for next sync:", err);
      setUnsyncedChanges(true);
      const msg = String(err?.message || "");
      setCalendarSyncHealth(msg.toLowerCase().includes("expired") ? "reconnect" : "error");
      setLastSyncErrorMsg(msg || "Instant sync failed — click Apply Timeline to retry.");
    } finally {
      inFlightTaskIdsRef.current.delete(task.id);
    }
  }, [ensureCalendarAuth, setCalendarTodos]);

  const handleScheduleSingle = async (task: Todo) => {
    const activeBlock = getActiveStudyBlock(scheduleProfile, backlogPlan);
    const intendedDate = resolveIntendedDateForTask(task);
    const durationMins = task.durationMinutes || (task.lectureHours ? task.lectureHours * 60 : 105);

    const slot = calculateNextAvailableStudySlot(
      intendedDate,
      durationMins,
      todos,
      activeBlock.start,
      activeBlock.end
    );
    if (!slot) {
      showToast("No open study block on this date. Pick a different date.", "error");
      return;
    }
    const currentStart = new Date(slot.startTime);
    const end = new Date(slot.endTime);

    const nowStamp = Date.now();
    const updatedTodos = todos.map((t) =>
      t.id === task.id
        ? {
            ...t,
            startTime: slot.startTime,
            endTime: slot.endTime,
            dateScheduled: slot.dateScheduled,
            durationMinutes: durationMins,
            updatedAt: nowStamp,
          }
        : t,
    );

    setCalendarTodos(updatedTodos);
    showToast(
      `Scheduled ${task.text} on ${slot.dateScheduled} at ${format(currentStart, "h:mm a")}`,
      "success",
    );

    try {
      const authed = await ensureCalendarAuth();
      if (authed) {
        const res = await createCalendarEventDirect(
          task.text,
          currentStart,
          end,
          task.type || "Lecture",
          Boolean(task.completed), task.id, task.backlogPlanId
        );
        if (res && res.id && !String(res.id).startsWith("local-")) {
          const linkedAt = Date.now();
          setCalendarTodos((prev) =>
            prev.map((t) =>
              t.id === task.id ? { ...t, calendarEventId: res.id, calendarSynced: true, updatedAt: linkedAt } : t,
            ),
          );
          setCalendarSyncHealth("synced");
        }
      }
    } catch (err: any) {
      console.error("Calendar sync error:", err);
    }
  };

  const handleAutoSchedule = async () => {
    if (unscheduledTasks.length === 0) {
      showToast("No unscheduled tasks to plan!", "info");
      return;
    }

    const activeBlock = getActiveStudyBlock(scheduleProfile, backlogPlan);
    const autoScheduleStartedAtMs = Date.now();
    const workingTodos = [...todos];
    const scheduledIds: (string | number)[] = [];

    showToast("Generating study plan...", "info");

    for (const task of unscheduledTasks) {
      const intendedDate = resolveIntendedDateForTask(task);
      const durationMins = Math.max(15, task.durationMinutes || (task.lectureHours ? task.lectureHours * 60 : 105));
      const slot = calculateNextAvailableStudySlot(intendedDate, durationMins, workingTodos, activeBlock.start, activeBlock.end);
      if (!slot) continue;
      const slotStart = new Date(slot.startTime);
      const slotEnd = new Date(slot.endTime);

      const tIndex = workingTodos.findIndex((t) => t.id === task.id);
      if (tIndex >= 0) {
        workingTodos[tIndex] = {
          ...workingTodos[tIndex],
          startTime: formatLocalISO(slotStart),
          endTime: formatLocalISO(slotEnd),
          dateScheduled: slot.dateScheduled,
          durationMinutes: durationMins,
          updatedAt: Date.now(),
        };
        scheduledIds.push(task.id);
      }
    }

    if (!scheduledIds.length) {
      showToast("No open study blocks. Choose another date.", "error");
      return;
    }
    setCalendarTodos(workingTodos);

    const authed = await ensureCalendarAuth();
    let syncedCount = 0;
    let failedCount = 0;
    if (authed && scheduledIds.length > 0) {
      const retryQueue: (string | number)[] = [];
      const fastAutoBurst = scheduledIds.length <= 3;
      for (const tid of scheduledIds) {
        const item = workingTodos.find((t) => t.id === tid);
        if (!item?.startTime || !item?.endTime) continue;
        try {
          const res = await createCalendarEventDirect(
            item.text,
            new Date(item.startTime),
            new Date(item.endTime),
            item.type || "Lecture",
            Boolean(item.completed),
            item.id, item.backlogPlanId
          );
          if (res?.id && !String(res.id).startsWith("local-")) {
            syncedCount++;
            const idx = workingTodos.findIndex((t) => t.id === tid);
            if (idx !== -1) {
              workingTodos[idx] = { ...workingTodos[idx], calendarEventId: res.id, calendarSynced: true, updatedAt: Date.now() };
            }
          } else {
            retryQueue.push(tid);
          }
        } catch (err) {
          console.warn("Auto-schedule calendar create pass 1 failed:", item.text, err);
          retryQueue.push(tid);
        }
        if (!fastAutoBurst) {
          await new Promise((resolve) => setTimeout(resolve, 220));
        }
      }

      if (retryQueue.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        for (const tid of retryQueue) {
          const item = workingTodos.find((t) => t.id === tid);
          if (!item?.startTime || !item?.endTime) continue;
          try {
            const res = await createCalendarEventDirect(
              item.text,
              new Date(item.startTime),
              new Date(item.endTime),
              item.type || "Lecture",
              Boolean(item.completed),
            item.id, item.backlogPlanId
            );
            if (res?.id && !String(res.id).startsWith("local-")) {
              syncedCount++;
              const idx = workingTodos.findIndex((t) => t.id === tid);
              if (idx !== -1) {
                workingTodos[idx] = { ...workingTodos[idx], calendarEventId: res.id, calendarSynced: true, updatedAt: Date.now() };
              }
            } else {
              failedCount++;
            }
          } catch (err) {
            failedCount++;
          }
          await new Promise((resolve) => setTimeout(resolve, 260));
        }
      }

      const mergedWorkingTodos = mergeSyncedTodosWithLatest(
        todosRef.current,
        workingTodos,
        autoScheduleStartedAtMs,
      );
      setCalendarTodos(mergedWorkingTodos);
      await saveStateToCloudNow({ todos: mergedWorkingTodos });
    } else if (scheduledIds.length > 0) {
      const mergedWorkingTodos = mergeSyncedTodosWithLatest(
        todosRef.current,
        workingTodos,
        autoScheduleStartedAtMs,
      );
      setCalendarTodos(mergedWorkingTodos);
      await saveStateToCloudNow({ todos: mergedWorkingTodos });
    }

    if (failedCount > 0) {
      showToast(`Scheduled ${scheduledIds.length} tasks locally (${syncedCount} synced to Google Calendar, ${failedCount} rate-limited — click Sync to finish).`, "info");
    } else {
      const skipped = unscheduledTasks.length - scheduledIds.length;
      if (skipped) showToast(skipped + " tasks could not fit. Choose another date.", "info");
      else showToast("Study plan generated with 15-minute breaks!", "success");
    }
  };

  const hours = Array.from({ length: 24 }, (_, i) => i); // 12 AM to 11 PM

  const renderTimeline = () => (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
      {/* Header Row (Sticky) */}
      <div
        className="flex flex-shrink-0 border-b border-slate-200 dark:border-white/5 bg-white/95 dark:bg-[#121212]/95 backdrop-blur-md shadow-[0_4px_24px_-4px_rgba(0,0,0,0.5)] z-[70]"
        onWheel={(e) => {
          const container = document.getElementById("calendar-scroll-container");
          if (container) {
            container.scrollTop += e.deltaY;
            if (e.deltaX) container.scrollLeft += e.deltaX;
          }
        }}
      >
        <div className="w-16 flex-shrink-0 border-r border-slate-200 dark:border-white/5 flex justify-center items-end pb-2 h-12 bg-white dark:bg-[#121212]">
          <span className="text-[10px] text-slate-400 font-bold">TIME</span>
        </div>
        <div
          id="calendar-header-scroll"
          className="flex-1 overflow-x-hidden flex"
          onScroll={(e) => {
            const container = document.getElementById("calendar-scroll-container");
            if (container && Math.abs(container.scrollLeft - (e.target as HTMLDivElement).scrollLeft) > 1) {
              container.scrollLeft = (e.target as HTMLDivElement).scrollLeft;
            }
          }}
        >
          <div
            className={`flex flex-1 ${visibleDays.length > 1 ? "min-w-[600px]" : "w-full"}`}
          >
            {visibleDays.map((d) => (
              <div
                key={d.getTime()}
                className="flex-1 flex items-center justify-center border-r border-slate-200 dark:border-white/5 relative gap-1.5 h-12"
              >
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider ${isSameDay(d, currentDate) ? "text-indigo-400" : isSameDay(d, new Date()) ? "text-indigo-500" : "text-slate-400"}`}
                >
                  {safeFormat(d, "EEE")}
                </span>
                <span
                  className={`text-sm font-bold w-7 h-7 flex items-center justify-center rounded-full transition-all ${isSameDay(d, currentDate) ? "bg-indigo-600 text-white shadow-[0_4px_12px_rgba(79,70,229,0.9)]" : isSameDay(d, new Date()) ? "text-indigo-500" : "text-slate-700 dark:text-slate-200"}`}
                >
                  {safeFormat(d, "d")}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Floating Time Scrubbing Preview Pill */}
      {isScrollingTimeline && (
        <div className="absolute top-14 right-6 z-[80] pointer-events-none transition-all duration-300 animate-in fade-in zoom-in-95">
          <div className="px-3.5 py-1.5 rounded-full bg-slate-900/90 dark:bg-black/90 text-white text-xs font-semibold backdrop-blur-md shadow-xl border border-white/20 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
            <span>{timelinePreviewText}</span>
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div
        id="calendar-scroll-container"
        className="flex-1 overflow-y-scroll overflow-x-auto relative flex custom-calendar-scrollbar min-h-0 touch-pan-y"
        onScroll={handleTimelineScroll}
      >
        {/* Time Column */}
        <div className="w-16 flex-shrink-0 border-r border-slate-200 dark:border-white/5 sticky left-0 z-[55] bg-white dark:bg-[#121212]">
          {hours.map((hour) => (
            <div
              key={hour}
              className="h-20 text-[11px] font-medium tabular-nums text-slate-500 flex justify-end pr-2 relative border-b border-slate-100 dark:border-white/5 border-dashed"
            >
              <span
                className={`bg-white dark:bg-[#121212] px-1 leading-none ${
                  hour === 0 ? "translate-y-1" : "-translate-y-1/2"
                } h-fit`}
              >
                {hour === 12
                  ? "12 PM"
                  : hour > 12
                    ? `${hour - 12} PM`
                    : hour === 0
                      ? "12 AM"
                      : `${hour} AM`}
              </span>
            </div>
          ))}
          {/* Supreme Time Capsule */}
          <div
            className="absolute left-0 w-full flex justify-center items-center z-[56] pointer-events-none"
            style={{
              top: `${(currentLocalTime.getHours() + currentLocalTime.getMinutes() / 60) * 80}px`,
              transform: "translateY(-50%)",
            }}
          >
            <div className="bg-indigo-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-[0_4px_12px_rgba(79,70,229,0.9)] border border-indigo-400/30 tabular-nums">
              {safeFormat(currentLocalTime, "h:mm a")}
            </div>
          </div>
        </div>

        {/* Days Grid */}
        <div
          className={`flex-1 flex flex-col relative ${visibleDays.length > 1 ? "min-w-[600px]" : "w-full"}`}
        >
          {/* Grid Body */}
          <div
            className="relative flex-1"
            style={{
              height: `${hours.length * 80}px`,
              minHeight: `${hours.length * 80}px`,
            }}
          >
            {/* Current Time Line (highlights today's column beneath event cards so it never slices text) */}
            {(() => {
              const todayColIdx = visibleDays.findIndex((vd) => isSameDay(vd, currentLocalTime));
              const lineTop = (currentLocalTime.getHours() + currentLocalTime.getMinutes() / 60) * 80;
              return (
                <>
                  <div
                    className="absolute left-0 right-0 h-[1px] bg-indigo-500/30 z-[32] pointer-events-none"
                    style={{ top: `${lineTop}px` }}
                  />
                  {todayColIdx !== -1 && (
                    <div
                      className="absolute h-[2px] bg-indigo-500 z-[38] pointer-events-none shadow-[0_0_10px_rgba(99,102,241,0.8)]"
                      style={{
                        top: `${lineTop}px`,
                        left: `${todayColIdx * (100 / visibleDays.length)}%`,
                        width: `${100 / visibleDays.length}%`,
                      }}
                    >
                      <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 absolute -left-[5px] -top-[4px] shadow-[0_0_10px_rgba(99,102,241,1)]" />
                    </div>
                  )}
                </>
              );
            })()}
            {hours.map((hour) => (
              <div key={`grid-${hour}`}>
                <div
                  className="absolute w-full h-[1px] bg-slate-200 dark:bg-white/10"
                  style={{ top: `${hour * 80}px` }}
                />
                {hour < hours[hours.length - 1] && (
                  <div
                    className="absolute w-full h-[1px] border-b border-dashed border-slate-100 dark:border-white/5"
                    style={{ top: `${hour * 80 + 40}px` }}
                  />
                )}
              </div>
            ))}

            {visibleDays.map((d, colIndex) => (
              <div
                key={`col-${d.getTime()}`}
                className="absolute h-full border-r border-slate-200 dark:border-white/5 cursor-crosshair hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors"
                style={{
                  left: `${colIndex * (100 / visibleDays.length)}%`,
                  width: `${100 / visibleDays.length}%`,
                  touchAction: "pan-y",
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return; // Only left click
                  const isTouch = e.pointerType === "touch";
                  const pointerStartTime = Date.now();
                  const startClientX = e.clientX;
                  const startClientY = e.clientY;
                  let isDragActive = false;
                  hasMovedRef.current = false;

                  const target = e.currentTarget;
                  const rect = target.getBoundingClientRect();
                  const y = e.clientY - rect.top;

                  // Snap start to nearest minute
                  const rawStartHour = y / 80;
                  const startHour = Math.round(rawStartHour * 60) / 60;

                  const container = document.getElementById(
                    "calendar-scroll-container",
                  );
                  const startScrollY = container ? container.scrollTop : 0;
                  let scrollInterval: any = null;

                  let finalStartHour = startHour;
                  let finalEndHour = startHour + 30 / 60;

                  const updateGridDrag = (currentClientY: number) => {
                    const currentScrollY = container ? container.scrollTop : 0;
                    const scrollDiff = currentScrollY - startScrollY;
                    const moveY = currentClientY - rect.top + scrollDiff;

                    let rawEndHour = moveY / 80;
                    let currentEndHour = Math.round(rawEndHour * 60) / 60;

                    let actualStart = Math.min(startHour, currentEndHour);
                    let actualEnd = Math.max(startHour, currentEndHour);

                    if (actualEnd - actualStart < 1 / 60) {
                      actualEnd = actualStart + 1 / 60; // min 1 min
                    }
                    if (actualEnd > 24) actualEnd = 24;
                    if (actualStart < 0) actualStart = 0;

                    finalStartHour = actualStart;
                    finalEndHour = actualEnd;

                    if (visualSelectionRef.current) {
                      visualSelectionRef.current.style.top = `${actualStart * 80}px`;
                      visualSelectionRef.current.style.height = `${(actualEnd - actualStart) * 80}px`;
                      if (dragCreateLabelRef.current) {
                        const fmt = (hr: number) => {
                          const total = Math.round(hr * 60);
                          const hh = Math.floor(total / 60);
                          const mm = total % 60;
                          const per = hh >= 12 ? "PM" : "AM";
                          const dh = hh % 12 === 0 ? 12 : hh % 12;
                          return `${dh}:${String(mm).padStart(2, "0")} ${per}`;
                        };
                        dragCreateLabelRef.current.textContent = `${fmt(actualStart)} – ${fmt(actualEnd)}`;
                      }
                    }
                  };

                  const handlePointerMove = (
                    moveEvent: React.PointerEvent | PointerEvent,
                  ) => {
                    const deltaX = Math.abs(moveEvent.clientX - startClientX);
                    const deltaY = Math.abs(moveEvent.clientY - startClientY);
                    const elapsed = Date.now() - pointerStartTime;

                    if (!isDragActive) {
                      // On touch devices, swipe gestures must be allowed to scroll naturally without creating tasks!
                      if (isTouch) {
                        // Only activate drag-create if user did a deliberate long-press (>350ms) before dragging, or significant horizontal drag
                        if ((deltaY > 28 && elapsed > 350) || deltaX > 32) {
                          isDragActive = true;
                          hasMovedRef.current = true;
                          document.body.classList.add("is-dragging");
                        } else {
                          // Normal touch scroll - ignore drag selection
                          return;
                        }
                      } else {
                        // Desktop mouse interaction
                        if (deltaY > 8 || deltaX > 8) {
                          isDragActive = true;
                          hasMovedRef.current = true;
                          try {
                            if (target.setPointerCapture) {
                              target.setPointerCapture(e.pointerId);
                            }
                          } catch (err) {
                            console.debug("Pointer capture not supported or failed", err);
                          }
                          document.body.classList.add("is-dragging");
                        } else {
                          return;
                        }
                      }

                      if (visualSelectionRef.current) {
                        visualSelectionRef.current.style.display = "block";
                        visualSelectionRef.current.style.left = `calc(${colIndex * (100 / visibleDays.length)}% + 4px)`;
                        visualSelectionRef.current.style.width = `calc(${100 / visibleDays.length}% - 8px)`;
                        visualSelectionRef.current.style.top = `${startHour * 80}px`;
                        visualSelectionRef.current.style.height = `${40}px`;
                      }
                    }

                    updateGridDrag(moveEvent.clientY);

                    if (container) {
                      const contRect = container.getBoundingClientRect();
                      const clientY = moveEvent.clientY;
                      if (scrollInterval) {
                        clearInterval(scrollInterval);
                        scrollInterval = null;
                      }
                      if (clientY < contRect.top + 50) {
                        scrollInterval = setInterval(() => {
                          container.scrollTop -= 15;
                          updateGridDrag(moveEvent.clientY);
                        }, 16);
                      } else if (clientY > contRect.bottom - 50) {
                        scrollInterval = setInterval(() => {
                          container.scrollTop += 15;
                          updateGridDrag(moveEvent.clientY);
                        }, 16);
                      }
                    }
                  };

                  const handlePointerUp = () => {
                    if (scrollInterval) {
                      clearInterval(scrollInterval);
                      scrollInterval = null;
                    }
                    try {
                      if (target && target.hasPointerCapture && target.hasPointerCapture(e.pointerId)) {
                        target.releasePointerCapture(e.pointerId);
                      }
                    } catch (err) {
                      console.debug("Pointer release capture failed", err);
                    }
                    window.removeEventListener(
                      "pointermove",
                      handlePointerMove as EventListener,
                    );
                    window.removeEventListener(
                      "pointerup",
                      handlePointerUp as EventListener,
                    );
                    window.removeEventListener(
                      "pointercancel",
                      handlePointerUp as EventListener,
                    );
                    document.body.classList.remove("is-dragging");

                    if (visualSelectionRef.current) {
                      visualSelectionRef.current.style.display = "none";
                    }

                    if (hasMovedRef.current) {
                      setDragSelection({
                        day: d,
                        startHour: finalStartHour,
                        endHour: finalEndHour,
                        isDragging: false,
                      });
                      const formatTimeInput = (hour: number) => {
                        const totalMins = Math.round(hour * 60);
                        const h = Math.floor(totalMins / 60);
                        const m = totalMins % 60;
                        return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
                      };
                      setModalStartTime(formatTimeInput(finalStartHour));
                      setModalEndTime(formatTimeInput(finalEndHour));
                      setShowTaskModal(true);
                      justDraggedRef.current = true;
                    }
                  };

                  window.addEventListener(
                    "pointermove",
                    handlePointerMove as EventListener,
                    { passive: true },
                  );
                  window.addEventListener(
                    "pointerup",
                    handlePointerUp as EventListener,
                  );
                  window.addEventListener(
                    "pointercancel",
                    handlePointerUp as EventListener,
                  );
                }}
                onClick={(e) => {
                  if (justDraggedRef.current) {
                    justDraggedRef.current = false;
                    return;
                  }
                  if (!dragSelection || !dragSelection.isDragging) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const y = e.clientY - rect.top;
                    const rawStartHour = y / 80;
                    const startHour = Math.round(rawStartHour * 60) / 60; // snap to nearest minute
                    setDragSelection({
                      day: d,
                      startHour,
                      endHour: startHour + 1, // default 1 hour
                      isDragging: false,
                    });
                    const formatTimeInput = (hour: number) => {
                      const totalMins = Math.round(hour * 60);
                      const h = Math.floor(totalMins / 60);
                      const m = totalMins % 60;
                      return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
                    };
                    setModalStartTime(formatTimeInput(startHour));
                    setModalEndTime(formatTimeInput(startHour + 1));
                    setShowTaskModal(true);
                  }
                }}
              />
            ))}

            {/* Drag Selection Visual */}
            <div
              ref={visualSelectionRef}
              className="absolute bg-indigo-500/20 border-2 border-dashed border-indigo-500 rounded-xl pointer-events-none z-40 shadow-sm flex items-start justify-end p-1.5"
              style={{ display: "none" }}
            >
              <div
                ref={dragCreateLabelRef}
                className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold tabular-nums shadow"
              />
            </div>

            {/* Drag-and-Drop Original Slot Ghost */}
            <div
              ref={dragOriginGhostRef}
              aria-hidden="true"
              className="absolute rounded-xl border-2 border-dashed border-slate-400/60 dark:border-white/25 bg-slate-200/35 dark:bg-white/[0.04] pointer-events-none z-[35]"
              style={{ display: "none" }}
            />

            {/* Drag-and-Drop Live Landing Zone Preview */}
            <div
              ref={dragDropPreviewRef}
              aria-hidden="true"
              className="absolute rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-500/15 dark:bg-indigo-400/15 pointer-events-none z-[68] shadow-[0_0_0_3px_rgba(99,102,241,0.18),0_12px_28px_rgba(79,70,229,0.28)] flex flex-col justify-end p-1 transition-[top,left] duration-75 ease-out"
              style={{ display: "none" }}
            >
              <div
                ref={dragDropPreviewLabelRef}
                className="absolute -top-6 right-1.5 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold tracking-tight tabular-nums shadow-lg whitespace-nowrap border border-indigo-300/40"
              />
              <div className="h-[2px] w-full rounded-full bg-indigo-400/80" />
            </div>

            {/* Modal Drag Selection Visual */}
            {dragSelection && !dragSelection.isDragging && (
              <div
                className="absolute bg-indigo-500/20 border-2 border-indigo-500 rounded-xl pointer-events-none z-40 shadow-sm"
                style={{
                  left: `calc(${visibleDays.findIndex((d) => isSameDay(d, dragSelection.day)) * (100 / visibleDays.length)}% + 4px)`,
                  width: `calc(${100 / visibleDays.length}% - 8px)`,
                  top: `${dragSelection.startHour * 80}px`,
                  height: `${(dragSelection.endHour - dragSelection.startHour) * 80}px`,
                }}
              />
            )}

            {/* Events (with side-by-side overlap packing so no task is ever hidden behind another) */}
            {(() => {
              const visibleEvents = scheduledEvents.filter((ev) =>
                visibleDays.some((vd) => isSameDay(vd, ev.start)),
              );
              const overlapMaps = visibleDays.map((vd) =>
                layoutDayOverlaps(visibleEvents.filter((ev) => isSameDay(vd, ev.start))),
              );
              return visibleEvents.map((ev) => {
                const dayIndex = visibleDays.findIndex((vd) =>
                  isSameDay(vd, ev.start),
                );
                if (dayIndex === -1) return null;
                const lane = overlapMaps[dayIndex]?.get(ev.id) || { col: 0, totalCols: 1 };
                const dayWidthPct = 100 / visibleDays.length;
                const laneWidthPct = dayWidthPct / lane.totalCols;
                const laneLeftPct = dayIndex * dayWidthPct + lane.col * laneWidthPct;

                const startHour =
                  ev.start.getHours() + ev.start.getMinutes() / 60;
                const duration =
                  (ev.end.getTime() - ev.start.getTime()) / 3600000;
                const colorClass = COLORS[ev.subject] || COLORS["Default"];

                // High-performance display calculations using local drag/resize offsets
                let displayStart = ev.start;
                let displayEnd = ev.end;
                let displayStartHour = startHour;
                let displayDuration = duration;

                if (dragEventId === ev.id) {
                  displayStart = new Date(
                    ev.start.getTime() + liveDragOffsetMins * 60000,
                  );
                  displayEnd = new Date(
                    ev.end.getTime() + liveDragOffsetMins * 60000,
                  );
                  displayStartHour =
                    displayStart.getHours() + displayStart.getMinutes() / 60;
                } else if (resizingEventId === ev.id) {
                  const displayDurationMins = Math.max(
                    5,
                    duration * 60 + liveResizeDeltaMins,
                  );
                  displayEnd = new Date(
                    ev.start.getTime() + displayDurationMins * 60000,
                  );
                  displayDuration = displayDurationMins / 60;
                }

                return (
                  <div
                    key={ev.id}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      if (
                        (e.target as HTMLElement).closest(
                          '[data-resize-handle="true"]',
                        ) ||
                        (e.target as HTMLElement).closest(
                          '[data-delete-btn="true"]',
                        ) ||
                        (e.target as HTMLElement).closest(
                          '[data-checkbox="true"]',
                        )
                      )
                        return;

                      const startX = e.clientX;
                      const startY = e.clientY;
                      let isDragging = false;
                      let hasMoved = false;
                      const target = e.currentTarget as HTMLDivElement;

                      const originalStartTime = ev.start.getTime();
                      const originalEndTime = ev.end.getTime();
                      const durationMilli = originalEndTime - originalStartTime;

                      const container = document.getElementById(
                        "calendar-scroll-container",
                      );
                      const startScrollY = container ? container.scrollTop : 0;
                      let scrollInterval: any = null;

                      let lastDeltaMins = 0;
                      let currentDayIndex = dayIndex;
                      let rafId: number | null = null;
                      let pendingClientX = startX;
                      let pendingClientY = startY;

                      // Cache grid geometry once at drag start to eliminate layout thrashing
                      const gridContainer = target.parentElement;
                      let gridRect = gridContainer ? gridContainer.getBoundingClientRect() : null;
                      let containerRect = container ? container.getBoundingClientRect() : null;
                      const numVisibleDays = Math.max(1, visibleDays.length);
                      let colWidth = gridRect ? gridRect.width / numVisibleDays : 100;
                      const origTopPx = startHour * 80;
                      const origHeightPx = Math.max(38, duration * 80 - 2);
                      const origLeftStyle = `calc(${laneLeftPct}% + 3px)`;
                      const origWidthStyle = `calc(${laneWidthPct}% - 6px)`;
                      let didMutateHorizontalStyle = false;

                      const updateDropPreview = (colIdx: number, deltaMins: number) => {
                        const targetMins = Math.round(startHour * 60 + deltaMins);
                        const h = Math.floor(targetMins / 60);
                        const m = targetMins % 60;
                        const tempStart = new Date(visibleDays[colIdx]);
                        tempStart.setHours(h, m, 0, 0);
                        const tempEnd = new Date(tempStart.getTime() + durationMilli);

                        if (dragDropPreviewRef.current) {
                          dragDropPreviewRef.current.style.display = "flex";
                          dragDropPreviewRef.current.style.left = `calc(${colIdx * (100 / numVisibleDays)}% + 3px)`;
                          dragDropPreviewRef.current.style.width = `calc(${100 / numVisibleDays}% - 6px)`;
                          dragDropPreviewRef.current.style.top = `${(targetMins / 60) * 80}px`;
                          dragDropPreviewRef.current.style.height = `${origHeightPx}px`;
                        }
                        if (dragDropPreviewLabelRef.current) {
                          const dayLbl = numVisibleDays > 1 ? `${safeFormat(tempStart, "EEE d")} · ` : "";
                          dragDropPreviewLabelRef.current.textContent = `Drop → ${dayLbl}${safeFormat(tempStart, "h:mm a")} – ${safeFormat(tempEnd, "h:mm a")}`;
                        }
                        const timeEl = target.querySelector('[data-time-display="true"]');
                        if (timeEl) {
                          timeEl.textContent = `${safeFormat(tempStart, "h:mm a")} → ${safeFormat(tempEnd, "h:mm a")}`;
                        }
                      };

                      const renderDragFrame = () => {
                        rafId = null;
                        const currentScrollY = container ? container.scrollTop : 0;
                        const scrollDiff = currentScrollY - startScrollY;
                        const deltaY = pendingClientY - startY + scrollDiff;

                        if (Math.abs(deltaY) > 3) {
                          hasMoved = true;
                        }

                        const rawDeltaMins = deltaY / (80 / 60);
                        const currentStartMins = startHour * 60 + rawDeltaMins;
                        // Exact 1-minute drag precision matching previous build
                        const snappedStartMins = Math.round(currentStartMins);
                        let newDeltaMins = snappedStartMins - Math.round(startHour * 60);

                        const origStartMins = startHour * 60;
                        const eventDurMins = duration * 60;
                        const minDeltaMins = -origStartMins;
                        const maxDeltaMins = 24 * 60 - (origStartMins + eventDurMins);

                        if (newDeltaMins < minDeltaMins) newDeltaMins = minDeltaMins;
                        if (newDeltaMins > maxDeltaMins) newDeltaMins = maxDeltaMins;

                        if (newDeltaMins !== 0) {
                          hasMoved = true;
                        }

                        // Track horizontal position to switch columns smoothly
                        if (gridRect) {
                          const relativeX = pendingClientX - gridRect.left;
                          let potentialDayIndex = Math.floor(relativeX / colWidth);
                          potentialDayIndex = Math.max(0, Math.min(numVisibleDays - 1, potentialDayIndex));

                          if (potentialDayIndex !== currentDayIndex) {
                            currentDayIndex = potentialDayIndex;
                            hasMoved = true;
                            didMutateHorizontalStyle = true;
                            target.style.left = `calc(${currentDayIndex * (100 / numVisibleDays)}% + 3px)`;
                            target.style.width = `calc(${100 / numVisibleDays}% - 6px)`;
                          }
                        }

                        if (newDeltaMins !== lastDeltaMins || hasMoved) {
                          lastDeltaMins = newDeltaMins;

                          // Hardware-accelerated translate3d following exact snapped preview slot
                          target.style.transform = `translate3d(0, ${newDeltaMins * (80 / 60)}px, 0)`;
                          updateDropPreview(currentDayIndex, newDeltaMins);
                        }
                      };

                      const scheduleUpdate = (clientX: number, clientY: number) => {
                        pendingClientX = clientX;
                        pendingClientY = clientY;
                        if (!rafId) {
                          rafId = requestAnimationFrame(renderDragFrame);
                        }
                      };

                      const handlePointerMove = (moveEvent: PointerEvent) => {
                        const deltaX = Math.abs(moveEvent.clientX - startX);
                        const deltaY = Math.abs(moveEvent.clientY - startY);

                        if (!isDragging) {
                          if (deltaX > 4 || deltaY > 4) {
                            isDragging = true;
                            document.body.classList.add("is-dragging");

                            // Disable CSS transition on target immediately for 120fps direct tracking
                            target.style.transition = "none";
                            target.style.willChange = "transform, left";
                            target.style.zIndex = "65";
                            target.style.opacity = "0.9";
                            target.style.boxShadow = "0 20px 30px -5px rgb(0 0 0 / 0.35), 0 8px 12px -6px rgb(0 0 0 / 0.3)";

                            // Show faded dashed ghost at the card's original position
                            if (dragOriginGhostRef.current) {
                              dragOriginGhostRef.current.style.display = "block";
                              dragOriginGhostRef.current.style.left = `calc(${laneLeftPct}% + 3px)`;
                              dragOriginGhostRef.current.style.width = `calc(${laneWidthPct}% - 6px)`;
                              dragOriginGhostRef.current.style.top = `${origTopPx}px`;
                              dragOriginGhostRef.current.style.height = `${origHeightPx}px`;
                            }

                            if (gridContainer) {
                              gridRect = gridContainer.getBoundingClientRect();
                              colWidth = gridRect.width / numVisibleDays;
                            }
                            if (container) {
                              containerRect = container.getBoundingClientRect();
                            }
                            updateDropPreview(currentDayIndex, lastDeltaMins);

                            try {
                              if (target.setPointerCapture) {
                                target.setPointerCapture(e.pointerId);
                              }
                            } catch (err) {
                              console.debug("Pointer capture on event move failed", err);
                            }
                          } else {
                            return;
                          }
                        }

                        scheduleUpdate(moveEvent.clientX, moveEvent.clientY);

                        if (container && containerRect) {
                          const topEdge = containerRect.top + 60;
                          const bottomEdge = containerRect.bottom - 60;

                          if (moveEvent.clientY < topEdge) {
                            if (!scrollInterval) {
                              scrollInterval = setInterval(() => {
                                if (container.scrollTop > 0) {
                                  container.scrollTop -= 14;
                                  scheduleUpdate(moveEvent.clientX, moveEvent.clientY);
                                }
                              }, 20);
                            }
                          } else if (moveEvent.clientY > bottomEdge) {
                            if (!scrollInterval) {
                              scrollInterval = setInterval(() => {
                                if (
                                  container.scrollTop <
                                  container.scrollHeight - container.clientHeight
                                ) {
                                  container.scrollTop += 14;
                                  scheduleUpdate(moveEvent.clientX, moveEvent.clientY);
                                }
                              }, 20);
                            }
                          } else {
                            if (scrollInterval) {
                              clearInterval(scrollInterval);
                              scrollInterval = null;
                            }
                          }
                        }
                      };

                      const handlePointerUp = () => {
                        if (rafId) {
                          cancelAnimationFrame(rafId);
                          rafId = null;
                        }
                        if (scrollInterval) {
                          clearInterval(scrollInterval);
                          scrollInterval = null;
                        }

                        // Restore styles & hide landing zone / origin ghost overlays
                        target.style.transition = "";
                        target.style.willChange = "";
                        target.style.zIndex = "";
                        target.style.opacity = "";
                        target.style.boxShadow = "";
                        if (dragDropPreviewRef.current) dragDropPreviewRef.current.style.display = "none";
                        if (dragOriginGhostRef.current) dragOriginGhostRef.current.style.display = "none";
                        document.body.classList.remove("is-dragging");

                        try {
                          if (target && target.hasPointerCapture && target.hasPointerCapture(e.pointerId)) {
                            target.releasePointerCapture(e.pointerId);
                          }
                        } catch (err) {
                          console.debug("Pointer release capture failed", err);
                        }

                        window.removeEventListener(
                          "pointermove",
                          handlePointerMove as EventListener,
                        );
                        window.removeEventListener(
                          "pointerup",
                          handlePointerUp as EventListener,
                        );
                        window.removeEventListener(
                          "pointercancel",
                          handlePointerUp as EventListener,
                        );

                        // Restore exact React inline geometry when drag mutated columns; clearing to ""
                        // leaves DOM auto-sized because React skips re-applying unchanged style strings.
                        target.style.transform = "";
                        if (didMutateHorizontalStyle) {
                          target.style.left = origLeftStyle;
                          target.style.width = origWidthStyle;
                        }

                        if (hasMoved && isDragging) {
                          setUnsyncedChanges(true);
                          const totalStartMins = Math.round(startHour * 60 + lastDeltaMins);
                          const finalStartMins = totalStartMins;
                          const hours = Math.floor(finalStartMins / 60);
                          const mins = finalStartMins % 60;

                          const targetDay = visibleDays[currentDayIndex];
                          const finalStart = new Date(targetDay);
                          finalStart.setHours(hours, mins, 0, 0);

                          const finalEnd = new Date(
                            finalStart.getTime() + durationMilli,
                          );

                          const movedAt = Date.now();
                          setCalendarTodos((prev) =>
                            prev.map((t) =>
                              t.id === ev.id
                                ? {
                                    ...t,
                                    startTime: formatLocalISO(finalStart),
                                    endTime: formatLocalISO(finalEnd),
                                    dateScheduled: getLocalDateString(finalStart),
                                    updatedAt: movedAt,
                                  }
                                : t,
                            ),
                          );

                          if (
                            ev.calendarEventId &&
                            !ev.calendarEventId.startsWith("local-")
                          ) {
                            updateCalendarEventTime(
                              ev.calendarEventId,
                              finalStart,
                              finalEnd,
                              undefined, undefined, todosRef.current.find(t => String(t.id) === String(ev.id)),
                            )
                              .then((ok) => {
                                if (!ok) {
                                  showToast("Updated locally — Google Calendar sync failed.", "error");
                                }
                              })
                              .catch((err) => {
                                console.error(err);
                                showToast("Updated locally — Google Calendar sync failed.", "error");
                              });
                          } else {
                            const durationMins = Math.round(
                              (finalEnd.getTime() - finalStart.getTime()) /
                                60000,
                            );
                            if (!inFlightTaskIdsRef.current.has(ev.id)) {
                              inFlightTaskIdsRef.current.add(ev.id);
                              createCalendarEvent(
                                ev.title,
                                durationMins,
                                (ev as any).type || "Lecture",
                                false,
                                todosRef.current,
                                finalStart,
                                finalEnd,
                                ev.id, todosRef.current.find(t => String(t.id) === String(ev.id))?.backlogPlanId,
                              )
                                .then((res) => {
                                  if (
                                    res &&
                                    res.id &&
                                    !res.id.startsWith("local-")
                                  ) {
                                    const attachedAt = Date.now();
                                    setCalendarTodos((prev) =>
                                      prev.map((t) =>
                                        t.id === ev.id
                                          ? { ...t, calendarEventId: res.id, calendarSynced: true, updatedAt: attachedAt }
                                          : t,
                                      ),
                                    );
                                  }
                                })
                                .catch(console.error)
                                .finally(() => {
                                  inFlightTaskIdsRef.current.delete(ev.id);
                                });
                            }
                          }
                        }
                      };

                      window.addEventListener(
                        "pointermove",
                        handlePointerMove as EventListener,
                        { passive: true },
                      );
                      window.addEventListener(
                        "pointerup",
                        handlePointerUp as EventListener,
                      );
                      window.addEventListener(
                        "pointercancel",
                        handlePointerUp as EventListener,
                      );
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    data-no-swipe="true"
                    data-calendar-event="true"
                    className={`absolute rounded-xl px-2.5 py-1.5 overflow-hidden cursor-grab active:cursor-grabbing border ${colorClass} ${dragEventId === ev.id ? "opacity-80 shadow-2xl z-50 ring-2 ring-indigo-500" : "z-40 shadow-sm"} group touch-none select-none no-swipe`}
                    style={{
                      left: `calc(${laneLeftPct}% + 3px)`,
                      width: `calc(${laneWidthPct}% - 6px)`,
                      top: `${displayStartHour * 80}px`,
                      height: `${Math.max(38, displayDuration * 80 - 2)}px`,
                    }}
                  >
                    {/* Delete button (prominent hover/touch area) */}
                    <button
                      data-delete-btn="true"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const nowMs = Date.now();
                        setCalendarTodos((prev) =>
                          prev.map((t) =>
                            t.id === ev.id
                              ? { ...t, isDeleted: true, deletedAt: nowMs, updatedAt: nowMs }
                              : t,
                          ),
                        );
                        setUnsyncedChanges(true);
                        showToast("Task deleted", "success");
                        if ((ev as any).calendarEventId && !(ev as any).calendarEventId.startsWith("local-")) {
                          deleteCalendarEvent(
                            (ev as any).calendarEventId,
                              todosRef.current.find(t => String(t.id) === String(ev.id)),
                          )
                            .then((ok) => {
                              if (!ok) {
                                showToast("Deleted locally — could not remove from Google Calendar.", "error");
                              }
                            })
                            .catch(console.error);
                        }
                      }}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/40 hover:bg-red-500 dark:bg-white/30 dark:hover:bg-red-500 text-white flex items-center justify-center opacity-100 md:opacity-0 group-hover:opacity-100 transition-all z-[70] shadow-sm"
                      title="Delete task"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>

                    <div className="flex flex-col h-full overflow-hidden pointer-events-none">
                      {displayDuration < 0.65 ? (
                        /* Compact Layout for Short Duration Tasks (< 40 mins) */
                        <div className="flex items-center gap-1.5 h-full w-full overflow-hidden pr-5">
                          <button
                            data-checkbox="true"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              const nextState = !ev.completed;
                              notifyCalendarMutation?.();
                              if (onToggleTodo) onToggleTodo(ev.id);
                              else {
                                const toggledAt = Date.now();
                                setCalendarTodos((prev) =>
                                  prev.map((t) =>
                                    t.id === ev.id
                                      ? { ...t, completed: nextState, uncheckedAt: nextState ? undefined : toggledAt, completedAt: nextState ? toggledAt : undefined, updatedAt: toggledAt }
                                      : t,
                                  ),
                                );
                              }
                              showToast(
                                nextState
                                  ? "Task completed! 🎉"
                                  : "Task marked incomplete",
                                "success",
                              );
                              if (
                                ev.calendarEventId &&
                                !ev.calendarEventId.startsWith("local-")
                              ) {
                                markCalendarEventCompleted(
                                  ev.calendarEventId,
                                  nextState,
                                  ev.title,
                              todosRef.current.find(t => String(t.id) === String(ev.id)),
                                )
                                  .then((ok) => {
                                    if (!ok) {
                                      showToast("Saved locally — Google Calendar status update failed.", "error");
                                    }
                                  })
                                  .catch(console.error);
                              }
                            }}
                            className={`w-3.5 h-3.5 rounded-sm border flex-shrink-0 flex items-center justify-center cursor-pointer pointer-events-auto transition-all ${ev.completed ? "bg-emerald-500 border-emerald-500 text-white" : "border-current opacity-60 hover:opacity-100"}`}
                            title={
                              ev.completed ? "Mark incomplete" : "Mark complete"
                            }
                          >
                            {ev.completed && (
                              <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                            )}
                          </button>

                          <p
                            className={`text-xs sm:text-[13px] font-bold leading-tight break-words pointer-events-none ${ev.completed ? "line-through opacity-60" : ""}`}
                          >
                            {ev.title}
                          </p>

                          <span
                            data-time-display="true"
                            className="text-[9px] opacity-75 font-mono ml-auto truncate flex-shrink-0"
                          >
                            {safeFormat(displayStart, "h:mm a")}
                          </span>
                        </div>
                      ) : (
                        /* Full Layout for Standard Tasks (>= 40 mins) */
                        <div className="flex flex-col h-full justify-between overflow-hidden">
                          <div>
                            {/* Subject and Type Badge */}
                            <div className="flex items-center gap-1 mb-1 opacity-90 text-[8px] uppercase tracking-widest font-bold flex-shrink-0">
                              {ev.subject === "Physics" && (
                                <Atom className="w-2.5 h-2.5" />
                              )}
                              {ev.subject === "Chemistry" && (
                                <Beaker className="w-2.5 h-2.5" />
                              )}
                              {ev.subject === "Mathematics" && (
                                <Sigma className="w-2.5 h-2.5" />
                              )}
                              {("todo" in ev
                                ? (ev as any).todo?.type
                                : undefined) || "TASK"}
                            </div>

                            {/* Title and Checkbox */}
                            <div className="flex items-start gap-1.5 pointer-events-auto pr-5">
                              <button
                                data-checkbox="true"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  const nextState = !ev.completed;
                                  notifyCalendarMutation?.();
                                  if (onToggleTodo) onToggleTodo(ev.id);
                                  else {
                                    const toggledAt = Date.now();
                                    setCalendarTodos((prev) =>
                                      prev.map((t) =>
                                        t.id === ev.id
                                          ? { ...t, completed: nextState, uncheckedAt: nextState ? undefined : toggledAt, completedAt: nextState ? toggledAt : undefined, updatedAt: toggledAt }
                                          : t,
                                      ),
                                    );
                                  }
                                  showToast(
                                    nextState
                                      ? "Task completed! 🎉"
                                      : "Task marked incomplete",
                                    "success",
                                  );
                                  if (
                                    ev.calendarEventId &&
                                    !ev.calendarEventId.startsWith("local-")
                                  ) {
                                    markCalendarEventCompleted(
                                      ev.calendarEventId,
                                      nextState,
                                      ev.title,
                              todosRef.current.find(t => String(t.id) === String(ev.id)),
                                    )
                                      .then((ok) => {
                                        if (!ok) {
                                          showToast("Saved locally — Google Calendar status update failed.", "error");
                                        }
                                      })
                                      .catch(console.error);
                                  }
                                }}
                                className={`w-3.5 h-3.5 mt-[1px] rounded-sm border flex-shrink-0 flex items-center justify-center cursor-pointer transition-all ${ev.completed ? "bg-emerald-500 border-emerald-500 text-white" : "border-current opacity-60 hover:opacity-100"}`}
                                title={
                                  ev.completed
                                    ? "Mark incomplete"
                                    : "Mark complete"
                                }
                              >
                                {ev.completed && (
                                  <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                                )}
                              </button>
                              <p
                                className={`text-xs sm:text-[13px] md:text-sm font-bold leading-snug break-words pointer-events-none ${ev.completed ? "line-through opacity-60" : ""}`}
                              >
                                {ev.title}
                              </p>
                            </div>
                          </div>

                          {/* Time and Duration/XP */}
                          <div className="flex flex-col gap-0.5 opacity-90 pt-1 border-t border-black/10 dark:border-white/10 flex-shrink-0">
                            <p
                              data-time-display="true"
                              className="text-[9px] font-medium flex items-center gap-1 truncate font-mono"
                            >
                              {safeFormat(displayStart, "h:mm a")}{" "}
                              <ArrowRight className="w-2 h-2 opacity-60" />{" "}
                              {safeFormat(displayEnd, "h:mm a")}
                            </p>
                            <p
                              data-duration-display="true"
                              className="text-[9px] font-medium flex items-center gap-1 truncate font-mono"
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {(() => {
                                const totalMins = Math.round(
                                  displayDuration * 60,
                                );
                                const h = Math.floor(totalMins / 60);
                                const m = totalMins % 60;
                                return `${h > 0 ? `${h}h ` : ""}${m}m`;
                              })()}
                              <span className="font-bold text-yellow-600 dark:text-yellow-400 ml-1">
                                +
                                {Math.round(
                                  displayDuration *
                                    (ev.subject === "Physics"
                                      ? 60
                                      : ev.subject === "Mathematics"
                                        ? 65
                                        : ev.subject === "Chemistry"
                                          ? 50
                                          : ev.subject === "Biology"
                                            ? 50
                                            : 40),
                                )}{" "}
                                XP
                              </span>
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                    <div
                      data-resize-handle="true"
                      className={`absolute bottom-0 left-0 right-0 h-3 cursor-ns-resize flex items-end pb-1 justify-center opacity-0 hover:opacity-100 transition-opacity ${resizingEventId === ev.id ? "opacity-100 bg-black/10 dark:bg-white/10" : "hover:bg-black/10 dark:hover:bg-white/10"} touch-none z-[60]`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.nativeEvent.stopPropagation();
                        e.preventDefault();

                        const target = e.currentTarget;
                        const eventCard =
                          target.parentElement as HTMLDivElement;
                        target.setPointerCapture(e.pointerId);
                        document.body.classList.add("is-dragging");

                        if (eventCard) {
                          eventCard.style.transition = "none";
                          eventCard.style.willChange = "height";
                        }

                        const startY = e.clientY;
                        const originalDurationMins = duration * 60;
                        setResizingEventId(ev.id);

                        const container = document.getElementById(
                          "calendar-scroll-container",
                        );
                        let containerRect = container ? container.getBoundingClientRect() : null;
                        const startScrollY = container
                          ? container.scrollTop
                          : 0;
                        let resizeScrollInterval: any = null;
                        let resizeRafId: number | null = null;
                        let pendingResizeClientY = startY;

                        let lastDurationMins = Math.round(originalDurationMins);

                        const renderResizeFrame = () => {
                          resizeRafId = null;
                          const currentScrollY = container
                            ? container.scrollTop
                            : 0;
                          const scrollDiff = currentScrollY - startScrollY;
                          const deltaY = pendingResizeClientY - startY + scrollDiff;
                          let rawDeltaMins = deltaY / (80 / 60);
                          let newDurationMins =
                            originalDurationMins + rawDeltaMins;

                          if (newDurationMins < 5) newDurationMins = 5; // Minimum 5 minutes
                          newDurationMins = Math.round(newDurationMins); // Exact minute precision

                          const maxDurationMins = (24 - startHour) * 60;
                          if (newDurationMins > maxDurationMins)
                            newDurationMins = maxDurationMins;

                          if (newDurationMins !== lastDurationMins) {
                            lastDurationMins = newDurationMins;

                            // Direct DOM manipulation of the parent element's height for 120 FPS buttery smooth resizing
                            if (eventCard) {
                              eventCard.style.height = `${(newDurationMins / 60) * 80}px`;
                            }

                            // Update time text and duration text inside the card on the fly if present
                            const timeEl = eventCard?.querySelector(
                              '[data-time-display="true"]',
                            );
                            if (timeEl) {
                              const tempEnd = new Date(
                                ev.start.getTime() + newDurationMins * 60000,
                              );
                              timeEl.textContent = `${format(ev.start, "h:mm a")} → ${format(tempEnd, "h:mm a")}`;
                            }
                            const durationEl = eventCard?.querySelector(
                              '[data-duration-display="true"]',
                            );
                            if (durationEl) {
                              const h = Math.floor(newDurationMins / 60);
                              const m = Math.round(newDurationMins % 60);
                              const xp = Math.round(
                                (newDurationMins / 60) *
                                  (ev.subject === "Physics"
                                    ? 60
                                    : ev.subject === "Mathematics"
                                      ? 65
                                      : ev.subject === "Chemistry"
                                        ? 50
                                        : ev.subject === "Biology"
                                          ? 50
                                          : 40),
                              );
                              durationEl.textContent = `${h > 0 ? `${h}h ` : ""}${m}m · +${xp} XP`;
                            }
                          }
                        };

                        const scheduleResize = (clientY: number) => {
                          pendingResizeClientY = clientY;
                          if (!resizeRafId) {
                            resizeRafId = requestAnimationFrame(renderResizeFrame);
                          }
                        };

                        const handlePointerMove = (
                          moveEvent: PointerEvent | React.PointerEvent,
                        ) => {
                          moveEvent.preventDefault();
                          scheduleResize(moveEvent.clientY);

                          if (container && containerRect) {
                            const bottomEdge = containerRect.bottom - 60;
                            if (moveEvent.clientY > bottomEdge) {
                              if (!resizeScrollInterval) {
                                resizeScrollInterval = setInterval(() => {
                                  if (
                                    container.scrollTop <
                                    container.scrollHeight -
                                      container.clientHeight
                                  ) {
                                    container.scrollTop += 14;
                                    scheduleResize(moveEvent.clientY);
                                  }
                                }, 20);
                              }
                            } else {
                              if (resizeScrollInterval) {
                                clearInterval(resizeScrollInterval);
                                resizeScrollInterval = null;
                              }
                            }
                          }
                        };

                        const handlePointerUp = (
                          upEvent: PointerEvent | React.PointerEvent,
                        ) => {
                          if (resizeRafId) {
                            cancelAnimationFrame(resizeRafId);
                            resizeRafId = null;
                          }
                          if (resizeScrollInterval) {
                            clearInterval(resizeScrollInterval);
                            resizeScrollInterval = null;
                          }
                          if (eventCard) {
                            eventCard.style.transition = "";
                            eventCard.style.willChange = "";
                          }
                          setResizingEventId(null);
                          setUnsyncedChanges(true);
                          document.body.classList.remove("is-dragging");
                          try {
                            if (target && target.hasPointerCapture && target.hasPointerCapture(e.pointerId)) {
                              target.releasePointerCapture(e.pointerId);
                            }
                          } catch (err) {
                            // ignore pointer capture release error
                          }
                          window.removeEventListener(
                            "pointermove",
                            handlePointerMove as EventListener,
                          );
                          window.removeEventListener(
                            "pointerup",
                            handlePointerUp as EventListener,
                          );
                          window.removeEventListener(
                            "pointercancel",
                            handlePointerUp as EventListener,
                          );

                          // Keep final height intact for seamless React update
                          if (eventCard) {
                            eventCard.style.height = `${Math.max(28, (lastDurationMins / 60) * 80 - 2)}px`;
                          }

                          const finalEnd = new Date(
                            ev.start.getTime() + lastDurationMins * 60000,
                          );

                          const resizedAt = Date.now();
                          setCalendarTodos((prev) =>
                            prev.map((t) =>
                              t.id === ev.id
                                ? {
                                    ...t,
                                    endTime: formatLocalISO(finalEnd),
                                    durationMinutes: lastDurationMins,
                                    updatedAt: resizedAt,
                                  }
                                : t,
                            ),
                          );
                          setUnsyncedChanges(true);

                          if (
                            ev.calendarEventId &&
                            !ev.calendarEventId.startsWith("local-")
                          ) {
                            updateCalendarEventTime(
                              ev.calendarEventId,
                              ev.start,
                              finalEnd,
                              undefined, undefined, todosRef.current.find(t => String(t.id) === String(ev.id)),
                            )
                              .then((ok) => {
                                if (!ok) {
                                  showToast("Resized locally — Google Calendar sync failed.", "error");
                                }
                              })
                              .catch((err) => {
                                console.error(err);
                                showToast("Resized locally — Google Calendar sync failed.", "error");
                              });
                          } else {
                            const durationMins = Math.round(
                              (finalEnd.getTime() - ev.start.getTime()) / 60000,
                            );
                            if (!inFlightTaskIdsRef.current.has(ev.id)) {
                              inFlightTaskIdsRef.current.add(ev.id);
                              createCalendarEvent(
                                ev.title,
                                durationMins,
                                (ev as any).type || "Lecture",
                                false,
                                todosRef.current,
                                ev.start,
                                finalEnd,
                                ev.id, todosRef.current.find(t => String(t.id) === String(ev.id))?.backlogPlanId,
                              )
                                .then((res) => {
                                  if (
                                    res &&
                                    res.id &&
                                    !res.id.startsWith("local-")
                                  ) {
                                    const attachedAt = Date.now();
                                    setCalendarTodos((prev) =>
                                      prev.map((t) =>
                                        t.id === ev.id
                                          ? { ...t, calendarEventId: res.id, calendarSynced: true, updatedAt: attachedAt }
                                          : t,
                                      ),
                                    );
                                  }
                                })
                                .catch(console.error)
                                .finally(() => {
                                  inFlightTaskIdsRef.current.delete(ev.id);
                                });
                            }
                          }
                        };

                        window.addEventListener(
                          "pointermove",
                          handlePointerMove as EventListener,
                          { passive: false },
                        );
                        window.addEventListener(
                          "pointerup",
                          handlePointerUp as EventListener,
                        );
                        window.addEventListener(
                          "pointercancel",
                          handlePointerUp as EventListener,
                        );
                      }}
                    >
                      <div
                        className={`w-6 h-1 rounded-full transition-all ${resizingEventId === ev.id ? "bg-black/50 dark:bg-white/70 scale-110 shadow-sm" : "bg-black/20 dark:bg-white/30"}`}
                      />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* Floating Quick Jump Scrubber Bar */}
      <div className="absolute bottom-4 right-6 z-[80] flex items-center gap-1.5 p-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800">
        <button
          onClick={() => {
            const c = document.getElementById("calendar-scroll-container");
            if (c) {
              const now = new Date();
              c.scrollTo({ top: Math.max(0, (now.getHours() - 1) * 80), behavior: "smooth" });
            }
          }}
          className="px-2.5 py-1 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1 transition-all shadow-sm"
          title="Scroll to current time"
        >
          <Clock className="w-3 h-3" />
          Now
        </button>
        <button
          onClick={() => {
            const c = document.getElementById("calendar-scroll-container");
            if (c) c.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="px-2 py-1 text-[11px] font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-all"
        >
          12 AM
        </button>
        <button
          onClick={() => {
            const c = document.getElementById("calendar-scroll-container");
            if (c) c.scrollTo({ top: 9 * 80, behavior: "smooth" });
          }}
          className="px-2 py-1 text-[11px] font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-all"
        >
          9 AM
        </button>
        <button
          onClick={() => {
            const c = document.getElementById("calendar-scroll-container");
            if (c) c.scrollTo({ top: 14 * 80, behavior: "smooth" });
          }}
          className="px-2 py-1 text-[11px] font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-all"
        >
          2 PM
        </button>
        <button
          onClick={() => {
            const c = document.getElementById("calendar-scroll-container");
            if (c) c.scrollTo({ top: 19 * 80, behavior: "smooth" });
          }}
          className="px-2 py-1 text-[11px] font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-all"
        >
          7 PM
        </button>
      </div>
    </div>
  );

  const renderMonthGrid = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfMonth(monthEnd);

    const daysArr = [];
    let d = startDate;
    while (d <= endDate || daysArr.length % 7 !== 0) {
      daysArr.push(d);
      d = addDays(d, 1);
    }

    return (
      <div className="flex-1 flex flex-col bg-slate-50 dark:bg-[#121212] overflow-auto">
        <div className="min-w-[560px] flex-1 flex flex-col">
        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-white/5 bg-white dark:bg-[#1a1a1a] sticky top-0 z-10">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <div
              key={day}
              className="py-2 text-center text-xs font-bold text-slate-500 uppercase tracking-wider"
            >
              {day}
            </div>
          ))}
        </div>
        <div className="flex-1 grid grid-cols-7 auto-rows-fr">
          {daysArr.map((d) => {
            const isCurrentMonth = d.getMonth() === currentDate.getMonth();
            const dayEvents = scheduledEvents.filter((ev) =>
              isSameDay(ev.start, d),
            );
            return (
              <div
                key={d.getTime()}
                className={`border-r border-b border-slate-200 dark:border-white/5 p-2 min-h-[100px] ${!isCurrentMonth ? "bg-slate-100 dark:bg-white/5 opacity-50" : "bg-white dark:bg-[#1a1a1a]"}`}
              >
                <div
                  className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full mb-1 ${isSameDay(d, new Date()) ? "bg-indigo-600 text-white shadow-md" : "text-slate-700 dark:text-slate-300"}`}
                >
                  {d.getDate()}
                </div>
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map((ev) => (
                    <div
                      key={ev.id}
                      className={`text-[10px] sm:text-xs font-semibold px-1.5 py-0.5 rounded break-words leading-tight ${COLORS[ev.subject] || COLORS["Default"]}`}
                    >
                      {ev.title}
                    </div>
                  ))}
                  {dayEvents.length > 3 && (
                    <div className="text-[10px] text-slate-500 font-medium px-1">
                      +{dayEvents.length - 3} more
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </div>
    );
  };

  const renderSidebarContents = (prefix: string) => (
    <>
      {/* Mini Calendar */}
      <div className="bg-[#18181A] rounded-2xl p-4 border border-white/5 shadow-sm">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-bold text-sm text-white">
            {safeFormat(currentDate, "MMMM yyyy")}
          </h3>
          <div className="flex gap-1">
            <button
              onClick={() => setCurrentDate(addMonths(currentDate, -1))}
              className="p-1 hover:bg-white/10 rounded-lg transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-slate-400" />
            </button>
            <button
              onClick={() => setCurrentDate(addMonths(currentDate, 1))}
              className="p-1 hover:bg-white/10 rounded-lg transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, idx) => (
            <div
              key={`${prefix}-${d}-${idx}`}
              className="text-slate-500 font-medium py-1"
            >
              {d}
            </div>
          ))}
          {Array.from({ length: getDay(startOfMonth(currentDate)) }).map(
            (_, i) => (
              <div key={`${prefix}-empty-${i}`} />
            ),
          )}
          {Array.from({
            length: new Date(
              currentDate.getFullYear(),
              currentDate.getMonth() + 1,
              0,
            ).getDate(),
          }).map((_, i) => {
            const dayDate = new Date(
              currentDate.getFullYear(),
              currentDate.getMonth(),
              i + 1,
            );
            const isToday = isSameDay(dayDate, new Date());
            const isSel = isSameDay(dayDate, currentDate);
            return (
              <button
                key={`${prefix}-day-${i}`}
                onClick={() => setCurrentDate(dayDate)}
                className={`w-7 h-7 mx-auto rounded-full flex items-center justify-center transition-all ${isSel ? "bg-indigo-600 text-white font-bold shadow-md shadow-indigo-500/20" : isToday ? "text-indigo-400 font-bold bg-indigo-500/10" : "text-slate-300 hover:bg-white/10"}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Today's Progress */}
      <div className="bg-[#18181A] rounded-2xl p-4 border border-white/5 shadow-sm">
        <h3 className="font-bold text-sm mb-4 text-white">Today's Progress</h3>
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 flex items-center justify-center flex-shrink-0">
            <svg className="w-full h-full transform -rotate-90">
              <circle
                cx="28"
                cy="28"
                r="24"
                className="stroke-slate-800"
                strokeWidth="4"
                fill="none"
              />
              <circle
                cx="28"
                cy="28"
                r="24"
                className="stroke-indigo-500 transition-all duration-1000"
                strokeWidth="4"
                fill="none"
                strokeDasharray="150"
                strokeDashoffset={
                  150 -
                  150 *
                    Math.min(xpGainedToday / Math.max(dailyXpRequired, 1), 1)
                }
              />
            </svg>
            <span className="absolute text-xs font-bold text-white">
              {Math.min(
                Math.round(
                  (xpGainedToday / Math.max(dailyXpRequired, 1)) * 100,
                ),
                100,
              )}
              %
            </span>
          </div>
          <div className="min-w-0">
            <p className="font-bold text-sm text-white truncate">
              {Math.round(hoursStudiedToday * 10) / 10}h studied
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              {xpGainedToday} / {dailyXpRequired} XP
            </p>
          </div>
        </div>
      </div>

      {/* Calendars */}
      <div className="bg-[#18181A] rounded-2xl p-4 border border-white/5 shadow-sm">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-bold text-sm text-white">Calendars</h3>
        </div>
        <div className="space-y-2">
          {[
            { name: "General", color: "bg-indigo-500" },
            { name: "Physics", color: "bg-blue-500" },
            { name: "Chemistry", color: "bg-emerald-500" },
            { name: "Mathematics", color: "bg-amber-500" },
            { name: "Personal", color: "bg-rose-500" },
          ].map((cal) => (
            <div
              key={`${prefix}-${cal.name}`}
              onClick={() => {
                if (
                  ["Physics", "Chemistry", "Mathematics"].includes(cal.name)
                ) {
                  setSelectedSubject(cal.name);
                }
              }}
              className={`flex items-center justify-between p-2 rounded-xl transition-all cursor-pointer ${
                selectedSubject === cal.name &&
                ["Physics", "Chemistry", "Mathematics"].includes(cal.name)
                  ? "bg-indigo-600/10 border border-indigo-500/30"
                  : "border border-transparent hover:bg-white/[0.04]"
              }`}
            >
              <label
                className="flex items-center gap-3 cursor-pointer flex-1"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className={`w-4 h-4 rounded shadow-sm border border-white/10 flex items-center justify-center transition-colors ${activeCalendars.includes(cal.name) ? cal.color : "bg-transparent"}`}
                >
                  {activeCalendars.includes(cal.name) && (
                    <CheckCircle2 className="w-3 h-3 text-white" />
                  )}
                </div>
                <span className="text-sm text-slate-300 group-hover:text-white transition-colors">
                  {cal.name}
                </span>
                <input
                  type="checkbox"
                  className="hidden"
                  checked={activeCalendars.includes(cal.name)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setActiveCalendars([...activeCalendars, cal.name]);
                    } else {
                      setActiveCalendars(
                        activeCalendars.filter((c) => c !== cal.name),
                      );
                    }
                  }}
                />
              </label>
              {["Physics", "Chemistry", "Mathematics"].includes(cal.name) && (
                <span
                  className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                    selectedSubject === cal.name
                      ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                      : "text-slate-500 hover:text-slate-400 bg-white/[0.02]"
                  }`}
                >
                  {selectedSubject === cal.name ? "Active" : "Select"}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Upcoming */}
      <div className="bg-[#18181A] rounded-2xl p-4 border border-white/5 shadow-sm">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-bold text-sm text-white">Upcoming</h3>
        </div>
        <div className="space-y-3">
          {todos
            .filter((t) => {
              if (t.isDeleted || t.completed) return false;
              const st = safeParseDate(t.startTime);
              const en = safeParseDate(t.endTime);
              return Boolean(st && en && en > new Date());
            })
            .sort(
              (a, b) =>
                (safeParseDate(a.startTime)?.getTime() || 0) -
                (safeParseDate(b.startTime)?.getTime() || 0),
            )
            .slice(0, 3)
            .map((t) => {
              const st = safeParseDate(t.startTime)!;
              const colorMap: Record<string, string> = {
                Physics: "bg-blue-500",
                Chemistry: "bg-emerald-500",
                Mathematics: "bg-amber-500",
                Personal: "bg-rose-500",
              };
              const color = colorMap[t.subject || ""] || "bg-indigo-500";
              let timeStr = safeFormat(st, "h:mm a");
              let dateStr = isSameDay(st, new Date())
                ? "Today"
                : isSameDay(st, addDays(new Date(), 1))
                  ? "Tomorrow"
                  : safeFormat(st, "MMM d");

              return (
                <div
                  key={`${prefix}-upcoming-${t.id}`}
                  className="flex items-center gap-3"
                >
                  <div className={`w-1 h-8 rounded-full ${color}`}></div>
                  <div className="flex-1 overflow-hidden">
                    <p className="text-xs font-bold text-slate-200 line-clamp-1">
                      {t.text}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {dateStr}, {timeStr}
                    </p>
                  </div>
                </div>
              );
            })}
          {todos.filter((t) => {
            if (t.isDeleted || t.completed) return false;
            const st = safeParseDate(t.startTime);
            const en = safeParseDate(t.endTime);
            return Boolean(st && en && en > new Date());
          }).length === 0 && (
            <p className="text-xs text-slate-500 italic">No upcoming tasks.</p>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div
      data-no-swipe="true"
      className={
        onClose
          ? "fixed inset-0 z-[9999] w-screen h-screen min-h-[100dvh] bg-white dark:bg-[#121212] flex overflow-hidden study-calendar-container no-swipe"
          : "w-full h-full overflow-hidden study-calendar-container no-swipe"
      }
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="w-full h-full dark:bg-[#121212] bg-[#f8f9fa] flex flex-col md:flex-row overflow-hidden relative text-slate-800 dark:text-slate-200 font-sans rounded-none border-0"
      >

        {/* Create Task Modal */}
        <AnimatePresence>
          {showTaskModal && dragSelection && !dragSelection.isDragging && (
            <div className="absolute inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
              <div className="flex flex-col lg:flex-row items-center lg:items-start justify-center gap-6 max-w-5xl w-full my-auto overflow-y-auto lg:overflow-visible max-h-[95vh] custom-scrollbar">
                {/* Floating Card 1: Task Creation Card (identical to previous versions) */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 20 }}
                  className="bg-white dark:bg-[#1A1A1A] w-full max-w-lg rounded-2xl md:rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 relative flex flex-col max-h-[90vh] md:max-h-[85vh] justify-between"
                >
                  <button
                    onClick={() => setShowTaskModal(false)}
                    className="absolute right-4 top-4 p-2 bg-slate-100 dark:bg-white/5 rounded-full hover:bg-slate-200 dark:hover:bg-white/10 transition-colors z-10"
                  >
                    <X className="w-5 h-5 text-slate-500" />
                  </button>

                  <div className="mb-6 flex-shrink-0">
                    <h3 className="text-xl font-bold mb-1 flex items-center gap-2">
                      <CalendarIcon className="w-5 h-5 text-indigo-500" />
                      New Study Session
                    </h3>
                    <p className="text-sm text-slate-500 mb-4">
                      {safeFormat(dragSelection.day, "MMMM d, yyyy")}
                    </p>
                    <div className="flex gap-4 items-center">
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                          Start Time
                        </label>
                        <input
                          type="time"
                          value={modalStartTime || ""}
                          onChange={(e) => setModalStartTime(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                        />
                      </div>
                      <div className="text-slate-400 mt-5">to</div>
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                          End Time
                        </label>
                        <input
                          type="time"
                          value={modalEndTime || ""}
                          onChange={(e) => setModalEndTime(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5 overflow-y-auto pr-2 scrollbar-hide flex-1 min-h-0">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                        Priority
                      </label>
                      <div className="flex gap-2">
                        {(["Low", "Medium", "High"] as const).map((p) => (
                          <button
                            key={p}
                            onClick={() => setTaskPriority(p)}
                            className={`flex-1 text-xs py-2 rounded-lg font-bold transition-all border ${
                              taskPriority === p
                                ? p === "High"
                                  ? "bg-rose-500/10 text-rose-600 border-rose-500/50"
                                  : p === "Medium"
                                    ? "bg-amber-500/10 text-amber-600 border-amber-500/50"
                                    : "bg-emerald-500/10 text-emerald-600 border-emerald-500/50"
                                : "bg-transparent text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-white/5"
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                        Subject
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          "Physics",
                          "Chemistry",
                          "Mathematics",
                          "General",
                          "Personal",
                        ].map((s) => (
                          <button
                            key={s}
                            onClick={() => {
                              setTaskSubject(s);
                              setTaskChapter("");
                            }}
                            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border ${taskSubject === s ? "bg-indigo-600 text-white border-indigo-500" : "bg-transparent border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5"}`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>

                    <AnimatePresence mode="wait">
                      {currentSubjectChapters.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="lg:hidden"
                        >
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                            Chapter (Optional)
                          </label>
                          <div className="max-h-40 overflow-y-auto custom-scrollbar border dark:border-slate-700 border-slate-200 rounded-xl p-2 bg-slate-50 dark:bg-black/40 grid grid-cols-1 gap-1">
                            <button
                              onClick={() => {
                                setTaskChapter("");
                                setHasEditedLecture(false);
                              }}
                              className={`text-left px-3 py-2 rounded-lg text-sm transition-all ${!taskChapter ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-400 font-bold" : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/5"}`}
                            >
                              No Chapter
                            </button>
                            {currentSubjectChapters.map((ch) => (
                              <button
                                key={ch.name}
                                onClick={() => {
                                  setTaskChapter(ch.name);
                                  setHasEditedLecture(false);
                                }}
                                className={`text-left px-3 py-2 rounded-lg text-sm transition-all truncate ${taskChapter === ch.name ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-400 font-bold" : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/5"}`}
                              >
                                {ch.name}
                              </button>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                        Task Type
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          "Lecture",
                          "Notes",
                          "Practice",
                          "DPP",
                          "Revision",
                          "PYQs",
                          "Custom",
                        ].map((t) => (
                          <button
                            key={t}
                            onClick={() => setTaskType(t)}
                            className={`px-3 py-2 rounded-lg text-sm font-medium transition-all border ${taskType === t ? "bg-cyan-600/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/50" : "bg-transparent border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5"}`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    {taskType === "Lecture" && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                      >
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                          Lecture Number (Optional)
                        </label>
                        <input
                          type="number"
                          placeholder="e.g. 4"
                          value={
                            (hasEditedLecture
                              ? lectureNumberInput
                              : predictNextLecture(
                                  taskSubject || "",
                                  taskChapter || "",
                                  todos,
                                  history,
                                  syllabus,
                                )) || ""
                          }
                          onChange={(e) => {
                            setLectureNumberInput(e.target.value);
                            setHasEditedLecture(true);
                          }}
                          className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                        />
                      </motion.div>
                    )}
                    {taskType === "Custom" && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                      >
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                          Custom Task Name
                        </label>
                        <input
                          type="text"
                          autoFocus
                          value={taskName || ""}
                          onChange={(e) => setTaskName(e.target.value)}
                          placeholder="Enter task name..."
                          className="w-full bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                        />
                      </motion.div>
                    )}
                  </div>

                  <div className="pt-4 flex gap-3 flex-shrink-0 border-t border-slate-100 dark:border-white/5 mt-4">
                    <button
                      onClick={() => setShowTaskModal(false)}
                      className="flex-1 py-3 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl text-sm font-bold transition-colors text-slate-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={async () => {
                        let finalName = "";
                        if (taskType === "Custom") {
                          if (!(taskName || "").trim()) {
                            showToast(
                              "Please enter a custom task name",
                              "error",
                            );
                            return;
                          }
                          finalName = (taskName || "").trim();
                        } else {
                          let baseName = taskType;
                          if (taskType === "Lecture") {
                            const lecNum = hasEditedLecture
                              ? lectureNumberInput
                              : predictNextLecture(
                                  taskSubject || "",
                                  taskChapter || "",
                                  todos,
                                  history,
                                  syllabus,
                                );
                            if (lecNum) baseName = `Lecture ${lecNum}`;
                          }
                          finalName = `${baseName}${taskChapter ? ` - ${taskChapter}` : ""}`;
                        }

                        const start = new Date(dragSelection.day);
                        if (modalStartTime) {
                          const [sh, sm] = modalStartTime
                            .split(":")
                            .map(Number);
                          start.setHours(sh, sm, 0, 0);
                        } else {
                          const startMinsTotal = Math.round(
                            dragSelection.startHour * 60,
                          );
                          let sh = Math.floor(startMinsTotal / 60);
                          let sm = startMinsTotal % 60;
                          if (sh >= 24) {
                            sh = 23;
                            sm = 59;
                          }
                          start.setHours(sh, sm, 0, 0);
                        }

                        const end = new Date(dragSelection.day);
                        if (modalEndTime) {
                          const [eh, em] = modalEndTime.split(":").map(Number);
                          end.setHours(eh, em, 0, 0);
                        } else {
                          const endMinsTotal = Math.round(
                            dragSelection.endHour * 60,
                          );
                          let eh = Math.floor(endMinsTotal / 60);
                          let em = endMinsTotal % 60;
                          if (eh >= 24) {
                            eh = 23;
                            em = 59;
                          }
                          end.setHours(eh, em, 0, 0);
                        }
                        if (end < start) {
                          end.setDate(end.getDate() + 1);
                        }

                        const durationMins = Math.max(
                          5,
                          Math.round((end.getTime() - start.getTime()) / 60000),
                        );
                        let baseXpPerHour = 120; // 120 XP per hour by default
                        if (
                          taskSubject === "Mathematics" ||
                          (taskSubject &&
                            taskSubject.toLowerCase().includes("math"))
                        ) {
                          baseXpPerHour = 150; // 150 XP per hour for Mathematics
                        }
                        let reward = Math.max(
                          10,
                          Math.round((durationMins / 60) * baseXpPerHour),
                        );

                        // Priority multiplier
                        if (taskPriority === "High")
                          reward = Math.round(reward * 1.5);
                        else if (taskPriority === "Low")
                          reward = Math.round(reward * 0.8);

                        let lecNumParsed: number | undefined = undefined;
                        if (taskType === "Lecture") {
                          const lecNumStr = hasEditedLecture
                            ? lectureNumberInput
                            : predictNextLecture(
                                taskSubject || "",
                                taskChapter || "",
                                todos,
                                history,
                                syllabus,
                              );
                          if (lecNumStr) lecNumParsed = parseInt(lecNumStr);
                        }

                        const createdAtMs = Date.now();
                        const newTask = {
                          id: generateUniqueTaskId("cal"),
                          text: finalName,
                          completed: false,
                          xpReward: reward,
                          type: taskType,
                          subject:
                            taskSubject === "General" ? undefined : taskSubject,
                          chapter: taskChapter || undefined,
                          lectureNumber: lecNumParsed,
                          startTime: formatLocalISO(start),
                          endTime: formatLocalISO(end),
                          dateScheduled: getLocalDateString(start),
                          priority: taskPriority,
                          durationMinutes: durationMins,
                          updatedAt: createdAtMs,
                        };

                        const isDuplicateTask = todosRef.current.some(
                          (t) =>
                            !t.isDeleted &&
                            (t.id === newTask.id ||
                              (t.text === newTask.text &&
                                t.type === newTask.type &&
                                t.subject === newTask.subject &&
                                t.chapter === newTask.chapter &&
                                !t.completed)),
                        );
                        setCalendarTodos((prev) => {
                          const isDuplicate = prev.some(
                            (t) =>
                              !t.isDeleted &&
                              (t.id === newTask.id ||
                                (t.text === newTask.text &&
                                  t.type === newTask.type &&
                                  t.subject === newTask.subject &&
                                  t.chapter === newTask.chapter &&
                                  !t.completed)),
                          );
                          return isDuplicate ? prev : [...prev, newTask];
                        });
                        setShowTaskModal(false);
                        setDragSelection(null);
                        setTaskName("");

                        if (!isDuplicateTask) {
                          setUnsyncedChanges(true);
                          showToast("Session created — syncing...", "info", 2500);
                          void syncSingleCalendarTaskInstant(newTask);
                        } else {
                          showToast("Session already exists.", "info");
                        }
                      }}
                      className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition-all"
                    >
                      Create Session
                    </button>
                  </div>
                </motion.div>

                {/* Floating Card 2: Dedicated Chapters Card (showing next to it when Physics/Chemistry/Maths is selected) */}
                {["Physics", "Chemistry", "Mathematics"].includes(
                  taskSubject || "",
                ) && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, x: 20 }}
                    animate={{ opacity: 1, scale: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.95, x: 20 }}
                    className="hidden lg:flex bg-white dark:bg-[#1A1A1A] w-full max-w-sm rounded-2xl md:rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 relative flex-col max-h-[90vh] md:max-h-[85vh] justify-between"
                  >
                    <div>
                      <div className="flex justify-between items-center mb-2">
                        <h4 className="font-bold text-md text-slate-800 dark:text-white flex items-center gap-1.5">
                          <Zap className="w-5 h-5 text-amber-500 animate-pulse" />
                          Chapters: {taskSubject}
                        </h4>
                        <span className="text-xs font-mono font-bold text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded">
                          Track & Select
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mb-4">
                        Chapters shifted with active study chapter at the top.
                        Selecting a chapter updates the session on the left.
                      </p>
                    </div>

                    <div className="space-y-2 flex-1 overflow-y-auto pr-1 scrollbar-hide min-h-0">
                      {/* No Chapter option */}
                      <button
                        onClick={() => {
                          setTaskChapter("");
                          setHasEditedLecture(false);
                        }}
                        className={`w-full text-left p-3 rounded-xl border text-xs font-bold transition-all ${
                          !taskChapter
                            ? "bg-indigo-600/10 border-indigo-500 text-indigo-600 dark:text-indigo-400 font-bold"
                            : "bg-transparent border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5"
                        }`}
                      >
                        No Chapter (General Session)
                      </button>

                      {(() => {
                        const currentChName = getCurrentChapterForSubject(
                          taskSubject || "",
                        );
                        const chapters =
                          syllabus[
                            (taskSubject || "") as keyof typeof syllabus
                          ] || [];
                        const shiftedChapters = [...chapters];
                        if (currentChName) {
                          const idx = shiftedChapters.findIndex(
                            (c) => c.name === currentChName,
                          );
                          if (idx !== -1) {
                            const [found] = shiftedChapters.splice(idx, 1);
                            shiftedChapters.unshift(found);
                          }
                        }

                        return shiftedChapters.map((ch) => {
                          const isCurrent = ch.name === currentChName;
                          const isSelected = taskChapter === ch.name;
                          const statusColor =
                            ch.status === "green"
                              ? "bg-emerald-500"
                              : ch.status === "yellow"
                                ? "bg-amber-500"
                                : ch.status === "red"
                                  ? "bg-rose-500"
                                  : "bg-slate-400";

                          return (
                            <button
                              key={ch.name}
                              onClick={() => {
                                setTaskChapter(ch.name);
                                setHasEditedLecture(false);
                              }}
                              className={`w-full text-left relative p-3 rounded-xl border transition-all duration-300 flex flex-col ${
                                isSelected
                                  ? "bg-indigo-600/15 dark:bg-indigo-600/20 border-indigo-500 shadow-md shadow-indigo-500/5"
                                  : "bg-white/[0.02] dark:bg-black/10 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:bg-white/5 hover:bg-white/[0.04]"
                              }`}
                            >
                              {isCurrent && (
                                <div className="absolute top-2 right-2 px-1.5 py-0.5 bg-indigo-600 text-[8px] font-bold uppercase tracking-wider rounded text-white shadow-sm">
                                  📍 CURRENTLY ON
                                </div>
                              )}

                              <div className="flex items-start justify-between gap-2 w-full">
                                <div className="flex-1 min-w-0 text-left">
                                  <p
                                    className={`text-xs font-bold truncate pr-16 ${isSelected ? "text-indigo-600 dark:text-indigo-400 font-bold" : "text-slate-700 dark:text-slate-200"}`}
                                  >
                                    {ch.name}
                                  </p>
                                  <div className="flex items-center gap-1.5 mt-1">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${statusColor}`}
                                    />
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                      {ch.status === "green"
                                        ? "Completed"
                                        : ch.status === "yellow"
                                          ? "Moderate"
                                          : ch.status === "red"
                                            ? "Weak"
                                            : "Not Started"}
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      • Tier {ch.tier}
                                    </span>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 block">
                                    {ch.accuracy}% Acc
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        });
                      })()}
                    </div>
                  </motion.div>
                )}
              </div>
            </div>
          )}
        </AnimatePresence>

        {/* Mobile Sidebar (Slide-over drawer) */}
        <AnimatePresence>
          {showMobileSidebar && (
            <div className="fixed inset-0 z-[120] flex md:hidden">
              {/* Overlay */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowMobileSidebar(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-md"
              />
              {/* Drawer Content */}
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 220 }}
                className="relative flex flex-col w-80 max-w-xs h-full dark:bg-[#080d16] bg-white border-r border-slate-200 dark:border-slate-800/60 p-6 overflow-y-auto shadow-2xl z-10 scrollbar-hide space-y-6"
              >
                <div className="flex justify-between items-center mb-6">
                  <h1 className="text-xl font-bold flex items-center gap-2 tracking-tight text-indigo-600 dark:text-indigo-400">
                    <CalendarIcon className="w-5 h-5" />
                    Schedule
                  </h1>
                  <button
                    onClick={() => setShowMobileSidebar(false)}
                    className="p-1.5 dark:bg-white/5 bg-slate-100 hover:bg-slate-200 dark:hover:bg-white/10 rounded-full transition-colors"
                  >
                    <X className="w-5 h-5 text-slate-500 dark:text-slate-400 hover:dark:text-white" />
                  </button>
                </div>

                {renderSidebarContents("mobile")}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Desktop Sidebar (Collapsible) */}
        <AnimatePresence initial={false}>
          {showDesktopSidebar && (
            <motion.aside
              key="desktop-calendar-sidebar"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 256, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Schedule Sidebar"
              className="hidden md:flex border-r border-slate-200 dark:border-white/5 flex-col flex-shrink-0 dark:bg-[#070b12] bg-slate-50 order-2 md:order-1 h-full min-h-0 overflow-hidden"
            >
              <div className="w-64 flex flex-col h-full min-h-0">
                <div className="p-6 pb-2 flex items-center justify-between flex-shrink-0">
                  <h1 className="text-xl font-bold flex items-center gap-2 tracking-tight text-indigo-600 dark:text-indigo-400">
                    <CalendarIcon className="w-5 h-5" />
                    Schedule
                  </h1>
                  <button
                    type="button"
                    onClick={toggleDesktopSidebar}
                    aria-label="Close Schedule Sidebar"
                    title="Collapse Sidebar"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
                  >
                    <PanelLeftClose className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 pt-3 flex-1 overflow-y-auto space-y-5 custom-calendar-scrollbar [scrollbar-width:thin] [scrollbar-color:rgba(148,163,184,0.28)_transparent] min-h-0">
                  {renderSidebarContents("desktop")}
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col bg-white dark:bg-[#121212] order-1 md:order-2 h-full min-h-0 min-w-0">
          {/* Header */}
          <div className="min-h-[68px] py-2.5 px-3 md:px-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap lg:flex-nowrap items-center justify-between bg-white dark:bg-[#1A1A1A] gap-2 shrink-0">
            <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowMobileSidebar(true)}
                aria-label="Open Schedule Sidebar"
                aria-expanded={showMobileSidebar}
                className="md:hidden p-2 bg-slate-100 dark:bg-white/5 rounded-lg hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                title="Open Schedule Sidebar"
              >
                <Menu className="w-5 h-5 text-slate-600 dark:text-slate-300" />
              </button>
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                aria-label={showDesktopSidebar ? "Close Schedule Sidebar" : "Open Schedule Sidebar"}
                aria-expanded={showDesktopSidebar}
                className="hidden md:inline-flex items-center justify-center p-2 bg-slate-100 dark:bg-white/5 rounded-lg hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
                title={showDesktopSidebar ? "Hide Sidebar" : "Show Sidebar"}
              >
                {showDesktopSidebar ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
              </button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="hidden sm:block px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                Today
              </button>
              <div className="flex gap-0.5 shrink-0">
                <button
                  onClick={handlePrev}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/5 rounded-full"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNext}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/5 rounded-full"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <h2 className="text-sm md:text-base xl:text-lg font-semibold tracking-tight whitespace-nowrap truncate">
                {view === "Month"
                  ? safeFormat(currentDate, "MMMM yyyy")
                  : view === "Day"
                    ? safeFormat(currentDate, "MMMM d, yyyy")
                    : `${safeFormat(visibleDays[0], "MMM d")} – ${safeFormat(visibleDays[visibleDays.length - 1], "MMM d, yyyy")}`}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 xl:gap-2 shrink-0 flex-wrap lg:flex-nowrap">
              <button
                onClick={() => setShowSpacedMemory(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-purple-600/20 text-purple-700 dark:text-purple-300 border border-purple-500/40 hover:bg-purple-600 hover:text-white transition-all shadow-sm whitespace-nowrap"
                title="Spaced Memory Consolidation Queue"
              >
                <BrainCircuit className="w-3.5 h-3.5 text-purple-500" />
                <span className="hidden xl:inline">Spaced Review</span>
              </button>
              {!isOnline ? (
                <span
                  className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                  title="Offline — changes are saved safely to your local vault and will sync when back online"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  Offline
                </span>
              ) : calendarSyncHealth === "reconnect" ? (
                <button
                  type="button"
                  onClick={handleConnectGoogle}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 transition-colors border border-amber-500/30"
                  title={lastSyncErrorMsg || "Google Calendar session expired — click to reconnect"}
                >
                  <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                  <span>Reconnect Google</span>
                </button>
              ) : calendarSyncHealth === "error" ? (
                <button
                  type="button"
                  onClick={() => handleCalendarSync()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 transition-colors border border-rose-500/30"
                  title={lastSyncErrorMsg || "Calendar sync encountered an error — click to retry"}
                >
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                  <span>Sync Issue</span>
                </button>
              ) : calendarSyncHealth === "syncing" || isSyncing ? (
                <span
                  className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                  title="Syncing your dedicated LevelUp Study calendar"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-ping" />
                  Syncing
                </span>
              ) : Boolean(hasToken || getAccessTokenSync()) && calendarSyncHealth === "synced" ? (
                <span
                  className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                  title="Connected to your dedicated LevelUp Study calendar"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Synced
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectGoogle}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 transition-colors border border-slate-200 dark:border-white/10"
                  title="Connect Google Calendar once to sync your dedicated LevelUp Study timeline"
                >
                  <CalendarIcon className="w-3.5 h-3.5 text-blue-500" />
                  <span>Connect Google</span>
                </button>
              )}
              <button
                onClick={() => handleCalendarSync()}
                disabled={isSyncing}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-md whitespace-nowrap disabled:opacity-50 disabled:animate-none ${
                  unsyncedChanges
                    ? "bg-indigo-600 hover:bg-indigo-700 text-white animate-pulse"
                    : "bg-indigo-500/80 hover:bg-indigo-600 text-white shadow-[0_0_12px_rgba(79,70,229,0.5)]"
                }`}
              >
                {isSyncing ? "Syncing..." : "Apply Timeline"}
              </button>
              <div className="flex bg-slate-100 dark:bg-black/50 p-1 rounded-xl shrink-0">
                {(["Day", "3 Days", "Week", "Month"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${view === v ? "bg-indigo-600 text-white shadow-md" : "text-slate-500 hover:text-slate-800 dark:hover:text-white"}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
              {onClose && (
                <button
                  onClick={onClose}
                  className="p-1.5 md:px-2.5 md:py-1.5 bg-rose-500/10 dark:bg-rose-500/20 hover:bg-rose-600 hover:text-white text-rose-600 dark:text-rose-400 rounded-xl transition-all flex items-center justify-center shrink-0 font-semibold gap-1 text-xs whitespace-nowrap"
                  title="Close Fullscreen Calendar"
                >
                  <X className="w-4 h-4" />
                  <span className="hidden sm:inline">Close</span>
                </button>
              )}
            </div>
          </div>

          {/* Calendar Body */}
          <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={view + "-" + (safeParseDate(currentDate)?.toISOString() || "invalid")}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.2 }}
                className="flex-1 flex flex-col min-h-0"
              >
                {view === "Month" ? renderMonthGrid() : renderTimeline()}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {showSpacedMemory && (
          <div className="fixed inset-0 z-[250] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-4xl max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border border-purple-500/30 rounded-3xl p-6 shadow-2xl relative">
              <button
                onClick={() => setShowSpacedMemory(false)}
                className="absolute top-4 right-4 p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              <SpacedMemoryWidget />
            </div>
          </div>
        )}

        {toastMessage && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[200]">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className={`px-4 py-2 rounded-xl text-sm font-bold shadow-lg ${
                toastType === "success"
                  ? "bg-emerald-600 text-white"
                  : toastType === "error"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-800 text-white"
              }`}
            >
              {toastMessage}
            </motion.div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
