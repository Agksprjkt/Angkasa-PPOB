'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/crystal-loader';
import { usePPOB } from '@/context/PPOBContext';
import BackupCard from './system-settings/BackupCard';
import DatabaseCard from './system-settings/DatabaseCard';
import RedisCard from './system-settings/RedisCard';
import StorageCard from './system-settings/StorageCard';
import StorefrontCard from './system-settings/StorefrontCard';
import OperationalHoursCard from './system-settings/OperationalHoursCard';
import SecurityCard from './system-settings/SecurityCard';
import AuthProvidersCard from './system-settings/AuthProvidersCard';
import WebPushCard from './system-settings/WebPushCard';
import { errorText, SettingsSection, type SystemSnapshot } from './system-settings/shared';
import type { SystemConfig } from '@/lib/system-config-core';

export default function SystemSettingsPanel() {
  const { addToast, updateToast } = usePPOB();
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [draft, setDraft] = useState<SystemConfig | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [clearSecrets, setClearSecrets] = useState<string[]>([]);

  const applySnapshot = (next: SystemSnapshot) => {
    setSnapshot(next);
    setDraft(next.config);
  };

  const refresh = async () => {
    const response = await fetch('/api/admin/system-settings');
    if (!response.ok) throw new Error('SYSTEM_SETTINGS_UNAVAILABLE');
    applySnapshot((await response.json()) as SystemSnapshot);
  };

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/system-settings')
      .then(async (response) => {
        if (!response.ok) throw new Error('SYSTEM_SETTINGS_UNAVAILABLE');
        return (await response.json()) as SystemSnapshot;
      })
      .then((body) => {
        if (active) applySnapshot(body);
      })
      .catch(() => {
        if (active) addToast('Gagal memuat konfigurasi sistem', 'Muat ulang halaman lalu coba lagi.', 'error');
      });
    return () => { active = false; };
  }, [addToast]);

  if (!draft || !snapshot) {
    return <LoadingState message="Memuat konfigurasi sistem…" />;
  }

  const save = async (section: string, select: (config: SystemConfig) => Partial<SystemConfig>, clear: string[] = []) => {
    setSaving(section);
    const toastId = addToast(`Menyimpan ${section}`, 'Perubahan sedang diterapkan.', 'info', 0);
    try {
      const config = { ...draft, ...select(draft) };
      const response = await fetch('/api/admin/system-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, clearSecrets: clear }),
      });
      const body = (await response.json()) as SystemSnapshot & { error?: string };
      if (!response.ok) {
        updateToast(toastId, 'Gagal menyimpan pengaturan', errorText(body.error ?? 'SYSTEM_SETTINGS_COULD_NOT_BE_SAVED'), 'error');
        return;
      }
      setSnapshot(body);
      setDraft((current) => current ? { ...body.config, ...select(current) } : body.config);
      setClearSecrets((current) => current.filter((field) => !clear.includes(field)));
      updateToast(toastId, 'Pengaturan tersimpan', body.restartRequired ? 'Perubahan database berlaku setelah layanan di-restart.' : `${section} berhasil disimpan.`, 'success');
    } catch {
      updateToast(toastId, 'Gagal menyimpan pengaturan', 'Terjadi kesalahan saat menyimpan.', 'error');
    } finally {
      setSaving(null);
    }
  };

  const testStorage = async () => {
    setTesting(true);
    try {
      const response = await fetch('/api/admin/system-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: draft, action: 'test-storage' }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string };
      if (body.ok) addToast('Penyimpanan berhasil diuji', 'Objek uji ditulis lalu dihapus.', 'success');
      else addToast('Uji penyimpanan gagal', errorText(body.error ?? 'STORAGE_TEST_FAILED'), 'error');
    } catch {
      addToast('Uji penyimpanan gagal', 'Koneksi penyimpanan gagal diperiksa.', 'error');
    } finally {
      setTesting(false);
    }
  };

  const change = (next: SystemConfig) => {
    setDraft(next);
    if (next.auth.turnstileSecretKey) {
      setClearSecrets((current) => current.filter((field) => field !== 'auth.turnstileSecretKey'));
    }
  };

  return (
    <div className="space-y-5">
      {snapshot.restartRequired ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Perubahan belum aktif. Database berjalan: <strong>{snapshot.running.provider}</strong>.
          Restart layanan agar mode baru dipakai. Data tidak dipindahkan otomatis.
        </div>
      ) : null}

      <SettingsSection title="Database" description="Mode database dan konfigurasi koneksi.">
        <DatabaseCard draft={draft} snapshot={snapshot} onChange={change} onNotice={(message) => addToast('Database diperbarui', message, 'success')} onError={(message) => addToast('Operasi database gagal', message, 'error')} onRefresh={refresh} />
        <div className="mt-4 flex justify-end"><Button disabled={saving !== null} onClick={() => void save('database', (config) => ({ database: config.database }))}>{saving === 'database' ? 'Menyimpan…' : 'Simpan Database'}</Button></div>
      </SettingsSection>

      <SettingsSection title="Redis" description="Rate limit dan koordinasi worker.">
        <RedisCard draft={draft} snapshot={snapshot} onChange={change} />
        <div className="mt-4 flex justify-end"><Button disabled={saving !== null} onClick={() => void save('Redis', (config) => ({ redis: config.redis }))}>{saving === 'Redis' ? 'Menyimpan…' : 'Simpan Redis'}</Button></div>
      </SettingsSection>

      <SettingsSection title="Penyimpanan" description="Filesystem lokal atau storage S3-compatible.">
        <StorageCard draft={draft} snapshot={snapshot} onChange={change} onTest={() => void testStorage()} testing={testing} />
        <div className="mt-4 flex justify-end"><Button disabled={saving !== null} onClick={() => void save('Penyimpanan', (config) => ({ storage: config.storage }))}>{saving === 'Penyimpanan' ? 'Menyimpan…' : 'Simpan Penyimpanan'}</Button></div>
      </SettingsSection>

      <SettingsSection title="Storefront" description="Aktifkan atau nonaktifkan storefront build-in.">
        <StorefrontCard draft={draft} snapshot={snapshot} onChange={change} />
        <div className="mt-4 flex justify-end"><Button disabled={saving !== null} onClick={() => void save('Storefront', (config) => ({ storefront: config.storefront }))}>{saving === 'Storefront' ? 'Menyimpan…' : 'Simpan Storefront'}</Button></div>
      </SettingsSection>

      <SettingsSection title="Jam Operasional H2H" description="Jendela sinkronisasi dan CUT OFF pesanan.">
        <OperationalHoursCard draft={draft} snapshot={snapshot} onChange={change} />
        <div className="mt-4 flex justify-end"><Button disabled={saving !== null} onClick={() => void save('Jam operasional', (config) => ({ operations: config.operations }))}>{saving === 'Jam operasional' ? 'Menyimpan…' : 'Simpan Jam Operasional'}</Button></div>
      </SettingsSection>

      <SettingsSection title="Login dan pemulihan akun" description="Google OAuth, Turnstile, dan email pemulihan.">
        <AuthProvidersCard draft={draft} snapshot={snapshot} onChange={change} onClearTurnstileSecret={() => {
          setDraft((current) => current ? { ...current, auth: { ...current.auth, turnstileSecretKey: '', turnstileSiteKey: '' } } : current);
          setClearSecrets((current) => current.includes('auth.turnstileSecretKey') ? current : [...current, 'auth.turnstileSecretKey']);
        }} />
        <div className="mt-4 flex justify-end"><Button disabled={saving !== null} onClick={() => void save('Login dan pemulihan', (config) => ({ auth: config.auth, email: config.email }), clearSecrets)}>{saving === 'Login dan pemulihan' ? 'Menyimpan…' : 'Simpan Login dan Pemulihan'}</Button></div>
      </SettingsSection>

      <SettingsSection title="Web Push" description="VAPID keys untuk notifikasi status transaksi user.">
        <WebPushCard />
      </SettingsSection>

      <SettingsSection title="Backup & restore database" description="Unduh cadangan atau pulihkan data.">
        <BackupCard addToast={addToast} />
      </SettingsSection>

      <SettingsSection title="Secret autentikasi" description="Generate BETTER_AUTH_SECRET untuk disimpan di environment.">
        <SecurityCard addToast={addToast} />
      </SettingsSection>
    </div>
  );
}
