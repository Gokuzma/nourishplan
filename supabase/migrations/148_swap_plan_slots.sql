-- 148: swapping two planned meals moves everything that belongs to each meal
-- with it, in one step. The app used to swap by putting each meal into the
-- other's slot, which wipes a slot's meal settings: Tuesday's pulled pork,
-- the leftovers of Monday's slow cooker, lost its leftovers mark when it moved
-- from dinner to lunch, so it asked to be cooked again and Monday's batch
-- shrank. What stays with the slot: its place, who eats it (the schedule),
-- packed lunches, skips and meals away.
create or replace function public.swap_plan_slots(p_slot_a uuid, p_slot_b uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  a public.meal_plan_slots%rowtype;
  b public.meal_plan_slots%rowtype;
begin
  select * into a from public.meal_plan_slots where id = p_slot_a for update;
  select * into b from public.meal_plan_slots where id = p_slot_b for update;
  if a.id is null or b.id is null or a.plan_id <> b.plan_id or a.id = b.id then
    raise exception 'swap_plan_slots: two different slots of the same plan are needed';
  end if;

  update public.meal_plan_slots set
    meal_id = b.meal_id, is_override = b.is_override, is_locked = b.is_locked,
    generation_rationale = b.generation_rationale, fill_source = b.fill_source, fill_note = b.fill_note,
    extra_portions = b.extra_portions, freezer_portions = b.freezer_portions, is_placeholder = b.is_placeholder,
    leftover_of_day = b.leftover_of_day, leftover_of_slot = b.leftover_of_slot,
    make_day_before = b.make_day_before, make_on_day = b.make_on_day,
    cook_servings = b.cook_servings, cook_servings_meal_id = b.cook_servings_meal_id,
    member_servings = b.member_servings, member_servings_meal_id = b.member_servings_meal_id
  where id = a.id;

  update public.meal_plan_slots set
    meal_id = a.meal_id, is_override = a.is_override, is_locked = a.is_locked,
    generation_rationale = a.generation_rationale, fill_source = a.fill_source, fill_note = a.fill_note,
    extra_portions = a.extra_portions, freezer_portions = a.freezer_portions, is_placeholder = a.is_placeholder,
    leftover_of_day = a.leftover_of_day, leftover_of_slot = a.leftover_of_slot,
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
end;
$$;

grant execute on function public.swap_plan_slots(uuid, uuid) to authenticated;
