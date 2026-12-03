-- 111: the insert and update rules on plan_extras required a recipe of the
-- household, so a plain thing to make (no recipe, added in 110) was refused.
-- The rules are otherwise unchanged: the row and its plan must still belong
-- to the member's own household, and a recipe, when there is one, must too.

drop policy "household members insert plan_extras" on public.plan_extras;
create policy "household members insert plan_extras"
  on public.plan_extras for insert to authenticated
  with check (
    household_id = (select get_user_household_id())
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.meal_plans p
      where p.id = plan_id and p.household_id = (select get_user_household_id())
    )
    and (
      recipe_id is null
      or exists (
        select 1 from public.recipes r
        where r.id = recipe_id and r.household_id = (select get_user_household_id())
      )
    )
  );

drop policy "household members update plan_extras" on public.plan_extras;
create policy "household members update plan_extras"
  on public.plan_extras for update to authenticated
  using (household_id = (select get_user_household_id()))
  with check (
    household_id = (select get_user_household_id())
    and exists (
      select 1 from public.meal_plans p
      where p.id = plan_id and p.household_id = (select get_user_household_id())
    )
    and (
      recipe_id is null
      or exists (
        select 1 from public.recipes r
        where r.id = recipe_id and r.household_id = (select get_user_household_id())
      )
    )
  );
