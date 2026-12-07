-- 121: a kitchen timer's backup. A phone that is locked, or has put the app
-- away, cannot ring a timer itself, so cook mode tells the server when the timer
-- ends and which device set it (its push endpoint). The server sends that device
-- a notification when it ends and again every half minute until the timer is
-- stopped (the row is deleted) or for five minutes. Rows are each person's own.

create table public.cook_timer_alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null,
  label text not null default '' check (char_length(label) <= 200),
  title text not null default 'Timer done' check (char_length(title) <= 120),
  url text not null default '/' check (char_length(url) <= 500),
  fire_at timestamptz not null,
  last_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index cook_timer_alarms_fire_at_idx on public.cook_timer_alarms (fire_at);
create index cook_timer_alarms_user_idx on public.cook_timer_alarms (user_id);

alter table public.cook_timer_alarms enable row level security;

create policy "own timer alarms are read" on public.cook_timer_alarms
  for select to authenticated using (user_id = (select auth.uid()));

-- Only to a device of one's own: the endpoint must be one of the person's push subscriptions
create policy "own timer alarms are set" on public.cook_timer_alarms
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.push_subscriptions s where s.endpoint = cook_timer_alarms.endpoint and s.user_id = (select auth.uid()))
  );

create policy "own timer alarms are stopped" on public.cook_timer_alarms
  for delete to authenticated using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
