import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { CheckSquare, Activity, Target, Plus, Trash2, Shield, Moon, Smartphone, Clock, Sparkles, Flame } from 'lucide-react';
import { useAppContext, MonthlyGoal, Habit, Todo, generateUniqueTaskId, getLogicalDate, getStandardDateKey, isSameLogicalDay } from '../context/AppContext';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { TourStep, useTour } from '@/components/TourGuide';
import { useIsDesktopWorkspace } from '@/hooks/useIsDesktopWorkspace';
import { useEntitlement } from '@/context/EntitlementContext';
import { buildLifeOsSyncPayload } from '@/lib/lifeos/mapper';
import type { LifeOsAction, LifeOsProgressSnapshot } from '@/lib/lifeos/types';
import {
  getLifeOsStorageKey,
  getLifeOsSummaryKey,
  mergeLifeOsProgressIntoSummary,
  readStoredLifeOsProgress,
} from '@/lib/lifeos/progress';
import { LifeOsPortalGate } from '@/components/lifeos/LifeOsPortalGate';
import { LifeOsWorkspaceOverlay } from '@/components/lifeos/LifeOsWorkspaceOverlay';
import { processCanonicalTaskToggle } from '@/lib/taskContract';
import { createCalendarEventDirect } from '@/lib/calendar';
import { getAccessTokenSync } from '@/lib/firebase';
import { getActiveStorageNamespace, profileSessionKey } from '@/lib/utils';
import { useCallback, useRef } from 'react';

