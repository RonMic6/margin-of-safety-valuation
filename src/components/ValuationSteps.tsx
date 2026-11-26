'use client';

import NumInput from './NumInput';
import { DRIVER_META, ENGINE_LABELS, SCENARIO_LABELS } from '@/lib/defaults';
import { fmtDriver, fmtMoney, fmtPct, fmtPrice, fmtShares } from '@/lib/format';
import type { CompanyData, DriverKey, ScenarioKey } from '@/lib/types';
import { seedFromHistory } from '@/lib/statements';
import { type Valuation, scenarioValues } from '@/lib/valuation';

const SCENARIOS: ScenarioKey[] = ['bear', 'base', 'bull'];
const usd = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : `$${fmtMoney(n, Math.abs(n) < 100 ? 1 : 0)}M`);

/** טבעת: כמה מהערך כבר משולם במחיר. מה שנשאר ריק הוא מרווח הביטחון. */
function Ring({ price, value }: { price: number; value: number }) {
  const ok = price > 0 && value > 0;
  const ratio = ok ? price / value : 0;
  const TICKS = 60;
  const lit = Math.round(Math.min(1, ratio) * TICKS);
  const over = ratio > 1;
  return (
    <div className="ring" role="img" aria-label={ok ? `המחיר הוא ${Math.round(ratio * 100)} אחוז מהערך` : 'חסר מחיר או ערך'}>
      <svg viewBox="0 0 200 200">
        {Array.from({ length: TICKS }, (_, i) => {
          const a = (i / TICKS) * 2 * Math.PI - Math.PI / 2;
          const on = i < lit;
          return (
            <line
              key={i}
              x1={100 + Math.cos(a) * 74}
              y1={100 + Math.sin(a) * 74}
              x2={100 + Math.cos(a) * 92}
              y2={100 + Math.sin(a) * 92}
              className={`tick ${on ? (over ? 'over' : 'on') : ''}`}
              style={{ animationDelay: `${i * 0.012}s` }}
            />
          );
        })}
      </svg>
      <div className="ring-center">
        <strong className="ltr">{ok ? `${Math.round(ratio * 100)}%` : '—'}</strong>
        <span>מהערך משולם במחיר</span>
      </div>
    </div>
  );
}

function Step({ n, title, why, children }: { n: number; title: string; why: string; children: React.ReactNode }) {
  return (
    <li className="step reveal">
      <div className="step-num ltr" aria-hidden>{n}</div>
      <div className="step-body">
        <h3>{title}</h3>
        <p className="step-why">{why}</p>
        {children}
      </div>
    </li>
  );
}

/** שורת חישוב: הביטוי עם המספרים האמיתיים, והתוצאה. */
function Equation({ parts, result, label }: { parts: React.ReactNode; result: string; label: string }) {
  return (
    <div className="equation">
      <div className="eq-parts ltr" dir="ltr">{parts}</div>
      <div className="eq-result">
        <span>{label}</span>
        <strong className="ltr">{result}</strong>
      </div>
    </div>
  );
}

