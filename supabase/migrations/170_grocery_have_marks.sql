-- 170: a line on the grocery list that the household moved to "Already have"
-- with "We have it". Making the list again deleted the line and listed the
-- food to buy once more; with the mark kept on the row, the new list knows.
alter table public.grocery_items add column marked_have boolean not null default false;

-- Marks made before this column: a generated row under "Already have" has no
-- cost, so one that kept its cost was moved there by hand.
update public.grocery_items
   set marked_have = true
 where notes = 'inventory-covered'
   and not is_manual
   and estimated_cost is not null;

notify pgrst, 'reload schema';
