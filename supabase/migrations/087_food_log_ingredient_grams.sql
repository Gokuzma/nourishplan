-- 087: a logged recipe meal can say that one of its ingredients was eaten in
-- a different amount than the servings give ("half of someone else's toast").
-- Grams eaten by ingredient name; null when the meal was eaten as served.

alter table public.food_logs add column ingredient_grams jsonb;
