import { db } from '@/lib/db';
import { cloud } from '@/lib/supabase';

// Copy order respects foreign keys. user_id is dropped: each local database belongs to one person.
const TABLES = ['accounts', 'categories', 'transactions', 'cig_packs', 'cig_smokes', 'gym_visits', 'prayer_logs', 'workouts', 'workout_sets'] as const;
// Tables that hold things the person entered (accounts/categories are seeded for every new profile).
const USER_TABLES = TABLES.filter((t) => t !== 'accounts' && t !== 'categories');
const PAGE = 1000;

/**
 * Copies everything the signed-in cloud user has into the open profile database.
 * Never overwrites a profile that already holds entries, and never empties it when the cloud has nothing:
 * in both cases the local data is kept and nothing is imported. Otherwise the swap is a single transaction.
 */
export async function importFromCloud(): Promise<Record<string, number>> {
  if (!cloud) throw new Error('Cloud import is not configured.');
  const none = Object.fromEntries(TABLES.map((t) => [t, 0]));

  for (const table of USER_TABLES) if ((await db.count(table)) > 0) return none;

  const data: Record<string, Record<string, unknown>[]> = {};
  for (const table of TABLES) {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await cloud.from(table).select('*').order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(`Couldn't download ${table}: ${error.message}`);
      rows.push(...(page as Record<string, unknown>[]).map(({ user_id: _, ...r }) => r));
      if (!page || page.length < PAGE) break;
    }
    data[table] = rows;
  }

  // An empty cloud account would leave the profile without its pots: keep the fresh local defaults instead.
  if (data.accounts.length === 0) return none;

  await db.replaceAll(TABLES, data);
  return Object.fromEntries(TABLES.map((t) => [t, data[t].length]));
}
