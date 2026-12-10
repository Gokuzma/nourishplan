-- 133: the rest of the 2026-12-10 audit's database recommendations.
--
-- 1. One household per account. The app has always assumed it
--    (get_user_household_id takes the first one found); now the database
--    holds it to that.
-- 2. Whoever created a recipe, meal, food, plan or template could still edit
--    or delete it after leaving the household. The rules now ask that it is
--    in the caller's own household first.
-- 3. Indexes for the foreign keys that had none (65), before the tables grow.

create unique index household_members_one_household_per_user on public.household_members (user_id);

alter policy "creator or admin updates custom_foods" on public.custom_foods
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'))
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin deletes custom_foods" on public.custom_foods
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'));

alter policy "creator or admin updates meals" on public.meals
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'))
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin deletes meals" on public.meals
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'));

alter policy "creator or admin updates recipes" on public.recipes
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'))
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin deletes recipes" on public.recipes
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'));

alter policy "creator or admin updates meal_plans" on public.meal_plans
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'))
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin deletes meal_plans" on public.meal_plans
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'));

alter policy "creator or admin updates meal_plan_templates" on public.meal_plan_templates
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'))
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin deletes meal_plan_templates" on public.meal_plan_templates
  using ((household_id = (select public.get_user_household_id()))
    and (created_by = (select auth.uid()) or (select public.get_user_household_role()) = 'admin'));

create index if not exists ai_recipe_tags_recipe_id_idx on public.ai_recipe_tags (recipe_id);
create index if not exists away_meals_created_by_idx on public.away_meals (created_by);
create index if not exists away_meals_member_profile_id_idx on public.away_meals (member_profile_id);
create index if not exists away_meals_member_user_id_idx on public.away_meals (member_user_id);
create index if not exists cook_sessions_meal_id_idx on public.cook_sessions (meal_id);
create index if not exists cook_sessions_recipe_id_idx on public.cook_sessions (recipe_id);
create index if not exists custom_foods_created_by_idx on public.custom_foods (created_by);
create index if not exists custom_foods_household_id_idx on public.custom_foods (household_id);
create index if not exists day_closings_closed_by_idx on public.day_closings (closed_by);
create index if not exists dietary_restrictions_household_id_idx on public.dietary_restrictions (household_id);
create index if not exists dietary_restrictions_member_profile_id_idx on public.dietary_restrictions (member_profile_id);
create index if not exists dietary_restrictions_member_user_id_idx on public.dietary_restrictions (member_user_id);
create index if not exists food_logs_logged_by_idx on public.food_logs (logged_by);
create index if not exists food_logs_meal_id_idx on public.food_logs (meal_id);
create index if not exists food_prices_created_by_idx on public.food_prices (created_by);
create index if not exists grocery_items_checked_by_idx on public.grocery_items (checked_by);
create index if not exists grocery_items_household_id_idx on public.grocery_items (household_id);
create index if not exists grocery_items_list_id_idx on public.grocery_items (list_id);
create index if not exists grocery_lists_generated_by_idx on public.grocery_lists (generated_by);
create index if not exists household_done_marks_done_by_idx on public.household_done_marks (done_by);
create index if not exists household_invites_created_by_idx on public.household_invites (created_by);
create index if not exists household_invites_household_id_idx on public.household_invites (household_id);
create index if not exists household_notes_written_by_idx on public.household_notes (written_by);
create index if not exists inventory_items_added_by_idx on public.inventory_items (added_by);
create index if not exists meal_plan_slots_meal_id_idx on public.meal_plan_slots (meal_id);
create index if not exists meal_plan_template_slots_meal_id_idx on public.meal_plan_template_slots (meal_id);
create index if not exists meal_plan_templates_created_by_idx on public.meal_plan_templates (created_by);
create index if not exists meal_plan_templates_household_id_idx on public.meal_plan_templates (household_id);
create index if not exists meal_plans_created_by_idx on public.meal_plans (created_by);
create index if not exists meals_created_by_idx on public.meals (created_by);
create index if not exists meals_household_id_idx on public.meals (household_id);
create index if not exists member_notices_household_id_idx on public.member_notices (household_id);
create index if not exists member_profiles_household_id_idx on public.member_profiles (household_id);
create index if not exists member_profiles_managed_by_idx on public.member_profiles (managed_by);
create index if not exists member_schedule_exceptions_household_id_idx on public.member_schedule_exceptions (household_id);
create index if not exists member_schedule_exceptions_member_profile_id_idx on public.member_schedule_exceptions (member_profile_id);
create index if not exists member_schedule_exceptions_member_user_id_idx on public.member_schedule_exceptions (member_user_id);
create index if not exists member_schedule_slots_household_id_idx on public.member_schedule_slots (household_id);
create index if not exists member_schedule_slots_member_profile_id_idx on public.member_schedule_slots (member_profile_id);
create index if not exists member_schedule_slots_member_user_id_idx on public.member_schedule_slots (member_user_id);
create index if not exists nutrition_targets_member_profile_id_idx on public.nutrition_targets (member_profile_id);
create index if not exists nutrition_targets_user_id_idx on public.nutrition_targets (user_id);
create index if not exists plan_chat_messages_household_id_idx on public.plan_chat_messages (household_id);
create index if not exists plan_chat_messages_user_id_idx on public.plan_chat_messages (user_id);
create index if not exists plan_extras_created_by_idx on public.plan_extras (created_by);
create index if not exists plan_generations_plan_id_idx on public.plan_generations (plan_id);
create index if not exists plan_generations_triggered_by_idx on public.plan_generations (triggered_by);
create index if not exists plan_ingredient_swaps_created_by_idx on public.plan_ingredient_swaps (created_by);
create index if not exists plan_ingredient_swaps_rule_id_idx on public.plan_ingredient_swaps (rule_id);
create index if not exists plan_slot_skips_created_by_idx on public.plan_slot_skips (created_by);
create index if not exists recipe_chat_messages_user_id_idx on public.recipe_chat_messages (user_id);
create index if not exists recipe_ingredients_recipe_id_idx on public.recipe_ingredients (recipe_id);
create index if not exists recipe_ratings_household_id_idx on public.recipe_ratings (household_id);
create index if not exists recipe_ratings_rated_by_member_profile_id_idx on public.recipe_ratings (rated_by_member_profile_id);
create index if not exists recipe_ratings_rated_by_user_id_idx on public.recipe_ratings (rated_by_user_id);
create index if not exists recipes_created_by_idx on public.recipes (created_by);
create index if not exists slot_sides_created_by_idx on public.slot_sides (created_by);
create index if not exists spend_logs_household_id_idx on public.spend_logs (household_id);
create index if not exists spend_logs_logged_by_idx on public.spend_logs (logged_by);
create index if not exists swap_rule_skips_household_id_idx on public.swap_rule_skips (household_id);
create index if not exists swap_rule_skips_rule_id_idx on public.swap_rule_skips (rule_id);
create index if not exists swap_rules_created_by_idx on public.swap_rules (created_by);
create index if not exists wont_eat_entries_household_id_idx on public.wont_eat_entries (household_id);
create index if not exists wont_eat_entries_member_profile_id_idx on public.wont_eat_entries (member_profile_id);
create index if not exists wont_eat_entries_member_user_id_idx on public.wont_eat_entries (member_user_id);

notify pgrst, 'reload schema';
