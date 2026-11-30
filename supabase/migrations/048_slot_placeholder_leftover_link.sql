-- 048: two slot states set by hand on the Plan page.
--
-- is_placeholder: "decide on the day". The slot holds a meal's place with no
--   recipe. It is also locked, so the planner leaves it alone.
-- leftover_of_day / leftover_of_slot: this slot eats the leftovers of another
--   slot of the same plan (for example Tuesday lunch <- Monday dinner). The
--   link is to the slot's position, so it can be set before that meal is
--   chosen, and the trigger below keeps the linked slot on the same meal
--   whenever the source changes, whoever changes it.
--
-- Add-only: existing rows keep working (false / null).

alter table public.meal_plan_slots
  add column is_placeholder boolean not null default false,
  add column leftover_of_day smallint check (leftover_of_day between 0 and 6),
  add column leftover_of_slot text check (leftover_of_slot in ('Breakfast', 'Lunch', 'Dinner', 'Snacks')),
  add constraint meal_plan_slots_leftover_link_complete
    check ((leftover_of_day is null) = (leftover_of_slot is null));

create or replace function public.sync_leftover_slots()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.meal_plan_slots d
     set meal_id = new.meal_id
   where d.plan_id = new.plan_id
     and d.leftover_of_day = new.day_index
     and d.leftover_of_slot = new.slot_name
     and d.id <> new.id
     and d.meal_id is distinct from new.meal_id;
  return null;
end;
$$;

create trigger meal_plan_slots_sync_leftovers
  after insert or update of meal_id on public.meal_plan_slots
  for each row execute function public.sync_leftover_slots();
