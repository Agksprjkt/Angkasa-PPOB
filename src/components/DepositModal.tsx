'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Download, TriangleAlert } from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import type { ManualPaymentMethod } from '@/types/ppob';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/crystal-loader';
import { Label } from '@/components/ui/label';
import { normalizePhone } from '@/lib/phone';
import { hasVerifiedAccountContact } from '@/lib/account-verification';
import { downloadQrImage, qrImageFileName } from '@/lib/qris-image';
import { useOrderCutoff } from '@/components/ui/use-order-cutoff';

type DepositItem = {
  id: string;
  amount: number;
  paymentMethodId?: string | null;
  type: 'bank_transfer' | 'ewallet' | 'static_qris' | 'listener';
  listenerMethod?: 'qris' | 'account' | null;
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

function requestError(code: string) {
  if (code === 'ACCOUNT_VERIFICATION_REQUIRED') {
    return 'Verifikasi email atau nomor WhatsApp. Buka Pengaturan akun untuk menyelesaikan verifikasi sebelum deposit.';
  }
  if (code === 'PAYMENT_METHOD_UNAVAILABLE') return 'Metode pembayaran ini sudah tidak aktif.';
  if (code === 'NO_UNIQUE_PAYMENT_AMOUNT_AVAILABLE') return 'Semua kode pembayaran untuk metode ini sedang digunakan. Coba lagi.';
  if (code === 'LISTENER_NOT_CONFIGURED') return 'Pembayaran otomatis belum tersedia.';
  if (code === 'LISTENER_ACCOUNT_REQUIRED') return 'Pilih satu rekening tujuan transfer di pengaturan AutoMutasi.';
  if (code === 'LISTENER_ACCOUNT_UNAVAILABLE') return 'Rekening tujuan tidak tersedia. Muat ulang pilihan metode pembayaran.';
  if (code === 'LISTENER_UNIQUE_AMOUNT_UNAVAILABLE') return 'Kode unik transfer sedang bertabrakan. Deposit tetap tersimpan; coba periksa kembali sebentar lagi.';
  if (code === 'QRIS_DEPOSIT_LIMIT_EXCEEDED') return 'Deposit QRIS maksimal Rp 500.000.';
  if (code === 'DEPOSIT_NOT_PENDING') return 'Deposit sudah diproses dan tidak dapat dibatalkan.';
  if (code === 'LISTENER_CANCEL_UNSUPPORTED') return 'AutoMutasi belum mendukung pembatalan order ini. Pembayaran lama tetap aktif; jangan buat pembayaran baru sebelum order lama kedaluwarsa.';
  if (code === 'LISTENER_PAYMENT_ALREADY_PROCESSED') return 'Pembayaran sudah diterima. Periksa status saldo sebelum membuat pembayaran baru.';
  if (code === 'LISTENER_CANCEL_FAILED') return 'Pembatalan AutoMutasi gagal. Deposit lama masih menunggu; coba lagi sebelum membuat pembayaran baru.';
  if (code === 'DEPOSIT_CANCEL_STATE_RECOVERY_FAILED') return 'Status pembatalan belum tersimpan. Periksa status deposit sebelum melanjutkan.';
  return code || 'Permintaan deposit gagal.';
}

export default function DepositModal({ open, onOpenChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { currentUser, refreshBalance } = usePPOB();
  const userId = currentUser?.id;
  const [methods, setMethods] = useState<ManualPaymentMethod[]>([]);
  const [listenerAvailable, setListenerAvailable] = useState(false);
  const [listenerQrisAvailable, setListenerQrisAvailable] = useState(false);
  const [listenerAccounts, setListenerAccounts] = useState<Array<{ id: string; name: string; bank: string; accountNumberMasked: string }>>([]);
  const [listenerMethod, setListenerMethod] = useState<'qris' | 'account'>('qris');
  const [listenerAccountId, setListenerAccountId] = useState('');
  const [selectedPaymentOption, setSelectedPaymentOption] = useState('');
  const [amount, setAmount] = useState('10000');
  const [supportPhone, setSupportPhone] = useState('');
  const [activeDepositState, setActiveDepositState] = useState<{
    userId: string;
    deposit: DepositItem | null;
  } | null>(null);
  const activeDeposit = activeDepositState?.userId === userId
    ? activeDepositState?.deposit ?? null
    : null;
  const updateActiveDeposit = useCallback((deposit: DepositItem | null) => {
    if (userId) setActiveDepositState({ userId, deposit });
  }, [userId]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const isLoading = open && !hasLoaded;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelDepositId, setCancelDepositId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestKey = useRef<string | null>(null);
  const cutoff = useOrderCutoff(open);

  useEffect(() => {
    if (!open || !userId) return;
    let active = true;
    void Promise.all([
      fetch('/api/payment-methods').then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? 'Metode pembayaran gagal dimuat.');
        return body as { methods: ManualPaymentMethod[] };
      }),
      fetch('/api/deposits/listener').then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? 'Metode AutoMutasi gagal dimuat.');
        return body as { available: boolean; qrisAvailable: boolean; accounts: Array<{ id: string; name: string; bank: string; accountNumberMasked: string }> };
      }).catch(() => ({ available: false, qrisAvailable: false, accounts: [] as Array<{ id: string; name: string; bank: string; accountNumberMasked: string }> })),
      fetch('/api/deposits?view=active').then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? 'Riwayat deposit gagal dimuat.');
        return body as { deposits: DepositItem[] };
      }),
    ])
      .then(([paymentConfig, listenerConfig, depositResult]) => {
        if (!active) return;
        setListenerAvailable(listenerConfig.available);
        setListenerQrisAvailable(listenerConfig.qrisAvailable);
        setListenerAccounts(listenerConfig.accounts);
        setListenerMethod(listenerConfig.qrisAvailable ? 'qris' : 'account');
        setListenerAccountId((current) => listenerConfig.accounts.some((account) => account.id === current)
          ? current : listenerConfig.accounts[0]?.id ?? '');
        setMethods(paymentConfig.methods);
        const deposit = depositResult.deposits[0] ?? null;
        updateActiveDeposit(deposit);
        setSelectedPaymentOption(deposit?.type !== 'listener' && deposit?.paymentMethodId
          ? `manual:${deposit.paymentMethodId}`
          : paymentConfig.methods[0]
            ? `manual:${paymentConfig.methods[0].id}`
            : listenerConfig.qrisAvailable
              ? 'listener:qris'
              : listenerConfig.accounts[0]
                ? `listener:account:${listenerConfig.accounts[0].id}`
                : '');
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Deposit gagal dimuat.');
      })
      .finally(() => {
        if (active) setHasLoaded(true);
      });
    void refreshBalance().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Saldo gagal diperbarui.');
    });
    return () => { active = false; };
  }, [open, userId, refreshBalance, updateActiveDeposit]);

  useEffect(() => {
    if (!open || !userId) return;
    let active = true;
    void fetch('/api/store-settings', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json() as { supportPhone?: unknown; error?: string };
        if (!response.ok || typeof body.supportPhone !== 'string') {
          throw new Error(body.error ?? 'Nomor WhatsApp admin gagal dimuat.');
        }
        return body.supportPhone;
      })
      .then((phone) => {
        if (active) setSupportPhone(phone);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error
            ? cause.message
            : 'Nomor WhatsApp admin gagal dimuat.');
        }
      });
    return () => { active = false; };
  }, [open, userId]);

  const activeDepositId = activeDeposit?.id;
  const activeDepositStatus = activeDeposit?.status;
  useEffect(() => {
    if (!open || !activeDepositId || activeDepositStatus !== 'pending') return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/deposits/${encodeURIComponent(activeDepositId)}`);
        const body = await response.json();
        if (!response.ok || !body.deposit) {
          throw new Error(body.error ?? 'Status deposit gagal diperiksa.');
        }
        if (!active) return;
        const deposit = body.deposit as DepositItem;
        updateActiveDeposit(deposit.status === 'pending' ? deposit : null);
        if (deposit.status === 'approved') {
          await refreshBalance(true);
        }
        if (deposit.status !== 'pending') {
          updateActiveDeposit(deposit);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Status deposit gagal diperiksa.');
      }
    };
    const intervalId = window.setInterval(() => void refresh(), 60_000);
    void refresh();
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [open, activeDepositId, activeDepositStatus, refreshBalance, updateActiveDeposit]);

  const createListenerDeposit = async () => {
    const numericAmount = Number(amount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount < 1_000 || numericAmount > 100_000_000) {
      setError('Nominal harus antara Rp 1.000 dan Rp 100.000.000.');
      return;
    }
    if (listenerMethod === 'qris' && numericAmount > 500_000) {
      setError('Deposit QRIS maksimal Rp 500.000.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    setNotice('');
    try {
      requestKey.current ??= crypto.randomUUID();
      const response = await fetch('/api/deposits/listener', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: numericAmount,
          paymentMethod: listenerMethod,
          ...(listenerMethod === 'account' ? { accountId: listenerAccountId } : {}),
          idempotencyKey: requestKey.current,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body.deposit) {
        if (body.deposit) updateActiveDeposit(body.deposit as DepositItem);
        throw new Error(requestError(body.error));
      }
      updateActiveDeposit(body.deposit as DepositItem);
      requestKey.current = null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pembayaran AutoMutasi gagal dibuat.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitManualDeposit = async () => {
    const numericAmount = Number(amount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount < 1_000 || numericAmount > 100_000_000) {
      setError('Nominal harus antara Rp 1.000 dan Rp 100.000.000.');
      return;
    }
    const selectedMethodId = selectedPaymentOption.startsWith('manual:')
      ? selectedPaymentOption.slice('manual:'.length)
      : '';
    if (!selectedMethodId) {
      setError('Pilih metode pembayaran.');
      return;
    }
    if (!normalizePhone(supportPhone)) {
      setError('Nomor WhatsApp admin belum diatur. Hubungi admin.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    setNotice('');
    try {
      requestKey.current ??= crypto.randomUUID();
      const response = await fetch('/api/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: numericAmount,
          methodId: selectedMethodId,
          idempotencyKey: requestKey.current,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body.deposit) throw new Error(requestError(body.error));
      updateActiveDeposit(body.deposit as DepositItem);
      requestKey.current = null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pengajuan deposit gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const cancelActiveDeposit = async () => {
    if (!activeDeposit || activeDeposit.id !== cancelDepositId) return;
    setIsCancelling(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/deposits/${encodeURIComponent(activeDeposit.id)}`, {
        method: 'DELETE',
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(requestError(body.error ?? 'DEPOSIT_CANCEL_FAILED'));
      updateActiveDeposit(null);
      requestKey.current = null;
      setNotice('Deposit dibatalkan. Ubah nominal lalu buat deposit baru.');
      setCancelDepositId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pembatalan deposit gagal.');
      setCancelDepositId(null);
    } finally {
      setIsCancelling(false);
    }
  };

  const selectedMethodId = selectedPaymentOption.startsWith('manual:')
    ? selectedPaymentOption.slice('manual:'.length)
    : '';
  const selectedMethod = methods.find((method) => method.id === selectedMethodId);
  const activeDepositBlocksNew = activeDeposit?.status === 'pending' || activeDeposit?.status === 'cancelling';
  const cancelTargetIsActive = activeDeposit?.id === cancelDepositId && activeDepositBlocksNew;
  const adminWhatsappDigits = normalizePhone(supportPhone)?.replace(/\D/g, '');
  const activeDepositWhatsappLink = activeDeposit &&
    activeDeposit.status === 'pending' &&
    activeDeposit.type !== 'listener' &&
    adminWhatsappDigits
    ? `https://wa.me/${adminWhatsappDigits}?text=${encodeURIComponent(
        `Halo Admin, saya ingin konfirmasi deposit.\nID Deposit: ${activeDeposit.id}\nNominal: Rp ${activeDeposit.amount.toLocaleString('id-ID')}\nMetode: ${activeDeposit.paymentMethodLabel ?? 'Transfer / QRIS Statis'}\nSaya akan melampirkan bukti pembayaran di chat ini.`,
      )}`
    : null;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange} drawer>
      <DialogContent
        onClose={() => onOpenChange(false)}
        drawer
        className="max-h-[calc(100dvh-env(safe-area-inset-top)-0.5rem)] rounded-t-3xl rounded-b-none bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-h-[90vh] sm:rounded-2xl sm:p-6"
      >
        <DialogHeader className="mb-4">
          <DialogTitle>Isi saldo</DialogTitle>
          <DialogDescription>
            Pilih metode pembayaran manual atau otomatis, lalu buat deposit untuk melihat instruksi pembayaran.
          </DialogDescription>
        </DialogHeader>

        {!currentUser ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Masuk ke akun terlebih dahulu untuk mengajukan deposit.
          </p>
        ) : !hasVerifiedAccountContact(currentUser) ? (
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p>Verifikasi email atau nomor WhatsApp sebelum mengajukan deposit.</p>
            <Link href="/dashboard/settings" onClick={() => onOpenChange(false)} className="inline-flex min-h-10 items-center rounded-lg bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800">
              Buka pengaturan akun
            </Link>
          </div>
        ) : (
          <div data-drawer-scroll className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
            {isLoading ? <LoadingState message="Memuat metode pembayaran…" /> : null}
            {activeDeposit && (
              <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{activeDeposit.status === 'pending' ? 'Deposit menunggu' : activeDeposit.status === 'cancelling' ? 'Pembatalan deposit' : 'Deposit'} · {activeDeposit.paymentMethodLabel}</p>
                  <Badge variant={activeDeposit.status === 'approved' ? 'success' : activeDeposit.status === 'rejected' ? 'destructive' : 'warning'}>
                    {activeDeposit.status === 'pending' ? 'Menunggu' : activeDeposit.status === 'cancelling' ? 'Membatalkan' : activeDeposit.status === 'approved' ? 'Disetujui' : 'Ditolak'}
                  </Badge>
                </div>
                <p className="text-sm">Nominal deposit Rp {activeDeposit.amount.toLocaleString('id-ID')}</p>
                {activeDeposit.payableAmount !== null && activeDeposit.payableAmount !== undefined &&
                  activeDeposit.payableAmount !== activeDeposit.amount && (
                  <p className="text-sm font-semibold">Total pembayaran Rp {activeDeposit.payableAmount.toLocaleString('id-ID')} termasuk kode unik. Total ini masuk saldo setelah pembayaran diverifikasi; sandbox tidak menambah saldo.</p>
                )}
                {activeDeposit.type === 'listener' && activeDeposit.status === 'pending' &&
                  activeDeposit.payableAmount == null && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    Menyiapkan total pembayaran. Jangan transfer sebelum nominal final ditampilkan.
                  </p>
                )}
                {activeDeposit.type === 'listener' && activeDeposit.status === 'pending' && activeDeposit.qrCodeUrl && (
                  <div className="space-y-3">
                    <Image src={activeDeposit.qrCodeUrl} alt="QR pembayaran AutoMutasi" width={280} height={280} unoptimized className="mx-auto h-64 w-64 max-w-full object-contain" />
                    {activeDeposit.listenerMethod === 'qris' && (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          try {
                            downloadQrImage(
                              activeDeposit.qrCodeUrl,
                              qrImageFileName('deposit', activeDeposit.id),
                            );
                          } catch (error) {
                            setError(error instanceof Error ? error.message : 'QRIS gagal diunduh.');
                          }
                        }}
                      >
                        <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                        Unduh QRIS
                      </Button>
                    )}
                  </div>
                )}
                {activeDeposit.type === 'listener' && activeDeposit.status === 'pending' && activeDeposit.listenerMethod === 'qris' && !activeDeposit.qrCodeUrl && (
                  <p className="text-center text-sm text-slate-600">Menyiapkan QRIS…</p>
                )}
                {activeDeposit.type === 'listener' && activeDeposit.status === 'pending' && activeDeposit.listenerAccount && (
                  <div className="rounded-lg bg-slate-50 p-3 text-sm">
                    <p className="font-semibold">{activeDeposit.listenerAccount.bank} {activeDeposit.listenerAccount.name} · {activeDeposit.listenerAccount.accountNumber}</p>
                    {activeDeposit.payableAmount != null && (
                      <p className="text-slate-600">Transfer tepat Rp {activeDeposit.payableAmount.toLocaleString('id-ID')}</p>
                    )}
                  </div>
                )}
                {activeDeposit.status === 'cancelling' && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    Pembatalan sedang diproses. Jangan bayar tagihan ini.
                  </p>
                )}
                {activeDeposit.expiresAt && activeDeposit.status === 'pending' && (
                  <p className="text-center text-xs text-slate-500">Kedaluwarsa {new Date(activeDeposit.expiresAt).toLocaleString('id-ID')}</p>
                )}
                {activeDeposit.adminNote && <p className="text-sm text-amber-800">{activeDeposit.adminNote}</p>}
                {activeDeposit.status === 'pending' && activeDeposit.type !== 'listener' && (
                  <div className="space-y-2">
                    {selectedMethod && activeDeposit.paymentMethodId === selectedMethod.id && (
                      <>
                        {(selectedMethod.type === 'bank_transfer' || selectedMethod.type === 'ewallet') && (
                          <div className="rounded-lg bg-slate-50 p-3 text-sm">
                            <p className="font-semibold">{selectedMethod.bankName} · {selectedMethod.accountNumber}</p>
                            <p className="text-slate-600">a.n. {selectedMethod.accountHolder}</p>
                          </div>
                        )}
                        {selectedMethod.type === 'static_qris' && selectedMethod.qrImageUrl && (
                          <img src={selectedMethod.qrImageUrl} alt={`QRIS ${selectedMethod.label}`} className="mx-auto h-56 w-56 rounded border object-contain" />
                        )}
                        {selectedMethod.instructions && <p className="text-sm text-slate-600">{selectedMethod.instructions}</p>}
                      </>
                    )}
                    <p className="text-xs text-slate-600">
                      Bayar tepat Rp {(activeDeposit.payableAmount ?? activeDeposit.amount).toLocaleString('id-ID')}. Saldo belum bertambah sampai admin memverifikasi pembayaran.
                    </p>
                    <p className="text-xs text-slate-600">
                      Kirim bukti pembayaran melalui WhatsApp admin dengan ID deposit ini.
                    </p>
                    {activeDepositWhatsappLink ? (
                      <a
                        href={activeDepositWhatsappLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2"
                      >
                        Konfirmasi via WhatsApp
                      </a>
                    ) : (
                      <p role="alert" className="text-xs text-rose-700">
                        Nomor WhatsApp admin belum tersedia. Hubungi admin sebelum melakukan pembayaran.
                      </p>
                    )}
                  </div>
                )}
                {activeDeposit.status === 'approved' && <p className="text-xs text-emerald-700">Saldo sudah diperbarui.</p>}
                {activeDepositBlocksNew && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-rose-300 text-rose-700 hover:bg-rose-50"
                    onClick={() => setCancelDepositId(activeDeposit.id)}
                    disabled={isCancelling}
                  >
                    {isCancelling
                      ? 'Membatalkan deposit…'
                      : activeDeposit.status === 'cancelling'
                        ? 'Coba batalkan lagi'
                        : 'Batalkan deposit'}
                  </Button>
                )}
              </section>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="deposit-amount">Nominal deposit (Rp)</Label>
              <Input
                id="deposit-amount"
                type="number"
                min={1000}
                max={listenerMethod === 'qris' ? 500000 : 100000000}
                step={1000}
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setNotice('');
                }}
                disabled={isSubmitting || isCancelling || activeDeposit?.status === 'cancelling'}
              />
              <p className="text-xs text-slate-500">Minimal Rp 1.000. {listenerMethod === 'qris' ? 'Deposit QRIS maksimal Rp 500.000.' : 'Metode ini maksimal Rp 100.000.000.'}</p>
            </div>

            {(methods.length > 0 || listenerAvailable) && !activeDepositBlocksNew && (
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-medium">Pilih metode pembayaran</legend>
                <div className="space-y-2">
                  {methods.map((method) => (
                    <label key={method.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                      <span className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="deposit-payment-option"
                          value={`manual:${method.id}`}
                          checked={selectedPaymentOption === `manual:${method.id}`}
                          onChange={() => setSelectedPaymentOption(`manual:${method.id}`)}
                          disabled={isSubmitting}
                        />
                        <span className="text-sm font-medium">
                          {method.type === 'static_qris' ? method.label : method.bankName || method.label}
                        </span>
                      </span>
                      <Badge variant="outline">
                        {method.type === 'bank_transfer' ? 'TRANSFER BANK' : method.type === 'ewallet' ? 'E-WALLET' : 'QRIS'}
                      </Badge>
                    </label>
                  ))}
                  {listenerQrisAvailable && (
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                      <span className="flex items-center gap-3">
                        <input type="radio" name="deposit-payment-option" value="listener:qris" checked={selectedPaymentOption === 'listener:qris'} onChange={() => { setSelectedPaymentOption('listener:qris'); setListenerMethod('qris'); }} disabled={isSubmitting} />
                        <span className="text-sm font-medium">QRIS</span>
                      </span>
                      <Badge>OTOMATIS</Badge>
                    </label>
                  )}
                  {listenerAccounts.map((account) => (
                    <label key={account.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                      <span className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="deposit-payment-option"
                          value={`listener:account:${account.id}`}
                          checked={selectedPaymentOption === `listener:account:${account.id}`}
                          onChange={() => { setSelectedPaymentOption(`listener:account:${account.id}`); setListenerMethod('account'); setListenerAccountId(account.id); }}
                          disabled={isSubmitting}
                        />
                        <span className="text-sm font-medium">{account.bank} {account.name} · {account.accountNumberMasked}</span>
                      </span>
                      <Badge>OTOMATIS</Badge>
                    </label>
                  ))}
                </div>
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    if (selectedPaymentOption.startsWith('manual:')) void submitManualDeposit();
                    else if (selectedPaymentOption.startsWith('listener:')) void createListenerDeposit();
                  }}
                  disabled={isSubmitting || !selectedPaymentOption}
                >
                  {isSubmitting ? 'Membuat deposit…' : 'Buat deposit'}
                </Button>
              </fieldset>
            )}

            {!methods.length && !listenerAvailable && !isLoading ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">
                Belum ada metode pembayaran aktif. Hubungi admin.
              </p>
            ) : null}
          </div>
        )}
        {cutoff.active && (
          <div className="mb-3 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
            <TriangleAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600" />
            <div className="text-xs">
              <div className="font-bold">Peringatan Jam Tengah Malam</div>
              <p className="mt-0.5 text-amber-700">
                Bank dan penyedia pembayaran sering lambat pada jam ini. Deposit Anda berpotensi
                telat masuk; transaksi baru dibuka pukul {cutoff.resumeAt} {cutoff.timezoneLabel}.
              </p>
            </div>
          </div>
        )}
        {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </DialogContent>
    </Dialog>
    <ConfirmationDialog
      open={cancelDepositId !== null}
      onOpenChange={(open) => {
        if (!open && !isCancelling) setCancelDepositId(null);
      }}
      title="Batalkan deposit?"
      description={activeDeposit?.type === 'listener'
        ? 'Tagihan ini akan ditutup di AutoMutasi. Jika pembayaran sudah dikirim, jangan batalkan. Setelah berhasil, Anda dapat mengubah nominal dan membuat deposit baru.'
        : 'Pengajuan ini akan dibatalkan. Jika pembayaran sudah dikirim, jangan batalkan. Setelah berhasil, Anda dapat mengubah nominal dan membuat deposit baru.'}
      confirmLabel={isCancelling ? 'Membatalkan…' : 'Batalkan deposit'}
      confirmDisabled={isCancelling || !cancelTargetIsActive}
      onConfirm={() => void cancelActiveDeposit()}
    />
    </>
  );
}
