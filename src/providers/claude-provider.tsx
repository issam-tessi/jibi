import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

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
} from '@/lib/claude-sync';
import { useAuth } from '@/providers/auth-provider';
import { useCigarettes } from '@/providers/cigarette-provider';

/** How often an open app looks for new edits. */
const POLL_MS = 20_000;
/** Wait for a burst of changes to settle before sending the log. */
const SETTLE_MS = 800;

type ClaudeState = {
  connection: Connection | null;
  /** Edits Claude made, newest first. */
  applied: AppliedEdit[];
  lastSync: Date | null;
  error: string | null;
  connect: (address: string) => Promise<string | null>;
  /** Forgets the connection. False when the relay couldn't be reached to erase its copy. */
  disconnect: () => Promise<boolean>;
};

const Context = createContext<ClaudeState | null>(null);

export function ClaudeProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const { stock, packLeft, smokes, loading, refresh } = useCigarettes();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [applied, setApplied] = useState<AppliedEdit[]>([]);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The sync loop reads the latest values without restarting on each change.
  const latest = useRef({ stock, packLeft });
  const current = useRef<Connection | null>(null);
  const busy = useRef(false);
  const again = useRef(false);
  useEffect(() => {
    latest.current = { stock, packLeft };
  }, [stock, packLeft]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([readConnection(userId), readApplied(userId)]).then(([c, a]) => {
      if (cancelled) return;
      current.current = c;
      setConnection(c);
      setApplied(a);
    });
    return () => {
      cancelled = true;
      current.current = null;
    };
  }, [userId]);

  const sync = useCallback(async () => {
    const c = current.current;
    if (!c) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    again.current = false;
    try {
      const { stock: s, packLeft: p } = latest.current;
      const packs = p.map(({ pack, left }) => ({ id: pack.id, brand: pack.brand, left, bought_on: pack.bought_on }));
      const handled = await syncOnce(userId, c, s, packs, () => current.current === c);
      if (current.current !== c) return;
      setError(null);
      setLastSync(new Date());
      if (handled) {
        setApplied(await readApplied(userId));
        // Reloading changes `smokes`, which syncs again below: that reports the result and takes the next edit.
        await refresh();
      }
    } catch (e) {
      if (current.current === c) setError(e instanceof Error && e.message.startsWith('The relay') ? e.message : 'Couldn’t reach the relay.');
    } finally {
      busy.current = false;
      if (again.current) setTimeout(sync, SETTLE_MS);
    }
  }, [userId, refresh]);

  // On connecting, and whenever the log changes.
  useEffect(() => {
    if (!connection || loading) return;
    const timer = setTimeout(sync, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [connection, loading, smokes, stock, packLeft, sync]);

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
        setError(null);
        setConnection(c);
        return null;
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
