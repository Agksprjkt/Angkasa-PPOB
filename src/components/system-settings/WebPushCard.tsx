'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorText, Field } from './shared';

const defaultSubject = 'mailto:admin@angkasapay.store';

type WebPushSnapshot = {
  configured: boolean;
  publicKey: string;
  subject: string;
  sources: { publicKey: string; privateKey: string; subject: string };
};

export default function WebPushCard() {
  const [snapshot, setSnapshot] = useState<WebPushSnapshot | null>(null);
  const [publicKey, setPublicKey] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [subject, setSubject] = useState(defaultSubject);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [confirmSaveReplacement, setConfirmSaveReplacement] = useState(false);

  const refresh = async () => {
    const response = await fetch('/api/admin/web-push', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const body = await response.json() as WebPushSnapshot & { error?: string };
    if (!response.ok) throw new Error(body.error ?? 'WEB_PUSH_SETTINGS_UNAVAILABLE');
    setSnapshot(body);
    setPublicKey(body.publicKey);
    setSubject(body.subject || defaultSubject);
    setPrivateKey('');
  };

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/web-push', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json() as WebPushSnapshot & { error?: string };
        if (!response.ok) throw new Error(body.error ?? 'WEB_PUSH_SETTINGS_UNAVAILABLE');
        if (!active) return;
        setSnapshot(body);
        setPublicKey(body.publicKey);
        setSubject(body.subject || defaultSubject);
      })
      .catch((cause) => {
        if (!active) return;
        const code = cause instanceof DOMException && cause.name === 'TimeoutError'
          ? 'WEB_PUSH_SAVE_TIMEOUT'
          : cause instanceof Error && cause.name === 'TypeError'
            ? 'INTERNAL_SERVER_ERROR'
            : cause instanceof Error ? cause.message : 'WEB_PUSH_SETTINGS_UNAVAILABLE';
        setError(errorText(code));
      });
    return () => { active = false; };
  }, []);

  const generate = async () => {
    if (snapshot?.configured && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    setGenerating(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/web-push', {
        signal: AbortSignal.timeout(15000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate' }),
      });
      const body = await response.json() as { publicKey?: string; privateKey?: string; subject?: string; error?: string };
      if (!response.ok || !body.publicKey || !body.privateKey || !body.subject) {
        throw new Error(body.error ?? 'WEB_PUSH_GENERATE_FAILED');
      }
      setPublicKey(body.publicKey);
      setPrivateKey(body.privateKey);
      setSubject(body.subject);
      setConfirmReplace(false);
      setNotice('Kredensial dibuat di formulir. Simpan untuk mengaktifkan; private key hanya ditampilkan sebelum disimpan.');
    } catch (cause) {
      const code = cause instanceof DOMException && cause.name === 'TimeoutError'
        ? 'WEB_PUSH_SAVE_TIMEOUT'
        : cause instanceof Error && cause.name === 'TypeError'
          ? 'INTERNAL_SERVER_ERROR'
          : cause instanceof Error ? cause.message : 'WEB_PUSH_GENERATE_FAILED';
      setError(errorText(code));
    } finally {
      setGenerating(false);
    }
  };

  const canSave = Boolean(snapshot) && !saving && !generating && Boolean(publicKey) && Boolean(privateKey || snapshot?.configured) && Boolean(subject);

  const save = async (forceReplacement = false) => {
    if (snapshot?.configured && privateKey && !forceReplacement) {
      setConfirmSaveReplacement(true);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('Menyimpan konfigurasi Web Push…');
    try {
      const response = await fetch('/api/admin/web-push', {
        signal: AbortSignal.timeout(30000),
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicKey, privateKey: privateKey || undefined, subject }),
      });
      const body = await response.json() as { configured?: boolean; error?: string };
      if (!response.ok || body.configured !== true) throw new Error(body.error ?? 'WEB_PUSH_SETTINGS_SAVE_FAILED');
      setNotice('Web Push tersimpan. Memuat ulang status…');
      try {
        await refresh();
      } catch {
        setError(errorText('WEB_PUSH_SETTINGS_RETRY'));
        return;
      }
      setConfirmSaveReplacement(false);
      setNotice('Web Push tersimpan. Private key dienkripsi dan tidak ditampilkan kembali.');
    } catch (cause) {
      const code = cause instanceof DOMException && cause.name === 'TimeoutError'
        ? 'WEB_PUSH_SAVE_TIMEOUT'
        : cause instanceof Error && cause.name === 'TypeError'
          ? 'INTERNAL_SERVER_ERROR'
          : cause instanceof Error ? cause.message : 'WEB_PUSH_SETTINGS_SAVE_FAILED';
      setNotice('');
      setError(errorText(code));
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/web-push', { method: 'DELETE', signal: AbortSignal.timeout(15000) });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'WEB_PUSH_SETTINGS_CLEAR_FAILED');
      await refresh();
      setNotice('Web Push dinonaktifkan. Subscription browser lama akan tetap tersimpan sampai pengguna mematikannya.');
    } catch (cause) {
      const code = cause instanceof DOMException && cause.name === 'TimeoutError'
        ? 'WEB_PUSH_SAVE_TIMEOUT'
        : cause instanceof Error && cause.name === 'TypeError'
          ? 'INTERNAL_SERVER_ERROR'
          : cause instanceof Error ? cause.message : 'WEB_PUSH_SETTINGS_CLEAR_FAILED';
      setError(errorText(code));
    } finally {
      setSaving(false);
    }
  };

  const environmentLocked = snapshot ? Object.values(snapshot.sources).includes('environment') : false;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Web Push</h3>
          <p className="text-xs text-slate-500">Beri tahu pengguna saat transaksi berhasil atau gagal. Private key dienkripsi saat disimpan.</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${snapshot?.configured ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
          {snapshot?.configured ? 'Terkonfigurasi' : 'Belum aktif'}
        </span>
      </div>
      {environmentLocked && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">VAPID dikunci oleh environment. Kosongkan VAPID_* di server agar pengaturan dashboard berlaku.</p>}
      {snapshot?.configured && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Mengganti VAPID key akan membuat subscription browser lama tidak dapat menerima push dan pengguna perlu mendaftar ulang.</p>}
      {notice && <p role="status" aria-live="polite" className={`text-sm ${saving ? 'text-blue-700' : 'text-emerald-700'}`}>{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="grid gap-3">
        <Field label="VAPID public key">
          <Input value={publicKey} onChange={(event) => setPublicKey(event.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Field label="VAPID private key" hint={snapshot?.configured && !privateKey ? 'Sudah tersimpan; kosong berarti tidak mengubah private key.' : 'Private key hanya terlihat sebelum disimpan.'}>
          <Input type="password" value={privateKey} onChange={(event) => setPrivateKey(event.target.value)} autoComplete="new-password" spellCheck={false} />
        </Field>
        <Field label="Subject (mailto: atau HTTPS URL)">
          <Input value={subject} onChange={(event) => setSubject(event.target.value)} autoComplete="off" />
        </Field>
      </div>
      {confirmSaveReplacement && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Mengganti VAPID key memutus notifikasi pada subscription browser yang ada. Tetap simpan rotasi key ini?
          <div className="mt-2 flex gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirmSaveReplacement(false)}>Batal</Button>
            <Button type="button" disabled={!canSave} onClick={() => void save(true)}>Simpan key baru</Button>
          </div>
        </div>
      )}
      {confirmReplace && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Generate key baru? Subscription user yang ada tidak akan lagi cocok. Generate ulang hanya jika memang ingin merotasi seluruh subscription.
          <div className="mt-2 flex gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmReplace(false)}>Batal</Button>
            <Button type="button" onClick={() => void generate()}>Lanjutkan generate</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={!snapshot || saving || generating || environmentLocked} onClick={() => void generate()}>
          {generating ? 'Membuat…' : 'Generate kredensial'}
        </Button>
        <Button type="button" disabled={!canSave} onClick={() => void save()}>
          {saving ? 'Menyimpan…' : 'Simpan Web Push'}
        </Button>
        {snapshot?.configured && <Button type="button" variant="outline" disabled={saving || Boolean(environmentLocked)} onClick={() => void clear()}>Hapus konfigurasi</Button>}
      </div>
    </div>
  );
}
