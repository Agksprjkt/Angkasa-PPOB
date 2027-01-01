import 'server-only';

import { randomUUID } from 'node:crypto';
import { eq, ne, or, sql } from 'drizzle-orm';
import { calculateDigiflazzSellPrices } from '@/lib/digiflazz-product-pricing';
import {
  getNextDigiflazzProductSyncAt,
  isDigiflazzProductSyncDue,
} from '@/lib/digiflazz-product-sync-schedule';
import { clampToSyncWindow, isSyncAllowed } from '@/lib/operational-hours';
import { fetchDigiflazzPriceList } from '@/lib/digiflazz';
import { parseDigiflazzPrice } from '@/lib/digiflazz-protocol';
import { readPostpaidProductRow } from '@/lib/postpaid-protocol';
import { resolveVariant } from '@/lib/product-variant';
import { invalidateCatalog } from '@/lib/server/catalog-cache';
import { getDatabase } from '@/lib/server/db/client';
import {
  productProviderSettings,
  products as productTable,
} from '@/lib/server/db/schema';
import {
  getDigiflazzAutoSyncConfig,
  getDigiflazzConfig,
  saveDigiflazzAutoSyncState,
  saveDigiflazzPostpaidSyncState,
  type DigiflazzAutoSyncResult,
} from '@/lib/server/integration-settings';
import { acquireRedisLease } from '@/lib/server/redis';
import { getOperationalHours } from '@/lib/server/operational-hours-config';
import {
  disableProductsByVendorCodes,
  removeProductsMissingAtVendor,
  reviveProductsAvailableAtVendor,
} from '@/lib/server/product-health';
import { isVendorOutage } from '@/lib/product-health';
import { sendTelegramMessage } from '@/lib/server/telegram';
import { buildProductOutageMessage } from '@/lib/telegram-outage-message';
import type { ProductCategory } from '@/types/ppob';
import { getCategory as normalizeVendorCategory } from '@/lib/digiflazz-category';

const syncLockKey = 'ppob:lock:digiflazz-product-sync';
const syncLockTtlMs = 10 * 60_000;
let localSyncRunning = false;
export const getCategory = normalizeVendorCategory;

function isProviderUnavailable(value: unknown) {
  return value === false || value === 'false' || value === 0;
}

