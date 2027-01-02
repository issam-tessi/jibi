import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { ExerciseKind, PlanSet, RoutineExercise, Tables, WorkoutOrigin } from '@/lib/database.types';
import { db } from '@/lib/db';
import { cleanSet, defaultPlan, emptySet, kindOf as baseKindOf, planOf } from '@/lib/exercises';
import { exerciseHistory } from '@/lib/workouts';
import { useGym } from '@/providers/gym-provider';
import { useWorkouts } from '@/providers/workout-provider';

export type Routine = Tables<'routines'>;
export type RoutineDraft = { name: string; emoji: string; exercises: RoutineExercise[] };

export type LiveSet = PlanSet & { at: string };
/**
 * An exercise in a session: the sets planned (from the routine, changeable on the spot) and the sets done.
 * Set i of `sets` is the one planned as `plan[i]`; there are always at least as many planned as done.
 */
export type LiveExercise = { name: string; plan: PlanSet[]; sets: LiveSet[]; note?: string; optional?: boolean; skipped?: boolean };
/** A session in progress. Lives on the device (survives closing the app) until it's finished or discarded. */
export type ActiveSession = {
  startedAt: string;
  routineId: string | null;
  name: string | null;
  emoji: string;
  /** The gym check-in made when the session started (removed again if it's discarded). */
  visitId: string | null;
  exercises: LiveExercise[];
  /** Index of the exercise on screen. */
  current: number;
  note: string;
};

const ACTIVE_KEY = 'jibi.session.active';

/**
 * Done as the routine (every exercise that isn't optional, nothing extra, any order), changed from it, or custom.
 * Weights and reps changing from week to week doesn't count as a change.
 */
export function originOf(routine: Routine | undefined, doneNames: string[]): WorkoutOrigin {
  if (!routine) return 'custom';
  const done = new Set(doneNames.map((n) => n.toLowerCase()));
  const all = new Set(routine.exercises.map((e) => e.name.toLowerCase()));
  const required = routine.exercises.filter((e) => !e.optional).map((e) => e.name.toLowerCase());
  return required.every((n) => done.has(n)) && [...done].every((n) => all.has(n)) ? 'routine' : 'modified';
}

type SessionState = {
  routines: Routine[];
  active: ActiveSession | null;
  /** The saved session has been read from storage. */
  ready: boolean;
  /** Exercises you added yourself, with how they're logged. */
  customKinds: Map<string, ExerciseKind>;
};

type SessionActions = {
  refresh: () => Promise<void>;
  /** How an exercise is logged (built-in, your own, or weights by default). */
  kindOf: (name: string) => ExerciseKind;
  /** Remembers how one of your own exercises is logged. */
  setCustomKind: (name: string, kind: ExerciseKind) => Promise<void>;
  saveRoutine: (draft: RoutineDraft, id?: string) => Promise<string | null>;
  deleteRoutine: (id: string) => Promise<string | null>;
  /** Starts the clock now (and checks you in at the gym). */
  start: (routine: Routine | null) => Promise<string | null>;
  /** Changes the session in progress. */
  update: (fn: (s: ActiveSession) => ActiveSession) => void;
  /** Logs the next set of an exercise. */
  logSet: (exerciseIndex: number, set: PlanSet) => void;
  /** Fixes a set already done. */
  editSet: (exerciseIndex: number, setIndex: number, set: PlanSet) => void;
  /** Removes a done set (and its place in the plan). */
  removeSet: (exerciseIndex: number, setIndex: number) => void;
  /** Changes the sets still to do: add, edit or drop planned sets. */
  setPlan: (exerciseIndex: number, plan: PlanSet[]) => void;
  addExercise: (name: string) => void;
  /** Skips an exercise today (it stays in the routine). */
  skipExercise: (exerciseIndex: number) => void;
  /**
   * Saves the session as a workout (start → now) and clears it. With `updateRoutine`, today's sets become the
   * routine's plan (skipped exercises keep theirs, removed ones leave it, added ones join it).
   */
  finish: (opts?: { updateRoutine?: boolean }) => Promise<string | null>;
  /** Drops the session and its check-in. */
  discard: () => Promise<void>;
};

const Context = createContext<(SessionState & SessionActions) | null>(null);

type OldExercise = { name: string; target?: RoutineExercise | null; plan?: PlanSet[]; sets: (Partial<PlanSet> & { at: string })[] };

