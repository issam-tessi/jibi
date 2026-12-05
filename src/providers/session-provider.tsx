import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { ExerciseKind, RoutineExercise, Tables, WorkoutOrigin } from '@/lib/database.types';
import { db } from '@/lib/db';
import { emptySet, kindOf as baseKindOf, type SetData } from '@/lib/exercises';
import { useGym } from '@/providers/gym-provider';
import { useWorkouts } from '@/providers/workout-provider';

export type Routine = Tables<'routines'>;
export type RoutineDraft = { name: string; emoji: string; exercises: RoutineExercise[] };

export type LiveSet = SetData & { at: string };
export type Target = Omit<RoutineExercise, 'name'>;
export type LiveExercise = { name: string; target: Target | null; sets: LiveSet[] };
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

/** Done exactly as the routine (same exercises, any order), changed from it, or custom. */
export function originOf(routine: Routine | undefined, exerciseNames: string[]): WorkoutOrigin {
  if (!routine) return 'custom';
  const a = [...new Set(routine.exercises.map((e) => e.name.toLowerCase()))].sort();
  const b = [...new Set(exerciseNames.map((n) => n.toLowerCase()))].sort();
  return a.length === b.length && a.every((n, i) => n === b[i]) ? 'routine' : 'modified';
}

/** A target for an exercise that isn't in the routine, taken from what was done. */
export function targetFromSets(kind: ExerciseKind, sets: SetData[]): Target {
  const last = sets.at(-1);
  if (kind === 'cardio') return { sets: 1, reps: 1, minutes: Math.max(1, Math.round((last?.seconds ?? 1200) / 60)) };
  if (kind === 'timed') return { sets: Math.max(1, sets.length), reps: 1, seconds: last?.seconds ?? 45 };
  return { sets: Math.max(1, sets.length), reps: last?.reps ?? 10 };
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
  logSet: (exerciseIndex: number, set: SetData) => void;
  removeSet: (exerciseIndex: number, setIndex: number) => void;
  addExercise: (name: string) => void;
  /** Saves the session as a workout (start → now) and clears it; optionally rewrites its routine to match. */
  finish: (opts?: { updateRoutine?: boolean }) => Promise<string | null>;
  /** Drops the session and its check-in. */
  discard: () => Promise<void>;
};

const Context = createContext<(SessionState & SessionActions) | null>(null);

/** Sessions saved by an older version stored sets as { weight, reps, at } only. */
function upgrade(saved: ActiveSession): ActiveSession {
  return {
    ...saved,
    exercises: saved.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...emptySet(), ...s })) })),
  };
}

export function SessionProvider({ children }: PropsWithChildren) {
  const gym = useGym();
  const { saveWorkout } = useWorkouts();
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
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    AsyncStorage.getItem(ACTIVE_KEY)
      .then((raw) => raw && setActive(upgrade(JSON.parse(raw))))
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
          exercises: (routine?.exercises ?? []).map(({ name, ...target }) => ({ name, target, sets: [] })),
          current: 0,
          note: '',
        });
        return null;
      },
      update,
      logSet: (i, set) =>
        update((s) => {
          s.exercises[i]?.sets.push({ ...set, at: new Date().toISOString() });
          return s;
        }),
      removeSet: (i, si) =>
        update((s) => {
          s.exercises[i]?.sets.splice(si, 1);
          return s;
        }),
      addExercise: (name) =>
        update((s) => {
          const n = name.trim();
          if (!n) return s;
          const at = s.exercises.findIndex((e) => e.name.toLowerCase() === n.toLowerCase());
          if (at >= 0) return { ...s, current: at };
          s.exercises.push({ name: n, target: null, sets: [] });
          return { ...s, current: s.exercises.length - 1 };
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
          exercises: done.map((e) => ({ name: e.name, sets: e.sets })),
        });
        if (err) return err;
        if (opts?.updateRoutine && routine && origin === 'modified') {
          await saveRoutine(
            {
              name: routine.name,
              emoji: routine.emoji,
              exercises: done.map((e) => ({ name: e.name, ...(e.target ?? targetFromSets(kindOf(e.name), e.sets)) })),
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
  }, [active, gym, kindOf, refresh, routines, saveWorkout, update]);

  return <Context value={{ routines, active, ready, customKinds, ...actions }}>{children}</Context>;
}

export function useSession() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
