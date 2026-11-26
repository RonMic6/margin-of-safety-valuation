'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import CountUp from './CountUp';
import ExtractPanel, { ArchivePanel } from './ExtractPanel';
import KpiPanel, { LensCard } from './KpiPanel';
import MarketView from './MarketView';
import NumInput from './NumInput';
import ReportView from './ReportView';
import { SourceProvider } from './SourceDrawer';
import FilingFreshness from './FilingFreshness';
import OpusValuationView from './OpusValuationView';
import ForeignFilerNote from './ForeignFilerNote';
import GrowthHistory from './GrowthHistory';
import RunPanel from './RunPanel';
import ThreeValuations from './ThreeValuations';
import { threeValuations } from '@/lib/three';
import ValuationView from './ValuationView';
import { marketShares } from '@/lib/dilution';
import { seedMultiple } from '@/lib/market';
import { applyStatements } from '@/lib/statements';
import { DRIVER_META, ENGINE_DRIVERS, ENGINE_LABELS, SCENARIO_LABELS, ensureDrivers } from '@/lib/defaults';
import { fmtDriver, fmtMoney, fmtPct, fmtPrice } from '@/lib/format';
import type {
  CompanyData, Driver, DriverKey, EngineKind, GuidanceType, Project, ScenarioKey, ValueBasis, ValueCategory, ValueMapItem, AgentRequest, RunKind, RunMode,
} from '@/lib/types';
import { expectedReturn, impliedDriver, valueCompany } from '@/lib/valuation';

type Tab = 'report' | 'market' | 'kpis' | 'extract' | 'archive' | 'overview' | 'base' | 'valueMap' | 'drivers' | 'projects';

const SCENARIOS: ScenarioKey[] = ['bear', 'base', 'bull'];

const CATEGORY_LABELS: Record<ValueCategory, string> = {
  consolidated: 'פעילות מאוחדת (בתוך המנוע)',
  equityMethod: 'חברה כלולה — שווי מאזני',
  nonOperating: 'נכס לא תפעולי',
  liability: 'התחייבות',
};
const BASIS_LABELS: Record<ValueBasis, string> = { book: 'ערך בספרים', market: 'שווי שוק', model: 'מודל נפרד' };
const GUIDANCE_LABELS: Record<GuidanceType, string> = { numeric: 'תחזית מספרית', soft: 'יעד רך', qualitative: 'איכותית' };

const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const signClass = (n: number | null) => (n == null ? '' : n >= 0 ? 'pos' : 'neg');

