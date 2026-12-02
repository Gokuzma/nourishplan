-- 081: an ingredient added to a recipe for one week's plan, beside the swaps
-- and leave-outs of 079. For an addition, ingredient_name is the food added,
-- with_name stays null, and the amount columns of 080 say how much.

alter table public.plan_ingredient_swaps
  drop constraint plan_ingredient_swaps_action_check,
  add constraint plan_ingredient_swaps_action_check check (action in ('swap', 'omit', 'add'));
