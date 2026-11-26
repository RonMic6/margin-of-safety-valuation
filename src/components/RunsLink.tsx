'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/** הקישור ללוח הריצות בסרגל העליון. מראה גם מה קורה עכשיו: איזו חברה רצה וכמה ממתינות. */
export default function RunsLink() {
  const [s, setS] = useState<{ running: string | null; queued: number; failed: number } | null>(null);
  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch('/api/runs', { cache: 'no-store' });
        if (!r.ok) return;
        const b = (await r.json()) as { running: { ticker: string }[]; queued: unknown[]; recent: { status: string }[] };
        setS({ running: b.running[0]?.ticker ?? null, queued: b.queued.length, failed: b.recent.filter((x) => x.status === 'pending').length });
      } catch {
        /* ננסה שוב בסבב הבא */
      }
    };
    void load();
    const t = setInterval(() => void load(), 20000);
    return () => clearInterval(t);
  }, []);
  const live = !!s?.running;
  return (
    <Link href="/runs" className={`runs-link${live ? ' live' : ''}`} title="לוח הריצות: מה Opus עושה עכשיו ומה ממתין">
      <i aria-hidden />
      <span>ריצות</span>
      {s && (live || s.queued > 0) && <b className="ltr">{live ? s.running : ''}{s.queued > 0 ? ` +${s.queued}` : ''}</b>}
    </Link>
  );
}