const Protocols = React.memo(function Protocols() {
 const { 
 monthlyGoals: allGoals, setMonthlyGoals,
 habits: allHabits, setHabits,
 lifeMetrics, setLifeMetrics,
 history, setHistory,
 class11EndDate,
 backlogPlan,
 totalXpGoal,
 xp,
 xpGainedToday,
 isLoaded,
 playerName,
 todos,
 setTodos,
 loggedTasksToday,
 setLoggedTasksToday,
 pendingTasks,
 setPendingTasks,
 practiceSessions,
 hoursStudiedToday,
 streakDays,
 lastStudyDate,
 syllabus,
 setSyllabus,
 ongoingChapters,
 scheduleProfile,
 notificationSettings,
 targetExam,
 dailyGoalHours,
 appStartDate,
 addXp,
 updateTask,
 logFocusSession,
 saveStateToCloudNow,
 firebaseUser,
 hasToken,
 } = useAppContext();

 const isDesktopWorkspace = useIsDesktopWorkspace();
 const { canAccess, openPassModal } = useEntitlement();
 const hasLifeOsAccess = canAccess('life_os');
 const [isLifeOsOpen, setIsLifeOsOpen] = useState(false);
 const [lifeOsInitialView, setLifeOsInitialView] = useState<string>('today');

 useEffect(() => {
   if ((!isDesktopWorkspace || !hasLifeOsAccess) && isLifeOsOpen) {
     setIsLifeOsOpen(false);
   }
 }, [isDesktopWorkspace, hasLifeOsAccess, isLifeOsOpen]);

 const activeNamespace = useMemo(() => {
   if (firebaseUser?.uid) return firebaseUser.uid;
   return getActiveStorageNamespace() || 'guest';
 }, [firebaseUser?.uid]);

 const awardedFocusIdsRef = useRef<Set<string>>(new Set());
 const createdFromLifeOsRef = useRef<Map<string, string>>(new Map());
 useEffect(() => {
   try {
     const key = profileSessionKey('lifeos_awarded_focus_ids', activeNamespace);
     const raw = sessionStorage.getItem(key);
     const parsed = raw ? JSON.parse(raw) : [];
     awardedFocusIdsRef.current = new Set(Array.isArray(parsed) ? parsed.map(String) : []);
   } catch {
     awardedFocusIdsRef.current = new Set();
   }
   try {
     const linkKey = profileSessionKey('lifeos_linked_todos', activeNamespace);
     const rawLinks = sessionStorage.getItem(linkKey);
     const parsedLinks = rawLinks ? JSON.parse(rawLinks) : {};
     createdFromLifeOsRef.current = new Map(
       parsedLinks && typeof parsedLinks === 'object' ? Object.entries(parsedLinks).map(([k, v]) => [String(k), String(v)]) : [],
     );
   } catch {
     createdFromLifeOsRef.current = new Map();
   }
 }, [activeNamespace]);

 const { activeStep } = useTour();
 void activeStep;

 const [newGoalText, setNewGoalText] = useState('');
 const [newHabitName, setNewHabitName] = useState('');

  const todosRef = useRef(todos);
  todosRef.current = todos;
  const syllabusRef = useRef(syllabus);
  syllabusRef.current = syllabus;
  const activeUidRef = useRef<string | null>(firebaseUser?.uid || null);
  activeUidRef.current = firebaseUser?.uid || null;
  const [dateTick, setDateTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setDateTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const habits = allHabits.filter(h => !h.isDeleted);
  const monthlyGoals = allGoals.filter(g => !g.isDeleted);
  const currentLogicalDate = useMemo(() => getLogicalDate(), [dateTick]);
 const todayDateKey = useMemo(() => getStandardDateKey(currentLogicalDate), [currentLogicalDate]);
 const currentDay = currentLogicalDate.getDate();
 const currentMonthKey = useMemo(() => {
   const y = currentLogicalDate.getFullYear();
   const m = String(currentLogicalDate.getMonth() + 1).padStart(2, '0');
   return `${y}-${m}`;
 }, [currentLogicalDate]);
 const daysInMonth = useMemo(() => {
   return new Date(currentLogicalDate.getFullYear(), currentLogicalDate.getMonth() + 1, 0).getDate();
 }, [currentLogicalDate]);

 // Dynamic DST-safe calculation for remaining days using class11EndDate, backlogPlan deadline, or +180d fallback
 const daysLeft = useMemo(() => {
   const todayUtc = Date.UTC(
     currentLogicalDate.getFullYear(),
     currentLogicalDate.getMonth(),
     currentLogicalDate.getDate(),
     12,
     0,
     0,
   );
   const rawTarget = class11EndDate || backlogPlan?.settings?.deadlineDate;
   if (rawTarget) {
     const match = String(rawTarget).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
     let targetUtc = NaN;
     if (match) {
       targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
     } else {
       const parsed = new Date(rawTarget);
       if (!isNaN(parsed.getTime())) {
         targetUtc = Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0);
       }
     }
     if (Number.isFinite(targetUtc)) {
       const diff = Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
       if (diff >= 1) return Math.min(730, diff);
     }
   }
   return 180;
 }, [class11EndDate, backlogPlan?.settings?.deadlineDate, currentLogicalDate]);

 // Target daily hours bounded realistically to [8, 14] hrs/day
 const autoTargetDailyHours = useMemo(() => {
   const safeGoal = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800000;
   const safeXp = Number.isFinite(xp) ? xp : 0;
   const safeToday = Number.isFinite(xpGainedToday) ? xpGainedToday : 0;
   const remainingXp = Math.max(0, safeGoal - (safeXp - safeToday));
   if (remainingXp <= 0) return 0;
   const calculatedHours = remainingXp / Math.max(1, daysLeft) / 300;
   if (!Number.isFinite(calculatedHours)) return 8;
   return Math.min(14, Math.max(1, Math.round(calculatedHours)));
 }, [totalXpGoal, xp, xpGainedToday, daysLeft]);

 const handleApplyAutoGoal = () => {
   const examLabel = targetExam || 'JEE/NEET';
   const autoGoalText = `Complete ${autoTargetDailyHours} Hours of Focused ${examLabel} Study Daily (${daysLeft} Days Remaining)`;
   setMonthlyGoals((prev) => {
     if (prev.some((g) => !g.isDeleted && g.text.includes(`${autoTargetDailyHours} Hours`))) return prev;
     const newGoal: MonthlyGoal = {
       id: Date.now().toString(),
       text: autoGoalText,
       completed: false,
     };
     return [newGoal, ...prev];
   });
 };

 // --- Monthly Goals Handlers ---
 const handleAddGoal = (e: React.FormEvent) => {
 e.preventDefault();
 const trimmed = (newGoalText || "").trim();
 if (!trimmed) return;
 const newGoal: MonthlyGoal = {
 id: Date.now().toString(),
 text: trimmed,
 completed: false
 };
 setMonthlyGoals((prev) => [...prev, newGoal]);
 setNewGoalText('');
 };

 const toggleGoal = (id: string) => {
 setMonthlyGoals((prev) =>
   prev.map((g) => (g.id === id ? { ...g, completed: !g.completed, updatedAt: Date.now() } : g)),
 );
 };

 const deleteGoal = (id: string) => {
 const now = Date.now();
    setMonthlyGoals(prev => prev.map(g => g.id === id ? { ...g, isDeleted: true, deletedAt: now, updatedAt: now } : g));
 };

 // --- Habit Tracker Handlers ---
 const handleAddHabit = (e: React.FormEvent) => {
 e.preventDefault();
 const trimmed = (newHabitName || "").trim();
 if (!trimmed) return;
 const newHabit: Habit = {
 id: Date.now().toString(),
 name: trimmed,
 completedDays: [],
 monthKey: currentMonthKey,
 };
 setHabits((prev) => [...prev, newHabit]);
 setNewHabitName('');
 };

 const toggleHabitDay = (habitId: string, day: number) => {
 if (day > currentLogicalDate.getDate()) return;
 setHabits((prev) =>
   prev.map((h) => {
     if (h.id === habitId) {
       const activeDays = h.monthKey && h.monthKey !== currentMonthKey ? [] : h.completedDays || [];
       const isCompleted = activeDays.includes(day);
       const newCompletedDays = isCompleted
         ? activeDays.filter((d) => d !== day)
         : [...activeDays, day];
       return { ...h, completedDays: newCompletedDays, monthKey: currentMonthKey, updatedAt: Date.now() };
     }
     return h;
   }),
 );
 };

 const deleteHabit = (id: string) => {
 const now = Date.now();
    setHabits(prev => prev.map(h => h.id === id ? { ...h, isDeleted: true, deletedAt: now, updatedAt: now } : h));
 };

 // --- Life Metrics Handlers ---

 const todayMetric = useMemo(() => {
  return lifeMetrics.find(m => m.date ? isSameLogicalDay(m.date, todayDateKey) : false);
  }, [lifeMetrics, todayDateKey]);

 const [sleepInputVal, setSleepInputVal] = useState<string>('');
 const [screenInputVal, setScreenInputVal] = useState<string>('');

 useEffect(() => {
   const s = todayMetric?.sleep;
   if (typeof s === "number" && !isNaN(s) && s >= 0) {
     setSleepInputVal(String(s));
   } else {
     setSleepInputVal("");
   }
   const sc = todayMetric?.screenTime;
   if (typeof sc === "number" && !isNaN(sc) && sc >= 0) {
     setScreenInputVal(String(sc));
   } else {
     setScreenInputVal("");
   }
 }, [todayMetric?.sleep, todayMetric?.screenTime]);

 const updateMetric = (day: number, field: 'sleep' | 'screenTime', rawValue: number) => {
 if (!Number.isFinite(rawValue)) return;
 const value = Math.min(24, Math.max(0, Number(rawValue.toFixed(1))));

 setLifeMetrics(prev => {
   const matchesToday = (m: any) =>
     m.date ? isSameLogicalDay(m.date, todayDateKey) : m.day === day;
   const exists = prev.some(matchesToday);
   if (exists) {
     return prev.map(m =>
       matchesToday(m)
         ? { ...m, [field]: value, date: (m as any).date || todayDateKey }
         : m
     );
   }
   const next = [...prev, { day, sleep: field === 'sleep' ? value : 0, screenTime: field === 'screenTime' ? value : 0, date: todayDateKey }];
   return next.length > 366 ? next.slice(-366) : next;
 });

 // Also update history for today so History page matches perfectly!
 setHistory(prevHistory => {
   const idx = prevHistory.findIndex(h => isSameLogicalDay(h.date, todayDateKey));
   if (idx >= 0) {
     const next = [...prevHistory];
     next[idx] = {
       ...next[idx],
       [field === 'sleep' ? 'sleepTime' : 'screenTime']: value,
     };
     return next;
   } else {
     return [
       ...prevHistory,
       {
         date: todayDateKey,
         hoursStudied: 0,
         xpEarned: 0,
         completedTasks: [],
         plannedTasks: [],
         sleepTime: field === 'sleep' ? value : 0,
         screenTime: field === 'screenTime' ? value : 0,
       },
     ];
   }
 });
 };

 const lifeOsBundle = useMemo(() => {
   return buildLifeOsSyncPayload(
     {
       playerName,
       todos,
       loggedTasksToday,
       pendingTasks,
       history,
       habits: allHabits,
       monthlyGoals: allGoals,
       lifeMetrics,
       practiceSessions,
       hoursStudiedToday,
       streakDays,
       lastStudyDate,
       syllabus,
       ongoingChapters,
       backlogPlan,
       scheduleProfile,
       notificationSettings,
       class11EndDate,
       targetExam,
       dailyGoalHours,
       appStartDate,
     },
     todayDateKey,
   );
 }, [
   playerName,
   todos,
   loggedTasksToday,
   pendingTasks,
   history,
   allHabits,
   allGoals,
   lifeMetrics,
   practiceSessions,
   hoursStudiedToday,
   streakDays,
   lastStudyDate,
   syllabus,
   ongoingChapters,
   backlogPlan,
   scheduleProfile,
   notificationSettings,
   class11EndDate,
   targetExam,
   dailyGoalHours,
   appStartDate,
   todayDateKey,
 ]);

 const pendingProgressRef = useRef<LifeOsProgressSnapshot | null>(null);
 const [lifeOsProgress, setLifeOsProgress] = useState<LifeOsProgressSnapshot | null>(() =>
   readStoredLifeOsProgress(activeNamespace, todayDateKey),
 );

 useEffect(() => {
   if (!isLifeOsOpen) {
     const pending = pendingProgressRef.current;
     pendingProgressRef.current = null;
     setLifeOsProgress(pending ?? readStoredLifeOsProgress(activeNamespace, todayDateKey));
   }
 }, [activeNamespace, todayDateKey, isLifeOsOpen]);

 const handleLiveLifeOsProgress = useCallback(
   (snap: LifeOsProgressSnapshot) => {
     // Avoid re-rendering the entire Habits grid & Recharts chart behind the opaque full-screen overlay
     if (isLifeOsOpen) {
       pendingProgressRef.current = snap;
       return;
     }
     setLifeOsProgress(snap);
   },
   [isLifeOsOpen],
 );

 useEffect(() => {
   if (typeof window === 'undefined') return;
   const storageKey = getLifeOsStorageKey(activeNamespace);
   const summaryKey = getLifeOsSummaryKey(activeNamespace);
   const handleStorage = (e: StorageEvent) => {
     if (e.key === storageKey || e.key === summaryKey || e.key === null) {
       setLifeOsProgress(readStoredLifeOsProgress(activeNamespace, todayDateKey));
     }
   };
   window.addEventListener('storage', handleStorage);
   return () => window.removeEventListener('storage', handleStorage);
 }, [activeNamespace, todayDateKey]);

 const lifeOsGateSummary = useMemo(
   () => mergeLifeOsProgressIntoSummary(lifeOsBundle.summary, lifeOsProgress),
   [lifeOsBundle.summary, lifeOsProgress],
 );

 const handleLifeOsAction = useCallback(
   (action: LifeOsAction): string | null | void => {
       if (action.kind === 'CREATE_TODO') {
         const clientItemId = String(action.clientItemId || '').trim();
         const safeTitle = String(action.title || '').trim().slice(0, 140);
         if (!clientItemId || !safeTitle) return null;

         // Idempotency: return existing LevelUp UID if this Life OS item was already linked
         const alreadyLinked = createdFromLifeOsRef.current.get(clientItemId);
         if (alreadyLinked) return alreadyLinked;

         const dateStr = typeof action.dateScheduled === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(action.dateScheduled)
           ? action.dateScheduled
           : todayDateKey;
         const dur = Number.isFinite(Number(action.durationMinutes)) && Number(action.durationMinutes) >= 15
           ? Math.min(720, Math.round(Number(action.durationMinutes)))
           : 60;

         let startTime: string | undefined;
         let endTime: string | undefined;
         let startDateObj: Date | null = null;
         let endDateObj: Date | null = null;
         if (typeof action.startTime === 'string') {
           const m = action.startTime.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
           if (m) {
             const [, yy, mo, dd, hh, mm] = m;
             startDateObj = new Date(Number(yy), Number(mo) - 1, Number(dd), Number(hh), Number(mm), 0, 0);
             if (!Number.isNaN(startDateObj.getTime())) {
               endDateObj = new Date(startDateObj.getTime() + dur * 60 * 1000);
               const fmtLocal = (d: Date) =>
                 `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
               startTime = fmtLocal(startDateObj);
               endTime = fmtLocal(endDateObj);
             }
           }
         }

         const nowMs = Date.now();
         const id = generateUniqueTaskId('li');
         const newTodo: Todo = {
           id,
           text: safeTitle,
           completed: Boolean(action.completed),
           completedAt: action.completed ? nowMs : undefined,
           completedDate: action.completed ? dateStr : undefined,
           xpReward: 0,
           type: 'Personal',
           subject: 'Personal',
           dateScheduled: dateStr,
           startTime,
           endTime,
           durationMinutes: dur,
           isBacklogTask: false,
           updatedAt: nowMs,
         };

         const nextTodos = [...todosRef.current, newTodo];
         todosRef.current = nextTodos;
         setTodos(nextTodos);
         void saveStateToCloudNow({ todos: nextTodos });

         const linkedUid = `levelup:todo:${id}`;
         createdFromLifeOsRef.current.set(clientItemId, linkedUid);
         try {
           const linkKey = profileSessionKey('lifeos_linked_todos', activeNamespace);
           sessionStorage.setItem(linkKey, JSON.stringify(Object.fromEntries(createdFromLifeOsRef.current)));
         } catch {
           // Ignore sessionStorage quota issues
         }

         // Best-effort Google Calendar push onto the dedicated secondary "LevelUp Study" calendar
         if (
           startDateObj &&
           endDateObj &&
           (typeof navigator === 'undefined' || navigator.onLine !== false) &&
           (hasToken || Boolean(getAccessTokenSync()))
         ) {
           const syncUid = firebaseUser?.uid || null;
           void createCalendarEventDirect(
             safeTitle,
             startDateObj,
             endDateObj,
             'Custom',
             Boolean(action.completed),
             id,
           )
             .then((ev) => {
               if (!ev?.id) return;
               if (syncUid && activeUidRef.current !== syncUid) return;
               const patched = todosRef.current.map((t) =>
                 String(t.id) === id
                   ? { ...t, calendarEventId: ev.id, calendarSynced: true, updatedAt: Date.now() }
                   : t,
               );
               todosRef.current = patched;
               setTodos(patched);
               void saveStateToCloudNow({ todos: patched });
             })
             .catch(() => {
               // Offline or rate-limited: local Todo stays intact for StudyCalendar sync
             });
         }

         return linkedUid;
       }

       if (action.kind === 'TOGGLE_TODO') {
         const targetId = String(action.todoId);
         const liveTodos = todosRef.current;
         const liveSyllabus = syllabusRef.current;
         const nowMs = Date.now();
         const completedDate = action.completed ? getStandardDateKey(getLogicalDate()) : undefined;
         const inTodos = liveTodos.some((t) => String(t.id) === targetId);
         if (inTodos) {
           const result = processCanonicalTaskToggle(liveTodos, liveSyllabus, targetId, action.completed);
           todosRef.current = result.updatedTodos;
           syllabusRef.current = result.updatedSyllabus;
           setTodos(result.updatedTodos);
           setSyllabus(result.updatedSyllabus);
           void saveStateToCloudNow({
             todos: result.updatedTodos,
             syllabus: result.updatedSyllabus,
           });
           if (result.xpToGrant > 0) {
             addXp(result.xpToGrant);
           }
         }
         const patchTask = (t: any) =>
           action.completed
             ? { ...t, completed: true, completedAt: nowMs, completedDate, uncheckedAt: undefined, updatedAt: nowMs }
             : { ...t, completed: false, uncheckedAt: nowMs, updatedAt: nowMs };
         setLoggedTasksToday((prev) =>
           prev.some((t) => String(t.id) === targetId)
             ? prev.map((t) => (String(t.id) === targetId ? patchTask(t) : t))
             : prev,
         );
         setPendingTasks((prev) =>
           prev.some((t) => String(t.id) === targetId)
             ? prev.map((t) => (String(t.id) === targetId ? patchTask(t) : t))
             : prev,
         );
         return;
       }

       if (action.kind === 'RESCHEDULE_TODO') {
         const targetId = String(action.todoId);
         const existing = todosRef.current.find((t) => String(t.id) === targetId);
         if (!existing) return;
         let endTime: string | undefined;
         const nextDur = action.durationMinutes ?? existing.durationMinutes ?? 60;
         if (typeof action.startTime === 'string') {
           const m = action.startTime.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
           if (m) {
             const [, yy, mo, dd, hh, mm] = m;
             const sDt = new Date(Number(yy), Number(mo) - 1, Number(dd), Number(hh), Number(mm), 0, 0);
             if (!Number.isNaN(sDt.getTime())) {
               const eDt = new Date(sDt.getTime() + Math.max(15, nextDur) * 60 * 1000);
               endTime = `${eDt.getFullYear()}-${String(eDt.getMonth() + 1).padStart(2, '0')}-${String(eDt.getDate()).padStart(2, '0')}T${String(eDt.getHours()).padStart(2, '0')}:${String(eDt.getMinutes()).padStart(2, '0')}:00`;
             }
           }
         }
         updateTask(existing.id, {
           dateScheduled: action.dateScheduled ?? undefined,
           startTime: action.startTime,
           endTime,
           durationMinutes: action.durationMinutes,
         });
       return;
     }

     if (action.kind === 'TOGGLE_HABIT_DAY') {
       const match = String(action.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
       if (!match) return;
       if (action.date > todayDateKey) return;
       const targetMonthKey = `${match[1]}-${match[2]}`;
       const day = Number(match[3]);
       setHabits((prev) =>
         prev.map((h) => {
           if (String(h.id) !== String(action.habitId)) return h;
           const habitMonthKey = h.monthKey || currentMonthKey;
           if (habitMonthKey !== targetMonthKey) return h;
           const existingDays = Array.isArray(h.completedDays) ? h.completedDays : [];
           const hasDay = existingDays.includes(day);
           if (action.completed && !hasDay) {
             return {
               ...h,
               completedDays: [...existingDays, day].sort((a, b) => a - b),
               monthKey: habitMonthKey,
               updatedAt: Date.now(),
             };
           }
           if (!action.completed && hasDay) {
             return {
               ...h,
               completedDays: existingDays.filter((d) => d !== day),
               monthKey: habitMonthKey,
               updatedAt: Date.now(),
             };
           }
           return h;
         }),
       );
       return;
     }

     if (action.kind === 'TOGGLE_GOAL') {
       setMonthlyGoals((prev) =>
         prev.map((g) =>
           String(g.id) === String(action.goalId)
             ? { ...g, completed: action.completed, updatedAt: Date.now() }
             : g,
         ),
       );
       return;
     }

     if (action.kind === 'LOG_FOCUS_SESSION') {
       const sessionId = String(action.sessionId || '').trim();
       if (!sessionId || awardedFocusIdsRef.current.has(sessionId)) return;
       const mins = Math.round(Number(action.minutes) || 0);
       if (!Number.isFinite(mins) || mins < 1) return;
       awardedFocusIdsRef.current.add(sessionId);
       try {
         const key = profileSessionKey('lifeos_awarded_focus_ids', activeNamespace);
         sessionStorage.setItem(key, JSON.stringify(Array.from(awardedFocusIdsRef.current)));
       } catch {
         // Ignore sessionStorage quota issues
       }
       logFocusSession(mins, mins >= 50);
     }
   },
   [
     todos,
     syllabus,
     setTodos,
     setSyllabus,
     setLoggedTasksToday,
     setPendingTasks,
     addXp,
     updateTask,
     saveStateToCloudNow,
     todayDateKey,
     currentMonthKey,
     setHabits,
     setMonthlyGoals,
     activeNamespace,
     logFocusSession,
     hasToken,
     firebaseUser?.uid,
   ],
 );

 const currentMonthLabel = useMemo(() => {
   return currentLogicalDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
 }, [currentLogicalDate]);
 const completedGoalsCount = useMemo(
   () => monthlyGoals.filter((g) => g.completed).length,
   [monthlyGoals],
 );
 const goalCompletionPct = monthlyGoals.length > 0
   ? Math.round((completedGoalsCount / monthlyGoals.length) * 100)
   : 0;
 const habitsDoneToday = useMemo(() => {
   return habits.filter((h) => {
     const activeDays = h.monthKey && h.monthKey !== currentMonthKey ? [] : h.completedDays || [];
     return activeDays.includes(currentDay);
   }).length;
 }, [habits, currentMonthKey, currentDay]);
 const targetSleepHours = Math.max(1, Math.min(16, Number(scheduleProfile?.targetSleepHours) || 7));

 const getHabitStreak = useCallback(
   (activeDays: number[]) => {
     const set = new Set(activeDays);
     let cursor = set.has(currentDay) ? currentDay : currentDay - 1;
     let count = 0;
     while (cursor >= 1 && set.has(cursor)) {
       count += 1;
       cursor -= 1;
     }
     return count;
   },
   [currentDay],
 );

 const addStarterHabit = (name: string) => {
   const exists = habits.some((h) => h.name.trim().toLowerCase() === name.toLowerCase());
   if (exists) return;
   setHabits((prev) => [
     ...prev,
     {
       id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
       name,
       completedDays: [],
       monthKey: currentMonthKey,
     },
   ]);
 };

 return (
 <div className="space-y-8 pb-12">
 <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
 <div>
 <h1 className="text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r dark:from-white dark:to-slate-500 from-slate-900 to-slate-600 flex items-center gap-3">
 <Shield className="w-10 h-10 dark:text-cyan-400 text-cyan-700" />
 DAILY HABITS
 </h1>
 <p className="dark:text-cyan-400 text-cyan-700 font-mono text-xs sm:text-sm mt-1 flex items-center gap-2 tracking-wide">
 <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse shadow-md" />
 ROUTINES, GOALS &amp; RECOVERY TRACKER
 </p>
 </div>
 <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
   <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/25 bg-purple-500/10 px-3 py-1 dark:text-purple-300 text-purple-700">
     <CheckSquare className="w-3.5 h-3.5" />
     {habitsDoneToday}/{habits.length} habits today
   </span>
   <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 dark:text-cyan-300 text-cyan-700">
     <Target className="w-3.5 h-3.5" />
     {completedGoalsCount}/{monthlyGoals.length} goals
   </span>
 </div>
 </header>

 {/* Desktop-only Life OS 2027 Entrance Gate */}
 {isDesktopWorkspace && (
   <>
     <LifeOsPortalGate
       summary={lifeOsGateSummary}
       playerName={playerName}
       locked={!hasLifeOsAccess}
       onEnter={() => {
         if (!hasLifeOsAccess) {
           openPassModal('Unlock Life OS 2027 desktop sanctuary alongside Cloud Sync, Tracker 360, and Analytics.');
           return;
         }
         setLifeOsInitialView('today');
         setIsLifeOsOpen(true);
       }}
       onEnterBrain={() => {
         if (!hasLifeOsAccess) {
           openPassModal('Unlock Life OS 2027 desktop sanctuary alongside Cloud Sync, Tracker 360, and Analytics.');
           return;
         }
         setLifeOsInitialView('brain');
         setIsLifeOsOpen(true);
       }}
     />
     {hasLifeOsAccess && (
       <LifeOsWorkspaceOverlay
         isOpen={isLifeOsOpen}
         namespace={activeNamespace}
         payload={lifeOsBundle.payload}
         initialView={lifeOsInitialView}
         playIntro={true}
         onClose={() => {
           setIsLifeOsOpen(false);
           const pending = pendingProgressRef.current;
           pendingProgressRef.current = null;
           setLifeOsProgress(pending ?? readStoredLifeOsProgress(activeNamespace, todayDateKey));
         }}
         onAction={handleLifeOsAction}
         onProgress={handleLiveLifeOsProgress}
       />
     )}
   </>
 )}

 {/* SECTION 1: Monthly Goals */}
 <Card className="border-cyan-500/30 dark:bg-black bg-slate-50 relative overflow-hidden group">
 <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/0 via-cyan-500/5 to-purple-500/0 opacity-0 group-hover:opacity-100 transition-all duration-1000 -translate-x-full group-hover:translate-x-full ease-in-out pointer-events-none z-20" />
 <CardHeader className="border-b dark:border-white/5 border-black/5 pb-4 relative z-10 group/header">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
   <CardTitle className="text-xl font-bold flex items-center gap-2 dark:text-cyan-400 text-cyan-700 uppercase tracking-widest">
     <motion.div whileHover={{ scale: 1.2, rotate: 15 }} className="relative">
       <Target className="w-5 h-5 group-hover/header:drop-shadow-md transition-all" />
     </motion.div>
     Monthly Goals
   </CardTitle>
   <div className="flex flex-wrap items-center gap-2">
     {monthlyGoals.length > 0 && (
       <span className="text-xs font-mono dark:text-emerald-300 text-emerald-700 font-bold bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-full tabular-nums">
         {goalCompletionPct}% done
       </span>
     )}
     <span className="text-xs font-mono dark:text-cyan-300 text-cyan-800 font-bold bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 rounded-full flex items-center gap-1.5 tabular-nums">
       <Clock className="w-3.5 h-3.5" />
       Optimal Target: <span className="dark:text-emerald-400 text-emerald-700 font-black">{autoTargetDailyHours} hrs/day</span> ({daysLeft}d left)
     </span>
   </div>
 </div>
 {monthlyGoals.length > 0 && (
   <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
     <div
       className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all duration-500"
       style={{ width: `${goalCompletionPct}%` }}
     />
   </div>
 )}
 </CardHeader>
 <CardContent className="p-6 relative z-10">
 <div className="mb-6 p-4 rounded-xl border border-cyan-500/30 dark:bg-cyan-950/20 bg-cyan-50/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
   <div className="flex items-center gap-3">
     <div className="p-2.5 bg-cyan-500/20 rounded-lg dark:text-cyan-400 text-cyan-700 shrink-0">
       <Sparkles className="w-5 h-5" />
     </div>
     <div>
       <p className="text-xs font-bold font-mono uppercase tracking-wider dark:text-cyan-300 text-cyan-800">
         Calibrated Study Goal
       </p>
       <p className="text-xs dark:text-slate-300 text-slate-700">
         Based on {daysLeft} days remaining, your recommended pace is <strong className="dark:text-cyan-400 text-cyan-700">{autoTargetDailyHours} hours</strong> of daily focused study.
       </p>
     </div>
   </div>
   <Button
     type="button"
     size="sm"
     onClick={handleApplyAutoGoal}
     className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold uppercase tracking-wider shrink-0"
   >
     Adopt Auto-Goal
   </Button>
 </div>

 <form onSubmit={handleAddGoal} className="flex gap-3 mb-6">
 <input
 type="text"
 value={newGoalText}
 onChange={(e) => setNewGoalText(e.target.value)}
 placeholder="Enter a new goal for this month..."
 aria-label="New monthly goal"
 className="flex-1 dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-lg px-4 py-3 dark:text-white text-slate-900 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-all"
 />
 <Button type="submit" variant="default" aria-label="Add monthly goal" className="bg-cyan-600 hover:bg-cyan-500 text-white px-6 group/add">
 <motion.div whileHover={{ scale: 1.2, rotate: 90 }} className="relative">
 <Plus className="w-5 h-5 group-hover/add:drop-shadow-md transition-all" />
 </motion.div>
 </Button>
 </form>

 <div className="space-y-3">
 {monthlyGoals.length === 0 ? (
 <p className="text-slate-500 text-center py-6 italic">No monthly goals yet. Set your first target above.</p>
 ) : (
 monthlyGoals.map(goal => (
 <motion.div
 key={goal.id}
 initial={{ opacity: 0, y: 10 }}
 animate={{ opacity: 1, y: 0 }}
 className={`flex items-center justify-between gap-3 p-4 rounded-xl border transition-all ${
 goal.completed
 ? 'bg-emerald-500/10 border-emerald-500/30 dark:text-emerald-300 text-emerald-800'
 : 'dark:bg-slate-900/50 bg-white dark:border-slate-700 border-slate-300 dark:text-slate-200 text-slate-900 hover:border-cyan-500/50'
 }`}
 >
 <button
   type="button"
   onClick={() => toggleGoal(goal.id)}
   aria-pressed={goal.completed}
   className="flex items-center gap-3.5 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 rounded-lg cursor-pointer"
 >
 <span className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
 goal.completed ? 'bg-emerald-500 border-emerald-500' : 'dark:border-slate-500 border-slate-400'
 }`}>
 {goal.completed && <CheckSquare className="w-4 h-4 text-black" />}
 </span>
 <span className={`text-base sm:text-lg font-medium ${goal.completed ? 'line-through opacity-80' : ''}`}>
 {goal.text}
 </span>
 </button>
 <button
   type="button"
   onClick={() => deleteGoal(goal.id)}
   aria-label={`Delete goal: ${goal.text}`}
   className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors p-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
 >
 <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
 </button>
 </motion.div>
 ))
 )}
 </div>
 </CardContent>
 </Card>

 {/* SECTION 2: Habit Tracker */}
 <TourStep
 id="protocols-intro"
 title="Habit Tracker"
 description="Build daily habits to lock in consistent discipline. Track your streaks across the entire month — small reps every day win exams."
 position="top"
 >
 <Card className="border-purple-500/30 dark:bg-black bg-slate-50 relative overflow-hidden group">
 <div className="absolute inset-0 bg-gradient-to-r from-purple-500/0 via-purple-500/5 to-cyan-500/0 opacity-0 group-hover:opacity-100 transition-all duration-1000 -translate-x-full group-hover:translate-x-full ease-in-out pointer-events-none z-20" />
 <CardHeader className="border-b dark:border-white/5 border-black/5 pb-4 relative z-10 flex flex-row flex-wrap items-center justify-between gap-2 group/header">
 <CardTitle className="text-xl font-bold flex items-center gap-2 dark:text-purple-400 text-purple-700 uppercase tracking-widest">
 <motion.div whileHover={{ scale: 1.2, rotate: -15 }} className="relative">
 <CheckSquare className="w-5 h-5 group-hover/header:drop-shadow-md transition-all" />
 </motion.div>
 Habit Tracker
 </CardTitle>
 <div className="flex items-center gap-2 text-xs font-mono">
   <span className="rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-1 dark:text-purple-300 text-purple-700 font-semibold">
     {currentMonthLabel}
   </span>
   {habits.length > 0 && (
     <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 dark:text-cyan-300 text-cyan-800 font-bold tabular-nums">
       {habitsDoneToday}/{habits.length} today
     </span>
   )}
 </div>
 </CardHeader>
 <CardContent className="p-6 relative z-10">
 <form onSubmit={handleAddHabit} className="flex gap-3 mb-6">
 <input
 type="text"
 value={newHabitName}
 onChange={(e) => setNewHabitName(e.target.value)}
 placeholder="New Habit (e.g., Morning Revision, Workout)"
 aria-label="New habit name"
 className="flex-1 dark:bg-black bg-white border dark:border-slate-700 border-slate-300 rounded-lg px-4 py-2.5 dark:text-white text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/25 outline-none transition-all"
 />
 <Button type="submit" variant="default" className="bg-purple-600 hover:bg-purple-500 text-white px-5">
 Add Habit
 </Button>
 </form>

 <div className="pb-2 w-full overflow-x-auto">
 {habits.length === 0 ? (
 <div className="text-center py-8 space-y-4">
   <p className="text-slate-500 italic">No habits yet. Start with one small daily win:</p>
   <div className="flex flex-wrap items-center justify-center gap-2">
     {['Morning Revision', 'Error Log Review', 'Formula Sheet', '30m Workout'].map((preset) => (
       <button
         key={preset}
         type="button"
         onClick={() => addStarterHabit(preset)}
         className="rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs font-semibold dark:text-purple-300 text-purple-700 hover:bg-purple-500/20 transition-colors cursor-pointer"
       >
         + {preset}
       </button>
     ))}
   </div>
 </div>
 ) : (
 <div className="w-full min-w-[600px]">
 <div className="flex mb-2 w-full">
 <div className="w-48 sm:w-60 shrink-0"></div>
 <div className="flex flex-1 gap-0.5 sm:gap-1">
 {Array.from({ length: daysInMonth }, (_, i) => {
   const dNum = i + 1;
   const isToday = dNum === currentDay;
   const isFuture = dNum > currentDay;
   return (
   <div
     key={`i-${i}`}
     className={`flex-1 text-center text-[9px] sm:text-[10px] font-mono tabular-nums ${
       isToday
         ? 'dark:text-cyan-300 text-cyan-700 font-black underline decoration-cyan-500 underline-offset-2'
         : isFuture
           ? 'text-slate-400/50 dark:text-slate-600'
           : 'text-slate-500'
     }`}
   >
     {dNum}
   </div>
   );
 })}
 </div>
 </div>

 <div className="space-y-1.5 w-full">
 {habits.map(habit => {
 const activeDays = (habit.monthKey && habit.monthKey !== currentMonthKey) ? [] : (habit.completedDays || []);
 const streak = getHabitStreak(activeDays);
 return (
 <div key={habit.id} className="flex items-center hover:bg-slate-100/80 dark:hover:bg-white/[0.04] rounded-lg transition-colors px-1.5 py-1 w-full">
 <div className="w-48 sm:w-60 shrink-0 flex items-center justify-between gap-1.5 pr-2 sm:pr-3">
 <span className="font-medium dark:text-slate-200 text-slate-900 text-xs sm:text-sm truncate" title={habit.name}>{habit.name}</span>
 <div className="flex items-center gap-1 shrink-0">
   {streak > 0 && (
     <span
       title={`${streak}-day streak`}
       className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/12 border border-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold dark:text-amber-300 text-amber-700 tabular-nums"
     >
       <Flame className="w-2.5 h-2.5" />
       {streak}d
     </span>
   )}
   <button
     type="button"
     onClick={() => deleteHabit(habit.id)}
     aria-label={`Delete habit: ${habit.name}`}
     className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors p-1 rounded cursor-pointer"
   >
     <Trash2 className="w-3.5 h-3.5" />
   </button>
 </div>
 </div>
 <div className="flex flex-1 gap-0.5 sm:gap-1">
 {Array.from({ length: daysInMonth }, (_, i) => {
 const day = i + 1;
 const isCompleted = activeDays.includes(day);
 const isToday = day === currentDay;
 const isFuture = day > currentDay;
 return (
 <button
 type="button"
 key={day}
 disabled={isFuture}
 onClick={() => toggleHabitDay(habit.id, day)}
 title={`${habit.name} — ${currentMonthLabel.split(' ')[0]} ${day}${isFuture ? ' (upcoming)' : isCompleted ? ' (done)' : ''}`}
 aria-label={`${habit.name}, day ${day}, ${isCompleted ? 'completed' : isFuture ? 'upcoming' : 'not completed'}`}
 aria-pressed={isCompleted}
 className={`min-w-[26px] min-h-[26px] flex-1 aspect-square rounded-[3px] sm:rounded flex items-center justify-center transition-all ${
 isCompleted
 ? 'bg-cyan-500/25 border border-cyan-400 shadow-sm cursor-pointer'
 : isFuture
   ? 'dark:bg-slate-900/40 bg-slate-100/70 border dark:border-slate-800/60 border-slate-200/70 opacity-40 cursor-not-allowed'
   : isToday
     ? 'dark:bg-slate-900 bg-white border-2 border-cyan-500/60 hover:border-cyan-400 cursor-pointer'
     : 'dark:bg-slate-900 bg-white border dark:border-slate-800 border-slate-200 hover:border-slate-500 cursor-pointer'
 }`}
 >
 {isCompleted && <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />}
 </button>
 );
 })}
 </div>
 </div>
 );
 })}
 </div>
 </div>
 )}
 </div>
 </CardContent>
 </Card>
 </TourStep>

 {/* SECTION 3: Sleep & Screen Time */}
 <Card className="border-blue-500/30 dark:bg-black bg-slate-50 relative overflow-hidden group">
 <div className="absolute inset-0 bg-gradient-to-r from-blue-500/0 via-blue-500/5 to-cyan-500/0 opacity-0 group-hover:opacity-100 transition-all duration-1000 -translate-x-full group-hover:translate-x-full ease-in-out pointer-events-none z-20" />
 <CardHeader className="border-b dark:border-white/5 border-black/5 pb-4 relative z-10 flex flex-row flex-wrap items-center justify-between gap-2 group/header">
 <CardTitle className="text-xl font-bold flex items-center gap-2 dark:text-blue-400 text-blue-700 uppercase tracking-widest">
 <motion.div whileHover={{ scale: 1.2, rotate: 15 }} className="relative">
 <Activity className="w-5 h-5 group-hover/header:drop-shadow-md transition-all" />
 </motion.div>
 Sleep &amp; Screen Time
 </CardTitle>
 <span className="text-xs font-mono rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-1 dark:text-purple-300 text-purple-700 font-semibold tabular-nums">
   Sleep target: {targetSleepHours} hrs
 </span>
 </CardHeader>
 <CardContent className="p-6 relative z-10">

 {/* Daily Input Area */}
 <div className="dark:bg-slate-900/50 bg-white border dark:border-slate-800 border-slate-200 rounded-xl p-4 mb-8 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
 <div className="dark:text-slate-300 text-slate-700 font-medium whitespace-nowrap text-sm">
 Log Today ({todayDateKey}):
 </div>
 <label className="flex items-center gap-2.5">
 <Moon className="w-5 h-5 dark:text-purple-400 text-purple-700 shrink-0" />
 <span className="text-xs font-medium dark:text-slate-400 text-slate-600">Sleep</span>
 <input
 type="number"
 min="0" max="24" step="0.5"
 placeholder="hrs"
 aria-label="Sleep hours today"
 value={sleepInputVal}
 onChange={(e) => {
   const val = e.target.value;
   if (val.trim() === "") {
     setSleepInputVal("");
     updateMetric(currentDay, 'sleep', 0);
     return;
   }
   const parsed = parseFloat(val);
   if (Number.isFinite(parsed)) {
     const clamped = Math.min(24, Math.max(0, parsed));
     setSleepInputVal(parsed > 24 || parsed < 0 ? String(clamped) : val);
     updateMetric(currentDay, 'sleep', clamped);
   }
 }}
 className="w-24 dark:bg-black bg-slate-50 border dark:border-slate-700 border-slate-300 rounded-lg px-3 py-2 dark:text-white text-slate-900 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/25 outline-none tabular-nums"
 />
 </label>
 <label className="flex items-center gap-2.5">
 <Smartphone className="w-5 h-5 dark:text-orange-400 text-orange-600 shrink-0" />
 <span className="text-xs font-medium dark:text-slate-400 text-slate-600">Screen</span>
 <input
 type="number"
 min="0" max="24" step="0.5"
 placeholder="hrs"
 aria-label="Screen time hours today"
 value={screenInputVal}
 onChange={(e) => {
   const val = e.target.value;
   if (val.trim() === "") {
     setScreenInputVal("");
     updateMetric(currentDay, 'screenTime', 0);
     return;
   }
   const parsed = parseFloat(val);
   if (Number.isFinite(parsed)) {
     const clamped = Math.min(24, Math.max(0, parsed));
     setScreenInputVal(parsed > 24 || parsed < 0 ? String(clamped) : val);
     updateMetric(currentDay, 'screenTime', clamped);
   }
 }}
 className="w-24 dark:bg-black bg-slate-50 border dark:border-slate-700 border-slate-300 rounded-lg px-3 py-2 dark:text-white text-slate-900 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/25 outline-none tabular-nums"
 />
 </label>
 </div>

 {/* Chart */}
 <div className="h-[300px] w-full mt-4">
 <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
 <LineChart data={lifeMetrics.filter((m) => !m.date || String(m.date).startsWith(currentMonthKey))} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
 <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
 <XAxis 
 dataKey="day" 
 stroke="#94a3b8" 
 tick={{ fill: '#94a3b8', fontSize: 12 }}
 tickLine={false}
 axisLine={false}
 />
 <YAxis 
 stroke="#94a3b8" 
 tick={{ fill: '#94a3b8', fontSize: 12 }}
 tickLine={false}
 axisLine={false}
 domain={[0, 16]}
 />
 <Tooltip 
 contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
 itemStyle={{ color: '#e2e8f0' }}
 />
 <Legend wrapperStyle={{ paddingTop: '20px' }} />
 <Line 
 type="monotone" 
 dataKey="sleep" 
 name="Sleep (hrs)" 
 stroke="#a855f7" 
 strokeWidth={3}
 dot={{ r: 4, fill: '#a855f7', strokeWidth: 0 }}
 activeDot={{ r: 6, fill: '#c084fc' }}
 />
 <Line 
 type="monotone" 
 dataKey="screenTime" 
 name="Screen Time (hrs)" 
 stroke="#f97316" 
 strokeWidth={3}
 dot={{ r: 4, fill: '#f97316', strokeWidth: 0 }}
 activeDot={{ r: 6, fill: '#fb923c' }}
 />
 </LineChart>
 </ResponsiveContainer>
 </div>
 </CardContent>
 </Card>
 </div>
 );
});

export default Protocols;
