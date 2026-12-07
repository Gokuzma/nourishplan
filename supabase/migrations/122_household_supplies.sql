-- Household supplies (toilet paper, paper towels, dish soap) are kept in stock
-- too, in their own place. Every reader that treats stock as food leaves them out.
alter table public.inventory_items drop constraint inventory_items_storage_location_check;
alter table public.inventory_items add constraint inventory_items_storage_location_check
  check (storage_location in ('pantry', 'fridge', 'freezer', 'household'));

notify pgrst, 'reload schema';
