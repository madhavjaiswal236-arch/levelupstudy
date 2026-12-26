import { profileSessionKey } from "./utils";
type EventOwner = { id: string | number; backlogPlanId?: string };
export function isOwnedCalendarEvent(event: any, owner?: EventOwner) {
  const meta = event?.extendedProperties?.private;
  return Boolean(owner && owner.id != null && event?.id && event.status !== "cancelled" &&
    event.eventType !== "birthday" && isLevelUpManagedEvent(event) &&
    meta?.levelupTaskId === String(owner.id) && (meta.levelupPlanId || "") === (owner.backlogPlanId || ""));
}

async function verifyEvent(calendarId: string, eventId: string, owner?: EventOwner) {
  if (!owner || !eventId || eventId.startsWith("local-")) return false;
  const res = await fetchGoogleApi(buildStudyCalendarEventsUrl(calendarId, "/" + encodeURIComponent(eventId)), "GET");
  if (!res.ok) return false;
  const event = await res.json();
  return event.id === eventId && isOwnedCalendarEvent(event, owner);
}
import { getAccessToken, refreshGoogleToken, invalidateOAuthToken } from './firebase';
import { getActiveStudyBlock, calculateNextAvailableStudySlot, formatLocalISO } from './studyBlock';

export const LEVELUP_CALENDAR_SUMMARY = 'LevelUp Study';
export const LEVELUP_CALENDAR_DESCRIPTION =
  'Dedicated study schedule managed by LevelUp Study. Your primary personal calendar is never modified or cleared.';

// Per-session cache for the dedicated secondary "LevelUp Study" Google Calendar ID (FORT-004)
let cachedStudyCalendarId: string | null = null;
let cachedStudyCalendarTokenPrefix: string | null = null;
let studyCalendarDiscoveryPromise: Promise<string> | null = null;

export function resetStudyCalendarCache(): void {
  cachedStudyCalendarId = null;
  cachedStudyCalendarTokenPrefix = null;
  studyCalendarDiscoveryPromise = null;
}

export function setStudyCalendarIdForTesting(calendarId: string | null): void {
  cachedStudyCalendarId = calendarId;
  cachedStudyCalendarTokenPrefix = null;
  studyCalendarDiscoveryPromise = null;
}

export function isLevelUpManagedEvent(ev: any): boolean {
  return ev?.extendedProperties?.private?.levelupManaged === 'true';
}

/**
 * Retrieves a valid Google Access Token, attempting background offline refresh
 * if the in-memory token has expired.
 */
async function getValidToken(): Promise<string | null> {
  let token = await getAccessToken();
  if (!token) {
    token = await refreshGoogleToken();
  }
  return token;
}

// Serialized pacing gate for Google Calendar write operations (POST/PATCH/DELETE)
// Prevents burst 403 rateLimitExceeded / 429 failures when syncing 5..100+ tasks.
let lastWriteDispatchAt = 0;
let writeGatePromise: Promise<void> = Promise.resolve();
const MIN_WRITE_GAP_MS = 180;

function acquireWriteSlot(): Promise<void> {
  const next = writeGatePromise.then(async () => {
    const now = Date.now();
    const waitMs = Math.max(0, lastWriteDispatchAt + MIN_WRITE_GAP_MS - now);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastWriteDispatchAt = Date.now();
  });
  writeGatePromise = next.catch(() => {});
  return next;
}

async function isRateLimitOrTransientResponse(res: Response): Promise<boolean> {
  if ([429, 500, 502, 503, 504].includes(res.status)) return true;
  if (res.status === 403) {
    try {
      const bodyText = await res.clone().text();
      if (!bodyText) return true;
      return /rateLimitExceeded|userRateLimitExceeded|quotaExceeded|too many requests|limit exceeded/i.test(bodyText);
    } catch {
      return false;
    }
  }
  return false;
}

