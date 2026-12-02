import { randomUUID } from 'expo-crypto';
import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import { uid, write } from '@/lib/db/client';

// Undo/redo log. Every change to transactions and categories goes through a Tracker, which stores
// before/after snapshots in `history`. Everything one `tracked()` call changes shares a group_id,
// so it is undone or redone as one action (both legs of a move, a category plus the payments it un-sorts).

type Table = 'transactions' | 'categories';
type Row = Record<string, SQLiteBindValue>;

export type Tracker = {
  /** Inserts a row for the signed-in profile and returns its id. */
  insert: (table: Table, values: Row) => Promise<string>;
  /** Updates every row of the profile where `column = value`. */
  update: (table: Table, where: [column: string, value: SQLiteBindValue], values: Row) => Promise<number>;
  /** Deletes every row of the profile where `column = value`. */
  remove: (table: Table, where: [column: string, value: SQLiteBindValue]) => Promise<number>;
  /** Untracked statement in the same transaction (for tables outside undo, e.g. cig_packs). */
  exec: (sql: string, ...params: SQLiteBindValue[]) => Promise<void>;
};

// Column names below always come from this file's callers (code), never from user input; values are bound.

async function select(db: SQLiteDatabase, table: Table, column: string, value: SQLiteBindValue) {
  return db.getAllAsync<Row>(`select * from ${table} where user_id = ? and ${column} = ?`, uid(), value);
}

async function log(db: SQLiteDatabase, group: number, op: string, table: Table, id: unknown, before: Row | null, after: Row | null) {
  await db.runAsync(
    'insert into history (user_id, group_id, op, table_name, row_id, old_row, new_row) values (?, ?, ?, ?, ?, ?, ?)',
    uid(),
    group,
    op,
    table,
    String(id),
    before && JSON.stringify(before),
    after && JSON.stringify(after)
  );
}

/** Runs `task` as one undoable action. */
export function tracked(task: (t: Tracker) => Promise<void>) {
  return write(async (db) => {
    const user = uid();
    const next = await db.getFirstAsync<{ g: number }>('select coalesce(max(group_id), 0) + 1 as g from history');
    const group = next?.g ?? 1;
    // A fresh action makes previously undone actions un-redoable (normal undo-stack behaviour).
    await db.runAsync('delete from history where user_id = ? and undone = 1', user);

    await task({
      insert: async (table, values) => {
        const row: Row = { id: randomUUID(), ...values, user_id: user };
        const cols = Object.keys(row);
        await db.runAsync(
          `insert into ${table} (${cols.join(', ')}) values (${cols.map(() => '?').join(', ')})`,
          cols.map((c) => row[c])
        );
        const [after] = await select(db, table, 'id', row.id);
        await log(db, group, 'insert', table, row.id, null, after);
        return String(row.id);
      },
      update: async (table, [column, value], values) => {
        const before = await select(db, table, column, value);
        const cols = Object.keys(values);
        for (const b of before) {
          await db.runAsync(`update ${table} set ${cols.map((c) => `${c} = ?`).join(', ')} where id = ?`, [
            ...cols.map((c) => values[c]),
            b.id,
          ]);
          const [after] = await select(db, table, 'id', b.id);
          await log(db, group, 'update', table, b.id, b, after);
        }
        return before.length;
      },
      remove: async (table, [column, value]) => {
        const before = await select(db, table, column, value);
        for (const b of before) {
          await db.runAsync(`delete from ${table} where id = ?`, b.id);
          await log(db, group, 'delete', table, b.id, b, null);
        }
        return before.length;
      },
      exec: async (sql, ...params) => {
        await db.runAsync(sql, params);
      },
    });
  });
}

type HistoryRow = { id: number; op: string; table_name: Table; row_id: string; old_row: string | null; new_row: string | null };

/** Writes a snapshot back: inserts the row, or overwrites it if it still exists. */
async function put(db: SQLiteDatabase, table: Table, json: string | null) {
  if (!json) return;
  const row = JSON.parse(json) as Row;
  const cols = Object.keys(row);
  await db.runAsync(
    `insert into ${table} (${cols.join(', ')}) values (${cols.map(() => '?').join(', ')})
     on conflict (id) do update set ${cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')}`,
    cols.map((c) => row[c])
  );
}

/** Undo (redo = false) or redo (redo = true) one action group. */
export function replay(groupId: number, redo: boolean) {
  return write(async (db) => {
    const user = uid();
    const rows = await db.getAllAsync<HistoryRow>(
      'select * from history where user_id = ? and group_id = ? and undone = ? order by id',
      user,
      groupId,
      redo ? 1 : 0
    );
    if (!rows.length) throw new Error(redo ? 'Nothing to redo' : 'Nothing to undo');

    const restore = redo ? 'insert' : 'delete';
    const drop = redo ? 'delete' : 'insert';
    const snapshot = (r: HistoryRow) => (redo ? r.new_row : r.old_row);

    // 1) Rows that must exist again: categories first, since transactions reference them.
    for (const r of rows.filter((x) => x.op === restore).sort((a, b) => Number(a.table_name === 'transactions') - Number(b.table_name === 'transactions')))
      await put(db, r.table_name, snapshot(r));

    // 2) Updates go back to their before (undo, newest first) or after (redo, oldest first) state.
    const updates = rows.filter((x) => x.op === 'update');
    for (const r of redo ? updates : [...updates].reverse()) await put(db, r.table_name, snapshot(r));

    // 3) Rows that must disappear: transactions first.
    for (const r of rows.filter((x) => x.op === drop).sort((a, b) => Number(a.table_name === 'categories') - Number(b.table_name === 'categories') || b.id - a.id))
      await db.runAsync(`delete from ${r.table_name} where id = ? and user_id = ?`, r.row_id, user);

    await db.runAsync('update history set undone = ? where user_id = ? and group_id = ?', redo ? 0 : 1, user, groupId);
  });
}
