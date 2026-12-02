-- 097: a planned meal can be marked as made the day before it is eaten (the
-- sides of a big dinner, cooked the evening before). The evening before then
-- offers to make it, and that is its cook: its day treats it as cooked.

alter table public.meal_plan_slots add column make_day_before boolean not null default false;
