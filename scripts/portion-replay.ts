// Replays a household's current week through the portion code the app uses,
// for checking a change before and after a planner run. Read-only.
//
//   npx vite-node scripts/portion-replay.ts -- <email> <password>
//
// Prints each member's portion and percentages (new card), what the old card
// (one serving each, four nutrients at 90%) would have flagged, and how many
// times each recipe is bought under the new and the old rule.

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { getWeekStart, dayOfWeekFor } from '../src/utils/mealPlan'
import { applyExceptions } from '../src/utils/schedule'
import { mealPerServing, weekPortions, type PortionSlot } from '../src/utils/planPortions'
import { slotBuyScales } from '../src/utils/groceryGeneration'
import { mealEaters, resolveWeek } from '../supabase/functions/_shared/slotSchedule'

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').replace(/\r/g, '').split('\n').filter(l => l.includes('='))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
)
const [email, password] = process.argv.slice(-2)
const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
const { error: signInError } = await sb.auth.signInWithPassword({ email, password })
if (signInError) throw signInError

const { data: household } = await sb.from('household_members').select('household_id, households(week_start_day)').limit(1).single()
const householdId = household!.household_id
const weekStart = getWeekStart(new Date(), (household!.households as unknown as { week_start_day: number }).week_start_day ?? 0)
const { data: plan } = await sb.from('meal_plans').select('id').eq('household_id', householdId).eq('week_start', weekStart).maybeSingle()
if (!plan) throw new Error(`No plan for week ${weekStart}`)

const [slotsRes, scheduleRes, exceptionsRes, membersRes, profilesRes, targetsRes, recipesRes, genRes] = await Promise.all([
  sb.from('meal_plan_slots').select('id, meal_id, day_index, slot_name, fill_source, extra_portions, leftover_of_day, leftover_of_slot, meals(name, meal_items(item_type, item_id, quantity_grams, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g))').eq('plan_id', plan.id).order('day_index'),
  sb.from('member_schedule_slots').select('*').eq('household_id', householdId),
  sb.from('member_schedule_exceptions').select('*').eq('household_id', householdId).eq('week_start', weekStart),
  sb.from('household_members').select('user_id, profiles(display_name)').eq('household_id', householdId),
  sb.from('member_profiles').select('id, name, is_child').eq('household_id', householdId),
  sb.from('nutrition_targets').select('user_id, member_profile_id, calories, protein_g, carbs_g, fat_g').eq('household_id', householdId),
  sb.from('recipes').select('id, servings').eq('household_id', householdId),
  sb.from('plan_generations').select('created_at, status, constraint_snapshot').eq('household_id', householdId).order('created_at', { ascending: false }).limit(12),
])
const slots = (slotsRes.data ?? []) as unknown as (PortionSlot & { meal_id: string | null; fill_source: string | null; meals: { name: string; meal_items: { item_type: string; item_id: string }[] } | null })[]
const targets = targetsRes.data ?? []
const roster = [
  ...(membersRes.data ?? []).map(m => ({ id: m.user_id, isChild: false, name: (m.profiles as unknown as { display_name: string } | null)?.display_name ?? 'account holder' })),
  ...(profilesRes.data ?? []).map(p => ({ id: p.id, isChild: !!p.is_child, name: p.name })),
]
const table = resolveWeek(applyExceptions((scheduleRes.data ?? []) as never, (exceptionsRes.data ?? []) as never), roster)
const servingsMade = new Map((recipesRes.data ?? []).map(r => [r.id, r.servings]))

const { week, eaterIdsBySlot, servingsBySlot } = weekPortions(slots, table, weekStart, roster.map(r => r.id), targets)

