'use client';

import { useEffect, useState } from 'react';
import { Check, Clock3, Copy, Download } from 'lucide-react';
import Image from 'next/image';
import type { ManualPaymentMethod } from '@/types/ppob';
import { Button } from '@/components/ui/button';
import { downloadQrImage, qrImageFileName } from '@/lib/qris-image';
import { formatRupiah } from '@/lib/utils';

export type DepositItem = {
  id: string;
  amount: number;
  paymentMethodId?: string | null;
  type: 'bank_transfer' | 'ewallet' | 'static_qris' | 'listener';
  listenerMethod?: 'qris' | 'account' | null;
  listenerEnvironment?: 'sandbox' | 'production' | null;
  listenerAccount?: { name: string; bank: string; accountNumber: string } | null;
  qrCodeUrl?: string | null;
  payableAmount?: number | null;
  paymentMethodLabel: string | null;
  status: 'pending' | 'cancelling' | 'approved' | 'rejected';
  adminNote?: string | null;
  providerReference?: string | null;
  expiresAt?: string | null;
  createdAt?: string;
};

function CopyValue({ value, label }: { value: string; label: string }) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(''), 2000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Tersalin');
    } catch {
      setFeedback('Salin manual');
    }
  }

  return (
    <button
      type="button"
      aria-label={`Salin ${label}`}
      onClick={() => void copy()}
      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-blue-700 transition-[transform,background-color,color] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-px hover:bg-blue-100 active:translate-y-0 active:scale-[0.98] active:bg-blue-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 focus-visible:bg-blue-200 focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      {feedback === 'Tersalin' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      <span aria-live="polite">{feedback || 'Salin'}</span>
    </button>
  );
}

export default function DepositSummary({ deposit, method, whatsappLink, onError }: {
  deposit: DepositItem;
  method?: ManualPaymentMethod;
  whatsappLink: string | null;
  onError: (message: string) => void;
}) {
  const automatic = deposit.type === 'listener';
  const qris = deposit.type === 'static_qris' || deposit.listenerMethod === 'qris';
  const sandbox = deposit.listenerEnvironment === 'sandbox';
  const deadline = deposit.expiresAt ? Date.parse(deposit.expiresAt) : NaN;
  const hasDeadline = Number.isFinite(deadline);
  const [now, setNow] = useState(() => Date.now());
  const expired = hasDeadline && now >= deadline;

  useEffect(() => {
    if (!hasDeadline || expired) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [expired, hasDeadline]);

  if (expired) {
    return (
      <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        Waktu pembayaran habis. Jangan bayar lagi. Menunggu konfirmasi status.
      </p>
    );
  }
  if ((automatic && deposit.payableAmount == null) || ((automatic || deposit.expiresAt != null) && !hasDeadline)) {
    return (
      <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        Menyiapkan tagihan. Jangan bayar dulu.
      </p>
    );
  }

  const total = deposit.payableAmount ?? deposit.amount;
  const uniqueCode = total - deposit.amount;
  const seconds = hasDeadline ? Math.ceil((deadline - now) / 1000) : 0;
  const remaining = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
  const bank = automatic ? deposit.listenerAccount?.bank : method?.bankName;
  const accountNumber = automatic ? deposit.listenerAccount?.accountNumber : method?.accountNumber;
  const holder = automatic ? deposit.listenerAccount?.name : method?.accountHolder;
  const qr = automatic ? deposit.qrCodeUrl : method?.qrImageUrl;
  const complete = qris ? Boolean(qr) : Boolean(accountNumber);

  return (
    <section aria-label="Rincian pembayaran" className="motion-stagger space-y-3.5 text-sm text-slate-900">
      <div data-motion-item className="rounded-2xl border border-blue-100 bg-blue-50/60 px-4 py-3">
        <p className="text-sm font-medium text-slate-600">{qris ? 'Total pembayaran' : 'Total transfer'}</p>
        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-1">
          <p className="select-all text-[clamp(1.5rem,7.5vw,2rem)] font-bold tracking-tight tabular-nums">{formatRupiah(total)}</p>
          {complete && <CopyValue value={String(total)} label="total pembayaran" />}
        </div>
        {uniqueCode > 0 && (
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-slate-600 tabular-nums">
            {formatRupiah(deposit.amount)} <span>+</span>
            <span className="rounded-md bg-amber-100 px-2 py-1 font-semibold text-amber-900">Kode unik {formatRupiah(uniqueCode)}</span>
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-blue-200/70 pt-3 text-[13px]">
          <span className="inline-flex items-center gap-1.5 text-slate-600"><Clock3 size={15} aria-hidden="true" />Sisa waktu</span>
          <span role="timer" aria-label="Sisa waktu pembayaran" className="text-sm font-semibold tabular-nums">
            {hasDeadline ? remaining : 'Tidak ditentukan'}
          </span>
        </div>
      </div>

      <div data-motion-item className="space-y-1">
        <p className="text-[13px] font-medium text-slate-600">Tujuan</p>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 break-words">
            <p className="font-semibold">{bank || deposit.paymentMethodLabel || (qris ? 'QRIS' : 'Rekening tujuan')}</p>
            {!qris && accountNumber && <p className="select-all break-all text-xl font-bold tabular-nums">{accountNumber}</p>}
            {!qris && holder && <p className="text-sm text-slate-600">a.n. {holder}</p>}
          </div>
          {!qris && accountNumber && <CopyValue value={accountNumber} label="nomor tujuan" />}
        </div>
        {qris && qr && (
          <>
            <Image src={qr} alt="Kode QRIS untuk pembayaran deposit" width={252} height={252} unoptimized className="mx-auto h-auto w-56 max-w-full rounded-xl bg-white object-contain p-2" />
            {automatic && (
              <Button type="button" variant="outline" className="w-full" onClick={() => {
                try {
                  downloadQrImage(qr, qrImageFileName('deposit', deposit.id));
                } catch (error) {
                  onError(error instanceof Error ? error.message : 'QRIS gagal diunduh.');
                }
              }}>
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />Unduh QRIS
              </Button>
            )}
          </>
        )}
        {!complete && <p role="alert" className="text-amber-800">Tujuan belum tersedia. Jangan bayar dulu.</p>}
      </div>

      <div data-motion-item className="space-y-1 border-t border-slate-200 pt-3 text-[13px] leading-5 text-slate-600">
        <p className="text-[13px] font-semibold text-slate-800">Catatan</p>
        {sandbox && <p className="font-semibold text-amber-800">Mode uji coba. Saldo tidak bertambah.</p>}
        {complete && !sandbox && (
          <p>
            {uniqueCode > 0 && 'Kode unik ikut masuk saldo. '}
            {automatic ? 'Verifikasi otomatis.' : whatsappLink && 'Kirim bukti via WhatsApp.'}
          </p>
        )}
        {method?.instructions && <p className="whitespace-pre-line break-words">{method.instructions}</p>}
        {deposit.adminNote && <p className="break-words text-amber-800">{deposit.adminNote}</p>}
      </div>
      {!automatic && (whatsappLink ? (
        <a
          href={whatsappLink}
          target="_blank"
          rel="noopener noreferrer"
          data-motion-item
          className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-[transform,background-color] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-px hover:bg-slate-800 active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Konfirmasi via WhatsApp
        </a>
      ) : <p role="alert" className="text-xs text-rose-700">WhatsApp admin belum tersedia. Hubungi admin sebelum membayar.</p>)}
    </section>
  );
}
