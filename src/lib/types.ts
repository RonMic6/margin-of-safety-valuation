// כל הסכומים במיליוני דולר, פרט למחיר מניה (דולר) ולמספר מניות (מיליונים).
// שיעורים נשמרים כשבר עשרוני (0.08 = 8%).

export type EngineKind = 'dcf' | 'ebitdaMultiple' | 'projectNpv' | 'perUnit' | 'sotp';
export type ScenarioKey = 'bear' | 'base' | 'bull';

export type DriverKey =
  | 'revenueGrowth'
  | 'targetEbitdaMargin'
  | 'daPct'
  | 'capexPct'
  | 'nwcPct'
  | 'taxRate'
  | 'wacc'
  | 'terminalGrowth'
  | 'ebitdaGrowth'
  | 'multiple'
  | 'cashFlowFactor'
  | 'discountShift'
  | 'unitValueFactor';

export type GuidanceType = 'numeric' | 'soft' | 'qualitative';

/** מניע אחד בעץ המניעים: שלוש שכבות (היסטוריה, הנהלה, תרחישי המשתמש). */
export interface Driver {
  key: DriverKey;
  historical: number | null;
  management: number | null;
  managementType: GuidanceType | null;
  managementQuote: string;
  scenarios: Record<ScenarioKey, number>;
}

export type ValueCategory = 'consolidated' | 'equityMethod' | 'nonOperating' | 'liability';
export type ValueBasis = 'book' | 'market' | 'model';

/** פריט במפת הערך. כל פריט מוערך פעם אחת בדיוק: או בתוך המנוע או בגשר. */
export interface ValueMapItem {
  id: string;
  category: ValueCategory;
  name: string;
  bookValue: number;
  value: number;
  basis: ValueBasis;
  note: string;
}

export interface Project {
  id: string;
  name: string;
  ownership: number; // 0..1
  probability: number; // 0..1
  capex: number; // יתרת השקעה עד הפעלה
  buildYears: number;
  annualCashFlow: number;
  lifeYears: number;
  discountRate: number;
}

export interface CompanyData {
  ticker: string;
  name: string;
  engine: EngineKind;
  horizonYears: number;
  convergenceYears: number;
  materialityThreshold: number;
  base: { revenue: number; ebitda: number; period: string };
  market: { price: number; dilutedShares: number; asOf: string; at?: string }; // at: מתי המחיר נמשך לאחרונה (ISO)
  drivers: Driver[];
  valueMap: ValueMapItem[];
  projects: Project[];
  notes: string;
  statements?: Statements;
  // שלושת השדות הבאים מנוהלים בשרת בלבד (דרך נתיבי inbox / uploads) ואינם נדרסים בשמירה האוטומטית
  inbox?: InboxItem[];
  archive?: ArchiveItem[];
  uploads?: UploadItem[];
  filingNotes?: FilingNote[];
  dilutionModel?: DilutionModel;
  lens?: Lens;
  kpis?: Kpi[];
  capacity?: Capacity;
  managementCase?: ManagementCase;
  analysis?: { status: 'pending' | 'done'; requestedAt: string; doneAt?: string };
  snapshots?: Snapshot[];
  sector?: string; // הסקטור שהמשתמש קבע; בלעדיו מוצג הענף לפי ה‑SEC
  held?: boolean; // האם המשתמש מחזיק במניה
  myCase?: { growth: number; margin: number; growthPath?: number[] }; // ההנחות של המשתמש עצמו: ההערכה הרביעית
  refreshedAt?: string; // מתי נמשכו לאחרונה מחיר ודוחות (ISO)
  /** כל תחזיות ההנהלה הקודמות, מהישנה לחדשה. ריצה חדשה לא מוחקת את הקודמת אלא מוסיפה אותה לכאן. */
  managementHistory?: ManagementCase[];
  /** הערכה בשיטת סכום הדילים (נאו‑קלאוד וקולוקיישן). כשהיא קיימת, היא ההערכה הראשית של החברה. */
  dealModel?: StoredDealModel;
  dealHistory?: StoredDealModel[];
  /** הערכת השווי ש‑Opus עשה לבד, בשיטה שבחר. כשהיא קיימת, היא מוצגת ראשונה בעמוד. */
  opusValuation?: import('./opusValuation').OpusValuation;
  opusValuationHistory?: import('./opusValuation').OpusValuation[];
  /** ההסתברות שהמשתמש קבע לכל רכיב לא חתום בהערכת Opus, לפי שם הרכיב. גוברת על ההסתברות של Opus. */
  myProb?: Record<string, number>;
  /** NOI ו‑cap rate שהמשתמש קבע לרכיב בהערכת Opus, לפי שם הרכיב. גוברים על אלה של Opus. */
  myEdits?: Record<string, Record<string, number>>;
  requests?: AgentRequest[]; // בקשות ריצה שהמשתמש שלח מהאתר, והתוצאה של כל אחת
  adrRatio?: number; // מניות רגילות לכל מניה שנסחרת בארה"ב (ADR); חסר = 1
  segmentModels?: SegmentModel[];
  segmentsChecked?: string; // התאריך שבו נקרא ביאור המגזרים בדוח
}

