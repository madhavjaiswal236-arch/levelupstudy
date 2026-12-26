import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
 return twMerge(clsx(inputs))
}

const sanitizeXpGoal = (totalXpGoal: number): number =>
  Number.isFinite(totalXpGoal) && totalXpGoal > 0 ? totalXpGoal : 800000;

export const MAX_LEVEL = 100;

export const getXpForLevel = (level: number, totalXpGoal: number = 800000) => {
  const safeLevel = Number.isFinite(level) ? Math.floor(level) : 1;
  if (safeLevel <= 1) return 0;
  const safeGoal = sanitizeXpGoal(totalXpGoal);
  const clampedLevel = Math.min(safeLevel, MAX_LEVEL);
  const raw = Math.floor(safeGoal * Math.pow((clampedLevel - 1) / 99, 2));
  // Ensure strict monotonicity on small goals (e.g., 1,000 XP) so 1 XP never jumps straight from Lvl 1 to Lvl 5
  const minMonotonic = Math.min(clampedLevel - 1, Math.floor(safeGoal));
  return Math.min(Math.floor(safeGoal), Math.max(minMonotonic, raw));
};

export const getLevelFromXp = (xp: number, totalXpGoal: number = 800000) => {
  if (xp === Infinity) return MAX_LEVEL;
  if (!Number.isFinite(xp) || xp <= 0) return 1;
  const safeXp = Math.floor(xp);
  const safeGoal = sanitizeXpGoal(totalXpGoal);
  if (safeXp >= safeGoal) return MAX_LEVEL;
  let lvl = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Math.pow(safeXp / safeGoal, 0.5) * 99) + 1));
  // Enforce exact monotonic bijection: safeXp >= getXpForLevel(L) <=> getLevelFromXp(safeXp) >= L
  while (lvl < MAX_LEVEL && safeXp >= getXpForLevel(lvl + 1, safeGoal)) {
    lvl++;
  }
  while (lvl > 1 && safeXp < getXpForLevel(lvl, safeGoal)) {
    lvl--;
  }
  return lvl;
};

export const getLevelProgress = (xp: number, level: number, totalXpGoal: number = 800000) => {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  const safeLevel = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  if (safeLevel >= 100) return 100;
  const safeGoal = sanitizeXpGoal(totalXpGoal);
  const currentLevelStartXp = getXpForLevel(safeLevel, safeGoal);
  const nextLevelStartXp = getXpForLevel(safeLevel + 1, safeGoal);
  const xpInCurrentLevel = Math.max(0, safeXp - currentLevelStartXp);
  const xpNeededForNextLevel = Math.max(1, nextLevelStartXp - currentLevelStartXp);
  return Math.min(100, Math.max(0, (xpInCurrentLevel / xpNeededForNextLevel) * 100));
};

export const getRankInfo = (level: number, targetExam?: string) => {
 const exam = String(targetExam || '').trim().toUpperCase();
 const isNeet = exam.includes('NEET');
 const isJee = exam.includes('JEE');
 const legendTitle = isNeet
  ? 'AIIMS Legend 🏆'
  : isJee || !exam
   ? 'IIT Legend 🏆'
   : 'Apex Legend 🏆';
 const contenderTitle = isNeet
  ? 'AIIMS Contender'
  : isJee || !exam
   ? 'IIT Contender'
   : 'Apex Contender';
 if (level >= 100) return { rank: 'God Tier', title: legendTitle, color: 'dark:text-emerald-400 text-emerald-700', bg: 'bg-emerald-500/20', border: 'border-emerald-500/50' };
 if (level >= 91) return { rank: 'S+', title: 'AIR 1 Slayer', color: 'dark:text-green-400 text-green-700', bg: 'bg-green-500/20', border: 'border-green-500/50' };
 if (level >= 71) return { rank: 'S', title: contenderTitle, color: 'dark:text-yellow-400 text-yellow-700', bg: 'bg-yellow-500/20', border: 'border-yellow-500/50' };
 if (level >= 51) return { rank: 'A', title: 'Advanced Challenger', color: 'dark:text-red-400 text-red-700', bg: 'bg-red-500/20', border: 'border-red-500/50' };
 if (level >= 36) return { rank: 'B', title: 'Aspirant Warrior', color: 'dark:text-purple-400 text-purple-700', bg: 'bg-purple-500/20', border: 'border-purple-500/50' };
 if (level >= 21) return { rank: 'C', title: 'Problem Solver', color: 'dark:text-blue-400 text-blue-700', bg: 'bg-blue-500/20', border: 'border-blue-500/50' };
 if (level >= 11) return { rank: 'D', title: 'Concept Builder', color: 'dark:text-slate-300 text-slate-600', bg: 'bg-slate-500/20', border: 'border-slate-500/50' };
 return { rank: 'E', title: 'Foundation Starter', color: 'dark:text-amber-400 text-amber-700', bg: 'bg-amber-500/20', border: 'border-amber-500/50' };
};

