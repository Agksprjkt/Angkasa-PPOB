'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ImagePlus, Store, Trash2, Upload } from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const receiptSettingsErrors: Record<string, string> = {
  FORBIDDEN: 'Pengaturan ini hanya tersedia untuk akun Member.',
  IMAGE_CONTENT_INVALID: 'Isi file tidak sesuai format gambar yang dipilih.',
  IMAGE_SIZE_INVALID: 'Ukuran logo maksimal 1 MB.',
  IMAGE_TYPE_INVALID: 'Gunakan format PNG, JPG, atau WebP.',
  INVALID_STORE_NAME: 'Nama toko harus terdiri dari 2 sampai 60 karakter.',
  LOGO_TOO_LARGE: 'Ukuran logo maksimal 1 MB.',
  REQUEST_TOO_LARGE: 'Ukuran file terlalu besar.',
  UNAUTHORIZED: 'Sesi login berakhir. Silakan masuk kembali.',
};

function getErrorMessage(code: string | undefined, fallback: string) {
  return code ? receiptSettingsErrors[code] ?? fallback : fallback;
}

export default function AgentReceiptSettings() {
  const [storeName, setStoreName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingName, setIsSavingName] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/agent/receipt-settings', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json() as { storeName?: unknown; logoUrl?: unknown; error?: string };
        if (!response.ok || typeof result.storeName !== 'string') {
          throw new Error(getErrorMessage(result.error, 'Pengaturan struk gagal dimuat.'));
        }
        setStoreName(result.storeName);
        setLogoUrl(typeof result.logoUrl === 'string' ? result.logoUrl : null);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Pengaturan struk gagal dimuat.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, []);

  const saveStoreName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const nextName = storeName.trim();
    if (nextName.length < 2 || nextName.length > 60) {
      setError('Nama toko harus terdiri dari 2 sampai 60 karakter.');
      return;
    }

    setIsSavingName(true);
    try {
      const response = await fetch('/api/agent/receipt-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeName: nextName }),
      });
      const result = await response.json() as { storeName?: unknown; error?: string };
      if (!response.ok || typeof result.storeName !== 'string') {
        throw new Error(getErrorMessage(result.error, 'Nama toko gagal disimpan.'));
      }
      setStoreName(result.storeName);
      setMessage('Nama toko untuk struk berhasil disimpan.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Nama toko gagal disimpan.');
    } finally {
      setIsSavingName(false);
    }
  };

  const uploadLogo = async (file: File) => {
    setError('');
    setMessage('');
    if (file.size > 1_000_000) {
      setError('Ukuran logo maksimal 1 MB.');
      return;
    }

    const form = new FormData();
    form.set('file', file);
    setIsUploading(true);
    try {
      const response = await fetch('/api/agent/receipt-settings/logo', {
        method: 'POST',
        body: form,
      });
      const result = await response.json() as { logoUrl?: unknown; error?: string };
      if (!response.ok || typeof result.logoUrl !== 'string') {
        throw new Error(getErrorMessage(result.error, 'Logo struk gagal diunggah.'));
      }
      setLogoUrl(`${result.logoUrl}?updated=${Date.now()}`);
      setMessage('Logo struk berhasil diperbarui.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Logo struk gagal diunggah.');
    } finally {
      setIsUploading(false);
    }
  };

  const deleteLogo = async () => {
    setError('');
    setMessage('');
    setIsDeleting(true);
    try {
      const response = await fetch('/api/agent/receipt-settings/logo', { method: 'DELETE' });
      const result = await response.json() as { logoUrl?: unknown; error?: string };
      if (!response.ok || result.logoUrl !== null) {
        throw new Error(getErrorMessage(result.error, 'Logo struk gagal dihapus.'));
      }
      setLogoUrl(null);
      setMessage('Logo struk berhasil dihapus.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Logo struk gagal dihapus.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="dashboard-content">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Pengaturan struk
          </CardTitle>
          <CardDescription>
            Atur nama toko dan logo yang tampil pada struk transaksi Member Anda.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={saveStoreName} className="space-y-3">
            <label htmlFor="agent-receipt-store-name" className="block text-sm font-medium text-slate-700">
              Nama toko pada struk
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="agent-receipt-store-name"
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
                maxLength={60}
                required
                disabled={isLoading || isSavingName}
              />
              <Button type="submit" disabled={isLoading || isSavingName}>
                {isSavingName ? 'Menyimpan…' : 'Simpan nama'}
              </Button>
            </div>
          </form>

          <div className="space-y-3">
            <p className="text-sm font-medium text-slate-700">Logo struk</p>
            <div className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-50">
                {logoUrl ? (
                  <Image
                    src={logoUrl}
                    alt="Pratinjau logo toko"
                    width={112}
                    height={64}
                    unoptimized
                    className="max-h-16 max-w-28 object-contain"
                  />
                ) : (
                  <ImagePlus className="h-7 w-7 text-slate-400" aria-hidden="true" />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {isUploading ? 'Mengunggah…' : 'Unggah logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={isLoading || isUploading || isDeleting}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void uploadLogo(file);
                    }}
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void deleteLogo()}
                  disabled={!logoUrl || isLoading || isUploading || isDeleting}
                >
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  {isDeleting ? 'Menghapus…' : 'Hapus logo'}
                </Button>
              </div>
            </div>
            <p className="text-xs text-slate-500">Format PNG, JPG, atau WebP. Ukuran maksimal 1 MB.</p>
          </div>

          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
