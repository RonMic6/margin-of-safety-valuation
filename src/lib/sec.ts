import { fetchQuote } from './quote';
import { parseInstance } from './xbrl';
import type { BalanceData, CashFlowData, ClaimTier, DilutiveInstrument, FactRef, HistoryRow, NamedValue, Statements } from './types';

// נתוני XBRL רשמיים מה‑SEC (companyfacts). אלה המספרים שהחברה עצמה דיווחה, וכל אחד מהם נושא את הסעיף,
// ההגשה והתקופה שמהם נלקח, כדי שאפשר יהיה להציג סימוכין לכל מספר באתר.

interface Fact {
  end: string;
  start?: string;
  val: number;
  accn: string;
  fy: number;
  fp: string;
  form: string;
  filed: string;
}
interface Concept {
  label?: string;
  description?: string;
  units: Record<string, Fact[]>;
}
interface CompanyFacts {
  cik: number;
  entityName: string;
  facts: Record<string, Record<string, Concept>>;
}

const USER_AGENT = process.env.SEC_USER_AGENT || 'MarginOfSafety/0.1 (personal research tool)';
const M = 1e6;

export class SecError extends Error {}

async function secFetch(url: string): Promise<Response> {
  return fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, cache: 'no-store' });
}

/** טיקר או מספר CIK → CIK, דרך נקודת ההשלמה האוטומטית של חיפוש החברות ב‑EDGAR. */
export async function resolveCik(query: string): Promise<number> {
  const q = query.trim().toUpperCase();
  if (/^\d{1,10}$/.test(q)) return Number(q);
  const res = await secFetch(`https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(q.replace(/\./g, '-'))}`);
  if (!res.ok) throw new SecError(`חיפוש הטיקר ב‑SEC נכשל (שגיאה ${res.status}). אפשר להזין מספר CIK במקום.`);
  const body = (await res.json()) as { hits?: { hits?: { _id: string; _source: { entity: string; tickers?: string } }[] } };
  const hits = body.hits?.hits ?? [];
  const tickersOf = (t?: string) => (t ?? '').split(',').map((x) => x.trim().toUpperCase().replace(/[.\-]/g, ''));
  const hit = hits.find((h) => tickersOf(h._source.tickers).includes(q.replace(/[.\-]/g, '')));
  if (!hit) {
    const near = hits.filter((h) => h._source.tickers).slice(0, 3).map((h) => h._source.entity).join(' · ');
    throw new SecError(`הטיקר ${q} לא נמצא ב‑SEC.${near ? ` אולי התכוונת ל: ${near}` : ''}`);
  }
  return Number(hit._id);
}

/** חיפוש חברות ציבוריות לפי שם או טיקר. מוחזרות רק ישויות שיש להן טיקר, עם הטיקר הראשי שלהן. */
export async function searchCompanies(query: string): Promise<{ cik: number; name: string; ticker: string }[]> {
  const res = await secFetch(`https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(query.trim().replace(/\./g, '-'))}`);
  if (!res.ok) throw new SecError(`חיפוש החברות ב‑SEC נכשל (שגיאה ${res.status}).`);
  const body = (await res.json()) as { hits?: { hits?: { _id: string; _source: { entity: string; tickers?: string } }[] } };
  return (body.hits?.hits ?? [])
    .filter((h) => h._source.tickers)
    .map((h) => ({
      cik: Number(h._id),
      // שם הישות מגיע עם הטיקרים בסוגריים, למשל "Apple Inc. (AAPL)"
      name: h._source.entity.replace(/\s*\([^)]*\)\s*$/, ''),
      ticker: h._source.tickers!.split(',')[0].trim(),
    }));
}

/** האם הוגדרה כתובת קשר לפניות ל‑SEC. בלעדיה אתר ה‑SEC (www.sec.gov) חוסם בקשות אוטומטיות, ונשאר רק המאגר המסוכם. */
export const hasSecContact = () => /@/.test(process.env.SEC_USER_AGENT ?? '');

const PERIODIC = /^(10-K|10-Q|20-F|40-F|6-K)(\/A)?$/;

interface Submissions {
  sicDescription?: string;
  filings: { recent: { accessionNumber: string[]; form: string[]; filingDate: string[]; reportDate: string[]; primaryDocument: string[]; isXBRL: number[] } };
}

/** מוצא בהגשה את קובץ ה‑instance של XBRL ומחזיר את העובדות שבו. null אם אין או שהגישה נחסמה. */
async function readFilingFacts(cik: number, f: { accn: string; form: string; filed: string }) {
  const folder = `https://www.sec.gov/Archives/edgar/data/${cik}/${f.accn.replace(/-/g, '')}`;
  const idx = await secFetch(`${folder}/index.json`);
  if (!idx.ok) return null;
  const items = ((await idx.json()) as { directory: { item: { name: string }[] } }).directory.item.map((i) => i.name);
  const name = items.find((n) => n.endsWith('_htm.xml')) ?? items.find((n) => /\.xml$/.test(n) && !/(_cal|_def|_lab|_pre)\.xml$|FilingSummary\.xml$/.test(n));
  if (!name) return null;
  const res = await fetch(`${folder}/${name}`, { headers: { 'User-Agent': USER_AGENT }, cache: 'no-store' });
  return res.ok ? parseInstance(await res.text(), f) : null;
}

