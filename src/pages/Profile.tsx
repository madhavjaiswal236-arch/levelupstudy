import React, { useState, useMemo, useEffect, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useAppContext } from '@/context/AppContext';
import { useEntitlement } from '@/context/EntitlementContext';
import { formatPassLabel, PASS_PLANS } from '@/lib/billing/entitlement';
import { User, Trophy, Zap, Target, BookOpen, Edit2, Check, Shield, Calendar, GripVertical, Lock as LockIcon, CheckCircle2, AlertTriangle, Settings, LogOut, RefreshCw, Clock, ChevronUp, ChevronDown, CalendarDays, CloudDownload, CloudUpload, Loader2 } from 'lucide-react';
import { HAPTIC_PATTERNS, vibrate } from "@/lib/haptics";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { getRankInfo, getLocalDateString } from '@/lib/utils';
import { initAuth, googleSignIn, logout, getAccessToken, refreshGoogleToken, formatAuthError } from '@/lib/firebase';
import { User as FirebaseUser } from 'firebase/auth';
import { rescheduleCalendarEvents, createCalendarEventDirect, batchDeleteCalendarEvents } from '@/lib/calendar';
import { formatLocalISO, parseDateKeySafely } from '@/lib/studyBlock';
import { syncScheduleWithRoadmap, mergeSyncedTodosWithLatest } from '@/lib/backlog/syncRoadmap';
import { Todo } from '@/context/AppContext';
import { format } from 'date-fns';

const Level100VaultModal = lazy(() =>
  import('@/components/Level100VaultModal').then((m) => ({ default: m.Level100VaultModal }))
);

const safeParseDate = (val: any): Date | undefined => {
  if (!val) return undefined;
  try {
    const d = val instanceof Date ? val : new Date(val);
    return isNaN(d.getTime()) ? undefined : d;
  } catch {
    return undefined;
  }
};

const safeFormatDate = (val: any, formatStr: string, fallback: string = 'Not scheduled'): string => {
  const d = safeParseDate(val);
  if (!d) return fallback;
  try {
    return format(d, formatStr);
  } catch {
    return fallback;
  }
};

