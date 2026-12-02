-- 099: notes the app writes on the household's board when someone ticks a
-- thing off ("completed thaw: shrimp"), so the others see it was done and by
-- whom. Marked apart from the notes people write.

alter table public.household_notes add column is_system boolean not null default false;
