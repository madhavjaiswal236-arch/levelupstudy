import React, { useMemo, useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { TiltWrapper } from '../components/TiltWrapper';
import { Trophy, Swords, Flame, ChevronUp, ChevronDown, Info } from 'lucide-react';
import { useAppContext } from '../context/AppContext';

interface RivalEntry {
  id: number;
  name: string;
  score: number;
  rank: number;
  trend: 'up' | 'down' | 'same';
  isPeer: boolean;
  isCurrentUser?: boolean;
}

const DEMO_PEERS: RivalEntry[] = [
  { id: 1, name: 'Aarav Sharma (Demo)', score: 285, rank: 1, trend: 'up', isPeer: false },
  { id: 2, name: 'Riya Patel (Demo)', score: 278, rank: 2, trend: 'same', isPeer: false },
  { id: 3, name: 'Kabir Singh (Demo)', score: 270, rank: 3, trend: 'up', isPeer: true },
  { id: 5, name: 'Ananya Gupta (Demo)', score: 260, rank: 5, trend: 'up', isPeer: false },
  { id: 6, name: 'Dev Joshi (Demo)', score: 255, rank: 6, trend: 'down', isPeer: false },
];

const Rivals = React.memo(function Rivals({ onNavigate }: { onNavigate?: (tab: string) => void } = {}) {
  const {
    playerName = 'Player',
    accuracy = 0,
    hoursStudiedToday = 0,
    practiceSessions = [],
    xp = 0,
    level = 1,
    totalXpGoal = 800000,
  } = useAppContext();

  const safeGoalXp = Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800000;
  const safeXp = Number.isFinite(xp) && xp >= 0 ? xp : 0;
  const isMaxLevel = level >= 100 || safeXp >= safeGoalXp;

  // Bounded 0–300 score derived proportionally from the user's finalised totalXpGoal
  const userScore = useMemo(() => {
    const ratio = Math.min(1, Math.max(0, safeXp / safeGoalXp));
    return Math.min(300, Math.max(0, Math.round(ratio * 300)));
  }, [safeXp, safeGoalXp]);

  const [peers, setPeers] = useState<RivalEntry[]>(DEMO_PEERS);

  // Subtle demo peer simulation without direct state mutation
  useEffect(() => {
    const interval = setInterval(() => {
      setPeers(prev =>
        prev.map(u => {
          if (!u.isPeer) return u;
          const bump = Math.random() > 0.6 ? 1 : 0;
          return bump ? { ...u, score: Math.min(300, u.score + bump) } : u;
        })
      );
    }, 8000);
    return () => clearInterval(interval);
  }, []);

  const leaderboard = useMemo(() => {
    const userRow: RivalEntry = {
      id: 4,
      name: `${playerName} (You)`,
      score: userScore,
      rank: 4,
      trend: safeXp > 0 ? 'up' : 'same',
      isPeer: false,
      isCurrentUser: true,
    };
    return [...peers, userRow]
      .sort((a, b) => b.score - a.score)
      .map((u, i) => ({ ...u, rank: i + 1 }));
  }, [peers, playerName, userScore, safeXp]);

  const buddy = leaderboard.find(u => u.isPeer);
  const scoreGap = buddy ? Math.max(0, buddy.score - userScore) : 0;
  const lastSession = practiceSessions.length > 0 ? practiceSessions[practiceSessions.length - 1] : null;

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
          <h1 className="text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-purple-500 to-pink-500">
            PEER PROGRESS
          </h1>
          <p className="dark:text-purple-400 text-purple-700 font-mono text-sm mt-1 flex items-center gap-2">
            <Swords className="w-4 h-4" />
            STUDY BUDDIES &amp; MOCK BENCHMARK (0–300)
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 text-xs font-mono dark:text-purple-300 text-purple-800">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>Demo Study Buddies • Your score is real</span>
        </div>
      </motion.header>

      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-purple-500/10 border border-purple-500/40 p-6 rounded-xl relative overflow-hidden"
      >
        <div className="absolute -top-16 -right-16 w-80 h-80 bg-purple-500/10 rounded-full blur-[80px] pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl font-black dark:text-purple-300 text-purple-800 flex items-center gap-3 uppercase tracking-wider">
              <Flame className="w-7 h-7 animate-pulse dark:text-purple-400 text-purple-700" />
              Study Buddy Benchmark
            </h2>
            <p className="dark:text-purple-200 text-purple-900/80 mt-2 font-mono text-sm">
              {scoreGap > 0
                ? <>Demo buddy Kabir Singh is currently <span className="font-bold dark:text-white text-slate-900">{scoreGap} pts</span> ahead on the 300-point scale.</>
                : <>You have passed Kabir Singh on the 300-point demo scale! {isMaxLevel ? 'MAX Level reached.' : ''}</>}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('dashboard')}
            className="px-8 py-3.5 bg-purple-600 hover:bg-purple-500 text-white font-black tracking-widest rounded-lg transition-all shadow-md whitespace-nowrap cursor-pointer"
          >
            START STUDYING
          </button>
        </div>
      </motion.div>

      <motion.div variants={containerVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <motion.div variants={itemVariants} className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 dark:text-slate-200 text-slate-900">
                <Trophy className="w-5 h-5 dark:text-amber-400 text-amber-600" />
                DEMO RANKINGS (Scaled to Your Goal)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y dark:divide-white/5 divide-slate-200/80">
                {leaderboard.map((user) => (
                  <div
                    key={user.id}
                    className={`flex items-center justify-between p-4 transition-colors ${
                      user.isCurrentUser
                        ? 'bg-cyan-500/10 border-l-4 border-cyan-500'
                        : user.isPeer
                        ? 'bg-purple-500/5 border-l-4 border-purple-500'
                        : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className={`w-8 text-center font-mono font-bold ${
                        user.rank === 1 ? 'dark:text-amber-400 text-amber-600' :
                        user.rank === 2 ? 'dark:text-slate-300 text-slate-600' :
                        user.rank === 3 ? 'text-amber-700' : 'text-slate-500'
                      }`}>
                        #{user.rank}
                      </div>
                      <div className="font-bold dark:text-slate-200 text-slate-900 flex items-center gap-2 truncate">
                        <span className="truncate">{user.name}</span>
                        {user.isPeer && <span className="text-[10px] bg-purple-500/20 dark:text-purple-300 text-purple-800 px-2 py-0.5 rounded uppercase tracking-wider shrink-0">Demo</span>}
                        {user.isCurrentUser && (
                          <span className="text-[10px] bg-cyan-500/20 dark:text-cyan-300 text-cyan-800 px-2 py-0.5 rounded uppercase tracking-wider shrink-0">
                            {isMaxLevel ? 'MAX' : 'You'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-5 shrink-0">
                      <div className="font-mono text-xl font-black dark:text-white text-slate-900">
                        {user.score}<span className="text-xs font-normal text-slate-500">/300</span>
                      </div>
                      <div className="w-6 flex justify-center">
                        {user.trend === 'up' ? <ChevronUp className="w-5 h-5 dark:text-green-400 text-green-700" /> :
                        user.trend === 'down' ? <ChevronDown className="w-5 h-5 dark:text-red-400 text-red-700" /> :
                        <span className="text-slate-500">-</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={itemVariants} className="space-y-6">
          <TiltWrapper tiltAmount={4}>
            <Card className="border-purple-500/30">
              <CardHeader>
                <CardTitle className="text-lg font-bold flex items-center gap-2 dark:text-purple-400 text-purple-700">
                  <Swords className="w-5 h-5" />
                  PEER ANALYSIS
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm dark:text-slate-400 text-slate-600">
                    <span>Demo Benchmark Accuracy</span>
                    <span className="dark:text-green-400 text-green-700 font-mono">88%</span>
                  </div>
                  <div className="flex justify-between text-sm dark:text-slate-400 text-slate-600">
                    <span>Your Accuracy</span>
                    <span className="dark:text-amber-400 text-amber-700 font-mono">{accuracy}%</span>
                  </div>
                </div>

                <div className="pt-4 border-t dark:border-white/10 border-slate-200">
                  <h4 className="text-sm font-bold dark:text-slate-300 text-slate-700 mb-2">Recent Activity</h4>
                  <ul className="space-y-3 text-sm">
                    <li className="flex items-start gap-2 dark:text-slate-400 text-slate-600">
                      <span className="dark:text-purple-400 text-purple-700 mt-0.5">•</span>
                      {lastSession
                        ? `Scored ${lastSession.correct}/${lastSession.attempted} in ${lastSession.chapter}`
                        : `Logged ${practiceSessions.length} practice sessions`}
                    </li>
                    <li className="flex items-start gap-2 dark:text-slate-400 text-slate-600">
                      <span className="dark:text-purple-400 text-purple-700 mt-0.5">•</span>
                      Logged {hoursStudiedToday} hours of Deep Work today
                    </li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </TiltWrapper>
        </motion.div>
      </motion.div>
    </div>
  );
});

export default Rivals;