export const predictNextLecture = (subject: string, chapter: string, todos: any[], history: any[], syllabus: any) => {
  if (!subject || !chapter) return '';

  const stat = syllabus?.[subject]?.find((c: any) => c.name === chapter);

  const pendingLecTasks = todos.filter((t: any) => 
    !t.isDeleted &&
    !t.completed && 
    t.subject === subject && 
    t.chapter === chapter && 
    (t.type === 'Lecture' || t.type === 'Theory') &&
    t.lectureNumber !== undefined
  );

  const completedLecTasks = history.flatMap((h: any) => h.completedTasks || []).filter((t: any) => 
    t.subject === subject && 
    t.chapter === chapter && 
    (t.type === 'Lecture' || t.type === 'Theory') &&
    t.lectureNumber !== undefined
  );

  let maxScheduled = 0;
  if (pendingLecTasks.length > 0) {
    maxScheduled = Math.max(...pendingLecTasks.map((t: any) => Number(t.lectureNumber) || 0));
  }

  let maxCompleted = 0;
  if (completedLecTasks.length > 0) {
    maxCompleted = Math.max(...completedLecTasks.map((t: any) => Number(t.lectureNumber) || 0));
  }

  const syllabusLastLec = stat?.lastLectureNumber || 0;

  return String(Math.max(maxScheduled, maxCompleted, syllabusLastLec) + 1);
};

export interface RetryOptions {
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffFactor?: number;
  shouldRetry?: (error: any) => boolean;
}

export async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 3;
  const initialDelayMs = options.initialDelayMs ?? 500;
  const maxDelayMs = options.maxDelayMs ?? 10000;
  const backoffFactor = options.backoffFactor ?? 2;
  const shouldRetry = options.shouldRetry ?? (() => true);

  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      attempt++;
      if (attempt > maxRetries || !shouldRetry(error)) {
        throw error;
      }
      const calculatedDelay = initialDelayMs * Math.pow(backoffFactor, attempt - 1);
      const jitter = Math.random() * 250;
      const delayMs = Math.min(calculatedDelay + jitter, maxDelayMs);

      console.warn(`[Exponential Backoff ${attempt}/${maxRetries}] Operation failed. Retrying in ${Math.round(delayMs)}ms...`, error);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

let cachedRolloverTime: string | null = null;
let isRolloverCacheInitialized = false;

export const setCachedRolloverTime = (time: string | null) => {
  cachedRolloverTime = time;
  isRolloverCacheInitialized = true;
};

export function getRolloverOffsetHours(customRolloverTime?: string | number): number {
  let offset = 3;

  if (typeof customRolloverTime === "number" && Number.isFinite(customRolloverTime)) {
    return Math.min(12, Math.max(0, Math.floor(customRolloverTime)));
  }

  let timeStr = typeof customRolloverTime === "string" ? customRolloverTime : undefined;
  if (!timeStr) {
    if (isRolloverCacheInitialized) {
      timeStr = cachedRolloverTime || undefined;
    } else {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          const saved =
            localStorage.getItem(getActiveExtendedSettingsKey());
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && typeof parsed.rolloverTime === "string") {
              timeStr = parsed.rolloverTime;
              cachedRolloverTime = timeStr;
            }
          }
        }
      } catch {
        // ignore storage read issues
      } finally {
        isRolloverCacheInitialized = true;
      }
    }
  }

  if (timeStr) {
    const [hours, minutes] = timeStr.split(":");
    if (hours !== undefined) {
      const parsedHours = parseInt(hours, 10);
      const parsedMinutes = minutes !== undefined ? parseInt(minutes, 10) : 0;
      if (Number.isFinite(parsedHours)) {
        const safeMins = Number.isFinite(parsedMinutes) ? Math.min(59, Math.max(0, parsedMinutes)) : 0;
        offset = Math.min(12, Math.max(0, parsedHours + safeMins / 60));
      }
    }
  }

  return offset;
}

/**
 * DST-safe calendar day addition on YYYY-MM-DD strings (FORT-022).
 */