const Profile = React.memo(function Profile() {
  const { 
    playerName = "Player", setPlayerName, xp = 0, level = 1, streakDays = 0, syllabus = {}, todos = [], setTodos, 
    pendingTasks = [], setPendingTasks, firebaseUser, hasToken, setHasToken,
    resetApp, logoutUser, equippedTitle = "", setEquippedTitle, equippedAura = "", setEquippedAura, history = [], questionsSolved = 0,
    notificationSettings, setNotificationSettings, forceFetchAndRestoreFromCloud, saveStateToCloudNow, backlogPlan,
    totalXpGoal = 800000, targetExam
  } = useAppContext();
  const { hasCloudSync, entitlement, openPassModal } = useEntitlement();
  const safeGoalXp = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800000;
  const isMaxLevel = level >= 100 || xp >= safeGoalXp;
  const todosRef = useRef(todos);
  todosRef.current = todos;
  const pendingTasksRef = useRef(pendingTasks);
  pendingTasksRef.current = pendingTasks;
  const [isEditing, setIsEditing] = useState(false);
  const [tempName, setTempName] = useState(playerName || "Player");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isRestoringData, setIsRestoringData] = useState(false);
  const [isPushingData, setIsPushingData] = useState(false);
  const [showVaultModal, setShowVaultModal] = useState(false);
  const [currentTimeDate, setCurrentTimeDate] = useState(new Date());

  const auraStyles: Record<string, string> = {
    aura_flame: "shadow-md border-amber-500 ring-2 ring-amber-500/50 animate-pulse",
    aura_emerald: "shadow-md border-emerald-500 ring-2 ring-emerald-500/50 animate-pulse",
    aura_solar: "shadow-md border-rose-500 ring-2 ring-rose-500/50 animate-pulse",
    aura_neon: "shadow-md border-cyan-400 ring-2 ring-cyan-400/50 animate-pulse"
  };

  const stats = useMemo(() => {
    const safeTodos = Array.isArray(todos) ? todos : [];
    const safeHistory = Array.isArray(history) ? history : [];

    const seenCompletedIds = new Set<string>();
    let totalCompleted = 0;
    for (const t of safeTodos) {
      if (t && !t.isDeleted && t.completed) {
        const key = String(t.id);
        if (!seenCompletedIds.has(key)) {
          seenCompletedIds.add(key);
          totalCompleted++;
        }
      }
    }
    for (const entry of safeHistory) {
      if (!Array.isArray(entry?.completedTasks)) continue;
      for (const t of entry.completedTasks) {
        if (t && !t.isDeleted) {
          const key = String(t.id);
          if (!seenCompletedIds.has(key)) {
            seenCompletedIds.add(key);
            totalCompleted++;
          }
        }
      }
    }

    const hasEarlyBird = safeTodos.some(t => {
      if (!t || t.isDeleted || !t.completed) return false;
      const d = safeParseDate(t?.startTime);
      if (!d) return false;
      const h = d.getHours();
      return h >= 4 && h < 9;
    }) || safeHistory.some(h => Array.isArray(h?.completedTasks) && h.completedTasks.some(t => {
      if (!t || t.isDeleted) return false;
      const d = safeParseDate(t?.startTime);
      if (!d) return false;
      const hh = d.getHours();
      return hh >= 4 && hh < 9;
    }));

    return {
      totalCompleted,
      hasEarlyBird
    };
  }, [todos, history]);

 const badges = useMemo(() => {
 return [
 {
 id: 'streak_7',
 name: 'Consistency Champion',
 requirementTxt: 'Maintain a 7+ Day Study Streak',
 description: 'Demonstrate dedication by studying 7 consecutive days.',
 icon: '🔥',
 unlocked: (streakDays || 0) >= 7,
 currentCount: streakDays || 0,
 targetCount: 7,
 percent: Math.min(100, Math.round(((streakDays || 0) / 7) * 100)),
 rewardTitle: 'Consistent Legend',
 auraId: 'aura_flame',
 color: 'from-orange-500 to-amber-500 border-amber-500/50 shadow-orange-500/20'
 },
 {
 id: 'tasks_5',
 name: 'Rising Star',
 requirementTxt: 'Complete 5 Study Tasks',
 description: 'Kickstart your JEE study plan and tick off 5 study tasks.',
 icon: '✨',
 unlocked: stats.totalCompleted >= 5,
 percent: Math.min(100, Math.round((stats.totalCompleted / 5) * 100)),
 currentCount: stats.totalCompleted,
 targetCount: 5,
 rewardTitle: 'Rising Scholar',
 auraId: 'aura_neon',
 color: 'from-blue-500 to-cyan-500 border-cyan-500/50 shadow-blue-500/20'
 },
 {
 id: 'tasks_100',
 name: 'Century Crusader',
 requirementTxt: 'Complete 100 Tasks or Solve 100 PYQs',
 description: 'Perform massive study execution with 100 total study milestones or questions.',
 icon: '🏆',
 unlocked: stats.totalCompleted >= 100 || (questionsSolved || 0) >= 100,
 percent: Math.min(100, Math.round((Math.max(stats.totalCompleted, questionsSolved || 0) / 100) * 100)),
 currentCount: Math.max(stats.totalCompleted, questionsSolved || 0),
 targetCount: 100,
 rewardTitle: 'Grandmaster',
 auraId: 'aura_emerald',
 color: 'from-emerald-500 to-teal-500 border-emerald-500/50 shadow-emerald-500/20'
 },
 {
 id: 'early_bird',
 name: 'Early Bird',
 requirementTxt: 'Study early between 4 AM - 9 AM',
 description: 'Wake up early to beat the competition before standard hours.',
 icon: '🌅',
 unlocked: stats.hasEarlyBird,
 currentCount: stats.hasEarlyBird ? 1 : 0,
 targetCount: 1,
 percent: stats.hasEarlyBird ? 100 : 0,
 rewardTitle: 'Dawn Bringer',
 auraId: 'aura_solar',
 color: 'from-rose-500 to-red-500 border-rose-500/50 shadow-rose-500/20'
 },
 {
 id: 'level_5',
 name: 'Academic Elite',
 requirementTxt: 'Ascend to Level 5',
 description: 'Acquire high level study power by gaining level 5.',
 icon: '⚡',
 unlocked: (level || 1) >= 5,
 percent: Math.min(100, Math.round(((level || 1) / 5) * 100)),
 currentCount: level || 1,
 targetCount: 5,
 rewardTitle: 'True Academic Elite',
 auraId: 'aura_neon',
 color: 'from-purple-500 to-pink-500 border-purple-500/50 shadow-purple-500/20'
 }
 ];
 }, [streakDays, stats, questionsSolved, level]);

 const [resetProgress, setResetProgress] = useState(0);
 const [resetConfirmText, setResetConfirmText] = useState('');
 const resetIntervalRef = React.useRef<NodeJS.Timeout | null>(null);
 const canTriggerReset = resetConfirmText.trim().toUpperCase() === 'DELETE';

 const startResetTimer = () => {
 if (!canTriggerReset || resetIntervalRef.current) return;
 setResetProgress(0);
 const startedAt = Date.now();
 resetIntervalRef.current = setInterval(() => {
   const progress = Math.min(100, (Date.now() - startedAt) / 200);
   setResetProgress(progress);
   if (progress < 100) return;
   clearInterval(resetIntervalRef.current!);
   resetIntervalRef.current = null;
   void resetApp().then(ok => {
     if (!ok) {
       setResetProgress(0);
       showToast("Reset incomplete. Reconnect and retry deletion from this profile.", "error");
     }
   });
 }, 100);
 };

 const cancelResetTimer = () => {
 if (resetIntervalRef.current) {
 clearInterval(resetIntervalRef.current);
 resetIntervalRef.current = null;
 }
 setResetProgress(0);
 };

 useEffect(() => {
   return () => {
     if (resetIntervalRef.current) {
       clearInterval(resetIntervalRef.current);
       resetIntervalRef.current = null;
     }
   };
 }, []);

 useEffect(() => {
 const timer = setInterval(() => setCurrentTimeDate(new Date()), 60000);

 const handleCalendarScroll = () => {
 const tryScroll = (attempts = 0) => {
 const el = document.getElementById('profile-calendar-integration');
 if (el) {
 el.scrollIntoView({ behavior: 'smooth' });
 if (attempts === 0) {
 el.classList.add('ring-2', 'ring-cyan-400', 'ring-offset-2', 'ring-offset-black', 'transition-all', 'duration-500');
 setTimeout(() => el.classList.remove('ring-2', 'ring-cyan-400', 'ring-offset-2', 'ring-offset-black'), 1500);
 }
 }
 if (attempts < 3) {
 setTimeout(() => tryScroll(attempts + 1), 200);
 }
 };
 tryScroll();
 };

 window.addEventListener('shortcut:calendar-profile', handleCalendarScroll);
 return () => {
 clearInterval(timer);
 window.removeEventListener('shortcut:calendar-profile', handleCalendarScroll);
 };
 }, []);

 const handleLogin = async () => {
 setIsLoggingIn(true);
 try {
 const result = await googleSignIn();
 if (result) {
 const activeToken = result.accessToken || (await getAccessToken());
 setHasToken(Boolean(activeToken));
 showToast("Signed in with Google!", "success");
 }
 } catch (err: any) {
 console.error(err);
 showToast(formatAuthError(err), "error");
 } finally {
 setIsLoggingIn(false);
 }
 };

 const handleLogout = async () => {
    vibrate(HAPTIC_PATTERNS.THUD);
    await logoutUser();
 };

  const [syncedTasks, setSyncedTasks] = useState<(Todo & { previewStart?: Date, previewEnd?: Date })[]>([]);

  useEffect(() => {
    const tasks = Array.isArray(todos) ? todos.filter((t) => !t.isDeleted) : [];
    setSyncedTasks(tasks.map(t => ({
      ...t,
      previewStart: safeParseDate(t?.startTime),
      previewEnd: safeParseDate(t?.endTime)
    })));
  }, [todos]);

 const [draggedItemIndex, setDraggedItemIndex] = useState<number | null>(null);
 const [isRescheduling, setIsRescheduling] = useState(false);
 const [toastMessage, setToastMessage] = useState("");
 const [toastType, setToastType] = useState<'success'|'error'>('success');

 const showToast = (msg: string, type: 'success'|'error') => {
 setToastMessage(msg);
 setToastType(type);
 setTimeout(() => setToastMessage(""), 3000);
 };

 const resequencePreviewTimes = (tasks: (Todo & { previewStart?: Date, previewEnd?: Date })[]) => {
   const todayStr = getLocalDateString();
   const dayCursor = new Map<string, Date>();

   return tasks.map((task) => {
     const dateKey =
       (task.dateScheduled && /^\d{4}-\d{2}-\d{2}/.test(task.dateScheduled) ? task.dateScheduled.slice(0, 10) : null) ||
       (task.previewStart ? getLocalDateString(task.previewStart) : null) ||
       todayStr;

     let cursor = dayCursor.get(dateKey);
     if (!cursor) {
       // Start this day at its earliest existing preview time or 09:00 AM (never raw new Date() clock time)
       const earliestForDay = tasks
         .filter((t) => (t.dateScheduled?.slice(0, 10) || (t.previewStart ? getLocalDateString(t.previewStart) : todayStr)) === dateKey)
         .map((t) => t.previewStart)
         .filter((d): d is Date => Boolean(d && !isNaN(d.getTime())))
         .sort((a, b) => a.getTime() - b.getTime())[0];

       if (earliestForDay) {
         cursor = new Date(earliestForDay);
       } else {
         cursor = parseDateKeySafely(dateKey);
         cursor.setHours(9, 0, 0, 0);
       }
     }

     const durationMilli = (task.previewStart && task.previewEnd)
       ? Math.max(15 * 60000, task.previewEnd.getTime() - task.previewStart.getTime())
       : Math.max(15, task.durationMinutes || 90) * 60000;

     const newStart = new Date(cursor);
     const newEnd = new Date(newStart.getTime() + durationMilli);
     dayCursor.set(dateKey, new Date(newEnd.getTime() + 15 * 60000));

     return {
       ...task,
       dateScheduled: dateKey,
       previewStart: newStart,
       previewEnd: newEnd,
     };
   });
 };

 const moveTask = (fromIndex: number, toIndex: number) => {
   if (fromIndex < 0 || fromIndex >= syncedTasks.length || toIndex < 0 || toIndex >= syncedTasks.length) return;
   vibrate(HAPTIC_PATTERNS.TICK);
   const newTasks = [...syncedTasks];
   const [moved] = newTasks.splice(fromIndex, 1);
   newTasks.splice(toIndex, 0, moved);
   const resequenced = resequencePreviewTimes(newTasks);
   setSyncedTasks(resequenced);
 };

 const onDragStart = (e: React.DragEvent, index: number) => {
 setDraggedItemIndex(index);
 e.dataTransfer.effectAllowed = "move";
 e.dataTransfer.setData("text/plain", `${index}`);
 };

 const onDragOver = (e: React.DragEvent, index: number) => {
 e.preventDefault();
 if (draggedItemIndex === null || draggedItemIndex === index) return;
 moveTask(draggedItemIndex, index);
 setDraggedItemIndex(index);
 };

 const onDragEnd = () => {
 setDraggedItemIndex(null);
 };

 const handleSaveSchedule = async () => {
    vibrate(HAPTIC_PATTERNS.TAP);
    setIsRescheduling(true);
    const syncStartedAtMs = Date.now();

    try {
      let token = await getAccessToken();
      if (!token) {
        try {
          token = await refreshGoogleToken();
        } catch (err) {
          console.warn("Silent token refresh skipped:", err);
        }
      }

      // Authoritative roadmap sync when active backlogPlan exists
      if (backlogPlan && backlogPlan.roadmap && backlogPlan.roadmap.length > 0) {
        let lastProgressUiAt = 0;
        const result = await syncScheduleWithRoadmap({
          backlogPlan,
          todos: todosRef.current,
          pendingTasks: pendingTasksRef.current,
          hasGoogleAuth: Boolean(token),
          syncOptions: {
            onProgress: (info) => {
              const nowMs = Date.now();
              if (info.phase === "verifying" || info.phase === "retrying" || nowMs - lastProgressUiAt >= 1200) {
                lastProgressUiAt = nowMs;
                setToastType("success");
                setToastMessage(info.message);
              }
            },
          },
        });
        if (result.abortedDueToFetchError) throw new Error(result.fetchError);
        const mergedFinalTodos = mergeSyncedTodosWithLatest(
          todosRef.current,
          result.finalTodos,
          syncStartedAtMs,
        );
        const mergedTodoIds = new Set(mergedFinalTodos.map((t) => String(t.id)));
        const mergedPendingTasks = mergeSyncedTodosWithLatest(
          pendingTasksRef.current,
          result.finalPendingTasks,
          syncStartedAtMs,
        ).filter((pt) => !mergedTodoIds.has(String(pt.id)));
        setTodos(mergedFinalTodos);
        setPendingTasks(mergedPendingTasks);
        await saveStateToCloudNow({
          todos: mergedFinalTodos,
          pendingTasks: mergedPendingTasks,
        });

        if (!token) {
          showToast("Schedule synced strictly to your roadmap locally!", "success");
        } else if (result.failedGoogleCount > 0) {
          const verifiedNote = result.verificationComplete && result.verifiedGoogleCount !== undefined
            ? `${result.verifiedGoogleCount}/${result.roadmapTaskCount} verified`
            : `${result.createdGoogleCount + result.keptGoogleCount}/${result.roadmapTaskCount}`;
          showToast(`Synced ${verifiedNote} events (${result.failedGoogleCount} pending — click Sync again to finish).`, "error");
        } else {
          const verifiedNote = result.verificationComplete && result.verifiedGoogleCount !== undefined
            ? `verified all ${result.verifiedGoogleCount}/${result.roadmapTaskCount}`
            : `synced ${result.roadmapTaskCount}`;
          showToast(`Successfully ${verifiedNote} roadmap tasks to Google Calendar!`, "success");
        }
        setIsRescheduling(false);
        return;
      }

      let allSuccess = true;
      const newTodos = [...todosRef.current];
      let hasLocalReorderChanges = false;
      const nowStamp = Date.now();

      for (const st of syncedTasks) {
        if (st.isDeleted || !st.previewStart || !st.previewEnd) continue;
        const nextStart = formatLocalISO(st.previewStart);
        const nextEnd = formatLocalISO(st.previewEnd);
        const nextDate = getLocalDateString(st.previewStart);
        const index = newTodos.findIndex((td) => td.id === st.id);
        if (index !== -1) {
          const existing = newTodos[index];
          if (
            existing.startTime !== nextStart ||
            existing.endTime !== nextEnd ||
            existing.dateScheduled !== nextDate
          ) {
            hasLocalReorderChanges = true;
            newTodos[index] = {
              ...existing,
              startTime: nextStart,
              endTime: nextEnd,
              dateScheduled: nextDate,
              durationMinutes: Math.max(1, Math.round((st.previewEnd.getTime() - st.previewStart.getTime()) / 60000)),
              updatedAt: nowStamp,
            };
          }
        }
      }

      const eventsToUpdate = syncedTasks
        .filter((t) => !t.isDeleted && t.calendarEventId && !t.calendarEventId.startsWith('local-') && t.previewStart && t.previewEnd)
        .map((t) => ({
              owner: t,
          eventId: t.calendarEventId!,
          startTime: t.previewStart!,
          endTime: t.previewEnd!,
        }));
      if (eventsToUpdate.length > 0 && token) {
        const updateSuccess = await rescheduleCalendarEvents(eventsToUpdate);
        if (!updateSuccess) allSuccess = false;
      }

      const eventsToCreate = syncedTasks.filter(
        (t) => !t.isDeleted && (!t.calendarEventId || t.calendarEventId.startsWith('local-')) && t.previewStart && t.previewEnd
      );

      if (token && eventsToCreate.length > 0) {
        const retryQueue: typeof eventsToCreate = [];
        for (const t of eventsToCreate) {
          try {
            const result = await createCalendarEventDirect(
              t.text,
              t.previewStart!,
              t.previewEnd!,
              t.type || 'Lecture',
              Boolean(t.completed),
              t.id, t.backlogPlanId,
            );
            if (result?.id && !result.id.startsWith('local-')) {
              const index = newTodos.findIndex((td) => td.id === t.id);
              if (index !== -1) {
                newTodos[index] = {
                  ...newTodos[index],
                  calendarEventId: result.id,
                  calendarSynced: true,
                  startTime: formatLocalISO(t.previewStart!),
                  endTime: formatLocalISO(t.previewEnd!),
                  dateScheduled: getLocalDateString(t.previewStart!),
                  updatedAt: Date.now(),
                };
              }
            } else {
              retryQueue.push(t);
            }
          } catch (err) {
            console.warn("Profile pass 1 create failed:", t.text, err);
            retryQueue.push(t);
          }
          await new Promise((resolve) => setTimeout(resolve, 220));
        }

        if (retryQueue.length > 0) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          for (const t of retryQueue) {
            try {
              const result = await createCalendarEventDirect(
                t.text,
                t.previewStart!,
                t.previewEnd!,
                t.type || 'Lecture',
                Boolean(t.completed),
                t.id, t.backlogPlanId,
              );
              if (result?.id && !result.id.startsWith('local-')) {
                const index = newTodos.findIndex((td) => td.id === t.id);
                if (index !== -1) {
                  newTodos[index] = {
                    ...newTodos[index],
                    calendarEventId: result.id,
                    calendarSynced: true,
                    startTime: formatLocalISO(t.previewStart!),
                    endTime: formatLocalISO(t.previewEnd!),
                    dateScheduled: getLocalDateString(t.previewStart!),
                    updatedAt: Date.now(),
                  };
                }
              } else {
                allSuccess = false;
              }
            } catch (err) {
              console.error("Failed to create event for backlog task", err);
              allSuccess = false;
            }
            await new Promise((resolve) => setTimeout(resolve, 260));
          }
        }
      }

      if (
        allSuccess &&
        !hasLocalReorderChanges &&
        (!token || (eventsToUpdate.length === 0 && eventsToCreate.length === 0))
      ) {
        showToast("No changes to apply.", "success");
        setIsRescheduling(false);
        return;
      }

        const tombstonedTodos = newTodos;
      const mergedFallbackTodos = mergeSyncedTodosWithLatest(
        todosRef.current,
        tombstonedTodos,
        syncStartedAtMs,
      );
      setTodos(mergedFallbackTodos);
      await saveStateToCloudNow({ todos: mergedFallbackTodos });

      if (!token) {
        showToast("Schedule updated locally!", "success");
      } else if (allSuccess) {
        showToast("Timeline applied successfully to Google Calendar!", "success");
      } else {
        showToast("Saved locally, but some changes were rate-limited by Google Calendar. Click Sync again to retry.", "error");
      }
    } catch (err: any) {
      console.error("Failed to save schedule:", err);
      showToast(err?.message || "Failed to save schedule. Please try again.", "error");
    } finally {
      setIsRescheduling(false);
    }
  };

 const handleSaveName = () => {
    vibrate(HAPTIC_PATTERNS.DOUBLE_TAP);
 if ((tempName || "").trim()) {
 setPlayerName((tempName || "").trim());
 }
 setIsEditing(false);
 };

  const rankInfo = getRankInfo(Number(level) || 1, targetExam);

  const activeSubjects = useMemo(
    () => (targetExam === 'NEET' ? ['Physics', 'Chemistry', 'Biology'] : ['Physics', 'Chemistry', 'Mathematics']),
    [targetExam]
  );

  // Calculate performance data from actual syllabus
  const performanceData = useMemo(() => {
    if (!syllabus || typeof syllabus !== 'object') {
      return activeSubjects.map((sub) => ({ subject: sub, chapter: 'No Data Yet', score: 0 }));
    }
    const data: { subject: string, chapter: string, score: number }[] = [];
    activeSubjects.forEach(sub => {
      const chapters = (syllabus as any)[sub];
      if (!Array.isArray(chapters)) return;

      const activeChapters = chapters.filter(c => c && (Number(c.pyq || 0) > 0 || Number(c.accuracy || 0) > 0 || Number(c.lectures || 0) > 0));

      activeChapters.forEach(chap => {
        const pyq = Number(chap?.pyq || 0);
        const acc = Number(chap?.accuracy || 0);
        const lec = Number(chap?.lectures || 0);
        const score = Math.round((pyq + acc + lec) / 3);
        const name = chap?.name || 'Chapter';
        data.push({
          subject: sub,
          chapter: name.length > 15 ? name.substring(0, 15) + '...' : name,
          score: Math.min(100, Math.max(0, score))
        });
      });
    });

    // If no data, provide some empty state or placeholders
    if (data.length === 0) {
      return activeSubjects.map((sub) => ({ subject: sub, chapter: 'No Data Yet', score: 0 }));
    }

    // Sort by score descending and take top 10 to avoid overcrowding
    return data.sort((a, b) => b.score - a.score).slice(0, 10);
  }, [syllabus, activeSubjects]);

