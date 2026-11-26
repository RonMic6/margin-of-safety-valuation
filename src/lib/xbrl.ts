// קריאה ישירה של קובץ ה‑XBRL של הגשה אחת, בלי מודל שפה.
// משמש כשמאגר הנתונים המסוכם של ה‑SEC (companyfacts) מפגר אחרי ההגשות של החברה: המספרים מההגשה החדשה
// מתורגמים לאותו מבנה של companyfacts ומתווספים אליו, ומשם ממשיכים באותו חישוב.

export interface XbrlFact {
  end: string;
  start?: string;
  val: number;
  accn: string;
  fy: number;
  fp: string;
  form: string;
  filed: string;
}

export interface FilingMeta {
  accn: string;
  form: string;
  filed: string;
}

const NAMESPACES = ['us-gaap', 'ifrs-full', 'dei'];

/**
 * מתרגם קובץ instance של XBRL (ה‑_htm.xml ש‑EDGAR מפיק לכל הגשה) לעובדות לפי טקסונומיה, סעיף ויחידה.
 * נלקחות רק עובדות מספריות בלי ממדים (בלי פילוח למגזרים), כמו ב‑companyfacts.
 */
export function parseInstance(xml: string, meta: FilingMeta): Record<string, Record<string, Record<string, XbrlFact[]>>> {
  // הקשרים: תקופה, ורק כאלה בלי segment או scenario
  const contexts = new Map<string, { start?: string; end: string }>();
  for (const m of xml.matchAll(/<(?:\w+:)?context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?context>/g)) {
    const body = m[2];
    if (/<(?:\w+:)?(segment|scenario)\b/.test(body)) continue;
    const instant = body.match(/<(?:\w+:)?instant>\s*([\d-]+)\s*</)?.[1];
    const start = body.match(/<(?:\w+:)?startDate>\s*([\d-]+)\s*</)?.[1];
    const end = body.match(/<(?:\w+:)?endDate>\s*([\d-]+)\s*</)?.[1];
    if (instant) contexts.set(m[1], { end: instant });
    else if (start && end) contexts.set(m[1], { start, end });
  }

  // יחידות: מטבע, מניות, או מנה (למשל USD לכל מניה)
  const measureName = (s: string) => {
    const v = s.trim().replace(/^.*:/, '');
    return v === 'shares' ? 'shares' : v;
  };
  const units = new Map<string, string>();
  for (const m of xml.matchAll(/<(?:\w+:)?unit\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?unit>/g)) {
    const num = m[2].match(/<(?:\w+:)?unitNumerator>[\s\S]*?<(?:\w+:)?measure>([^<]+)</)?.[1];
    const den = m[2].match(/<(?:\w+:)?unitDenominator>[\s\S]*?<(?:\w+:)?measure>([^<]+)</)?.[1];
    const one = m[2].match(/<(?:\w+:)?measure>([^<]+)</)?.[1];
    if (num && den) units.set(m[1], `${measureName(num)}/${measureName(den)}`);
    else if (one) units.set(m[1], measureName(one));
  }

  const out: Record<string, Record<string, Record<string, XbrlFact[]>>> = {};
  const seen = new Set<string>();
  const re = new RegExp(`<(${NAMESPACES.join('|')}):(\\w+)\\b([^>]*?)>([^<]*)</\\1:\\2>`, 'g');
  for (const m of xml.matchAll(re)) {
    const [, ns, tag, attrs, raw] = m;
    const ctx = contexts.get(attrs.match(/contextRef="([^"]+)"/)?.[1] ?? '');
    const unit = units.get(attrs.match(/unitRef="([^"]+)"/)?.[1] ?? '');
    if (!ctx || !unit || /xsi:nil="true"/.test(attrs)) continue;
    const val = Number(raw.trim());
    if (raw.trim() === '' || !Number.isFinite(val)) continue;
    // אותו מספר מופיע לעיתים כמה פעמים באותה הגשה (בדוח ובביאור)
    const key = `${ns}:${tag}:${unit}:${ctx.start ?? ''}:${ctx.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = (((out[ns] ??= {})[tag] ??= {})[unit] ??= []);
    list.push({ ...(ctx.start ? { start: ctx.start } : {}), end: ctx.end, val, accn: meta.accn, fy: Number(ctx.end.slice(0, 4)), fp: '', form: meta.form, filed: meta.filed });
  }
  return out;
}
