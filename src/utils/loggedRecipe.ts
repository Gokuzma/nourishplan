// A portion of a recipe as it was actually eaten: each ingredient's share for
// the servings logged, unless the log says that ingredient was eaten in a
// different amount.

export interface LoggedIngredient {
  ingredient_name?: string | null
  quantity_grams: number
  calories_per_100g?: number | null
  protein_per_100g?: number | null
  carbs_per_100g?: number | null
  fat_per_100g?: number | null
}

/** Grams eaten by ingredient name, for the ingredients changed by hand. */
export type IngredientGrams = Record<string, number>

export const ingredientKey = (name: string | null | undefined) => (name ?? '').trim().toLowerCase()

/** What was eaten in all: the share of every ingredient, with the amounts changed by hand. */
export function loggedRecipeTotals(ingredients: LoggedIngredient[], share: number, changed: IngredientGrams) {
  const total = { calories: 0, protein: 0, carbs: 0, fat: 0 }
  for (const ingredient of ingredients) {
    const grams = changed[ingredientKey(ingredient.ingredient_name)] ?? ingredient.quantity_grams * share
    total.calories += ((ingredient.calories_per_100g ?? 0) * grams) / 100
    total.protein += ((ingredient.protein_per_100g ?? 0) * grams) / 100
    total.carbs += ((ingredient.carbs_per_100g ?? 0) * grams) / 100
    total.fat += ((ingredient.fat_per_100g ?? 0) * grams) / 100
  }
  return total
}
