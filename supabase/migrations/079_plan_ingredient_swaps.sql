-- 079: a change to one ingredient of a recipe for one week's plan: use
-- something else in its place, or leave it out. The recipe itself is not
-- changed. Kept by plan and recipe (not by day and meal), so it follows the
-- recipe when its meal is moved and covers the leftovers of it too.

create table public.plan_ingredient_swaps (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  -- The ingredient as the recipe names it
  ingredient_name text not null check (char_length(ingredient_name) between 1 and 200),
  action text not null check (action in ('swap', 'omit')),
  -- What is used in its place; set for a swap, null for a leave-out
  with_name text check (with_name is null or char_length(with_name) between 1 and 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((action = 'swap') = (with_name is not null))
);

create unique index plan_ingredient_swaps_one_per_ingredient
  on public.plan_ingredient_swaps (plan_id, recipe_id, lower(ingredient_name));
create index plan_ingredient_swaps_household_idx on public.plan_ingredient_swaps (household_id);
create index plan_ingredient_swaps_recipe_idx on public.plan_ingredient_swaps (recipe_id);

alter table public.plan_ingredient_swaps enable row level security;

create policy "household members read plan_ingredient_swaps"
  on public.plan_ingredient_swaps for select
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );

-- The plan must be one of the writer's own household's plans.
create policy "household members add plan_ingredient_swaps"
  on public.plan_ingredient_swaps for insert
  to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and created_by = (select auth.uid())
    and exists (select 1 from public.meal_plans mp where mp.id = plan_ingredient_swaps.plan_id and mp.household_id = plan_ingredient_swaps.household_id)
  );

create policy "household members change plan_ingredient_swaps"
  on public.plan_ingredient_swaps for update
  to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check (
    household_id = (select public.get_user_household_id())
    and exists (select 1 from public.meal_plans mp where mp.id = plan_ingredient_swaps.plan_id and mp.household_id = plan_ingredient_swaps.household_id)
  );

create policy "household members remove plan_ingredient_swaps"
  on public.plan_ingredient_swaps for delete
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );
