import { openDatabaseAsync, type SQLiteBindValue, type SQLiteDatabase } from 'expo-sqlite';

import { MIGRATIONS } from '@/lib/db/schema';

// All data lives in one SQLite file on this device (OPFS in the browser). Nothing leaves the device.

let opening: Promise<SQLiteDatabase> | null = null;

async function open() {
  const db = await openDatabaseAsync('jibi.db');
  await db.execAsync('pragma foreign_keys = on;');
  const row = await db.getFirstAsync<{ user_version: number }>('pragma user_version');
  for (let v = row?.user_version ?? 0; v < MIGRATIONS.length; v++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[v]);
      await db.execAsync(`pragma user_version = ${v + 1}`);
    });
  }
  return db;
}

/** The shared connection, opened and migrated on first use. */
export function getDb() {
  opening ??= open().catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

// The signed-in profile; set by AuthProvider. Plays the role auth.uid() had on the server.
let userId: string | null = null;

export function setCurrentUser(id: string | null) {
  userId = id;
}

export function uid() {
  if (!userId) throw new Error('Not signed in.');
  return userId;
}

export async function all<T>(sql: string, ...params: SQLiteBindValue[]) {
  return (await getDb()).getAllAsync<T>(sql, params);
}

export async function first<T>(sql: string, ...params: SQLiteBindValue[]) {
  return (await getDb()).getFirstAsync<T>(sql, params);
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `task` in a transaction. Writes are queued one after another: SQLite transactions don't nest,
 * and expo-sqlite's web build has no exclusive transactions.
 */
export function write<T>(task: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const db = await getDb();
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
    return result;
  });
  queue = next.catch(() => {});
  return next;
}

/** Runs a write and turns failures into a message for the UI (null = success), like the old `{ error }` results. */
export async function attempt(task: () => Promise<unknown>): Promise<string | null> {
  try {
    await task();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
