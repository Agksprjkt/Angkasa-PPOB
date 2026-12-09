import 'server-only';

import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { flashSaleOffers, products } from '@/lib/server/db/schema';
import { invalidateCatalog } from '@/lib/server/catalog-cache';
import {
  afterFailedOrder,
  afterSuccessfulOrder,
  missingVendorCodes,
  revivalCooldownMs,
  type ProductHealth,
} from '@/lib/product-health';
import type { ProductCategory } from '@/types/ppob';

/**
 * Records the outcome of one order against the product's health.
 *
 * A single provider outage disables the product so the next customer cannot buy
 * something that is already known to be broken; ordinary failures have to repeat
 * before they count. Nothing here touches a product an admin disabled by hand.
 */
export async function recordProductOutcome(
  productId: string | null,
  outcome:
    | { ok: true }
    | { ok: false; rc?: string | null; message?: string | null },
) {
  if (!productId) return;
  const [product] = await getDatabase()
    .select({
      id: products.id,
      status: products.status,
      disabledBy: products.disabledBy,
      failureStreak: products.failureStreak,
      lastFailureAt: products.lastFailureAt,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product) return;

  const health: ProductHealth = {
    status: product.status,
    disabledBy: product.disabledBy ?? null,
    failureStreak: product.failureStreak,
    lastFailureAt: product.lastFailureAt ?? null,
  };

  if (outcome.ok) {
    const next = afterSuccessfulOrder();
    // Only rewrite when something actually changed: this runs on the hot order
    // path and most orders are ordinary successes.
    const needsReset = health.failureStreak !== 0;
    const needsEnable = next.enable && health.status === 'inactive' && health.disabledBy === 'system';
    if (!needsReset && !needsEnable) return;
    await getDatabase()
      .update(products)
      .set({
        failureStreak: 0,
        ...(needsEnable
          ? { status: 'active' as const, disabledBy: null, disabledReason: null, disabledAt: null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, productId));
    if (needsEnable) await invalidateCatalog();
    return;
  }

  const next = afterFailedOrder(health, outcome.rc, outcome.message);
  if (!next.disable) {
    await getDatabase()
      .update(products)
      .set({ failureStreak: next.failureStreak, lastFailureAt: new Date() })
      .where(eq(products.id, productId));
    return;
  }

  await getDatabase()
    .update(products)
    .set({
      failureStreak: next.failureStreak,
      lastFailureAt: new Date(),
      status: 'inactive',
      disabledBy: 'system',
      disabledReason: next.reason?.slice(0, 300) ?? null,
      disabledAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(products.id, productId));
  await invalidateCatalog();
}

/**
 * Sync-side disable: the vendor lists the product as unavailable. Only the system
 * marker is written, so a later sync can revive it.
 */
export async function disableProductsByVendorCodes(
  vendor: 'Digiflazz' | 'TokoVoucher',
  vendorCodes: string[],
  reason: string,
) {
  if (!vendorCodes.length) return 0;
  const changed = await getDatabase()
    .update(products)
    .set({
      status: 'inactive',
      disabledBy: 'system',
      disabledReason: reason.slice(0, 300),
      disabledAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(
      eq(products.vendor, vendor),
      inArray(products.vendorCode, vendorCodes),
      // Never relabel an admin's decision as the system's.
      sql`(${products.disabledBy} IS NULL OR ${products.disabledBy} <> 'admin')`,
    ))
    .returning({ id: products.id });
  if (changed.length) await invalidateCatalog();
  return changed.length;
}

/**
 * Sync-side revival: only the products the vendor now lists as available, and only
 * those the system disabled. A product an admin switched off is left alone, and a
 * disable younger than the cooldown is skipped so a flapping price list cannot
 * re-peg a product the outage switch just pulled.
 */
export async function reviveProductsAvailableAtVendor(
  vendor: 'Digiflazz' | 'TokoVoucher',
  availableVendorCodes: string[],
  now: Date = new Date(),
  cooldownMs = revivalCooldownMs,
) {
  if (!availableVendorCodes.length) return 0;
  const cutoff = new Date(now.getTime() - cooldownMs);
  const revived = await getDatabase()
    .update(products)
    .set({
      status: 'active',
      disabledBy: null,
      disabledReason: null,
      disabledAt: null,
      failureStreak: 0,
      updatedAt: new Date(),
    })
    .where(and(
      eq(products.vendor, vendor),
      eq(products.status, 'inactive'),
      eq(products.disabledBy, 'system'),
      inArray(products.vendorCode, availableVendorCodes),
      // A missing timestamp is an older row, already past the cooldown.
      or(isNull(products.disabledAt), lt(products.disabledAt, cutoff)),
    ))
    .returning({ id: products.id });
  if (revived.length) await invalidateCatalog();
  return revived.length;
}

/**
 * Sync-side prune: the vendor no longer lists the product at all, so the row is
 * removed. A product still used by a flash-sale offer cannot be deleted (the FK
 * restricts it); that row is deactivated instead so the storefront stops selling it.
 */
export async function removeProductsMissingAtVendor(
  vendor: 'Digiflazz' | 'TokoVoucher',
  vendorCodesPresentAtVendor: Iterable<string>,
  // Postpaid rows share the vendor and never appear in a prepaid price list, so
  // the caller excludes them or they would all be pruned at once.
  options: { excludeCategories?: readonly ProductCategory[] } = {},
) {
  const excluded = new Set<string>(options.excludeCategories ?? []);
  const local = (await getDatabase()
    .select({ id: products.id, vendorCode: products.vendorCode, category: products.category })
    .from(products)
    .where(eq(products.vendor, vendor)))
    .filter((product) => !excluded.has(product.category));
  const missing = missingVendorCodes(
    vendorCodesPresentAtVendor,
    local.map((product) => product.vendorCode),
  );
  if (!missing.length) return { removed: 0, deactivated: 0 };

  const db = getDatabase();
  let removed = 0;
  let deactivated = 0;
  for (let index = 0; index < missing.length; index += 200) {
    const batch = missing.slice(index, index + 200);
    const rows = local.filter((product) => batch.includes(product.vendorCode));
    const ids = rows.map((product) => product.id);
    const referenced = await db
      .select({ productId: flashSaleOffers.productId })
      .from(flashSaleOffers)
      .where(inArray(flashSaleOffers.productId, ids));
    const blocked = new Set(referenced.map((offer) => offer.productId));

    const deletable = ids.filter((id) => !blocked.has(id));
    if (deletable.length) {
      const deleted = await db
        .delete(products)
        .where(and(eq(products.vendor, vendor), inArray(products.id, deletable)))
        .returning({ id: products.id });
      removed += deleted.length;
    }
    const kept = ids.filter((id) => blocked.has(id));
    if (kept.length) {
      const disabled = await db
        .update(products)
        .set({
          status: 'inactive',
          disabledBy: 'system',
          disabledReason: 'Dihapus penyedia (tidak ada di katalog)',
          disabledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(products.vendor, vendor), inArray(products.id, kept)))
        .returning({ id: products.id });
      deactivated += disabled.length;
    }
  }
  if (removed || deactivated) await invalidateCatalog();
  return { removed, deactivated };
}
