-- 138: meal ideas kept on the Recipes page. A plan run suggests recipes for
-- meals the cookbook could not fill. Until now they lived only on that run, so
-- starting the week over or generating again lost them. They are kept here,
-- once per name, until someone adds one to the cookbook (recipe_id is set) or
-- dismisses it.

create table public.recipe_ideas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text check (description is null or char_length(description) <= 500),
  prep_minutes integer check (prep_minutes is null or prep_minutes between 0 and 1440),
  -- The week of the plan that suggested it
  week_start date,
  recipe_id uuid references public.recipes(id) on delete set null,
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index recipe_ideas_household_name on public.recipe_ideas (household_id, lower(btrim(name)));

alter table public.recipe_ideas enable row level security;

create policy "household members read recipe_ideas"
  on public.recipe_ideas for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert recipe_ideas"
  on public.recipe_ideas for insert to authenticated
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members update recipe_ideas"
  on public.recipe_ideas for update to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members delete recipe_ideas"
  on public.recipe_ideas for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

-- The ideas runs have already made, kept from the runs still on file
insert into public.recipe_ideas (household_id, name, description, prep_minutes, week_start, created_at)
select distinct on (g.household_id, lower(btrim(idea->>'name')))
  g.household_id,
  left(btrim(idea->>'name'), 120),
  left(idea->>'description', 500),
  case when (idea->>'prepMinutes') ~ '^\d+$' and (idea->>'prepMinutes')::int <= 1440 then (idea->>'prepMinutes')::int end,
  p.week_start,
  g.created_at
from public.plan_generations g
join public.meal_plans p on p.id = g.plan_id
cross join lateral jsonb_array_elements(coalesce(g.constraint_snapshot->'suggestedRecipes', '[]'::jsonb)) idea
where char_length(btrim(coalesce(idea->>'name', ''))) between 1 and 120
order by g.household_id, lower(btrim(idea->>'name')), g.created_at desc
on conflict do nothing;

-- An idea already in the cookbook counts as added
update public.recipe_ideas i
set recipe_id = r.id
from public.recipes r
where r.household_id = i.household_id and r.deleted_at is null and lower(btrim(r.name)) = lower(btrim(i.name)) and i.recipe_id is null;
