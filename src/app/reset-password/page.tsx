import { Suspense } from 'react';
import { EmailPasswordResetForm } from '@/components/RecoveryFlow';

export const metadata = { title: 'Atur ulang kata sandi' };

export default function EmailPasswordResetPage() {
  return (
    <Suspense fallback={null}>
      <EmailPasswordResetForm />
    </Suspense>
  );
}
