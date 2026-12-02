import { describe, it, expect } from 'vitest'
import { applyIngredientSwaps, swapFor } from './ingredientSwaps'

const food = (name: string, extra: { display_amount?: number | null; display_unit?: string | null } = {}) => ({
  ingredient_type: 'food' as const,
  ingredient_id: `id-${name}`,
  ingredient_name: name,
  quantity_grams: 100,
  ...extra,
})

describe('applyIngredientSwaps', () => {
  it('leaves the ingredients alone when nothing was changed', () => {
    const ingredients = [food('Shredded Cheddar')]
    expect(applyIngredientSwaps(ingredients, [])).toBe(ingredients)
  })

  it('drops an ingredient left out', () => {
    const result = applyIngredientSwaps([food('Cilantro'), food('Rice')], [{ ingredient_name: 'cilantro', action: 'omit', with_name: null }])
    expect(result.map(ingredient => ingredient.ingredient_name)).toEqual(['Rice'])
  })

  it('puts the replacement in with the same weight, no food id and no count amount', () => {
    const [swapped] = applyIngredientSwaps(
      [food('Shredded Cheddar', { display_amount: 1, display_unit: 'bag' })],
      [{ ingredient_name: 'Shredded Cheddar', action: 'swap', with_name: 'Marble Cheddar Cheese' }],
    )
    expect(swapped.ingredient_name).toBe('Marble Cheddar Cheese')
    expect(swapped.quantity_grams).toBe(100)
    expect(swapped.ingredient_id).toBeNull()
    expect(swapped.display_amount).toBeNull()
    expect(swapped.display_unit).toBeNull()
  })

  it('does not touch a recipe used as an ingredient', () => {
    const nested = { ingredient_type: 'recipe' as const, ingredient_id: 'r1', ingredient_name: 'Sauce', quantity_grams: 200 }
    expect(applyIngredientSwaps([nested], [{ ingredient_name: 'Sauce', action: 'omit', with_name: null }])).toEqual([nested])
  })
})

describe('swapFor', () => {
  it('finds the change by recipe and ingredient name, whatever the case', () => {
    const swaps = [{ id: 's1', plan_id: 'p', recipe_id: 'r1', ingredient_name: 'Shredded Cheddar', action: 'omit' as const, with_name: null }]
    expect(swapFor(swaps, 'r1', 'shredded cheddar ')?.id).toBe('s1')
    expect(swapFor(swaps, 'r2', 'Shredded Cheddar')).toBeUndefined()
  })
})
