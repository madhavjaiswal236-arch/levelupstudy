import { Todo, SyllabusData } from "@/context/AppContext";
import { getLocalDateString } from "@/lib/utils";

export interface TaskCompletionEvent {
  taskId: string | number;
  chapterName?: string;
  subjectName?: string;
  lectureNumber?: number | string;
  taskType?: string;
  questionsCompleted?: number;
  xpAwarded?: number;
  completedAt?: number;
  idempotencyKey?: string;
  source: 'DASHBOARD' | 'TASKS' | 'SYLLABUS' | 'BACKLOG' | 'JEE_LOGGER';
}

export interface TaskCompletionResult {
  updatedTodos: Todo[];
  updatedSyllabus: SyllabusData;
  xpToGrant: number;
  isFirstCompletion: boolean;
}

function getAwardedLecturesSet(chap: any): Set<number> {
  const arr = Array.isArray(chap?.awardedLectureNumbers) ? chap.awardedLectureNumbers : [];
  const set = new Set<number>();
  for (const n of arr) {
    const parsed = Math.floor(Number(n));
    if (Number.isFinite(parsed) && parsed > 0) set.add(parsed);
  }
  return set;
}

function matchesExactLectureText(text: string | undefined, lecNum: number): boolean {
  if (!text) return false;
  const regex = new RegExp(`\\b(?:Lecture|Lec)\\s+${lecNum}\\b`, 'i');
  return regex.test(text);
}

/**
 * Authoritative canonical task completion helper.
 * Synchronizes dashboard tasks, backlog roadmap items, and syllabus chapter lectures.
 * Enforces strict XP idempotency so repeated unchecking/checking does not farm infinite XP.
 */
export function processCanonicalTaskToggle(
  todos: Todo[],
  syllabus: SyllabusData,
  toggledId: string | number,
  targetCompleted?: boolean,
  xpAwardedDefault: number = 50
): TaskCompletionResult {
  const now = Date.now();
  const todayDate = getLocalDateString();
  let xpToGrant = 0;
  let isFirstCompletion = false;
  let linkedSubject: string | undefined;
  let linkedChapter: string | undefined;
  let linkedLectureNum: number | undefined;
  let resolvedNextCompleted: boolean | undefined;

  const safeDefaultXp =
    Number.isFinite(xpAwardedDefault) && xpAwardedDefault >= 0 ? Math.round(xpAwardedDefault) : 50;

  const updatedTodos: Todo[] = todos.map((todo) => {
    if (String(todo.id) !== String(toggledId)) return todo;

    const nextCompleted = targetCompleted !== undefined ? targetCompleted : !todo.completed;
    const wasAlreadyCompleted = Boolean(todo.completed);
    resolvedNextCompleted = nextCompleted;

    linkedSubject = todo.subject;
    linkedChapter = todo.chapter;
    if (todo.lectureNumber !== undefined && todo.lectureNumber !== null && todo.lectureNumber !== ("" as any)) {
      const parsedLec =
        typeof todo.lectureNumber === "number"
          ? todo.lectureNumber
          : Number(String(todo.lectureNumber).trim());
      if (Number.isFinite(parsedLec) && parsedLec > 0 && Math.floor(parsedLec) === parsedLec) {
        linkedLectureNum = parsedLec;
      }
    }

    // Strict XP Idempotency: only award XP once per task lifetime (xpAwarded persists even if unchecked)
    const alreadyAwarded = Boolean(todo.xpAwarded || todo.completedAt);
    if (nextCompleted && !wasAlreadyCompleted && !alreadyAwarded) {
      const hasExplicitReward =
        typeof todo.xpReward === "number" && Number.isFinite(todo.xpReward) && todo.xpReward >= 0;
      const reward = hasExplicitReward ? todo.xpReward : safeDefaultXp;
      xpToGrant = Math.round(reward);
      isFirstCompletion = true;
    }

    return {
      ...todo,
      completed: nextCompleted,
      uncheckedAt: nextCompleted ? undefined : now,
      completedAt: nextCompleted ? (todo.completedAt || now) : undefined,
      completedDate: nextCompleted ? (todo.completedDate || todayDate) : undefined,
      xpAwarded: alreadyAwarded || nextCompleted ? true : undefined,
      updatedAt: now,
    };
  });

  // Propagate to syllabus if task matches a subject and chapter
  const updatedSyllabus: SyllabusData = { ...syllabus };
  if (
    resolvedNextCompleted !== undefined &&
    linkedSubject &&
    linkedChapter &&
    Array.isArray(updatedSyllabus[linkedSubject as keyof SyllabusData])
  ) {
    const subjectList = [...updatedSyllabus[linkedSubject as keyof SyllabusData]];
    const chapIndex = subjectList.findIndex(
      (c) => c.name.trim().toLowerCase() === linkedChapter!.trim().toLowerCase()
    );

    if (chapIndex >= 0) {
      const chap = { ...subjectList[chapIndex] };
      const totalLectures =
        Number.isFinite(chap.lectures) && chap.lectures > 0 ? Math.floor(chap.lectures) : 8;

      if (linkedLectureNum && linkedLectureNum > 0) {
        const currentLast =
          Number.isFinite(chap.lastLectureNumber) && (chap.lastLectureNumber as number) > 0
            ? Math.floor(chap.lastLectureNumber as number)
            : 0;

        let newLast = currentLast;
        if (resolvedNextCompleted && linkedLectureNum > currentLast) {
          newLast = linkedLectureNum;
        } else if (!resolvedNextCompleted && linkedLectureNum === currentLast) {
          newLast = Math.max(0, currentLast - 1);
        }

        const mastery = Math.min(100, Math.max(0, Math.round((newLast / totalLectures) * 100)));
        chap.lastLectureNumber = newLast;
        chap.mastery = mastery;
        if (mastery >= 100) {
          chap.status = "green";
        } else if (newLast > 0) {
          chap.status = "yellow";
        } else {
          chap.status = "gray";
        }
      }

      subjectList[chapIndex] = chap;
      updatedSyllabus[linkedSubject as keyof SyllabusData] = subjectList;
    }
  }

  return {
    updatedTodos,
    updatedSyllabus,
    xpToGrant,
    isFirstCompletion,
  };
}

