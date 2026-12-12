'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthModal from '@/components/AuthModal';
import BottomNav from '@/components/BottomNav';
import DepositModal from '@/components/DepositModal';
import Header from '@/components/Header';
import ProfileMenu from '@/components/ProfileMenu';
import { usePPOB } from '@/context/PPOBContext';

interface ProfileScreenProps {
  onClose?: () => void;
}

export default function ProfileScreen({ onClose }: ProfileScreenProps) {
  const router = useRouter();
  const { isGuest, authPending } = usePPOB();
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isDepositOpen, setIsDepositOpen] = useState(false);

  const openDeposit = () => {
    if (isGuest || authPending) {
      setIsAuthOpen(true);
      return;
    }
    setIsDepositOpen(true);
  };

  const navigate = (path: string) => {
    onClose?.();
    router.push(path);
  };

  return (
    <div className="min-h-0 flex-1 bg-slate-50 font-sans text-slate-900">
      <Header
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenDeposit={openDeposit}
        showDesktopNavigation={false}
        mobileBack
        onBack={onClose}
        backFallback="/"
      />
      <main className="mx-auto w-full max-w-2xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pt-8 lg:pb-8">
        <div className="mb-2 px-4">
          <h1 className="text-xl font-bold tracking-tight text-slate-950">Profil</h1>
          <p className="mt-1 text-sm text-slate-500">Akun, keamanan, dan preferensi Anda.</p>
        </div>
        <ProfileMenu
          onRequireAuth={() => setIsAuthOpen(true)}
          onNavigate={onClose}
        />
      </main>
      <BottomNav
        activeTab="account"
        setActiveTab={() => {}}
        onOpenHome={() => navigate('/')}
        onOpenPromo={() => navigate('/promo')}
        onOpenOrders={() => navigate('/cek-pesanan')}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenDeposit={openDeposit}
        className="lg:hidden"
      />
      <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
      <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />
    </div>
  );
}
