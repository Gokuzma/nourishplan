-- 055: a household can mark an inventory item to be used up. The planner
-- treats a marked item like one that is about to expire, whatever its date.

alter table public.inventory_items
  add column use_up boolean not null default false;
