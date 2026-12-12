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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingState } from '@/components/ui/crystal-loader';
import { useConfirmDialog } from '@/components/ui/use-confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Pencil, Plus, Trash2, X } from 'lucide-react';

type FlashSaleOffer = {
  id: string;
  productId: string;
  title: string;
  salePrice: number;
  startsAt: string;
  endsAt: string | null;
  quotaLimit: number | null;
  quantitySold: number;
  quantityReserved: number;
  status: 'draft' | 'active' | 'paused';
};

type OfferRow = {
  offer: FlashSaleOffer;
  product: { id: string; name: string; operator: string; sellPriceUser: number; compareAtPrice: number | null };
};

type Draft = {
  productIds: string[];
  title: string;
  startsAt: string;
  endsAt: string;
  quotaLimit: string;
  status: FlashSaleOffer['status'];
};

const statusLabels: Record<FlashSaleOffer['status'], string> = {
  draft: 'Draf',
  active: 'Aktif',
  paused: 'Dijeda',
};

function toLocalInput(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function emptyDraft(productId: string): Draft {
  const now = new Date();
  const startsAt = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    productIds: productId ? [productId] : [],
    title: '',
    startsAt: `${startsAt.getFullYear()}-${pad(startsAt.getMonth() + 1)}-${pad(startsAt.getDate())}T${pad(startsAt.getHours())}:${pad(startsAt.getMinutes())}`,
    // Empty = no deadline; the offer runs until paused or quota runs out.
    endsAt: '',
    quotaLimit: '',
    status: 'draft',
  };
}

// A batch create writes one offer row per product sharing title + schedule, so
// rows with the same fingerprint are one flash sale shown as one card.
function groupKey(row: OfferRow) {
  return [
    row.offer.title,
    row.offer.startsAt,
    row.offer.endsAt ?? '',
    row.offer.quotaLimit ?? '',
    row.offer.status,
  ].join('\u0000');
}

