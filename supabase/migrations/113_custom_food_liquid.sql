-- 113: a saved food can be a liquid, its serving given in millilitres (a
-- latte), so it is logged by ml, cups and spoons and not by weight.

alter table public.custom_foods add column is_liquid boolean not null default false;
