-- 175: the every-minute jobs sleep until there is something to do (Supabase
-- Disk IO budget warning, 2026-12-28).
--
-- pg_cron logs every run, so the timers, labels and notes jobs wrote to the
-- database every minute, day and night. Any write makes the server close and
-- ship a whole 16 MB log file every 2 minutes (archive_timeout = 120): about
-- 11.5 GB a day, for some 7 MB of real changes. Each run also opened a new
-- database connection on a server that is short of memory.
--
-- Now each of the three jobs is switched on by the row that needs it (a
-- trigger) and switches itself off when nothing is waiting. The hourly job
-- checks too, in case a wake-up was ever missed.
--
-- The jobs' commands carry the internal secret, so they are only added to here,
-- never written out. A database without these jobs is left as it is.

create or replace function public.cron_work_waiting(p_job text)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select case p_job
    when 'nourishplan-cook-timers' then
      exists (select 1 from public.cook_timer_alarms)
    when 'nourishplan-label-lookup' then
      exists (select 1 from public.inventory_items where label_lookup in ('pending', 'working'))
    when 'nourishplan-notes' then
      exists (select 1 from public.household_notes
              where pushed_at is null and created_at >= now() - interval '30 minutes')
    else false
  end
$$;

-- Switches a job on or off to match the work waiting. The lock comes first, so
-- a job going to sleep cannot miss a row being saved at the same moment.
create or replace function public.cron_match_work(p_job text, p_wake boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_active boolean;
  v_wanted boolean;
begin
  perform pg_advisory_xact_lock(hashtext('cron:' || p_job));
  select jobid, active into v_id, v_active from cron.job where jobname = p_job;
  if v_id is null then return; end if;
  v_wanted := p_wake or public.cron_work_waiting(p_job);
  if v_active is distinct from v_wanted then
    perform cron.alter_job(job_id := v_id, active := v_wanted);
  end if;
end
$$;

-- A failed wake-up never stops the timer, note or food from being saved; the
-- hourly check picks it up.
create or replace function public.cron_wake()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform public.cron_match_work(tg_argv[0], true);
  exception when others then
    raise warning 'cron_wake %: %', tg_argv[0], sqlerrm;
  end;
  return null;
end
$$;

revoke all on function public.cron_work_waiting(text) from public, anon, authenticated;
revoke all on function public.cron_match_work(text, boolean) from public, anon, authenticated;
revoke all on function public.cron_wake() from public, anon, authenticated;

drop trigger if exists cook_timer_alarms_wake on public.cook_timer_alarms;
create trigger cook_timer_alarms_wake
  after insert or update of fire_at on public.cook_timer_alarms
  for each statement execute function public.cron_wake('nourishplan-cook-timers');

drop trigger if exists household_notes_wake on public.household_notes;
create trigger household_notes_wake
  after insert on public.household_notes
  for each statement execute function public.cron_wake('nourishplan-notes');

drop trigger if exists inventory_items_wake on public.inventory_items;
create trigger inventory_items_wake
  after insert or update on public.inventory_items
  for each row when (new.label_lookup = 'pending')
  execute function public.cron_wake('nourishplan-label-lookup');

do $$
declare
  j record;
begin
  for j in
    select jobid, jobname, command from cron.job
    where jobname in ('nourishplan-cook-timers', 'nourishplan-label-lookup', 'nourishplan-notes')
      and command not like '%cron_match_work%'
  loop
    perform cron.alter_job(
      job_id := j.jobid,
      command := rtrim(j.command, E'; \n') || format('; select public.cron_match_work(%L)', j.jobname)
    );
  end loop;

  for j in
    select jobid, command from cron.job
    where jobname = 'nourishplan-close-day-reminder' and command not like '%cron_match_work%'
  loop
    perform cron.alter_job(
      job_id := j.jobid,
      command := rtrim(j.command, E'; \n')
        || '; select public.cron_match_work(n) from unnest(array[''nourishplan-cook-timers'', ''nourishplan-label-lookup'', ''nourishplan-notes'']) n'
    );
  end loop;
end
$$;

notify pgrst, 'reload schema';
