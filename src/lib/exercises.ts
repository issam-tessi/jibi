// Exercise library and the four ways a set is logged. Pure helpers shared by sessions, routines and history.

import type { ExerciseKind } from '@/lib/database.types';

export type { ExerciseKind };

export const KINDS: { value: ExerciseKind; label: string; icon: string; hint: string }[] = [
  { value: 'weights', label: 'Weights', icon: '🏋️', hint: 'kg × reps' },
  { value: 'bodyweight', label: 'Bodyweight', icon: '🤸', hint: 'reps, + extra kg' },
  { value: 'cardio', label: 'Cardio', icon: '🏃', hint: 'minutes, speed, incline' },
  { value: 'timed', label: 'Timed', icon: '⏱️', hint: 'seconds held' },
];

const W: ExerciseKind = 'weights';
const B: ExerciseKind = 'bodyweight';
const C: ExerciseKind = 'cardio';
const T: ExerciseKind = 'timed';

/** Built-in exercises, by muscle group. Machines are named the way they're called at the gym. */
export const LIBRARY: { group: string; icon: string; items: [string, ExerciseKind][] }[] = [
  {
    group: 'Chest',
    icon: '🫸',
    items: [
      ['Bench press', W], ['Incline bench press', W], ['Incline dumbbell press', W], ['Dumbbell press', W],
      ['Chest press machine', W], ['Pec deck (fly machine)', W], ['Cable fly', W], ['Dips', B], ['Push-up', B],
    ],
  },
  {
    group: 'Back',
    icon: '🪢',
    items: [
      ['Lat pulldown', W], ['Seated cable row', W], ['Barbell row', W], ['Dumbbell row', W], ['T-bar row', W],
      ['Row machine', W], ['Deadlift', W], ['Pull-up', B], ['Chin-up', B], ['Back extension', B],
    ],
  },
  {
    group: 'Shoulders',
    icon: '🙆',
    items: [
      ['Overhead press', W], ['Dumbbell shoulder press', W], ['Shoulder press machine', W], ['Lateral raise', W],
      ['Rear delt fly', W], ['Face pull', W], ['Shrugs', W],
    ],
  },
  {
    group: 'Arms',
    icon: '💪',
    items: [
      ['Biceps curl', W], ['Hammer curl', W], ['Preacher curl', W], ['Cable curl', W], ['Triceps pushdown', W],
      ['Overhead triceps extension', W], ['Skull crushers', W],
    ],
  },
  {
    group: 'Legs',
    icon: '🦵',
    items: [
      ['Squat', W], ['Smith machine squat', W], ['Leg press', W], ['Hack squat', W], ['Romanian deadlift', W],
      ['Lunges', W], ['Bulgarian split squat', W], ['Leg extension', W], ['Leg curl', W], ['Hip thrust', W],
      ['Calf raise', W], ['Adductor machine', W], ['Abductor machine', W],
    ],
  },
  {
    group: 'Core',
    icon: '🧱',
    items: [['Plank', T], ['Side plank', T], ['Crunches', B], ['Hanging leg raise', B], ['Cable crunch', W], ['Russian twist', B], ['Ab wheel', B]],
  },
  {
    group: 'Cardio',
    icon: '🏃',
    items: [['Treadmill', C], ['Incline walk', C], ['Bike', C], ['Elliptical', C], ['Stair climber', C], ['Rowing machine', C], ['Jump rope', C]],
  },
];

const BUILT_IN = new Map(LIBRARY.flatMap((g) => g.items.map(([n, k]) => [n.toLowerCase(), k] as const)));

/** How an exercise is logged: built-ins know theirs, your own ones remember what you picked, the rest are weights. */
export function kindOf(name: string, custom?: Map<string, ExerciseKind>): ExerciseKind {
  const key = name.trim().toLowerCase();
  return custom?.get(key) ?? BUILT_IN.get(key) ?? 'weights';
}

export const isBuiltIn = (name: string) => BUILT_IN.has(name.trim().toLowerCase());

/** Cardio machines with resistance levels rather than an incline. */
export const usesLevel = (name: string) => /bike|elliptical|stair|row/i.test(name);

/** One logged set, whatever the kind. Unused fields are null. */
export type SetData = {
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  speed: number | null;
  incline: number | null;
  distance: number | null;
};

export const emptySet = (): SetData => ({ weight: null, reps: null, seconds: null, speed: null, incline: null, distance: null });

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
export const formatKg = (kg: number) => `${num(kg)} kg`;

function formatSeconds(s: number) {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** "60 kg × 8", "+10 kg × 12", "× 15", "45 s", "30 min · 6.5 km/h · 8% incline · 3.3 km". */
export function describeSet(s: SetData, kind: ExerciseKind, name = '') {
  if (kind === 'cardio') {
    const parts = [s.seconds ? formatSeconds(s.seconds) : null];
    if (s.speed) parts.push(`${num(s.speed)} km/h`);
    if (s.incline) parts.push(usesLevel(name) ? `level ${num(s.incline)}` : `${num(s.incline)}% incline`);
    if (s.distance) parts.push(`${num(s.distance)} km`);
    return parts.filter(Boolean).join(' · ') || '—';
  }
  if (kind === 'timed') return `${s.seconds ? formatSeconds(s.seconds) : '—'}${s.weight ? ` · +${formatKg(s.weight)}` : ''}`;
  if (kind === 'bodyweight') return `${s.weight ? `+${formatKg(s.weight)} ` : ''}× ${s.reps ?? '—'}`;
  return s.weight ? `${formatKg(s.weight)} × ${s.reps ?? '—'}` : `× ${s.reps ?? '—'}`;
}

/** Is this set complete enough to save? */
export function isValidSet(s: SetData, kind: ExerciseKind) {
  if (kind === 'cardio' || kind === 'timed') return !!s.seconds && s.seconds > 0;
  return !!s.reps && s.reps > 0 && Number.isInteger(s.reps);
}

/** Estimated one-rep max (Epley); only meaningful for weighted reps. */
export const oneRepMax = (weight: number, reps: number) => (reps === 1 ? weight : weight * (1 + reps / 30));
export const e1rmOf = (s: SetData) => (s.weight && s.reps ? oneRepMax(s.weight, s.reps) : 0);

/** A routine's goal for an exercise, in words: "4 × 8", "30 min", "3 × 45 s". */
export function describeTarget(t: { sets: number; reps: number; minutes?: number; seconds?: number }, kind: ExerciseKind) {
  if (kind === 'cardio') return `${t.minutes ?? 20} min`;
  if (kind === 'timed') return `${t.sets} × ${t.seconds ?? 45} s`;
  return `${t.sets} × ${t.reps}`;
}

/** Every built-in exercise name. */
export const ALL_EXERCISES = LIBRARY.flatMap((g) => g.items.map(([n]) => n));
