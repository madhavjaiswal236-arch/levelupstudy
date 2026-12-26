// src/lib/studyBlock.ts
/**
 * Centralized Study Time Block scheduling engine.
 * Supports standard single-day schedules (e.g. 06:00 to 22:00)
 * AND full cross-midnight overnight schedules (e.g. 11:00 PM to 08:00 AM next morning)
 * ensuring all tasks are strictly and safely scheduled without date or time errors.
 */

import type { Todo } from "../context/AppContext";
import type { StudentScheduleProfile } from "./coach/student-model/profile";
import type { BacklogPlan } from "./backlog/types";
import { getActiveScheduleProfileKey, getLocalDateString } from "./utils";

export interface StudyBlockWindow {
  start: string; // "HH:mm" e.g. "23:00"
  end: string;   // "HH:mm" e.g. "08:00"
  startHour: number;
  endHour: number;
  startMinute: number;
  endMinute: number;
  totalDurationMinutes: number;
  isCrossDay: boolean;
}

/**
 * Converts a Date object to local ISO string (YYYY-MM-DDTHH:mm:ss) avoiding UTC drift.
 * Safely guards against null, undefined, or invalid Date inputs.
 */
export function formatLocalISO(date: Date): string {
  const safeDate = !date || isNaN(date.getTime()) ? new Date() : date;
  const y = safeDate.getFullYear();
  const m = String(safeDate.getMonth() + 1).padStart(2, "0");
  const d = String(safeDate.getDate()).padStart(2, "0");
  const h = String(safeDate.getHours()).padStart(2, "0");
  const min = String(safeDate.getMinutes()).padStart(2, "0");
  const s = String(safeDate.getSeconds()).padStart(2, "0");
  return `${y}-${m}-${d}T${h}:${min}:${s}`;
}

/**
 * Safely parses any date representation (YYYY-MM-DD, ISO string, etc.) into a clean 00:00:00 Date object.
 * Never throws RangeError and never produces an Invalid Date.
 */
export function parseDateKeySafely(rawKey?: string | null): Date {
  if (rawKey) {
    const match = String(rawKey).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const y = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const d = parseInt(match[3], 10);
      const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
      if (!isNaN(dt.getTime()) && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
        return dt;
      }
      // Reject impossible calendar dates (e.g. 2026-02-31, 2025-02-29) instead of letting Date silently roll them over
      const fallbackNow = new Date();
      return new Date(fallbackNow.getFullYear(), fallbackNow.getMonth(), fallbackNow.getDate(), 0, 0, 0, 0);
    }
    const directDate = new Date(rawKey);
    if (!isNaN(directDate.getTime())) {
      return new Date(directDate.getFullYear(), directDate.getMonth(), directDate.getDate(), 0, 0, 0, 0);
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

const repairDecimalMinuteISO = (val: string): string => {
  const m = val.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{1,2})\.\d+:(\d{2})(.*)$/);
  if (!m) return val;
  const [, datePart, hStr, minStr, secStr, suffix] = m;
  const totalMins = Math.round(parseInt(hStr, 10) * 60 + parseFloat(val.slice(14, val.indexOf(':', 14))));
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  void minStr;
  return `${datePart}T${hh}:${mm}:${secStr}${suffix || ""}`;
};

const coerceValidTimeString = (val: any): string | undefined => {
  if (!val) return undefined;
  if (typeof val === "object") {
    if (typeof val.toMillis === "function") {
      const ms = val.toMillis();
      return !isNaN(ms) ? formatLocalISO(new Date(ms)) : undefined;
    }
    if (typeof val.seconds === "number") {
      const d = new Date(val.seconds * 1000);
      return !isNaN(d.getTime()) ? formatLocalISO(d) : undefined;
    }
    if (val instanceof Date) {
      return !isNaN(val.getTime()) ? formatLocalISO(val) : undefined;
    }
    return undefined;
  }
  if (typeof val === "number") {
    if (isNaN(val)) return undefined;
    const d = new Date(val);
    return !isNaN(d.getTime()) ? formatLocalISO(d) : undefined;
  }
  const s = repairDecimalMinuteISO(String(val).trim());
  if (!s || s.includes("NaN") || s.toLowerCase().includes("invalid")) return undefined;
  const d = new Date(s);
  return !isNaN(d.getTime()) ? s : undefined;
};

