-- 101: the app also leaves a note when a prep is ticked off or made.

alter table public.household_notes drop constraint household_notes_system_shape;
alter table public.household_notes
  add constraint household_notes_system_shape
  check (not is_system or body like 'completed thaw: %' or body like 'completed prep: %');
