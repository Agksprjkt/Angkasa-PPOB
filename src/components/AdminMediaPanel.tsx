'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useConfirmDialog } from '@/components/ui/use-confirm-dialog';
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';

type MediaItem = { id: string; url: string; name: string; category: string; usedBy: string; canDelete: boolean; canReplace: boolean };

export default function AdminMediaPanel() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  async function load() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/media', { cache: 'no-store' });
      const body = await response.json() as { media?: MediaItem[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Gagal memuat media.');
      setItems(body.media ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat media.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  async function replace(item: MediaItem, file: File) {
    const data = new FormData();
    data.set('id', item.id);
    data.set('file', file);
    setBusy(item.id);
    setError('');
    try {
      const response = await fetch('/api/admin/media', { method: 'PATCH', body: data });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Gagal mengganti gambar.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal mengganti gambar.');
    } finally {
      setBusy(null);
    }
  }

  async function remove(item: MediaItem) {
    if (!item.canDelete || !await confirm({
      title: 'Hapus gambar ini?',
      description: `${item.name} tidak bisa dipulihkan setelah dihapus.`,
      confirmLabel: 'Hapus gambar',
    })) return;
    setBusy(item.id);
    setError('');
    try {
      const response = await fetch(`/api/admin/media?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Gagal menghapus gambar.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menghapus gambar.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div><CardTitle>Media Manager</CardTitle><p className="mt-1 text-sm text-slate-500">Lihat, ganti, dan hapus gambar tersimpan.</p></div>
        <Button type="button" variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" />Perbarui</Button>
      </CardHeader>
      <CardContent>
        {error && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Memuat gambar…</p> : items.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Belum ada gambar tersimpan.</p> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            {items.map((item) => <article key={item.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex h-28 items-center justify-center bg-slate-50 p-2 sm:h-44 sm:p-3"><img src={item.url} alt={item.name} className="max-h-full max-w-full object-contain" /></div>
              <div className="space-y-2 p-2.5 sm:space-y-3 sm:p-4">
                <div><p className="truncate text-sm font-semibold text-slate-900" title={item.name}>{item.name}</p><p className="text-xs text-slate-500">{item.category} · {item.usedBy}</p></div>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                                  {item.canReplace && <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 px-2 text-center text-xs font-medium hover:bg-slate-50 sm:px-3 sm:text-sm">
                    <ImagePlus className="h-4 w-4" />Ganti gambar
                    <Input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy === item.id} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void replace(item, file); event.currentTarget.value = ''; }} aria-label={`Ganti gambar ${item.name}`} />
                  </label>}
                  <Button type="button" variant="outline" disabled={!item.canDelete || busy === item.id} onClick={() => void remove(item)} className="min-h-10 justify-center border-rose-200 px-2 text-xs text-rose-700 hover:bg-rose-50 sm:px-3 sm:text-sm"><Trash2 className="mr-2 h-4 w-4" />Hapus</Button>
                </div>
              </div>
            </article>)}
          </div>
        )}
      </CardContent>
      {dialog}
    </Card>
  );
}
