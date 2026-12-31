import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Crown,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEntitlement } from '@/context/EntitlementContext';
import { PASS_PLANS, SUPPORT_EMAIL } from '@/lib/billing/entitlement';

export function PassModal() {
  const {
    passModalOpen,
    passModalReason,
    closePassModal,
    firebaseUid,
    firebaseEmail,
    entitlement,
    isBusy,
    busyPlan,
    error,
    successMessage,
    purchasePass,
    refreshEntitlement,
    signInForPass,
  } = useEntitlement();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const handleClose = () => {
    if (isBusy) return;
    closePassModal();
  };

  useEffect(() => {
    if (!passModalOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      firstFocusable?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!isBusy) closePassModal();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [passModalOpen, closePassModal, isBusy]);

  if (typeof document === 'undefined') return null;

  const isLifetime = entitlement.isActive && entitlement.plan === 'lifetime';
  const hasActiveTrial = entitlement.isActive && entitlement.plan === 'pass_30d';
  const pass30 = PASS_PLANS.pass_30d;
  const lifetime = PASS_PLANS.lifetime;

  return createPortal(
    <AnimatePresence>
      {passModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/75 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="levelup-pass-modal-title"
          onClick={handleClose}
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-[24px] sm:rounded-[28px] border border-cyan-400/25 bg-[#0b1120] p-4 sm:p-8 text-slate-100 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)]"
          >
            <button
              type="button"
              onClick={handleClose}
              disabled={isBusy}
              aria-label="Close unlock dialog"
              className="absolute right-4 top-4 rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-6 pr-10">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                One-Time UPI Unlock · No Auto-Renew
              </span>
              <h2
                id="levelup-pass-modal-title"
                className="mt-3 text-2xl sm:text-3xl font-black tracking-tight text-white"
              >
                {isLifetime ? 'You own Lifetime Access' : 'Unlock LevelUp Study Pro'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                {passModalReason ||
                  'Unlock multi-device Cloud Sync, Desktop Life OS 2027, Tracker 360, Analytics & Study Coach, and AI Mentor.'}
              </p>

              {!firebaseUid ? (
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
                  <div className="flex items-start sm:items-center gap-2.5 flex-1">
                    <Lock className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-amber-300" />
                    <span className="leading-relaxed">
                      Sign in with Google first so your pass stays linked to your account across every laptop and phone.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={signInForPass}
                    disabled={isBusy}
                    className="w-full sm:w-auto shrink-0 rounded-xl bg-white px-4 py-2.5 sm:py-2 text-xs font-bold text-slate-900 transition hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                  >
                    {isBusy && !busyPlan ? 'Signing in...' : 'Sign In with Google'}
                  </button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    Linked to <strong className="text-slate-200">{firebaseEmail || firebaseUid}</strong>
                  </span>
                  {entitlement.isActive && entitlement.plan === 'pass_30d' && entitlement.daysRemaining != null && (
                    <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 font-semibold text-cyan-300">
                      30-Day Trial · {entitlement.daysRemaining}d left
                    </span>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
              >
                {error}
              </div>
            )}
            {successMessage && (
              <div
                role="status"
                aria-live="polite"
                className="mb-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
              >
                {successMessage}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Rs 9 30-Day Trial Pass */}
              <div className="flex flex-col rounded-2xl border border-white/12 bg-white/[0.03] p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">{pass30.name}</h3>
                    <p className="text-xs text-slate-400">{pass30.subtitle}</p>
                  </div>
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-4xl font-black text-white">₹{pass30.amountInr}</span>
                  <span className="text-xs font-medium text-slate-400">/ 30 days</span>
                </div>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-300">
                  {pass30.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={isBusy || isLifetime}
                  onClick={() => purchasePass('pass_30d')}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-3 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {busyPlan === 'pass_30d' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isLifetime
                    ? 'Included in Lifetime'
                    : busyPlan === 'pass_30d'
                    ? 'Opening UPI...'
                    : hasActiveTrial
                    ? `Extend +30 Days — ₹${pass30.amountInr}`
                    : `Get 30-Day Trial — ₹${pass30.amountInr}`}
                </button>
              </div>

              {/* Rs 99 Lifetime Founding Pass */}
              <div className="relative flex flex-col rounded-2xl border border-amber-400/45 bg-gradient-to-b from-amber-500/12 via-slate-900/60 to-cyan-500/10 p-4 sm:p-5 shadow-[0_0_40px_-16px_rgba(245,158,11,0.45)]">
                <span className="absolute -top-3 right-4 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-0.5 text-[10px] font-black tracking-wider text-slate-950">
                  <Crown className="h-3 w-3" />
                  {lifetime.badge}
                </span>
                <div>
                  <h3 className="text-base font-bold text-white">{lifetime.name}</h3>
                  <p className="text-xs text-amber-200/80">{lifetime.subtitle}</p>
                </div>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="text-4xl font-black text-white">₹{lifetime.amountInr}</span>
                  {lifetime.compareAtInr && (
                    <span className="text-sm font-medium text-slate-500 line-through">
                      ₹{lifetime.compareAtInr}
                    </span>
                  )}
                  <span className="text-xs font-medium text-amber-200">once forever</span>
                </div>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-200">
                  {lifetime.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={isBusy || isLifetime}
                  onClick={() => purchasePass('lifetime')}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-3 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {busyPlan === 'lifetime' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isLifetime
                    ? 'Active Forever'
                    : busyPlan === 'lifetime'
                    ? 'Opening UPI...'
                    : `Unlock Lifetime — ₹${lifetime.amountInr}`}
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-[11px] text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                {firebaseUid && (
                  <button
                    type="button"
                    onClick={refreshEntitlement}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 transition hover:text-cyan-200 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isBusy && !busyPlan ? 'animate-spin' : ''}`} />
                    I already paid — Refresh status
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <a href="/pricing" className="hover:text-slate-200 underline-offset-2 hover:underline">Pricing</a>
                <a href="/refund" className="hover:text-slate-200 underline-offset-2 hover:underline">Refund Policy</a>
                <a href="/privacy" className="hover:text-slate-200 underline-offset-2 hover:underline">Privacy</a>
                <a href="/terms" className="hover:text-slate-200 underline-offset-2 hover:underline">Terms</a>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              All digital pass sales are final once activated. For duplicate charges or failed activations, email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="underline decoration-slate-500 underline-offset-2 hover:text-slate-200"
              >
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
