import { Todo, PlayHistoryEntry, PracticeSession, SyllabusData, Habit, LifeMetric, MonthlyGoal } from "@/context/AppContext";


const finiteNum = (val: unknown, fallback = 0): number =>
  typeof val === "number" && Number.isFinite(val) ? val : fallback;

function sameSyncContent(left: any, right: any): boolean {
  const DEFAULT_EMPTY_KEYS = new Set([
    "loggedTasksToday",
    "pendingTasks",
    "habits",
    "monthlyGoals",
    "lifeMetrics",
    "practiceSessions",
    "unlockedItems",
    "backlogPriorities",
    "ongoingChapters",
    "extendedSettings",
    "localStorageDump",
    "equippedTitle",
    "equippedAura",
    "notificationSettings",
    "storeItems",
    "arcadePurchasedKeys",
    "arcadeIssuedCodes",
    "appStartDate",
    "backlogPlan",
    "scheduleProfile",
    "class11EndDate",
    "studentClass",
    "targetExam",
    "dailyGoalHours",
    "onboardingCompletedAt",
  ]);
  const DEFAULT_FALSE_KEYS = new Set([
    "isClass11SetupDone",
    "hasSeenRules",
    "onboardingCompleted",
  ]);
  const DEFAULT_ZERO_KEYS = new Set([
    "questionsSolved",
    "streakDays",
    "totalSpentXp",
    "focusBadges",
    "xpGainedToday",
    "hoursStudiedToday",
    "spentXpToday",
    "coins",
  ]);
  const isEmptyValue = (v: any): boolean => {
    if (v === undefined || v === null || v === "") return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === "object") return Object.keys(v).length === 0;
    return false;
  };
  const isEmptySyllabus = (v: any): boolean => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    return Object.values(v).every((arr) => Array.isArray(arr) && arr.length === 0);
  };
  const ignored = (obj: any, key: string, root: boolean) => {
    if (key === "lastSyncTimestamp" || key === "updatedAt" || key === "lastLocalMutationTime") return true;
    const value = obj[key];
    if (value === undefined) return true;
    if (!root) return (value === false && ["isDeleted", "homeworkDone", "dppDone", "calendarSynced", "xpAwarded"].includes(key)) ||
      (key === "plannedTasks" && Array.isArray(value) && !value.length);
    if (key === "totalXpGoal" && value === 800000) return true;
    if (key === "dailyTarget" && value === 100) return true;
    if (key === "coins" && value === obj.xp) return true;
    if (DEFAULT_EMPTY_KEYS.has(key) && isEmptyValue(value)) return true;
    if (DEFAULT_FALSE_KEYS.has(key) && value === false) return true;
    if (DEFAULT_ZERO_KEYS.has(key) && value === 0) return true;
    if (key === "lastStudyDate" && isEmptyValue(value)) return true;
    if (key === "playerName" && (!value || value === "Player 1")) return true;
    if (key === "goalMode" && value === "preset") return true;
    if (key === "backlogPlanDeletedAt" && !value) return true;
    return key === "syllabus" && isEmptySyllabus(value);
  };
  const equal = (a: any, b: any, root = false): boolean => {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i])) return false;
      return true;
    }
    for (const key of Object.keys(a)) {
      if (ignored(a, key, root)) continue;
      if (!Object.hasOwn(b, key) || ignored(b, key, root) || !equal(a[key], b[key])) return false;
    }
    for (const key of Object.keys(b)) {
      if ((!Object.hasOwn(a, key) || ignored(a, key, root)) && !ignored(b, key, root)) return false;
    }
    return true;
  };
  return equal(left, right, true);
}

