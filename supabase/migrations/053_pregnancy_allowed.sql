-- 053: a household can switch off individual pregnancy food rules.
-- Holds the keys of the rules it has switched off (see PREGNANCY_CATEGORIES in
-- supabase/functions/_shared/pregnancySafety.ts). Empty means every rule applies,
-- which is how every household behaves today.

alter table public.households
  add column pregnancy_allowed text[] not null default '{}';
