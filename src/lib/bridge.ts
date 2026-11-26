import type { ValueMapItem } from './types';

export interface BridgeLine {
  label: string;
  amount: number; // עם סימן: חיובי מוסיף לשווי ההון, שלילי מפחית
  kind: 'ev' | 'equityMethod' | 'nonOperating' | 'liability' | 'equity';
}

export interface BridgeWarning {
  level: 'warn' | 'info';
  message: string;
}

export interface Bridge {
  ev: number;
  equityMethod: number;
  nonOperating: number;
  liabilities: number;
  equity: number;
  perShare: number;
  lines: BridgeLine[];
  warnings: BridgeWarning[];
}

/**
 * גשר משווי פעילות לשווי לבעלי המניות.
 * כל המנועים בשלב זה מחזירים שווי פעילות שאינו כולל חברות כלולות,
 * ולכן פריטי שווי מאזני מתווספים כאן. פריטים "מאוחדים" כבר בתוך המנוע ואינם נספרים שוב.
 */
export function buildBridge(
  ev: number,
  valueMap: ValueMapItem[],
  dilutedShares: number,
  materialityThreshold = 0.05,
): Bridge {
  const lines: BridgeLine[] = [{ label: 'שווי פעילות', amount: ev, kind: 'ev' }];
  const warnings: BridgeWarning[] = [];
  let equityMethod = 0;
  let nonOperating = 0;
  let liabilities = 0;

  for (const item of valueMap) {
    const name = item.name || 'פריט ללא שם';
    if (item.category === 'equityMethod') {
      equityMethod += item.value;
      lines.push({ label: name, amount: item.value, kind: 'equityMethod' });
      if (!item.value) {
        warnings.push({
          level: 'warn',
          message: `"${name}" מסווג כשווי מאזני אך ללא שווי. רווחי כלולות אינם ב‑EBITDA, ולכן בלי שווי כאן הפריט נעלם מההערכה.`,
        });
      }
    } else if (item.category === 'nonOperating') {
      nonOperating += item.value;
      lines.push({ label: name, amount: item.value, kind: 'nonOperating' });
    } else if (item.category === 'liability') {
      liabilities += item.value;
      lines.push({ label: name, amount: -item.value, kind: 'liability' });
    } else if (item.value) {
      warnings.push({
        level: 'info',
        message: `"${name}" מסווג כפעילות מאוחדת: הוא כבר בתוך שווי הפעילות ולא נוסף שוב בגשר.`,
      });
    }
  }

  const equity = ev + equityMethod + nonOperating - liabilities;
  const perShare = dilutedShares > 0 ? equity / dilutedShares : NaN;
  lines.push({ label: 'שווי לבעלי המניות', amount: equity, kind: 'equity' });

  if (!valueMap.some((i) => i.category === 'liability')) {
    warnings.push({ level: 'warn', message: 'לא הוזנו התחייבויות (חוב, חכירות, מיעוט). בלי זה שווי ההון שווה לשווי הפעילות.' });
  }
  if (!(dilutedShares > 0)) {
    warnings.push({ level: 'warn', message: 'חסר מספר מניות בדילול מלא.' });
  }
  if (Number.isFinite(equity) && equity !== 0) {
    for (const item of valueMap) {
      if (item.category !== 'equityMethod' && item.category !== 'nonOperating') continue;
      if (item.basis !== 'book') continue;
      if (Math.abs(item.value / equity) > materialityThreshold) {
        warnings.push({
          level: 'warn',
          message: `"${item.name || 'פריט ללא שם'}" מהווה ${(Math.abs(item.value / equity) * 100).toFixed(0)}% משווי ההון ומוערך לפי ערך בספרים. שווה לבדוק שווי שוק או מודל נפרד.`,
        });
      }
    }
  }

  return { ev, equityMethod, nonOperating, liabilities, equity, perShare, lines, warnings };
}
