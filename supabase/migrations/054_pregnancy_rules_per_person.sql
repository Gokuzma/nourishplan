-- 054: pregnancy food rules belong to the person, not the household.
-- Each person's profile row holds the keys of the rules they have switched off
-- for themselves (see PREGNANCY_CATEGORIES in _shared/pregnancySafety.ts).
-- Empty means every rule applies. The household column added an hour earlier
-- in 053 was never used and is removed.

alter table public.nutrition_targets
  add column pregnancy_allowed text[] not null default '{}';

alter table public.households
  drop column pregnancy_allowed;