console.log(`Week ${weekStart}, ${slots.filter(s => s.meals).length} meals planned`)
const pct = (n: number | null) => (n === null ? '  -' : `${Math.round(n * 100)}%`.padStart(4))
const one = { calories: 0, protein: 0, fat: 0, carbs: 0 }
for (const slot of slots) {
  const m = mealPerServing(slot.meals)
  one.calories += m.calories; one.protein += m.protein; one.fat += m.fat; one.carbs += m.carbs
}
console.log('\nmember            new: servings  kcal  prot  carb   fat  short        | old card (one serving each): kcal prot carb fat')
for (const r of roster) {
  const w = week.get(r.id)!
  const t = targets.find(x => x.user_id === r.id || x.member_profile_id === r.id)
  const old = t?.calories
    ? [one.calories / 7 / t.calories, t.protein_g ? one.protein / 7 / t.protein_g : null, t.carbs_g ? one.carbs / 7 / t.carbs_g : null, t.fat_g ? one.fat / 7 / t.fat_g : null]
    : [null, null, null, null]
  console.log(
    `${r.name.padEnd(18)} ${w.servings.toFixed(2).padStart(13)}  ${pct(w.percent.calories)}  ${pct(w.percent.protein)}  ${pct(w.percent.carbs)}  ${pct(w.percent.fat)}  ${(w.short.join(',') || 'none').padEnd(12)} | ${old.map(pct).join(' ')}${old.some(v => v !== null && v < 0.9) ? '  FLAGGED' : ''}`,
  )
}

const tables = slots.map((slot, i) => {
  const recipeItem = slot.meals?.meal_items.find(item => item.item_type === 'recipe')
  return {
    meal_id: slot.meal_id,
    fill_source: slot.fill_source,
    extra_portions: slot.extra_portions,
    servings: servingsBySlot[i],
    recipeServings: recipeItem ? servingsMade.get(recipeItem.item_id) ?? null : null,
  }
})
const scales = slotBuyScales(tables, roster.length)
// The rule before portions: (people eating + extra portions) / household size
const leftoverSources = new Set(slots.filter(s => s.meal_id && s.extra_portions > 0).map(s => s.meal_id))
console.log('\nday slot       meal                                     serves  eaters  cook-servings  buy x(new)  buy x(old)')
slots.forEach((slot, i) => {
  if (!slot.meals) return
  const resolved = table.get(`${dayOfWeekFor(weekStart, slot.day_index)}:${slot.slot_name === 'Snacks' ? 'Snack' : slot.slot_name}`)
  const eaters = resolved ? mealEaters(resolved) : roster.length
  const oldScale = slot.fill_source === 'leftover' && leftoverSources.has(slot.meal_id) ? 0 : (eaters + slot.extra_portions) / roster.length
  console.log(
    `${slot.day_index}   ${slot.slot_name.padEnd(10)} ${slot.meals.name.slice(0, 40).padEnd(40)} ${String(tables[i].recipeServings ?? '-').padStart(6)}  ${String(eaterIdsBySlot[i].length).padStart(6)}  ${servingsBySlot[i].toFixed(2).padStart(13)}  ${scales[i].toFixed(2).padStart(10)}  ${oldScale.toFixed(2).padStart(10)}${slot.fill_source ? `  (${slot.fill_source})` : ''}${slot.extra_portions ? `  +${slot.extra_portions}` : ''}`,
  )
})

const dayAgo = Date.now() - 24 * 3600 * 1000
const recent = (genRes.data ?? []).filter(g => new Date(g.created_at).getTime() > dayAgo)
console.log(`\nPlanner runs in the last 24 h: ${recent.length} (limit 10)${recent.length ? `, oldest at ${recent[recent.length - 1].created_at}` : ''}`)
const latest = genRes.data?.[0]
if (latest) {
  const snapshot = latest.constraint_snapshot as { budget?: unknown; nutrition?: unknown } | null
  console.log(`Latest run ${latest.created_at} ${latest.status}: budget ${JSON.stringify(snapshot?.budget)} nutrition ${JSON.stringify(snapshot?.nutrition)}`)
}
