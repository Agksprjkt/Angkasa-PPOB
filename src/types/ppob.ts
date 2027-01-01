export type UserRole = 'user' | 'agent' | 'admin';
export type ProductKind = 'regular' | 'postpaid';

export type ProductVendor = 'Digiflazz' | 'Manual';

// Postpaid vendors quote a bill first; the order then pays that quote.
export interface BillInquiry {
  id: string;
  productId: string;
  vendor: ProductVendor;
  destination: string;
  customerName: string;
  billAmount: number;
  adminFee: number;
  totalAmount: number;
  lines: { label: string; value: string }[];
  periods: string[];
  dueDate: string | null;
  status: 'open' | 'used' | 'expired' | 'failed';
  expiresAt: string;
}

// Vendor categories are open-ended; storefront categories may be admin-defined.
export type ProductCategory = string;

export interface Product {
  id: string;
  vendorCode: string;
  name: string;
  category: ProductCategory;
  customCategoryId?: string | null;
  customCategorySlug?: string | null;
  customCategoryName?: string | null;
  productKind?: ProductKind;
  operator: string; // e.g. 'Telkomsel', 'Indosat', 'XL', 'Tri', 'Smartfren', 'PLN', 'PDAM', 'BPJS', 'DANA', 'GoPay', 'OVO', 'ShopeePay', 'Mobile Legends', 'Free Fire', 'PUBG Mobile'
  // Digiflazz splits one brand into series ("type" in their price list), e.g.
  // XL -> FlexMax / Xtra Combo Flex / Combo Lite.
  variant?: string | null;
  variantSource?: 'sync' | 'manual';
  description: string;
  basePrice: number; // Modal vendor Digiflazz
  sellPriceUser: number; // Harga jual umum
  sellPriceAgent: number; // Harga jual khusus agen
  pricingSource?: 'sync' | 'manual';
  compareAtPrice?: number | null;
  flashSaleOfferId?: string | null;
  flashSalePrice?: number | null;
  flashSaleCompareAtPrice?: number | null;
  flashSaleDiscountPercent?: number | null;
  flashSaleEndsAt?: string | null;
  flashSaleRemaining?: number | null;
  providerIconUrl?: string | null;
  providerCoverUrl?: string | null;
  providerDescription?: string;
  // Operator name this product's provider is shown as, when an admin merged two
  // vendors into one storefront card. Empty = use `operator`.
  providerAlias?: string | null;
  // Optional per-product storefront group, which takes precedence over the
  // provider alias without changing the source operator used for fulfillment.
  storefrontGroup?: string | null;
  // Optional short label displayed above this product's storefront card.
  promoBadge?: string | null;
  status: 'active' | 'inactive';
  // Set when the outage switch or an admin turned the product off. 'system' means
  // the vendor sync may turn it back on by itself.
  disabledBy?: 'system' | 'admin' | null;
  disabledReason?: string | null;
  vendor: ProductVendor;
  // Storefront source marker, e.g. "Server 1". Empty = show the vendor name.
  vendorLabel?: string | null;
}

export type CatalogProduct = Omit<Product, 'sellPriceAgent'> & {
  sellPriceAgent?: number;
};

export interface PromotionalBanner {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  targetPath: string;
  buttonLabel: string;
  placement: 'slider' | 'marquee' | 'popup';
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  enabled: boolean;
}

export type VoucherDiscountType = 'percent' | 'fixed';

export interface Voucher {
  id: string;
  code: string;
  description: string;
  discountType: VoucherDiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minOrder: number;
  productIds?: string[];
  quotaLimit: number | null;
  quantityUsed: number;
  perUserLimit: number | null;
  startsAt: string | null;
  endsAt: string | null;
  enabled: boolean;
}

export interface FlashSaleOffer {
  id: string;
  productId: string;
  title: string;
  salePrice: number;
  compareAtPrice: number | null;
  discountPercent: number;
  startsAt: string;
    endsAt: string | null;
  quotaLimit: number | null;
  quantitySold: number;
  quantityReserved: number;
  quantityRemaining: number | null;
  status: 'draft' | 'active' | 'paused';
  product: CatalogProduct;
}

export interface UserAccount {
  id: string;
  publicId?: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string | null;
  phone: string;
  phoneNumberVerified?: boolean;
  password?: string;
  role: UserRole;
  balance: number;
  commissionBalance: number; // Untuk agen
  createdAt: string;
}

export type TransactionStatus = 'pending' | 'success' | 'failed';

