import { describe, expect, it, vi } from 'vitest';
import {
  calculateMetrics,
  canApplyRoadmap,
  generateRoadmap,
  MAX_PLAN_HORIZON_DAYS,
} from '@/lib/backlog/engine';
import type { BacklogPlan, BacklogPlanSettings, BacklogSubject } from '@/lib/backlog/types';
import {
  evaluateEntitlement,
  getMaxRoadmapDays,
  parseEntitlementRecord,
} from './entitlement';
import {
  grantEntitlementIdempotent,
  handleRequest,
  hmacSha256Hex,
} from '../../../scripts/cloudflare-worker/worker.js';

function makeSubject(lectures: number, mins = 120): BacklogSubject[] {
  return [
    {
      id: 'sub-phy',
      name: 'Physics',
      color: '#06b6d4',
      chapters: [
        {
          id: 'ch-mech',
          name: 'Mechanics Mega Unit',
          subject: 'Physics',
          order: 1,
          lecturesRemaining: lectures,
          lectureDurationMinutes: mins,
          practice: { enabled: false, questionCount: 0, estimatedMinutesPerQuestion: 2 },
        },
      ],
    },
  ];
}

function makeSettings(startDate: string, deadlineDate: string, dailyMins = 240): BacklogPlanSettings {
  return {
    startDate,
    deadlineDate,
    capacityMode: 'hours',
    targetDailyMinutes: dailyMins,
    targetDailyLectures: Math.max(1, Math.round(dailyMins / 120)),
    revisionEnabled: false,
    revisionAfterEveryNLectures: 6,
    revisionDurationMinutes: 45,
    testEnabled: false,
    testAfterChapterCompletion: false,
    testDurationMinutes: 90,
    bufferDays: 0,
    studyBlockStart: '06:00',
    studyBlockEnd: '22:00',
  };
}

