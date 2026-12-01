-- 077: the hour of the day after which Generate leaves each of today's meals
-- alone, per household: {"Breakfast": 10, "Lunch": 14, "Dinner": 20, "Snacks": 20}.
-- Null means those defaults.

alter table public.households
  add column meal_cutoff_hours jsonb check (meal_cutoff_hours is null or jsonb_typeof(meal_cutoff_hours) = 'object');