/** מוסיף ל‑companyfacts עובדות מהגשות שעוד לא נכנסו אליו. עובדה קיימת לאותה תקופה ויחידה לא נדרסת, אלא נוספת לצידה (וההגשה המאוחרת גוברת בבחירה). */
function mergeFacts(json: CompanyFacts, add: ReturnType<typeof parseInstance>) {
  for (const [ns, tags] of Object.entries(add)) {
    const nsObj = (json.facts[ns] ??= {});
    for (const [tag, units] of Object.entries(tags)) {
      const c = (nsObj[tag] ??= { units: {} });
      for (const [unit, facts] of Object.entries(units)) (c.units[unit] ??= []).push(...facts);
    }
  }
}

export async function fetchStatements(cik: number, adrRatio = 1): Promise<Statements> {
  const padded = String(cik).padStart(10, '0');
  const [res, sub] = await Promise.all([
    secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`),
    secFetch(`https://data.sec.gov/submissions/CIK${padded}.json`).catch(() => null),
  ]);
  if (res.status === 404) throw new SecError(`לא נמצאו נתונים ל‑CIK ${cik}.`);
  if (!res.ok) throw new SecError(`ה‑SEC החזיר שגיאה ${res.status}.`);
  const json = (await res.json()) as CompanyFacts;
  const subJson = sub?.ok ? ((await sub.json().catch(() => null)) as Submissions | null) : null;

  // הגשות תקופתיות עם XBRL שמכסות תקופה מאוחרת יותר ממה שיש במאגר המסוכם: המאגר מפגר אחריהן
  const known = new Set(Object.values(json.facts ?? {}).flatMap((ns) => Object.values(ns).flatMap((c) => Object.values(c.units).flat().map((f) => f.accn))));
  const lastEnd = Object.values(json.facts ?? {})
    .flatMap((ns) => [ns.Assets, ns.Revenues, ns.Revenue].filter(Boolean))
    .flatMap((c) => Object.values(c!.units).flat())
    .reduce((mx, f) => (f.end > mx ? f.end : mx), '');
  const r = subJson?.filings.recent;
  const newer = r
    ? r.accessionNumber
        .map((accn, i) => ({ accn, form: r.form[i], filed: r.filingDate[i], reportDate: r.reportDate[i], doc: r.primaryDocument[i], xbrl: r.isXBRL[i] }))
        .filter((f) => f.xbrl && PERIODIC.test(f.form) && !known.has(f.accn) && f.reportDate > lastEnd)
        .sort((a, b) => (a.reportDate < b.reportDate ? 1 : -1))
        .slice(0, 3)
    : [];
  const read: typeof newer = [];
  if (newer.length && hasSecContact()) {
    for (const f of newer) {
      try {
        const facts = await readFilingFacts(cik, f);
        if (facts) {
          mergeFacts(json, facts);
          read.push(f);
        }
      } catch {
        /* ההגשה הזו לא נקראה; נשארים עם המאגר */
      }
    }
  }

  // חברה שמדווחת במטבע אחר: הכול מומר לדולר בשער של היום, כי המניה בארה"ב נסחרת בדולר
  const currency = reportingCurrency(json);
  let fxRate = 1;
  if (currency !== 'USD') {
    const fx = await fetchQuote(`${currency}USD=X`);
    if (!fx) throw new SecError(`החברה מדווחת ב‑${currency}, ושער ההמרה לדולר לא התקבל. נסה שוב.`);
    fxRate = fx.price;
  }
  const st = parseCompanyFacts(json, fxRate, adrRatio);

  if (subJson && r) {
    if (subJson.sicDescription) st.source.industry = subJson.sicDescription;
    // שם המסמך הראשי בכל הגשה, כדי לקשר לדוח האינטראקטיבי
    const docOf = (accn?: string) => (accn ? r.primaryDocument[r.accessionNumber.indexOf(accn)] : undefined);
    st.source.doc = docOf(st.source.accession);
    if (st.latest) st.latest.doc = docOf(st.latest.accession);
  }
  const missing = newer.filter((f) => !read.includes(f));
  if (read.length) st.source.directFilings = read.map(({ accn, form, filed, reportDate }) => ({ accn, form, filed, reportDate }));
  if (missing.length) st.source.missingFilings = missing.map(({ accn, form, filed, reportDate }) => ({ accn, form, filed, reportDate }));
  return st;
}

const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
const ANNUAL_FORMS = new Set(['10-K', '10-K/A', '20-F', '20-F/A', '40-F', '40-F/A']);
const isAnnual = (f: Fact) => ANNUAL_FORMS.has(f.form);

const REVENUE = ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet'];
const COST = ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold', 'CostOfServices'];
const NET_INCOME = ['NetIncomeLossAvailableToCommonStockholdersBasic', 'NetIncomeLoss', 'ProfitLoss'];
const PROFIT = ['ProfitLoss', 'NetIncomeLoss'];
const INTEREST = ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt'];
const TAXES = ['IncomeTaxExpenseBenefit'];
const DA = ['DepreciationDepletionAndAmortization', 'DepreciationAndAmortization', 'DepreciationAmortizationAndAccretionNet'];
const CFO = ['NetCashProvidedByUsedInOperatingActivities'];


/**
 * חברות זרות שמדווחות לפי IFRS (טופס 20-F או 40-F) משתמשות בשמות סעיפים אחרים.
 * המפה מתרגמת כל סעיף שהקוד מבקש בשמו האמריקאי לסעיפים המקבילים ב‑IFRS, לפי סדר עדיפות.
 */
