-- 066: the brand of a saved product, in a field of its own so it can be seen
-- and edited (a store may print the brand apart from the product's title).

alter table public.food_prices
  add column brand text check (brand is null or char_length(brand) <= 60);
