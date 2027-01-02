import type { Area } from '@/lib/claude/areas';
import { allBrands } from '@/lib/cigarettes';
import type { ExerciseKind, PlanSet } from '@/lib/database.types';
import { addDays, toISODate, today } from '@/lib/dates';
import { db, type DbResult } from '@/lib/db';
import { ALL_EXERCISES, kindOf, planOf, type SetData } from '@/lib/exercises';
import type { Meal } from '@/lib/food';
import { iconOf } from '@/lib/food-icons';
import { DEFAULT_CURRENCY, minorDigits } from '@/lib/money';
import { keyOf } from '@/lib/periods';
import { buildMonthPlan, planSince } from '@/lib/plan';
import { setFromRow } from '@/lib/workouts';
import { displayCategory } from '@/providers/finance-provider';
import { packsLeft } from '@/providers/cigarette-provider';
import { readActiveSession } from '@/providers/session-provider';

/**
 * What Claude reads, per area. Built straight from the database, with dates and times in the person's own time
 * zone, amounts in whole units of the currency (12.5 = 12 DT 500) and empty fields left out.
 */
const SMOKE_DAYS = 90;
const MONEY_DAYS = 365;
const GYM_DAYS = 180;
const PRAYER_DAYS = 120;
const FOOD_DAYS = 60;

async function rows<T>(query: PromiseLike<DbResult<T[]>>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

const two = (n: number) => String(n).padStart(2, '0');
/** A stored UTC moment as the person's local YYYY-MM-DDTHH:MM. */
function localMinute(iso: string) {
  const d = new Date(iso);
  return `${toISODate(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
}
const startOfDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
};
/** Drops null, undefined, false and empty text, which say nothing. */
const compact = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false));

async function smoking() {
  const since = addDays(today(), -SMOKE_DAYS);
  const [smokes, stockRows, packs, packUse, looseUse] = await Promise.all([
    rows(db.from('cig_smokes').select('*').is('given_item', null).gte('smoked_at', startOfDay(since)).order('smoked_at', { ascending: false })),
    rows(db.from('cig_stock').select('*')),
    rows(db.from('cig_packs').select('*')),
    rows(db.from('cig_pack_use').select('*')),
    rows(db.from('cig_loose_use').select('*')),
  ]);
  const stock = new Map(stockRows.map((s) => [s.brand, s.left_count]));
  const brands = allBrands([...stock.keys(), ...smokes.map((s) => s.brand)]);
  const names = new Map(brands.map((b) => [b.id, b.name]));
  const left = packsLeft(packs, new Map(packUse.map((u) => [u.pack_id, u.smoked])), new Map(looseUse.map((u) => [u.brand, u.smoked])));
  return {
    since,
    smokes: smokes.map((s) => ({
      id: s.id,
      at: localMinute(s.smoked_at),
      brand: s.brand,
      brand_name: names.get(s.brand),
      from_stash: s.from_stash,
      ...(s.pack_id && { pack_id: s.pack_id }),
      ...(s.note && { note: s.note }),
    })),
    brands: brands.map((b) => ({ id: b.id, name: b.name, left: stock.get(b.id) ?? 0 })),
    packs: left
      .filter((p) => p.left > 0)
      .map(({ pack, left: n }) => ({ id: pack.id, brand: pack.brand, left: n, of: pack.cigarettes, bought_on: pack.bought_on })),
  };
}

async function money(shared: Area[]) {
  const since = addDays(today(), -MONEY_DAYS);
  const now = new Date();
  const starts = await rows(db.from('month_starts').select('*'));
  const [balances, categories, entries, bills, txs] = await Promise.all([
    rows(db.from('account_balances').select('*')),
    rows(db.from('categories').select('*').order('created_at')),
    rows(db.from('entries').select('*').gte('occurred_on', since).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(3000)),
    rows(db.from('bills').select('*').order('due_day')),
    rows(db.from('transactions').select('*').gte('occurred_on', planSince(starts, now))),
  ]);
  const currency = balances[0]?.currency ?? DEFAULT_CURRENCY;
  const units = (minor: number) => minor / 10 ** minorDigits(currency);
  const balanceOf = (kind: string) => balances.find((b) => b.kind === kind)?.balance_cents ?? 0;
  const potOf = new Map(balances.map((b) => [b.id, b.kind]));
  const nameOf = (id: string | null) => displayCategory(categories, id)?.name ?? null;

  const plan = buildMonthPlan({
    now,
    starts,
    available: balanceOf('card') + balanceOf('cash'),
    bills,
    payments: txs
      .filter((t) => potOf.get(t.account_id) === 'card' || potOf.get(t.account_id) === 'cash')
      .map((t) => ({ amount: t.amount_cents, day: t.occurred_on, billId: t.bill_id ?? null, kind: t.kind, pot: potOf.get(t.account_id)!, personId: t.person_id ?? null })),
  });

  return {
    since: entries.length === 3000 ? entries.at(-1)!.occurred_on : since,
    currency,
    balances: { card: units(balanceOf('card')), cash: units(balanceOf('cash')), savings: units(balanceOf('savings')) },
    categories: categories.map((c) => compact({ id: c.id, name: nameOf(c.id)!, icon: c.icon, parent_id: c.parent_id })),
    entries: entries.map((e) =>
      compact({
        id: e.id,
        date: e.occurred_on,
        type: e.kind === 'expense' ? 'payment' : e.kind === 'income' ? 'income' : 'move',
        amount: units(Math.abs(e.amount_cents)),
        pot: e.account_kind,
        to_pot: e.to_account_kind,
        category: nameOf(e.category_id),
        note: e.note,
        // Names belong to the People switch.
        person: e.person_id ? (shared.includes('people') ? e.person_name : 'someone') : null,
      })
    ),
    plan: {
      month: keyOf(plan),
      starts: plan.from,
      ends: plan.last,
      days_left: plan.daysLeft,
      card_and_cash: units(plan.available),
      bills_still_due: units(plan.billsDue),
      free_to_spend: units(plan.freeToSpend),
      per_day: units(plan.perDay),
      today_budget: units(plan.todayBudget),
      spent_today: units(plan.spentToday),
      spent_this_month: units(plan.spent),
      projected_month_end: units(plan.projectedEnd),
    },
    bills: bills
      .filter((b) => b.active)
      .map((b) => {
        const status = plan.bills.find((s) => s.bill.id === b.id);
        return compact({
          id: b.id,
          name: b.name,
          amount: units(b.amount_cents),
          due_day: b.due_day,
          pot: b.pot,
          category: nameOf(b.category_id),
          repeat: b.repeat,
          month: b.repeat === 'once' ? b.once_month : null,
          this_month: status && { due: status.due, state: status.state, paid: units(status.paid) },
        });
      }),
  };
}

async function people() {
  const [list, items, categories, balances] = await Promise.all([
    rows(db.from('person_balances').select('*').order('name')),
    rows(db.from('person_items').select('*').order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(1000)),
    rows(db.from('categories').select('*')),
    rows(db.from('account_balances').select('*')),
  ]);
  const factor = 10 ** minorDigits(balances[0]?.currency ?? DEFAULT_CURRENCY);
  const names = new Map(allBrands(items.flatMap((i) => (i.brand ? [i.brand] : []))).map((b) => [b.id, b.name]));
  return {
    // Positive: they owe you. Negative: you owe them.
    people: list.map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, money: p.money / factor, cigarettes: p.cigarettes })),
    items: items.map((i) =>
      compact({
        id: i.id,
        person_id: i.person_id,
        date: i.occurred_on,
        kind: i.kind,
        direction: i.amount > 0 ? 'gave' : 'got',
        amount: i.kind === 'money' ? Math.abs(i.amount) / factor : Math.abs(i.amount),
        gift: i.gift,
        brand: i.brand && names.get(i.brand),
        category: displayCategory(categories, i.category_id ?? null)?.name,
        note: i.note,
        moved_a_pot: !!i.transaction_id,
      })
    ),
  };
}

const setOut = (s: SetData | PlanSet) =>
  compact({
    type: s.type === 'working' ? null : s.type,
    weight_kg: s.weight,
    reps: s.reps,
    seconds: s.seconds,
    speed_kmh: s.speed,
    incline: s.incline,
    distance_km: s.distance,
  });

async function gym() {
  const since = addDays(today(), -GYM_DAYS);
  const [session, visits, workouts, routines, custom] = await Promise.all([
    readActiveSession().catch(() => null),
    rows(db.from('gym_visits').select('*').gte('visited_at', startOfDay(since)).order('visited_at', { ascending: false })),
    rows(db.from('workouts').select('*, sets:workout_sets(*)').gte('performed_at', startOfDay(since)).order('performed_at', { ascending: false }).limit(300)),
    rows(db.from('routines').select('*').order('position').order('created_at')),
    rows(db.from('custom_exercises').select('*')),
  ]);
  const kinds = new Map<string, ExerciseKind>(custom.map((c) => [c.name.toLowerCase(), c.kind]));
  return {
    since,
    session: session && {
      at: localMinute(session.startedAt),
      ...compact({ name: session.name }),
      exercises: session.exercises.map((e) => compact({ name: e.name, skipped: e.skipped, done: e.sets.map(setOut), still_planned: e.plan.slice(e.sets.length).map(setOut) })),
    },
    visits: visits.map((v) => compact({ id: v.id, at: localMinute(v.visited_at), workout: v.workout, note: v.note })),
    workouts: workouts.map((w) => {
      const sets = [...(w as unknown as { sets: Parameters<typeof setFromRow>[0][] }).sets].sort((a, b) => a.position - b.position);
      const exercises: { name: string; sets: object[] }[] = [];
      for (const s of sets) {
        let e = exercises.find((x) => x.name === s.exercise);
        if (!e) exercises.push((e = { name: s.exercise, sets: [] }));
        e.sets.push(setOut(setFromRow(s)));
      }
      return compact({
        id: w.id,
        at: localMinute(w.performed_at),
        minutes: w.ended_at ? Math.round((Date.parse(w.ended_at) - Date.parse(w.performed_at)) / 60_000) : null,
        name: w.name,
        routine: routines.find((r) => r.id === w.routine_id)?.name,
        note: w.note,
        exercises,
      });
    }),
    routines: routines.map((r) => ({
      id: r.id,
      name: r.name,
      emoji: r.emoji,
      exercises: (Array.isArray(r.exercises) ? r.exercises : []).map((e) =>
        compact({ name: e.name, note: e.note, optional: e.optional, sets: planOf(e, kindOf(e.name, kinds)).map(setOut) })
      ),
    })),
    exercises: [...new Set([...ALL_EXERCISES, ...custom.map((c) => c.name)])].map((name) => ({ name, kind: kindOf(name, kinds) })),
  };
}

async function prayer() {
  const since = addDays(today(), -PRAYER_DAYS);
  const logs = await rows(db.from('prayer_logs').select('*').gte('day', since).order('day', { ascending: false }));
  return { since, logs: logs.map((l) => ({ date: l.day, prayer: l.prayer, status: l.status })) };
}

async function food() {
  const since = addDays(today(), -FOOD_DAYS);
  const [meals, profile] = await Promise.all([
    rows(db.from('meals').select('*').gte('eaten_at', startOfDay(since)).order('eaten_at', { ascending: false })),
    rows(db.from('food_profile').select('*')),
  ]);
  return {
    since,
    profile: profile[0] ?? null,
    meals: (meals as unknown as Meal[]).map((m) => ({
      ...compact({ id: m.id, at: localMinute(m.eaten_at), kind: m.kind, name: m.name, kcal_low: m.kcal_low, kcal_high: m.kcal_high, assumptions: m.note, corrected_by_them: m.corrected, by_hand: m.source === 'me' }),
      kcal: m.kcal,
      protein_g: m.protein,
      carbs_g: m.carbs,
      fat_g: m.fat,
      icon: iconOf(m),
      items: m.items.map((i) => ({ name: i.name, grams: i.grams, kcal: i.kcal, protein_g: i.protein, carbs_g: i.carbs, fat_g: i.fat })),
    })),
  };
}

const BUILDERS: Record<Area, (shared: Area[]) => Promise<object>> = { smoking, money, people, gym, food, prayer };

/** Each shared area as JSON text, so unchanged ones are easy to spot and don't get sent again. */
export async function buildAreas(shared: Area[]): Promise<Map<Area, string>> {
  const out = new Map<Area, string>();
  for (const area of shared) out.set(area, JSON.stringify(await BUILDERS[area](shared)));
  return out;
}
