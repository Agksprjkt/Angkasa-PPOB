'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { toDataURL } from 'qrcode';
import { ArrowLeft, CheckCircle2, Clock3, Download, Printer, QrCode, Receipt, RefreshCw, RotateCcw, History, MessageCircleQuestion, Share2, XCircle } from 'lucide-react';
import ReceiptModal from '@/components/ReceiptModal';
import PaymentResultDialog from '@/components/PaymentResultDialog';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import Header from '@/components/Header';
import AuthModal from '@/components/AuthModal';
import DepositModal from '@/components/DepositModal';
import { Button } from '@/components/ui/button';
import { CrystalLoader, LoadingOverlay, LoadingState } from '@/components/ui/crystal-loader';
import { usePPOB } from '@/context/PPOBContext';
import { canManageUnpaidOrder } from '@/lib/order-actions';
import { downloadQrImage, qrImageFileName, shareQrImage } from '@/lib/qris-image';
import {
  defaultStoreIdentity,
  downloadReceiptImage,
  shareReceiptImage,
  type StoreIdentity,
} from '@/lib/receipt-image';
import type { Transaction } from '@/types/ppob';

interface OrderInvoice {
  id: string;
  invoiceNumber: string;
  productName: string;
  destination: string;
  totalPay: number;
  payableAmount: number;
  uniqueCodeCredited?: number;
  voucherCode: string | null;
  discountAmount: number;
  paymentStatus: 'unpaid' | 'paid' | 'expired' | 'review';
  transactionStatus: 'pending' | 'processing' | 'success' | 'failed';
  qrString: string | null;
  listenerMethod: 'qris' | 'account' | null;
  listenerAccount: { id: string; name: string; bank: string; accountNumber: string } | null;
  expiresAt: string;
  createdAt: string;
}

interface OrderAccess {
  id: string;
  accessToken: string | null;
}

