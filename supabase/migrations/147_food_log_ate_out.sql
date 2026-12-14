-- 147: a food logged as eaten away from the house (a restaurant, a friend's).
-- Close the day takes nothing out of the inventory for it, whatever its name.
alter table public.food_logs
  add column if not exists ate_out boolean not null default false;
