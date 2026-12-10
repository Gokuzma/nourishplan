-- 132: close two ways into someone else's household (audit 2026-12-10).
--
-- 1. "creator inserts self as admin" let any signed-in user add themselves as
--    admin of ANY household whose id they knew: it never checked the household
--    was the new one they had just created. It now only works on a household
--    with no members yet.
-- 2. Every signed-in user could list every open invite (token and household
--    id included), and "invite_join_as_member" let them join any household
--    that had an open invite, token or no token. Joining now goes through
--    join_household_with_invite(token), which is the only way to use an
--    invite; open invites are readable only by the household that made them.
-- Also: "admins insert members" (unused by the app) let an admin put any user
-- into their own household; and three update rules let a row be moved into
-- another household.

-- Whether a household has no members yet (the one a person has just created)
create or replace function public.household_is_empty(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.household_members where household_id = p_household_id);
$$;
revoke all on function public.household_is_empty(uuid) from public, anon;
grant execute on function public.household_is_empty(uuid) to authenticated;

drop policy "creator inserts self as admin" on public.household_members;
create policy "creator inserts self as admin"
  on public.household_members for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'admin'::public.household_role
    and public.household_is_empty(household_id)
  );

drop policy "invite_join_as_member" on public.household_members;
drop policy "admins insert members" on public.household_members;

-- Open invites: only the household that made them can list them
drop policy "authenticated read valid invites" on public.household_invites;
create policy "members read own household invites"
  on public.household_invites for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

-- What an invite link offers, shown before joining. The token is the secret.
create or replace function public.invite_preview(p_token text)
returns table (invite_role public.household_role, household_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(i.role, 'member'::public.household_role), h.name
  from public.household_invites i
  join public.households h on h.id = i.household_id
  where i.token = p_token and i.used_at is null and i.expires_at > now();
$$;
revoke all on function public.invite_preview(text) from public, anon;
grant execute on function public.invite_preview(text) to authenticated;

-- Joins the caller to the household an invite link is for, in the invite's
-- role, and uses the invite up.
create or replace function public.join_household_with_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  invite record;
begin
  if caller_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select i.id, i.household_id, coalesce(i.role, 'member'::public.household_role) as role
  into invite
  from public.household_invites i
  where i.token = p_token and i.used_at is null and i.expires_at > now()
  for update;

  if invite.id is null then
    raise exception 'Invalid or expired invite link.' using errcode = 'P0002';
  end if;

  -- Already in this household: the unique key raises 23505, as before
  insert into public.household_members (household_id, user_id, role)
  values (invite.household_id, caller_id, invite.role);

  update public.household_invites set used_at = now() where id = invite.id;

  return jsonb_build_object('household_id', invite.household_id, 'role', invite.role);
end;
$$;
revoke all on function public.join_household_with_invite(text) from public, anon;
grant execute on function public.join_household_with_invite(text) to authenticated;

-- No longer called by the app; they answered anyone, signed in or not
revoke all on function public.mark_invite_used(uuid) from public, anon, authenticated;
revoke all on function public.has_valid_invite(uuid) from public, anon, authenticated;

-- A recipe, meal or food can be edited, but not moved into another household
alter policy "creator or admin updates recipes" on public.recipes
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin updates meals" on public.meals
  with check ( household_id = (select public.get_user_household_id()) );
alter policy "creator or admin updates custom_foods" on public.custom_foods
  with check ( household_id = (select public.get_user_household_id()) );

notify pgrst, 'reload schema';
