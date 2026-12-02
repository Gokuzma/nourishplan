-- 086: what one serving of a recipe weighs once cooked, when the household
-- has weighed a batch. With it a portion can be logged in grams of the
-- finished dish. Null until someone weighs one.

alter table public.recipes add column cooked_grams_per_serving numeric;
