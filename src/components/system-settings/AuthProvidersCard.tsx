'use client';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Field, SwitchRow, type SystemSnapshot } from './shared';
import type { SystemConfig } from '@/lib/system-config-core';

export default function AuthProvidersCard({
  draft,
  snapshot,
  onChange,
}: {
  draft: SystemConfig;
  snapshot: SystemSnapshot;
  onChange: (next: SystemConfig) => void;
}) {
  const updateGoogle = (patch: Partial<SystemConfig['auth']['google']>) =>
    onChange({
      ...draft,
      auth: { ...draft.auth, google: { ...draft.auth.google, ...patch } },
    });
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Login dan pemulihan akun</h3>
          <p className="text-xs text-slate-500">
            Konfigurasi Google OAuth dan pengiriman email pemulihan. Secret tersimpan terenkripsi.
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
