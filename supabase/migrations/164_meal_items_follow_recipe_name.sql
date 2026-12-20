-- 164: the recipe's name kept on a meal's item follows a rename too. 162 moved
-- the meal's own name, but meal_items.item_name stayed, and the grocery list
-- reads that one: after "PC Protein Pancake Mix" became "PC Protein Pancakes
-- with Berries", the list still said "for PC Protein Pancake Mix".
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

    update meal_items mi
       set item_name = new.name
     where mi.item_type = 'recipe'
       and mi.item_id = new.id::text
       and mi.item_name is distinct from new.name;
  end if;
  return null;
end;
$$;

revoke all on function public.recipes_meals_follow_name() from public, anon, authenticated;

-- Items left with an old name by earlier renames
update meal_items mi
   set item_name = r.name
  from recipes r
 where mi.item_type = 'recipe'
   and mi.item_id = r.id::text
   and r.deleted_at is null
   and mi.item_name is distinct from r.name;
