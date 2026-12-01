-- 067: the size of one unit of an inventory item kept by count (2 bottles of
-- 945 ml each), stored on the item so its amount converts to grams or ml.

alter table public.inventory_items
  add column unit_size numeric check (unit_size is null or unit_size > 0),
  add column unit_size_unit text check (unit_size_unit in ('g', 'ml'));
