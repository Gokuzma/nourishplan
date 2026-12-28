-- 173: leftovers of a meal cooked in the week before. A slot could only eat the
-- leftovers of a slot of its own plan (leftover_of_day), so Sunday's dinner
-- could not be Monday's lunch. Such a slot has fill_source 'leftover', the
-- meal itself, and the date it was cooked: it is cooked and bought for nowhere
-- in this plan. The date goes as soon as the slot holds anything else.
alter table public.meal_plan_slots add column if not exists cooked_on date;

create or replace function public.clear_slot_cooked_on()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.meal_id is null or new.fill_source is distinct from 'leftover' or new.leftover_of_day is not null then
    new.cooked_on := null;
  end if;
  return new;
end;
$function$;

drop trigger if exists meal_plan_slots_clear_cooked_on on public.meal_plan_slots;
create trigger meal_plan_slots_clear_cooked_on
  before insert or update on public.meal_plan_slots
  for each row execute function public.clear_slot_cooked_on();

CREATE OR REPLACE FUNCTION public.swap_plan_slots(p_slot_a uuid, p_slot_b uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  a public.meal_plan_slots%rowtype;
  b public.meal_plan_slots%rowtype;
begin
  select * into a from public.meal_plan_slots where id = p_slot_a for update;
  select * into b from public.meal_plan_slots where id = p_slot_b for update;
  if a.id is null or b.id is null or a.plan_id <> b.plan_id or a.id = b.id then
    raise exception 'swap_plan_slots: two different slots of the same plan are needed';
  end if;

  -- The sides move with their meals below: the usual sides are not added again (migration 158)
  perform set_config('nourishplan.moving_meals', '1', true);

  update public.meal_plan_slots set
    meal_id = b.meal_id, is_override = b.is_override, is_locked = b.is_locked,
    generation_rationale = b.generation_rationale, fill_source = b.fill_source, fill_note = b.fill_note,
    extra_portions = b.extra_portions, freezer_portions = b.freezer_portions, is_placeholder = b.is_placeholder,
    leftover_of_day = b.leftover_of_day, leftover_of_slot = b.leftover_of_slot, cooked_on = b.cooked_on,
    make_day_before = b.make_day_before, make_on_day = b.make_on_day,
    cook_servings = b.cook_servings, cook_servings_meal_id = b.cook_servings_meal_id,
    member_servings = b.member_servings, member_servings_meal_id = b.member_servings_meal_id
  where id = a.id;

  update public.meal_plan_slots set
    meal_id = a.meal_id, is_override = a.is_override, is_locked = a.is_locked,
    generation_rationale = a.generation_rationale, fill_source = a.fill_source, fill_note = a.fill_note,
    extra_portions = a.extra_portions, freezer_portions = a.freezer_portions, is_placeholder = a.is_placeholder,
    leftover_of_day = a.leftover_of_day, leftover_of_slot = a.leftover_of_slot, cooked_on = a.cooked_on,
    make_day_before = a.make_day_before, make_on_day = a.make_on_day,
    cook_servings = a.cook_servings, cook_servings_meal_id = a.cook_servings_meal_id,
    member_servings = a.member_servings, member_servings_meal_id = a.member_servings_meal_id
  where id = b.id;

  -- Meals set to eat either one's leftovers follow it to its new place
  update public.meal_plan_slots s set
    leftover_of_day = case when s.leftover_of_day = a.day_index and s.leftover_of_slot = a.slot_name then b.day_index else a.day_index end,
    leftover_of_slot = case when s.leftover_of_day = a.day_index and s.leftover_of_slot = a.slot_name then b.slot_name else a.slot_name end
  where s.plan_id = a.plan_id
    and ((s.leftover_of_day = a.day_index and s.leftover_of_slot = a.slot_name)
      or (s.leftover_of_day = b.day_index and s.leftover_of_slot = b.slot_name));

  -- Leftovers can only come after the meal they are from
  update public.meal_plan_slots s set leftover_of_day = null, leftover_of_slot = null
  from public.meal_plan_slots src
  where s.plan_id = a.plan_id
    and (s.id in (a.id, b.id)
      or (s.leftover_of_day, s.leftover_of_slot) in ((a.day_index, a.slot_name), (b.day_index, b.slot_name)))
    and src.plan_id = s.plan_id and src.day_index = s.leftover_of_day and src.slot_name = s.leftover_of_slot
    and (src.day_index, src.slot_order) >= (s.day_index, s.slot_order);

  -- Leftovers of either meal with no cooking of it before them any more are cooked fresh
  update public.meal_plan_slots s set fill_source = null, fill_note = null, leftover_of_day = null, leftover_of_slot = null
  where s.plan_id = a.plan_id and s.meal_id in (a.meal_id, b.meal_id) and s.fill_source = 'leftover'
    -- Leftovers of a meal cooked before this week have no cooking of it in the week to follow
    and s.cooked_on is null
    and not exists (
      select 1 from public.meal_plan_slots src
      where src.plan_id = s.plan_id and src.meal_id = s.meal_id
        and (src.day_index, src.slot_order) < (s.day_index, s.slot_order)
        and src.fill_source is distinct from 'leftover'
    );

  -- A meal can't be made on a day after it is eaten
  update public.meal_plan_slots set make_on_day = null
  where id in (a.id, b.id) and make_on_day is not null and make_on_day > day_index;

  -- Its sides go with it
  update public.slot_sides ss set
    day_index = case when ss.day_index = a.day_index and ss.slot_name = a.slot_name then b.day_index else a.day_index end,
    slot_name = case when ss.day_index = a.day_index and ss.slot_name = a.slot_name then b.slot_name else a.slot_name end
  where ss.plan_id = a.plan_id
    and ((ss.day_index = a.day_index and ss.slot_name = a.slot_name)
      or (ss.day_index = b.day_index and ss.slot_name = b.slot_name));

  perform set_config('nourishplan.moving_meals', '', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.add_usual_sides(p_slot_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_slot public.meal_plan_slots%rowtype;
  v_household uuid;
  v_recipe uuid;
begin
  select * into v_slot from meal_plan_slots where id = p_slot_id;
  if v_slot.id is null then return; end if;

  -- The usual sides the last meal brought go; sides added by hand stay
  delete from slot_sides
  where plan_id = v_slot.plan_id and day_index = v_slot.day_index and slot_name = v_slot.slot_name and from_usual;
  if v_slot.meal_id is null then return; end if;
  -- Leftovers cooked before this week: nothing is made or bought to go with them unless it is added by hand
  if v_slot.cooked_on is not null then return; end if;

  select mp.household_id into v_household from meal_plans mp where mp.id = v_slot.plan_id;
  select r.id into v_recipe
  from meal_items mi join recipes r on r.id::text = mi.item_id
  where mi.meal_id = v_slot.meal_id and mi.item_type = 'recipe'
  order by mi.sort_order nulls last
  limit 1;
  if v_recipe is null or v_household is null then return; end if;

  insert into slot_sides (household_id, plan_id, day_index, slot_name, description, calories, protein_g, carbs_g, fat_g,
                          recipe_id, inventory_item_id, servings_each, from_usual, by_share, created_by)
  select v_household, v_slot.plan_id, v_slot.day_index, v_slot.slot_name, left(coalesce(side.name, rs.name), 200),
         coalesce(side.calories, rs.calories * rs.servings_each),
         coalesce(side.protein, rs.protein_g * rs.servings_each),
         coalesce(side.carbs, rs.carbs_g * rs.servings_each),
         coalesce(side.fat, rs.fat_g * rs.servings_each),
         rs.side_recipe_id,
         held.id,
         case when rs.side_recipe_id is null then rs.servings_each end,
         true,
         not rs.whole,
         rs.created_by
  from recipe_sides rs
  -- A recipe side: one serving of it, from its ingredients
  left join lateral (
    select r.name,
           coalesce(sum(coalesce(ri.calories_per_100g, 0) * ri.quantity_grams / 100), 0) / greatest(1, r.servings) as calories,
           coalesce(sum(coalesce(ri.protein_per_100g, 0) * ri.quantity_grams / 100), 0) / greatest(1, r.servings) as protein,
           coalesce(sum(coalesce(ri.carbs_per_100g, 0) * ri.quantity_grams / 100), 0) / greatest(1, r.servings) as carbs,
           coalesce(sum(coalesce(ri.fat_per_100g, 0) * ri.quantity_grams / 100), 0) / greatest(1, r.servings) as fat
    from recipes r left join recipe_ingredients ri on ri.recipe_id = r.id
    where r.id = rs.side_recipe_id and r.deleted_at is null
    group by r.id
  ) side on true
  -- A food from the house: the item it was picked as, else one of the same name still in the house
  left join lateral (
    select i.id from inventory_items i
    where rs.side_recipe_id is null and i.household_id = v_household and i.removed_at is null
      and (i.id = rs.inventory_item_id or lower(btrim(i.food_name)) = lower(btrim(rs.name)))
    order by (i.id = rs.inventory_item_id) desc, i.expires_at nulls last
    limit 1
  ) held on true
  where rs.recipe_id = v_recipe
    and (rs.side_recipe_id is null or side.name is not null)
  order by rs.sort_order, rs.created_at;
end;
$function$;

notify pgrst, 'reload schema';
