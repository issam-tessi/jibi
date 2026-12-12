import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables } from '@/lib/database.types';
import { monthRange } from '@/lib/dates';
import { db } from '@/lib/db';
import { buildMonthPlan, type Bill, type MonthPayment, type MonthPlan } from '@/lib/plan';
import { useFinance } from '@/providers/finance-provider';

export type BillDraft = Pick<Bill, 'name' | 'amount_cents' | 'due_day' | 'pot' | 'category_id' | 'repeat' | 'once_month'>;

type PlanContext = {
  bills: Bill[];
  plan: MonthPlan | null;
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
  const [now, setNow] = useState(() => new Date());

  const refresh = useCallback(async () => {
    const at = new Date();
    const { from, to } = monthRange(at.getFullYear(), at.getMonth());
    const [billRows, accounts, txs] = await Promise.all([
      db.from('bills').select('*').order('due_day'),
      db.from('accounts').select('id, kind'),
      db.from('transactions').select('*').gte('occurred_on', from).lt('occurred_on', to),
    ]);
    const kindOf = new Map((accounts.data ?? []).map((a) => [a.id, a.kind]));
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
    () => (finance.loading ? null : buildMonthPlan({ now, available, bills, payments })),
    [finance.loading, now, available, bills, payments]
  );

  const value = useMemo<PlanContext>(
    () => ({
      bills,
      plan,
      refresh,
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
    [bills, plan, refresh]
  );

  return <Context value={value}>{children}</Context>;
}

export function usePlan() {
  const ctx = use(Context);
  if (!ctx) throw new Error('usePlan must be used inside <PlanProvider>');
  return ctx;
}
