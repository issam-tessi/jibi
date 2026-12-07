import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { RoutineExercise, Tables } from '@/lib/database.types';
import { db } from '@/lib/db';
import { useGym } from '@/providers/gym-provider';
import { useWorkouts } from '@/providers/workout-provider';

export type Routine = Tables<'routines'>;
export type RoutineDraft = { name: string; emoji: string; exercises: RoutineExercise[] };

export type LiveSet = { weight: number | null; reps: number; at: string };
export type LiveExercise = { name: string; target: { sets: number; reps: number } | null; sets: LiveSet[] };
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

type SessionState = {
  routines: Routine[];
  active: ActiveSession | null;
  /** The saved session has been read from storage. */
  ready: boolean;
};

type SessionActions = {
  refresh: () => Promise<void>;
  saveRoutine: (draft: RoutineDraft, id?: string) => Promise<string | null>;
  deleteRoutine: (id: string) => Promise<string | null>;
  /** Starts the clock now (and checks you in at the gym). */
  start: (routine: Routine | null) => Promise<string | null>;
  /** Changes the session in progress. */
  update: (fn: (s: ActiveSession) => ActiveSession) => void;
  logSet: (exerciseIndex: number, set: { weight: number | null; reps: number }) => void;
  removeSet: (exerciseIndex: number, setIndex: number) => void;
  addExercise: (name: string) => void;
  /** Saves the session as a workout (start → now) and clears it. */
  finish: () => Promise<string | null>;
  /** Drops the session and its check-in. */
  discard: () => Promise<void>;
};

const Context = createContext<(SessionState & SessionActions) | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const gym = useGym();
  const { saveWorkout } = useWorkouts();
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [ready, setReady] = useState(false);

  const refreshRoutines = useCallback(async () => {
    const { data } = await db.from('routines').select('*').order('position').order('created_at');
    setRoutines((data ?? []).map((r) => ({ ...r, exercises: Array.isArray(r.exercises) ? r.exercises : [] })));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshRoutines();
    AsyncStorage.getItem(ACTIVE_KEY)
      .then((raw) => raw && setActive(JSON.parse(raw)))
      .catch(() => {})
      .finally(() => setReady(true));
  }, [refreshRoutines]);

  useEffect(() => {
    if (!ready) return;
    if (active) AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(active)).catch(() => {});
    else AsyncStorage.removeItem(ACTIVE_KEY).catch(() => {});
  }, [active, ready]);

  const update = useCallback((fn: (s: ActiveSession) => ActiveSession) => {
    setActive((s) => (s ? fn(JSON.parse(JSON.stringify(s)) as ActiveSession) : s));
  }, []);

  const actions = useMemo<SessionActions>(
    () => ({
      refresh: refreshRoutines,
      saveRoutine: async (draft, id) => {
        const row = { name: draft.name.trim(), emoji: draft.emoji, exercises: JSON.stringify(draft.exercises) };
        const { error } = id
          ? await db.from('routines').update(row).eq('id', id)
          : await db.from('routines').insert({ ...row, position: routines.length });
        if (!error) await refreshRoutines();
        return error?.message ?? null;
      },
      deleteRoutine: async (id) => {
        const { error } = await db.from('routines').delete().eq('id', id);
        if (!error) await refreshRoutines();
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
          exercises: (routine?.exercises ?? []).map((e) => ({ name: e.name, target: { sets: e.sets, reps: e.reps }, sets: [] })),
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
      finish: async () => {
        if (!active) return null;
        const exercises = active.exercises.filter((e) => e.sets.length).map((e) => ({ name: e.name, sets: e.sets }));
        const err = await saveWorkout({ at: new Date(active.startedAt), endedAt: new Date(), name: active.name, note: active.note, exercises });
        if (!err) setActive(null);
        return err;
      },
      discard: async () => {
        if (active?.visitId) await gym.deleteVisit(active.visitId);
        setActive(null);
      },
    }),
    [active, gym, refreshRoutines, routines.length, saveWorkout, update]
  );

  return <Context value={{ routines, active, ready, ...actions }}>{children}</Context>;
}

export function useSession() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