/**
 * When a lecture is toggled directly inside Syllabus.tsx or ChapterDetailModal.tsx,
 * this function toggles the lecture, updates chapter mastery, awards XP idempotently
 * using an awarded-lecture ledger, and marks matching tasks in `todos` as completed.
 */
export function processSyllabusLectureToggle(
  todos: Todo[],
  syllabus: SyllabusData,
  subject: string,
  chapterName: string,
  lectureNumber: number,
  xpAwardAmount: number = 50
): {
  updatedTodos: Todo[];
  updatedSyllabus: SyllabusData;
  xpToGrant: number;
} {
  const updatedSyllabus: SyllabusData = { ...syllabus };
  const subjectChapters = [...(updatedSyllabus[subject as keyof SyllabusData] || [])];
  const chapIndex = subjectChapters.findIndex(
    (c) => c.name.trim().toLowerCase() === chapterName.trim().toLowerCase()
  );

  if (chapIndex === -1) {
    return { updatedTodos: todos, updatedSyllabus: syllabus, xpToGrant: 0 };
  }

  if (lectureNumber === null || lectureNumber === undefined || !Number.isFinite(Number(lectureNumber))) {
    return { updatedTodos: todos, updatedSyllabus: syllabus, xpToGrant: 0 };
  }
  const safeLecNum = Math.floor(Number(lectureNumber));
  if (safeLecNum <= 0) {
    return { updatedTodos: todos, updatedSyllabus: syllabus, xpToGrant: 0 };
  }

  const chap = { ...subjectChapters[chapIndex] } as any;
  const totalLecs =
    Number.isFinite(chap.lectures) && chap.lectures > 0 ? Math.floor(chap.lectures) : 8;
  const currentLast =
    Number.isFinite(chap.lastLectureNumber) && (chap.lastLectureNumber as number) > 0
      ? Math.floor(chap.lastLectureNumber as number)
      : 0;
  const safeXpPerLec =
    Number.isFinite(xpAwardAmount) && xpAwardAmount >= 0 ? Math.round(xpAwardAmount) : 50;

  const newLast = Math.max(0, currentLast === safeLecNum ? safeLecNum - 1 : safeLecNum);
  const isAdvancing = newLast > currentLast;

  // Idempotent ledger: each lecture number can only award XP once
  const awardedSet = getAwardedLecturesSet(chap);
  // Seed already-completed range only when ledger was absent so existing users aren't double-paid
  if (!Array.isArray(chap.awardedLectureNumbers) && currentLast > 0) {
    for (let i = 1; i <= currentLast; i++) awardedSet.add(i);
  }
  let newlyAwardedCount = 0;
  if (isAdvancing) {
    for (let i = currentLast + 1; i <= newLast; i++) {
      if (!awardedSet.has(i)) {
        awardedSet.add(i);
        newlyAwardedCount += 1;
      }
    }
  }
  const xpToGrant = newlyAwardedCount * safeXpPerLec;
  const mastery = Math.min(100, Math.max(0, Math.round((newLast / totalLecs) * 100)));

  chap.lastLectureNumber = newLast;
  chap.mastery = mastery;
  chap.awardedLectureNumbers = Array.from(awardedSet).sort((a, b) => a - b);
  if (mastery >= 100) chap.status = "green";
  else if (newLast > 0) chap.status = "yellow";
  else chap.status = "gray";

  subjectChapters[chapIndex] = chap;
  updatedSyllabus[subject as keyof SyllabusData] = subjectChapters;

  const now = Date.now();
  const todayDate = getLocalDateString();
  const normalizedChapter = chap.name.trim().toLowerCase();

  const updatedTodos: Todo[] = todos.map((todo) => {
    const todoSubjectMatches = (todo.subject || "").trim().toLowerCase() === subject.trim().toLowerCase();
    const todoChapterMatches = (todo.chapter || "").trim().toLowerCase() === normalizedChapter;
    const hasValidTodoLec =
      todo.lectureNumber !== undefined &&
      todo.lectureNumber !== null &&
      Number.isFinite(Number(todo.lectureNumber)) &&
      Number(todo.lectureNumber) > 0;
    const isMatchingTodo =
      !todo.isDeleted &&
      todoSubjectMatches &&
      todoChapterMatches &&
      (hasValidTodoLec
        ? Number(todo.lectureNumber) <= Math.max(newLast, currentLast)
        : matchesExactLectureText(todo.text, safeLecNum));

    if (isMatchingTodo) {
      const markCompleted = hasValidTodoLec ? Number(todo.lectureNumber) <= newLast : isAdvancing;
      return {
        ...todo,
        completed: markCompleted,
        uncheckedAt: markCompleted ? undefined : now,
        completedAt: markCompleted ? (todo.completedAt || now) : undefined,
        completedDate: markCompleted ? (todo.completedDate || todayDate) : undefined,
        xpAwarded: todo.xpAwarded || markCompleted ? true : undefined,
        updatedAt: now,
      };
    }
    return todo;
  });

  return {
    updatedTodos,
    updatedSyllabus,
    xpToGrant,
  };
}
