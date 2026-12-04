export type ProductOutageAlertItem = {
  name: string;
  vendorCode: string;
  reason: string;
};

export function buildProductOutageMessage(
  vendor: string,
  products: readonly ProductOutageAlertItem[],
) {
  const maxListedProducts = 20;
  const listed = products.slice(0, maxListedProducts);
  const lines = [
    `⚠️ Gangguan produk terdeteksi — ${vendor}`,
    `${products.length} produk baru saja berubah dari aktif menjadi nonaktif:`,
    ...listed.map((product) =>
      `• ${product.name} (${product.vendorCode}) — ${product.reason}`,
    ),
  ];
  if (products.length > listed.length) {
    lines.push(`…dan ${products.length - listed.length} produk lainnya.`);
  }
  lines.push('Segera periksa produk dan pindah seller jika diperlukan.');
  return lines.join('\n');
}
