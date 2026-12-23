import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { TiltWrapper } from '../components/TiltWrapper';
import { Activity, BrainCircuit, Target, AlertTriangle, CheckCircle2, Flame, Trophy } from 'lucide-react';
import { NeonCheckbox } from '../components/ui/neon-checkbox';
import { useAppContext } from '../context/AppContext';
import { TourStep, useTour } from '../components/TourGuide';

import { markCalendarEventCompleted, updateGoogleTaskStatus } from '../lib/calendar';
import { getLocalDateString, isCurrentDayTask } from '../lib/utils';

const Missions = React.memo(function Missions() {
  const {
    todos,
    setTodos,
    pendingTasks,
    streakDays = 0,
    xp = 0,
    level = 1,
    totalXpGoal = 800000,
    dailyTarget = 0,
    xpGainedToday = 0,
    hoursStudiedToday = 0,
  } = useAppContext();
  const { activeStep } = useTour();
  void activeStep;
  const [reviewNotice, setReviewNotice] = useState<string>('');

  const todayKey = getLocalDateString();
  const safeGoalXp = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800000;
  const isMaxLevel = level >= 100 || xp >= safeGoalXp;

  const activePending = useMemo(
    () => (pendingTasks || []).filter(t => !t.isDeleted && t.subject !== 'Personal'),
    [pendingTasks]
  );

  const todayTodos = useMemo(
    () => (todos || []).filter(t => t.subject !== 'Personal' && !t.isDeleted && isCurrentDayTask(t, todayKey)),
    [todos, todayKey]
  );

  const completedTodayCount = useMemo(
    () => todayTodos.filter(t => t.completed).length,
    [todayTodos]
  );

  const topBacklogTask = activePending[0] || null;
  const completionPct = todayTodos.length > 0 ? Math.round((completedTodayCount / todayTodos.length) * 100) : 0;

  const toggleQuest = (id: number | string) => {
    const now = Date.now();
    const target = todos.find(t => t.id === id);
    if (target) {
      const nextCompleted = !target.completed;
      if (target.calendarEventId) {
        markCalendarEventCompleted(target.calendarEventId, nextCompleted, target.text).catch(console.error);
      }
      if (target.calendarTaskId) {
        updateGoogleTaskStatus(target.calendarTaskId, nextCompleted ? 'completed' : 'needsAction').catch(console.error);
      }
    }
    setTodos(prev =>
      prev.map(q => {
        if (q.id !== id) return q;
        const nextCompleted = !q.completed;
        return {
          ...q,
          completed: nextCompleted,
          completedAt: nextCompleted ? now : undefined,
          completedDate: nextCompleted ? todayKey : undefined,
          xpAwarded: nextCompleted ? q.xpAwarded : undefined,
          updatedAt: now,
        };
      })
    );
  };

  const handleStartReviewSession = () => {
    const now = Date.now();
    const existingReview = todayTodos.find(
      t => !t.completed && t.text.toLowerCase().includes('review session')
    );
    if (existingReview) {
      setReviewNotice(`"${existingReview.text}" is already queued in Today's Targets.`);
      setTimeout(() => setReviewNotice(''), 3500);
      return;
    }

    const reviewTitle = topBacklogTask
      ? `Review Session: ${topBacklogTask.chapter || topBacklogTask.text}`.slice(0, 80)
      : 'Focused Revision & Weak Topic Review Session';
    const reviewSubject = topBacklogTask?.subject || 'Physics';

    setTodos(prev => [
      {
        id: now,
        text: reviewTitle,
        completed: false,
        subject: reviewSubject,
        chapter: topBacklogTask?.chapter || '',
        type: 'Revision',
        priority: 'High',
        xpReward: 250,
        durationMinutes: 45,
        dateScheduled: todayKey,
        updatedAt: now,
      },
      ...prev,
    ]);
    setReviewNotice('Added a 45-min review task to Today\'s Targets.');
    setTimeout(() => setReviewNotice(''), 3500);
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.1 } }
  };

  const itemVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { duration: 0.25, ease: "easeOut" as const }
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <motion.header variants={itemVariants} initial="hidden" animate="show" className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r dark:from-white dark:to-slate-500 from-slate-900 to-slate-600">
            DAILY GOALS
          </h1>
          <p className="dark:text-cyan-400 text-cyan-700 font-mono text-sm mt-1 flex items-center gap-2">
            <BrainCircuit className="w-4 h-4" />
            YOUR STUDY PLAN
          </p>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 dark:text-amber-300 text-amber-800 flex items-center gap-1.5 font-bold">
            <Flame className="w-3.5 h-3.5" /> {streakDays}d Streak
          </span>
          <span className="px-3 py-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 dark:text-cyan-300 text-cyan-800 flex items-center gap-1.5 font-bold">
            <Trophy className="w-3.5 h-3.5" /> {isMaxLevel ? 'MAX' : `LVL ${level}`}
          </span>
        </div>
      </motion.header>

      {activePending.length > 0 && (
        <motion.div variants={itemVariants} className="space-y-3 mb-6 sm:mb-8">
          <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2 dark:text-rose-400 text-rose-700 uppercase tracking-widest">
            <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" />
            Pending Backlog ({activePending.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {activePending.map((task) => (
              <Card key={`backlog-${task.id}`} className="border-rose-500/20 bg-rose-500/5 rounded-xl">
                <CardContent className="p-3 sm:p-4 flex gap-3 items-start">
                  <AlertTriangle className="w-4 h-4 dark:text-rose-400 text-rose-700 shrink-0 opacity-60 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="dark:text-slate-300 text-slate-700 text-xs sm:text-sm font-medium mb-1 line-through decoration-rose-500/50 truncate">{task.text}</p>
                    <div className="flex gap-1.5 flex-wrap">
                      <span className="text-[9px] sm:text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-500/10 dark:text-rose-400 text-rose-700 border border-rose-500/20">{task.type}</span>
                      <span className="text-[9px] sm:text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-orange-500/10 dark:text-orange-400 text-orange-700 border border-orange-500/20">Missed</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </motion.div>
      )}

      <motion.div variants={containerVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
        {/* Daily Quests */}
        <TourStep
          id="missions-intro"
          title="Daily Missions"
          description="These are the specific tasks you set up from the dashboard. Check them off as you complete them to earn XP and progress towards your daily goal."
          position="right"
          className="lg:col-span-2 space-y-3 sm:space-y-4"
        >
          <motion.div variants={itemVariants} className="space-y-3 sm:space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2 dark:text-slate-200 text-slate-900">
                <Target className="w-4 h-4 sm:w-5 sm:h-5 dark:text-cyan-400 text-cyan-700" />
                TODAY'S TARGETS
              </h2>
              <span className="text-xs font-mono dark:text-slate-400 text-slate-600">
                {completedTodayCount}/{todayTodos.length} done ({completionPct}%)
              </span>
            </div>
            {todayTodos.length === 0 ? (
              <Card className="rounded-xl">
                <CardContent className="p-6 sm:p-8 text-center text-xs sm:text-sm dark:text-slate-400 text-slate-600">
                  No tasks scheduled for today. Add some from the Dashboard or start a focused review session!
                </CardContent>
              </Card>
            ) : (
              todayTodos.map((quest) => (
                <motion.div
                  key={`todo-${quest.id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <Card
                    className={`group cursor-pointer transition-all duration-300 relative overflow-hidden rounded-xl ${
                      quest.completed ? 'border-green-500/30 bg-green-500/5' : 'hover:border-cyan-500/50'
                    }`}
                    onClick={() => toggleQuest(quest.id)}
                  >
                    <AnimatePresence>
                      {quest.completed && (
                        <motion.div
                          key="completion-flash"
                          className="absolute inset-0 bg-gradient-to-r from-emerald-500/20 to-transparent z-0 pointer-events-none"
                          initial={{ opacity: 0.8, scaleX: 0, originX: 0 }}
                          animate={{ opacity: 0, scaleX: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.7, ease: "easeOut" }}
                        />
                      )}
                    </AnimatePresence>
                    <CardContent className="p-3 sm:p-4 flex items-center justify-between gap-3 relative z-10">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <NeonCheckbox
                          checked={quest.completed}
                          onChange={() => {}}
                          color={quest.completed ? "green" : quest.priority === "High" ? "rose" : quest.priority === "Medium" ? "amber" : "cyan"}
                          className="pointer-events-none shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <span className={`text-xs sm:text-sm md:text-base font-semibold block leading-snug truncate ${quest.completed ? 'text-slate-500 line-through' : 'dark:text-slate-200 text-slate-900'}`}>
                            {quest.text}
                          </span>
                          <span className={`text-[9px] sm:text-[10px] font-mono px-1.5 py-0.5 rounded mt-1 inline-block ${quest.completed ? 'opacity-50 grayscale' : ''} dark:text-cyan-400 text-cyan-700 bg-cyan-400/10`}>
                            [{quest.type}]
                          </span>
                        </div>
                      </div>
                      <span className={`font-mono px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-xs sm:text-sm font-bold shrink-0 ${quest.completed ? 'dark:text-green-400 text-green-700 bg-green-500/10' : 'dark:text-cyan-400 text-cyan-700 bg-cyan-400/10'}`}>
                        +{quest.xpReward} XP
                      </span>
                    </CardContent>
                  </Card>
                </motion.div>
              ))
            )}
          </motion.div>
        </TourStep>

        {/* Live Consistency Tracker */}
        <motion.div variants={itemVariants} className="space-y-6">
          <TiltWrapper tiltAmount={4}>
            <Card className="border-blue-500/30 bg-gradient-to-br from-blue-500/5 to-transparent relative overflow-hidden transition-all duration-300">
              <div className="absolute -top-12 -right-12 w-48 h-48 bg-blue-500/10 rounded-full blur-[60px] pointer-events-none" />
              <CardHeader>
                <CardTitle className="flex items-center gap-2 dark:text-blue-400 text-blue-700">
                  <Activity className="w-5 h-5" />
                  CONSISTENCY TRACKER
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm dark:text-slate-300 text-slate-600">
                  {activePending.length > 0
                    ? `You have ${activePending.length} overdue ${activePending.length === 1 ? 'task' : 'tasks'}. Clearing a focused review session today keeps your momentum strong.`
                    : isMaxLevel
                    ? `Goal achieved! Keep logging revision blocks in maintenance mode to protect your ${streakDays}-day streak.`
                    : `No overdue backlog right now. Stay consistent with your daily target (${Math.max(0, Math.round(dailyTarget || 0)).toLocaleString()} XP/day) to grow your streak.`}
                </p>

                <div className="dark:bg-black/60 bg-white/75 p-4 rounded-xl border border-blue-500/30 space-y-2 shadow-[inset_0_2px_4px_rgba(15,23,42,0.05)]">
                  <p className="font-bold dark:text-slate-200 text-slate-900 truncate">
                    {topBacklogTask
                      ? topBacklogTask.chapter || topBacklogTask.text
                      : 'Daily Revision & Mastery Check'}
                  </p>
                  <div className="flex justify-between text-xs font-mono">
                    <span className="dark:text-slate-400 text-slate-600">Today: {hoursStudiedToday.toFixed(1)}h</span>
                    <span className="dark:text-emerald-400 text-emerald-700 font-bold">+{xpGainedToday.toLocaleString()} XP</span>
                  </div>
                  <div className="h-1.5 w-full dark:bg-slate-800 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-500"
                      style={{ width: `${completionPct}%` }}
                    />
                  </div>
                </div>

                {reviewNotice && (
                  <div className="flex items-center gap-2 text-xs font-medium dark:text-emerald-400 text-emerald-700 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{reviewNotice}</span>
                  </div>
                )}

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleStartReviewSession}
                  className="w-full font-bold tracking-widest border-blue-500/50 dark:text-blue-400 text-blue-700 hover:bg-blue-500/10 transition-all"
                >
                  {topBacklogTask ? 'QUEUE BACKLOG REVIEW' : 'START REVIEW SESSION'}
                </Button>
              </CardContent>
            </Card>
          </TiltWrapper>
        </motion.div>
      </motion.div>
    </div>
  );
});

export default Missions;
