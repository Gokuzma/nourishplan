-- 094: a note board for the household. Anyone in the household writes a
-- short note; everyone in it sees them, and anyone in it can clear one away
-- (a note is a message left on the fridge, not a private record).

create table public.household_notes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  written_by uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index household_notes_household_idx on public.household_notes (household_id, created_at desc);

alter table public.household_notes enable row level security;

create policy "household members read household_notes"
  on public.household_notes for select
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members write household_notes"
  on public.household_notes for insert
  to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and written_by = (select auth.uid())
  );

create policy "household members clear household_notes"
  on public.household_notes for delete
  to authenticated
  using ( household_id = (select public.get_user_household_id()) );
