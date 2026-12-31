import {
  Clock3,
  Droplet,
  FileText,
  Gamepad2,
  LayoutGrid,
  ShieldCheck,
  Smartphone,
  Ticket,
  Tv,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ProductCategory } from '@/types/ppob';

export const PRODUCT_CATEGORY_ORDER: ProductCategory[] = [
  'pulsa',
  'data',
  'voucher',
  'ewallet',
  'game',
  'pln',
  'tagihan',
];

const homeCategoryPriority = [
  ['pulsa'],
  ['data'],
  ['pln', 'tokenpln'],
  ['pdam'],
  ['bpjs'],
  ['tv', 'tvkabel', 'televisi'],
  ['ewallet'],
];

const dynamicCategoryIcons: Record<string, LucideIcon> = {
  aktivasiperdana: Smartphone,
  bpjs: ShieldCheck,
  lainnya: LayoutGrid,
  masaaktif: Clock3,
  paketsmstelpon: Smartphone,
  pdam: Droplet,
  tokenpln: Zap,
  televisi: Tv,
  tv: Tv,
  tvkabel: Tv,
};

export const PRODUCT_CATEGORY_ITEMS: Partial<Record<
  ProductCategory,
  { label: string; icon: LucideIcon; iconClass: string; tileClass: string }
>> = {
  pulsa: {
    label: 'Pulsa',
    icon: Smartphone,
    iconClass: 'text-blue-600',
    tileClass: 'bg-blue-50',
  },
  data: {
    label: 'Paket Data',
    icon: Wifi,
    iconClass: 'text-cyan-600',
    tileClass: 'bg-cyan-50',
  },
  voucher: {
    label: 'Voucher',
    icon: Ticket,
    iconClass: 'text-indigo-600',
    tileClass: 'bg-indigo-50',
  },
  ewallet: {
    label: 'E-Wallet',
    icon: Wallet,
    iconClass: 'text-emerald-600',
    tileClass: 'bg-emerald-50',
  },
  game: {
    label: 'Game',
    icon: Gamepad2,
    iconClass: 'text-rose-600',
    tileClass: 'bg-rose-50',
  },
  pln: {
    label: 'Token Listrik',
    icon: Zap,
    iconClass: 'text-amber-600',
    tileClass: 'bg-amber-50',
  },
  tagihan: {
    label: 'Tagihan',
    icon: FileText,
    iconClass: 'text-orange-600',
    tileClass: 'bg-orange-50',
  },
};

// Next hands the raw URL segment to the route params, so a category with a
// space arrives as "Paket%20SMS%20%26%20Telpon" and never matches the stored
// name. Decode once at the edge of the app, where the param is first read.
export function decodeRouteCategory(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function productCategoryItem(category: ProductCategory) {
  const item = PRODUCT_CATEGORY_ITEMS[category];
  if (item) return item;
  const normalizedCategory = category.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '');
  const icon = dynamicCategoryIcons[normalizedCategory] ?? LayoutGrid;
  return {
    label: categoryLabel(category),
    icon,
    iconClass: 'text-slate-900',
    tileClass: 'bg-lime-100',
  };
}

export function prioritizeHomeCategories(categories: readonly string[]) {
  const rank = (category: string) => {
    const normalized = category.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '');
    const index = homeCategoryPriority.findIndex((aliases) =>
      aliases.some((alias) => normalized === alias || normalized.includes(alias)),
    );
    return index < 0 ? homeCategoryPriority.length : index;
  };
  return [...categories].sort((a, b) => rank(a) - rank(b));
}

export function activeProductCategories(products: readonly {
  status: string;
  category: ProductCategory;
  customCategoryId?: string | null;
  customCategorySlug?: string | null;
}[]) {
  const categories = new Set<string>();
  for (const product of products) {
    if (product.status !== 'active') continue;
    if (!product.customCategoryId && product.category) categories.add(product.category);
    if (product.customCategorySlug) categories.add(product.customCategorySlug);
  }
  return [...categories];
}

export function categoryLabel(category: string) {
  const knownLabel = PRODUCT_CATEGORY_ITEMS[category as keyof typeof PRODUCT_CATEGORY_ITEMS]?.label;
  if (knownLabel) return knownLabel;
  return category.replace(/[_-]+/g, ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase('id-ID'));
}

export const PRODUCT_CATEGORY_GROUPS: {
  id: string;
  label: string;
  categories: ProductCategory[];
}[] = [
  { id: 'connectivity', label: 'Pulsa & koneksi', categories: ['pulsa', 'data', 'voucher'] },
  { id: 'payments', label: 'Pembayaran', categories: ['ewallet', 'pln', 'tagihan'] },
  { id: 'entertainment', label: 'Hiburan', categories: ['game'] },
];
