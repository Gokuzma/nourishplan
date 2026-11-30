#!/usr/bin/env node
// Makes (or refreshes) a sandbox household that is a copy of a real one, so
// changes can be tried on realistic data without touching the real household.
// See docs/sandbox.md.
//
//   node scripts/copy-household.mjs <source-household-id> "<member name to sign in as>"
//
// One-way copy: the sandbox is emptied and filled again on every run. Copied:
// household settings, people, targets, schedule, restrictions, won't-eat list,
// custom foods, recipes and ratings, meals, inventory, saved prices, the two
// latest grocery lists and the two latest weeks of the plan. Not copied:
// history (food logs, cook sessions, spending, planner runs), invites.
//
// The sandbox has one login, sandbox-family@nourishplan.test, which takes the
// place of the named member; every other member becomes a managed profile.
// Its password is generated on first run and kept in .env.local
// (SANDBOX_FAMILY_PASSWORD), never printed.
//
// Uses SUPABASE_ACCESS_TOKEN, SUPABASE_SERVICE_ROLE_KEY and VITE_SUPABASE_URL
// from .env.local. Prints row counts only.

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const envPath = path.join(here, '..', '.env.local')
const SANDBOX_EMAIL = 'sandbox-family@nourishplan.test'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function loadEnv() {
  const env = {}
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  for (const key of ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL']) {
    if (!env[key]) throw new Error(`${key} must be set in .env.local`)
  }
  return env
}

const env = loadEnv()
const ref = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]

async function sql(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`SQL failed (${r.status}): ${text.slice(0, 500)}`)
  return JSON.parse(text)
}

const lit = s => `'${String(s).replace(/'/g, "''")}'`

