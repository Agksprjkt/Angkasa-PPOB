import Link from 'next/link';
import { ArrowRight, House, LockKeyhole, Orbit } from 'lucide-react';
import StoreLogo from '@/components/StoreLogo';
import styles from './RouteStatus.module.css';

export default function RouteStatus({ code }: { code: 403 | 404 }) {
  const missing = code === 404;
  const Icon = missing ? Orbit : LockKeyhole;
  const title = missing ? 'Halaman tidak ditemukan' : 'Akses terbatas';

  return (
    <main className={styles.page} aria-labelledby="status-title">
      <div className={styles.content}>
        <Link href="/" className={styles.brand} aria-label="Beranda toko" replace>
          <StoreLogo imageClassName="h-9 max-w-48" textClassName="text-xl" />
        </Link>
        <div className={styles.code} aria-hidden="true">
          4<span className={styles.orbit}><Icon strokeWidth={1.65} /></span>{missing ? '4' : '3'}
        </div>
        <h1 id="status-title"><span className="sr-only">{code}: </span>{title}</h1>
        <p>{missing
          ? 'Periksa kembali alamatnya atau cari layanan yang kamu butuhkan di katalog.'
          : 'Akun yang kamu gunakan tidak punya izin untuk membuka halaman ini.'}</p>
        <div className={styles.actions}>
          <Link href="/" className={styles.home} replace><House size={18} aria-hidden="true" />Kembali ke beranda</Link>
          <Link href={missing ? '/produk' : '/dashboard'} className={styles.alternative} replace>
            {missing ? 'Lihat semua layanan' : 'Buka dashboard saya'}<ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </main>
  );
}
