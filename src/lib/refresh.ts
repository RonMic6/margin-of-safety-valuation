import { getCompany, mutateCompany } from './db';
import { ensureDrivers } from './defaults';
import { seedMultiple } from './market';
import { fetchHistory, fetchQuote } from './quote';
import { recordSnapshot } from './snapshot';
import { SecError, fetchStatements, resolveCik } from './sec';
import { applyStatements } from './statements';
import type { CompanyData } from './types';

export interface RefreshResult {
  ok: boolean;
  data: CompanyData | null;
  sec: { fy: number; form: string; filed: string } | null;
  secError: string | null;
  quote: { price: number; asOf: string } | null;
  quoteError: string | null;
}

/**
 * רענון מלא בלי מודל שפה: דוחות מה‑SEC (שנתי, תזרים, היסטוריה, רבעון אחרון) ומחיר שוק.
 * כל חלק עצמאי: אם אחד נכשל, השני עדיין נשמר והתוצאה מפרטת מה הצליח.
 */
export async function refreshCompany(id: number, cik?: number): Promise<RefreshResult | null> {
  const rec = getCompany(id);
  if (!rec) return null;

  const [secResult, quote, history] = await Promise.all([
    (async () => {
      try {
        const resolved = cik ?? (await resolveCik(rec.data.statements ? String(rec.data.statements.source.cik) : rec.data.ticker));
        return { st: await fetchStatements(resolved, rec.data.adrRatio ?? 1), error: null as string | null };
      } catch (e) {
        return { st: null, error: e instanceof SecError ? e.message : 'הייבוא מה‑SEC נכשל.' };
      }
    })(),
    fetchQuote(rec.data.ticker),
    fetchHistory(rec.data.ticker),
  ]);

  const filedOf = (st?: CompanyData['statements']) => (st ? (st.latest?.filed ?? st.source.filed) : null);
  const data = mutateCompany(id, (d) => {
    let out = secResult.st ? seedMultiple(ensureDrivers(applyStatements(d, secResult.st))) : d;
    if (quote) out = { ...out, market: { ...out.market, price: quote.price, asOf: quote.asOf } };
    // דוח חדש אצל חברה שהשיחה שלה כבר נקראה: היא חוזרת לתור, כי ייתכן שההנהלה עדכנה את התחזית
    const before = filedOf(d.statements), after = filedOf(out.statements);
    if (d.managementCase && before && after && after !== before) out = { ...out, analysis: { status: 'pending', requestedAt: new Date().toISOString() } };
    return recordSnapshot({ ...out, refreshedAt: new Date().toISOString() }, history);
  });

  return {
    ok: !!secResult.st || !!quote,
    data,
    sec: secResult.st ? secResult.st.source : null,
    secError: secResult.error,
    quote,
    quoteError: quote ? null : 'מחיר השוק לא התקבל. אפשר להזין אותו ידנית.',
  };
}
