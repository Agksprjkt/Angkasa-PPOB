'use client';

import { useEffect, useState } from 'react';
import { Check, Clock3, ExternalLink, TicketPercent } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { usePPOB } from '@/context/PPOBContext';
import type { PromotionalBanner } from '@/types/ppob';

type PublicVoucher = {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxDiscount: number | null;
  minOrder: number;
  productIds?: string[];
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
    (voucher.productIds === undefined || (Array.isArray(voucher.productIds) && voucher.productIds.every((id) => typeof id === 'string'))) &&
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
  const router = useRouter();
  const { addToast } = usePPOB();
  const [vouchers, setVouchers] = useState<PublicVoucher[]>([]);
  const [campaigns, setCampaigns] = useState<PromotionalBanner[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const copyVoucherCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      addToast('Kode promo disalin', `${code} siap digunakan saat checkout.`, 'success');
      window.setTimeout(() => setCopiedCode((current) => current === code ? null : current), 2200);
    } catch {
      addToast('Gagal menyalin kode', 'Salin kode promo secara manual.', 'error');
    }
  };

  const openCampaign = (target: string) => {
    if (/^https:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else if (/^http:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else if (target.startsWith('#')) {
      document.querySelector(target)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      router.push(target);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/promotions', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || typeof result !== 'object' || result === null || !('vouchers' in result) || !Array.isArray(result.vouchers) || !('banners' in result) || !Array.isArray(result.banners)) {
          throw new Error('Promo tidak dapat dimuat.');
        }
        const campaignRows = 'campaigns' in result && Array.isArray(result.campaigns)
          ? result.campaigns
          : result.banners;
        return {
          vouchers: result.vouchers.filter(isPublicVoucher),
          campaigns: campaignRows.filter((banner): banner is PromotionalBanner =>
            typeof banner === 'object' && banner !== null &&
            (banner as { placement?: unknown }).placement === 'campaign' &&
            typeof (banner as { targetPath?: unknown }).targetPath === 'string',
          ),
        };
      })
      .then((feed) => {
        if (!controller.signal.aborted) {
          setVouchers(feed.vouchers);
          setCampaigns(feed.campaigns);
        }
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
        {campaigns.length + vouchers.length > 0 ? (
          [...campaigns.map((campaign) => ({ kind: 'campaign' as const, item: campaign })), ...vouchers.map((voucher) => ({ kind: 'voucher' as const, item: voucher }))].map((entry) => entry.kind === 'campaign' ? (
            <button
              key={`campaign:${entry.item.id}`}
              type="button"
              className="storefront-promo-card storefront-promo-card-campaign"
              onClick={() => openCampaign(entry.item.targetPath)}
              aria-label={`${entry.item.title || entry.item.description || 'Buka campaign promo'}`}
            >
              <span className="storefront-promo-card-copy">
                <span className="storefront-promo-voucher-kicker">Campaign</span>
                <span className="storefront-promo-card-title">{entry.item.title || entry.item.description}</span>
                {entry.item.title && entry.item.description && <span className="storefront-promo-card-description">{entry.item.description}</span>}
                {entry.item.buttonLabel && <span className="storefront-promo-campaign-action">{entry.item.buttonLabel} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></span>}
              </span>
              {entry.item.imageUrl && <img className="storefront-promo-art-img" src={entry.item.imageUrl} alt="" />}
              <span className="storefront-promo-art" aria-hidden="true"><ExternalLink className="h-10 w-10" strokeWidth={1.5} /></span>
            </button>
          ) : (() => {
            const voucher = entry.item;
            return (
              <article key={`voucher:${voucher.id}`} className="storefront-promo-card storefront-promo-card-voucher">
                <span className="storefront-promo-card-copy">
                  <span className="storefront-promo-voucher-kicker">Voucher diskon</span>
                  <span className="storefront-promo-card-title">{formatDiscount(voucher)} OFF</span>
                  {voucher.description && <span className="storefront-promo-card-description">{voucher.description}</span>}
                  <button
                    type="button"
                    className="storefront-promo-voucher-code"
                    onClick={() => void copyVoucherCode(voucher.code)}
                    aria-label={`${copiedCode === voucher.code ? 'Kode tersalin' : 'Salin kode promo'} ${voucher.code}`}
                  >
                    {copiedCode === voucher.code ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <TicketPercent className="h-3.5 w-3.5" aria-hidden="true" />}
                    {voucher.code}
                  </button>
                  {voucher.endsAt && (
                    <span className="storefront-promo-card-expiry"><Clock3 className="h-3 w-3" aria-hidden="true" /> Berakhir {new Date(voucher.endsAt).toLocaleDateString('id-ID')}</span>
                  )}
                </span>
                <span className="storefront-promo-art" aria-hidden="true"><TicketPercent className="h-12 w-12" strokeWidth={1.25} /></span>
              </article>
            );
          })())
        ) : (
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
