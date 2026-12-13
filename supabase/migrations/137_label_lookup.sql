-- A food added to the inventory without its label (or with only an estimate)
-- is looked up: the row is marked 'pending' here, and the scheduled-tasks
-- function ("labels" task, run every minute by pg_cron while anything is
-- pending) fills in the label and marks it 'done', or 'none' when no label
-- could be found. Leftovers and food cooked from a recipe are made at home and
-- have no label; household supplies are not food.
alter table public.inventory_items
  add column label_lookup text check (label_lookup in ('pending', 'working', 'done', 'none')),
  add column label_lookup_at timestamptz,
  add column label_source text;

comment on column public.inventory_items.label_lookup is
  'Label lookup for a food added without its nutrition: pending, working, done or none (nothing found).';
comment on column public.inventory_items.label_source is
  'Where the looked-up label came from: a web page, or "earlier purchase".';

create or replace function public.queue_label_lookup()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Nutrition typed or read from a photo while a lookup waits: that label wins
  if tg_op = 'UPDATE' and old.label_lookup in ('pending', 'working')
     and new.label_lookup is not distinct from old.label_lookup
     and new.serving_calories is not null and new.nutrition_source is distinct from 'estimate'
     and (new.serving_calories is distinct from old.serving_calories or new.nutrition_source is distinct from old.nutrition_source) then
    new.label_lookup := 'done';
    new.label_lookup_at := now();
    new.label_source := 'household';
    return new;
  end if;
  if coalesce(new.is_leftover, false)
     or new.leftover_from_recipe_id is not null
     or new.storage_location = 'household'
     or new.removed_at is not null
     or not (new.serving_calories is null or new.nutrition_source = 'estimate') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.label_lookup is null then
      new.label_lookup := 'pending';
      new.label_lookup_at := now();
    end if;
  elsif new.food_name is distinct from old.food_name or new.brand is distinct from old.brand then
    -- Renamed or given its brand: a different label to look for
    new.label_lookup := 'pending';
    new.label_lookup_at := now();
  end if;
  return new;
end;
$$;

create trigger inventory_items_queue_label_lookup_insert
  before insert on public.inventory_items
  for each row execute function public.queue_label_lookup();

create trigger inventory_items_queue_label_lookup_update
  before update of food_name, brand, serving_calories, nutrition_source on public.inventory_items
  for each row execute function public.queue_label_lookup();

create index inventory_items_label_lookup_pending
  on public.inventory_items (label_lookup_at)
  where label_lookup in ('pending', 'working');

-- The cron job that calls the function is created outside migrations, like
-- the others, because its command carries the internal secret:
--   nourishplan-label-lookup, '* * * * *', task "labels", only when
--   exists (select 1 from public.inventory_items where label_lookup in ('pending', 'working')).
