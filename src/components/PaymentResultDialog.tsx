'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

export type PaymentResultTone = 'success' | 'error' | 'pending';

export interface PaymentResultDetail {
  label: string;
  value: string;
  mono?: boolean;
}

interface PaymentResultDialogProps {
  open: boolean;
  tone: PaymentResultTone;
  title: string;
  message: string;
  details?: PaymentResultDetail[];
  onClose: () => void;
  primaryAction?: { label: string; onClick: () => void };
  secondaryAction?: { label: string; onClick: () => void };
  /** Milliseconds before the popup closes itself; 0 keeps it open. */
  autoCloseMs?: number;
}

const tones = {
  success: {
    icon: 'bg-emerald-50 text-emerald-700',
    title: 'text-emerald-700',
  },
  error: {
    icon: 'bg-rose-50 text-rose-600',
    title: 'text-rose-700',
  },
  pending: {
    icon: 'bg-amber-50 text-amber-600',
    title: 'text-amber-700',
  },
} as const;

export default function PaymentResultDialog({
  open,
  tone,
  title,
  message,
  details,
  onClose,
  primaryAction,
  secondaryAction,
  autoCloseMs = 0,
}: PaymentResultDialogProps) {
  // Only an outcome with nothing left to read closes itself.
  const autoClose = autoCloseMs > 0 && !details?.length && !primaryAction;

  useEffect(() => {
    if (!open || !autoClose) return;
    const timer = window.setTimeout(onClose, autoCloseMs);
    return () => window.clearTimeout(timer);
  }, [autoClose, autoCloseMs, onClose, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const palette = tones[tone];

  return (
    <div className="payment-result-backdrop fixed inset-0 z-[140] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="payment-result-title"
        aria-describedby="payment-result-message"
        className="payment-result-card relative z-10 max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-[0_30px_80px_-24px_rgba(15,23,42,0.45)]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="absolute right-3 top-3 rounded-xl border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <span className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full ${palette.icon}`}>
          <svg viewBox="0 0 52 52" className="h-11 w-11" aria-hidden="true">
            {tone === 'success' ? (
              <path
                className="payment-result-draw"
                d="M14 27.5 22.5 36 38 17.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : tone === 'error' ? (
              <>
                <path
                  className="payment-result-draw"
                  d="M17 17 35 35"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  className="payment-result-draw"
                  d="M35 17 17 35"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                <circle cx="26" cy="26" r="16" fill="none" stroke="currentColor" strokeWidth="3.5" opacity="0.35" />
                <path
                  className="payment-result-draw"
                  d="M26 17.5V27l6.5 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            )}
          </svg>
        </span>

        <h2 id="payment-result-title" className={`mt-4 text-lg font-bold ${palette.title}`}>
          {title}
        </h2>
        <p id="payment-result-message" className="mt-2 text-sm leading-relaxed text-slate-600">
          {message}
        </p>

        {details && details.length > 0 && (
          <dl className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-3 text-left text-xs">
            {details.map((row) => (
              <div key={row.label} className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-slate-500">{row.label}</dt>
                <dd
                  className={`min-w-0 break-all text-right font-semibold text-slate-900 ${
                    row.mono ? 'font-mono' : ''
                  }`}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {(primaryAction || secondaryAction) && (
          <div className="mt-5 flex flex-col gap-2">
            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                {primaryAction.label}
              </button>
            )}
            {secondaryAction && (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                {secondaryAction.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
