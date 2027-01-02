import { notFound } from 'next/navigation';
import { isLegalDocumentId } from '@/lib/legal-content';
import LegalDocumentPage from '@/components/LegalDocumentPage';

export default async function LegalDocumentRoute({
  params,
}: {
  params: Promise<{ document: string }>;
}) {
  const { document } = await params;
  if (!isLegalDocumentId(document)) notFound();
  return <LegalDocumentPage documentId={document} />;
}
