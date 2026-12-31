'use client';

import { useEffect, useState } from 'react';
import { Clock3, TicketPercent } from 'lucide-react';

type PublicVoucher = {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxDiscount: number | null;
  minOrder: number;
  endsAt: string | null;
};

function isPublicVoucher(value: unknown): value is PublicVoucher {
  if (typeof value !== 'object' || value === null) return false;
  const voucher = value as Record<string, unknown>;
  return typeof voucher.id === 'string' && typeof voucher.code === 'string' &&
    typeof voucher.description === 'string' &&
    (voucher.discountType === 'percent' || voucher.discountType === 'fixed') &&
    typeof voucher.discountValue === 'number' &&
    (voucher.maxDiscount === null || typeof voucher.maxDiscount === 'number') &&
    typeof voucher.minOrder === 'number' &&
    (voucher.endsAt === null || typeof voucher.endsAt === 'string');
}

function formatRupiah(amount: number) {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function formatDiscount(voucher: PublicVoucher) {
  if (voucher.discountType === 'fixed') return formatRupiah(voucher.discountValue);
  const cap = voucher.maxDiscount ? ` hingga ${formatRupiah(voucher.maxDiscount)}` : '';
  return `${voucher.discountValue}%${cap}`;
}

export default function StorefrontPromoRail() {
  const [vouchers, setVouchers] = useState<PublicVoucher[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/promotions', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || typeof result !== 'object' || result === null || !('vouchers' in result) || !Array.isArray(result.vouchers)) {
          throw new Error('Voucher promosi tidak dapat dimuat.');
        }
        return result.vouchers.filter(isPublicVoucher);
      })
      .then((activeVouchers) => {
        if (!controller.signal.aborted) setVouchers(activeVouchers);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('[STOREFRONT_PROMO_RAIL_LOAD_FAILED]', error);
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="storefront-promo-section" aria-label="Promo dan voucher">
      <div className="storefront-promo-rail" aria-label="Daftar promo" tabIndex={0}>
        {vouchers.length ? vouchers.map((voucher) => (
          <article key={voucher.id} className="storefront-promo-card storefront-promo-card-voucher">
            <span className="storefront-promo-card-copy">
              <span className="storefront-promo-voucher-kicker">Voucher diskon</span>
              <span className="storefront-promo-card-title">{formatDiscount(voucher)} OFF</span>
              {voucher.description && <span className="storefront-promo-card-description">{voucher.description}</span>}
              <span className="storefront-promo-voucher-code"><TicketPercent className="h-3.5 w-3.5" aria-hidden="true" /> {voucher.code}</span>
              {voucher.endsAt && (
                <span className="storefront-promo-card-expiry"><Clock3 className="h-3 w-3" aria-hidden="true" /> Berakhir {new Date(voucher.endsAt).toLocaleDateString('id-ID')}</span>
              )}
            </span>
            <span className="storefront-promo-art" aria-hidden="true"><TicketPercent className="h-12 w-12" strokeWidth={1.25} /></span>
          </article>
        )) : (
          <div className="storefront-promo-card storefront-promo-card-coming-soon" aria-label="Promo akan segera hadir">
            <span className="storefront-promo-card-copy">
              <span className="storefront-promo-voucher-kicker">Voucher Angkasa</span>
              <span className="storefront-promo-card-title">Coming soon</span>
              <span className="storefront-promo-card-description">Nantikan kode voucher di sini.</span>
            </span>
            <span className="storefront-promo-art" aria-hidden="true"><TicketPercent className="h-12 w-12" strokeWidth={1.25} /></span>
          </div>
        )}
      </div>
    </section>
  );
}
