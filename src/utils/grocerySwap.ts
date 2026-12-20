// "Use something else" on a list item: the recipe lines it was bought for,
// so the change is made to those recipes for the week like a swap made on the
// Plan page.

import { lineNameOf } from './groceryCombine'
import { formatDisplayQuantity } from './groceryGeneration'
import { isOffTheList } from './missingIngredients'

interface RecipeLine {
  recipe_id: string
  ingredient_id: string | null
  ingredient_name: string | null
}

interface PlanSwap {
  recipe_id: string
  ingredient_name: string
  action: string
  with_name: string | null
}

const lower = (name: string | null | undefined) => (name ?? '').trim().toLowerCase()

/** A name the household combined with another on the list: `name` is bought as `same_as`. */
interface SameAs {
  name: string
  same_as: string
}

// The line of the list a name goes on: what is bought ("Plain Greek Yogurt" is
// Greek yogurt), or the food it was combined with by hand
function listLineOf(name: string | null | undefined, sameAs: SameAs[]): string {
  let line = lineNameOf(name ?? '')
  for (let step = 0; step < 5; step++) {
    const pair = sameAs.find(candidate => lineNameOf(candidate.name) === line)
    if (!pair) break
    line = lineNameOf(pair.same_as)
  }
  return line
}

/**
 * The recipe lines a list item stands for, in the recipes it is for: lines of
 * that food not already changed this week, and lines already swapped for it
 * (changing a replacement changes the original line again). One list item can
 * stand for several names: the same thing to buy worded differently, or foods
 * the household combined by hand (`sameAs`).
 */
export function linesForListItem(
  item: { food_id: string | null; food_name: string },
  lines: RecipeLine[],
  swaps: PlanSwap[],
  sameAs: SameAs[] = [],
): { recipeId: string; ingredientName: string }[] {
  const name = lower(item.food_name)
  const listLine = listLineOf(item.food_name, sameAs)
  const recipeIds = new Set(lines.map(line => line.recipe_id))
  const changed = new Set(swaps.filter(swap => swap.action !== 'add').map(swap => `${swap.recipe_id}|${lower(swap.ingredient_name)}`))
  const found = new Map<string, { recipeId: string; ingredientName: string }>()
  for (const line of lines) {
    if (!line.ingredient_name || changed.has(`${line.recipe_id}|${lower(line.ingredient_name)}`)) continue
    if ((item.food_id && line.ingredient_id === item.food_id) || lower(line.ingredient_name) === name || listLineOf(line.ingredient_name, sameAs) === listLine) {
      found.set(`${line.recipe_id}|${lower(line.ingredient_name)}`, { recipeId: line.recipe_id, ingredientName: line.ingredient_name })
    }
  }
  for (const swap of swaps) {
    if (swap.action === 'swap' && (lower(swap.with_name) === name || listLineOf(swap.with_name, sameAs) === listLine) && recipeIds.has(swap.recipe_id)) {
      found.set(`${swap.recipe_id}|${lower(swap.ingredient_name)}`, { recipeId: swap.recipe_id, ingredientName: swap.ingredient_name })
    }
  }
  return [...found.values()]
}


/** A row of the list as the swap needs to see it, on the list already or about to go on it. */
interface ListRow {
  food_id: string | null
  food_name: string
  quantity: number | null
  unit: string | null
  estimated_cost: number | null
  notes: string | null
}

const WEIGHT_OR_VOLUME: Record<string, number> = { g: 1, kg: 1000, ml: 1, l: 1000 }

// Grams or millilitres of a row; null when it is counted another way or has no amount
function weightOf(row: { quantity: number | null; unit: string | null }): number | null {
  const scale = WEIGHT_OR_VOLUME[(row.unit ?? '').trim().toLowerCase()]
  return scale && row.quantity != null ? Number(row.quantity) * scale : null
}

/**
 * What changes on the list after "Use something else": the lines of the food
 * taken out and of the one used instead are made again from the plan, as
 * Regenerate would make them (`fresh`: netted against the stock, in the
 * plan's units, costed), and nothing else on the list is touched.
 *
 * On those lines every generated row comes off, the covered ones too, and the
 * fresh rows go on. What someone did by hand stays: a ticked row (bought), a
 * row added by hand, one taken off the list, and, while the line is still
 * needed, a row marked "We have it". What a kept row weighs comes off the
 * fresh amount to buy, so a food already bought is not asked for twice; a row
 * already put away in the inventory is in the stock the fresh rows were
 * netted against, and is not counted again.
 */
export function listAfterSwap<Existing extends ListRow & { id: string; is_checked: boolean; is_manual: boolean }, Fresh extends ListRow>(
  existing: Existing[],
  fresh: Fresh[],
  changed: { food_id: string | null; food_name: string }[],
  lineOf: (food: { food_id: string | null; food_name: string }) => string,
): { remove: string[]; add: Fresh[] } {
  const remove: string[] = []
  const add: Fresh[] = []
  // "We have it" keeps the cost the row had to buy; a row generation found covered has none
  const markedHave = (row: Existing) => row.notes === 'inventory-covered' && row.estimated_cost != null
  for (const line of new Set(changed.map(lineOf))) {
    const rows = existing.filter(row => lineOf(row) === line && !row.is_manual && !isOffTheList(row.notes))
    const freshRows = fresh.filter(row => lineOf(row) === line)
    const kept = rows.filter(row => row.is_checked || (freshRows.length > 0 && markedHave(row)))
    remove.push(...rows.filter(row => !kept.includes(row)).map(row => row.id))
    const keptWeight = kept.filter(row => row.notes !== 'pantry-added').reduce((sum, row) => sum + (weightOf(row) ?? 0), 0)
    for (const row of freshRows) {
      const weight = weightOf(row)
      if (row.notes === 'inventory-covered' || keptWeight === 0 || weight === null) {
        add.push(row)
        continue
      }
      const left = weight - keptWeight
      if (left <= 0) continue
      const { display_quantity, display_unit } = formatDisplayQuantity(left, ['ml', 'l'].includes((row.unit ?? '').toLowerCase()))
      add.push({
        ...row,
        quantity: display_quantity,
        unit: display_unit,
        estimated_cost: row.estimated_cost != null ? Math.round(Number(row.estimated_cost) * (left / weight) * 100) / 100 : null,
      })
    }
  }
  return { remove, add }
}

/**
 * The recipes a hand-added row says it is for, after "Use something else" in
 * `swapped` recipes: of those, only the ones that still use it (`fresh`, what
 * generation works out now). What it says about other recipes is left alone.
 */
export function handRowRecipesAfterSwap(current: string[] | null | undefined, fresh: string[], swapped: string[]): string[] {
  const kept = (current ?? []).filter(name => !swapped.includes(name) || fresh.includes(name))
  const added = fresh.filter(name => swapped.includes(name) && !kept.includes(name))
  return [...kept, ...added]
}
