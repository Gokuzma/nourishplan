-- 072: "Also making": cooking planned for a day that is not a meal (tomato
-- sauce from frozen tomatoes, a loaf of bread, cookies for an event). The
-- amount is a number of batches of the recipe, where one batch is the recipe
-- as written. The planner never moves or removes these, they are no one's
-- nutrition, and the grocery list buys for the ones not yet made.

create table public.plan_extras (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  day_index integer not null check (day_index between 0 and 6),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  batches numeric not null default 1 check (batches > 0 and batches <= 20),
  note text check (note is null or char_length(note) <= 120),
  made_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index plan_extras_plan_id_idx on public.plan_extras (plan_id);
create index plan_extras_household_id_idx on public.plan_extras (household_id);
create index plan_extras_recipe_id_idx on public.plan_extras (recipe_id);

alter table public.plan_extras enable row level security;

create policy "household members read plan_extras"
  on public.plan_extras for select to authenticated
  using (household_id = (select get_user_household_id()));

-- An entry can only go on a plan of the member's own household, for one of its recipes
create policy "household members insert plan_extras"
  on public.plan_extras for insert to authenticated
  with check (
    household_id = (select get_user_household_id())
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.meal_plans p
      where p.id = plan_id and p.household_id = (select get_user_household_id())
    )
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.household_id = (select get_user_household_id())
    )
  );

create policy "household members update plan_extras"
  on public.plan_extras for update to authenticated
  using (household_id = (select get_user_household_id()))
  with check (
    household_id = (select get_user_household_id())
    and exists (
      select 1 from public.meal_plans p
      where p.id = plan_id and p.household_id = (select get_user_household_id())
    )
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_id and r.household_id = (select get_user_household_id())
    )
  );

create policy "household members delete plan_extras"
  on public.plan_extras for delete to authenticated
  using (household_id = (select get_user_household_id()));
