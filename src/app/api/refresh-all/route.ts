import { NextResponse } from 'next/server';
import { listCompanies } from '@/lib/db';
import { refreshCompany } from '@/lib/refresh';

/**
 * הריצה היומית: מחיר ודוחות לכל החברות, בלי מודל שפה, ורישום של מה שהשוק מתמחר היום.
 * מחזיר לכל חברה מה השתנה, כדי שהריצה תדע אם יצא דוח חדש שמצדיק קריאה מחדש של שיחת המשקיעים.
 */
export async function POST() {
  const out = [];
  for (const c of listCompanies()) {
    if (!c.data.statements) continue; // חברה בלי דוחות מה‑SEC (למשל חברת הדגמה)
    const before = c.data.statements.latest?.filed ?? c.data.statements.source.filed;
    const r = await refreshCompany(c.id);
    const st = r?.data?.statements;
    const after = st?.latest?.filed ?? st?.source.filed ?? before;
    const last = r?.data?.snapshots?.at(-1) ?? null;
    out.push({
      id: c.id,
      ticker: c.data.ticker,
      price: r?.quote?.price ?? null,
      newFiling: after !== before,
      latestFiled: after,
      managementCaseUpdatedAt: r?.data?.managementCase?.updatedAt ?? null,
      snapshot: last,
      errors: [r?.secError, r?.quoteError].filter(Boolean),
    });
  }
  return NextResponse.json({ companies: out });
}
