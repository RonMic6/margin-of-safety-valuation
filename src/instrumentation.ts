/** רץ פעם אחת כשהשרת עולה. מפעיל את הרענון האוטומטי של מחירים ודוחות, שלא דורש את Claude. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startAutoRefresh } = await import('./lib/autorefresh');
  startAutoRefresh();
}
