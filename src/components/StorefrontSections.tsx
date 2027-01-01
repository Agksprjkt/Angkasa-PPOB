'use client';

import { useEffect, useState } from 'react';
import { usePPOB } from '@/context/PPOBContext';
import { useRouter } from 'next/navigation';
import {
  FileText,
  Gamepad2,
  Smartphone,
  Ticket,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { FlashSaleOffer, ProductCategory } from '@/types/ppob';

const categoryOrder: ProductCategory[] = [
  'game',
  'pulsa',
  'data',
  'ewallet',
  'voucher',
  'pln',
  'tagihan',
];

const categoryIcons: Record<ProductCategory, LucideIcon> = {
  pulsa: Smartphone,
  data: Wifi,
  voucher: Ticket,
  ewallet: Wallet,
  game: Gamepad2,
  pln: Zap,
  tagihan: FileText,
};

function formatCurrency(amount: number) {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function isFlashSaleOffer(value: unknown): value is FlashSaleOffer {
  if (typeof value !== 'object' || value === null) return false;
  const offer = value as Record<string, unknown>;
  if (
    typeof offer.id !== 'string' ||
    typeof offer.salePrice !== 'number' ||
    (offer.endsAt !== null && typeof offer.endsAt !== 'string') ||
    typeof offer.product !== 'object' ||
    offer.product === null
  ) {
    return false;
  }
  const product = offer.product as Record<string, unknown>;
  return typeof product.id === 'string' &&
    typeof product.name === 'string' &&
    typeof product.category === 'string' &&
    categoryOrder.includes(product.category as ProductCategory) &&
    typeof product.operator === 'string' &&
    typeof product.sellPriceUser === 'number' &&
    Number.isFinite(product.sellPriceUser) &&
    typeof offer.quantitySold === 'number' &&
    Number.isSafeInteger(offer.quantitySold) &&
    offer.quantitySold >= 0 &&
    typeof offer.quantityReserved === 'number' &&
    Number.isSafeInteger(offer.quantityReserved) &&
    offer.quantityReserved >= 0 &&
    (offer.quotaLimit === null ||
      (typeof offer.quotaLimit === 'number' &&
        Number.isSafeInteger(offer.quotaLimit) &&
        offer.quotaLimit > 0)) &&
    (offer.endsAt === null || !Number.isNaN(new Date(offer.endsAt).getTime()));
}

export default function StorefrontSections() {
  const router = useRouter();
  const { products } = usePPOB();
  const [offers, setOffers] = useState<FlashSaleOffer[]>([]);
  const [flashSaleError, setFlashSaleError] = useState('');

  const openOffer = (offer: FlashSaleOffer) => {
    const product = products.find((item) => item.id === offer.productId && item.status === 'active');
    if (!product) return;
    router.push(`/checkout/${encodeURIComponent(product.category)}/${encodeURIComponent(product.operator)}?productId=${encodeURIComponent(product.id)}&flashSaleOfferId=${encodeURIComponent(offer.id)}&flashSalePriceExpected=${offer.salePrice}&directFlashSale=1&from=home`);
  };

  useEffect(() => {
    const controller = new AbortController();
    const loadFlashSales = async () => {
      try {
        const response = await fetch('/api/flash-sales', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const result: unknown = await response.json();
        if (
          !response.ok ||
          typeof result !== 'object' ||
          result === null ||
          !('offers' in result) ||
          !Array.isArray(result.offers)
        ) {
          throw new Error('Flash sale belum dapat dimuat.');
        }
        setOffers(result.offers.filter(isFlashSaleOffer));
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[STOREFRONT_FLASH_SALES_LOAD_FAILED]', error);
          setFlashSaleError('Flash sale belum dapat dimuat saat ini.');
        }
      }
    };

    void loadFlashSales();
    return () => controller.abort();
  }, []);

  return (
    <div>
      {flashSaleError ? (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-800">
          {flashSaleError}
        </p>
      ) : offers.length > 0 ? (
        <section aria-label="Flash Sale" className="fsz">
          <div className="fsz-wadah">
            <div className="fsz-jalur">
              {offers.map((offer) => {
                const product = offer.product;
                const compareAtPrice = offer.compareAtPrice;
                const discount = compareAtPrice && compareAtPrice > offer.salePrice
                  ? Math.round((1 - offer.salePrice / compareAtPrice) * 100)
                  : 0;
                const imageUrl = product.providerIconUrl;
                const Icon = categoryIcons[product.category];
                const remaining = offer.quotaLimit === null
                  ? null
                  : Math.max(0, offer.quotaLimit - offer.quantitySold - offer.quantityReserved);
                const badge = remaining === 0 ? 'Habis' : remaining !== null && remaining <= 5 ? 'Segera habis' : 'Tersedia';
                return (
                  <button
                    key={offer.id}
                    type="button"
                    onClick={() => openOffer(offer)}
                    aria-label={`${product.name}, ${formatCurrency(offer.salePrice)}, ${badge}. Buka promo`}
                    disabled={remaining === 0}
                    className={`fsz-kartu text-left ${remaining === 0 ? 'fsz-habis' : ''}`}
                  >
                    <span className="fsz-gbr">
                      {imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imageUrl} alt="" width={48} height={48} loading="lazy" decoding="async" />
                      ) : (
                        <span className="fsz-fallback"><Icon aria-hidden="true" /></span>
                      )}
                    </span>
                    <span className="fsz-teks">
                      <strong className="fsz-nama">{product.name}</strong>
                      <span className="fsz-baris">
                        <span className="fsz-harga">{formatCurrency(offer.salePrice)}</span>
                        {discount > 0 && compareAtPrice && <span className="fsz-coret">{formatCurrency(compareAtPrice)}</span>}
                      </span>
                      <span className={`fsz-lencana ${remaining === 0 ? 'fsz-l-habis' : remaining !== null && remaining <= 5 ? 'fsz-l-hampir' : ''}`}>
                        <span aria-hidden="true" />{offer.endsAt
                          ? `Berlaku sampai ${new Date(offer.endsAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`
                          : 'Selama persediaan ada'}
                      </span>
                    </span>
                    <span className="fsz-panah" aria-hidden="true">↗</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
