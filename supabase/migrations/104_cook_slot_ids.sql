-- 104: a cook's row says which planned meals it was made for, so that a
-- recipe prepped for two mornings and made for only one of them still shows
-- the other as to be made. Null on older rows and on cooks with no planned
-- meal: those count for any meal of the recipe, as before.

alter table public.spend_logs add column slot_ids uuid[];
