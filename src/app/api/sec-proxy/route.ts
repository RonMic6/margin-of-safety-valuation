import { NextResponse } from 'next/server';

const USER_AGENT = process.env.SEC_USER_AGENT || 'MarginOfSafety/0.1 (personal research tool)';

/**
 * קריאה של דף מאתר ה‑SEC דרך האתר שלנו. ה‑SEC דורש שהבקשה תזדהה עם כתובת קשר;
 * כך הריצה (המודל) מקבלת את הדף בלי שכתובת המייל תעבור דרכה. מותרות רק כתובות של sec.gov.
 */
export async function GET(req: Request) {
  const target = new URL(req.url).searchParams.get('url') ?? '';
  let u: URL;
  try {
    u = new URL(target);
  } catch {
    return NextResponse.json({ error: 'url is not valid' }, { status: 400 });
  }
  if (u.protocol !== 'https:' || !/(^|\.)sec\.gov$/.test(u.hostname)) return NextResponse.json({ error: 'only https sec.gov addresses are allowed' }, { status: 400 });
  const res = await fetch(u, { headers: { 'User-Agent': USER_AGENT }, cache: 'no-store' });
  const type = res.headers.get('content-type') ?? 'text/plain';
  if (!/text|json|xml|html/.test(type)) return NextResponse.json({ error: `the SEC returned a binary file (${type}) that cannot be read as text` }, { status: 415 });
  let text = await res.text();
  // דף HTML מוחזר כטקסט נקי, כדי שהמודל לא יקרא עשרות אלפי תגיות
  if (/html/.test(type)) {
    text = text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
  }
  const from = Math.max(0, Number(new URL(req.url).searchParams.get('from')) || 0);
  const chunk = text.slice(from, from + 60000);
  return new NextResponse(chunk + (from + 60000 < text.length ? `\n\n[cut: ${text.length - from - 60000} more characters; add &from=${from + 60000} to read on]` : ''), {
    status: res.status, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
