-- 169: a food whose nutrition is known by the piece but whose weight is an
-- estimate (a Tim Hortons donut): it can be logged by the gram, and the
-- screens say "about" and that the weight was estimated.
alter table public.custom_foods add column weight_estimated boolean not null default false;
notify pgrst, 'reload schema';
