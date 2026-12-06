-- 117: a label on a list item. Nutrition can be filled in on The List before
-- the shopping is done (from a store's page, a screenshot, the package in the
-- cart); when the item is recorded as bought its label goes into the stock
-- with it. The same fields as a stock item's serving (114, 116).

alter table public.grocery_items
  add column brand text check (brand is null or char_length(brand) <= 80),
  add column unit_size numeric check (unit_size is null or unit_size > 0),
  add column unit_size_unit text check (unit_size_unit is null or unit_size_unit in ('g', 'ml')),
  add column serving_description text check (serving_description is null or char_length(serving_description) <= 80),
  add column serving_unit text check (serving_unit is null or serving_unit in ('g', 'ml')),
  add column serving_grams numeric check (serving_grams is null or serving_grams > 0),
  add column servings_per_unit numeric check (servings_per_unit is null or (servings_per_unit > 0 and servings_per_unit <= 1000)),
  add column serving_calories numeric check (serving_calories is null or serving_calories >= 0),
  add column serving_protein_g numeric check (serving_protein_g is null or serving_protein_g >= 0),
  add column serving_carbs_g numeric check (serving_carbs_g is null or serving_carbs_g >= 0),
  add column serving_fat_g numeric check (serving_fat_g is null or serving_fat_g >= 0),
  add column serving_fiber_g numeric check (serving_fiber_g is null or serving_fiber_g >= 0),
  add column serving_sugar_g numeric check (serving_sugar_g is null or serving_sugar_g >= 0),
  add column serving_sodium_mg numeric check (serving_sodium_mg is null or serving_sodium_mg >= 0),
  add column serving_micronutrients jsonb not null default '{}'::jsonb;
