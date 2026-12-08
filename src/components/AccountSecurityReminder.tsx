'use client';

import { useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';

export default function AccountSecurityReminder() {
  const { currentUser, authPending } = usePPOB();
  const [dismissedUserId, setDismissedUserId] = useState<string | null>(null);
  const dismissed = currentUser?.id === dismissedUserId;

  if (
    authPending ||
    !currentUser ||
    currentUser.role !== 'user' ||
    (currentUser.phoneNumberVerified && currentUser.emailVerified) ||
    dismissed
  ) {
    return null;
  }

  return (
    <aside
      role="status"
      className="fixed bottom-20 right-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-blue-100 bg-white p-4 shadow-xl"
    >
      <button
        type="button"
        aria-label="Tutup pengingat nomor WhatsApp"
        onClick={() => currentUser && setDismissedUserId(currentUser.id)}
        className="absolute right-3 top-3 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <p className="pr-6 text-sm font-semibold text-slate-900">
        Lengkapi verifikasi akun
      </p>
      <p className="mt-1 text-xs leading-5 text-slate-600">
        {!currentUser.emailVerified && !currentUser.phoneNumberVerified
          ? 'Verifikasi email dan nomor WhatsApp di pengaturan sebelum bertransaksi atau mengajukan deposit.'
          : currentUser.emailVerified
            ? 'Email sudah terverifikasi. Tambahkan dan verifikasi nomor WhatsApp sebelum bertransaksi atau mengajukan deposit.'
            : 'WhatsApp sudah terverifikasi. Verifikasi email sebelum bertransaksi atau mengajukan deposit.'}
      </p>
      <Link
        href="/dashboard/settings"
        className="mt-3 inline-flex min-h-9 items-center rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800"
      >
        Buka pengaturan akun
      </Link>
    </aside>
  );
}
