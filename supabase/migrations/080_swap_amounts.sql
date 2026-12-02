-- 080: how much of the replacement is used in a swap. Bread to a tortilla goes
-- from two to one, so the replacement cannot always keep the original's
-- weight. All three are null when the swap keeps the recipe's weight.

alter table public.plan_ingredient_swaps
  add column with_amount numeric check (with_amount is null or (with_amount > 0 and with_amount < 100000)),
  add column with_unit text check (with_unit is null or with_unit in ('g', 'ml', 'each')),
  -- The amount in grams when it is known: the amount itself for g and ml, the
  -- count times the weight of one for "each" when the house knows that weight
  add column with_grams numeric check (with_grams is null or (with_grams > 0 and with_grams < 100000));
