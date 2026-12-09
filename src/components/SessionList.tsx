'use client';

import { useEffect, useState } from 'react';
import { Bot, Monitor, Smartphone, Tablet, Terminal, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirmDialog } from '@/components/ui/use-confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  describeSessionKind,
  describeUserAgent,
  formatSessionAge,
  formatSessionExpiry,
  formatSessionIp,
  type DeviceKind,
} from '@/lib/session-activity';

type SessionRow = {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
};

type SessionsResponse = {
  currentSessionId?: string;
  sessions?: SessionRow[];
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
  UNAUTHORIZED: 'Sesi Anda sudah berakhir. Muat ulang halaman lalu masuk kembali.',
  FORBIDDEN: 'Anda tidak berhak melihat daftar sesi ini.',
  SESSIONS_UNAVAILABLE: 'Daftar sesi gagal dimuat. Coba lagi sebentar.',
  SESSION_REVOKE_FAILED: 'Sesi gagal dikeluarkan. Coba lagi.',
  SESSION_NOT_FOUND: 'Sesi tersebut sudah tidak aktif.',
  CANNOT_REVOKE_CURRENT_SESSION: 'Sesi yang sedang dipakai tidak bisa dikeluarkan dari sini. Gunakan tombol keluar.',
  RATE_LIMITED: 'Terlalu banyak percobaan. Tunggu beberapa menit.',
  USER_ID_REQUIRED: 'Pilih pengguna terlebih dahulu.',
};

function withParam(endpoint: string, param: string) {
  return `${endpoint}${endpoint.includes('?') ? '&' : '?'}${param}`;
}

async function fetchSessions(endpoint: string, signal?: AbortSignal): Promise<SessionsResponse> {
  const response = await fetch(endpoint, { cache: 'no-store', signal });
  const body = (await response.json()) as SessionsResponse;
  if (!response.ok) {
    throw new Error(errorMessages[body.error ?? ''] ?? 'Daftar sesi gagal dimuat.');
  }
  return body;
}

type SessionListProps = {
  endpoint: string;
  description?: string;
  allowRevoke?: boolean;
  allowRevokeOthers?: boolean;
  currentSessionId?: string;
};

export default function SessionList({
  endpoint,
  description = 'Perangkat yang sedang masuk ke akun ini. Keluarkan perangkat yang tidak Anda kenali.',
  allowRevoke = true,
  allowRevokeOthers = true,
  currentSessionId,
}: SessionListProps) {
  const { confirm: askConfirm, dialog: confirmDialog } = useConfirmDialog();
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(currentSessionId ?? null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchSessions(endpoint, controller.signal)
      .then((body) => {
        setSessions(body.sessions ?? []);
        setError('');
        if (body.currentSessionId) setCurrentId(body.currentSessionId);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof Error ? caught.message : 'Daftar sesi gagal dimuat.');
      });
    return () => controller.abort();
  }, [endpoint, reloadKey]);

  const revoke = async (row: SessionRow) => {
    const approved = await askConfirm({
      title: `Keluarkan sesi ${describeUserAgent(row.userAgent).label}?`,
      description: 'Perangkat itu harus masuk ulang untuk memakai akun ini lagi.',
      confirmLabel: 'Keluarkan sesi',
    });
    if (!approved) return;
    setPendingId(row.id);
    setMessage('');
    setError('');
    try {
      const response = await fetch(withParam(endpoint, `id=${encodeURIComponent(row.id)}`), { method: 'DELETE' });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(errorMessages[body.error ?? ''] ?? 'Sesi gagal dikeluarkan.');
      }
      setSessions((rows) => rows?.filter((item) => item.id !== row.id) ?? null);
      setMessage('Sesi berhasil dikeluarkan.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sesi gagal dikeluarkan.');
    } finally {
      setPendingId(null);
    }
  };

  const revokeOthers = async () => {
    const approved = await askConfirm({
      title: 'Keluarkan semua perangkat lain?',
      description: 'Hanya sesi yang sedang Anda pakai sekarang yang tetap aktif.',
      confirmLabel: 'Keluarkan semua',
    });
    if (!approved) return;
    setPendingId('others');
    setMessage('');
    setError('');
    try {
      const response = await fetch(withParam(endpoint, 'others=1'), { method: 'DELETE' });
      const body = (await response.json()) as { error?: string; revoked?: number };
      if (!response.ok) {
        throw new Error(errorMessages[body.error ?? ''] ?? 'Sesi lain gagal dikeluarkan.');
      }
      setMessage(`${body.revoked ?? 0} sesi lain dikeluarkan.`);
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sesi lain gagal dikeluarkan.');
    } finally {
      setPendingId(null);
    }
  };

  const otherCount = sessions?.filter((row) => row.id !== currentId).length ?? 0;

  return (
    <>
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Sesi login</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          {sessions && <Badge variant="blue">{sessions.length} aktif</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
        {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">{message}</p>}

        {sessions === null && !error && (
          <p role="status" className="text-sm text-slate-500">Memuat sesi…</p>
        )}

        {sessions !== null && sessions.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            Tidak ada sesi aktif.
          </p>
        )}

        {sessions !== null && sessions.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {sessions.map((row) => {
              const device = describeUserAgent(row.userAgent);
              const Icon = deviceIcons[device.kind];
              const isCurrent = row.id === currentId;
              return (
                <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                        {device.label}
                        {isCurrent && <Badge variant="success">Perangkat ini</Badge>}
                      </div>
                      <p className="text-xs text-slate-500">
                        {describeSessionKind(device.kind)} · IP <span className="font-mono">{formatSessionIp(row.ipAddress)}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Masuk {formatSessionAge(row.createdAt)} · {formatSessionExpiry(row.expiresAt)}
                      </p>
                    </div>
                  </div>
                  {allowRevoke && !isCurrent && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pendingId !== null}
                      onClick={() => void revoke(row)}
                      className="h-8 border-rose-200 text-[11px] text-rose-700 hover:bg-rose-50"
                    >
                      {pendingId === row.id ? 'Mengeluarkan…' : 'Keluarkan'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {allowRevoke && allowRevokeOthers && otherCount > 0 && (
          <Button
            variant="outline"
            disabled={pendingId !== null}
            onClick={() => void revokeOthers()}
            className="min-h-11 w-full border-rose-200 text-sm font-semibold text-rose-700 hover:bg-rose-50"
          >
            {pendingId === 'others' ? 'Mengeluarkan…' : `Keluarkan semua perangkat lain (${otherCount})`}
          </Button>
        )}
      </CardContent>
    </Card>
    {confirmDialog}
    </>
  );
}

