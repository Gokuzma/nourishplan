-- 149: row security rules call get_user_household_id(), get_user_household_role()
-- and auth.uid() once per request, not once per row.
-- A bare function call in a policy runs again for every row it checks; wrapped
-- in (select ...) Postgres runs it once and reuses the answer. One recipe list
-- ran the household lookup ~3,600 times (276 ms, 16k buffer reads), which kept
-- the small database server short of memory and swapping to disk (Supabase Disk
-- IO budget warning, 2026-12-15). Only the wrapping changes: every rule allows
-- and denies exactly what it did before.

alter policy "household members delete ai_recipe_tags" on public.ai_recipe_tags
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert ai_recipe_tags" on public.ai_recipe_tags
  with check ((household_id = (select get_user_household_id())));

alter policy "household members read ai_recipe_tags" on public.ai_recipe_tags
  using ((household_id = (select get_user_household_id())));

alter policy "household members change away_meals" on public.away_meals
  using ((household_id = (select get_user_household_id())))
  with check (can_write_away_meal(household_id, plan_id, member_user_id, member_profile_id));

alter policy "household members read away_meals" on public.away_meals
  using ((household_id = (select get_user_household_id())));

alter policy "household members remove away_meals" on public.away_meals
  using ((household_id = (select get_user_household_id())));

alter policy "Users can report their own errors" on public.client_errors
  with check ((user_id = (select auth.uid())));

alter policy "household members delete cook_sessions" on public.cook_sessions
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert cook_sessions" on public.cook_sessions
  with check ((household_id = (select get_user_household_id())));

alter policy "household members read cook_sessions" on public.cook_sessions
  using ((household_id = (select get_user_household_id())));

alter policy "household members update cook_sessions" on public.cook_sessions
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert custom_foods" on public.custom_foods
  with check (((household_id = (select get_user_household_id())) AND (created_by = ( SELECT auth.uid() AS uid))));

alter policy "household members read custom_foods" on public.custom_foods
  using (((deleted_at IS NULL) AND (household_id = (select get_user_household_id()))));

alter policy "household members delete dietary_restrictions" on public.dietary_restrictions
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert dietary_restrictions" on public.dietary_restrictions
  with check (((household_id = (select get_user_household_id())) AND ((member_user_id = ( SELECT auth.uid() AS uid)) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles mp
  WHERE ((mp.id = dietary_restrictions.member_profile_id) AND (mp.managed_by = ( SELECT auth.uid() AS uid)))))) OR (((select get_user_household_role()) = 'admin'::text) AND (((member_user_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM household_members hm
  WHERE ((hm.household_id = dietary_restrictions.household_id) AND (hm.user_id = dietary_restrictions.member_user_id))))) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles mp
  WHERE ((mp.id = dietary_restrictions.member_profile_id) AND (mp.household_id = dietary_restrictions.household_id))))))))));

alter policy "household members read dietary_restrictions" on public.dietary_restrictions
  using ((household_id = (select get_user_household_id())));

alter policy "household members update dietary_restrictions" on public.dietary_restrictions
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert food_logs" on public.food_logs
  with check (((household_id = (select get_user_household_id())) AND (logged_by = ( SELECT auth.uid() AS uid))));

alter policy "household members read food_logs" on public.food_logs
  using (((household_id = (select get_user_household_id())) AND ((is_private = false) OR (logged_by = ( SELECT auth.uid() AS uid)) OR ((select get_user_household_role()) = 'admin'::text))));

alter policy "logger or admin delete food_logs" on public.food_logs
  using (((logged_by = ( SELECT auth.uid() AS uid)) OR ((select get_user_household_role()) = 'admin'::text)));

alter policy "logger or admin update food_logs" on public.food_logs
  using (((logged_by = ( SELECT auth.uid() AS uid)) OR ((select get_user_household_role()) = 'admin'::text)));

alter policy "household members delete grocery_items" on public.grocery_items
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert grocery_items" on public.grocery_items
  with check ((household_id = (select get_user_household_id())));

alter policy "household members read grocery_items" on public.grocery_items
  using ((household_id = (select get_user_household_id())));

alter policy "household members update grocery_items" on public.grocery_items
  using ((household_id = (select get_user_household_id())));

alter policy "household members delete grocery_lists" on public.grocery_lists
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert grocery_lists" on public.grocery_lists
  with check ((household_id = (select get_user_household_id())));

alter policy "household members read grocery_lists" on public.grocery_lists
  using ((household_id = (select get_user_household_id())));

alter policy "household members update grocery_lists" on public.grocery_lists
  using ((household_id = (select get_user_household_id())));

alter policy "members read all household members" on public.household_members
  using ((household_id = (select get_user_household_id())));

alter policy "household members read member_profiles" on public.member_profiles
  using ((household_id = (select get_user_household_id())));

