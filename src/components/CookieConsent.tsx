'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cookie } from 'lucide-react';

// From Uiverse.io by Yaya12085 - https://uiverse.io/Yaya12085/silly-skunk-16
// MIT License, Copyright (c) Yaya12085 (Yaya Mohamed)

const consentStorageKey = 'payku-cookie-consent-v1';
export const openCookiePreferencesEventName = 'payku:open-cookie-preferences';
type ConsentChoice = 'essential' | 'accepted';

export default function CookieConsent() {
  const [isVisible, setIsVisible] = useState(false);
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      try {
        const savedChoice = window.localStorage.getItem(consentStorageKey);
        if (savedChoice !== 'essential' && savedChoice !== 'accepted') {
          setIsVisible(true);
        }
      } catch (error) {
        console.error('[COOKIE_CONSENT_READ_FAILED]', error);
        setStorageError('Pilihan persetujuan tidak dapat dibaca dari browser. Periksa pengaturan penyimpanan browser Anda.');
        setIsVisible(true);
      }
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    const openPreferences = () => setIsVisible(true);
    window.addEventListener(openCookiePreferencesEventName, openPreferences);
    return () => window.removeEventListener(openCookiePreferencesEventName, openPreferences);
  }, []);

  const saveChoice = (choice: ConsentChoice) => {
    try {
      window.localStorage.setItem(consentStorageKey, choice);
      setStorageError('');
      setIsVisible(false);
    } catch (error) {
      console.error('[COOKIE_CONSENT_SAVE_FAILED]', error);
      setStorageError('Pilihan belum dapat disimpan. Izinkan penyimpanan situs di browser, lalu coba lagi.');
    }
  };

  if (!isVisible) return null;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-description"
      className="fixed inset-x-3 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-[90] mx-auto w-[min(100%-1.5rem,24rem)] rounded-xl border border-slate-200 bg-white p-4 shadow-[20px_20px_30px_rgba(15,23,42,0.08)] sm:inset-x-6 sm:bottom-[calc(7.75rem+env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-2 text-slate-900">
        <Cookie className="h-5 w-5 text-blue-700" aria-hidden="true" />
        <h2 id="cookie-consent-title" className="text-sm font-semibold">
          Cookie dan penyimpanan browser
        </h2>
      </div>
      <p id="cookie-consent-description" className="mt-4 text-sm leading-5 text-slate-600">
        Kami menggunakan cookie esensial untuk login, sesi, dan keamanan. Saat ini kami tidak menggunakan cookie analitik atau iklan.
        <Link href="/legal/kebijakan-privasi" className="ml-1 text-blue-700 hover:underline">
          Baca kebijakan privasi
        </Link>.
      </p>
      {storageError && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {storageError}
        </p>
      )}
      <div className="mt-4 flex shrink-0 items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => saveChoice('essential')}
          className="text-left text-xs leading-4 text-slate-800 underline transition-colors duration-300 hover:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          Hanya cookie esensial
        </button>
        <button
          type="button"
          onClick={() => saveChoice('accepted')}
          className="min-h-10 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium leading-4 text-white transition-colors duration-150 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          Setuju
        </button>
      </div>
    </aside>
  );
}
