'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ENGINE_LABELS } from '@/lib/defaults';
import type { EngineKind } from '@/lib/types';

export default function NewCompanyForm() {
  const router = useRouter();
  const [ticker, setTicker] = useState('');
  const [name, setName] = useState('');
  const [engine, setEngine] = useState<EngineKind>('dcf');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker, name, engine }),
      });
      if (!res.ok) throw new Error();
      const { id } = (await res.json()) as { id: number };
      router.push(`/company/${id}`);
    } catch {
      setError('יצירת החברה נכשלה.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="ticker">טיקר</label>
          <input id="ticker" dir="ltr" value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="AAPL" />
        </div>
        <div className="field">
          <label htmlFor="name">שם החברה</label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="engine">מנוע הערכה</label>
          <select id="engine" value={engine} onChange={(e) => setEngine(e.target.value as EngineKind)}>
            {(Object.keys(ENGINE_LABELS) as EngineKind[]).map((k) => (
              <option key={k} value={k}>
                {ENGINE_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy || !ticker.trim()}>
          הוספה
        </button>
        {error && <span className="neg">{error}</span>}
      </div>
    </form>
  );
}
