-- 123: something added to a meal can be left off for some of the people
-- eating it (a protein shake for the adults, not the child). not_for holds
-- their ids: a member's user id or a member profile's id.

alter table public.slot_sides
  add column not_for uuid[] not null default '{}';

notify pgrst, 'reload schema';