alter policy "manager or admin delete member_profiles" on public.member_profiles
  using (((household_id = (select get_user_household_id())) AND ((managed_by = ( SELECT auth.uid() AS uid)) OR ((select get_user_household_role()) = 'admin'::text))));

alter policy "manager or admin update member_profiles" on public.member_profiles
  using (((household_id = (select get_user_household_id())) AND ((managed_by = ( SELECT auth.uid() AS uid)) OR ((select get_user_household_role()) = 'admin'::text))))
  with check ((household_id = (select get_user_household_id())));

alter policy "members add member_profiles to own household" on public.member_profiles
  with check (((household_id = (select get_user_household_id())) AND (managed_by = ( SELECT auth.uid() AS uid))));

alter policy "household members delete member_schedule_exceptions" on public.member_schedule_exceptions
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert member_schedule_exceptions" on public.member_schedule_exceptions
  with check (((household_id = (select get_user_household_id())) AND ((member_user_id = (select auth.uid())) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles
  WHERE ((member_profiles.id = member_schedule_exceptions.member_profile_id) AND (member_profiles.managed_by = (select auth.uid())))))) OR ((EXISTS ( SELECT 1
   FROM household_members
  WHERE ((household_members.household_id = member_schedule_exceptions.household_id) AND (household_members.user_id = (select auth.uid())) AND (household_members.role = 'admin'::household_role)))) AND (((member_user_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM household_members
  WHERE ((household_members.household_id = member_schedule_exceptions.household_id) AND (household_members.user_id = member_schedule_exceptions.member_user_id))))) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles
  WHERE ((member_profiles.id = member_schedule_exceptions.member_profile_id) AND (member_profiles.household_id = member_schedule_exceptions.household_id))))))))));

alter policy "household members read member_schedule_exceptions" on public.member_schedule_exceptions
  using ((household_id = (select get_user_household_id())));

alter policy "household members update member_schedule_exceptions" on public.member_schedule_exceptions
  using ((household_id = (select get_user_household_id())));

alter policy "household members delete member_schedule_slots" on public.member_schedule_slots
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert member_schedule_slots" on public.member_schedule_slots
  with check (((household_id = (select get_user_household_id())) AND ((member_user_id = (select auth.uid())) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles
  WHERE ((member_profiles.id = member_schedule_slots.member_profile_id) AND (member_profiles.managed_by = (select auth.uid())))))) OR ((EXISTS ( SELECT 1
   FROM household_members
  WHERE ((household_members.household_id = member_schedule_slots.household_id) AND (household_members.user_id = (select auth.uid())) AND (household_members.role = 'admin'::household_role)))) AND (((member_user_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM household_members
  WHERE ((household_members.household_id = member_schedule_slots.household_id) AND (household_members.user_id = member_schedule_slots.member_user_id))))) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles
  WHERE ((member_profiles.id = member_schedule_slots.member_profile_id) AND (member_profiles.household_id = member_schedule_slots.household_id))))))))));

alter policy "household members read member_schedule_slots" on public.member_schedule_slots
  using ((household_id = (select get_user_household_id())));

alter policy "household members update member_schedule_slots" on public.member_schedule_slots
  using ((household_id = (select get_user_household_id())));

alter policy "household members read nutrition_targets" on public.nutrition_targets
  using ((household_id = (select get_user_household_id())));

alter policy "member or admin delete nutrition_targets" on public.nutrition_targets
  using (((user_id = ( SELECT auth.uid() AS uid)) OR (((select get_user_household_role()) = 'admin'::text) AND (household_id = (select get_user_household_id())))));

alter policy "member or admin insert nutrition_targets" on public.nutrition_targets
  with check (((user_id = ( SELECT auth.uid() AS uid)) OR (((select get_user_household_role()) = 'admin'::text) AND (household_id = (select get_user_household_id())))));

alter policy "member or admin update nutrition_targets" on public.nutrition_targets
  using (((user_id = ( SELECT auth.uid() AS uid)) OR (((select get_user_household_role()) = 'admin'::text) AND (household_id = (select get_user_household_id())))));

alter policy "household members read plan_chat_messages" on public.plan_chat_messages
  using ((household_id = (select get_user_household_id())));

alter policy "plan_generations_insert" on public.plan_generations
  with check ((household_id = (select get_user_household_id())));

alter policy "plan_generations_select" on public.plan_generations
  using ((household_id = (select get_user_household_id())));

alter policy "household members see each other" on public.profiles
  using ((id IN ( SELECT hm.user_id
   FROM household_members hm
  WHERE (hm.household_id = (select get_user_household_id())))));

alter policy "Users can add their own push subscriptions" on public.push_subscriptions
  with check (((user_id = (select auth.uid())) AND (household_id = (select get_user_household_id()))));

alter policy "Users can remove their own push subscriptions" on public.push_subscriptions
  using ((user_id = (select auth.uid())));

