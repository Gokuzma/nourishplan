-- 142: a side the planner added for a meal (a carb or a veggie it needs)
-- goes when the meal in that slot is changed to one that does not need it,
-- or the slot is emptied. Sides added by hand stay. Done in the database so
-- every way of changing a meal (picker, drag, plan chat) follows it.

create or replace function public.drop_unneeded_planner_sides()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_need text;
begin
  if new.meal_id is not distinct from old.meal_id then
    return new;
  end if;

  -- What the new meal's main recipe needs alongside it; nothing when the slot is empty
  select r.needs_side into v_need
  from meal_items mi
  join recipes r on r.id::text = mi.item_id
  where new.meal_id is not null and mi.meal_id = new.meal_id and mi.item_type = 'recipe'
  order by mi.sort_order nulls last
  limit 1;

  delete from slot_sides s
  using recipes side_recipe
  where s.plan_id = new.plan_id
    and s.day_index = new.day_index
    and s.slot_name = new.slot_name
    and s.picked_by_planner
    and side_recipe.id = s.recipe_id
    and not (
      coalesce(v_need, 'none') = 'both'
      or coalesce(v_need, 'none') = side_recipe.side_kind
    );

  return new;
end;
$$;

drop trigger if exists drop_unneeded_planner_sides on public.meal_plan_slots;
create trigger drop_unneeded_planner_sides
  after update of meal_id on public.meal_plan_slots
  for each row execute function public.drop_unneeded_planner_sides();
