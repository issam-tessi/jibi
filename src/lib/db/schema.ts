// On-device SQLite schema (one database file per person). Mirrors the old Supabase tables minus user_id.
// Bump SCHEMA_VERSION and append to MIGRATIONS to change it; never edit a shipped migration.

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";
const ID = "(lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))))";

const TX_SNAPSHOT = (r: 'NEW' | 'OLD') =>
  `json_object('id', ${r}.id, 'account_id', ${r}.account_id, 'category_id', ${r}.category_id, 'kind', ${r}.kind,
    'transfer_id', ${r}.transfer_id, 'amount_cents', ${r}.amount_cents, 'occurred_on', ${r}.occurred_on,
    'note', ${r}.note, 'created_at', ${r}.created_at)`;
const CAT_SNAPSHOT = (r: 'NEW' | 'OLD') =>
  `json_object('id', ${r}.id, 'name', ${r}.name, 'icon', ${r}.icon, 'color_slot', ${r}.color_slot, 'created_at', ${r}.created_at)`;

/** Action-history triggers: every change to transactions/categories is logged under the current group. */
function historyTriggers(table: 'transactions' | 'categories', snapshot: (r: 'NEW' | 'OLD') => string) {
  const group = "(SELECT v FROM meta WHERE k = 'group')";
  const live = "(SELECT v FROM meta WHERE k = 'replaying') = 0";
  // A fresh action makes older undone actions un-redoable (normal undo-stack behaviour).
  const prune = `DELETE FROM history WHERE undone = 1 AND group_id <> ${group};`;
  const log = (op: string, oldRow: string, newRow: string, id: string) =>
    `INSERT INTO history (group_id, op, table_name, row_id, old_row, new_row) VALUES (${group}, '${op}', '${table}', ${id}, ${oldRow}, ${newRow});`;
  return `
    CREATE TRIGGER ${table}_log_insert AFTER INSERT ON ${table} WHEN ${live} BEGIN
      ${prune} ${log('insert', 'NULL', snapshot('NEW'), 'NEW.id')}
    END;
    CREATE TRIGGER ${table}_log_update AFTER UPDATE ON ${table} WHEN ${live} BEGIN
      ${prune} ${log('update', snapshot('OLD'), snapshot('NEW'), 'NEW.id')}
    END;
    CREATE TRIGGER ${table}_log_delete AFTER DELETE ON ${table} WHEN ${live} BEGIN
      ${prune} ${log('delete', snapshot('OLD'), 'NULL', 'OLD.id')}
    END;`;
}

