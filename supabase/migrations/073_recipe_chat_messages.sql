-- 073: the conversation behind "Recipe helper" on the Recipes page.
-- A household member describes the recipes they need; the helper answers and
-- may draft recipes, kept in "recipes". Nothing here is a saved recipe: a
-- draft becomes one only when someone saves it. Each member has their own
-- conversation, so both sides of it carry that member's user_id, and a member
-- reads only their own messages. "Start over" sets cleared_at rather than
-- deleting, because the daily message limit is counted from this table.
-- There are no insert, update or delete policies: only the recipe-chat edge
-- function writes, with the service role.

create table public.recipe_chat_messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 4000),
  recipes jsonb not null default '[]',
  cleared_at timestamptz,
  created_at timestamptz not null default now()
);

create index recipe_chat_messages_user_idx on public.recipe_chat_messages (household_id, user_id, created_at);

alter table public.recipe_chat_messages enable row level security;

create policy "members read their own recipe_chat_messages"
  on public.recipe_chat_messages for select
  to authenticated
  using ( household_id = public.get_user_household_id() and user_id = (select auth.uid()) );
