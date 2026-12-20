-- A course of a meal can be made earlier in the week, like a main dish:
-- the plan's day it is made on (Monday for Wednesday's); null: make_day_before says
alter table public.slot_sides add column if not exists make_on_day smallint;
notify pgrst, 'reload schema';