const V1 = `
  CREATE TABLE meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
  INSERT INTO meta (k, v) VALUES ('group', 0), ('replaying', 0);

  CREATE TABLE accounts (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    currency TEXT NOT NULL DEFAULT 'TND',
    kind TEXT NOT NULL UNIQUE CHECK (kind IN ('card', 'cash', 'savings')),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );

  CREATE TABLE categories (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    icon TEXT NOT NULL DEFAULT '🏷️',
    color_slot INTEGER CHECK (color_slot BETWEEN 1 AND 8),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE UNIQUE INDEX categories_name_idx ON categories (lower(name));

  -- Signed integer minor units (millimes for TND): positive = money in, negative = money out.
  CREATE TABLE transactions (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    transfer_id TEXT,
    amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
    occurred_on TEXT NOT NULL DEFAULT (date('now', 'localtime')),
    note TEXT CHECK (length(note) <= 280),
    created_at TEXT NOT NULL DEFAULT ${NOW},
    CHECK (
      (kind = 'income' AND amount_cents > 0 AND category_id IS NULL AND transfer_id IS NULL)
      OR (kind = 'expense' AND amount_cents < 0 AND transfer_id IS NULL)
      OR (kind = 'transfer' AND category_id IS NULL AND transfer_id IS NOT NULL)
    )
  );
  CREATE INDEX transactions_date_idx ON transactions (occurred_on DESC);
  CREATE INDEX transactions_transfer_idx ON transactions (transfer_id);
  CREATE INDEX transactions_category_idx ON transactions (category_id);

  CREATE TABLE history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    at TEXT NOT NULL DEFAULT ${NOW},
    op TEXT NOT NULL CHECK (op IN ('insert', 'update', 'delete')),
    table_name TEXT NOT NULL CHECK (table_name IN ('transactions', 'categories')),
    row_id TEXT NOT NULL,
    old_row TEXT,
    new_row TEXT,
    undone INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX history_group_idx ON history (group_id DESC);
  ${historyTriggers('transactions', TX_SNAPSHOT)}
  ${historyTriggers('categories', CAT_SNAPSHOT)}

  CREATE VIEW account_balances AS
    SELECT a.id, a.kind, a.name, a.currency, coalesce(sum(t.amount_cents), 0) AS balance_cents
    FROM accounts a LEFT JOIN transactions t ON t.account_id = a.id
    GROUP BY a.id;

  -- One row per logical entry; transfers appear once (their outgoing leg) with from/to pots.
  CREATE VIEW entries AS
    SELECT t.id, t.kind, t.amount_cents, t.category_id, t.transfer_id, t.note, t.occurred_on, t.created_at,
      a.kind AS account_kind, ta.kind AS to_account_kind
    FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    LEFT JOIN transactions t2 ON t2.transfer_id = t.transfer_id AND t2.id <> t.id
    LEFT JOIN accounts ta ON ta.id = t2.account_id
    WHERE t.kind <> 'transfer' OR t.amount_cents < 0;

  CREATE TABLE cig_packs (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    transaction_id TEXT REFERENCES transactions (id) ON DELETE CASCADE,
    brand TEXT NOT NULL CHECK (length(brand) BETWEEN 1 AND 40),
    packs INTEGER NOT NULL DEFAULT 1 CHECK (packs BETWEEN 1 AND 50),
    cigarettes INTEGER NOT NULL DEFAULT 20 CHECK (cigarettes BETWEEN 1 AND 1000),
    price_cents INTEGER CHECK (price_cents > 0),
    place TEXT CHECK (length(place) <= 80),
    bought_on TEXT NOT NULL DEFAULT (date('now', 'localtime')),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE TABLE cig_smokes (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    brand TEXT NOT NULL CHECK (length(brand) BETWEEN 1 AND 40),
    note TEXT CHECK (length(note) <= 280),
    smoked_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX cig_smokes_at_idx ON cig_smokes (smoked_at DESC);
  CREATE VIEW cig_stock AS
    SELECT brand, sum(bought) AS bought, sum(smoked) AS smoked, sum(bought) - sum(smoked) AS left_count
    FROM (SELECT brand, cigarettes AS bought, 0 AS smoked FROM cig_packs UNION ALL SELECT brand, 0, 1 FROM cig_smokes)
    GROUP BY brand;

  CREATE TABLE gym_visits (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    visited_at TEXT NOT NULL DEFAULT ${NOW},
    workout TEXT CHECK (length(workout) <= 40),
    note TEXT CHECK (length(note) <= 280),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX gym_visits_at_idx ON gym_visits (visited_at DESC);

  CREATE TABLE prayer_logs (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    day TEXT NOT NULL,
    prayer TEXT NOT NULL CHECK (prayer IN ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')),
    status TEXT NOT NULL CHECK (status IN ('jamaah', 'ontime', 'late', 'missed')),
    logged_at TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (day, prayer)
  );

  CREATE TABLE workouts (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    performed_at TEXT NOT NULL DEFAULT ${NOW},
    name TEXT CHECK (length(name) <= 40),
    note TEXT CHECK (length(note) <= 280),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE TABLE workout_sets (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    workout_id TEXT NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    exercise TEXT NOT NULL CHECK (length(exercise) BETWEEN 1 AND 60),
    position INTEGER NOT NULL DEFAULT 0,
    weight_kg REAL CHECK (weight_kg >= 0),
    reps INTEGER NOT NULL CHECK (reps BETWEEN 1 AND 1000)
  );
  CREATE INDEX workout_sets_workout_idx ON workout_sets (workout_id, position);
`;

