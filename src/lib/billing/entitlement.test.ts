import { describe, expect, it } from 'vitest';
import {
  PASS_PLANS,
  PASS_30D_DURATION_MS,
  OFFLINE_GRACE_MS,
  FULL_ROADMAP_HORIZON_DAYS,
  TRIAL_ROADMAP_HORIZON_DAYS,
  parseEntitlementRecord,
  evaluateEntitlement,
  canAccessFeature,
  getMaxRoadmapDays,
  computeNextEntitlement,
  formatPassLabel,
} from './entitlement';

describe('billing entitlement rules', () => {
  const NOW = Date.UTC(2026, 11, 31, 10, 0, 0);

  it('locks flat pricing at Rs 9 (30d trial, 30d roadmap) and Rs 99 (lifetime, full roadmap)', () => {
    expect(PASS_PLANS.pass_30d.amountInr).toBe(9);
    expect(PASS_PLANS.pass_30d.amountPaise).toBe(900);
    expect(PASS_PLANS.pass_30d.maxRoadmapDays).toBe(TRIAL_ROADMAP_HORIZON_DAYS);
    expect(PASS_PLANS.lifetime.amountInr).toBe(99);
    expect(PASS_PLANS.lifetime.amountPaise).toBe(9900);
    expect(PASS_PLANS.lifetime.maxRoadmapDays).toBe(FULL_ROADMAP_HORIZON_DAYS);
    expect(PASS_PLANS.lifetime.compareAtInr).toBe(499);
  });

  it('fails closed for null, missing, unknown, or revoked entitlements', () => {
    expect(evaluateEntitlement(null, NOW).isActive).toBe(false);
    expect(evaluateEntitlement(parseEntitlementRecord({ plan: 'vip' }), NOW).isActive).toBe(false);
    expect(evaluateEntitlement(parseEntitlementRecord({ plan: 'pass_30d' }), NOW).isActive).toBe(false);
    expect(evaluateEntitlement(parseEntitlementRecord({ plan: 'lifetime', active: false }), NOW)).toMatchObject({
      isActive: false,
      status: 'expired',
    });
  });

  it('grants active access and 30-day roadmap cap for valid pass_30d, then expires cleanly', () => {
    const rec = parseEntitlementRecord({
      plan: 'pass_30d',
      active: true,
      paidAt: NOW - 1000,
      expiresAt: NOW + 10 * 24 * 60 * 60 * 1000,
      paymentId: 'pay_123',
    });
    const active = evaluateEntitlement(rec, NOW);
    expect(active.isActive).toBe(true);
    expect(active.status).toBe('active');
    expect(active.daysRemaining).toBe(10);
    expect(getMaxRoadmapDays(active, true)).toBe(30);
    expect(canAccessFeature(active, 'cloud_sync', true)).toBe(true);
    expect(canAccessFeature(active, 'life_os', true)).toBe(true);
    expect(canAccessFeature(active, 'tracker_360', true)).toBe(true);
    expect(canAccessFeature(active, 'analytics', true)).toBe(true);
    expect(formatPassLabel(active)).toBe('30-Day Trial (10d left)');

    // At exact expiry boundary, must lock
    const expired = evaluateEntitlement(rec, rec!.expiresAt!);
    expect(expired.isActive).toBe(false);
    expect(expired.status).toBe('expired');
    expect(getMaxRoadmapDays(expired, true)).toBe(0);
    expect(canAccessFeature(expired, 'analytics', true)).toBe(false);
  });

  it('grants unlimited access and full roadmap horizon for lifetime', () => {
    const rec = parseEntitlementRecord({
      plan: 'lifetime',
      active: true,
      paidAt: NOW,
      expiresAt: null,
      paymentId: 'pay_life',
    });
    const active = evaluateEntitlement(rec, NOW + 10 * 365 * 24 * 60 * 60 * 1000);
    expect(active.isActive).toBe(true);
    expect(active.daysRemaining).toBeNull();
    expect(getMaxRoadmapDays(active, true)).toBe(FULL_ROADMAP_HORIZON_DAYS);
    expect(formatPassLabel(active)).toBe('Lifetime Founding Pass');
  });

  it('enforces 7-day offline grace ceiling and rejects stale cached entitlements', () => {
    const fresh = parseEntitlementRecord({
      plan: 'lifetime',
      active: true,
      verifiedAt: NOW - OFFLINE_GRACE_MS + 1000,
    });
    expect(evaluateEntitlement(fresh, NOW, { offlineGrace: true }).isActive).toBe(true);

    const stale = parseEntitlementRecord({
      plan: 'lifetime',
      active: true,
      verifiedAt: NOW - OFFLINE_GRACE_MS - 1000,
    });
    expect(evaluateEntitlement(stale, NOW, { offlineGrace: true }).isActive).toBe(false);
  });

  it('never downgrades lifetime to pass_30d and stacks renewing 30-day passes', () => {
    const life = parseEntitlementRecord({ plan: 'lifetime', active: true });
    expect(computeNextEntitlement(life, 'pass_30d', NOW)).toEqual({
      plan: 'lifetime',
      expiresAt: null,
      active: true,
    });

    const active30 = parseEntitlementRecord({
      plan: 'pass_30d',
      active: true,
      expiresAt: NOW + 5 * 24 * 60 * 60 * 1000,
    });
    const renewed = computeNextEntitlement(active30, 'pass_30d', NOW);
    expect(renewed.plan).toBe('pass_30d');
    expect(renewed.expiresAt).toBe(active30!.expiresAt! + PASS_30D_DURATION_MS);

    const upgraded = computeNextEntitlement(active30, 'lifetime', NOW);
    expect(upgraded).toEqual({ plan: 'lifetime', expiresAt: null, active: true });
  });
});
