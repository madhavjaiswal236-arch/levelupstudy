// src/lib/coach/student-model/knowledgeTracing.ts
/**
 * Bayesian Knowledge Tracing (BKT) Engine for Chapter Mastery.
 * Resolves Defects A4-A8:
 * - JEE-calibrated guess priors by question type (MCQ: 0.25, MULTI: 0.08, NUMERIC: 0.03, UNKNOWN: 0.15)
 * - Order-neutral evenly interleaved sequence capped at 6 observations per session
 * - Error-tag weighting (attentional slips attenuated to 0.25 weight)
 * - Multi-day mastery gate (requires >= 3 distinct days)
 */

import type { ChapterMastery, ErrorCounts, ISODate, QuestionType } from "../types";

export interface BKTParams {
  pS: number;
  pT: number;
  guess: Record<QuestionType, number>;
}

export const PRIORS: BKTParams = {
  pS: 0.10, // slip probability
  pT: 0.05, // transition probability per observation
  guess: {
    MCQ: 0.25,
    MULTI: 0.08,
    NUMERIC: 0.03,
    UNKNOWN: 0.15,
  },
};

export const P_L0 = 0.20; // initial prior mastery
export const MAX_OBS = 6; // maximum BKT observations per session to avoid single-session saturation

export const TIER_W: Record<number, number> = {
  1: 0.7, // Concept level
  2: 1.0, // JEE Main PYQ
  3: 1.1, // JEE Advanced
};

export const TAG_W = {
  KNOWLEDGE_DEFICIT: 1.0,
  TRANSFER_FAILURE: 0.9,
  PROCEDURAL_FLAW: 0.6,
  ATTENTIONAL_SLIP: 0.25, // Attentional slip is an execution slip, not lack of mastery
};

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

function posterior(
  p: number,
  correct: boolean,
  pS: number,
  pG: number,
): number {
  const num = correct ? p * (1 - pS) : p * pS;
  const den = correct ? num + (1 - p) * pG : num + (1 - p) * (1 - pG);
  return den > 0 ? num / den : p;
}

// Evenly interleaved, order-neutral sequence; at most MAX_OBS observations per session
export function buildSequence(
  attempted: number,
  correct: number,
): boolean[] {
  const safeAttempted = Number.isFinite(attempted) ? Math.max(0, Math.floor(attempted)) : 0;
  const safeCorrect = Number.isFinite(correct)
    ? clamp(Math.floor(correct), 0, safeAttempted)
    : 0;
  const m = Math.min(safeAttempted, MAX_OBS);
  if (m <= 0) return [];
  const wrong = clamp(m - Math.round((m * safeCorrect) / safeAttempted), 0, m);
  const seq: boolean[] = [];

  for (let i = 0; i < m; i++) {
    const isWrong =
      Math.floor(((i + 1) * wrong) / m) > Math.floor((i * wrong) / m);
    seq.push(!isWrong);
  }
  return seq;
}

function wrongWeight(
  tags: Partial<ErrorCounts> | undefined,
  wrongTotal: number,
): number {
  const safeWrongTotal = Number.isFinite(wrongTotal) ? Math.max(0, Math.floor(wrongTotal)) : 0;
  if (!tags || safeWrongTotal <= 0) return 1.0;
  let tagged = 0;
  let sum = 0;

  (Object.keys(TAG_W) as (keyof typeof TAG_W)[]).forEach((k) => {
    const rawCount = tags[k];
    const safeCount = Number.isFinite(rawCount) ? Math.max(0, Math.floor(rawCount as number)) : 0;
    const n = Math.min(safeCount, safeWrongTotal - tagged);
    tagged += n;
    sum += n * TAG_W[k];
  });

  return (sum + (safeWrongTotal - tagged) * 1.0) / safeWrongTotal; // untagged counts as full deficit
}

export function updateChapter(
  prev: ChapterMastery | null,
  key: string,
  s: {
    date: ISODate;
    attempted: number;
    correct: number;
    questionType?: QuestionType;
    tier?: 1 | 2 | 3;
    errorCounts?: Partial<ErrorCounts>;
  },
  params: BKTParams = PRIORS,
): ChapterMastery {
  const [sub, ...chapParts] = key.split(":");
  const chap = chapParts.join(":");

  const base: ChapterMastery = prev ?? {
    key,
    subject: sub || "Physics",
    chapter: chap || key,
    pL: P_L0,
    evidenceCount: 0,
    distinctDays: 0,
    halfLifeDays: 1.6,
    lastRetrievalDate: null,
    errorTotals: {
      KNOWLEDGE_DEFICIT: 0,
      PROCEDURAL_FLAW: 0,
      ATTENTIONAL_SLIP: 0,
      TRANSFER_FAILURE: 0,
    },
  };

  const safeAttempted = Number.isFinite(s.attempted) ? Math.max(0, Math.floor(s.attempted)) : 0;
  if (safeAttempted <= 0) return base;
  const safeCorrect = Number.isFinite(s.correct)
    ? clamp(Math.floor(s.correct), 0, safeAttempted)
    : 0;

  const pG = params.guess[s.questionType ?? "UNKNOWN"] ?? 0.15;
  const tierW = TIER_W[s.tier ?? 2] ?? 1.0;
  const wW = wrongWeight(s.errorCounts, safeAttempted - safeCorrect);

  const wrongTotal = safeAttempted - safeCorrect;
  const startP = Number.isFinite(base.pL) ? clamp(base.pL, 0.01, 0.99) : P_L0;
  let p = startP;
  for (const ok of buildSequence(safeAttempted, safeCorrect)) {
    const post = posterior(p, ok, params.pS, pG);
    const w = Math.min(1.1, tierW * (ok ? 1 : wW));
    const blended = p + w * (post - p);
    p = ok
      ? clamp(blended + (1 - blended) * params.pT, 0.01, 0.99)
      : clamp(blended, 0.01, 0.99);
  }
  if (safeCorrect === 0 && p > startP) {
    p = startP;
  }

  const totals = { ...base.errorTotals };
  let addedErrors = 0;
  (Object.keys(totals) as (keyof ErrorCounts)[]).forEach((k) => {
    const rawAdd = s.errorCounts?.[k];
    const safeAdd = Number.isFinite(rawAdd) ? Math.max(0, Math.floor(rawAdd as number)) : 0;
    const allowedAdd = Math.max(0, Math.min(safeAdd, wrongTotal - addedErrors));
    addedErrors += allowedAdd;
    totals[k] = (Number.isFinite(totals[k]) ? totals[k] : 0) + allowedAdd;
  });

  const dateKey = String(s.date || "").slice(0, 10);
  const existingSeen = Array.isArray((base as any)._seenDates)
    ? ((base as any)._seenDates as string[])
    : base.lastRetrievalDate
    ? [String(base.lastRetrievalDate).slice(0, 10)]
    : [];
  const seenSet = new Set(existingSeen.filter(Boolean));
  const isNewDay = Boolean(dateKey && !seenSet.has(dateKey));
  if (dateKey) seenSet.add(dateKey);
  const updatedSeenDates = Array.from(seenSet).slice(-180);

  return {
    ...base,
    pL: Math.round(p * 1000) / 1000,
    evidenceCount: (Number.isFinite(base.evidenceCount) ? base.evidenceCount : 0) + Math.min(safeAttempted, MAX_OBS),
    distinctDays: (Number.isFinite(base.distinctDays) ? base.distinctDays : 0) + (isNewDay ? 1 : 0),
    lastRetrievalDate: s.date,
    errorTotals: totals,
    ...({ _seenDates: updatedSeenDates } as Record<string, unknown>),
  };
}
