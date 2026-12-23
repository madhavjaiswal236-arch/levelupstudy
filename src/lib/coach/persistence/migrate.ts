// src/lib/coach/persistence/migrate.ts
/**
 * Pure migration pipelines for persistent mentor engine state.
 */

import { CURRENT_SCHEMA_VERSION, VersionedMentorState, validateSanityBounds } from "./schema";

export function createDefaultMentorState(): VersionedMentorState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    lastUpdated: new Date().toISOString(),
    chapterMasteries: {},
    outcomeHistory: [],
    scheduleProfile: {
      Sunday: "FULL_STUDY_DAY",
      Monday: "SCHOOL_DAY",
      Tuesday: "SCHOOL_DAY",
      Wednesday: "SCHOOL_DAY",
      Thursday: "SCHOOL_DAY",
      Friday: "SCHOOL_DAY",
      Saturday: "FULL_STUDY_DAY",
    },
    quarantinedRecords: [],
  };
}

export function migrateMentorState(rawState: any): VersionedMentorState {
  if (!rawState || typeof rawState !== "object") {
    return createDefaultMentorState();
  }

  let state: VersionedMentorState = {
    schemaVersion: Number(rawState.schemaVersion) || 1,
    lastUpdated: rawState.lastUpdated || new Date().toISOString(),
    chapterMasteries: rawState.chapterMasteries || {},
    outcomeHistory: Array.isArray(rawState.outcomeHistory) ? rawState.outcomeHistory : [],
    scheduleProfile: rawState.scheduleProfile || {
      Sunday: "FULL_STUDY_DAY",
      Monday: "SCHOOL_DAY",
      Tuesday: "SCHOOL_DAY",
      Wednesday: "SCHOOL_DAY",
      Thursday: "SCHOOL_DAY",
      Friday: "SCHOOL_DAY",
      Saturday: "FULL_STUDY_DAY",
    },
    quarantinedRecords: Array.isArray(rawState.quarantinedRecords) ? rawState.quarantinedRecords : [],
  };

  // Step 1: Migrate v1 -> v2 (and defensively sanitize finite numerics on every load — FORT-014)
  const sanitizedMasteries: Record<string, any> = {};
  for (const [key, val] of Object.entries(state.chapterMasteries || {})) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (val && typeof val === "object") {
      const rawPL = Number((val as any).pL);
      const rawEv = Number((val as any).evidenceCount);
      const rawDays = Number((val as any).distinctDays);
      const rawHalfLife = Number((val as any).halfLifeDays);
      const [keySub, ...keyChapParts] = key.split(":");
      const inferredChapter = keyChapParts.join(":");
      sanitizedMasteries[key] = {
        key,
        subject: typeof (val as any).subject === "string" && (val as any).subject.trim()
          ? (val as any).subject.trim()
          : (keySub || "Physics"),
        chapter: typeof (val as any).chapter === "string" && (val as any).chapter.trim()
          ? (val as any).chapter.trim()
          : (inferredChapter || key),
        pL: Math.min(0.99, Math.max(0.01, Number.isFinite(rawPL) ? rawPL : 0.2)),
        evidenceCount: Number.isFinite(rawEv) ? Math.max(0, Math.floor(rawEv)) : 0,
        distinctDays: Number.isFinite(rawDays) ? Math.max(0, Math.floor(rawDays)) : 0,
        halfLifeDays: Math.min(90, Math.max(1, Number.isFinite(rawHalfLife) ? rawHalfLife : 1.6)),
        lastRetrievalDate: typeof (val as any).lastRetrievalDate === "string" ? (val as any).lastRetrievalDate : null,
        errorTotals: (val as any).errorTotals || {
          KNOWLEDGE_DEFICIT: 0,
          PROCEDURAL_FLAW: 0,
          ATTENTIONAL_SLIP: 0,
          TRANSFER_FAILURE: 0,
        },
      };
    }
  }
  state.chapterMasteries = sanitizedMasteries;
  if (state.schemaVersion < 2) {
    state.schemaVersion = 2;
  }

  return state;
}

export function sanitizeHistoryArray(history: any[]): { clean: any[]; quarantined: any[] } {
  const clean: any[] = [];
  const quarantined: any[] = [];

  for (const item of Array.isArray(history) ? history : []) {
    if (!item || typeof item !== "object") {
      quarantined.push({
        reason: "Null or non-object history entry",
        payload: item ?? null,
        timestamp: new Date().toISOString(),
      });
      continue;
    }
    const sanity = validateSanityBounds({
      hours: item.hoursStudied ?? item.hours,
      sleep: item.sleepTime ?? item.sleep,
      screen: item.screenTime ?? item.screen,
      attempted: item.attempted,
      correct: item.correct,
    });

    if (sanity.valid) {
      clean.push(item);
    } else {
      quarantined.push({
        reason: sanity.reason || "Sanity bound violation",
        payload: item,
        timestamp: new Date().toISOString(),
      });
    }
  }

  return { clean, quarantined };
}