function getRetryDelayMs(res: Response | null, attempt: number, initialDelayMs: number): number {
  if (res) {
    const retryAfter = res.headers?.get?.('Retry-After');
    if (retryAfter) {
      const parsedSec = Number(retryAfter);
      if (Number.isFinite(parsedSec) && parsedSec > 0) {
        return Math.min(35000, parsedSec * 1000) + Math.floor(Math.random() * 300);
      }
    }
  }
  // Keep attempt 0..1 snappy (800ms, 1600ms) for transient hiccups/tests,
  // then scale attempts 2..4 (4s -> 12s -> 24s) to outlast 60s rolling quota buckets.
  const baseMs =
    attempt <= 1
      ? initialDelayMs * Math.pow(2, attempt)
      : attempt === 2
        ? 4000
        : attempt === 3
          ? 12000
          : 24000;
  const exponential = Math.min(28000, baseMs);
  const jitter = Math.floor(Math.random() * 350);
  return exponential + jitter;
}

/**
 * Fetch wrapper for Google APIs with write-burst pacing, full Exponential Backoff + Jitter,
 * Retry-After support, HTTP 403 userRateLimitExceeded handling, and 401 token refreshes.
 */
async function fetchGoogleApi(
  url: string,
  method: string = 'GET',
  body?: any,
  maxRetries: number = 5,
  initialDelayMs: number = 800
): Promise<Response> {
  let token = await getValidToken();
  if (!token) throw new Error('No Google Access Token found.');

  let hasRefreshedToken = false;
  const isWriteMethod = method.toUpperCase() !== 'GET';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (isWriteMethod) {
      await acquireWriteSlot();
    }

    const fetchOptions: RequestInit = {
      method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    };

    if (body) {
      fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    try {
      const res = await fetch(url, fetchOptions);

      // Handle 401 Unauthorized with token refresh (once)
      if (res.status === 401 && !hasRefreshedToken) {
        hasRefreshedToken = true;
        const newToken = await refreshGoogleToken({ forceRefresh: true });
        if (newToken) {
          token = newToken;
          continue;
        } else {
          resetStudyCalendarCache();
          await invalidateOAuthToken();
        }
      }

      const shouldRetry = await isRateLimitOrTransientResponse(res);
      if (shouldRetry && attempt < maxRetries) {
        const totalDelay = getRetryDelayMs(res, attempt, initialDelayMs);
        console.warn(
          `Google API rate-limit/transient HTTP ${res.status} for ${url}. Retrying in ${totalDelay}ms (Attempt ${attempt + 1}/${maxRetries})...`
        );
        await new Promise((resolve) => setTimeout(resolve, totalDelay));
        continue;
      }

      return res;
    } catch (err) {
      if (attempt < maxRetries) {
        const totalDelay = getRetryDelayMs(null, attempt, initialDelayMs);
        console.warn(
          `Network error during Google API request to ${url}: ${err instanceof Error ? err.message : String(err)}. Retrying in ${totalDelay}ms (Attempt ${attempt + 1}/${maxRetries})...`
        );
        await new Promise((resolve) => setTimeout(resolve, totalDelay));
        continue;
      }
      throw err;
    }
  }

  throw new Error(`Google API request failed after ${maxRetries} exponential backoff attempts.`);
}

/**
 * Finds or creates the dedicated secondary "LevelUp Study" Google Calendar (FORT-004).
 * Never falls back to "primary" so personal/work/family events are strictly untouched.
 */
