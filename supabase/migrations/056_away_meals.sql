-- 056: what one person plans to eat at a meal away from home (dinner out).
-- It is information for that person's nutrition: it counts towards their day
-- and week on the Plan page, and is never cooked or shopped for.

create table public.away_meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  day_index int not null check (day_index between 0 and 6),
  slot_name text not null,
  member_user_id uuid references auth.users(id) on delete cascade,
  member_profile_id uuid references public.member_profiles(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 200),
  calories numeric not null default 0 check (calories >= 0),
  protein_g numeric not null default 0 check (protein_g >= 0),
  carbs_g numeric not null default 0 check (carbs_g >= 0),
  fat_g numeric not null default 0 check (fat_g >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((member_user_id is null) <> (member_profile_id is null))
);

create index away_meals_plan_idx on public.away_meals (plan_id);
create index away_meals_household_idx on public.away_meals (household_id);

alter table public.away_meals enable row level security;

create policy "household members read away_meals"
  on public.away_meals for select
  to authenticated
  using ( household_id = public.get_user_household_id() );

create policy "household members add away_meals"
  on public.away_meals for insert
  to authenticated
  with check ( household_id = public.get_user_household_id() and created_by = (select auth.uid()) );

create policy "household members change away_meals"
  on public.away_meals for update
  to authenticated
  using ( household_id = public.get_user_household_id() )
  with check ( household_id = public.get_user_household_id() );

create policy "household members remove away_meals"
  on public.away_meals for delete
  to authenticated
  using ( household_id = public.get_user_household_id() );
