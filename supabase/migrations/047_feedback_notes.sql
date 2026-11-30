-- Ideas and bugs log. Members write a note from any screen of the app; Claude
-- Code reads and closes the notes with scripts/feedback.mjs (Management API).
-- Insert-only for signed-in users, like client_errors: there is no select,
-- update or delete policy, so a note cannot be read back through the app.
create table feedback_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- For context only (which household the author was in); no foreign key
  household_id uuid,
  author_email text not null,
  kind text not null check (kind in ('bug', 'idea')),
  body text not null check (length(body) between 1 and 4000),
  route text not null,
  context jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'done', 'wontfix')),
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index feedback_notes_status_created_idx on feedback_notes (status, created_at);
create index feedback_notes_user_id_idx on feedback_notes (user_id);

alter table feedback_notes enable row level security;

-- The author and their email must be the caller's own (no forged authorship),
-- and the household must be the caller's.
create policy "Members can log their own notes"
  on feedback_notes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and author_email = coalesce((select auth.jwt()) ->> 'email', '')
    and (household_id is null or household_id = (select public.get_user_household_id()))
  );

revoke all on feedback_notes from anon, authenticated;
grant insert on feedback_notes to authenticated;
