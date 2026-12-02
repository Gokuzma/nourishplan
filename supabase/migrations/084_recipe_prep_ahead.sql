-- 084: a recipe that has to be prepped the night before (overnight oats,
-- anything that soaks, marinates or sets). The Today page then says, the
-- evening before, what to prep for tomorrow.

alter table public.recipes add column prep_ahead boolean not null default false;

-- The obvious ones start ticked
update public.recipes set prep_ahead = true where name ilike '%overnight%';
