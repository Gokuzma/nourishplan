-- 107: a thaw or a prep ticked off is ticked off for the whole household, not
-- only on the device that tapped it. One row per thing done; the unique key
-- makes the second device's tap a no-op, so the board gets one note, once.
-- key is "thaw:<week>:<inventory item>:<day>" or "prep:<week>:<slot>".

create table public.household_done_marks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  done_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (household_id, key)
);

alter table public.household_done_marks enable row level security;

create policy "household members read household_done_marks"
  on public.household_done_marks for select
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members write household_done_marks"
  on public.household_done_marks for insert
  to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and done_by = (select auth.uid())
  );
