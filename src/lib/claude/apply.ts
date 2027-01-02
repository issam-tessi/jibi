import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Area } from '@/lib/claude/areas';
import { brandById } from '@/lib/cigarettes';
import type { ExerciseKind, RoutineExercise } from '@/lib/database.types';
import { toISODate } from '@/lib/dates';
import { db, steps } from '@/lib/db';
import { ALL_EXERCISES, cleanSet, emptySet, isValidSet, kindOf, type PlanSet } from '@/lib/exercises';
import { targetFor, total, withMacros, type Body, type FoodItem, type FoodProfile } from '@/lib/food';
import { DEFAULT_CURRENCY, minorDigits } from '@/lib/money';
import { spreadOverDay } from '@/lib/smoke-times';
import { packsLeft, type CigPack } from '@/providers/cigarette-provider';
import { displayCategory, type Category } from '@/providers/finance-provider';
import { originOf, readStoredSession, type Routine } from '@/providers/session-provider';

/**
 * Applies Claude's edits by the same rules as the app's own screens. The relay (relay/src/tools.js) has checked
 * the shape of the arguments; everything that depends on the data is checked here, since the app may have moved on.
 * A handler throws to refuse: its transaction is rolled back and Claude is told why.
 */
export type Edit = { id: string; tool: string; args: any; summary: string };

type Value = string | number | null;
type Row = Record<string, any>;

const one = (d: SQLiteDatabase, sql: string, params: Value[] = []) => d.getFirstAsync<Row>(sql, params);
const all = (d: SQLiteDatabase, sql: string, params: Value[] = []) => d.getAllAsync<Row>(sql, params);

async function insert(d: SQLiteDatabase, table: string, row: Record<string, Value | undefined>) {
  const id = Crypto.randomUUID();
  const full: Record<string, Value | undefined> = { id, ...row };
  const cols = Object.keys(full);
  await d.runAsync(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    cols.map((c) => full[c] ?? null)
  );
  return id;
}

/** Updates only the given fields; refuses when the row is gone. */
async function update(d: SQLiteDatabase, table: string, id: string, fields: Record<string, Value | undefined>, gone: string) {
  const cols = Object.keys(fields).filter((c) => fields[c] !== undefined);
  if (!cols.length) return;
  const { changes } = await d.runAsync(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => fields[c]!), id]);
  if (!changes) throw new Error(gone);
}

async function remove(d: SQLiteDatabase, table: string, id: string, gone: string) {
  const { changes } = await d.runAsync(`DELETE FROM ${table} WHERE id = ?`, [id]);
  if (!changes) throw new Error(gone);
}

const text = (v: string | null | undefined) => v?.trim() || null;
/** For updates: undefined leaves the field alone, empty clears it. */
const textOr = (v: string | null | undefined) => (v === undefined ? undefined : text(v));

/** Local "YYYY-MM-DDTHH:MM" (or date + time) as a stored UTC moment. */
function moment(date: string, time: string) {
  const [y, m, day, h, min] = `${date}T${time}`.split(/[-T:]/).map(Number);
  const at = new Date(y, m - 1, day, h, min);
  if (at.getTime() > Date.now() + 60_000) throw new Error('That moment is in the future.');
  return at;
}
const momentOf = (at: string) => moment(at.slice(0, 10), at.slice(11, 16)).toISOString();

// ---- Finding things by id or name ----------------------------------------------------------------

/** An id, or a name when the thing was itself added by an edit still waiting at the time. */
function pick<T extends { id: string; name: string }>(list: T[], wanted: string, what: string): T {
  const key = wanted.trim().toLowerCase();
  const hit = list.find((x) => x.id === wanted) ?? list.find((x) => x.name.toLowerCase() === key);
  if (hit) return hit;
  const leaf = list.filter((x) => x.name.split(' · ').at(-1)!.toLowerCase() === key);
  if (leaf.length === 1) return leaf[0];
  throw new Error(`No ${what} “${wanted}” in the app.`);
}

