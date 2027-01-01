import { createHash, randomInt, randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { hasVerifiedAccountContact } from '@/lib/account-verification';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import {
  getActivePaymentGateway,
  getDigiflazzConfig,
  getListenerConfig,
  getVendorRuntimeConfig,
  type ListenerConfig,
} from '@/lib/server/integration-settings';
import {
  createListenerPayment,
  ListenerPaymentError,
  listListenerAccounts,
} from '@/lib/server/listener-payment';
import { automaticOrderPolicyError, buildListenerOrderOptions, unavailableListenerOrderOptions } from '@/lib/listener-order-options';
import { normalizePhone } from '@/lib/phone';
import { flashSaleReservations, invoices, products, users } from '@/lib/server/db/schema';
import { createOrderCode } from '@/lib/order-codes';
import { normalizeOrderDestination, validateOrderDestination } from '@/lib/order-input-validation';
import { isOrderableVendor, isVendorEnabled } from '@/lib/vendor-registry';
import { orderCutoffRejection } from '@/lib/server/operational-hours-config';
import {
  createFlashSaleReservation,
  releaseFlashSaleCapacity,
  reserveFlashSaleCapacity,
} from '@/lib/server/flash-sales';
import { clientAddress, consumeRateLimit } from '@/lib/server/rate-limit';
import { QRIS_ORDER_MAX_AMOUNT } from '@/lib/qris-policy';
import { readRedisJson, writeRedisJson } from '@/lib/server/redis';
import { claimVoucherSlot, previewVoucherForOrder } from '@/lib/server/vouchers';

export const runtime = 'nodejs';

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const headers = { 'Cache-Control': 'private, no-store' };

// Guards invoice creation so an anonymous caller cannot burn vendor API quota.
const orderCreateRateLimit = 10;
const orderCreateRateWindowMs = 10 * 60_000;
const uniqueCodeAttempts = 5;
const listenerAccountsCacheTtlSeconds = 60;
const listenerAccountsFailureCacheTtlMs = 10_000;

type ListenerAccounts = Awaited<ReturnType<typeof listListenerAccounts>>;
type ListenerAccountsCacheEntry = {
  key: string;
  accounts: ListenerAccounts;
  expiresAt: number;
};
type ListenerAccountsRequest = {
  key: string;
  promise: Promise<ListenerAccounts> | null;
};

let listenerAccountsCache: ListenerAccountsCacheEntry | null = null;
let listenerAccountsRequest: ListenerAccountsRequest | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

async function getCachedListenerAccounts(config: ListenerConfig): Promise<ListenerAccounts> {
  const cacheKey = `ppob:orders:listener-accounts:${hash(
    `${config.environment}:${config.origin}:${config.apiKey}`,
  )}`;
  const now = Date.now();
  if (listenerAccountsCache?.key === cacheKey && listenerAccountsCache.expiresAt > now) {
    return listenerAccountsCache.accounts;
  }
  if (listenerAccountsRequest?.key === cacheKey && listenerAccountsRequest.promise) {
    return listenerAccountsRequest.promise;
  }

  const requestState: ListenerAccountsRequest = { key: cacheKey, promise: null };
  const pending = (async () => {
    let redisAccounts: ListenerAccounts | null = null;
    try {
      redisAccounts = await readRedisJson<ListenerAccounts>(cacheKey);
    } catch (error) {
      console.error(
        '[LISTENER_ACCOUNT_CACHE_READ_FAILED]',
        error instanceof Error ? error.message : 'Unknown Redis error',
      );
    }
    if (Array.isArray(redisAccounts)) {
      listenerAccountsCache = {
        key: cacheKey,
        accounts: redisAccounts,
        expiresAt: Date.now() + listenerAccountsCacheTtlSeconds * 1_000,
      };
      return redisAccounts;
    }

    try {
      const accounts = await listListenerAccounts(config);
      listenerAccountsCache = {
        key: cacheKey,
        accounts,
        expiresAt: Date.now() + listenerAccountsCacheTtlSeconds * 1_000,
      };
      try {
        await writeRedisJson(cacheKey, accounts, listenerAccountsCacheTtlSeconds);
      } catch (error) {
        console.error(
          '[LISTENER_ACCOUNT_CACHE_WRITE_FAILED]',
          error instanceof Error ? error.message : 'Unknown Redis error',
        );
      }
      return accounts;
    } catch (error) {
      listenerAccountsCache = {
        key: cacheKey,
        accounts: [],
        expiresAt: Date.now() + listenerAccountsFailureCacheTtlMs,
      };
      throw error;
    }
  })().finally(() => {
    if (listenerAccountsRequest === requestState) listenerAccountsRequest = null;
  });
  requestState.promise = pending;
  listenerAccountsRequest = requestState;
  return pending;
}

function presentInvoice(invoice: typeof invoices.$inferSelect) {
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    productName: invoice.productName,
    destination: invoice.serverZoneId
      ? `${invoice.destination} (${invoice.serverZoneId})`
      : invoice.destination,
    totalPay: invoice.totalPay,
    payableAmount: invoice.payableAmount ?? invoice.totalPay,
    paymentStatus: invoice.paymentStatus,
    transactionStatus: invoice.transactionStatus,
    qrString: invoice.qrString,
    listenerMethod: invoice.listenerMethod,
    listenerAccount: invoice.listenerAccount,
    expiresAt: invoice.expiresAt,
    createdAt: invoice.createdAt,
  };
}

