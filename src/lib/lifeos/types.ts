import type {
  Todo,
  Habit,
  LifeMetric,
  MonthlyGoal,
  PracticeSession,
  PlayHistoryEntry,
  SyllabusData,
  BacklogPlan,
  StudentScheduleProfile,
  NotificationSettings,
} from '@/context/AppContext';
import type { TargetExamOption } from '@/lib/sync/reconciliation';

export type LifeOsArea = 'body' | 'mind' | 'work' | 'people';

export interface LifeOsItem {
  id: string;
  uid: string;
  title: string;
  date: string | null;
  time: number | null;
  dur: number | null;
  done: boolean;
  doneAt?: string | null;
  cal?: number;
  area?: LifeOsArea;
  note?: string;
}

export interface LifeOsHabit {
  id: string;
  name: string;
  area: LifeOsArea;
  days: number[];
  created: string;
  activeMonthKey: string;
  log: Record<string, 1>;
}

export interface LifeOsGoalStep {
  id: string;
  text: string;
  done: boolean;
  doneAt?: string | null;
}

export interface LifeOsGoal {
  id: string;
  title: string;
  why: string;
  month: number | null;
  habitId: string | null;
  done: boolean;
  created: string;
  steps: LifeOsGoalStep[];
  target: { n: number; unit: string; have: number } | null;
  marks: Record<string, 1>;
}

export interface LifeOsStreak {
  id: string;
  name: string;
  since: string;
  best: number;
  past: { from: string; to: string }[];
}

export interface LifeOsFocusSession {
  id: string;
  date: string;
  minutes: number;
  label: string;
  at: number;
}

export interface LifeOsBook {
  id: string;
  title: string;
  author: string;
  kind: 'book' | 'article' | 'course';
  pages: number;
  page: number;
  shelf: 'now' | 'want' | 'done';
  rating: number | null;
  look: number | null;
  started: string | null;
  finished: string | null;
  created: string;
  nowAt?: number;
  log: { id: string; date: string; n: number }[];
  notes: { id: string; text: string; date: string }[];
}

export interface LifeOsSleepRecord {
  min: number;
}

export interface LifeOsSyncPayload {
  version: 1;
  generatedAt: number;
  todayStr: string;
  profile: {
    name: string;
    sleepGoal: number;
    lengths: [number, number, number];
    weekStart: 0 | 1 | 6;
    rolloverMinutes?: number;
  };
  items: LifeOsItem[];
  habits: LifeOsHabit[];
  goals: LifeOsGoal[];
  streaks: LifeOsStreak[];
  focus: {
    sessions: LifeOsFocusSession[];
  };
  books: LifeOsBook[];
  sleep: Record<string, LifeOsSleepRecord>;
}

export interface LifeOsAreaScore {
  percent: number | null;
  done: number;
  total: number;
}

export interface LifeOsProgressSnapshot {
  date: string;
  updatedAt: number;
  overallPercent: number;
  areas: {
    body: LifeOsAreaScore;
    mind: LifeOsAreaScore;
    work: LifeOsAreaScore;
    people: LifeOsAreaScore;
  };
  tasksDone: number;
  tasksTotal: number;
  habitsDone: number;
  habitsTotal: number;
  focusMinutesToday: number;
  sleepMinutesToday: number | null;
  sleepGoalMinutes: number;
  waterLabel?: string;
  workoutLabel?: string;
  suppsLabel?: string;
  readingLabel?: string;
  journalDone?: boolean;
  peopleLabel?: string;
  personalEntriesCount: number;
}

