'use client';

import { createContext, useContext } from 'react';

interface ProfileOverlayContextValue {
  toggleProfile: () => void;
  closeProfile: () => void;
}

export const ProfileOverlayContext =
  createContext<ProfileOverlayContextValue | null>(null);

export function useProfileOverlay() {
  const context = useContext(ProfileOverlayContext);
  if (!context) {
    throw new Error('useProfileOverlay must be used within ProfileOverlayProvider');
  }
  return context;
}
