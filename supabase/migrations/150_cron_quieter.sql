-- 150: fewer database writes from scheduled jobs (Supabase Disk IO budget
-- warning, 2026-12-15).
--
-- pg_cron writes a log row for every run and never deletes them: 26,000 rows
-- (16 MB) since July, from jobs that run every one or two minutes. Keep three
-- days of the log and clear the rest each night.
delete from cron.job_run_details where end_time < now() - interval '3 days';

select cron.schedule(
  'nourishplan-cron-log-purge',
  '30 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$
);

-- The notes job (nourishplan-notes, every 2 minutes, task "notes") now calls
-- the function only when a note is waiting to be sent, like the timers and
-- labels jobs. It is changed outside migrations because its command carries the
-- internal secret; the condition added is:
--   where exists (select 1 from public.household_notes
--                 where pushed_at is null and created_at >= now() - interval '30 minutes')