// V2: planned bills, and payments that remember which bill they settle (so the month plan knows what's paid).
// The transaction history triggers are rebuilt so undo/redo keeps that link.
const TX_SNAPSHOT_V2 = (r: 'NEW' | 'OLD') =>
  `json_object('id', ${r}.id, 'account_id', ${r}.account_id, 'category_id', ${r}.category_id, 'kind', ${r}.kind,
    'transfer_id', ${r}.transfer_id, 'amount_cents', ${r}.amount_cents, 'occurred_on', ${r}.occurred_on,
    'note', ${r}.note, 'created_at', ${r}.created_at, 'bill_id', ${r}.bill_id)`;

const V2 = `
  CREATE TABLE bills (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    pot TEXT NOT NULL DEFAULT 'card' CHECK (pot IN ('card', 'cash')),
    category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
    repeat TEXT NOT NULL DEFAULT 'monthly' CHECK (repeat IN ('monthly', 'once')),
    once_month TEXT CHECK (once_month IS NULL OR once_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    CHECK (repeat = 'monthly' OR once_month IS NOT NULL)
  );

  ALTER TABLE transactions ADD COLUMN bill_id TEXT REFERENCES bills (id) ON DELETE SET NULL;
  CREATE INDEX transactions_bill_idx ON transactions (bill_id) WHERE bill_id IS NOT NULL;

  DROP TRIGGER transactions_log_insert;
  DROP TRIGGER transactions_log_update;
  DROP TRIGGER transactions_log_delete;
  ${historyTriggers('transactions', TX_SNAPSHOT_V2)}
`;

// V3: subcategories. A subcategory is a category with a parent (one level deep); names only need to be
// unique among siblings, so "Coffee › Coffee" is fine. History snapshots now carry the parent.
const CAT_SNAPSHOT_V3 = (r: 'NEW' | 'OLD') =>
  `json_object('id', ${r}.id, 'name', ${r}.name, 'icon', ${r}.icon, 'color_slot', ${r}.color_slot,
    'created_at', ${r}.created_at, 'parent_id', ${r}.parent_id)`;

const V3 = `
  ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories (id) ON DELETE CASCADE;
  DROP INDEX categories_name_idx;
  CREATE UNIQUE INDEX categories_name_idx ON categories (coalesce(parent_id, ''), lower(name));
  CREATE INDEX categories_parent_idx ON categories (parent_id) WHERE parent_id IS NOT NULL;

  DROP TRIGGER categories_log_insert;
  DROP TRIGGER categories_log_update;
  DROP TRIGGER categories_log_delete;
  ${historyTriggers('categories', CAT_SNAPSHOT_V3)}
`;

// V4: live gym sessions. Routines are saved exercise lists ({ name, sets, reps } targets, JSON); a workout
// now has an end time (performed_at is when it started) and each set remembers when it was done.
const seedRoutine = (name: string, emoji: string, position: number, exercises: [string, number, number][]) =>
  `INSERT INTO routines (name, emoji, position, exercises) VALUES ('${name}', '${emoji}', ${position},
    '${JSON.stringify(exercises.map(([n, sets, reps]) => ({ name: n, sets, reps })))}');`;

const V4 = `
  CREATE TABLE routines (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
    emoji TEXT NOT NULL DEFAULT '🏋️',
    exercises TEXT NOT NULL DEFAULT '[]',
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  ${seedRoutine('Push', '🫸', 0, [['Bench press', 4, 8], ['Incline dumbbell press', 3, 10], ['Overhead press', 3, 8], ['Lateral raise', 3, 12], ['Triceps pushdown', 3, 12]])}
  ${seedRoutine('Pull', '🪢', 1, [['Lat pulldown', 4, 10], ['Barbell row', 4, 8], ['Seated cable row', 3, 10], ['Face pull', 3, 15], ['Biceps curl', 3, 12]])}
  ${seedRoutine('Legs', '🦵', 2, [['Squat', 4, 8], ['Romanian deadlift', 3, 10], ['Leg press', 3, 12], ['Leg curl', 3, 12], ['Calf raise', 4, 15]])}

  ALTER TABLE workouts ADD COLUMN ended_at TEXT;
  ALTER TABLE workout_sets ADD COLUMN done_at TEXT;
`;

