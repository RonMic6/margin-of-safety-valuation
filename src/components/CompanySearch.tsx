'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface Hit {
  ticker: string;
  name: string;
  cik: number | null;
  localId: number | null;
}

/** חיפוש חברה לפי שם או טיקר. בחירה בתוצאה פותחת את החברה; אם היא חדשה, הנתונים נמשכים קודם. */
export default function CompanySearch({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [note, setNote] = useState('');

  // חיפוש זמן קצר אחרי ההקשה האחרונה; תשובה לשאילתה ישנה נזרקת
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setHits([]);
      setNote('');
      return;
    }
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`);
        const body = (await res.json()) as { hits: Hit[]; error?: string | null };
        if (!alive) return;
        setHits(body.hits);
        setNote(body.error ?? '');
        setActive(0);
      } catch {
        if (alive) setNote('החיפוש נכשל. בדוק שהשרת פועל.');
      } finally {
        if (alive) setLoading(false);
      }
    }, 220);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  async function choose(h: Hit) {
    if (opening) return;
    if (h.localId != null) {
      setOpen(false);
      setQ('');
      router.push(`/company/${h.localId}`);
      return;
    }
    setOpening(h.ticker);
    setNote('');
    try {
      const res = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: h.ticker, name: h.name, cik: h.cik ?? undefined, autoImport: true }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'פתיחת החברה נכשלה');
      setOpen(false);
      setQ('');
      router.push(`/company/${body.id}`);
      router.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'פתיחת החברה נכשלה');
    } finally {
      setOpening(null);
    }
  }

  const term = q.trim();
  const blank: Hit | null = term && !hits.some((h) => h.ticker.toUpperCase() === term.toUpperCase()) && /^[A-Za-z.\-]{1,8}$/.test(term) ? { ticker: term.toUpperCase(), name: '', cik: null, localId: null } : null;
  const rows = blank ? [...hits, blank] : hits;

  return (
    <div className={`search ${compact ? 'compact' : ''}`} ref={box}>
      <input
        type="search"
        role="combobox"
        aria-expanded={open && rows.length > 0}
        aria-controls="search-results"
        aria-label="חיפוש חברה לפי שם או טיקר"
        placeholder={compact ? 'חיפוש חברה…' : 'חפש חברה לפי שם או טיקר, למשל Apple או AAPL'}
        value={q}
        dir="auto"
        autoComplete="off"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(rows.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter' && rows[active]) {
            e.preventDefault();
            choose(rows[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && term && (
        <div className="search-results" id="search-results" role="listbox">
          {rows.map((h, i) => (
            <button
              key={`${h.ticker}-${h.cik ?? 'new'}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`search-row ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(h)}
              disabled={!!opening}
            >
              <strong className="ltr">{h.ticker}</strong>
              <span className="search-name" dir="auto">{h === blank ? 'צור חברה ריקה עם הטיקר הזה' : h.name}</span>
              <span className="search-tag">
                {opening === h.ticker ? 'מושך נתונים…' : h.localId != null ? 'באתר' : h === blank ? 'ללא נתוני SEC' : 'הוספה'}
              </span>
            </button>
          ))}
          {loading && rows.length === 0 && <div className="search-empty">מחפש…</div>}
          {!loading && rows.length === 0 && <div className="search-empty">לא נמצאה חברה בשם הזה.</div>}
          {note && <div className="search-empty warn-text">{note}</div>}
        </div>
      )}
    </div>
  );
}
