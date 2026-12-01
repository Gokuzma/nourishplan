-- 065: whether the size of one piece of a counted food (grams_per_unit) was
-- given by weight or by volume, so a 945 ml bottle reads as ml, not g.

alter table public.food_prices
  add column unit_size_unit text check (unit_size_unit in ('g', 'ml'));
