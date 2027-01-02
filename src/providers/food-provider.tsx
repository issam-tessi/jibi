import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { addDays, toISODate, today } from '@/lib/dates';
import { db } from '@/lib/db';
import type { FoodProfile, Meal } from '@/lib/food';

/** Days of meals kept at hand for the charts and the usual meals. */
const WINDOW_DAYS = 120;

export type MealDraft = Pick<Meal, 'eaten_at' | 'kind' | 'name' | 'kcal' | 'kcal_low' | 'kcal_high' | 'protein' | 'carbs' | 'fat' | 'items' | 'note' | 'source' | 'corrected' | 'icon'>;

type FoodState = { meals: Meal[]; profile: FoodProfile | null; loading: boolean; error: string | null };
type FoodActions = {
  refresh: () => Promise<void>;
  saveMeal: (draft: MealDraft, id?: string) => Promise<string | null>;
  deleteMeal: (id: string) => Promise<string | null>;
  saveProfile: (profile: Omit<FoodProfile, 'id'>) => Promise<string | null>;
};

const Context = createContext<(FoodState & FoodActions) | null>(null);

export const dayOfMeal = (m: Pick<Meal, 'eaten_at'>) => toISODate(new Date(m.eaten_at));

export function FoodProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<FoodState>({ meals: [], profile: null, loading: true, error: null });

  const refresh = useCallback(async () => {
    const [y, m, d] = addDays(today(), -WINDOW_DAYS).split('-').map(Number);
    const [meals, profile] = await Promise.all([
      db.from('meals').select('*').gte('eaten_at', new Date(y, m - 1, d).toISOString()).order('eaten_at', { ascending: false }),
      db.from('food_profile').select('*'),
    ]);
    setState({
      meals: (meals.data ?? []) as unknown as Meal[],
      profile: profile.data?.[0] ?? null,
      loading: false,
      error: (meals.error ?? profile.error)?.message ?? null,
    });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const actions = useMemo<FoodActions>(() => {
    const run = async (query: PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await query;
      if (!error) await refresh();
      return error?.message ?? null;
    };
    return {
      refresh,
      saveMeal: (draft, id) => {
        const row = { ...draft, items: JSON.stringify(draft.items) };
        return run(id ? db.from('meals').update(row).eq('id', id) : db.from('meals').insert(row));
      },
      deleteMeal: (id) => run(db.from('meals').delete().eq('id', id)),
      saveProfile: (profile) => run(db.from('food_profile').upsert({ id: 1, ...profile }, { onConflict: 'id' })),
    };
  }, [refresh]);

  const value = useMemo(() => ({ ...state, ...actions }), [state, actions]);
  return <Context value={value}>{children}</Context>;
}

export function useFood() {
  const ctx = use(Context);
  if (!ctx) throw new Error('useFood must be used inside <FoodProvider>');
  return ctx;
}
