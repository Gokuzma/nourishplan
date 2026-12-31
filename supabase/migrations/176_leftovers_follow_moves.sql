-- 176: a meal keeps its leftovers wherever it is moved. Swapping leftovers in
-- front of the meal they came from used to drop the mark, so the week had two
-- cooks of it: half came out of the inventory on the first day and the rest was
-- asked for on the next. Now the one that comes first is the cook and the other
-- its leftovers. Moving a meal to an empty slot, or in place of another, goes
-- through the same swap (move_plan_slot), so it keeps everything that is its own.

-- While two meals trade places their leftovers must not take on the other meal
-- (the swap moves the marks itself)
create or replace function public.sync_leftover_slots()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if coalesce(current_setting('nourishplan.moving_meals', true), '') = '1' then
    return null;
  end if;
  update public.meal_plan_slots d
     set meal_id = new.meal_id
   where d.plan_id = new.plan_id
     and d.leftover_of_day = new.day_index
     and d.leftover_of_slot = new.slot_name
     and d.id <> new.id
     and d.meal_id is distinct from new.meal_id;
  return null;
end;
$function$;

create or replace function public.settle_leftovers(p_plan_id uuid, p_meal_ids uuid[])
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_meal uuid;
  e public.meal_plan_slots%rowtype;
  s public.meal_plan_slots%rowtype;
begin
  for v_meal in select distinct m from unnest(p_meal_ids) m where m is not null loop
    -- The first leftovers of the meal with no cooking of it before them
    select * into e from public.meal_plan_slots x
    where x.plan_id = p_plan_id and x.meal_id = v_meal and x.fill_source = 'leftover'
      and x.leftover_of_day is null and x.cooked_on is null
      and not exists (
        select 1 from public.meal_plan_slots c
        where c.plan_id = p_plan_id and c.meal_id = v_meal and c.fill_source is distinct from 'leftover'
          and (c.day_index, c.slot_order) < (x.day_index, x.slot_order))
    order by x.day_index, x.slot_order limit 1;
    continue when e.id is null;

    -- The cooking they came from: later now, near enough for leftovers to keep (three days)
    select * into s from public.meal_plan_slots x
    where x.plan_id = p_plan_id and x.meal_id = v_meal
      and x.fill_source is distinct from 'leftover' and x.fill_source is distinct from 'ready_meal'
      and (x.day_index, x.slot_order) > (e.day_index, e.slot_order)
      and x.day_index - e.day_index <= 3
      and (x.slot_name = e.slot_name or (x.slot_name in ('Lunch', 'Dinner') and e.slot_name in ('Lunch', 'Dinner')))
    order by x.day_index, x.slot_order limit 1;
    continue when s.id is null;

    -- The two trade what belongs to the cooking
    update public.meal_plan_slots set
      fill_source = null, fill_note = null, leftover_of_day = null, leftover_of_slot = null,
      is_locked = s.is_locked, is_override = s.is_override, generation_rationale = s.generation_rationale,
      extra_portions = s.extra_portions, freezer_portions = s.freezer_portions,
      cook_servings = s.cook_servings, cook_servings_meal_id = s.cook_servings_meal_id,
      make_day_before = s.make_day_before,
      make_on_day = case when s.make_on_day <= e.day_index then s.make_on_day end
    where id = e.id;
    update public.meal_plan_slots set
      fill_source = 'leftover', leftover_of_day = e.day_index, leftover_of_slot = e.slot_name,
      is_locked = e.is_locked, is_override = e.is_override, generation_rationale = null,
      extra_portions = 0, freezer_portions = 0, cook_servings = null, cook_servings_meal_id = null,
      make_day_before = false, make_on_day = null
    where id = s.id;

    -- Other meals that ate those leftovers: the first cooking feeds them, or they are cooked fresh when it is too long before
    update public.meal_plan_slots x set
      leftover_of_day = case when x.day_index - e.day_index <= 3 then e.day_index end,
      leftover_of_slot = case when x.day_index - e.day_index <= 3 then e.slot_name end,
      fill_source = case when x.day_index - e.day_index <= 3 then 'leftover' end,
      fill_note = case when x.day_index - e.day_index <= 3 then x.fill_note end
    where x.plan_id = p_plan_id and x.id not in (e.id, s.id) and x.meal_id = v_meal
      and (x.day_index, x.slot_order) > (e.day_index, e.slot_order)
      and ((x.leftover_of_day = s.day_index and x.leftover_of_slot = s.slot_name)
        or (x.fill_source = 'leftover' and x.leftover_of_day is null and x.cooked_on is null
          and (x.day_index, x.slot_order) < (s.day_index, s.slot_order)));
  end loop;
