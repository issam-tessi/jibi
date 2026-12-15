import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables } from '@/lib/database.types';
import { addDays, toISODate, today } from '@/lib/dates';
import { db } from '@/lib/db';
import { useFinance } from '@/providers/finance-provider';

export type CigPack = Tables<'cig_packs'>;
export type CigSmoke = Tables<'cig_smokes'>;

/** How many days of individual smokes are loaded for stats. */
export const SMOKE_WINDOW_DAYS = 30;

/**
 * Where smoked cigarettes came from: a given pack, the stash without saying which pack (they come out of the
 * oldest pack of that brand), or not from the stash at all (bummed, bought single).
 */
export type SmokeSource = { kind: 'pack'; packId: string; brand: string } | { kind: 'loose'; brand: string } | { kind: 'other'; brand: string };
export const sourceOf = (s: CigSmoke): SmokeSource =>
  !s.from_stash ? { kind: 'other', brand: s.brand } : s.pack_id ? { kind: 'pack', packId: s.pack_id, brand: s.brand } : { kind: 'loose', brand: s.brand };
export const sourceKey = (src: SmokeSource) => (src.kind === 'pack' ? `p:${src.packId}` : `${src.kind === 'loose' ? 'b' : 'x'}:${src.brand}`);

/** A pack (one purchase, maybe several packs) and what's still in it. */
export type PackLeft = { pack: CigPack; used: number; left: number };

/** Each pack's cigarettes left: smokes tied to a pack come out of it, the others out of the oldest pack first. */
function packsLeft(packs: CigPack[], packUse: Map<string, number>, looseUse: Map<string, number>): PackLeft[] {
  const oldestFirst = [...packs].sort((a, b) => a.bought_on.localeCompare(b.bought_on) || a.created_at.localeCompare(b.created_at));
  const loose = new Map(looseUse);
  return oldestFirst.map((pack) => {
    let used = Math.min(pack.cigarettes, packUse.get(pack.id) ?? 0);
    const fromLoose = Math.min(pack.cigarettes - used, loose.get(pack.brand) ?? 0);
    loose.set(pack.brand, (loose.get(pack.brand) ?? 0) - fromLoose);
    used += fromLoose;
    return { pack, used, left: pack.cigarettes - used };
  });
}

type CigaretteState = {
  /** Cigarettes left, per brand id. */
  stock: Record<string, number>;
  packs: CigPack[];
  /** Every pack with what's left in it, oldest first. */
  packLeft: PackLeft[];
  /** Smokes in the last SMOKE_WINDOW_DAYS, newest first (cigarettes given away aren't smokes). */
  smokes: CigSmoke[];
  loading: boolean;
  error: string | null;
};

type CigaretteActions = {
  refresh: () => Promise<void>;
  smoke: (brand: string, note: string) => Promise<string | null>;
  /** One tap, one cigarette (the quick menu): returns the new smoke's id so it can be undone. */
  smokeNow: (brand: string) => Promise<{ id: string | null; error: string | null }>;
  deleteSmoke: (id: string) => Promise<string | null>;
  /**
   * Sets how many you smoked on a day from one source ("yesterday, 19 from that Marlboro pack"): adds the
   * missing ones spread over the day, or removes extras (the ones logged later first).
   */
  setDayCount: (day: string, source: SmokeSource, count: number) => Promise<string | null>;
  /** Adds packs you already have to the stash, without a payment. */
  addPacks: (brand: string, packs: number, perPack: number, day: string) => Promise<string | null>;
  /** "I have N left in this pack": the missing ones are logged as smoked from it on `day`. */
  countLeft: (packId: string, left: number, day: string) => Promise<string | null>;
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
  const [state, setState] = useState<CigaretteState>({ stock: {}, packs: [], packLeft: [], smokes: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    const since = new Date(`${addDays(today(), -SMOKE_WINDOW_DAYS)}T00:00:00`).toISOString();
    const [stock, packs, smokes, packUse, looseUse] = await Promise.all([
      db.from('cig_stock').select('*'),
      db.from('cig_packs').select('*').order('bought_on', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
      db.from('cig_smokes').select('*').is('given_item', null).gte('smoked_at', since).order('smoked_at', { ascending: false }).limit(1000),
      db.from('cig_pack_use').select('*'),
      db.from('cig_loose_use').select('*'),
    ]);
    setState({
      stock: Object.fromEntries((stock.data ?? []).map((s) => [s.brand, s.left_count])),
      packs: packs.data ?? [],
      packLeft: packsLeft(
        packs.data ?? [],
        new Map((packUse.data ?? []).map((u) => [u.pack_id, u.smoked])),
        new Map((looseUse.data ?? []).map((u) => [u.brand, u.smoked]))
      ),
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
      smokeNow: async (brand) => {
        const { data, error } = await db.from('cig_smokes').insert({ brand }).select('id').single();
        if (!error) await refresh();
        return { id: data?.id ?? null, error: error?.message ?? null };
      },
      deleteSmoke: (id) => run(db.from('cig_smokes').delete().eq('id', id)),
      setDayCount: async (day, source, count) => {
        const key = sourceKey(source);
        const onDay = state.smokes.filter((x) => toISODate(new Date(x.smoked_at)) === day && sourceKey(sourceOf(x)) === key);
        const diff = count - onDay.length;
        if (diff > 0)
          return run(
            db.from('cig_smokes').insert(
              spread(day, diff).map((smoked_at) => ({
                brand: source.brand,
                smoked_at,
                note: 'Logged later',
                pack_id: source.kind === 'pack' ? source.packId : null,
                from_stash: source.kind !== 'other',
              }))
            )
          );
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
      addPacks: (brand, packs, perPack, day) =>
        run(db.from('cig_packs').insert({ brand, packs, cigarettes: packs * perPack, bought_on: day, transaction_id: null })),
      countLeft: async (packId, left, day) => {
        const p = state.packLeft.find((x) => x.pack.id === packId);
        if (!p) return 'That pack no longer exists.';
        const missing = p.left - left;
        if (missing <= 0) return missing === 0 ? null : 'That’s more than the pack had — log another pack instead.';
        return run(
          db.from('cig_smokes').insert(
            spread(day, missing).map((smoked_at) => ({ brand: p.pack.brand, smoked_at, note: 'Logged later', pack_id: packId, from_stash: true }))
          )
        );
      },
    };
  }, [refresh, state.smokes, state.packLeft]);

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function useCigarettes() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useCigarettes must be used inside <CigaretteProvider>');
  return ctx;
}