export default function ValuationSteps({
  data,
  results,
  implied,
  scenario,
  onScenario,
  onDriver,
  onGoto,
}: {
  data: CompanyData;
  results: Record<ScenarioKey, Valuation>;
  implied: Record<DriverKey, number | null>;
  scenario: ScenarioKey;
  onScenario: (s: ScenarioKey) => void;
  onDriver: (key: DriverKey, scenario: ScenarioKey, value: number) => void;
  onGoto: (tab: 'valueMap' | 'report' | 'kpis') => void;
}) {
  const v = results[scenario];
  const vals = scenarioValues(data, scenario);
  const price = data.market.price;
  const shares = v.dilution?.shares ?? data.market.dilutedShares;
  const mos = v.marginOfSafety;

  /**
   * הנחה אחת: הערך, על מה הוא נשען, והראיות שיש עליו מהדוחות, מההנהלה ומהמחיר.
   * לחיצה על ראיה מאמצת אותה לתרחיש הנוכחי. זו פונקציה ולא רכיב, כדי שהשדה לא ייווצר מחדש בכל הקשה.
   */
  const knob = (k: DriverKey) => {
    const meta = DRIVER_META[k];
    const d = data.drivers.find((x) => x.key === k);
    const cur = vals[k] ?? 0;
    const same = (a: number | null | undefined) => a != null && Math.abs(a - cur) < 1e-9;
    const basis = same(d?.management)
      ? { text: 'לפי ההנהלה', cls: 'based' }
      : same(d?.historical)
        ? { text: k === 'multiple' ? 'נגזר מהצמיחה ומהמרווח' : 'לפי הדוחות', cls: 'based' }
        : d?.historical != null && same(seedFromHistory(k, d.historical))
          ? { text: 'נגזר מהדוחות, מרוסן כי העבר חריג', cls: 'based' }
        : same(meta.defaults[scenario])
          ? { text: 'ברירת מחדל, לא מבוסס', cls: 'unbased' }
          : { text: 'הנחה שלך', cls: '' };
    const adopt = (x: number) => onDriver(k, scenario, x);
    return (
      <div className="knob-wrap" key={k}>
        <div className="knob-line">
          <label className="knob">
            <span>{meta.label}</span>
            <NumInput label={meta.label} kind={meta.format === 'num' ? 'num' : meta.format} value={cur} onChange={(x) => adopt(x ?? 0)} />
          </label>
          <span className={`basis ${basis.cls}`}>{basis.text}</span>
        </div>
        <div className="evidence">
          {d?.historical != null ? (
            <button className={same(d.historical) ? 'on' : ''} onClick={() => adopt(d.historical!)} title="אמץ את הנתון ההיסטורי לתרחיש הזה">
              {k === 'multiple' ? 'נגזר מהצמיחה' : 'מהדוחות'} <b className="ltr">{fmtDriver(d.historical, meta.format)}</b>
            </button>
          ) : (
            <span className="none">אין בסיס בדוחות</span>
          )}
          {d?.management != null && d.managementType !== 'qualitative' ? (
            <button className={same(d.management) ? 'on' : ''} onClick={() => adopt(d.management!)} title="אמץ את תחזית ההנהלה לתרחיש הזה">
              ההנהלה <b className="ltr">{fmtDriver(d.management, meta.format)}</b>
            </button>
          ) : (
            <span className="none">אין תחזית הנהלה מאושרת</span>
          )}
          {implied[k] != null && (
            <span className="market">
              השוק מגלם <b className="ltr">{fmtDriver(implied[k], meta.format)}</b>
            </span>
          )}
        </div>
        {d?.managementQuote && <p className="muted small evidence-quote" dir="auto">{d.managementQuote}</p>}
      </div>
    );
  };
  const pending = data.inbox?.length ?? 0;
  const neverRead = (data.archive?.length ?? 0) === 0 && (data.kpis?.length ?? 0) === 0 && !data.drivers.some((d) => d.management != null);
  // כמה מה‑EBITDA באמת הופך למזומן. פער גדול אומר שה‑EBITDA אינו מדד טוב לעסק הזה
  const cashFcf = data.statements?.cashflow ? data.statements.cashflow.cfo - data.statements.cashflow.capex : null;
  const cashEbitda = data.statements?.income.ebitda ?? null;
  const cashGap = cashFcf != null && cashEbitda != null && cashEbitda > 0 && cashFcf / cashEbitda < 0.3 ? cashFcf / cashEbitda : null;

  const impliedKeys = (Object.keys(implied) as DriverKey[]).filter((k) => implied[k] != null).slice(0, 2);

  return (
    <>
      <section className="card hero-value">
        <div className="hero-main">
          <div className="hero-top">
            <span className="muted">ערך למניה · {ENGINE_LABELS[data.engine]}</span>
            <div className="segmented" role="tablist" aria-label="תרחיש">
              {SCENARIOS.map((s) => (
                <button key={s} role="tab" aria-selected={s === scenario} className={s === scenario ? 'on' : ''} onClick={() => onScenario(s)}>
                  {SCENARIO_LABELS[s]}
                </button>
              ))}
            </div>
          </div>
          <div className="hero-number ltr">{fmtPrice(v.perShare)}</div>
          <div className="hero-chips">
            <span className="chip-pill">מחיר שוק <b className="ltr">{fmtPrice(price || null)}</b></span>
            {mos != null && (
              <span className={`chip-pill ${mos >= 0 ? 'good' : 'bad'}`}>
                {mos >= 0 ? 'מרווח ביטחון' : 'המחיר מעל הערך ב‑'} <b className="ltr">{fmtPct(mos >= 0 ? mos : price / v.perShare - 1)}</b>
              </span>
            )}
          </div>
          {pending > 0 && (
            <p className="pending-note">
              יש {pending} מקורות עם ממצאים שממתינים לאישור בלשונית "מקורות". עד שתאשר אותם, תחזיות ההנהלה לא יופיעו כאן.
            </p>
          )}
          {pending === 0 && neverRead && (
            <p className="pending-note">
              עדיין לא נקראו שיחת משקיעים או הודעת תוצאות של החברה, ולכן אין כאן תחזיות הנהלה. הן לא נמשכות לבד בהוספת חברה: כתוב ל‑Claude{' '}
              <strong className="ltr">עדכן את {data.ticker}</strong>.
            </p>
          )}
          <p className="hero-method">
            הערך נבנה בחמישה צעדים, מלמעלה למטה. ליד כל הנחה כתוב על מה היא נשענת: הדוחות, ההנהלה, או ברירת מחדל. לחיצה על ראיה מאמצת אותה.
          </p>
        </div>
        <Ring price={price} value={v.perShare} />
      </section>

      {cashGap != null && (
        <div className="notice warn">
          בדיקת מציאות: רק <span className="ltr">{fmtPct(cashGap, 0)}</span> מה‑EBITDA של השנה האחרונה הפך לתזרים חופשי (EBITDA <span className="ltr">{usd(cashEbitda)}</span>, תזרים חופשי{' '}
          <span className="ltr">{usd(cashFcf)}</span>). ערך שנשען על EBITDA מחמיא לעסק עתיר השקעות, אז כדאי לבדוק כמה מההשקעות הן לצמיחה וכמה לשימור הקיים.
        </div>
      )}

      <ol className="steps">
        {data.engine === 'ebitdaMultiple' && (
          <>
            <Step n={1} title="כמה העסק מרוויח" why="נקודת המוצא היא ה‑EBITDA של השנה האחרונה מהדוח, מוגדל בצמיחה שאתה מצפה לה בשנה הקרובה.">
              <Equation
                parts={<>{usd(data.base.ebitda)} × (1 + {fmtPct(vals.ebitdaGrowth)})</>}
                result={usd(v.forwardEbitda)}
                label="EBITDA לשנה הבאה"
              />
              <div className="knobs">{knob('ebitdaGrowth')}</div>
            </Step>
            <Step n={2} title="כמה משלמים על כל דולר רווח" why="המכפיל מתרגם רווח של שנה אחת לשווי של העסק כולו, והוא תלוי בצמיחה: חברה שצומחת מהר יותר מצדיקה מכפיל גבוה יותר, כי הרווח שלה מצטבר שנה על שנה. לכן המכפיל כאן נגזר מקצב הצמיחה ומהמרווח שבדוחות, ולא נבחר בנפרד. את העקומה המלאה רואים בלשונית מה השוק מתמחר.">
              <Equation parts={<>{usd(v.forwardEbitda)} × {fmtDriver(vals.multiple, 'x')}</>} result={usd(v.ev)} label="שווי הפעילות" />
              <div className="knobs">{knob('multiple')}</div>
            </Step>
          </>
        )}

        {data.engine === 'dcf' && v.dcf && (
          <>
            <Step n={1} title="כמה מזומן העסק ייצר" why={`ההכנסות צומחות בקצב קבוע במשך ${data.horizonYears} שנים, והמרווח נע בהדרגה אל היעד. מה שנשאר אחרי מס, השקעות והון חוזר הוא התזרים החופשי של כל שנה.`}>
              <div className="mini-bars" dir="ltr">
                {v.dcf.rows.map((r) => {
                  const max = Math.max(...v.dcf!.rows.map((x) => Math.abs(x.fcff)), 1);
                  return (
                    <div key={r.year} className="mini-col">
                      <span className="ltr">{fmtMoney(r.fcff)}</span>
                      <i style={{ height: `${(Math.abs(r.fcff) / max) * 64}px` }} className={r.fcff < 0 ? 'neg' : ''} />
                      <small>שנה {r.year}</small>
                    </div>
                  );
                })}
              </div>
              <div className="knobs">{knob('revenueGrowth')}{knob('targetEbitdaMargin')}{knob('capexPct')}{knob('taxRate')}</div>
            </Step>
            <Step n={2} title="כמה שווה היום מזומן שיגיע בעתיד" why="דולר בעוד חמש שנים שווה פחות מדולר היום, ולכן כל תזרים מהוון בשיעור ההיוון. אחרי תקופת התחזית מניחים צמיחה קבועה לתמיד, וזה הערך הסופי.">
              <Equation
                parts={<>{usd(v.dcf.pvFlows)} + {usd(v.dcf.pvTerminal)}</>}
                result={usd(v.ev)}
                label="שווי הפעילות"
              />
              {Number.isFinite(v.ev) && v.ev !== 0 ? (
                <p className="muted small">
                  הערך הסופי הוא <span className="ltr">{fmtPct(v.dcf.pvTerminal / v.ev, 0)}</span> מהשווי. ככל שהחלק הזה גדול יותר, התוצאה תלויה יותר בהנחות על העתיד הרחוק.
                </p>
              ) : (
                <p className="neg small">שיעור ההיוון חייב להיות גבוה מהצמיחה הפרמננטית.</p>
              )}
              <div className="knobs">{knob('wacc')}{knob('terminalGrowth')}</div>
            </Step>
          </>
        )}

        {data.engine === 'sotp' && (
          <>
            <Step n={1} title="כמה שווה כל מגזר בנפרד" why="כשתחת אותה חברה יש עסקים שונים באופיים, ממוצע אחד של צמיחה ומרווח מטעה. כל מגזר מוערך לפי הצמיחה, הרווחיות וההשקעות שלו, ומקבל מכפיל משלו.">
              {(v.segments ?? []).map((sg) => {
                const m = data.segmentModels?.find((x) => x.id === sg.id);
                return (
                  <div key={sg.id} className="line-row">
                    <span dir="auto">
                      {sg.name} · צמיחה <span className="ltr">{fmtPct(m?.growth)}</span> · מרווח <span className="ltr">{fmtPct(m?.margin)}</span> · מכפיל{' '}
                      <span className="ltr">{sg.multiple != null ? `${sg.multiple.toFixed(1)}x` : '—'}</span>
                    </span>
                    <span className="ltr">{usd(sg.ev)}</span>
                  </div>
                );
              })}
              {!(v.segments ?? []).length && <p className="muted small">עדיין אין מגזרים. הם נקראים מביאור המגזרים בדוח, או מוזנים בלשונית "מדדי מפתח".</p>}
              <button className="link" onClick={() => onGoto('kpis')}>עריכת המגזרים וההנחות שלהם</button>
            </Step>
            <Step n={2} title="סכום המגזרים" why="שווי הפעילות הוא סכום המגזרים. שיעור ההיוון והצמיחה לטווח ארוך משותפים לכולם.">
              <Equation parts={<>Σ</>} result={usd(v.ev)} label="שווי הפעילות" />
              <div className="knobs">{knob('wacc')}{knob('terminalGrowth')}</div>
            </Step>
          </>
        )}

        {data.engine === 'perUnit' && (
          <>
            <Step n={1} title="כמה קיבולת יש לחברה" why={`הנכס כאן הוא הקיבולת עצמה, ולכן סופרים אותה לפי שלב: מה שכבר פועל שווה יותר ובטוח יותר ממה שעדיין בתכנון. היחידה: ${data.capacity?.unit ?? ''}.`}>
              {(data.capacity?.tiers ?? []).map((t) => (
                <div key={t.id} className="line-row">
                  <span>{t.name || 'שכבה ללא שם'} · <span className="ltr">{fmtMoney(t.units)} {data.capacity?.unit}</span> · סיכוי <span className="ltr">{fmtPct(t.probability, 0)}</span></span>
                  <span className="ltr">{usd(t.valuePerUnit)} ליחידה</span>
                </div>
              ))}
              {!(data.capacity?.tiers ?? []).some((t) => t.units > 0) && <p className="muted small">עדיין לא הוזנה קיבולת. מלא אותה בלשונית "מדדי מפתח".</p>}
              <button className="link" onClick={() => onGoto('kpis')}>עריכת הקיבולת ומדדי המפתח</button>
            </Step>
            <Step n={2} title="כמה שווה כל יחידה" why="השווי ליחידה הוא ההנחה המרכזית כאן. אפשר לגזור אותו מעסקאות דומות, מעלות ההקמה, או מהרווח שיחידה מייצרת. המקדם מזיז את כל השכבות יחד בין התרחישים.">
              {(v.units ?? []).map((u) => (
                <div key={u.id} className="line-row"><span>{u.name || 'שכבה ללא שם'}</span><span className="ltr">{usd(u.value)}</span></div>
              ))}
              <Equation parts={<>Σ יחידות × שווי ליחידה × סיכוי × {fmtDriver(vals.unitValueFactor, 'x')}</>} result={usd(v.ev)} label="שווי הפעילות" />
              <div className="knobs">{knob('unitValueFactor')}</div>
            </Step>
          </>
        )}

        {data.engine === 'projectNpv' && (
          <>
            <Step n={1} title="כמה שווה כל פרויקט" why="כל פרויקט מוערך בנפרד: ההשקעה שנותרה, התזרים השנתי אחרי ההפעלה, שיעור ההיוון שלו, חלקה של החברה והסיכוי שיתממש.">
              {(v.projects ?? []).map((p) => (
                <div key={p.id} className="line-row"><span>{p.name || 'פרויקט ללא שם'}</span><span className="ltr">{usd(p.attributable)}</span></div>
              ))}
              {!(v.projects ?? []).length && <p className="muted small">עדיין אין פרויקטים. הוסף אותם בלשונית "פרויקטים".</p>}
              <div className="knobs">{knob('cashFlowFactor')}{knob('discountShift')}</div>
            </Step>
            <Step n={2} title="סכום החלקים" why="שווי הפעילות הוא סכום חלקה של החברה בכל הפרויקטים, משוקלל בהסתברות.">
              <Equation parts={<>Σ</>} result={usd(v.ev)} label="שווי הפעילות" />
            </Step>
          </>
        )}

        <Step n={3} title="מה מגיע לאחרים לפני בעלי המניות" why="שווי הפעילות שייך לכל מי שמימן את העסק. בעלי החוב ושאר התביעות מקבלים ראשונים, ומזומן ונכסים שאינם חלק מהפעילות מתווספים.">
          {v.bridge.lines.filter((l) => l.kind !== 'ev' && l.kind !== 'equity').map((l, i) => (
            <div key={i} className="line-row">
              <span>{l.label}</span>
              <span className={`ltr ${l.amount < 0 ? 'neg' : 'pos'}`}>{l.amount > 0 ? '+' : ''}{usd(l.amount)}</span>
            </div>
          ))}
          <Equation parts={<>{usd(v.ev)} {v.bridge.equity - v.ev >= 0 ? '+' : '−'} {usd(Math.abs(v.bridge.equity - v.ev))}</>} result={usd(v.bridge.equity)} label="שווי לבעלי המניות" />
          <button className="link" onClick={() => onGoto('valueMap')}>עריכת הפריטים במפת הערך</button>
        </Step>

        <Step n={4} title="לכמה מניות מחלקים" why="מה שנשאר מתחלק בין כל המניות, כולל אלה שייווצרו מאופציות, ממניות חסומות ומהמרות. ככל שיש יותר כאלה, כל מניה מקבלת פחות.">
          <Equation parts={<>{usd(v.bridge.equity + (v.dilution?.debtRemoved ?? 0))} ÷ {fmtShares(shares)}</>} result={fmtPrice(v.perShare)} label="ערך למניה" />
          {v.dilution && data.dilutionModel ? (
            <p className="muted small">
              <span className="ltr">{fmtShares(data.dilutionModel.baseShares)}</span> מניות במחזור ועוד{' '}
              <span className="ltr">{fmtShares(v.dilution.shares - data.dilutionModel.baseShares)}</span> ממכשירים מדללים.{' '}
              <button className="link" onClick={() => onGoto('report')}>למנוע הדילול</button>
            </p>
          ) : (
            <p className="muted small">לפי מספר המניות שהוזן, בלי מנוע דילול.</p>
          )}
        </Step>

        <Step n={5} title="מול מחיר השוק" why="ההשוואה למחיר אומרת כמה מקום לטעות יש לך. מרווח ביטחון הוא החלק מהערך שלא שילמת עליו.">
          <Equation
            parts={<>({fmtPrice(v.perShare)} − {fmtPrice(price || null)}) ÷ {fmtPrice(v.perShare)}</>}
            result={fmtPct(mos)}
            label="מרווח ביטחון"
          />
          {impliedKeys.length > 0 && (
            <div className="implied-box">
              <strong>מה צריך לקרות כדי שהמחיר של היום יהיה מוצדק</strong>
              {impliedKeys.map((k) => (
                <div key={k} className="line-row">
                  <span>{DRIVER_META[k].label}</span>
                  <span>
                    השוק מניח <b className="ltr">{fmtDriver(implied[k], DRIVER_META[k].format)}</b>, בתרחיש הבסיס שלך{' '}
                    <b className="ltr">{fmtDriver(scenarioValues(data, 'base')[k], DRIVER_META[k].format)}</b>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Step>
      </ol>
    </>
  );
}
