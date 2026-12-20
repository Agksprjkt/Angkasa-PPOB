'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { authClient } from '@/lib/auth-client';
import { normalizePhone } from '@/lib/phone';
import { isSyntheticEmail } from '@/lib/synthetic-email';
import { usePPOB } from '@/context/PPOBContext';
import { PasswordInput } from '@/components/ui/password-input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import SessionList from '@/components/SessionList';
import { Lock, ShieldCheck, UserRound } from 'lucide-react';

interface CustomerAccountSettingsProps {
  initialName: string;
  email: string;
  emailVerified: boolean;
  initialPhone: string;
  phoneVerified: boolean;
}

export default function CustomerAccountSettings({
  initialName,
  email,
  emailVerified,
  initialPhone,
  phoneVerified,
}: CustomerAccountSettingsProps) {
  const { currentUser } = usePPOB();
  const accountEmail = currentUser?.email ?? email;
  const accountEmailVerified = currentUser?.emailVerified ?? emailVerified;
  const accountPhone = currentUser?.phone ?? initialPhone;
  const [verifiedPhoneOverride, setVerifiedPhoneOverride] = useState<string | null>(null);
  const accountPhoneVerified = (currentUser?.phoneNumberVerified ?? phoneVerified) || verifiedPhoneOverride === accountPhone;
  const [name, setName] = useState(initialName);
  const [savedName, setSavedName] = useState(initialName);
  const [nameMessage, setNameMessage] = useState('');
  const [nameError, setNameError] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  const [phone, setPhone] = useState(initialPhone);
  const [pendingPhone, setPendingPhone] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneMessage, setPhoneMessage] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [isSendingPhoneCode, setIsSendingPhoneCode] = useState(false);
  const [isVerifyingPhone, setIsVerifyingPhone] = useState(false);
  const [newEmail, setNewEmail] = useState(isSyntheticEmail(accountEmail) ? '' : accountEmail);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [emailResendCooldown, setEmailResendCooldown] = useState(0);
  const displayedEmailVerified = accountEmailVerified && newEmail.trim().toLowerCase() === accountEmail.toLowerCase() && !isSyntheticEmail(accountEmail);
  const displayedPhoneVerified = (accountPhoneVerified && normalizePhone(phone) === normalizePhone(accountPhone)) || (verifiedPhoneOverride !== null && normalizePhone(phone) === verifiedPhoneOverride);
  useEffect(() => {
    if (emailResendCooldown <= 0) return;
    const timer = window.setTimeout(() => setEmailResendCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [emailResendCooldown]);
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushAvailable, setPushAvailable] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState('');
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleLinked, setGoogleLinked] = useState(false);
  const [emailDeliveryEnabled, setEmailDeliveryEnabled] = useState(false);
  const [googleLinkError, setGoogleLinkError] = useState('');
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const [pinConfigured, setPinConfigured] = useState<boolean | null>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [pinStatusError, setPinStatusError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/user/push-subscription', { cache: 'no-store' })
      .then(async (response) => response.ok ? response.json() as Promise<{ enabled: boolean; subscribed: boolean }> : null)
      .then((data) => {
        if (active && data) {
          setPushAvailable(data.enabled);
          setPushEnabled(data.enabled && data.subscribed);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function togglePushNotifications() {
    setPushBusy(true);
    setPushError('');
    try {
      if (!('PushManager' in window) || !('serviceWorker' in navigator) || !('Notification' in window)) {
        throw new Error('Browser ini tidak mendukung notifikasi push.');
      }
      let permission: NotificationPermission | undefined;
      if (!pushEnabled) {
        if (!window.isSecureContext) throw new Error('Notifikasi push memerlukan koneksi HTTPS.');
        permission = await Notification.requestPermission();
        if (permission !== 'granted') throw new Error(permission === 'denied'
          ? 'Izin notifikasi diblokir di browser. Ubah izin situs di pengaturan browser.'
          : 'Izin notifikasi tidak diberikan.');
      }
      const settingsResponse = await fetch('/api/user/push-subscription', { cache: 'no-store' });
      const settings = await settingsResponse.json() as { enabled: boolean; publicKey: string };
      if (!settingsResponse.ok || !settings.enabled) throw new Error('Notifikasi belum tersedia.');
      setPushAvailable(true);
      if (pushEnabled) {
        const registration = await navigator.serviceWorker.getRegistration('/');
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          const response = await fetch('/api/user/push-subscription', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
          if (!response.ok) throw new Error('Gagal mematikan notifikasi.');
          if (!(await subscription.unsubscribe())) throw new Error('Browser gagal mematikan notifikasi.');
        }
        setPushEnabled(false);
      } else {
        const registration = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        if (Notification.permission !== 'granted') throw new Error('Izin notifikasi tidak tersedia.');
        const applicationServerKey = Uint8Array.from(
          atob(settings.publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - settings.publicKey.length % 4) % 4)),
          (char) => char.charCodeAt(0),
        );
        let subscription = await registration.pushManager.getSubscription();
        const existingKey = subscription?.options.applicationServerKey;
        const keyMatches = Boolean(existingKey && new Uint8Array(existingKey).length === applicationServerKey.length && new Uint8Array(existingKey).every((byte, index) => byte === applicationServerKey[index]));
        if (subscription && !keyMatches) {
          const removed = await fetch('/api/user/push-subscription', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
          if (!removed.ok) throw new Error('Gagal memperbarui subscription notifikasi.');
          await subscription.unsubscribe();
          subscription = null;
        }
        const created = !subscription;
        subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
        const response = await fetch('/api/user/push-subscription', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON() }) });
        if (!response.ok) {
          if (created) await subscription.unsubscribe();
          throw new Error(response.status === 503 ? 'Notifikasi belum tersedia di server.' : 'Gagal mengaktifkan notifikasi.');
        }
        setPushEnabled(true);
      }
    } catch (error) {
      setPushError(error instanceof Error ? error.message : 'Gagal mengubah pengaturan notifikasi.');
    } finally {
      setPushBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/user/transaction-pin', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json() as { configured?: unknown; error?: string };
        if (!response.ok || typeof result.configured !== 'boolean') {
          throw new Error(result.error ?? 'Status PIN transaksi gagal dimuat.');
        }
        setPinConfigured(result.configured);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setPinStatusError(
            error instanceof Error ? error.message : 'Status PIN transaksi gagal dimuat.',
          );
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch('/api/auth/providers', { cache: 'no-store' }).then(async (response) => {
        const result = await response.json() as { google?: unknown; email?: unknown };
        const google = result.google;
        const email = result.email;
        if (
          !response.ok ||
          typeof google !== 'boolean' ||
          typeof email !== 'boolean'
        ) {
          throw new Error('Status login Google gagal dimuat.');
        }
        return { google, email };
      }),
      authClient.listAccounts(),
    ])
      .then(([providers, accounts]) => {
        if (accounts.error) throw new Error(accounts.error.message);
        if (!active) return;
        setGoogleEnabled(providers.google);
        setEmailDeliveryEnabled(providers.email);
        setGoogleLinked((accounts.data ?? []).some((account) => account.providerId === 'google'));
      })
      .catch((error: unknown) => {
        if (active) {
          setGoogleLinkError(
            error instanceof Error ? error.message : 'Status akun Google gagal dimuat.',
          );
        }
      });
    return () => { active = false; };
  }, []);

  const saveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = name.trim();
    setNameError('');
    setNameMessage('');
    if (nextName.length < 2) {
      setNameError('Nama tampilan minimal 2 karakter.');
      return;
    }

    setIsSavingName(true);
    try {
      const { error } = await authClient.updateUser({ name: nextName });
      if (error) throw new Error(error.message ?? 'Nama tampilan gagal diperbarui.');
      setName(nextName);
      setSavedName(nextName);
      setNameMessage('Nama tampilan berhasil diperbarui.');
    } catch (error) {
      setNameError(error instanceof Error ? error.message : 'Nama tampilan gagal diperbarui.');
    } finally {
      setIsSavingName(false);
    }
  };

  const requestPhoneCode = async () => {
    setPhoneError('');
    setPhoneMessage('');
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setPhoneError('Masukkan nomor HP Indonesia yang valid.');
      return;
    }
    if (normalized === normalizePhone(accountPhone) && accountPhoneVerified) {
      setPhoneError('Nomor HP tersebut sudah terpasang di akun ini.');
      return;
    }

    setIsSendingPhoneCode(true);
    try {
      const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: normalized });
      if (error) throw new Error(error.message ?? 'OTP gagal dikirim.');
      setPendingPhone(normalized);
      setPhoneCode('');
      setPhoneMessage(`Kode verifikasi dikirim ke ${normalized}.`);
    } catch (error) {
      setPhoneError(error instanceof Error ? error.message : 'OTP gagal dikirim.');
    } finally {
      setIsSendingPhoneCode(false);
    }
  };

  const verifyPhoneCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPhoneError('');
    setPhoneMessage('');
    if (!pendingPhone || !phoneCode.trim()) {
      setPhoneError('Masukkan kode OTP yang dikirim ke nomor baru.');
      return;
    }

    setIsVerifyingPhone(true);
    try {
      const { error } = await authClient.phoneNumber.verify({
        phoneNumber: pendingPhone,
        code: phoneCode.trim(),
        updatePhoneNumber: true,
      });
      if (error) throw new Error(error.message ?? 'Nomor HP gagal diperbarui.');
      setVerifiedPhoneOverride(pendingPhone);
      await authClient.getSession({ query: { disableCookieCache: true } });
      setPhone(pendingPhone);
      setPendingPhone('');
      setPhoneCode('');
      setPhoneMessage('Nomor HP berhasil diverifikasi dan diperbarui.');
    } catch (error) {
      setPhoneError(error instanceof Error ? error.message : 'Nomor HP gagal diperbarui.');
    } finally {
      setIsVerifyingPhone(false);
    }
  };

  const requestEmailChange = async () => {
    setEmailError('');
    setEmailMessage('');
    const normalizedEmail = newEmail.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setEmailError('Masukkan alamat email yang valid.');
      return;
    }
    if (
      normalizedEmail === accountEmail.toLowerCase() &&
      accountEmailVerified &&
      !isSyntheticEmail(accountEmail)
    ) {
      setEmailError('Email ini sudah terverifikasi. Masukkan email baru jika ingin menggantinya.');
      return;
    }

    if (!emailDeliveryEnabled) {
      setEmailError('Pengiriman email belum dikonfigurasi. Hubungi admin toko.');
      return;
    }
    if (emailResendCooldown > 0) {
      setEmailError(`Tunggu ${emailResendCooldown} detik sebelum meminta tautan lagi.`);
      return;
    }
    setIsChangingEmail(true);
    try {
      const callbackURL = `${window.location.origin}${currentUser?.role === 'agent' ? '/agent/settings' : '/dashboard/settings'}`;
      if (normalizedEmail === accountEmail.toLowerCase()) {
        const { error } = await authClient.sendVerificationEmail({ email: normalizedEmail, callbackURL });
        if (error) throw new Error(error.message ?? 'Email verifikasi gagal dikirim.');
      } else {
        const { error } = await authClient.changeEmail({ newEmail: normalizedEmail, callbackURL });
        if (error) throw new Error(error.message ?? 'Email gagal diperbarui.');
      }
      await authClient.getSession({ query: { disableCookieCache: true } });
      setPendingEmail(normalizedEmail);
      setEmailResendCooldown(60);
      setEmailMessage(`Tautan verifikasi dikirim ke ${normalizedEmail}. Buka tautan untuk mengonfirmasi email.`);
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : 'Email gagal diperbarui.');
    } finally {
      setIsChangingEmail(false);
    }
  };

  const linkGoogle = async () => {
    setGoogleLinkError('');
    setIsLinkingGoogle(true);
    try {
      const { data, error } = await authClient.linkSocial({
        provider: 'google',
        callbackURL: `${window.location.origin}${currentUser?.role === 'agent' ? '/agent/settings' : '/dashboard/settings'}`,
      });
      if (error) throw new Error(error.message ?? 'Google gagal dihubungkan.');
      if (data?.url) window.location.assign(data.url);
    } catch (error) {
      setGoogleLinkError(error instanceof Error ? error.message : 'Google gagal dihubungkan.');
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordMessage('');
    if (newPassword.length < 8) {
      setPasswordError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
      });
      if (error) throw new Error(error.message ?? 'Kata sandi gagal diubah.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Kata sandi berhasil diubah.');
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'Kata sandi gagal diubah.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const savePin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPinError('');
    setPinMessage('');
    if (!/^\d{6}$/.test(newPin)) {
      setPinError('PIN harus terdiri dari 6 angka.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('Konfirmasi PIN tidak cocok.');
      return;
    }
    if (pinConfigured && !/^\d{6}$/.test(currentPin)) {
      setPinError('Masukkan PIN saat ini yang terdiri dari 6 angka.');
      return;
    }

    setIsSavingPin(true);
    try {
      const response = await fetch('/api/user/transaction-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin: newPin,
          ...(pinConfigured ? { currentPin } : {}),
        }),
      });
      const result = await response.json() as { configured?: boolean; error?: string };
      if (!response.ok || result.configured !== true) {
        throw new Error(result.error ?? 'PIN transaksi gagal disimpan.');
      }
      setPinConfigured(true);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinMessage('PIN transaksi berhasil disimpan.');
    } catch (error) {
      setPinError(error instanceof Error ? error.message : 'PIN transaksi gagal disimpan.');
    } finally {
      setIsSavingPin(false);
    }
  };

  return (
    <div className="dashboard-content space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Profil akun
          </CardTitle>
          <CardDescription>Verifikasi email atau nomor WhatsApp sebelum transaksi dan deposit.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <section id="notifikasi-transaksi" className="scroll-mt-24 rounded-xl border border-slate-200 p-4" aria-labelledby="push-settings-title">
            <h3 id="push-settings-title" className="text-sm font-semibold text-slate-900">Notifikasi status transaksi</h3>
            <p className="mt-1 text-sm text-slate-600">Dapatkan notifikasi saat transaksi berhasil atau gagal.</p>
            {!pushAvailable && <p className="mt-2 text-xs text-slate-500">Notifikasi belum tersedia di server.</p>}
            {pushError && <p role="alert" className="mt-2 text-sm text-red-700">{pushError}</p>}
            <button type="button" onClick={togglePushNotifications} disabled={pushBusy || !pushAvailable} className="mt-3 min-h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {pushBusy ? 'Menyimpan…' : pushEnabled ? 'Matikan notifikasi' : 'Aktifkan notifikasi'}
            </button>
          </section>
          <form onSubmit={saveName} className="space-y-3">
            <label htmlFor="account-display-name" className="block text-sm font-medium text-slate-700">
              Nama tampilan
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="account-display-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="submit"
                disabled={isSavingName || name.trim() === savedName}
                className="min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSavingName ? 'Menyimpan…' : 'Simpan nama'}
              </button>
            </div>
            {nameMessage && <p role="status" className="text-xs text-emerald-700">{nameMessage}</p>}
            {nameError && <p role="alert" className="text-xs text-rose-700">{nameError}</p>}
          </form>

          <div className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div>
              <label htmlFor="account-email" className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="account-email"
                  type="email"
                  value={newEmail}
                  onChange={(event) => {
                    setNewEmail(event.target.value);
                    setPendingEmail(null);
                    setEmailMessage('');
                    setEmailError('');
                  }}
                  autoComplete="email"
                  placeholder="nama@contoh.com"
                  required
                  maxLength={254}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${displayedEmailVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                  {displayedEmailVerified ? 'Terverifikasi' : pendingEmail ? 'Menunggu verifikasi' : 'Belum terverifikasi'}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {accountEmailVerified
                  ? 'Email terverifikasi. Ubah alamat lalu verifikasi lewat tautan email untuk menggantinya.'
                  : pendingEmail
                    ? `Menunggu konfirmasi tautan yang dikirim ke ${pendingEmail}.`
                    : 'Masukkan email lalu kirim tautan verifikasi. Email yang sama digunakan untuk pemulihan akun.'}
              </p>
              <button
                type="button"
                onClick={() => void requestEmailChange()}
                disabled={isChangingEmail || emailResendCooldown > 0 || !emailDeliveryEnabled || (displayedEmailVerified)}
                className="mt-2 min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                {isChangingEmail ? 'Mengirim tautan…' : emailResendCooldown > 0 ? `Kirim ulang dalam ${emailResendCooldown} detik` : !emailDeliveryEnabled ? 'Email belum dikonfigurasi' : displayedEmailVerified ? 'Email terverifikasi' : pendingEmail && pendingEmail === newEmail.trim().toLowerCase() ? 'Kirim ulang tautan verifikasi' : 'Kirim tautan verifikasi'}
              </button>
              {emailMessage && <p role="status" className="mt-2 text-xs text-emerald-700">{emailMessage}</p>}
              {emailError && <p role="alert" className="mt-2 text-xs text-rose-700">{emailError}</p>}
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="account-phone" className="block text-sm font-medium text-slate-700">
                  Nomor HP
                </label>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${displayedPhoneVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                  {displayedPhoneVerified ? 'WA terverifikasi' : 'WA belum terverifikasi'}
                </span>
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  id="account-phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  autoComplete="tel"
                  placeholder="+6281234567890"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="button"
                  onClick={() => void requestPhoneCode()}
                  disabled={isSendingPhoneCode || displayedPhoneVerified}
                  className="min-h-11 shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {isSendingPhoneCode ? 'Mengirim…' : 'Kirim OTP'}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Nomor baru hanya disimpan setelah kode OTP WhatsApp berhasil diverifikasi.
              </p>
            </div>
          </div>
          {!accountPhoneVerified && !accountEmailVerified ? (
            <p className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
              Verifikasi email atau nomor WhatsApp sebelum bertransaksi atau mengajukan deposit.
            </p>
          ) : null}
          {googleEnabled ? (
            <div className="border-t border-slate-100 pt-4">
              {googleLinked ? (
                <p className="text-xs font-medium text-emerald-700">Akun Google sudah terhubung.</p>
              ) : (
                <button
                  type="button"
                  onClick={() => void linkGoogle()}
                  disabled={isLinkingGoogle}
                  className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {isLinkingGoogle ? 'Menghubungkan…' : 'Hubungkan akun Google'}
                </button>
              )}
              {googleLinkError ? (
                <p role="alert" className="mt-2 text-xs text-rose-700">{googleLinkError}</p>
              ) : null}
              {!googleLinked ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  Masuk ke akun lama terlebih dahulu sebelum menghubungkan Google.
                </p>
              ) : null}
            </div>
          ) : null}
          {pendingPhone && (
            <form onSubmit={verifyPhoneCode} className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
              <label htmlFor="account-phone-otp" className="block text-sm font-medium text-slate-700">
                Kode verifikasi untuk {pendingPhone}
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="account-phone-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={phoneCode}
                  onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  required
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="submit"
                  disabled={isVerifyingPhone || phoneCode.trim().length < 4}
                  className="min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50"
                >
                  {isVerifyingPhone ? 'Memverifikasi…' : 'Verifikasi'}
                </button>
              </div>
            </form>
          )}
          {phoneMessage && <p role="status" className="text-xs text-emerald-700">{phoneMessage}</p>}
          {phoneError && <p role="alert" className="text-xs text-rose-700">{phoneError}</p>}
        </CardContent>
      </Card>

      <Card id="kata-sandi" className="scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Kata sandi
          </CardTitle>
          <CardDescription>Masukkan kata sandi saat ini untuk membuat perubahan.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="current-password" className="text-sm font-medium text-slate-700">Kata sandi saat ini</label>
              <PasswordInput
                id="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="new-password" className="text-sm font-medium text-slate-700">Kata sandi baru</label>
              <PasswordInput
                id="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="confirm-password" className="text-sm font-medium text-slate-700">Konfirmasi kata sandi baru</label>
              <PasswordInput
                id="confirm-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            {passwordMessage && <p role="status" className="text-xs text-emerald-700 sm:col-span-2">{passwordMessage}</p>}
            {passwordError && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{passwordError}</p>}
            <button
              type="submit"
              disabled={isChangingPassword}
              className="min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50 sm:col-span-2 sm:justify-self-start"
            >
              {isChangingPassword ? 'Menyimpan…' : 'Ubah kata sandi'}
            </button>
            <Link
              href="/lupa-sandi"
              className="text-xs font-semibold text-blue-700 underline sm:col-span-2 sm:justify-self-start"
            >
              Lupa kata sandi? Reset lewat WhatsApp
            </Link>
          </form>
        </CardContent>
      </Card>

      <SessionList endpoint="/api/user/sessions" />

      <Card id="pin-transaksi" className="scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
            PIN transaksi saldo
          </CardTitle>
          <CardDescription>
            PIN 6 angka dibutuhkan setiap kali Anda membayar pesanan menggunakan saldo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pinStatusError ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {pinStatusError}
            </p>
          ) : pinConfigured === null ? (
            <p role="status" className="text-sm text-slate-500">Memeriksa status PIN…</p>
          ) : (
            <form onSubmit={savePin} className="grid gap-4 sm:grid-cols-2">
              {pinConfigured && (
                <div className="space-y-2 sm:col-span-2">
                  <label htmlFor="current-pin" className="text-sm font-medium text-slate-700">PIN saat ini</label>
                  <PasswordInput
                    id="current-pin"
                    inputMode="numeric"
                    autoComplete="current-password"
                    value={currentPin}
                    onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    required
                    className="tracking-[0.3em]"
                  />
                </div>
              )}
              <div className="space-y-2">
                <label htmlFor="new-pin" className="text-sm font-medium text-slate-700">PIN baru</label>
                <PasswordInput
                  id="new-pin"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={newPin}
                  onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  required
                  className="tracking-[0.3em]"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="confirm-pin" className="text-sm font-medium text-slate-700">Konfirmasi PIN baru</label>
                <PasswordInput
                  id="confirm-pin"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  required
                  className="tracking-[0.3em]"
                />
              </div>
              {pinMessage && <p role="status" className="text-xs text-emerald-700 sm:col-span-2">{pinMessage}</p>}
              {pinError && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{pinError}</p>}
              <button
                type="submit"
                disabled={isSavingPin}
                className="min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50 sm:col-span-2 sm:justify-self-start"
              >
                {isSavingPin ? 'Menyimpan…' : pinConfigured ? 'Ganti PIN transaksi' : 'Atur PIN transaksi'}
              </button>
              <Link
                href="/lupa-pin"
                className="text-xs font-semibold text-blue-700 underline sm:col-span-2 sm:justify-self-start"
              >
                Lupa PIN transaksi? Reset lewat WhatsApp
              </Link>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
