'use client';

import { useState } from 'react';
import { ProfileOverlayContext } from '@/context/ProfileOverlayContext';
import ProfileDrawer from '@/components/ProfileDrawer';

export default function ProfileOverlayProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const toggleProfile = () => setIsProfileOpen((open) => !open);
  const closeProfile = () => setIsProfileOpen(false);

  return (
    <ProfileOverlayContext.Provider value={{ toggleProfile, closeProfile }}>
      {children}
      <ProfileDrawer
        open={isProfileOpen}
        onOpenChange={setIsProfileOpen}
        onRequireAuth={() => setIsProfileOpen(false)}
      />
    </ProfileOverlayContext.Provider>
  );
}
