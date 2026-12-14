'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  BellRing,
  ChevronRight,
  CircleHelp,
  LayoutDashboard,
  LogIn,
  LogOut,
  Mail,
  Moon,
  Shield,
  Sun,
  UserRound,
} from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import { useTheme } from '@/lib/theme';
import { Switch } from '@/components/ui/switch';
import UserAvatar from '@/components/UserAvatar';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';

interface ProfileMenuProps {
  onRequireAuth: () => void;
  onNavigate?: () => void;
  onInstallPwa?: () => void;
}

export default function ProfileMenu({
  onRequireAuth,
  onNavigate,
  onInstallPwa,
}: ProfileMenuProps) {
  const { currentUser, role, balance, logout } = usePPOB();
  const { theme, toggleTheme } = useTheme();
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const dashboardPath = role === 'admin'
    ? '/admin'
    : role === 'agent'
      ? '/agent'
      : '/dashboard';
  const settingsPath = role === 'agent' ? '/agent/settings' : '/dashboard/settings';
  const roleLabel = role === 'admin'
    ? 'Admin'
    : role === 'agent'
      ? 'Member'
      : 'Pelanggan';

  const linkClass =
    'group flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600';

  return (
    <div className="space-y-5 p-4 sm:p-5">
      <section aria-label="Akun dan saldo" className="dashboard-hero rounded-2xl p-4">
        <div className="flex items-center gap-3">
          {currentUser ? (
            <UserAvatar
              name={currentUser.name}
              image={currentUser.image}
              size="lg"
              className="h-11 w-11 ring-1 ring-white/30"
              fallbackClassName="bg-white/15 text-white"
              iconClassName="h-5 w-5"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-base font-semibold uppercase ring-1 ring-white/30"
            >
              <UserRound className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {currentUser?.name ?? 'Tamu'}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-300">
              {currentUser?.phone || currentUser?.email || 'Masuk untuk mengelola akun'}
            </p>
          </div>
          {currentUser && (
            <span className="shrink-0 rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-[10px] font-medium text-white">
              {roleLabel}
            </span>
          )}
        </div>
        {currentUser ? (
          <div className="mt-4 flex items-center justify-between border-t border-white/20 pt-3">
            <span className="text-xs font-medium text-slate-300">Saldo akun</span>
            <span className="text-sm font-bold text-white">
              Rp {balance.toLocaleString('id-ID')}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Masuk / Daftar
          </button>
        )}
      </section>

      <nav aria-label="Menu profil" className="space-y-1">
        {currentUser && (
          <Link href={dashboardPath} onClick={onNavigate} className={linkClass}>
            <LayoutDashboard className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="flex-1">Dasbor</span>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        )}

        {currentUser && role !== 'admin' ? (
          <Link
            href={`${settingsPath}#notifikasi-transaksi`}
            onClick={onNavigate}
            className={linkClass}
          >
            <BellRing className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="flex-1">Notifikasi transaksi</span>
            <span className="text-xs font-medium text-blue-700">Atur</span>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        ) : (
          <div className="flex min-h-12 items-center gap-3 rounded-xl px-3">
            <BellRing className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="flex-1 text-sm font-medium text-slate-700">Notifikasi</span>
            <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-700">
              Segera hadir
            </span>
            <Switch
              checked={false}
              onCheckedChange={() => undefined}
              disabled
              aria-label="Notifikasi promosi, segera hadir"
            />
          </div>
        )}

        {currentUser && role !== 'admin' && (
          <details className="group rounded-xl">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <Shield className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="flex-1">Security</span>
              <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-90" aria-hidden="true" />
            </summary>
            <div className="ml-9 mt-1 space-y-1 border-l border-slate-200 pl-3">
              <Link
                href={`${settingsPath}#kata-sandi`}
                onClick={onNavigate}
                className="flex min-h-10 items-center rounded-lg px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Ubah kata sandi
              </Link>
              <Link
                href={`${settingsPath}#pin-transaksi`}
                onClick={onNavigate}
                className="flex min-h-10 items-center rounded-lg px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Ubah PIN transaksi
              </Link>
            </div>
          </details>
        )}

        <div className="flex min-h-12 items-center gap-3 rounded-xl px-3">
          {theme === 'dark'
            ? <Sun className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            : <Moon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
          <span className="flex-1 text-sm font-medium text-slate-700">Tema gelap / terang</span>
          <Switch
            checked={theme === 'dark'}
            onCheckedChange={toggleTheme}
            aria-label={theme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
          />
        </div>

        <Link href="/legal/kebijakan-privasi" onClick={onNavigate} className={linkClass}>
          <Shield className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span className="flex-1">Kebijakan Privasi</span>
          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </Link>
        <Link href="/bantuan" onClick={onNavigate} className={linkClass}>
          <CircleHelp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span className="flex-1">Bantuan</span>
          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </Link>
        <Link href="/kontak" onClick={onNavigate} className={linkClass}>
          <Mail className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span className="flex-1">Kontak</span>
          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </Link>

        {onInstallPwa && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              onInstallPwa();
            }}
            className={linkClass}
          >
            <span className="flex-1">Install aplikasi</span>
            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </button>
        )}

        {currentUser && (
          <button
            type="button"
            onClick={() => setLogoutDialogOpen(true)}
            className={`${linkClass} w-full text-left text-rose-700 hover:bg-rose-50 hover:text-rose-800`}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">Log out</span>
          </button>
        )}
      </nav>
      <ConfirmationDialog
        open={logoutDialogOpen}
        onOpenChange={setLogoutDialogOpen}
        title="Anda akan logout"
        description="Anda yakin ingin keluar dari akun ini?"
        confirmLabel="Lanjutkan"
        cancelLabel="Tetap di sini"
        onConfirm={() => {
          onNavigate?.();
          setLogoutDialogOpen(false);
          void logout();
        }}
      />
    </div>
  );
}
