import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { NextResponse } from 'next/server';
import { ExtractionSchema, SYSTEM_PROMPT } from '@/lib/extract/schema';

// ‏32MB היא מגבלת הבקשה ב‑API, וקידוד base64 מנפח קובץ בשליש. קובץ גדול מזה נדחה במקום להיחתך בשקט.
const MAX_PDF_BYTES = 22 * 1024 * 1024;
const MODEL = process.env.EXTRACT_MODEL || 'claude-opus-5-5';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get('file');
  const context = String(form.get('context') ?? '');
  if (!(file instanceof File) || file.size === 0) return fail('לא נבחר קובץ.', 400);

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isText = file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);
  if (!isPdf && !isText) return fail('אפשר להעלות קובץ PDF או קובץ טקסט (‎.txt).', 400);
  if (isPdf && file.size > MAX_PDF_BYTES) {
    return fail('הקובץ גדול מ‑22MB. פצל אותו (למשל רק הביאורים הרלוונטיים) והעלה כל חלק בנפרד.', 413);
  }

  const source: Anthropic.ContentBlockParam = isPdf
    ? {
        type: 'document',
        source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(await file.arrayBuffer()).toString('base64') },
      }
    : { type: 'text', text: `<document name="${file.name}">\n${await file.text()}\n</document>` };

  let client: Anthropic;
  try {
    client = new Anthropic();
  } catch {
    return fail('לא הוגדר מפתח API. הוסף שורת ANTHROPIC_API_KEY לקובץ ‎.env.local והפעל מחדש את השרת.', 401);
  }

  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [source, { type: 'text', text: `Base figures and context for conversions:\n${context}\n\nExtract the structured inputs from the document above.` }],
        },
      ],
      output_config: { format: zodOutputFormat(ExtractionSchema) },
    });

    if (response.stop_reason === 'refusal') return fail('המודל סירב לעבד את המסמך.', 422);
    if (response.stop_reason === 'max_tokens') return fail('הפלט נקטע כי המסמך עשיר מדי. נסה להעלות חלק קטן יותר ממנו.', 422);
    if (!response.parsed_output) return fail('התשובה מהמודל לא התאימה למבנה הצפוי. נסה שוב.', 502);
    return NextResponse.json({
      extraction: response.parsed_output,
      fileName: file.name,
      usage: { input: response.usage.input_tokens, output: response.usage.output_tokens },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return fail('מפתח ה‑API נדחה. בדוק את ANTHROPIC_API_KEY בקובץ ‎.env.local.', 401);
    if (e instanceof Anthropic.RateLimitError) return fail('חרגת ממגבלת הקצב של ה‑API. נסה שוב בעוד דקה.', 429);
    if (e instanceof Anthropic.BadRequestError) return fail(`ה‑API דחה את הבקשה: ${e.message}`, 400);
    if (e instanceof Anthropic.APIConnectionError) return fail('אין חיבור ל‑API של Anthropic. בדוק את הרשת.', 502);
    if (e instanceof Anthropic.APIError) return fail(`שגיאת API ‏(${e.status}): ${e.message}`, 502);
    // new Anthropic() בלי מפתח עלול לזרוק רק בזמן הבקשה
    if (e instanceof Error && /api[_ ]?key|authToken|credentials/i.test(e.message)) {
      return fail('לא הוגדר מפתח API. הוסף שורת ANTHROPIC_API_KEY לקובץ ‎.env.local והפעל מחדש את השרת.', 401);
    }
    return fail('החילוץ נכשל משגיאה לא צפויה.', 500);
  }
}
