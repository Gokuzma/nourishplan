-- 068: a discount on the week's shop (a loyalty credit, a promo code): one
-- amount on the list, taken off its total and off the planned cost.

alter table public.grocery_lists
  add column discount_amount numeric not null default 0 check (discount_amount >= 0),
  add column discount_label text check (discount_label is null or char_length(discount_label) <= 80);
