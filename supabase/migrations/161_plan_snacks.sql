-- Snacks can be left off the meal plan. With plan_snacks off, the Plan page
-- shows no Snacks row, Generate Plan does not fill Snacks, and Today shows
-- no Snacks slot. Turning it off takes the snacks already planned from today
-- on (this week and later weeks, unlocked) off the plan, so the grocery list,
-- nutrition and Today do not count snacks nobody sees. Days gone by stay as
-- they are. Turning it back on changes no slot: the next Generate Plan fills
-- snacks again.
alter table public.households add column if not exists plan_snacks boolean not null default true;

-- Any member can switch it, from the Plan page (households can only be
-- changed by an admin, so this goes through a function that checks the
-- caller is in the household). p_today is the household's own date.
create or replace function public.set_plan_snacks(p_on boolean, p_today date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid := public.get_user_household_id();
  v_removed integer := 0;
begin
  if v_household is null then
    raise exception 'set_plan_snacks: not in a household';
  end if;

  update public.households set plan_snacks = p_on where id = v_household;

  if not p_on then
    -- What was added to go with those snacks goes with them
    delete from public.slot_sides ss
    using public.meal_plan_slots s, public.meal_plans mp
    where mp.household_id = v_household
      and s.plan_id = mp.id
      and s.slot_name = 'Snacks'
      and not s.is_locked
      and mp.week_start + s.day_index >= p_today
      and ss.plan_id = s.plan_id and ss.day_index = s.day_index and ss.slot_name = s.slot_name;

    delete from public.meal_plan_slots s
    using public.meal_plans mp
    where mp.household_id = v_household
      and s.plan_id = mp.id
      and s.slot_name = 'Snacks'
      and not s.is_locked
      and mp.week_start + s.day_index >= p_today;
    get diagnostics v_removed = row_count;
  end if;

  return v_removed;
end;
$$;

revoke all on function public.set_plan_snacks(boolean, date) from public;
grant execute on function public.set_plan_snacks(boolean, date) to authenticated;

notify pgrst, 'reload schema';
