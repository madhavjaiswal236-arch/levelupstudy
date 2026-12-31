import { canApplyRoadmap } from "@/lib/backlog/engine";
import React, { useState, useMemo, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  Square,
  CheckSquare,
  Layers,
  Sparkles,
  Calendar,
  Clock,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  RotateCcw,
  Zap,
  Target,
  ArrowRight,
  TrendingUp,
  Flame,
  Check,
  Edit3,
  Plus,
  Repeat,
  ChevronRight,
  Filter,
  Compass,
  Trash2,
  BrainCircuit,
  Download,
  FileText,
} from 'lucide-react';
import { useAppContext } from '@/context/AppContext';
import { DEFAULT_SUBJECTS } from '@/lib/backlog/defaults';
const BacklogWizard = lazy(() =>
  import('@/components/backlog/BacklogWizard').then((m) => ({ default: m.BacklogWizard }))
);
const BacklogSimulator = lazy(() =>
  import('@/components/backlog/BacklogSimulator').then((m) => ({ default: m.BacklogSimulator }))
);
const BacklogMissedModal = lazy(() =>
  import('@/components/backlog/BacklogMissedModal').then((m) => ({ default: m.BacklogMissedModal }))
);
const ChapterLectureModal = lazy(() =>
  import('@/components/backlog/ChapterLectureModal').then((m) => ({ default: m.ChapterLectureModal }))
);
import { BacklogProgressJourney } from '@/components/backlog/BacklogProgressJourney';
import { SpacedMemoryWidget } from '@/components/coach/SpacedMemoryWidget';
import {
  BacklogPlan,
  BacklogPlanSettings,
  RoadmapTask,
  BacklogChapterInput,
  FeasibilityStatus
} from '@/lib/backlog/types';
import {
  calculateMetrics,
  generateRoadmap,
  generateTodosFromRoadmap,
  addDaysToDate
} from '@/lib/backlog/engine';
import {
  syncScheduleWithRoadmap,
  buildTodosFromRoadmapPreservingProgress,
  mergeSyncedTodosWithLatest,
  prunePendingTasksForRoadmap,
} from '@/lib/backlog/syncRoadmap';
import { getTaskSignature, getTaskSignaturesWithLegacy } from '@/lib/backlog/signature';
import { getLocalDateString, getActiveBacklogPlanKey } from '@/lib/utils';
import {
  createCalendarEvent,
  createCalendarEventDirect,
  rescheduleCalendarEvents,
  fetchGoogleCalendarEvents,
  batchDeleteCalendarEvents,
} from '@/lib/calendar';
import {
  getAccessToken,
  getAccessTokenSync,
  getRefreshToken,
  refreshGoogleToken,
  googleSignIn,
  startGoogleOfflineAuthFlow,
  auth
} from '@/lib/firebase';
import { useEntitlement } from '@/context/EntitlementContext';
import { PASS_PLANS } from '@/lib/billing/entitlement';

