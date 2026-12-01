-- 074: a one-line description of a recipe (what it is, why cook it), kept from
-- the draft it was saved from.

alter table public.recipes
  add column description text check (description is null or char_length(description) <= 300);