/** Sessions saved by older versions had a target ("3 × 10") instead of planned sets. */
function upgrade(saved: ActiveSession): ActiveSession {
  return {
    ...saved,
    exercises: (saved.exercises as unknown as OldExercise[]).map((e) => {
      const sets = e.sets.map((x) => ({ ...emptySet(), ...x }));
      let plan = e.plan ?? (e.target ? planOf({ ...e.target, name: e.name }, baseKindOf(e.name)) : sets.map(({ at: _, ...x }) => x));
      if (plan.length < sets.length) plan = [...plan, ...sets.slice(plan.length).map(({ at: _, ...x }) => x)];
      return { ...(e as unknown as LiveExercise), plan, sets };
    }),
  };
}

/** The session in progress as saved on the device, or null. One already saved as a workout (Claude can finish it) is over. */
export async function readActiveSession(): Promise<ActiveSession | null> {
  const saved = await readStoredSession();
  return saved && (await isSaved(saved)) ? null : saved;
}
/** As stored, even when it's already saved; for use inside a transaction, where `db` can't be. */
export async function readStoredSession() {
  const raw = await AsyncStorage.getItem(ACTIVE_KEY);
  return raw ? upgrade(JSON.parse(raw)) : null;
}
async function isSaved(s: ActiveSession) {
  const { data } = await db.from('workouts').select('id').eq('performed_at', s.startedAt);
  return !!data?.length;
}

const stripAt = ({ at: _, ...s }: LiveSet): PlanSet => s;

