import type { AccountKind, Database } from '@/lib/database.types';
import { all, uid } from '@/lib/db/client';

type EntryRow = Database['public']['Views']['entries']['Row'];

const NEWEST = 'order by occurred_on desc, created_at desc';

/** Entries dated in [from, to), newest first. */
export function entriesBetween(from: string, to: string) {
  return all<EntryRow>(`select * from entries where user_id = ? and occurred_on >= ? and occurred_on < ? ${NEWEST}`, uid(), from, to);
}

/** Expense amounts and dates from `from` onwards. */
export function expensesSince(from: string) {
  return all<Pick<EntryRow, 'amount_cents' | 'occurred_on'>>(
    `select amount_cents, occurred_on from entries where user_id = ? and kind = 'expense' and occurred_on >= ?`,
    uid(),
    from
  );
}

/** Every transaction leg (transfers as two legs) dated before `to`, with its pot. */
export async function legsBefore(to: string) {
  const rows = await all<{ kind: EntryRow['kind']; amount_cents: number; occurred_on: string; account_kind: AccountKind }>(
    `select t.kind, t.amount_cents, t.occurred_on, a.kind as account_kind
     from transactions t join accounts a on a.id = t.account_id
     where t.user_id = ? and t.occurred_on < ?`,
    uid(),
    to
  );
  return rows.map(({ account_kind, ...r }) => ({ ...r, account: { kind: account_kind } }));
}
