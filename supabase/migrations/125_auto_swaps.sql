-- 125: swaps the planner makes itself, using a close stand-in from the house
-- (black beans for kidney beans, canola oil for vegetable oil). Marked so the
-- recipe card can say so and the next plan can replace them; swaps the
-- household makes by hand are never touched by the planner.
alter table public.plan_ingredient_swaps
  add column auto boolean not null default false;

notify pgrst, 'reload schema';
