'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { usePPOB } from '@/context/PPOBContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PHONE_PURCHASE_KEY, phoneProviders } from '@/lib/phone-purchase';
import { resolveProviderName, sameProviderName } from '@/lib/provider-alias';

type Validation = { number: string; operator: string | null };

const subscribeToMount = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function persistPhone(number: string, category: string, provider: string) {
  sessionStorage.setItem(PHONE_PURCHASE_KEY, JSON.stringify({ number, category, provider, createdAt: Date.now() }));
}

export default function PhonePurchaseDrawer({ category }: { category: string }) {
  const router = useRouter();
  const { products, catalogPending } = usePPOB();
  // Keep portals absent on both the server and the initial hydration render.
  const mounted = useSyncExternalStore(subscribeToMount, clientSnapshot, serverSnapshot);
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState<Validation | null>(null);
  const [selected, setSelected] = useState('');
  const [manualOverride, setManualOverride] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const allProviders = phoneProviders(products, category);
  const matchingProviders = result?.operator ? phoneProviders(products, category, result.operator) : [];
  const providers = manualOverride || !matchingProviders.length ? allProviders : matchingProviders;
  const needsManualSelection = manualOverride || !result?.operator || matchingProviders.length !== 1;
  const provider = !needsManualSelection ? matchingProviders[0] : selected;
  const digitCount = phone.replace(/\D/g, '').length;

  useEffect(() => {
    if (digitCount < 9) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch('/api/orders/validate-phone', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phoneNumber: phone }), signal: controller.signal,
          });
          const body = await response.json();
          if (controller.signal.aborted) return;
          if (!response.ok || body.valid !== true) {
            setError(body.error === 'INVALID_PHONE_NUMBER'
              ? 'Masukkan nomor seluler Indonesia yang valid (9-14 digit).'
              : 'Validasi nomor gagal. Silakan coba lagi.');
            return;
          }
          setResult({ number: body.number, operator: body.operator });
        } catch (fetchError) {
          if (controller.signal.aborted) return;
          setError(fetchError instanceof Error
            ? 'Validasi nomor tidak tersedia. Periksa koneksi lalu tekan Lanjutkan untuk mencoba lagi.'
            : 'Validasi nomor tidak tersedia. Silakan coba lagi.');
        } finally {
          if (!controller.signal.aborted) setPending(false);
        }
      })();
    }, 350);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [digitCount, phone, retry]);

  function proceed() {
    if (digitCount < 9 || pending) return;
    if (!result) {
      setRetry((value) => value + 1);
      return;
    }
    if (catalogPending || !providers.includes(provider)) return;
    try {
      persistPhone(result.number, category, provider);
    } catch {
      setError('Penyimpanan sesi tidak tersedia. Izinkan penyimpanan browser lalu coba lagi.');
      return;
    }
    router.push(`/checkout/${encodeURIComponent(category)}/${encodeURIComponent(provider)}`);
  }

  function closeToHome() {
    router.replace('/');
  }

  return (
      <Dialog open={mounted} drawer onOpenChange={(value) => { if (!value) closeToHome(); }}>
        <DialogContent
          drawer
          onClose={closeToHome}
          showCloseButton={false}
          className="max-h-[90dvh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>Masukkan nomor tujuan</DialogTitle>
            <DialogDescription>Masukkan nomor; operator diperiksa otomatis sebelum produk ditampilkan.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3 py-2" onSubmit={(event) => { event.preventDefault(); proceed(); }}>
            <Label htmlFor="purchase-phone">Nomor handphone tujuan</Label>
            <div className="relative">
              <Input id="purchase-phone" type="tel" inputMode="tel" autoFocus autoComplete="tel" maxLength={32}
                placeholder="Contoh: 081234567890" value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setResult(null);
                  setSelected('');
                  setManualOverride(false);
                  setError('');
                  setPending(event.target.value.replace(/\D/g, '').length >= 9);
                }} className={`h-12 text-base ${result?.operator ? 'pr-24' : ''}`} />
              {result?.operator && (
                <span className="pointer-events-none absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">
                  {(() => {
                    const providerProduct = products.find((item) =>
                      item.status === 'active' && item.category === category &&
                      sameProviderName(resolveProviderName(item.operator, item.providerAlias, item.storefrontGroup), result.operator!),
                    );
                    return providerProduct?.providerIconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={providerProduct.providerIconUrl} alt="" className="h-4 w-4 rounded-full object-cover" />
                    ) : null;
                  })()}
                  {result.operator}
                </span>
              )}
            </div>
            {pending && <p role="status" className="text-sm text-slate-500">Memeriksa nomor...</p>}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            {result && <div className="space-y-3 text-sm">
              <p role="status" className="sr-only">Nomor {result.number}{result.operator ? `, operator ${result.operator}` : ''}</p>
              {result.operator && matchingProviders.length === 1 && allProviders.length > 1 && (
                <button
                  type="button"
                  aria-expanded={manualOverride}
                  onClick={() => {
                    setManualOverride((value) => !value);
                    setSelected('');
                  }}
                  className="text-sm font-medium text-sky-700 underline underline-offset-4 hover:text-sky-800"
                >
                  {manualOverride ? 'Gunakan operator terdeteksi' : 'Operator terdeteksi salah? Pilih operator lain'}
                </button>
              )}
              {catalogPending ? <p role="status">Memuat operator...</p> : providers.length === 0 ? (
                <p role="alert" className="text-amber-800">{result.operator ? `Produk operator ${result.operator} belum tersedia.` : 'Belum ada operator tersedia.'}</p>
              ) : needsManualSelection && (
                <fieldset className="space-y-2">
                  <legend>{manualOverride
                    ? 'Pilih operator yang sesuai dengan nomor.'
                    : result.operator
                    ? matchingProviders.length ? 'Pilih layanan operator tujuan.' : `Produk ${result.operator} belum tersedia. Pilih operator yang sesuai dengan nomor.`
                    : 'Operator belum dikenali. Pilih operator nomor tujuan.'}</legend>
                  <div className="flex flex-wrap gap-2">{providers.map((name) => (
                    <button key={name} type="button" aria-pressed={selected === name} onClick={() => setSelected(name)}
                      className={`min-h-11 rounded-full border px-3 text-xs font-semibold ${selected === name ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{name}</button>
                  ))}</div>
                </fieldset>
              )}
            </div>}
            <button type="submit" disabled={pending || digitCount < 9 || Boolean(result && (catalogPending || !providers.includes(provider)))}
              className="h-11 w-full rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50">
              Lanjutkan
            </button>
          </form>
        </DialogContent>
      </Dialog>
  );
}
