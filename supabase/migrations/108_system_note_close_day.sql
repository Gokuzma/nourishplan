-- 108: the app leaves a note when someone closes the day.

alter table public.household_notes drop constraint household_notes_system_shape;
alter table public.household_notes
  add constraint household_notes_system_shape
  check (
    not is_system
    or body like 'completed thaw: %'
    or body like 'completed prep: %'
    or body like 'asked to delete recipe: %'
    or body like 'deleted recipe: %'
    or body like 'closed the day: %'
  );
