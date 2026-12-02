-- 096: two kinds of "the night before" on a recipe. 'make': the whole thing
-- is made the evening before and eaten the next day (overnight oats), so
-- making it is the cook and its ingredients leave the inventory then.
-- 'start': something is started the evening before (a marinade, a soak) and
-- the cooking is still the next day's. prep_ahead stays true for both.

alter table public.recipes add column prep_ahead_kind text check (prep_ahead_kind in ('make', 'start'));
update public.recipes set prep_ahead_kind = 'make' where prep_ahead;
