-- 167: what a saved food is, and the sizes it comes in.
--
-- kind: 'own' is a food the household added itself; 'ingredient' was saved by
-- the app when a recipe came in (over a thousand of them, listed below the
-- household's own); 'menu' is on a chain's menu (Starbucks, Tim Hortons) and
-- stays out of every list until the chain is named.
--
-- sizes: the other sizes of a food, beside its usual serving, each with its
-- own nutrition for one of it (a Venti latte is not a Grande scaled up):
-- [{"description": "Venti", "grams": 591, "calories": 250, "protein": 16,
--   "fat": 9, "carbs": 24, "fiber": 0, "sugar": 22, "sodium": 200}]

alter table public.custom_foods
  add column kind text not null default 'own' check (kind in ('own', 'ingredient', 'menu')),
  add column sizes jsonb not null default '[]'::jsonb check (jsonb_typeof(sizes) = 'array');

-- Saved by a recipe: used in one, with no label of its own and never logged by itself
update public.custom_foods food
set kind = 'ingredient'
where food.brand is null
  and food.serving_description is null
  and food.serving_grams = 100
  and exists (select 1 from public.recipe_ingredients used where used.ingredient_id::text = food.id::text)
  and not exists (select 1 from public.food_logs logged where logged.item_id = food.id::text);