// V5: every kind of exercise. Sets can be reps (weights, bodyweight) or a duration (cardio, holds), with speed,
// incline/level and distance for cardio; workout_sets is rebuilt because reps can now be empty. A workout
// remembers the routine it came from and whether it was done as is, changed, or custom. Exercises you add
// yourself remember how they're logged.
const V5 = `
  CREATE TABLE workout_sets_v5 (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    workout_id TEXT NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    exercise TEXT NOT NULL CHECK (length(exercise) BETWEEN 1 AND 60),
    position INTEGER NOT NULL DEFAULT 0,
    weight_kg REAL CHECK (weight_kg >= 0),
    reps INTEGER CHECK (reps BETWEEN 1 AND 1000),
    duration_s INTEGER CHECK (duration_s > 0),
    speed_kmh REAL CHECK (speed_kmh >= 0),
    incline REAL,
    distance_km REAL CHECK (distance_km >= 0),
    done_at TEXT,
    CHECK (reps IS NOT NULL OR duration_s IS NOT NULL)
  );
  INSERT INTO workout_sets_v5 (id, workout_id, exercise, position, weight_kg, reps, done_at)
    SELECT id, workout_id, exercise, position, weight_kg, reps, done_at FROM workout_sets;
  DROP TABLE workout_sets;
  ALTER TABLE workout_sets_v5 RENAME TO workout_sets;
  CREATE INDEX workout_sets_workout_idx ON workout_sets (workout_id, position);

  ALTER TABLE workouts ADD COLUMN routine_id TEXT REFERENCES routines (id) ON DELETE SET NULL;
  ALTER TABLE workouts ADD COLUMN origin TEXT CHECK (origin IN ('routine', 'modified', 'custom'));

  CREATE TABLE custom_exercises (
    name TEXT PRIMARY KEY COLLATE NOCASE CHECK (length(name) BETWEEN 1 AND 60),
    kind TEXT NOT NULL CHECK (kind IN ('weights', 'bodyweight', 'cardio', 'timed')),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
`;

// V6: sets have a type (warm-up, working, to failure, drop), and assisted machines (assisted dips / pull-ups)
// are their own kind: the weight is how much the machine helps. custom_exercises is rebuilt for the new kind.
const V6 = `
  ALTER TABLE workout_sets ADD COLUMN set_type TEXT NOT NULL DEFAULT 'working'
    CHECK (set_type IN ('warmup', 'working', 'failure', 'drop'));

  CREATE TABLE custom_exercises_v6 (
    name TEXT PRIMARY KEY COLLATE NOCASE CHECK (length(name) BETWEEN 1 AND 60),
    kind TEXT NOT NULL CHECK (kind IN ('weights', 'bodyweight', 'assisted', 'cardio', 'timed')),
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  INSERT INTO custom_exercises_v6 (name, kind, created_at) SELECT name, kind, created_at FROM custom_exercises;
  DROP TABLE custom_exercises;
  ALTER TABLE custom_exercises_v6 RENAME TO custom_exercises;
`;

