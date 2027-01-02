// Calories and macros: what a meal adds up to, what a day should add up to. Pure functions.

import type { Tables } from '@/lib/database.types';

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };
/** One thing on the plate. Drinks count a millilitre as a gram. */
export type FoodItem = Macros & { name: string; grams: number };
export type Meal = Omit<Tables<'meals'>, 'items'> & { items: FoodItem[] };
export type FoodProfile = Tables<'food_profile'>;
export type MealKind = Meal['kind'];
export type Body = Pick<FoodProfile, 'sex' | 'birth_year' | 'height_cm' | 'weight_kg' | 'activity' | 'goal'>;

export const MEAL_KINDS: { id: MealKind; icon: string; label: string }[] = [
  { id: 'breakfast', icon: '🍳', label: 'Breakfast' },
  { id: 'lunch', icon: '🍽️', label: 'Lunch' },
  { id: 'dinner', icon: '🌙', label: 'Dinner' },
  { id: 'snack', icon: '🍎', label: 'Snack' },
];
export const kindOfHour = (hour: number): MealKind =>
  hour >= 4 && hour < 11 ? 'breakfast' : hour >= 11 && hour < 16 ? 'lunch' : hour >= 19 && hour < 24 ? 'dinner' : 'snack';

const tenth = (v: number) => Math.round(v * 10) / 10;
export const NOTHING: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
export function total(rows: Macros[]): Macros {
  const t = rows.reduce((a, r) => ({ kcal: a.kcal + r.kcal, protein: a.protein + r.protein, carbs: a.carbs + r.carbs, fat: a.fat + r.fat }), NOTHING);
  return { kcal: Math.round(t.kcal), protein: tenth(t.protein), carbs: tenth(t.carbs), fat: tenth(t.fat) };
}
export function scale<T extends Macros>(food: T, by: number): T {
  return { ...food, kcal: Math.round(food.kcal * by), protein: tenth(food.protein * by), carbs: tenth(food.carbs * by), fat: tenth(food.fat * by) };
}

/** Where several estimates together most likely land: errors partly cancel out, so the range grows slower than the sum. */
export function likelyRange(meals: Pick<Meal, 'kcal' | 'kcal_low' | 'kcal_high'>[]) {
  const sum = meals.reduce((s, m) => s + m.kcal, 0);
  const spread = (side: (m: (typeof meals)[number]) => number) => Math.sqrt(meals.reduce((s, m) => s + side(m) ** 2, 0));
  const round = (v: number) => Math.round(v / 10) * 10;
  const low = round(sum - spread((m) => m.kcal - (m.kcal_low ?? m.kcal)));
  const high = round(sum + spread((m) => (m.kcal_high ?? m.kcal) - m.kcal));
  return high - low >= 20 ? { low, high } : null;
}

export const ACTIVITIES: { id: Body['activity']; label: string; hint: string; factor: number }[] = [
  { id: 'low', label: 'Mostly sitting', hint: 'Desk work, little walking', factor: 1.2 },
  { id: 'light', label: 'Light', hint: 'Gym 1–3 times a week', factor: 1.375 },
  { id: 'medium', label: 'Active', hint: 'Gym 3–5 times a week', factor: 1.55 },
  { id: 'high', label: 'Very active', hint: 'Hard training or physical work daily', factor: 1.725 },
];
export const GOALS: { id: Body['goal']; label: string; factor: number }[] = [
  { id: 'lose', label: 'Lose fat', factor: 0.83 },
  { id: 'keep', label: 'Stay', factor: 1 },
  { id: 'gain', label: 'Build muscle', factor: 1.1 },
];

/** Daily target: Mifflin-St Jeor resting needs × activity, moved gently towards the goal and never very low. */
export function targetFor(b: Body, year = new Date().getFullYear()): Macros {
  const rest = 10 * b.weight_kg + 6.25 * b.height_cm - 5 * (year - b.birth_year) + (b.sex === 'male' ? 5 : -161);
  const needs = rest * ACTIVITIES.find((a) => a.id === b.activity)!.factor;
  const kcal = Math.max(b.sex === 'male' ? 1500 : 1200, Math.round((needs * GOALS.find((g) => g.id === b.goal)!.factor) / 10) * 10);
  return withMacros(kcal, b);
}
/** Protein by body weight (capped at a BMI of 27, since fat needs none), a bit over a quarter from fat, carbs for the rest. */
export function withMacros(kcal: number, b: Pick<Body, 'weight_kg' | 'height_cm' | 'goal'>): Macros {
  const weight = Math.min(b.weight_kg, 27 * (b.height_cm / 100) ** 2);
  const protein = Math.min(Math.round(weight * (b.goal === 'keep' ? 1.6 : 1.8)), Math.round((kcal * 0.35) / 4));
  const fat = Math.round((kcal * 0.28) / 9);
  return { kcal, protein, fat, carbs: Math.round((kcal - protein * 4 - fat * 9) / 4) };
}
