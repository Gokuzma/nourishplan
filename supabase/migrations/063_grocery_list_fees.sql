-- 063: delivery, service fees and tip for a week's shop (an Instacart order).
-- One amount on the list: it counts in the list total and in the budget.

alter table public.grocery_lists
  add column fees_amount numeric not null default 0 check (fees_amount >= 0),
  add column fees_label text check (fees_label is null or char_length(fees_label) <= 80);