/**
 * Automatically inspects and heals any corrupted tasks with NaN, decimal minutes, or invalid dates.
 */
export function sanitizeAndHealTodos<T extends Record<string, any>>(rawList: T[]): T[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((t: any) => {
    if (!t || typeof t !== "object") return t;
    const startTime = coerceValidTimeString(t.startTime);
    const end = coerceValidTimeString(t.endTime);
    const invalidDuration = t.durationMinutes !== undefined &&
      (!Number.isInteger(t.durationMinutes) || t.durationMinutes <= 0);
    const durationMinutes = Number.isFinite(t.durationMinutes) && t.durationMinutes > 0
      ? Math.max(15, Math.round(t.durationMinutes)) : 90;
    const endTime = startTime
      ? (end && Date.parse(end) > Date.parse(startTime) ? end
        : formatLocalISO(new Date(Date.parse(startTime) + durationMinutes * 60_000)))
      : undefined;
    const date = String(t.dateScheduled || "").slice(0, 10);
    const invalidDate = !!date && formatLocalISO(parseDateKeySafely(date)).slice(0, 10) !== date;
    if (!invalidDuration && !invalidDate && startTime === t.startTime && endTime === t.endTime) return t;
    return {
      ...t,
      startTime,
      endTime,
      dateScheduled: date && !invalidDate ? date : startTime?.slice(0, 10) || getLocalDateString(),
      durationMinutes,
    };
  });
}

function parseTimeHHMM(raw: string | undefined, fallbackH: number, fallbackM: number): { h: number; m: number; formatted: string } {
  const match = String(raw || "").trim().match(/^(\d{1,2}):(\d{1,2})/);
  const parsedH = match ? parseInt(match[1], 10) : NaN;
  const parsedM = match ? parseInt(match[2], 10) : NaN;
  const h = Number.isFinite(parsedH) && parsedH >= 0 && parsedH <= 23 ? parsedH : fallbackH;
  const m = Number.isFinite(parsedM) && parsedM >= 0 && parsedM <= 59 ? parsedM : fallbackM;
  return {
    h,
    m,
    formatted: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
  };
}

/**
 * Resolves the active study block configuration from scheduleProfile, backlogPlan, or local storage.
 */
export function getActiveStudyBlock(
  scheduleProfile?: StudentScheduleProfile | null,
  backlogPlan?: BacklogPlan | null
): StudyBlockWindow {
  const validTime = (value?: string) => /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(value || "");
  const complete = (value?: { studyBlockStart?: string; studyBlockEnd?: string } | null) =>
    validTime(value?.studyBlockStart) && validTime(value?.studyBlockEnd);
  const settings = backlogPlan?.settings;
  let source = complete(settings) ? settings : complete(scheduleProfile) ? scheduleProfile : null;
  if (!source && typeof window !== "undefined") {
    try {
      const profile = JSON.parse(localStorage.getItem(getActiveScheduleProfileKey()) || "null");
      if (complete(profile)) source = profile;
    } catch {
      // Missing or invalid scoped preferences use the default pair.
    }
  }
  const startStr = source?.studyBlockStart;
  const endStr = source?.studyBlockEnd;
  const parsedStart = parseTimeHHMM(startStr, 6, 0);
  const parsedEnd = parseTimeHHMM(endStr, 22, 0);
  const sHour = parsedStart.h;
  const sMin = parsedStart.m;
  const eHour = parsedEnd.h;
  const eMin = parsedEnd.m;

  const startTotalMins = sHour * 60 + sMin;
  let endTotalMins = eHour * 60 + eMin;
  const isCrossDay = endTotalMins <= startTotalMins;

  if (isCrossDay) {
    // Cross-midnight overnight block (e.g. 23:00 to 08:00 next day = 9 hours)
    endTotalMins += 24 * 60;
  }

  const duration = endTotalMins - startTotalMins;

  return {
    start: parsedStart.formatted,
    end: parsedEnd.formatted,
    startHour: sHour,
    endHour: eHour,
    startMinute: sMin,
    endMinute: eMin,
    totalDurationMinutes: duration,
    isCrossDay,
  };
}

