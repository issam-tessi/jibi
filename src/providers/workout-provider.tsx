import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables, WorkoutOrigin } from '@/lib/database.types';
import { addDays, today } from '@/lib/dates';
import { db } from '@/lib/db';
import type { SetData } from '@/lib/exercises';

export type Workout = Tables<'workouts'> & { sets: Tables<'workout_sets'>[] };
export type DraftSet = SetData & { at?: string };
export type DraftExercise = { name: string; sets: DraftSet[] };
export type WorkoutDraft = {
  /** When it started / ended. */
  at: Date;
  endedAt?: Date;
  name: string | null;
  note: string;
  routineId?: string | null;
  origin?: WorkoutOrigin;
  exercises: DraftExercise[];
};

type WorkoutState = { workouts: Workout[]; loading: boolean; error: string | null };

type WorkoutActions = {
  refresh: () => Promise<void>;
  saveWorkout: (w: WorkoutDraft) => Promise<string | null>;
  /** Replaces a saved workout's details and sets. */
  updateWorkout: (id: string, w: WorkoutDraft) => Promise<string | null>;
  deleteWorkout: (id: string) => Promise<string | null>;
};

const Context = createContext<(WorkoutState & WorkoutActions) | null>(null);

const setRows = (workoutId: string, exercises: DraftExercise[]) => {
  let position = 0;
  return exercises.flatMap((e) =>
    e.sets.map((s) => ({
      workout_id: workoutId,
      exercise: e.name,
      position: position++,
      weight_kg: s.weight,
      reps: s.reps,
      duration_s: s.seconds,
      speed_kmh: s.speed,
      incline: s.incline,
      distance_km: s.distance,
      done_at: s.at ?? null,
      set_type: s.type ?? 'working',
    }))
  );
};

const workoutRow = (w: WorkoutDraft) => ({
  performed_at: w.at.toISOString(),
  ended_at: w.endedAt?.toISOString() ?? null,
  name: w.name?.trim() || null,
  note: w.note.trim() || null,
  routine_id: w.routineId ?? null,
  origin: w.origin ?? (w.routineId ? 'routine' : 'custom'),
});

export function WorkoutProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<WorkoutState>({ workouts: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    const since = new Date(`${addDays(today(), -365)}T00:00:00`).toISOString();
    const { data, error } = await db
      .from('workouts')
      .select('*, sets:workout_sets(*)')
      .gte('performed_at', since)
      .order('performed_at', { ascending: false })
      .limit(500);
    const workouts = ((data ?? []) as Workout[]).map((w) => ({
      ...w,
      sets: [...w.sets].sort((a, b) => a.position - b.position).map((s) => ({ ...s, weight_kg: s.weight_kg === null ? null : Number(s.weight_kg) })),
    }));
    setState({ workouts, loading: false, error: error?.message ?? null });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const actions = useMemo<WorkoutActions>(
    () => ({
      refresh,
      saveWorkout: async (w) => {
        const { data, error } = await db.from('workouts').insert(workoutRow(w)).select('id').single();
        if (error || !data) return error?.message ?? 'Could not save the workout.';
        const rows = setRows(data.id, w.exercises);
        if (rows.length) {
          const res = await db.from('workout_sets').insert(rows);
          if (res.error) {
            await db.from('workouts').delete().eq('id', data.id);
            return res.error.message;
          }
        }
        await refresh();
        return null;
      },
      updateWorkout: async (id, w) => {
        const { error } = await db.from('workouts').update(workoutRow(w)).eq('id', id);
        if (error) return error.message;
        const del = await db.from('workout_sets').delete().eq('workout_id', id);
        if (del.error) return del.error.message;
        const rows = setRows(id, w.exercises);
        const res = rows.length ? await db.from('workout_sets').insert(rows) : { error: null };
        await refresh();
        return res.error?.message ?? null;
      },
      deleteWorkout: async (id) => {
        const { error } = await db.from('workouts').delete().eq('id', id);
        if (!error) await refresh();
        return error?.message ?? null;
      },
    }),
    [refresh]
  );

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function useWorkouts() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useWorkouts must be used inside <WorkoutProvider>');
  return ctx;
}
