-- 069: tax on the week's shop. The stores show prices before tax, so it is
-- one amount on the list, counted in its total and in the planned cost.

alter table public.grocery_lists
  add column tax_amount numeric not null default 0 check (tax_amount >= 0),
  add column tax_label text check (tax_label is null or char_length(tax_label) <= 80);
