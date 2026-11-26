import type { HomeRow } from '@/components/HomeScreen';
import HomeViews from '@/components/HomeViews';
import NewCompanyForm from '@/components/NewCompanyForm';
import { listCompanies } from '@/lib/db';
import { ensureDrivers } from '@/lib/defaults';
import { sectorOf } from '@/lib/sector';
import { threeValuations } from '@/lib/three';

export const dynamic = 'force-dynamic';

export default function Home() {
  const rows: HomeRow[] = listCompanies().map((c) => {
    const data = ensureDrivers(c.data);
    const t = threeValuations(data);
    return {
      id: c.id,
      ticker: data.ticker,
      name: data.name,
      sector: sectorOf(data.sector, data.statements?.source.industry),
      held: !!data.held,
      price: data.market.price > 0 ? data.market.price : null,
      impliedGrowth: t?.market.growth ?? null,
      marketMultiple: t?.market.multiple ?? null,
      financials: t?.financials.perShare ?? null,
      management: t?.management.perShare ?? null,
      managementRead: t?.management.status === 'ok',
      mine: t?.mine?.perShare ?? null,
      mineSet: !!t?.mine,
      hasData: !!t,
      running: (data.requests ?? []).some((r) => r.status === 'queued' || r.status === 'running'),
    };
  });

  return (
    <>
      {rows.length === 0 ? (
        <div className="card"><p className="muted">עדיין אין חברות. חפש את הראשונה למעלה.</p></div>
      ) : (
        <HomeViews rows={rows} />
      )}

      <details className="raw-tables">
        <summary>הוספה ידנית של חברה שאינה מדווחת ל‑SEC</summary>
        <div className="card">
          <NewCompanyForm />
        </div>
      </details>
    </>
  );
}
