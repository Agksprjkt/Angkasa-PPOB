'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { usePPOB } from '@/context/PPOBContext';
import { MAX_ACTIVE_DEVICES } from '@/lib/session-devices';

const deviceManagementPath = '/kelola-perangkat';

type DevicesResponse = {
  deviceCount?: number;
  limitExceeded?: boolean;
  error?: string;
};

export default function DeviceLimitRedirect() {
  const { currentUser, authPending, addToast } = usePPOB();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (
      authPending
      || !currentUser
      || (currentUser.role !== 'user' && currentUser.role !== 'agent')
      || pathname === deviceManagementPath
      || pathname.startsWith(`${deviceManagementPath}/`)
    ) {
      return;
    }

    const controller = new AbortController();
    void fetch('/api/user/devices', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json()) as DevicesResponse;
        if (response.status === 401) return null;
        if (!response.ok) {
          throw new Error(body.error ?? 'DEVICE_LIMIT_CHECK_UNAVAILABLE');
        }
        return body;
      })
      .then((body) => {
        if (body?.limitExceeded || (body?.deviceCount ?? 0) > MAX_ACTIVE_DEVICES) {
          router.replace(deviceManagementPath);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        console.error(
          '[DEVICE_LIMIT_REDIRECT_FAILED]',
          error instanceof Error ? error.message : 'Unknown device lookup error',
        );
        addToast(
          'Perangkat Belum Terverifikasi',
          'Jumlah perangkat tidak dapat diperiksa. Buka halaman pengelolaan perangkat sebelum melanjutkan.',
          'warning',
        );
        router.replace(deviceManagementPath);
      });

    return () => controller.abort();
  }, [addToast, authPending, currentUser, pathname, router]);

  return null;
}
