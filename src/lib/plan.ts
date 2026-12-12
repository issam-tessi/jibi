// Month planning maths: bills due, what's free to spend, and where the current pace lands at month end.
// Everything is in minor units (millimes for TND). Pure functions, so the screens stay simple.

import type { Tables } from '@/lib/database.types';

export type Bill = Tables<'bills'>;
/** A month as 'YYYY-MM'. */
export type MonthKey = string;

export const monthKey = (d: Date): MonthKey => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

/** The bill's due date in a month ('YYYY-MM-DD'); the 31st falls back to the month's last day. */
export function dueDate(bill: Pick<Bill, 'due_day'>, year: number, month: number) {
  const day = Math.min(bill.due_day, daysInMonth(year, month));
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Bills that apply to a month: active monthly bills, plus one-off bills for that month. */
export function billsForMonth(bills: Bill[], key: MonthKey) {
  return bills.filter((b) => b.active && (b.repeat === 'monthly' || b.once_month === key));
}

/** A payment as the plan sees it: money leaving Card or Cash this month. */
export type MonthPayment = { amount: number; day: string; billId: string | null; kind: 'income' | 'expense' | 'transfer'; pot: string; personId?: string | null };

export type BillStatus = { bill: Bill; due: string; paid: number; state: 'paid' | 'due' | 'late' };

export type MonthPlan = {
  year: number;
  month: number;
  today: string;
  /** Day of the month today (1-based) and days in the month. */
  day: number;
  days: number;
  /** Days left including today. */
  daysLeft: number;
  /** Card + cash right now. */
  available: number;
  bills: BillStatus[];
  /** What the unpaid bills still need. */
  billsDue: number;
  /** Available minus unpaid bills. */
  freeToSpend: number;
  /** Free to spend spread over the days left (0 when there's nothing left). */
  perDay: number;
  /** Day-to-day spending today, bills excluded. */
  spentToday: number;
  /** Today's share as it was this morning: what's spent today doesn't shrink it. */
  todayBudget: number;
  /** Day-to-day spending this month, bills excluded. */
  spent: number;
  dailyAverage: number;
  /** Day-to-day spending still expected at the current pace (after today). */
  expectedSpending: number;
  /** Card + cash left on the last day at this pace, after the bills. */
  projectedEnd: number;
  /** Card + cash at the end of each day so far, then projected to month end (index 0 = the 1st). */
  balanceByDay: { value: number; projected: boolean }[];
};

/**
 * Builds the month plan from the current card + cash balance and this month's card/cash movements.
 * `payments` holds signed amounts (negative = money out) on card or cash, transfers included.
 */
export function buildMonthPlan({
  now,
  available,
  bills,
  payments,
}: {
  now: Date;
  available: number;
  bills: Bill[];
  payments: MonthPayment[];
}): MonthPlan {
  const year = now.getFullYear();
  const month = now.getMonth();
  const key = monthKey(now);
  const days = daysInMonth(year, month);
  const day = now.getDate();
  const todayIso = `${key}-${String(day).padStart(2, '0')}`;
  const daysLeft = days - day + 1;

  // Bills: what's been paid toward each one this month.
  const statuses: BillStatus[] = billsForMonth(bills, key)
    .map((bill) => {
      const paid = payments.filter((p) => p.billId === bill.id && p.amount < 0).reduce((s, p) => s - p.amount, 0);
      const due = dueDate(bill, year, month);
      const state: BillStatus['state'] = paid >= bill.amount_cents ? 'paid' : due < todayIso ? 'late' : 'due';
      return { bill, due, paid, state };
    })
    .sort((a, b) => (a.state === 'paid' ? 1 : 0) - (b.state === 'paid' ? 1 : 0) || a.due.localeCompare(b.due));
  const remaining = (s: BillStatus) => Math.max(0, s.bill.amount_cents - s.paid);
  const billsDue = statuses.reduce((s, b) => s + remaining(b), 0);

  const freeToSpend = available - billsDue;
  const perDay = freeToSpend > 0 ? Math.floor(freeToSpend / daysLeft) : 0;

  // Pace: everyday payments only (bill payments and moves between pots don't count).
  const everyday = payments.filter((p) => p.kind === 'expense' && !p.billId && !p.personId);
  const spent = everyday.reduce((s, p) => s - p.amount, 0);
  const dailyAverage = spent / day;
  const spentToday = everyday.filter((p) => p.day === todayIso).reduce((s, p) => s - p.amount, 0);
  const todayBudget = Math.max(0, Math.floor((freeToSpend + spentToday) / daysLeft));
  const expectedSpending = Math.round(dailyAverage * (days - day));
  const projectedEnd = freeToSpend - expectedSpending;

  // Balance curve: work back from today's card + cash to the start of the month, then forward.
  // Every card/cash movement counts here (a move to savings lowers it, card -> cash nets to zero).
  const net = (iso: string) => payments.filter((p) => p.day === iso).reduce((s, p) => s + p.amount, 0);
  const isoOf = (d: number) => `${key}-${String(d).padStart(2, '0')}`;
  let start = available;
  for (let d = 1; d <= day; d++) start -= net(isoOf(d));

  const balanceByDay: MonthPlan['balanceByDay'] = [];
  let running = start;
  for (let d = 1; d <= day; d++) {
    running += net(isoOf(d));
    balanceByDay.push({ value: running, projected: false });
  }
  // Unpaid bills land on their due day (late ones tomorrow); everyday spending at the current pace.
  for (let d = day + 1; d <= days; d++) {
    const iso = isoOf(d);
    const billsToday = statuses
      .filter((s) => s.state !== 'paid' && (s.due === iso || (d === day + 1 && s.due <= todayIso)))
      .reduce((sum, s) => sum + remaining(s), 0);
    running -= dailyAverage + billsToday;
    balanceByDay.push({ value: Math.round(running), projected: true });
  }

  return {
    year,
    month,
    today: todayIso,
    day,
    days,
    daysLeft,
    available,
    bills: statuses,
    billsDue,
    freeToSpend,
    perDay,
    spentToday,
    todayBudget,
    spent,
    dailyAverage,
    expectedSpending,
    projectedEnd,
    balanceByDay,
  };
}

/** 1 -> "1st", 22 -> "22nd". */
export function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}
