import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { AccountKind, Database, Tables } from '@/lib/database.types';
import { toActions, type HistoryAction } from '@/lib/history';
import { DEFAULT_CURRENCY } from '@/lib/money';
import { db } from '@/lib/db';

export type Category = Tables<'categories'>;
export type Pot = AccountKind;
export type EntryType = Tables<'transactions'>['kind'];

export type EntryRow = Database['public']['Views']['entries']['Row'];

/**
 * One logical entry. For transfers, `amount_cents` is the outgoing (negative) leg,
 * `account_kind` is the source pot and `to_account_kind` the destination.
 */
export type Entry = EntryRow & {
  category: Pick<Category, 'id' | 'name' | 'icon' | 'color_slot'> | null;
};

/** What the entry form produces. `minor` is a positive amount in minor units (millimes for TND). */
export type EntryDraft = {
  type: EntryType;
  minor: number;
  categoryId: string | null;
  /** Pot for income/expense; source pot for transfers. */
  pot: Pot;
  /** Destination pot for transfers. */
  toPot: Pot;
  note: string;
  date: string;
  /** New cigarette payments can record the packs they bought. */
  // Loose purchases are stored as 1 "pack" holding `cigarettes` cigarettes; prices are compared per cigarette.
  cigarettes?: { brand: string; packs: number; cigarettes: number; place: string };
  /** The planned bill this payment settles (new payments only). */
  billId?: string | null;
  /**
   * People who put money in (new payments only): "10 DT sandwich, I paid 8 and Sami gave me 2". The payment
   * keeps its full price; each chip-in is money added to the same pot that you owe back.
   */
  chipIns?: { personId: string; minor: number }[];
};

type Balances = Record<Pot, number> & { currency: string };

type FinanceState = {
  balances: Balances;
  categories: Category[];
  /** Recent entries across all pots, newest first (transfers appear once). */
  activity: Entry[];
  /** Payments that still need a category, newest first. */
  unsorted: Entry[];
  /** Recent actions, newest first, for undo/redo. */
  history: HistoryAction[];
  loading: boolean;
  error: string | null;
};

type FinanceActions = {
  refresh: () => Promise<void>;
  /** Attaches category details to raw entry rows (e.g. from a custom query). */
  withCategories: (rows: EntryRow[]) => Entry[];
  /** Creates a new entry, or updates `existing` (whose type can't change). */
  saveEntry: (draft: EntryDraft, existing?: Entry) => Promise<string | null>;
  categorize: (entryId: string, categoryId: string | null) => Promise<string | null>;
  deleteEntry: (entry: Entry) => Promise<string | null>;
  /** With `parentId`, creates a subcategory of that category. */
  createCategory: (name: string, icon: string, parentId?: string) => Promise<string | null>;
  updateCategory: (id: string, name: string, icon: string) => Promise<string | null>;
  deleteCategory: (id: string) => Promise<string | null>;
  undo: (groupId: number) => Promise<string | null>;
  redo: (groupId: number) => Promise<string | null>;
};

const INITIAL: FinanceState = {
  balances: { card: 0, cash: 0, savings: 0, currency: DEFAULT_CURRENCY },
  categories: [],
  activity: [],
  unsorted: [],
  history: [],
  loading: true,
  error: null,
};

const FinanceContext = createContext<(FinanceState & FinanceActions) | null>(null);

/** Top-level categories (no parent), in their usual order. */
export const topCategories = (categories: Category[]) => categories.filter((c) => !c.parent_id);
export const subcategoriesOf = (categories: Category[], id: string) => categories.filter((c) => c.parent_id === id);
/** The top-level category an id belongs to (itself for a top-level one). */
export function rootCategoryId(categories: Category[], id: string | null): string | null {
  if (!id) return null;
  return categories.find((c) => c.id === id)?.parent_id ?? id;
}

/**
 * How a category reads on an entry: a subcategory shows as "Gym · Protein", with its own icon and its
 * parent's color, so lists and history stay readable without knowing about the hierarchy.
 */
export function displayCategory(categories: Category[], id: string | null) {
  const c = id ? categories.find((x) => x.id === id) : undefined;
  if (!c) return null;
  const parent = c.parent_id ? categories.find((x) => x.id === c.parent_id) : undefined;
  return parent ? { ...c, name: `${parent.name} · ${c.name}`, color_slot: parent.color_slot } : c;
}

function attachCategories(rows: EntryRow[], categories: Category[]): Entry[] {
  return rows.map((r) => ({ ...r, category: displayCategory(categories, r.category_id) }));
}

