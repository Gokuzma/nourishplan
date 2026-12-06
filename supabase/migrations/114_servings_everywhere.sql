-- 114: amounts in servings and packages, and more of a label on stock.
-- A change to a recipe for the week can be given in servings of the food
-- used (two servings of the pancake mix) or in packages of it, as well as by
-- weight or count; with_grams still says what that comes to. An inventory
-- item can carry the rest of its label for a serving: fibre, sugar, sodium
-- and any other nutrients, so what is logged from it carries them too.

alter table public.plan_ingredient_swaps drop constraint if exists plan_ingredient_swaps_with_unit_check;
alter table public.plan_ingredient_swaps
  add constraint plan_ingredient_swaps_with_unit_check
  check (with_unit is null or with_unit in ('g', 'ml', 'each', 'serving', 'package'));

alter table public.inventory_items
  add column serving_fiber_g numeric check (serving_fiber_g is null or serving_fiber_g >= 0),
  add column serving_sugar_g numeric check (serving_sugar_g is null or serving_sugar_g >= 0),
  add column serving_sodium_mg numeric check (serving_sodium_mg is null or serving_sodium_mg >= 0),
  add column serving_micronutrients jsonb not null default '{}'::jsonb;
