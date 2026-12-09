'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Coins,
  ReceiptText,
  ShoppingBag,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import BalanceCard from '@/components/BalanceCard';
import DepositModal from '@/components/DepositModal';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

interface CustomerDashboardProps {
  userName: string;
}

interface DailyOverview {
  totalTransactions: number;
  successfulTransactions: number;
  pendingTransactions: number;
  failedTransactions: number;
  totalSpent: number;
  generatedAt: string;
}

interface MemberOverview {
  successfulTransactions: number;
  pendingTransactions: number;
  successfulProfit: number;
}

function isDailyOverview(value: unknown): value is DailyOverview {
  if (typeof value !== 'object' || value === null) return false;
  const data = value as Record<string, unknown>;
  return [
    data.totalTransactions,
    data.successfulTransactions,
    data.pendingTransactions,
    data.failedTransactions,
    data.totalSpent,
  ].every((item) => typeof item === 'number' && Number.isSafeInteger(item) && item >= 0) &&
    typeof data.generatedAt === 'string' &&
    !Number.isNaN(new Date(data.generatedAt).getTime());
}

const dailyMetrics: {
  key: keyof DailyOverview;
  label: string;
  href: string;
  icon: LucideIcon;
  tone: string;
  currency?: boolean;
}[] = [
  { key: 'totalTransactions', label: 'Total transaksi', href: 'transactions', icon: ReceiptText, tone: 'text-slate-900' },
  { key: 'totalSpent', label: 'Total belanja', href: 'transactions', icon: ShoppingBag, tone: 'text-blue-700', currency: true },
  { key: 'pendingTransactions', label: 'Menunggu', href: 'transactions?status=pending', icon: Clock, tone: 'text-amber-700' },
  { key: 'successfulTransactions', label: 'Sukses', href: 'transactions?status=success', icon: CheckCircle2, tone: 'text-emerald-700' },
  { key: 'failedTransactions', label: 'Gagal', href: 'transactions?status=failed', icon: XCircle, tone: 'text-rose-700' },
];

