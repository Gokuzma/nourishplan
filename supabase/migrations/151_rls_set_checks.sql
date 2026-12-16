-- 151: three busy row security rules check a whole request at once.
-- recipe_ingredients, meal_items and meal_plan_slots each asked "does this
-- row's recipe / meal / plan belong to my household?" with a correlated EXISTS,
-- which Postgres runs again for every row: a cookbook list looked up a recipe
-- 3,600 times (once per ingredient). Written as "id IN (the ids my household
-- owns)", the list of ids is built once per query and each row is a hash
-- lookup. The rules allow and deny exactly what they did before.

alter policy "recipe members read recipe_ingredients" on public.recipe_ingredients
  using (recipe_id in (select r.id from public.recipes r where r.household_id = (select get_user_household_id())));
alter policy "recipe members update recipe_ingredients" on public.recipe_ingredients
  using (recipe_id in (select r.id from public.recipes r where r.household_id = (select get_user_household_id())));
alter policy "recipe members delete recipe_ingredients" on public.recipe_ingredients
  using (recipe_id in (select r.id from public.recipes r where r.household_id = (select get_user_household_id())));

alter policy "meal members read meal_items" on public.meal_items
  using (meal_id in (select m.id from public.meals m join public.household_members hm on hm.household_id = m.household_id where hm.user_id = (select auth.uid())));
alter policy "meal members update meal_items" on public.meal_items
  using (meal_id in (select m.id from public.meals m join public.household_members hm on hm.household_id = m.household_id where hm.user_id = (select auth.uid())));
alter policy "meal members delete meal_items" on public.meal_items
  using (meal_id in (select m.id from public.meals m join public.household_members hm on hm.household_id = m.household_id where hm.user_id = (select auth.uid())));

alter policy "plan members read meal_plan_slots" on public.meal_plan_slots
  using (plan_id in (select mp.id from public.meal_plans mp join public.household_members hm on hm.household_id = mp.household_id where hm.user_id = (select auth.uid())));
alter policy "plan members update meal_plan_slots" on public.meal_plan_slots
  using (plan_id in (select mp.id from public.meal_plans mp join public.household_members hm on hm.household_id = mp.household_id where hm.user_id = (select auth.uid())));
alter policy "plan members delete meal_plan_slots" on public.meal_plan_slots
  using (plan_id in (select mp.id from public.meal_plans mp join public.household_members hm on hm.household_id = mp.household_id where hm.user_id = (select auth.uid())));