export interface CompanyRecord {
  id: number;
  data: CompanyData;
  updatedAt: string;
}

// ---- דוחות מאומתים (שלב הדוח החזותי) ----

export interface NamedValue {
  label: string;
  value: number;
}

export interface IncomeData {
  revenue: number;
  costOfRevenue: number | null;
  opex: NamedValue[];
  interest: number;
  taxes: number;
  netIncome: number; // המיוחס לבעלי המניות הרגילות
  profit: number | null; // רווח כולל מיעוט ולפני דיבידנד בכורה
  da: number | null;
  operatingIncome?: number | null;
  ebitda?: number | null; // רווח תפעולי + פחת, או מלמטה: רווח נקי + מס + ריבית + פחת
  equityMethodIncome: number | null;
  segments: NamedValue[]; // הזנה ידנית; אינו קיים בנתוני ה‑SEC המובנים
}

export type ClaimTier = 'debt' | 'lease' | 'otherLiability' | 'preferred' | 'minority' | 'equity';

export interface BalanceData {
  totalAssets: number;
  assets: (NamedValue & { key: string })[];
  claims: (NamedValue & { tier: ClaimTier })[];
}

export interface DilutiveInstrument {
  label: string;
  shares: number; // מיליונים
  status: 'included' | 'excluded' | 'outstanding';
}

export interface DilutionData {
  basic: number;
  diluted: number;
  outstanding: number | null;
  instruments: DilutiveInstrument[];
  optionStrike?: number | null; // מחיר מימוש ממוצע של האופציות, בדולר למניה
  convertibleDebt?: number | null;
  conversionPrice?: number | null;
}

export interface StatementSource {
  cik: number;
  entityName: string;
  fiscalYearEnd: string;
  fy: number;
  form: string;
  filed: string;
  accession: string;
  standard?: 'IFRS'; // חסר = US-GAAP
  currency?: string; // מטבע הדיווח, אם אינו דולר
  fxRate?: number; // השער שבו הסכומים הומרו לדולר
  adrRatio?: number; // מניות רגילות לכל ADR, אם אינו 1
  foreign?: boolean; // מנפיק זר: מגיש 20-F, 40-F או 6-K ולא 10-K
  // הגשות שהמאגר המסוכם של ה‑SEC עוד לא כולל: נקראו ישירות מקובץ ה‑XBRL, או שלא היה אפשר לקרוא אותן
  directFilings?: { accn: string; form: string; filed: string; reportDate: string }[];
  missingFilings?: { accn: string; form: string; filed: string; reportDate: string }[];
  industry?: string; // תיאור הענף לפי ה‑SEC (SIC), כברירת מחדל לסקטור
  doc?: string; // שם המסמך הראשי בהגשה, לקישור לדוח האינטראקטיבי
}

