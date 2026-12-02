-- 093: a person can be served the same portions as another member of the
-- household (the member's id: a user or a managed profile), whatever their
-- own week of meals would work out to. Their own targets still measure how
-- well the plan feeds them. Null means portions from their own targets.

alter table public.nutrition_targets add column portion_same_as uuid;
