-- 083: what each closing of a day took out of the inventory, by inventory
-- item id, in the item's own unit. A day closed early and closed again later
-- then takes out only what was eaten since.

alter table public.day_closings add column taken jsonb not null default '{}'::jsonb;
