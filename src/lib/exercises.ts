// Exercise library and the four ways a set is logged. Pure helpers shared by sessions, routines and history.

import type { ExerciseKind, PlanSet, RoutineExercise, SetType } from '@/lib/database.types';

export type { ExerciseKind, PlanSet, SetType };

export const KINDS: { value: ExerciseKind; label: string; icon: string; hint: string }[] = [
  { value: 'weights', label: 'Weights', icon: '🏋️', hint: 'kg × reps' },
  { value: 'bodyweight', label: 'Bodyweight', icon: '🤸', hint: 'reps, + extra kg' },
  { value: 'assisted', label: 'Assisted', icon: '🛗', hint: 'kg of help × reps' },
  { value: 'cardio', label: 'Cardio', icon: '🏃', hint: 'minutes, speed, incline' },
  { value: 'timed', label: 'Timed', icon: '⏱️', hint: 'seconds held' },
];

const W: ExerciseKind = 'weights';
const B: ExerciseKind = 'bodyweight';
const A: ExerciseKind = 'assisted';
const C: ExerciseKind = 'cardio';
const T: ExerciseKind = 'timed';

/** Built-in exercises, by muscle group. Machines are named the way they're called at the gym. */
export const LIBRARY: { group: string; icon: string; items: [string, ExerciseKind][] }[] = [
  {
    group: 'Chest',
    icon: '🫸',
    items: [
      ['Bench press', W], ['Incline bench press', W], ['Incline dumbbell press', W], ['Dumbbell press', W],
      ['Chest press machine', W], ['Pec deck (fly machine)', W], ['Cable fly', W], ['Dips', B], ['Assisted dips', A], ['Push-up', B],
    ],
  },
  {
    group: 'Back',
    icon: '🪢',
    items: [
      ['Lat pulldown', W], ['Seated cable row', W], ['Barbell row', W], ['Dumbbell row', W], ['T-bar row', W],
      ['Row machine', W], ['Deadlift', W], ['Pull-up', B], ['Assisted pull-up', A], ['Chin-up', B], ['Back extension', B],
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

/** One logged set, whatever the kind. Unused fields are null; `type` defaults to a working set. */
export type SetData = {
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  speed: number | null;
  incline: number | null;
  distance: number | null;
  type?: SetType;
};

export const emptySet = (): PlanSet => ({ type: 'working', weight: null, reps: null, seconds: null, speed: null, incline: null, distance: null });

export const SET_TYPES: { value: SetType; label: string; short: string; color: string }[] = [
  { value: 'warmup', label: 'Warm-up', short: 'W', color: '#FFB340' },
  { value: 'working', label: 'Working', short: '', color: '#30D158' },
  { value: 'failure', label: 'To failure', short: 'F', color: '#FF453A' },
  { value: 'drop', label: 'Drop', short: '↘', color: '#BF5AF2' },
];
export const setTypeInfo = (t: SetType | undefined) => SET_TYPES.find((x) => x.value === (t ?? 'working'))!;

/** Barbell lifts: the weight is the bar plus plates, so it can be entered per side. */
export const BAR_KG = 20;
export const isBarbell = (name: string) =>
  /bench press|squat|deadlift|barbell|overhead press|hip thrust|skull/i.test(name) && !/dumbbell|machine|smith|hack|split|leg press/i.test(name);

const num = (n: number) => String(Math.round(n * 100) / 100);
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
  if (kind === 'assisted') return `${s.weight ? `${formatKg(s.weight)} help ` : 'no help '}× ${s.reps ?? '—'}`;
  return s.weight ? `${formatKg(s.weight)} × ${s.reps ?? '—'}` : `× ${s.reps ?? '—'}`;
}

/**
 * A whole exercise in one line, with repeats folded and drops chained:
 * "W 20 kg × 20 ×2 · 40 kg × 12 · 50 kg × 10 · 60 kg × 8 F", "25 kg × 12 ↘ 20 kg × 8".
 */
export function describeSets(sets: SetData[], kind: ExerciseKind, name = '') {
  const parts: { text: string; n: number; drop: boolean }[] = [];
  for (const s of sets) {
    const t = s.type ?? 'working';
    const text = `${t === 'warmup' ? 'W ' : ''}${describeSet(s, kind, name)}${t === 'failure' ? ' F' : ''}`;
    const prev = parts.at(-1);
    if (prev && prev.text === text && t !== 'drop' && kind !== 'cardio') prev.n++;
    else parts.push({ text, n: 1, drop: t === 'drop' });
  }
  return parts.map((p, i) => `${i ? (p.drop ? ' ↘ ' : ' · ') : ''}${p.text}${p.n > 1 ? ` ×${p.n}` : ''}`).join('');
}

/** Only the fields that matter for the kind, with cardio distance worked out from speed × time. */
export function cleanSet<T extends SetData>(s: T, kind: ExerciseKind): T {
  const c = { ...s };
  if (kind === 'cardio') {
    c.weight = null;
    c.reps = null;
    c.distance = c.speed && c.seconds ? Math.round(((c.speed * c.seconds) / 3600) * 100) / 100 : null;
  } else {
    c.speed = null;
    c.incline = null;
    c.distance = null;
    if (kind === 'timed') c.reps = null;
    else c.seconds = null;
    if (!c.weight) c.weight = null;
  }
  return c;
}

/** Is this set complete enough to save? */
export function isValidSet(s: SetData, kind: ExerciseKind) {
  if (kind === 'cardio' || kind === 'timed') return !!s.seconds && s.seconds > 0;
  return !!s.reps && s.reps > 0 && Number.isInteger(s.reps);
}

/** Estimated one-rep max (Epley); only meaningful for weighted reps. */
export const oneRepMax = (weight: number, reps: number) => (reps === 1 ? weight : weight * (1 + reps / 30));
export const e1rmOf = (s: SetData) => (s.weight && s.reps && s.type !== 'warmup' ? oneRepMax(s.weight, s.reps) : 0);

const round = (n: number, step: number) => Math.round(n / step) * step;

/** A routine exercise's planned sets; older routines only had "sets × reps" (or minutes / seconds). */
export function planOf(e: RoutineExercise, kind: ExerciseKind): PlanSet[] {
  if (Array.isArray(e.plan)) return e.plan.map((p) => ({ ...emptySet(), ...p }));
  const n = Math.max(1, e.sets ?? 3);
  if (kind === 'cardio') return [{ ...emptySet(), seconds: (e.minutes ?? 20) * 60 }];
  if (kind === 'timed') return Array.from({ length: n }, () => ({ ...emptySet(), seconds: e.seconds ?? 45 }));
  const weight = kind === 'weights' && isBarbell(e.name) ? BAR_KG : null;
  return Array.from({ length: n }, () => ({ ...emptySet(), weight, reps: e.reps ?? 10 }));
}

/** A first plan for an exercise: what you did last time if there is one, else sensible defaults. */
export function defaultPlan(kind: ExerciseKind, name: string, last: SetData[] = []): PlanSet[] {
  if (last.length) return last.map((s) => ({ ...emptySet(), ...s, type: s.type ?? 'working', distance: null }));
  if (kind === 'cardio') return [{ ...emptySet(), seconds: 20 * 60, speed: name.match(/treadmill|incline walk/i) ? 5 : null }];
  if (kind === 'timed') return Array.from({ length: 3 }, () => ({ ...emptySet(), seconds: 45 }));
  if (kind === 'assisted') return Array.from({ length: 3 }, () => ({ ...emptySet(), weight: 30, reps: 8 }));
  if (kind === 'bodyweight') return Array.from({ length: 3 }, () => ({ ...emptySet(), reps: 10 }));
  return Array.from({ length: 3 }, () => ({ ...emptySet(), weight: isBarbell(name) ? BAR_KG : null, reps: 10 }));
}

/** The next set to add after `prev`: same again; a drop takes ~20% off. */
export function nextSet(prev: PlanSet | undefined, kind: ExerciseKind, name: string, type?: SetType): PlanSet {
  const base = prev ? { ...prev } : defaultPlan(kind, name)[0];
  const t = type ?? (base.type === 'warmup' ? 'working' : base.type === 'drop' ? 'drop' : base.type);
  if (t === 'drop' && base.weight) return { ...base, type: t, weight: Math.max(0, round(base.weight * 0.8, kind === 'weights' && isBarbell(name) ? 2.5 : 1)) };
  if (t === 'warmup') return { ...base, type: t, weight: isBarbell(name) ? BAR_KG : base.weight ? round(base.weight * 0.5, 2.5) : null, reps: 15 };
  return { ...base, type: t };
}

/** "2 warm-up + 3 sets · 40 → 60 kg", "4 phases · 20 min", "3 × 45 s". */
export function describePlan(plan: PlanSet[], kind: ExerciseKind) {
  if (!plan.length) return 'No sets planned';
  if (kind === 'cardio') {
    const min = Math.round(plan.reduce((s, p) => s + (p.seconds ?? 0), 0) / 60);
    return `${plan.length > 1 ? `${plan.length} phases · ` : ''}${min} min`;
  }
  const warm = plan.filter((p) => p.type === 'warmup').length;
  const drops = plan.filter((p) => p.type === 'drop').length;
  const work = plan.length - warm - drops;
  const parts = [`${warm ? `${warm} warm-up + ` : ''}${work} set${work === 1 ? '' : 's'}${drops ? ` + ${drops} drop${drops > 1 ? 's' : ''}` : ''}`];
  if (kind === 'timed') return `${parts[0]} · ${plan.find((p) => p.type !== 'warmup')?.seconds ?? 45} s`;
  const weights = plan.filter((p) => p.type !== 'warmup' && p.weight).map((p) => p.weight!);
  if (weights.length) {
    const lo = Math.min(...weights);
    const hi = Math.max(...weights);
    parts.push(lo === hi ? `${num(lo)} kg${kind === 'assisted' ? ' help' : ''}` : `${num(lo)} → ${num(hi)} kg`);
  }
  return parts.join(' · ');
}

/** Every built-in exercise name. */
export const ALL_EXERCISES = LIBRARY.flatMap((g) => g.items.map(([n]) => n));
