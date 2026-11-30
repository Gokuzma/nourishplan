-- 061: a side added to a planned meal (a salad with a frozen ready meal).
-- Information for nutrition: one serving counts for everyone eating that meal.
-- It is not cooked from a recipe and nothing is bought for it automatically.

create table public.slot_sides (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  day_index int not null check (day_index between 0 and 6),
  slot_name text not null,
  description text not null check (char_length(description) between 1 and 200),
  calories numeric not null default 0 check (calories >= 0),
  protein_g numeric not null default 0 check (protein_g >= 0),
  carbs_g numeric not null default 0 check (carbs_g >= 0),
  fat_g numeric not null default 0 check (fat_g >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index slot_sides_plan_idx on public.slot_sides (plan_id);
create index slot_sides_household_idx on public.slot_sides (household_id);

alter table public.slot_sides enable row level security;

create policy "household members read slot_sides"
  on public.slot_sides for select
  to authenticated
  using ( household_id = public.get_user_household_id() );

-- The plan must be one of the writer's own household's plans.
create policy "household members add slot_sides"
  on public.slot_sides for insert
  to authenticated
  with check (
    household_id = public.get_user_household_id()
    and created_by = (select auth.uid())
    and exists (select 1 from public.meal_plans mp where mp.id = slot_sides.plan_id and mp.household_id = slot_sides.household_id)
  );

create policy "household members change slot_sides"
  on public.slot_sides for update
  to authenticated
  using ( household_id = public.get_user_household_id() )
  with check (
    household_id = public.get_user_household_id()
    and exists (select 1 from public.meal_plans mp where mp.id = slot_sides.plan_id and mp.household_id = slot_sides.household_id)
  );

create policy "household members remove slot_sides"
  on public.slot_sides for delete
  to authenticated
  using ( household_id = public.get_user_household_id() );
