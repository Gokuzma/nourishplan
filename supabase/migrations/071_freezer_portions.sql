-- 071: extra servings cooked for the freezer. Each plan slot holds how many
-- it makes (separate from extra_portions, which the planner works out for
-- leftovers eaten later in the week), and the household holds the number put
-- on every Batch meal: null is the number of people in the household, 0 is off.

alter table public.meal_plan_slots
  add column freezer_portions integer not null default 0 check (freezer_portions between 0 and 20);

alter table public.households
  add column batch_freezer_portions integer check (batch_freezer_portions is null or batch_freezer_portions between 0 and 20);
