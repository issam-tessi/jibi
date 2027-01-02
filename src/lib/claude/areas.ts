/** The parts of the app Claude can be given, each with its own switch in Settings. */
export const AREAS = [
  { id: 'smoking', icon: '🚬', label: 'Smoking', hint: 'Cigarettes and packs, last 90 days' },
  { id: 'money', icon: '💳', label: 'Money', hint: 'Balances, payments of the last year, categories, plan and bills' },
  { id: 'people', icon: '🤝', label: 'People', hint: 'Names and who owes whom' },
  { id: 'gym', icon: '🏋️', label: 'Gym', hint: 'Visits and workouts of the last 6 months, routines' },
  { id: 'food', icon: '🥗', label: 'Food', hint: 'Meals of the last 2 months, your goal, height and weight' },
  { id: 'prayer', icon: '🕌', label: 'Prayer', hint: 'Prayers logged in the last 4 months' },
] as const;

export type Area = (typeof AREAS)[number]['id'];

/** Connections made before there were switches only shared smoking. */
export const DEFAULT_AREAS: Area[] = ['smoking'];