// V7: a smoke can come from a specific pack, or not from your stash at all (bummed, bought single); only
// stash smokes count against the stock. Two small views give each pack's use for "what's left per pack".
const V7 = `
  ALTER TABLE cig_smokes ADD COLUMN pack_id TEXT REFERENCES cig_packs (id) ON DELETE SET NULL;
  ALTER TABLE cig_smokes ADD COLUMN from_stash INTEGER NOT NULL DEFAULT 1 CHECK (from_stash IN (0, 1));

  DROP VIEW cig_stock;
  CREATE VIEW cig_stock AS
    SELECT brand, sum(bought) AS bought, sum(smoked) AS smoked, sum(bought) - sum(smoked) AS left_count
    FROM (SELECT brand, cigarettes AS bought, 0 AS smoked FROM cig_packs
          UNION ALL SELECT brand, 0, 1 FROM cig_smokes WHERE from_stash = 1)
    GROUP BY brand;
  CREATE VIEW cig_pack_use AS
    SELECT pack_id, count(*) AS smoked FROM cig_smokes WHERE pack_id IS NOT NULL AND from_stash = 1 GROUP BY pack_id;
  CREATE VIEW cig_loose_use AS
    SELECT brand, count(*) AS smoked FROM cig_smokes WHERE pack_id IS NULL AND from_stash = 1 GROUP BY brand;
`;

// V8: people. Money and cigarettes you lend, borrow or give, per person.
// - person_items is the ledger: amount > 0 means they owe you, < 0 means you owe them (money in millimes,
//   cigarettes as a count). Gifts are kept for the record but never owed.
// - Money that went through a pot is a transaction with person_id (left out of spending/income stats);
//   a chip-in also remembers the payment it helped with (paid_for).
// - Cigarettes given from the stash are cig_smokes rows tied to their item: they leave the stash but
//   aren't counted as smoked.
const TX_SNAPSHOT_V8 = (r: 'NEW' | 'OLD') =>
  `json_object('id', ${r}.id, 'account_id', ${r}.account_id, 'category_id', ${r}.category_id, 'kind', ${r}.kind,
    'transfer_id', ${r}.transfer_id, 'amount_cents', ${r}.amount_cents, 'occurred_on', ${r}.occurred_on,
    'note', ${r}.note, 'created_at', ${r}.created_at, 'bill_id', ${r}.bill_id, 'person_id', ${r}.person_id)`;

const V8 = `
  CREATE TABLE people (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
    emoji TEXT NOT NULL DEFAULT '🙂',
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE UNIQUE INDEX people_name_idx ON people (lower(name));

  ALTER TABLE transactions ADD COLUMN person_id TEXT REFERENCES people (id) ON DELETE SET NULL;
  CREATE INDEX transactions_person_idx ON transactions (person_id) WHERE person_id IS NOT NULL;

  CREATE TABLE person_items (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('money', 'cigarettes')),
    amount INTEGER NOT NULL CHECK (amount <> 0),
    gift INTEGER NOT NULL DEFAULT 0 CHECK (gift IN (0, 1)),
    brand TEXT CHECK (brand IS NULL OR length(brand) BETWEEN 1 AND 40),
    note TEXT CHECK (length(note) <= 280),
    occurred_on TEXT NOT NULL DEFAULT (date('now', 'localtime')),
    transaction_id TEXT REFERENCES transactions (id) ON DELETE CASCADE,
    paid_for TEXT REFERENCES transactions (id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX person_items_person_idx ON person_items (person_id, occurred_on DESC);
  CREATE INDEX person_items_paid_for_idx ON person_items (paid_for) WHERE paid_for IS NOT NULL;

  ALTER TABLE cig_smokes ADD COLUMN given_item TEXT REFERENCES person_items (id) ON DELETE CASCADE;

  CREATE VIEW person_balances AS
    SELECT p.id, p.name, p.emoji, p.created_at,
      coalesce(sum(CASE WHEN i.kind = 'money' AND i.gift = 0 THEN i.amount END), 0) AS money,
      coalesce(sum(CASE WHEN i.kind = 'cigarettes' AND i.gift = 0 THEN i.amount END), 0) AS cigarettes,
      max(i.occurred_on) AS last_on
    FROM people p LEFT JOIN person_items i ON i.person_id = p.id
    GROUP BY p.id;

  DROP VIEW entries;
  CREATE VIEW entries AS
    SELECT t.id, t.kind, t.amount_cents, t.category_id, t.transfer_id, t.note, t.occurred_on, t.created_at,
      a.kind AS account_kind, ta.kind AS to_account_kind, t.person_id, p.name AS person_name
    FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    LEFT JOIN transactions t2 ON t2.transfer_id = t.transfer_id AND t2.id <> t.id
    LEFT JOIN accounts ta ON ta.id = t2.account_id
    LEFT JOIN people p ON p.id = t.person_id
    WHERE t.kind <> 'transfer' OR t.amount_cents < 0;

  DROP TRIGGER transactions_log_insert;
  DROP TRIGGER transactions_log_update;
  DROP TRIGGER transactions_log_delete;
  ${historyTriggers('transactions', TX_SNAPSHOT_V8)}
`;

