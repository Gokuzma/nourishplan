-- 116: a serving as the label words it. "2 pancakes (55 g)", "1 tortilla
-- (61 g)": serving_description holds the words, serving_grams the amount, and
-- serving_unit says whether that amount is grams or millilitres (a serving
-- typed in mg, kg, L or oz is converted to one of the two when saved).

alter table public.inventory_items
  add column serving_description text check (serving_description is null or char_length(serving_description) <= 80),
  add column serving_unit text check (serving_unit is null or serving_unit in ('g', 'ml'));
