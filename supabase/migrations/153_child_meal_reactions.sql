-- 153: how a child took to a meal, kept apart from the star ratings.
-- Stars feed the planner (favourites, new-recipe picks, AI tags); these do not:
-- nothing that plans meals reads this table. One row per child, recipe and day
-- it was eaten: loved it, ate some, wouldn't eat it, or 'skipped' (the child
-- didn't have it that day, so the prompt goes away and it isn't counted).
-- The recipe name is kept so the history survives a recipe being deleted.

create table public.child_meal_reactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_profile_id uuid not null references public.member_profiles(id) on delete cascade,
  recipe_id uuid references public.recipes(id) on delete set null,
  recipe_name text not null check (char_length(btrim(recipe_name)) between 1 and 200),
  eaten_on date not null,
  reaction text not null check (reaction in ('loved', 'some', 'refused', 'skipped')),
  note text check (note is null or char_length(note) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index child_meal_reactions_one_per_day
  on public.child_meal_reactions (member_profile_id, recipe_id, eaten_on);
create index child_meal_reactions_household_day
  on public.child_meal_reactions (household_id, eaten_on desc);
create index child_meal_reactions_recipe
  on public.child_meal_reactions (recipe_id);

alter table public.child_meal_reactions enable row level security;

create policy "household members read child_meal_reactions"
  on public.child_meal_reactions for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert child_meal_reactions"
  on public.child_meal_reactions for insert to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and member_profile_id in (
      select mp.id from public.member_profiles mp
      where mp.household_id = (select public.get_user_household_id())
    )
  );

create policy "household members update child_meal_reactions"
  on public.child_meal_reactions for update to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check (
    household_id = (select public.get_user_household_id())
    and member_profile_id in (
      select mp.id from public.member_profiles mp
      where mp.household_id = (select public.get_user_household_id())
    )
  );

create policy "household members delete child_meal_reactions"
  on public.child_meal_reactions for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create trigger child_meal_reactions_updated_at
  before update on public.child_meal_reactions
  for each row execute function public.set_updated_at();

notify pgrst, 'reload schema';
