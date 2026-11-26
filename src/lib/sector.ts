// קיבוץ אוטומטי של חברות ל"בתים" רחבים, מתוך תיאור הענף של ה‑SEC (שהוא מפורט מדי: כמעט כל חברה בענף משלה).
// המשתמש יכול לשנות את הבית של כל חברה; מה שהוא קבע תמיד גובר.

const RULES: [RegExp, string][] = [
  [/semiconductor|electronic comp|optical instr|printed circuit/i, 'שבבים ורכיבים'],
  [/prepackaged software|computer programming|data processing|computer processing|business services|information retrieval/i, 'תוכנה ואינטרנט'],
  [/electronic computers|computer storage|computer peripheral|communications equip|telephone|radio/i, 'חומרה ותקשורת'],
  [/pharmaceutical|biological|medical|surgical|health|diagnostic/i, 'בריאות ותרופות'],
  [/real estate|reit/i, 'נדל"ן'],
  [/bank|insurance|finance|security brokers|investment/i, 'פיננסים'],
  [/retail|catalog|wholesale|apparel|restaurant|food|beverage/i, 'צרכנות וקמעונאות'],
  [/electric|gas|oil|petroleum|energy|mining|coal|power/i, 'אנרגיה'],
  [/rental|leasing|air|transport|railroad|trucking|motor vehicle|aircraft/i, 'תחבורה ותעופה'],
  [/machinery|switchgear|industrial|equipment|construction|chemical|steel|metal/i, 'תעשייה'],
];

export const NO_SECTOR = 'ללא בית';

/** הבית שבו החברה מוצגת: מה שהמשתמש קבע, אחרת קיבוץ לפי תיאור הענף, אחרת "ללא בית". */
export function sectorOf(userSector: string | undefined, industry: string | undefined): string {
  if (userSector?.trim()) return userSector.trim();
  if (!industry) return NO_SECTOR;
  for (const [re, name] of RULES) if (re.test(industry)) return name;
  return 'אחר';
}
