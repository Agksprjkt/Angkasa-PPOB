'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';

export const AuthModal = dynamic(() => import('./AuthModal'), { ssr: false });
export const DepositModal = dynamic(() => import('./DepositModal'), { ssr: false });
export const DirectOrderModal = dynamic(() => import('./DirectOrderModal'), { ssr: false });

export function useDeferredModal() {
  const [open, setOpen] = useState<boolean | null>(null);
  return [open === true, setOpen, open !== null] as const;
}