async function categoryId(d: SQLiteDatabase, wanted: string | null | undefined) {
  if (wanted === undefined || wanted === null) return wanted;
  const categories = (await all(d, 'SELECT * FROM categories ORDER BY created_at')) as Category[];
  return pick(categories.map((c) => ({ id: c.id, name: displayCategory(categories, c.id)!.name })), wanted, 'category').id;
}
const person = async (d: SQLiteDatabase, wanted: string) => pick((await all(d, 'SELECT id, name FROM people')) as { id: string; name: string }[], wanted, 'person').id;
const bill = async (d: SQLiteDatabase, wanted: string) =>
  pick((await all(d, 'SELECT * FROM bills WHERE active = 1')) as (Row & { id: string; name: string })[], wanted, 'bill');
const routine = async (d: SQLiteDatabase, wanted: string) =>
  pick(
    (await all(d, 'SELECT * FROM routines')).map((r) => ({ ...r, exercises: JSON.parse(r.exercises || '[]') })) as unknown as Routine[],
    wanted,
    'routine'
  );

async function accountId(d: SQLiteDatabase, pot: string) {
  const row = await one(d, 'SELECT id FROM accounts WHERE kind = ?', [pot]);
  if (!row) throw new Error('Account not found.');
  return row.id as string;
}

/** 12.5 → 12500 millimes. */
async function minor(d: SQLiteDatabase, amount: number) {
  const currency = (await one(d, 'SELECT currency FROM accounts LIMIT 1'))?.currency ?? DEFAULT_CURRENCY;
  const digits = minorDigits(currency);
  const value = Math.round(amount * 10 ** digits);
  if (!(value > 0) || Math.abs(value - amount * 10 ** digits) > 1e-3) throw new Error(`Amounts need to be above 0 with at most ${digits} decimals.`);
  return value;
}

// ---- Cigarettes ------------------------------------------------------------------------------------

async function packs(d: SQLiteDatabase) {
  const [list, use, loose] = await Promise.all([
    all(d, 'SELECT * FROM cig_packs'),
    all(d, 'SELECT * FROM cig_pack_use'),
    all(d, 'SELECT * FROM cig_loose_use'),
  ]);
  return packsLeft(list as CigPack[], new Map(use.map((u) => [u.pack_id, u.smoked])), new Map(loose.map((u) => [u.brand, u.smoked])));
}

async function needStock(d: SQLiteDatabase, brand: string, count: number) {
  const left = Math.max(0, (await one(d, 'SELECT left_count FROM cig_stock WHERE brand = ?', [brand]))?.left_count ?? 0);
  if (left < count) throw new Error(`Only ${left} ${brandById(brand).name} left in the stash.`);
}

const LATER = 'Logged later';

// ---- Gym -------------------------------------------------------------------------------------------

async function exerciseKinds(d: SQLiteDatabase) {
  const custom = await all(d, 'SELECT name, kind FROM custom_exercises');
  const used = await all(d, 'SELECT DISTINCT exercise AS name FROM workout_sets');
  return {
    kinds: new Map<string, ExerciseKind>(custom.map((c) => [c.name.toLowerCase(), c.kind])),
    names: new Map([...used, ...custom, ...ALL_EXERCISES.map((name) => ({ name }))].map((x) => [x.name.toLowerCase(), x.name as string])),
  };
}

type ExerciseIn = { name: string; kind?: ExerciseKind; note?: string; optional?: boolean; sets: Row[] };

/** Exercises as the app stores them: known names keep their spelling, a new one remembers how it's logged. */
async function readExercises(d: SQLiteDatabase, list: ExerciseIn[]) {
  const { kinds, names } = await exerciseKinds(d);
  const out: { name: string; kind: ExerciseKind; note?: string; optional?: boolean; sets: PlanSet[] }[] = [];
  for (const e of list) {
    const key = e.name.trim().toLowerCase();
    const name = names.get(key) ?? e.name.trim();
    if (!names.has(key) && e.kind) {
      await d.runAsync('INSERT INTO custom_exercises (name, kind) VALUES (?, ?)', [name, e.kind]);
      kinds.set(key, e.kind);
    }
    names.set(key, name);
    const kind = kindOf(name, kinds);
    const sets = e.sets.flatMap((s) => {
      const set = cleanSet(
        { ...emptySet(), type: s.type ?? 'working', weight: s.weight_kg ?? null, reps: s.reps ?? null, seconds: s.seconds ?? null, speed: s.speed_kmh ?? null, incline: s.incline ?? null },
        kind
      );
      if (!isValidSet(set, kind)) throw new Error(`Each set of ${name} needs ${kind === 'cardio' || kind === 'timed' ? 'seconds' : 'reps'}.`);
      return Array.from({ length: s.repeat ?? 1 }, () => ({ ...set }));
    });
    out.push({ name, kind, note: e.note, optional: e.optional, sets });
  }
  return out;
}