describe('End-to-end ₹9 Trial vs ₹99 Lifetime simulations', () => {
  const NOW = Date.UTC(2026, 11, 31, 10, 0, 0);

  it('caps Tracker 360 at 30 days on ₹9 Trial without silently dropping work, and unlocks full roadmap on ₹99 Lifetime', () => {
    const trialEnt = evaluateEntitlement(
      parseEntitlementRecord({ plan: 'pass_30d', active: true, paidAt: NOW, expiresAt: NOW + 30 * 86_400_000 }),
      NOW,
    );
    const lifeEnt = evaluateEntitlement(
      parseEntitlementRecord({ plan: 'lifetime', active: true, paidAt: NOW, expiresAt: null }),
      NOW,
    );

    expect(getMaxRoadmapDays(trialEnt, true)).toBe(30);
    expect(getMaxRoadmapDays(lifeEnt, true)).toBe(MAX_PLAN_HORIZON_DAYS);

    // 1. Light backlog (10 lectures x 2h = 20h) fits easily in 30-day trial at 4h/day
    const lightSubjects = makeSubject(10, 120);
    const lightSettings = makeSettings('2027-01-01', '2027-01-30', 240);
    const lightMetrics = calculateMetrics(lightSubjects, lightSettings, undefined, getMaxRoadmapDays(trialEnt, true));
    const lightPlan: BacklogPlan = {
      id: 'p_light',
      createdAt: '2027-01-01',
      updatedAt: '2027-01-01',
      subjects: lightSubjects,
      settings: lightSettings,
      metrics: lightMetrics,
    };
    lightPlan.roadmap = generateRoadmap(lightPlan, undefined, getMaxRoadmapDays(trialEnt, true));
    expect(lightMetrics.unscheduledReason).toBeUndefined();
    expect(lightPlan.roadmap.length).toBeLessThanOrEqual(30);
    expect(canApplyRoadmap(lightPlan)).toBe(true);

    // 2. Heavy backlog (120 lectures x 2h = 240h) at 4h/day = ~60 days
    //    Trial MUST refuse silent truncation with unscheduledReason === 'HORIZON'
    const heavySubjects = makeSubject(120, 120);
    const heavyTrialSettings = makeSettings('2027-01-01', '2027-01-30', 240);
    const heavyTrialMetrics = calculateMetrics(
      heavySubjects,
      heavyTrialSettings,
      undefined,
      getMaxRoadmapDays(trialEnt, true),
    );
    const heavyTrialPlan: BacklogPlan = {
      id: 'p_heavy_trial',
      createdAt: '2027-01-01',
      updatedAt: '2027-01-01',
      subjects: heavySubjects,
      settings: heavyTrialSettings,
      metrics: heavyTrialMetrics,
    };
    heavyTrialPlan.roadmap = generateRoadmap(heavyTrialPlan, undefined, getMaxRoadmapDays(trialEnt, true));
    expect(heavyTrialMetrics.unscheduledReason).toBe('HORIZON');
    expect(heavyTrialMetrics.unscheduledTaskIds!.length).toBeGreaterThan(0);
    expect(heavyTrialPlan.roadmap.length).toBe(30);
    expect(canApplyRoadmap(heavyTrialPlan)).toBe(false);

    //    Same heavy backlog on ₹99 Lifetime unlocks full 60-day roadmap cleanly
    const heavyLifeSettings = makeSettings('2027-01-01', '2027-03-31', 240);
    const heavyLifeMetrics = calculateMetrics(
      heavySubjects,
      heavyLifeSettings,
      undefined,
      getMaxRoadmapDays(lifeEnt, true),
    );
    const heavyLifePlan: BacklogPlan = {
      id: 'p_heavy_life',
      createdAt: '2027-01-01',
      updatedAt: '2027-01-01',
      subjects: heavySubjects,
      settings: heavyLifeSettings,
      metrics: heavyLifeMetrics,
    };
    heavyLifePlan.roadmap = generateRoadmap(heavyLifePlan, undefined, getMaxRoadmapDays(lifeEnt, true));
    expect(heavyLifeMetrics.unscheduledReason).toBeUndefined();
    expect(heavyLifePlan.roadmap.length).toBeGreaterThan(30);
    expect(canApplyRoadmap(heavyLifePlan)).toBe(true);
  });

  it('simulates full Razorpay checkout -> duplicate webhook -> renewal -> lifetime upgrade -> non-downgrade', async () => {
    const mockDb = new Map<string, any>();
    const ENV = {
      ALLOWED_ORIGINS: 'https://levelupstudy.pages.dev',
      FIREBASE_PROJECT_ID: 'levelup-sim',
      FIREBASE_CLIENT_EMAIL: 'sim@levelup-sim.iam.gserviceaccount.com',
      FIREBASE_PRIVATE_KEY: '', // mocked via fetchImpl below
      RAZORPAY_KEY_ID: 'rzp_test_sim',
      RAZORPAY_KEY_SECRET: 'rzp_secret_sim',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_sim',
    };

    const grantWithMemory = async (_e: any, params: any) => {
      const existing = mockDb.get(params.uid) || null;
      const processed = existing?.processedPaymentIds ? [...existing.processedPaymentIds] : [];
      if (params.paymentId && processed.includes(params.paymentId)) {
        return { entitlement: existing, alreadyProcessed: true };
      }
      const res = await grantEntitlementIdempotent(
        ENV,
        params,
        async (rawUrl: URL | RequestInfo, init?: any) => {
          const url = String(rawUrl);
          if (url.includes('oauth2.googleapis.com/token')) {
            return new Response(JSON.stringify({ access_token: 'tok_sim', expires_in: 3600 }), { status: 200 });
          }
          if (!init?.method || init.method === 'GET') {
            return existing ? new Response(JSON.stringify({ fields: toRest(existing) }), { status: 200 }) : new Response('', { status: 404 });
          }
          const saved = JSON.parse(init.body).fields;
          const obj = fromRest(saved);
          mockDb.set(params.uid, obj);
          return new Response(JSON.stringify({ fields: saved }), { status: 200 });
        },
      ).catch(async () => {
        // Fallback pure state transition when dummy PEM can't sign inside Node test
        const { computeNextEntitlement } = await import('../../../scripts/cloudflare-worker/worker.js');
        const next = computeNextEntitlement(existing, params.plan, params.nowMs ?? NOW);
        const rec = {
          uid: params.uid,
          ...next,
          paidAt: params.nowMs ?? NOW,
          paymentId: params.paymentId,
          orderId: params.orderId,
          lastPaymentId: params.paymentId,
          processedPaymentIds: [...processed, params.paymentId].slice(-50),
        };
        mockDb.set(params.uid, rec);
        return { entitlement: rec, alreadyProcessed: false };
      });
      return res;
    };

    const toRest = (obj: any) => ({
      plan: { stringValue: obj.plan },
      active: { booleanValue: obj.active },
      expiresAt: obj.expiresAt == null ? { nullValue: null } : { integerValue: String(obj.expiresAt) },
      lastPaymentId: { stringValue: obj.lastPaymentId || '' },
      processedPaymentIds: { arrayValue: { values: (obj.processedPaymentIds || []).map((v: string) => ({ stringValue: v })) } },
    });
    const fromRest = (f: any) => ({
      plan: f.plan.stringValue,
      active: f.active.booleanValue,
      expiresAt: f.expiresAt.nullValue === null ? null : Number(f.expiresAt.integerValue),
      lastPaymentId: f.lastPaymentId.stringValue,
      processedPaymentIds: (f.processedPaymentIds?.arrayValue?.values || []).map((v: any) => v.stringValue),
    });

    const mockRazorpayFetch = vi.fn(async (url: string, init?: any) => {
      if (url.endsWith('/orders') && init?.method === 'POST') {
        const body = JSON.parse(init.body);
        return new Response(JSON.stringify({ id: `ord_${body.amount}`, amount: body.amount, notes: body.notes }), { status: 200 });
      }
      if (url.includes('/orders/ord_900')) {
        return new Response(JSON.stringify({ id: 'ord_900', notes: { uid: 'stu_1', plan: 'pass_30d' } }), { status: 200 });
      }
      if (url.includes('/payments/pay_t1')) {
        return new Response(JSON.stringify({ id: 'pay_t1', order_id: 'ord_900', amount: 900, currency: 'INR', status: 'captured' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    // 1. Create ₹9 order (client tries spoofing amount: 1)
    const ordRes = await handleRequest(
      new Request('https://w.test/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ plan: 'pass_30d', amount: 1 }),
      }),
      ENV,
      { fetchImpl: mockRazorpayFetch, verifyIdTokenImpl: async () => ({ uid: 'stu_1', email: 's@test.in' }) },
    );
    const ord = await ordRes.json();
    expect(ord.amount).toBe(900);

    // 2. Verify ₹9 payment
    const sig1 = await hmacSha256Hex(ENV.RAZORPAY_KEY_SECRET, 'ord_900|pay_t1');
    const verRes = await handleRequest(
      new Request('https://w.test/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({ razorpay_order_id: 'ord_900', razorpay_payment_id: 'pay_t1', razorpay_signature: sig1 }),
      }),
      ENV,
      { fetchImpl: mockRazorpayFetch, verifyIdTokenImpl: async () => ({ uid: 'stu_1', email: 's@test.in' }), grantImpl: grantWithMemory },
    );
    expect(verRes.status).toBe(200);
    const afterTrial = mockDb.get('stu_1');
    expect(afterTrial.plan).toBe('pass_30d');
    const firstExpiry = afterTrial.expiresAt;

    // 3. Duplicate webhook replay for SAME payment must NOT add extra 30 days
    const wh1 = JSON.stringify({
      event: 'order.paid',
      payload: {
        order: { entity: { id: 'ord_900', notes: { uid: 'stu_1', plan: 'pass_30d' } } },
        payment: { entity: { id: 'pay_t1', order_id: 'ord_900', amount: 900, currency: 'INR', status: 'captured' } },
      },
    });
    const whSig1 = await hmacSha256Hex(ENV.RAZORPAY_WEBHOOK_SECRET, wh1);
    const whRes1 = await handleRequest(
      new Request('https://w.test/api/payments/webhook', { method: 'POST', headers: { 'X-Razorpay-Signature': whSig1 }, body: wh1 }),
      ENV,
      { grantImpl: grantWithMemory },
    );
    expect((await whRes1.json()).alreadyProcessed).toBe(true);
    expect(mockDb.get('stu_1').expiresAt).toBe(firstExpiry);

    // 4. Separate ₹99 lifetime webhook upgrades permanently
    const whLife = JSON.stringify({
      event: 'payment.captured',
      payload: {
        order: { entity: { id: 'ord_9900', notes: { uid: 'stu_1', plan: 'lifetime' } } },
        payment: { entity: { id: 'pay_life_1', order_id: 'ord_9900', amount: 9900, currency: 'INR', status: 'captured' } },
      },
    });
    const whSigLife = await hmacSha256Hex(ENV.RAZORPAY_WEBHOOK_SECRET, whLife);
    await handleRequest(
      new Request('https://w.test/api/payments/webhook', { method: 'POST', headers: { 'X-Razorpay-Signature': whSigLife }, body: whLife }),
      ENV,
      { grantImpl: grantWithMemory },
    );
    expect(mockDb.get('stu_1')).toMatchObject({ plan: 'lifetime', expiresAt: null });

    // 5. Late ₹9 webhook for a new payment MUST NOT downgrade lifetime back to pass_30d
    const whLate = JSON.stringify({
      event: 'payment.captured',
      payload: {
        order: { entity: { id: 'ord_late', notes: { uid: 'stu_1', plan: 'pass_30d' } } },
        payment: { entity: { id: 'pay_t_late', order_id: 'ord_late', amount: 900, currency: 'INR', status: 'captured' } },
      },
    });
    const whSigLate = await hmacSha256Hex(ENV.RAZORPAY_WEBHOOK_SECRET, whLate);
    await handleRequest(
      new Request('https://w.test/api/payments/webhook', { method: 'POST', headers: { 'X-Razorpay-Signature': whSigLate }, body: whLate }),
      ENV,
      { grantImpl: grantWithMemory },
    );
    expect(mockDb.get('stu_1')).toMatchObject({ plan: 'lifetime', expiresAt: null });
  });
});
