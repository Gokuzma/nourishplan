// Making an ingredient from scratch for one week: the house's own recipe for
// it (an Ingredient recipe: pizza dough, tortillas, a sauce) goes into the
// planned recipe in place of the bought one. Its food lines are copied onto the
// week's swap, so the grocery list, the nutrition and the cook all follow them.

export interface ScratchLine {
  ingredient_id: string | null
  ingredient_name: string
  quantity_grams: number
  display_amount: number | null
  display_unit: string | null
  calories_per_100g: number | null
  protein_per_100g: number | null
  fat_per_100g: number | null
  carbs_per_100g: number | null
}

interface HomemadeRecipe {
  id: string
  name: string
  meal_types?: string[] | null
}

// Words that say how good or homemade a recipe is, not what it makes
const FILLER = new Set(['homemade', 'home', 'made', 'best', 'ever', 'easy', 'the', 'my', 'simple', 'quick', 'classic', 'recipe', 'perfect', 'favorite', 'favourite', 'basic', 'and', 'with', 'of'])

function keyWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z]+/)
    .filter(word => word.length > 0 && !FILLER.has(word))
    .map(word => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word))
}

/**
 * The house's recipe that makes this ingredient, if it has one: "large flour
 * tortillas" is made by "Best Ever Homemade Flour Tortillas". The ingredient
 * must be the same kind of thing (its last word: tortilla, dough, sauce) and
 * name everything the recipe does, unless it is named by that one word alone
 * ("Tortillas"). Only recipes made as ingredients are offered.
 */
export function scratchRecipeFor<T extends HomemadeRecipe>(ingredientName: string, recipes: T[]): T | undefined {
  const ingredientWords = keyWords(ingredientName)
  const head = ingredientWords[ingredientWords.length - 1]
  if (!head) return undefined
  let best: { recipe: T; size: number } | undefined
  for (const recipe of recipes) {
    if (!(recipe.meal_types ?? []).includes('Ingredient')) continue
    const recipeWords = keyWords(recipe.name)
    if (recipeWords[recipeWords.length - 1] !== head) continue
    const namesAll = recipeWords.every(word => ingredientWords.includes(word))
    if (!namesAll && ingredientWords.length > 1) continue
    if (!best || recipeWords.length > best.size) best = { recipe, size: recipeWords.length }
  }
  return best?.recipe
}

interface RecipeLine {
  ingredient_type: 'food' | 'recipe'
  ingredient_id: string | null
  ingredient_name: string | null
  quantity_grams: number
  display_amount?: number | null
  display_unit?: string | null
  calories_per_100g?: number | null
  protein_per_100g?: number | null
  fat_per_100g?: number | null
  carbs_per_100g?: number | null
}

/** The homemade recipe's food lines for `batches` makings of it, as copied onto the week's swap. */
export function scratchLinesFor(lines: RecipeLine[], batches: number): ScratchLine[] {
  return lines
    .filter(line => line.ingredient_type === 'food')
    .map(line => ({
      ingredient_id: line.ingredient_id,
      ingredient_name: line.ingredient_name ?? 'Ingredient',
      quantity_grams: line.quantity_grams * batches,
      display_amount: line.display_amount != null ? line.display_amount * batches : null,
      display_unit: line.display_unit ?? null,
      calories_per_100g: line.calories_per_100g ?? null,
      protein_per_100g: line.protein_per_100g ?? null,
      fat_per_100g: line.fat_per_100g ?? null,
      carbs_per_100g: line.carbs_per_100g ?? null,
    }))
}
