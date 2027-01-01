import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Droplets,
  Dumbbell,
  Flame,
  Lock,
  Moon,
  NotebookPen,
  Pill,
  Sparkles,
  Timer,
  Users,
  Layers,
} from 'lucide-react';
import type { LifeOsAlignmentSummary } from '@/lib/lifeos/types';

interface LifeOsPortalGateProps {
  summary: LifeOsAlignmentSummary;
  onEnter: () => void;
  onEnterBrain?: () => void;
  playerName?: string;
  locked?: boolean;
}

const ARC_RADIUS = 84;
const CX = 110;
const CY = 110;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

let lifeOsShellPrefetched = false;
function prefetchLifeOsShell() {
  if (lifeOsShellPrefetched || typeof document === 'undefined') return;
  lifeOsShellPrefetched = true;
  ['/life-os/index.html', '/life-os/styles/life-os.css', '/life-os/styles/locked-in-merge.css'].forEach((href) => {
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    document.head.appendChild(link);
  });
}

export const LifeOsPortalGate = React.memo(function LifeOsPortalGate({
  summary,
  onEnter,
  onEnterBrain,
  playerName,
  locked = false,
}: LifeOsPortalGateProps) {
  const segments = useMemo(
    () => [
      {
        key: 'body',
        label: 'Body',
        percent: summary.areas.body.percent,
        ratio: summary.areas.body.percent != null ? summary.areas.body.percent / 100 : 0,
        color: '#ff7a2f',
        glow: 'rgba(255, 122, 47, 0.55)',
        start: 8,
        end: 82,
      },
      {
        key: 'mind',
        label: 'Mind',
        percent: summary.areas.mind.percent,
        ratio: summary.areas.mind.percent != null ? summary.areas.mind.percent / 100 : 0,
        color: '#5ac8fa',
        glow: 'rgba(90, 200, 250, 0.48)',
        start: 98,
        end: 172,
      },
      {
        key: 'work',
        label: 'Work',
        percent: summary.areas.work.percent,
        ratio: summary.areas.work.percent != null ? summary.areas.work.percent / 100 : 0,
        color: '#ffd9a0',
        glow: 'rgba(255, 217, 160, 0.45)',
        start: 188,
        end: 262,
      },
      {
        key: 'people',
        label: 'People',
        percent: summary.areas.people.percent,
        ratio: summary.areas.people.percent != null ? summary.areas.people.percent / 100 : 0,
        color: '#c084fc',
        glow: 'rgba(192, 132, 252, 0.45)',
        start: 278,
        end: 352,
      },
    ],
    [summary.areas],
  );

  const greetingName = (playerName || '').trim().split(/\s+/)[0] || '';
  const focusLabel =
    summary.focusMinutesToday >= 60
      ? `${(summary.focusMinutesToday / 60).toFixed(1).replace(/\.0$/, '')}h focus`
      : `${summary.focusMinutesToday}m focus`;

  const sleepLabel =
    summary.sleepHoursToday != null
      ? `${summary.sleepHoursToday}h / ${summary.sleepGoalHours}h sleep`
      : `Log sleep (${summary.sleepGoalHours}h goal)`;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Life OS 2027 Desktop Workspace Entrance"
      onPointerEnter={prefetchLifeOsShell}
      onFocus={prefetchLifeOsShell}
      className="group relative overflow-hidden rounded-[28px] border border-[#8ec5ff]/25 bg-[#070a0e] text-white shadow-[0_28px_80px_-24px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(220,238,255,0.28)]"
      style={{ minHeight: '340px' }}
    >
      {/* Guts moonlight backdrop matching Life OS default theme */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-[60%_38%] transition-transform duration-1000 ease-out group-hover:scale-[1.035]"
        style={{ backgroundImage: "url('/life-os/assets/li/guts.jpg')" }}
      />

      {/* Deep obsidian & moonlight-blue scrim */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(105deg, rgba(6,9,14,0.95) 0%, rgba(9,14,22,0.82) 45%, rgba(7,11,18,0.52) 76%, rgba(5,8,13,0.78) 100%)',
        }}
      />

      {/* Cool moonlight aura beneath alignment aperture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -bottom-24 h-[420px] w-[420px] rounded-full opacity-70 transition-opacity duration-700 group-hover:opacity-95"
        style={{
          background:
            'radial-gradient(circle, rgba(77,151,230,0.34) 0%, rgba(40,82,127,0.12) 52%, transparent 74%)',
        }}
      />

      {/* Subtle architectural hairline portal arch framing the right side */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-6 top-6 bottom-6 hidden xl:block w-[320px] rounded-t-[160px] rounded-b-[28px] border border-[#ffd9a0]/14 bg-gradient-to-b from-white/[0.04] via-transparent to-[#ff7a2f]/[0.05] shadow-[inset_0_1px_0_rgba(255,232,216,0.22)]"
      />

      {/* Inner Content Grid */}
      <div className="relative z-10 flex flex-col xl:flex-row items-stretch justify-between gap-8 p-8 xl:p-10">
        {/* Left: Editorial entrance copy, live telemetry chips & launch gate button */}
        <div className="flex flex-1 flex-col justify-between gap-6 min-w-0">
          <div className="space-y-4">
            {/* Eyebrow badge */}
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#ff9a52]/30 bg-[#1a100b]/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#ffd9a0] backdrop-blur-md">
                {locked ? (
                  <>
                    <Lock className="h-3 w-3 text-[#ff9a52]" />
                    Pro Workspace · ₹9 Trial / ₹99 Lifetime
                  </>
                ) : (
                  <>
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#ff7a2f] opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-[#ff7a2f]" />
                    </span>
                    Desktop Workspace · Live Sync
                  </>
                )}
              </span>
              {summary.daysToExam != null && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-black/40 px-3 py-1 text-[11px] font-medium text-white/80 backdrop-blur-md">
                  <Sparkles className="h-3 w-3 text-[#ff9a52]" />
                  {summary.examLabel}: {summary.daysToExam}d left
                </span>
              )}
            </div>

            {/* Title */}
            <div className="space-y-2">
              <h2 className="text-4xl xl:text-[46px] font-semibold tracking-[-0.035em] leading-[1.03] text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.6)]">
                Life OS{' '}
                <span className="bg-gradient-to-r from-[#ffd9a0] via-[#ff9a52] to-[#ff6a22] bg-clip-text text-transparent">
                  2027
                </span>
              </h2>
              <p className="max-w-xl text-[15px] leading-relaxed text-[#fff2e8]/78">
                {greetingName ? `${greetingName}, step into ` : 'Step into '}
                your full-screen daily sanctuary — where your LevelUp calendar, Tracker 360 roadmap,
                habits, focus timer, streak, and sleep live beside workouts, reading, water, and
                journal.
              </p>
            </div>
          </div>

          {/* Live Sync Telemetry Pills */}
          <div className="flex flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
              <CalendarClock className="h-3.5 w-3.5 text-[#ff7a2f]" />
              {summary.tasksDone}/{summary.tasksTotal} tasks today
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#ffd9a0]" />
              {summary.habitsDone}/{summary.habitsTotal} habits
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
              <Timer className="h-3.5 w-3.5 text-[#5ac8fa]" />
              {focusLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
              <Flame className="h-3.5 w-3.5 text-[#ff7a2f]" />
              {summary.streakDays}d streak
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
              <Moon className="h-3.5 w-3.5 text-[#c084fc]" />
              {sleepLabel}
            </span>
            {summary.backlogChaptersRemaining > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
                <Layers className="h-3.5 w-3.5 text-[#ffd9a0]" />
                {summary.backlogChaptersRemaining} roadmap{' '}
                {summary.backlogChaptersRemaining === 1 ? 'chapter' : 'chapters'}
              </span>
            )}
            {summary.waterLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#5ac8fa]/25 bg-[#0b1822]/65 px-3 py-2 text-xs font-medium text-[#d8f3ff] backdrop-blur-md tabular-nums">
                <Droplets className="h-3.5 w-3.5 text-[#5ac8fa]" />
                {summary.waterLabel}
              </span>
            )}
            {summary.workoutLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#ff7a2f]/25 bg-[#20110a]/65 px-3 py-2 text-xs font-medium text-[#ffe3cf] backdrop-blur-md tabular-nums">
                <Dumbbell className="h-3.5 w-3.5 text-[#ff7a2f]" />
                Workout {summary.workoutLabel}
              </span>
            )}
            {summary.suppsLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#ffd9a0]/25 bg-[#1e160a]/65 px-3 py-2 text-xs font-medium text-[#ffeed2] backdrop-blur-md tabular-nums">
                <Pill className="h-3.5 w-3.5 text-[#ffd9a0]" />
                {summary.suppsLabel}
              </span>
            )}
            {summary.readingLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs font-medium text-[#fff4ec] backdrop-blur-md tabular-nums">
                <BookOpen className="h-3.5 w-3.5 text-[#ffd9a0]" />
                {summary.readingLabel}
              </span>
            )}
            {summary.journalDone && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-950/50 px-3 py-2 text-xs font-medium text-emerald-200 backdrop-blur-md">
                <NotebookPen className="h-3.5 w-3.5 text-emerald-300" />
                Journal written
              </span>
            )}
            {summary.peopleLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#c084fc]/25 bg-[#190e24]/65 px-3 py-2 text-xs font-medium text-purple-100 backdrop-blur-md tabular-nums">
                <Users className="h-3.5 w-3.5 text-[#c084fc]" />
                {summary.peopleLabel}
              </span>
            )}
          </div>

          {/* Primary Entrance Gate CTA */}
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <motion.button
              type="button"
              id="enter-life-os-btn"
              onClick={onEnter}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.985 }}
              className="group/cta relative inline-flex items-center gap-3 overflow-hidden rounded-2xl border border-[#ffd9a0]/45 bg-gradient-to-b from-[#ff8f47] to-[#e45b18] px-7 py-3.5 text-[15px] font-semibold tracking-[-0.01em] text-[#1a0a04] shadow-[0_14px_38px_-10px_rgba(255,106,34,0.65),inset_0_1px_0_rgba(255,244,230,0.55)] transition-shadow hover:shadow-[0_18px_46px_-8px_rgba(255,122,47,0.82),inset_0_1px_0_rgba(255,244,230,0.75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd9a0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c0806] cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-transform duration-700 group-hover/cta:translate-x-full"
              />
              <span className="relative z-10">{locked ? 'Unlock Life OS · ₹9 / ₹99' : 'Enter Life OS'}</span>
              {locked ? (
                <Lock className="relative z-10 h-4 w-4" />
              ) : (
                <ArrowUpRight className="relative z-10 h-5 w-5 transition-transform duration-300 group-hover/cta:translate-x-0.5 group-hover/cta:-translate-y-0.5" />
              )}
            </motion.button>

            {onEnterBrain && !locked && (
              <button
                type="button"
                id="enter-brain-galaxy-btn"
                onClick={onEnterBrain}
                className="inline-flex items-center gap-2 rounded-2xl border border-[#8ec5ff]/35 bg-[#0b1320]/80 px-5 py-3.5 text-[14px] font-semibold text-[#e4f2ff] backdrop-blur-md transition-colors hover:bg-[#142236] cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#8ec5ff]" />
                Brain Galaxy
              </button>
            )}

            <div className="flex flex-col text-xs leading-snug text-[#fff2e8]/65">
              <span className="font-medium text-[#fff2e8]/85 tabular-nums">
                {summary.hasLiveLifeOsData
                  ? `${summary.syncedRecordsTotal} LevelUp + ${summary.personalEntriesCount || 0} personal Life OS entries live`
                  : `${summary.syncedRecordsTotal} LevelUp entries ready to sync`}
              </span>
              <span>Two-way sync · Personal Life OS entries stay isolated per account</span>
            </div>
          </div>
        </div>

        {/* Right: Smoked-Glass Live Alignment Aperture Ring (clickable gate preview) */}
        <button
          type="button"
          onClick={onEnter}
          aria-label={
            locked
              ? 'Unlock Life OS 2027 desktop workspace'
              : `Enter Life OS 2027. Daily alignment ${summary.overallPercent} percent`
          }
          className="relative flex flex-col items-center justify-center self-center xl:self-center shrink-0 rounded-full p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd9a0] cursor-pointer"
          style={{ width: '256px' }}
        >
          <div className="relative h-[220px] w-[220px]">
            {/* Ambient dark hole behind ring */}
            <div
              aria-hidden="true"
              className="absolute inset-4 rounded-full border border-white/10 bg-[#0a0605]/70 backdrop-blur-xl shadow-[inset_0_0_40px_rgba(0,0,0,0.65)] transition-transform duration-500 group-hover:scale-[1.03]"
            />

            <svg viewBox="0 0 220 220" className="relative z-10 h-full w-full" aria-hidden="true">
              {segments.map((seg) => {
                const trackD = describeArc(CX, CY, ARC_RADIUS, seg.start, seg.end);
                const sweep = (seg.end - seg.start) * seg.ratio;
                const fillD =
                  seg.ratio > 0.01
                    ? describeArc(CX, CY, ARC_RADIUS, seg.start, seg.start + Math.max(2, sweep))
                    : null;
                return (
                  <g key={seg.key}>
                    <path
                      d={trackD}
                      fill="none"
                      stroke="rgba(255,240,228,0.14)"
                      strokeWidth="10"
                      strokeLinecap="round"
                    />
                    {fillD && (
                      <path
                        d={fillD}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="10"
                        strokeLinecap="round"
                        style={{ filter: `drop-shadow(0 0 8px ${seg.glow})` }}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Center numerical readout */}
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center text-center">
              <span className="text-[48px] font-semibold leading-none tracking-[-0.04em] text-white tabular-nums">
                {summary.overallPercent}
                <span className="text-2xl font-medium text-[#ffd9a0]/90">%</span>
              </span>
              <span className="mt-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#fff2e8]/65">
                Of Today Done
              </span>
            </div>
          </div>

          {/* 4-pillar Life OS ring legend */}
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-medium tabular-nums">
            {segments.map((seg) => (
              <span
                key={seg.key}
                className={`inline-flex items-center gap-1.5 ${
                  seg.percent != null ? 'text-[#fff2e8]/88' : 'text-[#fff2e8]/42'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: seg.percent != null ? seg.color : 'rgba(255,242,232,0.22)' }}
                />
                {seg.label}
                {seg.percent != null && <span className="text-[#fff2e8]/65">{seg.percent}%</span>}
              </span>
            ))}
          </div>
        </button>
      </div>
    </motion.section>
  );
});
