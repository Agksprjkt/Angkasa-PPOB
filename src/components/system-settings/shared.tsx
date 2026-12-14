'use client';

import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { SystemConfig } from '@/lib/system-config-core';

export type SystemSnapshot = {
  config: SystemConfig;
  secretsPresent: Record<
    | 'googleClientSecret'
    | 'turnstileSecretKey'
    | 'resendApiKey'
    | 'databasePassword'
    | 'neonApiKey'
    | 'redisPassword'
    | 's3AccessKeyId'
    | 's3SecretAccessKey'
    | 'vapidPublicKey'
    | 'vapidPrivateKey'
    | 'vapidSubject',
    boolean
  >;
  sources: Record<
    | 'databaseProvider'
    | 'databaseUrl'
    | 'redisUrl'
    | 'storageDriver'
    | 'googleClientId'
    | 'googleClientSecret'
    | 'turnstileSiteKey'
    | 'turnstileSecretKey'
    | 'resendApiKey'
    | 'resendFromAddress',
    'environment' | 'dashboard'
  >;
  running: { provider: 'sqlite' | 'postgres'; storageDriver: 'local' | 's3' };
  restartRequired: boolean;
  redisConnected?: boolean | null;
};

const errorLabels: Record<string, string> = {
  INVALID_DATABASE_SCHEMA: 'Skema database tidak valid. Gunakan huruf, angka, dan garis bawah.',
  INVALID_DATABASE_URL: 'URL database harus diawali postgres:// atau postgresql://.',
  INVALID_DATABASE_URL_DIRECT: 'URL migrasi harus diawali postgres:// atau postgresql://.',
  INVALID_REDIS_URL: 'URL Redis harus diawali redis:// atau rediss://.',
  INVALID_S3_REQUIRED_FIELDS: 'Endpoint dan bucket S3 wajib diisi.',
  INVALID_S3_ENDPOINT: 'Endpoint S3 tidak valid.',
  INVALID_S3_ENDPOINT_PROTOCOL: 'Endpoint S3 wajib https (http hanya untuk host lokal).',
  INVALID_STORAGE_PATH: 'Path penyimpanan tidak boleh mengandung "..".',
  INVALID_GOOGLE_OAUTH_CREDENTIALS: 'Google OAuth perlu Client ID dan Client Secret.',
  INVALID_TURNSTILE_CONFIG: 'Turnstile Site Key dan Secret Key harus diisi bersama atau dikosongkan bersama.',
  INVALID_VAPID_KEYS: 'VAPID public/private key tidak valid atau tidak berpasangan.',
  INVALID_VAPID_SUBJECT: 'Subject VAPID harus berupa email mailto: atau URL HTTPS.',
  VAPID_ENVIRONMENT_LOCKED: 'VAPID dikunci oleh environment. Kosongkan VAPID_* di .env server agar dashboard dapat mengubahnya.',
  INVALID_RESEND_EMAIL_SETTINGS: 'Resend perlu API key dan alamat pengirim yang valid.',
  STORAGE_S3_NOT_CONFIGURED: 'Lengkapi endpoint, bucket, access key, dan secret key.',
  STORAGE_TEST_FAILED: 'Uji koneksi penyimpanan gagal.',
  NEON_NOT_CONFIGURED: 'Isi API key dan project ID Neon terlebih dahulu.',
  NEON_UNAUTHORIZED: 'API key Neon ditolak.',
  NEON_UNAVAILABLE: 'API Neon tidak dapat dihubungi.',
  BACKUP_FAILED: 'Backup gagal dibuat.',
  INVALID_BACKUP_FILE: 'File backup tidak valid.',
  BACKUP_SCHEMA_MISMATCH: 'File backup berasal dari versi aplikasi yang berbeda.',
  BACKUP_DIALECT_MISMATCH: 'File backup dibuat dari jenis database lain (SQLite vs PostgreSQL).',
  BACKUP_FILE_TOO_LARGE: 'File backup melebihi 64 MB.',
  RESTORE_NOT_CONFIRMED: 'Ketik RESTORE untuk mengonfirmasi.',
  RESTORE_FAILED: 'Restore gagal dan tidak ada perubahan yang disimpan.',
  WEB_PUSH_SETTINGS_UNAVAILABLE: 'Konfigurasi Web Push tidak dapat dibaca dari database. Tidak ada perubahan yang disimpan.',
  WEB_PUSH_SETTINGS_RETRY: 'Penyimpanan mungkin berhasil, tetapi status terbaru gagal dimuat. Muat ulang untuk memverifikasi.',
  WEB_PUSH_SAVE_TIMEOUT: 'Server terlalu lama merespons. Muat ulang untuk memeriksa apakah pengaturan tersimpan.',
  INTERNAL_SERVER_ERROR: 'Server gagal memproses permintaan. Coba lagi atau hubungi administrator.',
  WEB_PUSH_GENERATE_FAILED: 'Kredensial Web Push gagal dibuat. Coba lagi.',
  WEB_PUSH_SETTINGS_SAVE_FAILED: 'Web Push gagal disimpan ke database. Tidak ada kredensial yang diubah; coba lagi atau hubungi administrator.',
  WEB_PUSH_SETTINGS_CLEAR_FAILED: 'Pengaturan Web Push gagal dihapus. Coba lagi.',
  REQUEST_TOO_LARGE: 'Data pengaturan terlalu besar.',
  INVALID_BODY: 'Data pengaturan tidak valid. Muat ulang halaman lalu coba lagi.',
  INVALID_JSON: 'Permintaan tidak dapat dibaca. Muat ulang halaman lalu coba lagi.',
  INVALID_ACTION: 'Aksi generate tidak valid. Coba lagi.',
  FORBIDDEN: 'Sesi admin tidak berlaku. Masuk ulang lalu coba lagi.',
  TOO_MANY_REQUESTS: 'Terlalu banyak permintaan generate. Tunggu sebentar lalu coba lagi.',
};

export const errorText = (code: string) => errorLabels[code] ?? code;

export function SettingsSection({ title, description, children, defaultOpen = false }: { title: string; description?: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0"><span className="block font-semibold text-slate-900">{title}</span>{description && <span className="mt-0.5 block text-xs text-slate-500">{description}</span>}</span>
        <span aria-hidden="true" className="text-slate-500 transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="border-t border-slate-100 p-4">{children}</div>
    </details>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Switch
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      disabled={disabled}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {hint ? <p className="text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function SwitchRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
      <div>
        <p className="text-sm font-medium text-slate-800">{title}</p>
        <p className="text-[11px] text-slate-500">{description}</p>
      </div>
      <Toggle label={title} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

export function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}