export default function FlashSalePanel() {
  const { addToast, products } = usePPOB();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const activeProducts = useMemo(
    () => products.filter((product) => product.status === 'active'),
    [products],
  );
  const selectedProducts = useMemo(
    () => activeProducts.filter((product) => draft?.productIds.includes(product.id)),
    [activeProducts, draft?.productIds],
  );

  const groups = useMemo(() => {
    const buckets = new Map<string, OfferRow[]>();
    for (const row of offers) {
      const key = groupKey(row);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(row);
      else buckets.set(key, [row]);
    }
    return [...buckets.entries()].map(([key, rows]) => ({ key, rows }));
  }, [offers]);

  const editingRows = useMemo(
    () => (editingKey ? offers.filter((row) => groupKey(row) === editingKey) : []),
    [editingKey, offers],
  );

  const fetchOffers = useCallback(async () => {
    const response = await fetch('/api/admin/flash-sales', { cache: 'no-store' });
    const body = await response.json() as { offers?: OfferRow[]; error?: string };
    if (!response.ok || !Array.isArray(body.offers)) {
      throw new Error(body.error ?? 'Flash sale gagal dimuat.');
    }
    return body.offers;
  }, []);

  const load = useCallback(async () => {
    try {
      setOffers(await fetchOffers());
    } catch (error) {
      addToast(
        'Flash sale gagal dimuat',
        error instanceof Error ? error.message : 'Silakan muat ulang halaman.',
        'error',
      );
    } finally {
      setIsLoading(false);
    }
  }, [addToast, fetchOffers]);

  useEffect(() => {
    let active = true;
    void fetchOffers()
      .then((result) => {
        if (active) setOffers(result);
      })
      .catch((error: unknown) => {
        if (!active) return;
        addToast(
          'Flash sale gagal dimuat',
          error instanceof Error ? error.message : 'Silakan muat ulang halaman.',
          'error',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [addToast, fetchOffers]);

  const openCreate = () => {
    if (activeProducts.length === 0) {
      addToast('Belum ada produk aktif', 'Aktifkan minimal satu produk sebelum membuat flash sale.', 'error');
      return;
    }
    setEditingKey(null);
    setDraft(emptyDraft(activeProducts[0].id));
  };

  const openEdit = (group: { key: string; rows: OfferRow[] }) => {
    const head = group.rows[0];
    setEditingKey(group.key);
    setDraft({
      productIds: group.rows.map((row) => row.offer.productId),
      title: head.offer.title,
      startsAt: toLocalInput(head.offer.startsAt),
      endsAt: toLocalInput(head.offer.endsAt),
      quotaLimit: head.offer.quotaLimit === null ? '' : String(head.offer.quotaLimit),
      status: head.offer.status,
    });
  };

  const deleteOffer = async (id: string) => {
    const response = await fetch(
      `/api/admin/flash-sales?id=${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    const body = await response.json() as { error?: string };
    if (!response.ok) throw new Error(body.error ?? 'Flash sale gagal dihapus.');
  };

  const submit = async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      addToast('Judul wajib diisi', 'Beri nama flash sale agar mudah dikenali.', 'error');
      return;
    }
    if (draft.productIds.length === 0) {
      addToast('Pilih produk', 'Pilih minimal satu produk untuk flash sale ini.', 'error');
      return;
    }
    if (!draft.startsAt || Number.isNaN(new Date(draft.startsAt).getTime())) {
      addToast('Tanggal mulai tidak valid', 'Isi tanggal mulai flash sale.', 'error');
      return;
    }
    const common = {
      title: draft.title.trim(),
      startsAt: new Date(draft.startsAt).toISOString(),
      endsAt: draft.endsAt ? new Date(draft.endsAt).toISOString() : null,
      quotaLimit: draft.quotaLimit.trim() ? Number(draft.quotaLimit) : null,
      status: draft.status,
    };
    const wanted = new Set(draft.productIds);
    const removed = editingRows.filter((row) => !wanted.has(row.offer.productId));
    const kept = editingRows.filter((row) => wanted.has(row.offer.productId));
    const keptIds = new Set(kept.map((row) => row.offer.productId));
    const added = draft.productIds.filter((id) => !keptIds.has(id));
    const commit = async () => {
      for (const row of removed) await deleteOffer(row.offer.id);
      for (const row of kept) {
        const response = await fetch('/api/admin/flash-sales', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: row.offer.id,
            updates: { ...common, productId: row.offer.productId },
          }),
        });
        const body = await response.json() as { offer?: FlashSaleOffer; error?: string };
        if (!response.ok || !body.offer) {
          throw new Error(body.error ?? 'Flash sale gagal disimpan.');
        }
      }
      if (added.length > 0) {
        const response = await fetch('/api/admin/flash-sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...common, productId: added[0], productIds: added }),
        });
        const body = await response.json() as { offers?: FlashSaleOffer[]; error?: string };
        if (!response.ok || !Array.isArray(body.offers)) {
          throw new Error(body.error ?? 'Flash sale gagal disimpan.');
        }
      }
    };

    if (removed.length > 0) {
      const approved = await confirm({
        title: `Hapus ${removed.length} produk dari flash sale ini?`,
        description: 'Produk tersebut langsung hilang dari halaman promo. Produk dengan pesanan aktif akan ditolak sistem.',
        confirmLabel: 'Simpan perubahan',
      });
      if (!approved) return;
    }

    setIsSaving(true);
    try {
      await commit();
      addToast(
        editingKey ? 'Flash sale diperbarui' : 'Flash sale ditambahkan',
        `${draft.productIds.length} produk terjadwal.`,
        'success',
      );
      setDraft(null);
      setEditingKey(null);
      await load();
    } catch (error) {
      addToast(
        'Flash sale gagal disimpan',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
      await load();
    } finally {
      setIsSaving(false);
    }
  };

  const removeGroup = async (group: { key: string; rows: OfferRow[] }) => {
    const head = group.rows[0];
    const approved = await confirm({
      title: `Hapus flash sale "${head.offer.title}"?`,
      description: group.rows.length > 1
        ? `${group.rows.length} produk pada jadwal ini akan dilepas dari halaman promo.`
        : 'Penawaran ini langsung hilang dari halaman promo.',
      confirmLabel: 'Hapus flash sale',
    });
    if (!approved) return;
    try {
      for (const row of group.rows) await deleteOffer(row.offer.id);
      addToast('Flash sale dihapus', head.offer.title, 'success');
    } catch (error) {
      addToast(
        'Flash sale gagal dihapus',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    } finally {
      await load();
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">Flash Sale</CardTitle>
              <CardDescription>
                Harga spesial dengan jadwal dan kuota. Harga harus di atas modal dan di bawah harga normal.
              </CardDescription>
            </div>
            <Button type="button" size="sm" onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Tambah flash sale
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState message="Memuat flash sale…" />
          ) : groups.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500">
              Belum ada flash sale. Tambahkan penawaran agar tampil di beranda.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {groups.map((group) => {
                const head = group.rows[0];
                return (
                  <div key={group.key} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{head.offer.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {new Date(head.offer.startsAt).toLocaleString('id-ID')} — {head.offer.endsAt
                            ? new Date(head.offer.endsAt).toLocaleString('id-ID')
                            : 'tanpa batas'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {group.rows.length} produk
                          {head.offer.quotaLimit !== null
                            ? ` · kuota ${head.offer.quotaLimit} per produk`
                            : ' · kuota tanpa batas'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={head.offer.status === 'active' ? 'success' : 'secondary'}>
                          {statusLabels[head.offer.status]}
                        </Badge>
                        <Button type="button" size="sm" variant="outline" onClick={() => openEdit(group)}>
                          <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => void removeGroup(group)}>
                          <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </Button>
                      </div>
                    </div>
                    <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/60">
                      {group.rows.map((row) => (
                        <li key={row.offer.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-slate-800">
                              {row.product.name} · {row.product.operator}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              Rp {row.offer.salePrice.toLocaleString('id-ID')}
                              {row.product.compareAtPrice && row.product.compareAtPrice > row.offer.salePrice && (
                                <span className="ml-1 line-through text-slate-400">
                                  Rp {row.product.compareAtPrice.toLocaleString('id-ID')}
                                </span>
                              )}
                              <span className="ml-2 text-[11px] text-slate-500">
                                Terjual {row.offer.quantitySold} · Dipesan {row.offer.quantityReserved}
                                {row.offer.quotaLimit !== null ? ` / ${row.offer.quotaLimit}` : ''}
                              </span>
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {draft && (
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  {editingKey ? 'Edit flash sale' : 'Flash sale baru'}
                </CardTitle>
                <CardDescription>
                  Jadwal memakai waktu lokal perangkat. Batas akhir opsional; tanpa batas, promo berhenti saat dijeda atau kuota habis.
                </CardDescription>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => { setDraft(null); setEditingKey(null); }}>
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="flash-title">Judul</Label>
                <Input
                  id="flash-title"
                  maxLength={120}
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  placeholder="Contoh: Flash Sale Akhir Pekan"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="flash-products">Produk</Label>
                <div className="mb-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDraft({ ...draft, productIds: activeProducts.map((product) => product.id) })}
                  >
                    Pilih semua produk
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDraft({ ...draft, productIds: [] })}>
                    Bersihkan pilihan
                  </Button>
                </div>
                <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                  {activeProducts.map((product) => {
                    const checked = draft.productIds.includes(product.id);
                    return (
                      <label key={product.id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const productIds = checked
                              ? draft.productIds.filter((id) => id !== product.id)
                              : [...draft.productIds, product.id];
                            setDraft({ ...draft, productIds });
                          }}
                          className="h-4 w-4 accent-blue-600"
                        />
                        <span className="min-w-0 flex-1 truncate">{product.name} — {product.operator}</span>
                        <span className="shrink-0 text-xs text-slate-500">Rp {product.sellPriceUser.toLocaleString('id-ID')}</span>
                      </label>
                    );
                  })}
                  {activeProducts.length === 0 && <p className="p-2 text-sm text-slate-500">Tidak ada produk aktif.</p>}
                </div>
                <p className="text-xs text-slate-500">Satu jadwal untuk semua produk terpilih; kuota tetap terpisah per produk.</p>
              </div>
              <div className="space-y-1.5 sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-xs font-medium text-slate-600">Harga mengikuti pengaturan masing-masing produk</p>
                <ul className="max-h-28 space-y-1 overflow-y-auto text-xs text-slate-700">
                  {selectedProducts.map((product) => (
                    <li key={product.id} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{product.name} · {product.operator}</span>
                      <span className="shrink-0 font-semibold">Rp {product.sellPriceUser.toLocaleString('id-ID')}</span>
                    </li>
                  ))}
                </ul>
                {selectedProducts.length === 0 && <p className="text-xs text-slate-500">Pilih produk untuk melihat harga.</p>}
                <p className="mt-1 text-[11px] leading-snug text-slate-500">Harga flash sale mengikuti harga produk yang dikonfigurasi; harga coret dan badge diskon mengikuti pengaturan tiap produk.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="flash-start">Mulai</Label>
                <Input
                  id="flash-start"
                  type="datetime-local"
                  value={draft.startsAt}
                  onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="flash-end">Berakhir (kosong = tanpa batas)</Label>
                <Input
                  id="flash-end"
                  type="datetime-local"
                  value={draft.endsAt}
                  onChange={(event) => setDraft({ ...draft, endsAt: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="flash-quota">Kuota (kosongkan untuk tanpa batas)</Label>
                <Input
                  id="flash-quota"
                  type="number"
                  min={1}
                  value={draft.quotaLimit}
                  onChange={(event) => setDraft({ ...draft, quotaLimit: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="flash-status">Status</Label>
                <select
                  id="flash-status"
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value as Draft['status'] })}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="draft">Draf</option>
                  <option value="active">Aktif</option>
                  <option value="paused">Dijeda</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button type="button" variant="outline" onClick={() => { setDraft(null); setEditingKey(null); }}>
                Batal
              </Button>
              <Button type="button" onClick={() => void submit()} disabled={isSaving}>
                {isSaving ? 'Menyimpan…' : editingKey ? 'Simpan perubahan' : 'Tambah flash sale'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {confirmDialog}
    </div>
  );
}
