-- 130: one person's servings at one meal, set by hand on the meal's card
-- ("Mamma S: 1 serving, not 1.2"). Kept as { member id: servings } while the
-- slot still has the meal they were set for (member_servings_meal_id). That
-- id is a plain uuid with no foreign key: a second key to meals would make
-- every meal_plan_slots -> meals embed ambiguous (lesson L-110).
alter table public.meal_plan_slots
  add column member_servings jsonb,
  add column member_servings_meal_id uuid;

alter table public.meal_plan_slots
  add constraint meal_plan_slots_member_servings_object check (member_servings is null or jsonb_typeof(member_servings) = 'object');

notify pgrst, 'reload schema';
