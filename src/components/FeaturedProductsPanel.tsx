'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePPOB } from '@/context/PPOBContext';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { LoadingState } from '@/components/ui/crystal-loader';
import { useConfirmDialog } from '@/components/ui/use-confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { ProductCategory } from '@/types/ppob';

type FeaturedRow = {
  id: string;
  category: ProductCategory;
  operator: string;
  sortOrder: number;
  enabled: boolean;
};

type FeaturedMode = 'auto' | 'manual' | 'semi';

const modeOptions: Array<{ id: FeaturedMode; label: string; hint: string }> = [
  {
    id: 'auto',
    label: 'Otomatis',
    hint: 'Urutan dihitung dari katalog aktif; daftar di bawah tidak dipakai.',
  },
  {
    id: 'manual',
    label: 'Manual',
    hint: 'Hanya pilihan aktif yang tampil, sesuai urutan. Jika kosong, bagian Produk Populer disembunyikan.',
  },
  {
    id: 'semi',
    label: 'Semi otomatis',
    hint: 'Daftar bawah tampil lebih dulu, sisanya dilengkapi dari katalog.',
  },
];

const categoryLabels: Record<ProductCategory, string> = {
  pulsa: 'Pulsa',
  data: 'Paket Data',
  voucher: 'Voucher',
  pln: 'Token Listrik',
  tagihan: 'Tagihan',
  ewallet: 'E-Wallet',
  game: 'Game',
};

const categoryOrder: ProductCategory[] = [
  'game',
  'pulsa',
  'data',
  'ewallet',
  'voucher',
  'pln',
  'tagihan',
];