/** Single source of truth for the signed-in user's money; every mutation refreshes balances everywhere. */
export function FinanceProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<FinanceState>(INITIAL);
  const [potIds, setPotIds] = useState<Partial<Record<Pot, string>>>({});

  const refresh = useCallback(async () => {
    const [balances, categories, activity, unsorted, history] = await Promise.all([
      db.from('account_balances').select('*'),
      db.from('categories').select('*').order('created_at'),
      db
        .from('entries')
        .select('*')
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200),
      db
        .from('entries')
        .select('*')
        .eq('kind', 'expense')
        .is('category_id', null)
        .is('person_id', null)
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false }),
      db.from('history').select('*').order('id', { ascending: false }).limit(400),
    ]);

    const rows = balances.data ?? [];
    const pick = (kind: Pot) => rows.find((b) => b.kind === kind);
    const cats = categories.data ?? [];

    setPotIds({ card: pick('card')?.id, cash: pick('cash')?.id, savings: pick('savings')?.id });
    setState({
      balances: {
        card: pick('card')?.balance_cents ?? 0,
        cash: pick('cash')?.balance_cents ?? 0,
        savings: pick('savings')?.balance_cents ?? 0,
        currency: pick('card')?.currency ?? DEFAULT_CURRENCY,
      },
      categories: cats,
      activity: attachCategories(activity.data ?? [], cats),
      unsorted: attachCategories(unsorted.data ?? [], cats),
      history: toActions(history.data ?? [], {
        potOf: (id) => rows.find((b) => b.id === id)?.kind,
        categoryName: (id) => displayCategory(cats, id ?? null)?.name ?? null,
        currency: pick('card')?.currency ?? DEFAULT_CURRENCY,
      }),
      loading: false,
      error: (balances.error ?? categories.error ?? activity.error ?? unsorted.error)?.message ?? null,
    });
  }, []);

  useEffect(() => {
    // Initial load; state updates happen after the network round trip.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const actions = useMemo<FinanceActions>(() => {
    const run = async (op: PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await op;
      if (!error) await refresh();
      return error?.message ?? null;
    };

    return {
      refresh,
      withCategories: (rows) => attachCategories(rows, state.categories),
      saveEntry: (draft, existing) => {
        const note = draft.note.trim() || null;
        if (draft.type === 'transfer') {
          const args = {
            amount: draft.minor,
            from_pot: draft.pot,
            to_pot: draft.toPot,
            note,
            occurred_on: draft.date,
          };
          return run(
            existing?.transfer_id
              ? db.rpc('update_transfer', { transfer: existing.transfer_id, ...args })
              : db.rpc('move_money', args)
          );
        }
        const accountId = potIds[draft.pot];
        if (!accountId) return Promise.resolve('Account not found.');
        const fields = {
          account_id: accountId,
          amount_cents: draft.type === 'expense' ? -draft.minor : draft.minor,
          category_id: draft.type === 'expense' ? draft.categoryId : null,
          note,
          occurred_on: draft.date,
        };
        if (existing) return run(db.from('transactions').update(fields).eq('id', existing.id));
        const cigs = draft.type === 'expense' ? draft.cigarettes : undefined;
        const chipIns = draft.type === 'expense' ? (draft.chipIns ?? []).filter((c) => c.minor > 0) : [];
        return run(
          (async () => {
            const { data, error } = await db
              .from('transactions')
              .insert({ ...fields, kind: draft.type, bill_id: draft.billId ?? null })
              .select('id')
              .single();
            if (error || !data) return { error };
            for (const c of chipIns) {
              const income = await db
                .from('transactions')
                .insert({
                  account_id: accountId,
                  kind: 'income',
                  amount_cents: c.minor,
                  person_id: c.personId,
                  note: note ? `Chipped in · ${note}`.slice(0, 280) : 'Chipped in',
                  occurred_on: draft.date,
                })
                .select('id')
                .single();
              if (income.error || !income.data) return { error: income.error };
              const item = await db.from('person_items').insert({
                person_id: c.personId,
                kind: 'money',
                amount: -c.minor,
                note: note ? `Chipped in · ${note}`.slice(0, 280) : 'Chipped in',
                occurred_on: draft.date,
                transaction_id: income.data.id,
                paid_for: data.id,
              });
              if (item.error) return item;
            }
            if (!cigs) return { error: null };
            return db.from('cig_packs').insert({
              transaction_id: data.id,
              brand: cigs.brand,
              packs: cigs.packs,
              cigarettes: cigs.cigarettes,
              price_cents: draft.minor,
              place: cigs.place.trim() || null,
              bought_on: draft.date,
            });
          })()
        );
      },
      categorize: (entryId, categoryId) =>
        run(db.from('transactions').update({ category_id: categoryId }).eq('id', entryId)),
      deleteEntry: (entry) =>
        run(
          entry.transfer_id
            ? db.from('transactions').delete().eq('transfer_id', entry.transfer_id)
            : (async () => {
                // Chip-ins toward this payment go with it.
                const { data: chips } = await db.from('person_items').select('transaction_id').eq('paid_for', entry.id);
                for (const c of chips ?? []) {
                  if (!c.transaction_id) continue;
                  const { error } = await db.from('transactions').delete().eq('id', c.transaction_id);
                  if (error) return { error };
                }
                return db.from('transactions').delete().eq('id', entry.id);
              })()
        ),
      createCategory: (name, icon, parentId) => {
        // Subcategories share their parent's color; new top-level ones take a free color slot.
        const parent = parentId ? state.categories.find((c) => c.id === parentId) : undefined;
        const used = new Set(topCategories(state.categories).map((c) => c.color_slot));
        const slot = parent ? parent.color_slot : ([1, 2, 3, 4, 5, 6, 7, 8].find((s) => !used.has(s)) ?? null);
        return run(db.from('categories').insert({ name: name.trim(), icon, color_slot: slot, parent_id: parent?.id ?? null }));
      },
      updateCategory: (id, name, icon) =>
        run(db.from('categories').update({ name: name.trim(), icon }).eq('id', id)),
      deleteCategory: (id) => run(db.rpc('delete_category', { id })),
      undo: (groupId) => run(db.rpc('replay_history', { group_id: groupId, redo: false })),
      redo: (groupId) => run(db.rpc('replay_history', { group_id: groupId, redo: true })),
    };
  }, [refresh, potIds, state.categories]);

  return <FinanceContext value={{ ...state, ...actions }}>{children}</FinanceContext>;
}

export function useFinance() {
  const ctx = use(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside <FinanceProvider>');
  return ctx;
}
