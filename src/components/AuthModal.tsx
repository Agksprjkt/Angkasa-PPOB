'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  History,
  LockKeyhole,
  Mail,
  Phone,
  ReceiptText,
  Smartphone,
  Sparkles,
  UserRound,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import StoreLogo from '@/components/StoreLogo';
import { authClient } from '@/lib/auth-client';

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type AuthTab = 'login' | 'register';

const authInputClassName =
  'h-12 rounded-xl border-border bg-background pl-11 text-sm text-foreground shadow-none placeholder:text-muted-foreground focus-visible:border-fintech-emerald focus-visible:ring-2 focus-visible:ring-fintech-accent/30';

const authPasswordClassName =
  'h-12 rounded-xl border-border bg-background pl-11 text-sm text-foreground shadow-none placeholder:text-muted-foreground focus-visible:border-fintech-emerald focus-visible:ring-2 focus-visible:ring-fintech-accent/30';

const authPlainInputClassName =
  'h-12 rounded-xl border-border bg-background text-sm text-foreground shadow-none placeholder:text-muted-foreground focus-visible:border-fintech-emerald focus-visible:ring-2 focus-visible:ring-fintech-accent/30';

function FieldIcon({ icon: Icon }: { icon: typeof Mail }) {
  return (
    <Icon
      aria-hidden="true"
      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
    />
  );
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action: string;
          callback: (token: string) => void;
          'expired-callback': () => void;
          'error-callback': () => void;
          theme: 'light';
        },
      ) => string;
      remove: (widgetId: string) => void;
      reset: (widgetId: string) => void;
    };
  }
}

function toInternationalPhoneNumber(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  if (digits.startsWith('62')) return `+${digits}`;
  if (digits.startsWith('8')) return `+62${digits}`;
  return `+${digits}`;
}

function getErrorMessage(error: { message?: string } | null | undefined) {
  return error?.message ?? 'Terjadi kesalahan. Silakan coba kembali.';
}

function getSocialErrorMessage(error: { message?: string } | null | undefined) {
  const message = error?.message ?? '';
  if (message.toLowerCase().includes('account_not_linked')) {
    return 'Email Google ini terkait akun lama. Masuk ke akun lama terlebih dahulu, lalu hubungkan Google dari Pengaturan.';
  }
  return message || 'Login Google tidak berhasil. Silakan coba kembali.';
}

