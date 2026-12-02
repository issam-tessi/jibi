// Local SQLite schema. Each migration runs once, in order, tracked by PRAGMA user_version.
// Every row belongs to a local profile (user_id); queries filter on the signed-in profile,
// which is what row-level security did when this lived in Supabase.
// Money is stored as signed integer minor units (millimes for TND): never floats.

/** ISO-8601 UTC timestamp with milliseconds, same shape as `Date.toISOString()` so strings compare correctly. */
const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";
const ID = '(lower(hex(randomblob(16))))';

export const MIGRATIONS: string[] = [
  `
  create table users (
    id             text primary key default ${ID},
    username       text not null unique check (username glob '[a-z0-9_]*'),
    display_name   text not null,
    icon           text not null,
    sort_order     integer not null default 0,
    -- Null until the person picks a password on first use.
    password_hash  text,
    salt           text
  );

  insert into users (username, display_name, icon, sort_order) values
    ('issam',  'Issam',  '🦁', 1),
    ('azizi',  'Azizi',  '🦊', 2),
    ('firas',  'Firas',  '🐺', 3),
    ('adem',   'Adem',   '🐻', 4),
    ('maryem', 'Maryem', '🦋', 5);

  create table accounts (
    id          text primary key default ${ID},
    user_id     text not null references users (id) on delete cascade,
    name        text not null,
    currency    text not null default 'TND',
    kind        text not null check (kind in ('card', 'cash', 'savings')),
    created_at  text not null default ${NOW},
    unique (user_id, kind)
  );

  create table categories (
    id          text primary key default ${ID},
    user_id     text not null references users (id) on delete cascade,
    name        text not null check (length(name) between 1 and 60),
    icon        text not null default '🏷️',
    -- 1..8 = fixed categorical palette slot (resolved to a color in the app); null = folds into "Other".
    color_slot  integer check (color_slot between 1 and 8),
    created_at  text not null default ${NOW}
  );
  create unique index categories_user_name_idx on categories (user_id, lower(name));

  -- income: > 0, no category. expense: < 0, category optional ("To sort").
  -- transfer: two rows sharing transfer_id (-x from one pot, +x to another).
  create table transactions (
    id            text primary key default ${ID},
    user_id       text not null references users (id) on delete cascade,
    account_id    text not null references accounts (id) on delete cascade,
    category_id   text references categories (id) on delete set null,
    kind          text not null,
    amount_cents  integer not null check (amount_cents <> 0),
    transfer_id   text,
    occurred_on   text not null default (date('now', 'localtime')),
    note          text check (length(note) <= 280),
    created_at    text not null default ${NOW},
    check (
      (kind = 'income'   and amount_cents > 0 and category_id is null and transfer_id is null)
      or (kind = 'expense'  and amount_cents < 0 and transfer_id is null)
      or (kind = 'transfer' and category_id is null and transfer_id is not null)
    )
  );
  create index transactions_user_date_idx on transactions (user_id, occurred_on desc);
  create index transactions_account_idx on transactions (account_id);
  create index transactions_transfer_idx on transactions (transfer_id);

  create view account_balances as
  select a.id, a.user_id, a.kind, a.name, a.currency, coalesce(sum(t.amount_cents), 0) as balance_cents
  from accounts a
  left join transactions t on t.account_id = a.id
  group by a.id;

  -- One row per logical entry. Transfers appear once (their outgoing leg) with from/to pots.
  create view entries as
  select
    t.id, t.user_id, t.kind, t.amount_cents, t.category_id, t.transfer_id, t.note, t.occurred_on, t.created_at,
    a.kind as account_kind,
    ta.kind as to_account_kind
  from transactions t
  join accounts a on a.id = t.account_id
  left join transactions t2 on t2.transfer_id = t.transfer_id and t2.id <> t.id
  left join accounts ta on ta.id = t2.account_id
  where t.kind <> 'transfer' or t.amount_cents < 0;

  -- Undo/redo log for transactions and categories. Rows written by one action share group_id.
  create table history (
    id          integer primary key autoincrement,
    user_id     text not null references users (id) on delete cascade,
    group_id    integer not null,
    at          text not null default ${NOW},
    op          text not null check (op in ('insert', 'update', 'delete')),
    table_name  text not null check (table_name in ('transactions', 'categories')),
    row_id      text not null,
    old_row     text,
    new_row     text,
    undone      integer not null default 0
  );
  create index history_user_group_idx on history (user_id, group_id desc);

  create table cig_packs (
    id              text primary key default ${ID},
    user_id         text not null references users (id) on delete cascade,
    -- Deleting the payment removes the packs it bought.
    transaction_id  text references transactions (id) on delete cascade,
    brand           text not null check (length(brand) between 1 and 40),
    packs           integer not null default 1 check (packs between 1 and 50),
    cigarettes      integer not null default 20 check (cigarettes between 1 and 1000),
    price_cents     integer check (price_cents > 0),
    place           text check (length(place) <= 80),
    bought_on       text not null default (date('now', 'localtime')),
    created_at      text not null default ${NOW}
  );
  create index cig_packs_user_idx on cig_packs (user_id, bought_on desc);

  create table cig_smokes (
    id         text primary key default ${ID},
    user_id    text not null references users (id) on delete cascade,
    brand      text not null check (length(brand) between 1 and 40),
    note       text check (length(note) <= 280),
    smoked_at  text not null default ${NOW}
  );
  create index cig_smokes_user_idx on cig_smokes (user_id, smoked_at desc);

  create view cig_stock as
  select user_id, brand, sum(bought) as bought, sum(smoked) as smoked, sum(bought) - sum(smoked) as left_count
  from (
    select user_id, brand, cigarettes as bought, 0 as smoked from cig_packs
    union all
    select user_id, brand, 0, 1 from cig_smokes
  )
  group by user_id, brand;

  create table gym_visits (
    id          text primary key default ${ID},
    user_id     text not null references users (id) on delete cascade,
    visited_at  text not null default ${NOW},
    workout     text check (length(workout) <= 40),
    note        text check (length(note) <= 280),
    created_at  text not null default ${NOW}
  );
  create index gym_visits_user_idx on gym_visits (user_id, visited_at desc);

  create table prayer_logs (
    id         text primary key default ${ID},
    user_id    text not null references users (id) on delete cascade,
    day        text not null,
    prayer     text not null check (prayer in ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')),
    status     text not null check (status in ('jamaah', 'ontime', 'late', 'missed')),
    logged_at  text not null default ${NOW},
    unique (user_id, day, prayer)
  );

  create table workouts (
    id            text primary key default ${ID},
    user_id       text not null references users (id) on delete cascade,
    performed_at  text not null default ${NOW},
    name          text check (length(name) <= 40),
    note          text check (length(note) <= 280),
    created_at    text not null default ${NOW}
  );
  create index workouts_user_idx on workouts (user_id, performed_at desc);

  create table workout_sets (
    id          text primary key default ${ID},
    user_id     text not null references users (id) on delete cascade,
    workout_id  text not null references workouts (id) on delete cascade,
    exercise    text not null check (length(exercise) between 1 and 60),
    position    integer not null default 0,
    weight_kg   real check (weight_kg >= 0),
    reps        integer not null check (reps between 1 and 1000)
  );
  create index workout_sets_workout_idx on workout_sets (workout_id, position);
  `,
];

/** Pots and starter categories every profile gets the first time it signs in (one statement each, `$user` bound). */
export const SEED_PROFILE = [
  `insert into accounts (user_id, name, kind) values ($user, 'Card', 'card'), ($user, 'Cash', 'cash'), ($user, 'Savings', 'savings')`,
  `insert into categories (user_id, name, icon, color_slot) values
    ($user, 'Housing', '🏠', 1), ($user, 'Groceries', '🛒', 2), ($user, 'Transport', '🚌', 3), ($user, 'Eating out', '🍔', 4),
    ($user, 'Health', '💊', 5), ($user, 'Leisure', '🎮', 6), ($user, 'Other', '📦', 7)`,
];
