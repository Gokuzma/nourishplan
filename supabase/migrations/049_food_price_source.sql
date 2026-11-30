-- 049: where a saved price came from.
--
-- source_note: the product and pack the price was read from, in words
--   ("Kraft Grated Parmesan 500 g ($15.99)"). Shown beside the price so the
--   household can see what a figure is based on.
-- source_date: the day it was read.
--
-- Add-only: existing rows keep working (null = entered by hand in the app).

alter table public.food_prices
  add column source_note text check (char_length(source_note) <= 200),
  add column source_date date;
