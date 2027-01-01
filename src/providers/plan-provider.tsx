import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables } from '@/lib/database.types';
import { toISODate } from '@/lib/dates';
import { db } from '@/lib/db';
import { keyOf, startQuestion, type Month, type MonthStart, type StartQuestion } from '@/lib/periods';
import { buildMonthPlan, planSince, type Bill, type MonthPayment, type MonthPlan } from '@/lib/plan';
import { useFinance } from '@/providers/finance-provider';

export type BillDraft = Pick<Bill, 'name' | 'amount_cents' | 'due_day' | 'pot' | 'category_id' | 'repeat' | 'once_month'>;

type PlanContext = {
  bills: Bill[];
  plan: MonthPlan | null;
  /** Months that don't start on their 1st. */
  starts: MonthStart[];
  /** Money that came in just before a month, to ask whether that month starts with it. */
  question: StartQuestion | null;
  /** `askedOn`: money received up to this day won't be asked about again. */
  setMonthStart: (month: Month, startsOn: string, askedOn: string) => Promise<string | null>;
  refresh: () => Promise<void>;
  saveBill: (draft: BillDraft, id?: string) => Promise<string | null>;
  deleteBill: (id: string) => Promise<string | null>;
};

const Context = createContext<PlanContext | null>(null);

/** Planned bills and this month's outlook (free to spend, pace, projected month end). */
export function PlanProvider({ children }: PropsWithChildren) {
  const finance = useFinance();
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<MonthPayment[]>([]);
  const [starts, setStarts] = useState<MonthStart[]>([]);
  const [now, setNow] = useState(() => new Date());

  const refresh = useCallback(async () => {
    const at = new Date();
    const startRows = (await db.from('month_starts').select('*')).data ?? [];
    const [billRows, accounts, txs] = await Promise.all([
      db.from('bills').select('*').order('due_day'),
      db.from('accounts').select('id, kind'),
      db.from('transactions').select('*').gte('occurred_on', planSince(startRows, at)),
    ]);
    const kindOf = new Map((accounts.data ?? []).map((a) => [a.id, a.kind]));
    setStarts(startRows);
    setBills(billRows.data ?? []);
    setPayments(
      ((txs.data ?? []) as Tables<'transactions'>[])
        .filter((t) => kindOf.get(t.account_id) === 'card' || kindOf.get(t.account_id) === 'cash')
        .map((t) => ({ amount: t.amount_cents, day: t.occurred_on, billId: t.bill_id ?? null, kind: t.kind, pot: kindOf.get(t.account_id)!, personId: t.person_id ?? null }))
    );
    setNow(at);
  }, []);

  // Reload whenever money changes anywhere (every finance mutation produces a new activity list).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh, finance.activity]);

  const available = finance.balances.card + finance.balances.cash;
  const plan = useMemo(
    () => (finance.loading ? null : buildMonthPlan({ now, available, bills, payments, starts })),
    [finance.loading, now, available, bills, payments, starts]
  );
  const question = useMemo(
    () => startQuestion(starts, toISODate(now), payments.filter((p) => p.kind === 'income' && !p.personId)),
    [starts, now, payments]
  );

  const value = useMemo<PlanContext>(
    () => ({
      bills,
      plan,
      starts,
      question,
      refresh,
      setMonthStart: async (month, startsOn, askedOn) => {
        const row = { month: keyOf(month), starts_on: startsOn, asked_on: askedOn };
        const { error } = await db.from('month_starts').upsert(row, { onConflict: 'month' });
        if (!error) await refresh();
        return error?.message ?? null;
      },
      saveBill: async (draft, id) => {
        const row = { ...draft, name: draft.name.trim(), once_month: draft.repeat === 'once' ? draft.once_month : null };
        const { error } = id ? await db.from('bills').update(row).eq('id', id) : await db.from('bills').insert(row);
        if (!error) await refresh();
        return error?.message ?? null;
      },
      // Soft delete: payments that settled this bill keep their link, and history isn't touched.
      deleteBill: async (id) => {
        const { error } = await db.from('bills').update({ active: false }).eq('id', id);
        if (!error) await refresh();
        return error?.message ?? null;
      },
    }),
    [bills, plan, starts, question, refresh]
  );

  return <Context value={value}>{children}</Context>;
}

export function usePlan() {
  const ctx = use(Context);
  if (!ctx) throw new Error('usePlan must be used inside <PlanProvider>');
  return ctx;
}
