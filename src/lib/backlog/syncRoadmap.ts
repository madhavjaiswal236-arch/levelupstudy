import { Todo, generateUniqueTaskId } from '@/context/AppContext';
import { getLocalDateString } from '@/lib/utils';
import { BacklogPlan, RoadmapDay } from './types';
import { addDaysToDate } from './engine';
import { getTaskSignature, getTaskSignaturesWithLegacy } from './signature';
import {
  fetchGoogleCalendarEventsDetailed,
  batchDeleteCalendarEvents,
  createCalendarEventDirect,
  CalendarEventsFetchResult,
} from '@/lib/calendar';

export function normalizeCalendarTitle(title?: string | null): string {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/^\[done\]\s*/i, '')
    .replace(/\s+/g, ' ');
}

function getLocalYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getGoogleEventDateBounds(ge: any): { startDate: string | null; endDate: string | null } {
  if (ge?.start?.dateTime) {
    const startDt = new Date(ge.start.dateTime);
    const endDtRaw = ge.end?.dateTime ? new Date(ge.end.dateTime) : startDt;
    if (isNaN(startDt.getTime())) return { startDate: null, endDate: null };
    const startDate = getLocalYMD(startDt);
    // Subtract 1ms from exclusive end so midnight endings stay on the prior day
    const endAdjusted = !isNaN(endDtRaw.getTime()) ? new Date(Math.max(startDt.getTime(), endDtRaw.getTime() - 1)) : startDt;
    const endDate = getLocalYMD(endAdjusted);
    return { startDate, endDate };
  }
  if (ge?.start?.date) {
    const startDate = String(ge.start.date).slice(0, 10);
    let endDate = startDate;
    if (ge.end?.date) {
      // Google all-day end.date is exclusive; subtract 1 day
      endDate = addDaysToDate(String(ge.end.date).slice(0, 10), -1);
      if (endDate < startDate) endDate = startDate;
    }
    return { startDate, endDate };
  }
  return { startDate: null, endDate: null };
}

export interface BuildRoadmapSyncResult {
  syncedTodos: Todo[];
  activeRoadmapTodos: Todo[];
  deletedTodos: Todo[];
  preservedOutsideTodos: Todo[];
  planStartDate: string;
  planEndDate: string;
}

/**
 * Authoritatively builds `todos` directly from `backlogPlan.roadmap`:
 * - Every roadmap task is guaranteed to appear on its exact roadmap day & sequential time slot (09:00 AM + 15m breaks)
 * - Existing completion state, XP, homework/DPP flags, and valid calendarEventId are preserved via task signatures
 * - ALL non-roadmap tasks or stale backlog tasks falling inside `[planStartDate .. planEndDate]` are converted
 *   into tombstone records (`isDeleted: true, deletedAt`) so Firestore sync never resurrects old tasks in between.
 */