export default function CompanyEditor({ id, initial }: { id: number; initial: CompanyData }) {
  const router = useRouter();
  const [data, setData] = useState<CompanyData>(() => ensureDrivers(initial));
  const [tab, setTab] = useState<Tab>('report');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const lastSaved = useRef(JSON.stringify(ensureDrivers(initial)));

  // שמירה אוטומטית זמן קצר אחרי השינוי האחרון
  useEffect(() => {
    const body = JSON.stringify(data);
    if (body === lastSaved.current) return;
    setSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/companies/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
        if (!res.ok) throw new Error();
        lastSaved.current = body;
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [data, id]);

  const results = useMemo(() => {
    const implied = {} as Record<DriverKey, number | null>;
    for (const key of ENGINE_DRIVERS[data.engine]) implied[key] = impliedDriver(data, key);
    return {
      bear: valueCompany(data, 'bear'),
      base: valueCompany(data, 'base'),
      bull: valueCompany(data, 'bull'),
      ret: expectedReturn(data),
      implied,
    };
  }, [data]);

  // מעבר למנוע המכפיל זורע מיד מכפיל שנגזר מהצמיחה, במקום ברירת מחדל שרירותית
  const patch = (p: Partial<CompanyData>) => setData((d) => seedMultiple(ensureDrivers({ ...d, ...p })));
  const patchDriver = (key: DriverKey, p: Partial<Driver>) =>
    setData((d) => ({ ...d, drivers: d.drivers.map((x) => (x.key === key ? { ...x, ...p } : x)) }));
  const patchItem = (itemId: string, p: Partial<ValueMapItem>) =>
    setData((d) => ({
      ...d,
      valueMap: d.valueMap.map((x) => {
        if (x.id !== itemId) return x;
        const next = { ...x, ...p };
        // בבסיס "ערך בספרים" השווי עוקב אחרי הערך בספרים
        if (next.basis === 'book') next.value = next.bookValue;
        return next;
      }),
    }));
  const patchProject = (projectId: string, p: Partial<Project>) =>
    setData((d) => ({ ...d, projects: d.projects.map((x) => (x.id === projectId ? { ...x, ...p } : x)) }));

  const addItem = (category: ValueCategory) =>
    patch({ valueMap: [...data.valueMap, { id: uid(), category, name: '', bookValue: 0, value: 0, basis: 'book', note: '' }] });
  const addProject = () =>
    patch({
      projects: [
        ...data.projects,
        { id: uid(), name: '', ownership: 1, probability: 1, capex: 0, buildYears: 0, annualCashFlow: 0, lifeYears: 20, discountRate: 0.08 },
      ],
    });

  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState('');
  /** רענון מלא בלי מודל שפה: דוחות מה‑SEC ומחיר שוק. השרת מעדכן ומחזיר את המודל החדש. */
  async function refreshData() {
    setRefreshing(true);
    setRefreshNote('');
    try {
      const res = await fetch(`/api/companies/${id}/import-sec`, { method: 'POST' });
      const body = await res.json();
      if (body.data) {
        const fresh = ensureDrivers(body.data as CompanyData);
        lastSaved.current = JSON.stringify(fresh);
        setData(fresh);
      }
      setRefreshNote([body.secError, body.quoteError].filter(Boolean).join(' ') || 'הנתונים עודכנו.');
    } catch {
      setRefreshNote('הרענון נכשל. בדוק את החיבור לרשת.');
    } finally {
      setRefreshing(false);
    }
  }

  /** מכניס את החברה לתור הקריאה של שיחת המשקיעים והמצגת. */
  async function requestRun(text?: string, mode?: RunMode, kind?: RunKind): Promise<boolean> {
    try {
      const res = await fetch(`/api/companies/${id}/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, mode, kind }) });
      if (res.status === 404) setRefreshNote('החברה הזו נמחקה ואינה קיימת יותר. חזור לרשימת החברות.');
      if (!res.ok) return false;
      const { request } = (await res.json()) as { request: AgentRequest };
      setData((d) => ({ ...d, requests: [...(d.requests ?? []), request], ...(kind === 'deals' || kind === 'valuation' ? {} : { analysis: { status: 'pending' as const, requestedAt: request.createdAt } }) }));
      return true;
    } catch {
      return false;
    }
  }

  /** קובע כמה מניות רגילות מייצגת מניה אחת שנסחרת בארה"ב, ומושך את הדוחות מחדש לפי זה. */
  async function setAdrRatio(adrRatio: number) {
    const res = await fetch(`/api/companies/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adrRatio }) });
    if (res.ok) await refreshData();
    else setRefreshNote('העדכון נכשל. נסה שוב.');
  }

  // כל עוד החברה בתור לקריאה, בודקים מדי חצי דקה אם התרחיש של ההנהלה כבר נכנס, כדי שהעמוד יתעדכן לבד
  const running = (data.requests ?? []).some((r) => r.status === 'queued' || r.status === 'running');
  // מחיר המניה מתעדכן בשרת כל רבע שעה בזמן המסחר; העמוד בודק פעם בדקה ומציג את המחיר החדש
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/companies/${id}`, { cache: 'no-store' });
        if (!res.ok) return;
        const s = ((await res.json()) as { data: CompanyData }).data;
        setData((d) => (s.market.price !== d.market.price || s.market.at !== d.market.at ? { ...d, market: { ...d.market, price: s.market.price, asOf: s.market.asOf, at: s.market.at } } : d));
      } catch {
        /* ננסה שוב בסבב הבא */
      }
    }, 60_000);
    return () => clearInterval(t);
  }, [id]);

  const pendingReading = running || data.analysis?.status === 'pending' || (!data.managementCase && !!data.statements);
  useEffect(() => {
    if (!pendingReading) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/companies/${id}`, { cache: 'no-store' });
        if (!res.ok) return;
        const s = ((await res.json()) as { data: CompanyData }).data;
        const sig = (x: CompanyData) => [x.managementCase?.updatedAt, x.analysis?.status, x.inbox?.length ?? 0, x.refreshedAt, (x.requests ?? []).map((r) => r.id + r.status + (r.stage ?? '')).join(), x.dealModel?.updatedAt, x.opusValuation?.updatedAt].join('|');
        setData((d) =>
          sig(s) !== sig(d)
            ? {
                ...d,
                managementCase: s.managementCase, analysis: s.analysis, inbox: s.inbox, archive: s.archive, snapshots: s.snapshots,
                requests: s.requests, refreshedAt: s.refreshedAt, managementHistory: s.managementHistory, dealModel: s.dealModel, dealHistory: s.dealHistory, opusValuation: s.opusValuation, opusValuationHistory: s.opusValuationHistory, kpis: s.kpis, capacity: s.capacity,
                // הריצה מרעננת גם מחיר ודוחות; הם מגיעים מהשרת ואינם נערכים בעמוד
                statements: s.statements, market: s.market, dilutionModel: s.dilutionModel,
              }
            : d,
        );
      } catch {
        /* ננסה שוב בסבב הבא */
      }
    }, running ? 6000 : 30000);
    return () => clearInterval(t);
  }, [id, pendingReading, running]);

  const [confirmRemove, setConfirmRemove] = useState(false);
  async function remove() {
    const res = await fetch(`/api/companies/${id}`, { method: 'DELETE' });
    if (res.ok) {
      router.push('/');
      router.refresh();
    }
  }

  const engineKeys = ENGINE_DRIVERS[data.engine];
  const price = data.market.price;
  const base = results.base;
  const tabs: [Tab, string][] = [
    ['report', 'הדוח החזותי'],
    ['market', 'מה השוק מתמחר'],
    ['kpis', 'מדדי מפתח'],
    ['extract', 'מקורות'],
    ['overview', 'הערכת שווי'],
    ['base', 'נתוני בסיס ושוק'],
    ['valueMap', 'מפת ערך'],
    ['drivers', 'מניעים ותרחישים'],
    ...(data.engine === 'projectNpv' ? ([['projects', 'פרויקטים']] as [Tab, string][]) : []),
    ['archive', 'ארכיון'],
  ];

  const sumOf = (c: string) => data.valueMap.filter((v) => v.category === c).reduce((x, v) => x + v.value, 0);
  const marketCap = price * marketShares(data);
  const enterpriseValue = marketCap > 0 ? marketCap + sumOf('liability') - sumOf('nonOperating') - sumOf('equityMethod') : 0;

  return (
    <SourceProvider id={id} st={data.statements}>
      <div className="row spread">
        <div>
          <h1>
            <span className="ltr">{data.ticker}</span> {data.name && <span className="muted">· {data.name}</span>}
          </h1>
          <span className="badge">{ENGINE_LABELS[data.engine]}</span>
        </div>
        <div className="row">
          {refreshNote && <span className="muted small">{refreshNote}</span>}
          <button className="btn ghost" onClick={refreshData} disabled={refreshing} title="מושך מחיר ודוחות מה‑SEC. לא קורא שיחות משקיעים.">
            {refreshing ? 'מרענן…' : 'רענון מחיר ודוחות'}
          </button>
        <span className={`save-state ${saveState === 'error' ? 'error' : ''}`}>
          {saveState === 'saved' ? 'נשמר' : saveState === 'saving' ? 'שומר…' : 'השמירה נכשלה'}
        </span>
        </div>
      </div>

      <RunPanel id={id} requests={data.requests ?? []} onChanged={(requests) => setData((d) => ({ ...d, requests }))} onRun={requestRun} stale={!!data.managementCase && data.analysis?.status === 'pending'} />

      <FilingFreshness data={data} />
      <ForeignFilerNote data={data} busy={refreshing} onSet={setAdrRatio} />

      {data.opusValuation && <OpusValuationView id={id} current={data.opusValuation} history={data.opusValuationHistory ?? []} price={data.market.price} myProb={data.myProb} myEdits={data.myEdits} onEdits={(myEdits) => setData((d) => ({ ...d, myEdits }))} management={threeValuations(data)?.management.perShare ?? null} onProb={(myProb) => setData((d) => ({ ...d, myProb }))} />}

      <ThreeValuations data={data} id={id} />

      {data.statements && <GrowthHistory st={data.statements} />}

      <div className="tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'report' && (
        <div className="tab-panel">
          <ReportView
            data={data}
            onImport={(st) => setData((d) => seedMultiple(ensureDrivers(applyStatements(d, st))))}
            onDilution={(dilutionModel) => setData((d) => ({ ...d, dilutionModel }))}
            onSegments={(segments) =>
              setData((d) => (d.statements ? { ...d, statements: { ...d.statements, income: { ...d.statements.income, segments } } } : d))
            }
          />
        </div>
      )}

      {tab === 'kpis' && (
        <div className="tab-panel">
          <KpiPanel data={data} onChange={patch} />
        </div>
      )}

      {!data.lens?.chosen && tab !== 'kpis' && <LensCard data={data} onChange={patch} />}

      {tab === 'market' && (
        <div className="tab-panel">
          <MarketView data={data} marketCap={marketCap} enterpriseValue={enterpriseValue} />
        </div>
      )}

      {tab === 'extract' && (
        <div className="tab-panel">
          <ExtractPanel id={id} data={data} onApply={(next) => setData(ensureDrivers(next))} />
        </div>
      )}

      {tab === 'archive' && (
        <div className="tab-panel">
          <ArchivePanel id={id} data={data} />
        </div>
      )}

      {tab === 'overview' && (
        <div className="tab-panel">
          <ValuationView
            data={data}
            results={results}
            marketCap={marketCap}
            enterpriseValue={enterpriseValue}
            onDriver={(key, scenario, value) =>
              setData((d) => ({ ...d, drivers: d.drivers.map((x) => (x.key === key ? { ...x, scenarios: { ...x.scenarios, [scenario]: value } } : x)) }))
            }
            onGoto={(t) => {
              setTab(t);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
          <details className="raw-tables">
            <summary>טבלאות מפורטות</summary>
          {base.bridge.warnings.map((w, i) => (
            <div key={i} className={`notice ${w.level}`}>{w.message}</div>
          ))}
          {data.engine === 'dcf' && !Number.isFinite(base.ev) && (
            <div className="notice warn">שיעור ההיוון חייב להיות גבוה מהצמיחה הפרמננטית.</div>
          )}

          <div className="card">
            <h2>הגשר לבעלי המניות — תרחיש בסיס</h2>
            <div className="table-wrap">
              <table>
                <tbody>
                  {base.bridge.lines.map((l, i) => (
                    <tr key={i} className={l.kind === 'equity' ? 'total' : ''}>
                      <td>{l.label}</td>
                      <td className="num"><span className={`ltr ${l.amount < 0 ? 'neg' : ''}`}>{fmtMoney(l.amount)}</span></td>
                    </tr>
                  ))}
                  <tr>
                    <td>מניות בדילול מלא (מיליונים)</td>
                    <td className="num"><span className="ltr">{fmtMoney(data.market.dilutedShares, 1)}</span></td>
                  </tr>
                  <tr className="total">
                    <td>ערך למניה</td>
                    <td className="num"><span className="ltr">{fmtPrice(base.perShare)}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="muted small" style={{ marginTop: 10 }}>סכומים במיליוני דולר.</p>
          </div>

          <div className="card">
            <h2>שלוש השכבות: היסטוריה, הנהלה, שוק</h2>
            <p className="muted small">
              "השוק מגלם" הוא ערך המניע שמשווה את הערך למניה למחיר, כששאר המניעים בתרחיש הבסיס.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>מניע</th>
                    <th className="num">היסטורי</th>
                    <th className="num">הנהלה</th>
                    <th className="num">התרחיש שלי</th>
                    <th className="num">השוק מגלם</th>
                  </tr>
                </thead>
                <tbody>
                  {engineKeys.filter((k) => DRIVER_META[k].solveRange).map((k) => {
                    const d = data.drivers.find((x) => x.key === k)!;
                    const f = DRIVER_META[k].format;
                    return (
                      <tr key={k}>
                        <td>{DRIVER_META[k].label}</td>
                        <td className="num"><span className="ltr">{fmtDriver(d.historical, f)}</span></td>
                        <td className="num"><span className="ltr">{fmtDriver(d.management, f)}</span></td>
                        <td className="num"><span className="ltr">{fmtDriver(d.scenarios.base, f)}</span></td>
                        <td className="num"><strong className="ltr">{fmtDriver(results.implied[k], f)}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!(price > 0) && <p className="muted small">הזן מחיר שוק כדי לראות מה השוק מגלם.</p>}
          </div>

          {base.dcf && (
            <div className="card">
              <h2>תחזית התזרים — תרחיש בסיס</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>שנה</th><th className="num">הכנסות</th><th className="num">EBITDA</th><th className="num">מס</th>
                      <th className="num">השקעות</th><th className="num">הון חוזר</th><th className="num">תזרים חופשי</th><th className="num">ערך נוכחי</th>
                    </tr>
                  </thead>
                  <tbody>
                    {base.dcf.rows.map((r) => (
                      <tr key={r.year}>
                        <td>{r.year}</td>
                        {[r.revenue, r.ebitda, r.tax, r.capex, r.deltaNwc, r.fcff, r.pv].map((n, i) => (
                          <td key={i} className="num"><span className="ltr">{fmtMoney(n)}</span></td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={7}>ערך סופי (מהוון)</td>
                      <td className="num"><span className="ltr">{fmtMoney(base.dcf.pvTerminal)}</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {Number.isFinite(base.ev) && base.ev !== 0 && (
                <p className="muted small" style={{ marginTop: 10 }}>
                  הערך הסופי מהווה <span className="ltr">{fmtPct(base.dcf.pvTerminal / base.ev, 0)}</span> משווי הפעילות.
                </p>
              )}
            </div>
          )}

          {base.projects && (
            <div className="card">
              <h2>סכום החלקים — תרחיש בסיס</h2>
              {base.projects.length === 0 ? (
                <p className="muted">עדיין אין פרויקטים. הוסף אותם בלשונית "פרויקטים".</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>פרויקט</th><th className="num">NPV (100%)</th><th className="num">חלק החברה, משוקלל</th></tr>
                    </thead>
                    <tbody>
                      {base.projects.map((p) => (
                        <tr key={p.id}>
                          <td>{p.name || 'פרויקט ללא שם'}</td>
                          <td className="num"><span className="ltr">{fmtMoney(p.npv)}</span></td>
                          <td className="num"><span className="ltr">{fmtMoney(p.attributable)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          </details>
        </div>
      )}

      {tab === 'base' && (
        <>
          <div className="card">
            <h2>החברה</h2>
            <div className="form-grid">
              <div className="field">
                <label>טיקר</label>
                <input dir="ltr" value={data.ticker} onChange={(e) => patch({ ticker: e.target.value.toUpperCase() })} />
              </div>
              <div className="field">
                <label>שם</label>
                <input value={data.name} onChange={(e) => patch({ name: e.target.value })} />
              </div>
              <div className="field">
                <label>מנוע הערכה</label>
                <select value={data.engine} onChange={(e) => patch({ engine: e.target.value as EngineKind })}>
                  {(Object.keys(ENGINE_LABELS) as EngineKind[]).map((k) => (
                    <option key={k} value={k}>{ENGINE_LABELS[k]}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>נתוני הדוח האחרון (מיליוני דולר)</h2>
            <div className="form-grid">
              <div className="field">
                <label>תקופה</label>
                <input dir="ltr" placeholder="FY2025" value={data.base.period} onChange={(e) => patch({ base: { ...data.base, period: e.target.value } })} />
              </div>
              <div className="field">
                <label>הכנסות</label>
                <NumInput value={data.base.revenue} onChange={(v) => patch({ base: { ...data.base, revenue: v ?? 0 } })} />
              </div>
              <div className="field">
                <label>EBITDA</label>
                <NumInput value={data.base.ebitda} onChange={(v) => patch({ base: { ...data.base, ebitda: v ?? 0 } })} />
              </div>
              <div className="field">
                <label>מרווח EBITDA נוכחי</label>
                <span className="ltr">{fmtPct(data.base.revenue > 0 ? data.base.ebitda / data.base.revenue : null)}</span>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>שוק</h2>
            <div className="form-grid">
              <div className="field">
                <label>מחיר מניה ($)</label>
                <NumInput value={data.market.price} onChange={(v) => patch({ market: { ...data.market, price: v ?? 0 } })} />
              </div>
              <div className="field">
                <label>מניות בדילול מלא (מיליונים)</label>
                <NumInput value={data.market.dilutedShares} onChange={(v) => patch({ market: { ...data.market, dilutedShares: v ?? 0 } })} />
              </div>
              <div className="field">
                <label>תאריך המחיר</label>
                <input type="date" value={data.market.asOf} onChange={(e) => patch({ market: { ...data.market, asOf: e.target.value } })} />
              </div>
              <div className="field">
                <label>שווי שוק (מיליוני דולר)</label>
                <span className="ltr">{fmtMoney(price * data.market.dilutedShares)}</span>
              </div>
            </div>
          </div>

          <div className="card">
            <h2>הגדרות המודל</h2>
            <div className="form-grid">
              {(data.engine === 'dcf' || data.engine === 'sotp') && (
                <div className="field">
                  <label>שנות תחזית</label>
                  <NumInput value={data.horizonYears} onChange={(v) => patch({ horizonYears: Math.min(15, Math.max(1, Math.round(v ?? 5))) })} />
                </div>
              )}
              {data.engine === 'ebitdaMultiple' && (
                <div className="field">
                  <label>שנים להתכנסות המחיר לערך</label>
                  <NumInput value={data.convergenceYears} onChange={(v) => patch({ convergenceYears: Math.max(1, v ?? 3) })} />
                </div>
              )}
              <div className="field">
                <label>סף מהותיות לפריט במפת הערך</label>
                <NumInput kind="pct" value={data.materialityThreshold} onChange={(v) => patch({ materialityThreshold: v ?? 0.05 })} />
              </div>
            </div>
            <div className="field" style={{ marginTop: 14 }}>
              <label>הערות</label>
              <textarea rows={3} value={data.notes} onChange={(e) => patch({ notes: e.target.value })} />
            </div>
          </div>

          {confirmRemove ? (
            <div className="row">
              <span>למחוק את <span className="ltr">{data.ticker}</span>? כל הנתונים וההיסטוריה יימחקו, ואי אפשר לשחזר.</span>
              <button className="btn danger" onClick={remove}>מחק לצמיתות</button>
              <button className="btn ghost" onClick={() => setConfirmRemove(false)}>ביטול</button>
            </div>
          ) : (
            <button className="btn danger" onClick={() => setConfirmRemove(true)}>מחיקת החברה</button>
          )}
        </>
      )}

      {tab === 'valueMap' && (
        <div className="card">
          <h2>מפת ערך</h2>
          <p className="muted small">
            כל פריט מוערך פעם אחת בדיוק. חברה כלולה ונכס לא תפעולי מתווספים בגשר; התחייבות מופחתת; פעילות מאוחדת כבר
            בתוך שווי הפעילות ומופיעה כאן לתיעוד בלבד. סכומים במיליוני דולר.
          </p>
          {data.valueMap.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>סיווג</th><th>שם</th><th>ערך בספרים</th><th>בסיס השווי</th><th>שווי בהערכה</th><th>הערה</th><th></th></tr>
                </thead>
                <tbody>
                  {data.valueMap.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <select value={it.category} onChange={(e) => patchItem(it.id, { category: e.target.value as ValueCategory })}>
                          {(Object.keys(CATEGORY_LABELS) as ValueCategory[]).map((c) => (
                            <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                          ))}
                        </select>
                      </td>
                      <td><input value={it.name} onChange={(e) => patchItem(it.id, { name: e.target.value })} /></td>
                      <td><NumInput label="ערך בספרים" value={it.bookValue} onChange={(v) => patchItem(it.id, { bookValue: v ?? 0 })} /></td>
                      <td>
                        <select value={it.basis} onChange={(e) => patchItem(it.id, { basis: e.target.value as ValueBasis })}>
                          {(Object.keys(BASIS_LABELS) as ValueBasis[]).map((b) => (
                            <option key={b} value={b}>{BASIS_LABELS[b]}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {it.basis === 'book' ? (
                          <span className="ltr">{fmtMoney(it.value)}</span>
                        ) : (
                          <NumInput label="שווי בהערכה" value={it.value} onChange={(v) => patchItem(it.id, { value: v ?? 0 })} />
                        )}
                      </td>
                      <td><input value={it.note} onChange={(e) => patchItem(it.id, { note: e.target.value })} /></td>
                      <td>
                        <button className="link" onClick={() => patch({ valueMap: data.valueMap.filter((x) => x.id !== it.id) })}>הסרה</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={() => addItem('liability')}>+ התחייבות</button>
            <button className="btn ghost" onClick={() => addItem('nonOperating')}>+ נכס לא תפעולי</button>
            <button className="btn ghost" onClick={() => addItem('equityMethod')}>+ חברה כלולה</button>
            <button className="btn ghost" onClick={() => addItem('consolidated')}>+ פעילות מאוחדת</button>
          </div>
        </div>
      )}

      {tab === 'drivers' && (
        <div className="card">
          <h2>מניעים ותרחישים</h2>
          <p className="muted small">
            לכל מניע: מה קרה בעבר, מה ההנהלה אמרה, ומה אתה מניח בכל תרחיש. אמירה איכותית מתועדת ואינה משנה מספרים.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>מניע</th><th>היסטורי</th><th>הנהלה</th><th>סוג האמירה</th>
                  {SCENARIOS.map((s) => <th key={s}>{SCENARIO_LABELS[s]}</th>)}
                </tr>
              </thead>
              <tbody>
                {engineKeys.map((k) => {
                  const d = data.drivers.find((x) => x.key === k)!;
                  const meta = DRIVER_META[k];
                  const kind = meta.format === 'num' ? 'num' : meta.format;
                  const canApply = d.management != null && d.managementType !== 'qualitative' && d.management !== d.scenarios.base;
                  return [
                    <tr key={k}>
                      <td>{meta.label}</td>
                      <td><NumInput label="היסטורי" kind={kind} nullable value={d.historical} onChange={(v) => patchDriver(k, { historical: v })} /></td>
                      <td><NumInput label="הנהלה" kind={kind} nullable value={d.management} onChange={(v) => patchDriver(k, { management: v })} /></td>
                      <td>
                        <select value={d.managementType ?? ''} onChange={(e) => patchDriver(k, { managementType: (e.target.value || null) as GuidanceType | null })}>
                          <option value="">—</option>
                          {(Object.keys(GUIDANCE_LABELS) as GuidanceType[]).map((g) => (
                            <option key={g} value={g}>{GUIDANCE_LABELS[g]}</option>
                          ))}
                        </select>
                      </td>
                      {SCENARIOS.map((s) => (
                        <td key={s}>
                          <NumInput label={SCENARIO_LABELS[s]} kind={kind} value={d.scenarios[s]} onChange={(v) => patchDriver(k, { scenarios: { ...d.scenarios, [s]: v ?? 0 } })} />
                        </td>
                      ))}
                    </tr>,
                    <tr key={k + '-quote'} className="quote-row">
                      <td></td>
                      <td colSpan={5}>
                        <input placeholder="ציטוט או מקור מהשיחה / מהמצגת" value={d.managementQuote} onChange={(e) => patchDriver(k, { managementQuote: e.target.value })} />
                      </td>
                      <td>
                        {canApply && (
                          <button className="link" onClick={() => patchDriver(k, { scenarios: { ...d.scenarios, base: d.management! } })}>
                            אמץ לבסיס
                          </button>
                        )}
                      </td>
                    </tr>,
                  ];
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'projects' && data.engine === 'projectNpv' && (
        <div className="card">
          <h2>פרויקטים</h2>
          <p className="muted small">
            ההשקעה נפרסת שווה בשנות ההקמה, ואחריהן תזרים שנתי קבוע לאורך חיי הפרויקט. סכומים במיליוני דולר, לפי 100% מהפרויקט.
          </p>
          {data.projects.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>שם</th><th>חלק החברה</th><th>הסתברות</th><th>יתרת השקעה</th><th>שנות הקמה</th>
                    <th>תזרים שנתי</th><th>שנות הפעלה</th><th>שיעור היוון</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.projects.map((p) => (
                    <tr key={p.id}>
                      <td><input value={p.name} onChange={(e) => patchProject(p.id, { name: e.target.value })} /></td>
                      <td><NumInput label="חלק החברה" kind="pct" value={p.ownership} onChange={(v) => patchProject(p.id, { ownership: v ?? 0 })} /></td>
                      <td><NumInput label="הסתברות" kind="pct" value={p.probability} onChange={(v) => patchProject(p.id, { probability: v ?? 0 })} /></td>
                      <td><NumInput label="יתרת השקעה" value={p.capex} onChange={(v) => patchProject(p.id, { capex: v ?? 0 })} /></td>
                      <td><NumInput label="שנות הקמה" value={p.buildYears} onChange={(v) => patchProject(p.id, { buildYears: Math.max(0, Math.round(v ?? 0)) })} /></td>
                      <td><NumInput label="תזרים שנתי" value={p.annualCashFlow} onChange={(v) => patchProject(p.id, { annualCashFlow: v ?? 0 })} /></td>
                      <td><NumInput label="שנות הפעלה" value={p.lifeYears} onChange={(v) => patchProject(p.id, { lifeYears: Math.max(0, Math.round(v ?? 0)) })} /></td>
                      <td><NumInput label="שיעור היוון" kind="pct" value={p.discountRate} onChange={(v) => patchProject(p.id, { discountRate: v ?? 0 })} /></td>
                      <td>
                        <button className="link" onClick={() => patch({ projects: data.projects.filter((x) => x.id !== p.id) })}>הסרה</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={addProject}>+ פרויקט</button>
          </div>
        </div>
      )}
    </SourceProvider>
  );
}
