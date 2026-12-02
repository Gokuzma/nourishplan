-- 091: an amount typed for a swap is for the whole cook, and is stored for one
-- making of the recipe. at_scale keeps how many times the recipe was being
-- made when it was typed, so the typed amount stays what was typed when the
-- plan's portions change afterwards. Null on swaps with no amount.

alter table public.plan_ingredient_swaps add column at_scale numeric;