// V9: undo brings back a person's tab line. A tab line tied to a money entry is deleted with it (FK cascade);
// it's kept aside here, and put back when undo/redo restores that entry (same id).
const V9 = `
  CREATE TABLE person_items_trash AS SELECT * FROM person_items WHERE 0;
  CREATE INDEX person_items_trash_tx_idx ON person_items_trash (transaction_id);

  CREATE TRIGGER person_items_keep AFTER DELETE ON person_items WHEN OLD.transaction_id IS NOT NULL BEGIN
    DELETE FROM person_items_trash WHERE id = OLD.id;
    INSERT INTO person_items_trash (id, person_id, kind, amount, gift, brand, note, occurred_on, transaction_id, paid_for, created_at)
      VALUES (OLD.id, OLD.person_id, OLD.kind, OLD.amount, OLD.gift, OLD.brand, OLD.note, OLD.occurred_on,
        OLD.transaction_id, OLD.paid_for, OLD.created_at);
  END;

  CREATE TRIGGER person_items_restore AFTER INSERT ON transactions BEGIN
    INSERT OR IGNORE INTO person_items (id, person_id, kind, amount, gift, brand, note, occurred_on, transaction_id, paid_for, created_at)
      SELECT t.id, t.person_id, t.kind, t.amount, t.gift, t.brand, t.note, t.occurred_on, t.transaction_id,
        CASE WHEN EXISTS (SELECT 1 FROM transactions x WHERE x.id = t.paid_for) THEN t.paid_for END, t.created_at
      FROM person_items_trash t
      WHERE t.transaction_id = NEW.id AND EXISTS (SELECT 1 FROM people p WHERE p.id = t.person_id);
    DELETE FROM person_items_trash WHERE transaction_id = NEW.id;
  END;
`;

// V10: money you gave someone can say what they were buying (a category), e.g. helping them finish paying.
const V10 = `
  ALTER TABLE person_items ADD COLUMN category_id TEXT REFERENCES categories (id) ON DELETE SET NULL;
  ALTER TABLE person_items_trash ADD COLUMN category_id TEXT;

  DROP TRIGGER person_items_keep;
  DROP TRIGGER person_items_restore;
  CREATE TRIGGER person_items_keep AFTER DELETE ON person_items WHEN OLD.transaction_id IS NOT NULL BEGIN
    DELETE FROM person_items_trash WHERE id = OLD.id;
    INSERT INTO person_items_trash (id, person_id, kind, amount, gift, brand, note, occurred_on, transaction_id, paid_for, created_at, category_id)
      VALUES (OLD.id, OLD.person_id, OLD.kind, OLD.amount, OLD.gift, OLD.brand, OLD.note, OLD.occurred_on,
        OLD.transaction_id, OLD.paid_for, OLD.created_at, OLD.category_id);
  END;
  CREATE TRIGGER person_items_restore AFTER INSERT ON transactions BEGIN
    INSERT OR IGNORE INTO person_items (id, person_id, kind, amount, gift, brand, note, occurred_on, transaction_id, paid_for, created_at, category_id)
      SELECT t.id, t.person_id, t.kind, t.amount, t.gift, t.brand, t.note, t.occurred_on, t.transaction_id,
        CASE WHEN EXISTS (SELECT 1 FROM transactions x WHERE x.id = t.paid_for) THEN t.paid_for END, t.created_at,
        CASE WHEN EXISTS (SELECT 1 FROM categories c WHERE c.id = t.category_id) THEN t.category_id END
      FROM person_items_trash t
      WHERE t.transaction_id = NEW.id AND EXISTS (SELECT 1 FROM people p WHERE p.id = t.person_id);
    DELETE FROM person_items_trash WHERE transaction_id = NEW.id;
  END;
`;

