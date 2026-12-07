// "Use something else" on a list item: the recipe lines it was bought for,
// so the change is made to those recipes for the week like a swap made on the
// Plan page.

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

/**
 * The recipe lines a list item stands for, in the recipes it is for: lines of
 * that food not already changed this week, and lines already swapped for it
 * (changing a replacement changes the original line again).
 */
export function linesForListItem(
  item: { food_id: string | null; food_name: string },
  lines: RecipeLine[],
  swaps: PlanSwap[],
): { recipeId: string; ingredientName: string }[] {
  const name = lower(item.food_name)
  const recipeIds = new Set(lines.map(line => line.recipe_id))
  const changed = new Set(swaps.filter(swap => swap.action !== 'add').map(swap => `${swap.recipe_id}|${lower(swap.ingredient_name)}`))
  const found = new Map<string, { recipeId: string; ingredientName: string }>()
  for (const line of lines) {
    if (!line.ingredient_name || changed.has(`${line.recipe_id}|${lower(line.ingredient_name)}`)) continue
    if ((item.food_id && line.ingredient_id === item.food_id) || lower(line.ingredient_name) === name) {
      found.set(`${line.recipe_id}|${lower(line.ingredient_name)}`, { recipeId: line.recipe_id, ingredientName: line.ingredient_name })
    }
  }
  for (const swap of swaps) {
    if (swap.action === 'swap' && lower(swap.with_name) === name && recipeIds.has(swap.recipe_id)) {
      found.set(`${swap.recipe_id}|${lower(swap.ingredient_name)}`, { recipeId: swap.recipe_id, ingredientName: swap.ingredient_name })
    }
  }
  return [...found.values()]
}
