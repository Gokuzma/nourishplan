-- 058: a saved price can record the pack it came from (30 eggs for $9.19),
-- so counted foods can be shown by count as well as by weight.

alter table public.food_prices
  add column pack_count numeric check (pack_count is null or pack_count > 0),
  add column pack_price numeric check (pack_price is null or pack_price >= 0);
