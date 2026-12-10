-- 131: a recipe made as written for one week despite an always-swap ("sour
-- cream this time"). apply_swap_rules leaves it alone, so the choice stays
-- when the plan is changed or made again. Other weeks follow the rule.
create table public.swap_rule_skips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  recipe_id uuid not null,
  rule_id uuid not null references public.swap_rules(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (plan_id, recipe_id, rule_id)
);

alter table public.swap_rule_skips enable row level security;

create policy "household members read swap_rule_skips"
  on public.swap_rule_skips for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert swap_rule_skips"
  on public.swap_rule_skips for insert to authenticated
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members delete swap_rule_skips"
  on public.swap_rule_skips for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create or replace function public.apply_swap_rules(p_plan_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  hh uuid;
  added integer;
begin
  select household_id into hh from public.meal_plans where id = p_plan_id;
  if hh is null then
    return 0;
  end if;
  if auth.uid() is not null and hh is distinct from public.get_user_household_id() then
    raise exception 'not your plan';
  end if;

  insert into public.plan_ingredient_swaps (household_id, plan_id, recipe_id, ingredient_name, action, with_name, rule_id)
  select distinct on (ri.recipe_id, lower(ri.ingredient_name))
    hh, p_plan_id, ri.recipe_id, left(ri.ingredient_name, 200), 'swap', left(sr.to_name, 200), sr.id
  from public.meal_plan_slots s
  join public.meal_items mi on mi.meal_id = s.meal_id and mi.item_type = 'recipe'
  join public.recipe_ingredients ri on ri.recipe_id::text = mi.item_id
  join public.swap_rules sr on sr.household_id = hh and public.swap_rule_matches(sr.from_name, ri.ingredient_name)
  where s.plan_id = p_plan_id
    and s.meal_id is not null
    and coalesce(btrim(ri.ingredient_name), '') <> ''
    and lower(btrim(ri.ingredient_name)) <> lower(btrim(sr.to_name))
    and not exists (
      select 1 from public.swap_rule_skips k
      where k.plan_id = p_plan_id and k.recipe_id = ri.recipe_id and k.rule_id = sr.id
    )
  order by ri.recipe_id, lower(ri.ingredient_name), sr.created_at
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

-- Only a slot whose meal changed picks the rules up (not every edit to a slot)
drop trigger if exists meal_plan_slots_rules_on_update on public.meal_plan_slots;

create or replace function public.meal_plan_slots_apply_rules_on_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pid uuid;
begin
  for pid in
    select distinct n.plan_id from changed n join previous o on o.id = n.id
    where n.meal_id is not null and n.meal_id is distinct from o.meal_id
  loop
    perform public.apply_swap_rules(pid);
  end loop;
  return null;
end;
$$;

create trigger meal_plan_slots_rules_on_update
  after update on public.meal_plan_slots
  referencing old table as previous new table as changed
  for each statement execute function public.meal_plan_slots_apply_rules_on_update();

notify pgrst, 'reload schema';
