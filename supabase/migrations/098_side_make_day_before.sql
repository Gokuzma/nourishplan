-- 098: a side added to a planned meal can be made the day before the meal
-- (the sides of a big dinner). The evening before then lists it to cook.

alter table public.slot_sides add column make_day_before boolean not null default false;