async function insertSets(d: SQLiteDatabase, workoutId: string, exercises: Awaited<ReturnType<typeof readExercises>>) {
  let position = 0;
  for (const e of exercises)
    for (const s of e.sets)
      await insert(d, 'workout_sets', {
        workout_id: workoutId,
        exercise: e.name,
        position: position++,
        weight_kg: s.weight,
        reps: s.reps,
        duration_s: s.seconds,
        speed_kmh: s.speed,
        incline: s.incline,
        distance_km: s.distance,
        set_type: s.type,
      });
}

// ---- Tools -----------------------------------------------------------------------------------------

type Tool = {
  /** Every area the edit needs; refused when one is switched off. */
  areas: (args: any) => Area[];
  run: (d: SQLiteDatabase, args: any) => Promise<void>;
};
const only = (area: Area) => () => [area];

const NO_ENTRY = 'That entry no longer exists.';

/** Money tied to a person's tab is only ever deleted or recorded again, like in the app. */
async function entry(d: SQLiteDatabase, id: string) {
  const row = await one(d, 'SELECT t.*, a.kind AS pot FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.id = ?', [id]);
  if (!row) throw new Error(NO_ENTRY);
  return row;
}

const TOOLS: Record<string, Tool> = {
  log_cigarettes: {
    areas: only('smoking'),
    run: async (d, a) => {
      if (a.from_stash) {
        await needStock(d, a.brand, a.count);
        if (a.pack_id) {
          const left = (await packs(d)).find((p) => p.pack.id === a.pack_id)?.left ?? 0;
          if (left < a.count) throw new Error(`Only ${left} left in that pack.`);
        }
      }
      const times = a.time ? [moment(a.date, a.time).toISOString()] : spreadOverDay(a.date, a.count);
      for (const smoked_at of times)
        await insert(d, 'cig_smokes', { brand: a.brand, smoked_at, note: text(a.note) ?? LATER, pack_id: a.pack_id, from_stash: a.from_stash ? 1 : 0 });
    },
  },
  update_cigarette: {
    areas: only('smoking'),
    run: async (d, a) => {
      const smoke = await one(d, 'SELECT * FROM cig_smokes WHERE id = ? AND given_item IS NULL', [a.id]);
      if (!smoke) throw new Error('That cigarette is no longer in the log.');
      const brand = a.brand ?? smoke.brand;
      const fromStash = a.from_stash ?? !!smoke.from_stash;
      if (fromStash && (!smoke.from_stash || brand !== smoke.brand)) await needStock(d, brand, 1);
      await update(
        d,
        'cig_smokes',
        a.id,
        {
          brand,
          from_stash: fromStash ? 1 : 0,
          pack_id: fromStash && brand === smoke.brand ? smoke.pack_id : null,
          smoked_at: a.at ? momentOf(a.at) : undefined,
          note: textOr(a.note),
        },
        'That cigarette is no longer in the log.'
      );
    },
  },
  delete_cigarettes: {
    areas: only('smoking'),
    run: async (d, a) => {
      for (const id of a.ids) await d.runAsync('DELETE FROM cig_smokes WHERE id = ? AND given_item IS NULL', [id]);
    },
  },
  add_packs: {
    areas: only('smoking'),
    run: async (d, a) => {
      await insert(d, 'cig_packs', { brand: a.brand, packs: a.packs, cigarettes: a.packs * a.per_pack, bought_on: a.date });
    },
  },
  set_pack_left: {
    areas: only('smoking'),
    run: async (d, a) => {
      const p = (await packs(d)).find((x) => x.pack.id === a.pack_id);
      if (!p) throw new Error('That pack no longer exists.');
      const missing = p.left - a.left;
      if (missing < 0) throw new Error(`That pack only has ${p.left} left. Add another pack, or delete cigarettes logged by mistake.`);
      if (!missing) return;
      for (const smoked_at of spreadOverDay(a.date, missing))
        await insert(d, 'cig_smokes', { brand: p.pack.brand, smoked_at, note: LATER, pack_id: a.pack_id, from_stash: 1 });
    },
  },
  delete_pack: {
    areas: only('smoking'),
    run: async (d, a) => {
      const p = (await packs(d)).find((x) => x.pack.id === a.pack_id);
      if (!p) throw new Error('That pack no longer exists.');
      if (p.pack.transaction_id) throw new Error('That pack came with a payment: delete the payment instead.');
      if (p.used) throw new Error(`${p.used} cigarettes were already smoked from that pack.`);
      await remove(d, 'cig_packs', a.pack_id, 'That pack no longer exists.');
    },
  },

  add_payment: {
    areas: (a) => ['money', ...(a.cigarettes ? (['smoking'] as const) : []), ...(a.chip_ins?.length ? (['people'] as const) : [])],
    run: async (d, a) => {
      const account = await accountId(d, a.pot);
      const amount = await minor(d, a.amount);
      const settles = a.bill ? await bill(d, a.bill) : null;
      const note = text(a.note);
      const id = await insert(d, 'transactions', {
        account_id: account,
        kind: 'expense',
        amount_cents: -amount,
        category_id: (await categoryId(d, a.category)) ?? settles?.category_id,
        note,
        occurred_on: a.date,
        bill_id: settles?.id,
      });
      const chipNote = (note ? `Chipped in · ${note}` : 'Chipped in').slice(0, 280);
      for (const c of a.chip_ins ?? []) {
        const who = await person(d, c.person);
        const value = await minor(d, c.amount);
        const income = await insert(d, 'transactions', { account_id: account, kind: 'income', amount_cents: value, person_id: who, note: chipNote, occurred_on: a.date });
        await insert(d, 'person_items', { person_id: who, kind: 'money', amount: -value, note: chipNote, occurred_on: a.date, transaction_id: income, paid_for: id });
      }
      if (a.cigarettes) {
        const c = a.cigarettes;
        await insert(d, 'cig_packs', {
          transaction_id: id,
          brand: c.brand,
          packs: c.packs,
          cigarettes: c.packs * c.per_pack,
          price_cents: amount,
          place: text(c.place),
          bought_on: a.date,
        });
      }
    },
  },
  add_income: {
    areas: only('money'),
    run: async (d, a) => {
      await insert(d, 'transactions', { account_id: await accountId(d, a.pot), kind: 'income', amount_cents: await minor(d, a.amount), note: text(a.note), occurred_on: a.date });
    },
  },
  move_money: {
    areas: only('money'),
    run: async (d, a) => {
      await steps.move_money(d, { amount: await minor(d, a.amount), from_pot: a.from_pot, to_pot: a.to_pot, note: text(a.note), occurred_on: a.date });
    },
  },
  update_entry: {
    areas: only('money'),
    run: async (d, a) => {
      const e = await entry(d, a.id);
      if (e.person_id || (await one(d, 'SELECT 1 FROM person_items WHERE transaction_id = ?', [a.id])))
        throw new Error('That money is on someone’s tab: delete it and record it again.');
      const amount = a.amount === undefined ? Math.abs(e.amount_cents) : await minor(d, a.amount);
      if (e.kind === 'transfer') {
        if (a.category !== undefined) throw new Error('A move between pots has no category.');
        const to = await one(d, 'SELECT a.kind AS pot FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.transfer_id = ? AND t.amount_cents > 0', [e.transfer_id]);
        await steps.update_transfer(d, {
          transfer: e.transfer_id,
          amount,
          from_pot: a.pot ?? e.pot,
          to_pot: a.to_pot ?? to?.pot,
          note: a.note === undefined ? e.note : text(a.note),
          occurred_on: a.date ?? e.occurred_on,
        });
        return;
      }
      if (a.to_pot) throw new Error('Only a move between pots has a destination.');
      if (a.category && e.kind === 'income') throw new Error('Income has no category.');
      await update(
        d,
        'transactions',
        a.id,
        {
          amount_cents: e.kind === 'expense' ? -amount : amount,
          account_id: a.pot ? await accountId(d, a.pot) : undefined,
          category_id: await categoryId(d, a.category),
          note: textOr(a.note),
          occurred_on: a.date,
        },
        NO_ENTRY
      );
    },
  },
  delete_entries: {
    areas: only('money'),
    run: async (d, a) => {
      for (const id of a.ids) {
        const e = await one(d, 'SELECT * FROM transactions WHERE id = ?', [id]);
        if (!e) continue; // Already gone, e.g. a chip-in deleted with its payment just before.
        if (e.transfer_id) await d.runAsync('DELETE FROM transactions WHERE transfer_id = ?', [e.transfer_id]);
        else {
          // Chip-ins toward this payment go with it.
          for (const c of await all(d, 'SELECT transaction_id FROM person_items WHERE paid_for = ? AND transaction_id IS NOT NULL', [id]))
            await d.runAsync('DELETE FROM transactions WHERE id = ?', [c.transaction_id]);
          await d.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
        }
      }
    },
  },

  add_category: {
    areas: only('money'),
    run: async (d, a) => {
      const categories = (await all(d, 'SELECT * FROM categories')) as Category[];
      const parentId = await categoryId(d, a.parent);
      const parent = categories.find((c) => c.id === parentId);
      if (parent?.parent_id) throw new Error('Subcategories can’t have subcategories.');
      const used = new Set(categories.filter((c) => !c.parent_id).map((c) => c.color_slot));
      const slot = parent ? parent.color_slot : ([1, 2, 3, 4, 5, 6, 7, 8].find((s) => !used.has(s)) ?? null);
      await insert(d, 'categories', { name: a.name.trim(), icon: a.icon, color_slot: slot, parent_id: parent?.id });
    },
  },
  update_category: {
    areas: only('money'),
    run: async (d, a) => update(d, 'categories', (await categoryId(d, a.category))!, { name: a.name?.trim(), icon: a.icon }, 'That category no longer exists.'),
  },
  delete_category: {
    areas: only('money'),
    run: async (d, a) => {
      await steps.delete_category(d, { id: (await categoryId(d, a.category))! });
    },
  },

  add_bill: {
    areas: only('money'),
    run: async (d, a) => {
      await insert(d, 'bills', {
        name: a.name.trim(),
        amount_cents: await minor(d, a.amount),
        due_day: a.due_day,
        pot: a.pot,
        category_id: await categoryId(d, a.category),
        repeat: a.repeat,
        once_month: a.repeat === 'once' ? a.month : null,
      });
    },
  },
  update_bill: {
    areas: only('money'),
    run: async (d, a) => {
      const b = await bill(d, a.bill);
      const repeat = a.repeat ?? b.repeat;
      await update(
        d,
        'bills',
        b.id,
        {
          name: a.name?.trim(),
          amount_cents: a.amount === undefined ? undefined : await minor(d, a.amount),
          due_day: a.due_day,
          pot: a.pot,
          category_id: await categoryId(d, a.category),
          repeat,
          once_month: repeat === 'once' ? (a.month ?? b.once_month) : null,
        },
        'That bill no longer exists.'
      );
    },
  },
  // Like in the app: payments that settled the bill keep their link.
  set_month_start: {
    areas: only('money'),
    run: async (d, a) => {
      await d.runAsync(
        'INSERT INTO month_starts (month, starts_on, asked_on) VALUES (?, ?, ?) ON CONFLICT (month) DO UPDATE SET starts_on = excluded.starts_on, asked_on = excluded.asked_on',
        [a.month, a.starts_on, toISODate(new Date())]
      );
    },
  },
  delete_bill: { areas: only('money'), run: async (d, a) => update(d, 'bills', (await bill(d, a.bill)).id, { active: 0 }, 'That bill no longer exists.') },

  add_person: {
    areas: only('people'),
    run: async (d, a) => {
      await insert(d, 'people', { name: a.name.trim(), emoji: a.emoji });
    },
  },
  update_person: {
    areas: only('people'),
    run: async (d, a) => update(d, 'people', await person(d, a.person), { name: a.name?.trim(), emoji: a.emoji }, 'That person no longer exists.'),
  },
  delete_person: {
    areas: () => ['people', 'money', 'smoking'],
    run: async (d, a) => {
      const id = await person(d, a.person);
      for (const i of await all(d, 'SELECT transaction_id FROM person_items WHERE person_id = ? AND transaction_id IS NOT NULL', [id]))
        await d.runAsync('DELETE FROM transactions WHERE id = ?', [i.transaction_id]);
      await remove(d, 'people', id, 'That person no longer exists.');
    },
  },
  record_with_person: {
    areas: (a) => ['people', ...(a.pot || a.category ? (['money'] as const) : []), ...(a.brand ? (['smoking'] as const) : [])],
    run: async (d, a) => {
      const who = await person(d, a.person);
      const gave = a.direction === 'gave';
      const note = text(a.note);
      if (a.kind === 'money') {
        const value = await minor(d, a.amount);
        const category = gave ? await categoryId(d, a.category) : null;
        const transaction = a.pot
          ? await insert(d, 'transactions', {
              account_id: await accountId(d, a.pot),
              kind: gave ? 'expense' : 'income',
              amount_cents: gave ? -value : value,
              // A gift is real spending / income; a loan or repayment isn't.
              person_id: a.gift ? null : who,
              category_id: category,
              note,
              occurred_on: a.date,
            })
          : null;
        await insert(d, 'person_items', {
          person_id: who,
          kind: 'money',
          amount: gave ? value : -value,
          gift: a.gift ? 1 : 0,
          note,
          occurred_on: a.date,
          transaction_id: transaction,
          category_id: category,
        });
        return;
      }
      if (gave && a.brand) await needStock(d, a.brand, a.amount);
      const item = await insert(d, 'person_items', {
        person_id: who,
        kind: 'cigarettes',
        amount: gave ? a.amount : -a.amount,
        gift: a.gift ? 1 : 0,
        brand: a.brand,
        note,
        occurred_on: a.date,
      });
      if (gave && a.brand) {
        const [y, m, day] = a.date.split('-').map(Number);
        const at = new Date(Math.min(new Date(y, m - 1, day, 12).getTime(), Date.now())).toISOString();
        for (let i = 0; i < a.amount; i++) await insert(d, 'cig_smokes', { brand: a.brand, smoked_at: at, from_stash: 1, given_item: item, note });
      }
      if (!gave && a.to_stash && a.brand) await insert(d, 'cig_packs', { brand: a.brand, packs: 1, cigarettes: a.amount, bought_on: a.date, place: 'From a friend' });
    },
  },
  delete_person_item: {
    areas: only('people'),
    run: async (d, a) => {
      const item = await one(d, 'SELECT * FROM person_items WHERE id = ?', [a.id]);
      if (!item) throw new Error('That line no longer exists.');
      if (item.transaction_id) await d.runAsync('DELETE FROM transactions WHERE id = ?', [item.transaction_id]);
      else await d.runAsync('DELETE FROM person_items WHERE id = ?', [a.id]);
    },
  },

  log_gym_visit: {
    areas: only('gym'),
    run: async (d, a) => {
      await insert(d, 'gym_visits', { visited_at: moment(a.date, a.time).toISOString(), workout: text(a.workout), note: text(a.note) });
    },
  },
  update_gym_visit: {
    areas: only('gym'),
    run: async (d, a) =>
      update(d, 'gym_visits', a.id, { visited_at: a.at ? momentOf(a.at) : undefined, workout: textOr(a.workout), note: textOr(a.note) }, 'That visit no longer exists.'),
  },
  delete_gym_visit: { areas: only('gym'), run: async (d, a) => remove(d, 'gym_visits', a.id, 'That visit no longer exists.') },
  log_workout: {
    areas: only('gym'),
    run: async (d, a) => {
      const from = a.routine ? await routine(d, a.routine) : undefined;
      const exercises = await readExercises(d, a.exercises);
      const start = moment(a.date, a.time);
      const name = text(a.name) ?? from?.name ?? null;
      const id = await insert(d, 'workouts', {
        performed_at: start.toISOString(),
        ended_at: new Date(start.getTime() + a.minutes * 60_000).toISOString(),
        name,
        note: text(a.note),
        routine_id: from?.id,
        origin: originOf(from, exercises.map((e) => e.name)),
      });
      await insertSets(d, id, exercises);
      // A workout means you were there: check in, unless that day already has a visit.
      const visits = await all(d, 'SELECT visited_at FROM gym_visits');
      if (!visits.some((v) => toISODate(new Date(v.visited_at)) === a.date)) await insert(d, 'gym_visits', { visited_at: start.toISOString(), workout: name });
    },
  },
  // The session provider sees the saved workout on its next refresh, and closes the session.
  finish_workout: {
    areas: only('gym'),
    run: async (d, a) => {
      const s = await readStoredSession();
      if (!s || (await one(d, 'SELECT 1 FROM workouts WHERE performed_at = ?', [s.startedAt]))) throw new Error('No workout is in progress any more.');
      const { kinds } = await exerciseKinds(d);
      const exercises = s.exercises
        .map((e) => {
          const kind = kindOf(e.name, kinds);
          const rest = a.unfinished === 'as_planned' && !e.skipped ? e.plan.slice(e.sets.length) : [];
          return { name: e.name, kind, sets: [...e.sets, ...rest].map((x) => cleanSet(x, kind)).filter((x) => isValidSet(x, kind)) };
        })
        .filter((e) => e.sets.length);
      if (!exercises.length) throw new Error('No sets are logged in it. Say whether they were done as planned.');
      const start = Date.parse(s.startedAt);
      // Never shorter than the sets logged on the spot, never into the future.
      const last = Math.max(start, ...s.exercises.flatMap((e) => e.sets.map((x) => Date.parse(x.at))));
      const end = Math.min(Date.now(), a.minutes ? Math.max(start + a.minutes * 60_000, last) : Date.now());
      const used = s.routineId && (await one(d, 'SELECT * FROM routines WHERE id = ?', [s.routineId]));
      const from = used ? ({ ...used, exercises: JSON.parse(used.exercises || '[]') } as unknown as Routine) : undefined;
      const id = await insert(d, 'workouts', {
        performed_at: s.startedAt,
        ended_at: new Date(end).toISOString(),
        name: s.name,
        note: text(s.note),
        routine_id: from?.id,
        origin: originOf(from, exercises.map((e) => e.name)),
      });
      await insertSets(d, id, exercises);
    },
  },
  update_workout: {
    areas: only('gym'),
    run: async (d, a) => {
      const gone = 'That workout no longer exists.';
      const w = await one(d, 'SELECT * FROM workouts WHERE id = ?', [a.id]);
      if (!w) throw new Error(gone);
      const from = a.routine ? await routine(d, a.routine) : w.routine_id ? await routine(d, w.routine_id) : undefined;
      const start = a.at ? new Date(momentOf(a.at)) : new Date(w.performed_at);
      const length = a.minutes ? a.minutes * 60_000 : w.ended_at ? Date.parse(w.ended_at) - Date.parse(w.performed_at) : null;
      const exercises = a.exercises ? await readExercises(d, a.exercises) : null;
      const names = exercises?.map((e) => e.name) ?? (await all(d, 'SELECT DISTINCT exercise FROM workout_sets WHERE workout_id = ?', [a.id])).map((s) => s.exercise);
      await update(
        d,
        'workouts',
        a.id,
        {
          performed_at: start.toISOString(),
          ended_at: length === null ? null : new Date(start.getTime() + length).toISOString(),
          name: textOr(a.name),
          note: textOr(a.note),
          routine_id: from?.id ?? null,
          origin: originOf(from, names),
        },
        gone
      );
      if (exercises) {
        await d.runAsync('DELETE FROM workout_sets WHERE workout_id = ?', [a.id]);
        await insertSets(d, a.id, exercises);
      }
    },
  },
  delete_workout: { areas: only('gym'), run: async (d, a) => remove(d, 'workouts', a.id, 'That workout no longer exists.') },
  save_routine: {
    areas: only('gym'),
    run: async (d, a) => {
      const existing = a.routine ? await routine(d, a.routine) : null;
      const exercises = a.exercises
        ? JSON.stringify(
            (await readExercises(d, a.exercises)).map(
              (e): RoutineExercise => ({ name: e.name, plan: e.sets.map((s) => ({ ...s, distance: null })), note: text(e.note) ?? undefined, optional: e.optional || undefined })
            )
          )
        : undefined;
      if (existing) return update(d, 'routines', existing.id, { name: a.name?.trim(), emoji: a.emoji, exercises }, 'That routine no longer exists.');
      const position = (await one(d, 'SELECT count(*) AS n FROM routines'))?.n ?? 0;
      await insert(d, 'routines', { name: a.name.trim(), emoji: a.emoji ?? '🏋️', exercises, position });
    },
  },
  delete_routine: { areas: only('gym'), run: async (d, a) => remove(d, 'routines', (await routine(d, a.routine)).id, 'That routine no longer exists.') },

  log_meal: {
    areas: only('food'),
    run: async (d, a) => {
      await insert(d, 'meals', { ...mealFields(a), eaten_at: moment(a.date, a.time).toISOString(), kind: a.kind, name: a.name.trim(), source: 'claude' });
    },
  },
  update_meal: {
    areas: only('food'),
    run: async (d, a) => {
      // New amounts after the fact come from the person, so they count as their correction.
      await update(d, 'meals', a.id, { ...mealFields(a), corrected: a.items ? 1 : undefined, eaten_at: a.at && momentOf(a.at), kind: a.kind, name: a.name?.trim() }, 'That meal no longer exists.');
    },
  },
  delete_meals: {
    areas: only('food'),
    run: async (d, a) => {
      for (const id of a.ids) await remove(d, 'meals', id, 'One of those meals no longer exists.');
    },
  },
  set_food_goal: {
    areas: only('food'),
    run: async (d, a) => {
      const now = (await one(d, 'SELECT * FROM food_profile')) as FoodProfile | null;
      const body = { ...now, ...a.body } as Body;
      if (!(['sex', 'birth_year', 'height_cm', 'weight_kg', 'activity', 'goal'] as const).every((k) => body[k])) throw new Error('Some details are still missing.');
      const target = a.kcal ? withMacros(a.kcal, body) : targetFor(body);
      const row = { sex: body.sex, birth_year: body.birth_year, height_cm: body.height_cm, weight_kg: body.weight_kg, activity: body.activity, goal: body.goal, ...target };
      const cols = Object.keys(row);
      await d.runAsync(`INSERT OR REPLACE INTO food_profile (id, ${cols.join(', ')}) VALUES (1, ${cols.map(() => '?').join(', ')})`, Object.values(row));
    },
  },

  mark_prayers: {
    areas: only('prayer'),
    run: async (d, a) => {
      for (const p of a.prayers) {
        if (p.status === 'clear') await d.runAsync('DELETE FROM prayer_logs WHERE day = ? AND prayer = ?', [p.date, p.prayer]);
        else
          await d.runAsync('INSERT INTO prayer_logs (day, prayer, status) VALUES (?, ?, ?) ON CONFLICT (day, prayer) DO UPDATE SET status = excluded.status', [p.date, p.prayer, p.status]);
      }
    },
  },
};

