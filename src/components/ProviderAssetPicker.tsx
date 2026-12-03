'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type ProviderAsset = {
  url: string;
  iconUses: number;
  coverUses: number;
};

export function ProviderAssetPicker({
  open,
  onOpenChange,
  onSelect,
  disabled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (assetUrl: string) => void;
  disabled?: boolean;
}) {
  const [assets, setAssets] = useState<ProviderAsset[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      setIsLoading(true);
      setError('');
    });
    fetch('/api/admin/product-providers/assets', { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || !Array.isArray(body.assets)) {
          throw new Error(body.error ?? 'Daftar gambar tersimpan gagal dimuat.');
        }
        setAssets(body.assets);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name === 'AbortError') return;
        setError(cause instanceof Error ? cause.message : 'Daftar gambar tersimpan gagal dimuat.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        role="dialog"
        aria-modal="true"
        aria-labelledby="provider-asset-picker-title"
      >
        <DialogHeader>
          <DialogTitle id="provider-asset-picker-title">Pilih gambar tersimpan</DialogTitle>
          <DialogDescription>
            Gunakan kembali gambar yang sudah dipakai pada ikon atau cover provider.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">Memuat gambar…</p>
        ) : error ? (
          <p role="alert" className="py-4 text-sm text-red-600">{error}</p>
        ) : assets.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Belum ada gambar provider tersimpan.
          </p>
        ) : (
          <div className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
            {assets.map((asset) => (
              <div key={asset.url} className="min-w-0 space-y-2 rounded-lg border border-slate-200 p-2">
                <div className="flex h-24 items-center justify-center overflow-hidden rounded-md bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.url} alt="" className="h-full w-full object-contain" />
                </div>
                <p className="text-[11px] leading-4 text-slate-500">
                  Ikon {asset.iconUses} · Cover {asset.coverUses}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={disabled}
                  onClick={() => {
                    onSelect(asset.url);
                    onOpenChange(false);
                  }}
                >
                  Gunakan gambar
                </Button>
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