export function getTimestampMs(val: any): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (val && typeof val.toMillis === "function") return val.toMillis();
  if (val && typeof val.seconds === "number" && Number.isFinite(val.seconds)) return val.seconds * 1000;
  if (typeof val === "string") {
    const parsed = new Date(val).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export type StudentClassOption = '10th' | '11th' | '12th' | 'Dropper';
export type TargetExamOption = 'JEE' | 'NEET';
export type GoalMode = 'preset' | 'custom';

export function hasMeaningfulUserData(state: any): boolean {
  if (!state || typeof state !== "object") return false;
  if ((state.xp || 0) > 0) return true;
  if ((state.level || 1) > 1) return true;
  if ((state.questionsSolved || 0) > 0) return true;
  if ((state.streakDays || 0) > 0) return true;
  if ((state.xpGainedToday || 0) > 0) return true;
  if ((state.hoursStudiedToday || 0) > 0) return true;
  if (Array.isArray(state.todos) && state.todos.some((t: any) => t && !t.isDeleted)) return true;
  if (Array.isArray(state.history) && state.history.length > 0) return true;
  if (Array.isArray(state.practiceSessions) && state.practiceSessions.some((p: PracticeSession) => p && !p.isDeleted)) return true;
  if (state.backlogPlan && Array.isArray(state.backlogPlan.subjects) && state.backlogPlan.subjects.length > 0) return true;
  if (Array.isArray(state.habits) && state.habits.some((h: Habit) => h && !h.isDeleted)) return true;
  if (Array.isArray(state.monthlyGoals) && state.monthlyGoals.some((g: MonthlyGoal) => g && !g.isDeleted)) return true;
  if (Array.isArray(state.unlockedItems) && state.unlockedItems.length > 0) return true;
  if (
    typeof state.playerName === "string" &&
    state.playerName.trim() !== "" &&
    state.playerName !== "Player 1" &&
    state.playerName !== "Student"
  ) {
    return true;
  }
  if (state.syllabus && typeof state.syllabus === "object") {
    for (const subj of ["Physics", "Chemistry", "Mathematics", "Biology"]) {
      const chaps = state.syllabus[subj];
      if (
        Array.isArray(chaps) &&
        chaps.some(
          (c: any) =>
            c &&
            ((c.mastery || 0) > 0 ||
              (c.lectures || 0) > 0 ||
              (c.pyq || 0) > 0 ||
              (c.lastLectureNumber || 0) > 0)
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

// A deletion can be the last mutation after every visible record has gone.
export function hasSyncEvidence(state: any): boolean {
  return hasMeaningfulUserData(state) || Boolean(state?.backlogPlanDeletedAt) ||
    ["todos", "pendingTasks", "loggedTasksToday", "practiceSessions", "monthlyGoals", "habits"]
      .some(key => Array.isArray(state?.[key]) && state[key].some((item: any) => item?.isDeleted || item?.deletedAt));
}

export function shouldRunOnboarding(state: any): boolean {
  if (!state || typeof state !== "object") return true;
  if (state.onboardingCompleted === true) return false;
  if (state.hasSeenRules === true && state.isClass11SetupDone === true) return false;
  if (hasMeaningfulUserData(state)) return false;
  return true;
}

const sanitizeTimeValue = (val: any): string | undefined => {
  if (!val) return undefined;
  if (typeof val === "object") {
    const ms = getTimestampMs(val);
    if (ms > 0) return new Date(ms).toISOString();
    if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString();
    return undefined;
  }
  if (typeof val === "number") {
    if (isNaN(val)) return undefined;
    const d = new Date(val);
    return !isNaN(d.getTime()) ? d.toISOString() : undefined;
  }
  if (typeof val === "string") {
    let trimmed = val.trim();
    const decMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{1,2})\.\d+:(\d{2})(.*)$/);
    if (decMatch) {
      const [, datePart, hStr, , secStr, suffix] = decMatch;
      const totalMins = Math.round(parseInt(hStr, 10) * 60 + parseFloat(trimmed.slice(14, trimmed.indexOf(':', 14))));
      const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
      trimmed = `${datePart}T${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}:${secStr}${suffix || ""}`;
    }
    if (!trimmed || trimmed.includes("NaN") || trimmed.toLowerCase().includes("invalid")) return undefined;
    const d = new Date(trimmed);
    return !isNaN(d.getTime()) ? trimmed : undefined;
  }
  return undefined;
};

const sanitizeTodoTimestamps = (t: Todo): Todo => {
  if (!t || typeof t !== "object") return t;
  const startTime = sanitizeTimeValue(t.startTime);
  const endTime = sanitizeTimeValue(t.endTime);
  const hasInvalidDateSched = Boolean(
    t.dateScheduled && (String(t.dateScheduled).includes("NaN") || !/^\d{4}-\d{2}-\d{2}/.test(String(t.dateScheduled)))
  );
  if (
    startTime !== t.startTime ||
    endTime !== t.endTime ||
    hasInvalidDateSched ||
    (Boolean(startTime) !== Boolean(endTime))
  ) {
    const bothValid = Boolean(startTime && endTime && Date.parse(endTime) > Date.parse(startTime));
    return {
      ...t,
      startTime,
      endTime: bothValid ? endTime : startTime
        ? new Date(Date.parse(startTime) + (Number.isFinite(t.durationMinutes) && t.durationMinutes! > 0 ? t.durationMinutes! : 60) * 60000).toISOString()
        : undefined,
      ...(hasInvalidDateSched ? { dateScheduled: startTime ? startTime.slice(0, 10) : undefined } : {}),
    };
  }
  return t;
};

export function mergeTaskArrays(
  localTasks: Todo[] = [],
  cloudTasks: Todo[] = [],
  _localIsNewer: boolean = false
): Todo[] {
  const safeLocalTasks = Array.isArray(localTasks) ? localTasks : [];
  const safeCloudTasks = Array.isArray(cloudTasks) ? cloudTasks : [];
  if (!safeLocalTasks.length && !safeCloudTasks.length) return [];
  const localMap = new Map<string, Todo>();
  safeLocalTasks.forEach((t) => {
    if (t && (typeof t.id === "string" || typeof t.id === "number")) {
      localMap.set(String(t.id), sanitizeTodoTimestamps(t));
    }
  });

  const cloudMap = new Map<string, Todo>();
  safeCloudTasks.forEach((t) => {
    if (t && (typeof t.id === "string" || typeof t.id === "number")) {
      cloudMap.set(String(t.id), sanitizeTodoTimestamps(t));
    }
  });

  const mergedMap = new Map<string, Todo>();
  const allIds = new Set<string>([
    ...Array.from(localMap.keys()),
    ...Array.from(cloudMap.keys()),
  ]);

  for (const id of allIds) {
    const local = localMap.get(id);
    const cloud = cloudMap.get(id);

    if (local && local === cloud && !local.isDeleted && !local.uncheckedAt &&
        !local.completedAt && !local.deletedAt) {
      mergedMap.set(id, local);
      continue;
    }
    const localDeleted = Boolean(local?.isDeleted);
    const cloudDeleted = Boolean(cloud?.isDeleted);
    const localUpdatedMs = getTimestampMs((local as any)?.updatedAt || (local as any)?.completedAt || 0);
    const cloudUpdatedMs = getTimestampMs((cloud as any)?.updatedAt || (cloud as any)?.completedAt || 0);
    const localDeletedAt = getTimestampMs(local?.deletedAt || 0);
    const cloudDeletedAt = getTimestampMs(cloud?.deletedAt || 0);

    // Do not let an older cloud tombstone wipe out a newer local edit/restoration
    const effectiveCloudDeleted = cloudDeleted && !(local && !localDeleted && localUpdatedMs > cloudDeletedAt && cloudDeletedAt > 0);
    const effectiveLocalDeleted = localDeleted && !(cloud && !cloudDeleted && cloudUpdatedMs > localDeletedAt && localDeletedAt > 0);

    const isDeleted = effectiveLocalDeleted || effectiveCloudDeleted;
    const deletedAt = Math.max(localDeletedAt, cloudDeletedAt);

    if (isDeleted) {
      // Retain evidence indefinitely. Do not expire a delete while peers may be offline.
      mergedMap.set(id, {
        ...(cloud || {}), ...(local || {}), id: local?.id ?? cloud!.id,
        isDeleted: true, deletedAt: deletedAt || Date.now(),
      } as Todo);
      continue;
    }

    if (local && cloud) {
      const localIsNewer = localUpdatedMs >= cloudUpdatedMs;

      const mergedUpdatedAt = Math.max(
        finiteNum((local as any).updatedAt, 0),
        finiteNum((cloud as any).updatedAt, 0),
        localUpdatedMs,
        cloudUpdatedMs
      );

      const localUncheckedMs = getTimestampMs((local as any).uncheckedAt || 0);
      const cloudUncheckedMs = getTimestampMs((cloud as any).uncheckedAt || 0);
      const localCompletedMs = getTimestampMs((local as any).completedAt || 0);
      const cloudCompletedMs = getTimestampMs((cloud as any).completedAt || 0);
      const latestUncheckedMs = Math.max(localUncheckedMs, cloudUncheckedMs);
      const latestCompletedMs = Math.max(localCompletedMs, cloudCompletedMs);
      const explicitlyUnchecked =
        latestUncheckedMs > 0 && latestUncheckedMs > latestCompletedMs && (localUncheckedMs >= cloudUncheckedMs ? !local.completed : !cloud.completed);
      const baseTask = localIsNewer ? { ...cloud, ...local } : { ...local, ...cloud };
      mergedMap.set(id, sanitizeTodoTimestamps({
        ...baseTask,
        isDeleted: false,
        deletedAt: undefined,
        ...(mergedUpdatedAt > 0 ? { updatedAt: mergedUpdatedAt } : {}),
        // Preserve offline-first completion monotonicity unless explicitly unchecked more recently
        uncheckedAt: explicitlyUnchecked ? latestUncheckedMs : undefined,
        completedAt: explicitlyUnchecked ? undefined : latestCompletedMs || undefined,
        completedDate: explicitlyUnchecked ? undefined : (local.completedDate ?? cloud.completedDate),
        xpAwarded: Boolean(local.xpAwarded || cloud.xpAwarded || latestCompletedMs),
        completed: explicitlyUnchecked ? false : Boolean(local.completed || cloud.completed),
        homeworkDone: localIsNewer && typeof local.homeworkDone === "boolean" && (local as any).homeworkUpdatedAt
          ? local.homeworkDone
          : Boolean(local.homeworkDone || cloud.homeworkDone),
        dppDone: localIsNewer && typeof local.dppDone === "boolean" && (local as any).dppUpdatedAt
          ? local.dppDone
          : Boolean(local.dppDone || cloud.dppDone),
        calendarSynced: Boolean(local.calendarSynced || cloud.calendarSynced),
        calendarEventId: local.calendarEventId || cloud.calendarEventId,
        calendarTaskId: local.calendarTaskId || cloud.calendarTaskId,
      }));
    } else if (local && !cloud) {
      mergedMap.set(id, local);
    } else if (!local && cloud) {
      // NEVER drop cloud tasks just because local was empty!
      mergedMap.set(id, cloud);
    }
  }

  // Deduplicate tasks: drop duplicate Google calendar events and duplicate scheduled slots
  const deduplicated: Todo[] = [];
  const events = new Map<string, number>();
  const slots = new Map<string, number>();
  const remoteId = (t: Todo) => t.calendarEventId && !t.calendarEventId.startsWith("local-") ? t.calendarEventId : "";
  for (const t of mergedMap.values()) {
    if (t.isDeleted) {
      deduplicated.push(t);
      continue;
    }
    const event = remoteId(t);
    if (!event && !t.startTime) {
      deduplicated.push(t);
      continue;
    }
    const start = t.startTime ? Date.parse(t.startTime) : NaN;
    const title = String(t.text ?? "").trim().toLowerCase().replace(/^\[done\]\s*/i, "");
    const slot = Number.isFinite(start) && title ? JSON.stringify([
      t.backlogPlanId, t.backlogChapterId, t.lectureNumber, t.type, t.chapter,
      String(t.subject ?? "").trim().toLowerCase(), title, start,
    ]) : "";
    const byEvent = event ? events.get(event) : undefined;
    const bySlot = slot ? slots.get(slot) : undefined;
    const i = byEvent ?? bySlot;
    const prev = i === undefined ? undefined : deduplicated[i];
    // Never collapse two distinct provider events or unrelated plans by proximity.
    if (prev && i !== undefined && prev.backlogPlanId === t.backlogPlanId &&
        (!remoteId(prev) || !event || remoteId(prev) === event)) {
      const keep = remoteId(prev) || !event ? prev : t;
      const other = keep === prev ? t : prev;
      const undo = Math.max(prev.uncheckedAt || 0, t.uncheckedAt || 0);
      const done = Math.max(prev.completedAt || 0, t.completedAt || 0);
      const complete = undo <= done && Boolean(prev.completed || t.completed);
      deduplicated[i] = {
        ...other, ...keep, completed: complete, completedAt: complete ? done || undefined : undefined,
        completedDate: complete ? keep.completedDate ?? other.completedDate : undefined,
        uncheckedAt: complete ? undefined : undo || undefined,
        calendarTaskId: keep.calendarTaskId || other.calendarTaskId,
        calendarSynced: Boolean(prev.calendarSynced || t.calendarSynced),
        xpAwarded: Boolean(prev.xpAwarded || t.xpAwarded || done),
        homeworkDone: Boolean(prev.homeworkDone || t.homeworkDone),
        dppDone: Boolean(prev.dppDone || t.dppDone),
      };
      if (event) events.set(event, i);
      continue;
    }
    if (event) events.set(event, deduplicated.length);
    if (slot) slots.set(slot, deduplicated.length);
    deduplicated.push(t);
  }
  return deduplicated;
}

export function mergeHistoryEntries(
  localHistory: PlayHistoryEntry[] = [],
  cloudHistory: PlayHistoryEntry[] = []
): PlayHistoryEntry[] {
  const map = new Map<string, PlayHistoryEntry>();

  const normalizeEntryDate = (rawDate: any): string => {
    const clean = sanitizeTimeValue(rawDate);
    return clean || "";
  };

  const getKey = (h: PlayHistoryEntry) => {
    if (!h || !h.date) return "";
    const normalized = normalizeEntryDate(h.date);
    if (!normalized) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  (Array.isArray(cloudHistory) ? cloudHistory : []).forEach((h) => {
    const key = getKey(h);
    const normalizedDate = normalizeEntryDate(h?.date);
    if (key && normalizedDate) map.set(key, { ...h, date: normalizedDate });
  });

  (Array.isArray(localHistory) ? localHistory : []).forEach((h) => {
    const key = getKey(h);
    const normalizedDate = normalizeEntryDate(h?.date);
    if (!key || !normalizedDate) return;
    const existing = map.get(key);
    if (existing) {
      map.set(key, {
        ...existing,
        ...h,
        date: normalizedDate,
        hoursStudied: Math.max(finiteNum(existing.hoursStudied, 0), finiteNum(h.hoursStudied, 0)),
        xpEarned: Math.max(finiteNum(existing.xpEarned, 0), finiteNum(h.xpEarned, 0)),
        completedTasks: mergeTaskArrays(
          h.completedTasks || [],
          existing.completedTasks || [],
          false
        ),
        plannedTasks: mergeTaskArrays(
          h.plannedTasks || [],
          existing.plannedTasks || [],
          false
        ),
        sleepTime: finiteNum(h.sleepTime, 0) > 0 ? h.sleepTime : finiteNum(existing.sleepTime, 0),
        screenTime: finiteNum(h.screenTime, 0) > 0 ? h.screenTime : finiteNum(existing.screenTime, 0),
      });
    } else {
      map.set(key, { ...h, date: normalizedDate });
    }
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
}

export function mergePracticeSessions(
  localSessions: PracticeSession[] = [],
  cloudSessions: PracticeSession[] = []
): PracticeSession[] {
  const localMap = new Map<string, any>();
  const cloudMap = new Map<string, any>();

  (Array.isArray(cloudSessions) ? cloudSessions : []).forEach((s: any) => {
    if (s && s.id) cloudMap.set(String(s.id), { ...s });
  });
  (Array.isArray(localSessions) ? localSessions : []).forEach((s: any) => {
    if (s && s.id) localMap.set(String(s.id), { ...s });
  });

  const allIds = new Set([...cloudMap.keys(), ...localMap.keys()]);
  const out: PracticeSession[] = [];

  for (const id of allIds) {
    const local = localMap.get(id);
    const cloud = cloudMap.get(id);
    const localUpdatedMs = getTimestampMs(local?.updatedAt || local?.date || 0);
    const cloudUpdatedMs = getTimestampMs(cloud?.updatedAt || cloud?.date || 0);
    const localDeletedAt = getTimestampMs(local?.deletedAt || 0);
    const cloudDeletedAt = getTimestampMs(cloud?.deletedAt || 0);

    const effLocalDel = Boolean(local?.isDeleted) && !(cloud && !cloud.isDeleted && cloudUpdatedMs > localDeletedAt && localDeletedAt > 0);
    const effCloudDel = Boolean(cloud?.isDeleted) && !(local && !local.isDeleted && localUpdatedMs > cloudDeletedAt && cloudDeletedAt > 0);
    if (effLocalDel || effCloudDel) {
      const deletedAt = Math.max(localDeletedAt, cloudDeletedAt);
      out.push({ ...(cloud || {}), ...(local || {}), id, isDeleted: true, deletedAt: deletedAt || Date.now() } as any);
      continue;
    }

    if (local && cloud) {
      out.push(localUpdatedMs >= cloudUpdatedMs ? { ...cloud, ...local } : { ...local, ...cloud });
    } else if (local) {
      out.push(local);
    } else if (cloud) {
      out.push(cloud);
    }
  }

  return out;
}

export function mergeSyllabusData(
  localSyllabus?: SyllabusData,
  cloudSyllabus?: SyllabusData,
  localIsNewer: boolean = false
): SyllabusData | undefined {
  if (!cloudSyllabus && localSyllabus) return localSyllabus;
  if (!localSyllabus && cloudSyllabus) return cloudSyllabus;
  if (!localSyllabus && !cloudSyllabus) return undefined;

  const result: any = { ...localSyllabus };
  const subjects: (keyof SyllabusData)[] = ["Physics", "Chemistry", "Mathematics", "Biology"];

  for (const subj of subjects) {
    const localChaps = localSyllabus?.[subj] || [];
    const cloudChaps = cloudSyllabus?.[subj] || [];

    const map = new Map<string, any>();
    localChaps.forEach((c) => {
      if (c && c.name) map.set(c.name, { ...c });
    });

    cloudChaps.forEach((c) => {
      if (c && c.name) {
        const existing = map.get(c.name);
        if (existing) {
          const localChapTs = getTimestampMs(existing.updatedAt || 0);
          const cloudChapTs = getTimestampMs((c as any).updatedAt || 0);
          const preferLocalChap = localChapTs !== cloudChapTs ? localChapTs > cloudChapTs : localIsNewer;
          const mergedAwardedLectures = Array.from(
            new Set([
              ...(Array.isArray(existing.awardedLectureNumbers) ? existing.awardedLectureNumbers : []),
              ...(Array.isArray(c.awardedLectureNumbers) ? c.awardedLectureNumbers : []),
            ].filter((n) => typeof n === "number" && Number.isInteger(n) && n > 0))
          );
          const mergedBacklog = preferLocalChap
            ? (existing.backlog !== undefined ? existing.backlog : c.backlog || 0)
            : (c.backlog !== undefined ? c.backlog : existing.backlog || 0);
          map.set(c.name, {
            ...(preferLocalChap ? c : existing),
            ...(preferLocalChap ? existing : c),
            mastery: Math.max(existing.mastery || 0, c.mastery || 0),
            lectures: Math.max(existing.lectures || 0, c.lectures || 0),
            pyq: Math.max(existing.pyq || 0, c.pyq || 0),
            accuracy: Math.max(existing.accuracy || 0, c.accuracy || 0),
            backlog: mergedBacklog,
            confidence: preferLocalChap
              ? (existing.confidence || c.confidence || "Not Started")
              : (c.confidence || existing.confidence || "Not Started"),
            status: preferLocalChap
              ? (existing.status || c.status || "gray")
              : (c.status || existing.status || "gray"),
            lastLectureNumber: Math.max(existing.lastLectureNumber || 0, c.lastLectureNumber || 0),
            ...(mergedAwardedLectures.length > 0 ? { awardedLectureNumbers: mergedAwardedLectures } : {}),
          });
        } else {
          map.set(c.name, { ...c });
        }
      }
    });

    if (map.size > 0) {
      result[subj] = Array.from(map.values());
    }
  }

  return result as SyllabusData;
}

export function mergeHabits(
  localHabits: Habit[] = [],
  cloudHabits: Habit[] = []
): Habit[] {
  const localMap = new Map<string, any>();
  const cloudMap = new Map<string, any>();
  (Array.isArray(cloudHabits) ? cloudHabits : []).forEach((h: any) => {
    if (h && h.id) {
      cloudMap.set(String(h.id), {
        ...h,
        completedDays: Array.isArray(h.completedDays) ? Array.from(new Set(h.completedDays)) : [],
      });
    }
  });
  (Array.isArray(localHabits) ? localHabits : []).forEach((h: any) => {
    if (h && h.id) {
      localMap.set(String(h.id), {
        ...h,
        completedDays: Array.isArray(h.completedDays) ? Array.from(new Set(h.completedDays)) : [],
      });
    }
  });

  const allIds = new Set([...cloudMap.keys(), ...localMap.keys()]);
  const out: Habit[] = [];

  for (const id of allIds) {
    const h = localMap.get(id);
    const existing = cloudMap.get(id);
    const localUpdatedMs = getTimestampMs(h?.updatedAt || 0);
    const cloudUpdatedMs = getTimestampMs(existing?.updatedAt || 0);
    const localDeletedAt = getTimestampMs(h?.deletedAt || 0);
    const cloudDeletedAt = getTimestampMs(existing?.deletedAt || 0);

    const effLocalDel = Boolean(h?.isDeleted) && !(existing && !existing.isDeleted && cloudUpdatedMs > localDeletedAt && localDeletedAt > 0);
    const effCloudDel = Boolean(existing?.isDeleted) && !(h && !h.isDeleted && localUpdatedMs > cloudDeletedAt && cloudDeletedAt > 0);
    if (effLocalDel || effCloudDel) {
      const deletedAt = Math.max(localDeletedAt, cloudDeletedAt);
      out.push({ ...(existing || {}), ...(h || {}), id, isDeleted: true, deletedAt: deletedAt || Date.now(), completedDays: [] } as any);
      continue;
    }

    if (h && existing) {
      const sameMonth = !existing.monthKey || !h.monthKey || existing.monthKey === h.monthKey;
      const localIsSameOrNewerMonth = !h.monthKey || !existing.monthKey || h.monthKey >= existing.monthKey;
      const base = localIsSameOrNewerMonth ? { ...existing, ...h } : { ...h, ...existing };
      const newerDays = localIsSameOrNewerMonth
        ? (Array.isArray(h.completedDays) ? h.completedDays : [])
        : (Array.isArray(existing.completedDays) ? existing.completedDays : []);
      out.push({
        ...base,
        completedDays: sameMonth
          ? Array.from(
              new Set([
                ...(Array.isArray(existing.completedDays) ? existing.completedDays : []),
                ...(Array.isArray(h.completedDays) ? h.completedDays : []),
              ]),
            )
          : Array.from(new Set(newerDays)),
      });
    } else if (h) {
      out.push(h);
    } else if (existing) {
      out.push(existing);
    }
  }
  return out;
}

export function mergeMonthlyGoals(
  localGoals: MonthlyGoal[] = [],
  cloudGoals: MonthlyGoal[] = []
): MonthlyGoal[] {
  const localMap = new Map<string, any>();
  const cloudMap = new Map<string, any>();
  (Array.isArray(cloudGoals) ? cloudGoals : []).forEach((g: any) => {
    if (g && g.id) cloudMap.set(String(g.id), { ...g });
  });
  (Array.isArray(localGoals) ? localGoals : []).forEach((g: any) => {
    if (g && g.id) localMap.set(String(g.id), { ...g });
  });

  const allIds = new Set([...cloudMap.keys(), ...localMap.keys()]);
  const out: MonthlyGoal[] = [];

  for (const id of allIds) {
    const g = localMap.get(id);
    const existing = cloudMap.get(id);
    const localUpdatedMs = getTimestampMs(g?.updatedAt || 0);
    const cloudUpdatedMs = getTimestampMs(existing?.updatedAt || 0);
    const localDeletedAt = getTimestampMs(g?.deletedAt || 0);
    const cloudDeletedAt = getTimestampMs(existing?.deletedAt || 0);

    const effLocalDel = Boolean(g?.isDeleted) && !(existing && !existing.isDeleted && cloudUpdatedMs > localDeletedAt && localDeletedAt > 0);
    const effCloudDel = Boolean(existing?.isDeleted) && !(g && !g.isDeleted && localUpdatedMs > cloudDeletedAt && cloudDeletedAt > 0);
    if (effLocalDel || effCloudDel) {
      const deletedAt = Math.max(localDeletedAt, cloudDeletedAt);
      out.push({ ...(existing || {}), ...(g || {}), id, isDeleted: true, deletedAt: deletedAt || Date.now() } as any);
      continue;
    }

    if (g && existing) {
      const preferLocal = localUpdatedMs >= cloudUpdatedMs;
      out.push({
        ...(preferLocal ? existing : g),
        ...(preferLocal ? g : existing),
        completed:
          localUpdatedMs !== cloudUpdatedMs
            ? Boolean(preferLocal ? g.completed : existing.completed)
            : Boolean(existing.completed || g.completed),
      });
    } else if (g) {
      out.push(g);
    } else if (existing) {
      out.push(existing);
    }
  }
  return out;
}

export function mergeLifeMetrics(
  localMetrics: LifeMetric[] = [],
  cloudMetrics: LifeMetric[] = []
): LifeMetric[] {
  const map = new Map<string, LifeMetric>();

  const getMetricKey = (m: LifeMetric): string => {
    const rawDate = (m as any).date;
    if (typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(rawDate.trim())) {
      return rawDate.trim().slice(0, 10);
    }
    if (rawDate) return String(rawDate);
    if (m.day) return `day_${m.day}`;
    return `unknown_${Math.random()}`;
  };

  const normalizeDateField = (key: string, fallback: unknown): string =>
    /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : String(fallback ?? '');

  (Array.isArray(cloudMetrics) ? cloudMetrics : []).forEach((m) => {
    if (m && (m.day || (m as any).date)) {
      const key = getMetricKey(m);
      map.set(key, {
        ...m,
        ...((m as any).date ? { date: normalizeDateField(key, (m as any).date) } : {}),
      });
    }
  });

  (Array.isArray(localMetrics) ? localMetrics : []).forEach((m) => {
    if (m && (m.day || (m as any).date)) {
      const key = getMetricKey(m);
      const existing = map.get(key);
      if (existing) {
        map.set(key, {
          day: m.day || existing.day,
          date: normalizeDateField(key, (m as any).date || (existing as any).date),
          sleep:
            typeof m.sleep === "number" && Number.isFinite(m.sleep) && m.sleep > 0
              ? m.sleep
              : finiteNum(existing.sleep, 0) > 0
                ? finiteNum(existing.sleep, 0)
                : 0,
          screenTime:
            typeof m.screenTime === "number" && Number.isFinite(m.screenTime) && m.screenTime > 0
              ? m.screenTime
              : finiteNum(existing.screenTime, 0) > 0
                ? finiteNum(existing.screenTime, 0)
                : 0,
        });
      } else {
        map.set(key, {
          ...m,
          ...((m as any).date ? { date: normalizeDateField(key, (m as any).date) } : {}),
        });
      }
    }
  });

  return Array.from(map.values());
}

export interface ReconcileResult {
  mergedState: any;
  needsCloudUpload: boolean;
  localWasNewer: boolean;
}

export function reconcileState(
  localState: any,
  cloudState: any
): ReconcileResult {
  const sanitizeBranchState = (state: any) => {
    if (!state || !Object.hasOwn(state, "localStorageDump")) return state;
    const { localStorageDump: _removed, ...rest } = state;
    return rest;
  };
  localState = sanitizeBranchState(localState);
  cloudState = sanitizeBranchState(cloudState);

  if (!cloudState && localState) {
    return {
      mergedState: sanitizeBranchState(localState),
      needsCloudUpload: true,
      localWasNewer: true,
    };
  }
  if (!localState && cloudState) {
    return {
      mergedState: sanitizeBranchState(cloudState),
      needsCloudUpload: false,
      localWasNewer: false,
    };
  }
  if (!localState && !cloudState) {
    return {
      mergedState: {},
      needsCloudUpload: false,
      localWasNewer: false,
    };
  }

  const localTs = Math.max(
    getTimestampMs(localState.lastSyncTimestamp),
    getTimestampMs(localState.lastLocalMutationTime)
  );
  const cloudTs = Math.max(
    getTimestampMs(cloudState.lastSyncTimestamp),
    getTimestampMs(cloudState.updatedAt)
  );

  const localHasData = hasSyncEvidence(localState);
  const cloudHasData = hasSyncEvidence(cloudState);

  // CRITICAL LOCAL-FIRST GUARD: Never allow an empty/blank cloud document (even with a newer
  // server timestamp) to wipe or zero out real local user data. Preserve local and heal cloud.
  if (localHasData && !cloudHasData) {
    const preservedTodos = mergeTaskArrays(localState.todos, [], true);
    const preservedHistory = mergeHistoryEntries(localState.history, []);
    return {
      mergedState: sanitizeBranchState({
        ...localState,
        todos: preservedTodos,
        history: preservedHistory,
        lastSyncTimestamp: Math.max(localTs, cloudTs, Date.now()),
      }),
      needsCloudUpload: true,
      localWasNewer: true,
    };
  }

  // Symmetrically, if local is completely empty and cloud has real data, trust cloud
  const localIsNewer = !localHasData && cloudHasData ? false : localTs > cloudTs;

  const todos = mergeTaskArrays(
    localState.todos,
    cloudState.todos,
    localIsNewer
  );
  const loggedTasksToday = mergeTaskArrays(
    localState.loggedTasksToday,
    cloudState.loggedTasksToday,
    localIsNewer
  );
  const pendingTasks = mergeTaskArrays(
    localState.pendingTasks,
    cloudState.pendingTasks,
    localIsNewer
  );

  const history = mergeHistoryEntries(
    localState.history,
    cloudState.history
  );
  const practiceSessions = mergePracticeSessions(
    localState.practiceSessions,
    cloudState.practiceSessions
  );

  const syllabus = mergeSyllabusData(localState.syllabus, cloudState.syllabus, localIsNewer);
  const habits = mergeHabits(localState.habits, cloudState.habits);
  const monthlyGoals = mergeMonthlyGoals(localState.monthlyGoals, cloudState.monthlyGoals);
  const lifeMetrics = mergeLifeMetrics(localState.lifeMetrics, cloudState.lifeMetrics);

  const xp = Math.max(finiteNum(localState.xp, 0), finiteNum(cloudState.xp, 0));
  const level = Math.min(100, Math.max(1, Math.max(finiteNum(localState.level, 1), finiteNum(cloudState.level, 1))));
  const questionsSolved = localIsNewer
    ? finiteNum(localState.questionsSolved, finiteNum(cloudState.questionsSolved, 0))
    : finiteNum(cloudState.questionsSolved, finiteNum(localState.questionsSolved, 0));
  // Streak integrity: use the streak from the state with the most recent study activity / timestamp
  const streakDays = localIsNewer
    ? finiteNum(localState.streakDays, finiteNum(cloudState.streakDays, 0))
    : finiteNum(cloudState.streakDays, finiteNum(localState.streakDays, 0));
  const totalSpentXp = Math.max(
    finiteNum(localState.totalSpentXp, 0),
    finiteNum(cloudState.totalSpentXp, 0)
  );
  const hasXpOrSpentLedger =
    xp > 0 ||
    localState.totalSpentXp !== undefined ||
    cloudState.totalSpentXp !== undefined;
  const coins = hasXpOrSpentLedger
    ? Math.max(0, xp - totalSpentXp)
    : localIsNewer
      ? finiteNum(localState.coins, finiteNum(cloudState.coins, 0))
      : finiteNum(cloudState.coins, finiteNum(localState.coins, 0));
  const focusBadges = Math.max(
    finiteNum(localState.focusBadges, 0),
    finiteNum(cloudState.focusBadges, 0)
  );

  const sameLogicalDay =
    localState.lastStudyDate &&
    cloudState.lastStudyDate &&
    localState.lastStudyDate === cloudState.lastStudyDate;

  let xpGainedToday = finiteNum(localState.xpGainedToday, 0);
  let hoursStudiedToday = finiteNum(localState.hoursStudiedToday, 0);
  let spentXpToday = finiteNum(localState.spentXpToday, 0);

  if (sameLogicalDay) {
    xpGainedToday = Math.max(
      finiteNum(localState.xpGainedToday, 0),
      finiteNum(cloudState.xpGainedToday, 0)
    );
    hoursStudiedToday = Math.max(
      finiteNum(localState.hoursStudiedToday, 0),
      finiteNum(cloudState.hoursStudiedToday, 0)
    );
    spentXpToday = Math.max(
      finiteNum(localState.spentXpToday, 0),
      finiteNum(cloudState.spentXpToday, 0)
    );
  } else if (!localIsNewer && cloudState.lastStudyDate) {
    xpGainedToday = finiteNum(cloudState.xpGainedToday, 0);
    hoursStudiedToday = finiteNum(cloudState.hoursStudiedToday, 0);
    spentXpToday = finiteNum(cloudState.spentXpToday, 0);
  }

  const lastStudyDate = localIsNewer
    ? localState.lastStudyDate || cloudState.lastStudyDate
    : cloudState.lastStudyDate || localState.lastStudyDate;

  // Preserve the true max timestamp without inflating to Date.now() on every read (FORT-002)
  const mergedTs = Math.max(localTs, cloudTs);

  // Retain cloud strings/objects if local has empty defaults; respect intentional reset to "Player 1" when local is newer with real data
  const playerName =
    localIsNewer && localHasData && typeof localState.playerName === "string" && localState.playerName.trim()
      ? localState.playerName
      : (localState.playerName && localState.playerName !== "Player 1")
        ? localState.playerName
        : (cloudState.playerName || localState.playerName || "Player 1");

  const appStartDate = localIsNewer
    ? (localState.appStartDate || cloudState.appStartDate || null)
    : (cloudState.appStartDate || localState.appStartDate || null);

  // Backlog plan: respect explicit deletion tombstone, otherwise prefer newer plan.updatedAt (falling back to localIsNewer)
  const backlogPlanDeletedAt = Math.max(
    getTimestampMs(localState.backlogPlanDeletedAt),
    getTimestampMs(cloudState.backlogPlanDeletedAt),
  );
  let backlogPlan = null;
  const localHasPlan = Boolean(localState.backlogPlan && Array.isArray(localState.backlogPlan.subjects) && localState.backlogPlan.subjects.length > 0);
  const cloudHasPlan = Boolean(cloudState.backlogPlan && Array.isArray(cloudState.backlogPlan.subjects) && cloudState.backlogPlan.subjects.length > 0);
  if (localHasPlan && cloudHasPlan) {
    const localPlanTs = getTimestampMs(localState.backlogPlan.updatedAt);
    const cloudPlanTs = getTimestampMs(cloudState.backlogPlan.updatedAt);
    backlogPlan =
      localPlanTs !== cloudPlanTs
        ? localPlanTs > cloudPlanTs
          ? localState.backlogPlan
          : cloudState.backlogPlan
        : localIsNewer
          ? localState.backlogPlan
          : cloudState.backlogPlan;
  } else if (localHasPlan) {
    backlogPlan = localState.backlogPlan;
  } else if (cloudHasPlan) {
    backlogPlan = cloudState.backlogPlan;
  } else {
    backlogPlan = localIsNewer
      ? (localState.backlogPlan || cloudState.backlogPlan || null)
      : (cloudState.backlogPlan || localState.backlogPlan || null);
  }
  if (backlogPlan && backlogPlanDeletedAt > 0) {
    const chosenPlanTs = Math.max(getTimestampMs(backlogPlan.updatedAt), getTimestampMs(backlogPlan.createdAt));
    if (chosenPlanTs <= backlogPlanDeletedAt) {
      backlogPlan = null;
    }
  }

  // Schedule profile (LWW by state freshness)
  const scheduleProfile = localIsNewer
    ? (localState.scheduleProfile || cloudState.scheduleProfile || null)
    : (cloudState.scheduleProfile || localState.scheduleProfile || null);

  // Extended settings (pomo, rollover, deepwork) — prefer fresher state on conflict
  const localExt = localState.extendedSettings || localState.app_settings_extended || {};
  const cloudExt = cloudState.extendedSettings || cloudState.app_settings_extended || {};
  const extendedSettings = localIsNewer
    ? { ...cloudExt, ...localExt }
    : { ...localExt, ...cloudExt };

  // Strip sensitive OAuth/auth keys from localStorageDump before persisting or syncing (FORT-006)
  const mergedState = {
    ...(localIsNewer ? cloudState : localState),
    ...(localIsNewer ? localState : cloudState),
    ...(backlogPlanDeletedAt > 0 ? { backlogPlanDeletedAt } : {}),
    // Explicitly enforce merged collections (do not let empty arrays override non-empty ones)
    todos,
    loggedTasksToday,
    pendingTasks,
    history,
    practiceSessions,
    syllabus,
    habits,
    monthlyGoals,
    lifeMetrics,
    backlogPlan,
    scheduleProfile,
    extendedSettings,
    appStartDate,
    xp,
    level,
    questionsSolved,
    streakDays,
    coins,
    totalSpentXp,
    focusBadges,
    xpGainedToday,
    hoursStudiedToday,
    spentXpToday,
    lastStudyDate,
    playerName,
    totalXpGoal: (localIsNewer
      ? finiteNum(localState.totalXpGoal, finiteNum(cloudState.totalXpGoal, 800000))
      : finiteNum(cloudState.totalXpGoal, finiteNum(localState.totalXpGoal, 800000))) || 800000,
    dailyTarget: (localIsNewer
      ? finiteNum(localState.dailyTarget, finiteNum(cloudState.dailyTarget, 100))
      : finiteNum(cloudState.dailyTarget, finiteNum(localState.dailyTarget, 100))) || 100,
    class11EndDate: localIsNewer
      ? (localState.class11EndDate || cloudState.class11EndDate || null)
      : (cloudState.class11EndDate || localState.class11EndDate || null),
    isClass11SetupDone: Boolean(localState.isClass11SetupDone || cloudState.isClass11SetupDone),
    hasSeenRules: Boolean(localState.hasSeenRules || cloudState.hasSeenRules),
    onboardingCompleted: Boolean(localState.onboardingCompleted || cloudState.onboardingCompleted),
    onboardingCompletedAt: (() => {
      const localAt = getTimestampMs(localState.onboardingCompletedAt);
      const cloudAt = getTimestampMs(cloudState.onboardingCompletedAt);
      if (localAt > 0 && cloudAt > 0) return Math.min(localAt, cloudAt);
      return localAt > 0 ? localAt : cloudAt > 0 ? cloudAt : null;
    })(),
    studentClass: (localIsNewer
      ? localState.studentClass || cloudState.studentClass
      : cloudState.studentClass || localState.studentClass) || null,
    targetExam: (localIsNewer
      ? localState.targetExam || cloudState.targetExam
      : cloudState.targetExam || localState.targetExam) || null,
    dailyGoalHours: (() => {
      const raw = localIsNewer
        ? localState.dailyGoalHours ?? cloudState.dailyGoalHours
        : cloudState.dailyGoalHours ?? localState.dailyGoalHours;
      if (raw === null || raw === undefined) return null;
      const num = Number(raw);
      return Number.isFinite(num) ? Math.min(16, Math.max(1, num)) : null;
    })(),
    goalMode: ((localIsNewer
      ? localState.goalMode || cloudState.goalMode
      : cloudState.goalMode || localState.goalMode) === 'custom'
      ? 'custom'
      : 'preset') as GoalMode,
    backlogPriorities: localIsNewer
      ? { ...(cloudState.backlogPriorities || {}), ...(localState.backlogPriorities || {}) }
      : { ...(localState.backlogPriorities || {}), ...(cloudState.backlogPriorities || {}) },
    ongoingChapters: localIsNewer
      ? { ...(cloudState.ongoingChapters || {}), ...(localState.ongoingChapters || {}) }
      : { ...(localState.ongoingChapters || {}), ...(cloudState.ongoingChapters || {}) },
    unlockedItems: (() => {
      const merged = Array.from(new Set([
        ...(Array.isArray(cloudState.unlockedItems) ? cloudState.unlockedItems : []),
        ...(Array.isArray(localState.unlockedItems) ? localState.unlockedItems : [])
      ].filter((item): item is string => typeof item === "string" && item.trim().length > 0)));
      const disposedCodes = new Set(
        merged
          .filter((item) => item.startsWith("disposed_key:"))
          .map((item) => item.slice("disposed_key:".length).trim().toUpperCase())
          .filter(Boolean)
      );
      if (disposedCodes.size === 0) return merged;
      return merged.filter((item) => {
        if (item.startsWith("disposed_key:")) return true;
        if (item.startsWith("key:")) {
          const code = item.split(":")[1]?.trim().toUpperCase();
          if (code && disposedCodes.has(code)) return false;
        }
        if (disposedCodes.has(item.trim().toUpperCase())) return false;
        return true;
      });
    })(),
    equippedTitle: localIsNewer
      ? (localState.equippedTitle || cloudState.equippedTitle || "")
      : (cloudState.equippedTitle || localState.equippedTitle || ""),
    equippedAura: localIsNewer
      ? (localState.equippedAura || cloudState.equippedAura || "")
      : (cloudState.equippedAura || localState.equippedAura || ""),
    notificationSettings: localIsNewer
      ? (localState.notificationSettings || cloudState.notificationSettings || null)
      : (cloudState.notificationSettings || localState.notificationSettings || null),
    storeItems: localIsNewer
      ? (localState.storeItems || cloudState.storeItems || null)
      : (cloudState.storeItems || localState.storeItems || null),
    arcadePurchasedKeys: localIsNewer
      ? (localState.arcadePurchasedKeys || cloudState.arcadePurchasedKeys || null)
      : (cloudState.arcadePurchasedKeys || localState.arcadePurchasedKeys || null),
    arcadeIssuedCodes: localIsNewer
      ? (localState.arcadeIssuedCodes || cloudState.arcadeIssuedCodes || null)
      : (cloudState.arcadeIssuedCodes || localState.arcadeIssuedCodes || null),
    lastSyncTimestamp: mergedTs,
  };

  // Compare canonical state without volatile sync timestamps to eliminate infinite write loops (FORT-002)
  const hasContentDifference =
    !sameSyncContent(mergedState, cloudState);
  const needsCloudUpload = hasContentDifference;

  return {
    mergedState,
    needsCloudUpload,
    localWasNewer: localIsNewer,
  };
}
