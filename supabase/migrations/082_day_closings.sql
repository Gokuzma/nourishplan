-- 082: a day the household has closed: what was eaten that day was reviewed
-- and taken out of the inventory. Kept so the Today page can say a day is
-- done (and warn before it is counted twice).

create table public.day_closings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  day date not null,
  -- How many inventory items the closing changed
  items_changed int not null default 0 check (items_changed >= 0),
  closed_by uuid references auth.users(id) on delete set null,
  closed_at timestamptz not null default now()
);

create index day_closings_household_day_idx on public.day_closings (household_id, day);

alter table public.day_closings enable row level security;

create policy "household members read day_closings"
  on public.day_closings for select
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members add day_closings"
  on public.day_closings for insert
  to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and closed_by = (select auth.uid())
  );
