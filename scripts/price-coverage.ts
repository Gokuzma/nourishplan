// Where the prices behind a household's budget figures come from, for the
// recipes planned this week. Read-only, signs in as a household member.
//
//   npx vite-node scripts/price-coverage.ts -- <email> <password> [--names]
//
// Each planned recipe ingredient is priced the way the grocery list and the
// planner price it: the household's own saved price (by food id, else by
// name), else the Statistics Canada Ontario average for that food, else no
// price at all, which the budget counts as $0. --names lists the unpriced ones.

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { getWeekStart } from '../src/utils/mealPlan'
import { getReferencePriceForIngredient } from '../src/utils/referencePrices'

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8').replace(/\r/g, '').split('\n').filter(l => l.includes('='))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
)
const args = process.argv.slice(2).filter(a => a !== '--')
const showNames = args.includes('--names')
const [email, password] = args.filter(a => a !== '--names').slice(-2)
const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
const { error: signInError } = await sb.auth.signInWithPassword({ email, password })
if (signInError) throw signInError

const { data: household } = await sb.from('household_members').select('household_id, households(week_start_day, weekly_budget)').limit(1).single()
const householdId = household!.household_id
const settings = household!.households as unknown as { week_start_day: number; weekly_budget: number | null }
const weekStart = getWeekStart(new Date(), settings.week_start_day ?? 0)
const { data: plan } = await sb.from('meal_plans').select('id').eq('household_id', householdId).eq('week_start', weekStart).maybeSingle()
if (!plan) throw new Error(`No plan for week ${weekStart}`)

const { data: slots } = await sb.from('meal_plan_slots').select('meals(meal_items(item_type, item_id))').eq('plan_id', plan.id)
const recipeIds = [...new Set((slots ?? []).flatMap(s =>
  ((s.meals as unknown as { meal_items: { item_type: string; item_id: string }[] } | null)?.meal_items ?? [])
    .filter(i => i.item_type === 'recipe').map(i => i.item_id),
))]
const [ingredientsRes, pricesRes, referenceRes] = await Promise.all([
  sb.from('recipe_ingredients').select('ingredient_id, ingredient_name, quantity_grams, ingredient_type').in('recipe_id', recipeIds),
  sb.from('food_prices').select('food_id, food_name, cost_per_100g, updated_at').eq('household_id', householdId),
  sb.from('reference_food_prices').select('*').eq('region', 'ontario'),
])
const prices = pricesRes.data ?? []
const reference = referenceRes.data ?? []

const bySource = { household: { lines: 0, grams: 0 }, statcan: { lines: 0, grams: 0 }, none: { lines: 0, grams: 0 } }
const unpriced = new Map<string, number>()
for (const ing of (ingredientsRes.data ?? []).filter(i => i.ingredient_type === 'food')) {
  const name = (ing.ingredient_name ?? '').toLowerCase()
  const own = prices.find(p => p.food_id === ing.ingredient_id) ?? prices.find(p => p.food_name.toLowerCase() === name)
  const source = own ? 'household'
    : getReferencePriceForIngredient(reference as never, ing.ingredient_name) != null ? 'statcan'
    : 'none'
  bySource[source].lines += 1
  bySource[source].grams += Number(ing.quantity_grams)
  if (source === 'none') unpriced.set(name, (unpriced.get(name) ?? 0) + Number(ing.quantity_grams))
}

const totalLines = bySource.household.lines + bySource.statcan.lines + bySource.none.lines
const totalGrams = bySource.household.grams + bySource.statcan.grams + bySource.none.grams
const share = (n: number, total: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '-')
const periods = [...new Set(reference.map(r => (r as { ref_period: string | null }).ref_period).filter(Boolean))].sort()
console.log(`Week ${weekStart}: ${recipeIds.length} planned recipes, ${totalLines} ingredient lines. Weekly budget: ${settings.weekly_budget ?? 'not set'}`)
console.log(`Saved household prices: ${prices.length}. Statistics Canada prices: ${reference.length} (period ${periods[0] ?? '?'}${periods.length > 1 ? ` to ${periods[periods.length - 1]}` : ''})`)
for (const [source, label] of [['household', 'Your own saved price'], ['statcan', 'Statistics Canada average'], ['none', 'No price (counted as $0)']] as const) {
  console.log(`${label.padEnd(28)} ${String(bySource[source].lines).padStart(4)} lines ${share(bySource[source].lines, totalLines).padStart(5)}   ${share(bySource[source].grams, totalGrams).padStart(5)} of the weight`)
}
if (showNames) {
  console.log('\nUnpriced ingredients, by weight in the recipes as written:')
  for (const [name, grams] of [...unpriced].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${String(Math.round(grams)).padStart(6)} g  ${name}`)
}