const IFRS: Record<string, string[]> = {
  Revenues: ['Revenue', 'RevenueFromContractsWithCustomers'],
  CostOfRevenue: ['CostOfSales'],
  NetIncomeLoss: ['ProfitLossAttributableToOwnersOfParent', 'ProfitLoss'],
  ProfitLoss: ['ProfitLoss'],
  InterestExpense: ['FinanceCosts', 'InterestExpense'],
  IncomeTaxExpenseBenefit: ['IncomeTaxExpenseContinuingOperations'],
  DepreciationDepletionAndAmortization: ['DepreciationAndAmortisationExpense', 'AdjustmentsForDepreciationAndAmortisationExpense', 'DepreciationAmortisationAndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss'],
  Depreciation: ['DepreciationExpense', 'AdjustmentsForDepreciationExpense'],
  AmortizationOfIntangibleAssets: ['AmortisationExpense', 'AdjustmentsForAmortisationExpense'],
  NetCashProvidedByUsedInOperatingActivities: ['CashFlowsFromUsedInOperatingActivities'],
  OperatingIncomeLoss: ['ProfitLossFromOperatingActivities'],
  SellingGeneralAndAdministrativeExpense: ['SellingGeneralAndAdministrativeExpense', 'AdministrativeExpense'],
  ResearchAndDevelopmentExpense: ['ResearchAndDevelopmentExpense'],
  Assets: ['Assets'],
  LiabilitiesAndStockholdersEquity: ['EquityAndLiabilities'],
  CashAndCashEquivalentsAtCarryingValue: ['CashAndCashEquivalents'],
  AccountsReceivableNetCurrent: ['TradeAndOtherCurrentReceivables', 'CurrentTradeReceivables'],
  InventoryNet: ['Inventories'],
  PropertyPlantAndEquipmentNet: ['PropertyPlantAndEquipment'],
  Goodwill: ['Goodwill'],
  IntangibleAssetsNetExcludingGoodwill: ['IntangibleAssetsOtherThanGoodwill'],
  EquityMethodInvestments: ['InvestmentsAccountedForUsingEquityMethod'],
  StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest: ['Equity'],
  StockholdersEquity: ['EquityAttributableToOwnersOfParent'],
  Liabilities: ['Liabilities'],
  LongTermDebt: ['Borrowings'],
  LongTermDebtNoncurrent: ['NoncurrentPortionOfNoncurrentBorrowings', 'LongtermBorrowings'],
  LongTermDebtCurrent: ['CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings', 'ShorttermBorrowings', 'CurrentPortionOfLongtermBorrowings'],
  OperatingLeaseLiability: ['LeaseLiabilities'],
  MinorityInterest: ['NoncontrollingInterests'],
  WeightedAverageNumberOfSharesOutstandingBasic: ['WeightedAverageShares'],
  WeightedAverageNumberOfDilutedSharesOutstanding: ['AdjustedWeightedAverageShares'],
  PaymentsToAcquirePropertyPlantAndEquipment: ['PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'],
  PaymentsToAcquireSoftware: ['PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities'],
  PaymentsToAcquireBusinessesNetOfCashAcquired: ['CashFlowsUsedInObtainingControlOfSubsidiariesOrOtherBusinessesClassifiedAsInvestingActivities'],
  PaymentsOfDividends: ['DividendsPaidClassifiedAsFinancingActivities', 'DividendsPaid'],
  PaymentsForRepurchaseOfCommonStock: ['PaymentsToAcquireOrRedeemEntitysShares'],
  ProceedsFromIssuanceOfLongTermDebt: ['ProceedsFromBorrowingsClassifiedAsFinancingActivities'],
  RepaymentsOfLongTermDebt: ['RepaymentsOfBorrowingsClassifiedAsFinancingActivities'],
  ShareBasedCompensation: ['AdjustmentsForSharebasedPayments'],
  CashAndCashEquivalentsPeriodIncreaseDecrease: ['IncreaseDecreaseInCashAndCashEquivalents'],
  IncomeLossFromEquityMethodInvestments: ['ShareOfProfitLossOfAssociatesAndJointVenturesAccountedForUsingEquityMethod'],
};

/** המטבע שבו החברה מדווחת, לפי יחידת המדידה של סך הנכסים. */
export function reportingCurrency(json: CompanyFacts): string {
  const assets = json.facts?.['us-gaap']?.Assets ?? json.facts?.['ifrs-full']?.Assets;
  const unit = assets ? Object.keys(assets.units)[0] : 'USD';
  return /^[A-Z]{3}$/.test(unit) ? unit : 'USD';
}

type Mode = 'instant' | 'year' | 'ytd';
interface Hit {
  val: number;
  tag: string;
  fact: Fact;
}

