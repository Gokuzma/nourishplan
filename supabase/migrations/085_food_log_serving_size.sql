-- 085: what one logged serving weighs or measures, so an entry's unit can be
-- changed afterwards (a serving to grams, a cup to tablespoons). Entries
-- logged before this keep nulls.

alter table public.food_logs add column serving_grams numeric;
alter table public.food_logs add column serving_is_liquid boolean;