// Digiflazz spells the outage state in the description when it does not flip the
// status flag, so the text is a second signal.
function sourceLooksDown(source: Record<string, unknown>) {
  return isProviderUnavailable(source.buyer_product_status) ||
    isProviderUnavailable(source.seller_product_status) ||
    isVendorOutage(null, typeof source.desc === 'string' ? source.desc : '');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

// Only compare non-null columns owned by both syncs, never the generated timestamp.
const productDetailsChanged = or(
  ne(productTable.name, sql`excluded."name"`),
  ne(productTable.productKind, sql`excluded."productKind"`),
  ne(productTable.operator, sql`excluded."operator"`),
);

export async function syncDigiflazzProducts(): Promise<DigiflazzAutoSyncResult> {
  const config = await getDigiflazzConfig();
  if (
    !config.username ||
    !config.apiKey ||
    (config.mode !== 'sandbox' && config.mode !== 'production')
  ) {
    throw new Error('DIGIFLAZZ_CREDENTIALS_NOT_CONFIGURED');
  }

  const [remoteProducts, databaseProducts, providerSettings] = await Promise.all([
    fetchDigiflazzPriceList({
      username: config.username,
      apiKey: config.apiKey,
      mode: config.mode === 'production' ? 'production' : 'sandbox',
    }),
    // Scoped to this vendor so equal SKU codes from different sources
    // is neither read nor skipped by this sync.
    getDatabase().select().from(productTable).where(eq(productTable.vendor, 'Digiflazz')),
    getDatabase().select().from(productProviderSettings),
  ]);
  const db = getDatabase();
  const existingProducts = new Map(
    databaseProducts.map((product) => [product.vendorCode, product]),
  );
  const pricingSettings = new Map(
    providerSettings.map((setting) => [
      `${setting.category}:${setting.operator.toLocaleLowerCase('id-ID')}`,
      setting,
    ]),
  );
  const outageAlerts: { name: string; vendorCode: string; reason: string }[] = [];
  const availableVendorCodes: string[] = [];
  // Every code the vendor returned, including rows that fail validation: a row we
  // cannot parse is not a row the vendor deleted.
  const seenVendorCodes: string[] = [];
  const synced = new Map<string, {
    id: string;
    vendorCode: string;
    name: string;
    category: ProductCategory;
    customCategoryId: string | null;
    productKind: 'regular' | 'postpaid';
    operator: string;
    variant: string | null;
    variantSource: 'manual' | 'sync';
    description: string;
    basePrice: number;
    pricingSource: 'sync' | 'manual';
    sellPriceUser: number;
    sellPriceAgent: number;
    compareAtPrice: number | null;
    status: 'active' | 'inactive';
    vendor: 'Digiflazz';
  }>();
  let skipped = 0;

  for (const rawProduct of remoteProducts.products) {
    const source = asRecord(rawProduct);
    if (!source) {
      skipped += 1;
      continue;
    }

    const vendorCode = source.buyer_sku_code;
    if (typeof vendorCode === 'string' && vendorCode.trim()) {
      seenVendorCodes.push(vendorCode.trim());
    }
    const name = source.product_name;
    const operator = source.brand;
    const basePrice = parseDigiflazzPrice(source.price);
    const rawCategory = typeof source.category === 'string' ? source.category.trim().toLocaleLowerCase('id-ID') : '';
    const isPostpaid = rawCategory === 'pascabayar';
    const category = getCategory(source.category);
    if (
      isPostpaid ||
      typeof vendorCode !== 'string' || !vendorCode.trim() || vendorCode.length > 100 ||
      typeof name !== 'string' || !name.trim() || name.length > 200 ||
      typeof operator !== 'string' || !operator.trim() || operator.length > 200 ||
      basePrice === null ||
      !category
    ) {
      skipped += 1;
      continue;
    }

    const existing = existingProducts.get(vendorCode);
    if (existing && existing.vendor !== 'Digiflazz') {
      skipped += 1;
      continue;
    }
    const normalizedOperator = operator.trim();
    const pricing = pricingSettings.get(
      `${category}:${normalizedOperator.toLocaleLowerCase('id-ID')}`,
    );
    const sellPrices = calculateDigiflazzSellPrices(
      basePrice,
      existing,
      pricing,
    );
    // A manual variant set by an admin must survive every future sync.
    const resolvedVariant = existing?.variantSource === 'manual'
      ? { variant: existing.variant, source: 'type' as const }
      : resolveVariant({
        type: typeof source.type === 'string' ? source.type : null,
        productName: name,
        category,
      });
    const vendorAvailable = !sourceLooksDown(source);
    if (vendorAvailable) availableVendorCodes.push(vendorCode);
    const productStatus = vendorAvailable ? existing?.status ?? 'inactive' : 'inactive';
    if (!vendorAvailable && existing?.status === 'active') {
      outageAlerts.push({
        name: name.trim(),
        vendorCode,
        reason: 'Ditutup penyedia (price list Digiflazz)',
      });
    }
    const description = typeof source.desc === 'string' ? source.desc.slice(0, 1000) : '';

    synced.set(vendorCode, {
      id: existing?.id ?? randomUUID(),
      vendorCode,
      name: name.trim(),
      category,
      customCategoryId: existing?.customCategoryId ?? null,
      productKind: 'regular',
      operator: normalizedOperator,
      variant: resolvedVariant.variant,
      variantSource: existing?.variantSource === 'manual' ? 'manual' : 'sync',
      description,
      basePrice,
      pricingSource: existing?.pricingSource ?? 'sync',
      ...sellPrices,
      compareAtPrice: existing?.compareAtPrice ?? null,
      status: productStatus,
      vendor: 'Digiflazz',
    });
  }

  const rows = [...synced.values()];
  await db.transaction(async (tx) => {
    for (let index = 0; index < rows.length; index += 50) {
      const batch = rows.slice(index, index + 50);
      await tx
        .insert(productTable)
        .values(batch)
        .onConflictDoUpdate({
          target: [productTable.vendor, productTable.vendorCode],
          // Storefront groups and promo labels are admin-managed, not vendor data.
          set: {
            name: sql`excluded."name"`,
            category: sql`excluded."category"`,
            productKind: sql`excluded."productKind"`,
            operator: sql`excluded."operator"`,
            description: sql`excluded."description"`,
            basePrice: sql`excluded."basePrice"`,
            sellPriceUser: sql`excluded."sellPriceUser"`,
            sellPriceAgent: sql`excluded."sellPriceAgent"`,
            status: sql`excluded."status"`,
            updatedAt: sql`excluded."updatedAt"`,
          },
          setWhere: or(
            productDetailsChanged,
            ne(productTable.category, sql`excluded."category"`),
            ne(productTable.description, sql`excluded."description"`),
            ne(productTable.basePrice, sql`excluded."basePrice"`),
            ne(productTable.sellPriceUser, sql`excluded."sellPriceUser"`),
            ne(productTable.sellPriceAgent, sql`excluded."sellPriceAgent"`),
            ne(productTable.status, sql`excluded."status"`),
          ),
        });
    }
  });

  // Revival only considers availability from the vendor, never the app's disabled status.
  await reviveProductsAvailableAtVendor('Digiflazz', availableVendorCodes);
  // Only a product that was live and is now reported down counts as an outage.
  // A brand-new row also lands inactive, and marking that as a system disable
  // would make the next sync publish it without an admin.
  const disabledCount = await disableProductsByVendorCodes(
    'Digiflazz',
    rows
      .filter((row) => row.status === 'inactive' && existingProducts.get(row.vendorCode)?.status === 'active')
      .map((row) => row.vendorCode),
    'Ditutup penyedia (price list Digiflazz)',
  );
  if (disabledCount && outageAlerts.length) {
    try {
      const sent = await sendTelegramMessage(buildProductOutageMessage('Digiflazz', outageAlerts));
      if (!sent) console.warn('[DIGIFLAZZ_OUTAGE_TELEGRAM_SKIPPED] Telegram bot token or chat ID is not configured');
    } catch (error) {
      console.error('[DIGIFLAZZ_OUTAGE_TELEGRAM_FAILED]', error instanceof Error ? error.message : 'Unknown Telegram delivery error');
    }
  }

  // A product the vendor deleted never comes back in the price list, so upsert-only
  // sync would keep selling it forever. An empty response prunes nothing.
  // Postpaid rows live in the same table but in another price list, so they stay.
  await removeProductsMissingAtVendor('Digiflazz', seenVendorCodes, {
    excludeCategories: ['tagihan'],
  });

  const created = rows.filter((product) => !existingProducts.has(product.vendorCode)).length;
  return {
    total: remoteProducts.total,
    synced: rows.length,
    created,
    updated: rows.length - created,
    skipped,
  };
}

// Postpaid products live in a separate price list (`cmd: "pasca"`). They are
// written inactive like every synced row, so an admin decides when they go live.
export async function syncDigiflazzPostpaidProducts(): Promise<DigiflazzAutoSyncResult> {
  const config = await getDigiflazzConfig();
  if (!config.username || !config.apiKey) {
    throw new Error('DIGIFLAZZ_CREDENTIALS_NOT_CONFIGURED');
  }

  const remote = await fetchDigiflazzPriceList(
    {
      username: config.username,
      apiKey: config.apiKey,
      mode: config.mode === 'production' ? 'production' : 'sandbox',
    },
    'pasca',
  );
  const db = getDatabase();
  const existingProducts = new Map(
    (await db.select().from(productTable).where(eq(productTable.vendor, 'Digiflazz')))
      .map((product) => [product.vendorCode, product]),
  );

  const rows: (typeof productTable.$inferInsert)[] = [];
  const availableVendorCodes: string[] = [];
  let skipped = 0;

  for (const rawProduct of remote.products) {
    const row = readPostpaidProductRow(rawProduct);
    if (!row) {
      skipped += 1;
      continue;
    }
    const existing = existingProducts.get(row.vendorCode);
    // A postpaid row listed by the vendor is available again; the revival below
    // uses this list exactly like the prepaid path does.
    if (row.price > 0) availableVendorCodes.push(row.vendorCode);
    rows.push({
      id: existing?.id ?? randomUUID(),
      vendorCode: row.vendorCode,
      name: row.name.slice(0, 200),
      // Postpaid rows always belong to the bill category regardless of what the
      // provider calls the group.
      category: 'tagihan',
      customCategoryId: existing?.customCategoryId ?? null,
      productKind: 'postpaid',
      operator: row.operator.slice(0, 200),
      variant: existing?.variant ?? null,
      variantSource: existing?.variantSource ?? 'sync',
      description: existing?.description ?? '',
      // Postpaid price lists carry the admin fee, not a sale price; the real
      // amount only exists after an inquiry, so the columns stay at the fee.
      basePrice: existing?.basePrice ?? row.price,
      sellPriceUser: existing?.sellPriceUser ?? row.price,
      sellPriceAgent: existing?.sellPriceAgent ?? row.price,
      compareAtPrice: existing?.compareAtPrice ?? null,
      status: existing?.status ?? 'inactive',
      vendor: 'Digiflazz',
      vendorLabel: existing?.vendorLabel ?? null,
    });
  }

  await db.transaction(async (tx) => {
    for (let index = 0; index < rows.length; index += 50) {
      const batch = rows.slice(index, index + 50);
      await tx
        .insert(productTable)
        .values(batch)
        .onConflictDoUpdate({
          target: [productTable.vendor, productTable.vendorCode],
          // Preserve per-product storefront groups and promo labels on resync.
          set: {
            name: sql`excluded."name"`,
            productKind: sql`excluded."productKind"`,
            operator: sql`excluded."operator"`,
            updatedAt: sql`excluded."updatedAt"`,
          },
          setWhere: productDetailsChanged,
        });
    }
  });

  // Postpaid rows live in their own price list, so the prepaid sync never
  // revives them. Without this call a postpaid product the system disabled
  // (outage, or a failed bill) would stay off forever.
  await reviveProductsAvailableAtVendor('Digiflazz', availableVendorCodes);

  const created = rows.filter((row) => !existingProducts.has(row.vendorCode)).length;
  return {
    total: remote.total,
    synced: rows.length,
    created,
    updated: rows.length - created,
    skipped,
  };
}

async function runWithSyncLock<T>(
  task: () => Promise<T>,
): Promise<{ result: T } | { skipped: 'SYNC_ALREADY_RUNNING' }> {
  if (localSyncRunning) return { skipped: 'SYNC_ALREADY_RUNNING' };
  localSyncRunning = true;
  let lease: Awaited<ReturnType<typeof acquireRedisLease>> = null;
  try {
    lease = await acquireRedisLease(syncLockKey, syncLockTtlMs);
    if (lease && !lease.acquired) return { skipped: 'SYNC_ALREADY_RUNNING' };
    return { result: await task() };
  } finally {
    localSyncRunning = false;
    await lease?.release?.();
  }
}

export async function runDigiflazzPostpaidProductSync() {
  return runWithSyncLock(async () => {
    const result = await syncDigiflazzPostpaidProducts();
    await invalidateCatalog();
    return result;
  });
}

export async function runDigiflazzProductSync(
  source: 'manual' | 'scheduled',
  now = new Date(),
): Promise<
  | { result: DigiflazzAutoSyncResult }
  | { skipped: 'SYNC_ALREADY_RUNNING' | 'SYNC_NOT_DUE' | 'SYNC_OUTSIDE_WINDOW' }
> {
  const locked = await runWithSyncLock(async () => {
    const schedule = await getDigiflazzAutoSyncConfig();
    // Scheduled syncs pause overnight. The check runs before the state write
    // below so a skip is not recorded as a run or as a failure; a manual sync
    // from the dashboard is deliberately unaffected.
    if (source === 'scheduled' && !isSyncAllowed(now, getOperationalHours())) {
      return { skipped: 'SYNC_OUTSIDE_WINDOW' as const };
    }
    if (source === 'scheduled' && schedule.enabled && schedule.postpaid.nextRunAt) {
      if (now.getTime() < Date.parse(schedule.postpaid.nextRunAt)) {
        return { skipped: 'SYNC_NOT_DUE' as const };
      }
      try {
        const result = await syncDigiflazzPostpaidProducts();
        await saveDigiflazzPostpaidSyncState({
          nextRunAt: null,
          lastRunAt: new Date().toISOString(),
          lastStatus: 'success',
          lastResult: result,
        });
        await invalidateCatalog();
        return { result };
      } catch (error) {
        await saveDigiflazzPostpaidSyncState({
          nextRunAt: null,
          lastRunAt: new Date().toISOString(),
          lastStatus: 'failed',
          lastError: error instanceof Error ? error.message.slice(0, 1000) : 'Unknown Digiflazz postpaid sync error',
        });
        throw error;
      }
    }
    if (
      source === 'scheduled' &&
      !isDigiflazzProductSyncDue(schedule.enabled, schedule.nextRunAt, now)
    ) {
      return { skipped: 'SYNC_NOT_DUE' as const };
    }

    const startTime = now.toISOString();
    await saveDigiflazzAutoSyncState({
      lastRunAt: startTime,
      lastStatus: 'running',
      clearLastError: true,
      clearLastResult: true,
    });

    try {
      const result = await syncDigiflazzProducts();
      const completedAt = new Date();
      const nextRunAt = schedule.enabled
        ? clampToSyncWindow(
            getNextDigiflazzProductSyncAt(
              completedAt,
              schedule.interval,
            ),
            getOperationalHours(),
          ).toISOString()
        : '';
      await saveDigiflazzAutoSyncState({
        lastRunAt: completedAt.toISOString(),
        lastStatus: 'success',
        lastResult: result,
        ...(source === 'scheduled' ? {
          postpaid: {
            ...schedule.postpaid,
            nextRunAt: new Date(completedAt.getTime() + 6 * 60_000).toISOString(),
          },
        } : {}),
        ...(schedule.enabled
          ? { nextRunAt }
          : { clearNextRunAt: true }),
        clearLastError: true,
      });
      await invalidateCatalog();
      return { result };
    } catch (error) {
      const completedAt = new Date();
      const nextRunAt = schedule.enabled
        ? clampToSyncWindow(
            getNextDigiflazzProductSyncAt(
              completedAt,
              schedule.interval,
            ),
            getOperationalHours(),
          ).toISOString()
        : '';
      await saveDigiflazzAutoSyncState({
        lastRunAt: completedAt.toISOString(),
        lastStatus: 'failed',
        lastError: error instanceof Error
          ? error.message.slice(0, 1000)
          : 'Unknown Digiflazz sync error',
        ...(schedule.enabled
          ? { nextRunAt }
          : { clearNextRunAt: true }),
        clearLastResult: true,
      });
      throw error;
    }
  });
  if ('skipped' in locked) return locked;
  return locked.result;
}
