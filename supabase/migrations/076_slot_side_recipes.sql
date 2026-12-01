-- 076: something added to a planned meal can be one of the household's
-- recipes (a side dish, a dessert). The description then holds the recipe's
-- name and the nutrition columns one serving of it, so it counts as a typed
-- one does. A recipe added this way is bought for; a typed one still is not.

alter table public.slot_sides
  add column recipe_id uuid references public.recipes(id) on delete cascade;

create index slot_sides_recipe_idx on public.slot_sides (recipe_id);

-- A recipe, when there is one, must be one of the writer's own household's recipes.
alter policy "household members add slot_sides"
  on public.slot_sides
  with check (
    household_id = public.get_user_household_id()
    and created_by = (select auth.uid())
    and exists (select 1 from public.meal_plans mp where mp.id = slot_sides.plan_id and mp.household_id = slot_sides.household_id)
    and (
      slot_sides.recipe_id is null
      or exists (select 1 from public.recipes r where r.id = slot_sides.recipe_id and r.household_id = slot_sides.household_id)
    )
  );

alter policy "household members change slot_sides"
  on public.slot_sides
  with check (
    household_id = public.get_user_household_id()
    and exists (select 1 from public.meal_plans mp where mp.id = slot_sides.plan_id and mp.household_id = slot_sides.household_id)
    and (
      slot_sides.recipe_id is null
      or exists (select 1 from public.recipes r where r.id = slot_sides.recipe_id and r.household_id = slot_sides.household_id)
    )
  );
