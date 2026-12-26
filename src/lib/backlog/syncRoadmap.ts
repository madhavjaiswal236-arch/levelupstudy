import { Todo, generateUniqueTaskId } from '@/context/AppContext';
import { getLocalDateString } from '@/lib/utils';
import { BacklogPlan, RoadmapDay } from './types';
import { addDaysToDate, canApplyRoadmap } from './engine';
import { bindLegacyTasks, ownedByPlan, removableByPlan } from './ownership';
import { getTimestampMs } from '@/lib/sync/reconciliation';
import { getActiveStudyBlock } from '@/lib/studyBlock';
import {
  classifyPracticeSubtype,
  classifyRevisionSubtype,
  getTaskSignature,
  getTaskSignaturesWithLegacy,
} from './signature';
import {
  fetchGoogleCalendarEventsDetailed,
  isOwnedCalendarEvent,
  updateCalendarEventTime,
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

/** Keep personal, foreign, completed and ambiguous work separate from plan candidates. */
export function buildTodosFromRoadmapPreservingProgress(
  roadmap: RoadmapDay[],
  planId: string,
  existingTodos: Todo[],
  options?: {
    todayStr?: string;
    nowMs?: number;
    studyBlockStart?: string;
    previousPlanId?: string;
    removeObsolete?: boolean;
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

  const bound = bindLegacyTasks(existingTodos, planId, roadmap);
  const sortedCandidates = bound.filter(t => ownedByPlan(t, planId) && !t.isDeleted)
    .sort((a, b) => Number(b.completed) - Number(a.completed));

  // Index candidates by legacy/canonical signatures and chapter+type+lec tuple
  const claimedExistingIds = new Set<Todo>();
  const findMatchingExistingTodo = (
    task: RoadmapDay['tasks'][number],
    synthesizedCandidate: Partial<Todo>
  ): Todo | undefined => {
    const canonicalSig = getTaskSignature(synthesizedCandidate);
    const targetSigs = new Set(getTaskSignaturesWithLegacy(synthesizedCandidate));
    const taskPracticeSub =
      task.type === 'practice' ? classifyPracticeSubtype(task) : 'standard';
    const taskRevisionSub =
      task.type === 'revision' ? classifyRevisionSubtype(task) : 'standard';

    const hasSubtypeConflict = (cand: Todo): boolean => {
      if (task.type === 'practice') {
        const candPracticeSub = classifyPracticeSubtype(cand);
        if (
          (taskPracticeSub === 'mid' && candPracticeSub === 'final') ||
          (taskPracticeSub === 'final' && candPracticeSub === 'mid')
        ) {
          return true;
        }
      }
      if (task.type === 'revision') {
        const candRevisionSub = classifyRevisionSubtype(cand);
        const taskIsInterim =
          taskRevisionSub.startsWith('part_') || taskRevisionSub.startsWith('lec_');
        const candIsInterim =
          candRevisionSub.startsWith('part_') || candRevisionSub.startsWith('lec_');
        if (
          (taskRevisionSub === 'final' && candIsInterim) ||
          (taskIsInterim && candRevisionSub === 'final')
        ) {
          return true;
        }
        if (
          taskIsInterim &&
          candIsInterim &&
          taskRevisionSub !== candRevisionSub
        ) {
          return true;
        }
      }
      return false;
    };

    // 1. Direct ID match
    const byId = sortedCandidates.find(
      (t) => !claimedExistingIds.has(t) && String(t.id) === String(task.id)
    );
    if (byId) return byId;

    // 2. Exact canonical signature match (never collides mid vs final practice or part vs full revision)
    const byCanonical = sortedCandidates.find((t) => {
      if (claimedExistingIds.has(t)) return false;
      return getTaskSignature(t) === canonicalSig && !hasSubtypeConflict(t);
    });
    if (byCanonical) return byCanonical;

    // 3. Legacy signature match guarded against subtype collision
    const byLegacySig = sortedCandidates.find((t) => {
      if (claimedExistingIds.has(t) || hasSubtypeConflict(t)) return false;
      const tSigs = getTaskSignaturesWithLegacy(t);
      return tSigs.some((s) => targetSigs.has(s));
    });
    if (byLegacySig) return byLegacySig;

    // 4. Chapter + type + lectureNumber + subtype fallback
    return sortedCandidates.find((t) => {
      if (claimedExistingIds.has(t) || hasSubtypeConflict(t)) return false;
      if (!t.isBacklogTask) return false;
      const sameSubject =
        !t.subject ||
        !task.subject ||
        t.subject.trim().toLowerCase() === task.subject.trim().toLowerCase();
      const sameChapter =
        (t.backlogChapterId && t.backlogChapterId === task.chapterId) ||
        (sameSubject && t.chapter && t.chapter.trim().toLowerCase() === task.chapter.trim().toLowerCase());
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
    const [hour, minute] = (options?.studyBlockStart || '09:00').split(':').map(Number);
    let currentStartMins = hour * 60 + minute;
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

      const computedSubtype =
        task.type === 'practice'
          ? classifyPracticeSubtype(task)
          : task.type === 'revision'
            ? (() => {
                const revSub = classifyRevisionSubtype(task);
                return revSub !== 'standard' ? revSub : undefined;
              })()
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
        claimedExistingIds.add(matched);
      }

      const isCompleted = Boolean(matched ? matched.completed : task.completed);
      const todoItem: Todo = {
        ...(matched || {}),
        id: matched?.id ?? generateUniqueTaskId(`bl_${(task.chapterId || "legacy").slice(0, 6)}`),
        text: task.title,
        completed: isCompleted,
        xpAwarded: Boolean(matched?.xpAwarded || isCompleted),
        completedAt: isCompleted ? matched?.completedAt : undefined,
        completedDate: isCompleted ? matched?.completedDate : undefined,
        homeworkDone: matched?.homeworkDone,
        dppDone: matched?.dppDone,
        xpReward: matched?.xpReward || defaultXp,
        type: capitalizedType,
        priority: matched?.priority || (task.type === 'lecture' || task.type === 'test' ? 'High' : 'Medium'),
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
        calendarSynced: matched?.startTime === startISO && matched?.endTime === endISO
          ? matched.calendarSynced : false,
        updatedAt: nowMs,
      };

      activeRoadmapTodos.push(todoItem);
      currentStartMins = endMinsTotal + BREAK_MINUTES;
    });
  });

  const preservedOutsideTodos: Todo[] = [];
  const deletedTodos: Todo[] = [];
  const previousPlanId = options?.previousPlanId || planId;
  for (const task of bound) {
    if (claimedExistingIds.has(task)) continue;
    if (task.isDeleted) {
      deletedTodos.push(task);
    } else if (options?.removeObsolete && removableByPlan(task, previousPlanId)) {
      deletedTodos.push({ ...task, isDeleted: true, deletedAt: nowMs, updatedAt: nowMs });
    } else {
      preservedOutsideTodos.push(task);
    }
  }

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

export function prunePendingTasksForRoadmap(
  pendingTasks: Todo[] = [],
  planId: string,
  nowMs: number,
  removeObsolete = false
) {
  const newlyTombstonedPending: Todo[] = [];
  const finalPendingTasks = pendingTasks.map(task => {
    if (!removeObsolete || !removableByPlan(task, planId)) return task;
    const deleted = { ...task, isDeleted: true, deletedAt: nowMs, updatedAt: nowMs };
    newlyTombstonedPending.push(deleted);
    return deleted;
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
    if (!live) return st;
    const edited = getTimestampMs(live.updatedAt) > syncStartedAtMs;
    const undo = Math.max(getTimestampMs(live.uncheckedAt), getTimestampMs(st.uncheckedAt));
    const done = [st, live].filter(t => t.completed).sort((a, b) =>
      getTimestampMs(b.completedAt ?? b.updatedAt) - getTimestampMs(a.completedAt ?? a.updatedAt))[0];
    const completed = Boolean(done && getTimestampMs(done.completedAt ?? done.updatedAt) >= undo);
    const keepLiveLink = edited && live.calendarEventId && !live.calendarEventId.startsWith('local-');
    return {
      ...(edited || (live.completed && !st.completed) ? live : st),
      completed,
      completedDate: completed ? done.completedDate : undefined,
      completedAt: completed ? done.completedAt : undefined,
      uncheckedAt: completed ? undefined : undo || undefined,
      xpAwarded: Boolean(live.xpAwarded || st.xpAwarded),
      homeworkDone: Boolean(live.homeworkDone || st.homeworkDone),
      dppDone: Boolean(live.dppDone || st.dppDone),
      calendarEventId: keepLiveLink ? live.calendarEventId : st.calendarEventId || live.calendarEventId,
      calendarSynced: keepLiveLink ? live.calendarSynced : st.calendarSynced ?? live.calendarSynced,
    };
  });
  for (const task of latestTodos) {
    if (!mergedIds.has(String(task.id))) merged.push(task);
  }
  return merged;
}

export interface RoadmapCalendarOps {
  updateEvent?: typeof updateCalendarEventTime;
  fetchEvents?: (timeMin: Date, timeMax: Date) => Promise<any[]>;
  fetchEventsDetailed?: (timeMin: Date, timeMax: Date) => Promise<CalendarEventsFetchResult>;
  batchDeleteEvents?: (ids: (string | undefined | null)[]) => Promise<number>;
  createEventDirect?: (
    title: string,
    startTime: Date,
    endTime: Date,
    type: string,
    isCompleted: boolean,
    taskId?: string | number,
    planId?: string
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
  cancelled?: boolean;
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

/** Reconcile a single plan. Ordinary sync never removes unmatched work. */
export async function syncScheduleWithRoadmap(params: {
  backlogPlan: BacklogPlan;
  todos: Todo[];
  pendingTasks?: Todo[];
  hasGoogleAuth: boolean;
  todayStr?: string;
  calendarOps?: RoadmapCalendarOps;
  syncOptions?: SyncScheduleOptions;
  confirmRemoval?: (tasks: Todo[]) => boolean;
}): Promise<SyncScheduleWithRoadmapResult> {
  const { backlogPlan, todos, pendingTasks, hasGoogleAuth, calendarOps, syncOptions } = params;
  const roadmap = backlogPlan.roadmap || [];
  if (backlogPlan.metrics?.unscheduledReason || backlogPlan.metrics?.feasibilityStatus === 'INCOMPLETE' ||
      (backlogPlan.metrics?.taskCount != null && !canApplyRoadmap(backlogPlan))) {
    throw new Error("This plan is incomplete. Adjust the study block or workload before syncing.");
  }
  const syncNowMs = Date.now();
  const effectiveTodayStr = params.todayStr ?? getLocalDateString();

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
    studyBlockStart: backlogPlan.settings?.studyBlockStart,
    nowMs: syncNowMs,
    removeObsolete: Boolean(params.confirmRemoval),
  });

  const { finalPendingTasks, newlyTombstonedPending } = prunePendingTasksForRoadmap(
    pendingTasks, backlogPlan.id, syncNowMs, Boolean(params.confirmRemoval)
  );

  const deletedTodoCount = deletedTodos.filter((t) => t.deletedAt === syncNowMs).length;
  const deletedPendingCount = newlyTombstonedPending.length;
  const deletedLocalCount = deletedTodoCount + deletedPendingCount;
  const removal = [...deletedTodos.filter(t => t.deletedAt === syncNowMs), ...newlyTombstonedPending];
  const abort = (fetchError: string): SyncScheduleWithRoadmapResult => ({
    finalTodos: todos, finalPendingTasks: pendingTasks ?? [], planStartDate, planEndDate,
    roadmapTaskCount: activeRoadmapTodos.length, deletedLocalCount: 0, deletedPendingCount: 0,
    deletedGoogleCount: 0, createdGoogleCount: 0, failedGoogleCount: 0, keptGoogleCount: 0,
    abortedDueToFetchError: true, fetchError, remainingGoogleEvents: []
  });
  if (removal.length && !params.confirmRemoval?.(removal)) return abort("Cleanup cancelled.");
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
      finalTodos: todos,
      finalPendingTasks: pendingTasks ?? [],
      planStartDate,
      planEndDate,
      roadmapTaskCount: activeRoadmapTodos.length,
      deletedLocalCount: 0,
      deletedPendingCount: 0,
      deletedGoogleCount: 0,
      createdGoogleCount: 0,
      failedGoogleCount: activeRoadmapTodos.length,
      keptGoogleCount: 0,
      remainingGoogleEvents: [],
      abortedDueToFetchError: true,
      fetchError: fetchResult.error || 'Could not fetch Google Calendar events cleanly.',
    };
  }

  const gcalEvents = fetchResult.events;

  const keptGoogleIds = new Set<string>();
  const matchedEventsList: any[] = [];
  const updatedRoadmapTodos = activeRoadmapTodos.map(rt => {
    const event = gcalEvents.find(ge => !keptGoogleIds.has(ge.id) && isOwnedCalendarEvent(ge, rt));
    if (!event) return { ...rt, calendarEventId: undefined, calendarSynced: false };
    keptGoogleIds.add(event.id);
    matchedEventsList.push(event);
    return { ...rt, calendarEventId: event.id, calendarSynced: true };
  });
  let failedUpdates = 0;
  for (const task of updatedRoadmapTodos) {
    if (!task.calendarEventId) continue;
    const event = matchedEventsList.find(e => e.id === task.calendarEventId);
    const start = new Date(task.startTime!), end = new Date(task.endTime!);
    if (+start === Date.parse(event.start?.dateTime) && +end === Date.parse(event.end?.dateTime)) continue;
    const update = calendarOps?.updateEvent ?? updateCalendarEventTime;
    if (!await update(event.id, start, end, undefined, undefined, task)) {
      task.calendarSynced = false;
      failedUpdates++;
    }
  }
  let deletedGoogleCount = 0;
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
      task.id, backlogPlan.id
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

  const failedGoogleCount = failedIndices.length + failedUpdates;
  const ownedRemovals = removal.filter(t => t.calendarEventId && !keptGoogleIds.has(t.calendarEventId) &&
    gcalEvents.some(ev => ev.id === t.calendarEventId && isOwnedCalendarEvent(ev, t)));
  if (!failedGoogleCount && ownedRemovals.length && params.confirmRemoval?.(ownedRemovals)) {
    const ids = ownedRemovals.map(t => t.calendarEventId);
    deletedGoogleCount = calendarOps?.batchDeleteEvents ? await calendarOps.batchDeleteEvents(ids) :
      await batchDeleteCalendarEvents(ids, ownedRemovals);
  }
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
    remainingGoogleEvents: gcalEvents.filter(event => event.status !== "cancelled"),
  };
}

/**
 * Drops newly generated backlog tasks that match already-completed tasks from
 * the replaced plan, keyed by canonical signature (plus subject+chapter name
 * signature so regenerated chapter IDs do not duplicate completed work).
 */
export function filterCompletedBacklogDuplicates(
  newTodos: Todo[],
  completedTodos: Todo[]
): Todo[] {
  const keysFor = (t: Todo): string[] => {
    const keys = [getTaskSignature(t)];
    if (t.subject && t.chapter) {
      keys.push(getTaskSignature({ ...t, backlogChapterId: undefined }));
    }
    return keys;
  };

  const completedKeys = new Set<string>();
  for (const t of completedTodos || []) {
    if (!t || t.isDeleted || !t.completed) continue;
    for (const k of keysFor(t)) completedKeys.add(k);
  }
  if (completedKeys.size === 0) return newTodos;

  return (newTodos || []).filter((t) => !keysFor(t).some((k) => completedKeys.has(k)));
}
