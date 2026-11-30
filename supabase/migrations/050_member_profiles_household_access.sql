-- 050: a household's managed profiles belong to the household.
--
-- Until now a managed profile (a child, usually) could be seen only by the
-- adult who created it. In a household with two adults each added the same
-- child without seeing the other's entry, and the planner, which sees every
-- profile, sized meals and shopping for both.
--
-- Now every member of the household can see its profiles; the adult who
-- created one, or any household admin, can change or remove it; a new profile
-- must be in the creator's own household.

drop policy "admins manage member_profiles" on public.member_profiles;

create policy "household members read member_profiles"
  on public.member_profiles for select
  to authenticated
  using ( household_id = public.get_user_household_id() );

create policy "members add member_profiles to own household"
  on public.member_profiles for insert
  to authenticated
  with check (
    household_id = public.get_user_household_id()
    and managed_by = (select auth.uid())
  );

create policy "manager or admin update member_profiles"
  on public.member_profiles for update
  to authenticated
  using (
    household_id = public.get_user_household_id()
    and (managed_by = (select auth.uid()) or public.get_user_household_role() = 'admin')
  )
  with check ( household_id = public.get_user_household_id() );

create policy "manager or admin delete member_profiles"
  on public.member_profiles for delete
  to authenticated
  using (
    household_id = public.get_user_household_id()
    and (managed_by = (select auth.uid()) or public.get_user_household_role() = 'admin')
  );