export function buildTodosFromRoadmapPreservingProgress(
  roadmap: RoadmapDay[],
  planId: string,
  existingTodos: Todo[],
  options?: {
    todayStr?: string;
    nowMs?: number;
  }
): BuildRoadmapSyncResult {
  const nowMs = options?.nowMs ?? Date.now();
  const todayStr = options?.todayStr ?? getLocalDateString();
  const BREAK_MINUTES = 15;

  const validDates = roadmap
    .map((d) => d.date)
    .filter((d): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}/.test(d)))
    .map((d) => d.slice(0, 10))
    .sort();

  const planStartDate = validDates[0] || todayStr;
  const planEndDate = validDates[validDates.length - 1] || planStartDate;

  // Candidate pool for preserving completion / metadata on matched roadmap items.
  // Order priority: completed & non-deleted first, then incomplete non-deleted, then deleted.
  const sortedCandidates = [...(existingTodos || [])].sort((a, b) => {
    const score = (t: Todo) => (t.isDeleted ? 0 : 10) + (t.completed ? 5 : 0) + (t.isBacklogTask ? 2 : 0);
    return score(b) - score(a);
  });

  // Index candidates by legacy/canonical signatures and chapter+type+lec tuple
  const claimedExistingIds = new Set<string>();
  const findMatchingExistingTodo = (
    task: RoadmapDay['tasks'][number],
    synthesizedCandidate: Partial<Todo>
  ): Todo | undefined => {
    const canonicalSig = getTaskSignature(synthesizedCandidate);
    const targetSigs = new Set(getTaskSignaturesWithLegacy(synthesizedCandidate));
    const taskNormTitle = normalizeCalendarTitle(task.title);
    const taskIdLower = String(task.id || '').toLowerCase();
    const taskIsMidPractice =
      task.type === 'practice' &&
      (taskNormTitle.includes('mid') || taskIdLower.includes('practice_mid'));
    const taskIsFinalPractice =
      task.type === 'practice' &&
      (taskNormTitle.includes('mastery') ||
        taskNormTitle.includes('final') ||
        taskIdLower.includes('practice_final'));
    const taskIsFullRev =
      task.type === 'revision' &&
      (taskNormTitle.includes('full') ||
        taskNormTitle.includes('final') ||
        taskIdLower.includes('rev_final'));
    const taskPartMatch = task.type === 'revision' ? taskNormTitle.match(/part\s*(\d+)/i) : null;
    const taskRevIdNum = task.type === 'revision' ? taskIdLower.match(/_rev_(\d+)$/)?.[1] : undefined;

    const hasSubtypeConflict = (cand: Todo): boolean => {
      const candNorm = normalizeCalendarTitle(cand.text);
      const candIdLower = String(cand.id || '').toLowerCase();
      const candSubtype = String(cand.backlogTaskSubtype || '').toLowerCase();
      if (task.type === 'practice') {
        const candFinal =
          candSubtype === 'final' ||
          candNorm.includes('mastery') ||
          candNorm.includes('final') ||
          candIdLower.includes('practice_final');
        const candMid =
          candSubtype === 'mid' ||
          candNorm.includes('mid') ||
          candIdLower.includes('practice_mid') ||
          (/\bpractice\s*\(\s*\d+\s*questions?\s*\)/i.test(candNorm) && !candFinal);
        if ((taskIsMidPractice && candFinal) || (taskIsFinalPractice && candMid)) {
          return true;
        }
      }
      if (task.type === 'revision') {
        const candFull =
          candNorm.includes('full') ||
          candNorm.includes('final') ||
          candIdLower.includes('rev_final');
        const candPartMatch = candNorm.match(/part\s*(\d+)/i);
        const candRevIdNum = candIdLower.match(/_rev_(\d+)$/)?.[1];
        const candIsInterim = Boolean(candPartMatch || candRevIdNum);
        const taskIsInterim = Boolean(taskPartMatch || taskRevIdNum);
        if ((taskIsFullRev && candIsInterim) || (taskIsInterim && candFull)) return true;
        if (taskPartMatch && candPartMatch && taskPartMatch[1] !== candPartMatch[1]) return true;
      }
      return false;
    };

    // 1. Direct ID match
    const byId = sortedCandidates.find(
      (t) => !claimedExistingIds.has(String(t.id)) && String(t.id) === String(task.id)
    );
    if (byId) return byId;

    // 2. Exact canonical signature match (never collides mid vs final practice or part vs full revision)
    const byCanonical = sortedCandidates.find((t) => {
      if (claimedExistingIds.has(String(t.id))) return false;
      return getTaskSignature(t) === canonicalSig && !hasSubtypeConflict(t);
    });
    if (byCanonical) return byCanonical;

    // 3. Legacy signature match guarded against subtype collision
    const byLegacySig = sortedCandidates.find((t) => {
      if (claimedExistingIds.has(String(t.id)) || hasSubtypeConflict(t)) return false;
      const tSigs = getTaskSignaturesWithLegacy(t);
      return tSigs.some((s) => targetSigs.has(s));
    });
    if (byLegacySig) return byLegacySig;

    // 4. Chapter + type + lectureNumber + subtype fallback
    return sortedCandidates.find((t) => {
      if (claimedExistingIds.has(String(t.id)) || hasSubtypeConflict(t)) return false;
      if (!t.isBacklogTask) return false;
      const sameChapter =
        (t.backlogChapterId && t.backlogChapterId === task.chapterId) ||
        (t.chapter && t.chapter.trim().toLowerCase() === task.chapter.trim().toLowerCase());
      const sameType = (t.backlogTaskType || t.type?.toLowerCase()) === task.type;
      const sameLec =
        task.type !== 'lecture' ||
        task.lectureNumber === undefined ||
        t.lectureNumber === task.lectureNumber;
      return Boolean(sameChapter && sameType && sameLec);
    });
  };

  const activeRoadmapTodos: Todo[] = [];

  roadmap.forEach((day) => {
    let currentStartMins = 9 * 60; // 09:00 AM start
    const dayDateClean = (day.date || planStartDate).slice(0, 10);

    day.tasks.forEach((task) => {
      const duration = Math.max(15, Math.round(task.durationMinutes || 120));
      const safeStartTotalMins = Math.round(currentStartMins);

      const startDayOffset = Math.floor(safeStartTotalMins / (24 * 60));
      const startMinsInDay = safeStartTotalMins % (24 * 60);
      const startH = Math.floor(startMinsInDay / 60);
      const startM = Math.floor(startMinsInDay % 60);
      const startDateStr = startDayOffset > 0 ? addDaysToDate(dayDateClean, startDayOffset) : dayDateClean;

      const endMinsTotal = safeStartTotalMins + duration;
      const endDayOffset = Math.floor(endMinsTotal / (24 * 60));
      const endMinsInDay = endMinsTotal % (24 * 60);
      const endH = Math.floor(endMinsInDay / 60);
      const endM = Math.floor(endMinsInDay % 60);
      const endDateStr = endDayOffset > 0 ? addDaysToDate(dayDateClean, endDayOffset) : dayDateClean;

      const startISO = `${startDateStr}T${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}:00`;
      const endISO = `${endDateStr}T${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00`;

      const capitalizedType =
        task.type === 'lecture'
          ? 'Lecture'
          : task.type === 'practice'
          ? 'Practice'
          : task.type === 'revision'
          ? 'Revision'
          : 'Test';

      const defaultXp = Math.max(60, Math.round(duration * 1.5));

      const taskTitleLower = String(task.title || '').toLowerCase();
      const taskIdStrLower = String(task.id || '').toLowerCase();
      const computedSubtype =
        task.type === 'practice'
          ? taskTitleLower.includes('mastery') ||
            taskTitleLower.includes('final') ||
            taskIdStrLower.includes('practice_final')
            ? 'final'
            : taskTitleLower.includes('mid') ||
                taskIdStrLower.includes('practice_mid') ||
                /\bpractice\s*\(\s*\d+\s*questions?\s*\)/i.test(taskTitleLower)
              ? 'mid'
              : 'standard'
          : task.type === 'revision'
            ? taskTitleLower.includes('full') ||
              taskTitleLower.includes('final') ||
              taskIdStrLower.includes('rev_final')
              ? 'final'
              : taskTitleLower.match(/part\s*(\d+)/i)?.[1]
                ? `part_${taskTitleLower.match(/part\s*(\d+)/i)![1]}`
                : undefined
            : undefined;

      const probe: Partial<Todo> = {
        id: task.id,
        text: task.title,
        type: capitalizedType,
        subject: task.subject,
        chapter: task.chapter,
        lectureNumber: task.lectureNumber,
        backlogChapterId: task.chapterId,
        backlogTaskType: task.type,
        backlogTaskSubtype: computedSubtype,
      };

      const matched = findMatchingExistingTodo(task, probe);
      if (matched) {
        claimedExistingIds.add(String(matched.id));
      }

      const isCompleted = Boolean(matched?.completed || task.completed);
      const todoItem: Todo = {
        ...(matched || {}),
        id: matched?.id ?? generateUniqueTaskId(`bl_${task.chapterId.slice(0, 6)}`),
        text: task.title,
        completed: isCompleted,
        xpAwarded: matched?.xpAwarded ?? isCompleted,
        completedAt: isCompleted ? matched?.completedAt : undefined,
        completedDate: isCompleted ? matched?.completedDate : undefined,
        homeworkDone: matched?.homeworkDone,
        dppDone: matched?.dppDone,
        xpReward: matched?.xpReward || defaultXp,
        type: capitalizedType,
        priority: task.type === 'lecture' || task.type === 'test' ? 'High' : 'Medium',
        subject: task.subject,
        chapter: task.chapter,
        lectureNumber: task.lectureNumber,
        startTime: startISO,
        endTime: endISO,
        durationMinutes: duration,
        backlogPlanId: planId,
        backlogChapterId: task.chapterId,
        backlogDayIndex: day.dayIndex,
        backlogTaskType: task.type,
        ...(computedSubtype ? { backlogTaskSubtype: computedSubtype } : {}),
        isBacklogTask: true,
        dateScheduled: dayDateClean,
        isDeleted: false,
        deletedAt: undefined,
        updatedAt: nowMs,
      };

      activeRoadmapTodos.push(todoItem);
      currentStartMins = endMinsTotal + BREAK_MINUTES;
    });
  });

  // Every leftover task from existingTodos is either preserved (if strictly outside the roadmap window and not a backlog task)
  // OR tombstoned (if it's an old backlog task, inside [planStartDate .. planEndDate], or an undated incomplete task while today is inside the roadmap).
  const todayInRange = todayStr >= planStartDate && todayStr <= planEndDate;
  const preservedOutsideTodos: Todo[] = [];
  const deletedTodos: Todo[] = [];

  (existingTodos || []).forEach((t) => {
    if (!t || (typeof t.id !== 'string' && typeof t.id !== 'number')) return;
    if (claimedExistingIds.has(String(t.id))) return;

    if (t.isDeleted) {
      // Keep existing recent tombstone intact
      deletedTodos.push(t);
      return;
    }

    const schedDate = t.dateScheduled?.slice(0, 10) || t.startTime?.slice(0, 10) || null;
    const endDate = t.endTime?.slice(0, 10) || schedDate;

    const isInsideRoadmapWindow = Boolean(
      schedDate && endDate && endDate >= planStartDate && schedDate <= planEndDate
    );
    const isUndatedVisibleToday = !schedDate && !t.completed && todayInRange;

    if (t.isBacklogTask || t.backlogChapterId || isInsideRoadmapWindow || isUndatedVisibleToday) {
      deletedTodos.push({
        ...t,
        isDeleted: true,
        deletedAt: nowMs,
        updatedAt: nowMs,
      });
    } else {
      preservedOutsideTodos.push(t);
    }
  });

  const syncedTodos = [...preservedOutsideTodos, ...activeRoadmapTodos, ...deletedTodos];

  return {
    syncedTodos,
    activeRoadmapTodos,
    deletedTodos,
    preservedOutsideTodos,
    planStartDate,
    planEndDate,
  };
}

