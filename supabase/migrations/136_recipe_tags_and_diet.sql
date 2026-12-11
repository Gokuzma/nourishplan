-- Tags the household puts on its recipes (Christmas, Family Recipe), only for
-- finding them in the Cookbook. And a correction to whether a recipe is
-- vegetarian or vegan, which the app otherwise works out from the ingredients.
alter table public.recipes add column if not exists tags text[] not null default '{}';
alter table public.recipes add column if not exists diet_override text check (diet_override in ('vegan', 'vegetarian', 'neither'));
create index if not exists recipes_tags_idx on public.recipes using gin (tags);
