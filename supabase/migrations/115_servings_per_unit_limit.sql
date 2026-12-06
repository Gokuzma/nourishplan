-- 115: servings in one package are now worked out from the package and
-- serving sizes, and a jar of spice holds 200 servings of 2 g. The old cap of
-- 50 (written when only snack boxes were counted) refused those saves.

alter table public.inventory_items drop constraint inventory_items_servings_per_unit_check;
alter table public.inventory_items
  add constraint inventory_items_servings_per_unit_check
  check (servings_per_unit > 0 and servings_per_unit <= 1000);
