'use client';

import { Fragment, useEffect, useState } from 'react';
import { type OpusValuation, reconcile } from '@/lib/opusValuation';
import { fmtCompact, fmtPct, fmtPrice } from '@/lib/format';

const GROUP: Record<OpusValuation['components'][number]['group'], { label: string; color: string }> = {
  signed: { label: 'חוזים חתומים', color: '#2f7d5b' },
  unsigned: { label: 'לא חתום עדיין', color: '#8cc3a8' },
  other: { label: 'פעילויות אחרות', color: '#5b7fb5' },
  balance: { label: 'מאזן: מזומן, חוב ומטה', color: '#c4553f' },
};
const TAG: Record<string, string> = { fact: 'עובדה', guidance: 'הנהלה', estimate: 'הערכה של Opus' };
const ps = (v: number) => (Number.isFinite(v) ? fmtPrice(v) : '—');
const date = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** ההערכה ש‑Opus עשה לבד: שווי למניה מול המחיר, ממה הוא מורכב, ועל אילו הנחות הוא נשען. */
const CHIPS = [0.5, 0.6, 0.7, 0.8, 1];
const CAPS = [0.075, 0.08, 0.09, 0.1];
/** האפשרויות ל‑cap rate אחיד לצנרת, שחל על כל חברות השכירות יחד. */
const GCAPS = [0.075, 0.08, 0.085, 0.09, 0.1];
type Comp = OpusValuation['components'][number];
/** ההנחות שהמשתמש שינה: לכל רכיב (לפי שם), איזו חוליה בחישוב ומה הערך החדש. */
type Edits = Record<string, Record<string, number>>;
type Op = '=' | '×' | '÷' | '+' | '−';
/** חוליה אחת בחישוב של רכיב. החישוב רץ משמאל לימין: מתחילים בראשונה, וכל חוליה מכפילה, מחלקת, מוסיפה או מורידה. */
interface Link { id: string; label: string; op: Op; value: number; unit: string; role?: 'probability' | 'cap' | 'noi' | 'unit'; alt?: { label: string; value: number }[]; tag?: string | null; why?: string; url?: string | null }
const SHARES_KEY = '__shares';
type CalcStep = NonNullable<Comp['calc']>[number];
const toLinks = (calc: CalcStep[]): Link[] => calc.map((s, i) => ({
  id: String(i), label: s.label, op: i === 0 ? '=' : s.op === '=' ? '×' : s.op, value: s.value, unit: s.unit, tag: s.tag, why: s.why, url: s.url,
  role: s.role ?? (s.unit === '%' && /הסתברות|סיכוי/.test(s.label) ? 'probability' : s.unit === '%' && /cap/i.test(s.label) ? 'cap' : s.unit === '$M' && /ל.{0,2}MW/.test(s.label) ? 'unit' : undefined),
}));
/** השרשרת של מספר המניות בדילול מלא. בהערכות ישנות יש רק המספר עצמו, וההסבר נלקח מטבלת ההנחות. */
function sharesChain(v: OpusValuation): Link[] {
  if (v.sharesCalc?.length) {
    const links = toLinks(v.sharesCalc);
    if (Math.abs(evalChain(links, {}) - v.shares) <= Math.max(v.shares * 0.01, 0.5)) return links;
  }
  const a = v.assumptions.find((x) => /מניות/.test(x.name) && /דילול|בסיס|מלא/.test(x.name)) ?? v.assumptions.find((x) => /מניות/.test(x.name));
  return [{ id: '0', label: 'מניות בדילול מלא', op: '=', value: v.shares, unit: 'M', tag: a?.tag ?? 'estimate', why: a?.why || 'Opus לא פירט איך הגיע למספר הזה. הפירוט יתווסף בריצה הבאה.', url: a?.url }];
}

/** ההסתברות ש‑Opus נתן לרכיב לא חתום: מהשדה, ובהערכות ישנות מתוך השורה ("· 70% ·"). */
function probOf(c: Comp): number | null {
  if (c.group !== 'unsigned' || !(c.value > 0)) return null;
  if (c.probability != null && c.probability > 0) return c.probability;
  const m = /·[^\d·%]{0,4}(\d{1,3})%\s*·/.exec(c.note);
  const pr = m ? Number(m[1]) / 100 : null;
  return pr != null && pr > 0 && pr <= 1 ? pr : null;
}
const numOf = (t?: string) => (t ? Number(t.replace(/,/g, '')) : NaN);

function evalChain(links: Link[], o: Record<string, number>): number {
  let v = 0;
  for (const l of links) {
    const x = o[l.id] ?? l.value;
    v = l.op === '=' ? x : l.op === '×' ? v * x : l.op === '÷' ? (x !== 0 ? v / x : v) : l.op === '+' ? v + x : v - x;
  }
  return v;
}

/**
 * החישוב שמאחורי רכיב, כשרשרת של חוליות שאפשר לראות ולשנות.
 * בהערכות חדשות Opus מחזיר אותה בעצמו (calc). בהערכות ישנות היא משוחזרת מהשורה: NOI חלקי cap rate, או ערך כפול הסתברות.
 */
function chainOf(c: Comp): Link[] | null {
  if (c.calc?.length) {
    const links = toLinks(c.calc);
    if (Math.abs(evalChain(links, {}) - c.value) <= Math.max(Math.abs(c.value) * 0.03, 1)) return links;
  }
  if (c.value > 0) {
    const noi = c.basis?.noi ?? numOf(/NOI[^\d]{0,30}?(\d[\d,.]*)/.exec(c.note)?.[1]);
    const cap = c.basis?.capRate ?? numOf(/cap[^\d]{0,14}(\d+(?:\.\d+)?)\s*%/i.exec(c.note)?.[1]) / 100;
    const avg = c.basis?.noiAverage ?? numOf(/ממוצע\s*(\d[\d,.]*)/.exec(c.note)?.[1]);
    if (noi > 0 && cap > 0) {
      const factor = c.value / (noi / cap);
      if (factor > 0.5 && factor < 1.06) {
        return [
          { id: 'noi', label: 'NOI שנתי', op: '=', value: noi, unit: '$M', role: 'noi', alt: avg != null && avg > 0 ? [{ label: 'ממוצע החוזה', value: avg }] : undefined },
          { id: 'cap', label: 'cap rate', op: '÷', value: cap, unit: '%', role: 'cap' },
          ...(factor < 0.995 ? [{ id: 'factor', label: 'היוון זמן', op: '×' as Op, value: Math.round(factor * 1000) / 1000, unit: 'x' }] : []),
        ];
      }
    }
  }
  const pr = probOf(c);
  if (pr != null) return [
    { id: 'full', label: 'שווי אם נחתם, אחרי עלות הבנייה', op: '=', value: c.value / pr, unit: '$M' },
    { id: 'prob', label: 'הסתברות', op: '×', value: pr, unit: '%', role: 'probability' },
  ];
  return null;
}

