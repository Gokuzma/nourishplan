-- 090: two more reminders a person can choose an hour for (their local time,
-- with push_subscriptions.time_zone): the day's plan in the morning, and what
-- to prep and take out of the freezer in the evening. Null means none.

alter table public.push_subscriptions add column morning_hour smallint check (morning_hour between 0 and 23);
alter table public.push_subscriptions add column evening_hour smallint check (evening_hour between 0 and 23);
