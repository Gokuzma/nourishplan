-- 134: new accounts only while an invite is open.
--
-- Sign-up was open to anyone with the address, with no email check: a stranger
-- could make an account, start a household and use the AI features. Turning
-- sign-up off would also stop the people you invite, so instead Supabase Auth
-- asks this function before creating any account (the "before user created"
-- hook, switched on in the project's auth settings, 2026-12-10). It allows one
-- only while some household has an invite link that is unused and not expired
-- (links last 7 days). Signing in to an existing account is not affected.

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.household_invites
    where used_at is null and expires_at > now()
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'New accounts are by invitation. Ask your household''s admin for an invite link, then open it to sign up.'
  ));
end;
$$;

revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
