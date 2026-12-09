'use client';

import { useCallback, useRef, useState } from 'react';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';

interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
}

// Replaces window.confirm without making every caller own dialog state: the
// caller awaits a boolean and keeps its existing control flow, while the hook
// owns the single dialog instance.
export function useConfirmDialog() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmRequest) => {
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setRequest(next);
    });
  }, []);

  const settle = useCallback((confirmed: boolean) => {
    resolver.current?.(confirmed);
    resolver.current = null;
    setRequest(null);
  }, []);

  const dialog = (
    <ConfirmationDialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
      title={request?.title ?? ''}
      description={request?.description ?? ''}
      confirmLabel={request?.confirmLabel ?? 'Hapus'}
      onConfirm={() => settle(true)}
    />
  );

  return { confirm, dialog };
}
