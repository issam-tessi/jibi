import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Database, Tables } from '@/lib/database.types';
import { db } from '@/lib/db';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance, type Pot } from '@/providers/finance-provider';

export type Person = Database['public']['Views']['person_balances']['Row'];
export type PersonItem = Tables<'person_items'>;

/**
 * One thing that happened with someone.
 * - money: `pot` is where it came from / went to (null: it didn't go through your pots, e.g. they paid for you).
 * - cigarettes: given ones come out of your stash (`brand`); received ones can go into it (`toStash`).
 * A gift is never owed back. Money gifts are real spending/income, so they show up in your stats.
 */
export type PersonRecord = {
  personId: string;
  kind: 'money' | 'cigarettes';
  direction: 'gave' | 'got';
  /** Millimes for money, a count for cigarettes. */
  amount: number;
  gift: boolean;
  pot: Pot | null;
  brand: string | null;
  toStash: boolean;
  /** Money you gave toward something they bought: what it was. */
  categoryId?: string | null;
  note: string;
  date: string;
};

type PeopleState = { people: Person[]; items: PersonItem[]; loading: boolean };

type PeopleActions = {
  refresh: () => Promise<void>;
  addPerson: (name: string, emoji: string) => Promise<{ id: string | null; error: string | null }>;
  updatePerson: (id: string, name: string, emoji: string) => Promise<string | null>;
  /** Removes the person, their ledger and the money it moved in your pots. */
  deletePerson: (id: string) => Promise<string | null>;
  record: (r: PersonRecord) => Promise<string | null>;
  deleteItem: (item: PersonItem) => Promise<string | null>;
};

const Context = createContext<(PeopleState & PeopleActions) | null>(null);

/** Noon of a day, for cigarettes given on it. */
const noonOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Math.min(new Date(y, m - 1, d, 12).getTime(), Date.now())).toISOString();
};

export function PeopleProvider({ children }: PropsWithChildren) {
  const finance = useFinance();
  const cigs = useCigarettes();
  const [state, setState] = useState<PeopleState>({ people: [], items: [], loading: true });

  const refresh = useCallback(async () => {
    const [people, items] = await Promise.all([
      db.from('person_balances').select('*').order('name'),
      db.from('person_items').select('*').order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
    ]);
    setState({ people: people.data ?? [], items: items.data ?? [], loading: false });
  }, []);

  // Chip-ins are saved with payments, and deleting an entry can drop an item: follow the money.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh, finance.activity]);

  const refreshFinance = finance.refresh;
  const refreshCigs = cigs.refresh;
  const actions = useMemo<PeopleActions>(() => {
    const after = async (error: { message: string } | null | undefined, money = false, smokes = false) => {
      if (error) return error.message;
      await Promise.all([refresh(), money && refreshFinance(), smokes && refreshCigs()]);
      return null;
    };
    const potId = async (pot: Pot) => (await db.from('accounts').select('id').eq('kind', pot).single()).data?.id ?? null;

    return {
      refresh,
      addPerson: async (name, emoji) => {
        const { data, error } = await db.from('people').insert({ name: name.trim(), emoji }).select('id').single();
        if (error) return { id: null, error: /unique/i.test(error.message) ? 'You already have someone with that name.' : error.message };
        await refresh();
        return { id: data?.id ?? null, error: null };
      },
      updatePerson: async (id, name, emoji) => {
        const { error } = await db.from('people').update({ name: name.trim(), emoji }).eq('id', id);
        return after(error && (/unique/i.test(error.message) ? { message: 'You already have someone with that name.' } : error));
      },
      deletePerson: async (id) => {
        for (const item of state.items.filter((i) => i.person_id === id && i.transaction_id)) {
          const { error } = await db.from('transactions').delete().eq('id', item.transaction_id!);
          if (error) return error.message;
        }
        // Gifts of money aren't tied by person_id; anything else left keeps its pots but loses the name.
        const { error } = await db.from('people').delete().eq('id', id);
        return after(error, true, true);
      },
      record: async (r) => {
        const sign = r.direction === 'gave' ? 1 : -1;
        const note = r.note.trim() || null;
        if (r.kind === 'money') {
          let transactionId: string | null = null;
          if (r.pot) {
            const account = await potId(r.pot);
            if (!account) return 'Account not found.';
            const { data, error } = await db
              .from('transactions')
              .insert({
                account_id: account,
                kind: r.direction === 'gave' ? 'expense' : 'income',
                amount_cents: -sign * r.amount,
                // A gift is real spending / income; a loan or repayment isn't.
                person_id: r.gift ? null : r.personId,
                category_id: r.direction === 'gave' ? (r.categoryId ?? null) : null,
                note,
                occurred_on: r.date,
              })
              .select('id')
              .single();
            if (error || !data) return error?.message ?? 'Could not save.';
            transactionId = data.id;
          }
          const { error } = await db.from('person_items').insert({
            person_id: r.personId,
            kind: 'money',
            amount: sign * r.amount,
            gift: r.gift,
            note,
            occurred_on: r.date,
            transaction_id: transactionId,
            category_id: r.direction === 'gave' ? (r.categoryId ?? null) : null,
          });
          return after(error, !!transactionId);
        }

        const { data, error } = await db
          .from('person_items')
          .insert({ person_id: r.personId, kind: 'cigarettes', amount: sign * r.amount, gift: r.gift, brand: r.brand, note, occurred_on: r.date })
          .select('id')
          .single();
        if (error || !data) return error?.message ?? 'Could not save.';
        if (r.direction === 'gave' && r.brand) {
          const at = noonOf(r.date);
          const { error: e } = await db
            .from('cig_smokes')
            .insert(Array.from({ length: r.amount }, () => ({ brand: r.brand!, smoked_at: at, from_stash: true, given_item: data.id, note })));
          if (e) {
            await db.from('person_items').delete().eq('id', data.id);
            return e.message;
          }
          return after(null, false, true);
        }
        if (r.direction === 'got' && r.toStash && r.brand) {
          const { error: e } = await db
            .from('cig_packs')
            .insert({ brand: r.brand, packs: 1, cigarettes: r.amount, bought_on: r.date, transaction_id: null, place: 'From a friend' });
          return after(e, false, true);
        }
        return after(null);
      },
      deleteItem: async (item) => {
        // Deleting the money entry takes its item (and nothing else) with it.
        const { error } = item.transaction_id
          ? await db.from('transactions').delete().eq('id', item.transaction_id)
          : await db.from('person_items').delete().eq('id', item.id);
        return after(error, !!item.transaction_id, item.kind === 'cigarettes');
      },
    };
  }, [refresh, refreshFinance, refreshCigs, state.items]);

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function usePeople() {
  const ctx = use(Context);
  if (!ctx) throw new Error('usePeople must be used inside <PeopleProvider>');
  return ctx;
}
