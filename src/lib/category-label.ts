export function categoryLabel(category: string) {
  const labels: Record<string, string> = {
    pulsa: 'Pulsa',
    data: 'Paket Data',
    voucher: 'Voucher',
    ewallet: 'E-Wallet',
    game: 'Game',
    pln: 'Token Listrik',
    tagihan: 'Tagihan',
    Pascabayar: 'Pascabayar',
  };
  return labels[category] ?? category.replace(/[_-]+/g, ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase('id-ID'));
}
