export type PassPlanId = 'pass_30d' | 'lifetime';

export type EntitlementStatus = 'loading' | 'none' | 'active' | 'expired';

export type PaidFeatureKey =
  | 'cloud_sync'
  | 'life_os'
  | 'tracker_360'
  | 'analytics'
  | 'ai_mentor';

export interface PassPlanConfig {
  id: PassPlanId;
  name: string;
  shortName: string;
  amountInr: number;
  amountPaise: number;
  compareAtInr?: number;
  durationDays: number | null;
  maxRoadmapDays: number;
  badge?: string;
  subtitle: string;
  highlights: string[];
}

export const FULL_ROADMAP_HORIZON_DAYS = 730;
export const TRIAL_ROADMAP_HORIZON_DAYS = 30;
export const PASS_30D_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
export const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export const PASS_PLANS: Record<PassPlanId, PassPlanConfig> = {
  pass_30d: {
    id: 'pass_30d',
    name: '30-Day Trial Pass',
    shortName: '30-Day Pass',
    amountInr: 9,
    amountPaise: 900,
    durationDays: 30,
    maxRoadmapDays: TRIAL_ROADMAP_HORIZON_DAYS,
    subtitle: 'One-time payment · No auto-renew',
    highlights: [
      'Everything unlocked for 30 days',
      'Multi-device Cloud Sync',
      'Desktop Life OS 2027 Workspace',
      'Analytics, Chapter Mastery & Coach',
      'Tracker 360 (up to 30-day roadmap)',
      'AI Mentor (with your own Gemini key)',
    ],
  },
  lifetime: {
    id: 'lifetime',
    name: 'Lifetime Founding Pass',
    shortName: 'Lifetime Pass',
    amountInr: 99,
    amountPaise: 9900,
    compareAtInr: 499,
    durationDays: null,
    maxRoadmapDays: FULL_ROADMAP_HORIZON_DAYS,
    badge: 'BEST VALUE',
    subtitle: 'One-time payment · Forever',
    highlights: [
      'Everything unlocked forever',
      'Full unlimited Tracker 360 roadmaps (up to 2 yrs)',
      'Multi-device Cloud Sync & Calendar sync',
      'Desktop Life OS 2027 Workspace',
      'Full Analytics, Chapter Mastery & Revision Reminders',
      'AI Mentor (with your own Gemini key)',
    ],
  },
};

export interface EntitlementRecord {
  uid?: string;
  plan: PassPlanId | 'none';
  active?: boolean;
  paidAt?: number | null;
  expiresAt?: number | null;
  paymentId?: string | null;
  orderId?: string | null;
  source?: string | null;
  verifiedAt?: number | null;
}

export interface EvaluatedEntitlement {
  status: EntitlementStatus;
  plan: PassPlanId | 'none';
  isActive: boolean;
  expiresAt: number | null;
  daysRemaining: number | null;
  paidAt: number | null;
  paymentId: string | null;
  maxRoadmapDays: number;
  offlineGrace: boolean;
}

function toFiniteMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (value && typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      return Math.round(maybe.seconds * 1000);
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function isValidPassPlanId(value: unknown): value is PassPlanId {
  return value === 'pass_30d' || value === 'lifetime';
}

export function parseEntitlementRecord(
  raw: Record<string, unknown> | null | undefined,
  uid?: string,
): EntitlementRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawPlan = raw.plan;
  const plan: PassPlanId | 'none' = isValidPassPlanId(rawPlan) ? rawPlan : 'none';
  if (plan === 'none') {
    return {
      uid,
      plan: 'none',
      active: false,
      paidAt: null,
      expiresAt: null,
      paymentId: null,
      orderId: null,
      source: null,
      verifiedAt: null,
    };
  }
  const active = raw.active === undefined ? true : raw.active === true;
  return {
    uid: typeof raw.uid === 'string' ? raw.uid : uid,
    plan,
    active,
    paidAt: toFiniteMs(raw.paidAt),
    expiresAt: toFiniteMs(raw.expiresAt),
    paymentId: typeof raw.paymentId === 'string' ? raw.paymentId : null,
    orderId: typeof raw.orderId === 'string' ? raw.orderId : null,
    source: typeof raw.source === 'string' ? raw.source : null,
    verifiedAt: toFiniteMs(raw.verifiedAt),
  };
}

