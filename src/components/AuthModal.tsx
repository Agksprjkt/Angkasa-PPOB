'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth-client';
import { markLoginWelcome } from '@/lib/login-welcome';

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type AuthTab = 'login' | 'register';

const authPlainInputClassName =
  'h-10 rounded-md border-[var(--auth-input-border)] bg-[var(--auth-input)] text-sm text-[var(--auth-input-text)] shadow-none placeholder:text-[var(--auth-muted)] focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30';
const authPrimaryButtonClassName =
  'h-10 w-full rounded-md bg-[var(--auth-button)] font-medium text-[var(--auth-button-text)] shadow-none hover:bg-[var(--auth-button-hover)]';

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
          theme: 'light' | 'dark';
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

let turnstileApiLoad: Promise<void> | null = null;

function loadTurnstileApi() {
  if (window.turnstile) return Promise.resolve();
  if (turnstileApiLoad) return turnstileApiLoad;

  let script = document.querySelector<HTMLScriptElement>('script[data-turnstile-api]');
  if (!script) {
    script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.turnstileApi = 'true';
  }

  const loadPromise = new Promise<void>((resolve, reject) => {
    script.addEventListener('load', () => {
      if (window.turnstile) resolve();
      else reject(new Error('TURNSTILE_API_UNAVAILABLE'));
    }, { once: true });
    script.addEventListener('error', () => reject(new Error('TURNSTILE_API_LOAD_FAILED')), { once: true });
    if (!script.isConnected) document.head.append(script);
  });

  turnstileApiLoad = loadPromise.catch((error: unknown) => {
    script?.remove();
    turnstileApiLoad = null;
    throw error;
  });
  return turnstileApiLoad;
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
  const turnstileWidgetId = useRef<string | null>(null);
  const [turnstileTheme, setTurnstileTheme] = useState<'light' | 'dark'>('light');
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
    const root = document.documentElement;
    const updateTheme = () => {
      setTurnstileTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
    };
    updateTheme();
    const observer = new MutationObserver(updateTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open || !turnstileSiteKey || !['login', 'register'].includes(activeTab)) {
      turnstileWidgetId.current = null;
      queueMicrotask(() => {
        setTurnstileToken('');
        setTurnstileError('');
      });
      return;
    }
    let widgetId: string | null = null;
    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !window.turnstile) return false;
      const container = document.getElementById('auth-turnstile-widget');
      if (!container) return false;
      try {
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
          theme: turnstileTheme,
        });
      } catch {
        setTurnstileError('Widget verifikasi tidak dapat dimuat.');
        return false;
      }
      turnstileWidgetId.current = widgetId;
      return true;
    };

    const mountWidget = () => {
      if (!renderWidget() && !cancelled) {
        setTurnstileError('Widget verifikasi tidak dapat dimuat.');
      }
    };
    if (window.turnstile) {
      mountWidget();
    } else {
      void loadTurnstileApi()
        .then(mountWidget)
        .catch(() => {
          if (!cancelled) setTurnstileError('Widget verifikasi tidak dapat dimuat.');
        });
    }

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
      if (turnstileWidgetId.current === widgetId) turnstileWidgetId.current = null;
      setTurnstileToken('');
    };
  }, [activeTab, open, turnstileSiteKey, turnstileTheme]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      setTurnstileSiteKey('');
      setTurnstileToken('');
      setTurnstileError('');
    });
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

      markLoginWelcome();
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
      if (data?.url) {
        markLoginWelcome();
        window.location.assign(data.url);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Login Google tidak dapat dimulai.');
    } finally {
      setIsLoading(false);
    }
  };

  const requestRegistrationOtp = async (phoneNumber: string, captchaOptions: { headers: Record<string, string> }) => {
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
    try {
      const email = regEmail.trim().toLowerCase();
      const { error } = await authClient.signUp.email({
        email,
        name: regName.trim(),
        password: regPassword,
      }, captchaRequestOptions());
      if (error) throw new Error(getErrorMessage(error));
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

    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Pendaftaran gagal. Silakan coba kembali.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const sendRegistrationOtp = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      await requestRegistrationOtp(toInternationalPhoneNumber(regPhone), { headers: {} });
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

      markLoginWelcome();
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
    <Dialog open={open} onOpenChange={handleOpenChange} wide>
      <DialogContent
        onClose={() => handleOpenChange(false)}
        className="mx-auto max-h-[92vh] max-w-sm overflow-hidden border-0 bg-transparent p-0 text-foreground shadow-none"
      >
        <Card className="auth-modal-card max-h-[92vh] overflow-y-auto rounded-xl">
          <CardHeader className="gap-1.5 pb-2 pr-12">
            <CardTitle className="text-base tracking-tight">
              {activeTab === 'register' ? 'Buat akun baru' : 'Masuk ke akun'}
            </CardTitle>
            <CardDescription className="leading-relaxed text-[var(--auth-muted)]">
              {activeTab === 'register'
                ? 'Daftar dengan email dan nomor WhatsApp.'
                : storeName
                  ? `Masuk untuk melanjutkan ke ${storeName}.`
                  : 'Masukkan email atau nomor WhatsApp untuk melanjutkan.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {storeIdentityError && (
              <p className="rounded-md border border-[var(--auth-warning-border)] bg-[var(--auth-warning)] px-3 py-2 text-xs text-[var(--auth-warning-text)]" role="status">
                Nama dan logo aplikasi belum dapat dimuat. Anda tetap bisa masuk atau mendaftar.
              </p>
            )}

            {providerStatusError && (googleEnabled || emailRecoveryEnabled || turnstileSiteKey) ? (
              <p role="status" className="rounded-md border border-[var(--auth-warning-border)] bg-[var(--auth-warning)] px-3 py-2 text-xs text-[var(--auth-warning-text)]">{providerStatusError}</p>
            ) : null}
            {activeTab === 'login' ? (
              <>
                <form onSubmit={handleLoginSubmit} className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="login-identifier" className="text-sm text-[var(--auth-text)]">Email atau nomor WhatsApp</Label>
                    <Input
                      id="login-identifier"
                      type="text"
                      autoComplete="username"
                      placeholder="nama@email.com atau 08xxxxxxxxxx"
                      required
                      value={loginIdentifier}
                      onChange={(event) => setLoginIdentifier(event.target.value)}
                      className={authPlainInputClassName}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <Label htmlFor="login-password" className="text-sm text-[var(--auth-text)]">Kata sandi</Label>
                      <Link
                        href={loginIdentifier.includes('@') ? '/lupa-sandi?method=email' : '/lupa-sandi?method=whatsapp'}
                        onClick={() => onOpenChange(false)}
                        className="text-xs font-medium text-[var(--auth-link)] underline-offset-4 hover:text-[var(--auth-link-hover)] hover:underline"
                      >
                        Lupa kata sandi?
                      </Link>
                    </div>
                    <PasswordInput
                      id="login-password"
                      autoComplete="current-password"
                      required
                      value={loginPassword}
                      onChange={(event) => setLoginPassword(event.target.value)}
                      className={authPlainInputClassName}
                    />
                  </div>
                  {errorMessage && (
                    <p role="alert" className="rounded-md border border-[var(--auth-error-border)] bg-[var(--auth-error)] px-3 py-2 text-sm text-[var(--auth-error-text)]">
                      {errorMessage}
                    </p>
                  )}
                  {turnstileSiteKey && (
                    <div className="space-y-2">
                      <div id="auth-turnstile-widget" key={`login-${turnstileSiteKey}`} className="min-h-[65px]" />
                      {turnstileError && <p role="alert" className="text-xs text-[var(--auth-error-text)]">{turnstileError}</p>}
                    </div>
                  )}
                  <Button
                    type="submit"
                    disabled={isLoading}
                    className={authPrimaryButtonClassName}
                  >
                    {isLoading ? 'Memverifikasi…' : 'Masuk'}
                  </Button>
                </form>
                {googleEnabled ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLoading}
                    className="h-10 w-full rounded-md border-[var(--auth-secondary-border)] bg-transparent font-medium text-[var(--auth-secondary-text)] shadow-none hover:bg-[var(--auth-secondary-hover)] hover:text-[var(--auth-secondary-text)]"
                    onClick={() => void handleGoogleSignIn()}
                  >
                    <span aria-hidden="true" className="mr-2 font-bold text-blue-400">G</span>
                    {isLoading ? 'Menghubungkan…' : 'Masuk dengan Google'}
                  </Button>
                ) : null}
                <p className="text-center text-sm text-[var(--auth-muted)]">
                  Belum punya akun?{' '}
                  <button
                    type="button"
                    className="font-medium text-[var(--auth-link)] underline underline-offset-4 hover:text-[var(--auth-link-hover)]"
                    onClick={() => handleTabChange('register')}
                  >
                    Daftar
                  </button>
                </p>
              </>
            ) : (
              <>
                {!registrationCreated ? (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="reg-name" className="text-sm text-[var(--auth-text)]">Nama</Label>
                      <Input
                        id="reg-name"
                        autoComplete="name"
                        required
                        maxLength={100}
                        value={regName}
                        onChange={(event) => setRegName(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reg-email" className="text-sm text-[var(--auth-text)]">Email</Label>
                      <Input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={regEmail}
                        onChange={(event) => setRegEmail(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reg-phone" className="text-sm text-[var(--auth-text)]">WhatsApp</Label>
                      <Input
                        id="reg-phone"
                        type="tel"
                        autoComplete="tel"
                        placeholder="08xxxxxxxxxx"
                        required
                        value={regPhone}
                        onChange={(event) => setRegPhone(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reg-password" className="text-sm text-[var(--auth-text)]">Kata sandi</Label>
                      <PasswordInput
                        id="reg-password"
                        autoComplete="new-password"
                        minLength={8}
                        required
                        value={regPassword}
                        onChange={(event) => setRegPassword(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reg-password-confirm" className="text-sm text-[var(--auth-text)]">Konfirmasi kata sandi</Label>
                      <PasswordInput
                        id="reg-password-confirm"
                        autoComplete="new-password"
                        minLength={8}
                        required
                        value={confirmRegPassword}
                        onChange={(event) => setConfirmRegPassword(event.target.value)}
                        className={authPlainInputClassName}
                      />
                    </div>
                    <p className="rounded-md border border-[var(--auth-helper-border)] bg-[var(--auth-helper)] px-3 py-2 text-xs leading-relaxed text-[var(--auth-helper-text)]">
                      Nomor WhatsApp perlu diverifikasi sebelum transaksi. Akses member ditetapkan setelah persetujuan admin.
                    </p>
                    {errorMessage && (
                      <p role="alert" className="rounded-md border border-[var(--auth-error-border)] bg-[var(--auth-error)] px-3 py-2 text-sm text-[var(--auth-error-text)]">
                        {errorMessage}
                      </p>
                    )}
                    {turnstileSiteKey && (
                      <div className="space-y-2">
                        <div id="auth-turnstile-widget" key={`register-${turnstileSiteKey}`} className="min-h-[65px]" />
                        {turnstileError && <p role="alert" className="text-xs text-[var(--auth-error-text)]">{turnstileError}</p>}
                      </div>
                    )}
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className={authPrimaryButtonClassName}
                    >
                      {isLoading ? 'Membuat akun…' : 'Daftar'}
                    </Button>
                  </form>
                ) : otpSent ? (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    {registrationNotice && (
                      <p role="status" className="rounded-md border border-[var(--auth-warning-border)] bg-[var(--auth-warning)] px-3 py-2 text-sm text-[var(--auth-warning-text)]">
                        {registrationNotice}
                      </p>
                    )}
                    <p className="text-sm text-[var(--auth-muted)]">
                      Permintaan kode untuk {verifiedPhone} diproses; penerimaan WhatsApp belum dapat dipastikan. Jika kode tiba, masukkan 6 digitnya. Tunggu sebelum meminta kode baru.
                    </p>
                    <div className="grid gap-2">
                      <Label htmlFor="reg-phone-verify" className="text-sm text-[var(--auth-text)]">Nomor WhatsApp</Label>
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
                    <div className="grid gap-2">
                      <Label htmlFor="verification-code" className="text-sm text-[var(--auth-text)]">Kode verifikasi WhatsApp</Label>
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
                      <p role="alert" className="rounded-md border border-[var(--auth-error-border)] bg-[var(--auth-error)] px-3 py-2 text-sm text-[var(--auth-error-text)]">
                        {errorMessage}
                      </p>
                    )}
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className={authPrimaryButtonClassName}
                    >
                      {isLoading ? 'Memverifikasi…' : 'Verifikasi WhatsApp'}
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      disabled={isLoading}
                      className="h-auto w-full text-sm font-medium text-[var(--auth-link)] hover:text-[var(--auth-link-hover)]"
                      onClick={() => void sendRegistrationOtp()}
                    >
                      Kirim ulang kode
                    </Button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-[var(--auth-muted)]">
                      Akun sudah dibuat. Selesaikan Turnstile lalu kirim kode WhatsApp untuk melanjutkan verifikasi.
                    </p>
                    <div className="grid gap-2">
                      <Label htmlFor="reg-phone-retry" className="text-sm text-[var(--auth-text)]">Nomor WhatsApp</Label>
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
                      <p role="status" className="rounded-md border border-[var(--auth-warning-border)] bg-[var(--auth-warning)] px-3 py-2 text-sm text-[var(--auth-warning-text)]">
                        {registrationNotice}
                      </p>
                    )}
                    {errorMessage && (
                      <p role="alert" className="rounded-md border border-[var(--auth-error-border)] bg-[var(--auth-error)] px-3 py-2 text-sm text-[var(--auth-error-text)]">
                        {errorMessage}
                      </p>
                    )}
                    {turnstileSiteKey && (
                      <div className="space-y-2">
                        <div id="auth-turnstile-widget" key={`register-${turnstileSiteKey}`} className="min-h-[65px]" />
                        {turnstileError && <p role="alert" className="text-xs text-[var(--auth-error-text)]">{turnstileError}</p>}
                      </div>
                    )}
                    <Button
                      type="button"
                      disabled={isLoading}
                      className={authPrimaryButtonClassName}
                      onClick={() => void sendRegistrationOtp()}
                    >
                      {isLoading ? 'Mengirim kode…' : 'Kirim kode WhatsApp'}
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto w-full text-sm font-medium text-[var(--auth-link)] hover:text-[var(--auth-link-hover)]"
                      onClick={() => {
                        setLoginIdentifier(regEmail);
                        setLoginPassword(regPassword);
                        setActiveTab('login');
                      }}
                    >
                      Masuk dengan email
                    </Button>
                  </div>
                )}
                {googleEnabled ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLoading}
                    className="mt-4 h-10 w-full rounded-md border-[var(--auth-secondary-border)] bg-transparent font-medium text-[var(--auth-secondary-text)] shadow-none hover:bg-[var(--auth-secondary-hover)] hover:text-[var(--auth-secondary-text)]"
                    onClick={() => void handleGoogleSignIn()}
                  >
                    <span aria-hidden="true" className="mr-2 font-bold text-blue-400">G</span>
                    {isLoading ? 'Menghubungkan…' : 'Daftar dengan Google'}
                  </Button>
                ) : null}
                <p className="pt-1 text-center text-sm text-[var(--auth-muted)]">
                  Sudah punya akun?{' '}
                  <button
                    type="button"
                    className="font-medium text-[var(--auth-link)] underline underline-offset-4 hover:text-[var(--auth-link-hover)]"
                    onClick={() => handleTabChange('login')}
                  >
                    Masuk
                  </button>
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </DialogContent>
    </Dialog>
  );
}
