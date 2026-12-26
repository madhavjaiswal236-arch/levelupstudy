import { describe, it, expect, vi } from 'vitest';
import { NotificationType } from '@capacitor/haptics';
import {
  escapeHtml,
  safeJsonForScript,
  sealRefreshToken,
  openRefreshToken,
  buildOAuthCallbackHtml,
  buildRefreshCookieHeader,
  buildClearRefreshCookieHeader,
} from './server/authSecurity';
import {
  isSensitiveStorageKey,
  stripSensitiveStorageKeys,
  validateAndSanitizeBackupPayload,
  hasPrototypePollutionKey,
} from './sync/backupSchema';
import { computeDaysRemaining } from './goalPresets';
import { reconcileState, mergeHabits } from './sync/reconciliation';
import { syncScheduleWithRoadmap } from './backlog/syncRoadmap';
import { calculateDateDiffDays, MAX_PLAN_HORIZON_DAYS } from './backlog/engine';
import { sanitizePdfText } from './backlog/exportPdf';
import { resolveNativeHapticAction } from './haptics';
import { addCalendarDays } from './utils';
import { runCoach } from './coach/engine';
import { migrateMentorState } from './coach/persistence/migrate';
import { validateSanityBounds } from './coach/persistence/schema';

describe('Operation Fortress security & reliability regressions', () => {
  it('FORT-002: reconcileState avoids redundant cloud uploads when only sync timestamps differ', () => {
    const seedState = {
      xp: 1200,
      level: 4,
      streakDays: 7,
      questionsSolved: 150,
      todos: [
        {
          id: 'todo_1',
          text: 'Physics — Lecture 1',
          completed: false,
          xpReward: 180,
          updatedAt: 1700000000000,
        },
      ],
      history: [],
      practiceSessions: [],
      habits: [],
      monthlyGoals: [],
    };

    // First pass produces a canonical normalized state (simulating initial upload)
    const canonical = reconcileState(seedState, seedState).mergedState;

    // Second pass with only different sync timestamps must NOT trigger a cloud write loop
    const local = { ...canonical, lastSyncTimestamp: 1700000001000 };
    const cloud = { ...canonical, lastSyncTimestamp: 1700000005000 };

    const result = reconcileState(local, cloud);
    expect(result.needsCloudUpload).toBe(false);
    expect(result.mergedState.lastSyncTimestamp).toBe(1700000005000);
  });

  it('FORT-003: OAuth callback HTML escapes XSS payloads and locks postMessage to window.location.origin', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
    expect(safeJsonForScript('</script><img src=x onerror=1>')).not.toContain('</script>');

    const html = buildOAuthCallbackHtml({
      authCode: 'code_123',
      authError: '<script>alert(1)</script>',
      authState: 'lu_oauth_nonce_xyz',
      callbackPath: '/api/auth/google/callback',
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('window.opener.postMessage(payload, window.location.origin)');
    expect(html).not.toContain("postMessage(payload, '*')");
    expect(html).toContain('lu_oauth_nonce_xyz');
  });

  it('FORT-004 & FORT-005: syncScheduleWithRoadmap fails closed when Google Calendar fetch fails', async () => {
    const batchDeleteSpy = vi.fn(async () => 0);
    const createSpy = vi.fn(async () => ({
      id: 'new_gcal_id',
      startTime: '2026-12-01T09:00:00',
      endTime: '2026-12-01T11:00:00',
    }));

    const existingTodos: any[] = [
      {
        id: 'task_existing',
        text: 'Chemistry — Lecture 1',
        completed: false,
        xpReward: 180,
        durationMinutes: 120,
        dateScheduled: '2026-12-01',
        calendarEventId: 'existing_gcal_ev_1',
        source: 'backlog',
      },
    ];

    const backlogPlan: any = {
      id: 'plan_1',
      settings: { startDate: '2026-12-01', targetEndDate: '2026-12-02', dailyStudyHours: 6 },
      roadmap: [
        {
          dayNumber: 1,
          date: '2026-12-01',
          tasks: [
            {
              id: 'task_existing',
              subject: 'Chemistry',
              chapterName: 'Atomic Structure',
              title: 'Chemistry — Lecture 1',
              type: 'lecture',
              durationMinutes: 120,
              completed: false,
            },
          ],
        },
      ],
    };

    const result = await syncScheduleWithRoadmap({
      backlogPlan,
      todos: existingTodos,
      hasGoogleAuth: true,
      todayStr: '2026-12-01',
      calendarOps: {
        fetchEventsDetailed: async () => ({
          events: [],
          complete: false,
          error: 'HTTP 400 Bad Request',
        }),
        batchDeleteEvents: batchDeleteSpy,
        createEventDirect: createSpy,
      },
    });

    expect(result.abortedDueToFetchError).toBe(true);
    expect(batchDeleteSpy).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
    expect(result.finalTodos.find(t => t.calendarEventId === 'existing_gcal_ev_1')).toBeDefined();
  });

  it('FORT-006: AES-256-GCM cookie encryption round-trips, rejects tampering, and sensitive keys are stripped', () => {
    const secret = 'test-server-secret-material-32bytes';
    const token = '1//0g_test_google_refresh_token_secret';
    const sealed = sealRefreshToken(token, secret);

    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain(token);
    expect(openRefreshToken(sealed, secret)).toBe(token);
    expect(openRefreshToken(sealed, 'wrong-secret')).toBeNull();
    expect(openRefreshToken(`${sealed.slice(0, -2)}AA`, secret)).toBeNull();

    const setHeader = buildRefreshCookieHeader(sealed, true);
    expect(setHeader).toContain('HttpOnly');
    expect(setHeader).toContain('Secure');
    expect(setHeader).toContain('SameSite=None');
    expect(setHeader).toContain('Partitioned');

    const clearHeader = buildClearRefreshCookieHeader(true);
    expect(clearHeader).toContain('Max-Age=0');

    expect(isSensitiveStorageKey('google_refresh_token')).toBe(true);
    expect(isSensitiveStorageKey('google_access_token')).toBe(true);
    expect(isSensitiveStorageKey('firebase:authUser:abc')).toBe(true);
    expect(isSensitiveStorageKey('jee_tracker_state_uid1')).toBe(false);

    const stripped = stripSensitiveStorageKeys({
      google_refresh_token: 'secret',
      google_access_token: 'secret2',
      'firebase:authUser:123': '{}',
      jee_tracker_theme: 'dark',
    });
    expect(Object.keys(stripped)).toEqual(['jee_tracker_theme']);
  });

  it('FORT-012: runCoach grows spaced-repetition halfLifeDays on successful retrieval after elapsed days', () => {
    const report = runCoach(
      {
        today: '2026-11-20',
        dayType: 'SCHOOL_DAY',
        hoursToday: 5,
        sleepLastNight: 7.5,
        screenToday: 2,
        targetSleepHours: 7,
        dailyHistory: [
          { date: '2026-11-18', hours: 5, sleep: 7.5, screen: 2, dayType: 'SCHOOL_DAY' },
          { date: '2026-11-19', hours: 5.5, sleep: 7.5, screen: 2, dayType: 'SCHOOL_DAY' },
        ],
        practiceSessions: [
          {
            id: 'ps_1',
            date: '2026-11-20',
            subject: 'Physics',
            chapter: 'Electrostatics',
            attempted: 20,
            correct: 18,
            questionType: 'MCQ',
            difficultyTier: 'MEDIUM',
          },
        ],
        activeMasteries: {
          'Physics:Electrostatics': {
            key: 'Physics:Electrostatics',
            pL: 0.65,
            evidenceCount: 30,
            distinctDays: 5,
            halfLifeDays: 2.0,
            lastRetrievalDate: '2026-11-17',
            errorTotals: {
              KNOWLEDGE_DEFICIT: 1,
              PROCEDURAL_FLAW: 1,
              ATTENTIONAL_SLIP: 0,
              TRANSFER_FAILURE: 0,
            },
          },
        },
      } as any,
      '2026-11-20'
    );

    const updated = (report as any).updatedMasteries?.['Physics:Electrostatics'];
    expect(updated).toBeDefined();
    expect(updated.halfLifeDays).toBeGreaterThan(2.0);
    expect(updated.lastRetrievalDate).toBe('2026-11-20');
  });

  it('FORT-013 & FORT-014: backlog horizon is capped to 730 days and Infinity/NaN are guarded', () => {
    expect(calculateDateDiffDays('2026-01-01', '2126-01-01')).toBe(MAX_PLAN_HORIZON_DAYS);

    const migrated = migrateMentorState({
      schemaVersion: 1,
      chapterMasteries: {
        'Physics:Optics': {
          pL: Number.POSITIVE_INFINITY,
          halfLifeDays: Number.NaN,
          lastRetrievalDate: '2026-11-01',
        },
      },
    });
    expect(Number.isFinite(migrated.chapterMasteries['Physics:Optics'].pL)).toBe(true);
    expect(Number.isFinite(migrated.chapterMasteries['Physics:Optics'].halfLifeDays)).toBe(true);

    expect(validateSanityBounds({ hours: Number.POSITIVE_INFINITY }).valid).toBe(false);
    expect(validateSanityBounds({ hours: 6, sleep: 7, screen: 2 }).valid).toBe(true);
  });

  it('FORT-021: backup schema validator rejects prototype pollution and clamps corrupt values', () => {
    const polluted = JSON.parse('{"xp": 100, "__proto__": {"polluted": true}}');
    expect(validateAndSanitizeBackupPayload(polluted).valid).toBe(false);

    expect(validateAndSanitizeBackupPayload({ randomKey: 123 }).valid).toBe(false);

    const ok = validateAndSanitizeBackupPayload({
      xp: Number.POSITIVE_INFINITY,
      level: 5,
      playerName: 'Arjun',
      google_refresh_token: 'should-be-stripped',
      localStorageDump: {
        google_refresh_token: 'secret',
        theme: 'dark',
      },
    });
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.data.xp).toBe(0);
      expect(ok.data.google_refresh_token).toBeUndefined();
      expect(ok.data.localStorageDump).toEqual({ theme: 'dark' });
    }
  });

  it('FORT-022 & FORT-023 & FORT-025: DST-safe calendar arithmetic, value-based haptics, and PDF text sanitization', () => {
    expect(addCalendarDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addCalendarDays('2026-10-31', 2)).toBe('2026-11-02');

    const action = resolveNativeHapticAction([100, 100, 100, 100, 200]);
    expect(action).toEqual({ kind: 'notification', type: NotificationType.Success });

    expect(sanitizePdfText('Physics — Rotational Motion 🔥🎯 (Day 1)')).toBe(
      'Physics - Rotational Motion (Day 1)'
    );
  });

  it('Vercel api/index.ts handler runs cleanly as a self-contained ESM function', async () => {
    const { default: apiHandler } = await import('../../api/index');

    const invoke = async (method: string, url: string, headers: Record<string, string> = {}) => {
      let status = 200;
      const outHeaders: Record<string, string> = {};
      let body = '';
      const req: any = { method, url, headers: { host: 'levelupstudy.vercel.app', ...headers } };
      const res: any = {
        get statusCode() { return status; },
        set statusCode(v: number) { status = v; },
        setHeader(k: string, v: string) { outHeaders[k.toLowerCase()] = String(v); },
        end(chunk?: string) { if (chunk) body += chunk; },
      };
      await apiHandler(req, res);
      return { status, headers: outHeaders, body };
    };

    const health = await invoke('GET', '/api/health');
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body).status).toBe('ok');

    const cfg = await invoke('GET', '/api/auth/google/config?origin=https://levelupstudy.vercel.app', {
      'x-forwarded-host': 'levelupstudy.vercel.app, proxy.internal',
      'x-forwarded-proto': 'https, http',
    });
    expect(cfg.status).toBe(200);
    expect(JSON.parse(cfg.body).clientId).toBeTruthy();

    const cb = await invoke('GET', '/api/auth/google/callback?error=%3Cscript%3E1%3C/script%3E&state=lu_oauth_test');
    expect(cb.status).toBe(200);
    expect(cb.body).not.toContain('<script>1</script>');
    expect(cb.body).toContain('&lt;script&gt;1&lt;/script&gt;');

    const logoutRes = await invoke('POST', '/api/auth/google/logout', {
      origin: 'https://levelupstudy.vercel.app',
    });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers['set-cookie']).toContain('Max-Age=0');
  });

  it('depth > 25 allows primitive at depth 25, backupSchema validates all collections, and computeDaysRemaining handles past dates', async () => {
    // Build a 25-level nested object ending in a primitive leaf (must be allowed!)
    let deep25: any = 'safe-leaf';
    for (let i = 0; i < 25; i++) deep25 = { nest: deep25 };
    expect(hasPrototypePollutionKey(deep25)).toBe(false);

    // 27-level object should be rejected
    let deep27: any = { leaf: 1 };
    for (let i = 0; i < 27; i++) deep27 = { nest: deep27 };
    expect(hasPrototypePollutionKey(deep27)).toBe(true);

    expect(isSensitiveStorageKey('levelup_active_uid')).toBe(true);
    expect(isSensitiveStorageKey('jee_tracker_state_uid1')).toBe(false);

    expect(
      validateAndSanitizeBackupPayload({
        xp: 100,
        syllabus: ['not-an-object'],
      }).valid,
    ).toBe(false);

    expect(
      validateAndSanitizeBackupPayload({
        xp: 100,
        backlogPlan: { settings: 'bad', subjects: [] },
      }).valid,
    ).toBe(false);

    const validFull = validateAndSanitizeBackupPayload({
      xp: 500,
      pendingTasks: [{ id: 'p1', text: 'Task 1', xpReward: 999999 }, 'bad-entry'],
      loggedTasksToday: ['id1', { id: 'id2', text: 'Logged' }, null],
      history: [{ date: '2026-12-01', hoursStudied: 99, sleepTime: -2 }, 'corrupt-day'],
      unlockedItems: ['badge_1', 42],
      syllabus: { Physics: [{ name: 'Kinematics', accuracy: 180, backlog: -5 }, 'bad'] },
    });
    expect(validFull.valid).toBe(true);
    if (validFull.valid) {
      expect(validFull.data.pendingTasks).toHaveLength(1);
      expect(validFull.data.pendingTasks[0].xpReward).toBe(10000);
      expect(validFull.data.history).toHaveLength(1);
      expect(validFull.data.history[0].hoursStudied).toBe(24);
      expect(validFull.data.history[0].sleepTime).toBe(0);
      expect(validFull.data.unlockedItems).toEqual(['badge_1']);
      expect(validFull.data.syllabus.Physics).toHaveLength(1);
      expect(validFull.data.syllabus.Physics[0].accuracy).toBe(100);
      expect(validFull.data.syllabus.Physics[0].backlog).toBe(0);
    }

    // Past valid date returns 1 day (never jumps back to 300)
    expect(computeDaysRemaining('2020-01-01', new Date('2026-12-15T12:00:00Z').getTime())).toBe(1);
    expect(computeDaysRemaining(null)).toBe(300);

    // Oversized pre-parsed body on api/index.ts must return HTTP 413
    const { default: apiHandler } = await import('../../api/index');
    let status = 200;
    let respBody = '';
    const bigReq: any = {
      method: 'POST',
      url: '/api/ai/test',
      headers: {
        host: 'levelupstudy.vercel.app',
        origin: 'https://levelupstudy.vercel.app',
        'x-forwarded-for': '203.0.113.77',
        'content-type': 'application/json',
      },
      body: { apiKey: 'AIzaSyA1B2C3D4E5F6G7H8I9J0_KLMN-OPQR', pad: 'x'.repeat(600 * 1024) },
    };
    const bigRes: any = {
      get statusCode() { return status; },
      set statusCode(v: number) { status = v; },
      setHeader() {},
      end(chunk?: string) { if (chunk) respBody += chunk; },
    };
    await apiHandler(bigReq, bigRes);
    expect(status).toBe(413);
    expect(JSON.parse(respBody).code).toBe('PAYLOAD_TOO_LARGE');

    // CORS rejects unknown origins even when NODE_ENV !== 'production'
    let corsStatus = 200;
    let corsBody = '';
    await apiHandler(
      {
        method: 'GET',
        url: '/api/health',
        headers: { host: 'levelupstudy.vercel.app', origin: 'https://evil-attacker.example' },
      } as any,
      {
        get statusCode() { return corsStatus; },
        set statusCode(v: number) { corsStatus = v; },
        setHeader() {},
        end(chunk?: string) { if (chunk) corsBody += chunk; },
      } as any,
    );
    expect(corsStatus).toBe(403);
    expect(JSON.parse(corsBody).error).toContain('CORS');

    // JSON primitives / arrays / malformed JSON strings must return HTTP 400 (not 500 or {})
    for (const badBody of ['null', '123', '[]', '{malformed-json']) {
      let bStatus = 200;
      let bResp = '';
      const badReq: any = {
        method: 'POST',
        url: '/api/ai/test',
        headers: {
          host: 'levelupstudy.vercel.app',
          origin: 'https://levelupstudy.vercel.app',
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.78',
        },
        body: badBody,
      };
      const badRes: any = {
        get statusCode() { return bStatus; },
        set statusCode(v: number) { bStatus = v; },
        setHeader() {},
        end(chunk?: string) { if (chunk) bResp += chunk; },
      };
      await apiHandler(badReq, badRes);
      expect(bStatus).toBe(400);
      expect(JSON.parse(bResp).code).toBe('INVALID_JSON');
    }

    // backupSchema rejects corrupt backlogPlan.subjects/roadmap entries and sanitizes lifeMetrics & history tasks
    expect(
      validateAndSanitizeBackupPayload({
        xp: 100,
        backlogPlan: { settings: {}, subjects: [{ name: 'Physics', chapters: 'bad' }] },
      }).valid,
    ).toBe(false);

    expect(
      validateAndSanitizeBackupPayload({
        xp: 100,
        backlogPlan: { settings: {}, subjects: [], roadmap: ['bad-day'] },
      }).valid,
    ).toBe(false);

    const cleanedCollections = validateAndSanitizeBackupPayload({
      xp: 200,
      lifeMetrics: [{ date: '2026-12-15', sleep: 99, screenTime: -5 }, 'corrupt-metric'],
      history: [
        {
          date: '2026-12-15',
          completedTasks: [{ id: 't1', text: 'OK Task', xpReward: 99999 }, { bad: true }],
          plannedTasks: ['legacy_id', null],
        },
      ],
    });
    expect(cleanedCollections.valid).toBe(true);
    if (cleanedCollections.valid) {
      expect(cleanedCollections.data.lifeMetrics).toHaveLength(1);
      expect(cleanedCollections.data.lifeMetrics[0].sleep).toBe(24);
      expect(cleanedCollections.data.lifeMetrics[0].screenTime).toBe(0);
      expect(cleanedCollections.data.history[0].completedTasks).toHaveLength(1);
      expect(cleanedCollections.data.history[0].completedTasks[0].xpReward).toBe(10000);
      expect(cleanedCollections.data.history[0].plannedTasks).toEqual(['legacy_id']);
    }
  });

  it('fails closed on POST /api/auth/google/* without Origin/Referer, purges expired rate-limit keys first, and sanitizes habits/practiceSessions/monthlyGoals', async () => {
    const { default: apiHandler } = await import('../../api/index');

    const invokePost = async (url: string, headers: Record<string, string> = {}, body = '{}') => {
      let status = 200;
      let resp = '';
      const req: any = {
        method: 'POST',
        url,
        headers: {
          host: 'levelupstudy.vercel.app',
          'content-type': 'application/json',
          ...headers,
        },
        body,
      };
      const res: any = {
        get statusCode() { return status; },
        set statusCode(v: number) { status = v; },
        setHeader() {},
        end(chunk?: string) { if (chunk) resp += chunk; },
      };
      await apiHandler(req, res);
      return { status, body: resp };
    };

    // Missing both Origin and Referer must be rejected with 403 CSRF policy
    const refreshNoOrigin = await invokePost('/api/auth/google/refresh');
    expect(refreshNoOrigin.status).toBe(403);
    expect(JSON.parse(refreshNoOrigin.body).error).toContain('CSRF policy');

    const logoutNoOrigin = await invokePost('/api/auth/google/logout');
    expect(logoutNoOrigin.status).toBe(403);
    expect(JSON.parse(logoutNoOrigin.body).error).toContain('CSRF policy');

    const invokeGet = async (url: string, headers: Record<string, string> = {}) => {
      let status = 200;
      let resp = '';
      const req: any = {
        method: 'GET',
        url,
        headers: { host: 'levelupstudy.vercel.app', ...headers },
      };
      const res: any = {
        get statusCode() { return status; },
        set statusCode(v: number) { status = v; },
        setHeader() {},
        end(chunk?: string) { if (chunk) resp += chunk; },
      };
      await apiHandler(req, res);
      return { status, body: resp };
    };

    // Rate-limit eviction: expired entries must be purged before active unexpired buckets are evicted
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
      // Populate 1990 IPs via GET /api/auth/google/status (1 key per IP) at t = 0 -> total <= 2000
      for (let i = 0; i < 1990; i++) {
        await invokeGet('/api/auth/google/status', {
          'x-real-ip': `198.51.${Math.floor(i / 256)}.${i % 256}`,
        });
      }

      // Advance 14m: add an active IP exhausting its 60 AI requests (active until t = 29m)
      vi.advanceTimersByTime(14 * 60 * 1000);
      for (let j = 0; j < 60; j++) {
        const resActive = await invokePost(
          '/api/ai/test',
          { origin: 'https://levelupstudy.vercel.app', 'x-real-ip': '203.0.113.250' },
          'null',
        );
        expect(resActive.status).toBe(400);
      }

      // Push bucket count just over 2000 (2001) at t = 14m
      for (let k = 0; k < 5; k++) {
        await invokeGet('/api/auth/google/status', {
          'x-real-ip': `198.51.250.${k}`,
        });
      }

      // Advance 2m -> t = 16m: the 1990 earlier IPs from t = 0 are expired while 203.0.113.250 is still active
      vi.advanceTimersByTime(2 * 60 * 1000);
      const rateLimitedRes = await invokePost(
        '/api/ai/test',
        { origin: 'https://levelupstudy.vercel.app', 'x-real-ip': '203.0.113.250' },
        'null',
      );
      expect(rateLimitedRes.status).toBe(429);
      expect(JSON.parse(rateLimitedRes.body).code).toBe('RATE_LIMITED');
    } finally {
      vi.useRealTimers();
    }

    // backupSchema sanitizes habits (including non-iterable completedDays), practiceSessions, monthlyGoals & strips sensitive keys
    const backup = validateAndSanitizeBackupPayload({
      xp: 300,
      habits: [
        {
          id: 'h1',
          name: 'Morning Revision',
          completedDays: 'corrupt-non-array',
          google_refresh_token: 'strip-me',
        },
        {
          id: 'h2',
          name: 'Sleep 7.5h',
          completedDays: [1, 1, 5, 45, -3, 'bad'],
        },
        'not-an-habit',
      ],
      practiceSessions: [
        {
          id: 'ps_1',
          date: '2026-12-15',
          subject: 'Physics',
          chapter: 'Optics',
          attempted: 99999,
          correct: -4,
          mistakes: ['Sign slip', 42],
          errorCounts: { silly: 3, conceptual: -1 },
          api_key: 'strip-me',
        },
      ],
      monthlyGoals: [
        { id: 'mg_1', text: 'Finish Mechanics', completed: false, google_access_token: 'strip-me' },
        'bad-goal',
      ],
      backlogPlan: {
        settings: {
          startDate: '2026-12-01',
          deadlineDate: '2026-12-20',
          targetDailyMinutes: 360,
          gemini_api_key: 'strip-me',
        },
        subjects: [],
      },
    });

    expect(backup.valid).toBe(true);
    if (backup.valid) {
      expect(backup.data.habits).toHaveLength(2);
      expect(backup.data.habits[0].completedDays).toEqual([]);
      expect((backup.data.habits[0] as any).google_refresh_token).toBeUndefined();
      expect(backup.data.habits[1].completedDays).toEqual([1, 5]);
      expect(backup.data.practiceSessions).toHaveLength(1);
      expect(backup.data.practiceSessions[0].attempted).toBe(10000);
      expect(backup.data.practiceSessions[0].correct).toBe(0);
      expect(backup.data.practiceSessions[0].mistakes).toEqual(['Sign slip']);
      expect(backup.data.practiceSessions[0].errorCounts).toEqual({ silly: 3 });
      expect((backup.data.practiceSessions[0] as any).api_key).toBeUndefined();
      expect(backup.data.monthlyGoals).toHaveLength(1);
      expect(backup.data.monthlyGoals[0].text).toBe('Finish Mechanics');
      expect((backup.data.monthlyGoals[0] as any).google_access_token).toBeUndefined();
      expect((backup.data.backlogPlan.settings as any).gemini_api_key).toBeUndefined();
    }

    // mergeHabits handles corrupt non-array completedDays defensively without throwing (both merged and single-sided)
    const mergedHabits = mergeHabits(
      [
        { id: 'h_safe', name: 'Read', completedDays: 'bad' as any },
        { id: 'h_local_only', name: 'LocalOnly', completedDays: 123 as any },
      ],
      [{ id: 'h_safe', name: 'Read', completedDays: [3, 7] }],
    );
    expect(mergedHabits).toHaveLength(2);
    expect(mergedHabits.find((h) => h.id === 'h_safe')?.completedDays).toEqual([3, 7]);
    expect(mergedHabits.find((h) => h.id === 'h_local_only')?.completedDays).toEqual([]);

    const reconciledSafe = reconcileState(
      { unlockedItems: 'corrupt-string' as any },
      { unlockedItems: ['badge_1'] },
    );
    expect(reconciledSafe.mergedState.unlockedItems).toEqual(['badge_1']);
  });

  it('api/index.ts rejects plaintext HTTP production origins and non-JSON Content-Type bodies', async () => {
    const { default: handler } = await import('../../api/index');
    const makeRes = () => {
      const headers: Record<string, string> = {};
      const state: { status: number; body: string } = { status: 200, body: '' };
      return {
        state,
        res: {
          setHeader: (k: string, v: string) => { headers[k.toLowerCase()] = String(v); },
          set statusCode(code: number) { state.status = code; },
          get statusCode() { return state.status; },
          end: (chunk?: string) => { state.body = String(chunk || ''); },
        },
      };
    };

    const r1 = makeRes();
    await handler({ method: 'GET', url: '/api/health', headers: { origin: 'http://levelupstudy.vercel.app' } } as any, r1.res as any);
    expect(r1.state.status).toBe(403);

    const r2 = makeRes();
    await handler(
      {
        method: 'POST',
        url: '/api/ai/test',
        headers: { 'content-type': 'text/plain', 'x-real-ip': '198.51.100.77' },
        body: '{"apiKey":"test"}',
      } as any,
      r2.res as any,
    );
    expect(r2.state.status).toBe(415);
    expect(JSON.parse(r2.state.body).code).toBe('UNSUPPORTED_CONTENT_TYPE');

    const prevVercelUrl = process.env.VERCEL_URL;
    process.env.VERCEL_URL = 'levelupstudy-preview-123.vercel.app';
    try {
      const rPreview = makeRes();
      await handler({ method: 'GET', url: '/api/health', headers: { origin: 'https://levelupstudy-preview-123.vercel.app' } } as any, rPreview.res as any);
      expect(rPreview.state.status).toBe(200);

      const rEvil = makeRes();
      await handler({ method: 'GET', url: '/api/health', headers: { origin: 'https://evil-attacker.vercel.app' } } as any, rEvil.res as any);
      expect(rEvil.state.status).toBe(403);
    } finally {
      if (prevVercelUrl === undefined) delete process.env.VERCEL_URL;
      else process.env.VERCEL_URL = prevVercelUrl;
    }
  });
});
