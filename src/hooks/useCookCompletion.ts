import { useCreateSpendLog } from './useSpendLog'
import { useInventoryDeduct, type DeductionResult } from './useInventoryDeduct'
import { useFoodPrices, useReferencePrices, getPriceForIngredient } from './useFoodPrices'
import { computeRecipeCostPerServing } from '../utils/cost'
import type { RecipeIngredient } from '../types/database'

export interface CookCompletionInput {
  recipeId: string
  recipeName: string
  servings: number
  ingredients: RecipeIngredient[]
  /** Times the recipe was made for the table (the plan's "Make xN"); 1 when not given. */
  scale?: number
}

export interface CookCompletionOutcome {
  deductionResult: DeductionResult | null
  isPartial: boolean
  totalCost: number
  spendLogged: boolean
}

export function useCookCompletion() {
  const spendLog = useCreateSpendLog()
  const inventoryDeduct = useInventoryDeduct()
  const foodPricesQuery = useFoodPrices()
  const referencePricesQuery = useReferencePrices()

  async function runCookCompletion(
    input: CookCompletionInput
  ): Promise<CookCompletionOutcome> {
    // Prices may still be loading when the user cooks right after the page opens — wait for them
    // instead of logging a $0 spend. A failed fetch leaves data undefined and falls back to [].
    const foodPrices = foodPricesQuery.data ?? (await foodPricesQuery.refetch()).data
    const referencePrices = referencePricesQuery.data ?? (await referencePricesQuery.refetch()).data
    const prices = foodPrices ?? []
    const servings = input.servings > 0 ? input.servings : 1
    const scale = input.scale && input.scale > 0 ? input.scale : 1

    // Cost calc — mirrors RecipeBuilder.tsx:578-588 exactly (per D-11)
    const ingredientsWithCost = input.ingredients.map(ing => ({
      quantity_grams: ing.quantity_grams * scale,
      cost_per_100g: getPriceForIngredient(prices, ing.ingredient_id, undefined, ing.ingredient_name, referencePrices),
    }))
    const { costPerServing, pricedCount, totalCount } = computeRecipeCostPerServing(
      ingredientsWithCost,
      servings
    )
    const totalCost = costPerServing * servings
    const isPartial = pricedCount < totalCount

    // Spend log FIRST (per D-11)
    let spendLogged = false
    try {
      await spendLog.mutateAsync({
        recipe_id: input.recipeId,
        amount: totalCost,
        is_partial: isPartial,
      })
      spendLogged = true
    } catch {
      // Spend failed — do not attempt deduct (no cook happened financially)
      return { deductionResult: null, isPartial, totalCost, spendLogged: false }
    }

    // Inventory deduct SECOND — non-blocking on failure (per D-12)
    const needs = input.ingredients.map(ing => ({
      food_id: ing.ingredient_id,
      food_name: ing.ingredient_name ?? '',
      quantity_grams: ing.quantity_grams * scale,
    }))
    try {
      const deductionResult = await inventoryDeduct.mutateAsync(needs)
      return { deductionResult, isPartial, totalCost, spendLogged }
    } catch {
      // Deduct failure does NOT roll back spend (per D-12)
      return { deductionResult: null, isPartial, totalCost, spendLogged }
    }
  }

  return { runCookCompletion, isPending: spendLog.isPending || inventoryDeduct.isPending }
}
