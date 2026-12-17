-- A record of every notification sent or skipped, kept 30 days, so a missed
-- one can be traced: which phone, which kind, and what the push service said.
-- Written only by edge functions with the service role; nothing in the app reads it.
create table if not exists push_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  subscription_id uuid,
  household_id uuid,
  title text not null,
  outcome text not null check (outcome in ('sent', 'gone', 'error', 'skipped')),
  detail text,
  push_service text
);
create index if not exists push_log_at on push_log (at);
alter table push_log enable row level security;
