-- A person served a fixed fraction of the household's full portion: Alex gets ⅔
-- of what a parent gets at every meal. Null: portions from their own targets.
alter table nutrition_targets
  add column if not exists portion_fraction numeric
  check (portion_fraction is null or (portion_fraction > 0 and portion_fraction <= 2));
