import { useEffect, useReducer, useState } from 'react';
import type { UserAccount } from '@/types/ppob';

type DirectoryPage = {
  users: Pick<UserAccount, 'id' | 'publicId' | 'name' | 'email' | 'emailVerified' | 'phone' | 'phoneNumberVerified' | 'role' | 'balance'>[];
  total: number;
  matched: number;
  page: number;
  totalPages: number;
};

export function useAdminUsers(adminId: string | null, version: number) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const [result, setResult] = useState<{ key: string; data?: DirectoryPage; error?: string } | null>(null);
  const query = search.trim();
  const key = JSON.stringify([adminId, query, page, version, revision]);

  useEffect(() => {
    if (!adminId) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const params = new URLSearchParams({ page: String(page), q: query });
        const response = await fetch(`/api/admin/users?${params}`, {
          cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) throw new Error('Daftar pengguna gagal dimuat.');
        const data: DirectoryPage = await response.json();
        if (controller.signal.aborted) return;
        if (data.page !== page) {
          setPage(data.page);
          return;
        }
        setResult({ key, data });
      } catch {
        if (!controller.signal.aborted) setResult({ key, error: 'Daftar pengguna gagal dimuat.' });
      }
    };
    const timeout = window.setTimeout(load, query ? 300 : 0);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [adminId, key, page, query]);

  const current = result?.key === key ? result : null;
  return {
    data: current?.data, error: current?.error, loading: !current,
    search, setPage, refresh,
    changeSearch(value: string) {
      setSearch(value);
      setPage(1);
    },
  };
}
