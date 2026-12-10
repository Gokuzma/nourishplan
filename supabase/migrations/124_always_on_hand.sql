-- 124: basics the household always has (salt, pepper, cooking oil, the spice
-- jars). While on_hand is true the planner and the grocery list count the food
-- as in the house whatever the stock says; switched off, they go by the stock.
-- Kept by name, apart from the stock rows, so the mark stays when a jar is
-- used up and a new one is bought. Any member can tick them off.

create table public.always_on_hand (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  on_hand boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index always_on_hand_household_name on public.always_on_hand (household_id, lower(btrim(name)));

alter table public.always_on_hand enable row level security;

create policy "household members read always_on_hand"
  on public.always_on_hand for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert always_on_hand"
  on public.always_on_hand for insert to authenticated
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members update always_on_hand"
  on public.always_on_hand for update to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members delete always_on_hand"
  on public.always_on_hand for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create trigger always_on_hand_updated_at
  before update on public.always_on_hand
  for each row execute function public.set_updated_at();

notify pgrst, 'reload schema';
