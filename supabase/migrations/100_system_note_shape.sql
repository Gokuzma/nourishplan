-- 100: a note marked as the app's own can only say what the app says. The
-- flag is set by the signed-in member's own insert (written_by is already
-- held to auth.uid() by the insert policy, and there is no update policy, so
-- neither the author nor the flag can be changed afterwards); this keeps a
-- member from putting arbitrary text under the "system" label. New kinds of
-- system note are added to the list here.

alter table public.household_notes
  add constraint household_notes_system_shape
  check (not is_system or body like 'completed thaw: %');