/** מה שהמשתמש שינה ברכיב: העריכות שלו, ועוד ההסתברות שבחר בכפתורים. */
function overridesOf(c: Comp, links: Link[], edits: Edits, mine: Record<string, number>, unitRatio = 1): Record<string, number> {
  const o = { ...(edits[c.name] ?? {}) };
  const pl = links.find((l) => l.role === 'probability');
  const move = (from: string, to?: Link) => { if (o[from] != null && to && to.id !== from && o[to.id] == null) { o[to.id] = o[from]; } };
  move('cap', links.find((l) => l.role === 'cap'));
  move('noi', links.find((l) => l.role === 'noi') ?? (/NOI/i.test(links[0]?.label ?? '') ? links[0] : undefined));
  move('prob', pl);
  if (pl && mine[c.name] != null && o[pl.id] == null) o[pl.id] = mine[c.name];
  for (const k of Object.keys(o)) if (!links.some((l) => l.id === k)) delete o[k];
  // שינוי בכלכלת ה‑MW מזיז את הערך ל‑MW בכל שורת צנרת, אלא אם המשתמש קבע לשורה הזו מספר משלו
  const ul = c.group === 'unsigned' ? links.find((l) => l.role === 'unit') : undefined;
  if (ul && unitRatio !== 1 && o[ul.id] == null) o[ul.id] = ul.value * unitRatio;
  return o;
}
function applyOverrides(c: Comp, edits: Edits, mine: Record<string, number>, unitRatio = 1): Comp {
  const links = chainOf(c);
  if (!links) return c;
  const o = overridesOf(c, links, edits, mine, unitRatio);
  if (!Object.keys(o).length) return c;
  const base = evalChain(links, {}), next = evalChain(links, o);
  return { ...c, value: base !== 0 ? (c.value * next) / base : next };
}

const shown = (l: Link, v: number) => (l.unit === '%' ? Math.round(v * 10000) / 100 : Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100);
const unitText = (u: string) => (u === '$M' ? 'M$' : u === 'x' ? '' : u);
const pctText = (x: number) => `${(x * 100).toFixed(2).replace(/\.?0+$/, '')}%`;