/** A meal's totals always come from its items, so the two can't disagree. */
function mealFields(a: any): Record<string, Value | undefined> {
  const items: FoodItem[] | undefined = a.items?.map((i: any) => ({ name: i.name.trim(), grams: i.grams, kcal: i.kcal, protein: i.protein_g, carbs: i.carbs_g, fat: i.fat_g }));
  return { ...(items && { ...total(items), items: JSON.stringify(items) }), kcal_low: a.kcal_low, kcal_high: a.kcal_high, note: textOr(a.assumptions), icon: a.icon };
}

function explain(message: string) {
  if (/UNIQUE/i.test(message)) return 'There is already one with that name.';
  if (/constraint/i.test(message)) return `The app doesn’t accept those values (${message}).`;
  return message;
}

/** Applies one edit, all or nothing. Throws with a reason Claude can pass on. */
export async function applyEdit(edit: Edit, shared: Area[]) {
  const tool = Object.hasOwn(TOOLS, edit.tool ?? '') ? TOOLS[edit.tool] : undefined;
  if (!tool) throw new Error('This version of the app doesn’t know that kind of edit. Close and reopen it to update.');
  const off = tool.areas(edit.args).filter((a) => !shared.includes(a));
  if (off.length) throw new Error(`Switched off in Settings: ${off.join(', ')}.`);
  try {
    await db.claudeEdit(edit.id, (d) => tool.run(d, edit.args));
  } catch (e) {
    throw new Error(explain(e instanceof Error ? e.message : String(e)));
  }
}
