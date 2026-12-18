-- 159: a planned meal's saved values follow its recipe's ingredients. A meal
-- keeps one serving's values of its recipe (meal_items at per-serving values;
-- migration 157 keeps them in step with the servings). They were written once,
-- when the meal was made, so a recipe whose ingredients or their nutrition
-- changed later kept showing the old calories on the plan (a rice bowl still
-- counted with cooked rice's calories after the rice was corrected to dry).
-- Now every change to a recipe's ingredients sets its meals' values again.
create or replace function public.recipe_ingredients_meal_items_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update meal_items mi
     set calories_per_100g = x.calories,
         protein_per_100g = x.protein,
         fat_per_100g = x.fat,
         carbs_per_100g = x.carbs
    from (
      select r.id,
             coalesce(sum(coalesce(ri.calories_per_100g, 0) * ri.quantity_grams / 100), 0) / r.servings as calories,
             coalesce(sum(coalesce(ri.protein_per_100g, 0) * ri.quantity_grams / 100), 0) / r.servings as protein,
             coalesce(sum(coalesce(ri.fat_per_100g, 0) * ri.quantity_grams / 100), 0) / r.servings as fat,
             coalesce(sum(coalesce(ri.carbs_per_100g, 0) * ri.quantity_grams / 100), 0) / r.servings as carbs
        from recipes r
        left join recipe_ingredients ri on ri.recipe_id = r.id
       where r.id in (select recipe_id from changed) and r.servings > 0
       group by r.id, r.servings
    ) x
   where mi.item_type = 'recipe' and mi.item_id = x.id::text
     and (mi.calories_per_100g, mi.protein_per_100g, mi.fat_per_100g, mi.carbs_per_100g)
         is distinct from (x.calories, x.protein, x.fat, x.carbs);
  return null;
end;
$$;

revoke all on function public.recipe_ingredients_meal_items_follow() from public, anon, authenticated;

drop trigger if exists recipe_ingredients_meal_items_insert on recipe_ingredients;
create trigger recipe_ingredients_meal_items_insert
  after insert on recipe_ingredients
  referencing new table as changed
  for each statement execute function public.recipe_ingredients_meal_items_follow();

drop trigger if exists recipe_ingredients_meal_items_update on recipe_ingredients;
create trigger recipe_ingredients_meal_items_update
  after update on recipe_ingredients
  referencing new table as changed
  for each statement execute function public.recipe_ingredients_meal_items_follow();

drop trigger if exists recipe_ingredients_meal_items_delete on recipe_ingredients;
create trigger recipe_ingredients_meal_items_delete
  after delete on recipe_ingredients
  referencing old table as changed
  for each statement execute function public.recipe_ingredients_meal_items_follow();

-- Meals already out of step with their recipe
update meal_items mi
   set calories_per_100g = x.calories,
       protein_per_100g = x.protein,
       fat_per_100g = x.fat,
       carbs_per_100g = x.carbs
  from (
    select r.id,
           sum(coalesce(ri.calories_per_100g, 0) * ri.quantity_grams / 100) / r.servings as calories,
           sum(coalesce(ri.protein_per_100g, 0) * ri.quantity_grams / 100) / r.servings as protein,
           sum(coalesce(ri.fat_per_100g, 0) * ri.quantity_grams / 100) / r.servings as fat,
           sum(coalesce(ri.carbs_per_100g, 0) * ri.quantity_grams / 100) / r.servings as carbs
      from recipes r
      join recipe_ingredients ri on ri.recipe_id = r.id
     where r.servings > 0
     group by r.id, r.servings
  ) x
 where mi.item_type = 'recipe' and mi.item_id = x.id::text
   and (mi.calories_per_100g, mi.protein_per_100g, mi.fat_per_100g, mi.carbs_per_100g)
       is distinct from (x.calories, x.protein, x.fat, x.carbs);
