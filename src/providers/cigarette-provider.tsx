import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables } from '@/lib/database.types';
import { addDays, toISODate, today } from '@/lib/dates';
import { db } from '@/lib/db';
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
  /**
   * Sets how many you smoked on a past day ("yesterday I smoked 10"): adds the missing ones, spread over the
   * day, or removes the latest ones if there were fewer.
   */
  setDayCount: (day: string, count: number, brand: string) => Promise<string | null>;
};

/** When smokes logged after the fact are placed: spread evenly from 09:00 to 23:30 (or until now, today). */
function spread(day: string, n: number): string[] {
  const [y, m, d] = day.split('-').map(Number);
  const start = new Date(y, m - 1, d, 9, 0).getTime();
  const end = Math.min(new Date(y, m - 1, d, 23, 30).getTime(), Date.now() - 60_000);
  const from = Math.min(start, end - 60_000 * n);
  const step = (end - from) / n;
  return Array.from({ length: n }, (_, i) => new Date(from + step * (i + 0.5)).toISOString());
}

const Context = createContext<(CigaretteState & CigaretteActions) | null>(null);

export function CigaretteProvider({ children }: PropsWithChildren) {
  const { activity } = useFinance();
  const [state, setState] = useState<CigaretteState>({ stock: {}, packs: [], smokes: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    const since = new Date(`${addDays(today(), -SMOKE_WINDOW_DAYS)}T00:00:00`).toISOString();
    const [stock, packs, smokes] = await Promise.all([
      db.from('cig_stock').select('*'),
      db.from('cig_packs').select('*').order('bought_on', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
      db.from('cig_smokes').select('*').gte('smoked_at', since).order('smoked_at', { ascending: false }).limit(1000),
    ]);
    setState({
      stock: Object.fromEntries((stock.data ?? []).map((s) => [s.brand, s.left_count])),
      packs: packs.data ?? [],
      smokes: smokes.data ?? [],
      loading: false,
      error: (stock.error ?? packs.error ?? smokes.error)?.message ?? null,
    });
  }, []);

  // Payments (and the packs they bought) change elsewhere, so follow the finance activity feed.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh, activity]);

  const actions = useMemo<CigaretteActions>(() => {
    const run = async (op: PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await op;
      if (!error) await refresh();
      return error?.message ?? null;
    };
    return {
      refresh,
      smoke: (brand, note) => run(db.from('cig_smokes').insert({ brand, note: note.trim() || null })),
      deleteSmoke: (id) => run(db.from('cig_smokes').delete().eq('id', id)),
      setDayCount: async (day, count, brand) => {
        const onDay = state.smokes.filter((x) => toISODate(new Date(x.smoked_at)) === day);
        const diff = count - onDay.length;
        if (diff > 0)
          return run(db.from('cig_smokes').insert(spread(day, diff).map((smoked_at) => ({ brand, smoked_at, note: 'Logged later' }))));
        if (diff < 0) {
          // Remove the ones logged later first, then the latest.
          const drop = [...onDay]
            .sort((a, b) => (a.note === 'Logged later' ? 0 : 1) - (b.note === 'Logged later' ? 0 : 1) || b.smoked_at.localeCompare(a.smoked_at))
            .slice(0, -diff);
          for (const x of drop) {
            const { error } = await db.from('cig_smokes').delete().eq('id', x.id);
            if (error) return error.message;
          }
          await refresh();
        }
        return null;
      },
    };
  }, [refresh, state.smokes]);

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function useCigarettes() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useCigarettes must be used inside <CigaretteProvider>');
  return ctx;
}
