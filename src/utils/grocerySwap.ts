// "Use something else" on a list item: the recipe lines it was bought for,
// so the change is made to those recipes for the week like a swap made on the
// Plan page.

import { lineNameOf } from './groceryCombine'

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