// V11: the edits Claude made that were applied, so none is ever applied twice.
const V11 = `
  CREATE TABLE claude_edits (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT ${NOW}
  );
`;

// V12: months that start early, with the money that came in for them. asked_on: the day already asked about.
const V12 = `
  CREATE TABLE month_starts (
    month TEXT PRIMARY KEY,
    starts_on TEXT NOT NULL,
    asked_on TEXT
  );
`;

// V13: meals (calories and macros, with what was on the plate) and the daily goal with the body it was worked out for.
const V13 = `
  CREATE TABLE meals (
    id TEXT PRIMARY KEY DEFAULT ${ID},
    eaten_at TEXT NOT NULL DEFAULT ${NOW},
    kind TEXT NOT NULL CHECK (kind IN ('breakfast', 'lunch', 'dinner', 'snack')),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    kcal INTEGER NOT NULL CHECK (kcal BETWEEN 0 AND 20000),
    kcal_low INTEGER,
    kcal_high INTEGER,
    protein REAL NOT NULL DEFAULT 0 CHECK (protein >= 0),
    carbs REAL NOT NULL DEFAULT 0 CHECK (carbs >= 0),
    fat REAL NOT NULL DEFAULT 0 CHECK (fat >= 0),
    items TEXT NOT NULL DEFAULT '[]',
    note TEXT CHECK (length(note) <= 500),
    source TEXT NOT NULL DEFAULT 'me' CHECK (source IN ('me', 'claude')),
    corrected INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX meals_at_idx ON meals (eaten_at DESC);

  CREATE TABLE food_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    sex TEXT NOT NULL CHECK (sex IN ('male', 'female')),
    birth_year INTEGER NOT NULL,
    height_cm REAL NOT NULL CHECK (height_cm BETWEEN 120 AND 230),
    weight_kg REAL NOT NULL CHECK (weight_kg BETWEEN 35 AND 300),
    activity TEXT NOT NULL CHECK (activity IN ('low', 'light', 'medium', 'high')),
    goal TEXT NOT NULL CHECK (goal IN ('lose', 'keep', 'gain')),
    kcal INTEGER NOT NULL CHECK (kcal BETWEEN 1200 AND 8000),
    protein INTEGER NOT NULL,
    carbs INTEGER NOT NULL,
    fat INTEGER NOT NULL
  );
`;

// V14: the icon chosen for a meal; empty means the one that fits its name.
const V14 = `ALTER TABLE meals ADD COLUMN icon TEXT;`;

export const MIGRATIONS = [V1, V2, V3, V4, V5, V6, V7, V8, V9, V10, V11, V12, V13, V14];
export const SCHEMA_VERSION = MIGRATIONS.length;

/** Starting point for a brand-new profile (same as the old Supabase sign-up trigger). */
export const SEED = `
  INSERT INTO accounts (name, kind) VALUES ('Card', 'card'), ('Cash', 'cash'), ('Savings', 'savings');
  INSERT INTO categories (name, icon, color_slot) VALUES
    ('Housing', '🏠', 1), ('Groceries', '🛒', 2), ('Transport', '🚌', 3), ('Eating out', '🍔', 4),
    ('Health', '💊', 5), ('Leisure', '🎮', 6), ('Other', '📦', 7);
`;

/** Columns stored as JSON text / 0-1 integers, converted when read. */
export const JSON_COLUMNS: Record<string, string[]> = { history: ['old_row', 'new_row'], routines: ['exercises'], meals: ['items'] };
export const BOOLEAN_COLUMNS: Record<string, string[]> = { history: ['undone'], bills: ['active'], cig_smokes: ['from_stash'], person_items: ['gift'], meals: ['corrected'] };
