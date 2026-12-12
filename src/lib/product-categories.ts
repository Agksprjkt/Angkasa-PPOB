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

export const PRODUCT_CATEGORY_ITEMS: Record<
  ProductCategory,
  { label: string; icon: LucideIcon; iconClass: string; tileClass: string }
> = {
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

export const PRODUCT_CATEGORY_GROUPS: {
  id: string;
  label: string;
  categories: ProductCategory[];
}[] = [
  { id: 'connectivity', label: 'Pulsa & koneksi', categories: ['pulsa', 'data', 'voucher'] },
  { id: 'payments', label: 'Pembayaran', categories: ['ewallet', 'pln', 'tagihan'] },
  { id: 'entertainment', label: 'Hiburan', categories: ['game'] },
];