export function evaluateEntitlement(
  record: EntitlementRecord | null | undefined,
  nowMs: number = Date.now(),
  options: { offlineGrace?: boolean } = {},
): EvaluatedEntitlement {
  const locked: EvaluatedEntitlement = {
    status: 'none',
    plan: 'none',
    isActive: false,
    expiresAt: null,
    daysRemaining: null,
    paidAt: null,
    paymentId: null,
    maxRoadmapDays: 0,
    offlineGrace: false,
  };

  if (!record || record.plan === 'none') {
    return locked;
  }

  // Explicit admin revocation overrides everything
  if (record.active === false) {
    return {
      ...locked,
      status: 'expired',
      plan: record.plan,
      paidAt: record.paidAt ?? null,
      expiresAt: record.expiresAt ?? null,
      paymentId: record.paymentId ?? null,
    };
  }

  if (options.offlineGrace) {
    const verifiedAt = record.verifiedAt ?? 0;
    const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
    if (!verifiedAt || verifiedAt > nowMs + MAX_CLOCK_SKEW_MS || nowMs - verifiedAt > OFFLINE_GRACE_MS) {
      return locked;
    }
  }

  if (record.plan === 'lifetime') {
    return {
      status: 'active',
      plan: 'lifetime',
      isActive: true,
      expiresAt: null,
      daysRemaining: null,
      paidAt: record.paidAt ?? null,
      paymentId: record.paymentId ?? null,
      maxRoadmapDays: FULL_ROADMAP_HORIZON_DAYS,
      offlineGrace: Boolean(options.offlineGrace),
    };
  }

  if (record.plan === 'pass_30d') {
    const expiresAt = record.expiresAt ?? null;
    if (expiresAt === null || !Number.isFinite(expiresAt)) {
      return locked;
    }
    if (expiresAt > nowMs) {
      const daysRemaining = Math.max(1, Math.ceil((expiresAt - nowMs) / (24 * 60 * 60 * 1000)));
      return {
        status: 'active',
        plan: 'pass_30d',
        isActive: true,
        expiresAt,
        daysRemaining,
        paidAt: record.paidAt ?? null,
        paymentId: record.paymentId ?? null,
        maxRoadmapDays: TRIAL_ROADMAP_HORIZON_DAYS,
        offlineGrace: Boolean(options.offlineGrace),
      };
    }
    return {
      ...locked,
      status: 'expired',
      plan: 'pass_30d',
      paidAt: record.paidAt ?? null,
      expiresAt,
      paymentId: record.paymentId ?? null,
    };
  }

  return locked;
}

/**
 * Always enforced in production builds so no accidental env toggle can disable billing.
 * In local dev/test builds only, VITE_PAYWALL_MODE=off may bypass UI locks.
 */
export function isPaywallEnforced(): boolean {
  const metaEnv = (import.meta as { env?: Record<string, unknown> })?.env;
  if (metaEnv?.PROD === true) return true;
  return metaEnv?.VITE_PAYWALL_MODE !== 'off';
}

export function canAccessFeature(
  entitlement: EvaluatedEntitlement,
  _feature: PaidFeatureKey,
  paywallEnforced: boolean = isPaywallEnforced(),
): boolean {
  if (!paywallEnforced) return true;
  return entitlement.isActive;
}

export function getMaxRoadmapDays(
  entitlement: EvaluatedEntitlement,
  paywallEnforced: boolean = isPaywallEnforced(),
): number {
  if (!paywallEnforced) return FULL_ROADMAP_HORIZON_DAYS;
  if (!entitlement.isActive) return 0;
  return entitlement.plan === 'lifetime' ? FULL_ROADMAP_HORIZON_DAYS : TRIAL_ROADMAP_HORIZON_DAYS;
}

export function computeNextEntitlement(
  existing: EntitlementRecord | null | undefined,
  purchasedPlan: PassPlanId,
  nowMs: number,
): { plan: PassPlanId; expiresAt: number | null; active: true } {
  // Never downgrade a lifetime member to a 30-day pass
  if (existing?.plan === 'lifetime' && existing.active !== false) {
    return { plan: 'lifetime', expiresAt: null, active: true };
  }
  if (purchasedPlan === 'lifetime') {
    return { plan: 'lifetime', expiresAt: null, active: true };
  }
  const currentExpiry = existing?.plan === 'pass_30d' && existing.active !== false
    ? (existing.expiresAt ?? 0)
    : 0;
  const baseMs = Math.max(nowMs, currentExpiry);
  return {
    plan: 'pass_30d',
    expiresAt: baseMs + PASS_30D_DURATION_MS,
    active: true,
  };
}

export function formatPassLabel(entitlement: EvaluatedEntitlement): string {
  if (entitlement.isActive && entitlement.plan === 'lifetime') {
    return 'Lifetime Founding Pass';
  }
  if (entitlement.isActive && entitlement.plan === 'pass_30d') {
    return entitlement.daysRemaining != null
      ? `30-Day Trial (${entitlement.daysRemaining}d left)`
      : '30-Day Trial';
  }
  if (entitlement.status === 'expired') {
    return 'Pass Expired';
  }
  return 'Free / Local Only';
}

export const SUPPORT_EMAIL = 'madhavjaiswal236@gmail.com';
export const APP_DISPLAY_NAME = 'LevelUp Study (Tracker 360)';
export const DEVELOPER_NAME = 'Madhav Jaiswal';
