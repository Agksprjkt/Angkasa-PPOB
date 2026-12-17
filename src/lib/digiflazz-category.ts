import type { ProductCategory } from '@/types/ppob';

export function getCategory(value: unknown): ProductCategory | null {
  if (typeof value !== 'string') return null;
  const displayCategory = value.trim();
  const category = displayCategory.toLocaleLowerCase('id-ID').replace(/[^a-z]/g, '');
  if (!category || category.length > 80) return null;
  if (category.includes('pulsa')) return 'pulsa';
  if (category.includes('data') || category.includes('internet')) return 'data';
  if (category.includes('voucher')) return 'voucher';
  if (category.includes('pln') || category.includes('listrik')) return 'pln';
  if (category.includes('tagihan') || category.includes('pascabayar')) return 'tagihan';
  if (category.includes('ewallet') || category.includes('emoney') || category.includes('uangelektronik')) return 'ewallet';
  if (category.includes('game')) return 'game';
  return displayCategory;
}