/** דוח תזרים לתקופה אחת, במיליוני דולר. תשלומים נשמרים כמספר חיובי. */
export interface CashFlowData {
  label: string; // "FY2025" או "9 חודשים עד 2026-09-30"
  end: string;
  months: number;
  cfo: number;
  capex: number;
  acquisitions: number;
  dividends: number;
  buybacks: number;
  debtIssued: number;
  debtRepaid: number;
  sbc: number | null;
  netChange: number | null; // השינוי במזומן לפי הדוח
  netIncome: number | null;
  revenue: number | null;
}

export interface HistoryRow {
  period: string;
  end: string;
  revenue: number | null;
  netIncome: number | null;
  cfo: number | null;
  fcf: number | null;
  ebitda?: number | null;
}

/** נתוני הדוח הרבעוני האחרון: יתרות מאזן עדכניות ומספר מניות עדכני. */
export interface LatestQuarter {
  end: string;
  form: string;
  filed: string;
  cash: number | null;
  debt: number | null;
  dilutedShares: number | null;
  sharesOutstanding: number | null;
  accession?: string;
  doc?: string;
}

export interface Statements {
  source: StatementSource;
  income: IncomeData;
  balance: BalanceData;
  dilution: DilutionData;
  cashflow?: CashFlowData; // שנה מלאה
  cashflowYtd?: CashFlowData; // מצטבר מתחילת השנה, מהדוח הרבעוני האחרון
  history?: HistoryRow[];
  latest?: LatestQuarter;
  /** 12 החודשים האחרונים עד הדוח הרבעוני האחרון, מיליוני דולר. זה בסיס ההערכה כשהוא קיים. */
  ttm?: { end: string; revenue: number; ebitda: number | null };
  refs?: Record<string, FactRef>;
  debtMaturities?: NamedValue[];
}

/**
 * סימוכין למספר אחד: מאיזה סעיף בדוח הוא נלקח, באיזו הגשה, ואיך הוא נראה לאורך השנים.
 * למספר מחושב אין tag; במקומו parts מפרט ממה הוא מורכב.
 */
export interface FactRef {
  key: string;
  title: string;
  value: number;
  unit: 'usd' | 'shares';
  tag: string;
  concept: string; // שם הסעיף כפי שמופיע בתקן הדיווח
  definition: string; // הגדרת הסעיף בתקן הדיווח
  form: string;
  filed: string;
  accession: string;
  periodEnd: string;
  periodStart?: string;
  series: { end: string; value: number }[];
  parts?: { key?: string; label: string; value: number }[];
  details?: NamedValue[];
}

// ---- מקורות: ממצאים שממתינים לאישור, ארכיון, וקבצים שהועלו ידנית ----

export type SourceType = 'transcript' | 'presentation' | 'report' | 'release' | 'other';

export interface SourceMeta {
  type: SourceType;
  title: string;
  date: string; // תאריך המסמך, YYYY-MM-DD אם ידוע
  url: string; // קישור למקור; ריק לקובץ שהועלה ידנית
  origin: 'web' | 'upload';
}

export interface FindingSelection {
  segments: boolean;
  guidance: number[];
  valueItems: number[];
  dilutive: number[];
}

export interface InboxItem {
  id: string;
  receivedAt: string;
  source: SourceMeta;
  extraction: import('./extract/schema').Extraction;
}

export interface ArchiveItem extends InboxItem {
  decidedAt: string;
  status: 'applied' | 'dismissed';
  applied: FindingSelection;
}

export interface UploadItem {
  id: string;
  fileName: string;
  storedName: string;
  size: number;
  uploadedAt: string;
  note: string;
  status: 'pending' | 'analyzed';
}