export interface LifeOsAlignmentSummary {
  overallPercent: number;
  todayStr: string;
  areas: {
    body: LifeOsAreaScore;
    mind: LifeOsAreaScore;
    work: LifeOsAreaScore;
    people: LifeOsAreaScore;
  };
  tasksDone: number;
  tasksTotal: number;
  tasksRatio: number;
  habitsDone: number;
  habitsTotal: number;
  habitsRatio: number;
  focusMinutesToday: number;
  focusTargetMinutes: number;
  focusRatio: number;
  sleepHoursToday: number | null;
  sleepGoalHours: number;
  sleepRatio: number;
  streakDays: number;
  syncedRecordsTotal: number;
  goalsCount: number;
  backlogChaptersRemaining: number;
  daysToExam: number | null;
  examLabel: string;
  waterLabel?: string;
  workoutLabel?: string;
  suppsLabel?: string;
  readingLabel?: string;
  journalDone?: boolean;
  peopleLabel?: string;
  personalEntriesCount?: number;
  hasLiveLifeOsData?: boolean;
}

export interface LifeOsSourceState {
  playerName: string;
  todos: Todo[];
  loggedTasksToday: Todo[];
  pendingTasks: Todo[];
  history: PlayHistoryEntry[];
  habits: Habit[];
  monthlyGoals: MonthlyGoal[];
  lifeMetrics: LifeMetric[];
  practiceSessions: PracticeSession[];
  hoursStudiedToday: number;
  streakDays: number;
  lastStudyDate: string | null;
  syllabus: SyllabusData;
  ongoingChapters: Record<string, string>;
  backlogPlan: BacklogPlan | null;
  scheduleProfile?: StudentScheduleProfile | null;
  notificationSettings?: Partial<NotificationSettings> | null;
  class11EndDate?: string | null;
  targetExam?: TargetExamOption | null;
  dailyGoalHours?: number | null;
  appStartDate?: string | null;
}

export type LifeOsAction =
  | {
      kind: 'CREATE_TODO';
      clientItemId: string;
      title: string;
      dateScheduled: string | null;
      startTime?: string;
      durationMinutes?: number;
      completed: boolean;
      repeat?: string | null;
    }
  | { kind: 'TOGGLE_TODO'; todoId: string; completed: boolean }
  | {
      kind: 'RESCHEDULE_TODO';
      todoId: string;
      dateScheduled: string | null;
      startTime?: string;
      durationMinutes?: number;
    }
  | { kind: 'TOGGLE_HABIT_DAY'; habitId: string; date: string; completed: boolean }
  | { kind: 'TOGGLE_GOAL'; goalId: string; completed: boolean }
  | {
      kind: 'LOG_FOCUS_SESSION';
      sessionId: string;
      minutes: number;
      date?: string;
      label?: string;
    };

export type LifeOsAiRequestKind = 'parse_command' | 'mind_spark';

export interface LifeOsAiRequest {
  requestId: string;
  kind: LifeOsAiRequestKind;
  text: string;
  context?: {
    today?: string;
    track?: string;
    mode?: 'idea' | 'plan' | 'lesson' | 'ask';
  };
}

export type LifeOsMessageFromIframe =
  | { type: 'LIFEOS_READY'; namespace?: string }
  | { type: 'LIFEOS_SYNC_ACK'; syncCount?: number; namespace?: string }
  | { type: 'LIFEOS_PROGRESS_SNAPSHOT'; progress: LifeOsProgressSnapshot }
  | { type: 'LIFEOS_CLOSE' }
  | { type: 'LIFEOS_ACTION'; action: LifeOsAction }
  | ({ type: 'LIFEOS_AI_REQUEST' } & LifeOsAiRequest);

export type LifeOsMessageToIframe =
  | { type: 'LEVELUP_SYNC_SNAPSHOT'; payload: LifeOsSyncPayload }
  | { type: 'LEVELUP_NAVIGATE'; view: string }
  | { type: 'LEVELUP_ITEM_LINKED'; clientItemId: string; uid: string }
  | { type: 'LEVELUP_AI_STATUS'; enabled: boolean }
  | {
      type: 'LEVELUP_AI_RESPONSE';
      requestId: string;
      ok: boolean;
      reason?: string;
      data?: unknown;
      error?: string;
    };
