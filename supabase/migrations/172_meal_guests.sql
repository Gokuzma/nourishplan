-- 172: people from outside the household eating one meal of one week. Set on
-- the day's schedule ("Who's around"), so they belong to that meal's place in
-- the week, not to the recipe in it: they stay when the meal is changed, and
-- can be set before there is one. An adult is one serving, a child half.
-- Any member can set them. slot_name is as the schedule tables have it ("Snack").
create table public.meal_guests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  week_start date not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  slot_name text not null check (slot_name in ('Breakfast', 'Lunch', 'Dinner', 'Snack')),
  adults smallint not null default 0 check (adults between 0 and 50),
  children smallint not null default 0 check (children between 0 and 50),
  created_at timestamptz not null default now(),
  constraint meal_guests_someone check (adults + children > 0),
  unique (household_id, week_start, day_of_week, slot_name)
);

alter table public.meal_guests enable row level security;

create policy "household members read meal_guests"
  on public.meal_guests for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert meal_guests"
  on public.meal_guests for insert to authenticated
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members update meal_guests"
  on public.meal_guests for update to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members delete meal_guests"
  on public.meal_guests for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

notify pgrst, 'reload schema';
