import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { CheckSquare, Activity, Target, Plus, Trash2, Shield, Moon, Smartphone, Clock, Sparkles } from 'lucide-react';
import { useAppContext, MonthlyGoal, Habit, getLogicalDate, getStandardDateKey, isSameLogicalDay } from '../context/AppContext';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { TourStep, useTour } from '@/components/TourGuide';

const Protocols = React.memo(function Protocols() {
 const { 
 monthlyGoals: allGoals, setMonthlyGoals,
 habits: allHabits, setHabits,
 lifeMetrics, setLifeMetrics,
 setHistory,
 class11EndDate,
 backlogPlan,
 totalXpGoal,
 xp,
 xpGainedToday,
 isLoaded
 } = useAppContext();

 const { activeStep } = useTour();
 void activeStep;

 const [newGoalText, setNewGoalText] = useState('');
 const [newHabitName, setNewHabitName] = useState('');

 const habits = allHabits.filter(h => !h.isDeleted);
  const monthlyGoals = allGoals.filter(g => !g.isDeleted);
  const currentLogicalDate = useMemo(() => getLogicalDate(), []);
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
   const autoGoalText = `Complete ${autoTargetDailyHours} Hours of Focused JEE Study Daily (${daysLeft} Days Remaining)`;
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
       return { ...h, completedDays: newCompletedDays, monthKey: currentMonthKey };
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

 return (
 <div className="space-y-8 pb-12">
 <header>
 <h1 className="text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r dark:from-white dark:to-slate-500 from-slate-900 to-slate-600 flex items-center gap-3">
 <Shield className="w-10 h-10 dark:text-cyan-400 text-cyan-700" />
 DISCIPLINE PROTOCOLS
 </h1>
 <p className="dark:text-cyan-400 text-cyan-700 font-mono text-sm mt-1 flex items-center gap-2">
 <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse shadow-md" />
 LIFE OPERATING SYSTEM ONLINE
 </p>
 </header>

 {/* SECTION 1: Monthly Directives (Goals) */}
 <Card className="border-cyan-500/30 dark:bg-black bg-slate-50 relative overflow-hidden group">
 <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/0 via-cyan-500/5 to-purple-500/0 opacity-0 group-hover:opacity-100 transition-all duration-1000 -translate-x-full group-hover:translate-x-full ease-in-out pointer-events-none z-20" />
 <CardHeader className="border-b dark:border-white/5 border-black/5 pb-4 relative z-10 group/header">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
   <CardTitle className="text-xl font-bold flex items-center gap-2 dark:text-cyan-400 text-cyan-700 uppercase tracking-widest">
     <motion.div whileHover={{ scale: 1.2, rotate: 15 }} className="relative">
       <Target className="w-5 h-5 group-hover/header:drop-shadow-md transition-all" />
     </motion.div>
     Monthly Directives
   </CardTitle>
   <div className="flex items-center gap-2">
     <span className="text-xs font-mono dark:text-cyan-300 text-cyan-700 font-bold bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 rounded-full flex items-center gap-1.5">
       <Clock className="w-3.5 h-3.5" />
       Optimal Target: <span className="text-emerald-400 font-black">{autoTargetDailyHours} hrs/day</span> ({daysLeft}d left)
     </span>
   </div>
 </div>
 </CardHeader>
 <CardContent className="p-6 relative z-10">
 <div className="mb-6 p-4 rounded-xl border border-cyan-500/30 dark:bg-cyan-950/20 bg-cyan-50/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
   <div className="flex items-center gap-3">
     <div className="p-2.5 bg-cyan-500/20 rounded-lg text-cyan-400 shrink-0">
       <Sparkles className="w-5 h-5" />
     </div>
     <div>
       <p className="text-xs font-bold font-mono uppercase tracking-wider dark:text-cyan-300 text-cyan-800">
         Calibrated Study Protocol
       </p>
       <p className="text-xs dark:text-slate-300 text-slate-700">
         Based on {daysLeft} days remaining, your target is automatically set to <strong className="text-cyan-400">{autoTargetDailyHours} hours</strong> of daily focused study.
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
 className="flex-1 dark:bg-black bg-slate-50 border dark:border-slate-700 border-slate-300 rounded-lg px-4 py-3 dark:text-white text-slate-900 focus:border-cyan-500 outline-none transition-colors"
 />
 <Button type="submit" variant="default" className="bg-cyan-600 hover:bg-cyan-500 text-white px-6 group/add">
 <motion.div whileHover={{ scale: 1.2, rotate: 90 }} className="relative">
 <Plus className="w-5 h-5 group-hover/add:drop-shadow-md transition-all" />
 </motion.div>
 </Button>
 </form>

 <div className="space-y-3">
 {monthlyGoals.length === 0 ? (
 <p className="text-slate-500 text-center py-4 italic">No directives set. Define your mission.</p>
 ) : (
 monthlyGoals.map(goal => (
 <motion.div 
 key={goal.id}
 initial={{ opacity: 0, y: 10 }}
 animate={{ opacity: 1, y: 0 }}
 className={`flex items-center justify-between p-4 rounded-lg border transition-all ${
 goal.completed 
 ? 'bg-emerald-500/10 border-emerald-500/30 dark:text-emerald-400 text-emerald-700/70' 
 : 'dark:bg-slate-900/50 bg-white dark:border-slate-700 border-slate-300 dark:text-slate-200 text-slate-900 hover:border-cyan-500/50'
 }`}
 >
 <div className="flex items-center gap-4 flex-1 cursor-pointer" onClick={() => toggleGoal(goal.id)}>
 <div className={`w-6 h-6 rounded flex items-center justify-center border ${
 goal.completed ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500'
 }`}>
 {goal.completed && <CheckSquare className="w-4 h-4 text-black" />}
 </div>
 <span className={`text-lg font-medium ${goal.completed ? 'line-through' : ''}`}>
 {goal.text}
 </span>
 </div>
 <button onClick={() => deleteGoal(goal.id)} className="text-slate-500 hover:dark:text-red-400 text-red-700 transition-colors p-2">
 <Trash2 className="w-5 h-5" />
 </button>
 </motion.div>
 ))
 )}
 </div>
 </CardContent>
 </Card>

 {/* SECTION 2: The Protocol Grid (Habit Tracker) */}
 <TourStep
 id="protocols-intro"
 title="The Protocol Grid"
 description="Establish daily habits to build relentless discipline. Track your streaks over a rolling 30-day period. Discipline equals freedom."
 position="top"
 >
 <Card className="border-purple-500/30 dark:bg-black bg-slate-50 relative overflow-hidden group">
 <div className="absolute inset-0 bg-gradient-to-r from-purple-500/0 via-purple-500/5 to-cyan-500/0 opacity-0 group-hover:opacity-100 transition-all duration-1000 -translate-x-full group-hover:translate-x-full ease-in-out pointer-events-none z-20" />
 <CardHeader className="border-b dark:border-white/5 border-black/5 pb-4 relative z-10 flex flex-row items-center justify-between group/header">
 <CardTitle className="text-xl font-bold flex items-center gap-2 dark:text-purple-400 text-purple-700 uppercase tracking-widest">
 <motion.div whileHover={{ scale: 1.2, rotate: -15 }} className="relative">
 <CheckSquare className="w-5 h-5 group-hover/header:drop-shadow-md transition-all" />
 </motion.div>
 Protocol Grid (30 Days)
 </CardTitle>
 </CardHeader>
 <CardContent className="p-6 relative z-10">
 <form onSubmit={handleAddHabit} className="flex gap-3 mb-6">
 <input
 type="text"
 value={newHabitName}
 onChange={(e) => setNewHabitName(e.target.value)}
 placeholder="New Habit (e.g., Workout, Read)"
 className="flex-1 dark:bg-black bg-slate-50 border dark:border-slate-700 border-slate-300 rounded-lg px-4 py-2 dark:text-white text-slate-900 focus:border-purple-500 outline-none transition-colors"
 />
 <Button type="submit" variant="default" className="bg-purple-600 hover:bg-purple-500 text-white">
 Add Habit
 </Button>
 </form>

 <div className="pb-4 w-full">
 {habits.length === 0 ? (
 <p className="text-slate-500 text-center py-8 italic">No protocols established. Build your routine.</p>
 ) : (
 <div className="w-full">
 <div className="flex mb-2 w-full">
 <div className="w-24 sm:w-32 md:w-40 shrink-0"></div>
 <div className="flex flex-1 gap-0.5 sm:gap-1">
 {Array.from({ length: daysInMonth }, (_, i) => (
 <div key={`i-${i}`} className={`flex-1 text-center text-[8px] sm:text-[10px] font-mono ${i + 1 === currentDay ? 'dark:text-cyan-400 text-cyan-700 font-bold' : 'text-slate-500'}`}>
 {i + 1}
 </div>
 ))}
 </div>
 </div>

 <div className="space-y-2 w-full">
 {habits.map(habit => {
 const activeDays = (habit.monthKey && habit.monthKey !== currentMonthKey) ? [] : (habit.completedDays || []);
 return (
 <div key={habit.id} className="flex items-center hover:bg-white rounded-lg transition-colors p-1 w-full">
 <div className="w-24 sm:w-32 md:w-40 shrink-0 flex items-center justify-between pr-2 sm:pr-4">
 <span className="font-medium dark:text-slate-200 text-slate-900 text-xs sm:text-sm truncate pr-1 sm:pr-2" title={habit.name}>{habit.name}</span>
 <button onClick={() => deleteHabit(habit.id)} className="text-slate-600 hover:dark:text-red-400 text-red-700 shrink-0">
 <Trash2 className="w-3 h-3 sm:w-4 sm:h-4" />
 </button>
 </div>
 <div className="flex flex-1 gap-0.5 sm:gap-1">
 {Array.from({ length: daysInMonth }, (_, i) => {
 const day = i + 1;
 const isCompleted = activeDays.includes(day);
 return (
 <button
 key={day}
 onClick={() => toggleHabitDay(habit.id, day)}
 className={`flex-1 aspect-square rounded-[2px] sm:rounded flex items-center justify-center transition-all ${
 isCompleted 
 ? 'bg-cyan-500/20 border border-cyan-400 shadow-md' 
 : 'dark:bg-slate-900 bg-white border dark:border-slate-800 border-slate-200 hover:border-slate-600'
 }`}
 >
 {isCompleted && <div className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-cyan-400" />}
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

 {/* SECTION 3: Life Metrics */}
 <Card className="border-blue-500/30 dark:bg-black bg-slate-50 relative overflow-hidden group">
 <div className="absolute inset-0 bg-gradient-to-r from-blue-500/0 via-blue-500/5 to-cyan-500/0 opacity-0 group-hover:opacity-100 transition-all duration-1000 -translate-x-full group-hover:translate-x-full ease-in-out pointer-events-none z-20" />
 <CardHeader className="border-b dark:border-white/5 border-black/5 pb-4 relative z-10 group/header">
 <CardTitle className="text-xl font-bold flex items-center gap-2 dark:text-blue-400 text-blue-700 uppercase tracking-widest">
 <motion.div whileHover={{ scale: 1.2, rotate: 15 }} className="relative">
 <Activity className="w-5 h-5 group-hover/header:drop-shadow-md transition-all" />
 </motion.div>
 Life Metrics Analytics
 </CardTitle>
 </CardHeader>
 <CardContent className="p-6 relative z-10">

 {/* Daily Input Area */}
 <div className="dark:bg-slate-900/50 bg-white border dark:border-slate-800 border-slate-200 rounded-xl p-4 mb-8 flex flex-col sm:flex-row items-center gap-6">
 <div className="dark:text-slate-300 text-slate-600 font-medium whitespace-nowrap">
 Log Today ({todayDateKey}):
 </div>
 <div className="flex items-center gap-3">
 <Moon className="w-5 h-5 dark:text-purple-400 text-purple-700" />
 <input 
 type="number" 
 min="0" max="24" step="0.5"
 placeholder="Sleep (hrs)"
 value={sleepInputVal}
 onChange={(e) => {
   const val = e.target.value;
   if (val.trim() === "") {
     setSleepInputVal("");
     return;
   }
   const parsed = parseFloat(val);
   if (Number.isFinite(parsed)) {
     const clamped = Math.min(24, Math.max(0, parsed));
     setSleepInputVal(parsed > 24 || parsed < 0 ? String(clamped) : val);
     updateMetric(currentDay, 'sleep', clamped);
   }
 }}
 className="w-28 dark:bg-black bg-slate-50 border dark:border-slate-700 border-slate-300 rounded-lg px-3 py-2 dark:text-white text-slate-900 focus:border-purple-500 outline-none"
 />
 </div>
 <div className="flex items-center gap-3">
 <Smartphone className="w-5 h-5 dark:text-orange-400 text-orange-600" />
 <input 
 type="number" 
 min="0" max="24" step="0.5"
 placeholder="Screen (hrs)"
 value={screenInputVal}
 onChange={(e) => {
   const val = e.target.value;
   if (val.trim() === "") {
     setScreenInputVal("");
     return;
   }
   const parsed = parseFloat(val);
   if (Number.isFinite(parsed)) {
     const clamped = Math.min(24, Math.max(0, parsed));
     setScreenInputVal(parsed > 24 || parsed < 0 ? String(clamped) : val);
     updateMetric(currentDay, 'screenTime', clamped);
   }
 }}
 className="w-28 dark:bg-black bg-slate-50 border dark:border-slate-700 border-slate-300 rounded-lg px-3 py-2 dark:text-white text-slate-900 focus:border-orange-500 outline-none"
 />
 </div>
 </div>

 {/* Chart */}
 <div className="h-[300px] w-full mt-4">
 <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
 <LineChart data={lifeMetrics} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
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
