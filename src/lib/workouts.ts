export const WORKOUT_TYPES = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full body', 'Cardio', 'Abs'];

/** Suggested exercises per workout type (first match wins in the picker). */
export const EXERCISES: Record<string, string[]> = {
  Push: ['Bench press', 'Incline dumbbell press', 'Overhead press', 'Lateral raise', 'Dips', 'Triceps pushdown', 'Chest fly'],
  Pull: ['Deadlift', 'Pull-up', 'Lat pulldown', 'Barbell row', 'Seated cable row', 'Face pull', 'Biceps curl', 'Hammer curl'],
  Legs: ['Squat', 'Romanian deadlift', 'Leg press', 'Lunges', 'Leg curl', 'Leg extension', 'Calf raise', 'Hip thrust'],
  Upper: ['Bench press', 'Barbell row', 'Overhead press', 'Pull-up', 'Biceps curl', 'Triceps pushdown'],
  Lower: ['Squat', 'Romanian deadlift', 'Leg press', 'Leg curl', 'Calf raise'],
  'Full body': ['Squat', 'Bench press', 'Deadlift', 'Pull-up', 'Overhead press', 'Plank'],
  Cardio: ['Treadmill', 'Bike', 'Rowing machine', 'Jump rope', 'Stairs'],
  Abs: ['Plank', 'Crunches', 'Hanging leg raise', 'Cable crunch', 'Russian twist'],
};

/** Estimated one-rep max (Epley). */
export const oneRepMax = (weight: number, reps: number) => (reps === 1 ? weight : weight * (1 + reps / 30));

export const formatKg = (kg: number) => `${Number.isInteger(kg) ? kg : kg.toFixed(1)} kg`;

type SetLike = { exercise: string; weight_kg: number | null; reps: number };

/** What you did on an exercise before: the sets from the most recent workout that had it, and the best estimated 1RM. */
export function exerciseHistory(workouts: { performed_at: string; sets: SetLike[] }[], name: string) {
  let last: SetLike[] = [];
  let lastAt: string | null = null;
  let best = 0;
  for (const w of workouts) {
    const sets = w.sets.filter((s) => s.exercise === name);
    if (!sets.length) continue;
    if (!lastAt) {
      last = sets;
      lastAt = w.performed_at;
    }
    for (const s of sets) if (s.weight_kg) best = Math.max(best, oneRepMax(s.weight_kg, s.reps));
  }
  return { last, lastAt, best };
}

/** "60 kg × 8" or "× 12" for bodyweight sets. */
export const formatSet = (weight: number | null, reps: number) => (weight ? `${formatKg(weight)} × ${reps}` : `× ${reps}`);

/** "1:02:05" / "12:05". */
export function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** Every exercise name we suggest, most common first. */
export const ALL_EXERCISES = [...new Set(Object.values(EXERCISES).flat())];

/** Where the unfinished workout is kept between visits. */
export const WORKOUT_DRAFT_KEY = 'jibi.workout.draft';
