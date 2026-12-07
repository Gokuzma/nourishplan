-- 120: an ingredient made from scratch for one week. A swap can name the
-- house's own recipe for the ingredient (an Ingredient recipe: pizza dough,
-- tortillas, a sauce). Its food lines for the batches made are copied onto the
-- swap, so the grocery list, the nutrition and the cook follow them without
-- reading the recipe again. Only a swap can carry them.

alter table public.plan_ingredient_swaps
  add column with_recipe_id uuid references public.recipes(id) on delete cascade,
  add column scratch_batches numeric check (scratch_batches is null or (scratch_batches > 0 and scratch_batches < 1000)),
  add column scratch_lines jsonb check (scratch_lines is null or jsonb_typeof(scratch_lines) = 'array'),
  add constraint plan_ingredient_swaps_scratch_check check (
    (with_recipe_id is null) = (scratch_lines is null)
    and (with_recipe_id is null or action = 'swap')
  );

create index plan_ingredient_swaps_with_recipe_idx on public.plan_ingredient_swaps (with_recipe_id) where with_recipe_id is not null;

notify pgrst, 'reload schema';
