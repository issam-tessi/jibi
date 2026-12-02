import { randomUUID } from 'expo-crypto';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { CIGS_PER_PACK } from '@/lib/cigarettes';
import type { AccountKind, Database, Tables } from '@/lib/database.types';
import { all, attempt, uid } from '@/lib/db/client';
import { replay, tracked } from '@/lib/db/tracked';
import { toActions, type HistoryAction } from '@/lib/history';
import { DEFAULT_CURRENCY } from '@/lib/money';

export type Category = Tables<'categories'>;
export type Pot = AccountKind;
export type EntryType = Tables<'transactions'>['kind'];

type EntryRow = Database['public']['Views']['entries']['Row'];
type BalanceRow = Database['public']['Views']['account_balances']['Row'];
type HistoryRow = Tables<'history'>;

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
  cigarettes?: { brand: string; packs: number; place: string };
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
  createCategory: (name: string, icon: string) => Promise<string | null>;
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

function attachCategories(rows: EntryRow[], categories: Category[]): Entry[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return rows.map((r) => ({ ...r, category: (r.category_id && byId.get(r.category_id)) || null }));
}

const NEWEST = 'order by occurred_on desc, created_at desc';

function checkAmount(minor: number) {
  if (!Number.isSafeInteger(minor) || minor <= 0) throw new Error('Amount must be positive');
}