async function activeListenerConfig() {
  if (await getActivePaymentGateway() !== 'listener') return null;
  const config = await getListenerConfig();
  return config.enabled && config.origin && config.apiKey ? config : null;
}

async function readInvoice(id: string) {
  return getDatabase().select().from(invoices).where(eq(invoices.id, id)).limit(1)
    .then((rows) => rows[0]);
}

// Creates the LISTENER order for an invoice, moving the unique code forward when
// the provider already uses that amount. Guarded on providerReference so a
// concurrent request cannot create a second payment.
async function attachListenerPayment(
  invoice: typeof invoices.$inferSelect,
  config: ListenerConfig,
  method: 'qris' | 'account',
  accountId?: string,
) {
  const db = getDatabase();
  let current = invoice;
  for (let attempt = 0; attempt < uniqueCodeAttempts; attempt += 1) {
    const reservedAmount = current.payableAmount ?? current.totalPay;
    const uniqueCode = reservedAmount - current.totalPay;
    try {
      const payment = await createListenerPayment(config, {
        invoiceId: current.id,
        amount: current.totalPay,
        uniqueCode,
        method,
        ...(accountId ? { accountId } : {}),
      });
      const [saved] = await db.update(invoices).set({
        providerReference: current.id,
        qrString: payment.qrDataUrl ?? payment.qrisPayload,
        payableAmount: payment.amount,
        listenerAccount: payment.account,
        listenerEnvironment: payment.environment,
        expiresAt: new Date(payment.expiresAt),
        updatedAt: new Date(),
      }).where(and(eq(invoices.id, current.id), isNull(invoices.providerReference))).returning();
      return saved ?? await readInvoice(current.id) ?? current;
    } catch (error) {
      if (!(error instanceof ListenerPaymentError) ||
        error.code !== 'LISTENER_UNIQUE_AMOUNT_CONFLICT' || attempt === uniqueCodeAttempts - 1) throw error;

      let nextCode = randomInt(1, 1_000);
      while (nextCode === uniqueCode) nextCode = randomInt(1, 1_000);
      const [updated] = await db.update(invoices).set({
        payableAmount: current.totalPay + nextCode,
        updatedAt: new Date(),
      }).where(and(
        eq(invoices.id, current.id),
        isNull(invoices.providerReference),
        eq(invoices.payableAmount, reservedAmount),
      )).returning();
      if (!updated) return await readInvoice(current.id) ?? current;
      current = updated;
    }
  }
  return current;
}

