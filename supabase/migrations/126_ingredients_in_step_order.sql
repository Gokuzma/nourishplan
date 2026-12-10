-- 126: a recipe's ingredients are listed in the order the steps use them, so
-- the amount for a step is easy to find. Each ingredient goes where the first
-- step that uses it is (the step's ingredients_used list, or its name in the
-- step's words); one no step names keeps its place among the rest, at the end.
-- Done again whenever the steps change or ingredients are added.

create or replace function public.order_ingredients_by_steps(p_recipe_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  steps jsonb;
begin
  select instructions into steps from public.recipes where id = p_recipe_id;
  if steps is null or jsonb_typeof(steps) <> 'array' or jsonb_array_length(steps) = 0 then
    return;
  end if;

  with s as (
    select t.ord - 1 as idx,
      lower(coalesce(t.step->>'text', '')) as txt,
      coalesce((
        select array_agg(lower(btrim(u)))
        from jsonb_array_elements_text(case when jsonb_typeof(t.step->'ingredients_used') = 'array' then t.step->'ingredients_used' else '[]'::jsonb end) u
        where btrim(u) <> ''
      ), '{}') as used
    from jsonb_array_elements(steps) with ordinality as t(step, ord)
    where jsonb_typeof(t.step) = 'object'
  ), i as (
    select ri.id, ri.sort_order,
      lower(btrim(coalesce(ri.ingredient_name, ''))) as nm,
      -- The name before any comma or bracket: "garlic, minced" is garlic
      lower(btrim(regexp_replace(split_part(split_part(coalesce(ri.ingredient_name, ''), ',', 1), '(', 1), '\s+', ' ', 'g'))) as head
    from public.recipe_ingredients ri
    where ri.recipe_id = p_recipe_id
  ), firsts as (
    select i.id, i.sort_order,
      (select min(s.idx) from s where exists (
        select 1 from unnest(s.used) u
        where u = i.nm or u = i.head
          or i.nm ~ ('\m' || regexp_replace(u, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '\M')
          or (i.head <> '' and u ~ ('\m' || regexp_replace(i.head, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '\M'))
      )) as by_used,
      (select min(s.idx) from s
        where i.head <> '' and s.txt ~ ('\m' || regexp_replace(i.head, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '\M')) as by_text
    from i
  ), ranked as (
    select id, (row_number() over (order by coalesce(least(by_used, by_text), 100000), sort_order, id) - 1)::int as new_order
    from firsts
  )
  update public.recipe_ingredients ri
  set sort_order = ranked.new_order
  from ranked
  where ri.id = ranked.id and ri.sort_order is distinct from ranked.new_order;
end;
$$;

revoke all on function public.order_ingredients_by_steps(uuid) from public, anon, authenticated;

create or replace function public.recipes_order_ingredients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.order_ingredients_by_steps(new.id);
  return null;
end;
$$;

create trigger recipes_order_ingredients
  after insert or update of instructions on public.recipes
  for each row execute function public.recipes_order_ingredients();

create or replace function public.recipe_ingredients_order_new()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
begin
  for rid in select distinct recipe_id from added loop
    perform public.order_ingredients_by_steps(rid);
  end loop;
  return null;
end;
$$;

create trigger recipe_ingredients_order_new
  after insert on public.recipe_ingredients
  referencing new table as added
  for each statement execute function public.recipe_ingredients_order_new();

-- Every recipe as it stands now
select public.order_ingredients_by_steps(id) from public.recipes where deleted_at is null;
