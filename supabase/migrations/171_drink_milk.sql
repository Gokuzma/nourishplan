-- 171: how much milk is in a chain's drink, and which one the standard recipe
-- uses, so another milk can be picked when logging it. The amounts are
-- estimates worked out from the drink's own protein (its fat for oat drinks).
-- {"base": "2%", "ml": {"Grande": 330, "Tall": 270}}: by the name of the size,
-- '' for a drink that comes in one.
alter table public.custom_foods add column milk jsonb;
notify pgrst, 'reload schema';
