-- 078: the recipes a list item is for. Filled when the list is generated from
-- the plan, so the list can say "for Chili, Tacos" under an ingredient. Null
-- for an item added by hand.

alter table public.grocery_items add column for_recipes text[];
