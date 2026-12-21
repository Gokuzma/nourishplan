-- A food added with its label was still queued for a label lookup: with no
-- nutrition_source, "nutrition_source = 'estimate'" is null, so the check that
-- skips labelled food came out null and fell through to 'pending'. A lookup
-- that then found a web label could replace the one the household had.
-- Same function as migration 137, with that comparison made null-safe.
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
     or not (new.serving_calories is null or new.nutrition_source is not distinct from 'estimate') then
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