export interface SideData {
  inbox: InboxItem[];
  archive: ArchiveItem[];
  uploads: (UploadItem & { path: string })[];
}

/** סיכום של ביאור מהדוח הכספי, מקושר למספר שהוא מסביר. נכתב על ידי הסקיל שקורא את הדוח. */
export interface FilingNote {
  key: string; // מפתח הסימוכין, למשל debt
  title: string; // שם הביאור כפי שמופיע בדוח
  summary: string;
  points: { label: string; value: string }[];
  url: string;
  updatedAt: string;
}

// ---- מנוע הדילול ----

export type InstrumentType = 'option' | 'rsu' | 'warrant' | 'convertible';

export interface DilutionInstrument {
  id: string;
  type: InstrumentType;
  name: string;
  count: number; // מיליוני מניות. לאג"ח להמרה: מניות בהמרה מלאה, או 0 כדי לחשב מהקרן וממחיר ההמרה
  strike: number; // דולר למניה: מחיר מימוש, או מחיר המרה
  face: number; // לאג"ח להמרה: הקרן במיליוני דולר
  inDebt: boolean; // האם הקרן כבר נספרת כחוב במפת הערך, ולכן נמחקת ממנו בהמרה
  source: string;
}

export interface DilutionModel {
  baseShares: number; // מניות במחזור, במיליונים, לפני כל מכשיר מדלל
  instruments: DilutionInstrument[];
}

// ---- שיטת ההערכה, מדדי מפתח וקיבולת ----

/** מה המשתמש אמר על איך להעריך את החברה. note מנחה גם את מה שמחפשים בשיחות המשקיעים. */
export interface Lens {
  chosen: boolean; // האם המשתמש בחר שיטה במפורש
  note: string;
}

/** מדד תפעולי שההנהלה מדווחת עליו ואינו בדוחות הכספיים, למשל קיבולת במגה‑ואט. */
export interface Kpi {
  id: string;
  name: string;
  unit: string;
  value: number;
  period: string;
  source: string;
  note: string;
  history?: { value: number; period: string }[];
}

export interface CapacityTier {
  id: string;
  name: string; // פעיל, בהקמה, בצנרת
  units: number;
  valuePerUnit: number; // מיליוני דולר ליחידה
  probability: number; // 0..1
}

export interface Capacity {
  unit: string; // MW, חדרים, מנויים
  tiers: CapacityTier[];
}

/** מגזר פעילות אחד, עם ההנחות שלפיהן הוא מוערך בנפרד. */
export interface SegmentModel {
  id: string;
  name: string;
  revenue: number;
  ebitda: number;
  growth: number; // צמיחת הכנסות שנתית
  margin: number; // מרווח EBITDA בסוף התקופה
  capexPct: number; // השקעות כשיעור מההכנסות
  source: string;
}