/** fxRate: כמה דולרים שווה יחידה אחת של מטבע הדיווח. 1 לחברה שמדווחת בדולר. */
/** adrRatio: כמה מניות רגילות מייצגת מניה אחת שנסחרת בארה"ב (ADR). מספרי המניות מחולקים בו, כדי שיתאימו למחיר. */
export function parseCompanyFacts(json: CompanyFacts, fxRate = 1, adrRatio = 1): Statements {
  const usGaap = json.facts?.['us-gaap'];
  // חברה שעברה מ‑IFRS ל‑US-GAAP מחזיקה את שתי הטקסונומיות; קובעת זו שבה דווח הדוח השנתי האחרון
  const lastAnnual = (ns: string) =>
    Object.values(json.facts?.[ns]?.Assets?.units ?? {}).flat().filter(isAnnual).reduce((mx, f) => (f.end > mx ? f.end : mx), '');
  const ifrs = !!json.facts?.['ifrs-full'] && (!usGaap || lastAnnual('ifrs-full') > lastAnnual('us-gaap'));
  if (!usGaap && !ifrs) throw new SecError('לחברה אין נתונים כספיים מובנים ב‑SEC, לא לפי US-GAAP ולא לפי IFRS.');
  const currency = reportingCurrency(json);

  /** הסעיף בפועל: בשמו האמריקאי, או המקבילה הראשונה שלו ב‑IFRS שיש לה נתונים. */
  const resolve = (tag: string, ns = 'us-gaap'): { name: string; c: Concept } | undefined => {
    if (ns !== 'us-gaap' || !ifrs) {
      const c = json.facts[ns]?.[tag];
      return c ? { name: tag, c } : undefined;
    }
    for (const name of IFRS[tag] ?? []) {
      const c = json.facts['ifrs-full']?.[name];
      if (c) return { name, c };
    }
    return undefined;
  };
  const concept = (tag: string, ns = 'us-gaap'): Concept | undefined => resolve(tag, ns)?.c;
  const all = (tag: string, ns = 'us-gaap'): Fact[] => {
    const c = concept(tag, ns);
    if (!c) return [];
    const [unit, facts] = Object.entries(c.units)[0];
    // סכומים במטבע זר (וגם סכום למניה, כמו EUR/shares) מומרים לדולר; מספרי מניות לא
    const money = /^[A-Z]{3}(\/|$)/.test(unit);
    const k = (money && !unit.startsWith('USD') ? fxRate : 1) * (unit === 'shares' ? 1 / adrRatio : unit.endsWith('/shares') ? adrRatio : 1);
    return k === 1 ? facts : facts.map((f) => ({ ...f, val: f.val * k }));
  };

  // מנפיק זר בלי 10-K/10-Q. חברות קנדיות (40-F) מגישות לעיתים את הדוחות עצמם כנספח ל‑6-K, ולכן אצלן גם 6-K נחשב.
  // אצלן גם נבחרת תמיד ההגשה האחרונה לכל תקופה: תיקון (6-K/A) מחליף טעות בהגשה המקורית, למשל סכומים שתויגו פי 1,000.
  const foreign = ![...all('Assets'), ...all(CFO[0])].some((f) => f.form.startsWith('10-'));
  const annual = (f: Fact) => isAnnual(f) || (foreign && f.form.startsWith('6-K'));
  const yearLong = (f: Fact) => !!f.start && days(f.start, f.end) > 340 && days(f.start, f.end) < 385;

  /** העובדה שמתאימה לתאריך ולסוג התקופה, מהתג הראשון ברשימה שיש לו נתון. בין כפילויות נבחרת ההגשה האחרונה. */
  const find = (endDate: string, mode: Mode, tags: string[]): Hit | null => {
    for (const tag of tags) {
      const c = all(tag).filter((f) => {
        if (f.end !== endDate) return false;
        if (mode === 'instant') return !f.start;
        if (!f.start) return false;
        const d = days(f.start, f.end);
        return mode === 'year' ? d > 340 && d < 385 : d < 340;
      });
      if (!c.length) continue;
      // מצטבר מתחילת השנה: התקופה הארוכה ביותר שמסתיימת בתאריך
      // לנתון שנתי מעדיפים את הדוח השנתי עצמו על פני מספר השוואה שמופיע בדוח רבעוני מאוחר יותר,
      // כדי שהסימוכין יובילו ל‑10-K ולביאורים שלו
      c.sort(
        (a, b) =>
          (mode === 'ytd' ? days(b.start!, b.end) - days(a.start!, a.end) : foreign ? 0 : Number(isAnnual(b)) - Number(isAnnual(a))) ||
          (a.filed < b.filed ? 1 : -1),
      );
      return { val: c[0].val, tag, fact: c[0] };
    }
    return null;
  };
  const num = (endDate: string, mode: Mode, tags: string[]): number | null => {
    const h = find(endDate, mode, tags);
    return h ? h.val / M : null;
  };

  // סוף שנת הכספים האחרונה שדווחה ב‑10-K
  const assetFacts = [...all('Assets'), ...all('LiabilitiesAndStockholdersEquity')].filter(annual);
  // אצל מנפיק זר גם מאזן רבעוני מגיע ב‑6-K, ולכן סוף השנה נקבע לפי תקופות של שנה מלאה בתזרים או בהכנסות
  const fyEnds = new Set([...all(CFO[0]), ...REVENUE.flatMap((t) => all(t))].filter((f) => annual(f) && yearLong(f)).map((f) => f.end));
  const anchor = foreign ? assetFacts.filter((f) => fyEnds.has(f.end)) : assetFacts;
  if (!anchor.length) throw new SecError('לא נמצא דוח שנתי (10-K, 20-F או 40-F) בנתוני החברה.');
  const end = anchor.reduce((mx, f) => (f.end > mx ? f.end : mx), '');
  const meta = anchor.filter((f) => f.end === end).sort((a, b) => (a.filed < b.filed ? 1 : -1))[0];
  const yearEnds = [...new Set(all(CFO[0]).filter((f) => annual(f) && yearLong(f)).map((f) => f.end))]
    .filter((e) => e <= end)
    .sort()
    .slice(-6);
  if (!yearEnds.includes(end)) yearEnds.push(end);

  // ---- סימוכין ----
  const refs: Record<string, FactRef> = {};
  /** קורא סעיף מהדוח השנתי האחרון ורושם לו סימוכין, כולל הסדרה הרב‑שנתית שלו. */
  const rec = (key: string, title: string, tags: string[], kind: 'instant' | 'flow', unit: FactRef['unit'] = 'usd'): number | null => {
    const mode: Mode = kind === 'instant' ? 'instant' : 'year';
    const hit = find(end, mode, tags);
    if (!hit) return null;
    const c = concept(hit.tag);
    refs[key] = {
      key,
      title,
      value: hit.val / M,
      unit,
      tag: resolve(hit.tag)?.name ?? hit.tag,
      concept: c?.label ?? hit.tag,
      definition: c?.description ?? '',
      form: hit.fact.form,
      filed: hit.fact.filed,
      accession: hit.fact.accn,
      periodEnd: hit.fact.end,
      periodStart: hit.fact.start,
      series: yearEnds.flatMap((e) => {
        const h = find(e, mode, tags);
        return h ? [{ end: e, value: h.val / M }] : [];
      }),
    };
    return hit.val / M;
  };
  /** מספר שחושב כאן ולא נלקח כמות שהוא מהדוח: הסימוכין מפרטים ממה הוא מורכב. */
  const derive = (key: string, title: string, value: number, parts: NonNullable<FactRef['parts']>, series: FactRef['series'] = []) => {
    refs[key] = {
      key, title, value, unit: 'usd', tag: '', concept: '', definition: '',
      form: meta.form, filed: meta.filed, accession: meta.accn, periodEnd: end, series, parts,
    };
  };

  // ---- רווח והפסד ----
  const revenue = rec('revenue', 'הכנסות', REVENUE, 'flow');
  if (revenue == null) throw new SecError('לא נמצאה שורת הכנסות בדוח השנתי האחרון.');
  const netIncome = rec('netIncome', 'רווח נקי לבעלי המניות', NET_INCOME, 'flow');
  if (netIncome == null) throw new SecError('לא נמצאה שורת רווח נקי בדוח השנתי האחרון.');
  const profit = rec('profit', 'רווח נקי כולל מיעוט', PROFIT, 'flow');
  const costOfRevenue = rec('costOfRevenue', 'עלות המכר', COST, 'flow');
  const operatingIncome = rec('operatingIncome', 'רווח תפעולי', ['OperatingIncomeLoss'], 'flow');
  const interest = rec('interest', 'הוצאות ריבית', INTEREST, 'flow') ?? 0;
  const taxes = rec('taxes', 'מסים על ההכנסה', TAXES, 'flow') ?? 0;
  const sga = rec('sga', 'מכירה, הנהלה וכלליות', ['SellingGeneralAndAdministrativeExpense', 'GeneralAndAdministrativeExpense'], 'flow');
  const rnd = rec('rnd', 'מחקר ופיתוח', ['ResearchAndDevelopmentExpense'], 'flow');

  /** פחת והפחתות לתקופה: שורה אחת אם דווחה כך, אחרת פחת ועוד הפחתת נכסים בלתי מוחשיים. */
  const daAt = (e: string, mode: Mode): number | null => {
    const one = num(e, mode, DA);
    if (one != null) return one;
    const dep = num(e, mode, ['Depreciation']);
    const amort = num(e, mode, ['AmortizationOfIntangibleAssets']);
    return dep == null && amort == null ? null : (dep ?? 0) + (amort ?? 0);
  };
  /** EBITDA לתקופה: רווח תפעולי ועוד פחת אם דווח רווח תפעולי, אחרת מלמטה מהרווח הנקי. */
  const ebitdaAt = (e: string, mode: Mode): number | null => {
    const d = daAt(e, mode);
    if (d == null) return null;
    const oi = num(e, mode, ['OperatingIncomeLoss']);
    if (oi != null) return oi + d;
    const p = num(e, mode, PROFIT) ?? num(e, mode, NET_INCOME);
    return p == null ? null : p + (num(e, mode, TAXES) ?? 0) + (num(e, mode, INTEREST) ?? 0) + d;
  };

  let da = rec('da', 'פחת והפחתות', DA, 'flow');
  if (da == null) {
    const dep = rec('depreciation', 'פחת', ['Depreciation'], 'flow');
    const amort = rec('amortization', 'הפחתת נכסים בלתי מוחשיים', ['AmortizationOfIntangibleAssets'], 'flow');
    if (dep != null || amort != null) {
      da = (dep ?? 0) + (amort ?? 0);
      derive('da', 'פחת והפחתות', da, [
        { key: 'depreciation', label: 'פחת', value: dep ?? 0 },
        { key: 'amortization', label: 'הפחתת נכסים בלתי מוחשיים', value: amort ?? 0 },
      ]);
    }
  }
  const ebitda = ebitdaAt(end, 'year');
  if (ebitda != null && da != null) {
    const series = yearEnds.flatMap((e) => {
      const v = ebitdaAt(e, 'year');
      return v == null ? [] : [{ end: e, value: v }];
    });
    derive(
      'ebitda',
      'EBITDA',
      ebitda,
      operatingIncome != null
        ? [
            { key: 'operatingIncome', label: 'רווח תפעולי', value: operatingIncome },
            { key: 'da', label: 'פחת והפחתות', value: da },
          ]
        : [
            { key: profit != null ? 'profit' : 'netIncome', label: 'רווח נקי', value: profit ?? netIncome },
            { key: 'taxes', label: 'מסים על ההכנסה', value: taxes },
            { key: 'interest', label: 'הוצאות ריבית', value: interest },
            { key: 'da', label: 'פחת והפחתות', value: da },
          ],
      series,
    );
  }

  // ---- מאזן ----
  const totalAssets = rec('totalAssets', 'סך הנכסים', ['Assets', 'LiabilitiesAndStockholdersEquity'], 'instant') ?? 0;
  const assetParts = (
    [
      ['cash', 'מזומנים ושווי מזומנים', ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents']],
      ['receivables', 'לקוחות', ['AccountsReceivableNetCurrent']],
      ['inventory', 'מלאי', ['InventoryNet']],
      ['ppe', 'רכוש קבוע', ['PropertyPlantAndEquipmentNet', 'PropertyPlantAndEquipmentAndFinanceLeaseRightOfUseAssetAfterAccumulatedDepreciationAndAmortization']],
      ['goodwill', 'מוניטין', ['Goodwill']],
      ['intangibles', 'נכסים בלתי מוחשיים', ['IntangibleAssetsNetExcludingGoodwill']],
      ['equityMethod', 'השקעות בכלולות (שווי מאזני)', ['EquityMethodInvestments']],
    ] as [string, string, string[]][]
  )
    .map(([key, label, tags]) => ({ key, label, value: rec(key, label, tags, 'instant') }))
    .filter((x): x is { key: string; label: string; value: number } => x.value != null && x.value > 0);
  const otherAssets = totalAssets - assetParts.reduce((s, x) => s + x.value, 0);
  if (otherAssets > 0.5) assetParts.push({ key: 'other', label: 'נכסים אחרים', value: otherAssets });

  const equityTotal = rec('equity', 'הון עצמי', ['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'StockholdersEquity'], 'instant') ?? 0;
  const liabilities = rec('liabilities', 'סך ההתחייבויות', ['Liabilities'], 'instant') ?? totalAssets - equityTotal;

  let debt = rec('debt', 'חוב פיננסי', ['LongTermDebt'], 'instant');
  if (debt == null) {
    const nc = rec('debtNoncurrent', 'חוב לזמן ארוך', ['LongTermDebtNoncurrent'], 'instant');
    const cu = rec('debtCurrent', 'חלויות שוטפות של חוב', ['LongTermDebtCurrent'], 'instant');
    if (nc != null || cu != null) {
      debt = (nc ?? 0) + (cu ?? 0);
      derive('debt', 'חוב פיננסי', debt, [
        { key: 'debtNoncurrent', label: 'חוב לזמן ארוך', value: nc ?? 0 },
        { key: 'debtCurrent', label: 'חלויות שוטפות', value: cu ?? 0 },
      ]);
    } else {
      debt = rec('debt', 'חוב פיננסי', ['DebtInstrumentCarryingAmount'], 'instant');
    }
  }
  debt = (debt ?? 0) + (num(end, 'instant', ['ShortTermBorrowings']) ?? 0) + (num(end, 'instant', ['CommercialPaper']) ?? 0);

  // לוח הפירעונות מביאור החוב: קרן לפירעון בכל אחת מחמש השנים הבאות ומעבר להן
  const y0 = Number(end.slice(0, 4));
  const debtMaturities: NamedValue[] = (
    [
      ['InNextTwelveMonths', `${y0 + 1}`],
      ['InYearTwo', `${y0 + 2}`],
      ['InYearThree', `${y0 + 3}`],
      ['InYearFour', `${y0 + 4}`],
      ['InYearFive', `${y0 + 5}`],
      ['AfterYearFive', `${y0 + 6}+`],
    ] as [string, string][]
  ).flatMap(([suffix, label]) => {
    const v = num(end, 'instant', [`LongTermDebtMaturitiesRepaymentsOfPrincipal${suffix}`]);
    return v == null ? [] : [{ label, value: v }];
  });
  if (refs.debt && debtMaturities.some((x) => x.value > 0)) refs.debt.details = debtMaturities;

  const leases = rec('lease', 'התחייבויות חכירה', ['OperatingLeaseLiability'], 'instant') ?? 0;
  const preferred = rec('preferred', 'מניות בכורה', ['PreferredStockValue'], 'instant') ?? 0;
  const minority = rec('minority', 'זכויות מיעוט', ['MinorityInterest'], 'instant') ?? 0;
  const claims: BalanceData['claims'] = (
    [
      ['debt', 'חוב פיננסי', debt],
      ['lease', 'התחייבויות חכירה', leases],
      ['otherLiability', 'התחייבויות אחרות', liabilities - debt - leases],
      ['preferred', 'מניות בכורה', preferred],
      ['minority', 'זכויות מיעוט', minority],
      ['equity', 'הון לבעלי המניות', equityTotal - preferred - minority],
    ] as [ClaimTier, string, number][]
  )
    .filter(([tier, , v]) => tier === 'equity' || v > 0.5)
    .map(([tier, label, value]) => ({ tier, label, value }));

  // ---- מניות ומכשירים מדללים ----
  const cover = all('EntityCommonStockSharesOutstanding', 'dei').sort((a, b) => (a.end < b.end ? 1 : -1))[0];
  // יש חברות שמתייגות את מספר המניות בשם משלהן, ואז הוא חסר כאן. במקרה כזה נלקח מספר המניות מעמוד השער של הדוח
  const basic = rec('basicShares', 'מניות בסיסיות (ממוצע משוקלל)', ['WeightedAverageNumberOfSharesOutstandingBasic'], 'flow', 'shares') ?? (cover ? cover.val / M : 0);
  const diluted = rec('dilutedShares', 'מניות בדילול מלא (ממוצע משוקלל)', ['WeightedAverageNumberOfDilutedSharesOutstanding'], 'flow', 'shares') || basic;
  const instruments: DilutiveInstrument[] = (
    [
      ['אופציות ומניות חסומות לעובדים', 'included', 'flow', 'IncrementalCommonSharesAttributableToShareBasedPaymentArrangements'],
      ['המרת אג"ח להמרה', 'included', 'flow', 'IncrementalCommonSharesAttributableToConversionOfDebtSecurities'],
      ['כתבי אופציה', 'included', 'flow', 'IncrementalCommonSharesAttributableToCallOptionsAndWarrants'],
      ['המרת מניות בכורה', 'included', 'flow', 'IncrementalCommonSharesAttributableToConversionOfPreferredStock'],
      ['מכשירים שלא נכללו בחישוב (אנטי‑מדללים)', 'excluded', 'flow', 'AntidilutiveSecuritiesExcludedFromComputationOfEarningsPerShareAmount'],
      ['אופציות במחזור', 'outstanding', 'instant', 'ShareBasedCompensationArrangementByShareBasedPaymentAwardOptionsOutstandingNumber'],
      ['מניות חסומות שטרם הבשילו', 'outstanding', 'instant', 'ShareBasedCompensationArrangementByShareBasedPaymentAwardEquityInstrumentsOtherThanOptionsNonvestedNumber'],
    ] as [string, DilutiveInstrument['status'], 'flow' | 'instant', string][]
  ).flatMap(([label, status, kind, tag]) => {
    const v = rec(`dil:${tag}`, label, [tag], kind, 'shares');
    return v != null && v > 0 ? [{ label, status, shares: v }] : [];
  });
  if (diluted > basic && !instruments.some((i) => i.status === 'included')) {
    instruments.unshift({ label: 'תוספת מדללת (ללא פירוט בנתונים)', status: 'included', shares: diluted - basic });
  }

  // ---- תזרים ----
  const cashFlowAt = (e: string, mode: 'year' | 'ytd'): CashFlowData | undefined => {
    const cfoHit = find(e, mode, CFO);
    if (!cfoHit) return undefined;
    // תשלומים נרשמים כמספר חיובי. יש חברות שמתייגות אותם עם סימן מינוס, ולכן נלקח הערך המוחלט
    const v = (...tags: string[]) => Math.abs(num(e, mode, tags) ?? 0);
    const months = Math.round(days(cfoHit.fact.start!, cfoHit.fact.end) / 30.44);
    // השקעות הוניות: רכוש קבוע ועוד תוכנה. PaymentsForSoftware הוא סך התוכנה אם דווח, אחרת סכום הרכיבים
    const software = Math.abs(num(e, mode, ['PaymentsForSoftware']) ?? 0) || v('PaymentsToDevelopSoftware') + v('PaymentsToAcquireSoftware');
    return {
      label: mode === 'year' ? `FY${e.slice(0, 4)}` : `${months} חודשים עד ${e}`,
      end: e,
      months,
      cfo: cfoHit.val / M,
      capex: v('PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets') + software,
      // כולל תשלומי תמורה מותנית (earnout), שהם תשלום דחוי על רכישה
      acquisitions: v('PaymentsToAcquireBusinessesNetOfCashAcquired') + v('PaymentForContingentConsiderationLiabilityFinancingActivities'),
      dividends: v('PaymentsOfDividends', 'PaymentsOfDividendsCommonStock'),
      buybacks: v('PaymentsForRepurchaseOfCommonStock'),
      debtIssued: v('ProceedsFromIssuanceOfLongTermDebt', 'ProceedsFromIssuanceOfDebt', 'ProceedsFromDebtNetOfIssuanceCosts'),
      debtRepaid: v('RepaymentsOfLongTermDebt', 'RepaymentsOfDebt'),
      sbc: num(e, mode, ['ShareBasedCompensation', 'AllocatedShareBasedCompensationExpense']),
      netChange: num(e, mode, [
        'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect',
        'CashAndCashEquivalentsPeriodIncreaseDecrease',
      ]),
      netIncome: num(e, mode, NET_INCOME),
      revenue: num(e, mode, REVENUE),
    };
  };
  const cashflow = cashFlowAt(end, 'year');
  if (cashflow) {
    rec('cfo', 'תזרים מפעילות שוטפת', CFO, 'flow');
    rec('capexPpe', 'רכישת רכוש קבוע', ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'], 'flow');
    rec('sbc', 'תגמול מבוסס מניות', ['ShareBasedCompensation', 'AllocatedShareBasedCompensationExpense'], 'flow');
    rec('dividends', 'דיבידנד ששולם', ['PaymentsOfDividends', 'PaymentsOfDividendsCommonStock'], 'flow');
    rec('buybacks', 'רכישה עצמית של מניות', ['PaymentsForRepurchaseOfCommonStock'], 'flow');
    derive('capex', 'השקעות הוניות', cashflow.capex, [
      { key: 'capexPpe', label: 'רכישת רכוש קבוע', value: refs.capexPpe?.value ?? 0 },
      { label: 'תוכנה (פיתוח ורכישה)', value: cashflow.capex - (refs.capexPpe?.value ?? 0) },
    ]);
    derive('fcf', 'תזרים חופשי', cashflow.cfo - cashflow.capex, [
      { key: 'cfo', label: 'תזרים מפעילות שוטפת', value: cashflow.cfo },
      { key: 'capex', label: 'פחות השקעות הוניות', value: -cashflow.capex },
    ]);
  }

  const history: HistoryRow[] = yearEnds.flatMap((e) => {
    const c = cashFlowAt(e, 'year');
    return c ? [{ period: c.label, end: c.end, revenue: c.revenue, netIncome: c.netIncome, cfo: c.cfo, fcf: c.cfo - c.capex, ebitda: ebitdaAt(e, 'year') }] : [];
  });

  // ---- הדוח הרבעוני האחרון ----
  const quarterFacts = all('Assets').filter((f) => (f.form === '10-Q' || (foreign && f.form.startsWith('6-K'))) && f.end > end);
  const quarterEnd = quarterFacts.reduce((mx, f) => (f.end > mx ? f.end : mx), '');
  const quarterMeta = quarterFacts.filter((f) => f.end === quarterEnd).sort((a, b) => (a.filed < b.filed ? 1 : -1))[0];
  const qDebt = quarterEnd
    ? (num(quarterEnd, 'instant', ['LongTermDebt']) ??
      ((num(quarterEnd, 'instant', ['LongTermDebtNoncurrent']) ?? 0) + (num(quarterEnd, 'instant', ['LongTermDebtCurrent']) ?? 0) || null))
    : null;

  // 12 החודשים האחרונים: השנה המלאה, ועוד התקופה המצטברת של השנה הנוכחית, פחות אותה תקופה אשתקד
  let ttm: Statements['ttm'];
  const curYtd = quarterEnd ? find(quarterEnd, 'ytd', REVENUE) : null;
  if (curYtd) {
    const len = days(curYtd.fact.start!, curYtd.fact.end);
    const target = Date.parse(quarterEnd) - 365 * 86400000;
    const priorEnd = REVENUE.flatMap((t) => all(t)).find(
      (f) => f.start && Math.abs(days(f.start, f.end) - len) < 12 && Math.abs(Date.parse(f.end) - target) < 12 * 86400000,
    )?.end;
    const r0 = priorEnd ? num(priorEnd, 'ytd', REVENUE) : null;
    if (priorEnd && r0 != null) {
      const e1 = ebitdaAt(quarterEnd, 'ytd');
      const e0 = ebitdaAt(priorEnd, 'ytd');
      ttm = { end: quarterEnd, revenue: revenue + curYtd.val / M - r0, ebitda: ebitda != null && e1 != null && e0 != null ? ebitda + e1 - e0 : null };
    }
  }

  return {
    source: {
      cik: json.cik,
      entityName: json.entityName,
      fiscalYearEnd: end,
      fy: Number(end.slice(0, 4)),
      form: meta.form,
      filed: meta.filed,
      accession: meta.accn,
      ...(ifrs ? { standard: 'IFRS' as const } : {}),
      ...(currency !== 'USD' ? { currency, fxRate } : {}),
      ...(adrRatio !== 1 ? { adrRatio } : {}),
      ...(foreign ? { foreign: true } : {}),
    },
    income: {
      revenue,
      costOfRevenue,
      opex: [
        { label: 'מכירה, הנהלה וכלליות', value: sga },
        { label: 'מחקר ופיתוח', value: rnd },
      ].filter((x): x is NamedValue => x.value != null && x.value > 0),
      interest,
      taxes,
      netIncome,
      profit,
      da,
      operatingIncome,
      ebitda,
      equityMethodIncome: rec('equityMethodIncome', 'חלק ברווחי כלולות', ['IncomeLossFromEquityMethodInvestments'], 'flow'),
      segments: [],
    },
    balance: { totalAssets, assets: assetParts, claims },
    dilution: {
      basic,
      diluted,
      outstanding: cover ? cover.val / M : null,
      instruments,
      optionStrike: find(end, 'instant', ['ShareBasedCompensationArrangementByShareBasedPaymentAwardOptionsOutstandingWeightedAverageExercisePrice'])?.val ?? null,
      convertibleDebt: num(end, 'instant', ['ConvertibleNotesPayable', 'ConvertibleDebt', 'ConvertibleDebtNoncurrent', 'ConvertibleNotesPayableNoncurrent', 'ConvertibleLongTermNotesPayable']),
      conversionPrice: find(end, 'instant', ['DebtInstrumentConvertibleConversionPrice1'])?.val ?? null,
    },
    cashflow,
    cashflowYtd: quarterEnd ? cashFlowAt(quarterEnd, 'ytd') : undefined,
    history,
    latest: quarterMeta
      ? {
          end: quarterEnd,
          form: quarterMeta.form,
          filed: quarterMeta.filed,
          accession: quarterMeta.accn,
          cash: num(quarterEnd, 'instant', ['CashAndCashEquivalentsAtCarryingValue']),
          debt: qDebt,
          dilutedShares: num(quarterEnd, 'ytd', ['WeightedAverageNumberOfDilutedSharesOutstanding']),
          sharesOutstanding: cover && cover.end >= end ? cover.val / M : null,
        }
      : undefined,
    ttm,
    refs,
    debtMaturities: debtMaturities.some((x) => x.value > 0) ? debtMaturities : undefined,
  };
}