const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

 const toggleExpand = (id: string, e: React.MouseEvent) => {
 e.stopPropagation();
 setExpandedIds(prev => ({...prev, [id]: !prev[id]}));
 };

 const handleDurationChange = (id: string, newDurationMin: number) => {
 const cappedDuration = Math.max(5, Math.min(1440, newDurationMin));
 setSyncedTasks(prev => prev.map(t => {
 if (t.id.toString() === id && t.previewStart) {
 return {
 ...t,
 previewEnd: new Date(t.previewStart.getTime() + cappedDuration * 60000)
 };
 }
 return t;
 }));
 };

 return (
 <div className="space-y-8 pb-12">
 <header>
 <h1 className="text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r dark:from-white dark:to-slate-500 from-slate-900 to-slate-600">
 PLAYER PROFILE
 </h1>
 <div className="dark:text-cyan-400 text-cyan-700 font-mono text-sm mt-1 flex items-center gap-2 group/profile w-max cursor-pointer">
 <motion.div whileHover={{ scale: 1.2, rotate: 15 }} className="relative">
 <User className="w-4 h-4 group-hover/profile:drop-shadow-md transition-all" />
 </motion.div>
 YOUR STATS & PERFORMANCE
 </div>
 </header>

 <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
 {/* Player Info Card */}
 <Card className="md:col-span-1 border-cyan-500/30 dark:bg-black bg-slate-50 relative overflow-hidden">
 <div className="absolute -top-12 -right-12 w-48 h-48 bg-cyan-500/10 rounded-full blur-[60px] pointer-events-none" />
 <CardContent className="p-8 flex flex-col items-center text-center space-y-6">
 <div className="relative group/avatar cursor-pointer">
 <motion.div 
 whileHover={{ scale: 1.1, rotate: 5 }} 
 transition={{ type: "tween", duration: 0.5 }} 
 className={`w-24 h-24 rounded-full bg-gradient-to-br from-cyan-500 to-purple-500 flex items-center justify-center border-4 border-black transition-all ${
 equippedAura && auraStyles[equippedAura] ? auraStyles[equippedAura] : 'shadow-md group-hover/avatar:shadow-md'
 }`}
 >
 <User className="w-12 h-12 dark:text-white text-slate-900 group-hover/avatar:scale-110 transition-transform" />
 </motion.div>
 <div className="absolute -bottom-2 -right-2 dark:bg-black bg-slate-50 rounded-full p-1 border border-cyan-500/50">
 <Trophy className="w-5 h-5 dark:text-amber-400 text-amber-700" />
 </div>
 </div>

 <div className="w-full">
 {isEditing ? (
 <div className="flex items-center gap-2">
 <Input
 value={tempName || ""}
 onChange={(e) => setTempName(e.target.value)}
 className="dark:bg-black bg-slate-50 border-cyan-500/50 text-center font-bold text-lg"
 autoFocus
 onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
 />
 <Button size="icon" variant="ghost" onClick={handleSaveName} className="dark:text-green-400 text-green-700 hover:dark:text-green-300 dark:text-green-400 text-green-700 hover:bg-green-400/10">
 <Check className="w-5 h-5" />
 </Button>
 </div>
 ) : (
 <div className="flex flex-col items-center">
 <div className="flex items-center justify-center gap-2 group cursor-pointer" onClick={() => setIsEditing(true)}>
 <h2 className="text-2xl font-black dark:text-white text-slate-900">{playerName}</h2>
 <Edit2 className="w-4 h-4 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity" />
 </div>
 {equippedTitle && (
 <motion.span 
 initial={{ opacity: 0, scale: 0.9 }}
 animate={{ opacity: 1, scale: 1 }}
 className="px-2.5 py-0.5 bg-cyan-950/80 border border-cyan-500/30 dark:text-cyan-400 text-cyan-700 rounded text-[9px] font-mono tracking-widest uppercase font-bold mt-1 shadow-md"
 >
 🏆 {equippedTitle}
 </motion.span>
 )}
 </div>
 )}
 <div className="flex flex-col items-center gap-1 mt-2">
 <div className={`px-3 py-1 rounded-md border ${rankInfo.bg} ${rankInfo.border} flex items-center gap-2 inline-flex`}>
 <Shield className={`w-4 h-4 ${rankInfo.color}`} />
 <span className={`text-xs font-bold ${rankInfo.color}`}>Rank {rankInfo.rank}</span>
 </div>
 <p className={`text-sm font-bold mt-1 ${rankInfo.color}`}>{rankInfo.title}</p>
 <p className="text-xs font-mono dark:text-slate-400 text-slate-600 mt-1 flex items-center gap-1.5">
   <span>Level {isMaxLevel ? 100 : level}</span>
   {isMaxLevel && (
     <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">MAX</span>
   )}
 </p>
 </div>
 </div>

 <div className="w-full grid grid-cols-2 gap-4 pt-4 border-t dark:border-white/10 border-black/10 mt-4 mb-4">
 <div className="text-center">
 <span className="text-xs font-bold dark:text-slate-400 text-slate-600 uppercase tracking-wider block mb-1">Total XP</span>
 <span className="text-xl font-black dark:text-cyan-400 text-cyan-700 font-mono">{xp.toLocaleString()}</span>
 </div>
 <div className="text-center">
 <span className="text-xs font-bold dark:text-slate-400 text-slate-600 uppercase tracking-wider block mb-1">Streak</span>
 <span className="text-xl font-black dark:text-amber-400 text-amber-700 font-mono flex items-center justify-center gap-1">
 {streakDays} <Zap className="w-4 h-4" />
 </span>
 </div>
 </div>
 <button
   type="button"
   onClick={() => setShowVaultModal(true)}
   className={`w-full min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border transition cursor-pointer ${
     isMaxLevel
       ? 'bg-amber-400/20 hover:bg-amber-400/30 border-amber-400/50 text-amber-700 dark:text-amber-300'
       : 'bg-slate-500/10 hover:bg-slate-500/20 border-slate-500/25 text-slate-700 dark:text-slate-300'
   }`}
 >
   <Trophy className="w-4 h-4" />
   <span>{isMaxLevel ? 'Open Ascension Vault' : 'Day-1 Time Capsule'}</span>
 </button>
 </CardContent>
 </Card>

 {/* Performance Graph Card */}
 <Card className="md:col-span-2 border-purple-500/30 dark:bg-black bg-slate-50 relative overflow-hidden">
 <div className="absolute -top-16 -left-16 w-64 h-64 bg-purple-500/10 rounded-full blur-[80px] pointer-events-none" />
 <CardHeader>
 <CardTitle className="flex items-center gap-2 dark:text-purple-400 text-purple-700">
 <Target className="w-5 h-5" />
 Chapter Mastery
 </CardTitle>
 <p className="text-sm dark:text-slate-400 text-slate-600">Your top performing chapters based on lectures, practice, and accuracy.</p>
 </CardHeader>
 <CardContent>
 <div className="h-80 w-full mt-4">
 <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
 <BarChart data={performanceData} margin={{ top: 20, right: 30, left: 0, bottom: 60 }}>
 <XAxis 
 dataKey="chapter" 
 stroke="#475569" 
 tick={{ fill: '#94a3b8', fontSize: 12 }}
 angle={-45}
 textAnchor="end"
 interval={0}
 />
 <YAxis 
 stroke="#475569" 
 tick={{ fill: '#94a3b8', fontSize: 12 }}
 domain={[0, 100]}
 />
 <Tooltip 
 cursor={{ fill: 'rgba(255,255,255,0.05)' }}
 contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px', color: '#f8fafc' }}
 itemStyle={{ color: '#c084fc', fontWeight: 'bold' }}
 />
 <Bar dataKey="score" radius={[4, 4, 0, 0]}>
 {performanceData.map((entry, index) => (
 <Cell key={`cell-${index}`} fill={
 entry.subject === 'Physics' ? '#3b82f6' : 
 entry.subject === 'Chemistry' ? '#10b981' : 
 entry.subject === 'Biology' ? '#f59e0b' :
 '#8b5cf6'
 } />
 ))}
 </Bar>
 </BarChart>
 </ResponsiveContainer>
 </div>
 <div className="flex flex-wrap justify-center gap-6 mt-6">
 <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-blue-500"></div><span className="text-xs dark:text-slate-400 text-slate-600">Physics</span></div>
 <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-emerald-500"></div><span className="text-xs dark:text-slate-400 text-slate-600">Chemistry</span></div>
 {targetExam === 'NEET' ? (
   <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-amber-500"></div><span className="text-xs dark:text-slate-400 text-slate-600">Biology</span></div>
 ) : (
   <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-purple-500"></div><span className="text-xs dark:text-slate-400 text-slate-600">Mathematics</span></div>
 )}
 </div>
 </CardContent>
 </Card>

 {/* Google Calendar & Account Integration Card */}
 <Card id="profile-calendar-integration" className="md:col-span-3 border-sky-500/30 dark:bg-black bg-slate-50 relative overflow-hidden mt-6 transition-all">
   <div className="absolute -top-16 -right-16 w-64 h-64 bg-sky-500/10 rounded-full blur-[80px] pointer-events-none" />
   <CardHeader>
     <div className="flex items-center justify-between">
       <CardTitle className="flex items-center gap-2 text-sky-600 dark:text-sky-400">
         <Calendar className="w-5 h-5" />
         Google Account & Calendar Integration
       </CardTitle>
       {firebaseUser && hasToken ? (
         <div className="flex items-center gap-2 px-3 py-1 bg-emerald-500/10 border border-emerald-500/30 rounded-full">
           <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
           <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">Connected</span>
         </div>
       ) : (
         <div className="flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/30 rounded-full">
           <div className="w-2 h-2 rounded-full bg-amber-500" />
           <span className="text-xs font-bold text-amber-600 dark:text-amber-400 font-mono">{firebaseUser ? 'Calendar Off' : 'Not Connected'}</span>
         </div>
       )}
     </div>
     <p className="text-sm dark:text-slate-400 text-slate-600">
       Sync your study schedule directly with Google Calendar and preview synced events in real time.
     </p>
   </CardHeader>
   <CardContent className="space-y-6">
     {/* Account Info & Actions */}
     <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-slate-100 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 gap-4">
       {firebaseUser ? (
         <div className="flex items-center gap-3">
           {firebaseUser.photoURL ? (
             <img src={firebaseUser.photoURL} alt="User" className="w-10 h-10 rounded-full border border-sky-500/40" />
           ) : (
             <div className="w-10 h-10 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center font-bold">
               {firebaseUser.displayName?.charAt(0) || 'G'}
             </div>
           )}
           <div>
             <p className="font-bold text-sm dark:text-white text-slate-900">{firebaseUser.displayName || 'Google User'}</p>
             <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">{firebaseUser.email}</p>
           </div>
         </div>
       ) : (
         <div>
           <p className="font-bold text-sm dark:text-white text-slate-900">Sign in to sync your study schedule</p>
           <p className="text-xs text-slate-500 dark:text-slate-400">Connect Google Calendar to automatically add study lectures and tasks.</p>
         </div>
       )}

       <div className="flex items-center gap-3 w-full sm:w-auto">
         {firebaseUser ? (
           <div className="flex flex-wrap items-center gap-2">
             <Button
               variant="outline"
               onClick={() => openPassModal(
                 entitlement.isActive && entitlement.plan === 'lifetime'
                   ? 'You own Lifetime Founding Access — all Pro features and full roadmaps (up to 2 yrs) are unlocked forever.'
                   : 'Upgrade to ₹99 Lifetime for full Tracker 360 roadmaps (up to 2 yrs) and forever access.'
               )}
               className={`text-xs font-bold font-mono ${
                 entitlement.isActive
                   ? 'border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10'
                   : 'border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-200 hover:bg-amber-500/25'
               }`}
             >
               {entitlement.isActive ? formatPassLabel(entitlement) : `Unlock · ₹${PASS_PLANS.pass_30d.amountInr}/₹${PASS_PLANS.lifetime.amountInr}`}
             </Button>
             <Button
               variant="outline"
               disabled={isPushingData}
               onClick={async () => {
                 if (!hasCloudSync) {
                   openPassModal('Cloud Sync unlocks with a ₹9 30-Day Trial or ₹99 Lifetime Founding Pass.');
                   return;
                 }
                 setIsPushingData(true);
                 try {
                   const ok = await saveStateToCloudNow();
                   if (ok) {
                     setToastType('success');
                     setToastMessage("Data successfully pushed to Firestore!");
                   } else {
                     setToastType('error');
                     setToastMessage("Could not push data to Firestore. Check connection.");
                   }
                 } catch (e: any) {
                   setToastType('error');
                   setToastMessage(e?.message || 'Sync error');
                 } finally {
                   setIsPushingData(false);
                 }
               }}
               className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-xs font-bold font-mono"
             >
                 {isPushingData ? (
                   <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                 ) : !hasCloudSync ? (
                   <LockIcon className="w-3.5 h-3.5 mr-1.5" />
                 ) : (
                   <CloudUpload className="w-4 h-4 mr-1.5" />
                 )}
                 {isPushingData ? "Pushing..." : "Push to Cloud"}
               </Button>
               <Button
                 variant="outline"
                 disabled={isRestoringData}
                 onClick={async () => {
                   if (!hasCloudSync) {
                     openPassModal('Cloud Sync unlocks with a ₹9 30-Day Trial or ₹99 Lifetime Founding Pass.');
                     return;
                   }
                   setIsRestoringData(true);
                 try {
                   const res = await forceFetchAndRestoreFromCloud();
                   if (res.success) {
                     setToastType('success');
                     setToastMessage(res.message);
                   } else {
                     setToastType('error');
                     setToastMessage(res.message);
                   }
                 } catch (e: any) {
                   setToastType('error');
                   setToastMessage(e?.message || 'Restore error');
                 } finally {
                   setIsRestoringData(false);
                 }
               }}
               className="border-cyan-500/40 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 text-xs font-bold font-mono"
             >
               {isRestoringData ? (
                 <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
               ) : !hasCloudSync ? (
                 <LockIcon className="w-3.5 h-3.5 mr-1.5" />
               ) : (
                 <CloudDownload className="w-4 h-4 mr-1.5" />
               )}
               {isRestoringData ? "Fetching..." : "Fetch Cloud Data"}
             </Button>
             <Button
               variant="outline"
               onClick={handleLogout}
               className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-red-500/10 hover:text-red-500 hover:border-red-500/30 text-xs font-bold font-mono"
             >
               <LogOut className="w-4 h-4 mr-2" />
               Disconnect
             </Button>
           </div>
         ) : (
           <Button
             onClick={handleLogin}
             disabled={isLoggingIn}
             className="bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs shadow-md font-mono"
           >
             {isLoggingIn ? (
               <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
             ) : (
               <Calendar className="w-4 h-4 mr-2" />
             )}
             {isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
           </Button>
         )}
       </div>
     </div>

     {/* Sync Action & Live Preview */}
     <div className="space-y-4">
       <div className="flex items-center justify-between">
         <h4 className="text-sm font-bold dark:text-slate-200 text-slate-800 flex items-center gap-2">
           <Clock className="w-4 h-4 text-sky-500" />
           Calendar Events Preview & Sync
         </h4>
         <Button
           size="sm"
           onClick={handleSaveSchedule}
           disabled={isRescheduling}
           className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold font-mono"
         >
           {isRescheduling ? <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" />}
           Sync Schedule Now
         </Button>
       </div>

       {/* List of Synced Tasks */}
       <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
         {syncedTasks.length === 0 ? (
           <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
             No tasks scheduled in calendar yet. Add tasks from the Dashboard to preview them here.
           </div>
         ) : (
           syncedTasks.map((task, index) => (
             <div
               key={task.id}
               draggable
               onDragStart={(e) => onDragStart(e, index)}
               onDragOver={(e) => onDragOver(e, index)}
               onDragEnd={onDragEnd}
               className={`p-3 bg-white dark:bg-slate-900 border ${draggedItemIndex === index ? 'border-sky-500 ring-2 ring-sky-500/30 scale-[0.99] shadow-lg opacity-80' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'} rounded-lg flex items-center justify-between text-xs transition-all cursor-grab active:cursor-grabbing select-none`}
             >
               <div className="flex items-center gap-3 min-w-0">
                 <div className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
                   <GripVertical className="w-4 h-4" />
                 </div>
                 <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${task.completed ? 'bg-emerald-500' : 'bg-sky-500'}`} />
                 <div className="min-w-0">
                   <p className={`font-medium truncate ${task.completed ? 'line-through text-slate-400' : 'dark:text-white text-slate-900'}`}>
                     {task.text}
                   </p>
                   <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                     {task.subject || 'General'} • {task.previewStart ? safeFormatDate(task.previewStart, 'MMM d, h:mm a') : 'Not scheduled'}
                   </span>
                 </div>
               </div>
               <div className="flex items-center gap-1.5 shrink-0 ml-2">
                 <button
                   type="button"
                   title="Move up"
                   disabled={index === 0}
                   onClick={(e) => {
                     e.stopPropagation();
                     moveTask(index, index - 1);
                   }}
                   className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 disabled:pointer-events-none rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                 >
                   <ChevronUp className="w-3.5 h-3.5" />
                 </button>
                 <button
                   type="button"
                   title="Move down"
                   disabled={index === syncedTasks.length - 1}
                   onClick={(e) => {
                     e.stopPropagation();
                     moveTask(index, index + 1);
                   }}
                   className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 disabled:pointer-events-none rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                 >
                   <ChevronDown className="w-3.5 h-3.5" />
                 </button>
                 {task.calendarSynced &&
                   task.calendarEventId &&
                   !String(task.calendarEventId).startsWith("local-") && (
                   <span className="px-2 py-0.5 bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 rounded text-[10px] font-mono font-bold">
                     Synced
                   </span>
                 )}
               </div>
             </div>
           ))
         )}
       </div>
     </div>
   </CardContent>
 </Card>

 {/* Achievements Card */}
 <Card className="md:col-span-3 border-amber-500/30 dark:bg-black bg-slate-50 relative overflow-hidden mt-6">
 <div className="absolute -top-16 -right-16 w-64 h-64 bg-amber-500/5 rounded-full blur-[80px] pointer-events-none" />
 <CardHeader>
 <CardTitle className="flex items-center gap-2 dark:text-amber-400 text-amber-700">
 <Trophy className="w-5 h-5" />
 Achievements & Prestige Badges
 </CardTitle>
 <p className="text-sm dark:text-slate-400 text-slate-600">Unlock premium milestones and equip prestige player titles or glowing status custom auras.</p>
 </CardHeader>
 <CardContent>
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
 {badges.map((b) => {
 const isEquipped = equippedTitle === b.rewardTitle;
 const isAuraEquipped = b.auraId ? equippedAura === b.auraId : false;

 return (
 <motion.div 
 key={b.id}
 whileHover={{ y: -4 }}
 className={`p-4 rounded-xl border relative flex flex-col justify-between overflow-hidden transition-all duration-300 ${
 b.unlocked 
 ? `dark:bg-slate-900 bg-white dark:border-slate-700 border-slate-300 shadow-lg` 
 : 'bg-slate-950/40 border-slate-900 opacity-60'
 }`}
 >
 {!b.unlocked && (
 <div className="absolute top-2 right-2 bg-slate-950 p-1 rounded-full border dark:border-slate-800 border-slate-200">
 <LockIcon className="w-3 h-3 text-slate-500" />
 </div>
 )}

 <div>
 {/* Badge Icon Header */}
 <div className="flex items-center gap-3 mb-3">
 <span className={`text-3xl filter ${b.unlocked ? 'drop-shadow-md' : 'grayscale'}`}>
 {b.icon}
 </span>
 <div>
 <h4 className="font-bold text-sm dark:text-white text-slate-900 tracking-wide">{b.name}</h4>
 <span className="text-[10px] dark:text-slate-400 text-slate-600 font-mono block leading-none mt-0.5">{b.requirementTxt}</span>
 </div>
 </div>

 <p className="text-xs dark:text-slate-300 text-slate-600 mb-4 font-normal leading-relaxed">{b.description}</p>
 </div>

 <div className="space-y-3 pt-3 border-t dark:border-white/5 border-black/5">
 {/* Milestone tracking progress bar */}
 {b.targetCount !== undefined && b.percent !== undefined && (
 <div className="space-y-1">
 <div className="flex items-center justify-between text-[10px] font-mono">
 <span className="dark:text-slate-400 text-slate-600">Progress</span>
 <span className="dark:text-cyan-400 text-cyan-700 font-bold">{b.currentCount} / {b.targetCount}</span>
 </div>
 <div className="w-full h-1 dark:bg-black bg-slate-50 rounded-full overflow-hidden">
 <div className="h-full bg-cyan-400 transition-all duration-500" style={{ width: `${b.percent}%` }} />
 </div>
 </div>
 )}

 {b.unlocked ? (
 <div className="flex flex-col gap-1.5">
 {b.rewardTitle && (
 <Button 
 size="sm"
 variant="outline"
 onClick={() => {
 if (isEquipped) {
 setEquippedTitle(""); // Unequip
 } else {
 setEquippedTitle(b.rewardTitle);
 }
 }}
 className={`h-7 text-[10px] font-bold tracking-widest uppercase font-mono transition-all w-full ${
 isEquipped 
 ? 'bg-amber-500 text-black border-amber-400 hover:bg-amber-400 hover:text-black shadow-md'
 : 'dark:bg-black bg-slate-50 dark:text-slate-300 text-slate-700 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-900'
 }`}
 >
 {isEquipped ? '✓ Equipped' : 'Equip Title'}
 </Button>
 )}

 {b.auraId && (
 <Button 
 size="sm"
 variant="outline"
 onClick={() => {
 if (isAuraEquipped) {
 setEquippedAura(""); // Unequip
 } else {
 setEquippedAura(b.auraId);
 }
 }}
 className={`h-7 text-[10px] font-bold tracking-widest uppercase font-mono transition-all w-full ${
 isAuraEquipped 
 ? 'bg-cyan-500 text-black border-cyan-400 hover:bg-cyan-400 hover:text-black shadow-md'
 : 'dark:bg-black bg-slate-50 dark:text-slate-300 text-slate-700 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-900'
 }`}
 >
 {isAuraEquipped ? '❇ Active Glow' : 'Equip Aura'}
 </Button>
 )}
 </div>
 ) : (
 <div className="text-center py-1">
 <span className="text-[10px] font-mono text-slate-500 font-bold uppercase tracking-widest">Locked</span>
 </div>
 )}
 </div>
 </motion.div>
 );
 })}
 </div>
 </CardContent>
 </Card>

 {/* Danger Zone: Hard Reset */}
 <Card className="md:col-span-3 border-rose-500/30 dark:bg-black bg-slate-50 relative overflow-hidden mt-6">
 <CardHeader>
 <CardTitle className="flex items-center gap-2 dark:text-rose-400 text-rose-700">
 <Shield className="w-5 h-5" />
 Danger Zone
 </CardTitle>
 <p className="text-sm dark:text-slate-400 text-slate-600">Irreversible, destructive actions. Proceed with extreme caution.</p>
 </CardHeader>
 <CardContent>
 <div className="flex flex-col md:flex-row items-start md:items-center justify-between p-4 bg-rose-500/10 dark:bg-rose-950/20 rounded-xl border border-rose-500/30 dark:border-rose-900/50 gap-4">
 <div className="space-y-2 flex-1">
 <h3 className="dark:text-rose-100 text-rose-800 font-bold tracking-wide">Factory Reset Profile</h3>
 <p className="text-sm dark:text-rose-400 text-rose-700">Deletes this profile’s data and, when signed in, the account and its cloud record. Other profiles and Google Calendar events stay intact. Type DELETE below, then press and hold for 20 seconds.</p>
 <Input
   value={resetConfirmText}
   onChange={(e) => setResetConfirmText(e.target.value)}
   placeholder="Type DELETE to unlock reset"
   aria-label="Type DELETE to confirm factory reset"
   className="max-w-xs dark:bg-black/60 bg-white border-rose-500/40 font-mono text-sm"
 />
 </div>
 <button
 disabled={!canTriggerReset}
 onPointerDown={startResetTimer}
 onPointerUp={cancelResetTimer}
 onPointerLeave={cancelResetTimer}
 onPointerCancel={cancelResetTimer}
 onTouchCancel={cancelResetTimer}
 onBlur={cancelResetTimer}
 onKeyDown={(e) => {
   if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
     e.preventDefault();
     startResetTimer();
   }
 }}
 onKeyUp={(e) => {
   if (e.key === ' ' || e.key === 'Enter') cancelResetTimer();
 }}
 className={`relative overflow-hidden border-2 uppercase font-black rounded-md font-mono select-none px-4 sm:px-6 py-3 transition-colors shadow-md text-xs sm:text-sm ${
   canTriggerReset
     ? 'bg-rose-950 border-rose-600 text-rose-200 cursor-pointer'
     : 'bg-slate-200 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-500 cursor-not-allowed opacity-60'
 }`}
 >
 <div 
 className="absolute inset-0 bg-rose-600 origin-left transition-transform duration-100 ease-linear"
 style={{ transform: `scaleX(${resetProgress / 100})` }}
 />
 <span className={`relative z-10 flex items-center justify-center gap-2 ${resetProgress > 0 ? "text-white" : ""}`}>
 <Shield className="w-4 h-4" />
 {resetProgress > 0 ? `HOLD: ${Math.floor(resetProgress)}% (${Math.max(0, 20 - resetProgress * 0.2).toFixed(1)}s)` : "NUKE ACCOUNT DATA (20s)"}
 </span>
 </button>
 </div>
 </CardContent>
 </Card>
 </div>
 <AnimatePresence>
 {toastMessage && (
 <motion.div
 initial={{ opacity: 0, y: 50, x: 20 }}
 animate={{ opacity: 1, y: 0, x: 0 }}
 exit={{ opacity: 0, y: 50, x: 20, scale: 0.9 }}
 transition={{ type: "spring", stiffness: 300, damping: 25 }}
 className={`fixed bottom-4 md:bottom-10 right-4 md:right-10 z-[100] max-w-sm dark:bg-slate-900/90 bg-white border shadow-xl rounded-xl p-4 flex gap-4 pr-10 ${
 toastType === 'success' 
 ? 'border-emerald-500/50 shadow-md' 
 : 'border-rose-500/50 shadow-md'
 }`}
 >
 <div className="flex-shrink-0">
 <div className={`w-10 h-10 rounded-full flex items-center justify-center relative ${
 toastType === 'success' ? 'bg-emerald-500/20' : 'bg-rose-500/20'
 }`}>
 {toastType === 'success' ? (
 <CheckCircle2 className="w-5 h-5 dark:text-emerald-400 text-emerald-700" />
 ) : (
 <AlertTriangle className="w-5 h-5 dark:text-rose-400 text-rose-700" />
 )}
 {toastType !== 'success' && (
 <>
 <div className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full animate-ping" />
 <div className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full border-2 border-slate-900" />
 </>
 )}
 </div>
 </div>
 <div className="flex flex-col justify-center">
 <h4 className={`font-bold uppercase tracking-widest text-xs mb-1 flex items-center gap-2 ${
 toastType === 'success' ? 'dark:text-emerald-400 text-emerald-700' : 'dark:text-rose-400 text-rose-700'
 }`}>
 {toastType === 'success' ? 'Success' : 'Alert'}
 </h4>
 <p className="dark:text-slate-300 text-slate-600 text-sm leading-relaxed font-medium">
 {toastMessage}
 </p>
 </div>
 <button 
 onClick={() => setToastMessage("")}
 className="absolute top-2 right-2 p-1 text-slate-500 hover:dark:text-white text-slate-900 transition-colors"
 >
 ×
 </button>
 </motion.div>
 )}
 </AnimatePresence>
 {showVaultModal && (
   <Suspense fallback={null}>
     <Level100VaultModal
       isOpen={showVaultModal}
       onClose={() => setShowVaultModal(false)}
       playerName={playerName || 'Aspirant'}
       level={isMaxLevel ? 100 : level}
       xp={xp}
       streakDays={streakDays}
       questionsSolved={questionsSolved}
       targetExam={targetExam}
       history={history as Array<{ date?: string; hoursStudied?: number; completedTasks?: unknown[] }>}
       syllabus={syllabus as Record<string, Array<{ pyq?: number; accuracy?: number; lectures?: number }>>}
     />
   </Suspense>
 )}
 </div>
 );
});

export default Profile;
