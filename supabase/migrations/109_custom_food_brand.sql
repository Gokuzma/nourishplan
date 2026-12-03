-- 109: a saved food can carry its brand ("Starbucks"), shown beside its name
-- in the search and kept on what is logged from it.

alter table public.custom_foods add column brand text check (brand is null or char_length(brand) <= 80);
