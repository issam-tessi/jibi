/** Local calendar date as YYYY-MM-DD (not UTC, so late-evening entries land on the right day). */
export function toISODate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function today() {
  return toISODate(new Date());
}

export function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toISODate(d);
}

/** Moves a YYYY-MM-DD date by `days`, never past today. */
export function shiftDay(isoDate: string, days: number) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const next = toISODate(new Date(y, m - 1, d + days));
  return next > today() ? today() : next;
}

/** First day of the month and first day of the next month, as YYYY-MM-DD. */
export function monthRange(year: number, month: number) {
  return { from: toISODate(new Date(year, month, 1)), to: toISODate(new Date(year, month + 1, 1)) };
}

export function formatMonth(year: number, month: number) {
  return new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/** e.g. "30 Dec" */
export function shortDay(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "Today", "Yesterday", or e.g. "Mon 6 Oct". */
export function formatDay(isoDate: string) {
  if (isoDate === today()) return 'Today';
  if (isoDate === yesterday()) return 'Yesterday';
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** Adds days to a YYYY-MM-DD date (no clamping). */
export function addDays(isoDate: string, days: number) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + days));
}

/** First day (Monday by default, or Sunday with `startsOn = 0`) of the week containing the date. */
export function weekStart(isoDate: string, startsOn: 0 | 1 = 1) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const weekday = (new Date(y, m - 1, d).getDay() + 7 - startsOn) % 7;
  return addDays(isoDate, -weekday);
}

/** e.g. "6 – 12 Oct" */
export function formatWeek(startIso: string) {
  const end = addDays(startIso, 6);
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
  };
  return `${fmt(startIso, { day: 'numeric' })} – ${fmt(end, { day: 'numeric', month: 'short' })}`;
}