end;
$function$;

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

  -- Leftovers that now come first are where the meal is cooked, and the rest its leftovers
  perform public.settle_leftovers(a.plan_id, array[a.meal_id, b.meal_id]);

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

  -- "from Tue dinner" names the place the meal has now
  update public.meal_plan_slots s set fill_note = 'from ' || to_char(p.week_start + s.leftover_of_day, 'Dy') || ' ' || lower(s.leftover_of_slot)
  from public.meal_plans p
  where p.id = s.plan_id and s.plan_id = a.plan_id and s.fill_source = 'leftover' and s.leftover_of_day is not null;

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

-- Moves a slot's meal to another slot of the plan, in place of what is there.
-- Its own leftovers follow it; the leftovers of a meal it replaces become its.
create or replace function public.move_plan_slot(p_slot_id uuid, p_day_index integer, p_slot_name text, p_slot_order integer)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  src public.meal_plan_slots%rowtype;
  t public.meal_plan_slots%rowtype;
  v_followers uuid[];
  v_sides uuid[];
begin
  select * into src from public.meal_plan_slots where id = p_slot_id for update;
  if src.id is null or src.meal_id is null then
    raise exception 'move_plan_slot: a slot with a meal is needed';
  end if;
  insert into public.meal_plan_slots (plan_id, day_index, slot_name, slot_order)
  values (src.plan_id, p_day_index, p_slot_name, p_slot_order)
  on conflict (plan_id, day_index, slot_name) do nothing;
  select * into t from public.meal_plan_slots
  where plan_id = src.plan_id and day_index = p_day_index and slot_name = p_slot_name for update;
  if t.id = src.id then return; end if;

  -- Leftovers put in place of the meal they are from: that meal is there already
  if t.meal_id is null or src.leftover_of_day is distinct from t.day_index or src.leftover_of_slot is distinct from t.slot_name then
    select array_agg(id) into v_followers from public.meal_plan_slots
    where plan_id = src.plan_id and leftover_of_day = t.day_index and leftover_of_slot = t.slot_name and id <> src.id;
    update public.meal_plan_slots set meal_id = null, fill_source = null, leftover_of_day = null, leftover_of_slot = null
    where id = any(v_followers);

    -- What went with a replaced meal goes; what was put on an empty slot stays there
    if t.meal_id is not null then
      delete from public.slot_sides where plan_id = t.plan_id and day_index = t.day_index and slot_name = t.slot_name;
    end if;
    select array_agg(id) into v_sides from public.slot_sides
    where plan_id = t.plan_id and day_index = t.day_index and slot_name = t.slot_name;
    update public.meal_plan_slots set
      meal_id = null, is_override = false, is_locked = false, generation_rationale = null, fill_source = null, fill_note = null,
      extra_portions = 0, freezer_portions = 0, packed_source = null, packed_for = null, packed_note = null,
      is_placeholder = false, leftover_of_day = null, leftover_of_slot = null, make_day_before = false, make_on_day = null,
      cook_servings = null, cook_servings_meal_id = null
    where id = t.id;

    perform public.swap_plan_slots(src.id, t.id);

    update public.slot_sides set day_index = t.day_index, slot_name = t.slot_name where id = any(v_sides);
    select * into t from public.meal_plan_slots where id = t.id;
    update public.meal_plan_slots x set
      meal_id = src.meal_id, fill_source = 'leftover', is_locked = true,
      leftover_of_day = coalesce(t.leftover_of_day, t.day_index), leftover_of_slot = coalesce(t.leftover_of_slot, t.slot_name),
      fill_note = 'from ' || to_char(p.week_start + coalesce(t.leftover_of_day, t.day_index), 'Dy') || ' ' || lower(coalesce(t.leftover_of_slot, t.slot_name))
    from public.meal_plans p
    where p.id = x.plan_id and x.id = any(v_followers);
  else
    delete from public.slot_sides where plan_id = src.plan_id and day_index = src.day_index and slot_name = src.slot_name;
  end if;

  -- The slot it left is empty
  update public.meal_plan_slots set
    meal_id = null, is_override = false, is_locked = false, generation_rationale = null, fill_source = null, fill_note = null,
    extra_portions = 0, freezer_portions = 0, packed_source = null, packed_for = null, packed_note = null,
    is_placeholder = false, leftover_of_day = null, leftover_of_slot = null
  where id = src.id;
end;
$function$;

revoke execute on function public.settle_leftovers(uuid, uuid[]) from anon;
revoke execute on function public.move_plan_slot(uuid, integer, text, integer) from anon;
notify pgrst, 'reload schema';
