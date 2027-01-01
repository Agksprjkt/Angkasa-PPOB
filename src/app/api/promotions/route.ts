import { and, asc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db/client';
import {
  cacheCatalog,
  catalogCacheKeys,
  catalogCacheTtlSeconds,
  readCachedCatalog,
} from '@/lib/server/catalog-cache';
import { promotionalBanners, vouchers } from '@/lib/server/db/schema';

export const runtime = 'nodejs';

export async function GET() {
  const now = new Date();
  try {
    const cached = await readCachedCatalog<{ banners: unknown[]; campaigns?: unknown[] }>(catalogCacheKeys.promotions);
    if (cached) {
      const cachedCampaigns = cached.campaigns ?? cached.banners.filter((item) =>
        typeof item === 'object' && item !== null && (item as { placement?: unknown }).placement === 'campaign',
      );
      return NextResponse.json({ ...cached, campaigns: cachedCampaigns }, {
        headers: {
          'Cache-Control': `public, max-age=30, stale-while-revalidate=${catalogCacheTtlSeconds}`,
          'X-Catalog-Cache': 'hit',
        },
      });
    }

    const db = getDatabase();
    const banners = await db
      .select({
        id: promotionalBanners.id,
        title: promotionalBanners.title,
        description: promotionalBanners.description,
        imageUrl: promotionalBanners.imageUrl,
        targetPath: promotionalBanners.targetPath,
        buttonLabel: promotionalBanners.buttonLabel,
        placement: promotionalBanners.placement,
        sortOrder: promotionalBanners.sortOrder,
        startsAt: promotionalBanners.startsAt,
        endsAt: promotionalBanners.endsAt,
        enabled: promotionalBanners.enabled,
      })
      .from(promotionalBanners)
      .where(and(
        eq(promotionalBanners.enabled, true),
        or(isNull(promotionalBanners.startsAt), lte(promotionalBanners.startsAt, now)),
        or(isNull(promotionalBanners.endsAt), gt(promotionalBanners.endsAt, now)),
      ))
      .orderBy(asc(promotionalBanners.sortOrder), asc(promotionalBanners.createdAt));
    const activeVouchers = await db
      .select({
        id: vouchers.id,
        code: vouchers.code,
        description: vouchers.description,
        discountType: vouchers.discountType,
        discountValue: vouchers.discountValue,
        maxDiscount: vouchers.maxDiscount,
        minOrder: vouchers.minOrder,
        endsAt: vouchers.endsAt,
      })
      .from(vouchers)
      .where(and(
        eq(vouchers.enabled, true),
        or(isNull(vouchers.startsAt), lte(vouchers.startsAt, now)),
        or(isNull(vouchers.endsAt), gt(vouchers.endsAt, now)),
        or(isNull(vouchers.quotaLimit), gt(vouchers.quotaLimit, sql`${vouchers.quantityUsed}`)),
      ))
      .orderBy(asc(vouchers.endsAt), asc(vouchers.code));
    const campaigns = banners.filter((banner) => banner.placement === 'campaign');
    const payload = { banners, campaigns, vouchers: activeVouchers };
    await cacheCatalog(catalogCacheKeys.promotions, payload);
    return NextResponse.json(
      payload,
      {
        headers: {
          'Cache-Control': `public, max-age=30, stale-while-revalidate=${catalogCacheTtlSeconds}`,
          'X-Catalog-Cache': 'miss',
        },
      },
    );
  } catch (error) {
    console.error(
      '[PROMOTIONS_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json(
      { error: 'PROMOTIONS_UNAVAILABLE' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
