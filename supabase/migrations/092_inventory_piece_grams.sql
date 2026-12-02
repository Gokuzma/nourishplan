-- 092: what one piece of an inventory item weighs (a slice of the loaf, one
-- sausage), apart from unit_size, which is the size of one stock unit (the
-- whole loaf, the pack). A count typed in a swap or a log is turned into
-- grams with it. Null when not known.

alter table public.inventory_items add column piece_grams numeric check (piece_grams > 0);
