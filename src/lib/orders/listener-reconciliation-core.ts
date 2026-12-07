// Pure rules for re-querying a QRIS (listener) order at the provider. Kept free
// of database imports so the fallbacks can be tested without a database.
import type { ProductVendor } from '@/types/ppob';

export type ListenerStatusQuery = {
  vendor: ProductVendor;
  buyerSkuCode: string;
  customerNo: string;
};

/**
 * What to ask the provider for an already-paid QRIS order.
 *
 * The order row stores what was actually sent when the order was submitted, so
 * that copy wins; the invoice is the fallback for orders created before the
 * reconciliation snapshot existed.
 */
export function resolveListenerStatusQuery(input: {
  reconciliation?: {
    buyerSkuCode?: string;
    customerNo?: string;
    vendor?: ProductVendor;
  } | null;
  invoiceVendorCode?: string | null;
  destination: string;
  serverZoneId?: string | null;
}): ListenerStatusQuery | null {
  const buyerSkuCode = input.reconciliation?.buyerSkuCode?.trim()
    || input.invoiceVendorCode?.trim()
    || '';
  const customerNo = input.reconciliation?.customerNo?.trim()
    || (input.serverZoneId
      ? `${input.destination}.${input.serverZoneId}`
      : input.destination.trim());
  if (!buyerSkuCode || !customerNo) return null;
  // Orders created before the vendor column existed were Digiflazz orders.
  return { vendor: input.reconciliation?.vendor ?? 'Digiflazz', buyerSkuCode, customerNo };
}

export type ProviderRefundTarget = 'wallet' | 'manual-bank' | 'none';

/**
 * Where the money for a provider-rejected order goes.
 *
 * A wallet order is refunded to the same wallet. A QRIS order was paid at the
 * gateway, so a registered buyer is credited to their balance instead of waiting
 * for a manual transfer; a guest has no wallet to credit and needs an admin.
 */
export function decideProviderRefundTarget(input: {
  paymentMethod: string;
  userId: string | null;
}): ProviderRefundTarget {
  if (input.paymentMethod === 'balance') {
    return input.userId ? 'wallet' : 'none';
  }
  return input.userId ? 'wallet' : 'manual-bank';
}