/** Single source of truth for the signed-in user's money; every mutation refreshes balances everywhere. */
export function FinanceProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<FinanceState>(INITIAL);
  const [potIds, setPotIds] = useState<Partial<Record<Pot, string>>>({});

  const refresh = useCallback(async () => {
    try {
      const user = uid();
      const [rows, cats, activity, unsorted, history] = await Promise.all([
        all<BalanceRow>('select * from account_balances where user_id = ?', user),
        all<Category>('select * from categories where user_id = ? order by created_at', user),
        all<EntryRow>(`select * from entries where user_id = ? ${NEWEST} limit 200`, user),
        all<EntryRow>(`select * from entries where user_id = ? and kind = 'expense' and category_id is null ${NEWEST}`, user),
        all<Omit<HistoryRow, 'undone' | 'old_row' | 'new_row'> & { undone: number; old_row: string | null; new_row: string | null }>(
          'select * from history where user_id = ? order by id desc limit 400',
          user
        ),
      ]);
      const pick = (kind: Pot) => rows.find((b) => b.kind === kind);

      setPotIds({ card: pick('card')?.id, cash: pick('cash')?.id, savings: pick('savings')?.id });
      setState({
        balances: {
          card: pick('card')?.balance_cents ?? 0,
          cash: pick('cash')?.balance_cents ?? 0,
          savings: pick('savings')?.balance_cents ?? 0,
          currency: pick('card')?.currency ?? DEFAULT_CURRENCY,
        },
        categories: cats,
        activity: attachCategories(activity, cats),
        unsorted: attachCategories(unsorted, cats),
        history: toActions(
          history.map((h) => ({
            ...h,
            undone: !!h.undone,
            old_row: h.old_row ? JSON.parse(h.old_row) : null,
            new_row: h.new_row ? JSON.parse(h.new_row) : null,
          })),
          {
            potOf: (id) => rows.find((b) => b.id === id)?.kind,
            categoryName: (id) => cats.find((c) => c.id === id)?.name ?? null,
            currency: pick('card')?.currency ?? DEFAULT_CURRENCY,
          }
        ),
        loading: false,
        error: null,
      });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);

  useEffect(() => {
    // Initial load; state updates happen after the query resolves.
    refresh();
  }, [refresh]);

  const actions = useMemo<FinanceActions>(() => {
    const run = async (task: () => Promise<unknown>) => {
      const error = await attempt(task);
      if (!error) await refresh();
      return error;
    };
    const potId = (pot: Pot) => {
      const id = potIds[pot];
      if (!id) throw new Error('Account not found.');
      return id;
    };

    return {
      refresh,
      withCategories: (rows) => attachCategories(rows, state.categories),
      saveEntry: (draft, existing) =>
        run(async () => {
          checkAmount(draft.minor);
          const note = draft.note.trim() || null;
          if (draft.type === 'transfer') {
            const from = potId(draft.pot);
            const to = potId(draft.toPot);
            if (from === to) throw new Error('Pick two different pots');
            const legs = { note, occurred_on: draft.date };
            if (existing?.transfer_id) {
              const rows = await all<{ id: string; amount_cents: number }>(
                'select id, amount_cents from transactions where user_id = ? and transfer_id = ?',
                uid(),
                existing.transfer_id
              );
              const incoming = rows.find((r) => r.amount_cents > 0);
              const outgoing = rows.find((r) => r.amount_cents < 0);
              if (rows.length !== 2 || !incoming || !outgoing) throw new Error('Transfer not found');
              return tracked(async (t) => {
                await t.update('transactions', ['id', incoming.id], { account_id: to, amount_cents: draft.minor, ...legs });
                await t.update('transactions', ['id', outgoing.id], { account_id: from, amount_cents: -draft.minor, ...legs });
              });
            }
            const tid = randomUUID();
            return tracked(async (t) => {
              await t.insert('transactions', { account_id: from, kind: 'transfer', amount_cents: -draft.minor, transfer_id: tid, ...legs });
              await t.insert('transactions', { account_id: to, kind: 'transfer', amount_cents: draft.minor, transfer_id: tid, ...legs });
            });
          }

          const fields = {
            account_id: potId(draft.pot),
            amount_cents: draft.type === 'expense' ? -draft.minor : draft.minor,
            category_id: draft.type === 'expense' ? draft.categoryId : null,
            note,
            occurred_on: draft.date,
          };
          if (existing) return tracked((t) => t.update('transactions', ['id', existing.id], fields).then(() => {}));

          const cigs = draft.type === 'expense' ? draft.cigarettes : undefined;
          return tracked(async (t) => {
            const id = await t.insert('transactions', { ...fields, kind: draft.type });
            if (!cigs) return;
            await t.exec(
              `insert into cig_packs (user_id, transaction_id, brand, packs, cigarettes, price_cents, place, bought_on)
               values (?, ?, ?, ?, ?, ?, ?, ?)`,
              uid(),
              id,
              cigs.brand,
              cigs.packs,
              cigs.packs * CIGS_PER_PACK,
              draft.minor,
              cigs.place.trim() || null,
              draft.date
            );
          });
        }),
      categorize: (entryId, categoryId) =>
        run(() => tracked((t) => t.update('transactions', ['id', entryId], { category_id: categoryId }).then(() => {}))),
      deleteEntry: (entry) =>
        run(() =>
          tracked((t) =>
            t.remove('transactions', entry.transfer_id ? ['transfer_id', entry.transfer_id] : ['id', entry.id]).then(() => {})
          )
        ),
      createCategory: (name, icon) => {
        const used = new Set(state.categories.map((c) => c.color_slot));
        const slot = [1, 2, 3, 4, 5, 6, 7, 8].find((s) => !used.has(s)) ?? null;
        return run(() => tracked((t) => t.insert('categories', { name: name.trim(), icon, color_slot: slot }).then(() => {})));
      },
      updateCategory: (id, name, icon) =>
        run(() => tracked((t) => t.update('categories', ['id', id], { name: name.trim(), icon }).then(() => {}))),
      deleteCategory: (id) =>
        run(() =>
          tracked(async (t) => {
            // Its payments go back to "To sort" in the same undoable action.
            await t.update('transactions', ['category_id', id], { category_id: null });
            await t.remove('categories', ['id', id]);
          })
        ),
      undo: (groupId) => run(() => replay(groupId, false)),
      redo: (groupId) => run(() => replay(groupId, true)),
    };
  }, [refresh, potIds, state.categories]);

  return <FinanceContext value={{ ...state, ...actions }}>{children}</FinanceContext>;
}

export function useFinance() {
  const ctx = use(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside <FinanceProvider>');
  return ctx;
}
