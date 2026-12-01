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

  const safeDefaultXp = Number.isFinite(xpAwardedDefault) && xpAwardedDefault > 0 ? xpAwardedDefault : 50;

  const updatedTodos: Todo[] = todos.map((todo) => {
    if (String(todo.id) !== String(toggledId)) return todo;

    const nextCompleted = targetCompleted !== undefined ? targetCompleted : !todo.completed;
    const wasAlreadyCompleted = Boolean(todo.completed);
    resolvedNextCompleted = nextCompleted;

    linkedSubject = todo.subject;
    linkedChapter = todo.chapter;
    if (todo.lectureNumber !== undefined && todo.lectureNumber !== null) {
      const parsedLec =
        typeof todo.lectureNumber === "number"
          ? todo.lectureNumber
          : parseInt(String(todo.lectureNumber), 10);
      if (Number.isFinite(parsedLec) && parsedLec > 0) {
        linkedLectureNum = Math.floor(parsedLec);
      }
    }

    // Strict XP Idempotency: only award XP once per task lifetime (xpAwarded persists even if unchecked)
    const alreadyAwarded = Boolean(todo.xpAwarded || todo.completedAt);
    if (nextCompleted && !wasAlreadyCompleted && !alreadyAwarded) {
      const reward = Number.isFinite(todo.xpReward) && todo.xpReward > 0 ? todo.xpReward : safeDefaultXp;
      xpToGrant = Math.round(reward);
      isFirstCompletion = true;
    }

    return {
      ...todo,
      completed: nextCompleted,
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
    updatedSyllabus[linkedSubject as keyof SyllabusData]
  ) {
    const subjectList = [...updatedSyllabus[linkedSubject as keyof SyllabusData]];
    const chapIndex = subjectList.findIndex((c) => c.name.toLowerCase() === linkedChapter!.toLowerCase());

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
 * this function toggles the lecture, updates chapter mastery, awards XP idempotently,
 * and marks any matching task in `todos` as completed.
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
  const chapIndex = subjectChapters.findIndex((c) => c.name === chapterName);

  if (chapIndex === -1) {
    return { updatedTodos: todos, updatedSyllabus: syllabus, xpToGrant: 0 };
  }

  const chap = { ...subjectChapters[chapIndex] };
  const totalLecs =
    Number.isFinite(chap.lectures) && chap.lectures > 0 ? Math.floor(chap.lectures) : 8;
  const currentLast =
    Number.isFinite(chap.lastLectureNumber) && (chap.lastLectureNumber as number) > 0
      ? Math.floor(chap.lastLectureNumber as number)
      : 0;
  const safeLecNum = Math.max(1, Math.floor(Number.isFinite(lectureNumber) ? lectureNumber : 1));
  const safeXpPerLec = Number.isFinite(xpAwardAmount) && xpAwardAmount > 0 ? xpAwardAmount : 50;

  const newLast = Math.max(0, currentLast === safeLecNum ? safeLecNum - 1 : safeLecNum);
  const isAdvancing = newLast > currentLast;
  const xpToGrant = isAdvancing ? (newLast - currentLast) * safeXpPerLec : 0;
  const mastery = Math.min(100, Math.max(0, Math.round((newLast / totalLecs) * 100)));

  chap.lastLectureNumber = newLast;
  chap.mastery = mastery;
  if (mastery >= 100) chap.status = "green";
  else if (newLast > 0) chap.status = "yellow";
  else chap.status = "red";

  subjectChapters[chapIndex] = chap;
  updatedSyllabus[subject as keyof SyllabusData] = subjectChapters;

  const now = Date.now();
  const todayDate = getLocalDateString();

  const updatedTodos: Todo[] = todos.map((todo) => {
    const isMatchingTodo =
      !todo.isDeleted &&
      todo.subject === subject &&
      todo.chapter === chapterName &&
      (todo.lectureNumber !== undefined
        ? Number(todo.lectureNumber) <= Math.max(newLast, currentLast)
        : todo.text.includes(`Lecture ${safeLecNum}`) || todo.text.includes(`Lec ${safeLecNum}`));

    if (isMatchingTodo) {
      const markCompleted =
        todo.lectureNumber !== undefined ? Number(todo.lectureNumber) <= newLast : isAdvancing;
      return {
        ...todo,
        completed: markCompleted,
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