export async function getOrCreateStudyCalendarId(): Promise<string> {
  const token = await getValidToken();
  if (!token) {
    throw new Error('No Google Access Token found.');
  }

  const tokenPrefix = token.slice(0, 16);
  if (
    cachedStudyCalendarId &&
    (cachedStudyCalendarTokenPrefix === null || cachedStudyCalendarTokenPrefix === tokenPrefix)
  ) {
    return cachedStudyCalendarId;
  }

  if (studyCalendarDiscoveryPromise) {
    return studyCalendarDiscoveryPromise;
  }

  studyCalendarDiscoveryPromise = (async () => {
    try {
      const listRes = await fetchGoogleApi(
        'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer',
        'GET'
      );
      if (!listRes.ok) {
        if (listRes.status === 401) {
          resetStudyCalendarCache();
          await invalidateOAuthToken();
          throw new Error('Google Calendar access token expired.');
        }
        throw new Error(`Unable to list Google Calendars (HTTP ${listRes.status}).`);
      }

      const listData = await listRes.json();
      const items: any[] = Array.isArray(listData?.items) ? listData.items : [];
      const key = profileSessionKey("calendar");
      const savedId = localStorage.getItem(key);
      const writable = items.filter(cal => cal?.id && !cal.deleted && !cal.primary && cal.accessRole === "owner");
      let existing = writable.find(cal => cal.id === savedId);
      if (!existing && savedId) throw new Error("Saved study calendar is unavailable. Check the connected Google account.");
      if (!existing) {
        const legacy = writable.filter(cal => cal.summary === LEVELUP_CALENDAR_SUMMARY && cal.description === LEVELUP_CALENDAR_DESCRIPTION);
        for (const cal of legacy) {
          if (typeof window !== "undefined" && window.confirm?.("Reconnect the existing LevelUp Study calendar (" + cal.id + ")? Cancel to skip this calendar.")) {
            existing = cal;
            localStorage.setItem(key, cal.id);
            break;
          }
        }
      }

      if (existing?.id) {
        cachedStudyCalendarId = existing.id;
        cachedStudyCalendarTokenPrefix = tokenPrefix;
        return existing.id as string;
      }

      const createRes = await fetchGoogleApi('https://www.googleapis.com/calendar/v3/calendars', 'POST', {
        summary: LEVELUP_CALENDAR_SUMMARY,
        description: LEVELUP_CALENDAR_DESCRIPTION,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });

      if (!createRes.ok) {
        if (createRes.status === 401) {
          resetStudyCalendarCache();
          await invalidateOAuthToken();
          throw new Error('Google Calendar access token expired.');
        }
        const errText = await createRes.text().catch(() => '');
        throw new Error(`Unable to create "${LEVELUP_CALENDAR_SUMMARY}" calendar (HTTP ${createRes.status}): ${errText}`);
      }

      const created = await createRes.json();
      if (!created?.id) {
        throw new Error(`Google Calendar did not return an ID for "${LEVELUP_CALENDAR_SUMMARY}".`);
      }

      localStorage.setItem(key, created.id);
      cachedStudyCalendarId = created.id;
      cachedStudyCalendarTokenPrefix = tokenPrefix;
      return created.id as string;
    } finally {
      studyCalendarDiscoveryPromise = null;
    }
  })();

  return studyCalendarDiscoveryPromise;
}

