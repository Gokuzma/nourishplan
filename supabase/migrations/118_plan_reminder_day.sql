-- The day of a plan's week (0 = its first day) from which Today reminds the
-- household to make the next week's plan. Null: the day before it ends.
alter table public.meal_plans
  add column if not exists reminder_day smallint
  check (reminder_day between 0 and 6);
