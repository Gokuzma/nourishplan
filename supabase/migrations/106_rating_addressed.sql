-- 106: feedback left with a rating can be marked as dealt with once the
-- recipe has been changed for it, so the recipe's page stops raising it.

alter table public.recipe_ratings add column addressed_at timestamptz;
