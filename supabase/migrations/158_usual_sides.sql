-- 158: usual sides. A main recipe keeps the sides it is usually eaten with
-- (buns with pulled pork, rice with a curry): another recipe, or a food from
-- the house. Whenever the recipe is put on the plan, by Generate Plan, the
-- picker, a drag or the plan chat, its usual sides go on that meal with it,
-- and they leave with it when the meal is changed. A side goes by each
-- person's share of a full portion (a child's half of the rice), except a
-- thing eaten whole (a bun), which everyone gets whole. The recipe's servings
-- are sized on the main and these sides together (recipeServings.ts).

create table if not exists public.recipe_sides (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  -- What it is: a recipe, or a food from the house (matched by name once that item is used up)
  side_recipe_id uuid references public.recipes(id) on delete cascade,
  inventory_item_id uuid references public.inventory_items(id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  -- One serving of a food from the house, kept so the side still counts when the item is gone.
  -- A recipe's values are read from the recipe.
  calories numeric not null default 0,
  protein_g numeric not null default 0,
  carbs_g numeric not null default 0,
  fat_g numeric not null default 0,
  -- Servings of it with one full portion of the main
  servings_each numeric not null default 1 check (servings_each > 0),
  -- Eaten whole, one each (a bun): everyone gets servings_each, not their share of it
  whole boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (side_recipe_id is null or side_recipe_id <> recipe_id)
);
create index if not exists recipe_sides_recipe_idx on public.recipe_sides (recipe_id);
create index if not exists recipe_sides_household_idx on public.recipe_sides (household_id);
create index if not exists recipe_sides_side_recipe_idx on public.recipe_sides (side_recipe_id);
create index if not exists recipe_sides_inventory_item_idx on public.recipe_sides (inventory_item_id);

alter table public.recipe_sides enable row level security;

drop policy if exists "household members read recipe_sides" on public.recipe_sides;
create policy "household members read recipe_sides" on public.recipe_sides
  for select to authenticated
  using (household_id = (select public.get_user_household_id()));

drop policy if exists "household members add recipe_sides" on public.recipe_sides;
create policy "household members add recipe_sides" on public.recipe_sides
  for insert to authenticated
  with check (
    household_id = (select public.get_user_household_id())
    and exists (select 1 from public.recipes r where r.id = recipe_sides.recipe_id and r.household_id = recipe_sides.household_id)
    and (side_recipe_id is null or exists (select 1 from public.recipes r where r.id = recipe_sides.side_recipe_id and r.household_id = recipe_sides.household_id))
    and (inventory_item_id is null or exists (select 1 from public.inventory_items i where i.id = recipe_sides.inventory_item_id and i.household_id = recipe_sides.household_id))
  );

drop policy if exists "household members change recipe_sides" on public.recipe_sides;
create policy "household members change recipe_sides" on public.recipe_sides
  for update to authenticated
  using (household_id = (select public.get_user_household_id()))
  with check (
    household_id = (select public.get_user_household_id())
    and exists (select 1 from public.recipes r where r.id = recipe_sides.recipe_id and r.household_id = recipe_sides.household_id)
    and (side_recipe_id is null or exists (select 1 from public.recipes r where r.id = recipe_sides.side_recipe_id and r.household_id = recipe_sides.household_id))
    and (inventory_item_id is null or exists (select 1 from public.inventory_items i where i.id = recipe_sides.inventory_item_id and i.household_id = recipe_sides.household_id))
  );

drop policy if exists "household members remove recipe_sides" on public.recipe_sides;
create policy "household members remove recipe_sides" on public.recipe_sides
  for delete to authenticated
  using (household_id = (select public.get_user_household_id()));

revoke all on public.recipe_sides from anon;
grant select, insert, update, delete on public.recipe_sides to authenticated;

-- A side on a planned meal that came from its recipe's usual sides, and
-- whether people have their share of it (a parent 1, a child 1/2) or all the same
alter table public.slot_sides
  add column if not exists from_usual boolean not null default false,
  add column if not exists by_share boolean not null default false;

-- The usual sides of the recipe in a slot, put on that meal. Used by the
-- trigger below and when a recipe's usual sides change.
create or replace function public.add_usual_sides(p_slot_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
$$;

revoke all on function public.add_usual_sides(uuid) from public, anon, authenticated;

create or replace function public.slot_usual_sides()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.meal_id is not distinct from old.meal_id then
    return new;
  end if;
  -- Two meals trading places take their sides with them (swap_plan_slots)
  if coalesce(current_setting('nourishplan.moving_meals', true), '') = '1' then
    return new;
  end if;
  perform public.add_usual_sides(new.id);
  return new;
end;
$$;

drop trigger if exists slot_usual_sides_insert on public.meal_plan_slots;
create trigger slot_usual_sides_insert
  after insert on public.meal_plan_slots
  for each row when (new.meal_id is not null)
  execute function public.slot_usual_sides();

drop trigger if exists slot_usual_sides_update on public.meal_plan_slots;
create trigger slot_usual_sides_update
  after update of meal_id on public.meal_plan_slots
  for each row execute function public.slot_usual_sides();

-- Swapping two meals: the same as migration 148, saying that the meals are only moving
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

  -- The sides move with their meals below: the usual sides are not added again (migration 158)
  perform set_config('nourishplan.moving_meals', '1', true);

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

  perform set_config('nourishplan.moving_meals', '', true);
end;
$$;

grant execute on function public.swap_plan_slots(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

-- A recipe's usual sides were changed: the meals of it planned from a day on
-- (today, as the household's own clock has it) get the new ones.
create or replace function public.refresh_usual_sides(p_recipe_id uuid, p_from date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
  v_slot uuid;
  v_count integer := 0;
begin
  select r.household_id into v_household from recipes r where r.id = p_recipe_id;
  if v_household is null or v_household is distinct from public.get_user_household_id() then
    raise exception 'refresh_usual_sides: not a recipe of this household';
  end if;
  for v_slot in
    select s.id
    from meal_plan_slots s
    join meal_plans mp on mp.id = s.plan_id
    where mp.household_id = v_household
      and s.meal_id is not null
      and mp.week_start + s.day_index >= p_from
      and p_recipe_id::text = (
        select mi.item_id from meal_items mi
        where mi.meal_id = s.meal_id and mi.item_type = 'recipe'
        order by mi.sort_order nulls last limit 1
      )
  loop
    perform public.add_usual_sides(v_slot);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.refresh_usual_sides(uuid, date) from public, anon;
grant execute on function public.refresh_usual_sides(uuid, date) to authenticated;

notify pgrst, 'reload schema';
