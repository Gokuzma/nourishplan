-- 152: per-serving macros for every recipe, added up in the database.
-- The app used to download every ingredient of every recipe (about 3,600 rows,
-- 450 kB) on the Plan and Recipes pages and add them up on the device. This
-- returns the totals only: one object, recipe id -> [calories, protein, fat,
-- carbs] per serving, the same sum calcPerServingMacros makes (an ingredient
-- with no snapshot counts as zero; servings below 1 count as 1). One value, so
-- the API's 1,000-row limit never cuts a large cookbook short. Security
-- invoker: row security decides which recipes the caller sees.
create or replace function public.recipe_macros(p_household_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_object_agg(t.id, jsonb_build_array(t.calories, t.protein, t.fat, t.carbs)), '{}'::jsonb)
  from (
    select
      r.id,
      coalesce(sum(coalesce(ri.calories_per_100g, 0)::float8 * (ri.quantity_grams::float8 / 100)), 0) / greatest(1, r.servings) as calories,
      coalesce(sum(coalesce(ri.protein_per_100g, 0)::float8 * (ri.quantity_grams::float8 / 100)), 0) / greatest(1, r.servings) as protein,
      coalesce(sum(coalesce(ri.fat_per_100g, 0)::float8 * (ri.quantity_grams::float8 / 100)), 0) / greatest(1, r.servings) as fat,
      coalesce(sum(coalesce(ri.carbs_per_100g, 0)::float8 * (ri.quantity_grams::float8 / 100)), 0) / greatest(1, r.servings) as carbs
    from recipes r
    left join recipe_ingredients ri on ri.recipe_id = r.id
    where r.household_id = p_household_id
      and r.deleted_at is null
    group by r.id, r.servings
  ) t
$$;

revoke all on function public.recipe_macros(uuid) from public, anon;
grant execute on function public.recipe_macros(uuid) to authenticated;

notify pgrst, 'reload schema';
