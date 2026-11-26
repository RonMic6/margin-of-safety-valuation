import type { CompanyData, DilutionInstrument, DilutionModel, Statements } from './types';

// מנוע הדילול: כמה מניות יהיו בפועל בכל מחיר מניה, ומה נשאר לכל מניה אחרי שכל מי שכדאי לו לממש או להמיר עושה זאת.

export interface DilutionAt {
  shares: number; // מניות בדילול מלא במחיר הנתון
  added: Record<string, number>; // התוספת מכל מכשיר
  debtRemoved: number; // חוב שנמחק מהגשר כי האג"ח הומר למניות
}

const conversionShares = (i: DilutionInstrument) => (i.count > 0 ? i.count : i.strike > 0 ? i.face / i.strike : 0);

/**
 * מניות בדילול מלא במחיר מניה נתון.
 * אופציות וכתבי אופציה: שיטת האוצר. מהמניות שנוצרות במימוש מנכים את המניות שאפשר לרכוש בחזרה בתמורת המימוש.
 * מניות חסומות: נספרות במלואן. אג"ח להמרה: מומר רק כשהמחיר גבוה ממחיר ההמרה, ואז החוב שלו נמחק.
 */
export function dilutedAt(model: DilutionModel, price: number): DilutionAt {
  const added: Record<string, number> = {};
  let debtRemoved = 0;
  for (const i of model.instruments) {
    let n = 0;
    if (i.type === 'rsu') n = i.count;
    else if (i.type === 'option' || i.type === 'warrant') n = price > i.strike && price > 0 ? i.count * (1 - i.strike / price) : 0;
    else if (i.type === 'convertible' && price > i.strike && i.strike > 0) {
      n = conversionShares(i);
      if (i.inDebt) debtRemoved += i.face;
    }
    added[i.id] = n;
  }
  return { shares: model.baseShares + Object.values(added).reduce((s, v) => s + v, 0), added, debtRemoved };
}

export interface DilutionSolution extends DilutionAt {
  perShare: number;
}

/**
 * הערך למניה תלוי במספר המניות, ומספר המניות תלוי בערך למניה (מי שבתוך הכסף מממש).
 * הפתרון הוא המחיר שבו שני הדברים מתיישבים: ערך = (שווי ההון + חוב שהומר) חלקי המניות במחיר הזה.
 */
export function solveDilution(model: DilutionModel, equity: number): DilutionSolution {
  const f = (v: number) => {
    const d = dilutedAt(model, v);
    return d.shares > 0 ? (equity + d.debtRemoved) / d.shares : NaN;
  };
  const zero = dilutedAt(model, 0);
  if (!(equity > 0) || !(zero.shares > 0)) return { ...zero, perShare: zero.shares > 0 ? equity / zero.shares : NaN };
  // f יורדת כשהמחיר עולה (יותר מכשירים בתוך הכסף), ולכן f(v) − v חוצה את האפס פעם אחת בין 0 ל‑f(0)
  let lo = 0;
  let hi = f(0);
  for (let k = 0; k < 70; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > mid) lo = mid;
    else hi = mid;
  }
  // בנקודת קפיצה (מחיר המרה) נשארים בצד שבו ההמרה לא מתבצעת אם היא לא משתלמת למחזיק
  const v = lo;
  const at = dilutedAt(model, v);
  return { ...at, perShare: (equity + at.debtRemoved) / at.shares };
}

