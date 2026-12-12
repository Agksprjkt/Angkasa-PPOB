'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

type ProviderCardProps = {
  name: string;
  count: number;
  fromPrice: string;
  imageUrl: string | null;
  icon: ReactNode;
  /** Game covers are 2:3; other categories use a lighter portrait. */
  portrait?: boolean;
  href?: string;
  onClick?: () => void;
  className?: string;
};

// Image and text are separate blocks: no gradient, scrim, or overlay is drawn
// over the cover, so the artwork stays unmodified.
export default function ProviderCard({
  name,
  count,
  fromPrice,
  imageUrl,
  icon,
  portrait = false,
  href,
  onClick,
  className = '',
}: ProviderCardProps) {
  // Plain surface on purpose: `.liquid-product-card` paints a diagonal gradient,
  // and these cards must stay flat.
  const cardClassName = [
    'storefront-interactive group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500',
    className,
  ].filter(Boolean).join(' ');

  const body = (
    <>
      <span
        className={`flex w-full items-center justify-center overflow-hidden bg-slate-100 text-sky-700 ${
          portrait ? 'aspect-square sm:aspect-[2/3]' : 'aspect-square sm:aspect-[4/5]'
        }`}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          icon
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 p-2.5">
        <span className="block break-words text-sm font-bold leading-tight text-slate-900">{name}</span>
        <span className="block text-[11px] text-slate-500">{count} produk</span>
        <span className="mt-0.5 flex min-w-0 items-center justify-between gap-1">
          <span className="min-w-0 break-words text-[11px] font-semibold leading-tight text-blue-700">mulai {fromPrice}</span>
          <ChevronRight
            aria-hidden="true"
            className="hidden h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-sky-600 lg:block"
          />
        </span>
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={cardClassName}>
        {body}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={cardClassName}>
      {body}
    </button>
  );
}
