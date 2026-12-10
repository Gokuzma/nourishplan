-- Recipes that need a side (2026-12-10): a main can be marked as needing a
-- carb, a veggie or both, and a side recipe as a carb or a veggie. Generate
-- Plan then adds a matching side to each such meal it plans.

-- What a main needs alongside it. 'none' is a decision; null is not yet
-- decided (the review on the Recipes page lists those).
alter table public.recipes
  add column if not exists needs_side text
    check (needs_side in ('none', 'carb', 'veggie', 'both'));

-- What a side recipe is, for picking one: null = not offered automatically
-- (a protein shake, a dip).
alter table public.recipes
  add column if not exists side_kind text
    check (side_kind in ('carb', 'veggie'));

-- A side the planner added (it replaces its own on the next run; one added
-- by hand is the household's).
alter table public.slot_sides
  add column if not exists picked_by_planner boolean not null default false;