/** מודל התחלתי מהנתונים המובנים של הדוח. מה שחסר בהם (למשל מניות חסומות) מתווסף ידנית או מקריאת הביאורים. */
export function defaultDilutionModel(st: Statements): DilutionModel {
  const d = st.dilution;
  const instruments: DilutionInstrument[] = [];
  const find = (needle: string) => d.instruments.find((x) => x.label.includes(needle))?.shares ?? 0;
  const options = find('אופציות במחזור');
  if (options > 0) {
    instruments.push({ id: 'sec-options', type: 'option', name: 'אופציות לעובדים', count: options, strike: d.optionStrike ?? 0, face: 0, inDebt: false, source: 'נתוני הדוח השנתי' });
  }
  const rsu = find('מניות חסומות');
  if (rsu > 0) {
    instruments.push({ id: 'sec-rsu', type: 'rsu', name: 'מניות חסומות שטרם הבשילו', count: rsu, strike: 0, face: 0, inDebt: false, source: 'נתוני הדוח השנתי' });
  }
  if (d.convertibleDebt && d.convertibleDebt > 0) {
    instruments.push({
      id: 'sec-convert', type: 'convertible', name: 'אג"ח להמרה', count: 0, strike: d.conversionPrice ?? 0, face: d.convertibleDebt, inDebt: true, source: 'נתוני הדוח השנתי',
    });
  }
  return { baseShares: st.latest?.sharesOutstanding ?? d.outstanding ?? d.basic, instruments };
}

/** מספר המניות לחישוב שווי השוק: בדילול מלא במחיר השוק אם יש מודל דילול, אחרת המספר שהוזן. */
export function marketShares(data: CompanyData): number {
  const m = data.dilutionModel;
  return m && m.baseShares > 0 ? dilutedAt(m, data.market.price).shares : data.market.dilutedShares;
}

export interface DilutionFlag {
  level: 'warn' | 'info';
  message: string;
}

/** דגלים לבעל המניות: מה במבנה ההון יכול לקחת ממנו חלק מהערך. */
export function dilutionFlags(model: DilutionModel, price: number, antidilutive: number): DilutionFlag[] {
  const flags: DilutionFlag[] = [];
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  for (const c of model.instruments.filter((i) => i.type === 'convertible')) {
    const shares = conversionShares(c);
    if (!(c.strike > 0)) {
      flags.push({ level: 'warn', message: `ל"${c.name}" חסר מחיר המרה. בלעדיו אי אפשר לדעת מתי הוא הופך למניות.` });
    } else if (price > c.strike) {
      flags.push({ level: 'warn', message: `"${c.name}" בתוך הכסף: מחיר ההמרה ${c.strike.toFixed(2)} נמוך ממחיר השוק, וההמרה מוסיפה ${pct(shares / model.baseShares)} למניות.` });
    } else {
      flags.push({ level: 'info', message: `"${c.name}" מחוץ לכסף: יומר רק מעל ${c.strike.toFixed(2)} למניה, ואז יוסיף ${pct(shares / model.baseShares)} למניות. עד אז הוא חוב.` });
    }
  }
  const atMarket = dilutedAt(model, price).shares / model.baseShares - 1;
  if (atMarket > 0.05) flags.push({ level: 'warn', message: `במחיר השוק הדילול הוא ${pct(atMarket)} מעל המניות שבמחזור.` });
  const missingStrike = model.instruments.filter((i) => (i.type === 'option' || i.type === 'warrant') && !(i.strike > 0));
  if (missingStrike.length) flags.push({ level: 'info', message: 'יש אופציות בלי מחיר מימוש. הן נספרות כאילו מומשו בחינם, וזה מחמיר את הדילול.' });
  if (antidilutive > 0 && model.baseShares > 0 && antidilutive / model.baseShares > 0.02) {
    const covered = model.instruments.reduce((s, i) => s + (i.type === 'convertible' ? conversionShares(i) : i.count), 0);
    if (covered < antidilutive * 0.8) {
      flags.push({
        level: 'warn',
        message: `הדוח מציין ${antidilutive.toFixed(1)} מיליון מניות פוטנציאליות שלא נכללו בחישוב המדולל (${pct(antidilutive / model.baseShares)} מהמניות), אבל במודל מפורטים רק ${covered.toFixed(1)} מיליון. חסרים מכשירים: קרא את ביאור ההון או הוסף אותם ידנית.`,
      });
    }
  }
  return flags;
}
