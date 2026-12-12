'use client';

import { useState } from 'react';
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

  const toggleProfile = () => setIsProfileOpen((open) => !open);
  const closeProfile = () => setIsProfileOpen(false);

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
      />
      <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
    </ProfileOverlayContext.Provider>
  );
}
