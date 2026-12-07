import { describe, it, expect } from 'vitest'
import { applyIngredientSwaps, swapAmountText, swapFor, swappedServing, swapsForCook } from './ingredientSwaps'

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

  it('uses the amount the swap gives: one tortilla for two slices of bread', () => {
    const [byCount] = applyIngredientSwaps(
      [food('Whole wheat bread')],
      [{ ingredient_name: 'Whole wheat bread', action: 'swap', with_name: 'Tortillas', with_amount: 1, with_unit: 'each', with_grams: 70 }],
    )
    expect(byCount).toMatchObject({ ingredient_name: 'Tortillas', quantity_grams: 70, display_amount: 1, display_unit: '' })
    const [byWeight] = applyIngredientSwaps(
      [food('Shredded Cheddar')],
      [{ ingredient_name: 'Shredded Cheddar', action: 'swap', with_name: 'Marble Cheddar Cheese', with_amount: 150, with_unit: 'g', with_grams: 150 }],
    )
    expect(byWeight).toMatchObject({ quantity_grams: 150, display_amount: null, display_unit: null })
    expect(swapAmountText({ with_amount: 1, with_unit: 'each' })).toBe('1')
    expect(swapAmountText({ with_amount: 150, with_unit: 'g' })).toBe('150 g')
    expect(swapAmountText({ with_amount: null, with_unit: null })).toBe('')
  })

  it('adds an ingredient for the week at the end, and an addition never stands in for a swap', () => {
    const result = applyIngredientSwaps(
      [food('Rice')],
      [
        { ingredient_name: 'Marble Cheddar Cheese', action: 'add', with_name: null, with_amount: 50, with_unit: 'g', with_grams: 50 },
        { ingredient_name: 'Rice', action: 'add', with_name: null, with_amount: null, with_unit: null, with_grams: null },
      ],
    )
    expect(result.map(ingredient => ingredient.ingredient_name)).toEqual(['Rice', 'Marble Cheddar Cheese', 'Rice'])
    expect(result[1]).toMatchObject({ quantity_grams: 50, display_amount: null, ingredient_type: 'food' })
    expect(result[2]).toMatchObject({ quantity_grams: 0, display_amount: 1, display_unit: '' })
    expect(swapFor([{ id: 'a', plan_id: 'p', recipe_id: 'r1', ingredient_name: 'Rice', action: 'add', with_name: null }], 'r1', 'Rice')).toBeUndefined()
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

describe('swappedServing', () => {
  const bread = { ...food('Bread'), quantity_grams: 100, calories_per_100g: 250, protein_per_100g: 9, fat_per_100g: 3, carbs_per_100g: 48 }
  const egg = { ...food('Eggs'), quantity_grams: 100, calories_per_100g: 150, protein_per_100g: 12, fat_per_100g: 10, carbs_per_100g: 1 }
  const known = (name: string) => (name === 'Tortillas' ? { calories: 300, protein: 8, fat: 7, carbs: 50 } : name === 'Cheese' ? { calories: 400, protein: 25, fat: 33, carbs: 1 } : null)

  it('gives nothing back for a recipe with no changes', () => {
    expect(swappedServing([bread, egg], [], 2, known)).toBeNull()
  })

  it('counts a replacement at its own nutrition and amount, and drops what is left out', () => {
    const swapped = swappedServing([bread, egg], [{ ingredient_name: 'Bread', action: 'swap', with_name: 'Tortillas', with_amount: 1, with_unit: 'each', with_grams: 70 }], 2, known)
    // 70 g of tortilla (210 kcal) + 100 g of egg (150 kcal), over 2 servings
    expect(swapped?.calories).toBeCloseTo(180)
    const without = swappedServing([bread, egg], [{ ingredient_name: 'Bread', action: 'omit', with_name: null }], 2, known)
    expect(without?.calories).toBeCloseTo(75)
  })

  it('keeps the original figures for a replacement the house knows nothing about, and adds a known addition', () => {
    const unknown = swappedServing([bread], [{ ingredient_name: 'Bread', action: 'swap', with_name: 'Mystery Loaf', with_amount: null, with_unit: null, with_grams: null }], 1, known)
    expect(unknown?.calories).toBeCloseTo(250)
    const added = swappedServing([bread], [{ ingredient_name: 'Cheese', action: 'add', with_name: null, with_amount: 50, with_unit: 'g', with_grams: 50 }], 1, known)
    expect(added?.calories).toBeCloseTo(450)
  })
})

describe('swapsForCook', () => {
  it('keeps a swap per making, so it follows the cook when the plan makes the recipe a different number of times', () => {
    // 6 eggs typed when the recipe was made 1.78 times; now made 1.5 times, the eggs shrink with it
    const [swap] = swapsForCook([{ with_amount: 6 / 1.78, with_grams: 264 / 1.78, at_scale: 1.78 }], 1.5)
    expect(swap.with_amount! * 1.5).toBeCloseTo((6 / 1.78) * 1.5, 6)
    expect(swap.with_grams! * 1.78).toBeCloseTo(264, 6)
  })
})

describe('made from scratch', () => {
  const dough = { ...food('pizza dough'), id: 'line-dough', quantity_grams: 450, display_amount: 1, display_unit: 'bag', calories_per_100g: 260, protein_per_100g: 8, fat_per_100g: 3, carbs_per_100g: 50 }
  const cheese = { ...food('mozzarella'), quantity_grams: 200, calories_per_100g: 250, protein_per_100g: 20, fat_per_100g: 18, carbs_per_100g: 2 }
  const scratch = {
    ingredient_name: 'pizza dough',
    action: 'swap' as const,
    with_name: 'Homemade Pizza Dough',
    with_recipe_id: 'dough-recipe',
    scratch_lines: [
      { ingredient_id: 'flour', ingredient_name: 'all-purpose flour', quantity_grams: 180, display_amount: 1.5, display_unit: 'cup', calories_per_100g: 364, protein_per_100g: 12, fat_per_100g: 2.5, carbs_per_100g: 71 },
      { ingredient_id: 'oil', ingredient_name: 'vegetable oil', quantity_grams: 45, display_amount: 3, display_unit: 'tbsp', calories_per_100g: 885, protein_per_100g: 0, fat_per_100g: 100, carbs_per_100g: 0 },
    ],
  }

  it('puts the homemade recipe’s own ingredients in place of the bought one', () => {
    const result = applyIngredientSwaps([dough, cheese], [scratch])
    expect(result.map(line => line.ingredient_name)).toEqual(['all-purpose flour', 'vegetable oil', 'mozzarella'])
    expect(result[0]).toMatchObject({ ingredient_type: 'food', ingredient_id: 'flour', quantity_grams: 180, display_amount: 1.5, display_unit: 'cup', calories_per_100g: 364 })
    expect((result[0] as { id?: string }).id).not.toBe((result[1] as { id?: string }).id)
  })

  it('counts a serving from the homemade ingredients', () => {
    const serving = swappedServing([dough, cheese], [scratch], 2, () => null)
    // flour 655.2 + oil 398.25 + mozzarella 500, over 2 servings
    expect(serving?.calories).toBeCloseTo((655.2 + 398.25 + 500) / 2)
    expect(serving?.fat).toBeCloseTo((4.5 + 45 + 36) / 2)
  })
})
