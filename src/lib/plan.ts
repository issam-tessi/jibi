// Month planning maths: bills due, what's free to spend, and where the current pace lands at month end.
// Everything is in minor units (millimes for TND). Pure functions, so the screens stay simple.

import type { Tables } from '@/lib/database.types';
import { addDays, toISODate } from '@/lib/dates';
import { daysBetween, keyOf, monthAt, periodOf, shiftMonth, type MonthStart } from '@/lib/periods';

export type Bill = Tables<'bills'>;
/** A month as 'YYYY-MM'. */
export type MonthKey = string;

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
  /** First and last day of the month (it can start before the 1st). */
  from: string;
  last: string;
  /** How far into the month today is (1-based) and its length. */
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
  /** Spending this month, bills excluded. */
  spent: number;
  /** The part of it in big one-off payments: they say nothing about the pace, so they're left out of it. */
  bigSpent: number;
  dailyAverage: number;
  /** Day-to-day spending still expected at the current pace (after today). */
  expectedSpending: number;
  /** Card + cash left on the last day at this pace, after the bills. */
  projectedEnd: number;
  /** Card + cash at the end of each day so far, then projected to month end (index 0 = the first day). */
  balanceByDay: { value: number; projected: boolean }[];
};

/** A single payment above this share of the month's money isn't everyday spending (rent, helping someone out...). */
const BIG_SHARE = 0.05;

/** The first day whose movements the plan needs: the month before matters for bills it left unpaid. */
export const planSince = (starts: MonthStart[], now: Date) => periodOf(starts, shiftMonth(monthAt(starts, toISODate(now)), -1)).from;

/**
 * Builds the month plan from the current card + cash balance and the card/cash movements since `planSince`.
 * `payments` holds signed amounts (negative = money out) on card or cash, transfers included.
 */
export function buildMonthPlan({
  now,
  available,
  bills,
  payments: movements,
  starts,
}: {
  now: Date;
  available: number;
  bills: Bill[];
  payments: MonthPayment[];
  starts: MonthStart[];
}): MonthPlan {
  const todayIso = toISODate(now);
  const current = monthAt(starts, todayIso);
  const { year, month } = current;
  const { from, to } = periodOf(starts, current);
  const days = daysBetween(from, to);
  const day = daysBetween(from, todayIso) + 1;
  const daysLeft = days - day + 1;
  const payments = movements.filter((p) => p.day >= from && p.day < to);

  // Bills: what's been paid toward each one this month. When the month started early, last month's bills that
  // fall due after that day and weren't paid come along, and payments settle them first.
  const paidIn = (rows: MonthPayment[], id: string) => rows.filter((p) => p.billId === id && p.amount < 0).reduce((t, p) => t - p.amount, 0);
  const status = (bill: Bill, due: string, paid: number): BillStatus => ({
    bill,
    due,
    paid,
    state: paid >= bill.amount_cents ? 'paid' : due < todayIso ? 'late' : 'due',
  });
  const previous = shiftMonth(current, -1);
  const earlier = movements.filter((p) => p.day < from);
  const settled = new Map<string, number>();
  const carried = billsForMonth(bills, keyOf(previous)).flatMap((bill) => {
    const due = dueDate(bill, previous.year, previous.month);
    const before = paidIn(earlier, bill.id);
    if (due < from || before >= bill.amount_cents || toISODate(new Date(bill.created_at)) > due) return [];
    const now = Math.min(bill.amount_cents - before, paidIn(payments, bill.id));
    settled.set(bill.id, now);
    return [status(bill, due, before + now)];
  });
  const statuses: BillStatus[] = [
    ...carried,
    ...billsForMonth(bills, keyOf(current)).map((bill) =>
      status(bill, dueDate(bill, year, month), paidIn(payments, bill.id) - (settled.get(bill.id) ?? 0))
    ),
  ]
    .sort((a, b) => (a.state === 'paid' ? 1 : 0) - (b.state === 'paid' ? 1 : 0) || a.due.localeCompare(b.due));
  const remaining = (s: BillStatus) => Math.max(0, s.bill.amount_cents - s.paid);
  const billsDue = statuses.reduce((s, b) => s + remaining(b), 0);

  const freeToSpend = available - billsDue;
  const perDay = freeToSpend > 0 ? Math.floor(freeToSpend / daysLeft) : 0;

  // Pace: everyday payments only (bill payments and moves between pots don't count).
  const everyday = payments.filter((p) => p.kind === 'expense' && !p.billId && !p.personId);
  const spent = everyday.reduce((s, p) => s - p.amount, 0);
  const income = payments.filter((p) => p.kind === 'income').reduce((s, p) => s + p.amount, 0);
  const opening = available - payments.reduce((s, p) => s + p.amount, 0);
  const big = Math.max(0, opening + income) * BIG_SHARE;
  const bigSpent = everyday.filter((p) => -p.amount > big).reduce((s, p) => s - p.amount, 0);
  const dailyAverage = (spent - bigSpent) / day;
  const spentToday = everyday.filter((p) => p.day === todayIso).reduce((s, p) => s - p.amount, 0);
  const todayBudget = Math.max(0, Math.floor((freeToSpend + spentToday) / daysLeft));
  const expectedSpending = Math.round(dailyAverage * (days - day));
  const projectedEnd = freeToSpend - expectedSpending;

  // Balance curve: work back from today's card + cash to the start of the month, then forward.
  // Every card/cash movement counts here (a move to savings lowers it, card -> cash nets to zero).
  const net = (iso: string) => payments.filter((p) => p.day === iso).reduce((s, p) => s + p.amount, 0);
  const isoOf = (d: number) => addDays(from, d - 1);

  const balanceByDay: MonthPlan['balanceByDay'] = [];
  let running = opening;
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
    from,
    last: addDays(to, -1),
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
    bigSpent,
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
