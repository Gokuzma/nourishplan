-- Oil a recipe fries in is mostly left in the pot: a battered cod written with
-- 2 L of canola counted all 1,920 g as eaten (17,000 kcal), so the recipe was
-- sized as 25.5 meals. When a recipe that fries gets 250 g or more of oil
-- (or an oil named "for frying"), only what the food soaks up counts toward
-- its nutrition: about 10% of the weight of the rest of the recipe, never more
-- than the oil itself. The amount stays as written, for the shopping list and
-- the stock check; its nutrition per 100 g is scaled down to the soaked-up share.

create or replace function public.count_frying_oil_absorbed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  with fried as (
    select distinct r.id as recipe_id
    from inserted i
    join recipes r on r.id = i.recipe_id
    where coalesce(r.notes, '') || ' ' || coalesce(r.instructions::text, '') ~* '\m(deep[- ]?)?(fry|frying|fried|fryer)\M'
       or i.ingredient_name ~* 'fry|frying|fryer'
  ),
  oils as (
    select ri.id, ri.recipe_id, ri.quantity_grams,
      (select coalesce(sum(other.quantity_grams), 0)
         from recipe_ingredients other
        where other.recipe_id = ri.recipe_id and other.id <> ri.id and coalesce(other.ingredient_name, '') !~* '\moil\M') as rest_grams
    from recipe_ingredients ri
    join fried f on f.recipe_id = ri.recipe_id
    where ri.id in (select id from inserted)
      and coalesce(ri.ingredient_name, '') ~* '\moil\M'
      and coalesce(ri.calories_per_100g, 0) >= 700
      and (ri.quantity_grams >= 250 or ri.ingredient_name ~* 'fry|frying|fryer')
  )
  update recipe_ingredients ri
     set calories_per_100g = ri.calories_per_100g * share,
         fat_per_100g = ri.fat_per_100g * share,
         protein_per_100g = ri.protein_per_100g * share,
         carbs_per_100g = ri.carbs_per_100g * share
    from (select id, least(1, 0.1 * rest_grams / nullif(quantity_grams, 0)) as share from oils) s
   where ri.id = s.id and s.share is not null and s.share < 1;
  return null;
end;
$$;

drop trigger if exists recipe_ingredients_frying_oil on recipe_ingredients;
create trigger recipe_ingredients_frying_oil
  after insert on recipe_ingredients
  referencing new table as inserted
  for each statement execute function public.count_frying_oil_absorbed();
