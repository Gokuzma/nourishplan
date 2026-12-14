-- 143: a leftover pack with no nutrition of its own takes a serving of the
-- recipe it was cooked from, so the plan counts it (it showed 0 kcal) and
-- suggestions can match it. Values typed on the pack always win.

create or replace function public.fill_leftover_serving()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_servings numeric;
  v_grams numeric;
  v_kcal numeric;
  v_protein numeric;
  v_carbs numeric;
  v_fat numeric;
begin
  if not coalesce(new.is_leftover, false) or new.leftover_from_recipe_id is null or new.serving_calories is not null then
    return new;
  end if;

  select greatest(coalesce(r.servings, 1), 1),
         sum(coalesce(ri.quantity_grams, 0)),
         sum(coalesce(ri.quantity_grams, 0) * coalesce(ri.calories_per_100g, 0) / 100),
         sum(coalesce(ri.quantity_grams, 0) * coalesce(ri.protein_per_100g, 0) / 100),
         sum(coalesce(ri.quantity_grams, 0) * coalesce(ri.carbs_per_100g, 0) / 100),
         sum(coalesce(ri.quantity_grams, 0) * coalesce(ri.fat_per_100g, 0) / 100)
    into v_servings, v_grams, v_kcal, v_protein, v_carbs, v_fat
  from recipes r
  join recipe_ingredients ri on ri.recipe_id = r.id
  where r.id = new.leftover_from_recipe_id
  group by r.servings;

  if v_kcal is null or v_kcal <= 0 then
    return new;
  end if;

  new.serving_calories := round(v_kcal / v_servings);
  new.serving_protein_g := round(v_protein / v_servings, 1);
  new.serving_carbs_g := round(v_carbs / v_servings, 1);
  new.serving_fat_g := round(v_fat / v_servings, 1);
  if new.serving_grams is null and v_grams > 0 then
    new.serving_grams := round(v_grams / v_servings);
  end if;
  return new;
end;
$$;

drop trigger if exists fill_leftover_serving on public.inventory_items;
create trigger fill_leftover_serving
  before insert or update of is_leftover, leftover_from_recipe_id, serving_calories on public.inventory_items
  for each row execute function public.fill_leftover_serving();

-- The packs already in the house
update public.inventory_items
set serving_calories = null
where is_leftover and leftover_from_recipe_id is not null and serving_calories is null and removed_at is null;

-- Meals already standing for a pack, written with 0 for its values
update public.meal_items mi
set calories_per_100g = i.serving_calories,
    protein_per_100g = coalesce(i.serving_protein_g, 0),
    carbs_per_100g = coalesce(i.serving_carbs_g, 0),
    fat_per_100g = coalesce(i.serving_fat_g, 0)
from public.inventory_items i
where mi.item_type = 'food'
  and mi.item_id = 'ready:' || i.id::text
  and coalesce(mi.calories_per_100g, 0) = 0
  and i.serving_calories is not null;
