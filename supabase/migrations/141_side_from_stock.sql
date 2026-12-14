-- 141: something added to a meal from the house's food remembers which
-- inventory item it is and how many servings each person has, so "Close the
-- day" takes it out of the inventory with the meal.

alter table public.slot_sides
  add column if not exists inventory_item_id uuid references public.inventory_items(id) on delete set null,
  add column if not exists servings_each numeric check (servings_each is null or servings_each > 0);

notify pgrst, 'reload schema';
