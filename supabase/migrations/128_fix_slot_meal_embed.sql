-- 128: migration 127 linked cook_servings_meal_id to meals, which gave
-- meal_plan_slots two links to meals; every read of slots with their meal
-- (meals(...)) then failed as ambiguous and the Plan page showed no meals.
-- The column stays a plain id: it is only compared with meal_id.
alter table public.meal_plan_slots drop constraint if exists meal_plan_slots_cook_servings_meal_id_fkey;

notify pgrst, 'reload schema';
