import { describe, expect, it, vi } from 'vitest';
import {
  SERVER_PLAN_CONFIG,
  computeHmacSha256Hex,
  computeNextEntitlement,
  createPassOrder,
  grantEntitlementIdempotent,
  resolveRefundWebhookEvent,
  verifyAndGrantPassPayment,
  verifyHmacSignature,
} from './razorpayServer';

const TEST_CFG = {
  keyId: 'rzp_test_dummy123',
  keySecret: 'secret_dummy_test',
  webhookSecret: 'whsec_dummy_test',
  projectId: 'o-auth-1',
  databaseId: '(default)',
  clientEmail: '',
  privateKey: '',
  paymentsConfigured: true,
  firebaseAdminConfigured: false,
  isTestMode: true,
};

describe('razorpayServer', () => {
  it('creates server-locked orders (Rs 9 = 900 paise, Rs 99 = 9900 paise) returning both order_id and orderId', async () => {
    const createSpy = vi.fn(async (input: any) => ({
      id: 'order_test_99',
      amount: input.amount,
      currency: input.currency,
    }));

    const out = await createPassOrder({
      user: { uid: 'uid_student_1', email: 's@test.in' },
      plan: 'lifetime',
      cfg: TEST_CFG,
      razorpayClient: { orders: { create: createSpy } as any },
    });

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: SERVER_PLAN_CONFIG.lifetime.amountPaise,
        currency: 'INR',
        notes: { uid: 'uid_student_1', plan: 'lifetime', email: 's@test.in' },
      }),
    );
    expect(out).toMatchObject({
      order_id: 'order_test_99',
      orderId: 'order_test_99',
      amount: 9900,
      currency: 'INR',
      plan: 'lifetime',
      keyId: TEST_CFG.keyId,
    });
  });

  it('rejects bad signature, missing fields, and cross-account hijack attempts', async () => {
    const missing = await verifyAndGrantPassPayment({
      user: { uid: 'u1', email: '' },
      razorpay_order_id: '',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: 'abc',
      cfg: TEST_CFG,
    });
    expect(missing.status).toBe(400);

    const badSig = await verifyAndGrantPassPayment({
      user: { uid: 'u1', email: '' },
      razorpay_order_id: 'ord_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: '0'.repeat(64),
      cfg: TEST_CFG,
    });
    expect(badSig.status).toBe(400);

    const sig = computeHmacSha256Hex(TEST_CFG.keySecret, 'ord_1|pay_1');
    expect(verifyHmacSignature(TEST_CFG.keySecret, 'ord_1|pay_1', sig)).toBe(true);

    const hijack = await verifyAndGrantPassPayment({
      user: { uid: 'attacker', email: '' },
      razorpay_order_id: 'ord_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: sig,
      cfg: TEST_CFG,
      razorpayClient: {
        orders: { fetch: async () => ({ id: 'ord_1', notes: { uid: 'victim', plan: 'lifetime' } }) } as any,
        payments: {
          fetch: async () => ({ id: 'pay_1', order_id: 'ord_1', amount: 9900, currency: 'INR', status: 'captured' }),
        } as any,
      },
    });
    expect(hijack.status).toBe(403);
  });

  it('verifies valid Rs 9 test payment without Service Account, but fails closed in live mode', async () => {
    const sig = computeHmacSha256Hex(TEST_CFG.keySecret, 'ord_9|pay_9');
    const ok = await verifyAndGrantPassPayment({
      user: { uid: 'stu_1', email: 's@test.in' },
      razorpay_order_id: 'ord_9',
      razorpay_payment_id: 'pay_9',
      razorpay_signature: sig,
      cfg: TEST_CFG,
      razorpayClient: {
        orders: { fetch: async () => ({ id: 'ord_9', notes: { uid: 'stu_1', plan: 'pass_30d' } }) } as any,
        payments: {
          fetch: async () => ({ id: 'pay_9', order_id: 'ord_9', amount: 900, currency: 'INR', status: 'captured' }),
        } as any,
      },
    });
    expect(ok.status).toBe(200);
    expect((ok.body as any).persisted).toBe(false);
    expect((ok.body as any).entitlement.plan).toBe('pass_30d');

    const liveCfg = { ...TEST_CFG, keyId: 'rzp_live_123', isTestMode: false };
    await expect(
      grantEntitlementIdempotent(
        { uid: 'stu_1', plan: 'lifetime', paymentId: 'pay_l', orderId: 'ord_l', source: 'razorpay_verify' },
        liveCfg,
      ),
    ).rejects.toThrow(/Service Account/i);
  });

  it('never downgrades lifetime to pass_30d', () => {
    expect(computeNextEntitlement({ plan: 'lifetime', active: true }, 'pass_30d', 1000)).toEqual({
      plan: 'lifetime',
      expiresAt: null,
      active: true,
    });
  });

  it('classifies refund webhooks safely and requests retry (502) on upstream Razorpay fetch failure', async () => {
    const partial = await resolveRefundWebhookEvent({
      eventName: 'refund.processed',
      event: { payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 2000, status: 'processed' } } } },
      razorpayClient: {
        payments: { fetch: async () => ({ id: 'pay_1', order_id: 'ord_1', amount: 9900, amount_refunded: 2000, status: 'captured' }) } as any,
        orders: { fetch: async () => ({ id: 'ord_1', notes: { uid: 'stu_1' } }) } as any,
      },
    });
    expect(partial).toEqual({ action: 'ignore', status: 200, reason: 'partial_refund' });

    const cumulativeFull = await resolveRefundWebhookEvent({
      eventName: 'refund.processed',
      event: { payload: { refund: { entity: { id: 'rfnd_2', payment_id: 'pay_1', amount: 5000, status: 'processed' } } } },
      razorpayClient: {
        payments: { fetch: async () => ({ id: 'pay_1', order_id: 'ord_1', amount: 9900, amount_refunded: 9900, status: 'refunded' }) } as any,
        orders: { fetch: async () => ({ id: 'ord_1', notes: { uid: 'stu_1' } }) } as any,
      },
    });
    expect(cumulativeFull).toEqual({ action: 'revoke', uid: 'stu_1', paymentId: 'pay_1', reason: 'razorpay_refund.processed' });

    const pendingRefund = await resolveRefundWebhookEvent({
      eventName: 'refund.processed',
      event: { payload: { refund: { entity: { id: 'rfnd_p', payment_id: 'pay_1', amount: 9900, status: 'pending' } } } },
      razorpayClient: null,
    });
    expect(pendingRefund).toEqual({ action: 'ignore', status: 200, reason: 'refund_not_processed' });

    const payFetchDown = await resolveRefundWebhookEvent({
      eventName: 'refund.processed',
      event: { payload: { refund: { entity: { id: 'rfnd_3', payment_id: 'pay_1', amount: 9900, status: 'processed' } } } },
      razorpayClient: {
        payments: { fetch: async () => { throw new Error('Razorpay 503'); } } as any,
        orders: { fetch: async () => ({ id: 'ord_1', notes: { uid: 'stu_1' } }) } as any,
      },
    });
    expect(payFetchDown.action).toBe('retry');
    if (payFetchDown.action === 'retry') expect(payFetchDown.status).toBe(502);

    const orderFetchDown = await resolveRefundWebhookEvent({
      eventName: 'payment.refunded',
      event: { payload: { payment: { entity: { id: 'pay_1', order_id: 'ord_1', amount: 9900, amount_refunded: 9900, status: 'refunded' } } } },
      razorpayClient: {
        payments: { fetch: async () => ({}) } as any,
        orders: { fetch: async () => { throw new Error('Razorpay timeout'); } } as any,
      },
    });
    expect(orderFetchDown.action).toBe('retry');
    if (orderFetchDown.action === 'retry') expect(orderFetchDown.status).toBe(502);
  });
});
