import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { PrayerName, PrayerStatus, Tables } from '@/lib/database.types';
import { addDays, today } from '@/lib/dates';
import { all, attempt, uid, write } from '@/lib/db/client';

export type PrayerLog = Tables<'prayer_logs'>;

/** Days of history loaded for the grid and streaks. */
export const PRAYER_WINDOW_DAYS = 120;

type PrayerState = { logs: PrayerLog[]; loading: boolean; error: string | null };

type PrayerActions = {
  refresh: () => Promise<void>;
  /** Sets a prayer's status for a day; `null` clears it. */
  mark: (day: string, prayer: PrayerName, status: PrayerStatus | null) => Promise<string | null>;
};

const Context = createContext<(PrayerState & PrayerActions) | null>(null);

export function PrayerProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<PrayerState>({ logs: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    try {
      const logs = await all<PrayerLog>(
        'select * from prayer_logs where user_id = ? and day >= ? order by day desc limit 1000',
        uid(),
        addDays(today(), -PRAYER_WINDOW_DAYS)
      );
      setState({ logs, loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const actions = useMemo<PrayerActions>(
    () => ({
      refresh,
      mark: async (day, prayer, status) => {
        // Optimistic: taps should feel instant.
        setState((s) => ({
          ...s,
          logs: [
            ...s.logs.filter((l) => !(l.day === day && l.prayer === prayer)),
            ...(status ? [{ id: `tmp-${day}-${prayer}`, user_id: '', day, prayer, status, logged_at: new Date().toISOString() }] : []),
          ],
        }));
        const error = await attempt(() =>
          write((db) =>
            status
              ? db.runAsync(
                  `insert into prayer_logs (user_id, day, prayer, status) values (?, ?, ?, ?)
                   on conflict (user_id, day, prayer) do update set status = excluded.status, logged_at = excluded.logged_at`,
                  uid(),
                  day,
                  prayer,
                  status
                )
              : db.runAsync('delete from prayer_logs where user_id = ? and day = ? and prayer = ?', uid(), day, prayer)
          )
        );
        await refresh();
        return error;
      },
    }),
    [refresh]
  );

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function usePrayers() {
  const ctx = use(Context);
  if (!ctx) throw new Error('usePrayers must be used inside <PrayerProvider>');
  return ctx;
}
