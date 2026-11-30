-- 052: a notice for an adult when someone else changes their diet or
-- won't-eat list.
--
-- Any household member can already change these rows for another adult at the
-- database level, and admins can now do it from the Household page. The adult
-- whose settings changed is told the next time they open the app. The notice
-- is written by a trigger, so it cannot be skipped by whatever made the change.

create table public.member_notices (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(message) <= 300),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index member_notices_unread_idx on public.member_notices (user_id) where read_at is null;

alter table public.member_notices enable row level security;

create policy "people read their own notices"
  on public.member_notices for select
  to authenticated
  using ( user_id = (select auth.uid()) );

create policy "people mark their own notices read"
  on public.member_notices for update
  to authenticated
  using ( user_id = (select auth.uid()) )
  with check ( user_id = (select auth.uid()) );

-- No insert or delete policy: only the trigger below writes notices.

create or replace function public.notify_member_of_diet_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  affected uuid;
  household uuid;
  actor_name text;
  what text;
begin
  if tg_op = 'DELETE' then
    affected := old.member_user_id; household := old.household_id;
  else
    affected := new.member_user_id; household := new.household_id;
  end if;
  -- Only an adult's own settings, changed by someone else who is signed in
  if actor is null or affected is null or affected = actor then
    return coalesce(new, old);
  end if;

  select coalesce(nullif(trim(p.display_name), ''), 'Someone in your household')
    into actor_name from public.profiles p where p.id = actor;
  actor_name := coalesce(actor_name, 'Someone in your household');

  if tg_table_name = 'wont_eat_entries' then
    what := case tg_op
      when 'INSERT' then 'added "' || left(new.food_name, 80) || '" to your won''t-eat list'
      when 'DELETE' then 'removed "' || left(old.food_name, 80) || '" from your won''t-eat list'
      else 'changed "' || left(new.food_name, 80) || '" on your won''t-eat list'
    end;
  else
    what := 'changed your dietary restrictions';
  end if;

  insert into public.member_notices (household_id, user_id, message)
  values (household, affected, left(actor_name, 60) || ' ' || what || '.');
  return coalesce(new, old);
end;
$$;

revoke all on function public.notify_member_of_diet_change() from public, anon, authenticated;

create trigger dietary_restrictions_notify_member
  after insert or update or delete on public.dietary_restrictions
  for each row execute function public.notify_member_of_diet_change();

create trigger wont_eat_entries_notify_member
  after insert or update or delete on public.wont_eat_entries
  for each row execute function public.notify_member_of_diet_change();
