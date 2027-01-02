import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import type { Area } from '@/lib/claude/areas';
import {
  checkRelay,
  createConnection,
  eraseRemote,
  forgetConnection,
  normalizeRelayUrl,
  readApplied,
  readConnection,
  saveConnection,
  syncOnce,
  type AppliedEdit,
  type Connection,
  type Sent,
} from '@/lib/claude/sync';
import { today } from '@/lib/dates';
import { useAuth } from '@/providers/auth-provider';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance } from '@/providers/finance-provider';
import { useFood } from '@/providers/food-provider';
import { useGym } from '@/providers/gym-provider';
import { usePeople } from '@/providers/people-provider';
import { usePlan } from '@/providers/plan-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { useSession } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

/** How often an open app looks for new edits. */
const POLL_MS = 20_000;
/** Wait for a burst of changes to settle before sending them. */
const SETTLE_MS = 800;

type ClaudeState = {
  connection: Connection | null;
  /** Edits Claude made, newest first. */
  applied: AppliedEdit[];
  lastSync: Date | null;
  error: string | null;
  connect: (address: string) => Promise<string | null>;
  /** Shares an area with Claude, or stops sharing it (the relay then erases its copy). */
  setArea: (area: Area, on: boolean) => Promise<void>;
  /** Forgets the connection. False when the relay couldn't be reached to erase its copy. */
  disconnect: () => Promise<boolean>;
};

const Context = createContext<ClaudeState | null>(null);

export function ClaudeProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const finance = useFinance();
  const plan = usePlan();
  const cigarettes = useCigarettes();
  const people = usePeople();
  const gym = useGym();
  const workouts = useWorkouts();
  const routines = useSession();
  const prayers = usePrayers();
  const food = useFood();

  const [connection, setConnection] = useState<Connection | null>(null);
  const [applied, setApplied] = useState<AppliedEdit[]>([]);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The sync loop reads the latest values without restarting on each change.
  const current = useRef<Connection | null>(null);
  const sent = useRef<Sent>(new Map());
  const changed = useRef(true);
  const sentDay = useRef('');
  const busy = useRef(false);
  const again = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([readConnection(userId), readApplied(userId)]).then(([c, a]) => {
      if (cancelled) return;
      current.current = c;
      sent.current = new Map();
      setConnection(c);
      setApplied(a);
    });
    return () => {
      cancelled = true;
      current.current = null;
    };
  }, [userId]);

  const refreshers = [finance.refresh, cigarettes.refresh, people.refresh, gym.refresh, workouts.refresh, routines.refresh, prayers.refresh, food.refresh];
  const reload = useRef(refreshers);
  useEffect(() => {
    reload.current = refreshers;
  });

  const sync = useCallback(async () => {
    const c = current.current;
    if (!c) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    again.current = false;
    // The plan depends on the date, so a new day counts as a change.
    const day = today();
    const dirty = changed.current || sentDay.current !== day;
    changed.current = false;
    try {
      const handled = await syncOnce(userId, c, sent.current, dirty, () => current.current === c);
      sentDay.current = day;
      if (handled) {
        setApplied(await readApplied(userId));
        await Promise.all(reload.current.map((refresh) => refresh()));
        // Straight back, to report the results with the updated data.
        changed.current = true;
        again.current = true;
      }
      if (current.current !== c) return;
      setError(null);
      setLastSync(new Date());
    } catch (e) {
      if (dirty) changed.current = true;
      if (current.current === c) setError(e instanceof Error && e.message.startsWith('The relay') ? e.message : 'Couldn’t reach the relay.');
    } finally {
      busy.current = false;
      if (again.current) setTimeout(sync, SETTLE_MS);
    }
  }, [userId]);

  // On connecting, and whenever anything shared may have changed.
  const loading = finance.loading || cigarettes.loading || people.loading || gym.loading || workouts.loading || prayers.loading || food.loading;
  useEffect(() => {
    changed.current = true;
    if (!connection || loading) return;
    const timer = setTimeout(sync, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [
    connection,
    loading,
    sync,
    finance.activity,
    plan.bills,
    cigarettes.smokes,
    people.items,
    people.people,
    gym.visits,
    workouts.workouts,
    routines.routines,
    routines.active,
    prayers.logs,
    food.meals,
    food.profile,
  ]);

  // While the app is in front, and as soon as it comes back.
  useEffect(() => {
    if (!connection || loading) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') sync();
    }, POLL_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') sync();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [connection, loading, sync]);

  const value = useMemo<ClaudeState>(
    () => ({
      connection,
      applied,
      lastSync,
      error,
      connect: async (address) => {
        const url = normalizeRelayUrl(address);
        if (!url) return 'That doesn’t look like a web address.';
        const c = await createConnection(url);
        try {
          // An empty first visit proves the address is a relay before anything is saved or sent.
          await checkRelay(c);
        } catch {
          return 'No relay answered at that address. Check it and try again.';
        }
        await saveConnection(userId, c);
        current.current = c;
        sent.current = new Map();
        setError(null);
        setConnection(c);
        return null;
      },
      setArea: async (area, on) => {
        const c = current.current;
        if (!c) return;
        const next = { ...c, areas: on ? [...c.areas.filter((a) => a !== area), area] : c.areas.filter((a) => a !== area) };
        current.current = next;
        // Sharing People changes what Money says about them, so everything is looked at again.
        sent.current.delete(area);
        setConnection(next);
        await saveConnection(userId, next);
      },
      disconnect: async () => {
        const c = current.current;
        current.current = null;
        setConnection(null);
        setApplied([]);
        setLastSync(null);
        setError(null);
        await forgetConnection(userId);
        return c ? eraseRemote(c).then(() => true, () => false) : true;
      },
    }),
    [connection, applied, lastSync, error, userId]
  );

  return <Context value={value}>{children}</Context>;
}

export function useClaude() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useClaude must be used inside <ClaudeProvider>');
  return ctx;
}
