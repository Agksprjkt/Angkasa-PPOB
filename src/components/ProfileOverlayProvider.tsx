'use client';

import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import type { BeforeInstallPromptEvent } from '@/types/pwa';
import { Button } from '@/components/ui/button';
import { usePPOB } from '@/context/PPOBContext';
import { ProfileOverlayContext } from '@/context/ProfileOverlayContext';
import ProfileDrawer from '@/components/ProfileDrawer';
import AuthModal from '@/components/AuthModal';

export default function ProfileOverlayProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const { currentUser, authPending, role } = usePPOB();
  const [pushAvailable, setPushAvailable] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [promptVisible, setPromptVisible] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const clearInstallPrompt = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('appinstalled', clearInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('appinstalled', clearInstallPrompt);
    };
  }, []);

  async function installPwa() {
    if (installPrompt) {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
      return;
    }
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      window.alert('Untuk memasang aplikasi, pilih Bagikan lalu Tambahkan ke Layar Utama.');
    } else {
      window.alert('Aplikasi belum dapat dipasang dari browser ini. Coba Chrome atau Edge, lalu buka menu browser dan pilih Install aplikasi.');
    }
  }

  const toggleProfile = () => setIsProfileOpen((open) => !open);
  const closeProfile = () => setIsProfileOpen(false);

  useEffect(() => {
    if (authPending || !currentUser || !['user', 'agent'].includes(role)) return;
    let active = true;
    void fetch('/api/user/push-subscription', { cache: 'no-store' })
      .then(async (response) => response.ok ? await response.json() as { enabled: boolean; subscribed: boolean } : null)
      .then((data) => {
        if (!active || !data) return;
        setPushAvailable(data.enabled);
        setPushEnabled(data.subscribed);
        if (!data.enabled || data.subscribed) {
          setPromptVisible(false);
          return;
        }
        const key = `ppob-push-nudge:${currentUser.id}`;
        const lastDismissed = Number(window.localStorage.getItem(key) || 0);
        setPromptVisible(Date.now() - lastDismissed >= 7 * 24 * 60 * 60 * 1000);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [authPending, currentUser, role]);

  function dismissPushPrompt() {
    if (currentUser) window.localStorage.setItem(`ppob-push-nudge:${currentUser.id}`, String(Date.now()));
    setPromptVisible(false);
    setPushError('');
  }

  async function enablePushFromPrompt() {
    setPushBusy(true);
    setPushError('');
    try {
      if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
        throw new Error('Browser ini tidak mendukung notifikasi push.');
      }
      if (!window.isSecureContext) throw new Error('Notifikasi push memerlukan koneksi HTTPS.');
      if (Notification.permission === 'denied') throw new Error('Izin notifikasi diblokir. Ubah izin situs di pengaturan browser.');
      const settingsResponse = await fetch('/api/user/push-subscription', { cache: 'no-store' });
      const settings = await settingsResponse.json() as { enabled?: boolean; publicKey?: string };
      if (!settingsResponse.ok || !settings.enabled || !settings.publicKey) throw new Error('Notifikasi belum tersedia.');
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Izin notifikasi tidak diberikan.');
      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      const applicationServerKey = Uint8Array.from(
        atob(settings.publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - settings.publicKey.length % 4) % 4)),
        (char) => char.charCodeAt(0),
      );
      let subscription = await registration.pushManager.getSubscription();
      const existingKey = subscription?.options.applicationServerKey;
      const matches = Boolean(existingKey && new Uint8Array(existingKey).length === applicationServerKey.length && new Uint8Array(existingKey).every((byte, index) => byte === applicationServerKey[index]));
      if (subscription && !matches) {
        const deleted = await fetch('/api/user/push-subscription', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        if (!deleted.ok) throw new Error('Gagal memperbarui langganan notifikasi.');
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const saved = await fetch('/api/user/push-subscription', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON() }) });
      if (!saved.ok) {
        await subscription.unsubscribe();
        throw new Error(saved.status === 503 ? 'Notifikasi belum tersedia di server.' : 'Gagal mengaktifkan notifikasi.');
      }
      setPushEnabled(true);
      dismissPushPrompt();
    } catch (error) {
      setPushError(error instanceof Error ? error.message : 'Gagal mengaktifkan notifikasi.');
    } finally {
      setPushBusy(false);
    }
  }

  return (
    <ProfileOverlayContext.Provider value={{ toggleProfile, closeProfile }}>
      {children}
      <ProfileDrawer
        open={isProfileOpen}
        onOpenChange={setIsProfileOpen}
        onRequireAuth={() => {
          setIsProfileOpen(false);
          setIsAuthOpen(true);
        }}
        onInstallPwa={() => void installPwa()}
      />
      <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
      {promptVisible && !pushEnabled && pushAvailable && <aside role="dialog" aria-label="Aktifkan notifikasi" className="fixed inset-x-4 bottom-24 z-[80] mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:bottom-6 sm:right-6 sm:left-auto">
        <div className="flex gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><BellRing className="h-5 w-5" aria-hidden="true" /></span>
          <div><h2 className="font-semibold text-slate-900">Aktifkan notifikasi</h2><p className="mt-1 text-sm text-slate-600">Dapatkan kabar status transaksi dan promo langsung di perangkat.</p>{pushError && <p role="alert" className="mt-2 text-sm text-rose-700">{pushError}</p>}</div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={pushBusy} onClick={dismissPushPrompt}>Hiraukan</Button>
          <Button type="button" disabled={pushBusy} onClick={() => void enablePushFromPrompt()}>{pushBusy ? 'Mengaktifkan…' : 'Nyalakan'}</Button>
        </div>
      </aside>}
    </ProfileOverlayContext.Provider>
  );
}
