import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Trophy, Globe, Users, MapPin, Flame, Brain, Clock, Medal, Info } from 'lucide-react';
import { useAppContext } from '@/context/AppContext';

interface BenchmarkPeer {
  id: string;
  name: string;
  level: number;
  xp: number;
  streak: number;
  deepWork: number;
  isCurrentUser: boolean;
}

const DEMO_BENCHMARKS: Record<string, BenchmarkPeer[]> = {
  global: [
    { id: 'demo-g1', name: 'Aryan S. (Demo)', level: 96, xp: 740000, streak: 310, deepWork: 1120, isCurrentUser: false },
    { id: 'demo-g2', name: 'Meera K. (Demo)', level: 82, xp: 520000, streak: 210, deepWork: 860, isCurrentUser: false },
    { id: 'demo-g3', name: 'Rohan D. (Demo)', level: 64, xp: 320000, streak: 140, deepWork: 640, isCurrentUser: false },
    { id: 'demo-g4', name: 'Priya M. (Demo)', level: 40, xp: 120000, streak: 62, deepWork: 290, isCurrentUser: false },
  ],
  regional: [
    { id: 'demo-r1', name: 'Kabir V. (Demo)', level: 74, xp: 430000, streak: 165, deepWork: 720, isCurrentUser: false },
    { id: 'demo-r2', name: 'Diya N. (Demo)', level: 55, xp: 240000, streak: 95, deepWork: 460, isCurrentUser: false },
    { id: 'demo-r3', name: 'Siddharth P. (Demo)', level: 32, xp: 80000, streak: 41, deepWork: 185, isCurrentUser: false },
  ],
  friends: [
    { id: 'demo-f1', name: 'Ananya G. (Demo)', level: 48, xp: 180000, streak: 72, deepWork: 340, isCurrentUser: false },
    { id: 'demo-f2', name: 'Dev J. (Demo)', level: 28, xp: 60000, streak: 29, deepWork: 140, isCurrentUser: false },
  ],
};