export interface Transaction {
  id: string;
  referenceId: string;
  userId?: string; // Optional if guest / anonymous
  customerPhone?: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  operator: string;
  destination: string; // Nomor HP, ID Meter, atau ID Game + Server
  serverZoneId?: string | null;
  customerName?: string;
  amount: number;
  profit: number;
  status: TransactionStatus;
  paymentMethod: 'balance' | 'midtrans' | 'xendit' | 'doku' | 'listener' | 'manual_bank' | 'static_qris';
  // Set for a QRIS order: the invoice carries the payment, the transaction the fulfilment.
  invoiceId?: string | null;
  needsManualReview?: boolean;
  manualReviewAt?: string | Date | null;
  sn?: string; // SN atau Token / Kode Voucher
  vendorResponse?: {
    code: string;
    message: string;
    rc: string;
    rawTime: string;
    // Provider's own transaction id, shown to the buyer when the provider sends one.
    trxId?: string;
    retryHistory?: {
      referenceId: string;
      attemptedAt: string;
      status: TransactionStatus;
      adminId: string;
      code?: string;
      message?: string;
      rc?: string;
    }[];
    reconciliation?: {
      buyerSkuCode: string;
      customerNo: string;
      mode?: 'sandbox' | 'production';
    };
  };
  createdAt: string;
  updatedAt: string;
}

export interface BalanceMutation {
  id: string;
  userId: string;
  type: 'credit' | 'debit';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reference: string;
  note: string;
  createdAt: string;
}

export type DepositStatus = 'pending' | 'cancelling' | 'approved' | 'rejected';

export type ListenerPaymentMethod = 'qris' | 'account';

export interface ListenerAccount {
  id: string;
  name: string;
  bank: string;
  accountNumber: string;
}

export interface ListenerPaymentOptions {
  available: boolean;
  qrisAvailable: boolean;
  accounts: (Omit<ListenerAccount, 'accountNumber'> & { accountNumberMasked: string })[];
  allowGuestOrders?: boolean;
}

export interface ListenerPaymentDetails {
  listenerMethod?: ListenerPaymentMethod | null;
  listenerEnvironment?: 'sandbox' | 'production' | null;
  listenerAccount?: ListenerAccount | null;
}

export interface ManualDeposit extends ListenerPaymentDetails {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  amount: number;
  payableAmount?: number | null;
  qrCodeUrl?: string | null;
  type: 'bank_transfer' | 'ewallet' | 'static_qris' | 'listener';
  targetBank?: string | null;
  paymentMethodLabel?: string | null;
  proofPath: string | null;
  providerReference?: string | null;
  expiresAt?: string | null;
  status: DepositStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface ManualPaymentMethod {
  id: string;
  type: 'bank_transfer' | 'ewallet' | 'static_qris';
  label: string;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  qrImageUrl: string | null;
  instructions: string;
  enabled: boolean;
}

export interface BankAccount {
  bank: 'BCA' | 'Mandiri' | 'BRI' | 'BSI';
  accountNumber: string;
  accountHolder: string;
  logoText: string;
}

// Payment Gateway Configuration
export type SupportedPG = 'listener' | 'doku' | 'midtrans' | 'xendit';

export interface PaymentGatewaySettings {
  activeGateway: SupportedPG | null;
  staticQris: {
    enabled: boolean;
    qrImageUrl: string;
    merchantName: string;
    nmid: string;
  };
  bankTransfer: {
    enabled: boolean;
    accounts: BankAccount[];
  };
  digiflazz: {
    username: string;
    apiKey: string;
    webhookSecret: string;
    mode: 'sandbox' | 'production';
    balance: number;
  };
}

// Anonymous / Direct Order Invoice
export interface OrderInvoice extends ListenerPaymentDetails {
  id: string;
  invoiceNumber: string;
  customerPhone: string;
  customerEmail?: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  operator: string;
  destination: string;
  serverZoneId?: string;
  productPrice: number;
  adminFee: number;
  totalPay: number;
  paymentMethod: 'balance' | 'midtrans' | 'xendit' | 'doku' | 'listener' | 'manual_bank' | 'static_qris';
  paymentStatus: 'unpaid' | 'paid' | 'expired' | 'review';
  transactionStatus: 'pending' | 'processing' | 'success' | 'failed';
  sn?: string;
  qrCodeUrl?: string;
  vaNumber?: string;
  proofUrl?: string;
  createdAt: string;
  expiresAt: string;
}