export default function BacklogHQ() {
  const { maxRoadmapDays, entitlement, openPassModal } = useEntitlement();
  const effectiveMaxRoadmapDays = Math.max(1, maxRoadmapDays || 30);
  const isTrialCapped = entitlement.plan === 'pass_30d' && effectiveMaxRoadmapDays <= 30;
  const {
    backlogPlan,
    setBacklogPlan,
    todos,
    setTodos,
    pendingTasks,
    setPendingTasks,
    updateTask,
    addXp,
    saveStateToCloudNow,
    playerName,
    exportLocalBackup
  } = useAppContext();

  const todosRef = React.useRef(todos);
  todosRef.current = todos;
  const pendingTasksRef = React.useRef(pendingTasks);
  pendingTasksRef.current = pendingTasks;

  const todayStr = useMemo(() => getLocalDateString(), []);

  const handleExportPdf = async () => {
    if (!backlogPlan) return;
    try {
      const { exportRoadmapToPdf } = await import('@/lib/backlog/exportPdf');
      exportRoadmapToPdf(backlogPlan, playerName || "Student", todos);
    } catch (err) {
      console.error('Failed to export roadmap PDF:', err);
      showSyncStatus('Could not generate PDF. Please try again.', 'error');
    }
  };

  // Navigation / Modal States
  const [showWizard, setShowWizard] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  const [showMissedModal, setShowMissedModal] = useState(false);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncMessageTone, setSyncMessageTone] = useState<'info' | 'success' | 'warning' | 'error'>('info');
  const syncToastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSyncStatus = (
    msg: string,
    tone: 'info' | 'success' | 'warning' | 'error' = 'info',
    durationMs: number = 6500
  ) => {
    if (syncToastTimerRef.current) {
      clearTimeout(syncToastTimerRef.current);
      syncToastTimerRef.current = null;
    }
    setSyncMessageTone(tone);
    setSyncMessage(msg);
    if (durationMs > 0) {
      syncToastTimerRef.current = setTimeout(() => {
        setSyncMessage(null);
        syncToastTimerRef.current = null;
      }, durationMs);
    }
  };

  React.useEffect(() => {
    return () => {
      if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
    };
  }, []);

  const handleApplyAllToCalendar = async () => {
    if (isSyncingCalendar) return;
    setIsSyncingCalendar(true);
    const syncStartedAtMs = Date.now();
    const currentTodayStr = getLocalDateString();
    showSyncStatus("Syncing entire app schedule & calendar strictly to your roadmap...", "info", 0);
    try {
      // Properly hydrate persisted OAuth token (memory / sessionStorage / Capacitor Preferences) before falling back to refresh
      let token = await getAccessToken();
      if (!token) {
        try {
          token = await refreshGoogleToken();
        } catch (e) {}
      }

      // Ensure roadmap is populated if a plan exists with enrolled chapters
      let activePlan = backlogPlan;
      let planWasUpdated = false;
      if (activePlan && (!activePlan.roadmap || activePlan.roadmap.length === 0)) {
        const hasChapters = activePlan.subjects?.some((s) => s.chapters && s.chapters.length > 0);
        if (hasChapters) {
          const rebuiltMetrics = calculateMetrics(activePlan.subjects, activePlan.settings, undefined, effectiveMaxRoadmapDays);
          const rebuiltRoadmap = generateRoadmap({ ...activePlan, metrics: rebuiltMetrics }, undefined, effectiveMaxRoadmapDays);
          activePlan = {
            ...activePlan,
            metrics: rebuiltMetrics,
            roadmap: rebuiltRoadmap,
            updatedAt: new Date().toISOString(),
          };
          if (!canApplyRoadmap(activePlan)) throw new Error("Adjust the study block or workload before syncing.");
          planWasUpdated = true;
        }
      }

      // Authoritative full-app + Google Calendar roadmap sync when a BacklogPlan roadmap exists
      if (activePlan && activePlan.roadmap && activePlan.roadmap.length > 0) {
        const result = await syncScheduleWithRoadmap({
          backlogPlan: activePlan,
          todos: todosRef.current,
          pendingTasks: pendingTasksRef.current,
          hasGoogleAuth: Boolean(token),
          todayStr: currentTodayStr,
        });
        if (result.abortedDueToFetchError) throw new Error(result.fetchError);
        if (planWasUpdated && activePlan) setBacklogPlan(activePlan);
        const mergedTodos = mergeSyncedTodosWithLatest(
          todosRef.current,
          result.finalTodos,
          syncStartedAtMs,
        );
        const mergedTodoIds = new Set(mergedTodos.map((t) => String(t.id)));
        const mergedPending = mergeSyncedTodosWithLatest(
          pendingTasksRef.current,
          result.finalPendingTasks,
          syncStartedAtMs,
        ).filter((pt) => !mergedTodoIds.has(String(pt.id)));
        setTodos(mergedTodos);
        setPendingTasks(mergedPending);

        await saveStateToCloudNow({
          ...(planWasUpdated ? { backlogPlan: activePlan } : {}),
          todos: mergedTodos,
          pendingTasks: mergedPending,
        });

        if (token) {
          if (result.failedGoogleCount > 0) {
            showSyncStatus(
              `Synced ${result.roadmapTaskCount} roadmap tasks across the app (${result.createdGoogleCount} created, ${result.keptGoogleCount} matched on Google Calendar; ${result.failedGoogleCount} rate-limited — click Sync Roadmap again to finish remaining).`,
              "warning",
              8000
            );
          } else {
            showSyncStatus(
              `Synced all ${result.roadmapTaskCount} roadmap tasks across the app & Google Calendar (${result.createdGoogleCount} created, ${result.keptGoogleCount} matched, ${result.deletedGoogleCount} stray calendar events & unrelated work kept)!`,
              "success",
              7000
            );
          }
        } else {
          showSyncStatus(
            `Synced all ${result.roadmapTaskCount} roadmap tasks across the app (unrelated work kept). Connect Google Calendar to also sync online.`,
            "success",
            7000
          );
        }
        return;
      }

      // Fallback when no active roadmap exists: enforce 15-minute breaks on scheduled tasks
      let currentTodos = [...todosRef.current];
      let updated = false;

      const tasksByDate = new Map<string, typeof todos>();
      currentTodos.forEach((t) => {
        if (t.isDeleted || t.completed) return;
        const dateKey = t.dateScheduled || (t.startTime ? t.startTime.split("T")[0] : getLocalDateString());
        if (!tasksByDate.has(dateKey)) {
          tasksByDate.set(dateKey, []);
        }
        tasksByDate.get(dateKey)!.push(t);
      });

      tasksByDate.forEach((dayTasks, dateKey) => {
        let currentStartMins = 9 * 60; // 09:00 AM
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
            updated = true;
            const idx = currentTodos.findIndex((item) => item.id === t.id);
            if (idx !== -1) {
              currentTodos[idx] = {
                ...currentTodos[idx],
                startTime: calcStartISO,
                endTime: calcEndISO,
                durationMinutes: durationMins,
                dateScheduled: dateKey,
                updatedAt: Date.now(),
              };
            }
          }
          currentStartMins = endMinsTotal + 15; // 15-minute break
        });
      });

      let syncedCount = 0;
      let failedCount = 0;
      if (token) {
        const unsynced = currentTodos.filter(t => !t.isDeleted && t.startTime && t.endTime && (!t.calendarEventId || t.calendarEventId.startsWith("local-")));
        const retryQueue: typeof unsynced = [];

        const tryCreateTaskEvent = async (t: (typeof unsynced)[number]): Promise<boolean> => {
          const tStart = new Date(t.startTime!);
          const tEnd = new Date(t.endTime!);
          if (isNaN(tStart.getTime()) || isNaN(tEnd.getTime())) return false;
          const res = await createCalendarEventDirect(
            t.text,
            tStart,
            tEnd,
            t.type || "Lecture",
            Boolean(t.completed),
            t.id, t.backlogPlanId,
          );
          if (res && res.id && !res.id.startsWith("local-")) {
            syncedCount++;
            const idx = currentTodos.findIndex((ct) => ct.id === t.id);
            if (idx !== -1) {
              currentTodos[idx] = {
                ...currentTodos[idx],
                calendarEventId: res.id,
                calendarSynced: true,
                updatedAt: Date.now(),
              };
            }
            return true;
          }
          return false;
        };

        for (const t of unsynced) {
          try {
            const ok = await tryCreateTaskEvent(t);
            if (!ok) retryQueue.push(t);
          } catch (e) {
            console.warn("Failed to create event for task on pass 1", t.id, e);
            retryQueue.push(t);
          }
          await new Promise((resolve) => setTimeout(resolve, 220));
        }

        if (retryQueue.length > 0) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          for (const t of retryQueue) {
            try {
              const ok = await tryCreateTaskEvent(t);
              if (!ok) failedCount++;
            } catch (e) {
              console.warn("Failed to create event for task on retry pass", t.id, e);
              failedCount++;
            }
            await new Promise((resolve) => setTimeout(resolve, 260));
          }
        }
      }

      if (updated || syncedCount > 0) {
        const mergedFallbackTodos = mergeSyncedTodosWithLatest(
          todosRef.current,
          currentTodos,
          syncStartedAtMs,
        );
        setTodos(mergedFallbackTodos);
        await saveStateToCloudNow({ todos: mergedFallbackTodos });
      }

      showSyncStatus(
        failedCount > 0
          ? `Scheduled locally & synced ${syncedCount} to Google Calendar (${failedCount} rate-limited — click Sync Roadmap again to finish).`
          : syncedCount > 0
            ? `All tasks scheduled with 15-minute breaks & ${syncedCount} synced to Google Calendar!`
            : "All tasks scheduled on Calendar with 15-minute breaks!",
        failedCount > 0 ? "warning" : "success",
        6000
      );
    } catch (err: any) {
      console.error("Single click apply all error:", err);
      showSyncStatus(
        err?.message ? `Sync error: ${err.message}` : "Sync encountered an error. Please try again.",
        "error",
        6000
      );
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  // Active view tab: 'journey' | 'today' | 'curriculum' | 'roadmap' | 'spaced'
  const [activeTab, setActiveTab] = useState<'journey' | 'today' | 'curriculum' | 'roadmap' | 'spaced'>('journey');

  // Chapter & Lecture modal states
  const [isChapterModalOpen, setIsChapterModalOpen] = useState(false);
  const [modalSubjectName, setModalSubjectName] = useState('Physics');
  const [modalSubjectColor, setModalSubjectColor] = useState('#06b6d4');
  const [editingChapter, setEditingChapter] = useState<BacklogChapterInput | null>(null);

  // Roadmap filter
  const [activeDayFilter, setActiveDayFilter] = useState<'all' | 'lecture' | 'practice' | 'revision' | 'test'>('all');

  // Curriculum view subject filter & accordion collapse state for mobile
  const [curriculumSubjectFilter, setCurriculumSubjectFilter] = useState<'all' | 'Physics' | 'Chemistry' | 'Mathematics'>('all');
  const [expandedChapterIds, setExpandedChapterIds] = useState<Record<string, boolean>>({});

  const toggleChapterExpand = (id: string) => {
    setExpandedChapterIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handleToggleExpandAllChapters = (expand: boolean) => {
    if (!backlogPlan) return;
    const nextState: Record<string, boolean> = {};
    backlogPlan.subjects.forEach(s => {
      s.chapters.forEach(c => {
        nextState[c.id] = expand;
      });
    });
    setExpandedChapterIds(nextState);
  };

  const [customTargetDate, setCustomTargetDate] = useState<string>(() => {
    return addDaysToDate(todayStr, 75);
  });

  const handleQuickCreatePlan = (preset: '60day' | '90day' | 'custom', customDeadlineDate?: string) => {
    let days = 60;
    let deadline = '';
    let targetDailyMinutes = 240;
    let buffer = 3;

    if (preset === 'custom') {
      deadline = customDeadlineDate || customTargetDate;
      const todayTime = new Date(todayStr).getTime();
      const targetTime = deadline ? new Date(deadline).getTime() : NaN;
      days = Number.isFinite(targetTime)
        ? Math.max(14, Math.round((targetTime - todayTime) / (1000 * 3600 * 24)))
        : 75;
      if (!Number.isFinite(targetTime)) {
        deadline = addDaysToDate(todayStr, days);
      }
      buffer = Math.min(10, Math.max(2, Math.round(days * 0.06)));
      targetDailyMinutes = Math.min(360, Math.max(120, Math.round((280 * 60) / days)));
    } else if (preset === '90day') {
      days = 90;
      targetDailyMinutes = 210;
      buffer = 5;
      deadline = addDaysToDate(todayStr, days);
    } else {
      days = 60;
      targetDailyMinutes = 240;
      buffer = 3;
      deadline = addDaysToDate(todayStr, days);
    }

    const targetDailyLectures = 2;

    const newSettings: BacklogPlanSettings = {
      startDate: todayStr,
      deadlineDate: deadline,
      capacityMode: 'hours',
      targetDailyMinutes,
      targetDailyLectures,
      revisionEnabled: true,
      revisionAfterEveryNLectures: 6,
      revisionDurationMinutes: 60,
      testEnabled: true,
      testAfterChapterCompletion: true,
      testDurationMinutes: 90,
      bufferDays: buffer,
      studyBlockStart: "06:00",
      studyBlockEnd: "22:00"
    };

    const newSubjects = DEFAULT_SUBJECTS;
    const metrics = calculateMetrics(newSubjects, newSettings, undefined, effectiveMaxRoadmapDays);
    const newPlan: BacklogPlan = {
      id: `plan_${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      subjects: newSubjects,
      settings: newSettings,
      metrics
    };

    const roadmap = generateRoadmap(newPlan, undefined, effectiveMaxRoadmapDays);
    newPlan.roadmap = roadmap;
    if (!canApplyRoadmap(newPlan)) {
      if (isTrialCapped && newPlan.metrics?.unscheduledReason === 'HORIZON') {
        openPassModal(`Your workload exceeds the 30-day Trial roadmap cap. Reduce chapters or unlock the ₹${PASS_PLANS.lifetime.amountInr} Lifetime Pass for full roadmaps.`);
      } else {
        window.alert("Not all tasks fit. Increase the study block or adjust the workload before applying this plan.");
      }
      return;
    }

    const newTodos = generateTodosFromRoadmap(roadmap, newPlan.id);
    if (newTodos.length === 0) {
      showSyncStatus('Add at least one chapter with lectures before launching a roadmap.', 'error');
      return;
    }
    if (backlogPlan && !window.confirm("Replace this plan’s unfinished tasks? Completed work and existing Calendar events will be kept.")) return;
    setBacklogPlan(newPlan);
    const liveTodos = todosRef.current;
    const tasksToClear = liveTodos.filter(t => !t.isDeleted && !t.completed && t.isBacklogTask && backlogPlan?.id && t.backlogPlanId === backlogPlan.id);
    const nowMs = Date.now();
    const tombstonedIds = new Set(tasksToClear.map((t) => String(t.id)));
    const preserved = liveTodos.filter((t) => !t.isDeleted && !tombstonedIds.has(String(t.id)));
    const existingTombstones = liveTodos.filter((t) => t.isDeleted);
    const newTombstones = tasksToClear.map((t) => ({
      ...t,
      isDeleted: true,
      deletedAt: nowMs,
      updatedAt: nowMs,
    }));
    const updatedTodos = [...preserved, ...newTodos, ...existingTombstones, ...newTombstones];
    const { finalPendingTasks } = prunePendingTasksForRoadmap(
      pendingTasksRef.current, backlogPlan?.id || "", nowMs, true
    );
    setTodos(updatedTodos);
    setPendingTasks(finalPendingTasks);

    try {
      localStorage.setItem(getActiveBacklogPlanKey(), JSON.stringify(newPlan));
    } catch (e) {}

    saveStateToCloudNow({ backlogPlan: newPlan, todos: updatedTodos, pendingTasks: finalPendingTasks });
  };

  // Today's Backlog Tasks from context
  const todaysBacklogTasks = useMemo(() => {
    return todos.filter(
      t =>
        !t.isDeleted &&
        t.isBacklogTask &&
        (!backlogPlan || !t.backlogPlanId || t.backlogPlanId === backlogPlan.id) &&
        t.dateScheduled === todayStr
    );
  }, [todos, todayStr, backlogPlan]);

  // Check for missed tasks from past dates
  const missedTasks = useMemo(() => {
    return todos.filter(
      t =>
        !t.isDeleted &&
        t.isBacklogTask &&
        (!backlogPlan || !t.backlogPlanId || t.backlogPlanId === backlogPlan.id) &&
        !t.completed &&
        t.dateScheduled &&
        t.dateScheduled < todayStr
    );
  }, [todos, todayStr, backlogPlan]);

  // Overall Plan Statistics
  const planStats = useMemo(() => {
    if (!backlogPlan) return null;
    const allBacklogTasks = todos.filter(
      t => !t.isDeleted && t.isBacklogTask && (!t.backlogPlanId || t.backlogPlanId === backlogPlan.id)
    );
    const completedTasks = allBacklogTasks.filter(t => t.completed);
    const completedLecs = completedTasks.filter(
      t => t.backlogTaskType === 'lecture' || t.type?.toLowerCase() === 'lecture'
    ).length;
    const completedHours = +(completedTasks.reduce((acc, t) => acc + (t.durationMinutes || 0), 0) / 60).toFixed(1);

    // Expected tasks to date
    const expectedTasks = allBacklogTasks.filter(t => t.dateScheduled && t.dateScheduled <= todayStr);
    const variance = completedTasks.length - expectedTasks.length;

    const progressPct = allBacklogTasks.length > 0
      ? Math.round((completedTasks.length / allBacklogTasks.length) * 100)
      : 0;

    let paceLabel = 'On Track';
    let paceTone = 'normal';
    if (progressPct >= 100 && allBacklogTasks.length > 0) {
      paceLabel = 'Completed';
      paceTone = 'ahead';
    } else if (variance >= 2) {
      paceLabel = `+${variance} Ahead`;
      paceTone = 'ahead';
    } else if (variance <= -2) {
      paceLabel = `${variance} Behind`;
      paceTone = 'behind';
    }

    return {
      totalTasks: allBacklogTasks.length,
      completedCount: completedTasks.length,
      completedLecs,
      completedHours,
      progressPct,
      variance,
      paceLabel,
      paceTone
    };
  }, [backlogPlan, todos, todayStr]);

  const handleToggleTask = (task: typeof todos[0]) => {
    const nextState = !task.completed;
    if (nextState && !task.xpAwarded) {
      addXp(task.xpReward || 50);
    }
    updateTask(task.id, {
      completed: nextState,
      ...(nextState ? { xpAwarded: true } : {}),
    });
  };

  const handleDeletePlan = () => {
    if (window.confirm("Are you sure you want to reset and delete your Backlog Plan? Only unfinished tasks in this plan will be removed locally. Calendar events will stay in Google.")) {
      // Clean up remote Google Calendar events so no orphaned events linger
      const liveTodos = todosRef.current;
      setBacklogPlan(null);
      const now = Date.now();
      const updatedTodos = liveTodos.map(t =>
        t.isBacklogTask && backlogPlan?.id && t.backlogPlanId === backlogPlan.id && !t.completed && !t.isDeleted ? { ...t, isDeleted: true, deletedAt: now, updatedAt: now } : t
      );
      const updatedPending = pendingTasksRef.current.map(t =>
        t.isBacklogTask && backlogPlan?.id && t.backlogPlanId === backlogPlan.id && !t.completed && !t.isDeleted ? { ...t, isDeleted: true, deletedAt: now, updatedAt: now } : t
      );
      setTodos(updatedTodos);
      setPendingTasks(updatedPending);
      try {
        localStorage.removeItem(getActiveBacklogPlanKey());
      } catch (e) {}
      saveStateToCloudNow({ backlogPlan: null, backlogPlanDeletedAt: now, todos: updatedTodos, pendingTasks: updatedPending });
    }
  };

  // Open modal to add a chapter to a specific subject
  const handleOpenAddChapter = (subjectName: string, subjectColor: string) => {
    setModalSubjectName(subjectName);
    setModalSubjectColor(subjectColor);
    setEditingChapter(null);
    setIsChapterModalOpen(true);
  };

  // Open modal to edit existing chapter's lectures
  const handleOpenEditChapter = (chap: BacklogChapterInput, subjectColor: string) => {
    setModalSubjectName(chap.subject);
    setModalSubjectColor(subjectColor);
    setEditingChapter(chap);
    setIsChapterModalOpen(true);
  };

  // Save/Update chapter in active plan
  const handleSaveChapterToPlan = (chapterInput: BacklogChapterInput) => {
    if (!backlogPlan) return;

    const updatedSubjects = backlogPlan.subjects.map(s => {
      if (s.name !== chapterInput.subject) return s;

      const exists = s.chapters.some(c => c.id === chapterInput.id || c.name === chapterInput.name);
      let newChapters: BacklogChapterInput[];

      if (exists) {
        newChapters = s.chapters.map(c =>
          c.id === chapterInput.id || c.name === chapterInput.name ? { ...c, ...chapterInput } : c
        );
      } else {
        newChapters = [...s.chapters, { ...chapterInput, order: s.chapters.length + 1 }];
      }

      return { ...s, chapters: newChapters };
    });

    const newMetrics = calculateMetrics(updatedSubjects, backlogPlan.settings, undefined, effectiveMaxRoadmapDays);
    const updatedPlan: BacklogPlan = {
      ...backlogPlan,
      updatedAt: new Date().toISOString(),
      subjects: updatedSubjects,
      metrics: newMetrics
    };

    const newRoadmap = generateRoadmap(updatedPlan, undefined, effectiveMaxRoadmapDays);
    updatedPlan.roadmap = newRoadmap;
    if (!canApplyRoadmap(updatedPlan)) {
      if (isTrialCapped && updatedPlan.metrics?.unscheduledReason === 'HORIZON') {
        openPassModal(`Your workload exceeds the 30-day Trial roadmap cap. Reduce chapters or unlock the ₹${PASS_PLANS.lifetime.amountInr} Lifetime Pass for full roadmaps.`);
      } else {
        window.alert("Not all tasks fit. Increase the study block or adjust the workload before applying this plan.");
      }
      return;
    }

    if (!window.confirm("Update this plan and replace obsolete unfinished tasks?")) return;
    setBacklogPlan(updatedPlan);

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(getActiveBacklogPlanKey(), JSON.stringify(updatedPlan));
      } catch (e) {}
    }

    // Build exact roadmap todos while preserving progress & emitting tombstones synchronously
    const nowMs = Date.now();
    const { syncedTodos, deletedTodos, planStartDate, planEndDate } = buildTodosFromRoadmapPreservingProgress(
      newRoadmap,
      updatedPlan.id,
      todosRef.current,
      { todayStr, nowMs, removeObsolete: true }
    );
    const { finalPendingTasks } = prunePendingTasksForRoadmap(
      pendingTasksRef.current, updatedPlan.id, nowMs, false
    );
    setTodos(syncedTodos);
    setPendingTasks(finalPendingTasks);
    saveStateToCloudNow({ backlogPlan: updatedPlan, todos: syncedTodos, pendingTasks: finalPendingTasks });
  };

  const getHealthBadge = (status: FeasibilityStatus) => {
    switch (status) {
      case 'COMFORTABLE':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
            COMFORTABLE
          </span>
        );
      case 'ON_TRACK':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400/15 text-amber-700 dark:text-amber-400 border border-amber-400/30">
            ON TRACK
          </span>
        );
      case 'TIGHT':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border border-yellow-500/30">
            TIGHT
          </span>
        );
      case 'AT_RISK':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
            AT RISK
          </span>
        );
      case 'IMPOSSIBLE':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30">
            IMPOSSIBLE
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-24 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-sm flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                TRACKER 360
              </h1>
              <span className="px-2 py-0.5 rounded-md bg-amber-400/10 text-amber-700 dark:text-amber-400 text-[10px] font-mono font-bold border border-amber-400/25">
                INTERLEAVED ROTATION
              </span>
              {planStats && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                    planStats.paceTone === 'ahead'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                      : planStats.paceTone === 'behind'
                      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25'
                      : 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/25'
                  }`}
                >
                  {planStats.paceLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
              Multi-Subject Academic Scheduler &amp; Backlog Recovery
            </p>
          </div>
        </div>

        {backlogPlan && !showWizard && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar w-full sm:w-auto py-1 shrink-0">
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              title="Export complete day-wise roadmap with checkboxes as a printable PDF"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={exportLocalBackup}
              className="px-3 h-9 rounded-xl bg-purple-600 hover:bg-purple-500 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              title="Export complete 100% data snapshot (Tracker 360, day-wise tasks, syllabus masteries, study profile & sleep hours) for cloning onto another device"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export All (.json)</span>
            </button>
            <button
              type="button"
              onClick={handleApplyAllToCalendar}
              disabled={isSyncingCalendar}
              title="Sync entire app schedule, Today's Mission, pending tasks, and Google Calendar strictly to this roadmap"
              className="px-3 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{isSyncingCalendar ? "Syncing..." : "Sync Roadmap"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSimulator(true)}
              className="px-3 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-500" />
              <span>Simulator</span>
            </button>
            <button
              type="button"
              onClick={() => setShowWizard(true)}
              className="px-3 h-9 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Plan</span>
            </button>
            <button
              type="button"
              onClick={handleDeletePlan}
              className="px-2.5 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800/80 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-700/80 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              title="Reset and clear active backlog plan"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>

      {syncMessage && (
        <div
          className={`p-3 rounded-xl text-white font-bold text-xs shadow-lg flex items-center gap-2 animate-in fade-in ${
            syncMessageTone === 'error'
              ? 'bg-rose-600'
              : syncMessageTone === 'warning'
              ? 'bg-amber-600'
              : syncMessageTone === 'success'
              ? 'bg-emerald-600'
              : 'bg-indigo-600'
          }`}
        >
          {syncMessageTone === 'error' || syncMessageTone === 'warning' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 shrink-0" />
          )}
          <span>{syncMessage}</span>
        </div>
      )}

      {/* Missed Tasks Alert Banner */}
      {missedTasks.length > 0 && !showWizard && (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="p-4 rounded-2xl liquid-glass-accent flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-400/20 text-amber-700 dark:text-amber-400 border border-amber-400/30 shrink-0">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Action Required: {missedTasks.length} Missed {missedTasks.length === 1 ? 'Task' : 'Tasks'} Detected
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Past study sessions were missed. Choose whether you completed them offline or redistribute them smoothly across future days.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMissedModal(true)}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition whitespace-nowrap self-start sm:self-auto shadow-sm"
          >
            Resolve Missed Work
          </button>
        </motion.div>
      )}

      {/* MODE 1: WIZARD ACTIVE */}
      {showWizard && (
        <Suspense fallback={<div role="status" className="p-8 text-center text-sm text-slate-400">Loading planner wizard…</div>}>
          <BacklogWizard
            initialPlan={backlogPlan}
            onComplete={() => setShowWizard(false)}
            onCancel={() => setShowWizard(false)}
          />
        </Suspense>
      )}

      {/* MODE 2: NO PLAN EXISTS - INTERACTIVE 3-STEP ARCHITECTURE & 1-CLICK STARTERS */}
      {!backlogPlan && !showWizard && (
        <div className="space-y-6">
          {/* Hero Command Header with Liquid Glass Glow */}
          <div className="rounded-2xl sm:rounded-3xl liquid-glass p-5 sm:p-8 relative overflow-hidden shadow-sm">
            <div className="max-w-3xl space-y-3 relative z-10">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md text-[10px] sm:text-xs font-mono font-bold bg-amber-400/15 text-amber-700 dark:text-amber-400 border border-amber-400/30">
                  SYSTEM READY
                </span>
                <span className="text-slate-400 dark:text-slate-500 text-xs font-mono">·</span>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">Multi-Subject Daily Flow Engine</span>
              </div>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                Master Your Backlog with <span className="text-amber-500 dark:text-amber-400">Tracker 360</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                Tracker 360 eliminates study fatigue through automated subject rotation. Select chapters, pick individual 2-hour lecture sessions, and generate a day-by-day roadmap with 1-click calendar sync and printable PDF checklists.
              </p>
            </div>

            {/* 3-Step Interactive Blueprint Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-6 border-t border-slate-200/50 dark:border-slate-800/80 mt-6">
              <div className="p-3.5 rounded-xl liquid-glass-pill space-y-1">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-bold font-mono">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 flex items-center justify-center text-[11px] font-black">1</span>
                  <span>SELECT CHAPTERS &amp; LECS</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Browse your syllabus and tap specific lecture cards (default 2 hours per lecture) with practice questions.
                </p>
              </div>

              <div className="p-3.5 rounded-xl liquid-glass-pill space-y-1">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-bold font-mono">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 flex items-center justify-center text-[11px] font-black">2</span>
                  <span>CALIBRATE DAILY CAPACITY</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Set daily study hours and target deadline. The engine auto-computes buffer days to prevent burnout.
                </p>
              </div>

              <div className="p-3.5 rounded-xl liquid-glass-pill space-y-1">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-bold font-mono">
                  <span className="w-5 h-5 rounded-full bg-amber-400/20 flex items-center justify-center text-[11px] font-black">3</span>
                  <span>DAILY ROTATION &amp; SYNC</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Physics ➔ Chemistry ➔ Maths rotate automatically with 15-minute breaks and 1-click Google Calendar sync.
                </p>
              </div>
            </div>
          </div>

          {/* 1-Click Starter Presets - Instant Creation */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider font-mono">
                Start Instantly · Choose a Blueprint
              </span>
              <span className="text-[11px] font-mono text-slate-400">1-click automated setup</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
              {/* Preset 1: 60-Day Sprint */}
              <div className="p-3.5 sm:p-4 rounded-2xl liquid-glass liquid-glass-card flex flex-col justify-between space-y-3 group">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-400/15 text-amber-700 dark:text-amber-400 border border-amber-400/30">
                      HIGH INTENSITY
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                      4.0h / day
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-amber-500" />
                    <span>60-Day Sprint</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    2 lectures/day rotating across Physics, Chemistry, and Math with 3 buffer days.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleQuickCreatePlan('60day')}
                  className="w-full py-2 sm:py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-98 text-slate-950 font-black text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
                >
                  <span>Launch 60-Day</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Preset 2: 90-Day Comprehensive */}
              <div className="p-3.5 sm:p-4 rounded-2xl liquid-glass liquid-glass-card flex flex-col justify-between space-y-3 group">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border border-cyan-500/30">
                      BALANCED PACE
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                      3.5h / day
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-cyan-500" />
                    <span>90-Day Coverage</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Built-in revision cycles, 5 buffer recovery days, and scheduled chapter tests.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleQuickCreatePlan('90day')}
                  className="w-full py-2 sm:py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer border border-slate-700"
                >
                  <span>Launch 90-Day</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Preset 3: Custom Target Exam Date (Bug 5A) */}
              <div className="p-3.5 sm:p-4 rounded-2xl liquid-glass liquid-glass-card flex flex-col justify-between space-y-3 group border-emerald-500/30">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                      EXAM DATE TARGET
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {(() => {
                        const diff = Math.round((new Date(customTargetDate).getTime() - new Date(todayStr).getTime()) / (1000 * 3600 * 24));
                        return Number.isFinite(diff) ? `${Math.max(1, diff)} days` : "—";
                      })()}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-emerald-500" />
                    <span>Custom Target Date</span>
                  </h3>
                  <div className="pt-1">
                    <input
                      type="date"
                      value={customTargetDate}
                      min={addDaysToDate(todayStr, 7)}
                      onChange={(e) => setCustomTargetDate(e.target.value)}
                      className="w-full text-xs font-mono font-bold px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-emerald-500 cursor-pointer"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleQuickCreatePlan('custom')}
                  className="w-full py-2 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
                >
                  <span>Launch Exam Plan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Preset 4: Custom Architecture Wizard */}
              <div className="p-3.5 sm:p-4 rounded-2xl liquid-glass liquid-glass-card flex flex-col justify-between space-y-3 group">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/15 text-purple-700 dark:text-purple-400 border border-purple-500/30">
                      FULL CONTROL
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                      Custom Specs
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sliders className="w-4 h-4 text-purple-500" />
                    <span>Custom Blueprint</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Handpick specific chapters, select individual lecture badges, set study windows.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowWizard(true)}
                  className="w-full py-2 sm:py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  <span>Launch Wizard</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <SpacedMemoryWidget />
        </div>
      )}

      {/* MODE 3: ACTIVE PLAN COMMAND CENTER */}
      {backlogPlan && !showWizard && (
        <div className="space-y-5">
          {/* Top 4 Stat Cards - High Density, Liquid Glass Specular Aesthetic */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            {/* Card 1: Lectures Left */}
            <div className="p-3 sm:p-4 rounded-xl liquid-glass liquid-glass-card flex flex-col justify-between min-h-[76px] sm:min-h-[88px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-xs font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Lectures Left</span>
                <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              </div>
              <div className="mt-1">
                <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-tight">
                  {Math.max(0, backlogPlan.metrics.totalLectures - (planStats?.completedLecs || 0))}
                  <span className="text-[10px] sm:text-xs text-slate-400 dark:text-slate-500 font-normal ml-1">/ {backlogPlan.metrics.totalLectures}</span>
                </p>
                <div className="w-full bg-slate-200/60 dark:bg-slate-800/80 rounded-full h-1 mt-1.5 overflow-hidden">
                  <div
                    className="bg-amber-400 h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.round(((planStats?.completedLecs || 0) / Math.max(1, backlogPlan.metrics.totalLectures)) * 100))}%`
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Card 2: Workload Hours */}
            <div className="p-3 sm:p-4 rounded-xl liquid-glass liquid-glass-card flex flex-col justify-between min-h-[76px] sm:min-h-[88px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-xs font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Workload</span>
                <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              </div>
              <div className="mt-1">
                <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-tight">
                  {backlogPlan.metrics.totalWorkloadHours}h
                </p>
                <p className="text-[10px] sm:text-xs text-amber-600 dark:text-amber-400 font-mono mt-0.5 truncate">
                  ~{+(backlogPlan.settings.targetDailyMinutes / 60).toFixed(1)}h / day
                </p>
              </div>
            </div>

            {/* Card 3: Target Deadline */}
            <div className="p-3 sm:p-4 rounded-xl liquid-glass liquid-glass-card flex flex-col justify-between min-h-[76px] sm:min-h-[88px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-xs font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Target Date</span>
                <Calendar className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              </div>
              <div className="mt-1">
                <p className="text-sm sm:text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-tight truncate">
                  {backlogPlan.settings.deadlineDate}
                </p>
                <p className="text-[10px] sm:text-xs text-amber-600 dark:text-amber-400 font-mono mt-0.5 truncate">
                  Proj: {backlogPlan.metrics.projectedCompletionDate}
                </p>
              </div>
            </div>

            {/* Card 4: Plan Health */}
            <div className="p-3 sm:p-4 rounded-xl liquid-glass liquid-glass-card flex flex-col justify-between min-h-[76px] sm:min-h-[88px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-xs font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Health</span>
                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              </div>
              <div className="mt-1">
                <div className="flex items-center gap-1.5">
                  {getHealthBadge(backlogPlan.metrics.feasibilityStatus)}
                </div>
                <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                  Score: <span className="text-slate-900 dark:text-white font-bold">{backlogPlan.metrics.healthScore}/100</span>
                </p>
              </div>
            </div>
          </div>

          {/* Compact Subject Rotation Ticker with Liquid Glass */}
          <div className="px-3.5 py-2.5 rounded-xl liquid-glass flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shadow-xs">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="text-slate-600 dark:text-slate-400 text-xs font-medium">
                <strong className="text-slate-900 dark:text-white font-semibold">Interleaved Loop:</strong> Sequential daily subject rotation
              </span>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[11px] self-start sm:self-auto">
              <span className="px-2 py-0.5 rounded font-bold text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 border border-cyan-500/20">
                Physics
              </span>
              <span className="text-slate-400">→</span>
              <span className="px-2 py-0.5 rounded font-bold text-purple-700 dark:text-purple-400 bg-purple-500/10 border border-purple-500/20">
                Chemistry
              </span>
              <span className="text-slate-400">→</span>
              <span className="px-2 py-0.5 rounded font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20">
                Mathematics
              </span>
            </div>
          </div>

          {/* Section Navigation Tabs (Liquid Glass Pills) */}
          <div className="flex items-center gap-1.5 sm:gap-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-2 sm:pb-2.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'journey', label: 'Progress & Journey', icon: TrendingUp },
              { id: 'today', label: "Today's Mission", icon: Target },
              { id: 'spaced', label: 'Spaced Memory', icon: BrainCircuit },
              { id: 'curriculum', label: 'Curriculum & Lectures', icon: BookOpen },
              { id: 'roadmap', label: 'Roadmap Schedule', icon: Calendar }
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3 sm:px-4 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[42px] rounded-lg sm:rounded-xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'liquid-glass-pill text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 0: PROGRESS & JOURNEY TRACKER */}
          {activeTab === 'journey' && (
            <div className="space-y-6">
              <BacklogProgressJourney
                plan={backlogPlan}
                todos={todos}
                onSelectTab={setActiveTab}
                onOpenSimulator={() => setShowSimulator(true)}
              />
              <SpacedMemoryWidget />
            </div>
          )}

          {/* TAB: SPACED MEMORY CONSOLIDATION */}
          {activeTab === 'spaced' && (
            <SpacedMemoryWidget />
          )}

          {/* TAB 1: TODAY'S MISSION */}
          {activeTab === 'today' && (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    Today's Rotated Backlog Tasks
                    <span className="text-xs font-mono font-normal text-slate-500 dark:text-slate-400">({todayStr})</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Tasks are ordered in subject-rotated sequence. Complete here to earn XP immediately.
                  </p>
                </div>

                <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-slate-950 text-amber-700 dark:text-amber-400 border border-slate-200 dark:border-slate-800 self-start sm:self-auto">
                  {todaysBacklogTasks.filter(t => t.completed).length} / {todaysBacklogTasks.length} Completed
                </span>
              </div>

              {todaysBacklogTasks.length === 0 ? (
                <div className="p-8 text-center text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-950/40">
                  No backlog tasks scheduled for today! You are on track, or today is a buffer day.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {todaysBacklogTasks.map(task => {
                    const subColor =
                      task.subject === 'Physics'
                        ? '#06b6d4'
                        : task.subject === 'Chemistry'
                        ? '#a855f7'
                        : '#f59e0b';

                    return (
                      <div
                        key={task.id}
                        onClick={() => handleToggleTask(task)}
                        className={`p-4 rounded-xl border transition flex items-center justify-between cursor-pointer min-h-[64px] ${
                          task.completed
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-500/30 text-slate-400'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-amber-400/50 text-slate-900 dark:text-white shadow-sm'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-6 h-6 rounded-lg flex items-center justify-center border transition shrink-0 ${
                              task.completed
                                ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                                : 'border-slate-300 dark:border-slate-700 hover:border-amber-400'
                            }`}
                          >
                            {task.completed && <CheckCircle2 className="w-4 h-4 stroke-[3]" />}
                          </div>

                          <div>
                            <p className={`text-sm font-semibold ${task.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'}`}>
                              {task.text}
                            </p>
                            <div className="flex items-center gap-2 mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono flex-wrap">
                              <span
                                className="px-1.5 py-0.2 rounded font-bold text-[11px]"
                                style={{
                                  color: subColor,
                                  backgroundColor: `${subColor}15`
                                }}
                              >
                                {task.subject}
                              </span>
                              <span>{task.durationMinutes || 120} min ({+((task.durationMinutes || 120) / 60).toFixed(1)}h)</span>
                              <span>•</span>
                              <span className="text-amber-600 dark:text-amber-400 font-bold">+{task.xpReward} XP</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <SpacedMemoryWidget className="mt-6" />
            </div>
          )}

          {/* TAB 2: CURRICULUM & LECTURES TRACKER (RESPONSIVE ACCORDION & SUBJECT FILTERS) */}
          {activeTab === 'curriculum' && (
            <div className="space-y-4">
              {/* Header & Filter Controls */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-500" />
                      <span>Curriculum &amp; Lectures Tracker</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Enrolled chapters organized by subject. Tap any chapter row to expand or collapse individual lecture cards.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleToggleExpandAllChapters(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition cursor-pointer"
                    >
                      Expand All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleExpandAllChapters(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition cursor-pointer"
                    >
                      Collapse All
                    </button>
                  </div>
                </div>

                {/* Subject Switcher Filters */}
                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'all', label: 'All Subjects' },
                    { id: 'Physics', label: 'Physics' },
                    { id: 'Chemistry', label: 'Chemistry' },
                    { id: 'Mathematics', label: 'Mathematics' }
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCurriculumSubjectFilter(f.id as any)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        curriculumSubjectFilter === f.id
                          ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Subject Chapter Groups */}
              {backlogPlan.subjects
                .filter(sub => curriculumSubjectFilter === 'all' || sub.name === curriculumSubjectFilter)
                .map(sub => {
                  const totalSubjectLecs = sub.chapters.reduce(
                    (acc, c) => acc + (c.selectedLectures?.length ?? c.lecturesRemaining),
                    0
                  );

                  return (
                    <div
                      key={sub.id}
                      className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3.5 shadow-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: sub.color }} />
                          <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                            {sub.name}
                          </h4>
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-300">
                            {sub.chapters.length} chapters · {totalSubjectLecs} lecs
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenAddChapter(sub.name, sub.color)}
                          className="px-3 py-1.5 min-h-[36px] rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition self-start sm:self-auto shadow-xs cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Select Chapter ({sub.name})</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        {sub.chapters.length === 0 ? (
                          <p className="text-xs text-slate-400 dark:text-slate-500 py-4 text-center font-mono">
                            No chapters enrolled yet for {sub.name}. Click "Select Chapter" to choose chapters and lectures.
                          </p>
                        ) : (
                          sub.chapters.map(chap => {
                            const lecs = chap.selectedLectures && chap.selectedLectures.length > 0
                              ? chap.selectedLectures
                              : Array.from({ length: chap.lecturesRemaining }, (_, i) => i + 1);

                            const isExpanded = expandedChapterIds[chap.id] ?? false;
                            const totalHours = +((lecs.length * (chap.lectureDurationMinutes || 120)) / 60).toFixed(1);

                            return (
                              <div
                                key={chap.id}
                                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 overflow-hidden transition"
                              >
                                {/* Collapsible Chapter Header Row */}
                                <div
                                  onClick={() => toggleChapterExpand(chap.id)}
                                  className="p-3 sm:p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-900/70 transition"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="text-[10px] sm:text-xs font-mono font-bold text-amber-700 dark:text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/20 shrink-0">
                                      #{chap.order}
                                    </span>
                                    <div className="min-w-0">
                                      <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                                        {chap.name}
                                      </h5>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                        {lecs.length} lecs · {totalHours}h workload
                                        {chap.practice?.enabled && ` · ${chap.practice.questionCount} Qs`}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenEditChapter(chap, sub.color);
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-700 dark:text-amber-400 border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                                      title="Edit selected lectures and practice count"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      <span className="hidden sm:inline">Edit</span>
                                    </button>
                                    <div className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                                      {isExpanded ? (
                                        <ChevronUp className="w-4 h-4" />
                                      ) : (
                                        <ChevronDown className="w-4 h-4" />
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* Expanded Lecture Cards Grid */}
                                {isExpanded && (
                                  <div className="p-3.5 pt-0 border-t border-slate-200/80 dark:border-slate-800/80 mt-2 space-y-2.5">
                                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider pt-2">
                                      <span>Enrolled Lecture Sessions ({chap.lectureDurationMinutes || 120} min each):</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {lecs.map(num => (
                                        <div
                                          key={num}
                                          className="px-2.5 py-1 min-h-[32px] rounded-lg text-xs font-mono font-bold bg-amber-100 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30 flex items-center gap-1 shadow-2xs"
                                        >
                                          <span>Lec {num}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* TAB 3: ROADMAP TIMELINE & INTERACTIVE CHECKLIST */}
          {activeTab === 'roadmap' && (
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-amber-500" />
                    <span>Day-by-Day Roadmap Schedule</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Multi-subject rotation checklist. Tap any task checkbox to mark completed and gain XP directly.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                    title="Generate and download complete printable day-wise checklist PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF Roadmap</span>
                  </button>

                  {/* Filter Tabs */}
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs overflow-x-auto no-scrollbar">
                    {(['all', 'lecture', 'practice', 'revision', 'test'] as const).map(f => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setActiveDayFilter(f)}
                        className={`px-2.5 py-1 rounded-lg capitalize font-bold text-xs transition whitespace-nowrap cursor-pointer ${
                          activeDayFilter === f
                            ? 'bg-amber-400 text-slate-950 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Days List */}
              <div className="space-y-3 max-h-[580px] overflow-y-auto pr-1.5 custom-calendar-scrollbar">
                {(backlogPlan.roadmap || []).map(day => {
                  const dayTasks = day.tasks.filter(t => {
                    if (activeDayFilter === 'all') return true;
                    return t.type === activeDayFilter;
                  });

                  if (activeDayFilter !== 'all' && dayTasks.length === 0) return null;
                  const isToday = day.date === todayStr;

                  return (
                    <div
                      key={day.dayIndex}
                      className={`p-3.5 sm:p-4 rounded-xl border transition flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isToday
                          ? 'bg-amber-50/50 dark:bg-slate-950 border-amber-400 dark:border-amber-400 shadow-xs'
                          : 'bg-slate-50/70 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex flex-col items-center justify-center font-mono shrink-0 border ${
                            isToday
                              ? 'bg-amber-400 text-slate-950 font-black border-amber-300'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <span className="text-[8px] sm:text-[9px] uppercase font-bold">Day</span>
                          <span className="text-xs sm:text-sm font-bold">{day.dayIndex}</span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">{day.date}</span>
                            {isToday && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-amber-400 text-slate-950">
                                TODAY
                              </span>
                            )}
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                day.dayType === 'TEST'
                                  ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                                  : day.dayType === 'REVISION'
                                  ? 'bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/30'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400'
                              }`}
                            >
                              {day.dayType}
                            </span>
                          </div>

                          <div className="space-y-1.5 mt-2">
                            {dayTasks.map(t => {
                              const subColor =
                                t.subject === 'Physics'
                                  ? '#06b6d4'
                                  : t.subject === 'Chemistry'
                                  ? '#a855f7'
                                  : '#f59e0b';

                              const targetSig = getTaskSignature({
                                id: t.id,
                                backlogChapterId: t.chapterId,
                                chapter: t.chapter,
                                subject: t.subject,
                                backlogTaskType: t.type,
                                lectureNumber: t.lectureNumber,
                                title: t.title,
                              });
                              const matchingTodo = todos.find(
                                (todo) =>
                                  !todo.isDeleted &&
                                  todo.isBacklogTask &&
                                  (!backlogPlan || !todo.backlogPlanId || todo.backlogPlanId === backlogPlan.id) &&
                                  (String(todo.id) === String(t.id) ||
                                    getTaskSignature(todo) === targetSig ||
                                    (todo.text &&
                                      todo.text.trim().toLowerCase() === t.title.trim().toLowerCase() &&
                                      todo.dateScheduled === day.date))
                              );
                              const isCompleted = Boolean(matchingTodo?.completed);

                              return (
                                <div
                                  key={t.id}
                                  onClick={() => {
                                    if (matchingTodo) handleToggleTask(matchingTodo);
                                  }}
                                  className={`flex items-center gap-2 text-xs flex-wrap p-1.5 rounded-lg transition cursor-pointer hover:bg-slate-200/50 dark:hover:bg-slate-900/60 ${
                                    isCompleted
                                      ? 'text-slate-400 dark:text-slate-500 line-through'
                                      : 'text-slate-800 dark:text-slate-200'
                                  }`}
                                  title="Click to toggle completed"
                                >
                                  {isCompleted ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                  ) : (
                                    <div className="w-4 h-4 rounded border border-slate-300 dark:border-slate-600 hover:border-amber-400 shrink-0" />
                                  )}
                                  <span
                                    className="font-bold text-[10px] sm:text-[11px] px-1.5 py-0.5 rounded font-mono"
                                    style={{
                                      color: subColor,
                                      backgroundColor: `${subColor}15`
                                    }}
                                  >
                                    {t.subject}
                                  </span>
                                  <span className="font-semibold text-xs">{t.title}</span>
                                  <span className="text-slate-400 dark:text-slate-500 font-mono text-[11px]">({t.durationMinutes}m)</span>
                                  {isCompleted && (
                                    <span className="no-underline text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                      Done
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="text-left md:text-right shrink-0 pt-1 md:pt-0 border-t md:border-t-0 border-slate-200/60 dark:border-slate-800/60">
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400 font-mono">
                          {Math.floor(day.totalMinutes / 60)}h {day.totalMinutes % 60}m
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 block font-mono">total day workload</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chapter & Lecture Selection Modal */}
      {isChapterModalOpen && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 text-sm text-slate-200">Loading chapter picker…</div>}>
          <ChapterLectureModal
            isOpen={isChapterModalOpen}
            onClose={() => {
              setIsChapterModalOpen(false);
              setEditingChapter(null);
            }}
            subjectName={modalSubjectName}
            subjectColor={modalSubjectColor}
            onSaveChapter={handleSaveChapterToPlan}
            existingChapter={editingChapter}
            existingChapterIds={
              backlogPlan?.subjects
                .find(s => s.name === modalSubjectName)
                ?.chapters.map(c => c.name) || []
            }
          />
        </Suspense>
      )}

      {/* Simulator Modal */}
      {showSimulator && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 text-sm text-slate-200">Loading simulator…</div>}>
          <BacklogSimulator onClose={() => setShowSimulator(false)} />
        </Suspense>
      )}

      {/* Missed Tasks Modal */}
      {showMissedModal && missedTasks.length > 0 && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 text-sm text-slate-200">Loading missed tasks…</div>}>
          <BacklogMissedModal
            missedTasks={missedTasks}
            onClose={() => setShowMissedModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
