'use client';

import { useEffect } from 'react';
import { Download, Printer, Share2, X } from 'lucide-react';
import Image from 'next/image';

export type PaymentResultTone = 'success' | 'error' | 'pending';

export interface PaymentResultDetail {
  label: string;
  value: string;
  mono?: boolean;
}

export interface PaymentResultReceipt {
  onPrint: () => void;
  onShare: () => void;
  onSave: () => void;
  /** True while the share image is being prepared. */
  busy?: boolean;
  /** Status line under the actions ("Gambar struk tersimpan..."). */
  message?: string;
  /** Store name printed at the top of the printed receipt. */
  storeName?: string;
  /** Optional member logo printed above the store name. */
  logoUrl?: string | null;
}

interface PaymentResultDialogProps {
  open: boolean;
  tone: PaymentResultTone;
  title: string;
  message: string;
  details?: PaymentResultDetail[];
  /** The one number the buyer came to see, given its own block. */
  highlight?: { label: string; value: string };
  receipt?: PaymentResultReceipt;
  onClose: () => void;
  primaryAction?: { label: string; onClick: () => void };
  secondaryAction?: { label: string; onClick: () => void };
  /** Milliseconds before the popup closes itself; 0 keeps it open. */
  autoCloseMs?: number;
}

const receiptActions = [
  { key: 'print', label: 'Cetak', hint: 'PDF', Icon: Printer },
  { key: 'share', label: 'Bagikan', hint: 'struk', Icon: Share2 },
  { key: 'save', label: 'Simpan', hint: 'bukti', Icon: Download },
] as const;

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
  highlight,
  receipt,
  onClose,
  primaryAction,
  secondaryAction,
  autoCloseMs = 0,
}: PaymentResultDialogProps) {
  // Only an outcome with nothing left to read closes itself.
  const autoClose = autoCloseMs > 0 && !details?.length && !primaryAction && !receipt;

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
  // A receipt means the buyer has an outcome to keep: the sheet takes the whole
  // screen so the page behind it (the invoice) cannot be read or tapped.
  const isSheet = Boolean(receipt);

  return (
    <div
      className={`payment-result-backdrop fixed inset-0 z-[140] flex ${
        isSheet
          ? 'items-stretch justify-center sm:items-center sm:p-4'
          : 'items-center justify-center p-4'
      }`}
      style={isSheet ? { backgroundColor: '#f7f5fb' } : undefined}
    >
      {!isSheet && (
        <div
          className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="payment-result-title"
        aria-describedby="payment-result-message"
        className={
          isSheet
            ? 'payment-result-card relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto px-5 py-6 text-center sm:h-auto sm:max-h-[92vh] sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-[0_30px_80px_-24px_rgba(15,23,42,0.45)]'
            : 'payment-result-card relative z-10 max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-[0_30px_80px_-24px_rgba(15,23,42,0.45)]'
        }
        style={isSheet ? { backgroundColor: '#f7f5fb' } : undefined}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dan kembali ke beranda"
          className="absolute right-3 top-3 rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <span className={`mx-auto mt-4 flex h-20 w-20 items-center justify-center rounded-full ${palette.icon}`}>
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

        {highlight && (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {highlight.label}
            </p>
            <p className="mt-0.5 break-words text-2xl font-bold tracking-tight text-slate-900">
              {highlight.value}
            </p>
          </div>
        )}

        {details && details.length > 0 && (
          <dl className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3 text-left text-xs">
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

        {receipt && (
          <div className="mt-3">
            <div className="grid grid-cols-3 gap-2">
              {receiptActions.map(({ key, label, hint, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={key === 'print' ? receipt.onPrint : key === 'share' ? receipt.onShare : receipt.onSave}
                  disabled={receipt.busy}
                  className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white px-2 py-2.5 text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-wait disabled:opacity-60"
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span className="text-xs font-semibold leading-none">{label}</span>
                  <span className="text-[10px] leading-none text-slate-400">{hint}</span>
                </button>
              ))}
            </div>
            {receipt.message && (
              <p role="status" className="mt-2 text-center text-xs text-slate-600">
                {receipt.message}
              </p>
            )}
            {/* Printing from this dialog has no ReceiptModal behind it, so the sheet
                carries its own printable area. */}
            <div id="payment-receipt-print-area" className="hidden print:block print:text-left">
              {receipt.logoUrl && (
                <Image
                  src={receipt.logoUrl}
                  alt={receipt.storeName ?? title}
                  width={192}
                  height={56}
                  unoptimized
                  className="mx-auto mb-2 max-h-14 max-w-48 object-contain"
                />
              )}
              <p className="text-center text-base font-bold">{receipt.storeName ?? title}</p>
              <p className="mb-3 text-center text-xs">{title}</p>
              {highlight && (
                <div className="flex justify-between border-y border-dashed border-slate-400 py-2 text-sm font-bold">
                  <span>{highlight.label}</span>
                  <span>{highlight.value}</span>
                </div>
              )}
              <dl className="mt-2 space-y-1 text-xs">
                {(details ?? []).map((row) => (
                  <div key={row.label} className="flex justify-between gap-3">
                    <dt>{row.label}</dt>
                    <dd className="text-right font-semibold">{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-center text-[10px]">Simpan struk ini sebagai bukti transaksi.</p>
            </div>
          </div>
        )}

        {(primaryAction || secondaryAction) && (
          <div className="mt-4 flex flex-col gap-2">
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
