import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Semua layanan',
  description: 'Pilih kategori untuk melihat provider dan produk PPOB yang tersedia.',
  alternates: { canonical: '/produk' },
};

export default function ProdukLayout({ children }: { children: React.ReactNode }) {
  return children;
}
