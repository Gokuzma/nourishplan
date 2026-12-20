-- 163: foods the household combined on the grocery list by hand. A recipe's
-- "name" is bought as "same_as": every time the list is made, the two go on
-- one line, which carries the same_as name. Kept by name, as recipes name
-- their ingredients, so it holds from week to week. Any member can combine
-- foods or split them again.

create table public.grocery_same_as (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  same_as text not null check (char_length(btrim(same_as)) between 1 and 200),
  created_at timestamptz not null default now()
);

create unique index grocery_same_as_household_name on public.grocery_same_as (household_id, lower(btrim(name)));

alter table public.grocery_same_as enable row level security;

create policy "household members read grocery_same_as"
  on public.grocery_same_as for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert grocery_same_as"
  on public.grocery_same_as for insert to authenticated
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members update grocery_same_as"
  on public.grocery_same_as for update to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members delete grocery_same_as"
  on public.grocery_same_as for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

-- The lines a combined line was made from, as they were, so it can be split
-- again: { own: the line's amount, cost and recipes before, rows: the lines
-- added to it }. Null for a line nothing was added to by hand.
alter table public.grocery_items add column combined_from jsonb;

notify pgrst, 'reload schema';
