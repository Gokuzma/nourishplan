-- 129: swaps the household always makes ("Greek yogurt for sour cream"). A
-- rule is kept once per household and put on each week's recipes as an
-- ordinary swap row (plan_ingredient_swaps.rule_id), so every page that reads
-- this week's swaps follows it. A swap made by hand on an ingredient wins.

create table public.swap_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  from_name text not null check (char_length(btrim(from_name)) between 1 and 100),
  to_name text not null check (char_length(btrim(to_name)) between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index swap_rules_household_from on public.swap_rules (household_id, lower(btrim(from_name)));

alter table public.swap_rules enable row level security;

create policy "household members read swap_rules"
  on public.swap_rules for select to authenticated
  using ( household_id = (select public.get_user_household_id()) );

create policy "household members insert swap_rules"
  on public.swap_rules for insert to authenticated
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members update swap_rules"
  on public.swap_rules for update to authenticated
  using ( household_id = (select public.get_user_household_id()) )
  with check ( household_id = (select public.get_user_household_id()) );

create policy "household members delete swap_rules"
  on public.swap_rules for delete to authenticated
  using ( household_id = (select public.get_user_household_id()) );

-- The week's swaps a rule made; a week already past keeps its swaps if the rule goes
alter table public.plan_ingredient_swaps
  add column rule_id uuid references public.swap_rules(id) on delete set null;

-- Whether a recipe's ingredient is the food a rule names: its name before any
-- comma or bracket ends with the rule's words ("light sour cream", "sour
-- cream, to serve"), not just contains them ("sour cream and onion chips").
-- As ruleFor in supabase/functions/_shared/foodSwaps.ts.
create or replace function public.swap_rule_matches(rule_name text, ingredient_name text)
returns boolean
language sql
immutable
as $$
  select coalesce(
    lower(btrim(regexp_replace(split_part(split_part(coalesce(ingredient_name, ''), ',', 1), '(', 1), '\s+', ' ', 'g')))
      ~ ('\m' || regexp_replace(lower(btrim(regexp_replace(rule_name, '\s+', ' ', 'g'))), '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '(s|es)?$'),
    false)
$$;

-- Puts the household's rules on the recipes cooked in a plan. Never replaces
-- a swap already on that ingredient. Members may run it for their own plans.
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
  order by ri.recipe_id, lower(ri.ingredient_name), sr.created_at
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

revoke all on function public.apply_swap_rules(uuid) from public, anon;
grant execute on function public.apply_swap_rules(uuid) to authenticated;

-- A meal put on the plan by any route (the planner, by hand, a template) picks the rules up
create or replace function public.meal_plan_slots_apply_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pid uuid;
begin
  for pid in select distinct plan_id from changed where meal_id is not null loop
    perform public.apply_swap_rules(pid);
  end loop;
  return null;
end;
$$;

create trigger meal_plan_slots_rules_on_insert
  after insert on public.meal_plan_slots
  referencing new table as changed
  for each statement execute function public.meal_plan_slots_apply_rules();

create trigger meal_plan_slots_rules_on_update
  after update on public.meal_plan_slots
  referencing new table as changed
  for each statement execute function public.meal_plan_slots_apply_rules();

notify pgrst, 'reload schema';
