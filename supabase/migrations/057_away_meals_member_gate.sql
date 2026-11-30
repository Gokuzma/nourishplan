-- 057: tighten who an away meal can be written for (same gate as 051).
-- 056 checked only the household and the author, so a row could name a person
-- or a plan from another household, and any member could write one for any
-- adult. Now the plan and the person must belong to the writer's household,
-- and the person must be the writer, a profile the writer created, or (for an
-- admin) anyone in the household.

create or replace function public.can_write_away_meal(
  p_household_id uuid, p_plan_id uuid, p_member_user_id uuid, p_member_profile_id uuid
) returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p_household_id = public.get_user_household_id()
    and exists (select 1 from public.meal_plans mp where mp.id = p_plan_id and mp.household_id = p_household_id)
    and (
      p_member_user_id = (select auth.uid())
      or (p_member_profile_id is not null and exists (
        select 1 from public.member_profiles pr
        where pr.id = p_member_profile_id and pr.household_id = p_household_id and pr.managed_by = (select auth.uid())
      ))
      or (public.get_user_household_role() = 'admin' and (
        (p_member_user_id is not null and exists (
          select 1 from public.household_members hm
          where hm.household_id = p_household_id and hm.user_id = p_member_user_id
        ))
        or (p_member_profile_id is not null and exists (
          select 1 from public.member_profiles pr
          where pr.id = p_member_profile_id and pr.household_id = p_household_id
        ))
      ))
    );
$$;

drop policy "household members add away_meals" on public.away_meals;
create policy "household members add away_meals"
  on public.away_meals for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and public.can_write_away_meal(household_id, plan_id, member_user_id, member_profile_id)
  );

drop policy "household members change away_meals" on public.away_meals;
create policy "household members change away_meals"
  on public.away_meals for update
  to authenticated
  using ( household_id = public.get_user_household_id() )
  with check ( public.can_write_away_meal(household_id, plan_id, member_user_id, member_profile_id) );
