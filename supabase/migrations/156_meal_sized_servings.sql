-- 156: meal-sized servings. A recipe's servings can be counted so that one
-- serving is one meal for someone eating a full portion (a parent), which is
-- often a half: 2.5 servings. `servings` takes halves, and `written_servings`
-- keeps the yield the recipe was written with (for a recipe made as pieces,
-- how many pieces), null for a recipe still counted as written.
alter table recipes alter column servings type numeric using servings::numeric;
alter table recipes add column if not exists written_servings numeric
  check (written_servings is null or written_servings > 0);

notify pgrst, 'reload schema';
