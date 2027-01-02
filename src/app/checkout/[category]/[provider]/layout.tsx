import type { Metadata } from 'next';
import { decodeRouteCategory } from '@/lib/product-categories';
import { requireCategoryLabel } from '@/lib/server/route-category';

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// The page itself is a client component, so the shareable metadata for each
// provider lives here where the route params are available on the server.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; provider: string }>;
}): Promise<Metadata> {
  const { category, provider } = await params;
  const categoryLabel = await requireCategoryLabel(decodeRouteCategory(category));
  const providerName = decode(provider);
  const title = `${categoryLabel} ${providerName}`;
  return {
    title,
    description: `Harga ${categoryLabel.toLocaleLowerCase('id-ID')} ${providerName} terbaru, proses otomatis dan instan.`,
    alternates: { canonical: `/checkout/${category}/${provider}` },
    openGraph: { title, description: `Harga ${categoryLabel} ${providerName} terbaru.` },
  };
}

export default async function CheckoutProviderLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ category: string; provider: string }>;
}) {
  await requireCategoryLabel(decodeRouteCategory((await params).category));
  return children;
}
