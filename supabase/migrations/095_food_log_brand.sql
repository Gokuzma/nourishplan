-- 095: the brand of a logged food, kept on the entry so the journal can say
-- which one it was after the inventory item is gone. Null when not known.

alter table public.food_logs add column item_brand text;
