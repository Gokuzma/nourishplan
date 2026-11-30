-- 060: an inventory item can be marked as eaten as it is (granola bars, a
-- child's snacks). The planner does not offer such an item to recipes.

alter table public.inventory_items
  add column eat_as_is boolean not null default false;
