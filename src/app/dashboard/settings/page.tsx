import { headers } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import CustomerAccountSettings from '@/components/CustomerAccountSettings';
import DashboardWorkspace from '@/components/DashboardWorkspace';
import { customerDashboardNavigation } from '@/lib/customer-dashboard-navigation';
import { getAuth } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function CustomerSettingsPage() {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });

  if (!session) redirect('/');
  if (session.user.role === 'admin') redirect('/admin');
  if (session.user.role === 'agent') redirect('/agent');
  if (session.user.role !== 'user') forbidden();

  return (
    <DashboardWorkspace
      label="Pengaturan"
      userName={session.user.name}
      navigation={customerDashboardNavigation}
    >
      <CustomerAccountSettings
        initialName={session.user.name}
        email={session.user.email}
        emailVerified={session.user.emailVerified}
        initialPhone={session.user.phoneNumber ?? ''}
        phoneVerified={session.user.phoneNumberVerified ?? false}
      />
    </DashboardWorkspace>
  );
}
