-- 146: a planned meal can be made on a day chosen earlier in its week (the
-- banana oat claws on Monday for Wednesday to Friday), not only the day
-- before. make_on_day is the plan's day index it is made on; null keeps
-- make_day_before (true: the day before; false: on its own day). A chosen
-- day also sets make_day_before, so everything that asks "made ahead?" holds.
alter table public.meal_plan_slots
  add column if not exists make_on_day smallint check (make_on_day between 0 and 6);