/**
 * Tombstones stale pendingTasks (any backlog task, task inside `[planStartDate .. planEndDate]`,
 * or undated incomplete task while today is inside the roadmap window) so Dashboard, Missions,
 * and Syllabus stay strictly aligned with the synced Tracker 360 roadmap without Firestore resurrection.
 */
export function prunePendingTasksForRoadmap(
  pendingTasks: Todo[] | undefined,
  planStartDate: string,
  planEndDate: string,
  todayStr: string,
  nowMs: number
): {
  finalPendingTasks: Todo[];
  newlyTombstonedPending: Todo[];
} {
  if (!Array.isArray(pendingTasks) || pendingTasks.length === 0) {
    return { finalPendingTasks: [], newlyTombstonedPending: [] };
  }

  const todayInRange = todayStr >= planStartDate && todayStr <= planEndDate;
  const finalPendingTasks: Todo[] = [];
  const newlyTombstonedPending: Todo[] = [];

  pendingTasks.forEach((t) => {
    if (!t || (typeof t.id !== 'string' && typeof t.id !== 'number')) return;
    if (t.isDeleted) {
      finalPendingTasks.push(t);
      return;
    }

    const schedDate = t.dateScheduled?.slice(0, 10) || t.startTime?.slice(0, 10) || null;
    const endDate = t.endTime?.slice(0, 10) || schedDate;
    const isInsideRoadmapWindow = Boolean(
      schedDate && endDate && endDate >= planStartDate && schedDate <= planEndDate
    );
    const isUndatedVisibleToday = !schedDate && !t.completed && todayInRange;

    if (t.isBacklogTask || t.backlogChapterId || isInsideRoadmapWindow || isUndatedVisibleToday) {
      const tombstone: Todo = {
        ...t,
        isDeleted: true,
        deletedAt: nowMs,
        updatedAt: nowMs,
      };
      finalPendingTasks.push(tombstone);
      newlyTombstonedPending.push(tombstone);
    } else {
      finalPendingTasks.push(t);
    }
  });

  return { finalPendingTasks, newlyTombstonedPending };
}

