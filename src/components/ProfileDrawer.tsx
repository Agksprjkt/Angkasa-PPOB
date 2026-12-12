'use client';

import { X } from 'lucide-react';
import ProfileMenu from '@/components/ProfileMenu';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@/components/ui/drawer';

interface ProfileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequireAuth: () => void;
  onInstallPwa?: () => void;
}

export default function ProfileDrawer({
  open,
  onOpenChange,
  onRequireAuth,
  onInstallPwa,
}: ProfileDrawerProps) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      modal={false}
      swipeDirection="right"
    >
      <DrawerContent
        side="right"
        className="inset-y-0! h-dvh! max-h-none! w-[min(24rem,calc(100vw-1rem))]! rounded-l-2xl! rounded-r-none! border-y-0! border-r-0! p-0"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <DrawerTitle>Profil</DrawerTitle>
            <DrawerDescription>Kelola akun dan preferensi Anda.</DrawerDescription>
          </div>
          <DrawerClose
            aria-label="Tutup profil"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DrawerClose>
        </div>
        <ProfileMenu
          onRequireAuth={onRequireAuth}
          onNavigate={() => onOpenChange(false)}
          onInstallPwa={onInstallPwa}
        />
      </DrawerContent>
    </Drawer>
  );
}
