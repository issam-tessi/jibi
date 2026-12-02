import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Database, Tables } from '@/lib/database.types';
import { addDays, today } from '@/lib/dates';
import { all, attempt, uid, write } from '@/lib/db/client';
import { useFinance } from '@/providers/finance-provider';

export type CigPack = Tables<'cig_packs'>;
export type CigSmoke = Tables<'cig_smokes'>;

/** How many days of individual smokes are loaded for stats. */
export const SMOKE_WINDOW_DAYS = 30;

type CigaretteState = {
  /** Cigarettes left, per brand id. */
  stock: Record<string, number>;
  packs: CigPack[];
  /** Smokes in the last SMOKE_WINDOW_DAYS, newest first. */
  smokes: CigSmoke[];
  loading: boolean;
  error: string | null;
};

type CigaretteActions = {
  refresh: () => Promise<void>;
  smoke: (brand: string, note: string) => Promise<string | null>;
  deleteSmoke: (id: string) => Promise<string | null>;
};

const Context = createContext<(CigaretteState & CigaretteActions) | null>(null);

export function CigaretteProvider({ children }: PropsWithChildren) {
  const { activity } = useFinance();
  const [state, setState] = useState<CigaretteState>({ stock: {}, packs: [], smokes: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    try {
      const user = uid();
      const since = new Date(`${addDays(today(), -SMOKE_WINDOW_DAYS)}T00:00:00`).toISOString();
      const [stock, packs, smokes] = await Promise.all([
        all<Database['public']['Views']['cig_stock']['Row']>('select * from cig_stock where user_id = ?', user),
        all<CigPack>('select * from cig_packs where user_id = ? order by bought_on desc, created_at desc limit 1000', user),
        all<CigSmoke>('select * from cig_smokes where user_id = ? and smoked_at >= ? order by smoked_at desc limit 1000', user, since),
      ]);
      setState({
        stock: Object.fromEntries(stock.map((s) => [s.brand, s.left_count])),
        packs,
        smokes,
        loading: false,
        error: null,
      });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);

  // Payments (and the packs they bought) change elsewhere, so follow the finance activity feed.
  useEffect(() => {
    refresh();
  }, [refresh, activity]);

  const actions = useMemo<CigaretteActions>(() => {
    const run = async (task: () => Promise<unknown>) => {
      const error = await attempt(task);
      if (!error) await refresh();
      return error;
    };
    return {
      refresh,
      smoke: (brand, note) =>
        run(() =>
          write((db) => db.runAsync('insert into cig_smokes (user_id, brand, note) values (?, ?, ?)', uid(), brand, note.trim() || null))
        ),
      deleteSmoke: (id) => run(() => write((db) => db.runAsync('delete from cig_smokes where id = ? and user_id = ?', id, uid()))),
    };
  }, [refresh]);

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function useCigarettes() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useCigarettes must be used inside <CigaretteProvider>');
  return ctx;
}