alter policy "Users can see their own push subscriptions" on public.push_subscriptions
  using ((user_id = (select auth.uid())));

alter policy "Users can update their own push subscriptions" on public.push_subscriptions
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND (household_id = (select get_user_household_id()))));

alter policy "members read their own recipe_chat_messages" on public.recipe_chat_messages
  using (((household_id = (select get_user_household_id())) AND (user_id = ( SELECT auth.uid() AS uid))));

alter policy "recipe members delete recipe_ingredients" on public.recipe_ingredients
  using ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_ingredients.recipe_id) AND (r.household_id = (select get_user_household_id()))))));

alter policy "recipe members insert recipe_ingredients" on public.recipe_ingredients
  with check ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_ingredients.recipe_id) AND (r.household_id = (select get_user_household_id()))))));

alter policy "recipe members read recipe_ingredients" on public.recipe_ingredients
  using ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_ingredients.recipe_id) AND (r.household_id = (select get_user_household_id()))))));

alter policy "recipe members update recipe_ingredients" on public.recipe_ingredients
  using ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_ingredients.recipe_id) AND (r.household_id = (select get_user_household_id()))))));

alter policy "household members delete recipe_ratings" on public.recipe_ratings
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert recipe_ratings" on public.recipe_ratings
  with check (((household_id = (select get_user_household_id())) AND ((rated_by_user_id = ( SELECT auth.uid() AS uid)) OR ((rated_by_member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles mp
  WHERE ((mp.id = recipe_ratings.rated_by_member_profile_id) AND (mp.managed_by = ( SELECT auth.uid() AS uid)))))) OR (((select get_user_household_role()) = 'admin'::text) AND (((rated_by_user_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM household_members hm
  WHERE ((hm.household_id = recipe_ratings.household_id) AND (hm.user_id = recipe_ratings.rated_by_user_id))))) OR ((rated_by_member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles mp
  WHERE ((mp.id = recipe_ratings.rated_by_member_profile_id) AND (mp.household_id = recipe_ratings.household_id))))))))));

alter policy "household members read recipe_ratings" on public.recipe_ratings
  using ((household_id = (select get_user_household_id())));

alter policy "household members update recipe_ratings" on public.recipe_ratings
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert recipes" on public.recipes
  with check (((household_id = (select get_user_household_id())) AND (created_by = ( SELECT auth.uid() AS uid))));

alter policy "household members read recipes" on public.recipes
  using (((deleted_at IS NULL) AND (household_id = (select get_user_household_id()))));

alter policy "household members add slot_sides" on public.slot_sides
  with check (((household_id = (select get_user_household_id())) AND (created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM meal_plans mp
  WHERE ((mp.id = slot_sides.plan_id) AND (mp.household_id = slot_sides.household_id)))) AND ((recipe_id IS NULL) OR (EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = slot_sides.recipe_id) AND (r.household_id = slot_sides.household_id)))))));

alter policy "household members change slot_sides" on public.slot_sides
  using ((household_id = (select get_user_household_id())))
  with check (((household_id = (select get_user_household_id())) AND (EXISTS ( SELECT 1
   FROM meal_plans mp
  WHERE ((mp.id = slot_sides.plan_id) AND (mp.household_id = slot_sides.household_id)))) AND ((recipe_id IS NULL) OR (EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = slot_sides.recipe_id) AND (r.household_id = slot_sides.household_id)))))));

alter policy "household members read slot_sides" on public.slot_sides
  using ((household_id = (select get_user_household_id())));

alter policy "household members remove slot_sides" on public.slot_sides
  using ((household_id = (select get_user_household_id())));

alter policy "household members delete wont_eat_entries" on public.wont_eat_entries
  using ((household_id = (select get_user_household_id())));

alter policy "household members insert wont_eat_entries" on public.wont_eat_entries
  with check (((household_id = (select get_user_household_id())) AND ((member_user_id = ( SELECT auth.uid() AS uid)) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles mp
  WHERE ((mp.id = wont_eat_entries.member_profile_id) AND (mp.managed_by = ( SELECT auth.uid() AS uid)))))) OR (((select get_user_household_role()) = 'admin'::text) AND (((member_user_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM household_members hm
  WHERE ((hm.household_id = wont_eat_entries.household_id) AND (hm.user_id = wont_eat_entries.member_user_id))))) OR ((member_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM member_profiles mp
  WHERE ((mp.id = wont_eat_entries.member_profile_id) AND (mp.household_id = wont_eat_entries.household_id))))))))));

alter policy "household members read wont_eat_entries" on public.wont_eat_entries
  using ((household_id = (select get_user_household_id())));

alter policy "household members update wont_eat_entries" on public.wont_eat_entries
  using ((household_id = (select get_user_household_id())));

notify pgrst, 'reload schema';
