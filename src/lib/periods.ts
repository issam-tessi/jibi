// Money months. A month normally runs from its 1st, but money for it often arrives a few days early (a salary on
// the 30th): a month can be told to start on that day, and the one before then ends the day before.
// Habits (smoking, gym, prayer) keep plain calendar months.

import type { Tables } from '@/lib/database.types';
import { addDays, monthRange } from '@/lib/dates';

export type MonthStart = Tables<'month_starts'>;
export type Month = { year: number; month: number };
/** First day, and the first day that's no longer in it. */
export type Period = { from: string; to: string };

/** The earliest day a month can start: the 16th of the month before, so it's always clear which month is meant. */
const EARLIEST_DAY = 16;

export const keyOf = ({ year, month }: Month) => monthRange(year, month).from.slice(0, 7);
export const monthOf = (isoDate: string): Month => ({ year: Number(isoDate.slice(0, 4)), month: Number(isoDate.slice(5, 7)) - 1 });
export function shiftMonth({ year, month }: Month, by: number): Month {
  return monthOf(monthRange(year, month + by).from);
}
/** Whole days from one date to another. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Chart label for a day, counted from the month's first: the first day and every 5th of the month. */
export function dayLabel(from: string, index: number) {
  const day = Number(addDays(from, index).slice(8));
  return index === 0 || (day % 5 === 0 && index > 2) ? String(day) : null;
}

/** The days a month may start on, first and last. */
export function startWindow(m: Month): { first: string; last: string } {
  return { first: addDays(monthRange(m.year, m.month - 1).from, EARLIEST_DAY - 1), last: monthRange(m.year, m.month).from };
}

function startOf(starts: MonthStart[], m: Month) {
  return starts.find((s) => s.month === keyOf(m))?.starts_on ?? monthRange(m.year, m.month).from;
}

export function periodOf(starts: MonthStart[], m: Month): Period {
  return { from: startOf(starts, m), to: startOf(starts, shiftMonth(m, 1)) };
}

/** The money month a day belongs to. */
export function monthAt(starts: MonthStart[], isoDate: string): Month {
  const m = monthOf(isoDate);
  const next = shiftMonth(m, 1);
  return isoDate >= startOf(starts, next) ? next : m;
}

/** Money that came in during the last days before a month, when nobody has said yet whether the month starts with it. */
export type StartQuestion = { month: Month; day: string; amount: number };

export function startQuestion(
  starts: MonthStart[],
  today: string,
  received: { day: string; amount: number }[]
): StartQuestion | null {
  for (const month of [shiftMonth(monthOf(today), 1), monthOf(today)]) {
    const { first, last } = startWindow(month);
    const saved = starts.find((s) => s.month === keyOf(month));
    if (saved && saved.starts_on < last) continue;
    // After a "no", only money that came in later is worth asking about.
    const since = saved?.asked_on ?? '';
    const best = received
      .filter((r) => r.day >= first && r.day < last && r.day > since)
      .reduce<{ day: string; amount: number } | null>((a, r) => (a && a.amount >= r.amount ? a : r), null);
    if (best) return { month, ...best };
  }
  return null;
}