async function authAdmin(method, urlPath, body) {
  const r = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/admin/${urlPath}`, {
    method,
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`Auth admin ${method} ${urlPath} failed (${r.status}): ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

// The sandbox login: created on first run; its password lives in .env.local.
async function ensureSandboxUser() {
  const [existing] = await sql(`select id from auth.users where email = ${lit(SANDBOX_EMAIL)}`)
  if (existing && env.SANDBOX_FAMILY_PASSWORD) return existing.id
  const password = `${crypto.randomBytes(15).toString('base64url')}!a1`
  const id = existing
    ? (await authAdmin('PUT', `users/${existing.id}`, { password })).id
    : (await authAdmin('POST', 'users', { email: SANDBOX_EMAIL, password, email_confirm: true })).id
  const file = fs.readFileSync(envPath, 'utf8').replace(/^SANDBOX_FAMILY_PASSWORD=.*\r?\n?/m, '')
  fs.writeFileSync(envPath, `${file.replace(/\s*$/, '')}\nSANDBOX_FAMILY_PASSWORD=${password}\n`)
  return id
}

const [sourceId, loginName] = process.argv.slice(2)
if (!sourceId || !UUID.test(sourceId) || !loginName) {
  console.log('usage: node scripts/copy-household.mjs <source-household-id> "<member name to sign in as>"')
  process.exit(1)
}

const [loginMember] = await sql(`select hm.user_id from public.household_members hm join public.profiles p on p.id = hm.user_id
  where hm.household_id = ${lit(sourceId)} and lower(p.display_name) = lower(${lit(loginName)})`)
if (!loginMember) throw new Error(`No member named "${loginName}" in that household`)

const sandboxUser = await ensureSandboxUser()
const SRC = `${lit(sourceId)}::uuid`
const S = `${lit(sandboxUser)}::uuid`
const LOGIN = `${lit(loginMember.user_id)}::uuid`
// A text id that points at a copied custom food, recipe or inventory row is
// pointed at the copy; anything else (database food ids, name: keys) is kept.
const foodRef = col => `coalesce((select new_id::text from m_cf where old_id::text = ${col}), ${col})`

const copy = `
begin;

do $$
declare sb uuid;
begin
  select hm.household_id into sb from public.household_members hm where hm.user_id = ${S};
  if sb is not null then
    if (select count(*) from public.household_members where household_id = sb) <> 1
       or (select name from public.households where id = sb) not like 'Sandbox%' then
      raise exception 'The sandbox login belongs to a household that is not a sandbox; refusing to touch it';
    end if;
    delete from public.households where id = sb;
  end if;
end $$;

create temp table m_h on commit drop as select gen_random_uuid() as new_id;
insert into public.households (id, name, week_start_day, weekly_budget, auto_draft_enabled)
  select (select new_id from m_h), 'Sandbox (copy of ' || name || ')', week_start_day, weekly_budget, false
  from public.households where id = ${SRC};
insert into public.household_members (household_id, user_id, role) values ((select new_id from m_h), ${S}, 'admin');
insert into public.profiles (id, display_name) values (${S}, ${lit(`${loginName} (sandbox)`)})
  on conflict (id) do update set display_name = excluded.display_name;

-- People: the named member becomes the sandbox login, every other member and
-- every managed profile becomes a managed profile of the sandbox.
create temp table m_person (old_user uuid, old_profile uuid, new_user uuid, new_profile uuid) on commit drop;
insert into m_person values (${LOGIN}, null, ${S}, null);
insert into m_person select hm.user_id, null, null, gen_random_uuid() from public.household_members hm where hm.household_id = ${SRC} and hm.user_id <> ${LOGIN};
insert into m_person select null, mp.id, null, gen_random_uuid() from public.member_profiles mp where mp.household_id = ${SRC};
insert into public.member_profiles (id, household_id, managed_by, name, is_child, birth_year)
  select m.new_profile, (select new_id from m_h), ${S}, coalesce(p.display_name, 'Member') || ' (sandbox)', false, null
    from m_person m join public.profiles p on p.id = m.old_user where m.new_profile is not null and m.old_user is not null
  union all
  select m.new_profile, (select new_id from m_h), ${S}, mp.name || ' (sandbox)', mp.is_child, mp.birth_year
    from m_person m join public.member_profiles mp on mp.id = m.old_profile;

insert into public.nutrition_targets (household_id, user_id, member_profile_id, calories, protein_g, carbs_g, fat_g, micronutrients, custom_goals, macro_mode, birth_date, sex, height_cm, weight_kg, target_weight_kg, pre_pregnancy_weight_kg, activity_level, is_pregnant, due_date, notes)
  select (select new_id from m_h), m.new_user, m.new_profile, t.calories, t.protein_g, t.carbs_g, t.fat_g, t.micronutrients, t.custom_goals, t.macro_mode, t.birth_date, t.sex, t.height_cm, t.weight_kg, t.target_weight_kg, t.pre_pregnancy_weight_kg, t.activity_level, t.is_pregnant, t.due_date, t.notes
  from public.nutrition_targets t join m_person m on (m.old_user = t.user_id or m.old_profile = t.member_profile_id) where t.household_id = ${SRC};
insert into public.member_schedule_slots (household_id, member_user_id, member_profile_id, day_of_week, slot_name, status)
  select (select new_id from m_h), m.new_user, m.new_profile, t.day_of_week, t.slot_name, t.status
  from public.member_schedule_slots t join m_person m on (m.old_user = t.member_user_id or m.old_profile = t.member_profile_id) where t.household_id = ${SRC};
insert into public.dietary_restrictions (household_id, member_user_id, member_profile_id, predefined, custom_entries)
  select (select new_id from m_h), m.new_user, m.new_profile, t.predefined, t.custom_entries
  from public.dietary_restrictions t join m_person m on (m.old_user = t.member_user_id or m.old_profile = t.member_profile_id) where t.household_id = ${SRC};
insert into public.wont_eat_entries (household_id, member_user_id, member_profile_id, food_name, strength, source)
  select (select new_id from m_h), m.new_user, m.new_profile, t.food_name, t.strength, t.source
  from public.wont_eat_entries t join m_person m on (m.old_user = t.member_user_id or m.old_profile = t.member_profile_id) where t.household_id = ${SRC};

create temp table m_cf on commit drop as select id as old_id, gen_random_uuid() as new_id from public.custom_foods where household_id = ${SRC} and deleted_at is null;
insert into public.custom_foods (id, household_id, created_by, name, serving_description, serving_grams, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, fiber_per_100g, sugar_per_100g, sodium_per_100g, micronutrients, portions)
  select m.new_id, (select new_id from m_h), ${S}, c.name, c.serving_description, c.serving_grams, c.calories_per_100g, c.protein_per_100g, c.fat_per_100g, c.carbs_per_100g, c.fiber_per_100g, c.sugar_per_100g, c.sodium_per_100g, c.micronutrients, c.portions
  from public.custom_foods c join m_cf m on m.old_id = c.id;

create temp table m_r on commit drop as select id as old_id, gen_random_uuid() as new_id from public.recipes where household_id = ${SRC} and deleted_at is null;
insert into public.recipes (id, household_id, created_by, name, servings, notes, instructions, freezer_friendly, freezer_shelf_life_weeks, source_url, meal_types, created_at, updated_at)
  select m.new_id, (select new_id from m_h), ${S}, r.name, r.servings, r.notes, r.instructions, r.freezer_friendly, r.freezer_shelf_life_weeks, r.source_url, r.meal_types, r.created_at, r.updated_at
  from public.recipes r join m_r m on m.old_id = r.id;
insert into public.recipe_ingredients (recipe_id, ingredient_type, ingredient_id, quantity_grams, weight_state, sort_order, ingredient_name, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, micronutrients, display_amount, display_unit)
  select m.new_id, ri.ingredient_type,
    case when ri.ingredient_type = 'recipe' then coalesce((select new_id::text from m_r where old_id::text = ri.ingredient_id), ri.ingredient_id) else ${foodRef('ri.ingredient_id')} end,
    ri.quantity_grams, ri.weight_state, ri.sort_order, ri.ingredient_name, ri.calories_per_100g, ri.protein_per_100g, ri.fat_per_100g, ri.carbs_per_100g, ri.micronutrients, ri.display_amount, ri.display_unit
  from public.recipe_ingredients ri join m_r m on m.old_id = ri.recipe_id;
insert into public.recipe_ratings (household_id, recipe_id, recipe_name, rated_by_user_id, rated_by_member_profile_id, rating, rated_at)
  select (select new_id from m_h), mr.new_id, t.recipe_name, m.new_user, m.new_profile, t.rating, t.rated_at
  from public.recipe_ratings t join m_r mr on mr.old_id = t.recipe_id
  join m_person m on (m.old_user = t.rated_by_user_id or m.old_profile = t.rated_by_member_profile_id) where t.household_id = ${SRC};

create temp table m_inv on commit drop as select id as old_id, gen_random_uuid() as new_id from public.inventory_items where household_id = ${SRC} and removed_at is null;
insert into public.inventory_items (id, household_id, added_by, food_name, brand, food_id, quantity_remaining, unit, storage_location, is_opened, is_staple, purchased_at, expires_at, purchase_price, is_leftover, leftover_from_recipe_id, is_ready_meal, ready_meal_slots, serving_grams, serving_calories, serving_protein_g, serving_carbs_g, serving_fat_g, nutrition_source, servings_per_unit)
  select m.new_id, (select new_id from m_h), ${S}, i.food_name, i.brand, ${foodRef('i.food_id')}, i.quantity_remaining, i.unit, i.storage_location, i.is_opened, i.is_staple, i.purchased_at, i.expires_at, i.purchase_price, i.is_leftover, (select new_id from m_r where old_id = i.leftover_from_recipe_id), i.is_ready_meal, i.ready_meal_slots, i.serving_grams, i.serving_calories, i.serving_protein_g, i.serving_carbs_g, i.serving_fat_g, i.nutrition_source, i.servings_per_unit
  from public.inventory_items i join m_inv m on m.old_id = i.id;

create temp table m_m on commit drop as select id as old_id, gen_random_uuid() as new_id from public.meals where household_id = ${SRC} and deleted_at is null;
insert into public.meals (id, household_id, created_by, name, created_at, updated_at)
  select m.new_id, (select new_id from m_h), ${S}, t.name, t.created_at, t.updated_at from public.meals t join m_m m on m.old_id = t.id;
insert into public.meal_items (meal_id, item_type, item_id, quantity_grams, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, sort_order, item_name)
  select m.new_id, mi.item_type,
    case
      when mi.item_type = 'recipe' then coalesce((select new_id::text from m_r where old_id::text = mi.item_id), mi.item_id)
      when mi.item_id like 'ready:%' then coalesce('ready:' || (select new_id::text from m_inv where old_id::text = substring(mi.item_id from 7)), mi.item_id)
      else ${foodRef('mi.item_id')}
    end,
    mi.quantity_grams, mi.calories_per_100g, mi.protein_per_100g, mi.fat_per_100g, mi.carbs_per_100g, mi.sort_order, mi.item_name
  from public.meal_items mi join m_m m on m.old_id = mi.meal_id;

insert into public.food_prices (household_id, food_id, food_name, store, cost_per_100g, created_by, cost_per_unit, grams_per_unit, source_note, source_date)
  select (select new_id from m_h), ${foodRef('p.food_id')}, p.food_name, p.store, p.cost_per_100g, ${S}, p.cost_per_unit, p.grams_per_unit, p.source_note, p.source_date
  from public.food_prices p where p.household_id = ${SRC};

create temp table m_gl on commit drop as select id as old_id, gen_random_uuid() as new_id from public.grocery_lists where household_id = ${SRC} order by week_start desc limit 2;
insert into public.grocery_lists (id, household_id, week_start, generated_at, generated_by)
  select m.new_id, (select new_id from m_h), g.week_start, g.generated_at, ${S} from public.grocery_lists g join m_gl m on m.old_id = g.id;
insert into public.grocery_items (list_id, household_id, food_name, food_id, quantity, unit, category, category_source, is_checked, checked_by, checked_at, is_manual, is_staple_restock, estimated_cost, notes)
  select m.new_id, (select new_id from m_h), gi.food_name, ${foodRef('gi.food_id')}, gi.quantity, gi.unit, gi.category, gi.category_source, gi.is_checked, case when gi.is_checked then ${S} end, gi.checked_at, gi.is_manual, gi.is_staple_restock, gi.estimated_cost, gi.notes
  from public.grocery_items gi join m_gl m on m.old_id = gi.list_id;

create temp table m_p on commit drop as select id as old_id, gen_random_uuid() as new_id from public.meal_plans where household_id = ${SRC} order by week_start desc limit 2;
insert into public.meal_plans (id, household_id, week_start, created_by)
  select m.new_id, (select new_id from m_h), p.week_start, ${S} from public.meal_plans p join m_p m on m.old_id = p.id;
-- Sources of leftovers first: the trigger from migration 048 copies a meal to
-- the slots linked to it as they are written.
insert into public.meal_plan_slots (plan_id, day_index, slot_name, slot_order, meal_id, is_override, is_locked, generation_rationale, fill_source, fill_note, extra_portions, packed_source, packed_for, packed_note, is_placeholder, leftover_of_day, leftover_of_slot)
  select m.new_id, s.day_index, s.slot_name, s.slot_order, (select new_id from m_m where old_id = s.meal_id), s.is_override, s.is_locked, s.generation_rationale, s.fill_source, s.fill_note, s.extra_portions, s.packed_source, s.packed_for, s.packed_note, s.is_placeholder, s.leftover_of_day, s.leftover_of_slot
  from public.meal_plan_slots s join m_p m on m.old_id = s.plan_id
  order by (s.leftover_of_day is not null), s.day_index, s.slot_order;

commit;
`

await sql(copy)
const [counts] = await sql(`with h as (select household_id as id from public.household_members where user_id = ${S})
  select (select name from public.households where id = (select id from h)) as household,
    (select count(*) from public.member_profiles where household_id = (select id from h)) + 1 as people,
    (select count(*) from public.custom_foods where household_id = (select id from h)) as custom_foods,
    (select count(*) from public.recipes where household_id = (select id from h)) as recipes,
    (select count(*) from public.recipe_ingredients ri join public.recipes r on r.id = ri.recipe_id where r.household_id = (select id from h)) as recipe_ingredients,
    (select count(*) from public.inventory_items where household_id = (select id from h)) as inventory_items,
    (select count(*) from public.meals where household_id = (select id from h)) as meals,
    (select count(*) from public.food_prices where household_id = (select id from h)) as prices,
    (select count(*) from public.grocery_items where household_id = (select id from h)) as grocery_items,
    (select count(*) from public.meal_plans where household_id = (select id from h)) as plan_weeks,
    (select count(*) from public.meal_plan_slots s join public.meal_plans p on p.id = s.plan_id where p.household_id = (select id from h)) as plan_slots`)
console.log('Sandbox household refreshed. Sign in as', SANDBOX_EMAIL, '(password in .env.local, SANDBOX_FAMILY_PASSWORD).')
console.log(JSON.stringify(counts))
