import { doc, getDocFromServer } from 'firebase/firestore';
import { getApiBaseUrl } from '@/lib/apiBase';
import { auth, db } from '@/lib/firebase';
import {
  APP_DISPLAY_NAME,
  PASS_PLANS,
  parseEntitlementRecord,
  type EntitlementRecord,
  type PassPlanId,
} from './entitlement';

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (res: any) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Checkout requires a browser environment.'));
  }
  if (window.Razorpay) return Promise.resolve();
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => {
        razorpayScriptPromise = null;
        reject(new Error('Could not load Razorpay Checkout.'));
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Could not load Razorpay Checkout. Check your connection or ad blocker.'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');
  return user.getIdToken();
}

export async function fetchEntitlementFromServer(uid: string): Promise<EntitlementRecord | null> {
  if (!uid) return null;
  const snap = await getDocFromServer(doc(db, 'entitlements', uid));
  if (!snap.exists()) return null;
  return parseEntitlementRecord(snap.data() as Record<string, unknown>, uid);
}

export async function startRazorpayPassCheckout(
  plan: PassPlanId,
): Promise<{ entitlement: EntitlementRecord; persisted: boolean }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');
  const cfg = PASS_PLANS[plan];
  const base = getApiBaseUrl();
  const idToken = await getIdToken();

  const orderRes = await fetch(`${base}/api/payments/create-order`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ plan }),
  });
  const orderData = await orderRes.json().catch(() => ({}));
  const resolvedOrderId = orderData.orderId || orderData.order_id;
  const resolvedKeyId =
    orderData.keyId ||
    ((import.meta as { env?: Record<string, string | undefined> })?.env?.VITE_RAZORPAY_KEY_ID || '');
  if (!orderRes.ok || !resolvedOrderId || !resolvedKeyId) {
    throw new Error(
      orderData.error ||
      'Payments are not live on this server yet. Start the backend server with Razorpay keys configured.',
    );
  }

  await loadRazorpayCheckoutScript();
  if (!window.Razorpay) {
    throw new Error('Razorpay Checkout failed to initialize.');
  }

  const handlerResponse = await new Promise<RazorpayHandlerResponse>((resolve, reject) => {
    let settled = false;
    let lastFailureMessage: string | null = null;
    const rzp = new window.Razorpay!({
      key: resolvedKeyId,
      amount: orderData.amount,
      currency: orderData.currency || 'INR',
      name: APP_DISPLAY_NAME,
      description: `${cfg.name} — ${cfg.subtitle}`,
      order_id: resolvedOrderId,
      prefill: {
        name: user.displayName || '',
        email: user.email || '',
      },
      notes: { uid: user.uid, plan },
      theme: { color: '#06b6d4' },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error(lastFailureMessage || 'Payment cancelled.'));
          }
        },
      },
      handler: (resp: RazorpayHandlerResponse) => {
        if (!settled) {
          settled = true;
          resolve(resp);
        }
      },
    });
    // Do NOT settle on payment.failed — Razorpay keeps the modal open so users can retry
    // with another UPI/card method. Reject only if they dismiss the modal without succeeding.
    rzp.on('payment.failed', (failure: any) => {
      const desc = typeof failure?.error?.description === 'string' ? failure.error.description.trim() : '';
      lastFailureMessage = desc || 'Payment failed. Please try again.';
    });
    rzp.open();
  });

  const verifyToken = await getIdToken();
  const verifyRes = await fetch(`${base}/api/payments/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${verifyToken}`,
    },
    body: JSON.stringify(handlerResponse),
  });
  const verifyData = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !verifyData.entitlement) {
    throw new Error(verifyData.error || 'Payment received, verifying pass. Click "Refresh Status" in a moment.');
  }
  const parsed = parseEntitlementRecord(verifyData.entitlement, user.uid);
  if (!parsed) {
    throw new Error('Payment received, verifying pass. Click "Refresh Status" in a moment.');
  }
  return {
    entitlement: parsed,
    persisted: verifyData.persisted !== false,
  };
}
