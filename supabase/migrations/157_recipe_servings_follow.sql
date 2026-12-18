-- 157: what is saved per serving follows a recipe's servings. A planned meal
-- keeps one serving's values of its recipe (meal_items, 100 g at per-serving
-- values), and a recipe keeps the cooked weight of a serving. When the
-- servings change (4 written servings become 2.5 meal-sized ones), both are
-- made to mean the new serving, so nothing has to remember to.
create or replace function public.recipe_cooked_grams_follow()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.servings is distinct from old.servings
     and new.servings > 0 and old.servings > 0
     and new.cooked_grams_per_serving is not null
     and new.cooked_grams_per_serving is not distinct from old.cooked_grams_per_serving then
    new.cooked_grams_per_serving := round(old.cooked_grams_per_serving * old.servings / new.servings, 1);
  end if;
  return new;
end;
$$;

create or replace function public.recipe_meal_items_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.servings is distinct from old.servings and new.servings > 0 and old.servings > 0 then
    update meal_items
       set calories_per_100g = calories_per_100g * old.servings / new.servings,
           protein_per_100g = protein_per_100g * old.servings / new.servings,
           fat_per_100g = fat_per_100g * old.servings / new.servings,
           carbs_per_100g = carbs_per_100g * old.servings / new.servings
     where item_type = 'recipe' and item_id = new.id::text;
  end if;
  return new;
end;
$$;

drop trigger if exists recipes_cooked_grams_follow on recipes;
create trigger recipes_cooked_grams_follow
  before update of servings on recipes
  for each row execute function public.recipe_cooked_grams_follow();

drop trigger if exists recipes_meal_items_follow on recipes;
create trigger recipes_meal_items_follow
  after update of servings on recipes
  for each row execute function public.recipe_meal_items_follow();
