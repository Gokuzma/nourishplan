import { describe, expect, it } from 'vitest'
import { cookedIngredient, dishTable, evenShares, isPlatePiece, pieceCount, piecesWords, portionWords, rebalanceShares, servingPiece, shareChoices, shareWords, wholeCounts } from './portionShares'

describe('shareWords', () => {
  it('says plain fractions, "about" when close, and a percent otherwise', () => {
    expect(shareWords(1 / 3)).toBe('a third')
    expect(shareWords(0.5)).toBe('half')
    expect(shareWords(1.1 / 3)).toBe('about a third')
    expect(shareWords(0.42)).toBe('42%')
    expect(shareWords(0)).toBe('none')
  })
})

describe('shareChoices', () => {
  it('offers the fractions up to the most one person can have, smallest first', () => {
    expect(shareChoices(0.5).map(choice => choice.words)).toEqual(['a sixth', 'a fifth', 'a quarter', 'a third', 'half'])
  })
})

describe('isPlatePiece', () => {
  const eggs = { ingredient_name: 'Eggs', display_amount: 3, display_unit: '' }
  const bread = { ingredient_name: 'bread', display_amount: 2, display_unit: 'slice' }
  it('counts the eggs of scrambled eggs and the bread of toast', () => {
    expect(isPlatePiece(eggs, 'Classic Scrambled Eggs with Toast')).toBe(true)
    expect(isPlatePiece(bread, 'Classic Scrambled Eggs with Toast')).toBe(true)
  })
  it('leaves out eggs baked into something, an onion, and garlic cloves', () => {
    expect(isPlatePiece(eggs, 'Banana Muffins')).toBe(false)
    expect(isPlatePiece({ ingredient_name: 'Onion', display_amount: 1, display_unit: '' }, 'Beef Chili')).toBe(false)
    expect(isPlatePiece({ ingredient_name: 'Garlic', display_amount: 2, display_unit: 'clove' }, 'Garlic Chicken')).toBe(false)
  })
  it('counts things served whole whatever the dish is called', () => {
    expect(isPlatePiece({ ingredient_name: 'Flour tortillas', display_amount: 8, display_unit: '' }, 'Chicken Fajitas')).toBe(true)
    expect(isPlatePiece({ ingredient_name: 'Butter', display_amount: 1.5, display_unit: 'tbsp' }, 'Scrambled Eggs')).toBe(false)
  })
})

describe('isPlatePiece and the dish name', () => {
  it('does not count bacon cooked into pulled pork', () => {
    expect(isPlatePiece({ ingredient_name: 'Bacon', display_amount: 8, display_unit: '' }, 'Slow Cooker Apple Bacon BBQ Pulled Pork')).toBe(false)
  })
})

describe('servingPiece and pieceCount', () => {
  it('knows a recipe made as pieces, and says how many', () => {
    expect(servingPiece('No-Bake Peanut Butter Oat Protein Balls')).toEqual({ one: 'ball', many: 'balls' })
    expect(servingPiece('Gingerbread Cookies')).toEqual({ one: 'cookie', many: 'cookies' })
    expect(servingPiece('Classic Ham Sandwich')).toEqual({ one: 'sandwich', many: 'sandwiches' })
    expect(pieceCount(2, { one: 'ball', many: 'balls' })).toBe('2 balls')
    expect(pieceCount(0.5, { one: 'sandwich', many: 'sandwiches' })).toBe('½ sandwich')
  })
  it('leaves dishes alone, meatballs included', () => {
    expect(servingPiece('Swedish Meatballs')).toBeNull()
    expect(servingPiece('Slow Cooker Apple Bacon BBQ Pulled Pork')).toBeNull()
    expect(servingPiece('Banana Yogurt Parfaits with Granola Bars')).toBeNull()
  })
})

describe('portionWords', () => {
  const eggs = { ingredient: { ingredient_name: 'Eggs', display_amount: 3, display_unit: '' }, made: 5 }
  const bread = { ingredient: { ingredient_name: 'bread', display_amount: 2, display_unit: 'slice' }, made: 3 }
  const tortillas = { ingredient: { ingredient_name: 'Flour tortillas', display_amount: 8, display_unit: '' }, made: 8 }
  it('says one thing per recipe: pieces, eggs and toast, or a share', () => {
    expect(portionWords(2, 16, 'No-Bake Peanut Butter Oat Protein Balls', [])).toBe('2 balls')
    expect(portionWords(1, 3, 'Classic Scrambled Eggs with Toast', [eggs, bread])).toBe('2 eggs and 1 slice of bread')
    expect(portionWords(2, 6, 'Slow Cooker Apple Bacon BBQ Pulled Pork', [])).toBe('a third')
  })
  it('uses a share, not tortillas, for fajitas', () => {
    expect(portionWords(1, 4, 'Chicken Fajitas', [tortillas])).toBe('a quarter')
  })
})

describe('piecesWords', () => {
  it('says what a share comes to in whole ones', () => {
    const pieces = [
      { ingredient: { ingredient_name: 'Eggs', display_amount: 3, display_unit: '' }, made: 5 },
      { ingredient: { ingredient_name: 'bread', display_amount: 2, display_unit: 'slice' }, made: 3 },
    ]
    expect(piecesWords(1 / 3, pieces)).toBe('2 eggs and 1 slice of bread')
    expect(piecesWords(0.2, pieces)).toBe('1 egg and 1 slice of bread')
    expect(piecesWords(0.5, [])).toBe('')
  })
})

