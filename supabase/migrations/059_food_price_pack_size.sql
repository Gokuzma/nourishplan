-- 059: the pack a saved price came from, in words ("454 g", "30 ct", "per kg"),
-- beside the pack price and count added in 058.

alter table public.food_prices
  add column pack_size text check (pack_size is null or char_length(pack_size) <= 40);
