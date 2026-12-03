-- 105: a notification when someone else in the household (or the app) leaves
-- a note, for those who ask for it. The choice is kept on each of a person's
-- push subscriptions, off unless chosen. A note is marked once it has been
-- sent out; the notes already on the board are marked so none of them is.

alter table public.push_subscriptions add column notes_on boolean not null default false;
alter table public.household_notes add column pushed_at timestamptz;
update public.household_notes set pushed_at = now() where pushed_at is null;