export function addCalendarDays(dateStr: string, days: number): string {
  const match = String(dateStr || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match || !Number.isFinite(days)) return dateStr;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utcNoon = new Date(Date.UTC(y, m - 1, d + Math.trunc(days), 12, 0, 0));
  const yy = utcNoon.getUTCFullYear();
  const mm = String(utcNoon.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(utcNoon.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function getLogicalDate(customRolloverTime?: string | number): Date {
  const offset = getRolloverOffsetHours(customRolloverTime);
  // Shift milliseconds directly so DST spring-forward/fall-back hours do not drift logical date boundaries
  return new Date(Date.now() - offset * 60 * 60 * 1000);
}

export function getLogicalYesterdayDate(customRolloverTime?: string | number): Date {
  const todayStr = getLocalDateString(getLogicalDate(customRolloverTime));
  const yStr = addCalendarDays(todayStr, -1);
  const [y, m, d] = yStr.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function getLocalDateString(d?: Date): string {
  const dateObj = d || getLogicalDate();
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTaskScheduledDate(task: {
  dateScheduled?: string;
  startTime?: string;
  id?: number | string;
}): string | null {
  if (task.dateScheduled) {
    const trimmed = String(task.dateScheduled).trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    return trimmed;
  }
  if (task.startTime) {
    const trimmed = String(task.startTime).trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    return trimmed.slice(0, 10);
  }
  const offsetMs = getRolloverOffsetHours() * 60 * 60 * 1000;
  if (typeof task.id === "number" && Number.isFinite(task.id)) {
    const d = new Date(task.id - offsetMs);
    if (!isNaN(d.getTime())) {
      return getLocalDateString(d);
    }
  }
  if (typeof task.id === "string") {
    const match = task.id.match(/_(\d{10,13})(?:_|$)/);
    if (match) {
      const ts = Number(match[1]);
      const d = new Date(ts - offsetMs);
      if (!isNaN(d.getTime())) {
        return getLocalDateString(d);
      }
    }
  }
  return null;
}

export function isCurrentDayTask(
  task: {
    id?: number | string;
    completed?: boolean;
    dateScheduled?: string;
    startTime?: string;
    endTime?: string;
    isBacklogTask?: boolean;
    backlogDayIndex?: number;
    completedDate?: string;
    completedAt?: number;
  },
  todayStr?: string
): boolean {
  const currentDay = todayStr || getLocalDateString();

  // If the task starts or ends on currentDay (including cross-midnight overnight schedules spanning 2 days)
  if (task.startTime && task.startTime.slice(0, 10) === currentDay) return true;
  if (task.endTime && task.endTime.slice(0, 10) === currentDay) return true;

  const taskDate = getTaskScheduledDate(task);

  if (taskDate) {
    if (taskDate === currentDay) return true;
    // An unfinished non-backlog task from past days rolls over into today's active study plan.
    // Overdue backlog tasks are handled via BacklogHQ adaptive recalculation and should not pollute today's plan.
    if (taskDate < currentDay && !task.completed) {
      if (task.isBacklogTask) return false;
      return true;
    }
    // Future date task is strictly excluded from today's plan
    return false;
  }

  // If it's a backlog task with future backlogDayIndex
  if (task.isBacklogTask && typeof task.backlogDayIndex === "number" && task.backlogDayIndex > 1) {
    return false;
  }

  // If completed on this date
  if (task.completedDate === currentDay) {
    return true;
  }

  // If completed on a different date, exclude from today
  if (task.completedDate && task.completedDate !== currentDay) {
    return false;
  }

  // For untracked/undated items:
  // If incomplete, it belongs to today's active tasks
  if (!task.completed) return true;

  // If completed and untracked, check if id was created on this logical day
  if (typeof task.id === "number" && Number.isFinite(task.id)) {
    const offsetMs = getRolloverOffsetHours() * 60 * 60 * 1000;
    const d = new Date(task.id - offsetMs);
    if (!isNaN(d.getTime())) {
      return getLocalDateString(d) === currentDay;
    }
  }

  return true;
}

export function filterTodayTasks<T extends {
  id?: number | string;
  completed?: boolean;
  isDeleted?: boolean;
  dateScheduled?: string;
  startTime?: string;
  isBacklogTask?: boolean;
  backlogDayIndex?: number;
  completedDate?: string;
  completedAt?: number;
}>(
  tasks: T[],
  todayStr: string = getLocalDateString()
): T[] {
  return tasks.filter((t) => !t.isDeleted && isCurrentDayTask(t, todayStr));
}

// Pin the authenticated namespace per tab. Another tab may change the disk pointer.
let currentNamespace: string | undefined;
export function bindStorageNamespace(ns: string) {
  currentNamespace = ns;
  setCachedRolloverTime(null);
}

export function profileKey(base: string, ns = getActiveStorageNamespace()) {
  return base + "_" + ns;
}

export function profileSessionKey(key: string, ns = getActiveStorageNamespace()) {
  return "levelup:" + ns + ":" + key;
}

export function getActiveStorageNamespace(): string {
  if (currentNamespace) return currentNamespace;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved =
        localStorage.getItem("levelup_active_uid") ||
        localStorage.getItem("levelup_active_namespace");
      if (saved && (saved === "guest" || /^[A-Za-z0-9_-]{3,128}$/.test(saved))) {
        return saved;
      }
    }
  } catch {}
  return "guest";
}

export function getActiveBacklogPlanKey(): string {
  return `jee_tracker_backlog_plan_${getActiveStorageNamespace()}`;
}

export function getActiveScheduleProfileKey(): string {
  return `LEVELUP_SCHEDULE_PROFILE_${getActiveStorageNamespace()}`;
}

export function getActiveExtendedSettingsKey(): string {
  return `app_settings_extended_${getActiveStorageNamespace()}`;
}

export function getActiveAppStartDateKey(): string {
  return `levelup_app_start_date_${getActiveStorageNamespace()}`;
}

export function getActiveTourCompletedKey(uid?: string | null): string {
  const safeNs =
    uid && /^[A-Za-z0-9_-]{3,128}$/.test(uid)
      ? uid
      : getActiveStorageNamespace();
  return `app_tour_completed_${safeNs}`;
}