export default function HallOfFame() {
  const {
    playerName = 'Player',
    xp = 0,
    level = 1,
    streakDays = 0,
    totalXpGoal = 800000,
    history = [],
    hoursStudiedToday = 0,
  } = useAppContext();
  const [activeTab, setActiveTab] = useState<'global' | 'regional' | 'friends'>('global');

  const safeGoalXp = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800000;
  const safeXp = Number.isFinite(xp) && xp >= 0 ? xp : 0;
  const isMaxLevel = level >= 100 || safeXp >= safeGoalXp;
  const displayLevel = isMaxLevel ? 100 : Math.max(1, Math.min(100, Math.floor(level)));
  const remainingGoalXp = Math.max(0, Math.round(safeGoalXp - safeXp));
  const goalProgressPct = Math.min(100, Math.max(0, Math.round((safeXp / safeGoalXp) * 100)));

  const totalDeepWorkHours = useMemo(() => {
    const historyHours = (history || []).reduce(
      (sum, entry) => sum + (Number.isFinite(entry?.hoursStudied) && !entry?.isMissed ? Math.max(0, entry.hoursStudied) : 0),
      0
    );
    return Math.round(historyHours + (Number.isFinite(hoursStudiedToday) ? Math.max(0, hoursStudiedToday) : 0));
  }, [history, hoursStudiedToday]);

  const leaderboardData = useMemo(() => {
    const currentUserEntry: BenchmarkPeer = {
      id: 'current-user',
      name: `${playerName} (You)`,
      level: displayLevel,
      xp: Math.round(safeXp),
      streak: Math.max(0, streakDays),
      deepWork: totalDeepWorkHours,
      isCurrentUser: true,
    };
    const combined = [...(DEMO_BENCHMARKS[activeTab] || DEMO_BENCHMARKS.global), currentUserEntry];
    return combined
      .sort((a, b) => b.xp - a.xp)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }, [activeTab, playerName, displayLevel, safeXp, streakDays, totalDeepWorkHours]);

  const userStanding = leaderboardData.find(u => u.isCurrentUser);
  const peerAbove = userStanding && userStanding.rank > 1 ? leaderboardData[userStanding.rank - 2] : null;
  const xpToNextPeer = peerAbove ? Math.max(0, peerAbove.xp - Math.round(safeXp)) : 0;

  const tabs: { id: 'global' | 'regional' | 'friends'; label: string; icon: typeof Globe }[] = [
    { id: 'global', label: 'Global', icon: Globe },
    { id: 'regional', label: 'Regional', icon: MapPin },
    { id: 'friends', label: 'Friends', icon: Users },
  ];

  const earnedBadges = [
    { name: 'Deep Focus', unlocked: totalDeepWorkHours >= 10, icon: Brain, color: 'dark:text-purple-400 text-purple-700', bg: 'bg-purple-500/10', border: 'border-purple-500/25' },
    { name: '7-Day Streak', unlocked: streakDays >= 7, icon: Flame, color: 'dark:text-orange-400 text-orange-700', bg: 'bg-orange-500/10', border: 'border-orange-500/25' },
    { name: 'Level 25+', unlocked: displayLevel >= 25, icon: Clock, color: 'dark:text-blue-400 text-blue-700', bg: 'bg-blue-500/10', border: 'border-blue-500/25' },
    { name: isMaxLevel ? 'Goal MAX' : 'Goal Chaser', unlocked: isMaxLevel || goalProgressPct >= 50, icon: Trophy, color: 'dark:text-amber-400 text-amber-700', bg: 'bg-amber-500/10', border: 'border-amber-500/25' },
  ];

  return (
    <div className="space-y-8 pb-12">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-amber-500 to-amber-700 dark:from-amber-200 dark:to-amber-600">
            HALL OF FAME
          </h1>
          <p className="dark:text-amber-400 text-amber-700 font-mono text-sm mt-1 flex items-center gap-2">
            <Trophy className="w-4 h-4" />
            YOUR REAL XP VS DEMO BENCHMARKS
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs font-mono dark:text-amber-300 text-amber-800">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>Demo Rankings • Peer profiles are sample benchmarks</span>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <div className="flex gap-2 p-1 rounded-lg border dark:border-white/10 border-slate-200 dark:bg-black bg-white/80 backdrop-blur-md w-fit shadow-[inset_0_1px_4px_rgba(15,23,42,0.06)]">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2 ${
                  activeTab === tab.id
                    ? 'dark:text-amber-400 text-amber-700'
                    : 'dark:text-slate-400 text-slate-600 hover:dark:text-slate-200 hover:text-slate-900'
                }`}
              >
                {activeTab === tab.id && (
                  <motion.div
                    layoutId="hof-tab"
                    className="absolute inset-0 bg-amber-500/10 border border-amber-500/30 rounded-md"
                    initial={false}
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                )}
                <tab.icon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            ))}
          </div>

          <Card className="border-amber-500/25 overflow-hidden">
            <CardContent className="p-0">
              <div className="divide-y dark:divide-white/5 divide-slate-200/80">
                {leaderboardData.map((entry, index) => {
                  const entryIsMax = entry.isCurrentUser ? isMaxLevel : entry.level >= 100;
                  return (
                    <motion.div
                      key={entry.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.05 }}
                      className={`flex items-center gap-4 p-4 transition-colors ${
                        entry.isCurrentUser
                          ? 'bg-amber-500/10 border-l-4 border-l-amber-500'
                          : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="w-12 text-center font-black text-xl text-slate-500">
                        {entry.rank === 1 ? (
                          <Medal className="w-7 h-7 dark:text-yellow-400 text-yellow-600 mx-auto" />
                        ) : entry.rank === 2 ? (
                          <Medal className="w-7 h-7 dark:text-slate-300 text-slate-500 mx-auto" />
                        ) : entry.rank === 3 ? (
                          <Medal className="w-7 h-7 dark:text-amber-400 text-amber-700 mx-auto" />
                        ) : (
                          `#${entry.rank}`
                        )}
                      </div>

                      <div className="w-11 h-11 rounded-full border flex-shrink-0 flex items-center justify-center font-black text-xs select-none dark:bg-slate-800 bg-slate-100 dark:border-slate-700 border-slate-300 dark:text-slate-200 text-slate-800">
                        {entry.name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h3 className={`font-bold truncate ${entry.isCurrentUser ? 'dark:text-amber-300 text-amber-800' : 'dark:text-slate-200 text-slate-900'}`}>
                          {entry.name}
                        </h3>
                        <div className="flex items-center gap-3 text-xs dark:text-slate-400 text-slate-600 font-mono mt-0.5">
                          <span className="flex items-center gap-1"><Flame className="w-3 h-3 dark:text-orange-400 text-orange-600" /> {entry.streak}d</span>
                          <span className="flex items-center gap-1"><Brain className="w-3 h-3 dark:text-purple-400 text-purple-700" /> {entry.deepWork}h</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-black text-base dark:text-slate-100 text-slate-900 flex items-center justify-end gap-1.5">
                          {entryIsMax ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-mono">
                              MAX
                            </span>
                          ) : (
                            `LVL ${entry.level}`
                          )}
                        </div>
                        <div className="text-xs font-mono dark:text-amber-400 text-amber-700">{entry.xp.toLocaleString()} XP</div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-cyan-500/25">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 dark:text-cyan-400 text-cyan-700">
                <Trophy className="w-5 h-5" />
                Your Standing
              </CardTitle>
              <CardDescription>
                {peerAbove
                  ? `Rank #${userStanding?.rank} in this demo board. ${xpToNextPeer.toLocaleString()} XP behind ${peerAbove.name}.`
                  : `Rank #1 in this demo board! You lead all sample benchmarks.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex justify-between text-xs sm:text-sm mb-1.5 font-mono gap-2">
                  <span className="dark:text-slate-300 text-slate-700">
                    {isMaxLevel ? 'Goal Complete' : `Main Goal (${safeGoalXp.toLocaleString()} XP)`}
                  </span>
                  <span className="dark:text-cyan-400 text-cyan-700 font-bold">
                    {isMaxLevel ? 'MAX' : `${remainingGoalXp.toLocaleString()} left`}
                  </span>
                </div>
                <div className="h-2 dark:bg-slate-800 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-cyan-500 transition-all duration-500" style={{ width: `${goalProgressPct}%` }} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Medal className="w-5 h-5 dark:text-slate-400 text-slate-600" />
                Milestone Badges
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              {earnedBadges.map((badge) => (
                <div
                  key={badge.name}
                  className={`flex flex-col items-center justify-center p-4 rounded-xl border text-center gap-2 transition-opacity ${
                    badge.unlocked
                      ? `${badge.border} ${badge.bg}`
                      : 'dark:border-slate-800 border-slate-200 dark:bg-slate-900/40 bg-slate-100/70 opacity-50 grayscale'
                  }`}
                >
                  <badge.icon className={`w-7 h-7 ${badge.color}`} />
                  <span className="text-xs font-bold dark:text-slate-200 text-slate-800">{badge.name}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