/**
 * Format "HH:mm" into a friendly 12-hour string (e.g. "11:00 PM" or "08:00 AM").
 */
export function formatTime12h(timeStr?: string): string {
  if (!timeStr) return "06:00 AM";
  const [hStr, mStr] = String(timeStr).split(":");
  const parsedH = parseInt(hStr || "6", 10);
  const parsedM = parseInt((mStr || "00").slice(0, 2), 10);
  let h = Number.isFinite(parsedH) ? Math.min(23, Math.max(0, parsedH)) : 6;
  const m = String(Number.isFinite(parsedM) ? Math.min(59, Math.max(0, parsedM)) : 0).padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${String(h).padStart(2, "0")}:${m} ${ampm}`;
}

/**
 * Calculate the next free slot inside the student's study time block for a given date.
 * Fully handles multi-day overnight blocks (e.g. 11:00 PM to 08:00 AM) by utilizing
 * continuous millisecond offsets from the target date's midnight base.
 */
export function calculateNextAvailableStudySlot(
  targetDateStr: string, // YYYY-MM-DD
  durationMinutes: number = 90,
  existingTasks: Todo[] = [],
  blockStartStr: string = "06:00",
  blockEndStr: string = "22:00"
): { startTime: string; endTime: string; dateScheduled: string } | null {
  const start = parseTimeHHMM(blockStartStr, 6, 0);
  const end = parseTimeHHMM(blockEndStr, 22, 0);
  const date = parseDateKeySafely(targetDateStr);
  if (formatLocalISO(date).slice(0, 10) !== targetDateStr) return null;
  const startMs = date.setHours(start.h, start.m, 0, 0);
  if (end.h * 60 + end.m <= start.h * 60 + start.m) date.setDate(date.getDate() + 1);
  const endMs = date.setHours(end.h, end.m, 0, 0);
  const durationMs = (Number.isFinite(durationMinutes) && durationMinutes > 0
    ? Math.max(15, Math.round(durationMinutes)) : 90) * 60_000;
  // Wall-clock boundaries, elapsed durations. Yesterday's overnight interval may still be open.
  let candidate = Math.max(startMs, Math.ceil(Date.now() / 900_000) * 900_000);
  const occupied: { start: number; end: number }[] = [];
  for (const task of existingTasks) {
    if (task.isDeleted || !task.startTime) continue;
    const from = Date.parse(task.startTime);
    const until = Date.parse(task.endTime || "");
    const fallback = Number.isFinite(task.durationMinutes) && task.durationMinutes! > 0 ? task.durationMinutes! : 60;
    const to = until > from ? until : from + fallback * 60_000;
    if (to > candidate && from < endMs) occupied.push({ start: from, end: to });
  }
  occupied.sort((a, b) => a.start - b.start);
  for (const interval of occupied) {
    if (interval.end <= candidate) continue;
    if (interval.start >= candidate + durationMs) break;
    candidate = Math.ceil(interval.end / 60_000) * 60_000 + 5 * 60_000;
  }
  if (candidate + durationMs > endMs) return null;

  const startTime = formatLocalISO(new Date(candidate));
  const endTime = formatLocalISO(new Date(candidate + durationMs));
  // Preserve the instant during a repeated local hour after a daylight saving change.
  return {
    startTime: Date.parse(startTime) === candidate ? startTime : new Date(candidate).toISOString(),
    endTime: Date.parse(endTime) === candidate + durationMs ? endTime : new Date(candidate + durationMs).toISOString(),
    dateScheduled: targetDateStr,
  };
}

/**
 * Re-aligns a collection of tasks so they all fit strictly within the given study block.
 * Seamlessly handles cross-midnight overnight schedules across 2 calendar days.
 */
export function realignTasksToStudyBlock(
  tasks: Todo[],
  studyBlockStart: string = "06:00",
  studyBlockEnd: string = "22:00"
): Todo[] {
  const parsedStart = parseTimeHHMM(studyBlockStart, 6, 0);
  const parsedEnd = parseTimeHHMM(studyBlockEnd, 22, 0);
  const startTotalMins = parsedStart.h * 60 + parsedStart.m;
  let endTotalMins = parsedEnd.h * 60 + parsedEnd.m;
  if (endTotalMins <= startTotalMins) {
    endTotalMins += 24 * 60; // Spans across 2 days (overnight schedule)
  }

  const defaultTodayStr = getLocalDateString();

  // Group uncompleted tasks by scheduled date using original array index so duplicate IDs are never dropped
  const dateMap = new Map<string, number[]>();
  tasks.forEach((t, idx) => {
    if (!t.completed && !t.isDeleted) {
      let dKey = "";
      if (t.dateScheduled) {
        const match = String(t.dateScheduled).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) dKey = match[0];
      }
      if (!dKey && t.startTime) {
        const match = String(t.startTime).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) dKey = match[0];
      }
      if (!dKey) {
        dKey = defaultTodayStr;
      }
      if (!dateMap.has(dKey)) dateMap.set(dKey, []);
      dateMap.get(dKey)!.push(idx);
    }
  });

  const result: Todo[] = tasks.slice();

  let nextStart = 0;
  for (const dKey of [...dateMap.keys()].sort()) {
    const indices = dateMap.get(dKey)!;
    const baseDate = parseDateKeySafely(dKey);
    const BREAK_MINS = 10;


    indices.forEach((idx) => {
      const task = tasks[idx];
      const rawDur = Number.isFinite(task.durationMinutes) && (task.durationMinutes || 0) > 0
        ? task.durationMinutes!
        : 90;
      const durMins = Math.min(480, Math.max(15, Math.round(rawDur)));

      // Carry whole tasks into the next day's block instead of stacking overflow.
      if (durMins > endTotalMins - startTotalMins) {
        result[idx] = { ...task, startTime: undefined, endTime: undefined, calendarSynced: false };
        return;
      }
      const startDateObj = new Date(baseDate);
      startDateObj.setMinutes(startTotalMins);
      let windowEnd = new Date(baseDate);
      windowEnd.setMinutes(endTotalMins);
      while (Math.max(nextStart, startDateObj.getTime()) + durMins * 60_000 > windowEnd.getTime()) {
        baseDate.setDate(baseDate.getDate() + 1);
        startDateObj.setTime(baseDate.getTime());
        startDateObj.setMinutes(startTotalMins);
        windowEnd = new Date(baseDate);
        windowEnd.setMinutes(endTotalMins);
      }
      startDateObj.setTime(Math.max(nextStart, startDateObj.getTime()));
      const endDateObj = new Date(startDateObj.getTime() + durMins * 60_000);
      nextStart = endDateObj.getTime() + BREAK_MINS * 60_000;
      const isGenuineSynced = Boolean(
        task.calendarSynced &&
          task.calendarEventId &&
          !String(task.calendarEventId).startsWith("local-")
      );

      result[idx] = {
        ...task,
        durationMinutes: durMins,
        startTime: formatLocalISO(startDateObj),
        endTime: formatLocalISO(endDateObj),
        dateScheduled: formatLocalISO(baseDate).slice(0, 10),
        calendarSynced: isGenuineSynced,
        calendarEventId: task.calendarEventId || `local-${task.id}`,
        updatedAt: Date.now(),
      };
    });
  }

  return result;
}