export default function FeaturedProductsPanel() {
  const { addToast, products } = usePPOB();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [rows, setRows] = useState<FeaturedRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [category, setCategory] = useState<ProductCategory>('game');
  const [operator, setOperator] = useState('');
  const [mode, setMode] = useState<FeaturedMode>('semi');
  const [modeSaving, setModeSaving] = useState(false);

  const providers = useMemo(() => {
    const map = new Map<string, string>();
    products
      .filter((product) => product.category === category && product.status === 'active')
      .forEach((product) => map.set(product.operator.trim(), product.operator.trim()));
    return [...map.values()].sort((a, b) => a.localeCompare(b, 'id'));
  }, [category, products]);

  const fetchFeatured = useCallback(async () => {
    const response = await fetch('/api/admin/featured-products', { cache: 'no-store' });
    const body = await response.json() as {
      featured?: FeaturedRow[];
      mode?: FeaturedMode;
      error?: string;
    };
    if (!response.ok || !Array.isArray(body.featured)) {
      throw new Error(body.error ?? 'Produk unggulan gagal dimuat.');
    }
    return {
      rows: body.featured,
      mode: body.mode === 'auto' || body.mode === 'manual' || body.mode === 'semi'
        ? body.mode
        : 'semi' as FeaturedMode,
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const result = await fetchFeatured();
      setRows(result.rows);
      setMode(result.mode);
    } catch (error) {
      addToast(
        'Produk unggulan gagal dimuat',
        error instanceof Error ? error.message : 'Silakan muat ulang halaman.',
        'error',
      );
    } finally {
      setIsLoading(false);
    }
  }, [addToast, fetchFeatured]);

  useEffect(() => {
    let active = true;
    void fetchFeatured()
      .then((result) => {
        if (!active) return;
        setRows(result.rows);
        setMode(result.mode);
      })
      .catch((error: unknown) => {
        if (!active) return;
        addToast(
          'Produk unggulan gagal dimuat',
          error instanceof Error ? error.message : 'Silakan muat ulang halaman.',
          'error',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [addToast, fetchFeatured]);

  const saveMode = async (next: FeaturedMode) => {
    if (next === mode || modeSaving) return;
    setModeSaving(true);
    try {
      const response = await fetch('/api/admin/featured-products', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next }),
      });
      const body = await response.json() as { mode?: FeaturedMode; error?: string };
      if (!response.ok || !body.mode) {
        throw new Error(body.error ?? 'Gagal menyimpan mode.');
      }
      setMode(body.mode);
      addToast('Mode disimpan', `Produk populer memakai mode ${next}.`, 'success');
    } catch (error) {
      addToast(
        'Gagal menyimpan mode',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    } finally {
      setModeSaving(false);
    }
  };

  const add = async () => {
    if (!operator.trim()) {
      addToast('Pilih layanan', 'Tentukan layanan yang ingin diunggulkan.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const response = await fetch('/api/admin/featured-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          operator,
          sortOrder: rows.length,
        }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) {
        throw new Error(
          body.error === 'FEATURED_ALREADY_EXISTS'
            ? 'Layanan ini sudah ada di daftar unggulan.'
            : body.error ?? 'Gagal menambahkan produk unggulan.',
        );
      }
      addToast('Ditambahkan', `${operator} masuk daftar produk unggulan.`, 'success');
      setOperator('');
      await load();
    } catch (error) {
      addToast(
        'Gagal menambahkan',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const patch = async (row: FeaturedRow, updates: { enabled?: boolean; sortOrder?: number }) => {
    try {
      const response = await fetch('/api/admin/featured-products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id, ...updates }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Gagal memperbarui.');
      await load();
    } catch (error) {
      addToast(
        'Gagal memperbarui',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    }
  };

  const move = async (row: FeaturedRow, direction: -1 | 1) => {
    const index = rows.findIndex((item) => item.id === row.id);
    const target = rows[index + direction];
    if (!target) return;
    await patch(row, { sortOrder: target.sortOrder });
    await patch(target, { sortOrder: row.sortOrder });
  };

  const remove = async (row: FeaturedRow) => {
    const approved = await confirm({
      title: `Hapus ${row.operator} dari produk unggulan?`,
      description: 'Produk ini tidak lagi tampil di bagian sorotan beranda.',
      confirmLabel: 'Hapus dari unggulan',
    });
    if (!approved) return;
    try {
      const response = await fetch(
        `/api/admin/featured-products?id=${encodeURIComponent(row.id)}`,
        { method: 'DELETE' },
      );
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Gagal menghapus.');
      addToast('Dihapus', `${row.operator} keluar dari daftar unggulan.`, 'success');
      await load();
    } catch (error) {
      addToast(
        'Gagal menghapus',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Produk Unggulan</CardTitle>
          <CardDescription>
            Layanan yang tampil di bagian &ldquo;Produk Populer&rdquo; pada beranda. Urutan menentukan posisi tampil.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Mode tampil
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {modeOptions.map((option) => {
                const active = mode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    disabled={modeSaving}
                    onClick={() => void saveMode(option.id)}
                    className={`rounded-xl border p-3 text-left transition disabled:opacity-60 ${
                      active
                        ? 'border-blue-300 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200'
                    }`}
                  >
                    <span className="block text-sm font-semibold">{option.label}</span>
                    <span className="mt-1 block text-[11px] leading-snug text-slate-600">
                      {option.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="featured-category">Kategori</Label>
              <select
                id="featured-category"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as ProductCategory);
                  setOperator('');
                }}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {categoryOrder.map((id) => (
                  <option key={id} value={id}>{categoryLabels[id]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="featured-operator">Layanan</Label>
              <select
                id="featured-operator"
                value={operator}
                onChange={(event) => setOperator(event.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Pilih layanan…</option>
                {providers.map((provider) => (
                  <option key={provider} value={provider}>{provider}</option>
                ))}
              </select>
            </div>
            <Button type="button" onClick={() => void add()} disabled={isSaving || !operator}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Tambah
            </Button>
          </div>

          {isLoading ? (
            <LoadingState message="Memuat produk unggulan…" />
          ) : rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500">
              {mode === 'auto'
                ? 'Mode otomatis aktif: urutan diambil dari katalog, daftar ini tidak dipakai.'
                : 'Belum ada produk unggulan. Mode semi otomatis akan melengkapi dari katalog; mode manual akan mengosongkan bagian ini.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {rows.map((row, index) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{row.operator}</p>
                      <p className="text-xs text-slate-500">{categoryLabels[row.category]}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={row.enabled ? 'success' : 'secondary'}>
                      {row.enabled ? 'Tampil' : 'Disembunyikan'}
                    </Badge>
                    <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => void move(row, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button type="button" size="sm" variant="outline" disabled={index === rows.length - 1} onClick={() => void move(row, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void patch(row, { enabled: !row.enabled })}>
                      {row.enabled ? 'Sembunyikan' : 'Tampilkan'}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void remove(row)}>
                      <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Hapus
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      {confirmDialog}
    </div>
  );
}
