import { headers } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import CustomerDashboard from '@/components/CustomerDashboard';
import DashboardWorkspace from '@/components/DashboardWorkspace';
import { agentDashboardNavigation } from '@/lib/agent-dashboard-navigation';
import { getAuth } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function AgentPage() {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });

  if (!session) redirect('/');
  if (session.user.role !== 'agent') forbidden();

  return (
    <DashboardWorkspace
      label="Ringkasan"
      userName={session.user.name}
      navigation={agentDashboardNavigation}
    >
      <CustomerDashboard userName={session.user.name} />
    </DashboardWorkspace>
  );
}
