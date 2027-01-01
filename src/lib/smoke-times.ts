/** When smokes logged after the fact are placed: spread evenly from 09:00 to 23:30 (or until now, today). */
export function spreadOverDay(day: string, n: number): string[] {
  const [y, m, d] = day.split('-').map(Number);
  const start = new Date(y, m - 1, d, 9, 0).getTime();
  const end = Math.min(new Date(y, m - 1, d, 23, 30).getTime(), Date.now() - 60_000);
  const from = Math.min(start, end - 60_000 * n);
  const step = (end - from) / n;
  return Array.from({ length: n }, (_, i) => new Date(from + step * (i + 0.5)).toISOString());
}
