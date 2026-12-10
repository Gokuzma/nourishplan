-- 127: the servings to make for one planned meal, set by hand on its recipe
-- card when the plan's figure (4.4) is not practical. It holds only while the
-- slot still has the meal it was set for (cook_servings_meal_id), so another
-- recipe put in that slot later goes back to the plan's own figure.
alter table public.meal_plan_slots
  add column cook_servings numeric check (cook_servings is null or (cook_servings > 0 and cook_servings < 1000)),
  add column cook_servings_meal_id uuid references public.meals(id) on delete set null;

notify pgrst, 'reload schema';
