-- 145: a swap can name the very package it uses (the Antonio Amato spaghetti,
-- not the No Name), so Close the day takes that one out and the nutrition is
-- its label's. Null keeps matching by name.
alter table public.plan_ingredient_swaps
  add column if not exists with_item_id uuid references public.inventory_items(id) on delete set null;