function formatCurrency(value: number) {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

function readStoredOrderAccess(): OrderAccess | null {
  try {
    const saved = sessionStorage.getItem('payku:pending-order');
    if (!saved) return null;
    const access = JSON.parse(saved) as Partial<OrderAccess>;
    return typeof access.accessToken === 'string'
      ? { id: typeof access.id === 'string' ? access.id : '', accessToken: access.accessToken }
      : null;
  } catch {
    return null;
  }
}

const paymentStatusLabels: Record<OrderInvoice['paymentStatus'], string> = {
  unpaid: 'Belum dibayar',
  paid: 'Sudah dibayar',
  expired: 'Dibatalkan',
  review: 'Perlu diperiksa',
};

const transactionStatusLabels: Record<OrderInvoice['transactionStatus'], string> = {
  pending: 'Menunggu',
  processing: 'Diproses',
  success: 'Berhasil',
  failed: 'Gagal',
};

export default function OrderInvoicePage() {
  const params = useParams<{ invoiceId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnToOrders = searchParams.get('from') === 'lookup';
  const { currentUser, addToast } = usePPOB();
  const invoiceId = params.invoiceId;
  const [invoice, setInvoice] = useState<OrderInvoice | null>(null);
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [qrImage, setQrImage] = useState<{ qrString: string; dataUrl: string } | null>(null);
  const [error, setError] = useState('');
  const [paymentCheckError, setPaymentCheckError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isDepositOpen, setIsDepositOpen] = useState(false);
  const [pollAttempts, setPollAttempts] = useState(0);
  const [supportPhone, setSupportPhone] = useState('');
  const [isActing, setIsActing] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [qrActionMessage, setQrActionMessage] = useState('');
  const successNotified = useRef(false);
  const failureNotified = useRef(false);
  const [storeIdentity, setStoreIdentity] = useState<StoreIdentity>(defaultStoreIdentity);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptMessage, setReceiptMessage] = useState('');
  const [paymentResult, setPaymentResult] = useState<{
    tone: 'success' | 'error' | 'pending';
    title: string;
    message: string;
    details?: { label: string; value: string; mono?: boolean }[];
    highlight?: { label: string; value: string };
    withReceipt?: boolean;
  } | null>(null);
  const qrSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/receipt-identity', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: Partial<StoreIdentity> | null) => {
        if (!active) return;
        if (typeof body?.supportPhone === 'string') setSupportPhone(body.supportPhone.trim());
        setStoreIdentity({
          storeName: typeof body?.storeName === 'string' && body.storeName
            ? body.storeName
            : defaultStoreIdentity.storeName,
          supportPhone: typeof body?.supportPhone === 'string' ? body.supportPhone : '',
          logoUrl: typeof body?.logoUrl === 'string' ? body.logoUrl : null,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const accessHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    // A lookup grant from Cek Pesanan proves the buyer typed the full order code.
    let grant: string | null = null;
    try {
      grant = sessionStorage.getItem('payku:order-lookup-grant');
    } catch {
      grant = null;
    }
    const token = readStoredOrderAccess()?.accessToken ?? grant;
    if (token) headers['X-Order-Access-Token'] = token;
    return headers;
  }, []);

  const refreshOrder = useCallback(async () => {
    const response = await fetch(`/api/orders/${encodeURIComponent(invoiceId)}`, {
      headers: accessHeaders(),
      cache: 'no-store',
    });
    const result = await response.json() as {
      invoice?: OrderInvoice;
      transaction?: Transaction | null;
      paymentCheckError?: string | null;
      error?: string;
    };
    if (!response.ok || (!result.invoice && !result.transaction)) {
      throw new Error(result.error === 'ORDER_NOT_FOUND'
        ? 'Detail pesanan hanya dapat dibuka dari perangkat yang membuat pesanan. Hubungi admin dengan menyertakan kode pesanan.'
        : result.error ?? 'Status pesanan tidak dapat dimuat.');
    }
    setInvoice(result.invoice ?? null);
    setTransaction(result.transaction ?? null);
    setPaymentCheckError(result.paymentCheckError
      ? result.paymentCheckError === 'PAYMENT_INITIALIZING'
        ? 'Pembayaran sedang disiapkan. Halaman ini akan diperbarui otomatis.'
        : 'Status pembayaran belum dapat dipastikan. Periksa kembali beberapa saat lagi.'
      : '');
    setError('');
  }, [accessHeaders, invoiceId]);

  const runOrderAction = useCallback(async () => {
    if (isActing) return;
    setIsActing(true);
    setActionError('');
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(invoiceId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...accessHeaders() },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const result = await response.json() as {
        invoice?: OrderInvoice;
        error?: string;
      };
      if (!response.ok || !result.invoice) {
        throw new Error(result.error === 'ORDER_NOT_CANCELLABLE'
          ? 'Pesanan ini sudah tidak dapat dibatalkan.'
          : result.error ?? 'Pesanan tidak dapat diperbarui.');
      }
      setInvoice(result.invoice);
      addToast(
        'Pesanan dibatalkan',
        'Pesanan ini sudah dibatalkan. Silakan buat pesanan baru bila masih dibutuhkan.',
        'success',
      );
      setIsCancelOpen(false);
    } catch (actionFailure) {
      setActionError(
        actionFailure instanceof Error ? actionFailure.message : 'Pesanan tidak dapat diperbarui.',
      );
    } finally {
      setIsActing(false);
    }
  }, [accessHeaders, addToast, invoiceId, isActing]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await refreshOrder();
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Status pesanan gagal dimuat.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [refreshOrder]);

  const refreshManually = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshOrder();
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : 'Status pesanan gagal diperbarui.');
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, refreshOrder]);

  const isPending = invoice
    ? invoice.paymentStatus === 'unpaid' ||
      (invoice.paymentStatus === 'paid' &&
        (invoice.transactionStatus === 'pending' || invoice.transactionStatus === 'processing'))
    : transaction?.status === 'pending';

  const pollLimitReached = pollAttempts >= 40;

  useEffect(() => {
    if (!isPending || pollLimitReached) return;
    const expiresAt = invoice?.expiresAt ? new Date(invoice.expiresAt).getTime() : null;
    if (expiresAt !== null && expiresAt < Date.now()) return;
    // Back off after the first 10 attempts so an abandoned tab stops hammering.
    const delay = pollAttempts < 10 ? 8_000 : 20_000;
    const timer = window.setTimeout(() => {
      setPollAttempts((attempts) => attempts + 1);
      void refreshOrder().catch((refreshError: unknown) => {
        setError(refreshError instanceof Error ? refreshError.message : 'Status pesanan gagal diperbarui.');
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [invoice?.expiresAt, isPending, pollAttempts, pollLimitReached, refreshOrder]);

  const orderSucceeded = (invoice?.transactionStatus ?? transaction?.status) === 'success';
  const orderFailed = (invoice?.transactionStatus ?? transaction?.status) === 'failed';

  useEffect(() => {
    if (!orderSucceeded || successNotified.current) return;
    successNotified.current = true;
    const rows = [
      { label: 'Produk', value: invoice?.productName ?? transaction?.productName ?? '-' },
      { label: 'Tujuan', value: invoice?.destination ?? transaction?.destination ?? '-', mono: true },
    ];
    if (transaction?.sn?.trim()) {
      rows.push({ label: 'SN / Token', value: transaction.sn.trim(), mono: true });
    }
    const vendorTrxId = transaction?.vendorResponse?.trxId?.trim();
    if (vendorTrxId) {
      rows.push({ label: 'ID Transaksi', value: vendorTrxId, mono: true });
    }
    setPaymentResult({
      tone: 'success',
      title: 'Pembayaran berhasil',
      message: 'Pembayaran diterima dan pesanan sudah diproses oleh provider.',
      highlight: {
        label: 'Total dibayar',
        value: formatCurrency(invoice?.payableAmount ?? transaction?.amount ?? 0),
      },
      details: rows,
      withReceipt: Boolean(transaction),
    });
  }, [invoice, orderSucceeded, transaction]);

  useEffect(() => {
    if (!orderFailed || failureNotified.current) return;
    failureNotified.current = true;
    const vendor = transaction?.vendorResponse;
    setPaymentResult({
      tone: 'error',
      title: 'Pesanan gagal',
      message: vendor?.message?.trim()
        ? `${vendor.message}${vendor.rc && vendor.rc !== vendor.message ? ` (kode ${vendor.rc})` : ''}`
        : 'Provider menolak pesanan. Bila saldo belum kembali, hubungi admin dengan kode pesanan di bawah.',
      details: [
        { label: 'Produk', value: invoice?.productName ?? transaction?.productName ?? '-' },
        { label: 'Tujuan', value: invoice?.destination ?? transaction?.destination ?? '-', mono: true },
        {
          label: 'Kode pesanan',
          value: invoice?.invoiceNumber ?? transaction?.referenceId ?? '-',
          mono: true,
        },
        { label: 'Total', value: formatCurrency(invoice?.payableAmount ?? transaction?.amount ?? 0) },
      ],
    });
  }, [invoice, orderFailed, transaction]);

  useEffect(() => {
    const qrString = invoice?.qrString;
    if (!qrString || invoice?.paymentStatus !== 'unpaid') {
      return;
    }
    // AutoMutasi already renders the QR server-side and returns a PNG data URL;
    // only a raw payload needs encoding here.
    if (qrString.startsWith('data:image/png;base64,')) return;
    let active = true;
    void toDataURL(qrString, { margin: 2, width: 280, errorCorrectionLevel: 'L' })
      .then((dataUrl) => {
        if (active) setQrImage({ qrString, dataUrl });
      })
      .catch((qrError: unknown) => {
        if (active) {
          setError(qrError instanceof Error ? qrError.message : 'QRIS tidak dapat ditampilkan.');
        }
      });
    return () => {
      active = false;
    };
  }, [invoice?.paymentStatus, invoice?.qrString]);

  const qrDataUrl = useMemo(() => {
    const qrString = invoice?.qrString;
    if (!qrString) return null;
    if (qrString.startsWith('data:image/png;base64,')) return qrString;
    return qrImage?.qrString === qrString ? qrImage.dataUrl : null;
  }, [invoice?.qrString, qrImage]);

  const total = invoice
    ? invoice.payableAmount ?? invoice.totalPay
    : transaction?.amount ?? 0;
  const canManagePayment = Boolean(invoice && canManageUnpaidOrder(invoice));
  const orderStatus = useMemo(() => {
    const status = invoice?.transactionStatus ?? transaction?.status;
    // Vendor reason is the buyer's own order outcome; hide our internal markers.
    const vendor = transaction?.vendorResponse;
    const vendorReason = vendor?.message && !['OUTCOME_UNCLEAR', 'SUBMITTING'].includes(vendor.rc ?? '')
      ? `${vendor.message}${vendor.rc && vendor.rc !== vendor.message ? ` (kode ${vendor.rc})` : ''}`
      : null;
    if (status === 'failed') {
      return { title: 'Pesanan gagal', needsAdmin: true, icon: XCircle, vendorReason, tone: 'error' as const };
    }
    if (invoice?.paymentStatus === 'review') {
      return { title: 'Pembayaran perlu diperiksa', needsAdmin: true, icon: XCircle, vendorReason, tone: 'warning' as const };
    }
    if (invoice?.paymentStatus === 'expired') {
      return { title: 'Pesanan dibatalkan', needsAdmin: false, icon: XCircle, vendorReason: null, tone: 'neutral' as const };
    }
    if (status === 'success') {
      return { title: 'Pesanan berhasil', needsAdmin: false, icon: CheckCircle2, vendorReason: null, tone: 'success' as const };
    }
    if (invoice?.paymentStatus === 'paid') {
      return { title: 'Pesanan diproses', needsAdmin: false, icon: Clock3, vendorReason: null, tone: 'info' as const };
    }
    if (invoice?.qrString || invoice?.listenerMethod === 'account') {
      return { title: 'Menunggu pembayaran', needsAdmin: false, icon: Clock3, vendorReason: null, tone: 'info' as const };
    }
    return { title: 'Menyiapkan pembayaran', needsAdmin: false, icon: Clock3, vendorReason: null, tone: 'neutral' as const };
  }, [invoice, transaction]);
  const StatusIcon = orderStatus.icon;
  const statusToneClass = orderStatus.tone === 'success'
    ? 'bg-emerald-50 ring-1 ring-emerald-100'
    : orderStatus.tone === 'error'
      ? 'bg-rose-50 ring-1 ring-rose-100'
      : orderStatus.tone === 'warning'
        ? 'bg-amber-50 ring-1 ring-amber-100'
        : 'bg-sky-50 ring-1 ring-sky-100';
  const statusIconClass = orderStatus.tone === 'success'
    ? 'bg-emerald-100 text-emerald-700'
    : orderStatus.tone === 'error'
      ? 'bg-rose-100 text-rose-600'
      : orderStatus.tone === 'warning'
        ? 'bg-amber-100 text-amber-700'
        : 'bg-sky-100 text-sky-700';
  const statusHint = orderStatus.tone === 'success'
    ? 'Pembayaran diterima dan pesanan sudah dikirim ke tujuan.'
    : orderStatus.tone === 'error'
      ? 'Pesanan tidak berhasil diproses. Cek respons penyedia di bawah.'
      : orderStatus.tone === 'warning'
        ? 'Pembayaran perlu diperiksa admin sebelum pesanan dilanjutkan.'
        : 'Status akan diperbarui otomatis saat pembayaran diterima.';
  const detailRows = useMemo(() => {
    const orderCode = invoice?.invoiceNumber ?? transaction?.referenceId ?? '-';
    const rows: { label: string; value: string; mono?: boolean }[] = [
      { label: 'Kode pesanan', value: orderCode, mono: true },
    ];
    // A balance order has no invoice, so its referenceId is the order code;
    // printing it twice would only confuse the buyer.
    if (transaction?.referenceId && transaction.referenceId !== orderCode) {
      rows.push({ label: 'Ref ID', value: transaction.referenceId, mono: true });
    }
    rows.push(
      { label: 'Produk', value: invoice?.productName ?? transaction?.productName ?? '-' },
      { label: 'Tujuan', value: invoice?.destination ?? transaction?.destination ?? '-', mono: true },
    );
    if (invoice?.voucherCode && invoice.discountAmount > 0) {
      rows.push({
        label: `Diskon ${invoice.voucherCode}`,
        value: `- ${formatCurrency(invoice.discountAmount)}`,
      });
    }
    if (invoice) {
      rows.push({ label: 'Harga termasuk biaya (setelah diskon)', value: formatCurrency(invoice.totalPay) });
      rows.push({ label: 'Kode unik', value: formatCurrency(invoice.payableAmount - invoice.totalPay) });
      if (invoice.uniqueCodeCredited) {
        rows.push({ label: 'Kode unik masuk saldo', value: formatCurrency(invoice.uniqueCodeCredited) });
      }
    }
    rows.push({ label: 'Total bayar', value: formatCurrency(total) });
    rows.push(
      { label: 'Status pembayaran', value: paymentStatusLabels[invoice?.paymentStatus ?? 'paid'] },
      { label: 'Status pesanan', value: transactionStatusLabels[invoice?.transactionStatus ?? transaction?.status ?? 'pending'] },
    );
    if (orderStatus.vendorReason) {
      rows.push({ label: 'Respons penyedia', value: orderStatus.vendorReason });
    }
    // The provider's transaction id is the reference its own support desk asks
    // for, so it is more useful to the buyer than a generic "Transaksi Sukses".
    const vendorTrxId = transaction?.vendorResponse?.trxId?.trim();
    if (vendorTrxId) {
      rows.push({ label: 'ID Transaksi', value: vendorTrxId, mono: true });
    } else if (
      !orderStatus.vendorReason &&
      // A finished order already says "Berhasil" above; repeating the provider's
      // "Transaksi Sukses (kode 00)" adds noise instead of information.
      transaction?.status !== 'success' &&
      transaction?.vendorResponse?.message?.trim()
    ) {
      const vendor = transaction.vendorResponse;
      rows.push({
        label: 'Respons penyedia',
        value: `${vendor.message.trim()}${vendor.code && vendor.code !== vendor.message ? ` (kode ${vendor.code})` : ''}`,
      });
    }
    return rows;
  }, [invoice, orderStatus.vendorReason, total, transaction]);
  const adminContact = useMemo(() => {
    const digits = supportPhone.replace(/\D/g, '').replace(/^0/, '62');
    if (!digits) return { href: '/bantuan', external: false };
    const reference = invoice?.invoiceNumber ?? transaction?.referenceId ?? '';
    const text = encodeURIComponent(
      `Halo admin, pesanan ${reference} gagal diproses. Saya ingin mengajukan pengembalian dana atau mencoba ulang pesanan.`,
    );
    return { href: `https://wa.me/${digits}?text=${text}`, external: true };
  }, [invoice?.invoiceNumber, supportPhone, transaction?.referenceId]);

  const runReceiptAction = useCallback(async (
    action: (tx: Transaction, store: StoreIdentity) => Promise<string>,
  ) => {
    if (!transaction || receiptBusy) return;
    setReceiptBusy(true);
    setReceiptMessage('');
    try {
      setReceiptMessage(await action(transaction, storeIdentity));
    } catch (receiptError) {
      if (receiptError instanceof DOMException && receiptError.name === 'AbortError') return;
      setReceiptMessage(
        receiptError instanceof Error ? receiptError.message : 'Struk gagal disiapkan.',
      );
    } finally {
      setReceiptBusy(false);
    }
  }, [receiptBusy, storeIdentity, transaction]);

  const receiptActions = paymentResult?.withReceipt && transaction
    ? {
      busy: receiptBusy,
      message: receiptMessage,
      storeName: storeIdentity.storeName,
      logoUrl: storeIdentity.logoUrl,
      onPrint: () => window.print(),
      onShare: () => void runReceiptAction(shareReceiptImage),
      onSave: () => void runReceiptAction(downloadReceiptImage),
    }
    : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f5fb]">
      <Header
        activeTab="orders"
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenHistory={() => router.push('/dashboard/transactions')}
        onOpenOrders={() => router.push('/cek-pesanan')}
        onOpenLegal={() => router.push('/legal')}
        onOpenDeposit={() => setIsDepositOpen(true)}
        mobileBack
        // Lookup invoices return to Cek Pesanan even when already completed.
        backFallback={returnToOrders ? '/cek-pesanan' : orderSucceeded ? '/' : '/cek-pesanan'}
      />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-xl">
        <Link href={returnToOrders ? '/cek-pesanan' : '/'} className="mb-5 hidden items-center gap-2 text-sm font-semibold text-slate-600 hover:text-sky-700 md:inline-flex">
          <ArrowLeft className="h-4 w-4" />
          {returnToOrders ? 'Kembali ke daftar pesanan' : 'Kembali ke katalog'}
        </Link>

        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_24px_60px_-32px_rgba(15,23,42,0.28)]">
          <div className="relative overflow-hidden bg-gradient-to-br from-sky-600 via-sky-700 to-indigo-700 px-5 py-6 text-white sm:px-7">
            <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-white/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-cyan-300/20 blur-3xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-100/90">
                  {invoice ? 'Invoice pembayaran' : 'Detail pesanan'}
                </p>
                <h1 className="mt-1 truncate text-xl font-bold tracking-tight">
                  {invoice?.invoiceNumber ?? transaction?.referenceId ?? 'Memuat pesanan...'}
                </h1>
                <p className="mt-1 text-xs text-sky-100/80">
                  {invoice
                    ? `Dibuat ${new Date(invoice.createdAt).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}`
                    : 'Rincian transaksi'}
                </p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                <Receipt className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="relative mt-5 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/20">
              <p className="text-[11px] font-medium uppercase tracking-wide text-sky-100/80">
                Total bayar
              </p>
              {/* The amount is the reason this page exists, so it gets its own row
                  and is never truncated; the product name wraps below it. */}
              <p className="mt-0.5 break-words text-2xl font-bold tracking-tight">
                {formatCurrency(total)}
              </p>
              <p className="mt-1 break-words text-xs text-sky-100/90">
                {invoice?.productName ?? transaction?.productName ?? '-'}
              </p>
            </div>
          </div>

          <div className="space-y-5 px-5 py-6 sm:px-7">
            {isLoading ? (
              <LoadingState message="Memuat detail pesanan..." />
            ) : error && !invoice && !transaction ? (
              <div role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
                {error}
              </div>
            ) : (
              <>
                <div className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 ${statusToneClass}`} aria-live="polite">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${statusIconClass}`}>
                    <StatusIcon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">{orderStatus.title}</h2>
                    <p className="mt-0.5 text-xs text-slate-600">{statusHint}</p>
                  </div>
                </div>

                <dl className="overflow-hidden rounded-2xl border border-slate-200/80">
                  {detailRows.map((row, index) => (
                    <div
                      key={row.label}
                      className={`flex items-start justify-between gap-4 px-4 py-3 text-sm ${
                        index % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'
                      }`}
                    >
                      <dt className="shrink-0 text-slate-500">{row.label}</dt>
                      <dd
                        className={`max-w-[65%] break-all text-right text-slate-900 ${
                          row.mono ? 'font-mono text-[13px]' : ''
                        } ${row.label === 'Total' ? 'font-bold text-sky-700' : 'font-semibold'}`}
                      >
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {transaction?.sn?.trim() && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                      SN / Token
                    </p>
                    <p className="mt-1 break-all font-mono text-sm font-bold text-emerald-900">
                      {transaction.sn.trim()}
                    </p>
                  </div>
                )}

                {canManagePayment && (
                  <div className="grid gap-2 rounded-2xl border border-slate-200 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Kelola pesanan
                    </p>
                    {invoice?.qrString && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          qrSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          qrSectionRef.current?.focus();
                        }}
                      >
                        <QrCode className="mr-2 h-4 w-4" />
                        Lanjutkan pembayaran
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => setIsCancelOpen(true)}
                      disabled={isActing}
                    >
                      <XCircle className="mr-2 h-4 w-4" />
                      Batalkan pesanan
                    </Button>
                  </div>
                )}

                {invoice?.paymentStatus === 'unpaid' && invoice.listenerMethod === 'account' && invoice.listenerAccount && (
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Transfer bank
                    </p>
                    <dl className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-500">Bank</dt>
                        <dd className="font-semibold text-slate-900">{invoice.listenerAccount.bank || '-'}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-500">Nomor rekening</dt>
                        <dd className="font-mono font-semibold text-slate-900">{invoice.listenerAccount.accountNumber}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-500">Atas nama</dt>
                        <dd className="font-semibold text-slate-900">{invoice.listenerAccount.name}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-500">Nominal</dt>
                        <dd className="font-bold text-slate-900">{formatCurrency(total)}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs text-slate-500">
                      Transfer tepat {formatCurrency(total)} agar pembayaran terverifikasi otomatis.
                      Berlaku sampai {new Date(invoice.expiresAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}.
                    </p>
                  </div>
                )}

                {invoice?.paymentStatus === 'unpaid' && invoice.qrString && (
                  <div
                    ref={qrSectionRef}
                    tabIndex={-1}
                    className="scroll-mt-4 rounded-2xl border border-slate-200 p-4 text-center outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  >
                    {qrDataUrl ? (
                      <Image
                        src={qrDataUrl}
                        alt="QRIS pembayaran pesanan"
                        width={280}
                        height={280}
                        unoptimized
                        className="mx-auto h-64 w-64 max-w-full"
                      />
                    ) : (
                      <div className="mx-auto flex h-64 w-64 items-center justify-center rounded-xl bg-slate-50">
                        <CrystalLoader size={120} label="Menyiapkan QRIS" />
                      </div>
                    )}
                    <p className="mt-3 text-sm font-bold text-slate-900">
                      Bayar {formatCurrency(total)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      QRIS berlaku sampai {new Date(invoice.expiresAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (!qrDataUrl) return;
                          try {
                            setQrActionMessage(downloadQrImage(
                              qrDataUrl,
                              qrImageFileName('pesanan', invoice.invoiceNumber),
                            ));
                          } catch (downloadError) {
                            setQrActionMessage(
                              downloadError instanceof Error
                                ? downloadError.message
                                : 'QRIS gagal diunduh.',
                            );
                          }
                        }}
                        disabled={!qrDataUrl}
                      >
                        <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                        Unduh QRIS
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (!qrDataUrl) return;
                          void shareQrImage(
                            qrDataUrl,
                            qrImageFileName('pesanan', invoice.invoiceNumber),
                            `QRIS ${invoice.invoiceNumber} sebesar ${formatCurrency(total)}`,
                          )
                            .then(setQrActionMessage)
                            .catch((shareError: unknown) => {
                              if (shareError instanceof DOMException && shareError.name === 'AbortError') return;
                              setQrActionMessage(
                                shareError instanceof Error
                                  ? shareError.message
                                  : 'QRIS gagal dibagikan.',
                              );
                            });
                        }}
                        disabled={!qrDataUrl}
                      >
                        <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
                        Bagikan
                      </Button>
                    </div>
                    {qrActionMessage && (
                      <p role="status" className="mt-2 text-xs text-slate-600">
                        {qrActionMessage}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-slate-400">
                      Unduh gambarnya untuk membayar dari aplikasi bank atau e-wallet lain.
                    </p>
                  </div>
                )}

                {paymentCheckError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2">
                    <p role="status" className="text-sm text-amber-800">{paymentCheckError}</p>
                    <button
                      type="button"
                      onClick={() => void refreshManually()}
                      disabled={isRefreshing}
                      className="text-xs font-semibold text-amber-900 underline disabled:opacity-60"
                    >
                      {isRefreshing ? 'Memeriksa...' : 'Coba lagi'}
                    </button>
                  </div>
                )}
                {error && (
                  <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                    {error}
                  </p>
                )}
                {actionError && (
                  <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                    {actionError}
                  </p>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  {isPending && (
                    <Button
                      variant="outline"
                      onClick={() => void refreshManually()}
                      disabled={isRefreshing || isLoading}
                      aria-busy={isRefreshing}
                    >
                      {!isRefreshing && <RefreshCw className="mr-2 h-4 w-4" />}
                      {isRefreshing ? 'Memeriksa status...' : 'Cek status'}                    </Button>
                  )}
                  {orderStatus.needsAdmin && (
                    adminContact.external ? (
                      <a
                        href={adminContact.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2"
                      >
                        <MessageCircleQuestion className="mr-2 h-4 w-4" />
                        Hubungi admin
                      </a>
                    ) : (
                      <Button variant="outline" onClick={() => router.push('/bantuan')}>
                        <MessageCircleQuestion className="mr-2 h-4 w-4" />
                        Hubungi admin
                      </Button>
                    )
                  )}
                  {transaction?.status === 'success' && (
                    <Button
                      onClick={() => setIsReceiptOpen(true)}
                      className="bg-sky-600 text-white hover:bg-sky-700"
                    >
                      <Printer className="mr-2 h-4 w-4" />
                      Lihat / bagikan struk
                    </Button>
                  )}
                </div>

                {orderSucceeded && (
                  <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                    <Button variant="outline" onClick={() => router.push('/')}>
                      <RotateCcw className="mr-2 h-4 w-4" />
                      Pesan lagi
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => router.push(
                        currentUser ? '/dashboard/transactions' : '/cek-pesanan',
                      )}
                    >
                      <History className="mr-2 h-4 w-4" />
                      Riwayat transaksi
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
      </main>
      {transaction?.status === 'success' && isReceiptOpen && (
        <ReceiptModal transaction={transaction} onClose={() => setIsReceiptOpen(false)} />
      )}
      <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
      <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />
      <PaymentResultDialog
        open={Boolean(paymentResult)}
        tone={paymentResult?.tone ?? 'success'}
        title={paymentResult?.title ?? ''}
        message={paymentResult?.message ?? ''}
        details={paymentResult?.details}
        highlight={paymentResult?.highlight}
        receipt={receiptActions}
        onClose={() => {
          setPaymentResult(null);
          // Closing the outcome sheet means "done here"; the invoice stays reachable
          // through Cek Pesanan.
          router.push('/');
        }}
        primaryAction={{
          label: 'Lihat rincian pesanan',
          onClick: () => setPaymentResult(null),
        }}
        secondaryAction={{
          label: 'Pesan lagi',
          onClick: () => {
            setPaymentResult(null);
            router.push('/');
          },
        }}
      />
      <ConfirmationDialog
        open={isCancelOpen}
        onOpenChange={setIsCancelOpen}
        title="Batalkan pesanan?"
        description="Pesanan akan dibatalkan dan QRIS ini tidak dapat dibayar lagi. Lanjut?"
        confirmLabel="Ya, batalkan"
        cancelLabel="Tetap di sini"
        confirmDisabled={isActing}
        onConfirm={() => void runOrderAction()}
      />
      {isRefreshing && <LoadingOverlay message="Memeriksa status pembayaran…" />}
      {isActing && <LoadingOverlay message="Memperbarui pesanan…" />}
    </div>
  );
}
