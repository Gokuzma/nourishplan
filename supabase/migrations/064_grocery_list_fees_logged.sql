-- 064: when a list's fees and tip were recorded as money spent (at checkout),
-- so they are counted once: as planned cost before, as spend after.

alter table public.grocery_lists add column fees_logged_at timestamptz;
