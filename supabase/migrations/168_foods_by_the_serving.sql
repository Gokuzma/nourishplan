-- 168: a food whose maker gives no weight or volume (a Tim Hortons Medium
-- latte, a donut): known and logged by the serving or the size, never by the
-- gram. Its serving_grams is 100, so its "per 100" figures are those of one
-- serving, and each size's grams is 100 too; no screen shows them as a weight.
alter table public.custom_foods add column by_serving boolean not null default false;
notify pgrst, 'reload schema';