/** שורת החישוב של רכיב אחד: כל הנחה בתיבה משלה, אפשר לשנות, והתוצאה מתעדכנת עד הדולר למניה. */
function Chain({ note, links, o, shares, editable, value, onSet, onProb, forShares }: { note?: string; links: Link[]; o: Record<string, number>; shares: number; editable: boolean; value: number; onSet: (id: string, v: number | null) => void; onProb: (v: number | null) => void; forShares?: boolean }) {
  const set = (l: Link, v: number | null) => (l.role === 'probability' ? onProb(v) : onSet(l.id, v == null || Math.abs(v - l.value) < 1e-9 ? null : v));
  const quick = links.filter((l) => l.role === 'cap' || l.role === 'probability' || l.alt?.length);
  const edited = Object.keys(o).length > 0;
  return (
    <div className="ov-calc">
      <p className="ov-calc-line" dir="ltr">
        {links.map((l, i) => {
          const cur = o[l.id] ?? l.value;
          return (
            <span key={l.id} className="ov-link">
              {i > 0 && <i>{l.op}</i>}
              <span>
                <small dir="auto">{l.label}</small>
                {editable ? (
                  <label className={`ov-in${o[l.id] != null ? ' edited' : ''}`}>
                    <input type="number" step={l.unit === '%' ? 0.25 : 'any'} aria-label={l.label} value={shown(l, cur)}
                      onChange={(ev) => { const n = Number(ev.target.value); if (ev.target.value !== '' && Number.isFinite(n)) set(l, l.unit === '%' ? n / 100 : n); }} />
                    {unitText(l.unit) && <i>{unitText(l.unit)}</i>}
                  </label>
                ) : <b>{shown(l, cur).toLocaleString('en-US')}{l.unit === '%' ? '%' : ''}</b>}
              </span>
            </span>
          );
        })}
        {forShares ? (
          <span className="ov-link res"><i>=</i><span><small>מניות בדילול מלא</small><b>{shares.toFixed(1)}M</b></span></span>
        ) : (
          <>
            <span className="ov-link"><i>=</i><span><small>שווי</small><b>{fmtCompact(value)}</b></span></span>
            <span className="ov-link"><i>÷</i><span><small>מניות</small><b>{shares.toFixed(1)}M</b></span></span>
            <span className="ov-link res"><i>=</i><span><small>למניה</small><b>{ps(value / shares)}</b></span></span>
          </>
        )}
      </p>
      {editable && quick.map((l) => (
        <span key={l.id} className="ov-prob">
          <span className="muted small" dir="auto">{l.label}:</span>
          <button type="button" className={o[l.id] == null ? 'on' : ''} onClick={() => set(l, null)}>Opus <span className="ltr">{l.unit === '%' ? pctText(l.value) : Math.round(l.value).toLocaleString('en-US')}</span></button>
          {l.alt?.map((a) => <button key={a.label} type="button" className={o[l.id] === a.value ? 'on' : ''} onClick={() => set(l, a.value)}>{a.label} <span className="ltr">{Math.round(a.value).toLocaleString('en-US')}</span></button>)}
          {(l.role === 'cap' ? CAPS : l.role === 'probability' ? CHIPS : []).filter((x) => Math.abs(x - l.value) > 1e-9).map((x) => <button key={x} type="button" className={o[l.id] === x ? 'on' : ''} onClick={() => set(l, x)}><span className="ltr">{pctText(x)}</span></button>)}
        </span>
      ))}
      {links.some((l) => l.why || l.url || l.tag) && (
        <ul className="ov-src">
          {links.filter((l) => l.why || l.url || l.tag).map((l) => (
            <li key={l.id}>
              <b dir="auto">{l.label}</b>
              {l.tag && <span className={`ov-tag ${l.tag}`}>{TAG[l.tag] ?? l.tag}</span>}
              {l.why && <span dir="auto">{l.why}</span>}
              {l.url && /^https?:\/\//.test(l.url) && <a className="small" href={l.url} target="_blank" rel="noreferrer">מקור</a>}
            </li>
          ))}
        </ul>
      )}
      {note && <p className="muted small ov-calc-note" dir="auto">{note}</p>}
      {editable && edited && <button type="button" className="link small" onClick={() => { for (const l of links) if (o[l.id] != null) set(l, null); }}>חזרה להנחות של Opus</button>}
    </div>
  );
}

const UNIT_KEY = '__unit';
type UnitModel = NonNullable<OpusValuation['unit']>;
/**
 * כלכלת מגה‑וואט חדש: כמה שווה MW אחד שנחתם בתנאים של היום, אחרי עלות הבנייה. מיליוני דולר ל‑MW.
 * GPU: חוזה ראשון (השקעה, מקדמה, גבייה שנתית פחות תפעול), חידוש אחרי החוזה (רק ה‑GPU מוחלפים), ושיירים.
 * שכירות: NOI חלקי cap rate, פחות עלות הבנייה.
 */
function unitValue(kind: UnitModel['kind'], m: Record<string, number>): { parts: { label: string; value: number }[]; total: number } {
  const g = (k: string) => (Number.isFinite(m[k]) ? m[k] : 0);
  let parts: { label: string; value: number }[];
  if (kind === 'lease') {
    const cap = g('capRate') || 0.09;
    parts = [{ label: 'שווי MW מושכר (NOI חלקי cap rate)', value: g('noi') / cap }, { label: 'עלות הבנייה', value: -g('capex') }];
  } else {
    const r = g('rate') || 0.09, n = Math.max(1, g('term') || 5);
    const A = (1 - Math.pow(1 + r, -n)) / r; // מקדם היוון של תשלום שנתי לאורך החוזה
    const prepay = g('prepayPct') * g('capexGpu');
    const first = -(g('capexDc') + g('capexGpu')) + prepay + (g('rev') - prepay / n - g('opex')) * A;
    const renew = g('renewRev') > 0 ? Math.max(0, -g('capexGpu') + (g('renewRev') - g('opex')) * A) * Math.pow(1 + r, -n) : 0;
    parts = [
      { label: `החוזה הראשון (${n} שנים)`, value: first },
      { label: 'חידוש אחרי החוזה, עם GPU חדשים', value: renew },
      { label: 'ערך ה‑GPU הישנים', value: g('gpuResidual') },
      { label: 'ערך הדאטה סנטר בסוף', value: g('dcResidual') },
    ];
  }
  return { parts, total: parts.reduce((s, x) => s + x.value, 0) };
}
const unitInputs = (u: UnitModel, e: Record<string, number>) => Object.fromEntries(u.inputs.map((i) => [i.key, e[i.key] ?? i.value]));
/** פי כמה משתנה הערך ל‑MW בגלל מה שהמשתמש שינה בכלכלת ה‑MW. 1 כשלא שינה כלום. */
function unitRatioOf(u: UnitModel | null | undefined, e: Record<string, number>): number {
  if (!u || !u.inputs.some((i) => e[i.key] != null)) return 1;
  const base = unitValue(u.kind, unitInputs(u, {})).total, next = unitValue(u.kind, unitInputs(u, e)).total;
  return base > 0 ? Math.max(0, next) / base : 1;
}

/** הלוח של כלכלת ה‑MW: כל הנחה בתיבה, ומה שיוצא ממנה. שינוי כאן מעדכן את כל שורות הצנרת יחד. */
function UnitPanel({ u, e, editable, onSet, fromGlobal }: { u: UnitModel; e: Record<string, number>; editable: boolean; onSet: (key: string, v: number | null) => void; fromGlobal?: string | null }) {
  const base = unitValue(u.kind, unitInputs(u, {})), cur = unitValue(u.kind, unitInputs(u, e));
  const edited = u.inputs.some((i) => e[i.key] != null);
  const show = (i: UnitModel['inputs'][number], v: number) => (i.unit === '%' ? Math.round(v * 10000) / 100 : Math.round(v * 100) / 100);
  return (
    <div className="ov-calc ov-unit">
      <div className="ov-unit-in">
        {u.inputs.map((i) => (
          <label key={i.key} className="ov-unit-f">
            <small dir="auto">{i.label}</small>
            <span className={`ov-in${e[i.key] != null ? ' edited' : ''}`}>
              <input type="number" step={i.unit === '%' ? 5 : 'any'} disabled={!editable} aria-label={i.label} value={show(i, e[i.key] ?? i.value)}
                onChange={(ev) => { const n = Number(ev.target.value); if (ev.target.value === '' || !Number.isFinite(n)) return; const v = i.unit === '%' ? n / 100 : n; onSet(i.key, Math.abs(v - i.value) < 1e-9 ? null : v); }} />
              {i.unit && <i>{i.unit === '$M' ? 'M$' : i.unit}</i>}
            </span>
            {fromGlobal === i.key && <small className="ov-unit-g">מה‑cap rate האחיד. Opus: <span className="ltr">{pctText(i.value)}</span></small>}
          </label>
        ))}
      </div>
      <div className="ov-unit-out" dir="rtl">
        {cur.parts.map((x) => <span key={x.label}><small>{x.label}</small><b className={`ltr ${x.value < 0 ? 'neg' : ''}`}>{x.value.toFixed(1)}</b></span>)}
        <span className="res"><small>ערך נקי ל‑MW, מיליון $</small><b className="ltr">{cur.total.toFixed(1)}</b></span>
        {edited && <span><small>לפי Opus</small><b className="ltr muted">{base.total.toFixed(1)}</b></span>}
      </div>
      {edited && <p className="small" style={{ margin: 0 }}>כל שורות הצנרת מוכפלות ב‑<b className="ltr">{(base.total > 0 ? Math.max(0, cur.total) / base.total : 1).toFixed(2)}</b> לעומת ההערכה של Opus. {u.inputs.some((i) => e[i.key] != null && i.key !== fromGlobal) && <button type="button" className="link small" onClick={() => { for (const i of u.inputs) if (e[i.key] != null && i.key !== fromGlobal) onSet(i.key, null); }}>חזרה להנחות של Opus</button>}{fromGlobal && <span className="muted"> ה‑cap rate נקבע בהגדרה האחידה שמעל, ומשנים אותו שם.</span>}</p>}
      <ul className="ov-src">
        {u.inputs.filter((i) => i.why || i.url).map((i) => (
          <li key={i.key}><b dir="auto">{i.label}</b>{i.tag && <span className={`ov-tag ${i.tag}`}>{TAG[i.tag] ?? i.tag}</span>}{i.why && <span dir="auto">{i.why}</span>}{i.url && /^https?:\/\//.test(i.url) && <a className="small" href={i.url} target="_blank" rel="noreferrer">מקור</a>}</li>
        ))}
      </ul>
      {u.note && <p className="muted small ov-calc-note" dir="auto">{u.note}</p>}
    </div>
  );
}

/** עלות שקיימת רק בגלל הצנרת (דילול מגיוס הון לבנייתה, הוצאות פיתוח לפני חתימה). היא שייכת לצנרת ולא ל"רק מה שחתום". */
const pipelineCost = (c: Comp) => c.group !== 'signed' && ((c.group === 'unsigned' && c.value < 0) || (c.group !== 'unsigned' && /צנרת|pipeline|לא חתו|לפני חתימה|גיוס הון|דילול/i.test(c.name)));

interface Step { key: string; label: string; delta?: number; cum: number; kind: 'signed' | 'unsigned' | 'other' | 'balance' | 'total' | 'price'; items?: Comp[]; comp?: Comp; sub?: string }

/**
 * הגשר למניה: מתחילים מהחוזים החתומים, מורידים חוב, בנייה ומטה, ומגיעים ל"רק מה שחתום".
 * משם כל פרויקט לא חתום מוסיף את שלו, עד "חתום + צנרת", ומול זה המחיר. הכול בדולר למניה, בדילול מלא.
 * "הצג הנחות" פותח מתחת לכל שורה את החישוב שלה, וכל הנחה ניתנת לשינוי.
 */
function Bridge({ unit, ue, gcap, setGcap, unitRatio, comps, raw, shares, shareLinks, price, mine, editable, setProb, edits, setEdit }: { unit?: UnitModel | null; ue: Record<string, number>; gcap: { value: number | null; applied: boolean; own: boolean }; setGcap: (v: number | null) => void; unitRatio: number; comps: Comp[]; raw: Comp[]; shares: number; shareLinks: Link[]; price: number; mine: Record<string, number>; editable: boolean; setProb: (name: string, pr: number | null) => void; edits: Edits; setEdit: (name: string, id: string, v: number | null) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [assume, setAssume] = useState<string | null>(null); // 'all', או המפתח של שורה אחת
  const per = (x: number) => x / shares;
  const of = (g: Comp['group']) => comps.filter((c) => c.group === g && !pipelineCost(c));
  const pCost = comps.filter(pipelineCost);
  const sum = (a: Comp[]) => a.reduce((t, c) => t + c.value, 0);
  const steps: Step[] = [];
  let cum = 0;
  const add = (st: Omit<Step, 'cum'>) => { cum += st.delta ?? 0; steps.push({ ...st, cum }); };
  const unsigned = of('unsigned');
  if (of('signed').length) add({ key: 'signed', label: GROUP.signed.label, delta: per(sum(of('signed'))), kind: 'signed', items: of('signed') });
  if (of('other').length) add({ key: 'other', label: GROUP.other.label, delta: per(sum(of('other'))), kind: 'other', items: of('other') });
  if (of('balance').length) add({ key: 'balance', label: 'מזומן, חוב, בנייה שנותרה ומטה', delta: per(sum(of('balance'))), kind: 'balance', items: of('balance') });
  if (unsigned.length || pCost.length) {
    steps.push({ key: 't-signed', label: 'רק מה שחתום', cum, kind: 'total', sub: 'הרצפה' });
    for (const c of unsigned) add({ key: 'u-' + c.name, label: c.name, delta: per(c.value), kind: 'unsigned', comp: c });
    if (pCost.length) add({ key: 'pcost', label: 'מימון ועלויות שקיימים רק בגלל הצנרת', delta: per(sum(pCost)), kind: 'balance', items: pCost });
    steps.push({ key: 't-all', label: 'חתום + צנרת', cum, kind: 'total' });
  } else steps.push({ key: 't-all', label: 'שווי למניה', cum, kind: 'total' });
  const value = cum;
  if (price > 0) steps.push({ key: 'price', label: 'מחיר היום', cum: price, kind: 'price', sub: `השווי ${value >= price ? 'גבוה' : 'נמוך'} ממנו ב‑${fmtPct(Math.abs(value / price - 1), 0)}` });

  // סקאלה אחת לכל השורות, כדי שרואים איך הערך גדל וקטן
  const pts = steps.flatMap((st) => [st.cum, st.cum - (st.delta ?? 0)]).concat(0);
  const lo = Math.min(...pts), hi = Math.max(...pts);
  const x = (n: number) => ((n - lo) / (hi - lo || 1)) * 100;
  const color = (k: Step['kind'], d: number) => (k === 'total' ? 'var(--ink)' : k === 'price' ? 'var(--hi)' : d < 0 ? GROUP.balance.color : k === 'balance' ? GROUP.signed.color : GROUP[k as 'signed' | 'unsigned' | 'other'].color);

  /** החישוב של רכיב אחד, או ההסבר של Opus כשאין חישוב שאפשר לפרק. */
  const detail = (c: Comp) => {
    const o0 = raw.find((r) => r.name === c.name) ?? c;
    const links = chainOf(o0);
    if (!links) return o0.note ? <div className="ov-calc"><p className="muted small ov-calc-note" dir="auto">{o0.note}</p><p className="muted small ov-calc-note">לשורה הזו אין עדיין חישוב מפורק. הוא יתווסף בריצה הבאה של Opus.</p></div> : null;
    return <Chain note={o0.note} links={links} o={overridesOf(o0, links, edits, mine, unitRatio)} shares={shares} editable={editable} value={c.value} onSet={(id, v) => setEdit(o0.name, id, v)} onProb={(v) => setProb(o0.name, v)} />;
  };
  const all = assume === 'all';

  return (
    <div className="ov-bridge">
      <div className="ov-br-row head">
        <span>למניה, בדילול מלא (<span className="ltr">{shares.toFixed(1)}M</span> מניות)
          <button type="button" className={`ov-assume-btn${all ? ' on' : ''}`} onClick={() => setAssume(all ? null : 'all')}>{all ? 'הסתר את ההנחות' : 'הצג את כל ההנחות'}</button>
        </span>
        <span>משנה ב‑</span><span>מצטבר</span><span />
        {!all && <button type="button" className={`ov-assume-btn ov-shares-btn${assume === SHARES_KEY ? ' on' : ''}`} onClick={() => setAssume(assume === SHARES_KEY ? null : SHARES_KEY)}>{assume === SHARES_KEY ? 'הסתר' : 'איך נספרו המניות'}</button>}
        {(all || assume === SHARES_KEY) && (
          <div className="ov-br-sub">
            <Chain forShares links={shareLinks} o={Object.fromEntries(Object.entries(edits[SHARES_KEY] ?? {}).filter(([k]) => shareLinks.some((l) => l.id === k)))} shares={shares} editable={editable} value={shares} onSet={(id, v) => setEdit(SHARES_KEY, id, v)} onProb={() => undefined} />
          </div>
        )}
      </div>
      {steps.map((st) => {
        if (st.key === 't-signed' && unit) {
          const on = all || assume === UNIT_KEY;
          const opusCap = unit.inputs.find((i) => i.key === 'capRate')?.value;
          return (
            <Fragment key={st.key}>
              {rowOf(st)}
              <div className="ov-br-row unitrow">
                <span className="ov-br-name">כלכלת מגה‑וואט חדש: <b className="ltr">${(unitValue(unit.kind, unitInputs(unit, ue)).total).toFixed(1)}M</b> נקי ל‑MW שנחתם
                  {!all && <button type="button" className={`ov-assume-btn${on ? ' on' : ''}`} onClick={() => setAssume(on ? null : UNIT_KEY)}>{on ? 'הסתר' : 'הכנסה ל‑MW, מקדמה, קאפקס: ערוך'}</button>}
                </span>
                {unit.kind === 'lease' && opusCap != null && editable && (
                  <span className="ov-prob ov-gcap">
                    <span className="muted small">cap rate אחיד לצנרת, בכל החברות:</span>
                    <button type="button" className={gcap.value == null ? 'on' : ''} onClick={() => setGcap(null)}>לפי Opus <span className="ltr">{pctText(opusCap)}</span></button>
                    {GCAPS.map((c) => <button key={c} type="button" className={gcap.value === c ? 'on' : ''} onClick={() => setGcap(c)}><span className="ltr">{pctText(c)}</span></button>)}
                    {gcap.own && <span className="muted small">בחברה הזו קבעת cap rate משלך (<span className="ltr">{pctText(ue.capRate)}</span>), והוא גובר על האחיד.</span>}
                  </span>
                )}
                {on && <div className="ov-br-sub"><UnitPanel u={unit} e={ue} editable={editable} fromGlobal={gcap.applied ? 'capRate' : null} onSet={(k, v) => setEdit(UNIT_KEY, k, v)} /></div>}
              </div>
            </Fragment>
          );
        }
        return rowOf(st);
      })}
    </div>
  );

  function rowOf(st: Step) {
        const from = st.kind === 'total' || st.kind === 'price' ? 0 : st.cum - (st.delta ?? 0);
        const a = Math.min(from, st.cum), b = Math.max(from, st.cum);
        const orig = st.comp ? raw.find((r) => r.name === st.comp!.name) : undefined;
        const links = orig ? chainOf(orig) : null;
        const pl = links?.find((l) => l.role === 'probability');
        const cur = st.comp ? mine[st.comp.name] : undefined;
        const showing = all || assume === st.key;
        const isOpen = open === st.key || (showing && !!st.items);
        const hasDetail = !!st.items || !!st.comp;
        return (
          <div key={st.key} id={`ov-${st.key}`} className={`ov-br-row ${st.kind}${st.items ? ' can' : ''}`}>
            <span className="ov-br-name" dir="auto" onClick={st.items ? () => setOpen(isOpen ? null : st.key) : undefined}>
              {st.items && <i className="ov-br-caret">{isOpen ? '▾' : '▸'}</i>}{st.label}
              {st.comp?.mw ? <small className="muted ltr"> · {Math.round(st.comp.mw).toLocaleString('en-US')} MW</small> : null}
              {st.sub && <small className="muted"> · {st.sub}</small>}
              {hasDetail && !all && (
                <button type="button" className={`ov-assume-btn${showing ? ' on' : ''}`} onClick={(ev) => { ev.stopPropagation(); setAssume(showing ? null : st.key); }}>{showing ? 'הסתר הנחות' : 'הצג הנחות'}</button>
              )}
            </span>
            <span className={`ltr ov-br-d ${(st.delta ?? 0) < 0 ? 'neg' : ''}`}>{st.delta == null ? '' : `${st.delta >= 0 ? '+' : '−'}${ps(Math.abs(st.delta))}`}</span>
            <b className="ltr ov-br-c">{ps(st.cum)}</b>
            <span className="ov-br-track" dir="ltr">
              {lo < 0 && <i className="zero" style={{ left: `${x(0)}%` }} />}
              <i className="bar" style={{ left: `${x(a)}%`, width: `${Math.max(0.6, x(b) - x(a))}%`, background: color(st.kind, st.delta ?? 0) }} />
            </span>
            {st.comp && showing && <div className="ov-br-sub">{detail(st.comp)}</div>}
            {editable && st.comp && pl && orig && !showing && (
              <span className="ov-prob">
                <span className="muted small">אם נחתם: <b className="ltr">{ps(per(st.comp.value / (cur ?? pl.value)))}</b> למניה (<span className="ltr">{fmtCompact(st.comp.value / (cur ?? pl.value))}</span>, אחרי עלות הבנייה) · הסתברות:</span>
                <button type="button" className={cur == null ? 'on' : ''} onClick={() => setProb(orig.name, null)}>Opus <span className="ltr">{Math.round(pl.value * 100)}%</span></button>
                {CHIPS.map((c) => <button key={c} type="button" className={cur === c ? 'on' : ''} onClick={() => setProb(orig.name, c)}><span className="ltr">{c * 100}%</span></button>)}
              </span>
            )}
            {isOpen && st.items && (
              <div className="ov-br-sub">
                {st.items.map((c, i) => (
                  <div key={i} className="ov-br-item">
                    <div><span dir="auto">{c.name}{c.mw ? <small className="muted ltr"> · {Math.round(c.mw).toLocaleString('en-US')} MW</small> : null}</span><span className={`ltr ${c.value < 0 ? 'neg' : ''}`}>{c.value >= 0 ? '+' : '−'}{ps(Math.abs(per(c.value)))}</span><span className="ltr muted">{fmtCompact(c.value)}</span></div>
                    {showing && detail(c)}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
  }
}

export default function OpusValuationView({ id, current, history, price, myProb, myEdits, onEdits, management, onProb }: { id?: number; current: OpusValuation; history: OpusValuation[]; price: number; myProb?: Record<string, number>; myEdits?: Edits; onEdits?: (m: Edits | undefined) => void; management?: number | null; onProb?: (m: Record<string, number> | undefined) => void }) {
  const all = [current, ...[...history].reverse()];
  const [at, setAt] = useState(0);
  const raw = all[at] ?? current;
  // ההסתברות שלי מחליפה את של Opus ברכיבים הלא חתומים של ההערכה האחרונה. הערך המלא (אם נחתם) נשאר של Opus.
  const mine = at === 0 ? (myProb ?? {}) : {};
  const edits: Edits = at === 0 ? (myEdits ?? {}) : {};
  const ownUnit = raw.unit ? Object.fromEntries(Object.entries(edits[UNIT_KEY] ?? {}).filter(([k]) => raw.unit!.inputs.some((i) => i.key === k))) : {};
  // cap rate אחיד לצנרת: הגדרה אחת לכל חברות השכירות. cap rate שקבעת בחברה מסוימת גובר עליו.
  const [gcapValue, setGcapValue] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/settings', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b: { pipelineCap?: number | null } | null) => { if (live && b) setGcapValue(typeof b.pipelineCap === 'number' ? b.pipelineCap : null); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const setGcap = (v: number | null) => {
    setGcapValue(v);
    void fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pipelineCap: v }) });
  };
  const leaseCap = at === 0 && raw.unit?.kind === 'lease' && raw.unit.inputs.some((i) => i.key === 'capRate');
  const ownCap = ownUnit.capRate != null;
  const gApplied = !!leaseCap && gcapValue != null && !ownCap;
  const unitEdits = gApplied ? { ...ownUnit, capRate: gcapValue! } : ownUnit;
  const gcap = { value: gcapValue, applied: gApplied, own: !!leaseCap && ownCap };
  const unitRatio = unitRatioOf(raw.unit, unitEdits);
  const comps = raw.components.map((c) => applyOverrides(c, edits, mine, unitRatio));
  const changed = comps.some((c, i) => c !== raw.components[i]);
  const setEdit = (name: string, linkId: string, val: number | null) => {
    const next = { ...(myEdits ?? {}) };
    const row = { ...(next[name] ?? {}) };
    if (val == null) delete row[linkId]; else row[linkId] = val;
    if (Object.keys(row).length) next[name] = row; else delete next[name];
    onEdits?.(Object.keys(next).length ? next : undefined);
    if (id != null) void fetch(`/api/companies/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ myEdits: next }) });
  };
  const shareLinks = sharesChain(raw);
  const shareEdits = Object.fromEntries(Object.entries(edits[SHARES_KEY] ?? {}).filter(([k]) => shareLinks.some((l) => l.id === k)));
  const sharesBase = evalChain(shareLinks, {}), sharesNext = evalChain(shareLinks, shareEdits);
  const shares = Object.keys(shareEdits).length && sharesNext > 0 && sharesBase > 0 ? (raw.shares * sharesNext) / sharesBase : raw.shares;
  const sharesChanged = shares !== raw.shares;
  const sumAll = comps.reduce((s, c) => s + c.value, 0);
  const sumUnsigned = comps.filter((c) => c.group === 'unsigned' || pipelineCost(c)).reduce((s, c) => s + c.value, 0);
  const signedOnly = (sumAll - sumUnsigned) / shares; // הרצפה: מה שחתום, פחות חוב, בנייה שנותרה ומטה
  // מתוך השווי, כמה מגיע מכל סוג של שינוי שלך. בכל שלב מוסיפים שינוי אחד על הקודמים.
  const S = (a: Comp[]) => a.reduce((t, c) => t + c.value, 0);
  const rGlobal = gApplied ? unitRatioOf(raw.unit, { capRate: gcapValue! }) : 1;
  const sOpus = S(raw.components);
  const sProb = S(raw.components.map((c) => applyOverrides(c, {}, mine, 1)));
  const sGlob = S(raw.components.map((c) => applyOverrides(c, {}, mine, rGlobal)));
  const sUnit = S(raw.components.map((c) => applyOverrides(c, {}, mine, unitRatio)));
  const mineParts = [
    { label: 'ההסתברויות שבחרת לפרויקטים לא חתומים', d: (sProb - sOpus) / raw.shares },
    { label: `cap rate אחיד לצנרת (${gApplied ? pctText(gcapValue!) : ''})`, d: (sGlob - sProb) / raw.shares },
    { label: 'כלכלת המגה‑וואט ששינית בחברה הזו', d: (sUnit - sGlob) / raw.shares },
    { label: 'שאר ההנחות ששינית (NOI, cap rate של חוזים ועוד)', d: (sumAll - sUnit) / raw.shares },
    { label: 'מספר המניות ששינית', d: sumAll / shares - sumAll / raw.shares },
  ].filter((x) => Math.abs(x.d) >= 0.005);
  const opusPerShare = sOpus / raw.shares;
  const v = changed || sharesChanged ? { ...raw, shares, components: comps, perShare: { ...raw.perShare, base: sumAll / shares } } : raw;
  const setProb = (name: string, pr: number | null) => {
    const next = { ...(myProb ?? {}) };
    if (pr == null) delete next[name]; else next[name] = pr;
    onProb?.(Object.keys(next).length ? next : undefined);
    if (id != null) void fetch(`/api/companies/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ myProb: next }) });
  };
  const jump = (key: string) => { const el = document.getElementById(`ov-${key}`); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); };
  const p = price > 0 ? price : v.price;
  const { low, base, high } = v.perShare;
  const hasUnsigned = raw.components.some((c) => c.group === 'unsigned');
  const mg = management != null && Number.isFinite(management) && management > 0 ? management : null;
  const lo = Math.min(low, p, base, hasUnsigned ? signedOnly : base) * 0.9, hi = Math.max(high, p, base, mg ?? 0) * 1.05;
  const pos = (x: number) => `${Math.max(0, Math.min(100, ((x - lo) / (hi - lo || 1)) * 100))}%`;
  const up = p > 0 ? base / p - 1 : null;
  const max = Math.max(...v.components.map((c) => Math.abs(c.value)), 1);
  const rec = reconcile(v);
  const groups = (['signed', 'unsigned', 'other', 'balance'] as const).map((g) => ({ g, items: v.components.filter((c) => c.group === g) })).filter((x) => x.items.length);
  const total = v.components.reduce((s, c) => s + c.value, 0);

  return (
    <section className="ov">
      <header className="ov-head">
        <div>
          <span className="ov-kicker">הערכת השווי של Opus</span>
          <h2 dir="auto">{v.method}</h2>
        </div>
        {all.length > 1 && (
          <select value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="הערכה קודמת">
            {all.map((x, i) => <option key={x.updatedAt} value={i}>{i === 0 ? 'האחרונה' : 'קודמת'} · {date(x.updatedAt)} · {ps(x.perShare.base)}</option>)}
          </select>
        )}
      </header>

      <div className="ov-hero">
        {hasUnsigned && <div className="ov-big tap" role="button" tabIndex={0} onClick={() => jump('t-signed')}><span>רק מה שחתום</span><b className="ltr">{ps(signedOnly)}</b><small>הרצפה: אחרי חוב, בנייה ומטה</small></div>}
        <div className="ov-big tap" role="button" tabIndex={0} onClick={() => jump('t-all')}><span>{hasUnsigned ? 'חתום + צנרת' : 'שווי למניה'}</span><b className="ltr">{ps(base)}</b>{(hasUnsigned || changed || sharesChanged) && <small>{changed || sharesChanged ? <>לפי ההנחות שלי · Opus: <span className="ltr">{ps(opusPerShare)}</span></> : 'לפי ההסתברויות של Opus'}</small>}</div>
        {mg != null && <div className="ov-big"><span>לפי ההנהלה</span><b className="ltr">{ps(mg)}</b><small>אם התחזית שלה מתממשת</small></div>}
        <div className="ov-big tap" role="button" tabIndex={0} onClick={() => jump('price')}><span>מחיר היום</span><b className="ltr">{ps(p)}</b></div>
        <div className="ov-big"><span>פער</span><b className={`ltr ${up == null ? '' : up >= 0 ? 'pos' : 'neg'}`}>{up == null ? '—' : `${up >= 0 ? '+' : ''}${fmtPct(up, 0)}`}</b></div>
      </div>

      <Bridge unit={raw.unit} ue={unitEdits} gcap={gcap} setGcap={setGcap} unitRatio={unitRatio} comps={v.components} raw={raw.components} shares={v.shares} shareLinks={shareLinks} price={p} mine={mine} editable={at === 0} setProb={setProb} edits={edits} setEdit={setEdit} />
      {mineParts.length > 0 && (
        <div className="ov-mine">
          <b>מתוך השווי, כמה מגיע מהשינויים שלך</b>
          <div><span>לפי Opus בלבד</span><span className="ltr">{ps(opusPerShare)}</span></div>
          {mineParts.map((x) => <div key={x.label}><span dir="auto">{x.label}</span><span className={`ltr ${x.d < 0 ? 'neg' : 'pos'}`}>{x.d >= 0 ? '+' : '−'}{ps(Math.abs(x.d))}</span></div>)}
          <div className="tot"><span>לפי ההנחות שלך</span><span className="ltr">{ps(sumAll / shares)}</span></div>
          <p className="muted small">כל שורה מוסיפה שינוי אחד על אלה שמעליה, ולכן הסדר משפיע מעט על החלוקה. הסכום תמיד מדויק.</p>
        </div>
      )}
      {Math.abs(rec.gap) > 0.03 && <p className="neg small">סכום הרכיבים נותן <span className="ltr">{ps(rec.computed)}</span> למניה, ו‑Opus הצהיר על <span className="ltr">{ps(base)}</span>. הפער גדול מ‑3%, ולכן כדאי להתייחס להערכה הזו בזהירות.</p>}

      <div className="ov-range" dir="ltr" aria-label="טווח השווי מול המחיר">
        <div className="ov-track"><i className="ov-band" style={{ left: pos(low), width: `calc(${pos(high)} - ${pos(low)})` }} /></div>
        <span className="ov-mark base" style={{ left: pos(base) }}><b>{ps(base)}</b><small>בסיס</small></span>
        <span className="ov-mark price" style={{ left: pos(p) }}><b>{ps(p)}</b><small>מחיר</small></span>
        {hasUnsigned && <span className="ov-mark floor" style={{ left: pos(signedOnly) }}><b>{ps(signedOnly)}</b><small>חתום</small></span>}
        {mg != null && <span className="ov-mark mgmt" style={{ left: pos(mg) }}><b>{ps(mg)}</b><small>הנהלה</small></span>}
        <span className="ov-end" style={{ left: pos(low) }}>{ps(low)}</span>
        <span className="ov-end" style={{ left: pos(high) }}>{ps(high)}</span>
      </div>

      {v.summary && <p className="ov-summary" dir="auto">{v.summary}</p>}

      <details className="ov-more">
      <summary>פירוט מלא: כל חוזה, בדולרים, ואיך הוא חושב</summary>
      <div className="ov-bars">
        {groups.map(({ g, items }) => (
          <div key={g} className="ov-group">
            <div className="ov-group-head"><i style={{ background: GROUP[g].color }} />{GROUP[g].label}<span className="muted ltr">{fmtCompact(items.reduce((s, c) => s + c.value, 0))}</span></div>
            {items.map((c, i) => (
              <div key={i} className="ov-bar" title={c.note}>
                <span className="ov-bar-name" dir="auto">{c.name}{c.mw ? <small className="muted ltr"> · {Math.round(c.mw).toLocaleString('en-US')} MW</small> : null}</span>
                <span className="ov-bar-track"><i style={{ width: `${(Math.abs(c.value) / max) * 100}%`, background: GROUP[g].color, opacity: c.value < 0 && g !== 'balance' ? 0.5 : 1 }} /></span>
                <span className={`ov-bar-val ltr ${c.value < 0 ? 'neg' : ''}`}>{fmtCompact(c.value)}<small className="muted"> · {ps(c.value / v.shares)}</small></span>
                {c.note && <span className="ov-bar-note muted small" dir="auto">{c.note}</span>}
              </div>
            ))}
          </div>
        ))}
        <div className="ov-total"><span>שווי לבעלי המניות</span><b className="ltr">{fmtCompact(total)}</b><span className="muted small">÷ <span className="ltr">{v.shares.toFixed(1)}M</span> מניות = <b className="ltr">{ps(rec.computed)}</b></span></div>
      </div>
      </details>

      {v.scenarios.length > 0 && (
        <>
          <h3>תרחישים</h3>
          <div className="ov-scen">
            {v.scenarios.map((s, i) => (
              <div key={i} className="ov-scen-card">
                <span dir="auto">{s.name}</span>
                <b className={`ltr ${p > 0 ? (s.perShare >= p ? 'pos' : 'neg') : ''}`}>{ps(s.perShare)}</b>
                <small dir="auto">{s.what}</small>
              </div>
            ))}
          </div>
        </>
      )}

      {v.operating && (() => {
        const o = v.operating;
        const top = Math.max(...o.path.map((x) => x.revenue), 1);
        return (
          <>
            <h3>הכנסות ו‑EBITDA לפי התזה הזו</h3>
            <div className="ov-op" dir="ltr">
              {o.path.map((x) => (
                <div key={x.year} className="ov-op-col" title={`${x.year}: הכנסות ${fmtCompact(x.revenue)}, EBITDA ${fmtCompact(x.ebitda)}`}>
                  <div className="ov-op-bars">
                    <i className="rev" style={{ height: `${(x.revenue / top) * 100}%` }} />
                    <i className="ebitda" style={{ height: `${(Math.max(0, x.ebitda) / top) * 100}%` }} />
                  </div>
                  <b>{x.year}</b>
                  <span>{fmtCompact(x.revenue)}</span>
                  <span className={x.ebitda < 0 ? 'neg' : 'ov-op-e'}>{fmtCompact(x.ebitda)}</span>
                  <small>{fmtPct(x.ebitda / x.revenue, 0)}</small>
                </div>
              ))}
            </div>
            <p className="muted small"><i className="ov-dot rev" /> הכנסות · <i className="ov-dot ebitda" /> EBITDA · השורה התחתונה היא המרווח. בטווח הארוך: צמיחה של <span className="ltr">{fmtPct(o.longTermGrowth, 0)}</span> בשנה ומרווח של <span className="ltr">{fmtPct(o.longTermMargin, 0)}</span>. המספרים האלה הם נקודת המוצא "התזה של Opus" במטריצה שלמטה.{o.note ? ` ${o.note}` : ''}</p>
          </>
        );
      })()}

      <h3>ההנחות</h3>
      <div className="table-wrap">
        <table className="dv-table ov-assume">
          <tbody>
            {v.assumptions.map((a, i) => (
              <tr key={i}>
                <td><strong dir="auto">{a.name}</strong>{a.why && <span className="dv-sub" dir="auto">{a.why}</span>}</td>
                <td className="num"><span className="ltr" dir="auto">{a.value}</span></td>
                <td><span className={`ov-tag ${a.tag}`}>{TAG[a.tag]}</span>{a.url && <a className="small" href={a.url} target="_blank" rel="noreferrer"> מקור</a>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {v.methodWhy && <details className="ov-more"><summary>למה השיטה הזו</summary><p dir="auto">{v.methodWhy}</p></details>}
      {v.risks.length > 0 && <details className="ov-more"><summary>מה יכול להפיל את ההערכה</summary><ul>{v.risks.map((r, i) => <li key={i} dir="auto">{r}</li>)}</ul></details>}
      {v.sources.length > 0 && <details className="ov-more"><summary>מקורות ({v.sources.length})</summary><ul>{v.sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noreferrer" dir="auto">{s.title || s.url}</a></li>)}</ul></details>}
      <p className="muted small">עודכן <span className="ltr">{date(v.updatedAt)}</span>. Opus בחר את השיטה ואת ההנחות; האתר רק בדק שהמספרים מסתכמים.</p>
    </section>
  );
}