function buildStudyCalendarEventsUrl(calendarId: string, suffix: string = ''): string {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${suffix}`;
}

export async function createCalendarEvent(
  title: string,
  durationMinutes: number = 105,
  type: string = 'Lecture',
  isRetry = false,
  todos: any[] = [],
  specificStartTime?: Date,
  specificEndTime?: Date,
  taskId?: string | number, planId?: string
) {
  const token = await getValidToken();

  let startTime = specificStartTime;
  let endTime = specificEndTime;

  if (specificStartTime !== undefined && (!specificStartTime || isNaN(specificStartTime.getTime()))) {
    throw new Error('Cannot create Google Calendar event: explicit startTime is invalid.');
  }
  if (specificEndTime !== undefined && (!specificEndTime || isNaN(specificEndTime.getTime()))) {
    throw new Error('Cannot create Google Calendar event: explicit endTime is invalid.');
  }

  const safeDurMs = Math.max(30, Number.isFinite(durationMinutes) && durationMinutes > 0 ? durationMinutes : 105) * 60 * 1000;
  if (startTime && !endTime) {
    endTime = new Date(startTime.getTime() + safeDurMs);
  } else if (!startTime && endTime) {
    startTime = new Date(endTime.getTime() - safeDurMs);
  } else if (!startTime || !endTime) {
    const block = getActiveStudyBlock();
    const todayDate = new Date();
    const todayStr = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;
    const slot = calculateNextAvailableStudySlot(
      todayStr,
      durationMinutes,
      todos,
      block.start,
      block.end
    );
    if (!slot) return null;
    startTime = new Date(slot.startTime);
    endTime = new Date(slot.endTime);
  }

  const safeStart = startTime;
  let safeEnd = endTime;
  if (safeEnd.getTime() <= safeStart.getTime()) {
    safeEnd = new Date(safeStart.getTime() + Math.max(30, durationMinutes) * 60 * 1000);
  }

  const hasConflict = await checkCalendarConflicts(safeStart, safeEnd);

  if (!token) {
    return {
      id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 11),
      hasConflict: hasConflict,
      startTime: formatLocalISO(safeStart),
      endTime: formatLocalISO(safeEnd),
    };
  }

  let colorId = '1';
  if (title.toLowerCase().includes('backlog')) {
    colorId = '11';
  } else if (type === 'Practice' || type === 'Custom') {
    colorId = '9';
  } else if (type === 'Lecture') {
    colorId = '11';
  } else if (type === 'Chapter Test') {
    colorId = '6';
  }

  const event = {
    summary: title,
    colorId: colorId,
    start: {
      dateTime: safeStart.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    end: {
      dateTime: safeEnd.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    extendedProperties: {
      private: {
        levelupManaged: 'true',
        ...(planId ? { levelupPlanId: planId } : {}),
        ...(taskId !== undefined ? { levelupTaskId: String(taskId) } : {}),
      },
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 60 },
        { method: 'popup', minutes: 30 },
        { method: 'popup', minutes: 15 },
        { method: 'popup', minutes: 10 },
        { method: 'popup', minutes: 5 },
      ],
    },
  };

  try {
    const calendarId = await getOrCreateStudyCalendarId();

    // Check if an event with the matching title and time range already exists in the LevelUp Study calendar
    try {
      const windowStart = new Date(safeStart.getTime() - 25 * 60 * 1000);
      const windowEnd = new Date(safeEnd.getTime() + 25 * 60 * 1000);
      const existingEvents = await fetchGoogleCalendarEvents(windowStart, windowEnd);
      const normTitle = title.trim().toLowerCase().replace(/^\[done\]\s*/i, "");
      const duplicate = existingEvents.find((e: any) => {
        if (taskId == null || !isOwnedCalendarEvent(e, { id: taskId, backlogPlanId: planId }) || !e.start?.dateTime) return false;
        const eSummaryNorm = (e.summary || "").trim().toLowerCase().replace(/^\[done\]\s*/i, "");
        const eStart = new Date(e.start.dateTime).getTime();
        const diffMs = Math.abs(eStart - safeStart.getTime());
        return (
          (eSummaryNorm === normTitle || eSummaryNorm.includes(normTitle) || normTitle.includes(eSummaryNorm)) &&
          diffMs <= 20 * 60 * 1000
        );
      });
      if (duplicate && duplicate.id) {
        if (!await updateCalendarEventTime(duplicate.id, safeStart, safeEnd, title, colorId, { id: taskId!, backlogPlanId: planId })) return null;
        return { ...duplicate, hasConflict, startTime: formatLocalISO(safeStart), endTime: formatLocalISO(safeEnd) };
      }
    } catch (checkErr) {
      console.warn("Could not pre-check calendar duplicates, proceeding with creation:", checkErr);
    }

    const res = await fetchGoogleApi(buildStudyCalendarEventsUrl(calendarId), 'POST', event);
    if (!res.ok) {
      const errorText = await res.text();
      if (res.status === 401) {
        resetStudyCalendarCache();
        await invalidateOAuthToken();
        throw new Error('Google Calendar access token expired.');
      }
      if (res.status === 404 && !isRetry) {
        resetStudyCalendarCache();
        return createCalendarEvent(title, durationMinutes, type, true, todos, safeStart, safeEnd, taskId, planId);
      }
      throw new Error(`Google Calendar API error: ${res.status} ${errorText}`);
    }
    const data = await res.json();
    return { ...data, hasConflict, startTime: formatLocalISO(safeStart), endTime: formatLocalISO(safeEnd) };
  } catch (err) {
    console.error('Failed to create Calendar event:', err);
    throw err;
  }
}

export async function createCalendarEventDirect(
  title: string,
  startTime: Date,
  endTime: Date,
  type: string = 'Lecture',
  isCompleted: boolean = false,
  taskId?: string | number, planId?: string
): Promise<{ id: string; startTime: string; endTime: string } | null> {
  const token = await getValidToken();
  if (!token) return null;

  if (!startTime || isNaN(startTime.getTime()) || !endTime || isNaN(endTime.getTime())) {
    throw new Error(`Cannot create Google Calendar event "${title}": invalid start or end Date.`);
  }

  const safeStart = startTime;
  let safeEnd = endTime;
  if (safeEnd.getTime() <= safeStart.getTime()) {
    safeEnd = new Date(safeStart.getTime() + 60 * 60 * 1000);
  }

  let colorId = '1';
  if (isCompleted) {
    colorId = '10'; // basil/green
  } else if (title.toLowerCase().includes('backlog')) {
    colorId = '11';
  } else if (type === 'Practice' || type === 'Custom') {
    colorId = '9';
  } else if (type === 'Lecture') {
    colorId = '11';
  } else if (type === 'Chapter Test' || type === 'Test') {
    colorId = '6';
  }

  const cleanTitle = title.replace(/^\[Done\]\s*/i, '');
  const summary = isCompleted ? `[Done] ${cleanTitle}` : cleanTitle;

  const event = {
    summary,
    colorId,
    start: {
      dateTime: safeStart.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    end: {
      dateTime: safeEnd.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    extendedProperties: {
      private: {
        levelupManaged: 'true',
        ...(planId ? { levelupPlanId: planId } : {}),
        ...(taskId !== undefined ? { levelupTaskId: String(taskId) } : {}),
      },
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 60 },
        { method: 'popup', minutes: 30 },
        { method: 'popup', minutes: 15 },
        { method: 'popup', minutes: 10 },
        { method: 'popup', minutes: 5 },
      ],
    },
  };

  const calendarId = await getOrCreateStudyCalendarId();
  const res = await fetchGoogleApi(buildStudyCalendarEventsUrl(calendarId), 'POST', event);
  if (!res.ok) {
    const errorText = await res.text();
    if (res.status === 401) {
      resetStudyCalendarCache();
      await invalidateOAuthToken();
      throw new Error('Google Calendar access token expired.');
    }
    if (res.status === 404) {
      resetStudyCalendarCache();
    }
    throw new Error(`Google Calendar API error: ${res.status} ${errorText}`);
  }
  const data = await res.json();
  return {
    id: data.id,
    startTime: formatLocalISO(safeStart),
    endTime: formatLocalISO(safeEnd),
  };
}

export async function checkCalendarConflicts(startTime: Date, endTime: Date): Promise<boolean> {
  const token = await getValidToken();
  if (!token) return false;

  const validStart = startTime && !isNaN(startTime.getTime()) ? startTime : new Date();
  const validEnd =
    endTime && !isNaN(endTime.getTime()) && endTime.getTime() > validStart.getTime()
      ? endTime
      : new Date(validStart.getTime() + 60 * 60 * 1000);

  try {
    const calendarId = await getOrCreateStudyCalendarId();
    const url = buildStudyCalendarEventsUrl(
      calendarId,
      `?timeMin=${encodeURIComponent(validStart.toISOString())}&timeMax=${encodeURIComponent(validEnd.toISOString())}&singleEvents=true`
    );
    const res = await fetchGoogleApi(url, 'GET');

    if (!res.ok) return false;

    const data = await res.json();
    return Array.isArray(data.items) && data.items.length > 0;
  } catch (err) {
    console.error('Failed to check calendar conflicts:', err);
    return false;
  }
}

export async function markCalendarEventCompleted(eventId: string, isCompleted: boolean, title: string, owner?: EventOwner): Promise<boolean> {
  if (!eventId || eventId.startsWith('local-')) return false;
  const token = await getValidToken();
  if (!token) return false;

  try {
    const calendarId = await getOrCreateStudyCalendarId();
    if (!await verifyEvent(calendarId, eventId, owner)) return false;
    const updatedTitle = isCompleted ? `[Done] ${title}` : title.replace(/^\[Done\]\s*/, '');
    const res = await fetchGoogleApi(
      buildStudyCalendarEventsUrl(calendarId, `/${encodeURIComponent(eventId)}`),
      'PATCH',
      { summary: updatedTitle, ...(isCompleted ? { colorId: '10' } : {}) } // 10 is basil/green
    );

    return res.ok;
  } catch (err) {
    console.error('Failed to mark calendar event completed:', err);
    return false;
  }
}

export async function deleteCalendarEvent(eventId: string, owner?: EventOwner): Promise<boolean> {
  if (!eventId || eventId.startsWith('local-')) return false;
  const token = await getValidToken();
  if (!token) return false;

  try {
    const calendarId = await getOrCreateStudyCalendarId();
    if (!await verifyEvent(calendarId, eventId, owner)) return false;
    const res = await fetchGoogleApi(
      buildStudyCalendarEventsUrl(calendarId, `/${encodeURIComponent(eventId)}`),
      'DELETE'
    );

    if (!res.ok && res.status !== 410 && res.status !== 404) {
      if (res.status === 401) {
        resetStudyCalendarCache();
        await invalidateOAuthToken();
      }
      return false;
    }

    return true;
  } catch (err) {
    console.warn('Failed to delete Calendar event:', eventId, err);
    return false;
  }
}

export async function batchDeleteCalendarEvents(ids: (string | undefined | null)[], owners: (EventOwner & {calendarEventId?: string})[] = []) {
  let removed = 0;
  for (const id of new Set(ids)) {
    if (id && await deleteCalendarEvent(id, owners.find(t => t.calendarEventId === id))) removed++;
  }
  return removed;
}

export async function rescheduleCalendarEvents(
  eventsToReschedule: { eventId: string; startTime: Date; endTime: Date; owner?: EventOwner }[]
) {
  const token = await getValidToken();
  if (!token) return false;

  let allOk = true;
  try {
    const calendarId = await getOrCreateStudyCalendarId();
    for (const evt of eventsToReschedule) {
      if (!evt.eventId || evt.eventId.startsWith('local-')) continue;
      if (!evt.startTime || isNaN(evt.startTime.getTime()) || !evt.endTime || isNaN(evt.endTime.getTime())) {
        allOk = false;
        continue;
      }

      if (!await verifyEvent(calendarId, evt.eventId, evt.owner)) { allOk = false; continue; }
      const patchBody = {
        start: {
          dateTime: evt.startTime.toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        end: {
          dateTime: evt.endTime.toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      };

      const res = await fetchGoogleApi(
        buildStudyCalendarEventsUrl(calendarId, `/${encodeURIComponent(evt.eventId)}`),
        'PATCH',
        patchBody
      );

      if (!res.ok) {
        if (res.status === 401) {
          resetStudyCalendarCache();
          await invalidateOAuthToken();
          throw new Error('Google Calendar access token expired.');
        }
        allOk = false;
      }
    }
    return allOk;
  } catch (err) {
    console.error('Failed to reschedule Calendar events:', err);
    return false;
  }
}

export async function createGoogleTask(title: string, dueDate?: Date, _isRetry = false): Promise<any> {
  const token = await getValidToken();
  if (!token) return null;

  const taskBody: any = {
    title: title,
    status: "needsAction",
  };
  if (dueDate && !isNaN(dueDate.getTime())) {
    taskBody.due = dueDate.toISOString();
  }

  try {
    const res = await fetchGoogleApi('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', 'POST', taskBody);

    if (!res.ok) {
      const errorText = await res.text();
      console.error('Google Tasks API error:', res.status, errorText);
      throw new Error(`Google Tasks API error: ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    console.error('Failed to create Google Task:', err);
    throw err;
  }
}

