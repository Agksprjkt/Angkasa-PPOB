'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Mail, MapPin } from 'lucide-react';
import SocialIcon from '@/components/ui/social-icon';
import StoreLogo from '@/components/StoreLogo';
import type { NormalizedSocialLink } from '@/lib/social-links';

// Published on <html> so the mobile bottom nav can hide itself without either
// component owning the other. IntersectionObserver is used instead of a scroll
// listener: it costs nothing per frame and works at any viewport height.
export const footerVisibilityEvent = 'storefront-footer-visibility';

const linkGroups = [
  {
    title: 'Belanja',
    links: [
      { href: '/produk', label: 'Semua produk' },
      { href: '/promo', label: 'Promo & voucher' },
      { href: '/cek-pesanan', label: 'Cek pesanan' },
      { href: '/kontak', label: 'Hubungi kami' },
    ],
  },
  {
    title: 'Bantuan',
    links: [
      { href: '/bantuan', label: 'Pusat bantuan' },
      { href: '/legal/tentang', label: 'Tentang kami' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/legal/syarat-ketentuan', label: 'Syarat & ketentuan' },
      { href: '/legal/kebijakan-privasi', label: 'Kebijakan privasi' },
    ],
  },
];

export default function StoreFooter({
  storeName,
  tagline,
  socialLinks,
  supportPhone = '',
  contactEmail = '',
  businessAddress = '',
}: {
  storeName: string;
  tagline: string;
  socialLinks: NormalizedSocialLink[];
  supportPhone?: string;
  contactEmail?: string;
  businessAddress?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        window.dispatchEvent(
          new CustomEvent(footerVisibilityEvent, { detail: entry.isIntersecting }),
        );
      },
      { threshold: 0 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.dispatchEvent(new CustomEvent(footerVisibilityEvent, { detail: false }));
    };
  }, []);

  const year = new Date().getFullYear();
  const whatsapp = socialLinks.find((link) => link.type === 'whatsapp') ?? null;
  const contactTarget = whatsapp?.value ?? supportPhone;
  const waDigits = contactTarget.replace(/\D/g, '').replace(/^0/, '62');

  return (
    <footer
      ref={ref}
      className="mt-10 border-t border-blue-400/20 bg-gradient-to-b from-fintech-primary via-fintech-dark to-slate-950 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-10 text-slate-300 sm:pb-10 sm:pt-12"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.5fr)]">
          <div className="min-w-0">
            <Link href="/" className="inline-flex items-center gap-2">
              <StoreLogo
                onDark
                imageClassName="max-h-8 max-w-32 object-contain"
                textClassName="text-base font-semibold text-white"
              />
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-slate-400">
              {tagline || 'Pulsa, paket data, token listrik, dan top up game dalam satu tempat.'}
            </p>

            {socialLinks.length > 0 && (
              <ul className="mt-4 flex flex-wrap items-center gap-2">
                {socialLinks.map((link, index) => (
                  <li key={`${link.type}:${link.value}:${index}`}>
                    <a
                      href={link.href}
                      target={link.type === 'email' ? undefined : '_blank'}
                      rel={link.type === 'email' ? undefined : 'noreferrer noopener'}
                      aria-label={`${link.label} ${storeName}`}
                      title={link.label}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-blue-300/15 bg-blue-950/50 text-blue-100 transition-colors hover:border-blue-300/40 hover:bg-blue-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                    >
                      <SocialIcon type={link.type} className="h-4 w-4" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <address className="not-italic">
            <p className="border-b border-blue-300/15 pb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-blue-200/75">
              Hubungi kami
            </p>
            <div className="mt-3 space-y-3 text-xs">
              {waDigits && (
                <a
                  href={`https://wa.me/${waDigits}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex min-h-9 items-center gap-2 text-slate-300 transition-colors hover:text-white"
                >
                  <SocialIcon type="whatsapp" className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="font-medium">{contactTarget}</span>
                </a>
              )}
              {contactEmail && (
                <a
                  href={`mailto:${contactEmail}`}
                  className="flex min-h-9 items-center gap-2 text-slate-300 transition-colors hover:text-white"
                >
                  <Mail className="h-4 w-4 shrink-0 text-blue-300" aria-hidden="true" />
                  <span className="break-all">{contactEmail}</span>
                </a>
              )}
              {businessAddress && (
                <p className="flex items-start gap-2 leading-relaxed text-slate-400">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" aria-hidden="true" />
                  <span className="whitespace-pre-line">{businessAddress}</span>
                </p>
              )}
              <p className="leading-relaxed text-slate-400">
                Layanan pelanggan<br />
                Setiap hari, 08.00–22.00 WIB
              </p>
            </div>
          </address>

          <nav aria-label="Halaman">
            <p className="border-b border-blue-300/15 pb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-blue-200/75">
              Halaman
            </p>
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 sm:gap-x-4">
              {linkGroups.map((group) => (
                <div key={group.title} className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">{group.title}</p>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {group.links.map((link) => (
                      <li key={`${group.title}:${link.href}:${link.label}`}>
                        <Link
                          href={link.href}
                          className="inline-flex min-h-8 items-center py-1 text-slate-400 transition-colors hover:text-blue-200"
                        >
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </nav>
        </div>

        <div className="mt-8 border-t border-blue-300/15 pt-4 text-center text-[11px] text-slate-400">
          © {year} {storeName}. Seluruh hak dilindungi.
        </div>
      </div>
    </footer>
  );
}