/**
 * Concurrency-safe merger for applying async sync results back onto latest React `todos` state
 * without clobbering any task completions or edits made by the user while sync was in flight.
 */
export function mergeSyncedTodosWithLatest(
  latestTodos: Todo[],
  syncedTodos: Todo[],
  syncStartedAtMs: number
): Todo[] {
  const latestById = new Map<string, Todo>();
  (latestTodos || []).forEach((t) => {
    if (t && (typeof t.id === 'string' || typeof t.id === 'number')) {
      latestById.set(String(t.id), t);
    }
  });

  const mergedIds = new Set<string>();
  const merged = (syncedTodos || []).map((st) => {
    const key = String(st.id);
    mergedIds.add(key);
    const live = latestById.get(key);
    if (live && (live.updatedAt || 0) > syncStartedAtMs) {
      return {
        ...st,
        text: live.text ?? st.text,
        completed: live.completed,
        xpAwarded: live.xpAwarded ?? st.xpAwarded,
        completedAt: live.completedAt,
        completedDate: live.completedDate,
        homeworkDone: live.homeworkDone,
        dppDone: live.dppDone,
        startTime: live.startTime ?? st.startTime,
        endTime: live.endTime ?? st.endTime,
        dateScheduled: live.dateScheduled ?? st.dateScheduled,
        durationMinutes: live.durationMinutes ?? st.durationMinutes,
        isDeleted: live.isDeleted,
        deletedAt: live.deletedAt,
        calendarEventId: st.calendarEventId || live.calendarEventId,
        calendarSynced: Boolean(st.calendarSynced || live.calendarSynced),
        updatedAt: Math.max(Number(st.updatedAt || 0), Number(live.updatedAt || 0)),
      };
    }
    return st;
  });

  // Preserve any brand-new non-deleted tasks created by the user while sync was running
  (latestTodos || []).forEach((live) => {
    if (!live || (typeof live.id !== 'string' && typeof live.id !== 'number')) return;
    const key = String(live.id);
    if (!mergedIds.has(key) && (live.updatedAt || 0) > syncStartedAtMs) {
      merged.push(live);
    }
  });

  return merged;
}