export default function AuthModal({ open, onOpenChange }: AuthModalProps) {
  const [storeName, setStoreName] = useState('');
  const [storeIdentityError, setStoreIdentityError] = useState('');
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmRegPassword, setConfirmRegPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [registrationCreated, setRegistrationCreated] = useState(false);
  const [registrationNotice, setRegistrationNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileError, setTurnstileError] = useState('');
  const [turnstileApiReady, setTurnstileApiReady] = useState(false);
  const turnstileLoadHandler = useRef<(() => void) | null>(null);
  const turnstileWidgetId = useRef<string | null>(null);
  const [emailRecoveryEnabled, setEmailRecoveryEnabled] = useState(false);
  const [providerStatusError, setProviderStatusError] = useState('');

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch('/api/store-settings', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (
          !response.ok ||
          typeof result !== 'object' ||
          result === null ||
          !('storeName' in result) ||
          typeof result.storeName !== 'string' ||
          !result.storeName.trim()
        ) {
          throw new Error('Identitas aplikasi tidak dapat dimuat.');
        }
        setStoreName(result.storeName.trim());
        setStoreIdentityError('');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('[AUTH_STORE_IDENTITY_LOAD_FAILED]', error);
        setStoreIdentityError(
          error instanceof Error
            ? error.message
            : 'Identitas aplikasi tidak dapat dimuat.',
        );
      });
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open || !turnstileSiteKey || !['login', 'register'].includes(activeTab)) return;
    let widgetId: string | null = null;
    let cancelled = false;
    let script: HTMLScriptElement | null = null;
    const renderWidget = () => {
      if (cancelled || !window.turnstile || !turnstileApiReady) return false;
      const container = document.getElementById('auth-turnstile-widget');
      if (!container) return false;
      widgetId = window.turnstile.render(container, {
        sitekey: turnstileSiteKey,
        action: 'auth',
        callback: (token) => {
          setTurnstileToken(token);
          setTurnstileError('');
        },
        'expired-callback': () => {
          setTurnstileToken('');
          setTurnstileError('Verifikasi kedaluwarsa. Silakan ulangi.');
        },
        'error-callback': () => {
          setTurnstileToken('');
          setTurnstileError('Verifikasi belum tersedia. Coba lagi.');
        },
        theme: 'light',
      });
      turnstileWidgetId.current = widgetId;
      return true;
    };
    if (!renderWidget()) {
      script = document.querySelector<HTMLScriptElement>('script[data-turnstile-api]');
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.turnstileApi = 'true';
        document.head.append(script);
      }
      const handleLoad = () => setTurnstileApiReady(true);
      turnstileLoadHandler.current = handleLoad;
      script.addEventListener('load', handleLoad, { once: true });
      script.addEventListener('error', () => setTurnstileError('Widget verifikasi tidak dapat dimuat.'), { once: true });
    }
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
      turnstileWidgetId.current = null;
      setTurnstileToken('');
      if (script && turnstileLoadHandler.current) {
        script.removeEventListener('load', turnstileLoadHandler.current);
        turnstileLoadHandler.current = null;
      }
    };
  }, [activeTab, open, turnstileApiReady, turnstileSiteKey]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch('/api/auth/providers', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as {
          google?: unknown;
          email?: unknown;
          turnstileSiteKey?: unknown;
        };
        if (
          !response.ok ||
          typeof result.google !== 'boolean' ||
          typeof result.email !== 'boolean' ||
          (result.turnstileSiteKey !== undefined && typeof result.turnstileSiteKey !== 'string')
        ) {
          throw new Error('AUTH_PROVIDERS_UNAVAILABLE');
        }
        setGoogleEnabled(result.google);
        setTurnstileSiteKey(typeof result.turnstileSiteKey === 'string' ? result.turnstileSiteKey : '');
        setEmailRecoveryEnabled(result.email);
        setProviderStatusError('');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('[AUTH_PROVIDER_STATUS_LOAD_FAILED]', error);
        setProviderStatusError('Pilihan login tambahan belum dapat dimuat.');
      });
    return () => controller.abort();
  }, [open]);

  const captchaRequestOptions = () => {
    const headers: Record<string, string> = {};
    if (turnstileSiteKey && turnstileToken) {
      headers['x-captcha-response'] = turnstileToken;
    }
    setTurnstileToken('');
    if (turnstileWidgetId.current && window.turnstile) {
      window.turnstile.reset(turnstileWidgetId.current);
    }
    return { headers };
  };

  const handleTabChange = (value: string) => {
    if (value !== 'login' && value !== 'register') return;
    if (turnstileWidgetId.current && window.turnstile) {
      window.turnstile.remove(turnstileWidgetId.current);
      turnstileWidgetId.current = null;
    }
    setTurnstileToken('');
    setTurnstileError('');
    setActiveTab(value);
    setErrorMessage('');
  };

  const handleLoginSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setErrorMessage('');
    if (turnstileSiteKey && (!turnstileToken || !turnstileWidgetId.current)) {
      setTurnstileError('Selesaikan verifikasi sebelum masuk.');
      setIsLoading(false);
      return;
    }
    const captchaOptions = captchaRequestOptions();
    try {
      const { error } = loginIdentifier.includes('@')
        ? await authClient.signIn.email({
            email: loginIdentifier.trim().toLowerCase(),
            password: loginPassword,
          }, captchaOptions)
        : await authClient.signIn.phoneNumber({
            phoneNumber: toInternationalPhoneNumber(loginIdentifier),
            password: loginPassword,
          }, captchaOptions);

      if (error) {
        setErrorMessage(getErrorMessage(error));
        return;
      }

      onOpenChange(false);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Tidak dapat menghubungi server.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setErrorMessage('');
    if (turnstileSiteKey && (!turnstileToken || !turnstileWidgetId.current)) {
      setTurnstileError('Selesaikan verifikasi sebelum masuk.');
      setIsLoading(false);
      return;
    }
    const captchaOptions = captchaRequestOptions();
    try {
      const { data, error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: window.location.origin,
      }, captchaOptions);
      if (error) {
        setErrorMessage(getSocialErrorMessage(error));
        return;
      }
      if (data?.url) window.location.assign(data.url);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Login Google tidak dapat dimulai.');
    } finally {
      setIsLoading(false);
    }
  };

  const requestRegistrationOtp = async (phoneNumber: string, captchaOptions?: { headers: Record<string, string> }) => {
    const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber }, captchaOptions);
    if (error) throw new Error(getErrorMessage(error));
    setVerifiedPhone(phoneNumber);
    setOtpSent(true);
    setVerificationCode('');
  };

  const handleRegister = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setRegistrationNotice('');
    if (regPassword !== confirmRegPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    if (turnstileSiteKey && (!turnstileToken || !turnstileWidgetId.current)) {
      setTurnstileError('Selesaikan verifikasi sebelum mendaftar.');
      return;
    }

    setIsLoading(true);
    let accountCreated = false;
    try {
      const email = regEmail.trim().toLowerCase();
      const { error } = await authClient.signUp.email({
        email,
        name: regName.trim(),
        password: regPassword,
      }, captchaRequestOptions());
      if (error) throw new Error(getErrorMessage(error));
      accountCreated = true;
      setRegistrationCreated(true);

      if (emailRecoveryEnabled) {
        try {
          const { error: verificationError } = await authClient.sendVerificationEmail({
            email,
            callbackURL: `${window.location.origin}/dashboard/settings`,
          });
          if (verificationError) throw new Error(getErrorMessage(verificationError));
        } catch {
          setRegistrationNotice(
            'Akun dibuat, tetapi tautan verifikasi email belum terkirim. Anda tetap bisa lanjut setelah nomor WhatsApp diverifikasi.',
          );
        }
      } else {
        setRegistrationNotice(
          'Email belum dapat diverifikasi. Setelah WhatsApp diverifikasi, akun tetap bisa digunakan untuk transaksi.',
        );
      }

      await requestRegistrationOtp(toInternationalPhoneNumber(regPhone), captchaRequestOptions());
    } catch (error) {
      setErrorMessage(
        accountCreated
          ? 'Akun sudah dibuat, tetapi OTP WhatsApp gagal dikirim. Coba kirim ulang atau masuk dengan email dan kata sandi.'
          : error instanceof Error
            ? error.message
            : 'Pendaftaran gagal. Silakan coba kembali.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const retryRegistrationOtp = async () => {
    setIsLoading(true);
    setErrorMessage('');
    if (turnstileSiteKey && (!turnstileToken || !turnstileWidgetId.current)) {
      setTurnstileError('Selesaikan verifikasi sebelum mengirim ulang kode.');
      setIsLoading(false);
      return;
    }
    try {
      await requestRegistrationOtp(toInternationalPhoneNumber(regPhone), captchaRequestOptions());
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'OTP WhatsApp tidak dapat dikirim.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const clearRegistrationState = () => {
    setRegistrationCreated(false);
    setRegistrationNotice('');
    setOtpSent(false);
    setVerifiedPhone('');
    setVerificationCode('');
    setRegPassword('');
    setConfirmRegPassword('');
  };

  const handleVerifyOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setErrorMessage('');
    try {
      const { error } = await authClient.phoneNumber.verify({
        phoneNumber: verifiedPhone,
        code: verificationCode.trim(),
        updatePhoneNumber: true,
      });
      if (error) {
        setErrorMessage(getErrorMessage(error));
        return;
      }

      clearRegistrationState();
      setActiveTab('login');
      onOpenChange(false);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Verifikasi akun gagal.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setErrorMessage('');
      clearRegistrationState();
    }
    onOpenChange(nextOpen);
  };


  return (
    <Dialog open={open} onOpenChange={handleOpenChange} wide solidOverlay>
      <DialogContent
        onClose={() => handleOpenChange(false)}
        className="mx-auto max-h-[92vh] max-w-[32rem] overflow-hidden border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl sm:rounded-2xl lg:mx-0 lg:max-w-5xl"
      >
        <div className="grid max-h-[92vh] overflow-y-auto lg:grid-cols-[0.84fr_1.16fr]">
          <aside className="hidden min-h-[620px] flex-col justify-between bg-fintech-dark px-8 py-9 text-white lg:flex lg:px-10 lg:py-10">
            <StoreLogo
              onDark
              imageClassName="max-h-10 max-w-48"
              textClassName="max-w-48 truncate text-lg font-semibold text-white"
            />

            <div className="max-w-sm">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-fintech-primary px-3 py-1.5 text-xs font-medium text-slate-200">
                <Sparkles className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Belanja produk digital
              </div>
              <h2 className="text-3xl font-semibold leading-tight tracking-tight lg:text-[2.1rem]">
                {activeTab === 'register'
                  ? registrationCreated
                    ? 'Verifikasi nomor Anda.'
                    : 'Semua kebutuhan digital, satu akun.'
                  : 'Senang bertemu kembali.'}
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                Akses layanan dan pantau transaksi dari satu tempat.
              </p>
              <ul className="mt-7 space-y-3 border-t border-fintech-primary pt-5 text-sm text-slate-200">
                <li className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fintech-primary">
                    <Smartphone className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  </span>
                  Pulsa dan paket data
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fintech-primary">
                    <ReceiptText className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  </span>
                  Pembayaran tagihan
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fintech-primary">
                    <History className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  </span>
                  Riwayat transaksi akun Anda
                </li>
              </ul>
            </div>

            <div className="flex items-center gap-2 border-t border-fintech-primary pt-5 text-xs text-slate-300">
              <LockKeyhole className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              Verifikasi keamanan sebelum transaksi.
            </div>
          </aside>

          <section className="min-w-0 p-5 sm:p-8 lg:border-l lg:border-border lg:px-10 lg:py-9">
            <div className="mb-7 flex items-center pr-10 lg:hidden">
              <StoreLogo
                imageClassName="max-h-8 max-w-36"
                textClassName="max-w-40 truncate text-base font-semibold text-card-foreground"
              />
            </div>

            <DialogHeader className="mb-5 border-0 p-0">
              <DialogTitle className="text-[1.65rem] font-semibold leading-tight tracking-[-0.03em] text-card-foreground">
                {activeTab === 'register' ? 'Buat akun baru' : 'Masuk ke akun'}
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm leading-6 text-muted-foreground">
                {activeTab === 'register'
                  ? 'Daftar dengan nama, email, WhatsApp, dan kata sandi.'
                  : storeName
                    ? `Masuk untuk melanjutkan ke ${storeName}.`
                    : 'Masuk menggunakan Google, email, atau nomor WhatsApp.'}
              </DialogDescription>
            </DialogHeader>

            {storeIdentityError && (
              <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
                Nama dan logo aplikasi belum dapat dimuat. Anda tetap bisa masuk atau mendaftar.
              </p>
            )}

            <Tabs value={activeTab} onValueChange={handleTabChange}>
              <TabsList className="mb-5 grid w-full grid-cols-2 rounded-xl bg-slate-100 text-slate-600">
                <TabsTrigger
                  value="login"
                  className="h-10 text-sm font-semibold"
                >
                  Masuk
                </TabsTrigger>
                <TabsTrigger
                  value="register"
                  className="h-10 text-sm font-semibold"
                >
                  Daftar
                </TabsTrigger>
              </TabsList>

              {googleEnabled ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isLoading}
                  className="h-12 w-full rounded-xl border-border bg-card font-semibold text-card-foreground shadow-none hover:bg-muted"
                  onClick={() => void handleGoogleSignIn()}
                >
                  <span aria-hidden="true" className="mr-2 font-bold text-blue-700">G</span>
                  {isLoading ? 'Menghubungkan…' : 'Lanjutkan dengan Google'}
                </Button>
              ) : null}
              {providerStatusError ? (
                <p role="status" className="mt-3 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">{providerStatusError}</p>
              ) : null}
              {turnstileSiteKey && (activeTab === 'login' || (activeTab === 'register' && !registrationCreated)) && (
                <div className="space-y-2">
                  <div
                    id="auth-turnstile-widget"
                    key={`${activeTab}-${turnstileSiteKey}`}
                    className="min-h-[65px]"
                  />
                  {turnstileError && <p role="alert" className="text-xs text-rose-700">{turnstileError}</p>}
                </div>
              )}
              {googleEnabled ? (
                <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                  <span aria-hidden="true" className="h-px flex-1 bg-border" />
                  atau dengan email / WhatsApp
                  <span aria-hidden="true" className="h-px flex-1 bg-border" />
                </div>
              ) : null}

              <TabsContent value="login">
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-identifier">Email atau nomor WhatsApp</Label>
                    <div className="relative">
                      <FieldIcon icon={loginIdentifier.includes('@') ? Mail : Phone} />
                      <Input
                        id="login-identifier"
                        type="text"
                        autoComplete="username"
                        placeholder="nama@email.com atau 08xxxxxxxxxx"
                        required
                        value={loginIdentifier}
                        onChange={(event) => setLoginIdentifier(event.target.value)}
                        className={authInputClassName}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-password">Kata sandi</Label>
                    <div className="relative">
                      <FieldIcon icon={LockKeyhole} />
                      <PasswordInput
                        id="login-password"
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(event) => setLoginPassword(event.target.value)}
                        className={authPasswordClassName}
                      />
                    </div>
                  </div>
                  {errorMessage && (
                    <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                      {errorMessage}
                    </p>
                  )}
                  <Button
                    type="submit"
                    variant="emerald"
                    disabled={isLoading}
                    className="h-12 w-full rounded-xl font-semibold"
                  >
                    {isLoading ? 'Memverifikasi…' : 'Masuk'}
                    {!isLoading && <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />}
                  </Button>
                  <Link
                    href={loginIdentifier.includes('@') ? '/lupa-sandi?method=email' : '/lupa-sandi?method=whatsapp'}
                    onClick={() => onOpenChange(false)}
                    className="block text-center text-sm font-medium text-emerald-700 underline underline-offset-4 hover:text-emerald-800"
                  >
                    Lupa kata sandi?
                  </Link>
                </form>
              </TabsContent>

              <TabsContent value="register">
                {!registrationCreated ? (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-name">Nama</Label>
                      <div className="relative">
                        <FieldIcon icon={UserRound} />
                        <Input
                          id="reg-name"
                          autoComplete="name"
                          required
                          maxLength={100}
                          value={regName}
                          onChange={(event) => setRegName(event.target.value)}
                          className={authInputClassName}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-email">Email</Label>
                      <div className="relative">
                        <FieldIcon icon={Mail} />
                        <Input
                          id="reg-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={regEmail}
                          onChange={(event) => setRegEmail(event.target.value)}
                          className={authInputClassName}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone">WhatsApp</Label>
                      <div className="relative">
                        <FieldIcon icon={Phone} />
                        <Input
                          id="reg-phone"
                          type="tel"
                          autoComplete="tel"
                          placeholder="08xxxxxxxxxx"
                          required
                          value={regPhone}
                          onChange={(event) => setRegPhone(event.target.value)}
                          className={authInputClassName}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-password">Kata sandi</Label>
                      <div className="relative">
                        <FieldIcon icon={LockKeyhole} />
                        <PasswordInput
                          id="reg-password"
                          autoComplete="new-password"
                          minLength={8}
                          required
                          value={regPassword}
                          onChange={(event) => setRegPassword(event.target.value)}
                          className={authPasswordClassName}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-password-confirm">Konfirmasi kata sandi</Label>
                      <div className="relative">
                        <FieldIcon icon={LockKeyhole} />
                        <PasswordInput
                          id="reg-password-confirm"
                          autoComplete="new-password"
                          minLength={8}
                          required
                          value={confirmRegPassword}
                          onChange={(event) => setConfirmRegPassword(event.target.value)}
                          className={authPasswordClassName}
                        />
                      </div>
                    </div>
                    <p className="rounded-xl border border-border bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                      Nomor WhatsApp perlu diverifikasi sebelum transaksi. Akses member ditetapkan setelah persetujuan admin.
                    </p>
                    {errorMessage && (
                      <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {errorMessage}
                      </p>
                    )}
                    <Button
                      type="submit"
                      variant="emerald"
                      disabled={isLoading}
                      className="h-12 w-full rounded-xl font-semibold"
                    >
                      {isLoading ? 'Membuat akun…' : 'Daftar'}
                      {!isLoading && <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />}
                    </Button>
                  </form>
                ) : otpSent ? (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    {registrationNotice && (
                      <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        {registrationNotice}
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      Masukkan kode 6 digit yang dikirim ke {verifiedPhone}.
                    </p>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone-verify">Nomor WhatsApp</Label>
                      <Input
                        id="reg-phone-verify"
                        type="tel"
                        autoComplete="tel"
                        required
                        value={regPhone}
                        onChange={(event) => setRegPhone(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="verification-code">Kode verifikasi WhatsApp</Label>
                      <Input
                        id="verification-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        value={verificationCode}
                        onChange={(event) =>
                          setVerificationCode(event.target.value.replace(/\D/g, ''))
                        }
                        className={authPlainInputClassName}
                      />
                    </div>
                    {errorMessage && (
                      <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {errorMessage}
                      </p>
                    )}
                    <Button
                      type="submit"
                      variant="emerald"
                      disabled={isLoading}
                      className="h-11 w-full rounded-xl font-semibold"
                    >
                      {isLoading ? 'Memverifikasi…' : 'Verifikasi WhatsApp'}
                    </Button>
                    <button
                      type="button"
                      disabled={isLoading}
                      className="w-full text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                      onClick={() => void retryRegistrationOtp()}
                    >
                      Kirim ulang kode
                    </button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      Akun email sudah dibuat. Kirim ulang kode WhatsApp untuk menyelesaikan verifikasi, atau masuk dengan email dan kata sandi lalu tambahkan WhatsApp di Pengaturan.
                    </p>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone-retry">Nomor WhatsApp</Label>
                      <Input
                        id="reg-phone-retry"
                        type="tel"
                        autoComplete="tel"
                        required
                        value={regPhone}
                        onChange={(event) => setRegPhone(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    {registrationNotice && (
                      <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        {registrationNotice}
                      </p>
                    )}
                    {errorMessage && (
                      <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {errorMessage}
                      </p>
                    )}
                    <Button
                      type="button"
                      variant="emerald"
                      disabled={isLoading}
                      className="h-11 w-full rounded-xl font-semibold"
                      onClick={() => void retryRegistrationOtp()}
                    >
                      {isLoading ? 'Mengirim kode…' : 'Kirim kode WhatsApp'}
                    </Button>
                    <button
                      type="button"
                      className="w-full text-sm font-medium text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setLoginIdentifier(regEmail);
                        setLoginPassword(regPassword);
                        setActiveTab('login');
                      }}
                    >
                      Masuk dengan email
                    </button>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
