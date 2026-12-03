-- 102: a planned meal nobody ate, or one person passed on, is put away from
-- the journal's "planned, not logged" list for that day. The plan itself is
-- not changed. member_id is the person whose journal it is put away from (a
-- member's user id or a child's profile id); null puts it away for everyone.

create table public.plan_slot_skips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  slot_id uuid not null references public.meal_plan_slots(id) on delete cascade,
  log_date date not null,
  member_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index plan_slot_skips_household_date_idx on public.plan_slot_skips (household_id, log_date);
create index plan_slot_skips_slot_idx on public.plan_slot_skips (slot_id);

alter table public.plan_slot_skips enable row level security;

create policy "household members read plan_slot_skips"
  on public.plan_slot_skips for select
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members write plan_slot_skips"
  on public.plan_slot_skips for insert
  to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and created_by = (select auth.uid())
  );

create policy "household members clear plan_slot_skips"
  on public.plan_slot_skips for delete
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );
