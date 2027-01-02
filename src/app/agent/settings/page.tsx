import { headers } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import AgentReceiptSettings from '@/components/AgentReceiptSettings';
import CustomerAccountSettings from '@/components/CustomerAccountSettings';
import DashboardWorkspace from '@/components/DashboardWorkspace';
import { agentDashboardNavigation } from '@/lib/agent-dashboard-navigation';
import { getAuth } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function AgentSettingsPage() {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });

  if (!session) redirect('/');
  if (session.user.role !== 'agent') forbidden();

  return (
    <DashboardWorkspace
      label="Pengaturan"
      userName={session.user.name}
      navigation={agentDashboardNavigation}
    >
      <div className="space-y-5">
        <CustomerAccountSettings
          initialName={session.user.name}
          email={session.user.email}
          emailVerified={session.user.emailVerified}
          initialPhone={session.user.phoneNumber ?? ''}
          phoneVerified={session.user.phoneNumberVerified ?? false}
        />
        <AgentReceiptSettings />
      </div>
    </DashboardWorkspace>
  );
}