export interface RoadmapCalendarOps {
  fetchEvents?: (timeMin: Date, timeMax: Date) => Promise<any[]>;
  fetchEventsDetailed?: (timeMin: Date, timeMax: Date) => Promise<CalendarEventsFetchResult>;
  batchDeleteEvents?: (ids: (string | undefined | null)[]) => Promise<number>;
  createEventDirect?: (
    title: string,
    startTime: Date,
    endTime: Date,
    type: string,
    isCompleted: boolean,
    taskId?: string | number
  ) => Promise<{ id: string; startTime: string; endTime: string } | null>;
}

export interface SyncScheduleWithRoadmapResult {
  finalTodos: Todo[];
  finalPendingTasks: Todo[];
  planStartDate: string;
  planEndDate: string;
  roadmapTaskCount: number;
  deletedLocalCount: number;
  deletedPendingCount: number;
  deletedGoogleCount: number;
  createdGoogleCount: number;
  failedGoogleCount: number;
  keptGoogleCount: number;
  remainingGoogleEvents: any[];
  abortedDueToFetchError?: boolean;
  fetchError?: string;
}

export interface SyncScheduleOptions {
  batchSize?: number;
  batchDelayMs?: number;
  retryDelayMs?: number;
  waveSize?: number;
  waveCooldownMs?: number;
}

/**
 * Full authoritative sync:
 * 1. Syncs local `todos` strictly to `backlogPlan.roadmap` and tombstones all non-roadmap tasks inside `[planStartDate .. planEndDate]`.
 * 2. If `hasGoogleAuth`, fetches ALL events from the dedicated "LevelUp Study" secondary Google Calendar in `[planStartDate .. planEndDate]`
 *    using fail-closed error handling (FORT-005): if the fetch fails or is incomplete, Google Calendar mutations are aborted cleanly.
 *    Otherwise, keeps exact 1-to-1 roadmap matches, deletes stray LevelUp Study events inside `[planStartDate .. planEndDate]`,
 *    and creates all missing roadmap events cleanly with rate-limit pacing & retries.
 */
