-- 051: a household admin can do for anyone in the household what that person
-- (or the adult who created their profile) can do for themselves.
--
-- Schedules already worked this way. Dietary restrictions, won't-eat entries
-- and recipe ratings did not: they could be added only for yourself or for a
-- profile you created, so one parent could not set another parent's child's
-- diet or rate a meal on their behalf. Reading, changing and deleting these
-- rows were already open to the whole household.

drop policy "household members insert dietary_restrictions" on public.dietary_restrictions;
create policy "household members insert dietary_restrictions"
  on public.dietary_restrictions for insert
  to authenticated
  with check (
    household_id = public.get_user_household_id()
    and (
      member_user_id = (select auth.uid())
      or (member_profile_id is not null and exists (
        select 1 from public.member_profiles mp
        where mp.id = dietary_restrictions.member_profile_id and mp.managed_by = (select auth.uid())
      ))
      or (public.get_user_household_role() = 'admin' and (
        (member_user_id is not null and exists (
          select 1 from public.household_members hm
          where hm.household_id = dietary_restrictions.household_id and hm.user_id = dietary_restrictions.member_user_id
        ))
        or (member_profile_id is not null and exists (
          select 1 from public.member_profiles mp
          where mp.id = dietary_restrictions.member_profile_id and mp.household_id = dietary_restrictions.household_id
        ))
      ))
    )
  );

drop policy "household members insert wont_eat_entries" on public.wont_eat_entries;
create policy "household members insert wont_eat_entries"
  on public.wont_eat_entries for insert
  to authenticated
  with check (
    household_id = public.get_user_household_id()
    and (
      member_user_id = (select auth.uid())
      or (member_profile_id is not null and exists (
        select 1 from public.member_profiles mp
        where mp.id = wont_eat_entries.member_profile_id and mp.managed_by = (select auth.uid())
      ))
      or (public.get_user_household_role() = 'admin' and (
        (member_user_id is not null and exists (
          select 1 from public.household_members hm
          where hm.household_id = wont_eat_entries.household_id and hm.user_id = wont_eat_entries.member_user_id
        ))
        or (member_profile_id is not null and exists (
          select 1 from public.member_profiles mp
          where mp.id = wont_eat_entries.member_profile_id and mp.household_id = wont_eat_entries.household_id
        ))
      ))
    )
  );

drop policy "household members insert recipe_ratings" on public.recipe_ratings;
create policy "household members insert recipe_ratings"
  on public.recipe_ratings for insert
  to authenticated
  with check (
    household_id = public.get_user_household_id()
    and (
      rated_by_user_id = (select auth.uid())
      or (rated_by_member_profile_id is not null and exists (
        select 1 from public.member_profiles mp
        where mp.id = recipe_ratings.rated_by_member_profile_id and mp.managed_by = (select auth.uid())
      ))
      or (public.get_user_household_role() = 'admin' and (
        (rated_by_user_id is not null and exists (
          select 1 from public.household_members hm
          where hm.household_id = recipe_ratings.household_id and hm.user_id = recipe_ratings.rated_by_user_id
        ))
        or (rated_by_member_profile_id is not null and exists (
          select 1 from public.member_profiles mp
          where mp.id = recipe_ratings.rated_by_member_profile_id and mp.household_id = recipe_ratings.household_id
        ))
      ))
    )
  );
