import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Download, Lock, RotateCcw, Sparkles, X } from 'lucide-react';
import { getLocalDateString, getRankInfo, profileKey } from '@/lib/utils';

interface TimeCapsuleRecord {
  note: string;
  sealedAt: string;
}

interface Level100VaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  playerName: string;
  level: number;
  xp: number;
  streakDays: number;
  questionsSolved: number;
  targetExam?: string;
  history: Array<{ date?: string; hoursStudied?: number; completedTasks?: unknown[] }>;
  syllabus: Record<string, Array<{ pyq?: number; accuracy?: number; lectures?: number }>>;
}

const CAPSULE_SUFFIX = 'level100_capsule';
const PRESTIGE_SUFFIX = 'prestige_cycle';
const MAX_CAPSULE_CHARS = 600;

function readCapsule(): TimeCapsuleRecord | null {
  try {
    const raw = localStorage.getItem(profileKey(CAPSULE_SUFFIX));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TimeCapsuleRecord>;
    if (typeof parsed.note === 'string' && parsed.note.trim()) {
      return {
        note: parsed.note.slice(0, MAX_CAPSULE_CHARS),
        sealedAt: typeof parsed.sealedAt === 'string' ? parsed.sealedAt : getLocalDateString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function readPrestigeCycle(): number {
  try {
    const raw = Number(localStorage.getItem(profileKey(PRESTIGE_SUFFIX)) || '0');
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
}

export const Level100VaultModal: React.FC<Level100VaultModalProps> = ({
  isOpen,
  onClose,
  playerName,
  level,
  xp,
  streakDays,
  questionsSolved,
  targetExam,
  history,
  syllabus,
}) => {
  const isUnlocked = level >= 100;
  const rankInfo = getRankInfo(isUnlocked ? 100 : level, targetExam);
  const certificateRef = useRef<HTMLDivElement>(null);

  const [capsule, setCapsule] = useState<TimeCapsuleRecord | null>(() => readCapsule());
  const [draftNote, setDraftNote] = useState('');
  const [prestigeCycle, setPrestigeCycle] = useState<number>(() => readPrestigeCycle());
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCapsule(readCapsule());
    setPrestigeCycle(readPrestigeCycle());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const wrapped = useMemo(() => {
    const totalDays = Array.isArray(history) ? history.length : 0;
    const totalHours = Array.isArray(history)
      ? history.reduce((sum, h) => sum + (Number(h?.hoursStudied) || 0), 0)
      : 0;
    const totalTasks = Array.isArray(history)
      ? history.reduce((sum, h) => sum + (Array.isArray(h?.completedTasks) ? h.completedTasks.length : 0), 0)
      : 0;
    let masteredChapters = 0;
    if (syllabus && typeof syllabus === 'object') {
      for (const chapters of Object.values(syllabus)) {
        if (!Array.isArray(chapters)) continue;
        for (const ch of chapters) {
          const avg = ((Number(ch?.pyq) || 0) + (Number(ch?.accuracy) || 0) + (Number(ch?.lectures) || 0)) / 3;
          if (avg >= 75) masteredChapters += 1;
        }
      }
    }
    return {
      totalDays,
      totalHours: Math.round(totalHours),
      totalTasks,
      masteredChapters,
      completedDate: getLocalDateString(),
    };
  }, [history, syllabus]);

  if (!isOpen) return null;

  const handleSealCapsule = () => {
    const trimmed = draftNote.trim().slice(0, MAX_CAPSULE_CHARS);
    if (!trimmed) {
      setStatusMessage('Write a short message to your future Level 100 self first.');
      return;
    }
    const record: TimeCapsuleRecord = { note: trimmed, sealedAt: getLocalDateString() };
    try {
      localStorage.setItem(profileKey(CAPSULE_SUFFIX), JSON.stringify(record));
      setCapsule(record);
      setDraftNote('');
      setStatusMessage('Time capsule sealed locally. It unlocks automatically at Level 100.');
    } catch {
      setStatusMessage('Could not save time capsule on this device.');
    }
  };

  const handleStartPrestige = () => {
    const next = prestigeCycle + 1;
    try {
      localStorage.setItem(profileKey(PRESTIGE_SUFFIX), String(next));
      setPrestigeCycle(next);
      setStatusMessage(`Prestige Cycle ${next} activated! Your XP, streak, and history remain safely intact.`);
    } catch {
      setStatusMessage('Could not update prestige badge.');
    }
  };

  const handleDownloadCertificate = async () => {
    if (!certificateRef.current) return;
    setIsExporting(true);
    setStatusMessage(null);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(certificateRef.current, {
        scale: 2,
        backgroundColor: '#090d16',
        useCORS: true,
      });
      const link = document.createElement('a');
      link.download = `levelup-level100-certificate-${getLocalDateString()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setStatusMessage('Gold Certificate downloaded as PNG.');
    } catch (err) {
      console.error('Certificate export failed:', err);
      setStatusMessage('Could not export certificate image. Try again.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="level100-vault-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-amber-400/40 bg-slate-950 text-slate-100 shadow-2xl p-5 sm:p-7 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-amber-400 font-bold">
              {isUnlocked ? 'Ascension Vault Unlocked' : 'Day-1 Time Capsule'}
            </p>
            <h2 id="level100-vault-title" className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
              {isUnlocked ? `${rankInfo.title}` : 'Seal Your Level 100 Vault'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vault modal"
            className="min-w-[44px] min-h-[44px] rounded-xl border border-white/10 hover:bg-white/10 flex items-center justify-center text-slate-300 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isUnlocked ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300 leading-relaxed flex gap-3">
              <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <p>
                Write a private note to your future Level 100 self. It stays sealed on this device and unlocks alongside your Gold Certificate and Journey Wrapped summary the moment you hit Level 100.
              </p>
            </div>
            {capsule ? (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1">
                <p className="text-xs font-mono uppercase tracking-wider text-emerald-300 font-bold">
                  Sealed on {capsule.sealedAt}
                </p>
                <p className="text-sm text-slate-200">
                  Your message is safely locked away until Level 100. Keep going — Level {level} of 100!
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value.slice(0, MAX_CAPSULE_CHARS))}
                  rows={4}
                  placeholder="Dear future me who made it to Level 100..."
                  className="w-full rounded-2xl border border-white/15 bg-black/50 p-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-slate-400">
                    {draftNote.length} / {MAX_CAPSULE_CHARS}
                  </span>
                  <button
                    type="button"
                    onClick={handleSealCapsule}
                    className="min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm transition cursor-pointer"
                  >
                    Seal Capsule
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div
              ref={certificateRef}
              className="rounded-2xl border-2 border-amber-400/70 bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/60 p-6 sm:p-8 text-center space-y-4"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[11px] font-mono uppercase tracking-[0.2em] font-bold">
                <Award className="w-3.5 h-3.5" />
                <span>Level 100 Ascension Certificate</span>
              </div>
              <p className="text-xs uppercase tracking-[0.25em] text-slate-400">Awarded to</p>
              <p className="text-3xl sm:text-4xl font-black text-white tracking-tight">{playerName || 'Aspirant'}</p>
              <p className="text-sm font-bold text-amber-300">
                {rankInfo.title}
                {prestigeCycle > 0 ? ` · Prestige ${prestigeCycle}` : ''}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/10">
                <div>
                  <p className="text-lg font-black text-cyan-300 font-mono">{wrapped.totalHours.toLocaleString()}h</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Focused Study</p>
                </div>
                <div>
                  <p className="text-lg font-black text-emerald-300 font-mono">{questionsSolved.toLocaleString()}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Questions</p>
                </div>
                <div>
                  <p className="text-lg font-black text-amber-300 font-mono">{wrapped.totalDays}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Days Logged</p>
                </div>
                <div>
                  <p className="text-lg font-black text-purple-300 font-mono">{xp.toLocaleString()}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Total XP</p>
                </div>
              </div>
              <p className="text-[11px] font-mono text-slate-400 pt-2">
                {wrapped.masteredChapters} chapters at 75%+ mastery · {wrapped.totalTasks} tasks completed · Streak {streakDays}d · {wrapped.completedDate}
              </p>
            </div>

            {capsule && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-2">
                <p className="text-xs font-mono uppercase tracking-wider text-amber-300 font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Unsealed Letter from {capsule.sealedAt}</span>
                </p>
                <p className="text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">{capsule.note}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadCertificate}
                disabled={isExporting}
                className="min-h-[44px] flex-1 min-w-[180px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? 'Rendering PNG…' : 'Download Certificate PNG'}</span>
              </button>
              <button
                type="button"
                onClick={handleStartPrestige}
                className="min-h-[44px] px-5 rounded-xl border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{prestigeCycle > 0 ? `Prestige ${prestigeCycle + 1}` : 'Start Prestige I'}</span>
              </button>
            </div>
          </div>
        )}

        {statusMessage && (
          <p role="status" className="text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5">
            {statusMessage}
          </p>
        )}
      </div>
    </div>
  );
};