export async function syncScheduleWithRoadmap(params: {
  backlogPlan: BacklogPlan;
  todos: Todo[];
  pendingTasks?: Todo[];
  hasGoogleAuth: boolean;
  todayStr?: string;
  calendarOps?: RoadmapCalendarOps;
  syncOptions?: SyncScheduleOptions;
}): Promise<SyncScheduleWithRoadmapResult> {
  const { backlogPlan, todos, pendingTasks, hasGoogleAuth, calendarOps, syncOptions } = params;
  const roadmap = backlogPlan.roadmap || [];
  const syncNowMs = Date.now();
  const effectiveTodayStr = params.todayStr ?? getLocalDateString();

  const batchDeleteFn = calendarOps?.batchDeleteEvents ?? batchDeleteCalendarEvents;
  const createDirectFn = calendarOps?.createEventDirect ?? createCalendarEventDirect;

  const {
    syncedTodos,
    activeRoadmapTodos,
    deletedTodos,
    preservedOutsideTodos,
    planStartDate,
    planEndDate,
  } = buildTodosFromRoadmapPreservingProgress(roadmap, backlogPlan.id, todos, {
    todayStr: effectiveTodayStr,
    nowMs: syncNowMs,
  });

  const { finalPendingTasks, newlyTombstonedPending } = prunePendingTasksForRoadmap(
    pendingTasks,
    planStartDate,
    planEndDate,
    effectiveTodayStr,
    syncNowMs
  );

  const deletedTodoCount = deletedTodos.filter((t) => t.deletedAt === syncNowMs).length;
  const deletedPendingCount = newlyTombstonedPending.length;
  const deletedLocalCount = deletedTodoCount + deletedPendingCount;

  if (!hasGoogleAuth || roadmap.length === 0) {
    return {
      finalTodos: syncedTodos,
      finalPendingTasks,
      planStartDate,
      planEndDate,
      roadmapTaskCount: activeRoadmapTodos.length,
      deletedLocalCount,
      deletedPendingCount,
      deletedGoogleCount: 0,
      createdGoogleCount: 0,
      failedGoogleCount: 0,
      keptGoogleCount: 0,
      remainingGoogleEvents: [],
    };
  }

  // Parse local range bounds [planStartDate 00:00:00 .. planEndDate 23:59:59]
  const [sy, sm, sd] = planStartDate.split('-').map(Number);
  const [ey, em, ed] = planEndDate.split('-').map(Number);
  const rangeStart = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
  const rangeEnd = new Date(ey, em - 1, ed, 23, 59, 59, 999);

  // Also expand end bound slightly in case a heavy day rolls past midnight
  const fetchEnd = new Date(rangeEnd.getTime() + 12 * 60 * 60 * 1000);

  // Fail-closed Google Calendar fetch (FORT-005): NEVER proceed to delete/create if fetch fails or is partial.
  let fetchResult: CalendarEventsFetchResult;
  if (calendarOps?.fetchEventsDetailed) {
    try {
      fetchResult = await calendarOps.fetchEventsDetailed(rangeStart, fetchEnd);
    } catch (err: any) {
      fetchResult = {
        events: [],
        complete: false,
        error: err?.message || 'Calendar fetch threw an error.',
      };
    }
  } else if (calendarOps?.fetchEvents) {
    try {
      const evs = await calendarOps.fetchEvents(rangeStart, fetchEnd);
      fetchResult = { events: Array.isArray(evs) ? evs : [], complete: true };
    } catch (err: any) {
      fetchResult = {
        events: [],
        complete: false,
        error: err?.message || 'Calendar fetch threw an error.',
      };
    }
  } else {
    fetchResult = await fetchGoogleCalendarEventsDetailed(rangeStart, fetchEnd);
  }

  if (!fetchResult.complete) {
    console.warn(
      'Aborting Google Calendar mutations because calendar fetch did not complete cleanly:',
      fetchResult.error
    );
    return {
      finalTodos: syncedTodos,
      finalPendingTasks,
      planStartDate,
      planEndDate,
      roadmapTaskCount: activeRoadmapTodos.length,
      deletedLocalCount,
      deletedPendingCount,
      deletedGoogleCount: 0,
      createdGoogleCount: 0,
      failedGoogleCount: activeRoadmapTodos.length,
      keptGoogleCount: 0,
      remainingGoogleEvents: [],
      abortedDueToFetchError: true,
      fetchError: fetchResult.error || 'Could not fetch Google Calendar events cleanly.',
    };
  }

  const gcalEvents: any[] = fetchResult.events;

  const TWO_MIN_MS = 2 * 60 * 1000;
  const keptGoogleIds = new Set<string>();
  const matchedEventsList: any[] = [];

  // Match each active roadmap todo 1-to-1 against fetched Google Calendar events
  const updatedRoadmapTodos = activeRoadmapTodos.map((rt) => {
    const rtStartMs = new Date(rt.startTime!).getTime();
    const rtEndMs = new Date(rt.endTime!).getTime();
    const rtNorm = normalizeCalendarTitle(rt.text);

    // 1. Prefer previously linked event if it still matches title + start + end cleanly
    let matchedEv = rt.calendarEventId && !rt.calendarEventId.startsWith('local-')
      ? gcalEvents.find((ge) => {
          if (!ge?.id || ge.status === 'cancelled' || keptGoogleIds.has(ge.id)) return false;
          if (ge.id !== rt.calendarEventId) return false;
          if (!ge.start?.dateTime || !ge.end?.dateTime) return false;
          const gStart = new Date(ge.start.dateTime).getTime();
          const gEnd = new Date(ge.end.dateTime).getTime();
          return (
            normalizeCalendarTitle(ge.summary) === rtNorm &&
            Math.abs(gStart - rtStartMs) <= TWO_MIN_MS &&
            Math.abs(gEnd - rtEndMs) <= TWO_MIN_MS
          );
        })
      : undefined;

    // 2. Otherwise look for any exact-slot unclaimed match in gcalEvents
    if (!matchedEv) {
      matchedEv = gcalEvents.find((ge) => {
        if (!ge?.id || ge.status === 'cancelled' || keptGoogleIds.has(ge.id)) return false;
        if (!ge.start?.dateTime || !ge.end?.dateTime) return false;
        const gStart = new Date(ge.start.dateTime).getTime();
        const gEnd = new Date(ge.end.dateTime).getTime();
        return (
          normalizeCalendarTitle(ge.summary) === rtNorm &&
          Math.abs(gStart - rtStartMs) <= TWO_MIN_MS &&
          Math.abs(gEnd - rtEndMs) <= TWO_MIN_MS
        );
      });
    }

    if (matchedEv?.id) {
      keptGoogleIds.add(matchedEv.id);
      matchedEventsList.push(matchedEv);
      return {
        ...rt,
        calendarEventId: matchedEv.id,
        calendarSynced: true,
      };
    }

    // Old calendarEventId (if any) didn't match exact roadmap schedule; clear it so we delete & recreate cleanly
    return {
      ...rt,
      calendarEventId: undefined,
      calendarSynced: false,
    };
  });

  // Delete non-kept events inside the dedicated LevelUp Study secondary calendar within [planStartDate .. planEndDate]
  const googleIdsToDelete = new Set<string>();

  gcalEvents.forEach((ge) => {
    if (!ge?.id || ge.status === 'cancelled') return;
    if (keptGoogleIds.has(ge.id)) return;
    if (ge.eventType === 'birthday') return; // read-only Google system event

    const { startDate, endDate } = getGoogleEventDateBounds(ge);
    if (startDate && endDate && endDate >= planStartDate && startDate <= planEndDate) {
      googleIdsToDelete.add(ge.id);
    }
  });

  // Also ensure any previously-linked event on tombstoned or superseded tasks inside the schedule gets deleted
  deletedTodos.forEach((dt) => {
    if (dt.calendarEventId && !dt.calendarEventId.startsWith('local-') && !keptGoogleIds.has(dt.calendarEventId)) {
      googleIdsToDelete.add(dt.calendarEventId);
    }
  });
  newlyTombstonedPending.forEach((pt) => {
    if (pt.calendarEventId && !pt.calendarEventId.startsWith('local-') && !keptGoogleIds.has(pt.calendarEventId)) {
      googleIdsToDelete.add(pt.calendarEventId);
    }
  });
  todos.forEach((orig) => {
    if (orig.calendarEventId && !orig.calendarEventId.startsWith('local-') && !keptGoogleIds.has(orig.calendarEventId)) {
      const origDate = orig.dateScheduled?.slice(0, 10) || orig.startTime?.slice(0, 10);
      if (orig.isBacklogTask || (origDate && origDate >= planStartDate && origDate <= planEndDate)) {
        googleIdsToDelete.add(orig.calendarEventId);
      }
    }
  });

  let deletedGoogleCount = 0;
  if (googleIdsToDelete.size > 0) {
    try {
      deletedGoogleCount = await batchDeleteFn(Array.from(googleIdsToDelete));
    } catch (err) {
      console.warn('Batch delete of non-roadmap Google Calendar events had errors:', err);
    }
  }

  // Create missing roadmap tasks in Google Calendar in paced batches + sequential retry passes
  const toCreateIndices: number[] = [];
  updatedRoadmapTodos.forEach((rt, idx) => {
    if (!rt.calendarEventId && rt.startTime && rt.endTime) {
      toCreateIndices.push(idx);
    }
  });

  const totalMutations = deletedGoogleCount + toCreateIndices.length;
  const isLargeSync = totalMutations > 40;
  const batchSize = Math.max(1, syncOptions?.batchSize ?? (isLargeSync ? 1 : 2));
  const batchDelayMs = syncOptions?.batchDelayMs ?? (isLargeSync ? 380 : 260);
  const retryDelayMs = syncOptions?.retryDelayMs ?? (isLargeSync ? 32000 : 1800);
  const waveSize = Math.max(10, syncOptions?.waveSize ?? 45);
  const waveCooldownMs = syncOptions?.waveCooldownMs ?? (isLargeSync ? 16000 : 0);

  let createdGoogleCount = 0;

  const tryCreateSingle = async (idx: number): Promise<boolean> => {
    const task = updatedRoadmapTodos[idx];
    const startDt = new Date(task.startTime!);
    const endDt = new Date(task.endTime!);
    if (isNaN(startDt.getTime()) || isNaN(endDt.getTime())) {
      return false;
    }
    const created = await createDirectFn(
      task.text,
      startDt,
      endDt,
      task.type || 'Lecture',
      Boolean(task.completed),
      task.id
    );
    if (created?.id) {
      updatedRoadmapTodos[idx] = {
        ...updatedRoadmapTodos[idx],
        calendarEventId: created.id,
        calendarSynced: true,
      };
      createdGoogleCount++;
      return true;
    }
    return false;
  };

  // Pass 1: Quota-safe paced batches with rolling-window wave breathers on large (40+) syncs
  let failedIndices: number[] = [];
  let writesSinceWavePause = deletedGoogleCount;
  for (let i = 0; i < toCreateIndices.length; i += batchSize) {
    if (waveCooldownMs > 0 && writesSinceWavePause >= waveSize && i > 0) {
      await new Promise((resolve) => setTimeout(resolve, waveCooldownMs));
      writesSinceWavePause = 0;
    }
    const chunk = toCreateIndices.slice(i, i + batchSize);
    const results = await Promise.allSettled(chunk.map((idx) => tryCreateSingle(idx)));
    results.forEach((res, offset) => {
      writesSinceWavePause++;
      if (res.status !== 'fulfilled' || !res.value) {
        failedIndices.push(chunk[offset]);
      }
    });
    if (batchDelayMs > 0 && i + batchSize < toCreateIndices.length) {
      await new Promise((resolve) => setTimeout(resolve, batchDelayMs));
    }
  }

  // Pass 2 & Pass 3: Sequential recovery after rolling-quota cooldown for any stragglers
  for (let retryRound = 0; retryRound < 2 && failedIndices.length > 0; retryRound++) {
    const cooldown = retryRound === 0 ? retryDelayMs : Math.round(retryDelayMs * 1.4);
    if (cooldown > 0) {
      await new Promise((resolve) => setTimeout(resolve, cooldown));
    }
    const stillFailed: number[] = [];
    for (const idx of failedIndices) {
      try {
        const ok = await tryCreateSingle(idx);
        if (!ok) stillFailed.push(idx);
      } catch (err) {
        console.warn('Sequential retry create failed for task', updatedRoadmapTodos[idx]?.text, err);
        stillFailed.push(idx);
      }
      if (batchDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, batchDelayMs));
      }
    }
    failedIndices = stillFailed;
  }

  const failedGoogleCount = failedIndices.length;
  const finalTodos = [...preservedOutsideTodos, ...updatedRoadmapTodos, ...deletedTodos];

  return {
    finalTodos,
    finalPendingTasks,
    planStartDate,
    planEndDate,
    roadmapTaskCount: updatedRoadmapTodos.length,
    deletedLocalCount,
    deletedPendingCount,
    deletedGoogleCount,
    createdGoogleCount,
    failedGoogleCount,
    keptGoogleCount: keptGoogleIds.size,
    remainingGoogleEvents: matchedEventsList,
  };
}
