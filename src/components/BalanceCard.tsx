'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Plus,
  ReceiptText,
  SearchCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import UserAvatar from '@/components/UserAvatar';

interface BalanceCardProps {
  userName: string;
  greeting?: string;
  compact?: boolean;
  onOpenDeposit: () => void;
}

const roleLabels: Record<string, string> = {
  agent: 'Member',
  admin: 'Admin',
  user: 'Pelanggan',
};

export default function BalanceCard({ userName, greeting, compact = false, onOpenDeposit }: BalanceCardProps) {
  const { balance, role, currentUser } = usePPOB();
  const [showBalance, setShowBalance] = useState(true);
  const [copied, setCopied] = useState(false);
  const dashboardBase = role === 'agent' ? '/agent' : '/dashboard';
  const accountNumber = currentUser?.publicId || currentUser?.phone || '';

  const copyAccountNumber = async () => {
    if (!accountNumber) return;
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked (insecure origin, denied permission); the number
      // stays visible on screen, so no fallback dialog is needed.
    }
  };

  return (
    <section
      aria-label={compact ? 'Profil dan saldo akun' : 'Profil dan saldo akun'}
      className={compact ? 'storefront-account-strip' : 'dashboard-hero rounded-[1.75rem] p-4 sm:rounded-2xl sm:p-6'}
    >
      {compact ? (
        <div className="storefront-wallet-card">
          <div className="storefront-wallet-card-head">
            <div className="storefront-account-identity">
              <span className="storefront-account-strip-icon" aria-hidden="true">
                <UserAvatar
                  name={currentUser?.name || userName}
                  image={currentUser?.image}
                  size="default"
                  className="h-8 w-8 border-0 bg-transparent"
                  fallbackClassName="bg-transparent text-white"
                  iconClassName="h-4 w-4"
                />
              </span>
              <div className="min-w-0">
                <p className="storefront-account-greeting">{greeting} 👋</p>
                <h2 className="truncate font-sans text-sm font-semibold" title={currentUser?.name || userName}>{(currentUser?.name || userName).toLocaleUpperCase('id-ID')}</h2>
              </div>
            </div>
            <span className="storefront-wallet-mark" aria-hidden="true"><Wallet className="h-5 w-5" /></span>
          </div>
          <div className="storefront-wallet-card-footer">
            <div className="storefront-wallet-balance-group">
              <div className="min-w-0">
                <p className="storefront-account-strip-label">Saldo tersedia</p>
                <p className="storefront-account-strip-amount">
                  {showBalance ? `Rp ${balance.toLocaleString('id-ID')}` : '••••••••'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBalance((visible) => !visible)}
                aria-label={showBalance ? 'Sembunyikan saldo' : 'Tampilkan saldo'}
                aria-pressed={!showBalance}
                className="storefront-wallet-visibility"
              >
                {showBalance ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {accountNumber && <p className="storefront-wallet-account-id" title={`ID ${accountNumber}`}>ID {accountNumber}</p>}
          </div>
        </div>
      ) : (
        <>
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              name={currentUser?.name || userName}
              image={currentUser?.image}
              size="lg"
              className="h-12 w-12 shrink-0 ring-1 ring-white/30"
              fallbackClassName="bg-white/15 text-white"
              iconClassName="h-5 w-5"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="min-w-0 truncate text-base font-semibold sm:text-lg">
                  {currentUser?.name || userName}
                </h2>
                <span className="shrink-0 rounded-full border border-white/30 bg-white/10 px-2 py-0.5 text-[10px] font-medium sm:px-3 sm:py-1 sm:text-xs">
                  {roleLabels[role] ?? 'Pelanggan'}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-300">
                <span className="shrink-0 font-medium text-white/65">ID</span>
                <span className="truncate">{accountNumber || 'Nomor belum tersedia'}</span>
                {accountNumber && (
                  <button
                    type="button"
                    onClick={() => void copyAccountNumber()}
                    aria-label="Salin nomor akun"
                    title="Salin nomor akun"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>
                )}
              </p>
              {copied && <p role="status" className="mt-0.5 text-[11px] font-medium text-emerald-200">Nomor tersalin</p>}
            </div>
          </div>
          <div className="mt-4 border-t border-white/20 pt-3 sm:mt-6 sm:pt-5">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-300">Saldo tersedia</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="min-w-0 break-all text-3xl font-semibold tracking-tight sm:text-4xl">
                {showBalance ? `Rp ${balance.toLocaleString('id-ID')}` : '••••••••'}
              </p>
              <button
                type="button"
                onClick={() => setShowBalance((visible) => !visible)}
                aria-label={showBalance ? 'Sembunyikan saldo' : 'Tampilkan saldo'}
                aria-pressed={!showBalance}
                className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {showBalance ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={onOpenDeposit}
                className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-blue-800 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" /> Isi saldo
              </button>
            </div>
          </div>
          <QuickActions dashboardBase={dashboardBase} />
        </>
      )}
    </section>
  );
}

function QuickActions({ dashboardBase }: { dashboardBase: string }) {
  const actions: { label: string; href: string; icon: LucideIcon }[] = [
    { label: 'Transaksi', href: `${dashboardBase}/transactions`, icon: ReceiptText },
    { label: 'Mutasi', href: `${dashboardBase}/mutations`, icon: Wallet },
    { label: 'Cek pesanan', href: '/cek-pesanan', icon: SearchCheck },
  ];

  return (
    <nav
      aria-label="Aksi cepat"
      className="mt-5 grid grid-cols-3 gap-2 border-t border-white/20 pt-4"
    >
      {actions.map(({ label, href, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl bg-white/10 px-2 py-2 text-[11px] font-medium transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:flex-row sm:gap-2 sm:text-xs"
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

