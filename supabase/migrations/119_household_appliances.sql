-- The cooking appliances the household has (rice cooker, slow cooker, air
-- fryer...), so written cooking steps use them where they suit the dish.
alter table public.households
  add column if not exists appliances text[] not null default '{}'
  check (cardinality(appliances) <= 30);
