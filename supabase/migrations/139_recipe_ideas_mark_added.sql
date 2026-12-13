-- 139: a meal idea is added once a recipe of the same name is in the cookbook.
-- The page marked it itself after writing the recipe, and that step was lost
-- when the page moved on mid-add (Hard-Boiled Eggs stayed on the list). Now
-- the database does it for every new recipe, however it was made.

create or replace function public.mark_recipe_ideas_added()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.recipe_ideas
     set recipe_id = new.id
   where household_id = new.household_id
     and recipe_id is null
     and lower(btrim(name)) = lower(btrim(new.name));
  return new;
end;
$$;

drop trigger if exists recipes_mark_ideas_added on public.recipes;
create trigger recipes_mark_ideas_added
  after insert on public.recipes
  for each row execute function public.mark_recipe_ideas_added();

-- Ideas already in the cookbook by name
update public.recipe_ideas i
   set recipe_id = r.id
  from public.recipes r
 where i.recipe_id is null
   and r.household_id = i.household_id
   and lower(btrim(r.name)) = lower(btrim(i.name));
