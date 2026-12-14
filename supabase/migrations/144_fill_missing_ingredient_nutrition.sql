-- 144: an ingredient saved with no nutrition (the recipe writer gave 0 for
-- names taken from the house, "ReaLemon Lemon Juice") takes the values the
-- household already has for that food: the same ingredient in another recipe,
-- else the label on the inventory item. Salt, water, ice, baking soda and sweetener stay 0.

create or replace function public.ingredient_nutrition_guess(p_household uuid, p_name text)
returns table (calories numeric, protein numeric, carbs numeric, fat numeric)
language sql
stable
security definer
set search_path = public
as $$
  with wanted as (
    select lower(btrim(p_name)) as full_name, lower(btrim(split_part(p_name, ',', 1))) as head
  ),
  from_recipes as (
    select ri.calories_per_100g, ri.protein_per_100g, ri.carbs_per_100g, ri.fat_per_100g,
           case when lower(btrim(ri.ingredient_name)) = w.full_name then 0 else 1 end as rank
    from recipe_ingredients ri
    join recipes r on r.id = ri.recipe_id
    cross join wanted w
    where r.household_id = p_household
      and ri.calories_per_100g > 0
      and lower(btrim(ri.ingredient_name)) in (w.full_name, w.head)
  ),
  from_labels as (
    select i.serving_calories * 100 / i.serving_grams,
           coalesce(i.serving_protein_g, 0) * 100 / i.serving_grams,
           coalesce(i.serving_carbs_g, 0) * 100 / i.serving_grams,
           coalesce(i.serving_fat_g, 0) * 100 / i.serving_grams,
           case when lower(btrim(i.food_name)) = w.full_name then 2 else 3 end
    from inventory_items i
    cross join wanted w
    where i.household_id = p_household
      and i.serving_calories > 0 and i.serving_grams > 0
      and lower(btrim(i.food_name)) in (w.full_name, w.head)
  ),
  candidates as (
    select * from from_recipes
    union all
    select * from from_labels
  )
  select round(avg(calories_per_100g), 1), round(avg(protein_per_100g), 1), round(avg(carbs_per_100g), 1), round(avg(fat_per_100g), 1)
  from candidates
  where rank = (select min(rank) from candidates)
  having count(*) > 0
$$;

create or replace function public.fill_missing_ingredient_nutrition()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
  v record;
begin
  if coalesce(new.calories_per_100g, 0) > 0 or new.ingredient_name is null
     or new.ingredient_name ~* '\m(salt|water|ice|baking soda|sweetener)\M' then
    return new;
  end if;
  select household_id into v_household from recipes where id = new.recipe_id;
  select * into v from ingredient_nutrition_guess(v_household, new.ingredient_name);
  if v.calories is not null then
    new.calories_per_100g := v.calories;
    new.protein_per_100g := v.protein;
    new.carbs_per_100g := v.carbs;
    new.fat_per_100g := v.fat;
  end if;
  return new;
end;
$$;

drop trigger if exists fill_missing_ingredient_nutrition on public.recipe_ingredients;
create trigger fill_missing_ingredient_nutrition
  before insert on public.recipe_ingredients
  for each row execute function public.fill_missing_ingredient_nutrition();

-- Every recipe saved so far
update public.recipe_ingredients ri
set calories_per_100g = g.calories,
    protein_per_100g = g.protein,
    carbs_per_100g = g.carbs,
    fat_per_100g = g.fat
from (
  select z.id, (public.ingredient_nutrition_guess(r.household_id, z.ingredient_name)).*
  from public.recipe_ingredients z
  join public.recipes r on r.id = z.recipe_id
  where coalesce(z.calories_per_100g, 0) = 0
    and z.ingredient_name !~* '\m(salt|water|ice|baking soda|sweetener)\M'
) g
where g.id = ri.id and g.calories is not null;