describe('wholeCounts', () => {
  const family = [{ servings: 1 }, { servings: 1 }, { servings: 0.5 }]
  it('gives the same portion the same number, and the child never more', () => {
    for (const perServing of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3]) {
      const [one, other, child] = wholeCounts(family, perServing)
      expect(one).toBe(other)
      expect(child).toBeLessThanOrEqual(one)
      expect(child).toBeGreaterThanOrEqual(1)
    }
    expect(wholeCounts(family, 1.5)).toEqual([2, 2, 1])
  })
  it('counts guests one by one', () => {
    expect(wholeCounts([{ servings: 2.5, guests: { adults: 2, children: 1 } }], 1.5)).toEqual([5])
  })
})

describe('a dish handed out by the piece', () => {
  const dish = 'Classic Scrambled Eggs, Toast and Crispy Bacon'
  const family = [{ servings: 1 }, { servings: 1 }, { servings: 0.5 }]
  const eggs = { ingredient_id: 'e', ingredient_name: 'Gray Ridge Egg Farms Large Eggs', display_amount: 6, display_unit: 'large', quantity_grams: 300 }
  const bacon = { ingredient_id: 'b', ingredient_name: 'Bacon', display_amount: 6, display_unit: 'slice', quantity_grams: 120 }
  const toast = { ingredient_id: 't', ingredient_name: 'Sourdough Sliced Miche', display_amount: 3, display_unit: 'slice', quantity_grams: 150 }
  const butter = { ingredient_id: 'u', ingredient_name: 'Butter', display_amount: 2, display_unit: 'tbsp', quantity_grams: 28 }
  const scale = 2.5 / 4
  const table = dishTable(dish, [eggs, bacon, toast, butter], family, 2.5)
  it('makes what everyone gets, and says the same', () => {
    expect([eggs, bacon, toast].map(ingredient => cookedIngredient(ingredient, scale, null, table).display_amount)).toEqual([5, 5, 3])
    expect(cookedIngredient(eggs, scale, null, table).quantity_grams).toBe(250)
    expect(cookedIngredient(butter, scale, null, table).display_amount).toBe(1.25)
    const pieces = [eggs, bacon, toast].map(ingredient => ({ ingredient, made: ingredient.display_amount * scale }))
    const said = [0, 1, 2].map(me => portionWords(family[me].servings, 2.5, dish, pieces, { eaters: family, me }))
    expect(said).toEqual([
      '2 eggs, 2 slices of bacon and 1 slice of bread',
      '2 eggs, 2 slices of bacon and 1 slice of bread',
      '1 egg, 1 slice of bacon and 1 slice of bread',
    ])
  })
  it('makes the spare portions too', () => {
    expect(cookedIngredient(eggs, 1, null, dishTable(dish, [eggs], family, 4)).display_amount).toBe(7)
  })
  it('keeps an amount typed for the week', () => {
    expect(cookedIngredient({ ...bacon, ingredient_id: null }, scale, null, table).display_amount).toBe(4)
  })
  it('leaves other dishes, and what is cut up and shared, as they were', () => {
    expect(dishTable('Chicken Fajitas', [{ ingredient_name: 'Flour tortillas', display_amount: 8, display_unit: '' }], family, 2.5)).toBeNull()
    const cauliflower = { ingredient_id: 'c', ingredient_name: 'Cauliflower', display_amount: 1, display_unit: 'large', quantity_grams: 800 }
    const shared = dishTable('Roasted Cauliflower', [cauliflower], family, 2.5)
    expect(cookedIngredient(cauliflower, 1, null, shared).display_amount).toBe(1)
    expect(portionWords(1, 2.5, 'Roasted Cauliflower', [{ ingredient: cauliflower, made: 1 }], { eaters: family, me: 0 })).toBe('40%')
  })
})

describe('rebalanceShares', () => {
  const people = [{ id: 'mum', servings: 1.1 }, { id: 'dad', servings: 1.1 }, { id: 'kid', servings: 0.8 }]
  it('gives one person their share and the others the rest, keeping their sizes to one another', () => {
    const next = rebalanceShares(people, 'mum', 1.5, 3)
    expect(next.get('mum')).toBe(1.5)
    expect(next.get('dad')).toBeCloseTo(0.87, 2)
    expect(next.get('kid')).toBeCloseTo(0.63, 1)
    expect([...next.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(3, 1)
  })
  it('never gives one person more than there is', () => {
    const next = rebalanceShares(people, 'mum', 5, 3)
    expect(next.get('mum')).toBe(3)
    expect(next.get('dad')).toBe(0)
  })
  it('shares the rest evenly when the others had none', () => {
    const next = rebalanceShares([{ id: 'mum', servings: 3 }, { id: 'dad', servings: 0 }, { id: 'kid', servings: 0 }], 'mum', 1, 3)
    expect(next.get('dad')).toBe(1)
    expect(next.get('kid')).toBe(1)
  })
})

describe('evenShares', () => {
  it('shares what there is evenly', () => {
    expect([...evenShares([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 3).values()]).toEqual([1, 1, 1])
  })
})
