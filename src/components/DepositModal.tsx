'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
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
import DepositSummary, { type DepositItem } from './DepositSummary';
import { formatRupiah } from '@/lib/utils';
import { useOrderCutoff } from '@/components/ui/use-order-cutoff';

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

  const depositMethod = activeDeposit && activeDeposit.type !== 'listener'
    ? methods.find((method) => method.id === activeDeposit.paymentMethodId)
    : undefined;
  const activeDepositBlocksNew = activeDeposit?.status === 'pending' || activeDeposit?.status === 'cancelling';
  const cancelTargetIsActive = activeDeposit?.id === cancelDepositId && activeDepositBlocksNew;
  const adminWhatsappDigits = normalizePhone(supportPhone)?.replace(/\D/g, '');
  const activeDepositWhatsappLink = activeDeposit &&
    activeDeposit.status === 'pending' &&
    activeDeposit.type !== 'listener' &&
    adminWhatsappDigits
    ? `https://wa.me/${adminWhatsappDigits}?text=${encodeURIComponent(
        `Halo Admin, saya ingin konfirmasi deposit.\nID Deposit: ${activeDeposit.id}\nTotal pembayaran: ${formatRupiah(activeDeposit.payableAmount ?? activeDeposit.amount)}\nMetode: ${activeDeposit.paymentMethodLabel ?? 'Transfer / QRIS Statis'}\nSaya akan melampirkan bukti pembayaran di chat ini.`,
      )}`
    : null;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange} drawer>
      <DialogContent
        onClose={() => onOpenChange(false)}
        drawer
        className="max-h-[calc(100dvh-env(safe-area-inset-top)-0.5rem)] rounded-t-3xl rounded-b-none bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-h-[90vh] sm:rounded-2xl sm:p-6
          [&>button:last-child]:inline-flex [&>button:last-child]:size-11 [&>button:last-child]:items-center [&>button:last-child]:justify-center
          [&>button:last-child:focus-visible]:ring-2 [&>button:last-child:focus-visible]:ring-blue-600 [&>button:last-child:focus-visible]:bg-blue-50"
      >
        <DialogHeader className="mb-4 pr-8">
          <DialogTitle>{activeDeposit?.status === 'pending' ? 'Ringkasan deposit' : 'Isi saldo'}</DialogTitle>
          {!activeDepositBlocksNew && (
            <DialogDescription>
              Pilih metode pembayaran manual atau otomatis, lalu buat deposit untuk melihat instruksi pembayaran.
            </DialogDescription>
          )}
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
          <div data-drawer-scroll className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-0.5">
            {isLoading && !activeDeposit ? <LoadingState message="Memuat metode pembayaran…" /> : null}
            {activeDeposit?.status === 'pending' && (
              <DepositSummary
                key={activeDeposit.id}
                deposit={activeDeposit}
                method={depositMethod}
                whatsappLink={activeDepositWhatsappLink}
                onError={setError}
              />
            )}
            {activeDeposit && activeDeposit.status !== 'pending' && (
              <section className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold">{activeDeposit.paymentMethodLabel}</p>
                  <Badge variant={activeDeposit.status === 'approved' ? 'success' : activeDeposit.status === 'rejected' ? 'destructive' : 'warning'}>
                    {activeDeposit.status === 'cancelling' ? 'Membatalkan' : activeDeposit.status === 'approved' ? 'Disetujui' : 'Ditolak'}
                  </Badge>
                </div>
                {activeDeposit.status === 'cancelling' ? (
                  <p className="text-amber-800">Pembatalan sedang diproses. Jangan bayar tagihan ini.</p>
                ) : (
                  <p>{formatRupiah(activeDeposit.payableAmount ?? activeDeposit.amount)}</p>
                )}
                {activeDeposit.adminNote && <p className="break-words text-slate-600">{activeDeposit.adminNote}</p>}
                {activeDeposit.status === 'approved' && activeDeposit.listenerEnvironment !== 'sandbox' && (
                  <p className="text-xs text-emerald-700">Saldo sudah diperbarui.</p>
                )}
              </section>
            )}
            {activeDeposit && activeDepositBlocksNew ? (
              <Button
                type="button"
                variant="outline"
                className="w-full border-transparent bg-transparent text-rose-700 shadow-none hover:bg-rose-50 hover:text-rose-800 focus-visible:ring-2 focus-visible:ring-rose-600"
                onClick={() => setCancelDepositId(activeDeposit.id)}
                disabled={isCancelling}
              >
                {isCancelling
                  ? 'Membatalkan deposit…'
                  : activeDeposit.status === 'cancelling'
                    ? 'Coba batalkan lagi'
                    : 'Batalkan deposit'}
              </Button>
            ) : (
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
                  disabled={isSubmitting || isCancelling}
                />
                <p className="text-xs text-slate-500">Minimal Rp 1.000. {listenerMethod === 'qris' ? 'Deposit QRIS maksimal Rp 500.000.' : 'Metode ini maksimal Rp 100.000.000.'}</p>
              </div>
            )}

            {(methods.length > 0 || listenerAvailable) && !activeDepositBlocksNew && (
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-medium">Pilih metode pembayaran</legend>
                <div className="motion-stagger space-y-2">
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

            {!activeDepositBlocksNew && !methods.length && !listenerAvailable && !isLoading ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">
                Belum ada metode pembayaran aktif. Hubungi admin.
              </p>
            ) : null}
          </div>
        )}
        {cutoff.active && !activeDepositBlocksNew && (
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
