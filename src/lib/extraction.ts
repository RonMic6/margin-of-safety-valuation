import { DRIVER_META, newDriver } from './defaults';
import type { Extraction } from './extract/schema';
import type { CompanyData, DriverKey, FindingSelection, ValueMapItem } from './types';

export type Selection = FindingSelection;

export function defaultSelection(ex: Extraction): Selection {
  return {
    segments: ex.segments.length > 1,
    // ביטחון נמוך אינו מסומן מראש: המשתמש צריך לבחור בו במודע
    guidance: ex.guidance.map((g, i) => (g.confidence === 'low' ? -1 : i)).filter((i) => i >= 0),
    valueItems: ex.valueItems.map((_, i) => i),
    dilutive: ex.dilutive.map((_, i) => i),
  };
}

const src = (fileName: string, page: number | null) => `${fileName}${page != null ? `, עמ' ${page}` : ''}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * מחיל על נתוני החברה רק את הפריטים שאושרו. לא משנה תרחישים: תחזית הנהלה נכנסת לשכבת "הנהלה" של המניע,
 * והמשתמש מחליט בנפרד אם לאמץ אותה לתרחיש הבסיס.
 */
export function applyExtraction(data: CompanyData, ex: Extraction, sel: Selection, fileName: string): CompanyData {
  let next: CompanyData = { ...data, drivers: [...data.drivers], valueMap: [...data.valueMap] };
  const notes: string[] = [];

  if (sel.segments && ex.segments.length && next.statements) {
    next.statements = {
      ...next.statements,
      income: { ...next.statements.income, segments: ex.segments.map((s) => ({ label: s.name, value: s.revenue })) },
    };
  }

  for (const i of sel.guidance) {
    const g = ex.guidance[i];
    if (!g) continue;
    const where = `${g.period ? `${g.period} · ` : ''}${src(fileName, g.page)}`;
    if (g.driver === 'other' || !(g.driver in DRIVER_META)) {
      notes.push(`• ${g.note || g.quote} (${where})`);
      continue;
    }
    const key = g.driver as DriverKey;
    if (!next.drivers.some((d) => d.key === key)) next.drivers.push(newDriver(key));
    next.drivers = next.drivers.map((d) =>
      d.key === key
        ? {
            ...d,
            management: g.type === 'qualitative' ? d.management : g.value,
            managementType: g.type,
            managementQuote: `"${g.quote}" — ${where}${g.note ? ` · ${g.note}` : ''}`,
          }
        : d,
    );
  }

  for (const i of sel.valueItems) {
    const v = ex.valueItems[i];
    if (!v) continue;
    const item: ValueMapItem = {
      id: `ai-${v.category}-${v.name}`,
      category: v.category,
      name: v.name,
      bookValue: v.value,
      value: v.value,
      basis: 'book',
      note: `${v.note ? `${v.note} · ` : ''}${src(fileName, v.page)}`,
    };
    const at = next.valueMap.findIndex((x) => x.category === v.category && same(x.name, v.name));
    if (at >= 0) next.valueMap[at] = { ...item, id: next.valueMap[at].id };
    else next.valueMap.push(item);
  }

  if (sel.dilutive.length && next.statements) {
    const instruments = [...next.statements.dilution.instruments];
    for (const i of sel.dilutive) {
      const d = ex.dilutive[i];
      if (!d) continue;
      const entry = { label: d.label, shares: d.shares, status: d.status };
      const at = instruments.findIndex((x) => same(x.label, d.label));
      if (at >= 0) instruments[at] = entry;
      else instruments.push(entry);
    }
    next.statements = { ...next.statements, dilution: { ...next.statements.dilution, instruments } };
  }

  if (notes.length) {
    next = { ...next, notes: [data.notes.trim(), `מתוך ${fileName}:`, ...notes].filter(Boolean).join('\n') };
  }
  return next;
}
