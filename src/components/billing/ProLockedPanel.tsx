import React from 'react';
import { CheckCircle2, Crown, Lock, Sparkles } from 'lucide-react';
import { useEntitlement } from '@/context/EntitlementContext';
import { PASS_PLANS } from '@/lib/billing/entitlement';

interface ProLockedPanelProps {
  title: string;
  description: string;
  features: string[];
  reason?: string;
}

export function ProLockedPanel({ title, description, features, reason }: ProLockedPanelProps) {
  const { firebaseUid, entitlement, openPassModal, purchasePass, isBusy } = useEntitlement();
  const isExpired = entitlement.status === 'expired';

  return (
    <div className="mx-auto my-6 max-w-3xl px-4">
      <div className="relative overflow-hidden rounded-[28px] border border-cyan-500/25 bg-white/90 dark:bg-slate-950/85 p-6 sm:p-10 shadow-2xl backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 right-0 h-56 w-56 rounded-full bg-cyan-500/15 blur-3xl"
        />
        <div className="relative">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5" />
            {isExpired ? '30-Day Pass Expired' : !firebaseUid ? 'Sign In & Unlock Required' : 'Pro Feature Locked'}
          </div>

          <h1 className="mt-4 text-3xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="mt-2 max-w-xl text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            {description}
          </p>

          <ul className="mt-6 grid gap-2.5 sm:grid-cols-2 text-sm text-slate-700 dark:text-slate-200">
            {features.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] px-3.5 py-2.5"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-7 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => openPassModal(reason || description)}
              className="w-full sm:w-auto justify-center inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 px-6 py-3.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105 cursor-pointer"
            >
              <Crown className="h-4 w-4" />
              Lifetime Pass — ₹{PASS_PLANS.lifetime.amountInr}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => (firebaseUid ? purchasePass('pass_30d') : openPassModal(reason || description))}
              className="w-full sm:w-auto justify-center inline-flex items-center gap-2 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 px-6 py-3.5 text-sm font-bold text-cyan-800 dark:text-cyan-200 transition hover:bg-cyan-500/20 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              30-Day Trial — ₹{PASS_PLANS.pass_30d.amountInr}
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            One-time UPI payment · No auto-renew · ₹9 Trial caps Tracker 360 roadmaps at 30 days · ₹99 Lifetime unlocks full unlimited roadmaps forever.
            {' '}
            <a href="/pricing" className="font-semibold text-cyan-700 dark:text-cyan-400 underline-offset-2 hover:underline">
              View full comparison
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