export default function CustomerDashboard({ userName }: CustomerDashboardProps) {
  const { currentUser, transactions, transactionsPending, products } = usePPOB();
  const isMember = currentUser?.role === 'agent';
  const dashboardBase = isMember ? '/agent' : '/dashboard';
  const [overview, setOverview] = useState<DailyOverview | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [isDepositOpen, setIsDepositOpen] = useState(false);
  const userId = currentUser?.id;

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setIsLoadingOverview(true);
    setOverviewError('');
    try {
      const response = await fetch('/api/user/overview', {
        cache: 'no-store',
        signal,
      });
      const result: unknown = await response.json();
      if (!response.ok || !isDailyOverview(result)) {
        const errorMessage =
          typeof result === 'object' &&
          result !== null &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Ringkasan transaksi hari ini gagal dimuat.';
        throw new Error(errorMessage);
      }
      setOverview(result);
    } catch (error) {
      if (!signal?.aborted) {
        setOverviewError(
          error instanceof Error ? error.message : 'Ringkasan transaksi hari ini gagal dimuat.',
        );
      }
    } finally {
      if (!signal?.aborted) setIsLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => void loadOverview(controller.signal), 0);
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [loadOverview, userId]);

  const recentTransactions = transactions.slice(0, 5);

  return (
    <div className="dashboard-content flex flex-1 flex-col space-y-6">
      <BalanceCard userName={userName} onOpenDeposit={() => setIsDepositOpen(true)} />

      <Card id="customer-daily" className="scroll-mt-24">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">Transaksi hari ini</CardTitle>
              <CardDescription>Ringkasan aktivitas akun berdasarkan waktu WIB.</CardDescription>
            </div>
            <Link
              href={`${dashboardBase}/transactions`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
            >
              Lihat semua
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {overviewError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <p role="alert" className="text-sm text-rose-700">{overviewError}</p>
              <button
                type="button"
                onClick={() => void loadOverview()}
                className="mt-2 text-xs font-semibold text-rose-700 underline"
              >
                Coba lagi
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {dailyMetrics.map((metric) => {
                const Icon = metric.icon;
                const value = overview?.[metric.key];
                const formatted = metric.currency
                  ? `Rp ${(value ?? 0).toLocaleString('id-ID')}`
                  : (value ?? 0).toLocaleString('id-ID');
                return (
                  <Link
                    key={metric.key}
                    href={`${dashboardBase}/${metric.href}`}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 transition hover:border-blue-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <span className="flex items-center gap-2 text-[11px] text-slate-500">
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {metric.label}
                    </span>
                    {isLoadingOverview ? (
                      <Skeleton className="mt-2 h-6 w-16" />
                    ) : (
                      <span className={`mt-1 block text-lg font-bold ${metric.tone}`}>
                        {formatted}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base">Transaksi terakhir</CardTitle>
                <CardDescription>5 aktivitas terbaru akun Anda.</CardDescription>
              </div>
              <Link
                href={`${dashboardBase}/transactions`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
              >
                Semua
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {transactionsPending && recentTransactions.length === 0 ? (
              <div className="space-y-3">
                {[0, 1, 2].map((index) => (
                  <div key={index} className="flex items-center justify-between gap-3">
                    <Skeleton className="h-10 w-40" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                ))}
              </div>
            ) : recentTransactions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                Belum ada transaksi. Mulai dari katalog untuk bertransaksi.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentTransactions.map((trx) => {
                  const status = trx.status === 'success'
                    ? 'text-emerald-700'
                    : trx.status === 'pending'
                      ? 'text-amber-700'
                      : 'text-rose-700';
                  return (
                    <li key={trx.id}>
                      <Link
                        href={`${dashboardBase}/transactions`}
                        className="flex items-center justify-between gap-3 py-3 transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-900">
                            {trx.productName}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-500">
                            {trx.referenceId} · {trx.destination}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-bold text-slate-900">
                            Rp {trx.amount.toLocaleString('id-ID')}
                          </span>
                          <span className={`block text-[11px] font-semibold ${status}`}>
                            {trx.status === 'success'
                              ? 'Sukses'
                              : trx.status === 'pending'
                                ? 'Menunggu'
                                : 'Gagal'}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {isMember ? (
          <MemberPanel products={products} />
        ) : (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Belanja lagi</CardTitle>
              <CardDescription>
                Pulsa, paket data, token listrik, dan tagihan bulanan siap dibeli.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Link
                href="/#product-catalog"
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800"
              >
                Buka katalog produk
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/cek-pesanan"
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Cek pesanan
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />
    </div>
  );
}

function MemberPanel({ products }: { products: ReturnType<typeof usePPOB>['products'] }) {
  const [overview, setOverview] = useState<MemberOverview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/agent/overview', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as Partial<MemberOverview> & { error?: string };
        if (
          !response.ok ||
          !Number.isSafeInteger(result.successfulTransactions) ||
          !Number.isSafeInteger(result.pendingTransactions) ||
          !Number.isSafeInteger(result.successfulProfit)
        ) {
          throw new Error(result.error ?? 'Ringkasan transaksi Member gagal dimuat.');
        }
        setOverview({
          successfulTransactions: result.successfulTransactions as number,
          pendingTransactions: result.pendingTransactions as number,
          successfulProfit: result.successfulProfit as number,
        });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error ? reason.message : 'Ringkasan transaksi Member gagal dimuat.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const memberPrices = products.slice(0, 5);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Coins className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Keuntungan Member
            </CardTitle>
            <CardDescription>Margin transaksi sukses dan harga khusus member.</CardDescription>
          </div>
          <Badge variant="success" className="text-[10px]">Harga Member</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-[11px] text-emerald-800">Total margin</p>
            {loading ? (
              <Skeleton className="mt-2 h-6 w-20" />
            ) : (
              <p className="mt-1 text-lg font-bold text-emerald-700">
                {overview ? `Rp ${overview.successfulProfit.toLocaleString('id-ID')}` : '—'}
              </p>
            )}
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
            <p className="text-[11px] text-blue-800">Penjualan sukses</p>
            {loading ? (
              <Skeleton className="mt-2 h-6 w-20" />
            ) : (
              <p className="mt-1 text-lg font-bold text-blue-700">
                {overview ? `${overview.successfulTransactions} transaksi` : '—'}
              </p>
            )}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {error}
          </p>
        )}

        {overview?.pendingTransactions ? (
          <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {overview.pendingTransactions} transaksi masih diproses
          </p>
        ) : null}

        {memberPrices.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs text-slate-600">
              <caption className="sr-only">Perbandingan harga jual dan harga member</caption>
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2.5">Produk</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Jual</th>
                  <th scope="col" className="px-3 py-2.5 text-right text-emerald-700">Member</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {memberPrices.map((product) => {
                  const memberPrice = product.sellPriceAgent ?? product.sellPriceUser;
                  const margin = product.sellPriceUser - memberPrice;
                  return (
                    <tr key={product.id}>
                      <td className="px-3 py-2.5">
                        <span className="block font-semibold text-slate-900">{product.name}</span>
                        <span className="block text-[10px] text-slate-400">
                          {product.operator} · {product.category}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-500">
                        Rp {product.sellPriceUser.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                        Rp {memberPrice.toLocaleString('id-ID')}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-600">
                        +Rp {margin.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}