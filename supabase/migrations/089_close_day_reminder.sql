-- 089: a reminder to close the day, at an hour the person chooses. Kept on
-- each of their push subscriptions: the hour (0-23, their local time) and the
-- time zone it is in. Null hour means no reminder.

alter table public.push_subscriptions add column close_day_hour smallint check (close_day_hour between 0 and 23);
alter table public.push_subscriptions add column time_zone text;
