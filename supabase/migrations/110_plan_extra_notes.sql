-- 110: "Also making" can hold a plain thing to make with no recipe behind it
-- ("veggie tray for the recital"): a title in place of the recipe, ticked off
-- when made. It buys nothing and takes nothing out of the inventory.

alter table public.plan_extras alter column recipe_id drop not null;
alter table public.plan_extras add column title text check (title is null or char_length(title) between 1 and 120);
alter table public.plan_extras add constraint plan_extras_recipe_or_title check (recipe_id is not null or title is not null);
