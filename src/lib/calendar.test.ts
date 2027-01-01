import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({
  getAccessToken: vi.fn(async () => 'mock-access-token'),
  refreshGoogleToken: vi.fn(async () => 'mock-refreshed-token'),
  invalidateOAuthToken: vi.fn(async () => {}),
}));

import {
  createCalendarEventDirect,
  fetchGoogleCalendarEventsDetailed,
  isLevelUpManagedEvent,
  LEVELUP_CALENDAR_SUMMARY,
  resetStudyCalendarCache,
  setStudyCalendarIdForTesting,
} from './calendar';

describe('calendar API rate-limit, date validation & secondary calendar isolation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetStudyCalendarCache();
  });

  it('rejects invalid start/end dates instead of falling back to new Date()', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await expect(
      createCalendarEventDirect(
        'Invalid Date Event',
        new Date('invalid-date'),
        new Date('2026-12-01T11:00:00'),
        'Lecture',
        false
      )
    ).rejects.toThrow(/invalid start or end Date/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('discovers LevelUp Study secondary calendar, tags events privately, and never touches primary', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'cal_levelup_secondary_123' });
    const calledUrls: string[] = [];
    const postedBodies: any[] = [];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);

      if (url.includes('/users/me/calendarList')) {
        return new Response(
          JSON.stringify({
            items: [
              { id: 'user@gmail.com', primary: true, summary: 'Personal' },
              { id: 'cal_levelup_secondary_123', accessRole: 'owner', primary: false, summary: LEVELUP_CALENDAR_SUMMARY },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (init?.body && typeof init.body === 'string') {
        postedBodies.push(JSON.parse(init.body));
      }

      return new Response(JSON.stringify({ id: 'gcal_sec_ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const start = new Date(2026, 11, 1, 9, 0, 0);
    const end = new Date(2026, 11, 1, 11, 0, 0);
    const res = await createCalendarEventDirect(
      'Physics — Lecture 1',
      start,
      end,
      'Lecture',
      false,
      'task-abc-123'
    );

    vi.unstubAllGlobals();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(calledUrls.some(u => u.includes('/calendars/primary/'))).toBe(false);
    expect(calledUrls.some(u => u.includes('/calendars/cal_levelup_secondary_123/events'))).toBe(true);
    expect(postedBodies[0]?.extendedProperties?.private).toEqual({
      levelupManaged: 'true',
      levelupTaskId: 'task-abc-123',
    });
    expect(res).toEqual({
      id: 'gcal_sec_ok',
      startTime: '2026-12-01T09:00:00',
      endTime: '2026-12-01T11:00:00',
    });
  });

  it('retries HTTP 403 userRateLimitExceeded and returns local ISO timestamps on success', async () => {
    setStudyCalendarIdForTesting('cal_levelup_study');
    let callCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            error: {
              code: 403,
              errors: [{ reason: 'userRateLimitExceeded', message: 'Rate Limit Exceeded' }],
            },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ id: 'gcal_retry_ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const start = new Date(2026, 11, 1, 9, 0, 0);
    const end = new Date(2026, 11, 1, 11, 0, 0);
    const res = await createCalendarEventDirect('Physics — Lecture 1', start, end, 'Lecture', false);

    expect(callCount).toBe(2);
    vi.unstubAllGlobals();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res).toEqual({
      id: 'gcal_retry_ok',
      startTime: '2026-12-01T09:00:00',
      endTime: '2026-12-01T11:00:00',
    });
  });

  it('fails closed in fetchGoogleCalendarEventsDetailed on non-OK HTTP status', async () => {
    setStudyCalendarIdForTesting('cal_levelup_study');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Bad Request' } }), { status: 400 })
    );

    const result = await fetchGoogleCalendarEventsDetailed(
      new Date(2026, 11, 1, 0, 0, 0),
      new Date(2026, 11, 7, 23, 59, 59)
    );

    expect(result.complete).toBe(false);
    expect(result.events).toEqual([]);
    expect(result.error).toBeTruthy();
  });

  it('identifies only LevelUp-managed events via isLevelUpManagedEvent', () => {
    expect(
      isLevelUpManagedEvent({
        id: 'ev1',
        summary: 'Study',
        start: { dateTime: '2026-12-01T09:00:00' },
        end: { dateTime: '2026-12-01T10:00:00' },
        extendedProperties: { private: { levelupManaged: 'true' } },
      })
    ).toBe(true);

    expect(
      isLevelUpManagedEvent({
        id: 'ev2',
        summary: 'Doctor Appointment',
        start: { dateTime: '2026-12-01T09:00:00' },
        end: { dateTime: '2026-12-01T10:00:00' },
      })
    ).toBe(false);
  });

  it('does NOT call invalidateOAuthToken (logout) when refresh returns null on a 401 retry', async () => {
    const firebaseMod = await import('./firebase');
    const refreshSpy = vi.mocked(firebaseMod.refreshGoogleToken).mockResolvedValueOnce(null);
    const invalidateSpy = vi.mocked(firebaseMod.invalidateOAuthToken).mockClear();
    setStudyCalendarIdForTesting('cal_levelup_study');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const result = await fetchGoogleCalendarEventsDetailed(
      new Date(2026, 11, 1, 0, 0, 0),
      new Date(2026, 11, 7, 23, 59, 59)
    );

    expect(refreshSpy).toHaveBeenCalledWith({ forceRefresh: true });
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(result.complete).toBe(false);
  });
});
