'use client';

import { Fragment, useEffect, useState, type CSSProperties } from 'react';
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

// Reference layout shows days/hours/minutes (no seconds), each unit as two
// stacked-colour digit chips.
function countdownUnits(now: number, endsAt: string) {
  const seconds = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
  return [
    { label: 'j', value: String(Math.floor(seconds / 86400) % 100).padStart(2, '0') },
    { label: 'm', value: String(Math.floor(seconds / 3600) % 24).padStart(2, '0') },
    { label: 'd', value: String(Math.floor(seconds / 60) % 60).padStart(2, '0') },
  ];
}

// Offers without a deadline show no countdown; the soonest deadline governs the
// timer so the header never advertises a longer window than the rail shows.
function nextDeadline(offers: FlashSaleOffer[]) {
  return offers.reduce<string | null>((soonest, offer) => {
    if (!offer.endsAt) return soonest;
    if (!soonest) return offer.endsAt;
    return new Date(offer.endsAt) < new Date(soonest) ? offer.endsAt : soonest;
  }, null);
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
  const [offers, setOffers] = useState<FlashSaleOffer[]>([]);
  const [flashSaleError, setFlashSaleError] = useState('');
  const [countdownNow, setCountdownNow] = useState(() => Date.now());

  const openProvider = (category: ProductCategory, operator: string) => {
    router.push(
      `/checkout/${encodeURIComponent(category)}/${encodeURIComponent(operator)}`,
    );
  };

  const deadline = nextDeadline(offers);

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => setCountdownNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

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
        <section aria-labelledby="flash-sale-heading" className="fsz">
          <div className="fsz-kepala">
            <svg className="fsz-api" viewBox="0 0 24 24" aria-hidden="true">
              <defs>
                <linearGradient id="fszApiWarna" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ffe27a" />
                  <stop offset=".45" stopColor="#ff9a1f" />
                  <stop offset="1" stopColor="#e5232f" />
                </linearGradient>
              </defs>
              <path
                fill="url(#fszApiWarna)"
                d="M12 1.6c.7 3.3-.8 5.2-2.4 6.9-1.6 1.7-3.3 3.6-3.3 6.5A5.7 5.7 0 0 0 12 20.8a5.7 5.7 0 0 0 5.7-5.9c0-2.4-1-4.2-2.3-5.6.1 1.7-.5 2.9-1.6 3.6.5-3.4-.4-7.7-1.8-11.3Z"
              />
              <path
                fill="#fff4b8"
                d="M12 12.9c1 1.3 2 2.4 2 3.8a2 2 0 1 1-4 0c0-1.2 1-2.3 2-3.8Z"
              />
            </svg>
            <h2 id="flash-sale-heading" className="fsz-judul">
              Flash <span>Sale</span>
            </h2>
                        {deadline && (
                          <div className="fsz-waktu">
                            <span className="fsz-waktu-label">Berakhir dalam</span>
                            <div
                              className="fsz-hitung"
                              role="timer"
                              aria-label={`Sisa waktu flash sale, berakhir ${new Date(deadline).toLocaleString('id-ID')}`}
                            >
                              {countdownUnits(countdownNow, deadline).map((unit, unitIndex) => (
                                <Fragment key={unit.label}>
                                  {unitIndex > 0 && <i aria-hidden="true">:</i>}
                                  <span className="fsz-unit" data-u={unit.label}>
                                    <span>{unit.value[0]}</span>
                                    <span>{unit.value[1]}</span>
                                  </span>
                                </Fragment>
                              ))}
                            </div>
              </div>
                        )}
          </div>
          <div className="fsz-wadah">
            <div
              className="fsz-jalur"
              style={{ '--fsz-durasi': `${Math.max(16, offers.length * 5)}s` } as CSSProperties}
              data-has-duplicate="true"
            >
              {[0, 1].map((setIndex) => (
                <div key={setIndex} className="fsz-set" aria-hidden={setIndex === 1 || undefined}>
                  {offers.map((offer) => {
                    const product = offer.product;
                    const discount = offer.discountPercent ?? 0;
                    const imageUrl = product.providerIconUrl;
                    const Icon = categoryIcons[product.category];
                    const remaining = offer.quotaLimit === null
                      ? null
                      : Math.max(0, offer.quotaLimit - offer.quantitySold - offer.quantityReserved);
                    const badge = remaining === 0 ? 'Habis' : remaining !== null && remaining <= 5 ? 'Sisa' : 'Ready';
                    return (
                      <button
                        key={`${setIndex}:${offer.id}`}
                        type="button"
                        onClick={() => openProvider(product.category, product.operator)}
                        aria-label={`${product.name}, ${formatCurrency(offer.salePrice)}, ${badge}. Buka promo`}
                        className={`fsz-kartu text-left ${remaining === 0 ? 'fsz-habis' : ''}`}
                      >
                        <span className="fsz-gbr">
                          {imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={imageUrl} alt="" width={44} height={44} loading="lazy" decoding="async" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-primary-text">
                              <Icon className="h-5 w-5" aria-hidden="true" />
                            </span>
                          )}
                        </span>
                        <span className="fsz-teks">
                          <strong className="fsz-nama">{product.name}</strong>
                          <span className="fsz-baris">
                            {discount > 0 && (
                              <span className="fsz-coret">{formatCurrency(product.sellPriceUser)}</span>
                            )}
                            <span className="fsz-harga">{formatCurrency(offer.salePrice)}</span>
                            <span
                              className={`fsz-lencana ${remaining === 0 ? 'fsz-l-habis' : remaining !== null && remaining <= 5 ? 'fsz-l-hampir' : ''}`}
                            >
                              {badge}
                            </span>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
