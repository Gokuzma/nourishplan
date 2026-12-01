-- 075: "Also making" entries outlive their week's plan. Deleting the week and
-- starting it fresh used to delete them with the plan. They now stay, tied to
-- the household and the week's first day, and join the new plan when one is
-- made for that week (as the week's schedule changes already do).

alter table public.plan_extras add column week_start date;

update public.plan_extras e
set week_start = p.week_start
from public.meal_plans p
where p.id = e.plan_id;

alter table public.plan_extras alter column week_start set not null;
alter table public.plan_extras alter column plan_id drop not null;

alter table public.plan_extras
  drop constraint plan_extras_plan_id_fkey,
  add constraint plan_extras_plan_id_fkey
    foreign key (plan_id) references public.meal_plans(id) on delete set null;

create index plan_extras_household_week_idx on public.plan_extras (household_id, week_start);

-- The app adds an entry by plan; the week it belongs to is taken from the plan.
create function public.plan_extras_set_week()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.week_start is null and new.plan_id is not null then
    select p.week_start into new.week_start from public.meal_plans p where p.id = new.plan_id;
  end if;
  return new;
end;
$$;

create trigger plan_extras_set_week
  before insert on public.plan_extras
  for each row execute function public.plan_extras_set_week();

-- A new plan for a week takes up the entries left from that week's deleted plan.
create function public.meal_plans_adopt_extras()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.plan_extras
  set plan_id = new.id
  where plan_id is null
    and household_id = new.household_id
    and week_start = new.week_start;
  return new;
end;
$$;

create trigger meal_plans_adopt_extras
  after insert on public.meal_plans
  for each row execute function public.meal_plans_adopt_extras();

revoke execute on function public.plan_extras_set_week() from public, anon, authenticated;
revoke execute on function public.meal_plans_adopt_extras() from public, anon, authenticated;
