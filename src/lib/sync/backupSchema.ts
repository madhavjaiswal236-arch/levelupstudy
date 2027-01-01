/**
 * Runtime backup schema validation & sensitive storage key denylist (FORT-006, FORT-021).
 * Prevents OAuth/auth credential leakage into cloud/backups and rejects malformed or
 * prototype-polluting JSON payloads before they touch localStorage or React state.
 */

const EXACT_SENSITIVE_KEYS = new Set([
  'google_refresh_token',
  'google_access_token',
  'google_token_expires_at',
  'google_oauth_state',
  'google_oauth_code_verifier',
  'google_offline_redirect_uri',
  'google_offline_client_id',
  'google_calendar_offline_linked',
  'auth_redirect_in_progress',
  'refresh_token',
  'access_token',
  'id_token',
  'client_secret',
  'levelup_active_uid',
  'levelup_active_namespace',
  'levelup_legacy_owner_uid',
  'levelup_legacy_migrated_uid',
  'levelup_gemini_api_key',
  'levelup_ai_mentor_config_v1',
  'levelup_ai_chat_threads_v1',
  'levelup_ai_daily_briefing_v1',
  'levelup_ai_fab_pos_v1',
]);

const SENSITIVE_KEY_PREFIXES = [
  'firebase:authuser',
  'firebase:host',
  'firebase:previous_websocket_failure',
  'firebase:redirectuser',
  'google_oauth_',
  'google_refresh',
  'google_access',
  'levelup_gemini_',
  'levelup_ai_chat_',
  'levelup_ai_mentor_',
  'levelup_ai_daily_briefing_',
  'levelup_active_',
  'levelup_legacy_owner',
  'levelup_legacy_migrated',
  'levelup:entitlement:',
];

const FORBIDDEN_PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isSensitiveStorageKey(key: string): boolean {
  if (!key || typeof key !== 'string') return true;
  if (FORBIDDEN_PROTOTYPE_KEYS.has(key)) return true;
  const lower = key.toLowerCase();
  if (EXACT_SENSITIVE_KEYS.has(lower)) return true;
  for (const prefix of SENSITIVE_KEY_PREFIXES) {
    if (lower.startsWith(prefix)) return true;
  }
  if (
    lower.includes('refresh_token') ||
    lower.includes('access_token') ||
    lower.includes('oauth_token') ||
    lower.includes('auth_token') ||
    lower.includes('id_token') ||
    lower.includes('client_secret') ||
    lower.includes('api_key') ||
    lower.includes('apikey')
  ) {
    return true;
  }
  return false;
}

export function stripSensitiveStorageKeys(
  dump: Record<string, unknown> | null | undefined
): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!dump || typeof dump !== 'object' || Array.isArray(dump)) return clean;

  let count = 0;
  for (const [key, val] of Object.entries(dump)) {
    if (count >= 200) break;
    if (isSensitiveStorageKey(key)) continue;
    if (typeof val === 'string' && val.length <= 512 * 1024) {
      clean[key] = val;
      count++;
    }
  }
  return clean;
}

export function hasPrototypePollutionKey(value: unknown, depth = 0): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (depth > 25) return true;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (hasPrototypePollutionKey(value[i], depth + 1)) return true;
    }
    return false;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_PROTOTYPE_KEYS.has(key)) return true;
    if (hasPrototypePollutionKey(obj[key], depth + 1)) return true;
  }
  return false;
}

function clampFiniteNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeTodoEntry(raw: unknown): Record<string, any> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, any>;
  if (typeof item.id === 'number') {
    if (!Number.isFinite(item.id)) return null;
  } else if (typeof item.id === 'string') {
    if (!item.id.trim()) return null;
  } else {
    return null;
  }
  if (typeof item.text !== 'string') return null;

  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(item)) {
    if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
    clean[k] = v;
  }
  for (const field of ['uncheckedAt', 'deletedAt', 'updatedAt', 'completedAt']) {
    if (!Number.isFinite(clean[field]) || clean[field] <= 0) delete clean[field];
  }
  clean.isDeleted = item.isDeleted === true;
  clean.text = item.text.slice(0, 500);
  clean.completed = Boolean(item.completed);
  clean.xpReward = clampFiniteNumber(item.xpReward, 0, 10000, 60);
  if (item.durationMinutes !== undefined) {
    clean.durationMinutes = Math.round(clampFiniteNumber(item.durationMinutes, 1, 1440, 60));
  }
  return clean;
}

