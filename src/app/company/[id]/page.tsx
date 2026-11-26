import { notFound } from 'next/navigation';
import CompanyEditor from '@/components/CompanyEditor';
import { getCompany } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const rec = Number.isInteger(id) ? getCompany(id) : null;
  if (!rec) notFound();
  return <CompanyEditor id={rec.id} initial={rec.data} />;
}
