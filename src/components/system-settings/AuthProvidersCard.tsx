'use client';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Field, SwitchRow, type SystemSnapshot } from './shared';
import type { SystemConfig } from '@/lib/system-config-core';

export default function AuthProvidersCard({
  draft,
  snapshot,
  onChange,
  onClearTurnstileSecret,
}: {
  draft: SystemConfig;
  snapshot: SystemSnapshot;
  onChange: (next: SystemConfig) => void;
  onClearTurnstileSecret: () => void;
}) {
  const updateGoogle = (patch: Partial<SystemConfig['auth']['google']>) =>
    onChange({
      ...draft,
      auth: { ...draft.auth, google: { ...draft.auth.google, ...patch } },
    });
  const updateTurnstile = (patch: Partial<Pick<SystemConfig['auth'], 'turnstileSiteKey' | 'turnstileSecretKey'>>) =>
    onChange({ ...draft, auth: { ...draft.auth, ...patch } });
  const updateEmail = (patch: Partial<SystemConfig['email']>) =>
    onChange({ ...draft, email: { ...draft.email, ...patch } });
  const callbackUrl = `${draft.auth.baseUrl.replace(/\/+$/, '')}/api/auth/callback/google`;
  const googleConfigured =
    (snapshot.secretsPresent.googleClientSecret ||
      Boolean(draft.auth.google.clientSecret)) &&
    Boolean(draft.auth.google.clientId);
  const resendConfigured =
    (snapshot.secretsPresent.resendApiKey || Boolean(draft.email.resendApiKey)) &&
    Boolean(draft.email.fromAddress);
  const turnstileSiteKeyConfigured = Boolean(draft.auth.turnstileSiteKey.trim());
  const turnstileSourceLocked = snapshot.sources.turnstileSiteKey === 'environment' ||
    snapshot.sources.turnstileSecretKey === 'environment';
  const turnstileSecretConfigured = snapshot.sources.turnstileSecretKey === 'environment'
    ? snapshot.secretsPresent.turnstileSecretKey
    : snapshot.secretsPresent.turnstileSecretKey || Boolean(draft.auth.turnstileSecretKey.trim());
  const turnstileConfigured = turnstileSiteKeyConfigured && turnstileSecretConfigured;
  const turnstileMissingEnvironmentKey = turnstileSourceLocked && !turnstileConfigured;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Login dan pemulihan akun</h3>
          <p className="text-xs text-slate-500">
            Konfigurasi login Google, Turnstile, dan email pemulihan. Secret tersimpan terenkripsi.
          </p>
        </div>
        <Badge variant={googleConfigured ? 'success' : 'secondary'}>
          {googleConfigured ? 'Google terkonfigurasi' : 'Belum terkonfigurasi'}
        </Badge>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h4 className="text-sm font-semibold text-slate-900">Google OAuth</h4>
        <SwitchRow
          title="Aktifkan login Google"
          description="Pengguna dapat masuk atau mendaftar menggunakan akun Google."
          checked={draft.auth.google.enabled}
          onChange={(enabled) => updateGoogle({ enabled })}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Google Client ID"
            hint={snapshot.sources.googleClientId === 'environment'
              ? 'Dikunci oleh GOOGLE_CLIENT_ID.'
              : 'Buat OAuth Client ID tipe Web application di Google Cloud.'}
          >
            <Input
              value={draft.auth.google.clientId}
              disabled={snapshot.sources.googleClientId === 'environment'}
              autoComplete="off"
              onChange={(event) => updateGoogle({ clientId: event.target.value })}
            />
          </Field>
          <Field
            label="Google Client Secret"
            hint={snapshot.sources.googleClientSecret === 'environment'
              ? 'Dikunci oleh GOOGLE_CLIENT_SECRET.'
              : snapshot.secretsPresent.googleClientSecret
                ? 'Secret tersimpan. Kosongkan untuk mempertahankan atau isi untuk mengganti.'
                : 'Secret tidak pernah ditampilkan kembali setelah disimpan.'}
          >
            <Input
              type="password"
              value={draft.auth.google.clientSecret}
              disabled={snapshot.sources.googleClientSecret === 'environment'}
              placeholder={snapshot.secretsPresent.googleClientSecret ? '••••••••' : ''}
              autoComplete="new-password"
              onChange={(event) => updateGoogle({ clientSecret: event.target.value })}
            />
          </Field>
        </div>
        <Field
          label="Authorized redirect URI"
          hint="Tambahkan URL ini dan URL /api/auth/callback/google pada setiap origin frontend tepercaya ke Google Cloud Console."
        >
          <Input readOnly value={callbackUrl} />
        </Field>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Cloudflare Turnstile</h4>
            <p className="text-[11px] text-slate-500">
              Tantangan saat login dan pendaftaran. Secret disimpan terenkripsi; isi kedua key agar perlindungan aktif.
            </p>
          </div>
          <Badge variant={turnstileConfigured ? 'success' : 'secondary'}>
            {turnstileConfigured
              ? 'Aktif'
              : turnstileSourceLocked
                ? 'Environment · periksa konfigurasi'
                : turnstileSiteKeyConfigured || turnstileSecretConfigured
                  ? 'Belum lengkap · tidak aktif'
                  : 'Tidak aktif'}
          </Badge>
        </div>
        {!turnstileConfigured && (
          <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {turnstileMissingEnvironmentKey
              ? 'Environment mengunci salah satu key. Lengkapi kedua key di environment agar Turnstile aktif.'
              : turnstileSiteKeyConfigured || turnstileSecretConfigured
                ? 'Login dan pendaftaran belum dilindungi Turnstile. Lengkapi site key dan secret key.'
                : 'Turnstile belum dikonfigurasi; login dan pendaftaran tidak memakai challenge.'}
          </p>
        )}
        {(snapshot.secretsPresent.turnstileSecretKey || turnstileSiteKeyConfigured) && !turnstileSourceLocked && (
          <button
            type="button"
            onClick={onClearTurnstileSecret}
            className="text-xs font-medium text-rose-700 underline underline-offset-2 hover:text-rose-800"
          >
            Hapus konfigurasi Turnstile
          </button>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Turnstile Site Key"
            hint={snapshot.sources.turnstileSiteKey === 'environment'
              ? 'Dikunci oleh NEXT_PUBLIC_TURNSTILE_SITE_KEY.'
              : 'Site key bersifat publik dan dikirim ke browser.'}
          >
            <Input
              value={draft.auth.turnstileSiteKey}
              disabled={snapshot.sources.turnstileSiteKey === 'environment'}
              autoComplete="off"
              maxLength={256}
              onChange={(event) => updateTurnstile({ turnstileSiteKey: event.target.value })}
            />
          </Field>
          <Field
            label="Turnstile Secret Key"
            hint={snapshot.sources.turnstileSecretKey === 'environment'
              ? 'Dikunci oleh TURNSTILE_SECRET_KEY.'
              : snapshot.secretsPresent.turnstileSecretKey
                ? 'Secret tersimpan terenkripsi. Isi hanya untuk mengganti.'
                : 'Secret tidak pernah dikirim kembali ke browser.'}
          >
            <Input
              type="password"
              value={draft.auth.turnstileSecretKey}
              disabled={snapshot.sources.turnstileSecretKey === 'environment'}
              placeholder={snapshot.secretsPresent.turnstileSecretKey ? '••••••••' : ''}
              autoComplete="new-password"
              maxLength={256}
              onChange={(event) => updateTurnstile({ turnstileSecretKey: event.target.value })}
            />
          </Field>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Email pemulihan (Resend)</h4>
            <p className="text-[11px] text-slate-500">
              Dibutuhkan agar reset kata sandi dan verifikasi email dapat dikirim.
            </p>
          </div>
          <Badge variant={resendConfigured ? 'success' : 'secondary'}>
            {resendConfigured ? 'Resend terkonfigurasi' : 'Belum terkonfigurasi'}
          </Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Resend API key"
            hint={snapshot.sources.resendApiKey === 'environment'
              ? 'Dikunci oleh RESEND_API_KEY.'
              : snapshot.secretsPresent.resendApiKey
                ? 'Key tersimpan. Kosongkan untuk mempertahankan atau isi untuk mengganti.'
                : 'Buat API key di dashboard Resend.'}
          >
            <Input
              type="password"
              value={draft.email.resendApiKey}
              disabled={snapshot.sources.resendApiKey === 'environment'}
              placeholder={snapshot.secretsPresent.resendApiKey ? '••••••••' : ''}
              autoComplete="new-password"
              onChange={(event) => updateEmail({ resendApiKey: event.target.value })}
            />
          </Field>
          <Field
            label="Alamat pengirim"
            hint={snapshot.sources.resendFromAddress === 'environment'
              ? 'Dikunci oleh RESEND_FROM_EMAIL.'
              : 'Gunakan alamat dari domain yang sudah diverifikasi di Resend.'}
          >
            <Input
              type="text"
              value={draft.email.fromAddress}
              disabled={snapshot.sources.resendFromAddress === 'environment'}
              placeholder="Angkasa PPOB <akun@domain-anda.id>"
              autoComplete="off"
              onChange={(event) => updateEmail({ fromAddress: event.target.value })}
            />
          </Field>
        </div>
      </div>
    </div>
  );
}
