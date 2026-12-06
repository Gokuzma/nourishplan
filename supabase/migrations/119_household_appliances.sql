-- The cooking appliances the household has (rice cooker, slow cooker, air
-- fryer...), each with what it has or can do (attachments), so written
-- cooking steps use them where they suit the dish:
-- [{"name": "Stand mixer", "has": "dough hook, whisk, shredder"}]
alter table public.households
  add column if not exists appliances jsonb not null default '[]'::jsonb
  check (jsonb_typeof(appliances) = 'array' and jsonb_array_length(appliances) <= 30);
