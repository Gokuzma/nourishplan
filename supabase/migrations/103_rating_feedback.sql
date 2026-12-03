-- 103: a low rating can say what could be better and ask for the recipe to be
-- deleted. Both belong to the person who rated (the rating row is theirs).
-- The board gets a system note when a deletion is asked for and when a recipe
-- is deleted.

alter table public.recipe_ratings
  add column feedback text check (feedback is null or char_length(feedback) <= 1000),
  add column delete_requested boolean not null default false;

alter table public.household_notes drop constraint household_notes_system_shape;
alter table public.household_notes
  add constraint household_notes_system_shape
  check (
    not is_system
    or body like 'completed thaw: %'
    or body like 'completed prep: %'
    or body like 'asked to delete recipe: %'
    or body like 'deleted recipe: %'
  );