export async function GET(request: NextRequest) {
  if (await consumeRateLimit(
    `ppob:rate:listener-options:ip:${clientAddress(request)}`,
    60,
    60_000,
  ) === false) {
    return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers });
  }

  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (automaticOrderPolicyError(session?.user.role)) {
      return NextResponse.json(unavailableListenerOrderOptions, { headers });
    }
    const [gatewayActive, config] = await Promise.all([
      getActivePaymentGateway().then((gateway) => gateway === 'listener').catch(() => false),
      getListenerConfig().catch(() => null),
    ]);
    if (!gatewayActive || !config) {
      return NextResponse.json(unavailableListenerOrderOptions, { headers });
    }
    const usable = config.enabled && config.origin && config.apiKey ? config : null;
    const accounts = usable ? await getCachedListenerAccounts(usable).catch(() => []) : [];
    return NextResponse.json(
      buildListenerOrderOptions({ gatewayActive, config: usable, accounts, role: session?.user.role }),
      { headers },
    );
  } catch (error) {
    console.error(
      '[LISTENER_ORDER_AVAILABILITY_FAILED]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json(unavailableListenerOrderOptions, { headers });
  }
}

export async function POST(request: NextRequest) {
  if (Number(request.headers.get('content-length') ?? 0) > 8_192) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413, headers });
  }

  const rawIdempotencyKey = request.headers.get('Idempotency-Key')?.trim() ?? '';
  if (!uuidPattern.test(rawIdempotencyKey)) {
    return NextResponse.json({ error: 'VALID_IDEMPOTENCY_KEY_REQUIRED' }, { status: 400, headers });
  }

  if (await consumeRateLimit(
    `ppob:rate:order-create:ip:${clientAddress(request)}`,
    orderCreateRateLimit,
    orderCreateRateWindowMs,
  ) === false) {
    return NextResponse.json({ error: 'ORDER_RATE_LIMITED' }, { status: 429, headers });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400, headers });
  }
  if (
    !isRecord(payload) ||
    Object.keys(payload).some((key) =>
      ![
        'productId',
        'destination',
        'paymentMethod',
        'accountId',
        'customerName',
        'serverZoneId',
        'customerPhone',
        'purchaserName',
        'customerEmail',
        'flashSaleOfferId',
        'flashSalePriceExpected',
        'voucherCode',
      ].includes(key),
    )
  ) {
    return NextResponse.json({ error: 'INVALID_ORDER_REQUEST' }, { status: 400, headers });
  }

  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers });
  const policyError = automaticOrderPolicyError(session.user.role);
  if (policyError) return NextResponse.json({ error: policyError }, { status: 403, headers });
  if (session) {
    const [owner] = await getDatabase()
      .select({
        emailVerified: users.emailVerified,
        phoneNumberVerified: users.phoneNumberVerified,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    if (!owner || !hasVerifiedAccountContact(owner)) {
      return NextResponse.json(
        { error: 'ACCOUNT_VERIFICATION_REQUIRED' },
        { status: 403, headers },
      );
    }
  }

  // Same nightly cutoff as the wallet path: reject before the vendor inquiry or
  // the invoice, so a buyer never pays for an order that cannot be placed.
  const cutoff = orderCutoffRejection();
  if (cutoff) {
    return NextResponse.json(cutoff, { status: 409, headers });
  }

  let config: ListenerConfig | null;
  try {
    config = await activeListenerConfig();
  } catch (error) {
    console.error(
      '[LISTENER_ORDER_SETTINGS_UNAVAILABLE]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json({ error: 'PAYMENT_CONFIGURATION_UNAVAILABLE' }, { status: 503, headers });
  }
  if (!config) {
    return NextResponse.json({ error: 'PAYMENT_GATEWAY_NOT_ACTIVE' }, { status: 503, headers });
  }

  const method = payload.paymentMethod;
  if (method !== 'qris' && method !== 'account') {
    return NextResponse.json({ error: 'INVALID_PAYMENT_METHOD' }, { status: 400, headers });
  }
  if (method === 'qris' && !/^\d{4}$/.test(config.qrisId)) {
    return NextResponse.json({ error: 'QRIS_NOT_AVAILABLE' }, { status: 400, headers });
  }
  const accountId = typeof payload.accountId === 'string' ? payload.accountId.trim() : undefined;
  if (accountId !== undefined && (method !== 'account' || !accountId || accountId.length > 128)) {
    return NextResponse.json({ error: 'INVALID_PAYMENT_ACCOUNT' }, { status: 400, headers });
  }

  const productId = typeof payload.productId === 'string' ? payload.productId.trim() : '';
  const flashSaleOfferId = typeof payload.flashSaleOfferId === 'string'
    ? payload.flashSaleOfferId.trim()
    : undefined;
  const flashSalePriceExpected = payload.flashSalePriceExpected;
  const voucherCode = typeof payload.voucherCode === 'string' && payload.voucherCode.trim()
    ? payload.voucherCode.trim().slice(0, 32)
    : undefined;
  const destinationInput = typeof payload.destination === 'string' ? payload.destination.trim() : '';
  const customerName = typeof payload.customerName === 'string'
    ? payload.customerName.trim().slice(0, 100)
    : null;
  const serverZoneId = typeof payload.serverZoneId === 'string'
    ? payload.serverZoneId.trim() || null
    : null;
  const purchaserName = session
    ? session.user.name.trim().slice(0, 100)
    : typeof payload.purchaserName === 'string'
      ? payload.purchaserName.trim().slice(0, 100)
      : '';
  const customerEmail = session
    ? session.user.email.trim().slice(0, 254).toLowerCase()
    : typeof payload.customerEmail === 'string'
      ? payload.customerEmail.trim().slice(0, 254).toLowerCase()
      : '';
  if (!productId || productId.length > 128 || destinationInput.length < 3 || destinationInput.length > 128) {
    return NextResponse.json({ error: 'INVALID_PRODUCT_OR_DESTINATION' }, { status: 400, headers });
  }
  if (
    ('customerName' in payload && typeof payload.customerName !== 'string') ||
    ('serverZoneId' in payload && typeof payload.serverZoneId !== 'string') ||
    ('customerPhone' in payload && typeof payload.customerPhone !== 'string') ||
    ('purchaserName' in payload && typeof payload.purchaserName !== 'string') ||
    ('customerEmail' in payload && typeof payload.customerEmail !== 'string') ||
    ('flashSaleOfferId' in payload && typeof payload.flashSaleOfferId !== 'string') ||
    ('flashSalePriceExpected' in payload && !Number.isSafeInteger(payload.flashSalePriceExpected)) ||
    ('voucherCode' in payload && typeof payload.voucherCode !== 'string')
  ) {
    return NextResponse.json({ error: 'INVALID_ORDER_CONTACT' }, { status: 400, headers });
  }
  if (
    Boolean(flashSaleOfferId) !== (flashSalePriceExpected !== undefined) ||
    (
      flashSalePriceExpected !== undefined &&
      (!Number.isSafeInteger(flashSalePriceExpected) || Number(flashSalePriceExpected) <= 0)
    )
  ) {
    return NextResponse.json({ error: 'INVALID_FLASH_SALE' }, { status: 400, headers });
  }

  if (!session && (purchaserName.length < 2 || purchaserName.length > 100)) {
    return NextResponse.json({ error: 'VALID_CUSTOMER_NAME_REQUIRED' }, { status: 400, headers });
  }
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return NextResponse.json({ error: 'INVALID_CUSTOMER_EMAIL' }, { status: 400, headers });
  }

  const customerPhone = normalizePhone(
    session?.user.phoneNumber || (typeof payload.customerPhone === 'string' ? payload.customerPhone : ''),
  );
  if (!customerPhone) {
    return NextResponse.json({ error: 'VALID_CUSTOMER_PHONE_REQUIRED' }, { status: 400, headers });
  }

  const db = getDatabase();
  // Normalised once the product is known: a phone destination must reach the
  // vendor as `08...` no matter how the buyer typed it.
  const product = await db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.status, 'active')))
    .limit(1)
    .then((rows) => rows[0]);
  const destination = product
    ? normalizeOrderDestination(product.category, destinationInput)
    : destinationInput;
  const idempotencyKey = `listener-order:${session?.user.id ?? 'guest'}:${hash(rawIdempotencyKey)}`;
  const existing = await db
    .select()
    .from(invoices)
    .where(eq(invoices.idempotencyKey, idempotencyKey))
    .limit(1)
    .then((rows) => rows[0]);
  if (existing) {
    const existingReservation = await db
      .select({ offerId: flashSaleReservations.offerId })
      .from(flashSaleReservations)
      .where(eq(flashSaleReservations.invoiceId, existing.id))
      .limit(1)
      .then((rows) => rows[0]);
    const sameOrder =
      existing.userId === (session?.user.id ?? null) &&
      existing.productId === productId &&
      (product
        ? normalizeOrderDestination(product.category, existing.destination) === destination
        : existing.destination === destination) &&
      existing.serverZoneId === serverZoneId &&
      existing.customerPhone === customerPhone &&
      existing.purchaserName === (purchaserName || null) &&
      existing.customerEmail === (customerEmail || null) &&
      existing.listenerMethod === method &&
      existingReservation?.offerId === (flashSaleOfferId ?? undefined);
    if (!sameOrder) {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409, headers });
    }
    if (!existing.providerReference) {
      // A previous attempt reserved the invoice but never got a payment back
      // (provider error). Retry creation instead of leaving it stuck.
      if (existing.paymentStatus === 'unpaid' && existing.expiresAt > new Date()) {
        try {
          const repaired = await attachListenerPayment(existing, config, method, accountId);
          return NextResponse.json({
            invoice: presentInvoice(repaired),
            accessToken: session ? null : rawIdempotencyKey,
          }, { status: 201, headers });
        } catch (error) {
          console.error(
            '[LISTENER_ORDER_PAYMENT_RETRY_FAILED]',
            error instanceof Error ? error.message : 'Unknown AutoMutasi error',
          );
        }
      }
      return NextResponse.json({
        invoice: presentInvoice(existing),
        accessToken: session ? null : rawIdempotencyKey,
        error: 'PAYMENT_INITIALIZING',
      }, { status: 202, headers });
    }
    return NextResponse.json({
      invoice: presentInvoice(existing),
      accessToken: session ? null : rawIdempotencyKey,
    }, { headers });
  }

  if (!product) return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404, headers });
  const destinationError = validateOrderDestination(
    product.category,
    product.operator,
    destination,
    serverZoneId,
  );
  if (destinationError) {
    return NextResponse.json({ error: destinationError }, { status: 400, headers });
  }
  if (!isOrderableVendor(product.vendor)) {
    return NextResponse.json({ error: 'PRODUCT_VENDOR_NOT_CONFIGURED' }, { status: 503, headers });
  }
  // A switched-off vendor must not take new orders. Pending invoices are settled
  // by the reconciler, so disabling a vendor never strands an existing order.
  const switches = await getVendorRuntimeConfig();
  if (!isOrderableVendor(product.vendor) || !isVendorEnabled(product.vendor, {
    digiflazzEnabled: switches.digiflazzEnabled,
  })) {
    return NextResponse.json(
      {
        error: 'VENDOR_DISABLED',
        message: `${product.vendor} sedang dinonaktifkan oleh admin.`,
      },
      { status: 409, headers },
    );
  }

  const regularPrice = session?.user.role === 'agent'
    ? product.sellPriceAgent
    : product.sellPriceUser;
  if (
    !Number.isSafeInteger(regularPrice) ||
    regularPrice <= 0 ||
    !Number.isSafeInteger(product.basePrice) ||
    product.basePrice < 0
  ) {
    return NextResponse.json({ error: 'INVALID_PRODUCT_PRICE' }, { status: 503, headers });
  }

  let vendorConfig: Awaited<ReturnType<typeof getDigiflazzConfig>>;
  try {
    vendorConfig = await getDigiflazzConfig();
  } catch (error) {
    console.error(
      '[LISTENER_ORDER_VENDOR_SETTINGS_UNAVAILABLE]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json({ error: 'PAYMENT_CONFIGURATION_UNAVAILABLE' }, { status: 503, headers });
  }
  if (
    !vendorConfig.username ||
    !vendorConfig.apiKey ||
    (vendorConfig.mode !== 'sandbox' && vendorConfig.mode !== 'production') ||
    (vendorConfig.mode === 'production' && !vendorConfig.enableRealTransactions)
  ) {
    return NextResponse.json({ error: 'DIGIFLAZZ_NOT_READY' }, { status: 503, headers });
  }

  const now = new Date();
  const invoiceId = randomUUID();
  const invoiceNumber = createOrderCode('INV');
  const guestAccessTokenHash = session ? null : hash(rawIdempotencyKey);
  const expiresAt = new Date(now.getTime() + 15 * 60_000);
  let price = regularPrice;
  let createdInvoice: typeof invoices.$inferSelect;
  try {
    const creation = await db.transaction(async (tx) => {
      let saleOfferId: string | null = null;
      if (flashSaleOfferId) {
        const expectedPrice = flashSalePriceExpected;
        if (typeof expectedPrice !== 'number') {
          return { error: 'FLASH_SALE_UNAVAILABLE' as const };
        }
        const reservation = await reserveFlashSaleCapacity(tx, {
          offerId: flashSaleOfferId,
          productId: product.id,
          expectedPrice,
          now,
          role: session?.user.role === 'agent' ? 'agent' : session?.user.role === 'admin' ? 'admin' : 'user',
        });
        if ('error' in reservation) return { error: reservation.error };
        saleOfferId = reservation.offerId;
        price = reservation.salePrice;
      }

      // The voucher discounts the price after any flash sale. Validate before the
      // invoice insert (the redemption row references the invoice) and claim the
      // quota slot once the invoice exists.
      let voucherCodeSnapshot: string | null = null;
      let discountAmount = 0;
      let voucherClaim: { voucherId: string; code: string; discountAmount: number } | null = null;
      if (voucherCode) {
        const voucherResult = await previewVoucherForOrder(tx, {
          code: voucherCode,
          basePrice: price,
          userId: session?.user.id ?? null,
          productId: product.id,
          now,
        });
        if (!voucherResult.ok) {
          if (saleOfferId) await releaseFlashSaleCapacity(tx, saleOfferId, now);
          return { error: voucherResult.error };
        }
        voucherCodeSnapshot = voucherResult.code;
        discountAmount = voucherResult.discountAmount;
        price = voucherResult.finalPrice;
        voucherClaim = {
          voucherId: voucherResult.voucherId,
          code: voucherResult.code,
          discountAmount: voucherResult.discountAmount,
        };
      }

      if (price <= 0) {
        if (saleOfferId) await releaseFlashSaleCapacity(tx, saleOfferId, now);
        return { error: 'INVALID_PRODUCT_PRICE' as const };
      }
      if (method === 'qris' && price > QRIS_ORDER_MAX_AMOUNT) {
        if (saleOfferId) await releaseFlashSaleCapacity(tx, saleOfferId, now);
        return { error: 'QRIS_ORDER_LIMIT_EXCEEDED' as const };
      }

      const [invoice] = await tx
        .insert(invoices)
        .values({
          id: invoiceId,
          invoiceNumber,
          userId: session?.user.id ?? null,
          customerPhone,
          purchaserName: purchaserName || null,
          customerEmail: customerEmail || null,
          productId: product.id,
          vendorCode: product.vendorCode,
          productName: product.name,
          category: product.category,
          operator: product.operator,
          destination,
          serverZoneId,
          customerName,
          productPrice: price,
          basePrice: product.basePrice,
          adminFee: 0,
          totalPay: price,
          // The buyer pays this exact amount, so the unique code is reserved with
          // the invoice and retried upward if the provider already uses it.
          payableAmount: price + randomInt(1, 1_000),
          paymentMethod: 'listener',
          listenerMethod: method,
          listenerEnvironment: config.environment,
          paymentStatus: 'unpaid',
          transactionStatus: 'pending',
          voucherCode: voucherCodeSnapshot,
          discountAmount,
          expiresAt,
          idempotencyKey,
          guestAccessTokenHash,
        })
        .onConflictDoNothing({ target: invoices.idempotencyKey })
        .returning();

      if (!invoice) {
        if (saleOfferId) await releaseFlashSaleCapacity(tx, saleOfferId, now);
        const racedInvoice = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.idempotencyKey, idempotencyKey))
          .limit(1)
          .then((rows) => rows[0]);
        if (!racedInvoice) throw new Error('IDEMPOTENCY_CONFLICT_WITHOUT_INVOICE');
        const reservation = await tx
          .select({ offerId: flashSaleReservations.offerId })
          .from(flashSaleReservations)
          .where(eq(flashSaleReservations.invoiceId, racedInvoice.id))
          .limit(1)
          .then((rows) => rows[0]);
        const sameOrder =
          racedInvoice.userId === (session?.user.id ?? null) &&
          racedInvoice.productId === product.id &&
          racedInvoice.destination === destination &&
          racedInvoice.serverZoneId === serverZoneId &&
          racedInvoice.customerPhone === customerPhone &&
          racedInvoice.purchaserName === (purchaserName || null) &&
          racedInvoice.customerEmail === (customerEmail || null) &&
          racedInvoice.listenerMethod === method &&
          reservation?.offerId === (flashSaleOfferId ?? undefined);
        if (!sameOrder) return { error: 'IDEMPOTENCY_KEY_REUSED' as const };
        return { racedInvoice };
      }

      if (saleOfferId) {
        await createFlashSaleReservation(
          tx,
          saleOfferId,
          { invoiceId: invoice.id },
          expiresAt,
          now,
        );
      }
      if (voucherClaim) {
        const claimed = await claimVoucherSlot(tx, {
          ...voucherClaim,
          userId: session?.user.id ?? null,
          reference: { invoiceId: invoice.id },
          expiresAt,
          now,
        });
        // Validated moments ago inside this transaction, so a lost slot means the
        // row changed underneath us; fail instead of honouring a stale discount.
        if (!claimed) throw new Error('VOUCHER_QUOTA_EXHAUSTED');
      }
      return { invoice };
    });

    if ('error' in creation) {
      const status = creation.error === 'IDEMPOTENCY_KEY_REUSED' ? 409 : 409;
      return NextResponse.json({ error: creation.error }, { status, headers });
    }
    if ('racedInvoice' in creation && creation.racedInvoice) {
      const racedInvoice = creation.racedInvoice;
      return NextResponse.json({
        invoice: presentInvoice(racedInvoice),
        accessToken: session ? null : rawIdempotencyKey,
        error: racedInvoice.providerReference ? undefined : 'PAYMENT_INITIALIZING',
      }, { status: racedInvoice.providerReference ? 200 : 202, headers });
    }
    if ('racedInvoice' in creation) {
      throw new Error('IDEMPOTENCY_CONFLICT_WITHOUT_INVOICE');
    }
    createdInvoice = creation.invoice;
  } catch (error) {
    console.error(
      '[LISTENER_ORDER_CREATE_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json({ error: 'ORDER_COULD_NOT_BE_CREATED' }, { status: 503, headers });
  }

  try {
    const updatedInvoice = await attachListenerPayment(createdInvoice, config, method, accountId);
    if (!updatedInvoice.providerReference) throw new Error('LISTENER_PAYMENT_NOT_CREATED');
    return NextResponse.json({
      invoice: presentInvoice(updatedInvoice),
      accessToken: session ? null : rawIdempotencyKey,
    }, { status: 201, headers });
  } catch (error) {
    const code = error instanceof ListenerPaymentError ? error.code : 'LISTENER_PAYMENT_CREATE_FAILED';
    console.error('[LISTENER_ORDER_PAYMENT_CREATE_FAILED]', code);
    return NextResponse.json({
      invoice: presentInvoice(createdInvoice),
      accessToken: session ? null : rawIdempotencyKey,
      error: code === 'LISTENER_UNIQUE_AMOUNT_CONFLICT' ? 'LISTENER_UNIQUE_AMOUNT_UNAVAILABLE' : 'PAYMENT_INITIALIZING',
      message: 'Status pembuatan pembayaran belum dapat dipastikan. Jangan membuat pembayaran lain sebelum memeriksa status pesanan.',
    }, { status: 202, headers });
  }
}
