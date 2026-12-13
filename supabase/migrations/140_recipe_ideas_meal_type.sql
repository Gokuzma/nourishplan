-- 140: each meal idea knows which meal it is for, so the Recipes page can sort
-- them into Breakfast, Lunch, Dinner and Snacks. The planner fills it in for
-- new ideas; ideas saved before this are sorted by their names.

alter table public.recipe_ideas
  add column if not exists meal_type text
  check (meal_type in ('Breakfast', 'Lunch', 'Dinner', 'Snacks'));

update public.recipe_ideas
   set meal_type = case
     when name ~* 'overnight oats|oatmeal|parfait|scrambl|omelet|shakshuka|smoothie|toast with avocado|pancake|waffle|breakfast' then 'Breakfast'
     when name ~* 'hummus|trail mix|mixed nuts|nuts and|apple slices|vegetable sticks|veggie sticks|crudit|crackers|cottage cheese|edamame|greek yogurt with|hard-boiled|rice cakes|string cheese|granola & fruit|roll-ups|snack' then 'Snacks'
     when name ~* 'big-batch' then 'Dinner'
     when name ~* 'ramen|bowl|wrap|sandwich|salad|soup|lunch' then 'Lunch'
     else 'Dinner'
   end
 where meal_type is null;
