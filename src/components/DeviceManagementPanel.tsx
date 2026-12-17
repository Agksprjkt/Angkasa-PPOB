'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot, Monitor, Smartphone, Tablet, Terminal, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirmDialog } from '@/components/ui/use-confirm-dialog';
import {
  describeSessionKind,
  describeUserAgent,
  formatSessionAge,
  formatSessionExpiry,
  formatSessionIp,
  type DeviceKind,
} from '@/lib/session-activity';
import { MAX_ACTIVE_DEVICES } from '@/lib/session-devices';

type DeviceRow = {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  sessionCount: number;
  isCurrent: boolean;
};

type DevicesResponse = {
  limit?: number;
  deviceCount?: number;
  limitExceeded?: boolean;
  devices?: DeviceRow[];
  error?: string;
};

const deviceIcons: Record<DeviceKind, LucideIcon> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
  cli: Terminal,
  bot: Bot,
  unknown: Monitor,
};

const errorMessages: Record<string, string> = {
  UNAUTHORIZED: 'Sesi Anda sudah berakhir. Masuk kembali untuk mengelola perangkat.',
  FORBIDDEN: 'Halaman ini hanya tersedia untuk akun pelanggan dan agen.',
  DEVICES_UNAVAILABLE: 'Daftar perangkat gagal dimuat. Coba lagi sebentar.',
  DEVICE_REVOKE_FAILED: 'Perangkat gagal dikeluarkan. Coba lagi.',
  DEVICE_NOT_FOUND: 'Perangkat tersebut sudah tidak aktif. Muat ulang daftar.',
  CANNOT_REVOKE_CURRENT_DEVICE: 'Perangkat yang sedang dipakai tidak dapat dihapus.',
  RATE_LIMITED: 'Terlalu banyak percobaan. Tunggu beberapa menit.',
  WEB_SESSION_REQUIRED: 'Pengelolaan perangkat hanya tersedia di sesi browser.',
};

function getErrorMessage(error: unknown) {
  if (!(error instanceof Error)) return 'Perangkat gagal dikeluarkan. Coba lagi.';
  return errorMessages[error.message] ?? error.message;
}

export default function DeviceManagementPanel() {
  const router = useRouter();
  const { confirm: askConfirm, dialog: confirmDialog } = useConfirmDialog();
  const [devices, setDevices] = useState<DeviceRow[] | null>(null);
  const [deviceCount, setDeviceCount] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/user/devices', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json()) as DevicesResponse;
        if (!response.ok) throw new Error(body.error ?? 'DEVICES_UNAVAILABLE');
        setDevices(body.devices ?? []);
        setDeviceCount(body.deviceCount ?? body.devices?.length ?? 0);
        setError('');
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(getErrorMessage(caught));
      });
    return () => controller.abort();
  }, [reloadKey]);

  const revokeDevice = async (device: DeviceRow) => {
    const info = describeUserAgent(device.userAgent);
    const approved = await askConfirm({
      title: `Hapus ${info.label} dari akun?`,
      description: 'Semua sesi pada perangkat ini akan dikeluarkan dan perangkat harus masuk kembali.',
      confirmLabel: 'Hapus perangkat',
    });
    if (!approved) return;

    setPendingId(device.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/user/devices?id=${encodeURIComponent(device.id)}`, {
        method: 'DELETE',
      });
      const body = (await response.json()) as DevicesResponse;
      if (!response.ok) throw new Error(body.error ?? 'DEVICE_REVOKE_FAILED');

      const remaining = body.deviceCount ?? Math.max(0, (deviceCount ?? 1) - 1);
      setDeviceCount(remaining);
      setDevices((rows) => rows?.filter((row) => row.id !== device.id) ?? null);
      if (body.limitExceeded ?? remaining > MAX_ACTIVE_DEVICES) {
        setMessage('Perangkat dihapus. Hapus perangkat lain agar akun dapat digunakan kembali.');
      } else {
        router.replace('/');
      }
    } catch (caught) {
      setError(getErrorMessage(caught));
      if (caught instanceof Error && caught.message === 'DEVICE_NOT_FOUND') {
        setReloadKey((key) => key + 1);
      }
    } finally {
      setPendingId(null);
    }
  };

  const effectiveCount = deviceCount ?? devices?.length ?? 0;
  const isOverLimit = effectiveCount > MAX_ACTIVE_DEVICES;

  return (
    <>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl">Kelola perangkat login</CardTitle>
                <CardDescription className="mt-1">
                  Akun dapat digunakan pada maksimal {MAX_ACTIVE_DEVICES} perangkat berbeda.
                  Hapus perangkat yang sudah tidak digunakan.
                </CardDescription>
              </div>
              {deviceCount !== null && (
                <Badge variant={isOverLimit ? 'warning' : 'blue'}>
                  {effectiveCount} / {MAX_ACTIVE_DEVICES} perangkat
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {isOverLimit && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Batas perangkat tercapai. Keluarkan perangkat lama untuk melanjutkan menggunakan akun.
              </p>
            )}
            {error && (
              <div role="alert" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                <p>{error}</p>
                {error.includes('Masuk kembali') && (
                  <Button size="sm" variant="outline" onClick={() => router.replace('/')}>
                    Kembali ke halaman utama
                  </Button>
                )}
                {!error.includes('Masuk kembali') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDevices(null);
                      setDeviceCount(null);
                      setReloadKey((key) => key + 1);
                    }}
                  >
                    Coba lagi
                  </Button>
                )}
              </div>
            )}
            {message && (
              <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                {message}
              </p>
            )}

            {devices === null && !error && (
              <p role="status" className="text-sm text-slate-500">Memuat daftar perangkat…</p>
            )}
            {devices?.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                Tidak ada perangkat aktif.
              </p>
            )}
            {devices && devices.length > 0 && (
              <ul className="divide-y divide-slate-100">
                {devices.map((device) => {
                  const info = describeUserAgent(device.userAgent);
                  const Icon = deviceIcons[info.kind];
                  return (
                    <li key={device.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                            {info.label}
                            {device.isCurrent && <Badge variant="success">Perangkat ini</Badge>}
                          </div>
                          <p className="text-xs text-slate-500">
                            {describeSessionKind(info.kind)} · IP{' '}
                            <span className="font-mono">{formatSessionIp(device.ipAddress)}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            Masuk {formatSessionAge(device.createdAt)} · {formatSessionExpiry(device.expiresAt)}
                            {device.sessionCount > 1 && ` · ${device.sessionCount} sesi`}
                          </p>
                        </div>
                      </div>
                      {!device.isCurrent && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pendingId !== null}
                          onClick={() => void revokeDevice(device)}
                          className="h-9 border-rose-200 text-rose-700 hover:bg-rose-50"
                        >
                          {pendingId === device.id ? 'Menghapus…' : 'Hapus perangkat'}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>
      {confirmDialog}
    </>
  );
}
