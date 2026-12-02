import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { Tables } from '@/lib/database.types';
import { addDays, today } from '@/lib/dates';
import { all, attempt, uid, write } from '@/lib/db/client';

export type Workout = Tables<'workouts'> & { sets: Tables<'workout_sets'>[] };
export type DraftSet = { weight: number | null; reps: number };
export type DraftExercise = { name: string; sets: DraftSet[] };

type WorkoutState = { workouts: Workout[]; loading: boolean; error: string | null };

type WorkoutActions = {
  refresh: () => Promise<void>;
  saveWorkout: (w: { at: Date; name: string | null; note: string; exercises: DraftExercise[] }) => Promise<string | null>;
  deleteWorkout: (id: string) => Promise<string | null>;
};

const Context = createContext<(WorkoutState & WorkoutActions) | null>(null);

export function WorkoutProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<WorkoutState>({ workouts: [], loading: true, error: null });

  const refresh = useCallback(async () => {
    try {
      const user = uid();
      const since = new Date(`${addDays(today(), -365)}T00:00:00`).toISOString();
      const [rows, sets] = await Promise.all([
        all<Tables<'workouts'>>(
          'select * from workouts where user_id = ? and performed_at >= ? order by performed_at desc limit 500',
          user,
          since
        ),
        all<Tables<'workout_sets'>>(
          `select s.* from workout_sets s join workouts w on w.id = s.workout_id
           where s.user_id = ? and w.performed_at >= ? order by s.position`,
          user,
          since
        ),
      ]);
      const byWorkout = new Map<string, Tables<'workout_sets'>[]>();
      for (const s of sets) byWorkout.set(s.workout_id, [...(byWorkout.get(s.workout_id) ?? []), s]);
      setState({ workouts: rows.map((w) => ({ ...w, sets: byWorkout.get(w.id) ?? [] })), loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const actions = useMemo<WorkoutActions>(() => {
    const run = async (task: () => Promise<unknown>) => {
      const error = await attempt(task);
      if (!error) await refresh();
      return error;
    };
    return {
      refresh,
      // One transaction: the workout and its sets are saved together or not at all.
      saveWorkout: ({ at, name, note, exercises }) =>
        run(() =>
          write(async (db) => {
            const user = uid();
            const workout = await db.getFirstAsync<{ id: string }>(
              'insert into workouts (user_id, performed_at, name, note) values (?, ?, ?, ?) returning id',
              user,
              at.toISOString(),
              name,
              note.trim() || null
            );
            if (!workout) throw new Error('Could not save the workout.');
            let position = 0;
            for (const e of exercises)
              for (const s of e.sets)
                await db.runAsync(
                  'insert into workout_sets (user_id, workout_id, exercise, position, weight_kg, reps) values (?, ?, ?, ?, ?, ?)',
                  user,
                  workout.id,
                  e.name,
                  position++,
                  s.weight,
                  s.reps
                );
          })
        ),
      deleteWorkout: (id) => run(() => write((db) => db.runAsync('delete from workouts where id = ? and user_id = ?', id, uid()))),
    };
  }, [refresh]);

  return <Context value={{ ...state, ...actions }}>{children}</Context>;
}

export function useWorkouts() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useWorkouts must be used inside <WorkoutProvider>');
  return ctx;
}
