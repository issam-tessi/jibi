import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables } from '@/lib/database.types';
import { addDays, today } from '@/lib/dates';
import { all, attempt, uid, write } from '@/lib/db/client';

export type GymVisit = Tables<'gym_visits'>;

/** How far back visits are loaded (covers the 12-week heatmap and streaks). */
export const GYM_WINDOW_DAYS = 365;

type GymState = { visits: GymVisit[]; loading: boolean; error: string | null };

type GymActions = {
  refresh: () => Promise<void>;
  checkIn: (visit: { at: Date; workout: string | null; note: string }) => Promise<string | null>;
  deleteVisit: (id: string) => Promise<string | null>;
};

const Context = createContext<(GymState & GymActions) | null>(null);

export function GymProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<GymState>({ visits: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    try {
      const since = new Date(`${addDays(today(), -GYM_WINDOW_DAYS)}T00:00:00`).toISOString();
      const visits = await all<GymVisit>(
        'select * from gym_visits where user_id = ? and visited_at >= ? order by visited_at desc limit 1000',
        uid(),
        since
      );
      setState({ visits, loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const actions = useMemo<GymActions>(() => {
    const run = async (task: () => Promise<unknown>) => {
      const error = await attempt(task);
      if (!error) await refresh();
      return error;
    };
    return {
      refresh,
      checkIn: ({ at, workout, note }) =>
        run(() =>
          write((db) =>
            db.runAsync(
              'insert into gym_visits (user_id, visited_at, workout, note) values (?, ?, ?, ?)',
              uid(),
              at.toISOString(),
              workout,
              note.trim() || null
            )
          )
        ),
      deleteVisit: (id) => run(() => write((db) => db.runAsync('delete from gym_visits where id = ? and user_id = ?', id, uid()))),
    };
  }, [refresh]);

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function useGym() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useGym must be used inside <GymProvider>');
  return ctx;
}
