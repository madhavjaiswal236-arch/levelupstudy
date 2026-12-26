import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  formatTime12h,
  formatLocalISO,
  parseDateKeySafely,
  getActiveStudyBlock,
  sanitizeAndHealTodos,
  calculateNextAvailableStudySlot,
  realignTasksToStudyBlock,
} from "@/lib/studyBlock";
import {
  createCalendarEvent,
  markCalendarEventCompleted,
  deleteCalendarEvent,
  updateCalendarEventTime,
  resetStudyCalendarCache,
  createGoogleTask,
} from "@/lib/calendar";
import { setCachedRolloverTime } from "@/lib/utils";
import type { Todo } from "@/context/AppContext";
import { installBrowserGlobals } from "./testEnv";

describe("Suite 08: StudyBlock Scheduling, Overnight Blocks & Google Calendar API Edge Cases (S266–S290)", () => {
  let env: ReturnType<typeof installBrowserGlobals>;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    env = installBrowserGlobals();
    setCachedRolloverTime("03:00");
    resetStudyCalendarCache();
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    vi.useRealTimers();
    env.restore();
  });

  // --- StudyBlock Math & Healing ---
  it("S266: formatTime12h handles midnight, noon, edge minutes, and malformed strings", () => {
    expect(formatTime12h("00:00")).toBe("12:00 AM");
    expect(formatTime12h("12:00")).toBe("12:00 PM");
    expect(formatTime12h("12:30")).toBe("12:30 PM");
    expect(formatTime12h("23:59")).toBe("11:59 PM");
    expect(formatTime12h("invalid")).toBe("06:00 AM");
  });

  it("S267: formatTime12h clamps out-of-range hour/minute values safely", () => {
    expect(formatTime12h("25:90")).toBe("11:59 PM");
    expect(formatTime12h("-5:00")).toBe("12:00 AM");
  });

  it("S268: parseDateKeySafely rejects impossible calendar date '2026-02-31' instead of rolling to March", () => {
    const parsed = parseDateKeySafely("2026-02-31");
    expect(parsed.getMonth()).not.toBe(2); // Should NOT silently become March 3!
  });

  it("S269: formatLocalISO formats local wall-clock time without UTC Z drift", () => {
    const d = new Date(2026, 11, 23, 9, 5, 0);
    expect(formatLocalISO(d)).toBe("2026-12-23T09:05:00");
  });

  it("S270: getActiveStudyBlock prioritizes backlogPlan block over scheduleProfile", () => {
    const block = getActiveStudyBlock(
      { studyBlockStart: "06:00", studyBlockEnd: "12:00" } as any,
      { settings: { studyBlockStart: "16:00", studyBlockEnd: "22:00" } } as any
    );
    expect(block.start).toBe("16:00");
    expect(block.end).toBe("22:00");
  });

  it("S271: getActiveStudyBlock ignores legacy unscoped LEVELUP_SCHEDULE_PROFILE when UID-scoped exists", () => {
    env.localStorage.setItem("LEVELUP_SCHEDULE_PROFILE", JSON.stringify({ studyBlockStart: "23:00", studyBlockEnd: "05:00" }));
    env.localStorage.setItem("levelup_active_uid", "studentB");
    const block = getActiveStudyBlock(null as any, null);
    // Should NOT inherit another user's legacy profile!
    expect(block.start).not.toBe("23:00");
  });

  it("S272: sanitizeAndHealTodos fixes NaN durationMinutes without leaving NaN in task", () => {
    const healed = sanitizeAndHealTodos<Todo>([
      { id: "nan_dur", text: "Broken Dur", completed: false, xpReward: 50, type: "Practice", durationMinutes: NaN },
    ]);
    expect(Number.isFinite(healed[0].durationMinutes)).toBe(true);
    expect(healed[0].durationMinutes).toBeGreaterThanOrEqual(15);
  });

  it("S273: sanitizeAndHealTodos preserves valid startTime even when endTime is corrupt", () => {
    const healed = sanitizeAndHealTodos<Todo>([
      { id: "bad_end", text: "Fix End", completed: false, xpReward: 50, type: "Lecture", startTime: "2026-12-23T10:00:00", endTime: "not-a-date", durationMinutes: 60 },
    ]);
    expect(healed[0].startTime).toBe("2026-12-23T10:00:00");
    expect(healed[0].endTime).toBe("2026-12-23T11:00:00");
  });

  it("S274: sanitizeAndHealTodos removes inverted endTime < startTime cleanly", () => {
    const healed = sanitizeAndHealTodos<Todo>([
      { id: "inv", text: "Inverted", completed: false, xpReward: 50, type: "Lecture", startTime: "2026-12-23T14:00:00", endTime: "2026-12-23T12:00:00", durationMinutes: 60 },
    ]);
    expect(new Date(healed[0].endTime!).getTime()).toBeGreaterThan(new Date(healed[0].startTime!).getTime());
  });

  it("S275: calculateNextAvailableStudySlot avoids overlapping existing morning task", () => {
    const existing: Todo[] = [
      { id: "e1", text: "Lec 1", completed: false, xpReward: 100, type: "Lecture", startTime: "2026-12-25T09:00:00", endTime: "2026-12-25T11:00:00", dateScheduled: "2026-12-25" },
    ];
    const slot = calculateNextAvailableStudySlot("2026-12-25", 60, existing, "09:00", "17:00");
    expect(new Date(slot!.startTime).getTime()).toBeGreaterThanOrEqual(new Date("2026-12-25T11:00:00").getTime());
  });

  it("S276: calculateNextAvailableStudySlot at 02:00 AM (3AM rollover) respects logical day for overnight block", () => {
    vi.setSystemTime(new Date(2026, 11, 23, 2, 0, 0)); // logical day 2026-12-22
    const slot = calculateNextAvailableStudySlot("2026-12-22", 60, [], "23:00", "08:00");
    expect(new Date(slot!.startTime).getTime()).toBeGreaterThanOrEqual(Date.now() - 60_000);
  });

  it("S277: realignTasksToStudyBlock preserves all tasks including duplicate IDs without silent loss", () => {
    const tasks: Todo[] = [
      { id: "dup", text: "A", completed: false, xpReward: 50, type: "Practice", durationMinutes: 60, dateScheduled: "2026-12-25" },
      { id: "dup", text: "B", completed: false, xpReward: 50, type: "Practice", durationMinutes: 60, dateScheduled: "2026-12-25" },
    ];
    const aligned = realignTasksToStudyBlock(tasks, "09:00", "17:00");
    expect(aligned).toHaveLength(2);
  });

  it("S278: realignTasksToStudyBlock must NOT stack overflowing tasks on top of each other", () => {
    const tasks: Todo[] = [
      { id: "1", text: "A", completed: false, xpReward: 50, type: "Lecture", durationMinutes: 120, dateScheduled: "2026-12-25" },
      { id: "2", text: "B", completed: false, xpReward: 50, type: "Lecture", durationMinutes: 120, dateScheduled: "2026-12-25" },
    ];
    // Narrow 2h window with 4h total work
    const aligned = realignTasksToStudyBlock(tasks, "09:00", "11:00");
    const t1End = new Date(aligned[0].endTime!).getTime();
    const t2Start = new Date(aligned[1].startTime!).getTime();
    expect(t2Start).toBeGreaterThanOrEqual(t1End);
  });

  it("S279: realignTasksToStudyBlock skips completed and deleted tasks from moving", () => {
    const tasks: Todo[] = [
      { id: "done", text: "Done", completed: true, xpReward: 50, type: "Lecture", startTime: "2026-12-25T07:00:00", endTime: "2026-12-25T08:00:00", dateScheduled: "2026-12-25" },
      { id: "del", text: "Del", completed: false, isDeleted: true, xpReward: 50, type: "Lecture", startTime: "2026-12-25T07:00:00", endTime: "2026-12-25T08:00:00", dateScheduled: "2026-12-25" },
    ];
    const aligned = realignTasksToStudyBlock(tasks, "10:00", "18:00");
    expect(aligned.find((t) => t.id === "done")?.startTime).toBe("2026-12-25T07:00:00");
    expect(aligned.find((t) => t.id === "del")?.startTime).toBe("2026-12-25T07:00:00");
  });

  it("S280: calculateNextAvailableStudySlot works on empty task list and standard 06:00-22:00 block", () => {
    const slot = calculateNextAvailableStudySlot("2026-12-28", 90, [], "06:00", "22:00");
    expect(slot!.startTime).toBe("2026-12-28T06:00:00");
    expect(slot!.endTime).toBe("2026-12-28T07:30:00");
  });

  // --- Google Calendar API Helper Edge Cases ---
  it("S281: deleteCalendarEvent returns false for local- prefixed IDs without network call", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;
    const ok = await deleteCalendarEvent("local-12345");
    expect(ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("S282: updateCalendarEventTime returns false for local- / empty IDs consistently with deleteCalendarEvent", async () => {
    // calendar.ts:740 returns true for empty/local- IDs (opposite of deleteCalendarEvent!)
    const ok = await updateCalendarEventTime("local-12345", new Date("2026-12-25T09:00:00"), new Date("2026-12-25T10:00:00"));
    expect(ok).toBe(false);
  });

  it("S283: updateCalendarEventTime rejects reversed endTime < startTime", async () => {
    const ok = await updateCalendarEventTime("real_evt_1", new Date("2026-12-25T12:00:00"), new Date("2026-12-25T10:00:00"));
    expect(ok).toBe(false);
  });

  it("S284: markCalendarEventCompleted returns false for local- IDs without network call", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;
    const ok = await markCalendarEventCompleted("local-abc", true, "Optics Lec 1");
    expect(ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("S285: markCalendarEventCompleted must NOT double-prefix '[Done] [Done] ' on already completed event", async () => {
    env.localStorage.setItem("google_access_token", "ya29.fakeTokenForTest");
    env.localStorage.setItem("google_token_expires_at", String(Date.now() + 3600_000));
    let patchedSummary = "";
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      const u = String(url);
      if (u.includes("/users/me/calendarList")) {
        return new Response(JSON.stringify({ items: [{ id: "cal_study", summary: "LevelUp Study" }] }), { status: 200 });
      }
      if (!init?.method || init.method === "GET") {
        return new Response(JSON.stringify({ id: "evt_1", summary: "[Done] Optics Lec 1" }), { status: 200 });
      }
      if (init.method === "PATCH") {
        patchedSummary = JSON.parse(init.body).summary;
        return new Response(JSON.stringify({ id: "evt_1", summary: patchedSummary }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }) as any;

    await markCalendarEventCompleted("evt_1", true, "[Done] Optics Lec 1");
    expect(patchedSummary).not.toContain("[Done] [Done]");
  });

  it("S286: createCalendarEvent with specificStartTime and no specificEndTime preserves startTime", async () => {
    const start = new Date("2026-12-28T15:30:00");
    const result = await createCalendarEvent("Optics Lec 5", 60, "Lecture", false, [], start);
    expect(result.startTime).toBe("2026-12-28T15:30:00");
    expect(result.endTime).toBe("2026-12-28T16:30:00");
  });

  it("S287: createCalendarEvent with NaN duration handles cleanly without RangeError", async () => {
    const start = new Date("2026-12-28T15:30:00");
    const end = new Date("2026-12-28T16:30:00");
    env.localStorage.setItem("google_access_token", "ya29.fakeTokenForTest");
    env.localStorage.setItem("google_token_expires_at", String(Date.now() + 3600_000));
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      const u = String(url);
      if (u.includes("/users/me/calendarList")) {
        return new Response(JSON.stringify({ items: [{ id: "cal_study", summary: "LevelUp Study" }] }), { status: 200 });
      }
      if (!init?.method || init.method === "GET") {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      const body = JSON.parse(init.body || "{}");
      return new Response(JSON.stringify({ id: "ok_1", start: body.start, end: body.end }), { status: 200 });
    }) as any;
    await expect(createCalendarEvent("Optics Lec 5", NaN, "Lecture", false, [], start, end)).resolves.toBeDefined();
  });

  it("S288: createCalendarEvent does NOT hijack an untitled/blank existing calendar event as a duplicate", async () => {
    env.localStorage.setItem("google_access_token", "ya29.fakeTokenForTest");
    env.localStorage.setItem("google_token_expires_at", String(Date.now() + 3600_000));
    let usedPatch = false;
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      const u = String(url);
      if (u.includes("/users/me/calendarList")) {
        return new Response(JSON.stringify({ items: [{ id: "cal_study", summary: "LevelUp Study" }] }), { status: 200 });
      }
      if (!init?.method || init.method === "GET") {
        return new Response(
          JSON.stringify({
            items: [{ id: "blank_evt", summary: "", start: { dateTime: "2026-12-28T15:30:00Z" }, end: { dateTime: "2026-12-28T16:30:00Z" } }],
          }),
          { status: 200 }
        );
      }
      if (init.method === "PATCH") usedPatch = true;
      if (init.method === "POST") {
        const body = JSON.parse(init.body);
        return new Response(JSON.stringify({ id: "new_evt", start: body.start, end: body.end }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }) as any;

    await createCalendarEvent("Physics Electrostatics", 60, "Lecture", false, [], new Date("2026-12-28T15:30:00Z"), new Date("2026-12-28T16:30:00Z"));
    expect(usedPatch).toBe(false);
  });

  it("S289: createGoogleTask rejects invalid Date without throwing RangeError", async () => {
    const res = await createGoogleTask("Bad Date Task", new Date("invalid"), false);
    expect(res).toBeNull();
  });

  it("S290: resetStudyCalendarCache forces fresh lookup on account switch", () => {
    expect(() => resetStudyCalendarCache()).not.toThrow();
  });
});
