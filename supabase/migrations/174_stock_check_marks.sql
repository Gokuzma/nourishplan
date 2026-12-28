-- When each thing was last looked at in the stock check, so a check carries on
-- where it was after the app reloads, or on another phone. Something said to be
-- gone during the check has checked_at equal to removed_at.
alter table public.inventory_items add column if not exists checked_at timestamptz;
notify pgrst, 'reload schema';
