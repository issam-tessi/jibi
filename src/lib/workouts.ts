import type { Tables } from '@/lib/database.types';
import { e1rmOf, type SetData } from '@/lib/exercises';

export { formatKg, oneRepMax } from '@/lib/exercises';

export type SetRow = Tables<'workout_sets'>;

/** A stored set as the app works with it. */
export const setFromRow = (r: SetRow): SetData => ({
  weight: r.weight_kg === null ? null : Number(r.weight_kg),
  reps: r.reps,
  seconds: r.duration_s,
  speed: r.speed_kmh,
  incline: r.incline,
  distance: r.distance_km,
  type: r.set_type ?? 'working',
});

/** What you did on an exercise before: the sets from the most recent workout that had it, and the best estimated 1RM. */
export function exerciseHistory(workouts: { performed_at: string; sets: SetRow[] }[], name: string, skipWorkoutId?: string) {
  let last: SetData[] = [];
  let lastAt: string | null = null;
  let best = 0;
  const key = name.toLowerCase();
  for (const w of workouts) {
    if ('id' in w && w.id === skipWorkoutId) continue;
    const sets = w.sets.filter((s) => s.exercise.toLowerCase() === key).map(setFromRow);
    if (!sets.length) continue;
    if (!lastAt) {
      last = sets;
      lastAt = w.performed_at;
    }
    for (const s of sets) best = Math.max(best, e1rmOf(s));
  }
  return { last, lastAt, best };
}

/** "1:02:05" / "12:05". */
export function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** "45 min", "1 h 10". */
export function formatMinutes(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Where an older version kept an unfinished past-session form (cleared by Reset my data). */
export const WORKOUT_DRAFT_KEY = 'jibi.workout.draft';
