-- 062: the conversation behind "Talk it through" on the Plan page.
-- A household member asks for changes to the week in their own words; the
-- planner answers and may suggest specific slot changes, kept in "changes".
-- Nothing here touches the plan: a suggestion is applied only when someone
-- accepts it. Household members can read their own household's messages.
-- There are no insert, update or delete policies: only the plan-chat edge
-- function writes, with the service role.

create table public.plan_chat_messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 4000),
  changes jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create index plan_chat_messages_plan_idx on public.plan_chat_messages (plan_id, created_at);

alter table public.plan_chat_messages enable row level security;

create policy "household members read plan_chat_messages"
  on public.plan_chat_messages for select
  to authenticated
  using ( household_id = public.get_user_household_id() );