export async function updateGoogleTaskStatus(taskId: string, status: 'completed' | 'needsAction', _isRetry = false): Promise<boolean> {
  if (!taskId) return false;
  const token = await getValidToken();
  if (!token) return false;

  try {
    const res = await fetchGoogleApi(
      `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
      'PATCH',
      { id: taskId, status }
    );

    if (!res.ok) {
      const errorText = await res.text();
      console.error('Failed to update Google Task API Error:', res.status, errorText);
    }
    return res.ok;
  } catch (err) {
    console.error('Failed to update Google Task:', err);
    return false;
  }
}

export async function deleteGoogleTask(taskId: string, _isRetry = false): Promise<boolean> {
  if (!taskId) return false;
  const token = await getValidToken();
  if (!token) return false;

  try {
    const res = await fetchGoogleApi(
      `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
      'DELETE'
    );

    return res.ok || res.status === 410; // 410 means already deleted
  } catch (err) {
    console.error('Failed to delete Google Task:', err);
    return false;
  }
}

export async function updateCalendarEventTime(
  eventId: string,
  startTime?: Date,
  endTime?: Date,
  summary?: string,
  colorId?: string, owner?: EventOwner
): Promise<boolean> {
  if (!eventId || eventId.startsWith('local-')) return false;
  const token = await getValidToken();
  if (!token) return false;

  const patchBody: any = {};
  if (startTime && !isNaN(startTime.getTime())) patchBody.start = { dateTime: startTime.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  if (endTime && !isNaN(endTime.getTime())) patchBody.end = { dateTime: endTime.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  if (summary) patchBody.summary = summary;
  if (colorId) patchBody.colorId = colorId;

  try {
    const calendarId = await getOrCreateStudyCalendarId();
    if (!await verifyEvent(calendarId, eventId, owner)) return false;
    const res = await fetchGoogleApi(
      buildStudyCalendarEventsUrl(calendarId, `/${encodeURIComponent(eventId)}`),
      'PATCH',
      patchBody
    );
    return res.ok;
  } catch (error) {
    console.warn("Could not update Google Calendar event time:", error);
    return false;
  }
}

export interface CalendarEventsFetchResult {
  events: any[];
  complete: boolean;
  error?: string;
  calendarId?: string;
}

/**
 * Fail-closed paginated event fetcher for the dedicated "LevelUp Study" secondary calendar (FORT-004, FORT-005).
 * Returns `complete: false` if authentication fails, any page returns non-OK, pagination is truncated, or an exception occurs.
 */
export async function fetchGoogleCalendarEventsDetailed(
  timeMin: Date,
  timeMax: Date
): Promise<CalendarEventsFetchResult> {
  if (!timeMin || isNaN(timeMin.getTime()) || !timeMax || isNaN(timeMax.getTime()) || timeMax.getTime() < timeMin.getTime()) {
    return { events: [], complete: false, error: 'Invalid calendar query date range.' };
  }
  const token = await getValidToken();
  if (!token) {
    return { events: [], complete: false, error: 'Google Calendar is not connected.' };
  }

  let calendarId: string;
  try {
    calendarId = await getOrCreateStudyCalendarId();
  } catch (err: any) {
    return {
      events: [],
      complete: false,
      error: err?.message || 'Failed to access the LevelUp Study calendar.',
    };
  }

  try {
    const allItems: any[] = [];
    let pageToken: string | undefined = undefined;
    let pageCount = 0;
    const MAX_PAGES = 10;

    do {
      const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const url = buildStudyCalendarEventsUrl(
        calendarId,
        `?timeMin=${encodeURIComponent(timeMin.toISOString())}&timeMax=${encodeURIComponent(timeMax.toISOString())}&singleEvents=true&maxResults=2500${pageParam}`
      );
      const res = await fetchGoogleApi(url, 'GET');
      if (!res.ok) {
        if (res.status === 404) {
          resetStudyCalendarCache();
        }
        return {
          events: [],
          complete: false,
          error: `Google Calendar fetch failed (HTTP ${res.status}).`,
          calendarId,
        };
      }
      const data = await res.json();
      if (Array.isArray(data.items)) {
        allItems.push(...data.items);
      }
      pageToken = data.nextPageToken;
      pageCount++;
    } while (pageToken && pageCount < MAX_PAGES);

    if (pageToken) {
      return {
        events: allItems,
        complete: false,
        error: 'Calendar response exceeded maximum pagination pages; aborting destructive sync.',
        calendarId,
      };
    }

    return { events: allItems, complete: true, calendarId };
  } catch (err: any) {
    return {
      events: [],
      complete: false,
      error: err?.message || 'Network error while fetching Google Calendar events.',
      calendarId,
    };
  }
}

export async function fetchGoogleCalendarEvents(timeMin: Date, timeMax: Date): Promise<any[]> {
  const result = await fetchGoogleCalendarEventsDetailed(timeMin, timeMax);
  return result.complete ? result.events : [];
}

