import { NextResponse } from 'next/server';
import { listCompanies } from '@/lib/db';

/** החברות שממתינות לקריאת שיחת המשקיעים והמצגת. זו הרשימה שהריצה האוטומטית עוברת עליה. */
export async function GET() {
  const pending = listCompanies()
    // חברה שהאתר עצמו עובד עליה עכשיו לא נכנסת לתור, כדי ששתי ריצות לא יטפלו בה במקביל
    .filter((c) => !(c.data.requests ?? []).some((r) => r.status === 'queued' || r.status === 'running'))
    // חברה בלי דוחות (למשל חברת הדגמה) נכנסת רק אם המשתמש כתב לה בקשה
    .filter((c) => (!!c.data.statements && (c.data.analysis?.status === 'pending' || !c.data.managementCase)) || (c.data.requests ?? []).some((r) => r.status === 'pending'))
    .map((c) => ({ id: c.id, ticker: c.data.ticker, name: c.data.name, cik: c.data.statements?.source.cik ?? null, requestedAt: c.data.analysis?.requestedAt ?? null,
      // בקשות בטקסט חופשי שהמשתמש כתב באתר ועוד לא טופלו
      requests: (c.data.requests ?? []).filter((r) => r.status === 'pending').map((r) => ({ id: r.id, text: r.text })),
    }));
  return NextResponse.json({ pending });
}
