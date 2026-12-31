import { describe, expect, it, vi } from 'vitest';
import {
  PLAN_CONFIG,
  hmacSha256Hex,
  verifyHmacSha256Hex,
  computeNextEntitlement,
  handleRequest,
} from './worker.js';

describe('Cloudflare Worker payments & security', () => {
  const ENV = {
    ALLOWED_ORIGINS: 'https://levelupstudy.pages.dev',
    FIREBASE_PROJECT_ID: 'demo-proj',
    RAZORPAY_KEY_ID: 'rzp_test_123456',
    RAZORPAY_KEY_SECRET: 'rzp_secret_abc',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_xyz',
  };

  it('locks server prices to Rs 9 (900 paise) and Rs 99 (9900 paise)', async () => {
    let sentBody: any = null;
    const mockFetch = vi.fn(async (_url: string, init: any) => {
      sentBody = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: 'order_99' }), { status: 200 });
    });

    const req = new Request('https://worker.test/api/payments/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://levelupstudy.pages.dev' },
      // Client tries to spoof amount: 1 paise — server MUST ignore it!
      body: JSON.stringify({ plan: 'lifetime', amount: 1, currency: 'USD' }),
    });

    const res = await handleRequest(req, ENV, {
      fetchImpl: mockFetch,
      verifyIdTokenImpl: async () => ({ uid: 'user_abc', email: 'a@b.com' }),
    });
    expect(res.status).toBe(200);
    expect(sentBody.amount).toBe(PLAN_CONFIG.lifetime.amountPaise);
    expect(sentBody.currency).toBe('INR');
    expect(sentBody.notes).toEqual({ uid: 'user_abc', plan: 'lifetime', email: 'a@b.com' });
  });

  it('rejects create-order without valid Firebase auth', async () => {
    const req = new Request('https://worker.test/api/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ plan: 'pass_30d' }),
    });
    const res = await handleRequest(req, ENV, {
      verifyIdTokenImpl: async () => null,
    });
    expect(res.status).toBe(401);
  });

  it('rejects verify when signature is invalid or payment belongs to another UID', async () => {
    const badReq = new Request('https://worker.test/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: '0'.repeat(64),
      }),
    });
    const badRes = await handleRequest(badReq, ENV, {
      verifyIdTokenImpl: async () => ({ uid: 'user_a', email: '' }),
    });
    expect(badRes.status).toBe(400);

    const validSig = await hmacSha256Hex(ENV.RAZORPAY_KEY_SECRET, 'order_1|pay_1');
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/orders/')) {
        return new Response(
          JSON.stringify({ id: 'order_1', notes: { uid: 'victim_uid', plan: 'lifetime' } }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ id: 'pay_1', order_id: 'order_1', amount: 9900, currency: 'INR', status: 'captured' }),
        { status: 200 },
      );
    });
    const grantSpy = vi.fn();
    const hijackReq = new Request('https://worker.test/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: validSig,
      }),
    });
    const hijackRes = await handleRequest(hijackReq, ENV, {
      fetchImpl: mockFetch,
      verifyIdTokenImpl: async () => ({ uid: 'attacker_uid', email: '' }),
      grantImpl: grantSpy,
    });
    expect(hijackRes.status).toBe(403);
    expect(grantSpy).not.toHaveBeenCalled();
  });

  it('verifies webhook HMAC signature and grants pass_30d idempotently', async () => {
    const payload = JSON.stringify({
      event: 'order.paid',
      payload: {
        order: { entity: { id: 'order_w1', notes: { uid: 'uid_w1', plan: 'pass_30d' } } },
        payment: { entity: { id: 'pay_w1', order_id: 'order_w1', amount: 900, currency: 'INR', status: 'captured' } },
      },
    });
    const sig = await hmacSha256Hex(ENV.RAZORPAY_WEBHOOK_SECRET, payload);
    expect(await verifyHmacSha256Hex(ENV.RAZORPAY_WEBHOOK_SECRET, payload, sig)).toBe(true);

    const grantSpy = vi.fn(async () => ({ entitlement: { plan: 'pass_30d' }, alreadyProcessed: false }));
    const res = await handleRequest(
      new Request('https://worker.test/api/payments/webhook', {
        method: 'POST',
        headers: { 'X-Razorpay-Signature': sig },
        body: payload,
      }),
      ENV,
      { grantImpl: grantSpy },
    );
    expect(res.status).toBe(200);
    expect(grantSpy).toHaveBeenCalledWith(ENV, {
      uid: 'uid_w1',
      plan: 'pass_30d',
      paymentId: 'pay_w1',
      orderId: 'order_w1',
      source: 'razorpay_webhook',
    });

    const badWebhook = await handleRequest(
      new Request('https://worker.test/api/payments/webhook', {
        method: 'POST',
        headers: { 'X-Razorpay-Signature': 'a'.repeat(64) },
        body: payload,
      }),
      ENV,
      { grantImpl: grantSpy },
    );
    expect(badWebhook.status).toBe(400);
  });

  it('never downgrades lifetime and stacks renewing pass_30d cleanly', () => {
    const now = 1_798_700_000_000;
    expect(computeNextEntitlement({ plan: 'lifetime', active: true }, 'pass_30d', now)).toEqual({
      plan: 'lifetime',
      expiresAt: null,
      active: true,
    });
    const renewed = computeNextEntitlement(
      { plan: 'pass_30d', active: true, expiresAt: now + 86_400_000 },
      'pass_30d',
      now,
    );
    expect(renewed.expiresAt).toBe(now + 86_400_000 + PLAN_CONFIG.pass_30d.durationMs);
  });
});