export function SessionProvider({ children }: PropsWithChildren) {
  const gym = useGym();
  const { workouts, saveWorkout } = useWorkouts();
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [customKinds, setCustomKinds] = useState<Map<string, ExerciseKind>>(new Map());
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const [r, c] = await Promise.all([
      db.from('routines').select('*').order('position').order('created_at'),
      db.from('custom_exercises').select('*'),
    ]);
    setRoutines((r.data ?? []).map((x) => ({ ...x, exercises: Array.isArray(x.exercises) ? x.exercises : [] })));
    setCustomKinds(new Map((c.data ?? []).map((x) => [x.name.toLowerCase(), x.kind])));
    // Finished from outside (by Claude): the clock stops here too.
    const stored = await readStoredSession().catch(() => null);
    if (stored && (await isSaved(stored))) setActive((s) => (s?.startedAt === stored.startedAt ? null : s));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    readActiveSession()
      .then((saved) => saved && setActive(saved))
      .catch(() => {})
      .finally(() => setReady(true));
  }, [refresh]);

  useEffect(() => {
    if (!ready) return;
    if (active) AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(active)).catch(() => {});
    else AsyncStorage.removeItem(ACTIVE_KEY).catch(() => {});
  }, [active, ready]);

  const update = useCallback((fn: (s: ActiveSession) => ActiveSession) => {
    setActive((s) => (s ? fn(JSON.parse(JSON.stringify(s)) as ActiveSession) : s));
  }, []);

  const kindOf = useCallback((name: string) => baseKindOf(name, customKinds), [customKinds]);

  /** Fills planned sets that have no weight with what you lifted last time on the same set. */
  const withHistory = useCallback(
    (plan: PlanSet[], name: string) => {
      const last = exerciseHistory(workouts, name).last;
      if (!last.length) return plan;
      return plan.map((p, i) => {
        const prev = last[i] ?? last.at(-1)!;
        const kind = baseKindOf(name, customKinds);
        if (kind === 'cardio' || kind === 'timed' || p.weight != null) return p;
        return { ...p, weight: prev.weight ?? null, reps: p.reps ?? prev.reps };
      });
    },
    [customKinds, workouts]
  );

  const actions = useMemo<SessionActions>(() => {
    const saveRoutine = async (draft: RoutineDraft, id?: string) => {
      const row = { name: draft.name.trim(), emoji: draft.emoji, exercises: JSON.stringify(draft.exercises) };
      const { error } = id
        ? await db.from('routines').update(row).eq('id', id)
        : await db.from('routines').insert({ ...row, position: routines.length });
      if (!error) await refresh();
      return error?.message ?? null;
    };
    return {
      refresh,
      kindOf,
      setCustomKind: async (name, kind) => {
        await db.from('custom_exercises').upsert({ name: name.trim(), kind }, { onConflict: 'name' });
        await refresh();
      },
      saveRoutine,
      deleteRoutine: async (id) => {
        const { error } = await db.from('routines').delete().eq('id', id);
        if (!error) await refresh();
        return error?.message ?? null;
      },
      start: async (routine) => {
        const startedAt = new Date().toISOString();
        const { data, error } = await db
          .from('gym_visits')
          .insert({ visited_at: startedAt, workout: routine?.name ?? null, note: null })
          .select('id')
          .single();
        if (error) return error.message;
        await gym.refresh();
        setActive({
          startedAt,
          routineId: routine?.id ?? null,
          name: routine?.name ?? null,
          emoji: routine?.emoji ?? '🏋️',
          visitId: data?.id ?? null,
          exercises: (routine?.exercises ?? []).map((e) => ({
            name: e.name,
            plan: withHistory(planOf(e, kindOf(e.name)), e.name),
            sets: [],
            note: e.note,
            optional: e.optional,
          })),
          current: 0,
          note: '',
        });
        return null;
      },
      update,
      logSet: (i, set) =>
        update((s) => {
          const e = s.exercises[i];
          if (!e) return s;
          e.sets.push({ ...set, at: new Date().toISOString() });
          if (e.plan.length < e.sets.length) e.plan.push({ ...set });
          e.skipped = false;
          return s;
        }),
      editSet: (i, si, set) =>
        update((s) => {
          const x = s.exercises[i]?.sets[si];
          if (x) s.exercises[i].sets[si] = { ...set, at: x.at };
          return s;
        }),
      removeSet: (i, si) =>
        update((s) => {
          s.exercises[i]?.sets.splice(si, 1);
          s.exercises[i]?.plan.splice(si, 1);
          return s;
        }),
      setPlan: (i, plan) =>
        update((s) => {
          const e = s.exercises[i];
          if (e) e.plan = [...e.plan.slice(0, e.sets.length), ...plan.slice(e.sets.length)];
          return s;
        }),
      addExercise: (name) =>
        update((s) => {
          const n = name.trim();
          if (!n) return s;
          const at = s.exercises.findIndex((e) => e.name.toLowerCase() === n.toLowerCase());
          if (at >= 0) return { ...s, current: at };
          const last = exerciseHistory(workouts, n).last;
          s.exercises.push({ name: n, plan: defaultPlan(kindOf(n), n, last), sets: [] });
          return { ...s, current: s.exercises.length - 1 };
        }),
      skipExercise: (i) =>
        update((s) => {
          const e = s.exercises[i];
          if (!e) return s;
          e.skipped = true;
          const next = s.exercises.findIndex((x, j) => j > i && !x.skipped && x.sets.length < x.plan.length);
          return { ...s, current: next >= 0 ? next : i };
        }),
      finish: async (opts) => {
        if (!active) return null;
        const done = active.exercises.filter((e) => e.sets.length);
        const routine = routines.find((r) => r.id === active.routineId);
        const origin = originOf(routine, done.map((e) => e.name));
        const err = await saveWorkout({
          at: new Date(active.startedAt),
          endedAt: new Date(),
          name: active.name,
          note: active.note,
          routineId: routine?.id ?? null,
          origin,
          exercises: done.map((e) => ({ name: e.name, sets: e.sets.map((x) => cleanSet(x, kindOf(e.name))) })),
        });
        if (err) return err;
        if (opts?.updateRoutine && routine) {
          await saveRoutine(
            {
              name: routine.name,
              emoji: routine.emoji,
              exercises: active.exercises.map((e) => {
                const old = routine.exercises.find((x) => x.name.toLowerCase() === e.name.toLowerCase());
                const plan = e.sets.length ? e.sets.map((x) => stripAt(cleanSet(x, kindOf(e.name)))) : old ? planOf(old, kindOf(e.name)) : e.plan;
                return { name: e.name, plan: plan.map((p) => ({ ...p, distance: null })), note: e.note ?? old?.note, optional: e.optional ?? old?.optional };
              }),
            },
            routine.id
          );
        }
        setActive(null);
        return null;
      },
      discard: async () => {
        if (active?.visitId) await gym.deleteVisit(active.visitId);
        setActive(null);
      },
    };
  }, [active, gym, kindOf, refresh, routines, saveWorkout, update, withHistory, workouts]);

  return <Context value={{ routines, active, ready, customKinds, ...actions }}>{children}</Context>;
}

export function useSession() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
