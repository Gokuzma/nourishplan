-- 162: a planned meal made from one recipe takes the recipe's new name when the
-- recipe is renamed. A meal keeps its own name (the plan shows it), written once
-- when the meal was made, so a renamed recipe went on showing its old name on the
-- plan ("PC Protein Pancake Mix" after it became "PC Protein Pancakes with Berries").
-- Only a meal still called by the old name follows: one named by hand keeps its name.
create or replace function public.recipes_meals_follow_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.name is distinct from old.name then
    update meals m
       set name = new.name
     where m.name = old.name
       and m.household_id = new.household_id
       and exists (select 1 from meal_items mi where mi.meal_id = m.id and mi.item_type = 'recipe' and mi.item_id = new.id::text)
       and (select count(*) from meal_items mi where mi.meal_id = m.id) = 1;
  end if;
  return null;
end;
$$;

revoke all on function public.recipes_meals_follow_name() from public, anon, authenticated;

drop trigger if exists recipes_meals_follow_name on recipes;
create trigger recipes_meals_follow_name
  after update of name on recipes
  for each row execute function public.recipes_meals_follow_name();
