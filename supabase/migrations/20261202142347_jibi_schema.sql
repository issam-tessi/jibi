-- jibi cloud schema.
-- The app keeps its data on the device (SQLite, src/lib/db/schema.ts). This project is the cloud side:
--   * Supabase Auth for the fixed list of people (app_users), signing in as <username>@jibi.app
--   * list_app_users() for the "Who are you?" screen
--   * per-user copies of the same tables, which the app imports on a person's first sign-in on a device
-- Tables mirror the SQLite schema plus user_id, and row-level security keeps every row private to its owner.

-- People ---------------------------------------------------------------------------

create table public.app_users (
  username      text primary key check (username ~ '^[a-z0-9_]+$'),
  display_name  text not null,
  icon          text not null,
  sort_order    int not null default 0
);

insert into public.app_users (username, display_name, icon, sort_order) values
  ('issam',  'Issam',  '🦁', 1),
  ('azizi',  'Azizi',  '🦊', 2),
  ('firas',  'Firas',  '🐺', 3),
  ('adem',   'Adem',   '🐻', 4),
  ('maryem', 'Maryem', '🦋', 5);

-- No policies: clients can only reach this table through list_app_users().
alter table public.app_users enable row level security;

create function public.app_user_email(username text)
returns text
language sql
immutable
set search_path = ''
as $$ select lower(username) || '@jibi.app' $$;

create function public.list_app_users()
returns table (username text, display_name text, icon text, has_password boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    u.username,
    u.display_name,
    u.icon,
    exists (select 1 from auth.users a where a.email = public.app_user_email(u.username))
  from public.app_users u
  order by u.sort_order, u.username
$$;

revoke execute on function public.list_app_users() from public;
grant execute on function public.list_app_users() to anon, authenticated;

-- Money ----------------------------------------------------------------------------

-- Three pots per person. Amounts are signed integer minor units (millimes for TND).
create table public.accounts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  currency    char(3) not null default 'TND',
  kind        text not null check (kind in ('card', 'cash', 'savings')),
  created_at  timestamptz not null default now(),
  unique (user_id, kind)
);

create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  icon        text not null default '🏷️',
  -- 1..8 = palette slot resolved to a color in the app; null folds into "Other".
  color_slot  smallint check (color_slot between 1 and 8),
  created_at  timestamptz not null default now()
);
create unique index categories_user_name_idx on public.categories (user_id, lower(name));

--   income   : money in              (amount > 0, no category)
--   expense  : money out             (amount < 0, category optional = "To sort")
--   transfer : between two pots, two rows sharing transfer_id (-x from, +x to)
create table public.transactions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id    uuid not null references public.accounts (id) on delete cascade,
  category_id   uuid references public.categories (id) on delete set null,
  kind          text not null,
  transfer_id   uuid,
  amount_cents  bigint not null check (amount_cents <> 0),
  occurred_on   date not null default current_date,
  note          text check (char_length(note) <= 280),
  created_at    timestamptz not null default now(),
  constraint transactions_kind_check check (
    (kind = 'income'   and amount_cents > 0 and category_id is null and transfer_id is null)
    or (kind = 'expense'  and amount_cents < 0 and transfer_id is null)
    or (kind = 'transfer' and category_id is null and transfer_id is not null)
  )
);
create index transactions_user_date_idx on public.transactions (user_id, occurred_on desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_category_idx on public.transactions (category_id);
create index transactions_transfer_idx on public.transactions (transfer_id) where transfer_id is not null;

create view public.account_balances
with (security_invoker = true)
as
select a.id, a.kind, a.name, a.currency, coalesce(sum(t.amount_cents), 0)::bigint as balance_cents
from public.accounts a
left join public.transactions t on t.account_id = a.id
group by a.id;

-- One row per logical entry; transfers appear once (their outgoing leg) with from/to pots.
create view public.entries
with (security_invoker = true)
as
select
  t.id, t.kind, t.amount_cents, t.category_id, t.transfer_id, t.note, t.occurred_on, t.created_at,
  a.kind as account_kind,
  ta.kind as to_account_kind
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.transactions t2 on t2.transfer_id = t.transfer_id and t2.id <> t.id
left join public.accounts ta on ta.id = t2.account_id
where t.kind <> 'transfer' or t.amount_cents < 0;

-- Cigarettes -----------------------------------------------------------------------

create table public.cig_packs (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Deleting the payment removes the packs it bought.
  transaction_id  uuid references public.transactions (id) on delete cascade,
  brand           text not null check (char_length(brand) between 1 and 40),
  packs           int not null default 1 check (packs between 1 and 50),
  cigarettes      int not null default 20 check (cigarettes between 1 and 1000),
  -- Total paid for all `packs`, in minor units.
  price_cents     bigint check (price_cents > 0),
  place           text check (char_length(place) <= 80),
  bought_on       date not null default current_date,
  created_at      timestamptz not null default now()
);
create index cig_packs_user_idx on public.cig_packs (user_id, bought_on desc);
create index cig_packs_transaction_idx on public.cig_packs (transaction_id) where transaction_id is not null;

create table public.cig_smokes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  brand       text not null check (char_length(brand) between 1 and 40),
  note        text check (char_length(note) <= 280),
  smoked_at   timestamptz not null default now()
);
create index cig_smokes_user_idx on public.cig_smokes (user_id, smoked_at desc);