/** התרחיש של ההנהלה: התחזיות והיעדים שלה, כפי שנקראו משיחת המשקיעים ומהמצגת. מזין את ההערכה "לפי ההנהלה". */
export interface ManagementCase {
  measure: string; // שם מדד הרווח שההנהלה מדווחת עליו
  /** true כשהמדד הוא רווח תפעולי (אחרי פחת והפחתות) ולא EBITDA. חסר: נקבע לפי שם המדד. */
  afterDepreciation?: boolean;
  baseEbitda: number | null; // המדד הזה ל‑12 החודשים האחרונים
  revenueGrowth: number | null; // הצמיחה לטווח הארוך, אחרי השנים שב‑growthPath
  /** צמיחה שנה אחר שנה, מהשנה הקרובה: למשל [0.8, 0.3, 0.2]. אחריה חלה revenueGrowth, ואם אין, הצמיחה שמהדוחות. */
  growthPath?: number[];
  targetMargin: number | null;
  targetEbitda: number | null;
  targetYear: number | null;
  /** השקעות הוניות שההנהלה נקבה בהן, מיליוני דולר לשנה, מהשנה הקרובה. חשוב בחברה בשלב בנייה, שבה ההשקעות של היום אינן מייצגות את העתיד. */
  capexPath?: number[];
  focus: string[]; // מה ההנהלה מדגישה ורוצה שיסתכלו עליו
  /** התביעות והנכסים שבין שווי הפעילות לבעלי המניות, כפי שמתאים למדד הרווח הזה. אם קיים, הוא משמש את שלוש ההערכות. */
  bridge?: { category: 'liability' | 'nonOperating' | 'equityMethod'; name: string; value: number; note: string }[];
  summary: string;
  sources: { title: string; date: string; url: string }[];
  updatedAt: string;
  /**
   * הנחות שהמודל (Opus) מציע מתוך השיחה והמסמכים, למה שההנהלה לא נקבה בו במספר.
   * אלה לא דברי ההנהלה אלא הערכה מנומקת, והן מסומנות כך באתר. מספר שההנהלה כן אמרה תמיד גובר עליהן.
   */
  proposed?: {
    growthPath: number[]; // צמיחת הכנסות שנה אחר שנה, מהשנה הקרובה
    longTermGrowth: number | null; // הצמיחה אחרי המסלול
    targetMargin: number | null; // מרווח EBITDA בבשלות
    capexPath?: number[]; // השקעות הוניות מוצעות, מיליוני דולר לשנה, מהשנה הקרובה
    matureCapexPct?: number | null; // השקעות כשיעור מההכנסות כשהעסק בשל
    reasoning: string; // הנימוק בעברית
    basis: { quote: string; url: string }[]; // על מה ההצעה נשענת
  };
  /** הערך למניה שהתחזית הזו נתנה ומחיר השוק ביום שנרשמה, כדי לעקוב לאורך זמן. */
  perShare?: number | null;
  price?: number;
}

/** תיעוד יומי של שלוש ההערכות: כך רואים איך מה שהשוק מתמחר משתנה כשהמחיר זז. */
export interface Snapshot {
  date: string; // YYYY-MM-DD
  price: number;
  impliedGrowth: number | null; // הצמיחה שהמחיר מגלם
  marketMultiple: number | null;
  ev?: number | null; // שווי הפעילות שהשוק משלם, מיליוני דולר
  estimated?: boolean; // שוחזר ממחיר סגירה היסטורי ומהדוחות של היום, ולא נרשם באותו יום
  financials: number | null; // ערך למניה לפי הדוחות
  management: number | null; // ערך למניה לפי ההנהלה
  mine?: number | null; // ערך למניה לפי ההנחות של המשתמש
}

/** בקשת ריצה מהאתר: מה המשתמש ביקש לחפש או להוסיף, ומה עלה בגורלה. */
export interface AgentRequest {
  id: string;
  text: string;
  createdAt: string;
  /** queued: ממתינה לתורה באתר. running: Claude עובד עליה. done: הושלמה. pending: האתר לא הצליח להריץ, מחכה לריצה היומית. */
  status: 'queued' | 'running' | 'done' | 'pending';
  startedAt?: string;
  finishedAt?: string;
  result?: string; // הדוח הקצר של הריצה, בעברית
  mode?: RunMode;
  kind?: RunKind; // deals: מיפוי חוזים לשיטת סכום הדילים. valuation: Opus מעריך שווי לבד
  stage?: string; // מה הריצה עושה עכשיו, לתצוגה
  priority?: number; // בקשה שהוקדמה לראש התור: הגבוה קודם
}

/** אילו מודלים עושים את הריצה. balanced: Haiku אוסף ו‑Opus מנתח. thorough: Opus לבד. fast: Sonnet לבד. */
export type RunMode = 'balanced' | 'thorough' | 'fast';
export type RunKind = 'outlook' | 'deals' | 'valuation';

export type StoredDealModel = import('./dealSchema').DealPayload & { updatedAt: string; by: 'run' | 'user' };
