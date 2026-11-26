import { NextResponse } from 'next/server';
import { cancelRequest, editRequest, retryRequest, startRun } from '@/lib/agent';
import { mutateCompany } from '@/lib/db';

type Ctx = { params: Promise<{ id: string }> };

/**
 * "ריצה" לחברה אחת: רענון מחיר ודוחות, ואז Claude (Sonnet) מחפש וקורא את מה שהתבקש בטקסט חופשי
 * (ברירת המחדל: שיחת המשקיעים, הודעת התוצאות והמצגת). חוזר מיד; ההתקדמות נראית ב‑requests של החברה.
 */
export async function POST(req: Request, { params }: Ctx) {
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; mode?: unknown; kind?: unknown };
  // כל הריצות על Opus: האיכות קודמת לצריכה. המצבים האחרים נשארו בקוד לבדיקות בלבד
  const mode = body.mode === 'balanced' || body.mode === 'fast' ? body.mode : 'thorough';
  const request = startRun(Number((await params).id), typeof body.text === 'string' ? body.text : undefined, mode, body.kind === 'deals' || body.kind === 'valuation' ? body.kind : 'outlook');
  return request ? NextResponse.json({ request }, { status: 202 }) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
}

/** סימון בקשה כמטופלת, כשהריצה היומית (ולא האתר עצמו) היא שטיפלה בה. */
export async function PATCH(req: Request, { params }: Ctx) {
  const b = (await req.json().catch(() => null)) as { requestId?: string; status?: string; result?: string; text?: unknown; top?: unknown; retry?: unknown } | null;
  // עריכה, הקדמה או הפעלה מחדש של בקשה מהאתר
  if (b?.requestId && (typeof b.text === 'string' || b.top === true || b.retry === true)) {
    const cid = Number((await params).id);
    const ok = b.retry === true ? retryRequest(cid, b.requestId) : editRequest(cid, b.requestId, { text: typeof b.text === 'string' ? b.text : undefined, top: b.top === true });
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'הבקשה כבר לא ממתינה' }, { status: 409 });
  }
  if (!b?.requestId || (b.status !== 'done' && b.status !== 'pending')) return NextResponse.json({ error: 'מבנה נתונים לא תקין' }, { status: 400 });
  const status = b.status;
  const next = mutateCompany(Number((await params).id), (d) => ({
    ...d,
    requests: (d.requests ?? []).map((r) =>
      r.id === b.requestId ? { ...r, status, result: (b.result ?? r.result ?? '').slice(0, 4000), ...(status === 'done' ? { finishedAt: new Date().toISOString() } : {}) } : r,
    ),
  }));
  return next ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
}

/** מחיקת בקשה שממתינה או שנכשלה, או עצירת הריצה שרצה עכשיו. */
export async function DELETE(req: Request, { params }: Ctx) {
  const requestId = new URL(req.url).searchParams.get('requestId');
  if (!requestId) return NextResponse.json({ error: 'חסר מזהה בקשה' }, { status: 400 });
  return cancelRequest(Number((await params).id), requestId) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'אי אפשר למחוק את הבקשה הזו' }, { status: 409 });
}