create view public.cig_stock
with (security_invoker = true)
as
select brand, sum(bought)::int as bought, sum(smoked)::int as smoked, (sum(bought) - sum(smoked))::int as left_count
from (
  select brand, cigarettes as bought, 0 as smoked from public.cig_packs
  union all
  select brand, 0, 1 from public.cig_smokes
) s
group by brand;

-- Gym, prayers, workouts -----------------------------------------------------------

create table public.gym_visits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  visited_at  timestamptz not null default now(),
  workout     text check (char_length(workout) <= 40),
  note        text check (char_length(note) <= 280),
  created_at  timestamptz not null default now()
);
create index gym_visits_user_idx on public.gym_visits (user_id, visited_at desc);

create table public.prayer_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day         date not null,
  prayer      text not null check (prayer in ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')),
  status      text not null check (status in ('jamaah', 'ontime', 'late', 'missed')),
  logged_at   timestamptz not null default now(),
  unique (user_id, day, prayer)
);
create index prayer_logs_user_day_idx on public.prayer_logs (user_id, day desc);

create table public.workouts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  performed_at  timestamptz not null default now(),
  name          text check (char_length(name) <= 40),
  note          text check (char_length(note) <= 280),
  created_at    timestamptz not null default now()
);
create index workouts_user_idx on public.workouts (user_id, performed_at desc);

create table public.workout_sets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id  uuid not null references public.workouts (id) on delete cascade,
  exercise    text not null check (char_length(exercise) between 1 and 60),
  position    int not null default 0,
  weight_kg   numeric(6, 2) check (weight_kg >= 0),
  reps        int not null check (reps between 1 and 1000)
);
create index workout_sets_workout_idx on public.workout_sets (workout_id, position);
create index workout_sets_user_exercise_idx on public.workout_sets (user_id, exercise);

-- Row-level security: every row belongs to its user ---------------------------------

alter table public.accounts     enable row level security;
alter table public.categories   enable row level security;
alter table public.transactions enable row level security;
alter table public.cig_packs    enable row level security;
alter table public.cig_smokes   enable row level security;
alter table public.gym_visits   enable row level security;
alter table public.prayer_logs  enable row level security;
alter table public.workouts     enable row level security;
alter table public.workout_sets enable row level security;

create policy "own accounts" on public.accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own categories" on public.categories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own smokes" on public.cig_smokes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own gym visits" on public.gym_visits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own prayer logs" on public.prayer_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own workouts" on public.workouts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Rows that point at other rows may only point at the caller's own.
create policy "own transactions" on public.transactions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid()))
    and (category_id is null or exists (
      select 1 from public.categories c where c.id = category_id and c.user_id = (select auth.uid())
    ))
  );
create policy "own packs" on public.cig_packs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (transaction_id is null or exists (
      select 1 from public.transactions t where t.id = transaction_id and t.user_id = (select auth.uid())
    ))
  );
create policy "own workout sets" on public.workout_sets for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid()))
  );

-- Sign-up ----------------------------------------------------------------------------

-- Only people on the list can create an account, and only once (auth.users.email is unique).
create function public.enforce_app_user_allowlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.app_users u where public.app_user_email(u.username) = lower(new.email)
  ) then
    raise exception 'Sign-up is restricted to jibi users';
  end if;
  return new;
end;
$$;

create trigger enforce_app_user_allowlist
  before insert on auth.users
  for each row execute function public.enforce_app_user_allowlist();

-- New people start with three pots and the default categories (same as SEED in schema.ts).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.accounts (user_id, name, kind) values
    (new.id, 'Card', 'card'),
    (new.id, 'Cash', 'cash'),
    (new.id, 'Savings', 'savings');

  insert into public.categories (user_id, name, icon, color_slot)
  select new.id, c.name, c.icon, c.slot
  from (values
    ('Housing', '🏠', 1), ('Groceries', '🛒', 2), ('Transport', '🚌', 3), ('Eating out', '🍔', 4),
    ('Health', '💊', 5), ('Leisure', '🎮', 6), ('Other', '📦', 7)
  ) as c (name, icon, slot);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger functions are never called directly.
revoke execute on function public.enforce_app_user_allowlist() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