export type BackupValidationResult =
  | { valid: true; data: Record<string, any> }
  | { valid: false; error: string };

/**
 * Strictly validates and sanitizes a JSON backup payload prior to restoring local state (FORT-021).
 */
export function validateAndSanitizeBackupPayload(raw: unknown): BackupValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Backup file must contain a valid JSON object.' };
  }

  if (hasPrototypePollutionKey(raw)) {
    return { valid: false, error: 'Backup rejected: unsafe object keys detected.' };
  }

  const input = raw as Record<string, any>;

  const hasRecognizedField =
    typeof input.xp === 'number' ||
    typeof input.level === 'number' ||
    Array.isArray(input.todos) ||
    Array.isArray(input.history) ||
    (input.syllabus && typeof input.syllabus === 'object') ||
    (input.backlogPlan && typeof input.backlogPlan === 'object') ||
    typeof input.playerName === 'string';

  if (!hasRecognizedField) {
    return {
      valid: false,
      error: 'Backup rejected: missing recognized LevelUp Study fields (xp, todos, history, syllabus, or backlogPlan).',
    };
  }

  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_PROTOTYPE_KEYS.has(key) || isSensitiveStorageKey(key)) continue;
    sanitized[key] = value;
  }

  // Clamp and verify core numeric stats against NaN / Infinity / absurd overflow
  if (sanitized.xp !== undefined) {
    sanitized.xp = Math.round(clampFiniteNumber(sanitized.xp, 0, 100_000_000, 0));
  }
  if (sanitized.level !== undefined) {
    sanitized.level = Math.round(clampFiniteNumber(sanitized.level, 1, 100, 1));
  }
  if (sanitized.streakDays !== undefined) {
    sanitized.streakDays = Math.round(clampFiniteNumber(sanitized.streakDays, 0, 36_500, 0));
  }
  if (sanitized.questionsSolved !== undefined) {
    sanitized.questionsSolved = Math.round(clampFiniteNumber(sanitized.questionsSolved, 0, 10_000_000, 0));
  }
  if (sanitized.coins !== undefined) {
    sanitized.coins = Math.round(clampFiniteNumber(sanitized.coins, 0, 100_000_000, 0));
  }
  if (sanitized.totalXpGoal !== undefined) {
    sanitized.totalXpGoal = Math.round(clampFiniteNumber(sanitized.totalXpGoal, 1000, 100_000_000, 800000));
  }
  if (sanitized.dailyTarget !== undefined) {
    sanitized.dailyTarget = Math.round(clampFiniteNumber(sanitized.dailyTarget, 1, 5000, 100));
  }
  if (sanitized.xpGainedToday !== undefined) {
    sanitized.xpGainedToday = Math.round(clampFiniteNumber(sanitized.xpGainedToday, 0, 1_000_000, 0));
  }
  if (sanitized.hoursStudiedToday !== undefined) {
    sanitized.hoursStudiedToday = clampFiniteNumber(sanitized.hoursStudiedToday, 0, 24, 0);
  }
  if (sanitized.spentXpToday !== undefined) {
    sanitized.spentXpToday = Math.round(clampFiniteNumber(sanitized.spentXpToday, 0, 1_000_000, 0));
  }
  if (sanitized.totalSpentXp !== undefined) {
    sanitized.totalSpentXp = Math.round(clampFiniteNumber(sanitized.totalSpentXp, 0, 100_000_000, 0));
  }
  if (sanitized.focusBadges !== undefined) {
    sanitized.focusBadges = Math.round(clampFiniteNumber(sanitized.focusBadges, 0, 1_000_000, 0));
  }

  if (sanitized.playerName !== undefined) {
    sanitized.playerName =
      typeof sanitized.playerName === 'string' && sanitized.playerName.trim()
        ? sanitized.playerName.trim().slice(0, 120)
        : 'Player 1';
  }

  const ALLOWED_CLASSES = new Set(['10th', '11th', '12th', 'Dropper']);
  if (sanitized.studentClass !== undefined) {
    const normalizedClass =
      sanitized.studentClass === 'dropper' ? 'Dropper' : sanitized.studentClass;
    sanitized.studentClass =
      typeof normalizedClass === 'string' && ALLOWED_CLASSES.has(normalizedClass)
        ? normalizedClass
        : null;
  }

  const ALLOWED_EXAMS = new Set(['JEE', 'NEET']);
  if (sanitized.targetExam !== undefined) {
    sanitized.targetExam =
      typeof sanitized.targetExam === 'string' && ALLOWED_EXAMS.has(sanitized.targetExam)
        ? sanitized.targetExam
        : null;
  }

  if (sanitized.dailyGoalHours !== undefined) {
    if (sanitized.dailyGoalHours === null) {
      sanitized.dailyGoalHours = null;
    } else {
      const n = Number(sanitized.dailyGoalHours);
      sanitized.dailyGoalHours = Number.isFinite(n) ? Math.min(16, Math.max(1, n)) : null;
    }
  }

  if (sanitized.goalMode !== undefined) {
    sanitized.goalMode = sanitized.goalMode === 'custom' ? 'custom' : 'preset';
  }

  if (sanitized.onboardingCompleted !== undefined) {
    sanitized.onboardingCompleted = Boolean(sanitized.onboardingCompleted);
  }

  if (sanitized.onboardingCompletedAt !== undefined) {
    const ts = Number(sanitized.onboardingCompletedAt);
    sanitized.onboardingCompletedAt = Number.isFinite(ts) && ts > 0 ? Math.round(ts) : null;
  }

  if (sanitized.hasSeenRules !== undefined) {
    sanitized.hasSeenRules = Boolean(sanitized.hasSeenRules);
  }

  if (sanitized.todos !== undefined) {
    if (!Array.isArray(sanitized.todos)) {
      return { valid: false, error: 'Backup rejected: todos field must be an array.' };
    }
    if (sanitized.todos.length > 5000) {
      return { valid: false, error: 'Backup rejected: todos exceeds maximum allowed limit (5,000).' };
    }
    sanitized.todos = sanitized.todos
      .map(sanitizeTodoEntry)
      .filter((t: Record<string, any> | null): t is Record<string, any> => t !== null);
  }

  if (sanitized.pendingTasks !== undefined) {
    if (!Array.isArray(sanitized.pendingTasks) || sanitized.pendingTasks.length > 5000) {
      return { valid: false, error: 'Backup rejected: invalid pendingTasks array.' };
    }
    sanitized.pendingTasks = sanitized.pendingTasks
      .map(sanitizeTodoEntry)
      .filter((t: Record<string, any> | null): t is Record<string, any> => t !== null);
  }

  if (sanitized.loggedTasksToday !== undefined) {
    if (!Array.isArray(sanitized.loggedTasksToday) || sanitized.loggedTasksToday.length > 1000) {
      return { valid: false, error: 'Backup rejected: invalid loggedTasksToday array.' };
    }
    sanitized.loggedTasksToday = sanitized.loggedTasksToday
      .filter((entry: unknown) => entry !== null && entry !== undefined && !Array.isArray(entry))
      .map((entry: unknown) => {
        if (typeof entry === 'string' || typeof entry === 'number') {
          return typeof entry === 'string' ? entry.slice(0, 200) : entry;
        }
        if (typeof entry === 'object') {
          const obj = entry as Record<string, any>;
          const cleanEntry: Record<string, any> = {};
          for (const [k, v] of Object.entries(obj)) {
            if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
            cleanEntry[k] = v;
          }
          if (typeof cleanEntry.text === 'string') {
            cleanEntry.text = cleanEntry.text.slice(0, 500);
          }
          return cleanEntry;
        }
        return null;
      })
      .filter((entry: unknown) => entry !== null);
  }

  if (sanitized.unlockedItems !== undefined) {
    if (!Array.isArray(sanitized.unlockedItems) || sanitized.unlockedItems.length > 500) {
      return { valid: false, error: 'Backup rejected: invalid unlockedItems array.' };
    }
    sanitized.unlockedItems = sanitized.unlockedItems
      .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
      .map((id: string) => id.slice(0, 200));
  }

  if (sanitized.history !== undefined) {
    if (!Array.isArray(sanitized.history) || sanitized.history.length > 3650) {
      return { valid: false, error: 'Backup rejected: invalid history array.' };
    }
    sanitized.history = sanitized.history
      .filter((h: unknown): h is Record<string, any> => {
        if (!h || typeof h !== 'object' || Array.isArray(h)) return false;
        const d = (h as any).date;
        if (typeof d === 'string' && d.trim().length > 0) return true;
        if (typeof d === 'number' && Number.isFinite(d) && d > 0) return true;
        return false;
      })
      .map((h: Record<string, any>) => {
        const cleanDay: Record<string, any> = {};
        for (const [k, v] of Object.entries(h)) {
          if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
          cleanDay[k] = v;
        }
        if (typeof h.date === 'number') {
          const parsedDate = new Date(h.date);
          cleanDay.date = !isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : '';
        } else {
          cleanDay.date = String(h.date).slice(0, 64);
        }
        if (h.hoursStudied !== undefined) {
          cleanDay.hoursStudied = clampFiniteNumber(h.hoursStudied, 0, 24, 0);
        }
        if (h.xpEarned !== undefined) {
          cleanDay.xpEarned = Math.round(clampFiniteNumber(h.xpEarned, 0, 1_000_000, 0));
        }
        if (h.sleepTime !== undefined) {
          cleanDay.sleepTime = clampFiniteNumber(h.sleepTime, 0, 24, 7);
        }
        if (h.screenTime !== undefined) {
          cleanDay.screenTime = clampFiniteNumber(h.screenTime, 0, 24, 2);
        }
        if (h.questionsSolved !== undefined) {
          cleanDay.questionsSolved = Math.round(clampFiniteNumber(h.questionsSolved, 0, 100_000, 0));
        }
        if (h.completedTasks !== undefined) {
          cleanDay.completedTasks = Array.isArray(h.completedTasks)
            ? h.completedTasks
                .slice(0, 500)
                .map((entry: unknown) => {
                  if (typeof entry === 'string') return entry.slice(0, 200);
                  return sanitizeTodoEntry(entry);
                })
                .filter((entry: unknown) => entry !== null)
            : [];
        }
        if (h.plannedTasks !== undefined) {
          cleanDay.plannedTasks = Array.isArray(h.plannedTasks)
            ? h.plannedTasks
                .slice(0, 500)
                .map((entry: unknown) => {
                  if (typeof entry === 'string') return entry.slice(0, 200);
                  return sanitizeTodoEntry(entry);
                })
                .filter((entry: unknown) => entry !== null)
            : [];
        }
        return cleanDay;
      });
  }

  if (sanitized.practiceSessions !== undefined) {
    if (!Array.isArray(sanitized.practiceSessions) || sanitized.practiceSessions.length > 10000) {
      return { valid: false, error: 'Backup rejected: invalid practiceSessions array.' };
    }
    sanitized.practiceSessions = sanitized.practiceSessions
      .filter((s: unknown): s is Record<string, any> => Boolean(s && typeof s === 'object' && !Array.isArray(s)))
      .map((s: Record<string, any>, idx: number) => {
        const cleanSession: Record<string, any> = {};
        for (const [k, v] of Object.entries(s)) {
          if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
          cleanSession[k] = v;
        }
        cleanSession.id =
          typeof s.id === 'string' && s.id.trim()
            ? s.id.slice(0, 120)
            : typeof s.id === 'number' && Number.isFinite(s.id)
              ? String(s.id)
              : `session_${idx}`;
        cleanSession.date = typeof s.date === 'string' ? s.date.slice(0, 64) : '';
        cleanSession.subject = typeof s.subject === 'string' ? s.subject.slice(0, 80) : '';
        cleanSession.chapter = typeof s.chapter === 'string' ? s.chapter.slice(0, 200) : '';
        cleanSession.attempted = Math.round(clampFiniteNumber(s.attempted, 0, 10000, 0));
        cleanSession.correct = Math.round(
          clampFiniteNumber(s.correct, 0, cleanSession.attempted, 0),
        );
        cleanSession.timeSpent = Math.round(clampFiniteNumber(s.timeSpent, 0, 1440, 0));
        cleanSession.mistakes = Array.isArray(s.mistakes)
          ? s.mistakes
              .filter((m: unknown): m is string => typeof m === 'string')
              .slice(0, 100)
              .map((m: string) => m.slice(0, 300))
          : [];
        if (s.errorCounts && typeof s.errorCounts === 'object' && !Array.isArray(s.errorCounts)) {
          const cleanErrors: Record<string, number> = {};
          for (const [ek, ev] of Object.entries(s.errorCounts)) {
            if (FORBIDDEN_PROTOTYPE_KEYS.has(ek) || isSensitiveStorageKey(ek)) continue;
            if (typeof ev === 'number' && Number.isFinite(ev) && ev >= 0) {
              cleanErrors[ek.slice(0, 64)] = Math.round(clampFiniteNumber(ev, 0, 10000, 0));
            }
          }
          cleanSession.errorCounts = cleanErrors;
        } else {
          delete cleanSession.errorCounts;
        }
        return cleanSession;
      });
  }

  if (sanitized.habits !== undefined) {
    if (!Array.isArray(sanitized.habits) || sanitized.habits.length > 200) {
      return { valid: false, error: 'Backup rejected: invalid habits array.' };
    }
    sanitized.habits = sanitized.habits
      .filter(
        (h: unknown): h is Record<string, any> =>
          Boolean(h && typeof h === 'object' && !Array.isArray(h) && typeof (h as any).name === 'string'),
      )
      .map((h: Record<string, any>, idx: number) => {
        const cleanHabit: Record<string, any> = {};
        for (const [k, v] of Object.entries(h)) {
          if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
          cleanHabit[k] = v;
        }
        cleanHabit.id =
          typeof h.id === 'string' && h.id.trim()
            ? h.id.slice(0, 120)
            : typeof h.id === 'number' && Number.isFinite(h.id)
              ? String(h.id)
              : `habit_${idx}`;
        cleanHabit.name = String(h.name).slice(0, 200);
        cleanHabit.completedDays = Array.isArray(h.completedDays)
          ? Array.from(
              new Set(
                h.completedDays.filter(
                  (d: unknown): d is number =>
                    typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 31,
                ),
              ),
            ).slice(0, 31)
          : [];
        if (h.monthKey !== undefined) {
          cleanHabit.monthKey = typeof h.monthKey === 'string' ? h.monthKey.slice(0, 32) : undefined;
        }
        return cleanHabit;
      });
  }

  if (sanitized.monthlyGoals !== undefined) {
    if (!Array.isArray(sanitized.monthlyGoals) || sanitized.monthlyGoals.length > 200) {
      return { valid: false, error: 'Backup rejected: invalid monthlyGoals array.' };
    }
    sanitized.monthlyGoals = sanitized.monthlyGoals
      .filter((g: unknown): g is Record<string, any> => Boolean(g && typeof g === 'object' && !Array.isArray(g)))
      .map((g: Record<string, any>, idx: number) => {
        const cleanGoal: Record<string, any> = {};
        for (const [k, v] of Object.entries(g)) {
          if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
          cleanGoal[k] = v;
        }
        cleanGoal.id =
          typeof g.id === 'string' && g.id.trim()
            ? g.id.slice(0, 120)
            : typeof g.id === 'number' && Number.isFinite(g.id)
              ? String(g.id)
              : `goal_${idx}`;
        cleanGoal.text = typeof g.text === 'string' ? g.text.slice(0, 300) : '';
        cleanGoal.completed = Boolean(g.completed);
        return cleanGoal;
      });
  }

  if (sanitized.lifeMetrics !== undefined) {
    if (!Array.isArray(sanitized.lifeMetrics) || sanitized.lifeMetrics.length > 3650) {
      return { valid: false, error: 'Backup rejected: invalid lifeMetrics array.' };
    }
    sanitized.lifeMetrics = sanitized.lifeMetrics
      .filter((m: unknown): m is Record<string, any> => Boolean(m && typeof m === 'object' && !Array.isArray(m)))
      .map((m: Record<string, any>) => {
        const cleanMetric: Record<string, any> = {};
        for (const [k, v] of Object.entries(m)) {
          if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
          cleanMetric[k] = v;
        }
        if (m.date !== undefined) {
          cleanMetric.date = typeof m.date === 'string' ? m.date.slice(0, 64) : '';
        }
        if (m.day !== undefined) {
          cleanMetric.day = Math.round(clampFiniteNumber(m.day, 1, 31, 1));
        }
        if (m.sleep !== undefined) {
          cleanMetric.sleep = clampFiniteNumber(m.sleep, 0, 24, 7);
        }
        if (m.screenTime !== undefined) {
          cleanMetric.screenTime = clampFiniteNumber(m.screenTime, 0, 24, 2);
        }
        return cleanMetric;
      });
  }

  if (sanitized.syllabus !== undefined) {
    if (!sanitized.syllabus || typeof sanitized.syllabus !== 'object' || Array.isArray(sanitized.syllabus)) {
      return { valid: false, error: 'Backup rejected: syllabus must be a valid subject map object.' };
    }
    const cleanSyllabus: Record<string, any[]> = {};
    for (const [subj, chapters] of Object.entries(sanitized.syllabus)) {
      if (FORBIDDEN_PROTOTYPE_KEYS.has(subj) || !Array.isArray(chapters)) {
        return { valid: false, error: `Backup rejected: syllabus subject "${subj}" must be an array of chapters.` };
      }
      if (chapters.length > 300) {
        return { valid: false, error: `Backup rejected: syllabus subject "${subj}" exceeds 300 chapters.` };
      }
      cleanSyllabus[subj] = chapters
        .filter((ch: unknown): ch is Record<string, any> => Boolean(ch && typeof ch === 'object' && !Array.isArray(ch) && typeof (ch as any).name === 'string'))
        .map((ch: Record<string, any>) => {
          const cleanChap: Record<string, any> = {};
          for (const [k, v] of Object.entries(ch)) {
            if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
            cleanChap[k] = v;
          }
          cleanChap.name = String(ch.name).slice(0, 200);
          if (ch.accuracy !== undefined) cleanChap.accuracy = Math.round(clampFiniteNumber(ch.accuracy, 0, 100, 0));
          if (ch.pyq !== undefined) cleanChap.pyq = Math.round(clampFiniteNumber(ch.pyq, 0, 100_000, 0));
          if (ch.mastery !== undefined) cleanChap.mastery = Math.round(clampFiniteNumber(ch.mastery, 0, 100, 0));
          if (ch.lectures !== undefined) cleanChap.lectures = Math.round(clampFiniteNumber(ch.lectures, 0, 1000, 0));
          if (ch.backlog !== undefined) cleanChap.backlog = Math.round(clampFiniteNumber(ch.backlog, 0, 1000, 0));
          if (ch.lastLectureNumber !== undefined) {
            cleanChap.lastLectureNumber = Math.round(clampFiniteNumber(ch.lastLectureNumber, 0, 1000, 0));
          }
          if (Array.isArray(ch.awardedLectureNumbers)) {
            cleanChap.awardedLectureNumbers = Array.from(
              new Set(
                ch.awardedLectureNumbers.filter(
                  (n: unknown): n is number =>
                    typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 1000
                )
              )
            ).slice(0, 1000);
          } else if (ch.awardedLectureNumbers !== undefined) {
            delete cleanChap.awardedLectureNumbers;
          }
          return cleanChap;
        });
    }
    sanitized.syllabus = cleanSyllabus;
  }

  if (sanitized.backlogPlan !== undefined && sanitized.backlogPlan !== null) {
    if (
      typeof sanitized.backlogPlan !== 'object' ||
      Array.isArray(sanitized.backlogPlan) ||
      !sanitized.backlogPlan.settings ||
      typeof sanitized.backlogPlan.settings !== 'object' ||
      Array.isArray(sanitized.backlogPlan.settings) ||
      !Array.isArray(sanitized.backlogPlan.subjects)
    ) {
      return { valid: false, error: 'Backup rejected: invalid backlogPlan structure.' };
    }
    if (sanitized.backlogPlan.subjects.length > 50) {
      return { valid: false, error: 'Backup rejected: backlogPlan.subjects exceeds limit.' };
    }

    const cleanSubjects: Record<string, any>[] = [];
    for (const sub of sanitized.backlogPlan.subjects) {
      if (!sub || typeof sub !== 'object' || Array.isArray(sub) || !Array.isArray(sub.chapters)) {
        return { valid: false, error: 'Backup rejected: each backlogPlan subject must contain a chapters array.' };
      }
      if (sub.chapters.length > 400) {
        return { valid: false, error: 'Backup rejected: backlogPlan subject exceeds chapter limit.' };
      }
      const cleanSub: Record<string, any> = {};
      for (const [k, v] of Object.entries(sub)) {
        if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
        cleanSub[k] = v;
      }
      cleanSub.chapters = sub.chapters
        .filter((ch: unknown): ch is Record<string, any> => Boolean(ch && typeof ch === 'object' && !Array.isArray(ch)))
        .map((ch: Record<string, any>) => {
          const cleanCh: Record<string, any> = {};
          for (const [k, v] of Object.entries(ch)) {
            if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
            cleanCh[k] = v;
          }
          if (typeof cleanCh.name === 'string') cleanCh.name = cleanCh.name.slice(0, 200);
          if (cleanCh.lecturesRemaining !== undefined) {
            cleanCh.lecturesRemaining = Math.round(clampFiniteNumber(cleanCh.lecturesRemaining, 0, 1000, 0));
          }
          if (cleanCh.lectureDurationMinutes !== undefined) {
            cleanCh.lectureDurationMinutes = Math.round(clampFiniteNumber(cleanCh.lectureDurationMinutes, 1, 1440, 60));
          }
          if (cleanCh.totalLectures !== undefined) {
            cleanCh.totalLectures = Math.round(clampFiniteNumber(cleanCh.totalLectures, 0, 1000, 0));
          }
          if (cleanCh.completedLectures !== undefined) {
            cleanCh.completedLectures = Math.round(clampFiniteNumber(cleanCh.completedLectures, 0, 1000, 0));
          }
          return cleanCh;
        });
      cleanSubjects.push(cleanSub);
    }

    const cleanPlan: Record<string, any> = {};
    for (const [k, v] of Object.entries(sanitized.backlogPlan)) {
      if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
      cleanPlan[k] = v;
    }
    const cleanSettings: Record<string, any> = {};
    for (const [sk, sv] of Object.entries(sanitized.backlogPlan.settings)) {
      if (FORBIDDEN_PROTOTYPE_KEYS.has(sk) || isSensitiveStorageKey(sk)) continue;
      cleanSettings[sk] = sv;
    }
    if (cleanSettings.targetDailyMinutes !== undefined) {
      cleanSettings.targetDailyMinutes = Math.round(
        clampFiniteNumber(cleanSettings.targetDailyMinutes, 15, 1440, 240),
      );
    }
    cleanPlan.settings = cleanSettings;
    cleanPlan.subjects = cleanSubjects;
    if (cleanPlan.metrics !== undefined && (!cleanPlan.metrics || typeof cleanPlan.metrics !== 'object' || Array.isArray(cleanPlan.metrics))) {
      delete cleanPlan.metrics;
    }

    if (cleanPlan.roadmap !== undefined) {
      if (!Array.isArray(cleanPlan.roadmap)) {
        return { valid: false, error: 'Backup rejected: backlogPlan.roadmap must be an array.' };
      }
      if (cleanPlan.roadmap.length > 1000) {
        return { valid: false, error: 'Backup rejected: backlogPlan.roadmap exceeds maximum days limit.' };
      }
      const cleanRoadmap: Record<string, any>[] = [];
      for (const day of cleanPlan.roadmap) {
        if (!day || typeof day !== 'object' || Array.isArray(day)) {
          return { valid: false, error: 'Backup rejected: backlogPlan.roadmap contains an invalid day entry.' };
        }
        const cleanDayObj: Record<string, any> = {};
        for (const [k, v] of Object.entries(day)) {
          if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
          cleanDayObj[k] = v;
        }
        if (cleanDayObj.tasks === undefined) {
          cleanDayObj.tasks = [];
        } else {
          if (!Array.isArray(cleanDayObj.tasks)) {
            return { valid: false, error: 'Backup rejected: backlogPlan.roadmap day tasks must be an array.' };
          }
          cleanDayObj.tasks = cleanDayObj.tasks
            .filter((t: unknown): t is Record<string, any> => Boolean(t && typeof t === 'object' && !Array.isArray(t)))
            .slice(0, 200)
            .map((t: Record<string, any>) => {
              const cleanTask: Record<string, any> = {};
              for (const [k, v] of Object.entries(t)) {
                if (FORBIDDEN_PROTOTYPE_KEYS.has(k) || isSensitiveStorageKey(k)) continue;
                cleanTask[k] = v;
              }
              if (typeof cleanTask.title === 'string') cleanTask.title = cleanTask.title.slice(0, 300);
              return cleanTask;
            });
        }
        cleanRoadmap.push(cleanDayObj);
      }
      cleanPlan.roadmap = cleanRoadmap;
    }

    sanitized.backlogPlan = cleanPlan;
  }

  if (sanitized.localStorageDump !== undefined) {
    // Only the old UI theme is a supported legacy preference. Never replay arbitrary keys.
    const theme = sanitized.localStorageDump?.theme;
    sanitized.localStorageDump = theme === 'dark' || theme === 'light' ? { theme } : {};
  }

  return { valid: true, data: sanitized };
}
